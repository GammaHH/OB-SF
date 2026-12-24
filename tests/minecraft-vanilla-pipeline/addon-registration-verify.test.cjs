const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');

const script = path.join(__dirname, '../../BIO engine/scripts/addon-registration-verify.cjs');
const { verify, verifyAll, SCHEMA } = require(script);
const { readBundle } = require('../../BIO engine/BIO 相關模組/Slimefun解析器模塊/addon_forward_evidence.js');

const sha = value => createHash('sha256').update(value).digest('hex');
const temporary = [];
const folder = () => { const made = fs.mkdtempSync(path.join(os.tmpdir(), 'obsf-verify-')); temporary.push(made); return made; };
test.after(() => temporary.forEach(target => fs.rmSync(target, { recursive: true, force: true })));

const jars = { core: sha('core'), demo: sha('demo') };
const environment = { schemaVersion: 1, sf5Commit: 'c0', jarSha256: jars.core, minecraftVersion: '26.1.2', paperBuild: 'paper', phase: 'ready' };
const stack = (id, amount) => ({ material: id.startsWith('minecraft:') ? id : 'minecraft:paper', amount, slimefunId: id.startsWith('minecraft:') ? null : id });
const record = (id, change = {}) => ({ id, addon: 'Demo', state: 'ENABLED', enabled: true, recipeType: 'slimefun:grind_stone',
    ingredients: [stack('minecraft:stone', 4), null], recipeOutput: stack(id, 2), ...change });
const expected = (id, change = {}) => ({ id: 'slimefun:' + id, recipeType: 'slimefun:grind_stone', slots: [{ id: 'minecraft:stone', qty: 4 }, null], output: { id: 'slimefun:' + id, qty: 2 }, ...change });
const expectation = (registrations, change = {}) => ({ schema: SCHEMA, addon: 'demo', pluginName: 'Demo', commit: 'a0', jars: [{ plugin: 'Demo', sha256: jars.demo }], configFiles: [], environment, registrations, ...change });

function bundleFolder(items, { registry = {}, plugins, tamper = false } = {}) {
    const directory = folder();
    const contents = {
        'registry.json': { ...environment, capturedAt: '2026-01-01T00:00:01Z', items, ...registry },
        'instrumentation.json': { sessionId: 's', jarSha256: jars.core, sourceCommit: 'c0', startedAt: '2026-01-01T00:00:00Z', capturedAt: '2026-01-01T00:00:02Z', truncated: false, failures: 0 }
    };
    const bytes = Object.entries(contents).map(([name, value]) => [name, Buffer.from(JSON.stringify(value))]);
    for (const [name, value] of bytes) fs.writeFileSync(path.join(directory, name), value);
    if (tamper) fs.appendFileSync(path.join(directory, 'registry.json'), ' ');
    fs.writeFileSync(path.join(directory, 'manifest.json'), JSON.stringify({ schemaVersion: 1, bundle: 'SF5 Runtime Probe V1', capturedAt: '2026-01-01T00:00:03Z', sf5Commit: 'c0', jarSha256: jars.core,
        plugins: plugins || [{ name: 'Slimefun', enabled: true, sha256: jars.core }, { name: 'Demo', enabled: true, sha256: jars.demo }],
        files: bytes.map(([name, value]) => ({ path: name, bytes: value.length, sha256: sha(value) })) }));
    return directory;
}
const check = (items, registrations, options = {}) => verify(expectation(registrations, options.expectation), readBundle(bundleFolder(items, options)), options);

test('a complete match passes registration only', () => {
    const result = check([record('ONE'), record('OTHER', { addon: 'Else' })], [expected('ONE')]);
    assert.equal(result.verdict, 'PASS');
    assert.deepEqual(result.summary, { MATCH: 1 });
    assert.deepEqual(result.coverage, { registration: 'COVERED', processing: 'NOT_COVERED', execution: 'NOT_RUN' });
});

test('each defect has its own status and one defect fails the whole addon', () => {
    const cases = {
        MISSING: [],
        DUPLICATE: [record('TWO'), record('TWO')],
        WRONG_PROVIDER: [record('TWO', { addon: 'Else' })],
        DISABLED: [record('TWO', { state: 'DISABLED', enabled: false })],
        WRONG_NAMESPACE: [record('TWO', { recipeType: 'other:grind_stone' })],
        WRONG_RECIPE_TYPE: [record('TWO', { recipeType: 'slimefun:smeltery' })],
        WRONG_INGREDIENT: [record('TWO', { ingredients: [stack('minecraft:sand', 4), null] })],
        WRONG_AMOUNT: [record('TWO', { ingredients: [stack('minecraft:stone', 5), null] })],
        WRONG_OUTPUT: [record('TWO', { recipeOutput: stack('THREE', 2) })]
    };
    for (const [status, items] of Object.entries(cases)) {
        const result = check([record('ONE'), ...items], [expected('ONE'), expected('TWO')]);
        assert.deepEqual(result.summary, { MATCH: 1, [status]: 1 });
        assert.equal(result.verdict, 'FAIL', status);
    }
    assert.equal(check([record('ONE', { recipeOutput: stack('ONE', 3) })], [expected('ONE')]).items[0].findings[0].slot, 'output');
    assert.equal(check([record('ONE', { ingredients: [stack('minecraft:stone', 4), null, stack('minecraft:stone', 1)] })], [expected('ONE')]).verdict, 'FAIL');
    assert.deepEqual(check([record('ONE'), record('EXTRA')], [expected('ONE')]).summary, { MATCH: 1, UNEXPECTED: 1 });
});

test('unresolved expectations and missing evidence are never a pass', () => {
    const open = check([record('ONE'), record('TWO')], [expected('ONE'), { id: 'slimefun:TWO', unresolved: 'x' }]);
    assert.equal(open.verdict, 'INCOMPLETE');
    assert.deepEqual(open.summary, { MATCH: 1, NOT_COVERED: 1 });
    for (const bundle of [null, readBundle(folder()), readBundle(bundleFolder([record('ONE')], { tamper: true }))]) {
        const result = verify(expectation([expected('ONE')]), bundle);
        assert.equal(result.verdict, 'INCOMPLETE');
        assert.deepEqual(result.summary, { MISSING_EVIDENCE: 1 });
        assert.equal(result.coverage.registration, 'NOT_RUN');
    }
    assert.equal(verifyAll([], null).verdict, 'INCOMPLETE');
    assert.throws(() => verify(expectation([]), null), /沒有註冊項目/);
    assert.throws(() => verify(expectation([expected('ONE')], { schema: 'x' }), null), /不支援/);
});

test('another server, addon jar or config file is a wrong environment', () => {
    const wrong = options => {
        const result = check([record('ONE')], [expected('ONE')], options);
        assert.deepEqual(result.summary, { WRONG_ENVIRONMENT: 1 });
        assert.equal(result.verdict, 'FAIL');
    };
    wrong({ registry: { minecraftVersion: '26.1.3' } });
    wrong({ expectation: { environment: null } });
    wrong({ plugins: [{ name: 'Slimefun', enabled: true, sha256: jars.core }, { name: 'Demo', enabled: true, sha256: sha('x') }] });
    const root = folder(), configFiles = [{ file: 'config.yml', sha256: sha('a: 1') }];
    wrong({ expectation: { configFiles } });
    fs.writeFileSync(path.join(root, 'config.yml'), 'a: 2');
    wrong({ expectation: { configFiles }, pluginsRoot: root });
    fs.writeFileSync(path.join(root, 'config.yml'), 'a: 1');
    assert.equal(check([record('ONE')], [expected('ONE')], { expectation: { configFiles }, pluginsRoot: root }).verdict, 'PASS');
});

test('one failing addon fails the run and the command exits non-zero', () => {
    const bundle = bundleFolder([record('ONE')]);
    const second = expectation([expected('NONE')], { addon: 'second', pluginName: 'Second' });
    assert.equal(verifyAll([expectation([expected('ONE')]), second], readBundle(bundle)).verdict, 'FAIL');
    assert.throws(() => verifyAll([second, second], readBundle(bundle)), /重複/);
    const root = folder(), out = path.join(root, 'out.json');
    fs.writeFileSync(path.join(root, 'demo.expected.json'), JSON.stringify(expectation([expected('ONE')])));
    const command = (...args) => spawnSync(process.execPath, [script, '--expected=' + root, ...args], { encoding: 'utf8', windowsHide: true });
    assert.equal(command('--bundle=' + bundle, '--out=' + out).status, 0);
    assert.equal(JSON.parse(fs.readFileSync(out, 'utf8')).verdict, 'PASS');
    assert.equal(command().status, 1);
});
