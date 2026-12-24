const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const bio = path.join(__dirname, '../../BIO engine');
const output = path.join(bio, 'Addon Forward');
const { profiles } = require(path.join(bio, 'BIO 相關模組/Slimefun解析器模塊/addon_forward_adapters.js')).loadAdapters();
const read = name => fs.readFileSync(path.join(output, name), 'utf8');
const candidates = JSON.parse(read('networks.candidates.json')), expected = JSON.parse(read('networks.expected.json'));

test('every registration matches the pinned server capture and keeps its evidence bound', () => {
    assert.deepEqual([candidates.items.length, expected.registrations.length], [64, 64]);
    assert.equal(candidates.reconciliation.every(entry => entry.status === 'MATCH'), true);
    assert.equal(expected.registrations.some(entry => entry.unresolved), false);
    for (const kind of ['snapshot', 'config']) assert.deepEqual(candidates.inputs.binding[kind], { bound: true, failures: [] }, kind);
    assert.deepEqual(candidates.inputs.binding.parity, { bound: true, failures: [], level: 'JAR_SOURCE_PARITY_VERIFIED', notPackaged: [] });
    const parity = read('parity/networks.parity.json').replaceAll('\r\n', '\n');
    assert.equal(createHash('sha256').update(parity).digest('hex'), profiles.networks.jar.structuralParitySha256);
    assert.equal(JSON.parse(parity).summary.match, 85);
});

test('the quantum workbench consumes one item per slot and keeps stored contents on upgrade', () => {
    assert.equal(candidates.processes.length, 8);
    for (const [index, entry] of candidates.processes.entries()) {
        assert.deepEqual(entry.outputs, [{ id: 'slimefun:NTW_QUANTUM_STORAGE_' + (index + 1), qty: 1 }]);
        assert.equal(entry.slots.every(slot => slot === null || slot.qty === 1), true);
        assert.equal(entry.limits.length, index ? 1 : 0);
        assert.equal(entry.execution, 'NOT_VERIFIED');
    }
});

test('network crafters are listed as delegated instead of claiming recipes of their own', () => {
    const settings = Object.fromEntries(candidates.delegated.map(entry => [entry.machine.slice(13), entry.settings]));
    assert.deepEqual(settings, { AUTO_CRAFTER: { networkPowerPerCraft: 64, withholding: false }, AUTO_CRAFTER_WITHHOLDING: { networkPowerPerCraft: 128, withholding: true },
        CRAFTING_GRID: {}, RECIPE_ENCODER: { networkPowerPerEncode: 20000 } });
    assert.deepEqual(candidates.holds, []);
});
test('first-match machines list their recipes in the order the server adds them', () => {
    const { processes } = JSON.parse(fs.readFileSync(path.join(__dirname, '../../BIO engine/Addon Forward/dynatech.candidates.json'), 'utf8'));
    const oven = processes.filter(entry => entry.matching === 'CONTAINER_CONTAINS_FIRST_MATCH').map(entry => entry.inputs[0].id);
    assert.deepEqual(oven.slice(0, 3), ['minecraft:charcoal', 'minecraft:coal', 'minecraft:dark_oak_log']);
    assert.equal(oven.length, 46);
});
