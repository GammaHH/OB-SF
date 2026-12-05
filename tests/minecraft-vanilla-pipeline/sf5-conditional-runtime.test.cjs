const test = require('node:test');
const assert = require('node:assert/strict');
const { verifyConditionalRuntime } = require('../../BIO engine/scripts/lib/sf5-conditional-runtime.cjs');
const original = require('../fixtures/sf5-probe/conditional-startup.json');
const copy = () => structuredClone(original);
const verify = f => verifyConditionalRuntime(f.events, f.snapshot, f.context);
const row = (f, id = 'ELECTRIC_DUST_WASHER') => verify(f).coverage.find(x => x.machineId === id);
const guard = f => f.events.find(e => e.machineId === 'ELECTRIC_DUST_WASHER' && e.kind === 'guard-branch');

test('five real conditional owners verify only their recorded startup delegation, never construction or recipes', () => {
    const report = verify(original);
    assert.equal(report.verified, 5);
    assert.equal(report.total, 26);
    assert.equal(report.constructionNeutralityProven, false);
    assert.equal(report.recipePromotionAllowed, false);
    for (const item of original.snapshot.items) {
        const proof = row(original, item.id);
        assert.equal(proof.classification, 'Runtime Delegation Verified', JSON.stringify(proof));
        assert.equal(proof.delegationSequences.length, 4);
        assert.deepEqual(proof.issues, []);
    }
    assert.equal(row(original, 'ELECTRIC_DUST_WASHER_2').classification, 'Not Verified');
    const boundary = copy();
    boundary.snapshot.items.find(i => i.id === 'COAL_GENERATOR').runtimeConfiguration.getCapacity = 0;
    for (const event of boundary.events.filter(e => e.machineId === 'COAL_GENERATOR' &&
        e.kind === 'guard-branch' && e.callerChain[0].file.endsWith('/AGenerator.java') && e.left === 64))
        event.left = 0;
    boundary.snapshot.items.find(i => i.id === 'STAFF_ELEMENTAL_STORM').runtimeConfiguration.getMaxUseCount = 1;
    boundary.events.find(e => e.machineId === 'STAFF_ELEMENTAL_STORM' && e.kind === 'guard-branch').left = 1;
    assert.equal(row(boundary, 'COAL_GENERATOR').classification, 'Runtime Delegation Verified');
    assert.equal(row(boundary, 'STAFF_ELEMENTAL_STORM').classification, 'Runtime Delegation Verified');
});

test('enabled registry or old observations without raw guard and parent lifecycle cannot prove delegation', () => {
    for (const kind of ['guard-branch', 'register-enter', 'register-return', 'super-enter', 'super-return', 'method-instrumented']) {
        const f = copy();
        f.events = f.events.filter(e => !(e.kind === kind &&
            (e.machineId === 'ELECTRIC_DUST_WASHER' || e.className?.endsWith('/AContainer'))));
        assert.equal(row(f).classification, 'Not Verified', kind);
    }
    const absent = copy(); absent.events = [];
    assert.equal(verify(absent).verified, 0);
});

test('guard operands, actual result, source position and effective settings must agree exactly', () => {
    const mutations = [
        e => { e.branchTaken = !e.branchTaken; }, e => { e.left++; }, e => { e.right = 1; },
        e => { e.line++; }, e => { e.opcode = 'IFNE'; }, e => { e.left = '128'; },
        e => { e.callerChain[0].file = 'unreviewed/AContainer.java'; },
        e => { e.callerChain[0].method = 'other'; }
    ];
    for (const mutate of mutations) {
        const f = copy(); mutate(guard(f));
        assert.equal(row(f).classification, 'Not Verified');
    }
    const missing = copy(); delete missing.snapshot.items.find(i => i.id === 'ELECTRIC_DUST_WASHER').runtimeConfiguration.getSpeed;
    assert.equal(row(missing).classification, 'Not Verified');
    const zero = copy();
    zero.snapshot.items.find(i => i.id === 'ELECTRIC_DUST_WASHER').runtimeConfiguration.getCapacity = 0;
    for (const e of zero.events.filter(e => e.machineId === 'ELECTRIC_DUST_WASHER' && e.kind === 'guard-branch' && [230,245].includes(e.line) && e.left === 128)) {
        e.left = 0; e.branchTaken = e.opcode === 'IFLE';
    }
    assert.equal(row(zero).classification, 'Not Verified', 'consistent failed guards cannot coexist with a verified delegation');
});

test('throw, duplicate invocation, wrong method, thread, phase or parent ordering remain unverified', () => {
    const mutations = [
        events => { events.find(e => e.machineId === 'ELECTRIC_DUST_WASHER' && e.kind === 'register-return').kind = 'register-throw'; },
        events => { events.push({ ...events.find(e => e.machineId === 'ELECTRIC_DUST_WASHER' && e.kind === 'register-enter') }); },
        events => { events.find(e => e.machineId === 'ELECTRIC_DUST_WASHER' && e.kind === 'super-return').method = 'other.register'; },
        events => { events.find(e => e.machineId === 'ELECTRIC_DUST_WASHER' && e.kind === 'super-return').thread++; },
        events => { for (const event of events) event.thread = null; },
        events => { events.find(e => e.machineId === 'ELECTRIC_DUST_WASHER' && e.kind === 'register-return').callerChain[0].file = 'other.java'; },
        events => { events.find(e => e.machineId === 'ELECTRIC_DUST_WASHER' && e.kind === 'super-return').startupPhase = 'after-server-startup'; },
        events => { events.find(e => e.machineId === 'ELECTRIC_DUST_WASHER' && e.kind === 'super-return').sequence = 4405; }
    ];
    for (const mutate of mutations) {
        const f = copy(); mutate(f.events);
        assert.equal(row(f).classification, 'Not Verified');
    }
    for (const field of ['enabled', 'addon']) {
        const f = copy(); f.snapshot.items.find(i => i.id === 'ELECTRIC_DUST_WASHER')[field] = field === 'enabled' ? false : 'OtherAddon';
        assert.equal(row(f).classification, 'Not Verified');
    }
    const f = copy(); f.context.sourceCommit = 'unknown';
    assert.throws(() => verify(f), /source version/);
});
