const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { validateSnapshot } = require('./sf5-registry-runtime.cjs');
const { diagnoseRegistrationTrace } = require('./sf5-registration-trace.cjs');
const { verifyConditionalRuntime } = require('./sf5-conditional-runtime.cjs');
const targets = require('../java/sf5-registry/probe-targets.json');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const POST = 'io/github/thebusybiscuit/slimefun5/implementation/setup/PostSetup.java';
const anchors = [290, 337, 338, 340, 352];
const reviewedFrame = source => source?.file === POST && (
    source.line === 290 && /^(?:loadOreGrinderRecipes|lambda\$loadOreGrinderRecipes\$\d+)$/.test(source.method) ||
    [337, 338, 340].includes(source.line) && source.method === 'addSmelteryRecipe' ||
    source.line === 352 && source.method === 'registerMachineRecipe');
function requireValue(condition, field) { if (!condition) throw new Error('Invalid SF5 Runtime Probe: ' + field); }
function validateBundle(directory, context) {
    const manifest = JSON.parse(fs.readFileSync(path.join(directory, 'manifest.json')));
    requireValue(manifest.schemaVersion === 1 && manifest.bundle === 'SF5 Runtime Probe V1' &&
        manifest.sf5Commit === context.sourceCommit && manifest.jarSha256 === context.jarSha256 &&
        Number.isFinite(Date.parse(manifest.capturedAt)) && ['observe', 'freezer-true', 'freezer-false'].includes(manifest.context), 'manifest provenance');
    requireValue(Array.isArray(manifest.files) && manifest.files.length === 2, 'file list');
    const contents = new Map();
    for (const file of manifest.files) {
        requireValue(['registry.json', 'instrumentation.json'].includes(file.path) && !contents.has(file.path), 'unsafe or duplicate path');
        const filename = path.join(directory, file.path);
        requireValue(!fs.lstatSync(filename).isSymbolicLink(), 'symlink');
        const bytes = fs.readFileSync(filename);
        requireValue(file.bytes === bytes.length && file.sha256 === digest(bytes), 'integrity');
        contents.set(file.path, bytes);
    }
    requireValue(fs.readdirSync(directory).length === 3, 'unexpected file');
    const registryBytes = contents.get('registry.json');
    const snapshot = validateSnapshot(JSON.parse(registryBytes), context);
    const probe = JSON.parse(contents.get('instrumentation.json'));
    requireValue(probe.schemaVersion === 1 && probe.sourceCommit === context.sourceCommit &&
        probe.jarSha256 === context.jarSha256 && probe.instrumentationSha256 === context.instrumentationSha256 &&
        /^[a-f0-9]{64}$/.test(context.instrumentationSha256 || '') &&
        probe.hooksSha256 === context.hooksSha256 && /^[a-f0-9]{64}$/.test(context.hooksSha256 || '') &&
        Number.isFinite(Date.parse(probe.startedAt)) && Number.isFinite(Date.parse(probe.capturedAt)) &&
        typeof probe.sessionId === 'string' && probe.sessionId.length > 0, 'instrumentation binding');
    requireValue(probe.truncated === false && probe.failures === 0 && Array.isArray(probe.events) &&
        probe.events.length <= 50000, 'incomplete collection');
    if (probe.collectionPolicy !== undefined) {
        const policy = probe.collectionPolicy;
        const ids = Object.keys(targets.conditional);
        requireValue(policy?.name === 'conditional-targets-v1' && policy.eventLimit === 50000 &&
            Array.isArray(policy.lifecycleTargets) && policy.lifecycleTargets.length === ids.length &&
            new Set(policy.lifecycleTargets).size === ids.length && ids.every(id => policy.lifecycleTargets.includes(id)) &&
            probe.excludedEvents && !Array.isArray(probe.excludedEvents) && typeof probe.excludedEvents === 'object' &&
            Object.entries(probe.excludedEvents).every(([kind, count]) =>
                ['register-enter', 'register-return', 'register-throw', 'super-enter', 'super-return', 'guard-branch'].includes(kind) &&
                Number.isSafeInteger(count) && count >= 0), 'collection scope');
    } else requireValue(probe.excludedEvents === undefined, 'collection scope: unexplained excluded events');
    probe.events.forEach((event, index) => requireValue(event.sequence === index + 1 &&
        typeof event.kind === 'string' &&
        ['Registry', 'Instrumentation', 'Machine Execution', 'Player Interaction'].includes(event.layer) &&
        Number.isFinite(Date.parse(event.capturedAt)), 'event ordering or layer'));
    for (const event of probe.events) {
        if (event.layer === 'Player Interaction') requireValue(
            ['interaction-before', 'interaction-after'].includes(event.kind) &&
            typeof event.interactionId === 'string' && event.interactionId.length > 0 &&
            event.trigger === 'observed-bukkit-event-dispatch' && event.networkOriginVerified === false,
        'unproven player interaction');
        if (event.kind.startsWith('random-')) requireValue(event.layer === 'Machine Execution' &&
            event.exactProbabilityProven === false, 'sample probability claim');
    }
    requireValue(probe.events[0]?.kind === 'agent-start', 'agent did not start before capture');
    const ids = ['FREEZER', 'FREEZER_2', 'FREEZER_3'];
    if (['freezer-true', 'freezer-false'].includes(manifest.context)) {
        const expected = manifest.context === 'freezer-true';
        requireValue(ids.every(id => snapshot.items.find(item => item.id === id)?.settings['use-vanilla-ratios'] === expected), 'Freezer setting context');
    }
    const registrationEvents = probe.events.filter(event => event.kind === 'processing-registration' &&
        event.phase === 'startup-postsetup' &&
        event.postSetupSources?.some(reviewedFrame));
    const trace = { schemaVersion: 1, phase: 'startup-postsetup', sourceCommit: context.sourceCommit,
        jarSha256: context.jarSha256, instrumentationSha256: context.instrumentationSha256,
        registrySha256: digest(registryBytes), machineIds: [...new Set(registrationEvents.map(event => event.machineId))],
        events: registrationEvents.map((event, index) => ({ ...event, sequence: index + 1, captureSequence: event.sequence,
            phase: 'startup-postsetup', source: [...event.postSetupSources].reverse().find(reviewedFrame) })) };
    const sourceAnchors = registrationEvents.flatMap(event => event.postSetupSources).filter(reviewedFrame);
    const registration = trace.events.length ? diagnoseRegistrationTrace(trace, registryBytes, { ...context, sourceAnchors }) : null;
    const callsiteCoverage = anchors.map(line => ({ file: POST, line,
        observed: registrationEvents.some(event => event.postSetupSources.some(source => source.file === POST && source.line === line)) }));
    const outcomes = [];
    const active = new Map();
    for (const event of probe.events) {
        const stack = active.get(event.thread) || [];
        if (event.kind === 'register-enter') {
            const outcome = { machineId: event.machineId, method: event.method, entrySequence: event.sequence,
                guards: [], superEntered: 0, superReturned: 0, exitSequence: null };
            outcomes.push(outcome); stack.push(outcome); active.set(event.thread, stack);
        } else if (stack.length && stack.at(-1).machineId === event.machineId) {
            const outcome = stack.at(-1);
            if (event.kind === 'guard-branch') outcome.guards.push(event);
            if (event.kind === 'super-enter') outcome.superEntered++;
            if (event.kind === 'super-return') outcome.superReturned++;
            if (['register-return', 'register-throw'].includes(event.kind) && outcome.method === event.method) {
                outcome.exitSequence = event.sequence; outcome.exitKind = event.kind; stack.pop();
            }
        }
    }
    for (const outcome of outcomes) outcome.observation = !outcome.exitSequence ? 'Incomplete Invocation' :
        outcome.exitKind === 'register-throw' ? 'Exceptional Exit' :
        outcome.superEntered === 0 ? 'Returned Without Super Delegation' :
            outcome.superEntered === 1 && outcome.superReturned === 1 ? 'Super Delegation Completed' : 'Ambiguous Delegation';
    return { schemaVersion: 1, sessionId: probe.sessionId, context: manifest.context, trace, registration, callsiteCoverage,
        collection: { policy: probe.collectionPolicy ?? { name: 'all', eventLimit: 50000 },
            excludedEvents: probe.excludedEvents ?? {}, capturedEvents: probe.events.length,
            remainingEvents: 50000 - probe.events.length },
        conditionalInvocations: outcomes,
        conditionalProof: verifyConditionalRuntime(probe.events, snapshot, context),
        conditionalCoverage: Object.entries(targets.conditional).map(([machineId, owner]) => ({ machineId, owner,
            effectiveConfiguration: snapshot.items.find(item => item.id === machineId)?.runtimeConfiguration ?? null,
            observations: outcomes.filter(row => row.machineId === machineId && row.method.endsWith('/' + owner + '.register')) })),
        instrumentedMethods: probe.events.filter(event => event.kind === 'method-instrumented'),
        eventsByLayer: Object.fromEntries(['Instrumentation', 'Machine Execution', 'Player Interaction'].map(layer =>
            [layer, probe.events.filter(event => event.layer === layer).length])),
        registryItemCount: snapshot.items.length,
        unattributedPostSetupEvents: probe.events.filter(event => event.kind === 'processing-registration' &&
            event.postSetupSources?.length && !registrationEvents.includes(event)),
        recipePromotionAllowed: false, exactProbabilityProvenBySamples: false };
}
module.exports = { validateBundle };
