const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const bio = '../../BIO engine';
const modules = bio + '/BIO 相關模組/Slimefun解析器模塊';
const { loadSources } = require(bio + '/scripts/lib/addon-forward-load.cjs');
const { createVm } = require(modules + '/addon_vm.js');
const { assemble, bindSnapshot } = require(modules + '/addon_forward_normalize.js');
const { extractProcesses, families } = require(modules + '/addon_forward_processes.js');

const base = 'io.github.thebusybiscuit.slimefun5';
const java = (pkg, name, body, head = 'class ' + name) => [pkg.replaceAll('.', '/') + '/' + name + '.java',
    'package ' + pkg + ';\npublic ' + head + ' {\n' + body + '\n}\n'];

const coreFiles = [
    java(base + '.api.items', 'SlimefunItem',
        'public SlimefunItem(ItemGroup g, SlimefunItemStack i, RecipeType t, ItemStack[] r) {}\n' +
        'public SlimefunItem(ItemGroup g, SlimefunItemStack i) {}'),
    java(base + '.api.recipes', 'RecipeType',
        'public static final RecipeType ENHANCED_CRAFTING_TABLE = new RecipeType(new NamespacedKey(null, "enhanced_crafting_table"), SlimefunItems.TABLE);'),
    java(base + '.implementation', 'SlimefunItems', ['TABLE', 'FLOUR'].map(id =>
        'public static final SlimefunItemStack ' + id + ' = new SlimefunItemStack("' + id + '", null);').join('\n'))
];

const libraryFiles = [
    java('lib', 'MachineBlock',
        'private int ticksPerOutput;\n' +
        'public MachineBlock(SlimefunItemStack i) { super(null, i, RecipeType.ENHANCED_CRAFTING_TABLE, slots()); }\n' +
        'private static ItemStack[] slots() { return new ItemStack[] {new ItemStack(Material.STONE), null, null, null, null, null, null, null, null}; }\n' +
        'public MachineBlock ticksPerOutput(int t) { ticksPerOutput = t; return this; }\n' +
        'public MachineBlock addRecipe(ItemStack output, ItemStack... inputs) { return this; }\n' +
        'public void addRecipesFrom(MachineType type) { type.sendRecipesTo((in, out) -> addRecipe(out, in)); }',
        'class MachineBlock extends SlimefunItem'),
    java('lib', 'MachineType',
        'private final List<BiConsumer> callbacks = new ArrayList<>();\n' +
        'public MachineType() { super(new NamespacedKey(null, "press"), null); }\n' +
        'public void register(ItemStack[] recipe, ItemStack result) { callbacks.forEach(c -> c.accept(recipe, result)); }\n' +
        'public void sendRecipesTo(BiConsumer callback) { callbacks.add(callback); }',
        'class MachineType extends RecipeType')
];

const grid = material => 'new ItemStack[] {new ItemStack(Material.' + material + ', 2), null, null, null, null, null, null, null, null}';
const register = (id, type, material) =>
    'new SlimefunItem(null, new SlimefunItemStack("' + id + '", null), ' + type + ', ' + grid(material) + ').register(this);';

const addonFiles = generator => [
    java('demo', 'Items', 'public static class Keys { public static final String PLATE = "PLATE"; }'),
    java('demo', 'Shapes', 'public static class Keys { public static final String PLATE = Items.Keys.PLATE; }'),
    java('demo', 'Mode', 'FAST { int value() { return 2; } };\nint value() { return 1; }', 'enum Mode'),
    java('demo', 'MaterialGenerator',
        'private int speed = 3;\nprivate Material material = Material.SAND;\n' +
        'public MaterialGenerator(SlimefunItemStack i) { super(null, i, RecipeType.ENHANCED_CRAFTING_TABLE, ' + grid('DIRT') + '); }\n' +
        'protected boolean process() { ' + generator + ' }',
        'class MaterialGenerator extends SlimefunItem'),
    java('demo', 'Scale', 'void accept(float value);', 'interface Scale'),
    java('demo', 'Count', 'void accept(int value);', 'interface Count'),
    java('demo', 'Source', 'float get();', 'interface Source'),
    java('demo', 'Ratio', 'private float share;\n' +
        'public Ratio(SlimefunItemStack i) { super(null, i); }\n' +
        'public Ratio chance(float chance) { share = 1 / chance; return this; }\n' +
        'private float nine() { return 9; }\n' +
        'public Ratio others(Scale scale) {\n' +
        '    returned = 1 / nine();\n' +
        '    float local = 1; local = 9; reassigned = 1 / local;\n' +
        '    float later; later = 9; deferred = 1 / later;\n' +
        '    float[] listed = new float[] {9}; arrayed = 1 / listed[0];\n' +
        '    Scale typed = (float value) -> { lambda = 1 / value; };\n' +
        '    typed.accept(9);\n' +
        '    int whole = 9; whole /= 2.0f; truncated = whole;\n' +
        '    Scale implicit = value -> { inferred = 1 / value; };\n' +
        '    implicit.accept(9);\n' +
        '    Count counted = value -> { halved = value / 2; };\n' +
        '    counted.accept(9);\n' +
        '    Source source = () -> 9; produced = 1 / source.get();\n' +
        '    Missing missing = value -> { guessed = 1 / value; };\n' +
        '    missing.accept(9); return this;\n' +
        '}\n' +
        'private float returned; private float reassigned; private float deferred; private float arrayed; private float lambda; private int truncated; private float inferred; private int halved; private float produced; private float guessed;', 'class Ratio extends SlimefunItem'),
    java('demo', 'Demo', [
        'public static final MachineType PRESS = new MachineType();',
        'public void onEnable() {',
        '    MachineBlock press = new MachineBlock(new SlimefunItemStack("PRESS", null)).ticksPerOutput(5);',
        '    press.register(this);',
        '    press.addRecipe(new ItemStack(Material.GLASS), new ItemStack(Material.SAND, 4));',
        '    press.addRecipesFrom(PRESS);',
        '    ' + register('LATE_PRESSED', 'PRESS', 'COBBLESTONE'),
        '    ' + register('PLAIN', 'RecipeType.ENHANCED_CRAFTING_TABLE', 'STONE'),
        '    ' + register('FLOUR', 'RecipeType.ENHANCED_CRAFTING_TABLE', 'WHEAT'),
        '    if (config.flag()) { ' + register('OPTIONAL', 'RecipeType.ENHANCED_CRAFTING_TABLE', 'STONE') + ' }',
        '    ' + register('" + Shapes.Keys.PLATE + "', 'RecipeType.ENHANCED_CRAFTING_TABLE', 'STONE'),
        '    new SlimefunItem(null, new SlimefunItemStack("BARE", null)).register(this);',
        '    new MaterialGenerator(new SlimefunItemStack("GENERATOR", null)).register(this);',
        '    new Ratio(new SlimefunItemStack("RATIO", null)).chance(9).others(null).register(this);',
        '    Unknown.sideEffect();',
        '}'
    ].join('\n'))
];

function repository(files) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'obsf-forward-fixture-'));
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

function parse(generator = 'return true;') {
    const addon = repository(addonFiles(generator));
    const library = repository(libraryFiles);
    const core = repository(coreFiles);
    const profile = {
        providerId: 'demo', commit: addon.commit, sourcePrefix: 'src',
        libraries: [{ name: 'library', commit: library.commit, sourcePrefix: 'src' }],
        core: { commit: core.commit, sourcePrefix: 'src' }, locales: ['en'], config: {}, calls: {}
    };
    try {
        const sources = loadSources(profile, { addon: addon.root, library: library.root, core: core.root });
        const vm = createVm({ sources, profile, sinks: [{ owner: 'MachineBlock', method: 'addRecipe' }],
            materials: new Set(['stone', 'sand', 'glass', 'dirt', 'wheat', 'cobblestone'].map(name => 'minecraft:' + name)) });
        vm.run('Demo', 'onEnable');
        return { vm, profile };
    } finally {
        for (const value of [addon, library, core]) fs.rmSync(value.root, { recursive: true, force: true });
    }
}

const stackRecord = (material, amount, slimefunId = null) => ({ material, amount, slimefunId });
const snapshotOf = (id, qty) => ({ items: [{ id, state: 'ENABLED', addon: 'Demo', recipeType: 'slimefun:enhanced_crafting_table',
    ingredients: [stackRecord('minecraft:stone', qty), null, null, null, null, null, null, null, null],
    recipeOutput: stackRecord('minecraft:stone', 1, id) }] });
const normalize = ({ vm, profile }, snapshot) => assemble({ events: vm.events, profile, coreIds: vm.coreItemIds(),
    source: { repository: 'demo', commit: profile.commit, pluginName: 'Demo' }, snapshot, snapshotBound: true, diagnostics: [] });

let cached;
const parsed = () => (cached ||= parse());

test('callbacks registered before later items still produce machine recipes', () => {
    const outputs = parsed().vm.sinkCalls.map(call => call.args[0].id);
    assert.deepEqual(outputs, ['minecraft:glass', 'slimefun:LATE_PRESSED']);
});

test('unconfirmed conditions and unevaluated statements are reported, never promoted', () => {
    const run = parsed();
    const result = normalize(run, null);
    const optional = result.items.find(item => item.id === 'slimefun:OPTIONAL');
    assert.equal(optional?.recipes.length || 0, 0);
    assert.ok(optional?.acquisition.includes('CONDITIONAL') || run.vm.diagnostics.some(entry => entry.code === 'UNEXPANDED_REGISTRATION'));
    assert.ok(run.vm.diagnostics.some(entry => entry.code === 'UNEVALUATED_STATEMENT'));
});

test('core item ids cannot be taken over by the addon', () => {
    const result = normalize(parsed(), null);
    assert.ok(result.diagnostics.some(entry => entry.code === 'PROVIDER_ID_COLLISION' && entry.itemId === 'slimefun:FLOUR'));
    assert.ok(!result.items.some(item => item.id === 'slimefun:FLOUR'));
});

test('two-argument items and qualified nested constants resolve to their declared values', () => {
    const run = parsed();
    const ids = run.vm.events.map(event => event.id);
    assert.ok(ids.includes('slimefun:BARE'));
    assert.equal(run.vm.events.find(event => event.id === 'slimefun:BARE').recipeType.key, 'slimefun:null');
    assert.ok(ids.includes('slimefun:PLATE'));
});

test('registry reconciliation detects a single changed quantity', () => {
    const run = parsed();
    const status = qty => normalize(run, snapshotOf('PLAIN', qty)).reconciliation.find(entry => entry.id === 'slimefun:PLAIN').status;
    assert.equal(status(2), 'MATCH');
    assert.equal(status(3), 'MISMATCH');
});

test('registry evidence needs a bound environment and one enabled record with an output', () => {
    const environment = { schemaVersion: 1, sf5Commit: 'abc', jarSha256: 'jar', minecraftVersion: '26.1.2', paperBuild: 'paper', phase: 'postsetup' };
    const good = { ...environment };
    assert.equal(bindSnapshot(good, environment).bound, true);
    for (const bad of [{ sf5Commit: '000' }, { jarSha256: undefined }, { phase: 'enable' }, { phase: undefined }]) {
        assert.equal(bindSnapshot({ ...good, ...bad }, environment).bound, false, JSON.stringify(bad));
    }
    const run = parsed();
    const check = (change, bound = true) => {
        const snapshot = snapshotOf('PLAIN', 2);
        change(snapshot);
        const result = assemble({ events: run.vm.events, profile: run.profile, coreIds: run.vm.coreItemIds(), snapshot, snapshotBound: bound,
            source: { repository: 'demo', commit: run.profile.commit, pluginName: 'Demo' }, diagnostics: [] });
        const evidence = result.items.find(item => item.id === 'slimefun:PLAIN').recipes[0].evidence;
        return [result.reconciliation.find(entry => entry.id === 'slimefun:PLAIN').status, evidence.includes('REGISTRATION_VERIFIED')];
    };
    assert.deepEqual(check(() => {}), ['MATCH', true]);
    assert.deepEqual(check(() => {}, false), ['UNBOUND', false]);
    assert.deepEqual(check(value => { value.items[0].addon = 'Slimefun'; }), ['WRONG_PROVIDER', false]);
    assert.deepEqual(check(value => { delete value.items[0].addon; }), ['WRONG_PROVIDER', false]);
    assert.deepEqual(check(value => { value.items[0].state = 'DISABLED'; }), ['NOT_ENABLED', false]);
    assert.deepEqual(check(value => { value.items[0].recipeOutput = null; }), ['MISMATCH', false]);
    assert.deepEqual(check(value => { value.items.push({ ...value.items[0] }); }), ['DUPLICATE_RECORD', false]);
});

test('machine block routes state partial-push loss and the shared matching key', () => {
    const route = itemIds => extractProcesses({ ...parsed(), itemIds }).processes
        .find(process => process.mechanism === 'ITEM_CONVERSION' && process.outputs[0].id === 'minecraft:glass');
    const shared = route(new Set(['slimefun:SAND']));
    assert.equal(shared.outputPolicy, 'PARTIAL_PUSH_CONSUMES_ALL');
    assert.deepEqual(shared.inputs, [{ id: 'minecraft:sand', qty: 4, consumed: true, matchKey: 'SAND', acceptsAlso: ['slimefun:SAND'] }]);
    assert.equal(route(new Set()).inputs[0].acceptsAlso, undefined);
});

test('processing families stay held until the executor body matches its lock', () => {
    const first = parsed();
    const open = extractProcesses(first);
    assert.ok(open.holds.some(hold => hold.code === 'EXECUTOR_SHAPE_CHANGED'));
    assert.ok(!open.processes.some(process => process.machine === 'slimefun:GENERATOR'));

    const locked = { ...first.profile, shapeLocks: { MaterialGenerator: open.shapes.MaterialGenerator } };
    const accepted = extractProcesses({ vm: first.vm, profile: locked }).processes.find(process => process.machine === 'slimefun:GENERATOR');
    assert.deepEqual(accepted.outputs, [{ id: 'minecraft:sand', qty: 3 }]);

    const mutated = parse('return false;');
    const rejected = extractProcesses({ vm: mutated.vm, profile: locked });
    assert.ok(rejected.holds.some(hold => hold.machine === 'slimefun:GENERATOR' && hold.code === 'EXECUTOR_SHAPE_CHANGED'));
    assert.ok(!rejected.processes.some(process => process.machine === 'slimefun:GENERATOR'));
});

const { verify, NOT_COMPARABLE } = require(bio + '/scripts/verify-addon-processing-probe.cjs');

function probeCase({ speed = 3, sha = 'jar', chance = 3, weight = 1 } = {}) {
    const process = (machine, mechanism, extra) => ({ machine: 'slimefun:' + machine, mechanism, inputs: [], timing: { ticks: 8 }, ...extra });
    const candidates = { addon: 'infinityexpansion', inputs: { jar: { sha256: 'jar' } }, processes: [
        process('GENERATOR', 'GENERATION', { outputs: [{ id: 'minecraft:sand', qty: 3 }] }),
        process('PRESS', 'ITEM_CONVERSION', { keyedBy: 'SLIMEFUN_ID_OR_MATERIAL_NAME', inputs: [{ id: 'minecraft:sand', qty: 4 }], outputs: [{ id: 'minecraft:glass', qty: 1 }] }),
        process('CHAMBER', 'RANDOM_GENERATION', { variant: 'slimefun:CARD',
            outputs: [{ id: 'minecraft:bone', qty: 1, weight: 1 }, { id: 'minecraft:arrow', qty: 1, weight: 1 }] })
    ] };
    const item = (id, name, fields) => ({ id, addon: 'InfinityExpansion', className: 'demo.' + name, fields });
    const dump = { schema: 'OB-SF Addon Processing Probe 1', jarSha256: { InfinityExpansion: sha }, statics: {}, items: [
        item('GENERATOR', 'MaterialGenerator', { speed, material: 'minecraft:sand' }),
        item('PRESS', 'MachineBlock', { ticksPerOutput: 8, recipes: [{ class: 'demo.MachineBlockRecipe', strings: ['SAND'],
            amounts: [chance + 1], output: { id: 'minecraft:glass', qty: 1 } }] }),
        item('CHAMBER', 'MobSimulationChamber', {}),
        item('CARD', 'MobDataCard', { drops: { weighted: { map: [
            { key: { id: 'minecraft:bone', qty: 1 }, value: 0.5 }, { key: { id: 'minecraft:arrow', qty: 1 }, value: 0.5 * weight }] } } })
    ] };
    return verify(dump, candidates);
}

test('probe verifier matches identical registrations and never reports execution evidence', () => {
    const result = probeCase();
    assert.deepEqual(result.summary, { MATCH: 3 });
    assert.equal(result.evidenceLevel, 'REGISTRATION_ONLY');
});

test('probe verifier rejects changed quantity, weight and jar binding', () => {
    assert.deepEqual(probeCase({ speed: 4 }).summary, { MATCH: 2, MISMATCH: 1 });
    assert.deepEqual(probeCase({ chance: 4 }).summary, { MATCH: 2, MISMATCH: 1 });
    assert.deepEqual(probeCase({ weight: 2 }).summary, { MATCH: 2, MISMATCH: 1 });
    assert.deepEqual(probeCase({ sha: 'other' }).summary, { BINDING_FAIL: 3 });
});

test('integer arguments to float parameters do not use integer division', () => {
    const ratio = parsed().vm.events.find(event => event.id === 'slimefun:RATIO');
    for (const name of ['share', 'returned', 'reassigned', 'deferred', 'arrayed', 'lambda']) {
        assert.ok(Math.abs(ratio.object.fields.get(name).value - 1 / 9) < 1e-6, name);
    }
    assert.equal(ratio.object.fields.get('truncated'), 4);
    for (const name of ['inferred', 'produced']) assert.ok(Math.abs(ratio.object.fields.get(name).value - 1 / 9) < 1e-6, name);
    assert.equal(ratio.object.fields.get('halved'), 4);
    assert.equal(ratio.object.fields.get('guessed').constructor.name, 'Unknown');
    assert.ok(parsed().vm.diagnostics.some(entry => entry.code === 'LAMBDA_PARAM_TYPE_UNRESOLVED'));
});

const drop = (id, qty, weight) => [{ k: 'item', id, qty }, weight];
const fields = values => ({ fields: new Map(Object.entries(values)) });
const card = { id: 'slimefun:CARD', uncertain: [], source: null, stack: { id: 'slimefun:CARD', qty: 1 },
    slots: { k: 'array', values: [{ k: 'item', id: 'slimefun:GEM', qty: 16 }, { k: 'item', id: 'slimefun:GEM', qty: 16 }] },
    object: { type: 'MobDataCard', cls: { fake: true, layer: 'dependency' }, ...fields({ tier: fields({ energy: 300, xp: 2 }),
        drops: { k: 'randomized', entries: [drop('slimefun:GEM', 1, 3), drop('slimefun:ESSENCE', 1, 1), drop('slimefun:ESSENCE', 1, 1)] } }) } };
const crossMachines = { MobDataCard: { provider: 'infinityexpansion', infuser: 'slimefun:INFUSER', chamber: 'slimefun:CHAMBER', energy: 150, interval: 20, requiredCharge: 20000 } };

function extractCards({ events = [card], profile = {}, snapshot = null } = {}) {
    const { vm, profile: base } = parsed();
    const stub = { ...vm, sinkCalls: [], observed: [], chainOf: cls => (cls?.fake ? [] : vm.chainOf(cls)) };
    return extractProcesses({ vm: stub, events, snapshot, profile: { ...base, ...profile } });
}

test('dependent data cards reach the other addon machines with weights and provider', () => {
    const result = extractCards({ profile: { crossMachines } });
    const [infuser, chamber] = result.processes.filter(process => process.crossProvider);
    assert.deepEqual(infuser.inputs, [{ id: 'slimefun:GEM', qty: 32, consumed: true, provider: 'infinityexpansion' }]);
    assert.deepEqual([infuser.requiredCharge, infuser.chargeAfterCraft, infuser.matching], [20000, 0, 'SLOTWISE']);
    assert.ok(infuser.limits.includes('成功合成後電量清空'));
    assert.ok(chamber.limits.includes('輸出無空間時該次結果遺失'));
    assert.equal(chamber.inputs[0].provider, 'demo');
    assert.equal(chamber.energyPerTick, 450);
    assert.equal(chamber.deviceProvider, 'infinityexpansion');
    assert.deepEqual(chamber.outputs.map(output => [output.id, output.probability]), [['slimefun:GEM', 0.75], ['slimefun:ESSENCE', 0.25]]);
    assert.equal(extractCards({ events: [], profile: { crossMachines } }).processes.filter(process => process.crossProvider).length, 0);
    assert.equal(extractCards().processes.filter(process => process.crossProvider).length, 0);
});

test('registrations from another provider are held, not silently dropped', () => {
    const held = addon => extractCards({ profile: { providerId: 'demo', pluginName: 'Demo' },
        snapshot: { items: [{ id: 'X', addon, recipeType: 'demo:press' }] } }).holds.filter(hold => hold.code === 'CROSS_PROVIDER_REGISTRATION').length;
    assert.equal(held('Other'), 1);
    assert.equal(held('Demo'), 0);
});

test('block transforms keep weight apart from the single placed block', () => {
    const emitted = [];
    const set = { k: 'randomized', entries: [drop('minecraft:coal_ore', 3, 3), drop('slimefun:ROCK', 1, 1), drop('slimefun:ROCK', 1, 1)] };
    families.Orechid({ vm: { staticValue: () => ({ k: 'map', entries: new Map([['stone', [{ k: 'mat', name: 'stone' }, set]]]) }) },
        object: fields({}), emit: process => emitted.push(process) });
    assert.deepEqual(emitted[0].outputs.map(output => [output.id, output.qty, output.weight, output.probability]),
        [['minecraft:coal_ore', 1, 3, 0.75], ['slimefun:ROCK', 1, 1, 0.25]]);
});

const sources = process.env.OBSF_ADDON_SOURCES;
const snapshotFile = process.env.OBSF_ADDON_SNAPSHOT;
const coreRoot = process.env.OBSF_ADDON_CORE;
const jars = process.env.OBSF_ADDON_JARS;

function quarryCase(change = () => {}) {
    const route = (variant, outputs) => ({ machine: 'slimefun:QUARRY', mechanism: 'RANDOM_GENERATION', inputs: [], timing: { ticks: 10 },
        ...(variant ? { variant } : {}), outputs: outputs.map(([id, probability]) => ({ id, qty: 2, probability })) });
    const candidates = { addon: 'infinityexpansion', inputs: { jar: { sha256: 'jar' } }, processes: [
        route(null, [['minecraft:cobblestone', 0.5], ['minecraft:coal', 0.25], ['minecraft:iron_ingot', 0.25]]),
        route('slimefun:QUARRY_OSCILLATOR_COAL', [['minecraft:cobblestone', 0.5], ['minecraft:coal', 0.375], ['minecraft:iron_ingot', 0.125]])] };
    const item = (id, name, fields) => ({ id, addon: 'InfinityExpansion', className: 'demo.' + name, fields });
    const dump = { schema: 'OB-SF Addon Processing Probe 1', jarSha256: { InfinityExpansion: 'jar' }, statics: {}, failures: [], items: [
        item('QUARRY', 'Quarry', { speed: 2, chance: 2, outputs: ['minecraft:coal', 'minecraft:iron_ingot'] }),
        item('QUARRY_OSCILLATOR_COAL', 'Oscillator', { chance: 0.5 })] };
    change(dump, candidates);
    return Object.keys(verify(dump, candidates).summary)[0];
}

test('probe verifier rejects wrong namespace, duplicates, field failures and quarry variants', () => {
    assert.equal(quarryCase(), 'MATCH');
    assert.equal(quarryCase(dump => { dump.items[0].fields.outputs[1] = 'slimefun:IRON_INGOT'; }), 'MISMATCH');
    assert.equal(quarryCase(dump => { dump.items.unshift({ ...dump.items[0] }); }), 'DUPLICATE_IN_DUMP');
    assert.equal(quarryCase(dump => { dump.failures.push('QUARRY.speed: IllegalAccessException'); }), 'UNREADABLE');
    assert.equal(quarryCase(dump => { dump.items[0].fields.outputs.push('minecraft:coal'); }), 'MISMATCH');
    assert.equal(quarryCase(dump => { dump.items.pop(); }), 'MISMATCH');
    assert.equal(quarryCase((dump, candidates) => {
        const { outputs } = candidates.processes[0];
        outputs[1] = { ...outputs[2] };
    }), 'MISMATCH');
    assert.equal(quarryCase((dump, candidates) => { candidates.processes[1].outputs[1].probability = 0.5; }), 'MISMATCH');
    assert.equal(quarryCase(dump => { dump.items[1].fields.chance = 0.25; }), 'MISMATCH');
});

function chamberCase({ cross = false, installed = true, change = () => {}, providerSha = 'ie' } = {}) {
    const route = (machine, card, outputs, extra = {}) => ({ machine: 'slimefun:' + machine, mechanism: 'RANDOM_GENERATION', variant: 'slimefun:' + card,
        inputs: [], timing: { ticks: 20 }, outputs: outputs.map(([id, weight]) => ({ id, qty: 1, weight })), ...extra });
    const own = route('CHAMBER', 'DRAGON_CARD', [['minecraft:bone', 1], ['minecraft:dragon_egg', 0.000001]]);
    const dependent = route('CHAMBER', 'VEX_CARD', [['slimefun:GEM', 1]], { crossProvider: true });
    const candidates = cross
        ? { addon: 'dynatech', inputs: { jar: { sha256: 'dy' }, providerJars: { InfinityExpansion: 'ie' } }, processes: [dependent] }
        : { addon: 'infinityexpansion', inputs: { jar: { sha256: 'ie' } }, processes: [own] };
    const card = (id, addon, outputs) => ({ id, addon, className: 'demo.MobDataCard',
        fields: { drops: { weighted: { map: outputs.map(([key, value]) => ({ key: { id: key, qty: 1 }, value })) } } } });
    const dump = { schema: 'OB-SF Addon Processing Probe 1', jarSha256: { InfinityExpansion: providerSha, DynaTech: 'dy' }, statics: {}, failures: [],
        items: [{ id: 'CHAMBER', addon: 'InfinityExpansion', className: 'demo.MobSimulationChamber', fields: {} },
            card('DRAGON_CARD', 'InfinityExpansion', [['minecraft:bone', 1], ['minecraft:dragon_egg', 0.000001]]),
            ...(installed ? [card('VEX_CARD', 'DynaTech', [['slimefun:GEM', 1]])] : [])] };
    change(dump);
    return verify(dump, candidates).machines[0].status;
}

test('probe verifier keeps tiny weights and compares each provider only with its own data cards', () => {
    assert.equal(chamberCase(), 'MATCH');
    assert.equal(chamberCase({ installed: false }), 'MATCH');
    assert.equal(chamberCase({ change: dump => { dump.items[1].fields.drops.weighted.map[1].value = 0.00001; } }), 'MISMATCH');
    assert.equal(chamberCase({ cross: true }), 'MATCH');
    assert.equal(chamberCase({ cross: true, installed: false }), 'MISMATCH');
    assert.equal(chamberCase({ cross: true, providerSha: 'other' }), 'BINDING_FAIL');
    assert.equal(chamberCase({ cross: true, change: dump => { dump.items[0].addon = 'DynaTech'; } }), 'WRONG_OWNER');
    const clashes = [dump => ({ ...dump.items[0], className: 'demo.Other' }), dump => ({ ...dump.items[2], addon: 'InfinityExpansion' })];
    for (const clash of clashes) for (const place of ['unshift', 'push']) for (const cross of [true, false]) {
        assert.equal(chamberCase({ cross, change: dump => { dump.items[place](clash(dump)); } }), 'DUPLICATE_IN_DUMP');
    }
});

test('the HH procedure names every family the verifier cannot compare', () => {
    const sop = fs.readFileSync(path.join(__dirname, bio, 'Addon Forward HH 執行 SOP.md'), 'utf8');
    for (const name of [...NOT_COMPARABLE, 'choices', 'DROPPED_ITEM_CRAFT']) assert.ok(sop.includes(name), name);
    assert.ok(!/花藥台的登錄配方 \| 是否真的沒有任何裝置/.test(sop));
});

test('pinned addon sources replay deterministically against the registry snapshot',
    { skip: !(sources && snapshotFile && coreRoot && jars) && 'set OBSF_ADDON_SOURCES, OBSF_ADDON_SNAPSHOT, OBSF_ADDON_CORE and OBSF_ADDON_JARS' }, () => {
        const script = path.join(__dirname, bio, 'scripts', 'addon-forward.cjs');
        const run = addon => {
            const out = fs.mkdtempSync(path.join(os.tmpdir(), 'obsf-forward-replay-'));
            try {
                execFileSync(process.execPath, [script, '--addon=' + addon, '--sources=' + sources, '--core-root=' + coreRoot,
                    '--snapshot=' + snapshotFile, '--out=' + out, '--jar=' + path.join(jars, addon === 'dynatech' ? 'DynaTech-1.0.3.9.jar' : 'InfinityExpansion-1.1.3.10.jar'),
                    '--parity=' + path.join(sources, '..', 'parity', 'parity.json')], { windowsHide: true });
                return fs.readFileSync(path.join(out, addon + '.candidates.json'), 'utf8');
            } finally { fs.rmSync(out, { recursive: true, force: true }); }
        };
        for (const [addon, items, processes] of [['infinityexpansion', 146, 333], ['dynatech', 123, 552]]) {
            const text = run(addon);
            assert.equal(run(addon), text);
            const result = JSON.parse(text);
            const committed = JSON.parse(fs.readFileSync(path.join(__dirname, bio, 'Addon Forward', addon + '.candidates.json'), 'utf8'));
            assert.deepEqual(result.processes, committed.processes);
            assert.deepEqual(result.items, committed.items);
            if (addon === 'dynatech') {
                const [vex] = result.processes.filter(process => process.crossProvider && process.machine === 'slimefun:DATA_INFUSER' && process.outputs[0].id === 'slimefun:VEX_DATA_CARD');
                assert.deepEqual([vex.requiredCharge, vex.chargeAfterCraft, vex.inputs.map(input => input.provider)], [20000, 0, ['dynatech', 'dynatech', 'infinityexpansion']]);
                const [running] = result.processes.filter(process => process.variant === 'slimefun:VEX_DATA_CARD');
                assert.equal(running.inputs[0].provider, 'dynatech');
            }
            const listed = new Set(result.localization.map(entry => entry.id));
            for (const process of result.processes) {
                if (process.machine) assert.ok(listed.has(process.machine), process.machine);
                for (const value of [...process.inputs, ...process.outputs].flatMap(entry => entry.choices || [entry])) if (value.id) assert.ok(listed.has(value.id), value.id);
            }
            if (addon === 'infinityexpansion') {
                const expected = [['COPPER', 3000, 'slimefun:COPPER_INGOT'], ['ZINC', 3000, 'slimefun:ZINC_INGOT'], ['TIN', 3000, 'slimefun:TIN_INGOT'], ['ALUMINUM', 3000, 'slimefun:ALUMINUM_INGOT'], ['SILVER', 3000, 'slimefun:SILVER_INGOT'], ['MAGNESIUM', 3000, 'slimefun:MAGNESIUM_INGOT'], ['LEAD', 3000, 'slimefun:LEAD_INGOT'], ['GOLD', 2000, 'minecraft:gold_ingot'], ['IRON', 2000, 'minecraft:iron_ingot'], ['DIAMOND', 500, 'minecraft:diamond'], ['EMERALD', 500, 'minecraft:emerald'], ['NETHERITE', 200, 'minecraft:netherite_ingot'], ['COAL', 1500, 'minecraft:coal'], ['REDSTONE', 1500, 'minecraft:redstone'], ['LAPIS', 1500, 'minecraft:lapis_lazuli'], ['QUARTZ', 1500, 'minecraft:quartz'], ['INFINITY', 100, 'slimefun:INFINITE_INGOT']];
                const infused = result.processes.filter(process => process.machine === 'slimefun:DATA_INFUSER');
                assert.ok(infused.length && infused.every(process => process.requiredCharge === 20000 && process.chargeAfterCraft === 0));
                const singularities = result.processes.filter(process => process.mechanism === 'ACCUMULATION');
                const machines = [...new Set(singularities.map(process => process.machine))];
                assert.equal(machines.length, 2);
                assert.equal(singularities.length, expected.length * machines.length);
                for (const machine of machines) for (const [name, amount, input] of expected) {
                    const route = singularities.find(process => process.machine === machine && process.outputs[0].id === 'slimefun:' + name + '_SINGULARITY');
                    assert.deepEqual([route.inputs[0].id, route.inputs[0].qty], [input, amount], name);
                    if (name === 'COPPER') assert.deepEqual(route.inputs[0].acceptsAlso, ['minecraft:copper_ingot']);
                }
            }
            assert.equal(result.inputs.binding.parity.bound, true);
            assert.ok(result.processes.every(process => process.evidence.includes(result.inputs.binding.parity.level)));
            assert.equal(result.reconciliation.filter(entry => entry.status === 'MATCH').length, items);
            assert.equal(result.reconciliation.length, items);
            assert.equal(result.processes.length, processes);
            const variant = name => result.processes.find(process => process.variant === 'slimefun:' + name);
            if (addon === 'dynatech') {
                assert.equal(variant('VEX_DATA_CARD').energyPerTick, 450);
                assert.equal(variant('VEX_DATA_CARD').outputs.find(output => output.id.endsWith('GHOSTLY_ESSENCE')).probability.toFixed(2), '0.10');
                assert.ok(variant('PHANTOM_DATA_CARD'));
                assert.ok(result.processes.filter(process => process.mechanism === 'BLOCK_TRANSFORM')
                    .every(process => process.outputs.every(output => output.qty === 1)));
            } else {
                assert.equal(variant('SPIDER_DATA_CARD').outputs.find(output => output.id === 'minecraft:spider_eye').probability.toFixed(2), '0.33');
            }
        }
    });
