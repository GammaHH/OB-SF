const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { validateSnapshot, validateProcessingRecipe } = require('./sf5-registry-runtime.cjs');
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
function summarizeExecution(probe) {
    const version = probe.executionCoverageVersion ?? 0;
    requireValue([0, 1].includes(version), 'execution coverage version');
    const events = probe.events;
    const panning = events.filter(event => event.kind.startsWith('panning-'));
    const dynamic = events.filter(event => event.kind === 'dynamic-recipe-selection');
    requireValue(!(panning.length || dynamic.length) || version === 1, 'execution coverage binding');
    const text = value => typeof value === 'string' && value.length > 0;
    const methods = events.filter(event => event.kind === 'method-instrumented');
    const hasMethod = (owner, method, descriptor) => methods.some(event => event.className?.endsWith('/' + owner) &&
        event.method === method && event.descriptor === descriptor);
    const callsites = events.filter(event => event.kind === 'callsite-instrumented' && event.className?.endsWith('/AutomatedPanningMachine'));
    const baseTick = hasMethod('AContainer', 'tick', '(Lorg/bukkit/block/Block;)V');
    const panningCallsites = ['TaskQueue.thenRun', 'MultiBlockCraftEvent.getOutput', 'Inventory.addItem', 'World.dropItemNaturally'];
    const groups = new Map();
    for (const event of panning) {
        requireValue(version === 1 && event.layer === 'Machine Execution' &&
            event.machineId === 'AUTOMATED_PANNING_MACHINE' && text(event.executionId), 'panning execution identity');
        if (!groups.has(event.executionId)) groups.set(event.executionId, []);
        groups.get(event.executionId).push(event);
    }
    const callbackIds = panning.filter(event => event.kind === 'panning-callback-linked').map(event => event.callbackId);
    requireValue(callbackIds.every(text) && new Set(callbackIds).size === callbackIds.length, 'panning callback ID reuse');
    const panningOperations = [...groups].map(([executionId, rows]) => {
        const kinds = kind => rows.filter(event => event.kind === kind);
        const entries = kinds('panning-handler-enter'), exits = kinds('panning-handler-return');
        const links = kinds('panning-callback-linked'), begins = kinds('panning-callback-enter');
        const returns = kinds('panning-callback-return'), abrupt = kinds('panning-callback-abrupt');
        requireValue(entries.length === 1 && exits.length <= 1 && links.length <= 1, 'panning handler cardinality');
        const entry = entries[0], link = links[0];
        const selections = kinds('panning-output-selected');
        requireValue(selections.length <= 1 && (!link || selections.length === 1 &&
            entry.sequence < selections[0].sequence && selections[0].sequence < link.sequence), 'panning approved selection');
        requireValue(text(entry.playerId) && text(entry.location), 'panning actor or location');
        requireValue(rows.every(event => event.sequence >= entry.sequence && event.interactionId === entry.interactionId), 'panning origin correlation');
        for (const event of [...entries, ...exits, ...begins, ...returns, ...abrupt]) {
            requireValue(event.playerId === entry.playerId && event.location === entry.location, 'panning actor correlation');
            validateProcessingRecipe({ inputs: event.playerInventory, outputs: [], ticks: 0 });
        }
        for (const event of kinds('panning-output-selected')) validateProcessingRecipe({ inputs: [], outputs: [event.output], ticks: 0 });
        const callbackEvents = rows.filter(event => ['panning-callback-enter', 'panning-callback-return', 'panning-callback-abrupt',
            'panning-inventory-delivery', 'panning-world-delivery'].includes(event.kind));
        requireValue(!callbackEvents.length || link && text(link.callbackId) && callbackEvents.every(event =>
            event.callbackId === link.callbackId && event.sequence > link.sequence), 'panning callback correlation');
        requireValue(!link || link.sequence > entry.sequence, 'panning callback link order');
        const deliveries = [...kinds('panning-inventory-delivery'), ...kinds('panning-world-delivery')];
        for (const event of deliveries) {
            requireValue(begins.some(begin => begin.sequence < event.sequence) &&
                ![...returns, ...abrupt].some(end => end.sequence < event.sequence), 'delivery outside callback');
            if (event.kind === 'panning-inventory-delivery') {
                requireValue(event.leftovers && typeof event.leftovers === 'object' && !Array.isArray(event.leftovers), 'inventory leftovers');
                validateProcessingRecipe({ inputs: event.requested, outputs: Object.values(event.leftovers), ticks: 0 });
                validateProcessingRecipe({ inputs: event.inventoryBefore, outputs: event.inventoryAfter, ticks: 0 });
            } else {
                requireValue(text(event.entityId) && typeof event.entityValid === 'boolean' && typeof event.entityDead === 'boolean', 'drop entity result');
                validateProcessingRecipe({ inputs: [event.requested], outputs: [event.output], ticks: 0 });
            }
        }
        let state = !link ? exits.length ? 'Handler Without Linked Callback' : 'Handler Incomplete' : !begins.length ? 'Awaiting Callback' :
            abrupt.length ? 'Callback Abrupt' : !returns.length ? 'Callback Incomplete' : 'Callback Returned Without Delivery';
        const ordered = exits.length === 1 && begins.length === 1 && returns.length === 1 && abrupt.length === 0 &&
            entry.sequence < exits[0].sequence && exits[0].sequence < begins[0].sequence && begins[0].sequence < returns[0].sequence;
        if (returns.length && !ordered) state = 'Ambiguous Or Incomplete Invocation';
        else if (ordered && deliveries.length === 1) {
            const delivery = deliveries[0];
            state = delivery.kind === 'panning-inventory-delivery' ? Object.keys(delivery.leftovers).length ?
                'Callback Returned With Leftovers' : 'Callback Returned; Inventory Result Recorded' :
                delivery.entityValid && !delivery.entityDead ? 'Callback Returned; World Entity Recorded' : 'World Drop Not Confirmed';
        } else if (deliveries.length > 1) state = 'Multiple Delivery Calls Require Review';
        if (ordered && deliveries.length === 0 && selections[0]?.output?.material === 'minecraft:air')
            state = 'Callback Returned; AIR Selected (No Delivery)';
        return { executionId, interactionId: entry.interactionId, handlerReturned: exits.length === 1,
            playerInteractionObserved: text(entry.interactionId) && events.some(event => event.kind === 'interaction-before' &&
                event.layer === 'Player Interaction' && event.interactionId === entry.interactionId && event.sequence < entry.sequence &&
                event.playerId === entry.playerId && event.location === entry.location) &&
                events.some(event => event.kind === 'interaction-after' && event.layer === 'Player Interaction' &&
                    event.interactionId === entry.interactionId && event.sequence > (exits[0]?.sequence ?? Infinity) &&
                    event.playerId === entry.playerId && event.location === entry.location),
            callbackId: link?.callbackId ?? null, callbackReturned: ordered, state,
            handlerBefore: entry, handlerAfter: exits[0] ?? null,
            callbackBefore: begins[0] ?? null, callbackAfter: returns[0] ?? abrupt[0] ?? null,
            entrySequence: entry.sequence, callbackEndSequence: returns[0]?.sequence ?? abrupt[0]?.sequence ?? null,
            selectedOutputs: kinds('panning-output-selected'),
            randomSelections: events.filter(event => event.kind.startsWith('random-') && event.executionId === executionId),
            deliveries, processingSemanticsVerified: false };
    });
    for (const event of dynamic) {
        requireValue(event.layer === 'Machine Execution' && event.machineId.startsWith('ELECTRIC_DUST_WASHER') &&
            typeof event.selected === 'boolean', 'dynamic recipe identity');
        if (event.selected) {
            validateProcessingRecipe(event);
            requireValue(event.inputs.length === 1 && event.outputs.length === 1 &&
                event.inputs[0]?.amount > 0 && event.outputs[0]?.amount > 0, 'dynamic recipe shape');
        }
    }
    const electric = events.filter(event => event.machineId?.startsWith('ELECTRIC_DUST_WASHER') &&
        ['execution-before', 'execution-after'].includes(event.kind));
    const electricEntries = electric.filter(event => event.kind === 'execution-before');
    const electricCalls = electricEntries.map(before => {
        requireValue(text(before.executionId) && electricEntries.filter(event => event.executionId === before.executionId).length === 1 &&
            typeof before.effectiveConfiguration?.legacyMode === 'boolean' && Number.isSafeInteger(before.effectiveConfiguration.speed) &&
            before.effectiveConfiguration.speed > 0, 'electric execution configuration');
        const after = electric.filter(event => event.kind === 'execution-after' && event.executionId === before.executionId);
        requireValue(after.length <= 1 && after.every(event => event.sequence > before.sequence && event.thread === before.thread &&
            event.machineId === before.machineId && event.location === before.location), 'electric tick correlation');
        const selections = dynamic.filter(event => event.executionId === before.executionId);
        requireValue(selections.every(event => event.machineId === before.machineId && event.sequence > before.sequence &&
            (!after.length || event.sequence < after[0].sequence)), 'dynamic recipe call correlation');
        return { executionId: before.executionId, before, after: after[0] ?? null, selections,
            randomSelections: events.filter(event => event.kind.startsWith('random-') && event.executionId === before.executionId),
            state: after.length ? 'Tick Returned; Inventory And Operation Recorded' : 'Incomplete Tick', processingSemanticsVerified: false };
    });
    return { version, capabilities: {
        freezer: { instrumented: baseTick, retentionDeclared: true,
            retained: events.some(event => event.kind === 'execution-before' && event.machineId?.startsWith('FREEZER')) },
        oreWasher: { instrumented: hasMethod('OreWasher', 'onInteract', '(Lorg/bukkit/entity/Player;Lorg/bukkit/block/Block;)V') &&
            hasMethod('OreWasher', 'getRandomDust', '()Lorg/bukkit/inventory/ItemStack;'), retentionDeclared: true,
            retained: events.some(event => event.kind === 'execution-before' && event.machineId === 'ORE_WASHER') },
        electricDustWasher: { instrumented: baseTick && hasMethod('ElectricDustWasher', 'findNextRecipe',
            '(Lme/mrCookieSlime/Slimefun/api/inventory/BlockMenu;)Lme/mrCookieSlime/Slimefun/Objects/SlimefunItem/abstractItems/MachineRecipe;'), retentionDeclared: version === 1,
            retained: electricEntries.length > 0 },
        automatedPanningMachine: { instrumented: hasMethod('AutomatedPanningMachine', 'onInteract', '(Lorg/bukkit/entity/Player;Lorg/bukkit/block/Block;)V') &&
            hasMethod('GoldPan', 'getRandomOutput', '()Lorg/bukkit/inventory/ItemStack;') &&
            panningCallsites.every(target => callsites.some(event => event.target === target)), retentionDeclared: version === 1,
            retained: panningOperations.length > 0 }
    }, retentionScope: { tickMachinePrefixes: version === 1 ? ['FREEZER', 'ELECTRIC_DUST_WASHER'] : ['FREEZER'],
        interactionHandlers: version === 1 ? ['ORE_WASHER', 'AUTOMATED_PANNING_MACHINE'] : ['ORE_WASHER'],
        randomProviderMethods: version === 1 ? ['OreWasher.getRandomDust', 'GoldPan.getRandomOutput (also inherited by NetherGoldPan)'] : ['OreWasher.getRandomDust'],
        processingRegistration: 'all', playerEvents: 'PlayerInteractEvent only; not InventoryClickEvent' },
    instrumentedCallsites: callsites,
    freezer: { observations: events.filter(event => event.machineId?.startsWith('FREEZER') &&
        ['execution-before', 'execution-after'].includes(event.kind)) },
    oreWasher: { observations: events.filter(event => event.machineId === 'ORE_WASHER' &&
        ['execution-before', 'execution-after'].includes(event.kind)) },
    electricDustWasher: { tickEntries: electricEntries.length,
        tickReturns: electric.filter(event => event.kind === 'execution-after').length, selections: dynamic, calls: electricCalls,
        unlinkedSelections: dynamic.filter(event => !electricEntries.some(entry => entry.executionId === event.executionId)) },
    panningOperations, pendingCallbacks: panningOperations.filter(row => ['Awaiting Callback', 'Callback Incomplete'].includes(row.state)).length,
    limitations: ['Handler return is not processing completion', 'Inventory snapshots and API leftovers require content review',
        'Unlinked random events are provider-only observations, not completed processing',
        'World entity observation does not prove pickup', 'PlayerInteractEvent does not cover InventoryClickEvent',
        'Bukkit dispatch does not authenticate network origin', 'Finite samples do not prove exact probabilities'],
    recipePromotionAllowed: false };
}
function validateBundle(directory, context) {
    const manifestBytes = fs.readFileSync(path.join(directory, 'manifest.json'));
    if (context.manifestSha256 !== undefined)
        requireValue(digest(manifestBytes) === context.manifestSha256, 'manifest read changed');
    const manifest = JSON.parse(manifestBytes);
    const exporterBound = context.exporterSha256 !== undefined;
    if (exporterBound) requireValue(/^[a-f0-9]{64}$/.test(context.exporterSha256) &&
        manifest.exporterSha256 === context.exporterSha256 &&
        manifest.plugins?.filter(plugin => plugin.name === 'ObsfSf5Registry' && plugin.enabled === true &&
            plugin.sha256 === context.exporterSha256).length === 1 &&
        ['startup-auto', 'console-command'].includes(manifest.captureTrigger), 'exporter capture binding');
    requireValue(manifest.schemaVersion === 1 && manifest.bundle === 'SF5 Runtime Probe V1' &&
        manifest.sf5Commit === context.sourceCommit && manifest.jarSha256 === context.jarSha256 &&
        Number.isFinite(Date.parse(manifest.capturedAt)) && ['observe', 'freezer-true', 'freezer-false'].includes(manifest.context) &&
        (manifest.captureTrigger === undefined || ['startup-auto', 'console-command'].includes(manifest.captureTrigger)), 'manifest provenance');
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
    if (probe.tickCompressionPolicy !== undefined) {
        requireValue(probe.tickCompressionPolicy === 'consecutive-identical-no-progress-v1' && Array.isArray(probe.tickCompression) &&
            new Set(probe.tickCompression.map(row => row.deviceScopeId)).size === probe.tickCompression.length &&
            probe.tickCompression.every(row => typeof row.deviceScopeId === 'string' && typeof row.location === 'string' &&
                /^(FREEZER|ELECTRIC_DUST_WASHER)/.test(row.machineId) && typeof row.lastWitnessExecutionId === 'string' &&
                [row.suppressedTicks ?? 0, row.suppressedEvents ?? 0].every(value => Number.isSafeInteger(value) && value >= 0) &&
                (!row.suppressedTicks || Number.isFinite(Date.parse(row.firstSuppressedAt)) && Number.isFinite(Date.parse(row.lastSuppressedAt)) &&
                    row.suppressedEvents >= 2 * row.suppressedTicks)), 'tick compression accounting');
    } else requireValue(probe.tickCompression === undefined || probe.tickCompression.length === 0, 'unexplained tick compression');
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
    return { ...(context.includeSnapshot ? {snapshotData:{manifest,probe,registry:JSON.parse(registryBytes)}} : {}),
        schemaVersion: 1, sessionId: probe.sessionId, context: manifest.context, trace, registration, callsiteCoverage,
        captureTrigger: manifest.captureTrigger ?? 'unspecified-legacy',
        captureTriggerVerified: exporterBound,
        execution: summarizeExecution(probe),
        collection: { policy: probe.collectionPolicy ?? { name: 'all', eventLimit: 50000 },
            excludedEvents: probe.excludedEvents ?? {}, capturedEvents: probe.events.length,
            tickCompressionPolicy: probe.tickCompressionPolicy ?? null, tickCompression: probe.tickCompression ?? [],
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
module.exports = { validateBundle, summarizeExecution };
