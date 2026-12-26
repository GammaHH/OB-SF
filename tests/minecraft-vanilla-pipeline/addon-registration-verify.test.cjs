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

const scripts = path.dirname(script), moduleRoot = path.join(scripts, '..', 'BIO 相關模組', 'Slimefun解析器模塊');
const LOCKED_BASE = 'a50ffc9327964343fb2a14aa1d793a43a8b9971f';
const REQUIRED = { networks: 'C', infinityexpansion: 'C', dynatech: 'C', exoticgarden: 'A', supreme: 'B' };

function integrationRepository() {
    const root = folder(), bio = path.join(root, 'BIO engine'), expectedRoot = path.join(bio, 'Addon Forward');
    const git = (...args) => { const run = spawnSync('git', ['-C', root, '-c', 'user.name=fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', ...args], { encoding: 'utf8', windowsHide: true }); assert.equal(run.status, 0, run.stderr); return run.stdout.trim(); };
    const write = (name, value) => { const target = path.join(root, name); fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, typeof value === 'string' ? value : JSON.stringify(value)); };
    const commit = message => { git('add', '-A'); git('commit', '-q', '-m', message); return git('rev-parse', 'HEAD'); };
    const names = Object.keys(REQUIRED), plugins = [{ name: 'Slimefun', enabled: true, sha256: jars.core }, ...names.map(name => ({ name: 'Plugin' + name, enabled: true, sha256: sha(name) }))];
    const sheets = Object.fromEntries(names.map(name => [name, expectation([expected('ITEM_' + name.toUpperCase())], { addon: name, pluginName: 'Plugin' + name, jars: [{ plugin: 'Plugin' + name, sha256: sha(name) }] })]));
    const bundle = bundleFolder(names.map(name => record('ITEM_' + name.toUpperCase(), { addon: 'Plugin' + name })), { plugins });
    git('init', '-q', '-b', 'shared');
    for (const name of ['addon-registration-verify.cjs', 'lib/cli-options.cjs']) write('BIO engine/scripts/' + name, fs.readFileSync(path.join(scripts, name), 'utf8'));
    write('.gitignore', 'ignored.txt\n');
    for (const name of ['addon_forward_evidence.js', 'addon_forward_normalize.js']) write('BIO engine/BIO 相關模組/Slimefun解析器模塊/' + name, fs.readFileSync(path.join(moduleRoot, name), 'utf8'));
    write('BIO engine/BIO 相關模組/Slimefun解析器模塊/addon_forward_adapters.js', 'module.exports = { loadAdapters: () => ({ profiles: ' + JSON.stringify(Object.fromEntries(names.map(name => [name, profileOf(sheets[name])]))) + ' }) };');
    const base = commit('base');
    const locked = fs.readFileSync(path.join(scripts, 'lib/addon-integration.cjs'), 'utf8');
    assert.ok(locked.includes(LOCKED_BASE));
    write('BIO engine/scripts/lib/addon-integration.cjs', locked.replace(LOCKED_BASE, base));
    for (const name of names.filter(value => REQUIRED[value] === 'C')) write('BIO engine/Addon Forward/' + name + '.expected.json', sheets[name]);
    const tracks = { C: commit('C') };
    for (const [track, name] of [['A', 'exoticgarden'], ['B', 'supreme']]) {
        git('checkout', '-q', '-b', 'track' + track, tracks.C);
        write('BIO engine/Addon Forward/' + name + '.expected.json', sheets[name]);
        tracks[track] = commit(track);
    }
    git('checkout', '-q', '-b', 'integration', tracks.C);
    for (const track of ['A', 'B']) git('merge', '-q', '--no-ff', '-m', 'merge ' + track, 'track' + track);
    const inputs = folder(), delivery = revision => ({ commit: revision, tree: git('rev-parse', revision + '^{tree}') });
    const run = (input = {}, ...extra) => {
        const file = path.join(inputs, 'input-' + fs.readdirSync(inputs).length + '.json');
        const { tracks: given, expected: expectedAt = expectedRoot, script: scriptAt = path.join(bio, 'scripts', 'addon-registration-verify.cjs'), ...rest } = input, chosen = given || tracks;
        fs.writeFileSync(file, JSON.stringify({ schema: 'OB-SF Integration Input 2', base, tracks: Object.fromEntries(Object.entries(chosen).map(([track, value]) => [track, typeof value === 'string' ? delivery(value) : value])), ...rest }));
        const own = extra.some(value => value.startsWith('--integration-sha256')) ? [] : ['--integration-sha256=' + sha(fs.readFileSync(file))];
        return spawnSync(process.execPath, [scriptAt, '--expected=' + expectedAt, '--bundle=' + bundle, '--manifest-sha256=' + manifestOf(readBundle(bundle)), '--integration=' + file, ...own, ...extra.filter(Boolean)], { encoding: 'utf8', windowsHide: true });
    };
    return { root, expectedRoot, bundle, base, tracks, git, commit, write, run, inputs, sheets, delivery };
}
const refused = (run, pattern) => { assert.equal(run.status, 1); assert.match(run.stderr, pattern); assert.doesNotMatch(run.stdout, /PASS/); };

test('the integrated command needs every track, addon and the fixed base', () => {
    const made = integrationRepository(), out = path.join(made.inputs, 'result.json');
    const passed = made.run({}, '--out=' + out);
    assert.equal(passed.status, 0, passed.stderr);
    assert.match(passed.stdout, /PASS INTEGRATED/);
    const result = JSON.parse(fs.readFileSync(out, 'utf8'));
    assert.deepEqual([result.verdict, result.acceptance.mode, result.acceptance.addons], ['PASS', 'INTEGRATED', Object.keys(REQUIRED).sort()]);
    assert.deepEqual(result.acceptance.sharedForks, { A: made.tracks.C, B: made.tracks.C });
    refused(made.run({}, '--out=' + out), /不覆寫既有檔案/);
    refused(made.run({ base: made.tracks.C }), /基底應為/);
    refused(made.run({ tracks: { A: made.tracks.A, C: made.tracks.C } }), /交件軌應為/);
    refused(made.run({ tracks: { ...made.tracks, B: { commit: '0'.repeat(40), tree: '0'.repeat(40) } } }), /無效或不存在/);
    refused(made.run({ schema: 'x' }), /不支援的集中驗收格式/);
    const file = name => path.join(made.expectedRoot, name + '.expected.json');
    for (const name of Object.keys(REQUIRED)) {
        const bytes = fs.readFileSync(file(name));
        fs.rmSync(file(name));
        refused(made.run(), new RegExp('缺少附屬預期表：' + name));
        fs.writeFileSync(file(name), bytes);
    }
    fs.copyFileSync(file('supreme'), path.join(made.expectedRoot, 'copy.expected.json'));
    refused(made.run(), /附屬預期表重複：supreme/);
    fs.rmSync(path.join(made.expectedRoot, 'copy.expected.json'));
    for (const [name, pattern] of [['stray.txt', /未提交的變更/], ['BIO engine/scripts/ignored.txt', /未受版控的檔案/]]) {
        made.write(name, 'x');
        refused(made.run(), pattern);
        fs.rmSync(path.join(made.root, name));
    }
    made.git('update-index', '--assume-unchanged', '.gitignore');
    refused(made.run(), /略過變更檢查/);
    made.git('update-index', '--no-assume-unchanged', '.gitignore');
    assert.equal(made.run().status, 0);
    made.git('checkout', '-q', 'trackA');
    refused(made.run(), /軌 B 尚未整合進目前工作樹/);
});

const shortPath = value => { const run = spawnSync(process.env.ComSpec, ['/d', '/s', '/c', 'for %I in ("' + value + '") do @echo %~sI'], { encoding: 'utf8', windowsHide: true, windowsVerbatimArguments: true }); return run.stdout.trim(); };

test('the worktree is recognised by its real directory, however its path is written', t => {
    const made = integrationRepository(), long = fs.realpathSync.native(made.expectedRoot), entry = 'addon-registration-verify.cjs';
    const spellings = [long];
    if (process.platform === 'win32') {
        spellings.push(long.toUpperCase(), long.toLowerCase());
        const short = shortPath(long);
        if (/~\d/.test(short)) spellings.push(short);
        else t.diagnostic('此磁碟沒有 8.3 短路徑');
        if (process.env.GITHUB_ACTIONS) assert.match(short, /~\d/);
    }
    for (const spelling of spellings) {
        const run = made.run({ expected: spelling, script: path.join(path.dirname(long), 'scripts', entry) });
        assert.equal(run.status, 0, spelling + run.stderr);
    }
    const fromScript = made.run({ expected: long, script: path.join(path.dirname(spellings.at(-1)), 'scripts', entry) });
    assert.equal(fromScript.status, 0, fromScript.stderr);
    const alias = path.join(folder(), 'alias');
    fs.symlinkSync(long, alias, 'junction');
    assert.equal(made.run({ expected: alias }).status, 0);
});

test('another worktree, a similar name, a nested folder or a linked folder is refused', () => {
    const made = integrationRepository(), misplaced = /必須是整合工作樹的 BIO engine\/Addon Forward/;
    const copy = path.join(folder(), 'second');
    made.git('worktree', 'add', '-q', '--detach', copy, 'integration');
    refused(made.run({ expected: path.join(copy, 'BIO engine', 'Addon Forward') }), /不在同一個整合工作樹/);
    for (const place of [['BIO engine', 'Addon Forward 2'], ['BIO engine', 'Addon Forward', 'nested'], ['Addon Forward']]) {
        const target = path.join(made.root, ...place);
        const sheets = fs.readdirSync(made.expectedRoot);
        fs.mkdirSync(target);
        for (const name of sheets) fs.copyFileSync(path.join(made.expectedRoot, name), path.join(target, name));
        refused(made.run({ expected: target }), misplaced);
        fs.rmSync(target, { recursive: true });
    }
    assert.equal(made.run().status, 0);
    const outside = path.join(folder(), 'outside');
    fs.cpSync(made.expectedRoot, outside, { recursive: true });
    fs.rmSync(made.expectedRoot, { recursive: true });
    fs.symlinkSync(outside, made.expectedRoot, 'junction');
    assert.equal(made.run().status, 1);
    const { placementFailures } = require(path.join(scripts, 'lib/addon-integration.cjs'));
    const place = expectedRoot => placementFailures({ expectedRoot, scriptRoot: path.join(made.root, 'BIO engine', 'scripts'), top: made.root, scriptTop: made.root });
    assert.match(place(made.expectedRoot).join(), misplaced);
    assert.match(place(path.join(made.root, 'missing')).join(), /無法確認/);
});

test('a delivery is accepted only as the track it was handed in for', () => {
    const made = integrationRepository(), { A, B, C } = made.tracks, head = made.git('rev-parse', 'HEAD');
    refused(made.run({ tracks: { A: head, B: head, C: head } }), /整合 HEAD 不能當作軌 A 的交件/);
    for (const track of ['A', 'B', 'C']) refused(made.run({ tracks: { ...made.tracks, [track]: head } }), new RegExp('整合 HEAD 不能當作軌 ' + track));
    refused(made.run({ tracks: { A: B, B: A, C } }), /軌 A 的預期表應為/);
    refused(made.run({ tracks: { A, B: A, C } }), /使用同一個 commit/);
    refused(made.run({ tracks: { A: C, B, C } }), /使用同一個 commit/);
    refused(made.run({ tracks: { A, B, C: made.base } }), /軌 C 不是建立在指定基底上/);
    refused(made.run({ tracks: { ...made.tracks, A: { commit: A, tree: made.delivery(B).tree } } }), /tree 與 commit 不符/);
});

test('the delivery list is bound by a fingerprint given outside the worktree', () => {
    const made = integrationRepository();
    refused(made.run({}, '--integration-sha256=' + sha('other')), /指紋不符/);
    refused(made.run({}, '--integration-sha256=ABC'), /64 位小寫指紋/);
    refused(made.run({}, '', '--integration-sha256='), /沒有值/);
});

test('a committed smaller scope or edited result never counts as five addons', () => {
    const made = integrationRepository(), { A, B, C } = made.tracks;
    made.git('checkout', '-q', 'trackA');
    made.write('BIO engine/Addon Forward/P6-2/P6-2-INTEGRATION-SCOPE.json', { schema: 'OB-SF Integration Scope 1', base: made.base, addons: Object.fromEntries(Object.entries(REQUIRED).filter(([, track]) => track !== 'B')) });
    made.commit('reduced');
    refused(made.run({ tracks: { A, C } }), /缺少附屬預期表：supreme.*交件軌應為/s);
    made.git('checkout', '-q', 'integration');
    const before = made.git('rev-parse', 'HEAD');
    made.write('note.txt', 'edited after the merge');
    made.commit('edited');
    refused(made.run({ tracks: { A, B, C } }), /整合內容不等於三軌合併.*note\.txt/s);
    made.git('reset', '-q', '--hard', before);
    assert.equal(made.run().status, 0);
});

test('an outside pin decides alone, in all four situations', () => {
    const made = integrationRepository(), command = path.join(made.root, 'BIO engine', 'scripts', 'addon-registration-verify.cjs');
    const pin = manifestOf(readBundle(made.bundle)), modulesFile = path.join(made.root, 'BIO engine/BIO 相關模組/Slimefun解析器模塊/addon_forward_adapters.js');
    const unpinned = fs.readFileSync(modulesFile, 'utf8'), pinned = value => unpinned.replaceAll('"exporterSha256":"exporter"', '"exporterSha256":"exporter","manifestSha256":"' + value + '"');
    const run = (adapters, ...args) => {
        fs.writeFileSync(modulesFile, adapters);
        const out = path.join(made.inputs, 'pin-' + fs.readdirSync(made.inputs).length + '.json');
        const result = spawnSync(process.execPath, [command, '--expected=' + path.join(made.expectedRoot, 'networks.expected.json'), '--bundle=' + made.bundle, '--out=' + out, ...args], { encoding: 'utf8', windowsHide: true });
        const { verdict, addons: [{ trust }] } = JSON.parse(fs.readFileSync(out, 'utf8'));
        return [result.status, verdict, trust.level, trust.source, trust.profilePin, trust.reasons.join()];
    };
    const wrong = '匯出包 manifest 與本次指定的指紋不符';
    assert.deepEqual(run(pinned(pin), '--manifest-sha256=' + '0'.repeat(64)), [1, 'CONTENT_MATCH', 'CONTENT_ONLY', 'OPERATOR', 'MATCH', wrong]);
    assert.deepEqual(run(pinned(pin), '--manifest-sha256=' + pin), [0, 'PASS', 'PINNED', 'OPERATOR', 'MATCH', '']);
    assert.deepEqual(run(pinned(pin)), [0, 'PASS', 'PINNED', 'PROFILE', 'MATCH', '']);
    assert.deepEqual(run(unpinned), [1, 'CONTENT_MATCH', 'CONTENT_ONLY', 'PROFILE', 'NONE', '匯出包 manifest 未經外部指紋釘選']);
    assert.deepEqual(run(unpinned, '--manifest-sha256=' + pin), [0, 'PASS', 'PINNED', 'OPERATOR', 'NONE', '']);
    assert.deepEqual(run(pinned(sha('older')), '--manifest-sha256=' + pin), [0, 'PASS', 'PINNED', 'OPERATOR', 'DIFFERENT', '']);
    assert.deepEqual(run(pinned(sha('older')))[1], 'CONTENT_MATCH');
});

test('the command line accepts an outside pin for a new bundle and refuses bad options', () => {
    const made = integrationRepository(), out = path.join(made.inputs, 'track.json'), command = path.join(made.root, 'BIO engine', 'scripts', 'addon-registration-verify.cjs');
    const run = (...args) => spawnSync(process.execPath, [command, '--expected=' + path.join(made.expectedRoot, 'networks.expected.json'), '--bundle=' + made.bundle, ...args], { encoding: 'utf8', windowsHide: true });
    const pin = manifestOf(readBundle(made.bundle));
    const passed = run('--manifest-sha256=' + pin, '--out=' + out);
    assert.equal(passed.status, 0, passed.stderr);
    assert.match(passed.stdout, /PASS TRACK_ONLY（networks）/);
    assert.deepEqual([JSON.parse(fs.readFileSync(out, 'utf8')).verdict, JSON.parse(fs.readFileSync(out, 'utf8')).acceptance.mode], ['PASS', 'TRACK_ONLY']);
    for (const other of [[], ['--manifest-sha256=' + sha('other')]]) { const result = run(...other); assert.equal(result.status, 1); assert.match(result.stdout, /CONTENT_MATCH TRACK_ONLY/); }
    for (const [bad, pattern] of [['--manifest-sha256=' + pin.toUpperCase(), /64 位/], ['--manifest-sha256=abc', /64 位/], ['--manifest-sha256=', /沒有值/], ['--manifest-sha265=' + pin, /未知的參數/], ['--manifest', /參數格式/]]) {
        const result = run(bad);
        assert.equal(result.status, 1, bad);
        assert.match(result.stderr, pattern);
        assert.equal(result.stdout, '');
    }
    assert.match(run('--out=' + out, '--out=' + out).stderr, /參數重複/);
});
