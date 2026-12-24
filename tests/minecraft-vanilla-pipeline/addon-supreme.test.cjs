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
    for (const kind of ['snapshot', 'config']) assert.deepEqual(candidates.inputs.binding[kind], { bound: true, failures: [] }, kind);
    assert.deepEqual(candidates.inputs.binding.parity, { bound: true, failures: [], level: 'JAR_SOURCE_PARITY_VERIFIED', notPackaged: [] });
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

function collect({ stages: [search, start] }, { cards, powered = () => true, refill = () => 0 }) {
    let spent = search.consumes.qty, attempts = 0, energy = search.energy, held = cards - spent;
    for (let tick = 1; tick < 200; tick++) {
        held += refill(tick);
        if (!powered(tick)) { assert.equal(start.withoutPower, 'WAIT_WITHOUT_COUNTING'); continue; }
        attempts++;
        energy += start.energyPerAttempt;
        if (held >= start.consumes.qty) return { started: true, spent: spent + start.consumes.qty, attempts, energy, tick };
        if (attempts >= start.maxAttempts) return { started: false, spent, attempts, energy, tick, refunded: start.whenExhausted === 'CANCEL_WITHOUT_REFUND' && !search.refundable ? 0 : spent };
    }
    return null;
}

test('a collector short of its second card retries on power and never refunds the first', () => {
    const machines = of(/MOB_TECH_COLLECTOR/);
    assert.ok(machines.length);
    for (const machine of machines) {
        const cost = machine.stages[1].energyPerAttempt;
        assert.equal(machine.stages[1].maxAttempts, profile.config['options.machine-max-attempt-consumed']);
        assert.equal(cost, machine.energyPerTick);
        assert.deepEqual(collect(machine, { cards: 2 }), { started: true, spent: 2, attempts: 1, energy: cost, tick: 1 });
        const later = at => collect(machine, { cards: 1, refill: tick => (tick === at ? 1 : 0) });
        assert.deepEqual(later(2), { started: true, spent: 2, attempts: 2, energy: 2 * cost, tick: 2 });
        assert.deepEqual(later(30), { started: true, spent: 2, attempts: 30, energy: 30 * cost, tick: 30 });
        assert.deepEqual(collect(machine, { cards: 1 }), { started: false, spent: 1, attempts: 30, energy: 30 * cost, tick: 30, refunded: 0 });
        assert.deepEqual(collect(machine, { cards: 1, powered: tick => tick > 40 }), { started: false, spent: 1, attempts: 30, energy: 30 * cost, tick: 70, refunded: 0 });
        assert.match(machine.limits.join(), /可中途補卡/);
    }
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

test('every recipe of the pre-audit parser is accounted for by id', () => {
    const { rows, commit } = JSON.parse(fs.readFileSync(path.join(output, 'supreme.history.json'), 'utf8'));
    const count = (audit, current) => rows.filter(row => row.audit === audit && (!current || row.current === current)).length;
    assert.equal(commit, profile.commit);
    assert.equal(new Set(rows.map(row => row.id)).size, 284);
    assert.deepEqual([count('UNCHANGED'), count('CORRECTED'), count('WITHDRAWN')], [117, 68, 99]);
    assert.deepEqual([count('UNCHANGED', 'SAME_AS_ORIGINAL'), count('CORRECTED', 'SAME_AS_CORRECTED'), count('WITHDRAWN', 'SAME_AS_ORIGINAL')], [112, 68, 99]);
    assert.equal(rows.filter(row => row.current === 'EXTERNAL_DISPLAY_NOT_COMPARED').length, 5);
    assert.equal(rows.every(row => row.registry === 'MATCH'), true);
    const slots = new Map(expected.registrations.map(entry => [entry.id, entry.slots]));
    for (const { id, diff } of rows.filter(row => row.audit === 'CORRECTED')) {
        assert.deepEqual(diff.map(entry => [entry.slot, entry.was]), [[5, null]], id);
        assert.deepEqual([slots.get(id)[4].id, slots.get(id)[4].qty], diff[0].now, id);
    }
});
