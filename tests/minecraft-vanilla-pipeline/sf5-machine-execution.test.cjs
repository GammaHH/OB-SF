const test = require('node:test');
const assert = require('node:assert/strict');
const fixture = require('../fixtures/sf5-probe/machine-execution.cjs');
const { summarizeExecution } = require('../../BIO engine/scripts/lib/sf5-runtime-probe.cjs');
const state = data => summarizeExecution(data).panningOperations[0];

test('declared retention and direct handler calls cannot certify observed player interaction', () => {
    const f = fixture();
    assert.equal(summarizeExecution({ executionCoverageVersion: 1, events: [] }).capabilities.automatedPanningMachine.retained, false);
    assert.equal(summarizeExecution({ executionCoverageVersion: 1, events: [] }).capabilities.automatedPanningMachine.retentionDeclared, true);
    assert.equal(state(f).playerInteractionObserved, false);
    const id = f.events[0].interactionId = 'synthetic-interaction';
    for (const row of f.events) { row.interactionId = id; row.sequence += 1; }
    const actor = { playerId: f.events[0].playerId, location: f.events[0].location };
    f.events.unshift({ kind: 'interaction-before', layer: 'Player Interaction', interactionId: id, sequence: 1, ...actor });
    f.events.push({ kind: 'interaction-after', layer: 'Player Interaction', interactionId: id, sequence: 100, ...actor });
    assert.equal(state(f).playerInteractionObserved, true);
    f.events.at(-1).playerId = 'wrong-player';
    assert.equal(state(f).playerInteractionObserved, false);
    f.events.at(-1).playerId = actor.playerId;
    f.events.at(-1).interactionId = 'different';
    assert.equal(state(f).playerInteractionObserved, false);
});

test('panning evidence separates handler return, pending callback, leftovers, actual delivery calls and unconfirmed drops', () => {
    const f = fixture();
    assert.equal(state(f).state, 'Callback Returned; Inventory Result Recorded');
    assert.equal(state(f).processingSemanticsVerified, false);
    assert.equal(summarizeExecution(f).capabilities.automatedPanningMachine.instrumented, false, 'a fixture is not instrumentation proof');
    const pending = structuredClone(f); pending.events = pending.events.slice(0, 4);
    assert.equal(state(pending).handlerReturned, true);
    assert.equal(state(pending).callbackReturned, false);
    assert.equal(summarizeExecution(pending).pendingCallbacks, 1);
    const leftover = structuredClone(f); leftover.events[5].leftovers = { 0: f.events[1].output };
    assert.equal(state(leftover).state, 'Callback Returned With Leftovers');
    const drop = structuredClone(f);
    drop.events[5] = { ...drop.events[5], kind: 'panning-world-delivery', requested: f.events[1].output,
        output: f.events[1].output, entityId: 'synthetic-entity', entityValid: false, entityDead: false };
    assert.equal(state(drop).state, 'World Drop Not Confirmed');
    drop.events[5].entityValid = true;
    assert.equal(state(drop).state, 'Callback Returned; World Entity Recorded');
    const repeated = structuredClone(f); repeated.events.push({ ...repeated.events[6], sequence: 8 });
    assert.equal(state(repeated).state, 'Ambiguous Or Incomplete Invocation');
    const empty = summarizeExecution({ events: [] });
    assert.equal(empty.version, 0);
    assert.equal(empty.capabilities.electricDustWasher.retained, false);
    const air = structuredClone(f);
    air.events[1].output = { ...air.events[1].output, material: 'minecraft:air', plain: false };
    air.events = air.events.filter(e => e.kind !== 'panning-inventory-delivery');
    assert.equal(state(air).state, 'Callback Returned; AIR Selected (No Delivery)');
    const boundary = summarizeExecution({ executionCoverageVersion: 1, events: [
        { kind: 'dynamic-recipe-selection', layer: 'Machine Execution', machineId: 'ELECTRIC_DUST_WASHER_3',
            selected: true, inputs: [f.events[1].output], outputs: [f.events[1].output], ticks: 0 },
        { kind: 'dynamic-recipe-selection', layer: 'Machine Execution', machineId: 'ELECTRIC_DUST_WASHER', selected: false }
    ] });
    assert.equal(boundary.electricDustWasher.selections[0].ticks, 0);
    assert.equal(boundary.electricDustWasher.unlinkedSelections.length, 2);
    assert.equal(boundary.electricDustWasher.calls.length, 0, 'selection-only must not fabricate an execution call');
});

test('execution evidence rejects cross-operation callback reuse, foreign actors, misplaced deliveries and malformed stacks', () => {
    for (const mutate of [
        f => { f.events[4].callbackId = 'wrong-callback'; },
        f => { f.events[4].interactionId = 'wrong-interaction'; },
        f => { f.events[4].playerId = 'wrong-player'; },
        f => { f.events[4].location = 'wrong-location'; },
        f => { f.events[5].sequence = 1; },
        f => { f.events[5].requested[0].bytes = '!bad!'; },
        f => { f.events = f.events.filter(e => e.kind !== 'panning-output-selected'); },
        f => { delete f.executionCoverageVersion; },
        f => { f.events[1].machineId = 'ORE_WASHER'; }
    ]) {
        const f = fixture(); mutate(f);
        assert.throws(() => summarizeExecution(f), /Invalid SF5/);
    }
    const reused = fixture();
    reused.events.push(...fixture().events.map(e => ({ ...e, sequence: e.sequence + 7, executionId: 'other-operation' })));
    assert.throws(() => summarizeExecution(reused), /callback ID reuse/);
    const dynamic = { executionCoverageVersion: 1, events: [{ kind: 'dynamic-recipe-selection',
        layer: 'Machine Execution', machineId: 'ELECTRIC_DUST_WASHER', selected: true, inputs: [], outputs: [], ticks: -1 }] };
    assert.throws(() => summarizeExecution(dynamic), /processing ticks/);
});
