const { createHash } = require('node:crypto');
const { validateSnapshot, validateProcessingRecipe } = require('./sf5-registry-runtime.cjs');

const nonempty = value => typeof value === 'string' && value.trim().length > 0;
const frameKey = frame => JSON.stringify([frame?.file, frame?.method, frame?.line]);
const isFrame = frame => frame && nonempty(frame.file) && nonempty(frame.method) &&
    Number.isSafeInteger(frame.line) && frame.line > 0;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
function requireValue(condition, field) {
    if (!condition) throw new Error('Invalid SF5 registration trace: ' + field);
}

function reconcileRegistrationTrace(trace, registryBytes, context) {
    return reconcile(trace, registryBytes, context, false);
}

function diagnoseRegistrationTrace(trace, registryBytes, context) {
    return reconcile(trace, registryBytes, context, true);
}

function reconcile(trace, registryBytes, context, collectRejections) {
    requireValue(Buffer.isBuffer(registryBytes), 'original registry bytes');
    const snapshot = validateSnapshot(JSON.parse(registryBytes.toString('utf8')), context);
    requireValue(trace?.schemaVersion === 1 && trace.phase === 'startup-postsetup' &&
        trace.registrySha256 === hash(registryBytes) && trace.sourceCommit === context.sourceCommit &&
        trace.jarSha256 === context.jarSha256, 'snapshot or source binding');
    requireValue(/^[a-f0-9]{64}$/.test(context.instrumentationSha256 || '') &&
        trace.instrumentationSha256 === context.instrumentationSha256, 'instrumentation binding');
    requireValue(Array.isArray(context.sourceAnchors) && context.sourceAnchors.length &&
        context.sourceAnchors.every(isFrame), 'reviewed source anchors');
    requireValue(Array.isArray(trace.machineIds) && trace.machineIds.length &&
        trace.machineIds.every(nonempty) && new Set(trace.machineIds).size === trace.machineIds.length,
    'machine scope');
    requireValue(Array.isArray(trace.events) && trace.events.length, 'events');
    const anchors = new Set(context.sourceAnchors.map(frameKey));
    const machines = new Map(snapshot.items.map((item, index) => [item.id, { item, index }]));
    const available = new Map();
    const signature = (id, row) => JSON.stringify([id, row.inputs, row.outputs, row.ticks]);
    const stacks = rows => rows.map(stack => stack === null ? null :
        [stack.material, stack.amount, stack.plain, stack.slimefunId, stack.bytes]);
    const recipeKey = (id, row) => signature(id, { inputs: stacks(row.inputs), outputs: stacks(row.outputs), ticks: row.ticks });
    const rejectedTargets = [];
    const rejectedById = new Map();
    for (const id of trace.machineIds) {
        const machine = machines.get(id);
        const item = machine?.item;
        const reasons = !item ? ['missing-machine'] : [
            ...(item.enabled === true ? [] : ['machine-not-enabled']),
            ...(item.addon === 'Slimefun' ? [] : ['addon-not-core-slimefun']),
            ...(Array.isArray(item.processingRecipes) ? [] : ['processing-recipes-unavailable'])
        ];
        if (reasons.length) {
            requireValue(collectRejections, 'target machine');
            const rejection = { machineId: id, addon: item?.addon ?? null, enabled: item?.enabled ?? null,
                state: item?.state ?? null, className: item?.className ?? null,
                registryPointer: machine ? `/items/${machine.index}` : null,
                issues: item?.issues ?? [],
                processingRecipes: { state: Array.isArray(item?.processingRecipes) ? 'array' : 'missing',
                    count: item?.processingRecipes?.length ?? null },
                reasons, eventSequences: [], captureSequences: [] };
            rejectedTargets.push(rejection); rejectedById.set(id, rejection);
            continue;
        }
        machine.item.processingRecipes.forEach((row, index) => {
            const key = recipeKey(id, row);
            if (!available.has(key)) available.set(key, []);
            available.get(key).push(`/items/${machine.index}/processingRecipes/${index}`);
        });
    }
    const matches = [];
    const mismatches = [];
    const rejectedEvents = [];
    trace.events.forEach((event, index) => {
        requireValue(event?.sequence === index + 1 && event.phase === trace.phase &&
            trace.machineIds.includes(event.machineId), 'sequence, phase or target scope');
        requireValue(isFrame(event.source) && anchors.has(frameKey(event.source)) &&
            Array.isArray(event.callerChain) && event.callerChain.length >= 2 &&
            event.callerChain.every(isFrame) && event.callerChain.some(frame => frameKey(frame) === frameKey(event.source)),
        'source or caller chain');
        validateProcessingRecipe(event);
        requireValue(event.inputs.length > 0 && event.outputs.length > 0, 'empty processing content');
        const rejection = rejectedById.get(event.machineId);
        if (rejection) {
            rejection.eventSequences.push(event.sequence);
            rejection.captureSequences.push(event.captureSequence ?? event.sequence);
            rejectedEvents.push({ ...event, classification: 'Rejected Target', reasons: rejection.reasons });
            return;
        }
        const pointer = available.get(recipeKey(event.machineId, event))?.shift();
        const row = { sequence: event.sequence, phase: event.phase, source: event.source,
            callerChain: event.callerChain, machineId: event.machineId,
            inputs: event.inputs, outputs: event.outputs, ticks: event.ticks };
        if (pointer) matches.push({ ...row, pointer });
        else mismatches.push({ ...row, reason: 'content-or-multiplicity-mismatch' });
    });
    const unattributedRegistryRows = [...available.values()].flat();
    return { schemaVersion: 1, classification: 'Offline Trace Reconciliation',
        registrySha256: trace.registrySha256, sourceCommit: trace.sourceCommit,
        jarSha256: trace.jarSha256, instrumentationSha256: trace.instrumentationSha256,
        complete: rejectedTargets.length === 0 && mismatches.length === 0 && unattributedRegistryRows.length === 0,
        eligibleComplete: trace.machineIds.length > rejectedTargets.length && mismatches.length === 0 && unattributedRegistryRows.length === 0,
        targetPolicy: { addon: 'Slimefun', enabled: true, processingRecipes: 'array' },
        eventAccounting: { total: trace.events.length, matched: matches.length, mismatched: mismatches.length,
            rejected: rejectedEvents.length },
        matches, mismatches, unattributedRegistryRows, rejectedTargets, rejectedEvents,
        changes: { addedRecipes: [], removedRecipes: [], modifiedRecipes: [] } };
}

module.exports = { reconcileRegistrationTrace, diagnoseRegistrationTrace };
