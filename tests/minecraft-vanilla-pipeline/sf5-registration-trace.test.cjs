const test = require('node:test');
const assert = require('node:assert/strict');
const fixture = require('../fixtures/sf5-registration-trace.cjs');
const { reconcileRegistrationTrace, diagnoseRegistrationTrace } = require('../../BIO engine/scripts/lib/sf5-registration-trace.cjs');
const actual = require('../fixtures/sf5-probe/postsetup-addon-target.json');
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

test('real addon target counterexample preserves the strict gate and accounts for every rejected source event', () => {
    assert.equal(actual.snapshot.items[0].className, actual.snapshot.items[1].className);
    const bytes = Buffer.from(JSON.stringify(actual.snapshot));
    assert.throws(() => reconcileRegistrationTrace(actual.trace, bytes, actual.context), /target machine/);
    const report = diagnoseRegistrationTrace(actual.trace, bytes, actual.context);
    assert.equal(report.complete, false);
    assert.equal(report.eligibleComplete, true);
    assert.deepEqual(report.eventAccounting, { total: 2, matched: 1, mismatched: 0, rejected: 1 });
    assert.equal(report.rejectedTargets[0].machineId, 'ADVANCED_SMELTERY');
    assert.equal(report.rejectedTargets[0].addon, 'InfinityExpansion');
    assert.deepEqual(report.rejectedTargets[0].reasons, ['addon-not-core-slimefun']);
    assert.deepEqual(report.rejectedEvents[0].inputs, actual.trace.events[1].inputs);
    assert.deepEqual(report.rejectedEvents[0].outputs, actual.trace.events[1].outputs);
    assert.deepEqual(report.rejectedEvents[0].callerChain, actual.trace.events[1].callerChain);
    assert.equal(report.rejectedEvents[0].captureSequence, actual.trace.events[1].captureSequence);
    assert.deepEqual(report.changes, { addedRecipes: [], removedRecipes: [], modifiedRecipes: [] });
});

test('diagnostic target rejection cannot waive disabled, missing registry, absent processing data or bad evidence', () => {
    for (const change of [f => { f.snapshot.items[0].enabled = false; },
        f => { delete f.snapshot.items[0].processingRecipes; },
        f => { f.snapshot.items.shift(); }]) {
        const f = structuredClone(actual); change(f);
        const bytes = Buffer.from(JSON.stringify(f.snapshot));
        f.trace.registrySha256 = require('node:crypto').createHash('sha256').update(bytes).digest('hex');
        const report = diagnoseRegistrationTrace(f.trace, bytes, f.context);
        assert.equal(report.complete, false);
        assert.equal(report.eligibleComplete, false);
        assert.equal(report.rejectedEvents.length, 2);
    }
    for (const change of [f => { f.trace.events[1].ticks = -1; },
        f => { f.trace.events[1].outputs[0].bytes = '!!!'; },
        f => { f.trace.events[1].callerChain = []; },
        f => { f.trace.events[1].source.line = 999; }]) {
        const f = structuredClone(actual); change(f);
        assert.throws(() => diagnoseRegistrationTrace(f.trace, Buffer.from(JSON.stringify(f.snapshot)), f.context), /Invalid SF5/);
    }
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
