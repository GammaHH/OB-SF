const test = require('node:test');
const assert = require('node:assert/strict');
const fixture = require('../fixtures/sf5-registration-trace.cjs');
const { reconcileRegistrationTrace } = require('../../BIO engine/scripts/lib/sf5-registration-trace.cjs');
const run = f => reconcileRegistrationTrace(f.trace, f.registryBytes, f.context);

test('trace reconciliation preserves complete ordered outputs, provenance and duplicate multiplicity without promotion', () => {
    const f = fixture();
    const before = JSON.stringify(f.trace);
    const result = run(f);
    assert.equal(result.classification, 'Offline Trace Reconciliation');
    assert.equal(result.complete, true);
    assert.equal(new Set(result.matches.map(row => row.pointer)).size, 2);
    assert.deepEqual(result.matches[0].callerChain, f.trace.events[0].callerChain);
    assert.deepEqual(result.matches[0].outputs, f.trace.events[0].outputs);
    assert.equal(result.matches[0].ticks, 4);
    assert.equal(result.registrySha256, f.trace.registrySha256);
    assert.deepEqual(result.changes, { addedRecipes: [], removedRecipes: [], modifiedRecipes: [] });
    assert.equal(JSON.stringify(f.trace), before);
});

test('trace reconciliation distinguishes missing, excess and metadata or output-order mismatches', () => {
    const missing = fixture();
    missing.trace.events.pop();
    assert.equal(run(missing).complete, false);
    assert.equal(run(missing).unattributedRegistryRows.length, 1);
    const excess = fixture();
    excess.trace.events.push({ ...structuredClone(excess.trace.events[0]), sequence: 3 });
    assert.equal(run(excess).mismatches.length, 1);
    for (const mutate of [e => e.outputs.reverse(), e => e.outputs.pop(), e => e.ticks++,
        e => e.inputs[0].amount++, e => { e.outputs[0].bytes = 'BAUG'; }]) {
        const f = fixture(); mutate(f.trace.events[0]);
        assert.equal(run(f).complete, false);
        assert.equal(run(f).mismatches.length, 1);
    }
});

test('trace rejects unbound snapshots, unknown sources, missing caller chains and invalid lifecycle data', () => {
    for (const mutate of [f => { f.trace.registrySha256 = '0'.repeat(64); },
        f => { f.trace.jarSha256 = '0'.repeat(64); }, f => { f.trace.sourceCommit = 'unknown'; },
        f => { f.trace.instrumentationSha256 = '0'.repeat(64); },
        f => { f.trace.events[0].source = { ...f.trace.events[0].source, line: 353 }; },
        f => { f.trace.events[0].callerChain = []; }, f => { f.trace.events[0].sequence = 2; },
        f => { f.trace.events[0].phase = 'after-startup'; }, f => { f.trace.events[0].ticks = -1; },
        f => { f.trace.events[0].inputs[0].bytes = '!!!'; },
        f => { f.trace.machineIds.push('SYNTHETIC_MACHINE'); }, f => { f.trace.events[0].machineId = 'UNKNOWN'; }]) {
        const f = fixture(); mutate(f);
        assert.throws(() => run(f), /Invalid SF5/);
    }
});
