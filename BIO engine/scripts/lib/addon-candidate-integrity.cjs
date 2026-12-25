'use strict';

const path = require('node:path');

const modules = path.join(__dirname, '..', '..', 'BIO 相關模組', 'Slimefun解析器模塊');
const { externalTypes, hash } = require(path.join(modules, 'addon_forward_normalize.js'));
const { expectationHead, registrationsSha256 } = require(path.join(modules, 'addon_forward_evidence.js'));
const { CONSTRUCTION_SCHEMA, DERIVED_SCHEMA, SOURCES } = require(path.join(modules, 'addon_core_routes.js'));

const LEVEL = 'CANDIDATE_INTEGRITY';
const PINNED = Object.freeze(['items', 'processes', 'holds', 'delegated', 'constructions', 'coreDerived']);
const PARITY = /^JAR_SOURCE_PARITY_/;

const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);
const typeProvider = key => { const namespace = key.split(':')[0]; return ['slimefun', 'minecraft'].includes(namespace) ? 'slimefun5' : namespace; };
const candidateSha256 = candidate => hash(Object.fromEntries(PINNED.map(key => [key, candidate[key]])));
const stacks = slots => slots.filter(Boolean).map(({ id, qty }) => ({ id, qty }));

function merged(slots) {
    const list = [];
    for (const { id, qty } of slots.filter(Boolean)) {
        const existing = list.find(entry => entry.id === id);
        if (existing) existing.qty += qty;
        else list.push({ kind: 'item', id, qty });
    }
    return list;
}

function checkRecipe({ item, recipe, registration, profile, matched, fail }) {
    const external = externalTypes[registration.recipeType] || profile.externalTypes?.[registration.recipeType];
    const slots = external ? [] : registration.slots.map(slot => slot && { kind: 'item', id: slot.id, qty: slot.qty });
    const expect = (code, actual, wanted) => { if (!same(actual ?? null, wanted ?? null)) fail(code, item.id, JSON.stringify(actual ?? null).slice(0, 160) + ' 應為 ' + JSON.stringify(wanted ?? null).slice(0, 160)); };
    expect('RECIPE_TYPE', recipe.sourceTypeKey, registration.recipeType);
    expect('RECIPE_TYPE_PROVIDER', recipe.sourceTypeProvider, typeProvider(registration.recipeType));
    expect('RECIPE_PROVIDER', recipe.recipeProvider, profile.providerId);
    expect('RECIPE_KIND', [recipe.recipeKind, recipe.status], external ? ['external', 'SPECIAL'] : ['registration', 'REVIEW']);
    expect('SLOT_LAYOUT', recipe.slots, slots);
    expect('INGREDIENTS', recipe.ingredients, merged(slots));
    expect('OUTPUT', { id: recipe.product?.id ?? item.id, qty: recipe.output }, registration.output);
    if (recipe.product) expect('OUTPUT', recipe.product.qty, registration.output.qty);
    expect('SOURCE_IDENTITY', [recipe.source?.repository, recipe.source?.commit], [profile.repository, profile.commit]);
    expect('REGISTRATION_EVIDENCE', recipe.evidence.includes('REGISTRATION_VERIFIED'), matched.has(item.id));
    expect('RECIPE_ID', recipe.recipeId, 'recipe-' + hash({ provider: profile.providerId, itemId: item.id, sourceTypeKey: recipe.sourceTypeKey, machineId: recipe.machineId,
        output: recipe.output, ingredients: recipe.ingredients, slots: recipe.slots, ...(recipe.product ? { product: recipe.product.id } : {}) }).slice(0, 24));
    const { proof, ...content } = recipe;
    expect('RECIPE_FINGERPRINT', proof?.fingerprint, hash({ ...content, evidence: content.evidence.filter(level => !PARITY.test(level)) }));
}

function checkConstructions({ candidate, registrations, fail }) {
    const { schema, entries, holds } = candidate.constructions;
    if (schema !== CONSTRUCTION_SCHEMA) fail('CONSTRUCTION_SCHEMA', null, String(schema));
    const wanted = new Map(registrations.filter(entry => entry.recipeType === 'slimefun:multiblock').map(entry => [entry.id, entry]));
    for (const id of wanted.keys()) if (entries.filter(entry => entry.itemId === id).length + holds.filter(entry => entry.itemId === id).length !== 1) fail('CONSTRUCTION_COVERAGE', id, '多方塊註冊應恰有一筆建造資訊或 HOLD');
    for (const entry of entries) {
        const registration = wanted.get(entry.itemId);
        if (!registration) { fail('CONSTRUCTION_IDENTITY', entry.itemId, '沒有對應的多方塊註冊'); continue; }
        const cells = registration.slots.flatMap((slot, index) => (slot ? [[index, slot.id === 'minecraft:flint_and_steel' ? 'minecraft:fire' : slot.id, 1]] : []));
        if (!same(entry.cells.map(cell => [cell.index, cell.block, cell.count]), cells)) fail('CONSTRUCTION_CELLS', entry.itemId, '方塊或格位與註冊內容不同');
    }
}

function checkRoutes({ candidate, recipes, fail }) {
    const { schema, coreCommit, routes, holds } = candidate.coreDerived;
    if (schema !== DERIVED_SCHEMA) fail('ROUTE_SCHEMA', null, String(schema));
    if (coreCommit !== candidate.inputs.sources.find(entry => entry.layer === 'core')?.commit) fail('ROUTE_SOURCE', null, '核心版本不符');
    const seen = new Set(), locked = holds.some(hold => hold.code === 'CORE_METHOD_CHANGED' && hold.group === 'dispatch');
    for (const route of routes) {
        if (seen.has(route.routeId)) fail('ROUTE_DUPLICATE', route.routeId, '重複的衍生路線');
        seen.add(route.routeId);
        if (route.recipeProvider !== candidate.addon) fail('ROUTE_PROVIDER', route.routeId, route.recipeProvider);
        if (route.evidence.some(level => level !== 'SOURCE_VERIFIED') || route.registration !== 'NOT_VERIFIED' || route.execution !== 'NOT_VERIFIED') fail('ROUTE_EVIDENCE', route.routeId, '衍生路線只能標示來源證據');
        for (const origin of route.derivedFrom) {
            const found = recipes.get(origin.recipeId);
            if (!found || found.item.id !== origin.itemId || SOURCES[found.recipe.sourceTypeKey]?.machine !== origin.sourceMachine) { fail('ROUTE_ORIGIN', route.routeId, '來源配方不存在或類型不符'); continue; }
            const inputs = stacks(found.recipe.slots), outputs = [{ id: found.recipe.product?.id ?? found.item.id, qty: found.recipe.output }];
            const [from, to] = route.direction === 'REVERSE' ? [outputs, inputs] : [inputs, outputs];
            if (!same(stacks(route.inputs), from) || !same(stacks(route.outputs), to)) fail('ROUTE_CONTENT', route.routeId, '材料或產物與來源配方不同');
        }
    }
    for (const [recipeId, { item, recipe }] of recipes) {
        if (locked || !Object.hasOwn(SOURCES, recipe.sourceTypeKey)) continue;
        if (!routes.some(route => route.derivedFrom.some(origin => origin.recipeId === recipeId)) && !holds.some(hold => hold.recipeId === recipeId)) fail('ROUTE_COVERAGE', item.id, '核心會轉發的配方沒有路線也沒有 HOLD');
    }
}

function checkCandidate({ candidate, expected, profile }) {
    const failures = [];
    const fail = (code, id, detail) => failures.push({ code, id, detail });
    const { registrations, ...head } = expected;
    if (candidate.schema !== 'OB-SF Addon Forward Candidate 1' || candidate.addon !== profile.providerId) fail('CANDIDATE_IDENTITY', null, candidate.schema + ' / ' + candidate.addon);
    if (!same(head, JSON.parse(JSON.stringify(expectationHead(profile))))) fail('EXPECTED_HEAD', null, '預期表的身分欄位與設定檔不同');
    if (!profile.expectedSha256 || registrationsSha256(registrations) !== profile.expectedSha256) fail('EXPECTED_PIN', null, '預期表內容與設定檔鎖定值不同');
    if (!profile.candidateSha256 || candidateSha256(candidate) !== profile.candidateSha256) fail('CANDIDATE_PIN', null, '候選內容與設定檔鎖定值不同');

    const items = new Map(candidate.items.map(item => [item.id, item])), known = new Set(registrations.map(entry => entry.id));
    if (items.size !== candidate.items.length || known.size !== registrations.length) fail('DUPLICATE_ITEM', null, '物品 ID 重複');
    for (const id of items.keys()) if (!known.has(id)) fail('UNEXPECTED_ITEM', id, '預期表沒有這個物品');
    const matched = new Set(candidate.reconciliation.filter(entry => entry.status === 'MATCH').map(entry => entry.id));
    const recipes = new Map();
    for (const registration of registrations) {
        const item = items.get(registration.id);
        if (!item) { fail('MISSING_ITEM', registration.id, '候選沒有這個物品'); continue; }
        if (item.provider !== profile.providerId) fail('ITEM_PROVIDER', item.id, String(item.provider));
        const wanted = registration.unresolved || item.acquisition.includes('UNRESOLVED') ? 0 : 1;
        if (item.recipes.length !== wanted) fail('RECIPE_COUNT', item.id, item.recipes.length + ' 筆，應為 ' + wanted);
        if (registration.unresolved) continue;
        for (const recipe of item.recipes) {
            checkRecipe({ item, recipe, registration, profile, matched, fail });
            recipes.set(recipe.recipeId, { item, recipe });
        }
    }
    checkConstructions({ candidate, registrations: registrations.filter(entry => !entry.unresolved), fail });
    checkRoutes({ candidate, recipes, fail });
    return { level: LEVEL, failures, recipes: recipes.size, unresolved: candidate.items.filter(item => !item.recipes.length).map(item => item.id),
        doesNotProve: ['來源可信（需固定來源重播）', '實機註冊（需外部指紋與匯出包）', '加工執行'] };
}

module.exports = { checkCandidate, candidateSha256, LEVEL, PINNED };
