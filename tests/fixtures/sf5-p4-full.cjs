module.exports = function emptyFullEvidence() {
    return {
        machineDuplicateCandidates: [], confirmedMachineRegistrations: [], multiOutputMachineEvidence: [],
        registrationKinds: {},
        stats: {
            parsedJavaFiles: 0, registrations: 0, resolvedItemIds: 0, items: 0, recipes: 0, unresolved: 0,
            machineRecipes: 0, resolvedMachineCalls: 0, helperCallsResolved: 0, helperCallsSkippedByVersion: 0,
            helperRecipesAdded: 0, dustDispatchSources: 0, dustDispatchRecipesAdded: 0, staticListRecipesAdded: 0,
            staticListPendingSections: 0, tagLoopRecipesAdded: 0, refineryRecipesAdded: 0, multiBlockListRecipesAdded: 0,
            multiBlockListPendingSections: 0, grinderRegistrationRecipesAdded: 0, smelteryNonDustRecipesAdded: 0,
            machineDuplicateCandidates: 0, rgbStackDefinitionsResolved: 0, minecraftNameBackfills: 0,
            pendingMachineHelperSites: 0, confirmedMachineRegistrations: 0, multiOutputMachineEvidence: 0,
            pendingMachineCalls: 0, unresolvedRegistrationStages: {}, missingItemIds: 0, missingNames: 0,
            multipleRecipes: 0, missingRecipeTypes: 0, unresolvedConstructors: 0, unresolvedIngredients: 0,
            internalRegistrationCalls: 0, syntaxErrors: 0, OK: 0, OK_BRANCH: 0, REVIEW: 0,
            UNSUPPORTED: 0, SPECIAL: 0, ERROR: 0
        }
    };
};
