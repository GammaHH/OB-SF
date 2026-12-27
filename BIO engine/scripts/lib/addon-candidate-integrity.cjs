'use strict';

const path = require('node:path');
const { isDeepStrictEqual } = require('node:util');

const modules = path.join(__dirname, '..', '..', 'BIO 相關模組', 'Slimefun解析器模塊');
const { externalTypes, hash } = require(path.join(modules, 'addon_forward_normalize.js'));
const { expectationHead, registrationsSha256 } = require(path.join(modules, 'addon_forward_evidence.js'));
const { CONSTRUCTION_SCHEMA, DERIVED_SCHEMA, CORE_MACHINES, IDENTIFIERS, SOURCES, routePlans, routeTicks } = require(path.join(modules, 'addon_core_routes.js'));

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

function checkConstructions({ candidate, registrations, profile, fail }) {
    const { schema, entries, holds } = candidate.constructions;
    if (schema !== CONSTRUCTION_SCHEMA) fail('CONSTRUCTION_SCHEMA', null, String(schema));
    const wanted = new Map(registrations.filter(entry => entry.recipeType === 'slimefun:multiblock').map(entry => [entry.id, entry]));
    for (const id of wanted.keys()) if (entries.filter(entry => entry.itemId === id).length + holds.filter(entry => entry.itemId === id).length !== 1) fail('CONSTRUCTION_COVERAGE', id, '多方塊註冊應恰有一筆建造資訊或 HOLD');
    for (const hold of holds) if (hold.code !== 'CUSTOM_STRUCTURE_NOT_MODELLED' || !Object.hasOwn(profile.customStructures || {}, hold.itemId)) fail('CONSTRUCTION_HOLD', hold.itemId, String(hold.code) + ' 沒有設定檔宣告');
    for (const entry of entries) {
        const registration = wanted.get(entry.itemId);
        if (!registration) { fail('CONSTRUCTION_IDENTITY', entry.itemId, '沒有對應的多方塊註冊'); continue; }
        const cells = registration.slots.flatMap((slot, index) => (slot ? [[index, slot.id === 'minecraft:flint_and_steel' ? 'minecraft:fire' : slot.id, 1]] : []));
        if (!same(entry.cells.map(cell => [cell.index, cell.block, cell.count]), cells)) fail('CONSTRUCTION_CELLS', entry.itemId, '方塊或格位與註冊內容不同');
    }
}

const routeHoldReasons = {
    FIRST_SLOT_EMPTY: slots => !slots[0],
    EXTRA_INPUTS_DROPPED: (slots, kind) => kind === 'GRINDER' && slots.slice(1).some(Boolean),
    DUPLICATE_INPUT_UNMATCHABLE: slots => { const ids = slots.filter(Boolean).map(slot => slot.id); return new Set(ids).size !== ids.length; }
};

function qualifiedRouteHold({ hold, recipes, profile }) {
    if (typeof hold.code !== 'string' || !hold.code || typeof hold.itemId !== 'string') return false;
    const found = recipes.get(hold.recipeId);
    if (hold.recipeId !== undefined && found?.item.id !== hold.itemId) return false;
    if (Object.hasOwn(profile.routeHolds || {}, hold.itemId) && profile.routeHolds[hold.itemId] === hold.code) return true;
    return Boolean(found) && Object.hasOwn(routeHoldReasons, hold.code) && routeHoldReasons[hold.code](found.recipe.slots, SOURCES[found.recipe.sourceTypeKey]?.kind);
}

function checkRoutes({ candidate, recipes, profile, fail }) {
    const { schema, coreCommit, routes, holds, machineScope, providedMachines } = candidate.coreDerived;
    if (schema !== DERIVED_SCHEMA) fail('ROUTE_SCHEMA', null, String(schema));
    if (coreCommit !== profile.core.commit) fail('ROUTE_SOURCE', null, '核心版本與設定檔不同');
    if (machineScope !== 'CORE_AND_PROVIDER') fail('ROUTE_SCOPE', null, String(machineScope));
    for (const machine of providedMachines) if (!IDENTIFIERS.includes(machine.machineIdentifier) || machine.provider !== candidate.addon || !candidate.items.some(item => item.id === machine.id)
        || !same(machine.evidence, ['SOURCE_VERIFIED']) || [machine.speed, machine.energyPerTick, machine.inputSlots].some(value => !Number.isInteger(value) || value < 1)) fail('PROVIDED_MACHINE', machine.id, '宣告的核心類機器無效');
    if (!isDeepStrictEqual(providedMachines.map(({ evidence, provider, ...machine }) => machine), profile.providedMachines || [])) fail('PROVIDED_MACHINE', null, '與設定檔宣告的核心類機器不同');
    if (new Set(providedMachines.map(machine => machine.id)).size !== providedMachines.length) fail('PROVIDED_MACHINE', null, '重複宣告同一台機器');
    const qualified = holds.filter(hold => qualifiedRouteHold({ hold, recipes, profile }));
    for (const hold of holds) if (!qualified.includes(hold)) fail('ROUTE_HOLD', hold.itemId ?? hold.group ?? null, String(hold.code) + ' 無法由預期表推得，也沒有設定檔宣告');

    const wanted = new Map();
    for (const { item, recipe } of recipes.values()) if (Object.hasOwn(SOURCES, recipe.sourceTypeKey)) for (const plan of routePlans({ provider: profile.providerId, item, recipe })) {
        if (wanted.has(plan.routeId)) wanted.get(plan.routeId).derivedFrom.push(...plan.derivedFrom);
        else wanted.set(plan.routeId, plan);
    }
    const seen = new Set();
    for (const { machines, ...route } of routes) {
        if (seen.has(route.routeId)) fail('ROUTE_DUPLICATE', route.routeId, '重複的衍生路線');
        seen.add(route.routeId);
        if (!isDeepStrictEqual(route, wanted.get(route.routeId))) fail('ROUTE_CONTENT', route.routeId, '與由預期表重新推導的路線不同');
        const core = machines.filter(machine => machine.provider === 'slimefun5'), own = machines.filter(machine => machine.provider !== 'slimefun5');
        const declared = providedMachines.filter(machine => machine.machineIdentifier === route.machineIdentifier)
            .map(({ id, provider, speed, energyPerTick, inputSlots }) => ({ id, provider, speed, energyPerTick, inputSlots, ticks: routeTicks(route.baseSeconds, speed) }));
        if (!core.length || !same(own, declared) || new Set(machines.map(machine => machine.id)).size !== machines.length
            || (route.baseSeconds !== null && core.some(machine => machine.ticks !== routeTicks(route.baseSeconds, machine.speed)))) fail('ROUTE_MACHINES', route.routeId, '機器缺漏、重複，或與宣告不同');
        if (!isDeepStrictEqual(core.map(({ ticks, provider, ...machine }) => machine), CORE_MACHINES[route.machineIdentifier])) fail('ROUTE_MACHINES', route.routeId, '核心機器與鎖定清單不同');
    }
    for (const [routeId, plan] of wanted) for (const { itemId, recipeId } of plan.derivedFrom)
        if (!seen.has(routeId) && !qualified.some(hold => hold.recipeId === recipeId)) fail('ROUTE_COVERAGE', itemId, '核心會轉發的配方沒有路線也沒有合格的 HOLD：' + plan.machineIdentifier);
}

function checkSources({ candidate, profile, fail }) {
    const wanted = [{ layer: 'addon', name: 'addon', commit: profile.commit }, ...profile.libraries.map(({ name, layer = 'library', commit }) => ({ layer, name, commit })), { layer: 'core', name: 'core', commit: profile.core.commit }];
    const sources = candidate.inputs?.sources || [];
    if (!isDeepStrictEqual(sources.map(({ astSha256, ...entry }) => entry), wanted)) fail('SOURCE_LAYERS', null, '來源層、名稱或 commit 與設定檔不同');
    if (sources.some(entry => !/^[0-9a-f]{64}$/.test(entry.astSha256))) fail('SOURCE_LAYERS', null, '來源指紋格式無效');
    if (!isDeepStrictEqual(candidate.inputs?.jar, profile.jar)) fail('SOURCE_JAR', null, 'JAR 身分與設定檔不同');
}

function checkCandidate({ candidate, expected, profile }) {
    const failures = [];
    const fail = (code, id, detail) => failures.push({ code, id, detail });
    const { registrations, ...head } = expected;
    if (candidate.schema !== 'OB-SF Addon Forward Candidate 1' || candidate.addon !== profile.providerId) fail('CANDIDATE_IDENTITY', null, candidate.schema + ' / ' + candidate.addon);
    if (!same(head, JSON.parse(JSON.stringify(expectationHead(profile))))) fail('EXPECTED_HEAD', null, '預期表的身分欄位與設定檔不同');
    if (!profile.expectedSha256 || registrationsSha256(registrations) !== profile.expectedSha256) fail('EXPECTED_PIN', null, '預期表內容與設定檔鎖定值不同');
    if (!profile.candidateSha256 || candidateSha256(candidate) !== profile.candidateSha256) fail('CANDIDATE_PIN', null, '候選內容與設定檔鎖定值不同');

    checkSources({ candidate, profile, fail });

    const items = new Map(candidate.items.map(item => [item.id, item])), known = new Set(registrations.map(entry => entry.id));
    if (items.size !== candidate.items.length || known.size !== registrations.length) fail('DUPLICATE_ITEM', null, '物品 ID 重複');
    for (const id of items.keys()) if (!known.has(id)) fail('UNEXPECTED_ITEM', id, '預期表沒有這個物品');
    const matched = new Set(candidate.reconciliation.filter(entry => entry.status === 'MATCH').map(entry => entry.id));
    const recipes = new Map();
    for (const registration of registrations) {
        const item = items.get(registration.id);
        if (!item) { fail('MISSING_ITEM', registration.id, '候選沒有這個物品'); continue; }
        if (item.provider !== profile.providerId) fail('ITEM_PROVIDER', item.id, String(item.provider));
        const wanted = registration.unresolved ? 0 : 1;
        if (item.acquisition.includes('UNRESOLVED') !== Boolean(registration.unresolved)) fail('UNRESOLVED_STATE', item.id, '未解析狀態與預期表不同');
        if (item.recipes.length !== wanted) fail('RECIPE_COUNT', item.id, item.recipes.length + ' 筆，應為 ' + wanted);
        if (registration.unresolved) continue;
        for (const recipe of item.recipes) {
            checkRecipe({ item, recipe, registration, profile, matched, fail });
            recipes.set(recipe.recipeId, { item, recipe });
        }
    }
    checkConstructions({ candidate, registrations: registrations.filter(entry => !entry.unresolved), profile, fail });
    checkRoutes({ candidate, recipes, profile, fail });
    return { level: LEVEL, failures, recipes: recipes.size, unresolved: candidate.items.filter(item => !item.recipes.length).map(item => item.id),
        doesNotProve: ['來源可信（需固定來源重播）', '實機註冊（需外部指紋與匯出包）', '加工執行', '加工流程、流程 HOLD 與共用規則的內容，以及原始碼指紋（只以雜湊鎖定）'] };
}

module.exports = { checkCandidate, qualifiedRouteHold, candidateSha256, LEVEL, PINNED };
