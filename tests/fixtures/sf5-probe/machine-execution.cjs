module.exports = function fixture() {
    const stack = { material: 'minecraft:gravel', amount: 1, plain: true, slimefunId: null, bytes: 'AQID' };
    const common = { layer: 'Machine Execution', machineId: 'AUTOMATED_PANNING_MACHINE',
        providerId: 'AUTOMATED_PANNING_MACHINE', executionId: 'synthetic-operation', interactionId: null };
    const state = { playerId: 'synthetic-player', location: 'synthetic:0,0,0', playerInventory: [stack], processingCompleted: false };
    return { fixtureNote: 'Synthetic validator-only transcript; AQID placeholder bytes, not live evidence. '
        + 'Shape follows pinned AutomatedPanningMachine onInteract -> TaskQueue.thenRun -> Inventory.addItem / World.dropItemNaturally; '
        + 'actual transformed JVM behavior is separately exercised by MachineExecutionHarness.',
    executionCoverageVersion: 1, events: [
        { kind: 'panning-handler-enter', ...state },
        { kind: 'panning-output-selected', output: stack },
        { kind: 'panning-callback-linked', callbackId: 'synthetic-callback' },
        { kind: 'panning-handler-return', ...state },
        { kind: 'panning-callback-enter', callbackId: 'synthetic-callback', ...state },
        { kind: 'panning-inventory-delivery', callbackId: 'synthetic-callback', requested: [stack],
            inventoryBefore: [null], inventoryAfter: [stack], leftovers: {} },
        { kind: 'panning-callback-return', callbackId: 'synthetic-callback', ...state }
    ].map((event, index) => ({ ...common, sequence: index + 1, ...event })) };
};
