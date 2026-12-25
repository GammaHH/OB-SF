const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const bio = '../../BIO engine';
const { build } = require(bio + '/scripts/addon-forward.cjs');
const { loadSources } = require(bio + '/scripts/lib/addon-forward-load.cjs');
const { coreLocks } = require(bio + '/BIO 相關模組/Slimefun解析器模塊/addon_core_routes.js');

const temporary = [];
const folder = () => { const made = fs.mkdtempSync(path.join(os.tmpdir(), 'obsf-core-')); temporary.push(made); return made; };
test.after(() => temporary.forEach(target => fs.rmSync(target, { recursive: true, force: true })));

const java = (name, body, head = 'class') => {
    const at = name.lastIndexOf('.'), simple = name.slice(at + 1).split(' ')[0];
    return [name.slice(0, at).replaceAll('.', '/') + '/' + simple + '.java', 'package ' + name.slice(0, at) + '; public ' + head + ' ' + name.slice(at + 1) + ' { ' + body + ' }'];
};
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

const sf = 'io.github.thebusybiscuit.slimefun5.';
const types = { GRIND_STONE: 'grind_stone', SMELTERY: 'smeltery', MULTIBLOCK: 'multiblock', ENHANCED_CRAFTING_TABLE: 'enhanced_crafting_table' };
const ids = ['GRIND_STONE', 'SMELTERY', 'ENHANCED_CRAFTING_TABLE', 'GOLD_DUST', 'ELECTRIC_ORE_GRINDER', 'ELECTRIC_SMELTERY', 'ELECTRIC_INGOT_FACTORY', 'ELECTRIC_INGOT_PULVERIZER', 'ENHANCED_AUTO_CRAFTER'];
const machine = (name, slots) => java(sf + 'implementation.items.electric.' + name + ' extends AContainer',
    `public ${name}(ItemGroup g, SlimefunItemStack i, RecipeType t, ItemStack[] r) { super(g, i, t, r); } public String getMachineIdentifier() { return "${{ OreGrinder: 'ELECTRIC_ORE_GRINDER', Smelter: 'ELECTRIC_SMELTERY', Factory: 'ELECTRIC_INGOT_FACTORY', Pulverizer: 'ELECTRIC_INGOT_PULVERIZER' }[name]}"; } public int[] getInputSlots() { return new int[] {${slots}}; }`);
const defaults = (name, entries) => java(sf + 'implementation.items.multiblocks.' + name, `protected void registerDefaultRecipes(List<ItemStack> recipes) { ${entries} }`);
const core = repository([
    java(sf + 'api.items.SlimefunItem', 'public SlimefunItem(ItemGroup g, SlimefunItemStack i, RecipeType t, ItemStack[] r) {}'),
    java(sf + 'api.recipes.RecipeType', Object.entries(types).map(([name, key]) => `public static final RecipeType ${name} = new RecipeType(new NamespacedKey(null, "${key}"), ${ids.includes(name) ? 'SlimefunItems.' + name : 'null'});`).join(' ')),
    java(sf + 'implementation.SlimefunItems', ids.map(id => `public static final SlimefunItemStack ${id} = new SlimefunItemStack("${id}", null);`).join(' ')),
    java(sf + 'core.multiblocks.MultiBlockMachine extends SlimefunItem', 'protected MultiBlockMachine(ItemGroup g, SlimefunItemStack i, ItemStack[] r, BlockFace f) { super(g, i, RecipeType.MULTIBLOCK, r); } public void autoCraft() {}', 'abstract class'),
    java('me.mrCookieSlime.Slimefun.Objects.SlimefunItem.abstractItems.AContainer extends SlimefunItem', 'protected AContainer(ItemGroup g, SlimefunItemStack i, RecipeType t, ItemStack[] r) { super(g, i, t, r); }', 'abstract class'),
    machine('OreGrinder', '1, 2'), machine('Smelter', '1, 2, 3'), machine('Factory', '1, 2'), machine('Pulverizer', '1, 2'),
    java(sf + 'implementation.items.autocrafters.SlimefunAutoCrafter extends SlimefunItem', 'protected SlimefunAutoCrafter(ItemGroup g, SlimefunItemStack i, RecipeType t, ItemStack[] r, RecipeType target) { super(g, i, t, r); }', 'class'),
    java(sf + 'implementation.items.autocrafters.EnhancedAutoCrafter extends SlimefunAutoCrafter', 'public EnhancedAutoCrafter(ItemGroup g, SlimefunItemStack i, RecipeType t, ItemStack[] r) { super(g, i, t, r, RecipeType.ENHANCED_CRAFTING_TABLE); }'),
    java(sf + 'implementation.setup.SlimefunItemSetup', `static void setup() {
        new OreGrinder(null, SlimefunItems.ELECTRIC_ORE_GRINDER, null, null).setCapacity(9).setEnergyConsumption(6).setProcessingSpeed(4).register(plugin);
        new Smelter(null, SlimefunItems.ELECTRIC_SMELTERY, null, null).setCapacity(9).setEnergyConsumption(10).setProcessingSpeed(1).register(plugin);
        new Factory(null, SlimefunItems.ELECTRIC_INGOT_FACTORY, null, null).setCapacity(9).setEnergyConsumption(4).setProcessingSpeed(1).register(plugin);
        new Pulverizer(null, SlimefunItems.ELECTRIC_INGOT_PULVERIZER, null, null).setCapacity(9).setEnergyConsumption(7).setProcessingSpeed(1).register(plugin);
        new EnhancedAutoCrafter(null, SlimefunItems.ENHANCED_AUTO_CRAFTER, null, null).setCapacity(9).setEnergyConsumption(16).register(plugin); }`),
    defaults('GrindStone', 'recipes.add(new ItemStack(Material.BONE)); recipes.add(new ItemStack(Material.BONE_MEAL, 4));'),
    defaults('OreCrusher', 'recipes.add(new ItemStack(Material.GRAVEL)); recipes.add(new ItemStack(Material.SAND));'),
    defaults('Smeltery', 'recipes.add(SlimefunItems.GOLD_DUST.item()); recipes.add(new ItemStack(Material.GOLD_INGOT));')
]);
const pad = list => 'new ItemStack[] {' + [...list, ...Array(9 - list.length).fill('null')].join(', ') + '}';
const stone = (qty = 1) => `new ItemStack(Material.STONE, ${qty})`, dirt = 'new ItemStack(Material.DIRT)', sand = 'new ItemStack(Material.SAND)', clay = 'new ItemStack(Material.CLAY)';
const structure = [dirt, stone(), dirt, dirt, 'new ItemStack(Material.DISPENSER)', sand, 'null', 'new ItemStack(Material.FLINT_AND_STEEL)', 'null'];
const items = [
    ['GROUND', 'GRIND_STONE', pad([stone(2)])], ['TAIL', 'GRIND_STONE', pad(['null', dirt])], ['EXTRA', 'GRIND_STONE', pad([dirt, sand])], ['CLASH', 'GRIND_STONE', pad(['new ItemStack(Material.BONE)'])],
    ['TWIN_A', 'GRIND_STONE', pad([clay])], ['TWIN_B', 'GRIND_STONE', pad([clay])],
    ['ALLOY', 'SMELTERY', pad([dirt, sand])], ['REPEAT', 'SMELTERY', pad([dirt, dirt])], ['WIDE', 'SMELTERY', pad([dirt, sand, clay, stone()])],
    ['INGOT', 'SMELTERY', pad(['new SlimefunItemStack("RAW_DUST", null)'])],
    ['SINGLE', 'ENHANCED_CRAFTING_TABLE', pad([stone(), dirt])], ['BULK', 'ENHANCED_CRAFTING_TABLE', pad([stone(3)])], ['SHORT', 'ENHANCED_CRAFTING_TABLE', `new ItemStack[] {${dirt}}`],
    ['RAW_DUST', 'ENHANCED_CRAFTING_TABLE', pad([dirt])]
];
const addon = repository([
    java('demo.Press extends MultiBlockMachine', `public Press(String id, ItemStack[] r, BlockFace f) { super(null, new SlimefunItemStack(id, null), r, f); } public void onInteract(Player p, Block b) { p.closeInventory(); }`),
    java('demo.Ritual extends MultiBlockMachine', `public Ritual(String id, ItemStack[] r) { super(null, new SlimefunItemStack(id, null), r, BlockFace.SELF); } public void onInteract(Player p, Block b) { b.setType(Material.AIR); }`),
    java('demo.Demo', `static void add(String id, RecipeType type, ItemStack[] r) { new SlimefunItem(null, new SlimefunItemStack(id, null), type, r).register(this); }
        public void onEnable() { ${items.map(([id, type, grid]) => `add("${id}", RecipeType.${type}, ${grid});`).join(' ')}
        new Press("PRESS", ${pad(structure)}, BlockFace.SELF).register(this); new Press("SIDEWAYS", ${pad(structure)}, BlockFace.NORTH).register(this); new Ritual("RITUAL", ${pad(structure)}).register(this); }`)
]);
const data = folder();
fs.writeFileSync(path.join(data, 'names.json'), JSON.stringify(Object.fromEntries(['stone', 'dirt', 'sand', 'clay', 'bone', 'bone_meal', 'gravel', 'dispenser', 'flint_and_steel', 'gold_ingot', 'fire'].map(name => ['block.minecraft.' + name, name]))));
fs.mkdirSync(path.join(data, 'block'));
for (const [name, values] of Object.entries({ logs: [], wooden_trapdoors: [], wooden_slabs: [], wooden_fences: [], fire: ['minecraft:fire'] })) fs.writeFileSync(path.join(data, 'block', name + '.json'), JSON.stringify({ values }));
const profile = { providerId: 'demo', pluginName: 'Demo', repository: 'fixture/Demo', commit: addon.commit, sourcePrefix: 'src', libraries: [], locales: ['en'], strictBodies: true,
    core: { commit: core.commit, sourcePrefix: 'src' }, entry: { type: 'Demo', method: 'onEnable' }, config: {}, calls: {}, sinks: [], shapeLocks: {}, minecraftVersion: '26.1.2', jar: { commit: addon.commit, sha256: 'x' } };
const repositories = { addon: addon.root, core: core.root };
const loaded = loadSources(profile, repositories);
const run = (extra = {}, locks = Object.fromEntries(Object.keys(coreLocks).map(group => [group, {}]))) => build({ addon: 'demo', loaded, repositories, bundleDirectory: null, materialFile: path.join(data, 'names.json'), tagRoot: data,
    registry: { profiles: { demo: { ...profile, ...extra } }, adapters: { demo: {} } }, locks });
const result = run();
const { routes, holds, generalRules } = result.coreDerived;
const from = id => routes.filter(route => route.derivedFrom[0].itemId === 'slimefun:' + id);
const heldFor = id => holds.filter(hold => hold.itemId === 'slimefun:' + id).map(hold => hold.code);

test('a grinding recipe reaches the electric grinder with its own provider and the machine kept apart', () => {
    const [route] = from('GROUND');
    assert.deepEqual([route.recipeProvider, route.inputs, route.outputs], ['demo', [{ id: 'minecraft:stone', qty: 2, consumed: true }], [{ id: 'slimefun:GROUND', qty: 1 }]]);
    assert.deepEqual(route.machines, [{ id: 'slimefun:ELECTRIC_ORE_GRINDER', provider: 'slimefun5', speed: 4, energyPerTick: 6, inputSlots: 2, ticks: 2 }]);
    assert.deepEqual([route.evidence, route.registration, route.execution], [['SOURCE_VERIFIED'], 'NOT_VERIFIED', 'NOT_VERIFIED']);
});

test('a single dust goes to the ingot factory and back instead of the electric smeltery', () => {
    assert.deepEqual(from('INGOT').map(route => [route.machineIdentifier, route.direction, route.inputs[0].id]), [
        ['ELECTRIC_INGOT_FACTORY', 'FORWARD', 'slimefun:RAW_DUST'], ['ELECTRIC_INGOT_PULVERIZER', 'REVERSE', 'slimefun:INGOT'], ['MAKESHIFT_SMELTERY', 'FORWARD', 'slimefun:RAW_DUST']]);
    assert.deepEqual(from('ALLOY').map(route => route.machineIdentifier), ['ELECTRIC_SMELTERY']);
});

test('sources the core would not forward or could not match stay on hold', () => {
    const expected = { TAIL: 'FIRST_SLOT_EMPTY', EXTRA: 'EXTRA_INPUTS_DROPPED', CLASH: 'INPUT_CONFLICT', TWIN_A: 'INPUT_CONFLICT', TWIN_B: 'INPUT_CONFLICT', REPEAT: 'DUPLICATE_INPUT_UNMATCHABLE', WIDE: 'INPUT_SLOTS_EXCEEDED' };
    for (const [id, code] of Object.entries(expected)) assert.deepEqual([heldFor(id), from(id).length], [[code], 0], id);
    assert.equal(routes.some(route => route.derivedFrom[0].itemId === 'slimefun:SINGLE'), false);
});

test('auto crafters are one rule that names what it cannot use', () => {
    const rule = generalRules.find(entry => entry.rule === 'AUTO_CRAFTER');
    assert.deepEqual([rule.machine, rule.targetRecipeType, rule.applicableRecipeIds.length, rule.excluded.length], ['slimefun:ENHANCED_AUTO_CRAFTER', 'slimefun:enhanced_crafting_table', 2, 2]);
    assert.deepEqual(rule.excluded.map(entry => entry.reason).sort(), ['單格數量大於 1，核心每格只扣 1', '配方不足九格，核心讀取時會越界'].sort());
});

test('a multiblock is described as a structure, never as ingredients', () => {
    const { entries, holds: open } = result.constructions;
    assert.deepEqual(entries.map(entry => entry.itemId), ['slimefun:PRESS']);
    const [press] = entries;
    assert.deepEqual([press.role, press.consumption, press.trigger.cell, press.orientation.symmetric], ['EQUIPMENT_CONSTRUCTION', 'NOT_CONSUMED_BY_CRAFTING', 4, false]);
    assert.deepEqual(press.cells.map(cell => [cell.index, cell.row, cell.side, cell.block]).at(-1), [7, 'BOTTOM', 0, 'minecraft:fire']);
    assert.deepEqual(result.items.find(item => item.id === 'slimefun:PRESS').recipes[0].ingredients, []);
    assert.deepEqual(open.map(hold => [hold.itemId.slice(9), hold.code]).sort(), [['RITUAL', 'STRUCTURE_EFFECT_NOT_MODELLED'], ['SIDEWAYS', 'TRIGGER_UNRESOLVED']]);
    assert.deepEqual(generalRules.find(entry => entry.rule === 'REDSTONE_MULTIBLOCK').machines, ['slimefun:PRESS']);
});

test('a structure with a world effect needs the reviewed method and its exact hash', () => {
    const effect = sha => ({ structureEffects: { 'slimefun:RITUAL': { role: 'WORLD_PLACEMENT', method: 'Ritual.onInteract', sha, consumption: 'STRUCTURE_CONSUMED_PER_USE', effect: { spawnsEntity: 'X' } } } });
    const refused = run(effect('0'.repeat(16))).constructions.holds.find(hold => hold.itemId === 'slimefun:RITUAL');
    assert.equal(refused.code, 'STRUCTURE_EFFECT_CHANGED');
    const accepted = run(effect(/方法雜湊 (\w+)/.exec(refused.reason)[1])).constructions.entries.find(entry => entry.itemId === 'slimefun:RITUAL');
    assert.deepEqual([accepted.role, accepted.consumption], ['WORLD_PLACEMENT', 'STRUCTURE_CONSUMED_PER_USE']);
});

test('a changed core method closes its group and nothing is derived', () => {
    const closed = run({}, coreLocks);
    assert.deepEqual([closed.constructions.entries, closed.coreDerived.routes, closed.coreDerived.generalRules], [[], [], []]);
    assert.deepEqual([...new Set(closed.coreDerived.holds.map(hold => hold.group))].sort(), Object.keys(coreLocks).sort());
    assert.equal(closed.constructions.holds.every(hold => hold.code === 'CORE_METHOD_CHANGED'), true);
});

test('the committed shared addons describe the golem ritual and their own electric smeltery', () => {
    const read = addon => JSON.parse(fs.readFileSync(require('node:path').join(__dirname, bio, 'Addon Forward', addon + '.candidates.json'), 'utf8'));
    const dynatech = read('dynatech'), infinity = read('infinityexpansion'), networks = read('networks');
    const [golem] = dynatech.constructions.entries;
    assert.deepEqual([golem.itemId, golem.role, golem.consumption, golem.effect], ['slimefun:DYNATECH_WITHER_SKELETON_GOLEM', 'WORLD_PLACEMENT', 'STRUCTURE_CONSUMED_PER_USE', { spawnsEntity: 'WITHER_SKELETON', removesCells: [1, 4, 7] }]);
    assert.deepEqual(golem.cells.map(cell => [cell.index, cell.block]), [[1, 'minecraft:carved_pumpkin'], [4, 'minecraft:polished_blackstone'], [7, 'minecraft:polished_blackstone']]);
    assert.deepEqual(dynatech.constructions.holds.map(hold => hold.itemId), ['slimefun:DYNATECH_COAL_COKE_OVEN']);
    assert.deepEqual(dynatech.coreDerived.routes.map(route => [route.outputs[0].id.slice(9), route.outputs[0].qty]).sort(), [['DYNATECH_ADVANCED_MACHINE_SCRAP', 8], ['DYNATECH_MACHINE_SCRAP', 8], ['DYNATECH_STAINLESS_STEEL_INGOT', 1], ['DYNATECH_STAR_DUST', 1]]);
    assert.equal(infinity.coreDerived.routes.length, 10);
    for (const route of infinity.coreDerived.routes) assert.deepEqual(route.machines.map(target => [target.id.slice(9), target.provider, target.ticks]), [['ADVANCED_SMELTERY', 'infinityexpansion', 1], ['ELECTRIC_SMELTERY', 'slimefun5', 24], ['ELECTRIC_SMELTERY_2', 'slimefun5', 8]]);
    assert.deepEqual([networks.coreDerived.routes, networks.constructions.entries], [[], []]);
});
