const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { build } = require('../../BIO engine/scripts/build-sf5-runtime-probe.cjs');
const { validateBundle, summarizeExecution } = require('../../BIO engine/scripts/lib/sf5-runtime-probe.cjs');
const fixture = require('../fixtures/sf5-registration-trace.cjs');
const jarProof = require('../fixtures/sf5-probe/jar-provenance.json');
const { validateSnapshot } = require('../../BIO engine/scripts/lib/sf5-registry-runtime.cjs');
const root = path.resolve(__dirname, '../..');
const digest = value => createHash('sha256').update(value).digest('hex');
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'obsf-runtime-probe-'));

test('JDK probe transforms real branch bytecode without changing early returns or superclass delegation', () => {
    const directory = temp();
    try {
        const jdk = process.env.OBSF_PROBE_JDK || process.env.JAVA_HOME;
        assert.ok(jdk, 'Set JAVA_HOME to JDK 25');
        const result = build({ jdk, output: path.join(directory, 'build') });
        const bin = name => path.join(jdk, 'bin', name + (process.platform === 'win32' ? '.exe' : ''));
        const sources = path.join(root, 'tests/fixtures/sf5-probe');
        const fixtureClasses = path.join(directory, 'fixture-classes');
        fs.mkdirSync(fixtureClasses);
        const classpath = [result.classes, fixtureClasses].join(path.delimiter);
        const run = (name, args) => {
            const child = spawnSync(bin(name), args, { encoding: 'utf8', windowsHide: true, timeout: 120000, maxBuffer: 32 * 1024 * 1024 });
            assert.equal(child.status, 0, child.error?.message || child.stderr); return child.stdout;
        };
        assert.match(run('jar', ['--list', '--file', result.hooks]), /ProbeHooks\$Execution\.class/);
        run('javac', ['-g', '-cp', result.classes, '-d', fixtureClasses,
            ...fs.readdirSync(sources, { recursive: true }).filter(name => name.endsWith('.java')).map(name => path.join(sources, name))]);
        const data = JSON.parse(run('java', ['-Xverify:all', '-cp', classpath, 'ProbeHarness', fixtureClasses]));
        assert.equal(data.failures, 0);
        assert.equal(data.events.filter(e => e.kind === 'register-enter').length, 6);
        assert.equal(data.events.filter(e => e.kind === 'register-return').length, 5);
        assert.equal(data.events.filter(e => e.kind === 'register-throw').length, 1);
        assert.equal(data.events.filter(e => e.kind === 'super-enter').length, 2);
        assert.equal(data.events.filter(e => e.kind === 'super-return').length, 2);
        assert.deepEqual(data.events.filter(e => e.kind === 'guard-branch' && e.left !== undefined).map(e => e.branchTaken), [false, true]);
        assert.ok(data.events.some(e => e.kind === 'guard-branch' && e.leftNull === true));
        const registration = data.events.find(e => e.kind === 'processing-registration');
        assert.equal(registration.ticks, 4);
        assert.equal(registration.outputs.length, 2);
        assert.equal(registration.phase, 'other-registration');
        assert.ok(registration.outputs.every(stack => stack.bytes && stack.amount === 1));
        const execution = data.events.filter(e => e.layer === 'Machine Execution');
        assert.equal(execution[0].interactionId, null);
        assert.equal(execution[0].inventory.contents[0].amount, 2);
        assert.equal(execution[1].inventory.contents[0].amount, 1);
        assert.equal(execution.at(-1).interactionId?.length, 36);
        assert.equal(data.events.filter(e => e.layer === 'Player Interaction').length, 2);
        assert.equal(data.events.find(e => e.kind === 'random-output-observation').exactProbabilityProven, false);
        assert.ok(data.events.filter(e => e.layer === 'Player Interaction').every(e => e.networkOriginVerified === false));
        const machines = JSON.parse(run('java', ['-Xverify:all', '-cp', classpath, 'MachineExecutionHarness', fixtureClasses]));
        const overloads = JSON.parse(run('java', ['-Xverify:all', '-cp', classpath, 'MachineExecutionHarness', fixtureClasses, 'wrong-descriptors']));
        assert.ok(!overloads.events.some(e => e.kind === 'callsite-instrumented'), 'wrong delivery overloads cannot satisfy preflight');
        const context = JSON.parse(run('java', ['-Xverify:all', '-cp', classpath, 'MachineExecutionHarness', fixtureClasses, 'context']));
        assert.equal(context.failures, 0);
        assert.equal(context.events.filter(e => e.kind === 'execution-abrupt').length, 1);
        assert.ok(context.events.filter(e => e.kind === 'random-output-observation').every(e => e.consumerMachineId === null),
            'exception and early return must not attribute an untracked instance to the last target');
        const idle = JSON.parse(run('java', ['-Xverify:all', '-cp', classpath, 'MachineExecutionHarness', fixtureClasses, 'idle']));
        assert.equal(idle.failures, 0); assert.equal(idle.truncated, false);
        assert.ok(idle.events.length < 100, '20,000 identical idle ticks must not exhaust the cap');
        assert.equal(idle.tickCompression.length, 2, 'different machine instances must not coalesce');
        assert.equal(idle.tickCompression.reduce((sum, row) => sum + (row.suppressedTicks || 0), 0), 19999);
        assert.ok(idle.events.some(e => e.kind === 'execution-before' && e.charge === 0), 'no-power witness retained');
        assert.ok(idle.events.some(e => e.kind === 'execution-before' && e.inventory.contents[0]?.amount === 3 && !e.operation.active), 'blocked-input witness retained');
        assert.ok(idle.events.some(e => e.kind === 'dynamic-recipe-selection' && e.selected), 'valid processing retained');
        assert.equal(machines.completed.failures, 0);
        assert.equal(machines.heldAmount, 4);
        assert.equal(machines.selections, 5, 'four panning selections plus one independent provider call; probe must not add any');
        assert.equal(machines.exceptionPreserved, true);
        const electric = machines.completed.events.filter(e => e.machineId === 'ELECTRIC_DUST_WASHER');
        assert.equal(electric.filter(e => e.kind === 'execution-before').length, 2);
        assert.equal(electric.find(e => e.kind === 'execution-before').effectiveConfiguration.legacyMode, false);
        assert.equal(electric.find(e => e.kind === 'dynamic-recipe-selection').outputs.length, 1);
        assert.equal(electric.find(e => e.kind === 'dynamic-recipe-selection').ticks, 2);
        assert.equal(electric.find(e => e.kind === 'random-output-observation').providerId, 'ORE_WASHER');
        assert.equal(electric.filter(e => e.kind === 'execution-after')[0].operation.active, true);
        assert.equal(electric.filter(e => e.kind === 'execution-after')[1].operation.active, false);
        assert.equal(machines.pending.events.filter(e => e.kind === 'panning-callback-return').length, 0);
        const linked = machines.completed.events.find(e => e.kind === 'panning-callback-linked');
        const callback = machines.completed.events.find(e => e.kind === 'panning-callback-return');
        assert.equal(linked.callbackId, callback.callbackId);
        assert.equal(linked.executionId, callback.executionId);
        assert.equal(linked.interactionId, callback.interactionId);
        assert.equal(linked.interactionId.length, 36);
        assert.notEqual(linked.thread, callback.thread);
        assert.equal(machines.completed.events.filter(e => e.kind === 'panning-inventory-delivery').length, 2);
        assert.ok(machines.completed.events.some(e => e.kind === 'panning-world-delivery' && e.entityValid && !e.entityDead));
        assert.ok(machines.completed.events.some(e => e.kind === 'panning-inventory-delivery' && Object.keys(e.leftovers).length === 1));
        assert.equal(machines.completed.events.filter(e => e.kind === 'panning-callback-abrupt').length, 1);
        assert.ok(machines.completed.events.some(e => e.kind === 'random-output-observation' &&
            e.machineId === 'AUTOMATED_PANNING_MACHINE' && e.providerId === 'NETHER_GOLD_PAN'));
        const independentRandom = machines.completed.events.filter(e => e.kind === 'random-output-observation').at(-1);
        assert.equal(independentRandom.consumerMachineId, null, 'a failed handler must not leak consumer context');
        assert.equal(independentRandom.executionContextVerified, false);
        assert.equal(summarizeExecution(machines.pending).pendingCallbacks, 1);
        const observations = summarizeExecution(machines.completed);
        assert.equal(observations.capabilities.electricDustWasher.instrumented, true);
        assert.equal(observations.capabilities.automatedPanningMachine.instrumented, true);
        assert.equal(observations.electricDustWasher.calls.length, 2);
        assert.equal(observations.electricDustWasher.calls[0].randomSelections[0].consumerMachineId, 'ELECTRIC_DUST_WASHER');
        assert.equal(observations.panningOperations[0].randomSelections[0].providerId, 'GOLD_PAN');
        assert.deepEqual(observations.panningOperations.map(row => row.state), [
            'Callback Returned; Inventory Result Recorded', 'Callback Returned; World Entity Recorded',
            'Callback Returned With Leftovers', 'Callback Abrupt', 'Handler Without Linked Callback', 'Handler Incomplete']);
        const scoped = JSON.parse(run('java', ['-Dobsf.probe.lifecycle-targets=SELECTED', '-cp', classpath, 'ProbeHarness', 'scope']));
        assert.deepEqual(scoped.excludedEvents, { 'register-enter': 1, 'guard-branch': 1 });
        assert.equal(scoped.events.filter(e => e.kind === 'register-enter').length, 1);
        for (const kind of ['processing-registration', 'capture-error', 'execution-before', 'interaction-before'])
            assert.ok(scoped.events.some(e => e.kind === kind), kind + ' must never be scope-filtered');
        assert.deepEqual(scoped.events.map(e => e.sequence), [1, 2, 3, 4, 5, 6]);
        const unlimitedScope = JSON.parse(run('java', ['-cp', classpath, 'ProbeHarness', 'scope']));
        assert.equal(unlimitedScope.events.length, 8);
        assert.equal(unlimitedScope.collectionPolicy, undefined);
        const capped = JSON.parse(run('java', ['-Dobsf.probe.lifecycle-targets=SELECTED', '-cp', classpath, 'ProbeHarness', 'scope', 'cap']));
        assert.equal(capped.events.length, 50000);
        assert.equal(capped.truncated, true);
        assert.equal(capped.collectionPolicy.eventLimit, 50000);
        const activated = JSON.parse(run('java', ['-Dobsf.probe.sf5-sha256=5dca3ca6f1bc4995ed1518a8caf22da73280e6dd8ff3b4ed0ff345d4b45ff261',
            '-javaagent:' + result.agent, '-cp', fixtureClasses, 'ProbeHarness', 'snapshot']));
        assert.equal(activated.events[0].kind, 'agent-start');
        const denied = spawnSync(bin('java'), ['-cp', classpath, 'ProbeHarness', 'reject'], { encoding: 'utf8', windowsHide: true });
        assert.equal(denied.status, 7);
        assert.match(denied.stderr + denied.stdout, /reviewed SF5 JAR hash/);
        const late = spawnSync(bin('java'), ['-Dobsf.probe.sf5-sha256=5dca3ca6f1bc4995ed1518a8caf22da73280e6dd8ff3b4ed0ff345d4b45ff261',
            '-cp', classpath, 'ProbeHarness', 'late'], { encoding: 'utf8', windowsHide: true });
        assert.equal(late.status, 8);
        assert.match(late.stderr, /before target class loading/);
        const written = run('java', ['-cp', classpath, 'ProbeHarness', 'bundle', directory]).trim();
        const manifest = JSON.parse(fs.readFileSync(path.join(written, 'manifest.json')));
        assert.equal(manifest.files.length, 2);
        for (const file of manifest.files) {
            const bytes = fs.readFileSync(path.join(written, file.path));
            assert.equal(file.bytes, bytes.length);
            assert.equal(file.sha256, digest(bytes));
        }
        assert.throws(() => build({ jdk, output: path.join(directory, 'build') }), /fresh/);
    } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

function bundle(directory) {
    const f = fixture();
    const now = '2026-12-04T00:00:00Z';
    f.context.hooksSha256 = 'c'.repeat(64);
    const instrumentation = { schemaVersion: 1, sessionId: 'synthetic-session', sourceCommit: f.context.sourceCommit,
        jarSha256: f.context.jarSha256, instrumentationSha256: f.context.instrumentationSha256,
        hooksSha256: f.context.hooksSha256, startedAt: now, capturedAt: now,
        truncated: false, failures: 0, events: [{ sequence: 1, kind: 'agent-start', layer: 'Instrumentation', capturedAt: now },
            ...f.trace.events.map((event, index) => ({ ...event, sequence: index + 2, kind: 'processing-registration',
                layer: 'Instrumentation', capturedAt: now, postSetupSources: [event.source] }))] };
    const files = { 'registry.json': f.registryBytes, 'instrumentation.json': Buffer.from(JSON.stringify(instrumentation)) };
    for (const [name, bytes] of Object.entries(files)) fs.writeFileSync(path.join(directory, name), bytes);
    const manifest = { schemaVersion: 1, bundle: 'SF5 Runtime Probe V1', capturedAt: now, sf5Commit: f.context.sourceCommit,
        jarSha256: f.context.jarSha256, context: 'observe', files: Object.entries(files).map(([name, bytes]) =>
            ({ path: name, bytes: bytes.length, sha256: digest(bytes) })) };
    fs.writeFileSync(path.join(directory, 'manifest.json'), JSON.stringify(manifest));
    return { ...f, instrumentation, manifest };
}

function rewrite(directory, f) {
    const files = { 'registry.json': f.registryBytes, 'instrumentation.json': Buffer.from(JSON.stringify(f.instrumentation)) };
    for (const [name, bytes] of Object.entries(files)) {
        fs.writeFileSync(path.join(directory, name), bytes);
        Object.assign(f.manifest.files.find(file => file.path === name), { bytes: bytes.length, sha256: digest(bytes) });
    }
    fs.writeFileSync(path.join(directory, 'manifest.json'), JSON.stringify(f.manifest));
}

test('operation capture binds the expected exporter hash while legacy bundles remain explicitly unverified', () => {
    const directory = temp();
    try {
        const f = bundle(directory);
        assert.equal(validateBundle(directory, f.context).captureTriggerVerified, false);
        const context = { ...f.context, exporterSha256: 'd'.repeat(64) };
        assert.throws(() => validateBundle(directory, context), /exporter capture binding/);
        Object.assign(f.manifest, { captureTrigger: 'console-command', exporterSha256: context.exporterSha256,
            plugins: [{ name: 'ObsfSf5Registry', enabled: true, sha256: context.exporterSha256 }] });
        rewrite(directory, f);
        assert.equal(validateBundle(directory, context).captureTriggerVerified, true);
        f.manifest.plugins[0].sha256 = 'e'.repeat(64); rewrite(directory, f);
        assert.throws(() => validateBundle(directory, context), /exporter capture binding/);
        f.manifest.plugins[0].sha256 = context.exporterSha256; f.manifest.captureTrigger = 'invented'; rewrite(directory, f);
        assert.throws(() => validateBundle(directory, context), /exporter capture binding/);
    } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('tick compression is explicit, counted and rejects unexplained or impossible accounting', () => {
    const directory = temp();
    try {
        const f = bundle(directory);
        f.instrumentation.tickCompressionPolicy = 'consecutive-identical-no-progress-v1';
        f.instrumentation.tickCompression = [{ deviceScopeId: 'synthetic-instance', machineId: 'FREEZER', location: 'fixture',
            lastWitnessExecutionId: 'synthetic-tick', suppressedTicks: 10, suppressedEvents: 20,
            firstSuppressedAt: '2026-12-04T00:00:00Z', lastSuppressedAt: '2026-12-04T00:00:01Z' }];
        rewrite(directory, f); assert.equal(validateBundle(directory, f.context).collection.tickCompression[0].suppressedTicks, 10);
        f.instrumentation.tickCompression[0].suppressedEvents = 1; rewrite(directory, f);
        assert.throws(() => validateBundle(directory, f.context), /compression accounting/);
        delete f.instrumentation.tickCompressionPolicy; rewrite(directory, f);
        assert.throws(() => validateBundle(directory, f.context), /unexplained tick compression/);
    } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('targeted collection declares exact scope and exclusions without relaxing completeness or mandatory event retention', () => {
    const directory = temp();
    try {
        const f = bundle(directory);
        const ids = Object.keys(require('../../BIO engine/scripts/java/sf5-registry/probe-targets.json').conditional);
        f.instrumentation.collectionPolicy = { name: 'conditional-targets-v1', lifecycleTargets: ids, eventLimit: 50000 };
        f.instrumentation.excludedEvents = { 'guard-branch': 45288 };
        rewrite(directory, f);
        const report = validateBundle(directory, f.context);
        assert.equal(report.registration.complete, true);
        assert.equal(report.collection.excludedEvents['guard-branch'], 45288);
        for (const mutate of [
            value => { value.collectionPolicy.eventLimit = 100000; },
            value => { value.collectionPolicy.lifecycleTargets = ids.slice(1); },
            value => { value.excludedEvents['processing-registration'] = 1; },
            value => { value.excludedEvents['guard-branch'] = -1; },
            value => { delete value.collectionPolicy; },
            value => { value.truncated = true; }
        ]) {
            const before = structuredClone(f.instrumentation);
            mutate(f.instrumentation); rewrite(directory, f);
            assert.throws(() => validateBundle(directory, f.context), /collection/);
            f.instrumentation = before;
        }
    } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('probe bundle reuses Registry and Trace contracts, preserving multiplicity without promoting samples', () => {
    const directory = temp();
    try {
        const f = bundle(directory);
        const report = validateBundle(directory, f.context);
        assert.equal(report.registration.complete, true);
        assert.equal(report.trace.events.length, 2);
        assert.equal(report.trace.events[0].captureSequence, 2);
        assert.equal(report.recipePromotionAllowed, false);
        assert.equal(report.captureTrigger, 'unspecified-legacy');
        f.manifest.captureTrigger = 'console-command'; rewrite(directory, f);
        assert.equal(validateBundle(directory, f.context).captureTrigger, 'console-command');
        f.manifest.captureTrigger = 'player-command'; rewrite(directory, f);
        assert.throws(() => validateBundle(directory, f.context), /manifest provenance/);
        delete f.manifest.captureTrigger; rewrite(directory, f);
        assert.equal(report.conditionalProof.total, 26);
        assert.equal(report.conditionalProof.verified, 0);
        assert.equal(report.conditionalProof.constructionNeutralityProven, false);
        assert.equal(report.exactProbabilityProvenBySamples, false);
        assert.equal(report.callsiteCoverage.filter(row => row.observed).length, 1);
        const child = spawnSync(process.execPath, [path.join(root, 'BIO engine/scripts/verify-sf5-runtime-probe.cjs'),
            '--bundle=' + directory, '--sf5-sha256=' + f.context.jarSha256,
            '--agent-sha256=' + f.context.instrumentationSha256, '--hooks-sha256=' + f.context.hooksSha256],
        { encoding: 'utf8', windowsHide: true });
        assert.equal(child.status, 0, child.stderr);
        assert.equal(JSON.parse(child.stdout).registration.complete, true);
    } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('mixed real target bundle reports incomplete with all events and the CLI refuses acceptance', () => {
    const directory = temp();
    try {
        const f = bundle(directory);
        const real = require('../fixtures/sf5-probe/postsetup-addon-target.json');
        f.context = { ...real.context, hooksSha256: f.context.hooksSha256 };
        f.registryBytes = Buffer.from(JSON.stringify(real.snapshot));
        Object.assign(f.manifest, { jarSha256: real.context.jarSha256 });
        Object.assign(f.instrumentation, { jarSha256: real.context.jarSha256,
            instrumentationSha256: real.context.instrumentationSha256 });
        f.instrumentation.events = [f.instrumentation.events[0], ...real.trace.events.map((event, index) => ({
            ...event, sequence: index + 2, capturedAt: f.instrumentation.capturedAt, layer: 'Instrumentation',
            kind: 'processing-registration', postSetupSources: [event.source] }))];
        rewrite(directory, f);
        const report = validateBundle(directory, f.context);
        assert.equal(report.registration.complete, false);
        assert.equal(report.trace.events.length, 2);
        assert.equal(report.registration.rejectedEvents.length, 1);
        const args = [path.join(root, 'BIO engine/scripts/verify-sf5-runtime-probe.cjs'), '--bundle=' + directory,
            '--sf5-sha256=' + f.context.jarSha256, '--agent-sha256=' + f.context.instrumentationSha256,
            '--hooks-sha256=' + f.context.hooksSha256];
        const child = spawnSync(process.execPath, args, { encoding: 'utf8', windowsHide: true });
        assert.equal(child.status, 1);
        assert.equal(JSON.parse(child.stdout).registration.eventAccounting.rejected, 1);
        assert.match(child.stderr, /remains incomplete/);
        f.instrumentation.events = [f.instrumentation.events[0]]; rewrite(directory, f);
        const missing = spawnSync(process.execPath, args, { encoding: 'utf8', windowsHide: true });
        assert.equal(missing.status, 1);
        assert.equal(JSON.parse(missing.stdout).registration, null);
    } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('probe rejects corruption, truncation, unsafe paths and mixed Freezer settings', () => {
    for (const mutate of [f => { f.manifest.files[0].path = '../registry.json'; },
        f => { f.manifest.files[0].sha256 = '0'.repeat(64); },
        f => { f.manifest.context = 'freezer-true'; },
        f => { f.instrumentation.truncated = true; }, f => { f.instrumentation.failures = 1; },
        f => { f.instrumentation.events[0].sequence = 2; }]) {
        const directory = temp();
        try {
            const f = bundle(directory); mutate(f);
            const bytes = Buffer.from(JSON.stringify(f.instrumentation));
            fs.writeFileSync(path.join(directory, 'instrumentation.json'), bytes);
            Object.assign(f.manifest.files[1], { bytes: bytes.length, sha256: digest(bytes) });
            fs.writeFileSync(path.join(directory, 'manifest.json'), JSON.stringify(f.manifest));
            assert.throws(() => validateBundle(directory, f.context), /Invalid SF5/);
        } finally { fs.rmSync(directory, { recursive: true, force: true }); }
    }
});

test('audited message-only repack remains source-bound and rejects changed descriptors or unknown JARs', () => {
    const f = fixture();
    const snapshot = JSON.parse(f.registryBytes);
    snapshot.jarSha256 = jarProof.candidateSha256;
    const context = { ...f.context, jarSha256: jarProof.candidateSha256 };
    assert.equal(jarProof.classDifferences, 0);
    assert.deepEqual(jarProof.differences.map(row => row.path), ['languages/zh-TW/messages.yml']);
    assert.equal(validateSnapshot(snapshot, context), snapshot);
    assert.throws(() => validateSnapshot({ ...snapshot, descriptorVersion: '5.3.3' }, context), /JAR provenance/);
    assert.throws(() => validateSnapshot({ ...snapshot, jarSha256: '0'.repeat(64) }, { ...context, jarSha256: '0'.repeat(64) }), /JAR provenance/);
});

test('true and false Freezer contexts remain independent and reject a single mixed effective setting', () => {
    for (const expected of [true, false]) {
        const directory = temp();
        try {
            const f = bundle(directory);
            const snapshot = JSON.parse(f.registryBytes);
            for (const id of ['FREEZER', 'FREEZER_2', 'FREEZER_3']) snapshot.items.push({ ...structuredClone(snapshot.items[0]),
                id, settings: { 'use-vanilla-ratios': expected } });
            f.manifest.context = 'freezer-' + expected;
            f.instrumentation.sessionId = 'synthetic-' + expected;
            f.registryBytes = Buffer.from(JSON.stringify(snapshot)); rewrite(directory, f);
            const report = validateBundle(directory, f.context);
            assert.equal(report.context, f.manifest.context);
            assert.equal(report.registration.complete, true);
            snapshot.items.at(-1).settings['use-vanilla-ratios'] = !expected;
            f.registryBytes = Buffer.from(JSON.stringify(snapshot)); rewrite(directory, f);
            assert.throws(() => validateBundle(directory, f.context), /Freezer setting context/);
        } finally { fs.rmSync(directory, { recursive: true, force: true }); }
    }
});

test('conditional report distinguishes completed delegation, early return, explicit throw and incomplete invocation', () => {
    const directory = temp();
    try {
        const f = bundle(directory);
        const kinds = ['register-enter', 'guard-branch', 'super-enter', 'super-return', 'register-return',
            'register-enter', 'register-return', 'register-enter', 'register-throw', 'register-enter'];
        const events = kinds.map((kind, index) => ({ sequence: index + 4, capturedAt: '2026-12-04T00:00:00Z',
            kind, layer: 'Instrumentation', thread: 1, machineId: 'COAL_GENERATOR', method: 'source/AGenerator.register' }));
        f.instrumentation.events.push(...events); rewrite(directory, f);
        const report = validateBundle(directory, f.context);
        assert.deepEqual(report.conditionalInvocations.map(row => row.observation), [
            'Super Delegation Completed', 'Returned Without Super Delegation', 'Exceptional Exit', 'Incomplete Invocation']);
        assert.equal(report.conditionalCoverage.length, 26);
        assert.equal(report.conditionalCoverage.find(row => row.machineId === 'COAL_GENERATOR').observations.length, 4);
        assert.equal(report.recipePromotionAllowed, false);
    } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('direct method calls and finite samples cannot be relabelled as authenticated player or exact probability proof', () => {
    for (const event of [
        { kind: 'execution-after', layer: 'Player Interaction', trigger: 'direct-method' },
        { kind: 'interaction-before', layer: 'Player Interaction', trigger: 'observed-bukkit-event-dispatch',
            interactionId: 'synthetic', networkOriginVerified: true },
        { kind: 'random-output-observation', layer: 'Machine Execution', exactProbabilityProven: true }
    ]) {
        const directory = temp();
        try {
            const f = bundle(directory);
            f.instrumentation.events.push({ sequence: 4, capturedAt: '2026-12-04T00:00:00Z', ...event });
            rewrite(directory, f);
            assert.throws(() => validateBundle(directory, f.context), /player interaction|probability claim/);
        } finally { fs.rmSync(directory, { recursive: true, force: true }); }
    }
});
