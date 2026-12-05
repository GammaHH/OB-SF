const targets = require('../java/sf5-registry/probe-targets.json');
const ABSTRACT = 'me/mrCookieSlime/Slimefun/Objects/SlimefunItem/abstractItems/';
const IMPL = 'io/github/thebusybiscuit/slimefun5/implementation/items/';
const PARENT = 'io/github/thebusybiscuit/slimefun5/api/items/SlimefunItem.register';
const profiles = {
    AContainer: [ABSTRACT + 'AContainer', 246,
        [[230, 'IFGT', 'getCapacity', 0], [235, 'IFGT', 'getEnergyConsumption', 0], [240, 'IFGT', 'getSpeed', 0],
            [245, 'IFLE', 'getCapacity', 0], [245, 'IFLE', 'getEnergyConsumption', 0], [245, 'IFLE', 'getSpeed', 0]]],
    AGenerator: [ABSTRACT + 'AGenerator', 282,
        [[271, 'IFGE', 'getCapacity', 0], [276, 'IFGT', 'getEnergyProduction', 0],
            [281, 'IFLT', 'getCapacity', 0], [281, 'IFLE', 'getEnergyProduction', 0]]],
    GEOMiner: [IMPL + 'geo/GEOMiner', 184,
        [[168, 'IFGT', 'getCapacity', 0], [173, 'IFGT', 'getEnergyConsumption', 0], [178, 'IFGT', 'getSpeed', 0],
            [183, 'IFLE', 'getCapacity', 0], [183, 'IFLE', 'getEnergyConsumption', 0], [183, 'IFLE', 'getSpeed', 0]]],
    AbstractAutoCrafter: [IMPL + 'autocrafters/AbstractAutoCrafter', 577,
        [[566, 'IFGT', 'getCapacity', 0], [571, 'IFGT', 'getEnergyConsumption', 0],
            [576, 'IFLE', 'getCapacity', 0], [576, 'IFLE', 'getEnergyConsumption', 0]]],
    LimitedUseItem: [IMPL + 'LimitedUseItem', 104, [[101, 'IF_ICMPGE', 'getMaxUseCount', 1]]]
};
const comparisons = {
    IFGT: (a, b) => a > b, IFGE: (a, b) => a >= b, IFLE: (a, b) => a <= b,
    IFLT: (a, b) => a < b, IF_ICMPGE: (a, b) => a >= b
};
const ownFrame = (event, type, line) => event.callerChain?.[0]?.file === type + '.java' &&
    event.callerChain[0].method === 'register' && event.callerChain[0].line === line;

function verifyConditionalRuntime(events, snapshot, context) {
    if (context.sourceCommit !== targets.sourceCommit) throw new Error('Unsupported conditional source version');
    const coverage = Object.entries(targets.conditional).map(([machineId, owner]) => {
        const [type, delegationLine, guards] = profiles[owner];
        const method = type + '.register';
        const itemIndex = snapshot.items.findIndex(item => item.id === machineId);
        const item = snapshot.items[itemIndex];
        const selected = events.filter(event => event.machineId === machineId);
        const entries = selected.filter(event => event.kind === 'register-enter' && event.method === method);
        const issues = [];
        if (!item || item.addon !== 'Slimefun' || item.enabled !== true) issues.push('ineligible-registry-target');
        if (entries.length !== 1) issues.push('missing-or-ambiguous-invocation');
        const entry = entries[0];
        const exits = entry ? selected.filter(event => event.sequence > entry.sequence && event.method === method &&
            ['register-return', 'register-throw'].includes(event.kind)) : [];
        if (exits.length !== 1 || exits[0].kind !== 'register-return') issues.push('missing-or-exceptional-exit');
        const exit = exits[0];
        const invocation = entry && exit ? selected.filter(event => event.sequence >= entry.sequence &&
            event.sequence <= exit.sequence) : [];
        if (!Number.isSafeInteger(entry?.thread) || entry.thread <= 0 ||
            invocation.some(event => event.thread !== entry.thread || event.layer !== 'Instrumentation' ||
            event.startupPhase !== 'before-server-load')) issues.push('invocation-context-mismatch');
        if (!entry || !events.some(event => event.kind === 'method-instrumented' && event.className === type &&
            event.method === 'register' && event.sequence < entry.sequence &&
            event.descriptor === '(Lio/github/thebusybiscuit/slimefun5/api/SlimefunAddon;)V'))
            issues.push('missing-prior-instrumentation');
        const supers = invocation.filter(event => event.kind.startsWith('super-') && event.method === method);
        const parent = invocation.filter(event => event.method === PARENT &&
            ['register-enter', 'register-return', 'register-throw'].includes(event.kind));
        if (invocation.filter(event => ['register-enter', 'register-return', 'register-throw',
            'super-enter', 'super-return'].includes(event.kind)).length !== 6)
            issues.push('unexpected-lifecycle-events');
        if (supers.length !== 2 || supers[0].kind !== 'super-enter' || supers[1].kind !== 'super-return' ||
            supers.some(event => !ownFrame(event, type, delegationLine)) ||
            parent.length !== 2 || parent[0].kind !== 'register-enter' || parent[1].kind !== 'register-return' ||
            !ownFrame(parent[0], type, delegationLine) ||
            parent[1].callerChain?.[0]?.file !== PARENT.slice(0, -9) + '.java' ||
            parent[1].callerChain[0].method !== 'register' || !(parent[1].callerChain[0].line > 0) ||
            !(entry.sequence < supers[0]?.sequence && supers[0].sequence < parent[0]?.sequence &&
                parent[0].sequence < parent[1]?.sequence && parent[1].sequence < supers[1]?.sequence &&
                supers[1].sequence < exit?.sequence)) issues.push('invalid-parent-delegation-sequence');
        const observedGuards = invocation.filter(event => event.kind === 'guard-branch' &&
            event.callerChain?.[0]?.file === type + '.java');
        if (observedGuards.length !== guards.length || observedGuards.some((event, index) => {
            const expected = guards[index];
            return !expected || !ownFrame(event, type, expected[0]) || event.line !== expected[0] ||
                event.opcode !== expected[1] || !Number.isSafeInteger(event.left) ||
                !Number.isSafeInteger(item?.runtimeConfiguration?.[expected[2]]) ||
                event.left !== item.runtimeConfiguration[expected[2]] || event.right !== expected[3] ||
                event.branchTaken !== comparisons[expected[1]](event.left, event.right) ||
                event.branchTaken !== ['IFGT', 'IFGE', 'IF_ICMPGE'].includes(expected[1]) ||
                event.sequence >= supers[0]?.sequence;
        })) issues.push('guard-transcript-or-effective-configuration-mismatch');
        return { machineId, owner, method, registryPointer: itemIndex < 0 ? null : `/items/${itemIndex}`,
            effectiveConfiguration: item?.runtimeConfiguration ?? null,
            classification: issues.length ? 'Not Verified' : 'Runtime Delegation Verified', issues,
            entrySequence: entry?.sequence ?? null, exitSequence: exit?.sequence ?? null,
            guardSequences: observedGuards.map(event => event.sequence),
            delegationSequences: [...supers, ...parent].map(event => event.sequence).sort((a, b) => a - b) };
    });
    return { classification: 'Snapshot-scoped Conditional Delegation Proof',
        sourceCommit: context.sourceCommit, scope: 'observed startup invocation and effective configuration only',
        constructionNeutralityProven: false, recipePromotionAllowed: false,
        verified: coverage.filter(row => row.classification === 'Runtime Delegation Verified').length,
        total: coverage.length, coverage };
}
module.exports = { verifyConditionalRuntime };
