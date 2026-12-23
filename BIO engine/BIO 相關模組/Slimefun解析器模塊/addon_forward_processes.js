'use strict';

const crypto = require('node:crypto');
const { Dbl, isUnknown } = require('./addon_vm.js');

const EXECUTORS = ['process', 'tick', 'craft', 'getGeneratedOutput'];

const canonical = node => JSON.stringify(node, (key, value) => (key === 'line' ? undefined : value));

function shapeHash(vm, cls) {
    const bodies = [];
    for (const owner of vm.chainOf(cls)) {
        if (owner.layer === 'core') break;
        for (const method of owner.methods || []) {
            if (EXECUTORS.includes(method.name) && method.body) bodies.push([owner.name, method.name, method.params.length, method.body]);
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
    const list = value.entries.map(([item, weight]) => ({ ...stack(item, what), weight: integer(weight, what + ' 權重') }));
    const total = list.reduce((sum, entry) => sum + entry.weight, 0);
    if (!list.length || !(total > 0)) throw new Unresolved(what + ' 為空');
    return list.map(entry => ({ ...entry, probability: entry.weight / total }));
}

const families = {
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
                matching: 'INPUT_ID', conditions: ['OUTPUT_HAS_ROOM'], limits: ['進度跨 tick 保存，需逐 tick 供料'] });
        }
    },
    VoidHarvester: ({ vm, object, emit }) => emit({
        mechanism: 'GENERATION', inputs: [], outputs: [stack(vm.staticValue('Materials', 'VOID_BIT'), 'VOID_BIT')],
        timing: { ticks: Math.ceil(integer(vm.staticValue('VoidHarvester', 'TIME'), 'TIME') / integer(field(object, 'speed'), 'speed')) },
        matching: 'NONE', conditions: ['OUTPUT_HAS_ROOM']
    }),
    Quarry: ({ vm, object, emit }) => {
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
    AdvancedAnvil: '裝備附魔合併，屬物品狀態轉換',
    GearTransformer: '裝備材質轉換，保留物品狀態',
    MobDataInfuser: null,
    InfinityWorkbench: null,
    StorageForge: null,
    MachineBlock: null
};

const environmental = {
    GeoQuarry: '依生物域與世界維度的 GEO 資源隨機抽取',
    EnderEssence: 'GEO 資源，供給量依環境決定'
};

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
                    matching: 'SLOTWISE', priority: order, timing: { trigger: 'PLAYER_CLICK' },
                    conditions: charge === null ? [] : ['需儲存電量 ' + charge], source: call.source });
            } else {
                const inputs = sum(given.filter(value => value !== null).map(value => stack(value, '材料')));
                processes.push({ machine, mechanism: 'ITEM_CONVERSION', inputs, outputs: [output], matching: 'UNORDERED_ID_SUM_FIRST_MATCH',
                    priority: order, timing: { ticks: integer(field(object, 'ticksPerOutput'), 'ticksPerOutput') },
                    energyPerTick: energyOf(object), conditions: ['OUTPUT_HAS_ROOM'], source: call.source });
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

function extractProcesses({ vm, profile, events = vm.events }) {
    const processes = [], holds = [], delegated = [], shapes = {};
    sinkProcesses(vm, profile, processes, holds);
    for (const event of events) {
        const { object, id } = event;
        const cls = object.cls;
        const name = object.type;
        if (environmental[name]) {
            holds.push({ machine: id, code: 'ENVIRONMENT_DEPENDENT', reason: environmental[name], source: event.source });
            continue;
        }
        const chain = vm.chainOf(cls);
        const ancestor = chain.find(owner => owner.layer === 'core');
        const hash = cls.layer === 'core' ? null : shapeHash(vm, cls);
        if (!hash && !families[name] && ancestor && /\.items\.(electric|geo)\b/.test(ancestor.package)) {
            const overrides = chain.slice(0, chain.indexOf(ancestor)).flatMap(owner => (owner.methods || []).map(method => method.name));
            delegated.push({ machine: id, coreClass: ancestor.name, overrides,
                settings: Object.fromEntries(Object.entries(object.coreSettings || {}).map(([key, value]) => [key, number(value)])) });
            continue;
        }
        if (cls.layer === 'core') continue;
        if (hash) shapes[name] = hash;
        const family = families[name];
        if (!family) {
            if (nonRecipe[name]) holds.push({ machine: id, code: 'NOT_A_RECIPE', reason: nonRecipe[name], source: event.source });
            else if (hash && !(name in nonRecipe)) holds.push({ machine: id, code: 'EXECUTOR_NOT_MODELLED', reason: name + ' 的執行邏輯尚未建模', source: event.source });
            continue;
        }
        const expected = profile.shapeLocks?.[name];
        if (!hash || expected !== hash) {
            holds.push({ machine: id, code: 'EXECUTOR_SHAPE_CHANGED', reason: name + ' 執行方法雜湊 ' + hash + ' 與鎖定值 ' + (expected || '未設定') + ' 不符', source: event.source });
            continue;
        }
        const emitted = [];
        const emit = record => emitted.push({ machine: id, energyPerTick: energyOf(object), conditions: [], ...record, source: event.source });
        try {
            family({ vm, object, events, emit });
            processes.push(...emitted);
        } catch (error) {
            if (!(error instanceof Unresolved)) throw error;
            holds.push({ machine: id, code: 'PROCESS_UNRESOLVED', reason: error.message, source: event.source });
        }
    }
    return { processes, holds, delegated, shapes };
}

module.exports = { extractProcesses, shapeHash, families };
