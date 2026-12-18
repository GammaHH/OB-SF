const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { parseAddon } = require('../../BIO engine/scripts/addon-parser.cjs');

const base = 'io.github.thebusybiscuit.slimefun5';
const java = (pkg, name, body, head = 'class ' + name) => ['src/' + pkg.replaceAll('.', '/') + '/' + name + '.java',
    'package ' + pkg + ';\npublic ' + head + ' {\n' + body + '\n}\n'];
const coreFiles = [
    java(base + '.api.items', 'SlimefunItem', 'public SlimefunItem(ItemGroup g, SlimefunItemStack i, RecipeType t, ItemStack[] r) {}'),
    java(base + '.api.recipes', 'RecipeType', 'public static final RecipeType TABLE = new RecipeType(new NamespacedKey(null, "a"), SlimefunItems.BENCH);'),
    java(base + '.implementation', 'SlimefunItems', ['BENCH', 'FLOUR'].map(id =>
        'public static final SlimefunItemStack ' + id + ' = new SlimefunItemStack("' + id + '", null);').join('\n'))
];

const vanilla = (name, qty) => 'new ItemStack(Material.' + name + (qty ? ', ' + qty : '') + ')';
const slots = (...items) => 'new ItemStack[] {' + items.concat(Array(9 - items.length).fill('null')).join(', ') + '}';
const register = (id, recipe) => 'new SlimefunItem(group, new SlimefunItemStack("' + id + '", null), RecipeType.TABLE, ' + recipe + ').register(this);';

function addon(statements, members = '', extra = []) {
    return [...extra, java('demo', 'Demo', 'public void onEnable() {\n' + statements.join('\n') + '\n}\n' + members)];
}

function repository(files) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'obsf-audit-'));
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

function parse(t, files, { profile: overrides = {}, ...options } = {}) {
    const source = repository(files), core = repository(coreFiles);
    t.after(() => [source, core].forEach(value => fs.rmSync(value.root, { recursive: true, force: true })));
    const profile = { providerId: 'demo', repository: 'x/demo', ref: 'v1', commit: source.commit, releaseAssetSha256: null,
        sourceRoot: 'src', languageRoot: 'lang', locales: [], entry: { type: 'Demo', method: 'onEnable' }, core: 'slimefun5',
        dependencies: { required: ['Slimefun'], optional: [] }, identityCalls: [], itemLookups: ['getItem'], fluentSetters: [],
        recipeTypes: {}, harvestRecord: null, ...overrides };
    return parseAddon({ addon: 'demo', sourceRoot: source.root, coreRoot: core.root, profile,
        core: { repository: 'x/core', commit: core.commit, sourcePrefix: 'src' }, ...options });
}

const find = (registry, id) => registry.items.find(value => value.id === 'slimefun:' + id);
const recipes = (registry, id) => find(registry, id)?.recipes || [];
const materials = (registry, id) => recipes(registry, id).map(recipe => recipe.ingredients.map(value => value.id.replace('minecraft:', '') + 'x' + value.qty));
const codes = (registry, id) => registry.diagnostics.filter(value => value.itemId === 'slimefun:' + id).map(value => value.code);

test('audit H1: casts and fixed arity choose the Java overload', t => {
    const registry = parse(t, addon([
        register('CAST', slots('pick((Object) Material.STONE)')),
        register('FIXED', slots('pickFixed(Material.STONE)')),
        register('NARROW', slots('pick(Material.STONE)')),
        register('SPREAD', slots('pickFixed(Material.STONE, Material.SAND)')),
        register('NULLED', slots('pick(null)'))
    ], [
        'private ItemStack pick(Object value) { return ' + vanilla('DIRT') + '; }',
        'private ItemStack pick(Material value) { return ' + vanilla('SAND') + '; }',
        'private ItemStack pickFixed(Object value) { return ' + vanilla('DIRT') + '; }',
        'private ItemStack pickFixed(Material... values) { return ' + vanilla('SAND') + '; }'
    ].join('\n')));
    assert.deepEqual(['CAST', 'FIXED', 'NARROW', 'SPREAD'].map(id => materials(registry, id)),
        [[['dirtx1']], [['dirtx1']], [['sandx1']], [['sandx1']]]);
    assert.deepEqual(materials(registry, 'NULLED'), [['sandx1']]);
});

test('audit H1: an argument of unprovable type refuses the recipe', t => {
    const registry = parse(t, addon([register('UNTYPED', slots('pick(config.value())'))], [
        'private ItemStack pick(String value) { return ' + vanilla('DIRT') + '; }',
        'private ItemStack pick(Material value) { return ' + vanilla('SAND') + '; }'
    ].join('\n')));
    assert.deepEqual(recipes(registry, 'UNTYPED'), []);
});

test('audit H1: an untypable argument does not hide a provable varargs form', t => {
    const registry = parse(t, addon(['plant(Color.MAROON, Material.SAND);'],
        'private void plant(Color color, Material... soil) { ' + register('PLANT', slots(vanilla('STONE'))) + ' }'));
    assert.equal(recipes(registry, 'PLANT').length, 1);
});

test('audit H2: constant integer conditions pick one branch and unknown ones refuse', t => {
    const registry = parse(t, addon([
        register('TIER_ONE', slots('card(1)')),
        register('TIER_TWO', slots('card(1 + 1)')),
        register('TIER_UNKNOWN', slots('card(config.tier())'))
    ], 'private ItemStack card(int tier) { if (tier >= 2) { return ' + vanilla('DIRT') + '; } return ' + vanilla('SAND') + '; }'));
    assert.deepEqual([materials(registry, 'TIER_ONE'), materials(registry, 'TIER_TWO')], [[['sandx1']], [['dirtx1']]]);
    assert.deepEqual(recipes(registry, 'TIER_UNKNOWN'), []);
});

test('audit H2: aliases, branches, loops and helpers never leave an old value in use', t => {
    const registry = parse(t, addon([
        'ItemStack[] array = ' + slots(vanilla('STONE')) + ';',
        'ItemStack[] alias = array;',
        'alias[0] = ' + vanilla('DIRT') + ';',
        register('ARRAY_ALIAS', 'array'),
        'ItemStack branch = ' + vanilla('STONE', 2) + ';',
        'if (config.flag()) { branch.setAmount(5); }',
        register('BRANCH_AMOUNT', slots('branch')),
        'ItemStack looped = ' + vanilla('STONE', 2) + ';',
        'for (int i = 0; i < 2; i++) { looped.setAmount(5); }',
        register('LOOP_EFFECT', slots('looped')),
        'ItemStack[] helped = ' + slots(vanilla('STONE')) + ';',
        'if (config.flag()) { change(helped); }',
        register('BRANCH_HELPER', 'helped'),
        'ItemStack[] filled = ' + slots(vanilla('STONE')) + ';',
        'Arrays.fill(filled, ' + vanilla('DIRT') + ');',
        register('EXTERNAL_MUTATION', 'filled'),
        'ItemStack[] deferred = ' + slots(vanilla('STONE')) + ';',
        'ids.forEach(x -> deferred[0] = ' + vanilla('DIRT') + ');',
        register('LAMBDA_MUTATION', 'deferred'),
        'ItemStack original = ' + vanilla('STONE') + ';',
        'ItemStack copy = original.clone();',
        'copy.setAmount(9);',
        register('CLONED', slots('original')),
        register('UNTOUCHED', slots(vanilla('GLASS')))
    ], 'private void change(ItemStack[] value) { value[0] = ' + vanilla('DIRT') + '; }'));
    assert.deepEqual(materials(registry, 'ARRAY_ALIAS'), [['dirtx1']]);
    for (const id of ['BRANCH_AMOUNT', 'LOOP_EFFECT', 'BRANCH_HELPER', 'EXTERNAL_MUTATION', 'LAMBDA_MUTATION']) {
        assert.deepEqual(recipes(registry, id), [], id);
        assert.ok(codes(registry, id).includes('INGREDIENT_UNRESOLVED'), id);
    }
    assert.deepEqual([materials(registry, 'CLONED'), materials(registry, 'UNTOUCHED')], [[['stonex1']], [['glassx1']]]);
});

test('audit H2: instance fields belong to one object', t => {
    const sized = java('demo', 'Sized', 'private int size;\n' +
        'public Sized(ItemGroup g, SlimefunItemStack i, RecipeType t, ItemStack[] r, int size) { super(g, i, t, r); this.size = size; apply(i); }\n' +
        'private void apply(SlimefunItemStack i) { setRecipeOutput(new SlimefunItemStack(i, this.size)); }', 'class Sized extends SlimefunItem');
    const make = (id, size) => 'new Sized(group, new SlimefunItemStack("' + id + '", null), RecipeType.TABLE, ' + slots(vanilla('STONE')) + ', ' + size + ').register(this);';
    const registry = parse(t, addon([make('TWO', 2), make('THREE', 3)], '', [sized]));
    assert.deepEqual([recipes(registry, 'TWO')[0]?.output, recipes(registry, 'THREE')[0]?.output], [2, 3]);
});

test('audit H3: finally runs, unknown paths are conditional and code after throw never registers', t => {
    const registry = parse(t, addon([
        'ItemStack changed = ' + vanilla('STONE') + ';',
        'try { prepare(); } finally { changed = ' + vanilla('DIRT') + '; }',
        register('FINALLY', slots('changed')),
        'try { ' + register('GUARDED', slots(vanilla('STONE'))) + ' } catch (Exception e) { log(e); }',
        'if (config.flag()) { ' + register('EITHER', slots(vanilla('STONE'))) + ' } else { ' + register('EITHER', slots(vanilla('DIRT'))) + ' }',
        register('BEFORE', slots(vanilla('STONE'))),
        'fail();',
        register('AFTER_THROW', slots(vanilla('STONE')))
    ], 'private void prepare() {}\nprivate void fail() { throw new IllegalStateException(); }'));
    assert.deepEqual(materials(registry, 'FINALLY'), [['dirtx1']]);
    for (const id of ['GUARDED', 'EITHER']) {
        assert.deepEqual([find(registry, id).acquisition, recipes(registry, id)], [['CONDITIONAL'], []], id);
        assert.ok(!codes(registry, id).includes('DUPLICATE_ID'), id);
    }
    assert.equal(recipes(registry, 'BEFORE').length, 1);
    assert.equal(find(registry, 'AFTER_THROW'), undefined);
    assert.ok(registry.diagnostics.some(value => value.code === 'ABRUPT_TERMINATION'));
    assert.equal(registry.completeness.complete, false);
});

test('audit H4: only confirmed registrations supply ingredients', t => {
    const registry = parse(t, addon([
        register('NEEDS_LATER', slots('getItem("LATER")')),
        register('LATER', slots(vanilla('STONE'))),
        register('TWICE', slots(vanilla('STONE'))),
        register('TWICE', slots(vanilla('DIRT'))),
        register('NEEDS_TWICE', slots('new SlimefunItemStack("TWICE", null).item()')),
        register('NEEDS_NEVER', slots('new SlimefunItemStack("NEVER", null).item()')),
        register('NEEDS_CORE', slots('getItem("FLOUR")')),
        register('NEEDS_EARLIER', slots('getItem("LATER")'))
    ], 'private ItemStack getItem(String id) { return null; }'));
    for (const id of ['NEEDS_LATER', 'TWICE', 'NEEDS_TWICE', 'NEEDS_NEVER']) assert.deepEqual(recipes(registry, id), [], id);
    for (const id of ['NEEDS_LATER', 'NEEDS_TWICE', 'NEEDS_NEVER']) assert.ok(codes(registry, id).includes('UNRESOLVED_REFERENCE'), id);
    assert.deepEqual([materials(registry, 'NEEDS_CORE'), materials(registry, 'NEEDS_EARLIER')], [[['slimefun:FLOURx1']], [['slimefun:LATERx1']]]);
});

test('audit H4: an ID claimed by another addon is excluded with its provider', t => {
    const registry = parse(t, addon([register('SHARED', slots(vanilla('STONE')))]), { foreignIds: new Map([['slimefun:SHARED', 'other']]) });
    assert.equal(find(registry, 'SHARED'), undefined);
    assert.equal(registry.diagnostics.find(value => value.code === 'PROVIDER_ID_COLLISION').provider, 'other');
});

test('audit H5: a foreign product keeps its owner and the addon stays the recipe provider', t => {
    const registry = parse(t, addon([
        'ItemStack[] ring = ' + slots(vanilla('STONE')) + ';',
        'Essence essence = new Essence(group, new SlimefunItemStack("ESSENCE", null), RecipeType.TABLE, ring);',
        'essence.setRecipeOutput(SlimefunItems.FLOUR.item()); essence.register(this);',
        'Essence gem = new Essence(group, new SlimefunItemStack("GEM_ESSENCE", null), RecipeType.TABLE, ring);',
        'gem.setRecipeOutput(' + vanilla('DIAMOND') + '); gem.register(this);'
    ], '', [java('demo', 'Essence', 'public Essence(ItemGroup g, SlimefunItemStack i, RecipeType t, ItemStack[] r) { super(g, i, t, r); }', 'class Essence extends SlimefunItem')]));
    for (const [id, owner] of [['slimefun:FLOUR', 'slimefun5'], ['minecraft:diamond', 'minecraft']]) {
        const item = registry.items.find(value => value.id === id);
        assert.deepEqual([item.provider, item.foreignIdentity, item.recipes[0].recipeProvider], [owner, true, 'demo']);
    }
});

test('audit H6: materials need the pinned version table', t => {
    const files = addon([register('REAL', slots(vanilla('STONE'))), register('INVENTED', slots(vanilla('NOT_A_MATERIAL')))]);
    const profile = { materialTable: { version: '26.1.2', file: '參考資料/Minecraft/zh_tw.json' } };
    const pinned = parse(t, files, { profile, minecraftVersion: '26.1.2' });
    assert.deepEqual([recipes(pinned, 'REAL').length, recipes(pinned, 'INVENTED').length], [1, 0]);
    assert.match(pinned.source.materialTable.sha256, /^[0-9a-f]{64}$/);
    assert.equal(recipes(parse(t, files, { profile }), 'REAL').length, 0);
    assert.throws(() => parse(t, files, { profile, minecraftVersion: 'latest' }), /版本格式/);
});

test('audit M1: rejected or unknown setters fail closed without aborting the batch', t => {
    const custom = java('demo', 'Custom', 'public Custom(ItemGroup g, SlimefunItemStack i, RecipeType t, ItemStack[] r) { super(g, i, t, r); }', 'class Custom extends SlimefunItem');
    const make = (name, id) => 'Custom ' + name + ' = new Custom(group, new SlimefunItemStack("' + id + '", null), RecipeType.TABLE, ' + slots(vanilla('STONE')) + ');';
    const registry = parse(t, addon([
        make('a', 'SHORT'), 'a.setRecipe(new ItemStack[] {' + vanilla('DIRT') + '}); a.register(this);',
        make('b', 'NULLED'), 'b.setRecipe(null); b.register(this);',
        make('c', 'UNSET'), 'c.setRecipe(config.recipe()); c.register(this);',
        register('AFTER', slots(vanilla('STONE')))
    ], '', [custom]));
    for (const id of ['SHORT', 'NULLED', 'UNSET']) assert.deepEqual(recipes(registry, id), [], id);
    assert.equal(recipes(registry, 'AFTER').length, 1);
});

test('audit H7 and M3: proofs and the registration funnel are recorded', t => {
    const registry = parse(t, addon([register('ONE', slots(vanilla('STONE'))), 'if (config.flag()) { ' + register('MAYBE', slots(vanilla('STONE'))) + ' }']));
    assert.match(recipes(registry, 'ONE')[0].proof.fingerprint, /^[0-9a-f]{64}$/);
    assert.deepEqual([registry.registrationFunnel.callSites, registry.registrationFunnel.observedEvents,
        registry.registrationFunnel.confirmed, registry.registrationFunnel.conditional], [2, 2, 1, 1]);
    assert.equal(registry.source.provenance.runtime, 'NOT_VERIFIED');
});
