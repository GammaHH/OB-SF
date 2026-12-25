'use strict';

const { slimefunCore, testServerEvidence } = require('../addon_forward_profiles.js');

const COMMIT = '64e8819cc7f5c5e5b47f27d2acf63825427e33bd';
const JAR = 'b7c4086f8e79e43b3b54e43e29c725aaa7715e22f2b35d28cc9cf771fc97be3c';

const presentation = ['EnchantsAndEffectsUtil.addGearBasicEnchants', 'EnchantsAndEffectsUtil.addGearThorniumEnchants', 'EnchantsAndEffectsUtil.getPotionEffects',
    'CompatUtils.applyEnchantment', 'ItemUtil.addLoreQuarry', 'Supreme.getLocalization'];

const profile = {
    providerId: 'supreme',
    pluginName: 'Supreme',
    repository: 'Slimefun5/Supreme',
    ref: 'v1.0.5',
    commit: COMMIT,
    sourcePrefix: 'src/main/java',
    strictBodies: true,
    languageRoot: 'src/main/resources/languages',
    locales: ['en'],
    core: slimefunCore,
    libraries: [],
    entry: { type: 'Supreme', method: 'onEnable' },
    minecraftVersion: '26.1.2',
    minecraftVersionConstant: 'MINECRAFT_1_26',
    materialTable: { version: '26.1.2', file: '參考資料/Minecraft/zh_tw.json', stackSizes: 'stack-sizes-26.1.2.json',
        serverJarSha256: 'bfdb3db598e2d9b066f65e7e1a3be1acc8b11b3fa38360593375e8dd1d060dac' },
    jar: { commit: COMMIT, sha256: JAR, structuralParitySha256: '5224df11cc8c2c3f77c0e8f38cceffa712d6a00471269f187effe19aa01bdd3d' },
    registryEvidence: testServerEvidence,
    expectedSha256: '0c5dcb094524c33ecb774cb803014fafb5e8b4bfb5e977e5899257b2f23f9e82',
    candidateSha256: '3ffad6f9587f46c24f11143a12c64d1cc3dc21915d45bf102e0a056faa64b0a6',
    configFiles: [{ file: 'Supreme/config.yml', sha256: '11c5899894630644af95365e274c7af5c14b8b623f65fb9dbcfc2e9609df603e' }],
    config: require('./supreme.config.json'),
    closedConfig: ['options', 'power-section', 'quarry-custom-output'],
    calls: { ...Object.fromEntries([...presentation, 'PdcCompat.setInt', 'PdcCompat.setString'].map(name => [name, null])), 'Supreme.getLocalization': { k: 'ext', type: 'SupremeLocalization' } },
    tagCalls: {},
    externalTypes: {},
    renamedEntities: { SNOWMAN: 'SNOW_GOLEM' },
    shapeLocks: {
        AbstractQuarry: '5367c004323efd8d',
        ElectricCoreFabricator: '5e77cf761a9f7326',
        ElectricCrafter: '5e77cf761a9f7326',
        ElectricGearFabricator: '5e77cf761a9f7326',
        ElectricMagicalFabricator: '5e77cf761a9f7326',
        EnergyGenerator: '860e135e4cef3c73',
        ForgeIngot: '6ff0c058131a144a',
        ForgeMagical: '6ff0c058131a144a',
        Foundry: '5e77cf761a9f7326',
        GeneratorMob: 'c41d59426623f5e8',
        MagicAltar: '5e77cf761a9f7326',
        MobCollector: 'd169ba5d26a7e38b',
        MobTechCollector: '90bfb34b5ae49023',
        TechGenerator: 'ed4712a575a4335f',
        TechMutation: 'f9f011437b64dfeb',
        TechRobotic: '0a7085e98a19c7d1',
        VirtualAquarium: 'e6e1d435ede5f521',
        VirtualGarden: '4055fd2aeee7ad07'
    },
    methodLocks: {
        'CompatUtils.applyEnchantment': 'e2e845acbb4cf7f5',
        'CompatUtils.getItemDamage': 'ab17a4ef19181e5a',
        'CompatUtils.isEntityType': '595d5f43716f5d66',
        'CompatUtils.isUnbreakable': '64d28c22a6b6ef62',
        'CompatUtils.setItemDamage': '8f9aaa3aa4d97c18',
        'EnchantsAndEffectsUtil.addGearBasicEnchants': '7f7be6585b6da2be',
        'EnchantsAndEffectsUtil.addGearThorniumEnchants': '57285f8ab1dde11a',
        'EnchantsAndEffectsUtil.getPotionEffects': '6fde52e590836d63',
        'GenerationType.generate': '9e43d68ca142c7b4',
        'ItemUtil.addLoreQuarry': 'cdce432b5b54b020',
        'ItemUtil.getItemQuarry': '588baead53abf7b5',
        'MobCollectorTools.getItemHandler': '29796becf34fb9dd',
        'MultiBlockCoreFabricator.onInteract': '195705861e4dfc65',
        'MultiBlockGearFabricator.onInteract': '8e12ee4b87d7752f',
        'MultiBlockMagicalFabricator.onInteract': '195705861e4dfc65',
        'Supreme.getLocalization': 'e0a6aba137f87de9',
        'UtilMachine.getMaterial': '52b21285b4954c38',
        'UtilMachine.getRandomInt': '062f33af8bd78014'
    },
    sinks: []
};

const TICKS_PER_SECOND = 2;

const unique = list => [...new Set(list)];
const setting = (object, tools, name) => tools.integer(object.coreSettings?.[name], object.type + '.' + name);

function machineTime(object, tools) {
    const declared = object.fields.get('timeProcess');
    const seconds = declared === null || declared === undefined ? 15 : tools.integer(declared, 'timeProcess');
    const base = seconds * TICKS_PER_SECOND;
    const speed = setting(object, tools, 'setProcessingSpeed');
    return { ticks: Math.ceil(base / speed) + 1, searchTicks: 1, baseTicks: base, speed };
}

function effectiveInputs(stacks) {
    const groups = new Map();
    for (const { id, qty } of stacks) {
        const amounts = groups.get(id) || groups.set(id, new Map()).get(id);
        amounts.set(qty, (amounts.get(qty) || 0) + qty);
    }
    return [...groups].map(([id, amounts]) => {
        const totals = [...amounts.values()], qty = Math.max(...totals), declaredQty = totals.reduce((a, b) => a + b, 0);
        return { id, qty, consumed: true, ...(qty === declaredQty ? {} : { declaredQty }) };
    });
}

function genericMachine({ object, profile, emit, hold, tools }) {
    const recipes = tools.values(tools.field(object, 'machineRecipes'), 'machineRecipes');
    if (!recipes.length) throw new tools.Unresolved('machineRecipes 為空');
    const timing = machineTime(object, tools), earlier = [];
    recipes.forEach((recipe, priority) => {
        const side = name => tools.values(tools.field(recipe, name), name).filter(value => value !== null).map(value => tools.stack(value));
        const declared = side('input'), outputs = side('output');
        const ids = unique(declared.map(input => input.id));
        const shadow = earlier.find(entry => entry.ids.every(id => ids.includes(id)));
        earlier.push({ ids, output: outputs[0].id });
        if (shadow) {
            hold('RECIPE_SHADOWED', outputs[0].id + ' 的材料種類包含較早配方 ' + shadow.output + ' 的全部材料；機器只查材料種類並採第一個符合者，因此執行不到');
            return;
        }
        const inputs = effectiveInputs(declared);
        emit({ mechanism: 'ITEM_CONVERSION', inputs, outputs, timing, priority,
            matching: 'UNORDERED_MATERIAL_PRESENCE_FIRST_MATCH', energyPerTick: setting(object, tools, 'setEnergyConsumption'),
            conditions: ['開始後分批扣料；材料不足時每 tick 重試並耗電，累計 ' + profile.config['options.machine-max-attempt-consumed'] + ' 次未齊即退回'],
            limits: [...(inputs.some(input => input.declaredQty) ? ['同一材料以不同數量分列時，執行器只扣最大一組，低於宣告總量'] : []),
                ...(outputs.some(output => output.qty > 1) ? ['輸出槽未滿即視為有空間，超出部分遺失'] : [])] });
    });
}

function predicateOf(recipe, tools, profile) {
    const lambda = tools.need(recipe.fields.get('predicate'), 'predicate');
    const [statement, ...rest] = lambda.body || [];
    if (lambda.k !== 'lambda' || rest.length || statement?.k !== 'return') throw new tools.Unresolved('實體條件不是單一運算式');
    const colour = node => node?.k === 'binary' && node.op === 'EQUAL_TO' && node.r?.k === 'select' && node.r.o?.n === 'DyeColor' ? node.r.n : null;
    let node = statement.v, dye = null;
    if (node.k === 'binary' && node.op === 'CONDITIONAL_AND') { dye = tools.need(colour(node.r), '羊毛顏色條件'); node = node.l; }
    if (node.k === 'instanceof') return { entity: node.type, text: node.type + ' 或其子型別' };
    if (node.k !== 'call' || node.n !== 'isEntityType' || node.args[1]?.k !== 'lit') throw new tools.Unresolved('實體條件未支援');
    const entity = node.args[1].v;
    return { entity, renamed: profile.renamedEntities[entity] || null, text: entity + (dye ? '（' + dye + '）' : '') };
}

function produceSet({ vm, object, tools }, name) {
    tools.need(vm.invoke(object, 'registerDefaultRecipes') ?? true, 'registerDefaultRecipes');
    const list = tools.values(tools.field(object, name), name);
    if (!list.length) throw new tools.Unresolved(name + ' 為空');
    return list.map(recipe => ({ recipe, ticks: tools.integer(tools.field(recipe, 'ticks'), 'ticks'),
        inputs: tools.values(tools.field(recipe, 'input'), 'input').filter(value => value !== null).map(value => tools.stack(value)),
        outputs: tools.values(tools.field(recipe, 'output'), 'output').filter(value => value !== null).map(value => tools.stack(value)) }));
}
const produceTime = (ticks, speed) => ({ ticks: Math.ceil(ticks / speed) + 1, searchTicks: 1, baseTicks: ticks, speed });
const wear = '每次開始時扣 2 點耐久，耐久用盡即消耗；無法破壞的工具不扣';

function virtualGarden(context) {
    const { object, emit, tools } = context;
    const speed = setting(object, tools, 'setProcessingSpeed'), seen = new Set();
    for (const { inputs: [seed], outputs, ticks } of produceSet(context, 'virtualGardenMachineRecipes')) {
        if (seen.has(seed.id)) throw new tools.Unresolved(seed.id + ' 對應多條配方，HashSet 順序未定');
        seen.add(seed.id);
        emit({ mechanism: 'CATALYST_GROWTH', inputs: [{ id: seed.id, qty: 1, consumed: false }], outputs: outputs.map(({ id }) => ({ id, qty: 1 })),
            timing: produceTime(ticks, speed), matching: 'INPUT_MATERIAL', energyPerTick: setting(object, tools, 'setEnergyConsumption'),
            conditions: ['輸出槽有空間'], limits: ['只比對材質，同材質的 Slimefun 物品也會符合', '開始後移除輸入仍會完成該次產出'] });
    }
}

function virtualAquarium(context) {
    const { object, emit, tools } = context;
    const speed = setting(object, tools, 'setProcessingSpeed');
    for (const { inputs: [tool], outputs, ticks } of produceSet(context, 'virtualAquariumMachineRecipe')) {
        const total = outputs.reduce((sum, output) => sum + output.qty, 0);
        if (total !== 100) throw new tools.Unresolved(tool.id + ' 權重合計 ' + total + ' 不是 100');
        emit({ mechanism: 'RANDOM_GENERATION', variant: tool.id, inputs: [{ id: tool.id, qty: 1, consumed: false, wears: true, durabilityCost: 2 }],
            outputs: outputs.map(output => ({ id: output.id, qty: 1, weight: output.qty, probability: output.qty / total })), timing: produceTime(ticks, speed),
            matching: 'INPUT_MATERIAL', energyPerTick: setting(object, tools, 'setEnergyConsumption'), conditions: ['至少 9 個輸出槽可用', wear],
            limits: ['原始碼的輸出數量是抽選權重，每次只產出其中一項 1 個'] });
    }
}

function mobCollector(context) {
    const { object, profile, emit, hold, tools } = context;
    const speed = setting(object, tools, 'setProcessingSpeed'), range = tools.integer(tools.field(object, 'mobRange'), 'mobRange');
    for (const { recipe, inputs: [tool], outputs: [output], ticks } of produceSet(context, 'mobCollectorMachineRecipes')) {
        const mob = predicateOf(recipe, tools, profile);
        if (mob.renamed) {
            hold('ENTITY_TYPE_UNAVAILABLE', output.id + ' 比對實體名稱 ' + mob.entity + '，26.1.2 的 EntityType 已改為 ' + mob.renamed + '，條件不會成立');
            continue;
        }
        const input = tool.id === 'minecraft:glass_bottle' ? { id: tool.id, qty: speed, consumed: true }
            : tool.id === 'minecraft:gold_ingot' ? { id: tool.id, qty: 1, consumed: true }
                : { id: tool.id, qty: 1, consumed: false, wears: true, durabilityCost: 2 };
        emit({ mechanism: 'MOB_COLLECTION', variant: tool.id + '|' + mob.text, inputs: [input], outputs: [{ id: output.id, qty: 1, ...(output.qty === 1 ? {} : { declaredQty: output.qty }) }],
            timing: produceTime(ticks, speed), matching: 'INPUT_MATERIAL', energyPerTick: setting(object, tools, 'setEnergyConsumption'),
            conditions: ['半徑 ' + range + ' 內有 ' + mob.text, ...(input.wears ? [wear] : [])],
            limits: ['同一工具符合多種在場生物時，HashSet 順序未定', '生物不會被移除',
                ...(input.qty > 1 ? ['開始時只檢查有玻璃瓶，不檢查是否達 ' + speed + ' 個'] : []),
                ...(output.qty > 1 ? ['原始碼宣告產量 ' + output.qty + '，實際每次只推出 1 個'] : [])] });
    }
}

function mobTechCollector(context) {
    const { object, profile, emit, tools } = context;
    const speed = setting(object, tools, 'setProcessingSpeed'), range = tools.integer(tools.field(object, 'mobRange'), 'mobRange');
    for (const { recipe, inputs: [card], outputs: [output], ticks } of produceSet(context, 'MobTechCollectorMachineRecipes')) {
        const mob = predicateOf(recipe, tools, profile), energy = setting(object, tools, 'setEnergyConsumption');
        const maxAttempts = tools.integer(profile.config['options.machine-max-attempt-consumed'], 'machine-max-attempt-consumed');
        emit({ mechanism: 'MOB_COLLECTION', variant: mob.text, inputs: [{ id: card.id, qty: card.qty + 1, declaredQty: card.qty, consumed: true }], outputs: [output],
            timing: produceTime(ticks, speed), matching: 'SIMILAR_STACK', energyPerTick: energy,
            stages: [{ phase: 'SEARCH', consumes: { id: card.id, qty: 1 }, removesEntities: true, energy: 0, refundable: false },
                { phase: 'START', consumes: { id: card.id, qty: card.qty }, maxAttempts, energyPerAttempt: energy, withoutPower: 'WAIT_WITHOUT_COUNTING', whenExhausted: 'CANCEL_WITHOUT_REFUND' },
                { phase: 'PROCESS', energyPerTick: energy, withoutPower: 'WAIT', whenOutputFull: 'WAIT_AND_KEEP_DRAWING_POWER' }],
            conditions: ['半徑 ' + range + ' 內有 ' + mob.text],
            limits: ['找到生物時先扣 1 個，沿用的 GenericMachine 開始流程再依配方扣一次，因此實際消耗 ' + (card.qty + 1) + ' 個', '範圍內所有符合的生物都會被移除',
                '缺第二張空卡時每 tick 重試，可中途補卡；第 ' + maxAttempts + ' 次仍缺才取消，已扣的空卡與已移除的生物都不退回',
                '每次重試都耗電；電力不足時停在原階段，不扣電也不計次', '輸出槽滿時停在完成階段並持續耗電', '多種生物同時在場時，HashSet 順序未定'] });
    }
}

const techTime = (object, tools) => {
    const speed = tools.integer(tools.field(object, 'speed'), 'speed'), base = tools.integer(tools.field(object, 'timeProcess'), 'timeProcess');
    return { ticks: Math.ceil(base * 2 / speed), searchTicks: 1, outputTicks: 1, baseTicks: base * 2, speed };
};

function techMutation({ vm, object, emit, hold, tools }) {
    const luck = tools.integer(tools.field(object, 'upgradeLuck'), 'upgradeLuck'), seen = new Map();
    const recipes = tools.values(vm.staticValue('TechMutation', 'recipes'), 'TechMutation.recipes');
    if (!recipes.length) throw new tools.Unresolved('TechMutation.recipes 為空');
    recipes.forEach((recipe, priority) => {
        const inputs = ['input1', 'input2'].map(name => tools.stack(tools.field(recipe, name))), output = tools.stack(tools.field(recipe, 'output'));
        const key = inputs.map(input => input.id).join('+'), chance = Math.min(100, tools.integer(tools.field(recipe, 'chance'), 'chance') * luck);
        if (seen.has(key)) { hold('RECIPE_SHADOWED', output.id + ' 與 ' + seen.get(key) + ' 的輸入相同'); return; }
        seen.set(key, output.id);
        emit({ mechanism: 'RANDOM_CONVERSION', inputs: inputs.map(({ id }, slot) => ({ id, qty: 1, consumed: true, slot })), outputs: [{ ...output, probability: chance / 100 }],
            timing: techTime(object, tools), matching: 'SLOTWISE_FIRST_MATCH', priority, energyPerTick: setting(object, tools, 'setEnergyConsumption'),
            conditions: ['兩個輸入槽位置固定'], limits: [...(chance < 100 ? ['失敗時材料消耗且無產物'] : []), '完成時不檢查輸出空間，放不下的產物遺失'] });
    });
}

function techRobotic({ vm, object, emit, tools }) {
    const amount = tools.integer(tools.field(object, 'amountUpgrade'), 'amountUpgrade'), seen = new Set();
    const recipes = tools.values(vm.staticValue('TechRobotic', 'recipes'), 'TechRobotic.recipes');
    if (!recipes.length) throw new tools.Unresolved('TechRobotic.recipes 為空');
    for (const recipe of recipes) {
        const [input] = tools.values(tools.field(recipe, 'input'), 'input').map(value => tools.stack(value));
        const [output] = tools.values(tools.field(recipe, 'output'), 'output').map(value => tools.stack(value));
        if (seen.has(input.id)) throw new tools.Unresolved(input.id + ' 對應多條升級配方');
        seen.add(input.id);
        emit({ mechanism: 'ITEM_CONVERSION', inputs: [{ id: input.id, qty: amount, consumed: true }], outputs: [output], timing: techTime(object, tools),
            matching: 'SIMILAR_STACK_WITH_AMOUNT', energyPerTick: setting(object, tools, 'setEnergyConsumption'),
            conditions: ['單一輸入槽須達 ' + amount + ' 個'], limits: ['完成時不檢查輸出空間，放不下的產物遺失'] });
    }
}

function techGenerator({ vm, object, profile, emit, tools }) {
    const amount = tools.integer(profile.config['options.tech-generator-max-amount'], 'tech-generator-max-amount'), seen = new Set();
    const recipes = tools.values(vm.staticValue('TechGenerator', 'receitasParaProduzir'), 'TechGenerator.receitasParaProduzir');
    if (!recipes.length) throw new tools.Unresolved('TechGenerator 卡片配方為空');
    for (const recipe of recipes) {
        const [card] = tools.values(tools.field(recipe, 'input'), 'input').map(value => tools.stack(value));
        const [output] = tools.values(tools.field(recipe, 'output'), 'output').map(value => tools.stack(value));
        if (seen.has(card.id)) throw new tools.Unresolved(card.id + ' 對應多條卡片配方');
        seen.add(card.id);
        emit({ mechanism: 'GENERATION', variant: card.id, inputs: [{ id: card.id, qty: 1, consumed: false }], outputs: [{ id: output.id, qty: amount }],
            timing: techTime(object, tools), matching: 'CARD_ID', energyPerTick: setting(object, tools, 'setEnergyConsumption'),
            conditions: ['卡片須全程留在卡片槽', '數值為四個 MobTech 槽皆空時'],
            modifiers: [
                { types: ['ROBOTIC_ACCELERATION', 'MUTATION_BERSERK'], effect: '每槽每 tick 額外減少 (等級+1)×round(數量×0.015625)，並依 (等級+1)×數量×0.15625% 增加耗電' },
                { types: ['ROBOTIC_EFFICIENCY', 'MUTATION_INTELLIGENCE'], effect: '每槽依 (等級+1)×數量×0.15625% 降低耗電，最低 1；時間另減 round(數量×0.015625)' },
                { types: ['ROBOTIC_CLONING', 'MUTATION_LUCK'], effect: '每槽額外產出 min(數量×等級, ' + amount + ')，等級達 4、6、9 時各再加一份；時間另減 round(數量×0.015625)' }
            ], limits: ['完成時不檢查輸出空間，放不下的產物遺失'] });
    }
}

function quarry({ object, profile, emit, tools }) {
    const list = tools.values(tools.field(tools.field(object, 'output'), 'outputItems'), 'outputItems');
    const outputs = list.map(entry => ({ ...tools.stack(tools.field(entry, 'itemStack')), weight: tools.integer(tools.field(entry, 'chance'), 'chance') })).filter(output => output.weight > 0);
    const total = outputs.reduce((sum, output) => sum + output.weight, 0);
    if (!outputs.length || total > 100) throw new tools.Unresolved('採礦輸出權重合計 ' + total);
    const delay = tools.integer(profile.config['options.custom-ticker-delay'], 'custom-ticker-delay') * tools.integer(tools.field(object, 'delaySpeed'), 'delaySpeed');
    emit({ mechanism: 'RANDOM_GENERATION', inputs: [], outputs: outputs.map(({ id, weight }) => ({ id, qty: 1, weight, probability: weight / 100 })), timing: { ticks: delay + 1 },
        matching: 'NONE', energyPerTick: null, energyPerUse: tools.integer(tools.field(object, 'energyConsumed'), 'energyConsumed'),
        conditions: ['下方為箱子、陷阱箱、木桶或界伏盒，且有空格', '產物與機率取自測試服 quarry-custom-output 設定'],
        limits: [...(total < 100 ? ['另有 ' + (100 - total) + '% 機率不產出'] : []), '週期以同型機器只有一台為準；同型機器共用計數器與開關'] });
}

const generation = {
    SKY: '主世界，且上方天空光為 15', FIRE: '下方為火、靈魂火、熔岩、營火或靈魂營火', WATER: '下方為水或水釜',
    WIND: '主世界或地獄，且四周至少一側為空氣', DARK: '地獄、終界，或主世界上方天空光不是 15', EVERY: '無環境限制'
};

const families = {
    ...Object.fromEntries(['ElectricCoreFabricator', 'ElectricMagicalFabricator', 'ElectricGearFabricator', 'ForgeIngot', 'ForgeMagical', 'MagicAltar', 'Foundry', 'ElectricCrafter']
        .map(name => [name, genericMachine])),
    VirtualGarden: virtualGarden, VirtualAquarium: virtualAquarium, MobCollector: mobCollector, MobTechCollector: mobTechCollector,
    TechMutation: techMutation, TechRobotic: techRobotic, TechGenerator: techGenerator, AbstractQuarry: quarry,
    EnergyGenerator: ({ object, profile, emit, tools }) => {
        const type = tools.field(object, 'type').enumName;
        emit({ mechanism: 'ENVIRONMENT_ENERGY', variant: type, inputs: [], outputs: [], energyProduced: tools.integer(tools.field(object, 'energy'), 'energy'), energyPerTick: null,
            timing: { ticks: 1 }, matching: 'NONE', conditions: [tools.need(generation[type], '發電型態 ' + type)],
            limits: ['同型發電機共用發電狀態，發電後最多 ' + profile.config['options.delay-time-valid-generators'] + ' 次呼叫才重新檢查環境'] });
    },
    GeneratorMob: ({ object, emit, tools }) => emit({ mechanism: 'ENVIRONMENT_ENERGY', inputs: [], outputs: [], energyPerTick: null,
        energyProduced: tools.integer(tools.field(object, 'energy'), 'energy'), timing: { ticks: 1 }, matching: 'NONE',
        conditions: ['半徑 ' + tools.integer(tools.field(object, 'mobRange'), 'mobRange') + ' 內有牛、羊或豬'], limits: ['生物數量不影響發電量'] })
};

const fabricators = {
    'supreme:SUPREME_MULTIBLOCK_CORE_KEY': ['MultiBlockCoreFabricator', 'slimefun:SUPREME_MULTIBLOCK_CORE', true],
    'supreme:SUPREME_MULTIBLOCK_MAGICAL_KEY': ['MultiBlockMagicalFabricator', 'slimefun:SUPREME_MULTIBLOCK_MAGICAL', true],
    'supreme:SUPREME_MULTIBLOCK_GEAR_KEY': ['MultiBlockGearFabricator', 'slimefun:SUPREME_MULTIBLOCK_GEAR', false]
};

function derive({ events, tools, locked, attempt, emit, hold }) {
    presentation.forEach(locked);
    const keyOf = type => type?.key || (type?.recipeTypeArgs || []).filter(value => value?.k === 'nskey').map(value => value.ns + ':' + value.key)[0];
    for (const [key, [type, machine, failsOnEmpty]] of Object.entries(fabricators)) {
        if (!locked(type + '.onInteract')) continue;
        const layouts = new Map();
        for (const event of events.filter(entry => keyOf(entry.recipeType) === key)) attempt(machine, () => {
            if (event.uncertain.length) throw new tools.Unresolved(event.id + ' 註冊條件未確認');
            const slots = tools.values(event.slots, event.id + ' 配方').map(value => (value === null ? null : tools.stack(value)));
            const output = event.output ? tools.stack(event.output) : { id: event.stack.id, qty: event.stack.qty };
            if (slots.length !== 9) throw new tools.Unresolved(output.id + ' 不是 9 格配方');
            const layout = slots.map(slot => slot?.id || '-').join(',');
            if (layouts.has(layout)) throw new tools.Unresolved(output.id + ' 與 ' + layouts.get(layout) + ' 的格位材料相同，先後順序未確認');
            layouts.set(layout, output.id);
            if (failsOnEmpty && slots.includes(null)) {
                hold({ machine, code: 'EXECUTION_DEFECT', reason: output.id + ' 配方含空格；發射器沒有輸出箱時，執行器會對空格取數量而拋出例外' });
                return;
            }
            emit({ machine, mechanism: 'MULTIBLOCK_CRAFT', slots, inputs: tools.sum(slots.filter(Boolean)), outputs: [output], timing: { trigger: 'PLAYER_CLICK' },
                matching: 'SLOTWISE_WITH_AMOUNT', conditions: ['多方塊結構完整', '已解鎖產物研究', ...(failsOnEmpty ? [] : ['下方高爐成品槽為空'])],
                limits: failsOnEmpty ? ['容量檢查恆成立；沒有輸出箱且發射器放不下時產物遺失'] : [], source: event.source });
        });
    }
    const simple = { BEE: 'SUPREME_SIMPLE_BEE_0', Golem: 'SUPREME_SIMPLE_GOLEM_0', Zombie: 'SUPREME_SIMPLE_ZOMBIE_0' };
    const registered = new Set(events.map(event => event.id));
    if (locked('MobCollectorTools.getItemHandler')) for (const { id, object, source } of events.filter(event => event.object.type === 'MobCollectorTools')) {
        for (const [mob, item] of Object.entries(simple)) attempt(id, () => {
            if (!registered.has('slimefun:' + item)) throw new tools.Unresolved('未註冊的產物 ' + item);
            emit({ machine: id, mechanism: 'MOB_COLLECTION', variant: mob, inputs: [{ id, qty: 1, consumed: false }], outputs: [{ id: 'slimefun:' + item, qty: 1 }],
                timing: { trigger: 'PLAYER_CLICK' }, matching: 'ENTITY_TYPE', chargePerUse: tools.integer(tools.field(object, 'charge'), 'charge'),
                conditions: ['右鍵點擊 ' + mob + (mob === 'BEE' ? '' : ' 或其子型別'), '玩家具有實體互動權限'], limits: ['生物會被移除'], source });
        });
    }
}

const executorMethods = ['registerDefaultRecipes', 'isAnimalNearby', 'isValidAnimal', 'matchingRecipe', 'isItemPresentInSlots', 'consumptionRecipe', 'startProcessTicks',
    'endProcessTicks', 'doProcessing', 'doProcessTicks', 'nextProcessing', 'notHasSpaceOutput', 'revertConsumedItem', 'validRecipeItem', 'checkCloneOutput', 'buildSlotProcess',
    'checkUpTime', 'checkTimeSlot', 'takeCharge', 'checkDownConsumption', 'checkConsumptionSlot', 'processTicks', 'getInputSlots', 'getOutputSlots', 'getTimeProcess',
    'getProgressTime', 'getRecipeProcess', 'isInvalidInventory', 'updateSet', 'locateNearbyMob'];

const dependencies = {
    EnergyGenerator: ['GenerationType.generate'],
    AbstractQuarry: ['ItemUtil.getItemQuarry', 'UtilMachine.getRandomInt'],
    VirtualAquarium: ['UtilMachine.getMaterial', 'UtilMachine.getRandomInt', 'CompatUtils.isUnbreakable', 'CompatUtils.getItemDamage', 'CompatUtils.setItemDamage'],
    MobCollector: ['CompatUtils.isEntityType', 'CompatUtils.isUnbreakable', 'CompatUtils.getItemDamage', 'CompatUtils.setItemDamage'],
    MobTechCollector: ['CompatUtils.isEntityType'],
    TechMutation: ['UtilMachine.getRandomInt']
};

module.exports = { profile, adapter: { families, dependencies, derive, executorMethods, nonRecipe: { CheckInventory: '偵測容器內是否有指定物品並切換燈號，不轉換物品' } } };
