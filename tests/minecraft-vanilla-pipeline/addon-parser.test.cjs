const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { parseAddon, renderCoverage } = require('../../BIO engine/scripts/addon-parser.cjs');
const { normalizedSource } = require('../../BIO engine/scripts/lib/normalized-source.cjs');
const { generateNormalizedBatch } = require('../../BIO engine/scripts/lib/normalized-bio-generator.cjs');

const base = 'io.github.thebusybiscuit.slimefun5';
const java = (pkg, name, body, head = 'class ' + name) => ['src/' + pkg.replaceAll('.', '/') + '/' + name + '.java',
    'package ' + pkg + ';\npublic ' + head + ' {\n' + body + '\n}\n'];

const coreFiles = [
    java(base + '.api.items', 'SlimefunItem', 'public SlimefunItem(ItemGroup g, SlimefunItemStack i, RecipeType t, ItemStack[] r) {}'),
    java(base + '.api.recipes', 'RecipeType', [
        'public static final RecipeType ENHANCED_CRAFTING_TABLE = new RecipeType(new NamespacedKey(null, "a"), SlimefunItems.TABLE);',
        'public static final RecipeType GRIND_STONE = new RecipeType(new NamespacedKey(null, "b"), SlimefunItems.STONE);',
        'public static final RecipeType GOLD_PAN = new RecipeType(new NamespacedKey(null, "c"), SlimefunItems.STONE);'
    ].join('\n')),
    java(base + '.implementation', 'SlimefunItems', ['TABLE', 'STONE', 'FLOUR'].map(id =>
        'public static final SlimefunItemStack ' + id + ' = new SlimefunItemStack("' + id + '", null);').join('\n')),
    java(base + '.api.blocks', 'MultiBlockMachine', 'public MultiBlockMachine(ItemGroup g, SlimefunItemStack i, ItemStack[] layout) {}',
        'class MultiBlockMachine extends SlimefunItem')
];

const addonRecipe = items => 'new ItemStack[] {' + items.concat(Array(9 - items.length).fill('null')).join(', ') + '}';
const vanilla = name => 'new ItemStack(Material.' + name + ')';
const item = (id, type, slots) => 'new SlimefunItem(group, new SlimefunItemStack("' + id + '", null), ' + type + ', ' + addonRecipe(slots) + ').register(this);';
const addonFiles = [
    java('demo', 'Shifty', 'public Shifty(ItemGroup g, SlimefunItemStack i, RecipeType t, ItemStack[] r) { super(g, i, t, r); }\npublic ItemStack getRecipeOutput() { return null; }', 'class Shifty extends SlimefunItem'),
    java('demo', 'Bonus', 'public Bonus(ItemGroup g, SlimefunItemStack i, RecipeType t, ItemStack[] r) { super(g, i, t, r); setRecipeOutput(new SlimefunItemStack(i, 4)); }', 'class Bonus extends SlimefunItem'),
    java('demo', 'DemoStack', 'public DemoStack(String id, Material material) { super(id, material); }', 'class DemoStack extends SlimefunItemStack'),
    java('demo', 'Parts', 'public static final SlimefunItemStack PLATE = new DemoStack("PLATE", Material.IRON_INGOT);'),
    java('demo', 'Machine', 'private int speed;\npublic Machine(ItemGroup g, SlimefunItemStack i, RecipeType t, ItemStack[] r) { super(g, i, t, r); }\n' +
        'public Machine speed(int value) { if (getState() == ItemState.UNREGISTERED) { speed = value; return this; } else { throw new IllegalStateException(); } }',
        'class Machine extends SlimefunItem'),
    ['src/demo/Imports.java', 'package demo;\nimport static demo.Parts.PLATE;\npublic class Imports {\n    public static void setup(Demo plugin) {\n' +
        '        ' + item('PLATE_HOLDER', 'RecipeType.ENHANCED_CRAFTING_TABLE', [vanilla('STONE')]).replace('new SlimefunItemStack("PLATE_HOLDER", null)', 'PLATE').replace('(this)', '(plugin)') + '\n' +
        '        new Machine(null, new SlimefunItemStack("PRESS", null), RecipeType.ENHANCED_CRAFTING_TABLE, new ItemStack[] {new SlimefunItemStack(PLATE, 8), pick(Material.SAND), null, null, null, null, null, null, null}).speed(2).register(plugin);\n    }\n' +
        '    private static ItemStack pick(Material material) { return new ItemStack(material, 3); }\n    private static ItemStack pick(ItemStack item) { return null; }\n}\n'],
    java('demo', 'DemoTypes', 'public static final RecipeType POT = new RecipeType(new NamespacedKey(null, "pot"), new SlimefunItemStack("POT", null));\n' +
        'public static final RecipeType FOREST = new RecipeType(new NamespacedKey(null, "forest"), null);\n' +
        'public static final RecipeType MYSTERY = new RecipeType(new NamespacedKey(null, "mystery"), null);'),
    java('demo', 'Dish', 'public Dish(ItemGroup g, SlimefunItemStack i, ItemStack[] r) { super(g, i, DemoTypes.POT, r); setGuideType("x"); }',
        'class Dish extends SlimefunItem'),
    java('demo', 'Pot', 'public Pot(ItemGroup g) { super(g, new SlimefunItemStack("POT", null), new ItemStack[0]); }', 'class Pot extends MultiBlockMachine'),
    java('demo', 'Demo', [
        'private Pot pot;',
        'public void onEnable() {',
        '    pot = new Pot(group); pot.register(this);',
        '    ' + item('FLOUR', 'RecipeType.GRIND_STONE', [vanilla('WHEAT')]),
        '    ' + item('BERRY', 'DemoTypes.FOREST', []),
        '    new Dish(group, new SlimefunItemStack("SOUP", null), ' + addonRecipe(['getItem("BERRY")', 'getItem("BERRY")', 'SlimefunItems.FLOUR.item()', vanilla('BOWL')]) + ').register(this);',
        '    ' + item('DUPE', 'RecipeType.ENHANCED_CRAFTING_TABLE', [vanilla('STONE')]),
        '    ' + item('DUPE', 'RecipeType.ENHANCED_CRAFTING_TABLE', [vanilla('DIRT')]),
        '    ' + item('FOREIGN', 'RecipeType.ENHANCED_CRAFTING_TABLE', ['getItem("OTHER_ADDON_ITEM")']),
        '    ' + item('EARLY', 'RecipeType.ENHANCED_CRAFTING_TABLE', ['getItem("LATE")']),
        '    ' + item('LATE', 'RecipeType.ENHANCED_CRAFTING_TABLE', [vanilla('STONE')]),
        '    ' + item('ODD', 'DemoTypes.MYSTERY', [vanilla('STONE')]),
        '    ' + item('INGOT', 'RecipeType.GOLD_PAN', [vanilla('STONE')]),
        '    many("A", Material.OAK_LOG, Material.BIRCH_LOG);',
        '    ItemStack[] edited = ' + addonRecipe([vanilla('STONE')]) + ';',
        '    edited[1] = ' + vanilla('DIRT') + ';',
        '    new SlimefunItem(group, new SlimefunItemStack("EDITED", null), RecipeType.ENHANCED_CRAFTING_TABLE, edited).register(this);',
        '    String suffix = "A";',
        '    suffix += "B";',
        '    new SlimefunItem(group, new SlimefunItemStack("ID_" + suffix, null), RecipeType.ENHANCED_CRAFTING_TABLE, ' + addonRecipe([vanilla('STONE')]) + ').register(this);',
        '    ItemStack looped = ' + vanilla('STONE') + ';',
        '    for (int i = 0; i < 2; i++) { looped = ' + vanilla('DIRT') + '; }',
        '    ' + item('LOOPED', 'RecipeType.ENHANCED_CRAFTING_TABLE', ['looped']),
        '    for (String id : ids) { new SlimefunItem(group, new SlimefunItemStack(id, null), null, null).register(this); }',
        '    if (config.flag()) { ' + item('OPTIONAL', 'RecipeType.ENHANCED_CRAFTING_TABLE', [vanilla('STONE')]) + ' }',
        '    if (version.isAtLeast(MinecraftVersion.MINECRAFT_1_16)) { ' + item('NEW', 'RecipeType.ENHANCED_CRAFTING_TABLE', [vanilla('STONE')]) + ' }',
        '    ambiguous(null);',
        '    Imports.setup(this);',
        '    new Shifty(group, new SlimefunItemStack("SHIFTY", null), RecipeType.ENHANCED_CRAFTING_TABLE, ' + addonRecipe([vanilla('STONE')]) + ').register(this);',
        '    new Bonus(group, new SlimefunItemStack("BONUS", null), RecipeType.ENHANCED_CRAFTING_TABLE, ' + addonRecipe([vanilla('STONE')]) + ').register(this);',
        '}',
        'private ItemStack getItem(String id) { return null; }',
        'private void machine() { registerRecipe(4, ' + vanilla('SAND') + ', ' + vanilla('GLASS') + '); }',
        'private void many(String id, Material... soil) { ' + item('VARARGS', 'RecipeType.ENHANCED_CRAFTING_TABLE', [vanilla('STONE')]) + ' }',
        'private void ambiguous(String a) {}',
        'private void ambiguous(Integer a) { ' + item('NEVER', 'RecipeType.GRIND_STONE', [vanilla('STONE')]) + ' }'
    ].join('\n'))
];

function repository(files) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'obsf-addon-fixture-'));
    for (const [name, text] of files) {
        fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
        fs.writeFileSync(path.join(root, name), text);
    }
    const git = (...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8' }).trim();
    git('init', '-q');
    git('add', '-A');
    git('-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'core.hooksPath=none', 'commit', '-q', '-m', 'fixture');
    return { root, commit: git('rev-parse', 'HEAD') };
}

const yml = entries => Object.entries(entries).map(([id, name]) => id + ':\n  name: "' + name + '"\n').join('');
let fixture;
function build(options = {}) {
    if (!fixture) {
        const addon = repository([...addonFiles, ['lang/zh-CN/items.yml', yml({ SOUP: '汤' })], ['lang/en/items.yml', yml({ SOUP: 'Soup', BERRY: 'Berry' })]]);
        const core = repository(coreFiles);
        fixture = { addon, core };
    }
    const profile = { providerId: 'demo', repository: 'x/demo', ref: 'v1', commit: fixture.addon.commit, releaseAssetSha256: null,
        sourceRoot: 'src', languageRoot: 'lang', locales: ['zh-CN', 'en'], entry: { type: 'Demo', method: 'onEnable' }, core: 'slimefun5',
        dependencies: { required: ['Slimefun'], optional: [] }, identityCalls: [], itemLookups: ['getItem'], fluentSetters: ['setGuideType'],
        recipeTypes: { POT: { kind: 'registration', machineId: 'slimefun:POT' }, FOREST: { kind: 'external', acquisition: 'WORLD_DROP' } },
        harvestRecord: null };
    return parseAddon({ addon: 'demo', sourceRoot: fixture.addon.root, coreRoot: fixture.core.root, profile,
        core: { repository: 'x/core', commit: fixture.core.commit, sourcePrefix: 'src' }, ...options });
}
test.after(() => { for (const value of Object.values(fixture || {})) fs.rmSync(value.root, { recursive: true, force: true }); });

const find = (registry, id) => registry.items.find(value => value.id === id);
const codes = (registry, id) => registry.diagnostics.filter(value => value.itemId === id).map(value => value.code);

test('addon recipes keep vanilla, core and addon identities apart', () => {
    const registry = build();
    assert.equal(normalizedSource(structuredClone(registry)).provider_id, 'demo');
    const [soup] = find(registry, 'slimefun:SOUP').recipes;
    assert.deepEqual([soup.sourceType, soup.sourceTypeProvider, soup.machineId], ['POT', 'demo', 'slimefun:POT']);
    assert.deepEqual(soup.ingredients.map(value => [value.id, value.qty]),
        [['slimefun:BERRY', 2], ['slimefun:FLOUR', 1], ['minecraft:bowl', 1]]);
    const origin = id => registry.references.find(value => value.id === id).provider;
    assert.deepEqual([origin('slimefun:BERRY'), origin('slimefun:FLOUR'), origin('minecraft:bowl'), origin('slimefun:OTHER_ADDON_ITEM')],
        ['demo', 'slimefun5', 'minecraft', null]);
    assert.ok(codes(registry, 'slimefun:FOREIGN').includes('UNRESOLVED_REFERENCE'));
    assert.equal(find(registry, 'slimefun:OTHER_ADDON_ITEM'), undefined);
});

test('collisions, duplicates, unknown types and unsupported structures stay visible', () => {
    const registry = build();
    assert.ok(codes(registry, 'slimefun:FLOUR').includes('PROVIDER_ID_COLLISION'));
    assert.equal(find(registry, 'slimefun:FLOUR'), undefined);
    assert.ok(codes(registry, 'slimefun:DUPE').includes('DUPLICATE_ID'));
    assert.deepEqual([find(registry, 'slimefun:DUPE').recipes.length, find(registry, 'slimefun:DUPE').acquisition], [0, ['UNRESOLVED']]);
    assert.ok(codes(registry, 'slimefun:ODD').includes('UNKNOWN_RECIPE_TYPE'));
    assert.ok(codes(registry, 'slimefun:INGOT').includes('NEEDS_RUNTIME_EVIDENCE'));
    assert.ok(registry.diagnostics.some(value => value.code === 'UNEXPANDED_REGISTRATION'));
    assert.ok(registry.diagnostics.some(value => value.code === 'UNEXPANDED_CALL'));
    assert.ok(registry.diagnostics.some(value => value.code === 'UNVISITED_REGISTRATION'));
    assert.equal(find(registry, 'slimefun:NEVER'), undefined);
    assert.ok(registry.diagnostics.some(value => value.code === 'PROCESSING_NOT_EXTRACTED'));
    for (const id of ['slimefun:ODD', 'slimefun:INGOT']) assert.deepEqual([find(registry, id).recipes.length, find(registry, id).acquisition], [0, ['UNRESOLVED']]);
});

test('values changed after creation are never reported as static ingredients', () => {
    const registry = build();
    assert.deepEqual(find(registry, 'slimefun:EDITED').recipes[0].ingredients.map(value => value.id), ['minecraft:stone', 'minecraft:dirt']);
    for (const id of ['slimefun:LOOPED']) {
        assert.equal(find(registry, id)?.recipes.length || 0, 0, id);
        assert.ok(registry.diagnostics.some(value => value.itemId === id), id);
    }
});

test('a compound assignment never leaves the previous value in use', () => {
    assert.equal(find(build(), 'slimefun:ID_A'), undefined);
});

test('acquisition, ordering, conditions and varargs are classified', () => {
    const registry = build();
    assert.deepEqual(find(registry, 'slimefun:BERRY').acquisition, ['WORLD_DROP']);
    assert.deepEqual([find(registry, 'slimefun:BERRY').recipes[0].recipeKind, find(registry, 'slimefun:BERRY').recipes[0].ingredients], ['external', []]);
    assert.deepEqual(find(registry, 'slimefun:POT').acquisition, ['MULTIBLOCK_STRUCTURE']);
    assert.ok(registry.diagnostics.some(value => value.code === 'FORWARD_REFERENCE' && value.reference === 'slimefun:LATE'));
    assert.equal(find(registry, 'slimefun:VARARGS').recipes.length, 1);
    assert.deepEqual(find(registry, 'slimefun:OPTIONAL').acquisition, ['CONDITIONAL']);
    assert.deepEqual(find(registry, 'slimefun:NEW').acquisition, ['CONDITIONAL']);
    assert.equal(find(build({ minecraftVersion: '1.21.11' }), 'slimefun:NEW').recipes.length, 1);
});

test('names fall back by locale and replay of the pinned source is deterministic', () => {
    const registry = build();
    assert.deepEqual([find(registry, 'slimefun:SOUP').name, find(registry, 'slimefun:SOUP').nameLocale], ['汤', 'zh-CN']);
    assert.deepEqual([find(registry, 'slimefun:BERRY').name, find(registry, 'slimefun:BERRY').nameLocale], ['Berry', 'en']);
    assert.equal(find(registry, 'slimefun:LATE').name, null);
    assert.equal(registry.source.languages.length, 2);
    assert.deepEqual(build(), registry);
    assert.match(renderCoverage(registry), /取得方式/);
});

test('addon candidates pass the existing preview pipeline without writing formal notes', t => {
    const vault = fs.mkdtempSync(path.join(os.tmpdir(), 'obsf-addon-vault-'));
    t.after(() => fs.rmSync(vault, { recursive: true, force: true }));
    const write = (name, text) => {
        fs.mkdirSync(path.dirname(path.join(vault, name)), { recursive: true });
        fs.writeFileSync(path.join(vault, name), text);
    };
    const table = (name, rows) => '<!-- obsf:' + name + ':start -->\n' + rows.map(row => '| ' + row.join(' | ') + ' |').join('\n') + '\n<!-- obsf:' + name + ':end -->\n';
    write('Recipe Mapping Draft.md', table('formal-bio-roots', [['MC', 'true', 'true'], ['SF-Demo', 'true', 'true']]) +
        table('provider-headings', [['SF-Demo', 'demo', 'Demo', 'true']]) +
        table('machine-dictionary', [['machine_id', 'machine', 'enabled'], ['---', '---', '---'], ['POT', '锅', 'true']]) +
        '| provider | machine | sourceType | section | enabled |\n| --- | --- | --- | --- | --- |\n| Demo | 锅 | POT | 常規 | true |\n');
    const formal = '---\ntype: mc-item\nid: BOWL\nminecraft_id: minecraft:bowl\n---\n\n# 合成/取得\n';
    write('MC/碗.md', formal);
    const registry = build();
    const source = normalizedSource(structuredClone(registry));
    const decisions = { 'slimefun:SOUP': { reviewed: true, fingerprint: source.fingerprint, name: '汤', folder: 'SF-Demo',
        recipeId: find(source, 'slimefun:SOUP').recipes[0].recipeId } };
    const result = generateNormalizedBatch(vault, registry, decisions, { write: true, stamp: 'addon' });
    assert.equal(result.formalBIOsWritten, 0);
    assert.equal(fs.readFileSync(path.join(vault, 'MC/碗.md'), 'utf8'), formal);
    assert.equal(fs.existsSync(path.join(vault, 'SF-Demo')), false);
    assert.match(fs.readFileSync(path.join(vault, result.previews[0]), 'utf8'), /provider_id: "demo"[\s\S]*\[\[MC\/碗\|碗\]\]/);
    assert.throws(() => generateNormalizedBatch(vault, registry, {}, { targets: ['slimefun:BERRY'], stamp: 'external' }));
});

test('stack subclasses, amounts, static imports, overloads and guarded setters resolve', () => {
    const [press] = find(build(), 'slimefun:PRESS').recipes;
    assert.deepEqual(press.ingredients.map(value => [value.id, value.qty]), [['slimefun:PLATE', 8], ['minecraft:sand', 3]]);
});

test('recipe changes made by item subclasses are applied or refused', () => {
    const registry = build();
    assert.equal(find(registry, 'slimefun:BONUS').recipes[0].output, 4);
    assert.equal(find(registry, 'slimefun:SHIFTY').recipes.length, 0);
    assert.ok(codes(registry, 'slimefun:SHIFTY').includes('RECIPE_OVERRIDE'));
});

test('a source that is not the pinned commit is rejected', () => {
    build();
    assert.throws(() => build({ core: { repository: 'x/core', commit: '0'.repeat(40), sourcePrefix: 'src' } }));
    assert.throws(() => parseAddon({ addon: 'missing', sourceRoot: '.', coreRoot: '.' }), /未知的 Addon profile/);
});
