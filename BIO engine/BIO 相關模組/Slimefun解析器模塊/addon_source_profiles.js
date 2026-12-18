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
        materialTable: Object.freeze({ version: '26.1.2', file: '參考資料/Minecraft/zh_tw.json' }),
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
    }),
    supreme: Object.freeze({
        providerId: 'supreme',
        repository: 'Slimefun5/Supreme',
        ref: 'v1.0.5',
        commit: '64e8819cc7f5c5e5b47f27d2acf63825427e33bd',
        releaseAssetSha256: 'b7c4086f8e79e43b3b54e43e29c725aaa7715e22f2b35d28cc9cf771fc97be3c',
        sourceRoot: 'src/main/java',
        languageRoot: 'src/main/resources/languages',
        locales: Object.freeze(['zh-CN', 'en']),
        entry: Object.freeze({ type: 'Supreme', method: 'onEnable' }),
        materialTable: Object.freeze({ version: '26.1.2', file: '參考資料/Minecraft/zh_tw.json' }),
        core: 'slimefun5',
        dependencies: Object.freeze({ required: Object.freeze(['Slimefun']), optional: Object.freeze([]) }),
        identityCalls: Object.freeze(['MaterialCompat.safe', 'getOldIdSupremeLegacy']),
        itemLookups: Object.freeze([]),
        fluentSetters: Object.freeze(['setGuideType']),
        configDefaults: Object.freeze({
            getSupremeOptions: Object.freeze({ kind: 'config' }),
            isUseLegacySupremeexpansionItemId: false, isEnableGenerators: true, isEnableQuarry: true,
            isEnableWeapons: true, isEnableTools: true, isEnableArmor: true, isEnableTech: true
        }),
        recipeTypes: Object.freeze({
            MACHINE_CORE_FABRICATOR: Object.freeze({ kind: 'registration' }),
            MACHINE_GEAR_FABRICATOR: Object.freeze({ kind: 'registration' }),
            MACHINE_MAGICAL_FABRICATOR: Object.freeze({ kind: 'registration' })
        }),
        harvestRecord: null
    })
});

module.exports = { addonProfiles };
