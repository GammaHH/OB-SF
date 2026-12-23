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
const { assemble } = require(modules + '/addon_forward_normalize.js');
const { extractProcesses } = require(modules + '/addon_forward_processes.js');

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
const snapshotOf = (id, qty) => ({ items: [{ id, addon: 'Demo', recipeType: 'slimefun:enhanced_crafting_table',
    ingredients: [stackRecord('minecraft:stone', qty), null, null, null, null, null, null, null, null],
    recipeOutput: stackRecord('minecraft:stone', 1, id) }] });
const normalize = ({ vm, profile }, snapshot) => assemble({ events: vm.events, profile, coreIds: vm.coreItemIds(),
    source: { repository: 'demo', commit: profile.commit, pluginName: 'Demo' }, snapshot, diagnostics: [] });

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

const { verify } = require(bio + '/scripts/verify-addon-processing-probe.cjs');

function probeCase({ speed = 3, sha = 'jar', chance = 3, weight = 1 } = {}) {
    const process = (machine, mechanism, extra) => ({ machine: 'slimefun:' + machine, mechanism, inputs: [], timing: { ticks: 8 }, ...extra });
    const candidates = { addon: 'infinityexpansion', inputs: { jar: { sha256: 'jar' } }, processes: [
        process('GENERATOR', 'GENERATION', { outputs: [{ id: 'minecraft:sand', qty: 3 }] }),
        process('PRESS', 'ITEM_CONVERSION', { inputs: [{ id: 'minecraft:sand', qty: 4 }], outputs: [{ id: 'minecraft:glass', qty: 1 }] }),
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

const sources = process.env.OBSF_ADDON_SOURCES;
const snapshotFile = process.env.OBSF_ADDON_SNAPSHOT;
const coreRoot = process.env.OBSF_ADDON_CORE;

test('pinned addon sources replay deterministically against the registry snapshot',
    { skip: !(sources && snapshotFile && coreRoot) && 'set OBSF_ADDON_SOURCES, OBSF_ADDON_SNAPSHOT and OBSF_ADDON_CORE' }, () => {
        const script = path.join(__dirname, bio, 'scripts', 'addon-forward.cjs');
        const run = addon => {
            const out = fs.mkdtempSync(path.join(os.tmpdir(), 'obsf-forward-replay-'));
            try {
                execFileSync(process.execPath, [script, '--addon=' + addon, '--sources=' + sources, '--core-root=' + coreRoot,
                    '--snapshot=' + snapshotFile, '--out=' + out], { windowsHide: true });
                return fs.readFileSync(path.join(out, addon + '.candidates.json'), 'utf8');
            } finally { fs.rmSync(out, { recursive: true, force: true }); }
        };
        for (const [addon, items, processes] of [['infinityexpansion', 146, 263], ['dynatech', 123, 547]]) {
            const text = run(addon);
            assert.equal(run(addon), text);
            const result = JSON.parse(text);
            assert.equal(result.reconciliation.filter(entry => entry.status === 'MATCH').length, items);
            assert.equal(result.reconciliation.length, items);
            assert.equal(result.processes.length, processes);
        }
    });
