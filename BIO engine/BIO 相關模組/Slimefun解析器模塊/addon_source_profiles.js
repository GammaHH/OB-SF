const addonProfiles = Object.freeze({
    exoticgarden: Object.freeze({
        providerId: 'exoticgarden',
        repository: 'Slimefun5/ExoticGarden',
        ref: 'v1.7.3.7',
        commit: 'ff8233cd7f02f56906387c985664fb558d54c5db',
        releaseAssetSha256: 'f7df6cb957c547c22bac261d1ec4140adc7ec7f3f66e62f084b77f8345ef21b7',
        sourceRoot: 'src/main/java',
        languageRoot: 'src/main/resources/languages',
        locales: Object.freeze(['zh-CN', 'en']),
        entry: Object.freeze({ type: 'ExoticGarden', method: 'onEnable' }),
        core: 'slimefun5',
        dependencies: Object.freeze({ required: Object.freeze(['Slimefun']), optional: Object.freeze([]) }),
        identityCalls: Object.freeze(['MaterialCompat.safe']),
        itemLookups: Object.freeze(['getItem']),
        fluentSetters: Object.freeze(['setGuideType']),
        recipeTypeHolder: 'ExoticGardenRecipeTypes',
        recipeTypes: Object.freeze({
            KITCHEN: Object.freeze({ kind: 'registration', machineId: 'slimefun:KITCHEN' }),
            BREAKING_GRASS: Object.freeze({ kind: 'external', acquisition: 'WORLD_DROP' }),
            HARVEST_TREE: Object.freeze({ kind: 'external', acquisition: 'WORLD_HARVEST' }),
            HARVEST_BUSH: Object.freeze({ kind: 'external', acquisition: 'WORLD_HARVEST' })
        }),
        harvestRecord: Object.freeze({ type: 'Berry', storedItemType: 'ORE_PLANT' })
    })
});

module.exports = { addonProfiles };
