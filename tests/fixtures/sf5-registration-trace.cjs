const { createHash } = require('node:crypto');
module.exports = function fixture() {
    const source = { file: 'io/github/thebusybiscuit/slimefun5/implementation/setup/PostSetup.java',
        method: 'registerMachineRecipe', line: 352 };
    const context = { minecraftVersion: '26.1.2', sourceCommit: '3d284a62778991708f69274e4830c464e4aa8589',
        jarSha256: '5dca3ca6f1bc4995ed1518a8caf22da73280e6dd8ff3b4ed0ff345d4b45ff261',
        instrumentationSha256: 'a'.repeat(64), sourceAnchors: [source] };
    const stack = material => ({ material: 'minecraft:' + material, amount: 1, plain: true, slimefunId: null, bytes: 'AQID' });
    const recipe = { inputs: [stack('stone')], outputs: [stack('cobblestone'), stack('gravel')], ticks: 4 };
    const snapshot = { schemaVersion: 1, phase: 'after-startup-postsetup-recipe-refresh',
        minecraftVersion: '26.1.2', sf5Version: '5.3.3', descriptorVersion: '5.0.0-UNOFFICIAL',
        sf5Commit: context.sourceCommit, jarSha256: context.jarSha256, paperBuild: 'synthetic',
        capturedAt: '2026-12-04T00:00:00Z', items: [{ id: 'SYNTHETIC_MACHINE', addon: 'Slimefun',
            className: 'fixture.SyntheticMachine', state: 'ENABLED', enabled: true, issues: [], settings: {},
            item: stack('dispenser'), recipeOutput: stack('dispenser'), ingredients: [null],
            recipeType: 'slimefun:synthetic', processingRecipes: [recipe, structuredClone(recipe)] }] };
    const registryBytes = Buffer.from(JSON.stringify(snapshot));
    const trace = { schemaVersion: 1, phase: 'startup-postsetup', sourceCommit: context.sourceCommit,
        jarSha256: context.jarSha256, instrumentationSha256: context.instrumentationSha256,
        registrySha256: createHash('sha256').update(registryBytes).digest('hex'),
        machineIds: ['SYNTHETIC_MACHINE'], events: [1, 2].map(sequence => ({ sequence, phase: 'startup-postsetup',
            source, callerChain: [source, { file: 'fixture/Container.java', method: 'registerRecipe', line: 1 }],
            machineId: 'SYNTHETIC_MACHINE', ...structuredClone(recipe) })) };
    return { trace, registryBytes, context };
};
