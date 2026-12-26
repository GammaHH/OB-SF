'use strict';

const { slimefunCore, testServerEvidence } = require('../addon_forward_profiles.js');

const COMMIT = 'ff8233cd7f02f56906387c985664fb558d54c5db';
const JAR = 'f7df6cb957c547c22bac261d1ec4140adc7ec7f3f66e62f084b77f8345ef21b7';
const GRASS_CHANCE = 6 / 100, SAPLING_CHANCE = 25 / 100;
const TREE_SAPLING_CHANCE = 25 / 100;
const GENERATION = Object.freeze({ bush: 16, tree: 22 });
const treeLeaves = Object.freeze({ CHERRY: ['oak', 204], COCONUT: ['birch', 109], DRAGON_FRUIT: ['jungle', 18], LEMON: ['birch', 86], LIME: ['jungle', 36], OAK_APPLE: ['oak', 50],
    ORANGE: ['jungle', 159], PEACH: ['birch', 104], PEAR: ['birch', 205], PLUM: ['oak', 67], POMEGRANATE: ['birch', 29] });
const LISTENER = 'io.github.thebusybiscuit.slimefun5.implementation.listeners.BlockListener.', SLIMEFUN_ITEM = 'io.github.thebusybiscuit.slimefun5.api.items.SlimefunItem.',
    PLACEABLE = 'io.github.thebusybiscuit.slimefun5.core.attributes.Placeable.';
const grassKeys = ['MELON_SEEDS', 'OAK_SAPLING', 'RASPBERRY_BUSH', 'BLUEBERRY_BUSH', 'PLUM_SAPLING', 'ONION_BUSH', 'CORN_BUSH', 'SWEET POTATO_BUSH',
    'ORANGE_SAPLING', 'CILANTRO_BUSH', 'PEACH_SAPLING', 'PALE_OAK_SAPLING', 'GRASS_SEEDS', 'WHEAT_SEEDS', 'CURRY LEAF_BUSH', 'BLACKBERRY_BUSH',
    'CHERRY_SAPLING', 'DARK_OAK_SAPLING', 'TOMATO_BUSH', 'OAK_APPLE_SAPLING', 'ACACIA_SAPLING', 'TEA LEAF_BUSH', 'BIRCH_SAPLING', 'DRAGON_FRUIT_SAPLING',
    'ELDERBERRY_BUSH', 'RED BELL PEPPER_BUSH', 'POMEGRANATE_SAPLING', 'JUNGLE_SAPLING', 'CABBAGE_BUSH', 'LETTUCE_BUSH', 'COCONUT_SAPLING', 'LIME_SAPLING',
    'CRANBERRY_BUSH', 'PUMPKIN_SEEDS', 'BLACK PEPPER_BUSH', 'COWBERRY_BUSH', 'LEMON_SAPLING', 'GARLIC_BUSH', 'PINEAPPLE_BUSH', 'FLOWERING_AZALEA',
    'STRAWBERRY_BUSH', 'MUSTARD SEED_BUSH', 'PEAR_SAPLING', 'MANGROVE_PROPAGULE', 'GRAPE_BUSH', 'SPRUCE_SAPLING', 'AZALEA'];

const profile = {
    providerId: 'exoticgarden',
    pluginName: 'ExoticGarden',
    repository: 'Slimefun5/ExoticGarden',
    ref: 'v1.7.3.7',
    commit: COMMIT,
    sourcePrefix: 'src/main/java',
    strictBodies: true,
    languageRoot: 'src/main/resources/languages',
    locales: ['zh-CN', 'en'],
    core: slimefunCore,
    libraries: [],
    entry: { type: 'ExoticGarden', method: 'onEnable' },
    minecraftVersion: '26.1.2',
    minecraftVersionConstant: 'MINECRAFT_1_26',
    materialTable: { version: '26.1.2', file: '參考資料/Minecraft/zh_tw.json' },
    jar: { commit: COMMIT, sha256: JAR, structuralParitySha256: 'c209c27335946da6b721d24fb48fa9c5c69b38e72633490f3379ba0b9acf4a42' },
    registryEvidence: testServerEvidence,
    expectedSha256: '8400c103750096467f51d6029f97cbef7b77e77ede04fe1357022f3e86395230',
    candidateSha256: '6b6cda4e0f8a1add943f19cf45a1a208bea9d79a569449ec7114a421b97a5e3d',
    configFiles: [{ file: 'ExoticGarden/config.yml', sha256: '935441ca6d6a49fb856d0409a7a1bf8ddc3812adec4d4bf52a6516a4848d7c13' }],
    config: { ...Object.fromEntries(grassKeys.map(key => ['grass-drops.' + key, true])), 'chances.TREE': GENERATION.tree, 'chances.BUSH': GENERATION.bush },
    closedConfig: ['chances', 'grass-drops'],
    calls: {},
    tagCalls: { 'SAPLINGS.getValues': 'block/saplings', 'ExoticGarden.leaves': 'block/leaves' },
    externalTypes: { 'exoticgarden:breaking_grass': 'WORLD_DROP', 'exoticgarden:harvest_tree': 'WORLD_HARVEST', 'exoticgarden:harvest_bush': 'WORLD_HARVEST' },
    shapeLocks: {},
    methodLocks: {
        'Berry.getItem': 'a26e4e720daca770',
        'Berry.toBush': '03180cbf1f2eba5d',
        'Crook.getItemHandler': '1db0ba8d6ac98d06',
        'ExoticGarden.harvestFruit': '7ec276f174f398c9',
        'ExoticGarden.harvestPlant': '3adf21322cc96ae8',
        'GrassSeeds.getItemHandler': 'd38e104aa1b5089d',
        'Kitchen.onInteract': '3da1e21cd9add4ba',
        'PlantsListener.dropFruitFromTree': '1074f823a0665065',
        'PlantsListener.growBush': '8b459d6fb0213998',
        'PlantsListener.growStructure': '81838a9897295e4b',
        'PlantsListener.isFlat': 'f53bcf68f1d54e83',
        'PlantsListener.onDecay': 'b073e210b29377b2',
        'PlantsListener.onGenerate': '272769d0b1f26476',
        'PlantsListener.onHarvest': '96b3d48ac6f02906',
        'PlantsListener.pasteTree': 'b8a51d2f0811cd77',
        'Schematic.parseId': '5b0fc97a914b93b8',
        'Schematic.pasteSchematic': 'f38877671f22a827',
        'Tree.getItem': '90c89145abf1f9ec',
        [LISTENER + 'onBlockBreak']: 'ffbc1e12428da4b9',
        [LISTENER + 'callBlockHandler']: 'e093aac378851b60',
        [LISTENER + 'dropItems']: '31d82aefae2d35ff',
        [SLIMEFUN_ITEM + 'getDrops']: '80d03092548285e5',
        [PLACEABLE + 'useVanillaBlockBreaking']: 'cb684913a62c686d'
    },
    sinks: []
};

function derive({ vm, events, tools, locked, attempt, emit, hold, tags, materials }) {
    const { stack, field, entries, values, need, Unresolved } = tools;
    const plugin = need(vm.staticValue('ExoticGarden', 'instance'), 'ExoticGarden.instance');
    const registered = new Set(events.map(event => event.id));
    const own = id => { if (!registered.has(id)) throw new Unresolved('未註冊的物品 ' + id); return id; };

    const all = (...names) => names.map(locked).every(Boolean);

    if (all('ExoticGarden.harvestPlant', 'PlantsListener.onHarvest', 'PlantsListener.growStructure', 'Berry.getItem', 'Berry.toBush')) {
        for (const berry of values(field(plugin, 'berries'), 'berries')) attempt(null, () => {
            const id = field(berry, 'id'), type = field(berry, 'type').enumName, ore = type === 'ORE_PLANT';
            const plant = own('slimefun:' + (ore ? id.replace('_ESSENCE', '_PLANT') : id + '_BUSH'));
            const fruit = ore ? stack(field(berry, 'item')) : { id: own('slimefun:' + id), qty: 1 };
            if (fruit.id !== 'slimefun:' + id) throw new Unresolved('收割比對 ID ' + id + ' 與放置物品 ' + fruit.id + ' 不同');
            emit({ mechanism: 'WORLD_HARVEST', recipeType: 'exoticgarden:harvest_plant', variant: type, inputs: [{ id: plant, qty: 1, consumed: false }], outputs: [fruit],
                timing: null, matching: 'PLACED_BLOCK_ID', conditions: ['植株已成熟', '玩家具有破壞權限；進階農業機器人亦可收割'],
                limits: ['收割後還原為 ' + plant + ' 並可再次成長，植株不消耗', '成長時間由原版樹苗隨機刻與骨粉決定，無固定週期'] });
        });
    }
    const trees = () => values(field(plugin, 'trees'), 'trees').map(tree => ({ sapling: own('slimefun:' + field(tree, 'sapling')), fruit: own('slimefun:' + field(tree, 'fruit')) }));
    if (all('PlantsListener.growStructure', 'Schematic.pasteSchematic')) attempt(null, () => {
        for (const { sapling, fruit } of trees()) emit({ mechanism: 'WORLD_GROWTH', recipeType: 'exoticgarden:grow_tree', variant: 'TREE',
            inputs: [{ id: sapling, qty: 1, consumed: true }], outputs: [], timing: null, matching: 'PLACED_BLOCK_ID', conditions: ['樹苗種在有效土壤並長成'],
            limits: ['產物是世界中的果樹，不是物品；果實方塊為 ' + fruit, '長成的每個樹葉方塊有 25% 機率帶有 ' + sapling + '，可再取回樹苗', '既有的實心方塊不會被覆蓋，受阻時果實較少'] });
        hold({ machine: null, code: 'YIELD_PER_SAPLING_UNKNOWN', reason: '每株樹苗的果實數取決於伺服器上的 schematic 與周圍方塊，未推定' });
    });
    if (all('Schematic.pasteSchematic', 'Schematic.parseId', 'Tree.getItem', 'PlantsListener.onDecay', LISTENER + 'onBlockBreak', LISTENER + 'callBlockHandler', LISTENER + 'dropItems',
        SLIMEFUN_ITEM + 'getDrops', PLACEABLE + 'useVanillaBlockBreaking')) for (const { sapling, fruit } of trees()) attempt(null, () => {
        const [wood, count] = treeLeaves[fruit.slice(9)] || [];
        if (!wood) throw new Unresolved(fruit + ' 沒有已核對的樹葉材質');
        emit({ mechanism: 'WORLD_DROP', recipeType: 'exoticgarden:tree_leaves', variant: 'TREE', inputs: [{ id: 'minecraft:' + wood + '_leaves', qty: 1, consumed: true }],
            outputs: [{ id: sapling, qty: 1, probability: TREE_SAPLING_CHANCE }], timing: null, matching: 'PLACED_BLOCK_ID',
            conditions: ['樹葉必須屬於 ' + fruit + ' 果樹（樹苗長成或世界生成）；一般樹葉不適用', '玩家以非創造模式破壞，或樹葉自然腐爛'],
            limits: ['機率在果樹長成時逐格決定，不是破壞時才抽；可能整棵都沒有樹苗', '該來源版本的結構檔有 ' + count + ' 格樹葉，受阻的格位不會長出', '帶有樹苗的樹葉只掉樹苗，不掉原版樹葉掉落物'] });
    });
    if (all('PlantsListener.onGenerate', 'PlantsListener.pasteTree', 'PlantsListener.growBush', 'PlantsListener.isFlat')) attempt(null, () => {
        const berries = values(field(plugin, 'berries'), 'berries'), wild = trees();
        const generated = (variant, block, chance, limits) => emit({ mechanism: 'WORLD_GENERATION', recipeType: 'exoticgarden:chunk_populate', variant, inputs: [], outputs: [], timing: null, matching: 'CHUNK_POPULATE',
            generates: { block, attemptChancePerChunk: chance }, conditions: ['新區塊生成，世界已啟用 Slimefun 且不在 world-blacklist', '選中的座標有適合的土壤，且高度大於 30'],
            limits: ['產物是世界中的植株，不是物品', '機率只代表每個新區塊的嘗試，位置不合時不會生成；依設定 chances.BUSH=' + GENERATION.bush + '、chances.TREE=' + GENERATION.tree + ' 計算', ...limits] });
        for (const berry of berries) {
            const type = field(berry, 'type').enumName;
            if (type !== 'ORE_PLANT') generated(type, own('slimefun:' + field(berry, 'id')), GENERATION.bush / 100 / berries.length, ['灌木判定先於果樹；抽到礦物植株時該區塊不生成任何植株']);
        }
        for (const { fruit } of wild) generated('TREE', fruit, (100 - GENERATION.bush) / 100 * GENERATION.tree / 100 / wild.length, ['只在灌木判定未中時嘗試', '需要 5×6×5 的平坦空間']);
    });
    if (all('ExoticGarden.harvestFruit', 'PlantsListener.dropFruitFromTree')) attempt(null, () => {
        for (const { sapling, fruit } of trees()) emit({ mechanism: 'WORLD_HARVEST', recipeType: 'exoticgarden:harvest_tree', variant: 'TREE',
            inputs: [{ id: sapling, qty: 1, consumed: false }], outputs: [{ id: fruit, qty: 1 }], timing: null, matching: 'PLACED_BLOCK_ID',
            conditions: ['果樹已由樹苗長成，或為世界生成的野生果樹', '玩家具有破壞權限'],
            limits: ['產量 1 為每個果實方塊；樹苗在生長階段已扣除，採收同一棵樹的多個果實不再扣樹苗', '果實採收後不會再生', '破壞樹葉或果實時，周圍 3×3×3 內的果實會一併掉落'] });
    });
    if (locked('PlantsListener.onHarvest')) attempt(null, () => {
        const drops = entries(field(plugin, 'items'), '草地掉落表').map(([, value]) => stack(value));
        if (!drops.length) throw new Unresolved('草地掉落表為空');
        for (const { sapling } of trees()) if (!drops.some(drop => drop.id === sapling))
            hold({ machine: null, code: 'DROP_KEY_OVERWRITTEN', reason: sapling + ' 標示由破壞草地取得，但同名掉落鍵已被另一項物品取代，實際掉落表不含它' });
        emit({ mechanism: 'WORLD_DROP', recipeType: 'exoticgarden:breaking_grass', inputs: [{ id: 'minecraft:short_grass', qty: 1, consumed: true }],
            outputs: drops.map(drop => ({ ...drop, probability: GRASS_CHANCE / drops.length })), timing: null, matching: 'BLOCK_MATERIAL',
            conditions: ['玩家破壞矮草且非創造模式', '每次有 6% 機率從 ' + drops.length + ' 項中均勻抽一項'], limits: ['機率依 grass-drops 設定的啟用項目計算'] });
    });
    if (locked('Crook.getItemHandler')) for (const leaf of tags.get('block/leaves')) {
        const sapling = 'minecraft:' + leaf.replace('leaves', 'sapling');
        if (sapling === 'minecraft:' + leaf || !materials.has(sapling)) {
            hold({ machine: 'slimefun:CROOK', code: 'MATERIAL_UNAVAILABLE', reason: leaf + ' 沒有同名樹苗；原始碼會以空材質建立物品，實際結果需執行驗證' });
            continue;
        }
        emit({ machine: 'slimefun:CROOK', mechanism: 'TOOL_COLLECTION', inputs: [{ id: 'slimefun:CROOK', qty: 1, consumed: false, wears: true }, { id: 'minecraft:' + leaf, qty: 1, consumed: true }],
            outputs: [{ id: sapling, qty: 1, probability: SAPLING_CHANCE }], timing: null, matching: 'BLOCK_MATERIAL', conditions: ['玩家以工具破壞樹葉'],
            limits: ['僅為額外掉落，不含樹葉原本的掉落物'] });
    }
    if (locked('GrassSeeds.getItemHandler')) emit({ machine: null, recipeType: 'exoticgarden:grass_seeds_use', mechanism: 'BLOCK_TRANSFORM',
        inputs: [{ id: own('slimefun:GRASS_SEEDS'), qty: 1, consumed: true }, { id: 'minecraft:dirt', qty: 1, consumed: true }], outputs: [{ id: 'minecraft:grass_block', qty: 1 }],
        timing: null, matching: 'BLOCK_MATERIAL', conditions: ['對泥土方塊按右鍵；創造模式不消耗種子'], limits: ['產物是世界方塊，上方為空氣時另長出矮草，兩者皆非物品輸出'] });

    if (locked('Kitchen.onInteract')) {
        const seen = new Map();
        for (const event of events.filter(entry => entry.recipeType?.type === 'RecipeType' ? kitchenKey(entry) : entry.recipeType?.key === 'exoticgarden:kitchen')) attempt('slimefun:KITCHEN', () => {
            if (event.uncertain.length) throw new Unresolved(event.id + ' 註冊條件未確認');
            const slots = values(event.slots, event.id + ' 配方').map(value => (value === null ? null : stack(value)));
            const output = event.output ? stack(event.output) : { id: event.stack.id, qty: event.stack.qty };
            const key = JSON.stringify(slots);
            if (seen.has(key)) throw new Unresolved(output.id + ' 與 ' + seen.get(key) + ' 的格位完全相同，後者會被遮蔽');
            seen.set(key, output.id);
            const over = slots.filter(slot => slot && slot.qty !== 1);
            if (over.length) throw new Unresolved(output.id + ' 要求數量大於 1，但廚房每格只扣 1');
            const milk = slots.filter(slot => slot?.id === 'minecraft:milk_bucket').length;
            emit({ machine: 'slimefun:KITCHEN', mechanism: 'MULTIBLOCK_CRAFT', slots, inputs: tools.sum(slots.filter(Boolean)),
                outputs: [output, ...(milk ? [{ id: 'minecraft:bucket', qty: milk, byProduct: true }] : [])], timing: { trigger: 'PLAYER_CLICK' }, matching: 'SLOTWISE_EXACT',
                conditions: ['廚房多方塊結構完整', '熔爐成品槽為空，或同物品合計不超過 64'], limits: milk ? ['牛奶桶在發射器原格位還原為空桶'] : [], source: event.source });
        });
    }
}

const kitchenKey = event => event.recipeType.recipeTypeArgs?.some(value => value?.k === 'nskey' && value.key === 'kitchen');

module.exports = { profile, adapter: { derive } };
