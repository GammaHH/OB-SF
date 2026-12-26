const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const bio = path.join(__dirname, '../../BIO engine');
const output = path.join(bio, 'Addon Forward');
const { profiles } = require(path.join(bio, 'BIO 相關模組/Slimefun解析器模塊/addon_forward_adapters.js')).loadAdapters();
const candidates = JSON.parse(fs.readFileSync(path.join(output, 'exoticgarden.candidates.json'), 'utf8'));
const expected = JSON.parse(fs.readFileSync(path.join(output, 'exoticgarden.expected.json'), 'utf8'));
const profile = profiles.exoticgarden;
const mechanism = name => candidates.processes.filter(entry => entry.mechanism === name);

test('every registration matches the pinned server capture and keeps its evidence bound', () => {
    assert.equal(candidates.items.length, 264);
    assert.equal(candidates.reconciliation.every(entry => entry.status === 'MATCH'), true);
    for (const kind of ['snapshot', 'config']) assert.deepEqual(candidates.inputs.binding[kind], { bound: true, failures: [] }, kind);
    assert.deepEqual(candidates.inputs.binding.parity, { bound: true, failures: [], level: 'JAR_SOURCE_PARITY_VERIFIED', notPackaged: [] });
    const parity = fs.readFileSync(path.join(output, 'parity/exoticgarden.parity.json'), 'utf8').replaceAll('\r\n', '\n');
    assert.equal(createHash('sha256').update(parity).digest('hex'), profile.jar.structuralParitySha256);
    assert.equal(JSON.parse(parity).verdict, 'STRUCTURAL_MATCH');
});

test('the expectation covers each registration once without unresolved entries', () => {
    assert.equal(new Set(expected.registrations.map(entry => entry.id)).size, 264);
    assert.equal(expected.registrations.some(entry => entry.unresolved), false);
});

test('essences keep the registered item apart from the product and name both providers', () => {
    const products = candidates.items.flatMap(item => item.recipes.filter(recipe => recipe.product).map(recipe => ({ item: item.id, ...recipe })));
    const count = provider => products.filter(recipe => recipe.product.provider === provider).length;
    assert.deepEqual([products.length, count('minecraft'), count('slimefun5')], [19, 13, 6]);
    assert.equal(products.every(recipe => recipe.recipeProvider === 'exoticgarden' && recipe.product.id !== recipe.item), true);
    assert.equal(candidates.items.some(item => item.id.startsWith('minecraft:')), false);
});

test('a sapling is spent once while growing and never again per fruit', () => {
    assert.equal(mechanism('WORLD_HARVEST').length, 52);
    const trees = mechanism('WORLD_HARVEST').filter(entry => entry.variant === 'TREE');
    const growth = mechanism('WORLD_GROWTH');
    assert.deepEqual([trees.length, growth.length], [11, 11]);
    assert.equal(mechanism('WORLD_HARVEST').every(entry => entry.inputs[0].consumed === false), true);
    assert.equal(growth.every(entry => entry.inputs[0].consumed && entry.outputs.length === 0), true);
    for (const tree of trees) {
        const sapling = tree.inputs[0].id, grown = growth.filter(entry => entry.inputs[0].id === sapling);
        assert.equal(grown.length, 1, sapling);
        const spent = [grown[0], tree, tree].flatMap(entry => entry.inputs).filter(input => input.id === sapling && input.consumed).reduce((sum, input) => sum + input.qty, 0);
        assert.equal(spent, 1, sapling);
        assert.match(tree.limits.join(), /不會再生/);
    }
    assert.equal(candidates.holds.filter(entry => entry.code === 'YIELD_PER_SAPLING_UNKNOWN').length, 1);
});

test('world drops carry a chance and expose a drop whose key was overwritten', () => {
    const [drop] = mechanism('WORLD_DROP').filter(entry => entry.recipeType === 'exoticgarden:breaking_grass');
    assert.equal(drop.outputs.some(value => value.id === 'slimefun:CHERRY_SAPLING'), false);
    assert.equal(drop.outputs.some(value => value.id === 'minecraft:cherry_sapling'), true);
    assert.match(candidates.holds.find(entry => entry.code === 'DROP_KEY_OVERWRITTEN').reason, /slimefun:CHERRY_SAPLING/);
    assert.equal(drop.outputs.length, 47);
    assert.equal(drop.outputs.every(value => value.probability > 0 && value.probability < 1), true);
});

test('kitchen recipes return the bucket after using milk', () => {
    const kitchen = mechanism('MULTIBLOCK_CRAFT');
    assert.equal(kitchen.length, 108);
    const milk = kitchen.filter(entry => entry.inputs.some(input => input.id === 'minecraft:milk_bucket'));
    assert.ok(milk.length);
    assert.match(JSON.stringify(milk[0]), /minecraft:bucket/);
});

test('processes stay unverified at runtime and only known gaps remain on hold', () => {
    assert.equal(candidates.processes.length, 225);
    assert.equal(candidates.processes.every(entry => entry.execution === 'NOT_VERIFIED' && !entry.evidence.includes('EXECUTION_VERIFIED')), true);
    assert.deepEqual(candidates.holds.map(entry => entry.code).sort(), ['DROP_KEY_OVERWRITTEN', ...Array(3).fill('MATERIAL_UNAVAILABLE'), 'YIELD_PER_SAPLING_UNKNOWN']);
    for (const [method, hash] of Object.entries(profile.methodLocks)) assert.match(hash, /^[0-9a-f]{16}$/, method);
});

test('replacing the first ingredient of a recipe is caught', () => {
    const { checkCandidate } = require(path.join(bio, 'scripts/lib/addon-candidate-integrity.cjs'));
    const changed = structuredClone(candidates);
    changed.items.find(item => item.id === 'slimefun:BLT').recipes[0].slots[0] = { kind: 'item', id: 'minecraft:dirt', qty: 7 };
    const found = checkCandidate({ candidate: changed, expected, profile }).failures;
    assert.deepEqual(found.filter(entry => entry.id === 'slimefun:BLT').map(entry => entry.code), ['SLOT_LAYOUT', 'RECIPE_ID', 'RECIPE_FINGERPRINT']);
    assert.equal(found.some(entry => entry.code === 'CANDIDATE_PIN'), true);
});

test('every fruit tree returns its sapling from leaves by chance, never for certain', () => {
    const leaves = candidates.processes.filter(entry => entry.recipeType === 'exoticgarden:tree_leaves');
    const saplings = mechanism('WORLD_GROWTH').map(entry => entry.inputs[0].id).sort();
    assert.deepEqual(leaves.map(entry => entry.outputs[0].id).sort(), saplings);
    assert.equal(leaves.length, 11);
    for (const entry of leaves) {
        assert.deepEqual([entry.outputs.length, entry.outputs[0].qty, entry.outputs[0].probability], [1, 1, 0.25]);
        assert.match(entry.inputs[0].id, /^minecraft:(oak|birch|jungle)_leaves$/);
        assert.match(entry.conditions[0], /一般樹葉不適用/);
    }
    assert.equal(leaves.some(entry => entry.outputs[0].id === 'slimefun:CHERRY_SAPLING'), true);
});

test('wild plants describe world generation attempts and yield no item', () => {
    const wild = mechanism('WORLD_GENERATION');
    const trees = wild.filter(entry => entry.variant === 'TREE');
    assert.deepEqual([wild.length, trees.length], [33, 11]);
    assert.equal(wild.every(entry => entry.outputs.length === 0 && entry.inputs.length === 0), true);
    const sum = list => list.reduce((total, entry) => total + entry.generates.attemptChancePerChunk, 0);
    assert.ok(Math.abs(sum(trees) - 0.84 * 0.22) < 1e-9);
    assert.ok(sum(wild.filter(entry => entry.variant !== 'TREE')) < 0.16);
    assert.deepEqual([profile.config['chances.TREE'], profile.config['chances.BUSH']], [22, 16]);
});

test('an item of a later release is not present', () => {
    assert.equal(JSON.stringify(candidates).includes('ICE_COLA'), false);
});

test('the kitchen is a structure to build and grinding reaches the electric grinder', () => {
    const [kitchen] = candidates.constructions.entries;
    assert.deepEqual([candidates.constructions.entries.length, kitchen.itemId, kitchen.role, kitchen.consumption, kitchen.trigger.cell], [1, 'slimefun:KITCHEN', 'EQUIPMENT_CONSTRUCTION', 'NOT_CONSUMED_BY_CRAFTING', 4]);
    assert.deepEqual(kitchen.cells.map(cell => cell.block.slice(10)), ['brick_stairs', 'brick_stairs', 'bricks', 'stone_pressure_plate', 'iron_trapdoor', 'bookshelf', 'furnace', 'dispenser', 'crafting_table']);
    assert.equal(mechanism('MULTIBLOCK_CRAFT').some(entry => entry.inputs.some(input => input.id === 'minecraft:bookshelf')), false);
    assert.deepEqual(candidates.coreDerived.routes.map(route => [route.outputs[0].id.slice(9), route.outputs[0].qty, route.inputs[0].id, route.machineIdentifier]).sort(), [
        ['CORNMEAL', 1, 'slimefun:CORN', 'ELECTRIC_ORE_GRINDER'], ['ICE_CUBE', 4, 'minecraft:ice', 'ELECTRIC_ORE_GRINDER'],
        ['MAYO', 1, 'minecraft:egg', 'ELECTRIC_ORE_GRINDER'], ['MUSTARD', 1, 'slimefun:MUSTARD_SEED', 'ELECTRIC_ORE_GRINDER']]);
    assert.deepEqual(candidates.coreDerived.holds, []);
});
