'use strict';
const { createHash } = require('node:crypto');

const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

const externalTypes = Object.freeze({
    'slimefun:null': 'EXTERNAL', 'slimefun:mob_drop': 'EXTERNAL', 'slimefun:barter_drop': 'EXTERNAL',
    'slimefun:geo_miner': 'GEO_MINING', 'slimefun:multiblock': 'MULTIBLOCK_STRUCTURE',
    'infinityexpansion:void_harvester': 'MACHINE_HARVEST',
    'dynatech:block_drop': 'WORLD_DROP', 'dynatech:scooping': 'TOOL_COLLECTION'
});

const slotValue = value => (value && (value.k === 'item' || value.k === 'stack') ? { id: value.id, qty: value.qty, ...(value.meta ? { meta: true } : {}) }
    : value === null ? null : { unknown: value?.reason || value?.tainted || '無法確認的材料' });

const layerProvider = (type, profile) => {
    if (type.layer === 'core') return 'slimefun5';
    const namespace = type.key?.split(':')[0];
    return namespace === 'slimefun' ? 'slimefun5' : namespace || profile.providerId;
};

function typeInfo(type, profile) {
    if (!type) return null;
    if (type.k === 'recipetype') return { key: type.key, constant: type.constant, machineId: type.machineId, provider: layerProvider(type, profile) };
    if (type.k === 'obj') {
        const args = type.recipeTypeArgs || [];
        const key = args.find(value => value?.k === 'nskey');
        const icon = args.find(value => value?.k === 'stack' || value?.k === 'item');
        return { key: key ? key.ns + ':' + key.key : null, constant: type.constantName || null,
            machineId: icon?.id?.startsWith('slimefun:') ? icon.id : null, provider: layerProvider({ key: key ? key.ns + ':' + key.key : null }, profile), class: type.type };
    }
    return { unknown: type.reason || 'RecipeType 未確認' };
}

const environmentKeys = Object.freeze(['schemaVersion', 'sf5Commit', 'jarSha256', 'minecraftVersion', 'paperBuild', 'phase']);

function bindSnapshot(snapshot, environment) {
    if (!snapshot) return { bound: false, failures: ['未提供快照'] };
    if (!environment) return { bound: false, failures: ['設定檔未鎖定快照環境'] };
    const incomplete = environmentKeys.filter(key => environment[key] === undefined || environment[key] === null || environment[key] === '');
    if (incomplete.length) return { bound: false, failures: incomplete.map(key => '設定檔未鎖定必要環境欄位 ' + key) };
    const failures = Object.entries(environment).filter(([key, value]) => snapshot[key] !== value)
        .map(([key, value]) => key + ' 應為 ' + value + '，快照為 ' + (snapshot[key] ?? '缺少'));
    return { bound: !failures.length, failures };
}

function indexSnapshot(snapshot) {
    if (!snapshot) return null;
    const records = new Map();
    for (const item of snapshot.items) {
        const id = 'slimefun:' + item.id;
        records.set(id, records.has(id) ? { ...item, duplicate: true } : item);
    }
    return records;
}
const snapshotStack = value => (value ? { id: value.slimefunId ? 'slimefun:' + value.slimefunId : value.material, qty: value.amount } : null);

function reconcile(entry, record, registrant) {
    if (!record) return { status: 'NOT_IN_SNAPSHOT', differences: [] };
    if (record.duplicate) return { status: 'DUPLICATE_RECORD', differences: [] };
    if (record.addon !== registrant) return { status: 'WRONG_PROVIDER', differences: [] };
    if (record.state !== 'ENABLED') return { status: 'NOT_ENABLED', differences: [] };
    const differences = [];
    if (entry.type?.key !== record.recipeType) differences.push({ field: 'recipeType', source: entry.type?.key ?? null, registry: record.recipeType });
    const expected = (record.ingredients || []).map(snapshotStack);
    const actual = entry.slots || [];
    for (let index = 0; index < Math.max(expected.length, actual.length); index++) {
        const left = actual[index] ?? null, right = expected[index] ?? null;
        if (left?.id !== right?.id || left?.qty !== right?.qty)
            differences.push({ field: 'slot', index, source: left, registry: right });
    }
    const output = snapshotStack(record.recipeOutput);
    if (!output || entry.output.id !== output.id || entry.output.qty !== output.qty)
        differences.push({ field: 'output', source: entry.output, registry: output });
    return { status: differences.length ? 'MISMATCH' : 'MATCH', differences };
}

function assemble({ events, profile, source, coreIds, foreignIds = new Map(), names = new Map(), snapshot = null, snapshotBound = false, diagnostics = [] }) {
    const records = indexSnapshot(snapshot);
    const items = new Map();
    const report = (status, code, message, detail = {}) => diagnostics.push({ status, code, message, ...detail });
    const itemFor = id => {
        if (!items.has(id)) {
            const actualId = id.slice(id.indexOf(':') + 1);
            const locale = profile.locales.find(value => names.get(value)?.has(actualId));
            items.set(id, { id, actualId, name: locale ? names.get(locale).get(actualId) : null, nameLocale: locale || null,
                provider: null, acquisition: [], recipes: [], warnings: [] });
        }
        return items.get(id);
    };

    const groups = new Map();
    for (const event of events) groups.set(event.id, [...(groups.get(event.id) || []), event]);
    const confirmed = new Map();
    for (const [id, group] of groups) {
        const [event] = group;
        const owner = coreIds.has(id) ? 'slimefun5' : foreignIds.get(id);
        if (owner) { report('ERROR', 'PROVIDER_ID_COLLISION', 'Addon 物品 ID 與 ' + owner + ' 相同', { itemId: id, provider: owner }); continue; }
        const item = itemFor(id);
        item.provider = profile.providerId;
        item.registration = { type: event.object.type, source: event.source };
        if (group.length > 1) { item.acquisition.push('UNRESOLVED'); report('ERROR', 'DUPLICATE_ID', '重複註冊物品', { itemId: id }); }
        else if (event.uncertain.length) {
            item.acquisition.push('CONDITIONAL');
            report('REVIEW', 'CONDITIONAL_REGISTRATION', '註冊條件未確認：' + [...new Set(event.uncertain)].join('；'), { itemId: id });
        } else confirmed.set(id, event);
    }

    const origin = id => (id.startsWith('minecraft:') ? 'minecraft' : coreIds.has(id) ? 'slimefun5'
        : confirmed.has(id) ? profile.providerId : foreignIds.get(id) || null);
    const references = new Map();
    const reconciliation = [], registrations = [];
    for (const [id, event] of confirmed) {
        const item = items.get(id);
        const type = typeInfo(event.recipeType, profile);
        const slots = event.slots?.k === 'array' ? event.slots.values.map(slotValue) : null;
        const output = slotValue(event.output ?? { ...event.stack, k: 'item' });
        const entry = { type, slots, output };
        const resolved = !event.object.tainted && Boolean(type?.key) && slots !== null && !slots.some(value => value?.unknown || value?.id === 'random') && !output.unknown;
        registrations.push(resolved ? { id, recipeType: type.key, slots: slots.map(value => value && { id: value.id, qty: value.qty }), output: { id: output.id, qty: output.qty } }
            : { id, unresolved: event.object.tainted || type?.unknown || slots?.find(value => value?.unknown)?.unknown || output.unknown || '註冊內容未確認' });
        if (records) reconciliation.push({ id, ...(snapshotBound ? reconcile(entry, records.get(id), source.pluginName) : { status: 'UNBOUND', differences: [] }) });
        const fail = (code, message) => {
            item.acquisition.push('UNRESOLVED');
            report('UNSUPPORTED', code, message, { itemId: id, source: event.source });
        };
        if (!type || type.unknown || !type.key) { fail('RECIPE_TYPE_UNRESOLVED', type?.unknown || 'RecipeType 未確認'); continue; }
        if (event.object.tainted) { fail('REGISTRATION_UNRESOLVED', event.object.tainted); continue; }
        if (event.constructionUncertain?.length) report('REVIEW', 'CONSTRUCTOR_BRANCH_UNRESOLVED', [...new Set(event.constructionUncertain)].join('；'), { itemId: id });
        const external = externalTypes[type.key] || profile.externalTypes?.[type.key];
        const bad = external ? null : (slots || [{ unknown: '配方不是陣列' }]).find(value => value && value.unknown);
        if (bad) { fail('INGREDIENT_UNRESOLVED', bad.unknown); continue; }
        if (!external) {
            const missing = slots.find(value => value && !origin(value.id));
            if (missing) { fail('INGREDIENT_UNRESOLVED', '材料沒有已確認的來源：' + missing.id); continue; }
        }
        if (output.unknown || !Number.isInteger(output.qty) || output.qty < 1) { fail('OUTPUT_UNRESOLVED', output.unknown || '產量未確認'); continue; }
        const ingredients = [];
        for (const slot of external ? [] : slots.filter(Boolean)) {
            const existing = ingredients.find(value => value.id === slot.id);
            if (existing) existing.qty += slot.qty;
            else ingredients.push({ kind: 'item', id: slot.id, qty: slot.qty });
        }
        if (!external && !ingredients.length) { fail('EMPTY_RECIPE', '非外部取得的配方沒有材料'); continue; }
        const slotRefs = external || !slots ? [] : slots.map(value => (value ? { kind: 'item', id: value.id, qty: value.qty } : null));
        const sourceType = type.constant || type.key.split(':')[1].toUpperCase();
        const match = reconciliation.at(-1)?.id === id ? reconciliation.at(-1).status : null;
        const recipe = { sourceType, sourceTypeKey: type.key, sourceTypeProvider: type.provider,
            recipeProvider: profile.providerId, section: null,
            machineId: external ? null : type.machineId, recipeKind: external ? 'external' : 'registration', layout: 'unknown',
            output: output.qty, ingredients, slots: slotRefs, status: external ? 'SPECIAL' : 'REVIEW',
            evidence: ['SOURCE_VERIFIED', ...(match === 'MATCH' ? ['REGISTRATION_VERIFIED'] : [])],
            warnings: [external ? '取得方式不可視為消耗材料；需人工解析取得語意' : '配方格位語意未經實機加工驗證'],
            source: { repository: source.repository, commit: source.commit, ...event.source } };
        if (output.id !== id) {
            recipe.product = { id: output.id, qty: output.qty, provider: origin(output.id) };
            if (!recipe.product.provider) { fail('OUTPUT_UNRESOLVED', '產物沒有已確認的來源：' + output.id); continue; }
            references.set(output.id, recipe.product.provider);
        }
        if (match === 'MISMATCH') recipe.warnings.push('靜態解析與實機註冊快照不一致');
        if (slotRefs.some(value => value?.id === 'random')) fail('OUTPUT_UNRESOLVED', '材料含隨機堆疊');
        recipe.recipeId = 'recipe-' + hash({ provider: profile.providerId, itemId: id, sourceTypeKey: type.key,
            machineId: recipe.machineId, output: recipe.output, ingredients, slots: slotRefs, ...(recipe.product ? { product: recipe.product.id } : {}) }).slice(0, 24);
        recipe.proof = { level: 'STATIC_SOURCE', fingerprint: hash(recipe) };
        item.recipes.push(recipe);
        item.acquisition.push(external || 'STATIC_RECIPE');
        for (const slot of ingredients) references.set(slot.id, origin(slot.id));
    }
    for (const item of items.values()) {
        item.acquisition = [...new Set(item.acquisition)].sort();
        if (!item.name) item.warnings.push('缺少可確認的顯示名稱');
    }
    if (records) {
        const addonName = source.pluginName;
        for (const [id, record] of records) if (record.addon === addonName && !groups.has(id)) {
            reconciliation.push({ id, status: 'MISSING_FROM_SOURCE', differences: [] });
            report('UNSUPPORTED', 'REGISTRY_ITEM_NOT_PARSED', '實機註冊物品未被靜態解析', { itemId: id });
        }
    }
    for (const id of groups.keys()) if (items.has(id) && !confirmed.has(id)) registrations.push({ id, unresolved: '註冊條件未確認或重複註冊' });
    const sorted = [...items.values()].sort((a, b) => (a.id < b.id ? -1 : 1));
    return { items: sorted, diagnostics, registrations: registrations.sort((a, b) => (a.id < b.id ? -1 : 1)), reconciliation: reconciliation.sort((a, b) => (a.id < b.id ? -1 : 1)),
        references: [...references].sort(([a], [b]) => (a < b ? -1 : 1)).map(([id, provider]) => ({ id, provider })) };
}

module.exports = { assemble, indexSnapshot, snapshotStack, bindSnapshot, environmentKeys, reconcile, typeInfo, externalTypes, slotValue, hash };
