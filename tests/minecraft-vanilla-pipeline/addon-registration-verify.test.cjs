const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');

const script = path.join(__dirname, '../../BIO engine/scripts/addon-registration-verify.cjs');
const { verify, verifyAll, SCHEMA } = require(script);
const modules = '../../BIO engine/BIO 相關模組/Slimefun解析器模塊/';
const { readBundle, registrationsSha256, expectationHead } = require(modules + 'addon_forward_evidence.js');
const { profiles: shipped } = require(modules + 'addon_forward_adapters.js').loadAdapters();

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

const profileOf = (sheet, change = {}) => ({ providerId: sheet.addon, pluginName: sheet.pluginName, commit: sheet.commit, jar: { sha256: sheet.jars[0]?.sha256 }, configFiles: sheet.configFiles,
    registryEvidence: { exporterSha256: 'exporter', environment: sheet.environment }, expectedSha256: registrationsSha256(sheet.registrations), ...change });
const manifestOf = bundle => sha(bundle.bytes['manifest.json']);

function bundleFolder(items, { registry = {}, instrumentation = {}, plugins, exporter = 'exporter', tamper = false } = {}) {
    const directory = folder();
    const contents = {
        'registry.json': { ...environment, capturedAt: '2026-01-01T00:00:01Z', items, ...registry },
        'instrumentation.json': { sessionId: 's', jarSha256: jars.core, sourceCommit: 'c0', startedAt: '2026-01-01T00:00:00Z', capturedAt: '2026-01-01T00:00:02Z', truncated: false, failures: 0, ...instrumentation }
    };
    const bytes = Object.entries(contents).map(([name, value]) => [name, Buffer.from(JSON.stringify(value))]);
    for (const [name, value] of bytes) fs.writeFileSync(path.join(directory, name), value);
    if (tamper) fs.appendFileSync(path.join(directory, 'registry.json'), ' ');
    fs.writeFileSync(path.join(directory, 'manifest.json'), JSON.stringify({ schemaVersion: 1, bundle: 'SF5 Runtime Probe V1', capturedAt: '2026-01-01T00:00:03Z', sf5Commit: 'c0', jarSha256: jars.core, exporterSha256: exporter,
        plugins: plugins || [{ name: 'Slimefun', enabled: true, sha256: jars.core }, { name: 'Demo', enabled: true, sha256: jars.demo }],
        files: bytes.map(([name, value]) => ({ path: name, bytes: value.length, sha256: sha(value) })) }));
    return directory;
}
const check = (items, registrations, options = {}) => {
    const sheet = expectation(registrations, options.expectation), bundle = readBundle(bundleFolder(items, options));
    return verify(sheet, bundle, { profiles: { demo: profileOf(sheet) }, manifestSha256: manifestOf(bundle), ...options });
};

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
        const sheet = expectation([expected('ONE')]), result = verify(sheet, bundle, { profiles: { demo: profileOf(sheet) } });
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
    const bundle = bundleFolder([record('ONE')]), first = expectation([expected('ONE')]);
    const second = expectation([expected('NONE')], { addon: 'second', pluginName: 'Second' });
    const profiles = { demo: profileOf(first), second: profileOf(second) }, manifestSha256 = manifestOf(readBundle(bundle));
    assert.equal(verifyAll([first], readBundle(bundle), { profiles, manifestSha256 }).verdict, 'PASS');
    assert.equal(verifyAll([first], readBundle(bundle), { profiles }).verdict, 'CONTENT_MATCH');
    assert.equal(verifyAll([first, second], readBundle(bundle), { profiles, manifestSha256 }).verdict, 'FAIL');
    assert.throws(() => verifyAll([second, second], readBundle(bundle)), /重複/);
    const root = folder(), out = path.join(root, 'out.json');
    fs.writeFileSync(path.join(root, 'demo.expected.json'), JSON.stringify(first));
    const command = (...args) => spawnSync(process.execPath, [script, '--expected=' + root, ...args], { encoding: 'utf8', windowsHide: true });
    assert.equal(command('--bundle=' + bundle, '--out=' + out).status, 1);
    assert.equal(JSON.parse(fs.readFileSync(out, 'utf8')).addons[0].summary.UNTRUSTED_EXPECTATION, 1);
    assert.equal(command().status, 1);
});

test('an expectation is trusted only while its pinned profile agrees with every field', () => {
    const sheet = expectation([expected('ONE')], { configFiles: [{ file: 'config.yml', sha256: sha('a') }] });
    const root = folder(), bundle = readBundle(bundleFolder([record('ONE')], { plugins: [{ name: 'Slimefun', enabled: true, sha256: jars.core }, { name: 'Demo', enabled: true, sha256: sha('wrong') }] }));
    fs.writeFileSync(path.join(root, 'config.yml'), 'a');
    const good = readBundle(bundleFolder([record('ONE')]));
    const run = (change, target = good, profile = profileOf(sheet)) => verify({ ...sheet, ...change }, target, { pluginsRoot: root, profiles: { demo: profile }, manifestSha256: manifestOf(target) });
    assert.equal(run({}).verdict, 'PASS');
    const missing = { ...sheet };
    delete missing.configFiles;
    for (const result of [run({ jars: [] }), run({ jars: [] }, bundle), run({ configFiles: [] }), run({ commit: 'other' }), run({ environment: null }), run({ registrations: [expected('ONE', { output: { id: 'slimefun:ONE', qty: 3 } })] }),
        run({ extra: 1 }), run({}, good, profileOf(sheet, { expectedSha256: undefined })), run({}, good, profileOf(sheet, { config: { a: 1 }, configFiles: [] })), verify(missing, good, { pluginsRoot: root, profiles: { demo: profileOf(sheet) } }), verify(sheet, good, { profiles: {} })]) {
        assert.equal(result.verdict, 'FAIL');
        assert.deepEqual(result.summary, { UNTRUSTED_EXPECTATION: 1 });
        assert.equal(result.coverage.registration, 'NOT_RUN');
    }
    assert.deepEqual(run({}, bundle).summary, { WRONG_ENVIRONMENT: 1 });
});

test('duplicate, conflicting or blank expectation ids are refused in any order', () => {
    const other = expected('ONE', { output: { id: 'slimefun:ONE', qty: 9 } });
    for (const list of [[expected('ONE'), expected('ONE')], [expected('ONE'), other], [other, expected('ONE')]]) assert.throws(() => check([record('ONE')], list), /ID 重複/);
    for (const id of ['', undefined, 'slimefun:', 'ONE']) assert.throws(() => check([record('ONE')], [{ ...expected('ONE'), id }]), /無效的 ID/);
    const first = expectation([expected('ONE')]), second = expectation([expected('ONE')], { addon: 'second', pluginName: 'Second' });
    assert.throws(() => verifyAll([first, second], readBundle(bundleFolder([record('ONE')])), { profiles: { demo: profileOf(first), second: profileOf(second) } }), /ID 重複/);
});

test('a self-consistent bundle nobody pinned only matches content', () => {
    const sheet = expectation([expected('ONE')]), profiles = { demo: profileOf(sheet) };
    const real = readBundle(bundleFolder([record('ONE')])), manifestSha256 = manifestOf(real);
    assert.equal(verify(sheet, real, { profiles, manifestSha256 }).verdict, 'PASS');
    assert.equal(verify(sheet, real, { profiles: { demo: profileOf(sheet, { registryEvidence: { ...profiles.demo.registryEvidence, manifestSha256 } }) } }).verdict, 'PASS');
    const swapped = readBundle(bundleFolder([record('ONE')], { instrumentation: { sessionId: 'another' } }));
    for (const bundle of [real, swapped]) {
        const result = verify(sheet, bundle, { profiles, manifestSha256: bundle === swapped ? manifestSha256 : null });
        assert.equal(result.verdict, 'CONTENT_MATCH');
        assert.equal(result.trust.level, 'CONTENT_ONLY');
        assert.equal(result.coverage.execution, 'NOT_RUN');
    }
    for (const exporter of [undefined, 'unknown']) {
        const bundle = readBundle(bundleFolder([record('ONE')], { exporter: exporter ?? null }));
        assert.equal(verify(sheet, bundle, { profiles, manifestSha256: manifestOf(bundle) }).verdict, 'CONTENT_MATCH');
    }
});

test('every shipped expectation is the one its profile pins', () => {
    const directory = path.join(__dirname, '../../BIO engine/Addon Forward');
    const files = fs.readdirSync(directory).filter(name => name.endsWith('.expected.json'));
    assert.ok(files.length >= 3);
    for (const name of files) {
        const { registrations, ...head } = JSON.parse(fs.readFileSync(path.join(directory, name), 'utf8')), profile = shipped[head.addon];
        assert.equal(registrationsSha256(registrations), profile.expectedSha256, name);
        assert.deepEqual(head, JSON.parse(JSON.stringify(expectationHead(profile))));
    }
});
