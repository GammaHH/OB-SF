const profile = require('./sf5-parser-diff-profile.cjs');

const producerCounts = ['parsedJavaFiles', 'resolvedMachineCalls', 'helperCallsResolved', 'helperCallsSkippedByVersion',
        'dustDispatchSources', 'staticListPendingSections', 'multiBlockListPendingSections'];
const statuses = ['OK', 'OK_BRANCH', 'REVIEW', 'UNSUPPORTED', 'SPECIAL', 'ERROR'];
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const nonnegative = value => Number.isSafeInteger(value) && value >= 0;
const requireFull = (valid, label) => {
    if (!valid) throw new Error('Invalid P4 Full: ' + label);
};

function validateP4Full(full) {
    requireFull(record(full) && full.schema === 'OB-SF Normalized Recipe V1' && full.schemaVersion === 1 &&
        full.provider_id === 'slimefun5' && record(full.source) && typeof full.source.commit === 'string' &&
        full.source.commit.length > 0 && Array.isArray(full.itemDefinitions) &&
        full.itemDefinitions.every(item => record(item) && typeof item.id === 'string' && item.id.length > 0) &&
        Array.isArray(full.items) && full.items.every(item => record(item) && Array.isArray(item.recipes)) &&
        Array.isArray(full.diagnostics) && record(full.stats), 'required structure');

    const recipes = full.items.flatMap(item => item.recipes);
    requireFull(recipes.every(route => record(route) && typeof route.recipeKind === 'string' &&
        route.recipeKind.length > 0 && statuses.includes(route.status)) &&
        full.diagnostics.every(issue => record(issue) && statuses.includes(issue.status)), 'recipe or diagnostic status');

    const { stats, diagnostics } = full;
    const issues = predicate => diagnostics.filter(predicate).length;
    const byCode = code => issues(issue => issue.code === code);
    const byStage = stage => issues(issue => issue.stage === stage);
    const machines = recipes.filter(route => route.recipeKind.startsWith('machine-'));
    const added = predicate => machines.filter(route => predicate(route.machineEvidence ?? {}, route)).length;
    const counts = {
        items: full.items.length,
        recipes: recipes.length,
        machineRecipes: machines.length,
        multipleRecipes: full.items.filter(item => item.recipes.length > 1).length,
        missingNames: full.items.filter(item => !item.name && !item.localizedName).length,
        unresolved: diagnostics.length,
        missingRecipeTypes: byStage('RECIPE_TYPE'),
        unresolvedConstructors: byStage('CONSTRUCTOR'),
        unresolvedIngredients: byStage('INGREDIENTS'),
        internalRegistrationCalls: byCode('INTERNAL_REGISTRATION_CALL'),
        pendingMachineHelperSites: byCode('MACHINE_HELPER_CALL_PENDING'),
        pendingMachineCalls: byCode('MACHINE_RECIPE_CALL_PENDING'),
        syntaxErrors: issues(issue => issue.status === 'ERROR' && !issue.code),
        rgbStackDefinitionsResolved: full.itemDefinitions.filter(item => item.stackFactorySource).length,
        minecraftNameBackfills: full.items.filter(item => item.id?.startsWith('minecraft:') && item.localizedName && !item.name).length,
        helperRecipesAdded: added(e => e.trail),
        dustDispatchRecipesAdded: added(e => e.dispatch && e.sourceEnabled === 'slimefun:SMELTERY' && e.targetMachine),
        staticListRecipesAdded: added(e => e.initializer && e.registerSource),
        tagLoopRecipesAdded: added(e => e.tag),
        refineryRecipesAdded: added((e, route) => route.sourceType === 'REFINERY' && e.registerSource && !e.entry),
        multiBlockListRecipesAdded: added(e => e.pairingSource && e.initializer),
        grinderRegistrationRecipesAdded: added(e => e.registrationRecipeId && e.sourceMachine),
        smelteryNonDustRecipesAdded: added(e => e.registrationRecipeId && e.inputClass === 'non-dust')
    };
    for (const status of statuses) {
        counts[status] = recipes.filter(route => route.status === status).length + issues(issue => issue.status === status);
    }
    if (Object.hasOwn(stats, 'localizedItems') || Object.hasOwn(stats, 'missingLocalizedNames') ||
        full.localizationSource !== undefined || full.materialSource !== undefined || full.items.some(item => item.localizedName)) {
        counts.localizedItems = full.items.filter(item => item.localizedName).length;
        counts.missingLocalizedNames = full.items.length - counts.localizedItems;
    }
    const furnace = added((e, route) => route.sourceType === 'ELECTRIC_FURNACE' && e.recipeKeys);
    const freezer = added((e, route) => route.sourceType === 'FREEZER' && e.registryPointer);
    if (furnace || full.furnaceRuntimeSource !== undefined || Object.hasOwn(stats, 'furnaceRuntimeRecipesAdded')) {
        counts.furnaceRuntimeRecipesAdded = furnace;
    }
    if (freezer || Object.hasOwn(stats, 'freezerRuntimeRecipesAdded')) counts.freezerRuntimeRecipesAdded = freezer;

    for (const name of ['machineDuplicateCandidates', 'confirmedMachineRegistrations', 'multiOutputMachineEvidence']) {
        requireFull(Array.isArray(full[name]), name + ' must be an array');
        counts[name] = full[name].length;
    }
    requireFull(record(full.registrationKinds) && Object.values(full.registrationKinds).every(nonnegative), 'registrationKinds');
    counts.registrations = Object.values(full.registrationKinds).reduce((sum, n) => sum + n, 0);
    const stages = new Map();
    for (const issue of diagnostics) {
        if (issue.code !== 'REGISTRATION_UNRESOLVED') continue;
        requireFull(typeof issue.stage === 'string' && issue.stage.length > 0, 'registration stage');
        stages.set(issue.stage, (stages.get(issue.stage) ?? 0) + 1);
    }
    counts.missingItemIds = counts.internalRegistrationCalls +
        issues(issue => issue.code === 'REGISTRATION_UNRESOLVED' && !issue.itemId);
    counts.resolvedItemIds = counts.registrations - counts.internalRegistrationCalls -
        ['RECEIVER', 'CONSTRUCTOR', 'ITEM_ID'].reduce((sum, stage) => sum + (stages.get(stage) ?? 0), 0);

    for (const [name, expected] of Object.entries(counts)) {
        requireFull(Object.hasOwn(stats, name) && nonnegative(stats[name]), 'stats.' + name + ' must be a nonnegative safe integer');
        requireFull(stats[name] === expected, 'stats.' + name + ' does not match the Full records');
    }
    const histogram = stats.unresolvedRegistrationStages;
    requireFull(Object.hasOwn(stats, 'unresolvedRegistrationStages') && record(histogram) &&
        Object.keys(histogram).length === stages.size && [...stages].every(([key, count]) =>
            Object.hasOwn(histogram, key) && histogram[key] === count),
    'stats.unresolvedRegistrationStages does not match the Full records');

    for (const name of producerCounts) {
        requireFull(Object.hasOwn(stats, name) && nonnegative(stats[name]), 'stats.' + name + ' requires a nonnegative safe integer from the producer');
    }

    profile.validate(full);
}

function validateP4Projection(projected, baseline) {
    validateP4Full(projected);
    for (const name of producerCounts) {
        requireFull(projected.stats[name] === baseline.stats[name], 'stats.' + name + ' changed during P4 projection');
    }
}

module.exports = { validateP4Full, validateP4Projection };
