const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const { loadSources } = require('../../BIO engine/scripts/lib/addon-forward-load.cjs');

const temporary = [];
test.after(() => temporary.forEach(target => fs.rmSync(target, { recursive: true, force: true })));
function repository(files, { eol = '\n', autocrlf = 'false' } = {}) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'obsf-ast-'));
    temporary.push(root);
    const git = (...args) => execFileSync('git', ['-C', root, ...args], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    for (const [name, content] of Object.entries(files)) {
        fs.mkdirSync(path.dirname(path.join(root, 'src', name)), { recursive: true });
        fs.writeFileSync(path.join(root, 'src', name), content.replaceAll('\n', eol));
    }
    git('init', '-q');
    git('config', 'core.autocrlf', autocrlf);
    git('add', '.');
    git('-c', 'user.name=fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'fixture');
    return { root, commit: git('rev-parse', 'HEAD') };
}
const files = (value = 1, tail = '') => ({
    'demo/alpha.java': 'package demo;\npublic class alpha { }\n',
    'demo/Zeta.java': `package demo;\npublic class Zeta {\n    int run() {\n        final int fixed = ${value};\n        final String label = "a";\n        final Object made = new Object();\n        return fixed;\n    }\n}\n${tail}`,
    'apart/Beta.java': 'package apart;\npublic class Beta { }\n'
});
const fingerprint = source => {
    const [addon] = loadSources({ commit: source.commit, sourcePrefix: 'src', libraries: [], strictBodies: true, core: { commit: source.commit, sourcePrefix: 'src' } }, { addon: source.root, core: source.root });
    return addon;
};

test('the source fingerprint follows content, not the checkout, line endings or file system order', () => {
    const base = fingerprint(repository(files()));
    assert.equal(fingerprint(repository(files())).sha256, base.sha256);
    assert.equal(fingerprint(repository(files(), { eol: '\r\n', autocrlf: 'true' })).sha256, base.sha256);
    const names = [...JSON.stringify(base.ast).matchAll(/"file":"([^"]+)"/g)].map(match => match[1]);
    assert.deepEqual([...new Set(names)], ['apart/Beta.java', 'demo/Zeta.java', 'demo/alpha.java']);
    const marks = [...JSON.stringify(base.ast).matchAll(/"finalLocals":(\[[^\]]*\])/g)].flatMap(match => JSON.parse(match[1]));
    assert.deepEqual(marks, ['fixed']);
});

test('any change in the source still changes the fingerprint', () => {
    const base = fingerprint(repository(files())).sha256;
    const moved = files();
    moved['demo/moved.java'] = moved['demo/alpha.java'];
    delete moved['demo/alpha.java'];
    for (const changed of [files(2), files(1, 'class Extra { }\n'), moved]) assert.notEqual(fingerprint(repository(changed)).sha256, base);
});
