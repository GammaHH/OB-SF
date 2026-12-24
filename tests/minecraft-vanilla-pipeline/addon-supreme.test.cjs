const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const bio = path.join(__dirname, '../../BIO engine');
const output = path.join(bio, 'Addon Forward');
const { profiles, adapters } = require(path.join(bio, 'BIO 相關模組/Slimefun解析器模塊/addon_forward_adapters.js')).loadAdapters();
const candidates = JSON.parse(fs.readFileSync(path.join(output, 'supreme.candidates.json'), 'utf8'));
const expected = JSON.parse(fs.readFileSync(path.join(output, 'supreme.expected.json'), 'utf8'));
const profile = profiles.supreme;
const of = pattern => candidates.processes.filter(entry => pattern.test(entry.machine));

test('every registration matches the pinned server capture and keeps its evidence bound', () => {
    assert.equal(candidates.items.length, 510);
    assert.equal(candidates.reconciliation.every(entry => entry.status === 'MATCH'), true);
    for (const kind of ['snapshot', 'parity', 'config']) assert.deepEqual(candidates.inputs.binding[kind], { bound: true, failures: [] }, kind);
    const parity = fs.readFileSync(path.join(output, 'parity/supreme.parity.json'));
    assert.equal(createHash('sha256').update(parity.toString('utf8').replaceAll('\r\n', '\n')).digest('hex'), profile.jar.structuralParitySha256);
    const report = JSON.parse(parity);
    assert.deepEqual([report.verdict, report.summary.match, report.summary.files], ['STRUCTURAL_MATCH', 105, 105]);
});

test('the expectation covers each registration once without unresolved entries', () => {
    assert.equal(new Set(expected.registrations.map(entry => entry.id)).size, 510);
    assert.equal(expected.registrations.some(entry => entry.unresolved), false);
    assert.deepEqual(expected.registrations.map(entry => entry.id), candidates.items.map(entry => entry.id));
});

test('core fabricator amounts follow the item stack limit', () => {
    const core = of(/MULTIBLOCK_CORE$/);
    assert.equal(core.length, 54);
    const slots = core.flatMap(entry => entry.slots);
    const honey = slots.filter(slot => slot.id === 'minecraft:honey_bottle');
    assert.ok(honey.length);
    assert.equal(honey.every(slot => slot.qty === 16), true);
    assert.equal(slots.filter(slot => slot.id !== 'minecraft:honey_bottle').every(slot => slot.qty === 64), true);
});

test('machine times convert seconds the way the core recipe does', () => {
    const [garden] = of(/VIRTUAL_GARDEN_I$/), [crafter] = of(/ELECTRIC_CRAFTER_I$/);
    assert.equal(crafter.timing.baseTicks, garden.timing.baseTicks);
    for (const [tier, ticks] of [['I', 31], ['II', 7], ['III', 3]])
        assert.deepEqual([...new Set(of(new RegExp('ELECTRIC_CORE_' + tier + '$')).map(entry => entry.timing.ticks))], [ticks]);
});

test('declared amounts that the executor ignores are not reported as yield', () => {
    for (const entry of of(/VIRTUAL_AQUARIUM/)) {
        assert.equal(entry.outputs.every(value => value.qty === 1), true);
        assert.equal(entry.outputs.reduce((sum, value) => sum + value.weight, 0), 100);
    }
    assert.equal(of(/VIRTUAL_GARDEN/).every(entry => entry.inputs[0].consumed === false && entry.outputs.every(value => value.qty === 1)), true);
    const collector = of(/MOB_COLLECTOR_MACHINE_III$/);
    assert.equal(collector.every(entry => entry.outputs[0].qty === 1 && entry.outputs[0].declaredQty === 15), true);
    assert.deepEqual([...new Set(collector.filter(entry => entry.inputs[0].id === 'minecraft:glass_bottle').map(entry => entry.inputs[0].qty))], [15]);
    assert.equal(of(/MOB_TECH_COLLECTOR/).every(entry => entry.inputs[0].qty === 2 && entry.inputs[0].declaredQty === 1), true);
});

test('chances stay within bounds and quarry weights come from the bound server config', () => {
    for (const entry of candidates.processes) for (const value of entry.outputs)
        if (value.probability !== undefined) assert.ok(value.probability > 0 && value.probability <= 1, entry.machine);
    const stone = of(/STONE_QUARRY$/)[0].outputs.map(value => [value.id, value.weight]);
    assert.deepEqual(stone, [['minecraft:cobblestone', 80], ['minecraft:stone', 20]]);
});

test('processes stay unverified at runtime and only known gaps remain on hold', () => {
    assert.equal(candidates.processes.length, 1686);
    assert.equal(candidates.processes.every(entry => entry.execution === 'NOT_VERIFIED' && !entry.evidence.includes('EXECUTION_VERIFIED')), true);
    assert.deepEqual(candidates.holds.map(entry => entry.code).sort(), ['ENTITY_TYPE_UNAVAILABLE', 'ENTITY_TYPE_UNAVAILABLE', 'ENTITY_TYPE_UNAVAILABLE', 'NOT_A_RECIPE']);
});

test('every modelled family and dependency is locked', () => {
    const { families, dependencies } = adapters.supreme;
    for (const name of Object.keys(families)) assert.match(profile.shapeLocks[name] || '', /^[0-9a-f]{16}$/, name);
    for (const method of Object.values(dependencies).flat()) assert.match(profile.methodLocks[method] || '', /^[0-9a-f]{16}$/, method);
});
