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
    for (const kind of ['snapshot', 'parity', 'config']) assert.deepEqual(candidates.inputs.binding[kind], { bound: true, failures: [] }, kind);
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

test('plants regrow, trees use up their sapling and world drops carry a chance', () => {
    assert.equal(mechanism('WORLD_HARVEST').length, 52);
    const trees = mechanism('WORLD_HARVEST').filter(entry => entry.variant === 'TREE');
    assert.equal(trees.length, 11);
    assert.equal(mechanism('WORLD_HARVEST').every(entry => entry.inputs[0].consumed === (entry.variant === 'TREE')), true);
    const [drop] = mechanism('WORLD_DROP');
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
    assert.equal(candidates.processes.length, 170);
    assert.equal(candidates.processes.every(entry => entry.execution === 'NOT_VERIFIED' && !entry.evidence.includes('EXECUTION_VERIFIED')), true);
    assert.deepEqual(candidates.holds.map(entry => entry.code), Array(3).fill('MATERIAL_UNAVAILABLE'));
    for (const [method, hash] of Object.entries(profile.methodLocks)) assert.match(hash, /^[0-9a-f]{16}$/, method);
});
