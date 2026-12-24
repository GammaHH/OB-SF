'use strict';

const snapshotEnvironment = Object.freeze({ schemaVersion: 1, sf5Commit: '3d284a62778991708f69274e4830c464e4aa8589',
    jarSha256: '5dca3ca6f1bc4995ed1518a8caf22da73280e6dd8ff3b4ed0ff345d4b45ff261', minecraftVersion: '26.1.2',
    paperBuild: '26.1.2-74-e4e17fc (MC: 26.1.2)',
    phase: 'after-startup-postsetup-recipe-refresh' });

const testServerEvidence = Object.freeze({
    bundle: 'bundle-2026-12-18T15-08-52.278111800Z-dee6e7eb-e639-48cf-8d15-1de02fee7441',
    manifestSha256: '237a892fee7258ec566b7c0fbc2e4f69a9a472183118aaf1a119fabc0c2ef689',
    environment: Object.freeze({ ...snapshotEnvironment, jarSha256: 'ba24c1eb2a5b148c4387457fa4dcfc710e48b0a9281cf5868715a3fa8807c4fc' })
});

const slimefunCore = Object.freeze({ repository: 'Slimefun5/Slimefun5', commit: '3d284a62778991708f69274e4830c464e4aa8589',
    sourcePrefix: 'core/src/main/java' });

const forwardProfiles = Object.freeze({
    infinityexpansion: Object.freeze({
        pluginName: 'InfinityExpansion',
        snapshotEnvironment,
        registryEvidence: testServerEvidence,
        jar: Object.freeze({ commit: 'e20f4d43c61e43e0eba57b8fcfc0cc4df6ff75f6', sha256: '52e426a6297aabcc019c23a1e05ae7477edd12cfb112da7c03d2688a9b3c121b', parityEvidenceSha256: '527aabc817727f8fc8376ee590148c4f3f7077fb68418ac497e6e2451872485c', structuralParitySha256: 'd89ee0a3a2a6105a861422822d7eae7f31dcf4f5f9fc7ba842aae26082847c54' }),
        providerId: 'infinityexpansion',
        repository: 'Slimefun5/InfinityExpansion',
        ref: 'v1.1.3.10',
        commit: 'e20f4d43c61e43e0eba57b8fcfc0cc4df6ff75f6',
        releaseAssetSha256: '52e426a6297aabcc019c23a1e05ae7477edd12cfb112da7c03d2688a9b3c121b',
        sourcePrefix: 'src/main/java',
        languageRoot: 'src/main/resources/languages',
        locales: Object.freeze(['zh-CN', 'en']),
        core: slimefunCore,
        libraries: Object.freeze([Object.freeze({ name: 'infinitylib', repository: 'Slimefun5/InfinityLib',
            commit: 'dfcdfd12c69bc559486488e9f69f3832be976358', sourcePrefix: 'src/main/java' })]),
        entry: Object.freeze({ type: 'InfinityExpansion', method: 'enable' }),
        minecraftVersion: '26.1.2',
        materialTable: Object.freeze({ version: '26.1.2', file: '參考資料/Minecraft/zh_tw.json' }),
        configEvidence: Object.freeze({ file: 'plugins/InfinityExpansion/config.yml (D:/SF5-TestServer)' }),
        config: Object.freeze({
            'balance-options.singularity-cost-multiplier': 1,
            'balance-options.allow-sf-item-transform': false,
            'balance-options.enable-researches': false,
            'mob-simulation-options.ticks-per-output': 20,
            'mob-simulation-options.xp-multiplier': 1,
            'quarry-options.ticks-per-output': 10,
            'quarry-options.output-nether-materials-in-overworld': false,
            'quarry-options.oscillators.lapis': 0.5,
            'quarry-options.oscillators.diamond': 0.5,
            'quarry-options.oscillators.redstone': 0.5,
            'quarry-options.oscillators.quartz': 0.5,
            'quarry-options.oscillators.emerald': 0.5,
            'quarry-options.resources.coal': true,
            'quarry-options.resources.iron': true,
            'quarry-options.resources.gold': true,
            'quarry-options.resources.lapis': true,
            'quarry-options.resources.copper': true,
            'quarry-options.resources.quartz': true,
            'quarry-options.resources.diamond': true,
            'quarry-options.resources.emerald': true,
            'quarry-options.resources.redstone': true,
            'quarry-options.resources.netherite': true,
            'quarry-options.resources.netherrack': true
        }),
        calls: Object.freeze({ 'InfinityExpansion.environment': Object.freeze({ k: 'enum', type: 'Environment', name: 'LIVE' }) }),
        shapeLocks: Object.freeze({ GearTransformer: 'f78d58bfafaa140a',
            MobSimulationChamber: 'f4380c68414cb59a',
            VoidHarvester: 'f2df1e836f7c2de4',
            StoneworksFactory: '65b4193238927d4c',
            SingularityConstructor: 'fb17bc4670a54582',
            ResourceSynthesizer: '5120755cc6aa855c',
            MaterialGenerator: 'b997e3d5c17ce8de',
            GrowingMachine: 'e0c2446386350552',
            Quarry: '8840f8a10aadfd09',
            StrainerBase: '9d370789234f1153',
            InfinityReactor: 'cc1cc289039c8d95',
            EnergyGenerator: '0b48e58f700e575d' }),
        sinks: Object.freeze([
            Object.freeze({ owner: 'MachineBlock', method: 'addRecipe' }),
            Object.freeze({ owner: 'CraftingBlock', method: 'addRecipe' })
        ])
    }),
    dynatech: Object.freeze({
        pluginName: 'DynaTech',
        snapshotEnvironment,
        registryEvidence: testServerEvidence,
        jar: Object.freeze({ commit: '834e896564b4338145aa50f3315c96302885e50a', sha256: '6345697813a811945c422156d85234e815683e2aa052d969b2304407843b5764', parityEvidenceSha256: '527aabc817727f8fc8376ee590148c4f3f7077fb68418ac497e6e2451872485c', structuralParitySha256: '41033ba727a4e03c9a196bccf4995d9233dd600f689b126ca1384d31cab993e4' }),
        providerId: 'dynatech',
        repository: 'Slimefun5/DynaTech',
        ref: 'v1.0.3.9',
        commit: '834e896564b4338145aa50f3315c96302885e50a',
        releaseAssetSha256: '6345697813a811945c422156d85234e815683e2aa052d969b2304407843b5764',
        sourcePrefix: 'src/main/java',
        languageRoot: 'src/main/resources/languages',
        locales: Object.freeze(['zh-CN', 'en']),
        core: slimefunCore,
        libraries: Object.freeze([
            Object.freeze({ name: 'infinityexpansion', layer: 'dependency', repository: 'Slimefun5/InfinityExpansion',
                commit: 'e20f4d43c61e43e0eba57b8fcfc0cc4df6ff75f6', sourcePrefix: 'src/main/java' }),
            Object.freeze({ name: 'infinitylib', layer: 'library', repository: 'Slimefun5/InfinityLib',
                commit: 'dfcdfd12c69bc559486488e9f69f3832be976358', sourcePrefix: 'src/main/java' }),
            Object.freeze({ name: 'exoticgarden', layer: 'dependency', repository: 'Slimefun5/ExoticGarden',
                commit: 'ff8233cd7f02f56906387c985664fb558d54c5db', sourcePrefix: 'src/main/java' })
        ]),
        itemSettingsEvidence: Object.freeze({ file: 'plugins/Slimefun/Items.yml (D:/SF5-TestServer)', sha256: 'd4228e0893c5eb7e672726cea05fb52a49054a2844505aa8ef4a9ce5dde3955a' }),
        itemSettings: Object.freeze({ 'slimefun:DYNATECH_MATERIAL_HIVE': Object.freeze({
            'slimefun-items-accepted': Object.freeze(['COPPER_INGOT', 'TIN_INGOT', 'SILVER_INGOT', 'ALUMINUM_INGOT', 'LEAD_INGOT', 'ZINC_INGOT', 'MAGNESIUM_INGOT', 'STEEL_INGOT', 'DURALUMIN_INGOT', 'BILLON_INGOT', 'BRASS_INGOT', 'ALUMINUM_BRASS_INGOT', 'ALUMINUM_BRONZE_INGOT', 'CORINTHIAN_BRONZE_INGOT', 'SOLDER_INGOT', 'DAMASCUS_STEEL_INGOT', 'HARDENED_METAL_INGOT', 'REINFORCED_ALLOY_INGOT', 'FERROSILICON', 'GILDED_IRON', 'NICKEL_INGOT', 'COBALT_INGOT', 'REDSTONE_ALLOY', 'SYNTHETIC_DIAMOND', 'SYNTHETIC_EMERALD', 'SYNTHETIC_SAPPHIRE', 'CARBONADO']),
            'vanilla-items-accepted': Object.freeze(['IRON_INGOT', 'GOLD_INGOT', 'NETHERITE_INGOT', 'DIAMOND', 'EMERALD', 'LAPIS_LAZULI', 'QUARTZ', 'REDSTONE', 'COAL']) }) }),
        tagCalls: Object.freeze({ 'TagCompat.logs': 'block/logs' }),
        shapeLocks: Object.freeze({
            GrowthChamber: 'f4c599a84d9d08dc',
            GrowthChamberMK2: 'f4c599a84d9d08dc',
            GrowthChamberEnd: 'f4c599a84d9d08dc',
            GrowthChamberEndMK2: 'f4c599a84d9d08dc',
            GrowthChamberNether: 'f4c599a84d9d08dc',
            GrowthChamberNetherMK2: 'f4c599a84d9d08dc',
            GrowthChamberOcean: 'f4c599a84d9d08dc',
            GrowthChamberOceanMK2: 'f4c599a84d9d08dc',
            MaterialHive: '6866add539f9d447',
            MineralizedApiary: '9c7ced3c99eed6c2',
            SeedPlucker: 'f4c599a84d9d08dc',
            Orechid: '182df37f2302234f',
            CulinaryGenerator: '926c237e9b806bc6',
            StardustReactor: '926c237e9b806bc6' }),
        observe: Object.freeze([Object.freeze({ owner: 'Recipe', method: 'register' }), Object.freeze({ owner: 'TimedRecipe', method: 'register' })]),
        crossMachines: Object.freeze({ MobDataCard: Object.freeze({ provider: 'infinityexpansion',
            infuser: 'slimefun:DATA_INFUSER', chamber: 'slimefun:MOB_SIMULATION_CHAMBER', energy: 150, interval: 20, requiredCharge: 20000,
            providerJar: Object.freeze({ plugin: 'InfinityExpansion', sha256: '52e426a6297aabcc019c23a1e05ae7477edd12cfb112da7c03d2688a9b3c121b' }) }) }),
        registryExecutors: Object.freeze({ holder: 'Recipes', types: Object.freeze({
            'dynatech:ovening': Object.freeze({ machine: 'slimefun:DYNATECH_COAL_COKE_OVEN', mechanism: 'MULTIBLOCK_PROCESS',
                timing: Object.freeze({ ticks: 160 }), matching: 'CONTAINER_CONTAINS_FIRST_MATCH',
                conditions: Object.freeze(['多方塊結構有效', '輸入與輸出容器各一']) }),
            'dynatech:tree_growth_chamber': null,
            'dynatech:petal_apothecary': Object.freeze({ machine: 'slimefun:DYNATECH_PETAL_APOTHECARY', mechanism: 'DROPPED_ITEM_CRAFT',
                timing: null, matching: 'EXACT_STACKS_UNORDERED',
                conditions: Object.freeze(['花藥台方塊可讀到水位，每次合成水位減一', '掉落物逐一吸入，堆疊與數量須完全相符', '登錄鍵為實驗配方']) }), 'dynatech:orechid': 'VIA_DEVICE' }) }),
        injection: Object.freeze({ provider: 'exoticgarden', addon: 'ExoticGarden',
            recipeTypes: Object.freeze(['exoticgarden:harvest_bush', 'exoticgarden:harvest_tree']),
            chambers: Object.freeze([Object.freeze({ machine: 'slimefun:DYNATECH_GROWTH_CHAMBER', ticks: 60 }),
                Object.freeze({ machine: 'slimefun:DYNATECH_GROWTH_CHAMBER_MARK_2', ticks: 20 })]),
            plucker: Object.freeze({ machine: 'slimefun:DYNATECH_SEED_PLUCKER', ticks: 20 }),
            fuelMachine: 'slimefun:DYNATECH_FOOD_GENERATOR' }),
        entry: Object.freeze({ type: 'DynaTech', method: 'onEnable' }),
        minecraftVersion: '26.1.2',
        materialTable: Object.freeze({ version: '26.1.2', file: '參考資料/Minecraft/zh_tw.json' }),
        configEvidence: Object.freeze({ file: 'plugins/DynaTech/config.yml (D:/SF5-TestServer)' }),
        config: Object.freeze({ 'options.disable-dimensionalhome-world': false, 'options.auto-update': false, 'mob-simulation-options.xp-multiplier': 1 }),
        calls: Object.freeze({
            'DynaTech.isExoticGardenInstalled': true,
            'DynaTech.isInfinityExpansionInstalled': true
        }),
        sinks: Object.freeze([])
    })
});

module.exports = { forwardProfiles, slimefunCore, testServerEvidence };
