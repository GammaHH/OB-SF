'use strict';

const { createHash } = require('node:crypto');
const { slotValue } = require('./addon_forward_normalize.js');

const CONSTRUCTION_SCHEMA = 'OB-SF Addon Construction 1';
const DERIVED_SCHEMA = 'OB-SF Addon Core Derived 1';
const CORE = 'io.github.thebusybiscuit.slimefun5.';
const ITEMS = CORE + 'implementation.items.';
const MULTIBLOCK_TAGS = Object.freeze(['logs', 'wooden_trapdoors', 'wooden_slabs', 'wooden_fences', 'fire']);
const HORIZONTAL = Object.freeze(['NORTH', 'EAST', 'SOUTH', 'WEST']);
const TRIGGERS = Object.freeze({ SELF: 4, UP: 7, DOWN: 1 });
const STRUCTURE_WRITES = new Set(['setType', 'setBlockData', 'breakNaturally', 'spawnEntity']);
const HALF_SECONDS = 2;

const coreLocks = Object.freeze({
    structure: Object.freeze({
        [CORE + 'core.multiblocks.MultiBlock.<clinit>']: '42d3a24ce63c06ff',
        [CORE + 'core.multiblocks.MultiBlock.isSymmetric']: '506d20d8055047b9',
        [CORE + 'core.multiblocks.MultiBlock.matches']: '3cbfc36e12278c4a',
        [CORE + 'core.multiblocks.MultiBlock.matchesColumn']: '7386c55abcfec22d',
        [CORE + 'core.multiblocks.MultiBlock.materialsMatch']: '3ac7e9e16b4c6532',
        [CORE + 'core.multiblocks.MultiBlockMachine.convertItemStacksToMaterial']: '5624d957a3effdb4',
        [CORE + 'core.multiblocks.MultiBlockMachine.convertItemStacksToCustomBlockIds']: '9a36c2d36b7d4343',
        [CORE + 'implementation.listeners.MultiBlockListener.onRightClick']: '0d6c59f8bee8ca05'
    }),
    dispatch: Object.freeze({
        [CORE + 'implementation.setup.PostSetup.loadOreGrinderRecipes']: '001345824511f34d',
        [CORE + 'implementation.setup.PostSetup.loadSmelteryRecipes']: '3f89f15f30972550',
        [CORE + 'implementation.setup.PostSetup.addSmelteryRecipe']: 'd1b527c6bc94fa4c',
        [CORE + 'implementation.setup.PostSetup.isDust']: '4ec941770c59f2f6',
        [CORE + 'implementation.setup.PostSetup.registerMachineRecipe']: 'e24b9d4571451d1b',
        [CORE + 'api.items.SlimefunItem.load']: '37294fc4e0341b2e',
        [CORE + 'api.recipes.RecipeType.register']: '9ff6e0e23eb32e4f',
        [CORE + 'core.multiblocks.MultiBlockMachine.addRecipe']: 'e790db01a3d7a8aa',
        [CORE + 'core.multiblocks.MultiBlockMachine.load']: '7d22801aa3a51cad',
        'me.mrCookieSlime.Slimefun.Objects.SlimefunItem.abstractItems.MachineRecipe.<init>': 'ffdc72feb90cfb49',
        'me.mrCookieSlime.Slimefun.Objects.SlimefunItem.abstractItems.AContainer.registerRecipe(MachineRecipe)': 'f4052260439d048e',
        'me.mrCookieSlime.Slimefun.Objects.SlimefunItem.abstractItems.AContainer.registerRecipe(int,ItemStack[],ItemStack[])': 'a2d7c4bd9cf80ce2',
        'me.mrCookieSlime.Slimefun.Objects.SlimefunItem.abstractItems.AContainer.findNextRecipe': '3e07d5de0fde6618'
    }),
    autoCrafter: Object.freeze({
        [ITEMS + 'autocrafters.SlimefunAutoCrafter.updateRecipe']: '58cfe3dd3ce472a1',
        [ITEMS + 'autocrafters.SlimefunItemRecipe.getInputs']: '4635d7459af43f28',
        [ITEMS + 'autocrafters.AbstractAutoCrafter.matchesAny']: '5cd1096164f1face',
        [ITEMS + 'autocrafters.AbstractAutoCrafter.craft']: '8fe458fb941f71a2'
    }),
    redstone: Object.freeze({
        [CORE + 'implementation.listeners.MultiBlockRedstoneListener.onDispense']: '73ac029109ff8e34',
        [CORE + 'implementation.listeners.MultiBlockRedstoneListener.findMachine']: 'b5a8fbbf92cba341',
        [CORE + 'core.multiblocks.MultiBlockMachine.autoCraft']: '36b02b0500185058',
        [CORE + 'core.multiblocks.MultiBlockMachine.dispenserContainsAll']: 'd6c902b16f2b5ed5'
    })
});

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const nodes = function* (value) {
    if (!value || typeof value !== 'object') return;
    if (!Array.isArray(value)) yield value;
    for (const child of Object.values(value)) yield* nodes(child);
};
const methodOf = (vm, cls, name) => vm.chainOf(cls).flatMap(owner => (owner.methods || []).filter(method => method.name === name && method.body).map(method => ({ owner, method })))[0] || null;
const returned = found => (found?.method.body.length === 1 && found.method.body[0].k === 'return' ? found.method.body[0].v : null);

function lockGroups(vm, methodHash, locks) {
    const failures = [], open = {};
    for (const [group, entries] of Object.entries(locks)) {
        open[group] = true;
        for (const [name, expected] of Object.entries(entries)) {
            const actual = methodHash(vm, name);
            if (actual === expected) continue;
            open[group] = false;
            failures.push({ code: 'CORE_METHOD_CHANGED', group, reason: name.split('.').slice(-2).join('.') + ' 方法雜湊 ' + actual + ' 與鎖定值 ' + expected + ' 不符' });
        }
    }
    return { open, failures };
}

function extractConstructions({ vm, profile, events, open, blockTags, methodHash }) {
    const entries = [], holds = [];
    let tags = null;
    for (const event of events) {
        const { id, object, source } = event;
        const custom = profile.customStructures?.[id];
        if (custom) holds.push({ itemId: id, code: 'CUSTOM_STRUCTURE_NOT_MODELLED', reason: custom, source });
        if (!vm.chainOf(object.cls).some(cls => cls.layer === 'core' && cls.name === 'MultiBlockMachine')) continue;
        const hold = (code, reason) => holds.push({ itemId: id, code, reason, source });
        if (!open) { hold('CORE_METHOD_CHANGED', '核心結構比對方法與鎖定值不符'); continue; }
        if (event.uncertain.length || object.tainted) { hold('REGISTRATION_UNCERTAIN', '註冊條件未確認'); continue; }
        const trigger = object.multiblockArgs?.at(-1);
        if (trigger?.k !== 'enum' || trigger.type !== 'BlockFace' || !Object.hasOwn(TRIGGERS, trigger.name)) { hold('TRIGGER_UNRESOLVED', '觸發方塊方向未確認'); continue; }
        const slots = event.slots?.k === 'array' ? event.slots.values.map(slotValue) : [];
        if (slots.length !== 9 || slots.some(slot => slot && (slot.unknown || !slot.id)) || !slots.some(Boolean)) { hold('STRUCTURE_UNRESOLVED', '九格結構未完整確認'); continue; }
        if (slots.some(slot => slot?.id.startsWith('slimefun:'))) { hold('CUSTOM_BLOCK_UNRESOLVED', '結構含 Slimefun 方塊，現有比對只核對材質'); continue; }
        const interaction = methodOf(vm, object.cls, 'onInteract');
        const writes = [...new Set([...nodes(interaction?.method.body)].filter(node => node.k === 'call' && STRUCTURE_WRITES.has(node.n)).map(node => node.n))].sort();
        const declared = profile.structureEffects?.[id];
        if (writes.length && !declared) { hold('STRUCTURE_EFFECT_NOT_MODELLED', '互動方法會改變世界方塊或生成實體：' + writes.join('、')); continue; }
        if (declared) {
            const actual = methodHash(vm, declared.method);
            if (actual !== declared.sha) { hold('STRUCTURE_EFFECT_CHANGED', declared.method + ' 方法雜湊 ' + actual + ' 與鎖定值不符'); continue; }
        }
        const material = slot => (slot?.id === 'minecraft:flint_and_steel' ? 'minecraft:fire' : slot?.id ?? null);
        const same = (left, right) => material(slots[left]) === material(slots[right]);
        const symmetric = same(0, 2) && same(3, 5) && same(6, 8);
        tags ??= blockTags();
        const cells = slots.flatMap((slot, index) => {
            if (!slot) return [];
            const block = material(slot), tag = MULTIBLOCK_TAGS.find(name => tags.get('block/' + name)?.includes(block.slice(10)));
            return [{ index, row: ['TOP', 'MIDDLE', 'BOTTOM'][Math.floor(index / 3)], side: 1 - index % 3, y: 1 - Math.floor(index / 3), block, count: 1, ...(tag ? { acceptsTag: 'minecraft:' + tag } : {}) }];
        });
        entries.push({ itemId: id, provider: profile.providerId, role: declared ? declared.role : 'EQUIPMENT_CONSTRUCTION',
            layout: { plane: 'VERTICAL_3X3', height: 3, width: 3, depth: 1, origin: 'CENTRE_CELL_4', sideAxis: 'side=1 為 facing 方向，side=-1 為其反方向' },
            cells, orientation: { facings: [...HORIZONTAL], symmetric },
            trigger: { face: trigger.name, cell: TRIGGERS[trigger.name], action: 'RIGHT_CLICK_MAIN_HAND' },
            consumption: declared ? declared.consumption : 'NOT_CONSUMED_BY_CRAFTING', ...(declared?.effect ? { effect: declared.effect } : {}),
            limits: ['留空格不檢查方塊', '結構比對只看方塊材質，不檢查朝向、樓梯上下或容器內容', ...(declared?.limits || [])],
            evidence: ['SOURCE_VERIFIED'], execution: 'NOT_VERIFIED',
            source: { repository: profile.repository, commit: profile.commit, ...source } });
    }
    return { entries, holds };
}

function machineCatalogue(vm, events) {
    const setup = vm.classOf(CORE + 'implementation.setup.SlimefunItemSetup');
    const found = [];
    for (const call of nodes((setup?.methods || []).map(method => method.body))) {
        if (call.k !== 'call' || call.n !== 'register') continue;
        const settings = {};
        let node = call.o;
        while (node?.k === 'call') { if (node.args.length === 1 && node.args[0]?.k === 'lit') settings[node.n] = node.args[0].v; node = node.o; }
        if (node?.k !== 'new') continue;
        const cls = vm.classOf(node.type, setup), name = node.args.find(arg => arg?.k === 'select' && arg.o?.n === 'SlimefunItems')?.n;
        const id = name && vm.staticValue('SlimefunItems', name)?.id;
        if (cls && id) found.push({ id, cls, provider: 'slimefun5', settings, source: { file: setup.file, line: node.line } });
    }
    for (const { id, object, uncertain, source } of events) if (!uncertain.length) found.push({ id, cls: object.cls, provider: 'addon', settings: object.coreSettings || {}, source });
    return found;
}

function targetsOf(vm, catalogue, identifier) {
    return catalogue.filter(({ cls }) => vm.chainOf(cls).some(owner => owner.name === 'AContainer') && returned(methodOf(vm, cls, 'getMachineIdentifier'))?.v === identifier)
        .map(({ id, cls, provider, settings, source }) => ({ id, provider, speed: settings.setProcessingSpeed, energyPerTick: settings.setEnergyConsumption,
            inputSlots: returned(methodOf(vm, cls, 'getInputSlots'))?.init?.length, source }))
        .sort((left, right) => (left.id < right.id ? -1 : 1));
}

function defaultInputs(vm, name) {
    const cls = vm.classOf(ITEMS + 'multiblocks.' + name);
    const values = [];
    for (const method of (cls?.methods || []).filter(entry => ['registerDefaultRecipes', 'postRegister'].includes(entry.name))) {
        for (const node of nodes(method.body)) {
            if (node.k !== 'call' || !['recipes', 'displayRecipes'].includes(node.o?.n)) continue;
            if (node.n === 'add') values.push(node.args[0]);
            if (node.n === 'addAll') values.push(...(node.args[0]?.args || []));
        }
    }
    const inputs = values.filter((value, index) => index % 2 === 0).map(value => {
        const named = [...nodes(value)].find(node => node.k === 'select' && ['Material', 'XMaterial', 'SlimefunItems'].includes(node.o?.n));
        return !named ? null : named.o.n === 'SlimefunItems' ? vm.staticValue('SlimefunItems', named.n)?.id ?? null : 'minecraft:' + named.n.toLowerCase();
    });
    return inputs.length && values.length % 2 === 0 && inputs.every(Boolean) ? new Set(inputs) : null;
}

const SOURCES = Object.freeze({
    'slimefun:grind_stone': Object.freeze({ kind: 'GRINDER', machine: 'slimefun:GRIND_STONE' }),
    'slimefun:ore_crusher': Object.freeze({ kind: 'GRINDER', machine: 'slimefun:ORE_CRUSHER' }),
    'slimefun:smeltery': Object.freeze({ kind: 'SMELTERY', machine: 'slimefun:SMELTERY' })
});
const IDENTIFIERS = Object.freeze(['ELECTRIC_ORE_GRINDER', 'ELECTRIC_SMELTERY', 'ELECTRIC_INGOT_FACTORY', 'ELECTRIC_INGOT_PULVERIZER']);
const CORE_MACHINES = Object.freeze({
    ELECTRIC_ORE_GRINDER: [{ id: 'slimefun:ELECTRIC_ORE_GRINDER', speed: 1, energyPerTick: 6, inputSlots: 2 }, { id: 'slimefun:ELECTRIC_ORE_GRINDER_2', speed: 4, energyPerTick: 15, inputSlots: 2 }, { id: 'slimefun:ELECTRIC_ORE_GRINDER_3', speed: 10, energyPerTick: 45, inputSlots: 2 }],
    ELECTRIC_SMELTERY: [{ id: 'slimefun:ELECTRIC_SMELTERY', speed: 1, energyPerTick: 10, inputSlots: 6 }, { id: 'slimefun:ELECTRIC_SMELTERY_2', speed: 3, energyPerTick: 20, inputSlots: 6 }]
});
const routeTicks = (seconds, speed) => Math.trunc(seconds * HALF_SECONDS / speed);
const inputKey = list => list.map(entry => entry.id).sort().join('+');

function registeredInputs(snapshot) {
    const found = new Map();
    for (const item of snapshot?.items || []) {
        const source = SOURCES[item.recipeType];
        if (!source || item.state !== 'ENABLED' || !item.ingredients?.[0]) continue;
        const list = (source.kind === 'GRINDER' ? item.ingredients.slice(0, 1) : item.ingredients.filter(Boolean)).map(value => ({ id: value.slimefunId ? 'slimefun:' + value.slimefunId : value.material }));
        const key = source.kind + '|' + inputKey(list);
        found.set(key, [...(found.get(key) || []), 'slimefun:' + item.id]);
    }
    return found;
}

function routePlans({ provider, item, recipe }) {
    const { kind, machine } = SOURCES[recipe.sourceTypeKey];
    const inputs = (kind === 'GRINDER' ? recipe.slots.slice(0, 1) : recipe.slots.filter(Boolean)).map(({ id, qty }) => ({ id, qty }));
    const output = { id: recipe.product?.id ?? item.id, qty: recipe.output };
    const dust = kind === 'SMELTERY' && inputs.length === 1 && /^slimefun:.*_DUST$/.test(inputs[0].id);
    const plans = kind === 'GRINDER' ? [['ELECTRIC_ORE_GRINDER', 4, inputs, [output], 'FORWARD']]
        : dust ? [['ELECTRIC_INGOT_FACTORY', 8, inputs, [output], 'FORWARD'], ['ELECTRIC_INGOT_PULVERIZER', 3, [output], inputs, 'REVERSE'], ['MAKESHIFT_SMELTERY', null, inputs, [output], 'FORWARD']]
            : [['ELECTRIC_SMELTERY', 12, inputs, [output], 'FORWARD']];
    return plans.map(([identifier, seconds, given, made, direction]) => ({
        routeId: 'core-route-' + digest({ provider, identifier, inputs: given, outputs: made }).slice(0, 24), machineIdentifier: identifier, direction, recipeProvider: provider,
        derivedFrom: [{ itemId: item.id, recipeId: recipe.recipeId, recipeType: recipe.sourceTypeKey, sourceMachine: machine, registrationEvidence: [...recipe.evidence] }],
        inputs: given.map(entry => ({ ...entry, consumed: true })), outputs: made, baseSeconds: seconds,
        matching: seconds === null ? 'MULTIBLOCK_SMELTERY' : 'SIMILAR_STACK_FIRST_MATCH',
        conditions: ['來源物品、來源設備 ' + machine + ' 與目標機器皆啟用', ...(kind === 'SMELTERY' && seconds !== null ? ['配方依材料數由多到少比對'] : [])],
        limits: ['其他附屬以程式直接加入的同材料配方未比對', ...(identifier === 'ELECTRIC_ORE_GRINDER' ? ['options.legacy-ore-grinder 為 true（核心預設）時依載入順序比對，否則先比輸入數量'] : [])],
        evidence: ['SOURCE_VERIFIED'], registration: 'NOT_VERIFIED', execution: 'NOT_VERIFIED', source: recipe.source }));
}

function deriveRoutes({ vm, profile, events, items, processes, snapshot, catalogue }) {
    const routes = new Map(), holds = [];
    const targets = Object.fromEntries(IDENTIFIERS.map(name => [name, targetsOf(vm, catalogue, name)]));
    const defaults = { GRINDER: ['GrindStone', 'OreCrusher'].map(name => defaultInputs(vm, name)), SMELTERY: [defaultInputs(vm, 'Smeltery')] };
    const registered = registeredInputs(snapshot);
    const candidates = items.flatMap(item => item.recipes.filter(recipe => Object.hasOwn(SOURCES, recipe.sourceTypeKey)).map(recipe => ({ item, recipe })));
    for (const event of events) if (Object.hasOwn(SOURCES, event.recipeType?.key ?? '') && !candidates.some(({ item }) => item.id === event.id))
        holds.push({ itemId: event.id, code: 'SOURCE_RECIPE_UNRESOLVED', reason: '來源配方未確認，不推導衍生路線', source: event.source });
    for (const process of processes) if (process.mechanism === 'RECIPE_TYPE_REGISTRATION' && Object.hasOwn(SOURCES, process.recipeType))
        holds.push({ itemId: process.outputs[0]?.id ?? null, code: 'NON_ITEM_REGISTRATION', reason: process.recipeType + ' 配方不是物品註冊，轉發條件未確認', source: process.source });
    const own = new Map();
    for (const { item, recipe } of candidates) {
        const { kind } = SOURCES[recipe.sourceTypeKey];
        const key = kind + '|' + inputKey((kind === 'GRINDER' ? recipe.slots.slice(0, 1) : recipe.slots).filter(Boolean));
        own.set(key, [...(own.get(key) || []), item.id]);
    }
    for (const { item, recipe } of candidates) {
        const { kind } = SOURCES[recipe.sourceTypeKey];
        const hold = (code, reason) => holds.push({ itemId: item.id, recipeId: recipe.recipeId, code, reason, source: recipe.source });
        if (!recipe.slots[0]) { hold('FIRST_SLOT_EMPTY', '核心只轉發第一格有材料的配方'); continue; }
        const inputs = (kind === 'GRINDER' ? recipe.slots.slice(0, 1) : recipe.slots.filter(Boolean)).map(({ id, qty }) => ({ id, qty }));
        if (kind === 'GRINDER' && recipe.slots.slice(1).some(Boolean)) { hold('EXTRA_INPUTS_DROPPED', '核心只取第一格，其餘材料不會轉發'); continue; }
        if (new Set(inputs.map(entry => entry.id)).size !== inputs.length) { hold('DUPLICATE_INPUT_UNMATCHABLE', '相同材料占用多格，電動機器的比對無法同時滿足'); continue; }
        if (defaults[kind].some(list => !list)) { hold('CORE_DEFAULTS_UNRESOLVED', '核心內建配方清單未完整確認'); continue; }
        const key = kind + '|' + inputKey(inputs);
        const rivals = [...new Set([...(own.get(key) || []), ...(registered.get(key) || [])])].filter(id => id !== item.id);
        if (rivals.length || (inputs.length === 1 && defaults[kind].some(list => list.has(inputs[0].id)))) { hold('INPUT_CONFLICT', '相同材料另有配方，實際先後取決於載入順序：' + (rivals.join('、') || '核心內建清單')); continue; }
        for (const plan of routePlans({ provider: profile.providerId, item, recipe })) {
            const { machineIdentifier: identifier, baseSeconds: seconds, inputs: given } = plan;
            const machines = seconds === null ? [{ id: 'slimefun:MAKESHIFT_SMELTERY', provider: 'slimefun5' }]
                : targets[identifier].map(({ source, ...target }) => ({ ...target, provider: target.provider === 'addon' ? profile.providerId : target.provider, ticks: routeTicks(seconds, target.speed) }));
            if (!machines.length || (seconds !== null && machines.some(target => !Number.isInteger(target.speed) || !Number.isInteger(target.energyPerTick) || !Number.isInteger(target.inputSlots)))) { hold('TARGET_MACHINE_UNRESOLVED', identifier + ' 的機器設定未確認'); continue; }
            if (seconds !== null && machines.some(target => given.length > target.inputSlots)) { hold('INPUT_SLOTS_EXCEEDED', identifier + ' 的輸入格不足以同時放入所有材料'); continue; }
            if (routes.has(plan.routeId)) { routes.get(plan.routeId).derivedFrom.push(...plan.derivedFrom); continue; }
            const { routeId, machineIdentifier, direction, recipeProvider, derivedFrom, inputs: listed, outputs, ...rest } = plan;
            routes.set(routeId, { routeId, machineIdentifier, direction, recipeProvider, derivedFrom, inputs: listed, outputs, machines, ...rest });
        }
    }
    return { routes: [...routes.values()], holds };
}

function providedMachines({ vm, profile, catalogue }) {
    return IDENTIFIERS.flatMap(machineIdentifier => targetsOf(vm, catalogue, machineIdentifier).filter(target => target.provider === 'addon')
        .map(({ source, ...target }) => ({ machineIdentifier, ...target, provider: profile.providerId, evidence: ['SOURCE_VERIFIED'], source })));
}

function autoCrafterRules({ vm, profile, items, catalogue }) {
    const rules = [];
    for (const { id, cls, provider, settings, source } of catalogue) {
        const chain = vm.chainOf(cls), at = chain.findIndex(owner => owner.name === 'SlimefunAutoCrafter');
        if (at < 1) continue;
        const call = chain[at - 1].constructors?.[0]?.body?.[0]?.v, target = call?.n === 'super' ? call.args.at(-1) : null;
        const type = target?.k === 'select' ? vm.staticValue(target.o.n, target.n) : null;
        const rule = { rule: 'AUTO_CRAFTER', machine: id, machineProvider: provider === 'addon' ? profile.providerId : provider, targetRecipeType: type?.key ?? null,
            energyPerCraft: settings.setEnergyConsumption ?? null, applicableRecipeIds: [], excluded: [],
            conditions: ['玩家手持該物品設定配方，且可使用該物品', '相鄰容器有材料與至少一個空格', '以格為單位各扣 1 個，不要求容器內的排列'],
            limits: ['只適用配方類型完全相同的物品註冊；未逐筆複製配方'], evidence: ['SOURCE_VERIFIED'], execution: 'NOT_VERIFIED', source };
        if (!rule.targetRecipeType) rule.excluded.push({ recipeId: null, reason: '目標配方類型未確認' });
        else for (const recipe of items.flatMap(item => item.recipes)) {
            if (recipe.sourceTypeKey !== rule.targetRecipeType) continue;
            if (recipe.slots.length < 9) rule.excluded.push({ recipeId: recipe.recipeId, reason: '配方不足九格，核心讀取時會越界' });
            else if (recipe.slots.some(slot => slot && slot.qty !== 1)) rule.excluded.push({ recipeId: recipe.recipeId, reason: '單格數量大於 1，核心每格只扣 1' });
            else rule.applicableRecipeIds.push(recipe.recipeId);
        }
        rules.push(rule);
    }
    return rules;
}

function redstoneRule({ vm, constructions, events }) {
    const machines = [], excluded = [];
    for (const entry of constructions) {
        const cls = events.find(event => event.id === entry.itemId).object.cls;
        if (!entry.cells.some(cell => cell.block === 'minecraft:dispenser')) excluded.push({ itemId: entry.itemId, reason: '結構沒有發射器' });
        else if (methodOf(vm, cls, 'autoCraft')?.owner.name !== 'MultiBlockMachine') excluded.push({ itemId: entry.itemId, reason: '覆寫了自動合成方法' });
        else machines.push(entry.itemId);
    }
    return { rule: 'REDSTONE_MULTIBLOCK', machines, excluded,
        conditions: ['發射器收到紅石訊號', '該多方塊已有擁有者，且擁有者已解鎖產物研究（auto-craft.bypass-research 可略過）'],
        limits: ['只檢查材料總量，不檢查格位', '不返還容器副產物，產物放入輸出箱或由發射器朝向拋出', '每次訊號合成一次'], evidence: ['SOURCE_VERIFIED'], execution: 'NOT_VERIFIED' };
}

function extractCoreRoutes({ vm, profile, items, processes, snapshot, blockTags, methodHash, locks = coreLocks }) {
    const { open, failures } = lockGroups(vm, methodHash, locks);
    const { events } = vm;
    const constructions = extractConstructions({ vm, profile, events, open: open.structure, blockTags, methodHash });
    const catalogue = machineCatalogue(vm, events);
    const derived = open.dispatch ? deriveRoutes({ vm, profile, events, items, processes, snapshot, catalogue }) : { routes: [], holds: [] };
    const generalRules = [...(open.autoCrafter ? autoCrafterRules({ vm, profile, items, catalogue }) : []),
        ...(open.redstone && constructions.entries.length ? [redstoneRule({ vm, constructions: constructions.entries, events })] : [])];
    return { constructions: { schema: CONSTRUCTION_SCHEMA, entries: constructions.entries, holds: constructions.holds },
        coreDerived: { schema: DERIVED_SCHEMA, coreCommit: profile.core.commit, machineScope: 'CORE_AND_PROVIDER', providedMachines: open.dispatch ? providedMachines({ vm, profile, catalogue }) : [], routes: derived.routes, holds: [...failures, ...derived.holds], generalRules } };
}

module.exports = { extractCoreRoutes, coreLocks, lockGroups, routePlans, routeTicks, CORE_MACHINES, IDENTIFIERS, SOURCES, MULTIBLOCK_TAGS, CONSTRUCTION_SCHEMA, DERIVED_SCHEMA };
