'use strict';

const crypto = require('node:crypto');
const { Dbl, isUnknown } = require('./addon_vm.js');

const EXECUTORS = ['process', 'tick', 'craft', 'getGeneratedOutput', 'findNextRecipe', 'findNextFuel'];

const EXTRA_EXECUTORS = { GearTransformer: ['update', 'getOutput', 'getType'] };

const canonical = node => JSON.stringify(node, (key, value) => (key === 'line' || key === 'types' ? undefined : value));

function methodHash(vm, qualified) {
    const [, owner, name, signature] = /^(.+)\.([^.(]+)(?:\(([^)]*)\))?$/.exec(qualified);
    const cls = vm.classOf(owner);
    const bodies = (name === '<init>' ? cls?.constructors || [] : (cls?.methods || []).filter(method => method.name === name))
        .filter(method => method.body && (signature === undefined || method.params.map(param => param.type).join() === signature)).map(method => [method.params.length, method.body]);
    if (name === '<clinit>') {
        const members = [...(cls?.fields || []), ...(cls?.blocks || [])].filter(member => member.isStatic).sort((left, right) => (left.order ?? 0) - (right.order ?? 0));
        bodies.push(...(cls?.constants || []).map(constant => ['constant', constant.name, constant.args]),
            ...members.map(member => (member.body ? ['block', member.body] : ['field', member.name, member.type, Boolean(member.isFinal), member.v])));
    }
    for (const constant of cls?.constants || []) {
        if (constant.body === true) return null;
        for (const method of constant.body?.methods || []) if (method.name === name) bodies.push([constant.name, method.params.length, method.body]);
    }
    const opaque = node => Boolean(node) && typeof node === 'object' && ((node.k === 'unsupported' && node.text === undefined) || Object.values(node).some(opaque));
    if (opaque(bodies)) return null;
    return bodies.length ? crypto.createHash('sha256').update(canonical(bodies)).digest('hex').slice(0, 16) : null;
}

function shapeHash(vm, cls, adapter = null) {
    const names = [...EXECUTORS, ...(EXTRA_EXECUTORS[cls.name] || []), ...(adapter?.executorMethods || [])];
    const bodies = [];
    for (const owner of vm.chainOf(cls)) {
        if (owner.layer === 'core') break;
        for (const method of owner.methods || []) {
            if (names.includes(method.name) && method.body) bodies.push([owner.name, method.name, method.params.length, method.body]);
        }
    }
    if (!bodies.length) return null;
    return crypto.createHash('sha256').update(canonical(bodies)).digest('hex').slice(0, 16);
}

const number = value => (value instanceof Dbl ? value.value : typeof value === 'number' ? value : null);

class Unresolved extends Error {}

const need = (value, what) => {
    if (value === null || value === undefined || isUnknown(value)) throw new Unresolved(what + (value?.reason ? '：' + value.reason : ''));
    return value;
};
const integer = (value, what) => {
    const result = number(value);
    if (result === null) throw new Unresolved(what);
    return result;
};
const values = (value, what) => {
    need(value, what);
    if (value.k !== 'array' && value.k !== 'list') throw new Unresolved(what);
    return value.values;
};
const entries = (value, what) => {
    need(value, what);
    if (value.k !== 'map') throw new Unresolved(what);
    return [...value.entries.values()];
};

function stack(value, what = '物品') {
    need(value, what);
    if (value.tainted) throw new Unresolved(what + '：' + value.tainted);
    if (value.k === 'mat') return { id: 'minecraft:' + value.name, qty: 1 };
    if (value.k !== 'item' && value.k !== 'stack') throw new Unresolved(what);
    if (value.id === 'random' || value.choices) {
        return { id: null, qty: value.qty, choices: values({ k: 'list', values: value.choices || [] }, what).map(choice => stack(choice, what)) };
    }
    return { id: value.id, qty: value.qty };
}

const field = (object, name) => need(object.fields.get(name), object.type + '.' + name);

function energyOf(object) {
    const perTick = number(object.fields.get('energyPerTick') ?? object.fields.get('energyConsumedPerTick') ?? object.coreSettings?.setEnergyConsumption);
    return perTick === null || perTick < 0 ? null : perTick;
}

function weighted(value, what) {
    need(value, what);
    if (value.k !== 'randomized') throw new Unresolved(what);
    const nodes = new Map();
    for (const [item, weight] of value.entries) {
        const node = { ...stack(item, what), weight: integer(weight, what + ' 權重') };
        if (!nodes.has(node.id + '*' + node.qty)) nodes.set(node.id + '*' + node.qty, node);
    }
    const list = [...nodes.values()];
    const total = list.reduce((sum, entry) => sum + entry.weight, 0);
    if (!list.length || !(total > 0)) throw new Unresolved(what + ' 為空');
    return list.map(entry => ({ ...entry, probability: entry.weight / total }));
}

const machineRecipes = (object, emit, extra) => {
    const recipes = values(field(object, 'recipes'), 'recipes');
    if (!recipes.length) throw new Unresolved('recipes 為空');
    recipes.forEach((recipe, priority) => emit({
        mechanism: 'ITEM_CONVERSION',
        inputs: values(field(recipe, 'input'), 'input').map(value => ({ ...stack(value), consumed: true })),
        outputs: values(field(recipe, 'output'), 'output').map(value => stack(value)),
        timing: { ticks: integer(field(recipe, 'ticks'), 'ticks') }, matching: 'SIMILAR_STACK_FIRST_MATCH', priority,
        conditions: ['開始時即消耗輸入'], ...extra
    }));
};

const growthChamber = ({ object, emit }) => machineRecipes(object, emit);

const fuels = ({ object, emit }) => {
    const list = values(field(object, 'fuels'), 'fuels');
    if (!list.length) throw new Unresolved('fuels 為空');
    for (const fuel of list) {
        emit({ mechanism: 'FUELED_GENERATION', inputs: [{ ...stack(field(fuel, 'fuel')), consumed: true }], outputs: [],
            energyProduced: integer(field(object, 'energyProduction'), 'energyProduction'),
            timing: { ticks: integer(field(fuel, 'ticks'), 'ticks') }, matching: 'SIMILAR_STACK_FIRST_MATCH' });
    }
};

const families = {
    GrowthChamber: growthChamber, GrowthChamberMK2: growthChamber, GrowthChamberEnd: growthChamber, GrowthChamberEndMK2: growthChamber,
    GrowthChamberNether: growthChamber, GrowthChamberNetherMK2: growthChamber, GrowthChamberOcean: growthChamber, GrowthChamberOceanMK2: growthChamber,
    SeedPlucker: growthChamber,
    CulinaryGenerator: fuels, StardustReactor: fuels,
    MineralizedApiary: ({ object, emit }) => {
        const material = stack(field(object, 'material'));
        for (const [bees, ticks] of [[1, 60], [2, 40], [3, 20]]) {
            emit({ mechanism: 'GENERATION', variant: 'bees=' + bees, inputs: [], outputs: [material], timing: { ticks }, matching: 'NONE',
                conditions: ['蜂箱內有 ' + bees + ' 隻蜜蜂'], limits: ['蜂箱實體數量條件未經執行驗證'] });
        }
    },
    MaterialHive: ({ object, events, emit }) => {
        const recipes = values(field(object, 'recipes'), 'recipes');
        if (!recipes.length) throw new Unresolved('recipes 為空');
        const bees = events.filter(event => event.object.type === 'Bee')
            .map(event => ({ id: event.id, speed: integer(field(event.object, 'speedMultiplier'), event.id + ' speedMultiplier') }));
        for (const recipe of recipes) {
            const [input] = values(field(recipe, 'input'), 'input');
            const item = stack(input);
            emit({ mechanism: 'CATALYST_GROWTH', inputs: [{ id: item.id, qty: 64, consumed: false }], outputs: [{ id: item.id, qty: 1 }],
                timing: { ticks: 3600, beeAdjusted: { secondsBase: 1800, bees, fullPairSeconds: { 'slimefun:DYNATECH_BEE': 1500, 'slimefun:DYNATECH_ROBOTIC_BEE': 900, 'slimefun:DYNATECH_ADVANCED_ROBOTIC_BEE': 300 } } },
                matching: 'CATALYST_STACK_OF_64', conditions: ['催化物須剛好 64 個', '兩個蜜蜂槽依數量縮短時間'] });
        }
    },
    Orechid: ({ vm, object, emit }) => {
        const ores = entries(vm.staticValue('Orechid', 'oreMap'), 'oreMap');
        if (!ores.length) throw new Unresolved('oreMap 為空');
        for (const [from, set] of ores) {
            const blocks = new Map();
            for (const node of weighted(set, 'oreMap')) {
                const known = blocks.get(node.id);
                if (known) { known.weight += node.weight; known.probability += node.probability; }
                else blocks.set(node.id, { ...node, qty: 1 });
            }
            emit({ mechanism: 'BLOCK_TRANSFORM', inputs: [{ ...stack(from), consumed: true }], outputs: [...blocks.values()],
                timing: { everyDynaTechTicks: 10 }, matching: 'ADJACENT_BLOCK', energyPerTick: energyOf(object),
                conditions: ['相鄰方塊；每次轉換扣一次電力'] });
        }
    },
    MaterialGenerator: ({ object, emit }) => emit({
        mechanism: 'GENERATION', inputs: [],
        outputs: [{ ...stack(field(object, 'material')), qty: integer(field(object, 'speed'), 'speed') }],
        timing: { ticks: 1 }, matching: 'NONE', conditions: ['OUTPUT_HAS_ROOM']
    }),
    GrowingMachine: ({ object, emit }) => {
        for (const [input, outputs] of entries(field(object, 'recipes'), 'recipes')) {
            emit({
                mechanism: 'CATALYST_GROWTH', inputs: [{ ...stack(input), consumed: false }],
                outputs: values(outputs, 'outputs').map(value => stack(value)),
                timing: { ticks: integer(field(object, 'ticksPerOutput'), 'ticksPerOutput') }, matching: 'INPUT_MATERIAL',
                conditions: [], limits: ['輸出不檢查容量']
            });
        }
    },
    ResourceSynthesizer: ({ object, emit }) => {
        const list = values(field(object, 'recipes'), 'recipes');
        const byPair = new Map();
        for (let index = 0; index + 2 < list.length; index += 3) {
            const pair = [stack(list[index]).id, stack(list[index + 1]).id];
            byPair.set([...pair].sort().join('+'), { pair, output: stack(list[index + 2]) });
        }
        for (const { pair, output } of byPair.values()) {
            emit({ mechanism: 'ITEM_CONVERSION', inputs: pair.map(id => ({ id, qty: 1, consumed: true })), outputs: [output],
                timing: { ticks: 1 }, matching: 'UNORDERED_PAIR_LAST_WINS', conditions: ['OUTPUT_HAS_ROOM'] });
        }
    },
    SingularityConstructor: ({ vm, object, emit }) => {
        const speed = integer(field(object, 'speed'), 'speed');
        const recipes = values(vm.staticValue('SingularityConstructor', 'RECIPE_LIST'), 'RECIPE_LIST');
        if (!recipes.length) throw new Unresolved('RECIPE_LIST 為空');
        for (const recipe of recipes) {
            const amount = integer(field(recipe, 'amount'), 'amount');
            emit({ mechanism: 'ACCUMULATION', inputs: [{ id: stack(field(recipe, 'input')).id, qty: amount, consumed: true }],
                outputs: [stack(field(recipe, 'output'))], timing: { ticks: Math.ceil(amount / speed), perTickInput: speed },
                matching: 'INPUT_ID', keyedBy: 'SLIMEFUN_ID_OR_MATERIAL_NAME', conditions: ['OUTPUT_HAS_ROOM'], limits: ['進度跨 tick 保存，需逐 tick 供料'] });
        }
    },
    VoidHarvester: ({ vm, object, emit }) => emit({
        mechanism: 'GENERATION', inputs: [], outputs: [stack(vm.staticValue('Materials', 'VOID_BIT'), 'VOID_BIT')],
        timing: { ticks: Math.ceil(integer(vm.staticValue('VoidHarvester', 'TIME'), 'TIME') / integer(field(object, 'speed'), 'speed')) },
        matching: 'NONE', conditions: ['OUTPUT_HAS_ROOM']
    }),
    Quarry: ({ vm, object, events, emit }) => {
        const speed = integer(field(object, 'speed'), 'speed');
        const chance = integer(field(object, 'chance'), 'chance');
        const pool = values(field(object, 'outputs'), 'outputs').map(value => stack(value).id);
        const counts = pool.reduce((map, id) => map.set(id, (map.get(id) || 0) + 1), new Map());
        const distribution = new Map([['minecraft:cobblestone', 1 - 1 / chance]]);
        for (const [id, count] of counts) distribution.set(id, (distribution.get(id) || 0) + count / pool.length / chance);
        emit({ mechanism: 'RANDOM_GENERATION', inputs: [],
            outputs: [...distribution].map(([id, probability]) => ({ id, qty: speed, probability })),
            timing: { ticks: integer(vm.staticValue('Quarry', 'INTERVAL'), 'INTERVAL') }, matching: 'NONE',
            conditions: ['非地獄世界且設定停用時，地獄材料改出鵝卵石', '振盪器插槽會依其機率覆蓋礦物結果'],
            limits: ['未放置振盪器時的分布'] });
        for (const { object: oscillator, id } of events) {
            if (oscillator.type !== 'Oscillator') continue;
            const rate = integer(field(oscillator, 'chance'), id + ' chance');
            const chosen = 'minecraft:' + id.replace(/^slimefun:QUARRY_OSCILLATOR_/, '').toLowerCase();
            const boosted = new Map([['minecraft:cobblestone', 1 - 1 / chance]]);
            for (const [output, count] of counts) boosted.set(output, (boosted.get(output) || 0) + count / pool.length / chance * (1 - rate));
            boosted.set(chosen, (boosted.get(chosen) || 0) + rate / chance);
            emit({ mechanism: 'RANDOM_GENERATION', variant: id, inputs: [{ id, qty: 1, consumed: false }],
                outputs: [...boosted].map(([output, probability]) => ({ id: output, qty: speed, probability })),
                timing: { ticks: integer(vm.staticValue('Quarry', 'INTERVAL'), 'INTERVAL') }, matching: 'CARD_ID',
                conditions: ['放置 ' + id + '；非地獄世界且設定停用時，地獄材料改出鵝卵石'] });
        }
    },
    GearTransformer: ({ vm, object, emit, hold }) => {
        const keepsSlimefun = need(vm.staticValue('GearTransformer', 'SF'), 'SF');
        const names = name => values(vm.staticValue('GearTransformer', name), name);
        for (const [recipe, types, materials] of [['TOOL_RECIPE', 'TOOL_TYPES', 'TOOL_MATERIALS'], ['ARMOR_RECIPE', 'ARMOR_TYPES', 'ARMOR_MATERIALS']]) {
            const ingredients = names(recipe).map(value => stack(value));
            const tiers = names(materials);
            for (const type of names(types)) {
                const gear = tiers.map(tier => ({ id: 'minecraft:' + (tier + type).toLowerCase(), qty: 1 }));
                ingredients.forEach((ingredient, index) => {
                    const output = { id: 'minecraft:' + (tiers[index] + type).toLowerCase(), qty: 1 };
                    if (ingredient.id === 'minecraft:chain') {
                        hold('MATERIAL_UNAVAILABLE', output.id + ' 的材料 XMaterial.CHAIN 在 26.1.2 沒有同名 Material，MaterialCompat.safe 的實際回傳需執行驗證');
                        return;
                    }
                    emit({ mechanism: 'ITEM_CONVERSION', inputs: [{ id: null, qty: 1, consumed: true, choices: gear }, { ...ingredient, consumed: true }],
                        outputs: [output], timing: null, matching: 'GEAR_TYPE_AND_MATERIAL', energyPerUse: integer(field(object, 'energy'), 'energy'),
                        conditions: ['保留輸入裝備的物品資料', ...(keepsSlimefun === true ? [] : ['設定停用時不接受 Slimefun 物品'])] });
                });
            }
        }
    },
    MobSimulationChamber: ({ object, events, emit }) => {
        const base = integer(field(object, 'energy'), 'energy');
        const interval = integer(field(object, 'interval'), 'interval');
        for (const { object: card, id } of events) {
            if (card.type !== 'MobDataCard') continue;
            const tier = field(card, 'tier');
            emit({ mechanism: 'RANDOM_GENERATION', variant: id, inputs: [{ id, qty: 1, consumed: false }],
                outputs: weighted(field(card, 'drops'), id + ' drops'), timing: { ticks: interval },
                energyPerTick: base + integer(field(tier, 'energy'), 'tier.energy'), matching: 'CARD_ID',
                conditions: ['每次產出累積 ' + integer(field(tier, 'xp'), 'tier.xp') + ' XP'], limits: ['輸出無空間時該次結果遺失'] });
        }
    },
    StoneworksFactory: ({ vm, emit }) => {
        emit({ mechanism: 'GENERATION', inputs: [], outputs: [{ id: 'minecraft:cobblestone', qty: 1 }], timing: { ticks: 4 },
            matching: 'NONE', conditions: ['第一處理槽有空間'] });
        for (const choice of vm.enumValues('Choice')) {
            const inputs = values(field(choice, 'inputs'), 'inputs');
            const outputs = values(field(choice, 'outputs'), 'outputs');
            inputs.forEach((input, index) => emit({ mechanism: 'ITEM_CONVERSION', variant: choice.enumName,
                inputs: [{ ...stack(input), consumed: true }], outputs: [stack(outputs[index])], timing: { ticks: 4 },
                matching: 'SELECTED_MODE_MATERIAL', conditions: ['玩家選擇模式 ' + choice.enumName] }));
        }
    },
    StrainerBase: ({ vm, object, events, emit }) => {
        const time = integer(field(object, 'time'), 'time');
        const outputs = values(vm.staticValue('StrainerBase', 'OUTPUTS'), 'OUTPUTS').map(value => stack(value));
        for (const { object: strainer, id } of events) {
            if (strainer.type !== 'Strainer') continue;
            const speed = integer(need(strainer.constructorArgs?.[2], id + ' speed'), 'speed');
            emit({ mechanism: 'RANDOM_GENERATION', variant: id, inputs: [{ id, qty: 1, consumed: false, wears: true }],
                outputs: outputs.map(output => ({ ...output, probability: 1 / outputs.length })),
                timing: { meanTicks: Math.floor(time / speed) }, matching: 'CARD_ID', conditions: ['含水方塊'],
                limits: ['每 tick 以 1/' + Math.floor(time / speed) + ' 機率觸發', '另有 1/10000 機率額外產出馬鈴薯', '濾網耐久受附魔影響'] });
        }
    },
    InfinityReactor: ({ vm, object, emit }) => emit({
        mechanism: 'FUELED_GENERATION',
        inputs: [{ ...stack(vm.staticValue('Materials', 'INFINITE_INGOT')), qty: 1, consumed: true },
            { ...stack(vm.staticValue('Materials', 'VOID_INGOT')), qty: Math.ceil(integer(vm.staticValue('InfinityReactor', 'INFINITY_INTERVAL'), 'INFINITY_INTERVAL') / integer(vm.staticValue('InfinityReactor', 'VOID_INTERVAL'), 'VOID_INTERVAL')), consumed: true }],
        outputs: [], energyProduced: integer(field(object, 'gen'), 'gen'),
        timing: { ticks: integer(vm.staticValue('InfinityReactor', 'INFINITY_INTERVAL'), 'INFINITY_INTERVAL') }, matching: 'SLOTWISE',
        conditions: ['虛空錠需依週期補充'], limits: ['虛空錠用量以週期推算，未經執行驗證'] }),
    EnergyGenerator: ({ object, emit }) => emit({
        mechanism: 'ENVIRONMENT_ENERGY', inputs: [], outputs: [], energyProduced: integer(field(object, 'generation'), 'generation'),
        timing: { ticks: 1 }, matching: 'NONE', conditions: ['發電型態 ' + need(field(object, 'type').enumName, 'type'), '受世界環境與時間影響']
    })
};

const nonRecipe = {
    AntigravityBubble: '區域飛行效果，不處理物品',
    WeatherController: '天氣控制，不產出物品',
    PotionSprinkler: '藥水效果散布，不產出物品',
    BarbedWire: '實體推擠，不處理物品',
    WirelessCharger: '無線充能，不產出物品',
    WirelessEnergyPoint: '無線電力傳輸',
    WirelessItemInput: '無線物流，不轉換物品',
    WirelessItemOutput: '無線物流，不轉換物品',
    Tesseract: '跨點傳輸，不轉換物品',
    FurnaceController: '外部加熱原版熔爐，不定義配方',
    BandaidManager: '裝備飾帶裝卸，屬物品狀態轉換',
    ChippingGenerator: '以任意可損耗工具耐久作燃料，非固定物品配方',
    CokeOvenController: null,
    AdvancedAnvil: '附魔合併的輸出由兩個輸入的附魔動態決定，無法列舉',
    MobDataInfuser: null,
    InfinityWorkbench: null,
    StorageForge: null,
    MachineBlock: null
};

const environmental = {
    WaterMill: '依水流環境發電',
    WindMill: '依高度與天候發電',
    EggMill: '依周圍實體發電',
    GeoQuarry: '依生物域與世界維度的 GEO 資源隨機抽取',
    EnderEssence: 'GEO 資源，供給量依環境決定'
};

function craftingSemantics(charge, drains) {
    return { matching: 'SLOTWISE', timing: { trigger: 'PLAYER_CLICK' }, conditions: charge === null ? [] : ['需儲存電量 ' + charge],
        ...(charge === null ? {} : { requiredCharge: charge }), ...(drains ? { chargeAfterCraft: 0, limits: ['成功合成後電量清空'] } : {}) };
}

function sinkProcesses(vm, profile, processes, holds) {
    const priority = new Map();
    for (const call of vm.sinkCalls) {
        const object = call.target;
        const machine = object?.spec?.stack?.id;
        try {
            need(machine, '機器 ID');
            if (call.uncertain.length) throw new Unresolved('加工配方登錄條件未確認：' + call.uncertain[0]);
            const output = stack(call.args[0], '輸出');
            const given = call.args.length === 2 && call.args[1]?.k === 'array' ? call.args[1].values : call.args.slice(1);
            const order = priority.get(machine) || 0;
            priority.set(machine, order + 1);
            if (call.sink === 'CraftingBlock.addRecipe') {
                const slots = given.map(value => (value === null ? null : stack(value, '材料')));
                const charge = number(object.fields.get('energy'));
                processes.push({ machine, mechanism: 'PLAYER_CRAFT', slots, inputs: sum(slots.filter(Boolean)), outputs: [output],
                    ...craftingSemantics(charge, object.type === 'MobDataInfuser'), priority: order, source: call.source });
            } else {
                const inputs = sum(given.filter(value => value !== null).map(value => stack(value, '材料')));
                processes.push({ machine, mechanism: 'ITEM_CONVERSION', inputs, outputs: [output], matching: 'UNORDERED_ID_SUM_FIRST_MATCH',
                    priority: order, timing: { ticks: integer(field(object, 'ticksPerOutput'), 'ticksPerOutput') },
                    energyPerTick: energyOf(object), conditions: ['OUTPUT_HAS_ROOM'], keyedBy: 'SLIMEFUN_ID_OR_MATERIAL_NAME',
                    outputPolicy: 'PARTIAL_PUSH_CONSUMES_ALL', limits: ['輸出槽只要收下部分產物就扣整批輸入，其餘產物遺失'], source: call.source });
            }
        } catch (error) {
            if (!(error instanceof Unresolved)) throw error;
            holds.push({ machine: machine || null, code: 'PROCESS_UNRESOLVED', reason: error.message, source: call.source });
        }
    }
}

function sum(list) {
    const totals = new Map();
    for (const { id, qty } of list) {
        if (!id) throw new Unresolved('材料 ID 未確認');
        totals.set(id, (totals.get(id) || 0) + qty);
    }
    return [...totals].map(([id, qty]) => ({ id, qty, consumed: true }));
}

const bareId = value => (value ? (value.slimefunId ? 'slimefun:' + value.slimefunId : value.material) : null);

const slotKey = list => list.map(value => (value === null ? '-' : value.id + '*' + value.qty)).join(',');

function itemRecipeKeys(events) {
    const keys = new Set();
    for (const event of events) {
        if (event.slots?.k !== 'array') continue;
        try {
            const output = event.output ? stack(event.output) : { id: event.stack.id, qty: event.stack.qty };
            keys.add(event.recipeType?.key + '|' + slotKey(event.slots.values.map(value => (value === null ? null : stack(value)))) + '|' + slotKey([output]));
        } catch (error) {
            if (!(error instanceof Unresolved)) throw error;
        }
    }
    return keys;
}

function registryRecipes(vm, profile, events, processes, holds) {
    const itemKeys = itemRecipeKeys(events);
    const consumers = profile.registryExecutors;
    if (!consumers) return;
    vm.initialiseStatics(consumers.holder);
    for (const call of vm.observed) {
        const recipe = call.target;
        const type = recipe.fields.get('TYPE');
        const key = type?.key;
        const executor = consumers.types[key];
        try {
            if (call.uncertain.length) throw new Unresolved('登錄條件未確認：' + call.uncertain[0]);
            const slots = values(field(recipe, 'INPUT'), 'INPUT').map(value => (value === null ? null : stack(value)));
            const inputs = slots.filter(Boolean);
            const outputs = values(field(recipe, 'OUTPUT'), 'OUTPUT').map(value => stack(value));
            if (executor === 'VIA_DEVICE') continue;
            if (executor === undefined) {
                const primary = slotKey(outputs.slice(0, 1));
                if (itemKeys.has(key + '|' + slotKey(slots) + '|' + primary)) continue;
                processes.push({ machine: null, recipeType: key, mechanism: 'RECIPE_TYPE_REGISTRATION', slots, inputs: sum(inputs),
                    outputs: outputs.slice(0, 1), matching: 'RECIPE_TYPE', timing: null,
                    conditions: ['由 ' + key + ' 的核心執行裝置處理'], source: call.source });
                continue;
            }
            if (!executor) {
                holds.push({ machine: null, code: 'RECIPE_WITHOUT_EXECUTOR', reason: key + ' 登錄配方沒有任何執行裝置', inputs, outputs, source: call.source });
                continue;
            }
            processes.push({ machine: executor.machine, mechanism: executor.mechanism, inputs: inputs.map(input => ({ ...input, consumed: true })), outputs,
                timing: executor.timing, matching: executor.matching, conditions: executor.conditions, source: call.source });
        } catch (error) {
            if (!(error instanceof Unresolved)) throw error;
            holds.push({ machine: executor?.machine || null, code: 'PROCESS_UNRESOLVED', reason: error.message, source: call.source });
        }
    }
}

function injectedRecipes(snapshot, profile, processes, holds) {
    const injection = profile.injection;
    if (!injection) return;
    if (!snapshot) {
        holds.push({ machine: null, code: 'INJECTION_NOT_EVALUATED', reason: '缺少執行期註冊快照，無法展開 ' + injection.provider });
        return;
    }
    const records = snapshot.items.filter(item => item.addon === injection.addon && item.state === 'ENABLED');
    const byId = new Map(records.map(item => [item.id, item]));
    const add = (machine, ticks, input, outputs, sourceItem) => processes.push({ machine, mechanism: 'ITEM_CONVERSION',
        inputs: [{ id: input, qty: 1, consumed: true }], outputs: outputs.map(id => ({ id, qty: 1 })), timing: { ticks },
        matching: 'SIMILAR_STACK_FIRST_MATCH', conditions: ['需安裝 ' + injection.provider], inputProvider: injection.provider,
        evidence: ['SOURCE_VERIFIED', 'REGISTRATION_DERIVED'], sourceItem: 'slimefun:' + sourceItem });
    for (const record of records) {
        if (injection.recipeTypes.includes(record.recipeType)) {
            const seed = bareId(record.ingredients?.[4]);
            const fruit = bareId(record.recipeOutput);
            if (!seed || !fruit) { holds.push({ machine: null, code: 'INJECTION_UNRESOLVED', reason: record.id + ' 缺少 recipe[4] 或輸出' }); continue; }
            for (const chamber of injection.chambers) add(chamber.machine, chamber.ticks, seed, [seed, fruit], record.id);
            add(injection.plucker.machine, injection.plucker.ticks, fruit, [seed], record.id);
        }
        if (record.id.includes('_ESSENCE')) {
            const plant = byId.get(record.id.replace('_ESSENCE', '_PLANT'));
            if (plant) for (const chamber of injection.chambers) add(chamber.machine, chamber.ticks, 'slimefun:' + plant.id, ['slimefun:' + plant.id, 'slimefun:' + record.id], record.id);
        }
    }
    holds.push({ machine: injection.fuelMachine, code: 'INJECTION_FUEL_UNRESOLVED', reason: 'CustomFood 食物值不在快照內，料理發電機的跨附屬燃料未展開' });
}

function crossMachineRecipes(profile, events, processes, holds, coreIds) {
    const cross = profile.crossMachines?.MobDataCard;
    if (!cross) return;
    const shared = { deviceProvider: cross.provider, cardProvider: profile.providerId, crossProvider: true, evidence: ['SOURCE_VERIFIED'] };
    const own = new Set(events.map(event => event.id));
    const owner = id => (id.startsWith('minecraft:') ? 'minecraft' : own.has(id) ? profile.providerId : coreIds.has(id) ? 'slimefun5' : cross.provider);
    const owned = list => list.map(input => ({ ...input, provider: owner(input.id) }));
    for (const { object: card, id, slots, uncertain, source } of events) {
        if (card.type !== 'MobDataCard') continue;
        try {
            if (uncertain?.length) throw new Unresolved('登錄條件未確認：' + uncertain[0]);
            const tier = field(card, 'tier');
            const recipe = values(slots, id + ' 配方').map(value => (value === null ? null : stack(value)));
            const needs = '需安裝 ' + cross.provider;
            const semantics = craftingSemantics(cross.requiredCharge, true);
            processes.push({ machine: cross.infuser, mechanism: 'PLAYER_CRAFT', slots: recipe, inputs: owned(sum(recipe.filter(Boolean))),
                outputs: [{ id, qty: 1 }], ...semantics, conditions: [needs, ...semantics.conditions], ...shared, source });
            processes.push({ machine: cross.chamber, mechanism: 'RANDOM_GENERATION', variant: id, inputs: owned([{ id, qty: 1, consumed: false }]),
                outputs: weighted(field(card, 'drops'), id + ' drops'), timing: { ticks: cross.interval },
                energyPerTick: cross.energy + integer(field(tier, 'energy'), 'tier.energy'), matching: 'CARD_ID',
                conditions: [needs, '每次產出累積 ' + integer(field(tier, 'xp'), 'tier.xp') + ' XP'],
                limits: ['輸出無空間時該次結果遺失', '模擬室耗電與週期取自 ' + cross.provider + ' 固定來源與預設設定'], ...shared, source });
        } catch (error) {
            if (!(error instanceof Unresolved)) throw error;
            holds.push({ machine: cross.chamber, code: 'PROCESS_UNRESOLVED', reason: id + '：' + error.message, source });
        }
    }
}

function foreignRegistrations(snapshot, profile, holds) {
    for (const record of snapshot?.items || []) {
        if (record.addon === profile.pluginName || !String(record.recipeType).startsWith(profile.providerId + ':')) continue;
        holds.push({ machine: null, code: 'CROSS_PROVIDER_REGISTRATION',
            reason: record.addon + ' 的 ' + record.id + ' 登錄到 ' + record.recipeType + '，流程由該提供者的候選處理或尚未展開' });
    }
}

function annotateMatchKeys(processes, materials, itemIds) {
    for (const process of processes) {
        if (process.keyedBy !== 'SLIMEFUN_ID_OR_MATERIAL_NAME') continue;
        process.inputs = process.inputs.map(input => {
            if (!input.id) return input;
            const key = input.id.slice(input.id.indexOf(':') + 1).toUpperCase();
            const vanilla = input.id.startsWith('minecraft:');
            const other = vanilla ? 'slimefun:' + key : 'minecraft:' + key.toLowerCase();
            return (vanilla ? itemIds : materials).has(other) ? { ...input, matchKey: key, acceptsAlso: [other] } : { ...input, matchKey: key };
        });
    }
}

const tools = Object.freeze({ Unresolved, need, integer, number, values, entries, stack, field, sum, energyOf, weighted });

function methodLock({ vm, profile, holds, shapes }) {
    const known = new Map();
    return qualified => {
        if (known.has(qualified)) return known.get(qualified);
        const actual = methodHash(vm, qualified);
        const matches = Boolean(actual) && profile.methodLocks?.[qualified] === actual;
        shapes[qualified] = actual;
        known.set(qualified, matches);
        if (!matches) holds.push({ machine: null, code: 'EXECUTOR_SHAPE_CHANGED', reason: qualified + ' 方法雜湊 ' + actual + ' 與鎖定值 ' + (profile.methodLocks?.[qualified] || '未設定') + ' 不符' });
        return matches;
    };
}

function adapterProcesses({ vm, profile, adapter, events, snapshot, processes, holds, delegated, locked, tags, materials }) {
    if (!adapter?.derive) return;
    const attempt = (machine, work) => {
        try { work(); }
        catch (error) {
            if (!(error instanceof Unresolved)) throw error;
            holds.push({ machine, code: 'PROCESS_UNRESOLVED', reason: error.message });
        }
    };
    adapter.derive({ vm, profile, events, snapshot, tools, locked, attempt, tags, materials,
        emit: record => processes.push({ machine: null, conditions: [], ...record }), hold: record => holds.push({ machine: null, ...record }),
        delegate: record => delegated.push({ overrides: [], settings: {}, ...record }) });
}

function extractProcesses({ vm, profile, events = vm.events, snapshot = null, materials = new Set(), itemIds = new Set(), adapter = null, tags = new Map() }) {
    const known = { ...families, ...(adapter?.families || {}) };
    const inert = { ...nonRecipe, ...(adapter?.nonRecipe || {}) };
    const ambient = { ...environmental, ...(adapter?.environmental || {}) };
    const processes = [], holds = [], delegated = [], shapes = {};
    registryRecipes(vm, profile, events, processes, holds);
    injectedRecipes(snapshot, profile, processes, holds);
    sinkProcesses(vm, profile, processes, holds);
    crossMachineRecipes(profile, events, processes, holds, vm.coreItemIds());
    foreignRegistrations(snapshot, profile, holds);
    const locked = methodLock({ vm, profile, holds, shapes });
    adapterProcesses({ vm, profile, adapter, events, snapshot, processes, holds, delegated, locked, tags, materials });
    for (const event of events) {
        const { object, id } = event;
        const cls = object.cls;
        const name = object.type;
        if (ambient[name]) {
            holds.push({ machine: id, code: 'ENVIRONMENT_DEPENDENT', reason: ambient[name], source: event.source });
            continue;
        }
        const chain = vm.chainOf(cls);
        const ancestor = chain.find(owner => owner.layer === 'core');
        const hash = cls.layer === 'core' ? null : shapeHash(vm, cls, adapter);
        if (!hash && !known[name] && ancestor && /\.items\.(electric|geo|autocrafters)\b/.test(ancestor.package)) {
            const overrides = chain.slice(0, chain.indexOf(ancestor)).flatMap(owner => (owner.methods || []).map(method => method.name));
            delegated.push({ machine: id, coreClass: ancestor.name, overrides,
                settings: Object.fromEntries(Object.entries(object.coreSettings || {}).map(([key, value]) => [key, number(value)])) });
            continue;
        }
        if (cls.layer === 'core') continue;
        if (hash) shapes[name] = hash;
        const family = known[name];
        if (!family) {
            if (inert[name]) holds.push({ machine: id, code: 'NOT_A_RECIPE', reason: inert[name], source: event.source });
            else if (hash && !(name in inert)) holds.push({ machine: id, code: 'EXECUTOR_NOT_MODELLED', reason: name + ' 的執行邏輯尚未建模', source: event.source });
            continue;
        }
        const expected = profile.shapeLocks?.[name];
        if (!hash || expected !== hash) {
            holds.push({ machine: id, code: 'EXECUTOR_SHAPE_CHANGED', reason: name + ' 執行方法雜湊 ' + hash + ' 與鎖定值 ' + (expected || '未設定') + ' 不符', source: event.source });
            continue;
        }
        const unlocked = (adapter?.dependencies?.[name] || []).filter(method => !locked(method));
        if (unlocked.length) {
            holds.push({ machine: id, code: 'EXECUTOR_SHAPE_CHANGED', reason: name + ' 相依方法未鎖定：' + unlocked.join('、'), source: event.source });
            continue;
        }
        const emitted = [];
        const emit = record => emitted.push({ machine: id, energyPerTick: energyOf(object), conditions: [], ...record, source: event.source });
        try {
            const hold = (code, reason) => holds.push({ machine: id, code, reason, source: event.source });
            family({ vm, profile, object, id, events, emit, hold, tools });
            processes.push(...emitted);
        } catch (error) {
            if (!(error instanceof Unresolved)) throw error;
            holds.push({ machine: id, code: 'PROCESS_UNRESOLVED', reason: error.message, source: event.source });
        }
    }
    annotateMatchKeys(processes, materials, itemIds);
    return { processes, holds, delegated, shapes };
}

module.exports = { extractProcesses, shapeHash, methodHash, families };
