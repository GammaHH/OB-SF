const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');

const bio = '../../BIO engine';
const modules = bio + '/BIO 相關模組/Slimefun解析器模塊';
const { build, bindParity } = require(bio + '/scripts/addon-forward.cjs');
const { compare } = require(bio + '/scripts/addon-parity.cjs');
const { parseItems } = require(bio + '/scripts/extract-material-stack-sizes.cjs');
const { parseClass } = require(bio + '/scripts/lib/class-file.cjs');
const { loadSources } = require(bio + '/scripts/lib/addon-forward-load.cjs');
const { loadAdapters } = require(modules + '/addon_forward_adapters.js');
const { bindSnapshot, environmentKeys } = require(modules + '/addon_forward_normalize.js');
const { flattenYaml, bindConfig } = require(modules + '/addon_forward_evidence.js');
const { extractProcesses, methodHash } = require(modules + '/addon_forward_processes.js');

const sha = value => createHash('sha256').update(value).digest('hex');
const temporary = [];
const folder = () => { const made = fs.mkdtempSync(path.join(os.tmpdir(), 'obsf-shared-')); temporary.push(made); return made; };
test.after(() => temporary.forEach(target => fs.rmSync(target, { recursive: true, force: true })));

const core = 'io.github.thebusybiscuit.slimefun5';
const java = (pkg, name, body, head = 'class ' + name, imports = '') => [pkg.replaceAll('.', '/') + '/' + name + '.java',
    'package ' + pkg + ';\n' + imports + '\npublic ' + head + ' {\n' + body + '\n}\n'];
const grid = first => 'new ItemStack[] {' + [first, ...Array(8).fill('null')].join(', ') + '}';

function repository(files) {
    const root = folder();
    const git = (...args) => execFileSync('git', ['-C', root, ...args], { windowsHide: true }).toString().trim();
    for (const [name, content] of files) {
        const file = path.join(root, 'src', name);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, content);
    }
    git('init', '-q');
    git('add', '.');
    git('-c', 'user.name=fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'fixture');
    return { root, commit: git('rev-parse', 'HEAD') };
}

const coreSource = repository([
    java(core + '.api.items', 'SlimefunItem', 'public SlimefunItem(ItemGroup g, SlimefunItemStack i, RecipeType t, ItemStack[] r) {}\npublic SlimefunItem(ItemGroup g, SlimefunItemStack i, RecipeType t, ItemStack[] r, ItemStack out) {}'),
    java(core + '.api.recipes', 'RecipeType', 'public static final RecipeType ENHANCED_CRAFTING_TABLE = new RecipeType(new NamespacedKey(null, "enhanced_crafting_table"), SlimefunItems.TABLE);'),
    java(core + '.api', 'MinecraftVersion', 'MINECRAFT_1_15, MINECRAFT_1_16, MINECRAFT_1_26, UNKNOWN;\npublic boolean isAtLeast(MinecraftVersion v) { return true; }', 'enum MinecraftVersion'),
    java(core + '.implementation', 'SlimefunItems', 'public static final SlimefunItemStack TABLE = new SlimefunItemStack("TABLE", null);\npublic static final SlimefunItemStack DUST = new SlimefunItemStack("DUST", null);')
]);
const addonSource = repository([
    java('demo', 'Options', 'private boolean enableTech;\nprivate int amount;', 'class Options', 'import lombok.*;\n@Getter @Setter @Builder @AllArgsConstructor'),
    java('demo', 'CoreRecipe', 'private Material main;\nprivate Material last;\npublic CoreRecipe(Material main) { this.main = main; this.last = main; }', 'class CoreRecipe', 'import lombok.*;\n@Data @AllArgsConstructor @NoArgsConstructor'),
    java('demo', 'Demo', [
        'static Options options = Options.builder().enableTech(true).amount(7).build();',
        'static void harvest() { drop(1); }',
        'static void add(String id, ItemStack first) { new SlimefunItem(null, new SlimefunItemStack(id, null), RecipeType.ENHANCED_CRAFTING_TABLE, ' + grid('first') + ').register(this); }',
        'public void onEnable() {',
        '    CoreRecipe honey = new CoreRecipe(Material.HONEY_BOTTLE);',
        '    add("HONEY", new ItemStack(honey.getMain(), honey.getLast().getMaxStackSize()));',
        '    add("STONE", new ItemStack(Material.STONE, Material.STONE.getMaxStackSize()));',
        '    add("FOREIGN", new ItemStack(Material.SAND, Material.SAND.getMaxStackSize()));',
        '    if (options.isEnableTech()) add("OPTION", new ItemStack(Material.STONE, options.getAmount()));',
        '    if (Slimefun.getMinecraftVersion().isAtLeast(MinecraftVersion.MINECRAFT_1_16)) add("VERSIONED", new ItemStack(Material.STONE));',
        '    int kept = Arrays.asList(1, 2, 3).stream().filter(v -> v > 1).collect(Collectors.toList()).size();',
        '    add("STREAM", new ItemStack(Material.STONE, kept));',
        '    new SlimefunItem(null, new SlimefunItemStack("ESSENCE", null), RecipeType.ENHANCED_CRAFTING_TABLE, ' + grid('new ItemStack(Material.STONE)') + ', new ItemStack(Material.DIAMOND, 2)).register(this);',
        '    new SlimefunItem(null, new SlimefunItemStack("CROSS", null), RecipeType.ENHANCED_CRAFTING_TABLE, ' + grid('new ItemStack(Material.STONE)') + ', new SlimefunItemStack(SlimefunItems.DUST, 8)).register(this);',
        '}'
    ].join('\n'))
]);

const jars = { core: sha('core-jar'), addon: sha('addon-jar') };
const environment = { schemaVersion: 1, sf5Commit: coreSource.commit, jarSha256: jars.core, minecraftVersion: '26.1.2', paperBuild: 'paper', phase: 'after-startup-postsetup-recipe-refresh' };

const registryStack = ([id, amount]) => ({ material: id.startsWith('minecraft:') ? id : 'minecraft:paper', amount, plain: id.startsWith('minecraft:'), slimefunId: id.startsWith('minecraft:') ? null : id });
const registryItem = (id, ingredient, output = [id, 1]) => ({ id, addon: 'Demo', state: 'ENABLED', enabled: true, issues: [], item: registryStack([id, 1]),
    recipeType: 'slimefun:enhanced_crafting_table', ingredients: [ingredient, ...Array(8).fill(null)].map(value => value && registryStack(value)), recipeOutput: registryStack(output) });

function writeBundle({ registry = {}, instrumentation = {}, manifest = {}, plugins, tamper } = {}) {
    const directory = folder();
    const files = {
        'registry.json': { ...environment, capturedAt: '2026-01-01T00:00:01Z', items: [registryItem('STONE', ['minecraft:stone', 64])], ...registry },
        'instrumentation.json': { sessionId: 'session', jarSha256: jars.core, sourceCommit: coreSource.commit, startedAt: '2026-01-01T00:00:00Z',
            capturedAt: '2026-01-01T00:00:02Z', truncated: false, failures: 0, ...instrumentation }
    };
    const bytes = Object.fromEntries(Object.entries(files).map(([name, value]) => [name, Buffer.from(JSON.stringify(value))]));
    const listed = Object.entries(bytes).map(([name, value]) => ({ path: name, bytes: value.length, sha256: sha(value) }));
    const head = Buffer.from(JSON.stringify({ schemaVersion: 1, bundle: 'SF5 Runtime Probe V1', capturedAt: '2026-01-01T00:00:03Z', sf5Commit: coreSource.commit, jarSha256: jars.core,
        plugins: plugins || [{ name: 'Slimefun', enabled: true, sha256: jars.core }, { name: 'Demo', enabled: true, sha256: jars.addon }], files: listed, ...manifest }));
    fs.writeFileSync(path.join(directory, 'manifest.json'), head);
    for (const [name, value] of Object.entries(bytes)) fs.writeFileSync(path.join(directory, name), tamper === name ? Buffer.concat([value, Buffer.from(' ')]) : value);
    return { directory, manifestSha256: sha(head) };
}

const vanilla = folder();
fs.writeFileSync(path.join(vanilla, 'names.json'), JSON.stringify(Object.fromEntries(['stone', 'sand', 'honey_bottle', 'diamond'].map(name => ['item.minecraft.' + name, name]))));
fs.writeFileSync(path.join(vanilla, 'stacks.json'), JSON.stringify({ minecraftVersion: '26.1.2', source: { jarSha256: 'server' }, sizes: { stone: 64, honey_bottle: 16 }, unresolved: { sand: 'UnaryOperator' } }));

const profileFor = (bundle, change = {}) => ({
    providerId: 'demo', pluginName: 'Demo', repository: 'fixture/Demo', commit: addonSource.commit, sourcePrefix: 'src', libraries: [], locales: ['en'],
    core: { commit: coreSource.commit, sourcePrefix: 'src' }, entry: { type: 'Demo', method: 'onEnable' }, config: {}, calls: {}, sinks: [], shapeLocks: {},
    minecraftVersion: '26.1.2', minecraftVersionConstant: 'MINECRAFT_1_26', materialTable: { stackSizes: 'stacks.json', serverJarSha256: 'server' },
    jar: { commit: addonSource.commit, sha256: jars.addon }, snapshotEnvironment: environment,
    registryEvidence: bundle && { manifestSha256: bundle.manifestSha256, environment }, ...change
});
const repositories = { addon: addonSource.root, core: coreSource.root };
const loaded = loadSources(profileFor(null), repositories);
const run = (bundle, change, extra = {}) => build({ addon: 'demo', loaded, repositories, bundleDirectory: bundle?.directory || null,
    materialFile: path.join(vanilla, 'names.json'), tagRoot: vanilla, registry: { profiles: { demo: profileFor(bundle, change) }, adapters: {} }, ...extra });

const verified = result => result.items.flatMap(item => item.recipes).filter(recipe => recipe.evidence.includes('REGISTRATION_VERIFIED')).length;
const failsClosed = (result, pattern) => {
    assert.equal(result.inputs.binding.snapshot.bound, false);
    assert.match(result.inputs.binding.snapshot.failures.join('\n'), pattern);
    assert.equal(verified(result), 0);
    assert.equal(result.reconciliation.some(entry => entry.status === 'MATCH'), false);
};

const good = writeBundle();
const baseline = run(good);
const recipeOf = id => baseline.items.find(item => item.id === 'slimefun:' + id)?.recipes[0];

test('a pinned registry bundle verifies registrations through the real entry point', () => {
    assert.deepEqual(baseline.inputs.binding.snapshot, { bound: true, failures: [] });
    assert.equal(baseline.reconciliation.find(entry => entry.id === 'slimefun:STONE').status, 'MATCH');
    assert.equal(verified(baseline), 1);
});

test('missing or empty environments never bind, even when both sides omit the same key', () => {
    const snapshot = { ...environment, items: [] };
    assert.equal(bindSnapshot(snapshot, environment).bound, true);
    assert.equal(bindSnapshot(snapshot, {}).bound, false);
    for (const key of environmentKeys) {
        const without = Object.fromEntries(Object.entries(environment).filter(([name]) => name !== key));
        assert.equal(bindSnapshot({ ...without, items: [] }, without).bound, false, key);
        const bundle = writeBundle({ registry: { [key]: undefined } });
        failsClosed(run(bundle, { registryEvidence: { manifestSha256: bundle.manifestSha256, environment: without } }), new RegExp(key));
    }
    failsClosed(run(good, { registryEvidence: { manifestSha256: good.manifestSha256, environment: {} } }), /必要環境欄位/);
    failsClosed(run(good, { registryEvidence: undefined }), /未釘選/);
});

test('a bundle mixed from two sessions fails even with a recomputed manifest', () => {
    const later = writeBundle({ instrumentation: { sessionId: 'other', startedAt: '2026-01-02T00:00:00Z', capturedAt: '2026-01-02T00:00:02Z' }, manifest: { capturedAt: '2026-01-02T00:00:03Z' } });
    failsClosed(run(later), /同一次擷取/);
    const older = writeBundle({ registry: { capturedAt: '2025-12-31T00:00:00Z' } });
    failsClosed(run(older), /同一次擷取/);
    failsClosed(run(good, { registryEvidence: { manifestSha256: sha('another'), environment } }), /不是設定檔釘選/);
});

test('the same core commit with another core jar fails', () => {
    const other = sha('other-core');
    failsClosed(run(writeBundle({ instrumentation: { jarSha256: other } })), /核心 JAR/);
    failsClosed(run(writeBundle({ manifest: { jarSha256: other } })), /核心 JAR/);
    failsClosed(run(writeBundle({ registry: { jarSha256: other }, instrumentation: { jarSha256: other }, manifest: { jarSha256: other },
        plugins: [{ name: 'Slimefun', enabled: true, sha256: other }, { name: 'Demo', enabled: true, sha256: jars.addon }] })), /jarSha256/);
});

test('changed files, incomplete captures and wrong addon jars fail', () => {
    for (const name of ['registry.json', 'instrumentation.json']) failsClosed(run(writeBundle({ tamper: name })), /長度或雜湊/);
    failsClosed(run(writeBundle({ manifest: { files: [] } })), /檔案清單/);
    failsClosed(run(writeBundle({ instrumentation: { truncated: true } })), /不完整/);
    failsClosed(run(writeBundle({ instrumentation: { sourceCommit: 'other' } })), /核心版本/);
    const slimefun = { name: 'Slimefun', enabled: true, sha256: jars.core }, demo = { name: 'Demo', enabled: true, sha256: jars.addon };
    for (const plugins of [[slimefun], [slimefun, { ...demo, enabled: false }], [slimefun, { ...demo, sha256: sha('x') }], [slimefun, demo, demo]])
        failsClosed(run(writeBundle({ plugins })), /Demo 的 JAR/);
    failsClosed(run({ directory: folder(), manifestSha256: 'x' }), /缺少可解析/);
    assert.throws(() => run(good, {}, { snapshotFile: 'x' }), /只能擇一/);
});

test('version stack limits come from the pinned table and unknown limits are never sixty-four', () => {
    assert.deepEqual(recipeOf('HONEY').ingredients.map(entry => [entry.id, entry.qty]), [['minecraft:honey_bottle', 16]]);
    assert.equal(recipeOf('STONE').ingredients[0].qty, 64);
    assert.equal(recipeOf('FOREIGN'), undefined);
    assert.throws(() => run(good, { materialTable: { stackSizes: 'stacks.json', serverJarSha256: 'different' } }), /伺服器版本不符/);
});

test('generated accessors, version checks and list streams evaluate like the source', () => {
    assert.equal(recipeOf('OPTION').ingredients[0].qty, 7);
    assert.ok(recipeOf('VERSIONED'));
    assert.equal(recipeOf('STREAM').ingredients[0].qty, 2);
    const unknown = run(good, { minecraftVersionConstant: undefined });
    assert.equal(unknown.items.some(item => item.id === 'slimefun:VERSIONED' && item.recipes.some(recipe => recipe.status === 'READY')), false);
});

test('a registered item whose recipe yields another identity keeps both identities and providers', () => {
    assert.deepEqual(recipeOf('ESSENCE').product, { id: 'minecraft:diamond', qty: 2, provider: 'minecraft' });
    assert.deepEqual(recipeOf('CROSS').product, { id: 'slimefun:DUST', qty: 8, provider: 'slimefun5' });
    assert.equal(recipeOf('STONE').product, undefined);
});

test('stack limits read from bytecode refuse calls they do not understand', () => {
    const line = (...lines) => lines.join('\n');
    const register = '1: invokestatic #1 // Method registerItem:(Ljava/lang/String;Lnet/minecraft/world/item/Item$Properties;)Lnet/minecraft/world/item/Item;';
    const property = (name, type) => '1: invokevirtual #1 // Method net/minecraft/world/item/Item$Properties.' + name + ':(' + type + ')Lnet/minecraft/world/item/Item$Properties;';
    const { sizes, unresolved } = parseItems(line(
        '0: ldc #1 // String plain', register,
        '0: ldc #1 // String bottle', '1: bipush 16', property('stacksTo', 'I'), register,
        '0: ldc #1 // String tool', '1: sipush 250', property('durability', 'I'), register,
        '0: ldc #1 // String odd', property('somethingNew', 'I'), register,
        '0: ldc #1 // String computed', '1: getstatic #4 // Field X:I', property('stacksTo', 'I'), register));
    assert.deepEqual(sizes, { bottle: 16, plain: 64, tool: 1 });
    assert.deepEqual(unresolved, { computed: 'stacksTo', odd: 'somethingNew' });
});

test('adapters load one file per addon and reject collisions, missing fields and unknown hooks', () => {
    const root = folder();
    const write = (name, content) => fs.writeFileSync(path.join(root, name), 'module.exports = ' + content + ';');
    const complete = id => JSON.stringify(profileFor(null, { providerId: id, registryEvidence: null }));
    write('alpha.js', '{ profile: ' + complete('alpha') + ', adapter: { nonRecipe: { Lamp: "x" } } }');
    assert.deepEqual(Object.keys(loadAdapters(root, {}).profiles), ['alpha']);
    assert.throws(() => loadAdapters(root, { alpha: {} }), /重複/);
    write('beta.js', '{ profile: ' + complete('alpha') + ' }');
    assert.throws(() => loadAdapters(root, {}), /檔名與 providerId/);
    fs.rmSync(path.join(root, 'beta.js'));
    write('gamma.js', '{ profile: ' + complete('gamma') + ', adapter: { bypass: true } }');
    assert.throws(() => loadAdapters(root, {}), /未定義的 adapter 接口/);
    fs.rmSync(path.join(root, 'gamma.js'));
    write('delta.js', '{ profile: { providerId: "delta" } }');
    assert.throws(() => loadAdapters(root, {}), /缺少欄位/);
});

test('adapter processes need a matching method lock', () => {
    const vm = { classOf: name => loaded[0].ast.classes.find(cls => cls.name === name), events: [], sinkCalls: [], observed: [], coreItemIds: () => new Set() };
    const adapter = { derive: ({ locked, emit }) => { if (locked('Demo.harvest')) emit({ mechanism: 'HARVEST', inputs: [], outputs: [{ id: 'minecraft:stone', qty: 1 }] }); } };
    const hash = methodHash(vm, 'Demo.harvest');
    const extract = methodLocks => extractProcesses({ vm, profile: { providerId: 'demo', shapeLocks: {}, methodLocks }, events: [], adapter });
    assert.equal(extract({ 'Demo.harvest': hash }).processes.length, 1);
    const changed = extract({ 'Demo.harvest': '0000' });
    assert.equal(changed.processes.length, 0);
    assert.equal(changed.holds[0].code, 'EXECUTOR_SHAPE_CHANGED');
    assert.equal(extract({}).processes.length, 0);
});

test('actual config files must match the pinned bytes and every value used', () => {
    assert.deepEqual([...flattenYaml("options:\n  speed: 5 # note\n  'quoted key': \"a b\"\nflag: true\n")], [['options.speed', 5], ['options.quoted key', 'a b'], ['flag', true]]);
    const root = folder(), text = 'options:\n  speed: 5\n';
    fs.writeFileSync(path.join(root, 'config.yml'), text);
    const profile = (config, hash = sha(text)) => ({ configFiles: [{ file: 'config.yml', sha256: hash }], config });
    assert.equal(bindConfig(profile({ 'options.speed': 5 }), root).bound, true);
    assert.equal(bindConfig(profile({ 'options.speed': 6 }), root).bound, false);
    assert.equal(bindConfig(profile({ 'options.other': 1 }), root).bound, false);
    assert.equal(bindConfig(profile({ 'options.speed': 5 }, sha('x')), root).bound, false);
    assert.equal(bindConfig({ config: {} }, root).bound, false);
});

function compiled(body) {
    const root = folder(), out = path.join(root, 'out');
    fs.mkdirSync(path.join(root, 'demo'));
    fs.writeFileSync(path.join(root, 'demo', 'Sample.java'), body);
    execFileSync('javac', ['-encoding', 'UTF-8', '-d', out, path.join(root, 'demo', 'Sample.java')], { windowsHide: true });
    return fs.readdirSync(path.join(out, 'demo')).map(name => parseClass(fs.readFileSync(path.join(out, 'demo', name))));
}
const sample = (qty, name, call = 'trim', field = 'A') => 'package demo; class Sample { static String A = "a"; static String B = "b"; private int secret() { return 41; }\n' +
    'Object[] make(int n) { Runnable r = () -> System.out.println(n + "' + name + '" + ' + field + '); return new Object[] {"x".' + call + '(), new int[] {' + qty + ', 2}, Sample.' + field + '}; } }';

test('jar parity compares names, amounts, constants and calls in both directions', () => {
    const { root, commit } = repository([['demo/Sample.java', sample(32, 'copper')]]);
    const [source] = loadSources({ commit, sourcePrefix: 'src', libraries: [], core: { commit, sourcePrefix: 'src' } }, { addon: root, core: root });
    const verdict = body => compare(source.ast, compiled(body)).verdict;
    assert.equal(verdict(sample(32, 'copper')), 'STRUCTURAL_MATCH');
    for (const changed of [sample(64, 'copper'), sample(32, 'tin'), sample(32, 'copper', 'strip'), sample(32, 'copper', 'trim', 'B')])
        assert.equal(verdict(changed), 'DIFFERENT');
    assert.equal(compare(source.ast, [...compiled(sample(32, 'copper')), { ...compiled(sample(32, 'copper'))[0], name: 'demo/Added' }]).verdict, 'DIFFERENT');
});

test('parity evidence is accepted only for the pinned file, commit, jar and verdict', () => {
    const root = folder(), jar = path.join(root, 'a.jar'), file = path.join(root, 'p.json');
    fs.writeFileSync(jar, 'addon-jar');
    const evidence = { schema: 'OB-SF Addon Parity 1', addon: 'demo', commit: 'c', jarSha256: jars.addon, verdict: 'STRUCTURAL_MATCH', files: [{ file: 'A.java', status: 'MATCH' }] };
    const bind = change => {
        const text = JSON.stringify({ ...evidence, ...change });
        fs.writeFileSync(file, text);
        return bindParity({ providerId: 'demo', commit: 'c', jar: { commit: 'c', sha256: jars.addon, structuralParitySha256: sha(text) } }, jar, file);
    };
    assert.deepEqual(bind({}), { bound: true, failures: [], level: 'JAR_SOURCE_PARITY_VERIFIED', notPackaged: [] });
    const files = (...states) => ({ files: states.map((status, index) => ({ file: index + '.java', status })) });
    assert.equal(bind(files('MATCH', 'PARTIAL')).level, 'JAR_SOURCE_PARITY_PARTIAL');
    assert.equal(bind(files()).level, 'JAR_SOURCE_PARITY_PARTIAL');
    assert.deepEqual([bind(files('MATCH', 'NOT_PACKAGED')).level, bind(files('MATCH', 'NOT_PACKAGED')).notPackaged], ['JAR_SOURCE_PARITY_VERIFIED', ['1.java']]);
    for (const change of [{ verdict: 'DIFFERENT' }, { commit: 'd' }, { jarSha256: 'x' }, { addon: 'other' }, { schema: 'x' }]) assert.equal(bind(change).bound, false);
    assert.equal(bindParity({ providerId: 'demo', commit: 'c', jar: { commit: 'c', sha256: jars.addon } }, jar, file).bound, false);
});
