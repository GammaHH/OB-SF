const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const bio = path.join(__dirname, '../../BIO engine');
const output = path.join(bio, 'Addon Forward');
const modules = path.join(bio, 'BIO 相關模組/Slimefun解析器模塊');
const { checkCandidate, qualifiedRouteHold, candidateSha256 } = require(path.join(bio, 'scripts/lib/addon-candidate-integrity.cjs'));
const { registrationsSha256 } = require(path.join(modules, 'addon_forward_evidence.js'));
const { profiles } = require(path.join(modules, 'addon_forward_adapters.js')).loadAdapters();

const read = name => JSON.parse(fs.readFileSync(path.join(output, name), 'utf8'));
const addons = fs.readdirSync(output).filter(name => name.endsWith('.candidates.json')).map(name => name.slice(0, -'.candidates.json'.length)).sort();
const codes = (addon, change, { repin = false } = {}) => {
    const candidate = read(addon + '.candidates.json'), expected = read(addon + '.expected.json');
    change(candidate, expected);
    const profile = repin ? { ...profiles[addon], candidateSha256: candidateSha256(candidate) } : profiles[addon];
    return [...new Set(checkCandidate({ candidate, expected, profile }).failures.map(entry => entry.code))];
};
const crafted = candidate => candidate.items.flatMap(item => item.recipes).find(recipe => recipe.slots.length === 9 && recipe.slots[0] && recipe.slots.some(slot => slot?.id !== recipe.slots[0].id));

test('every profile has a candidate and every candidate has a profile', () => {
    assert.ok(addons.length >= 3);
    assert.deepEqual(addons, Object.keys(profiles).sort());
});

for (const addon of addons) test(addon + ': the committed candidate restates every registration', () => {
    const result = checkCandidate({ candidate: read(addon + '.candidates.json'), expected: read(addon + '.expected.json'), profile: profiles[addon] });
    assert.deepEqual(result.failures, []);
    assert.equal(result.recipes + result.unresolved.length, read(addon + '.expected.json').registrations.length);
    assert.equal(result.level, 'CANDIDATE_INTEGRITY');
    assert.equal(result.doesNotProve.length, 4);
});

const mutations = {
    'an ingredient and its quantity': ['SLOT_LAYOUT', candidate => { const recipe = crafted(candidate); recipe.slots[0] = { kind: 'item', id: 'minecraft:dirt', qty: 7 }; }],
    'a quantity only': ['SLOT_LAYOUT', candidate => { crafted(candidate).slots[0].qty += 1; }],
    'the order of two slots': ['SLOT_LAYOUT', candidate => { const { slots } = crafted(candidate), other = slots.findIndex(slot => slot?.id !== slots[0].id); [slots[0], slots[other]] = [slots[other], slots[0]]; }],
    'the merged ingredients': ['INGREDIENTS', candidate => { crafted(candidate).ingredients[0].qty += 1; }],
    'the output quantity': ['OUTPUT', candidate => { crafted(candidate).output += 1; }],
    'the output item': ['OUTPUT', candidate => { crafted(candidate).product = { id: 'minecraft:dirt', qty: 1, provider: 'minecraft' }; }],
    'the recipe type': ['RECIPE_TYPE', candidate => { crafted(candidate).sourceTypeKey = 'slimefun:magic_workbench'; }],
    'the recipe type provider': ['RECIPE_TYPE_PROVIDER', candidate => { crafted(candidate).sourceTypeProvider = 'other'; }],
    'the recipe provider': ['RECIPE_PROVIDER', candidate => { crafted(candidate).recipeProvider = 'slimefun5'; }],
    'the item provider': ['ITEM_PROVIDER', candidate => { candidate.items[0].provider = 'slimefun5'; }],
    'the machine of a recipe': ['RECIPE_ID', candidate => { crafted(candidate).machineId = 'slimefun:OTHER'; }],
    'a missing recipe': ['RECIPE_COUNT', candidate => { candidate.items.find(item => item.recipes.length).recipes = []; }],
    'a recipe hidden behind a self-declared unresolved state': ['RECIPE_COUNT', candidate => { Object.assign(candidate.items.find(item => item.recipes.length), { recipes: [], acquisition: ['UNRESOLVED'] }); }],
    'an unresolved label next to a recipe': ['UNRESOLVED_STATE', candidate => { candidate.items.find(item => item.recipes.length).acquisition.push('UNRESOLVED'); }],
    'a missing item': ['MISSING_ITEM', candidate => { candidate.items.pop(); }],
    'an invented item': ['UNEXPECTED_ITEM', candidate => { candidate.items.push({ ...candidate.items[0], id: 'slimefun:INVENTED' }); }],
    'a self-declared match': ['REGISTRATION_EVIDENCE', candidate => { candidate.reconciliation.find(entry => entry.status === 'MATCH').status = 'MISMATCH'; }]
};
for (const [name, [code, change]] of Object.entries(mutations)) test('changing ' + name + ' is caught in every addon, even with the content pin renewed', () => {
    for (const addon of addons) {
        assert.ok(codes(addon, change, { repin: true }).includes(code), addon);
        if (code !== 'REGISTRATION_EVIDENCE') assert.ok(codes(addon, change).includes('CANDIDATE_PIN'), addon);
    }
});

test('changing the candidate and the expectation together still breaks both pins', () => {
    for (const addon of addons) {
        const found = codes(addon, (candidate, expected) => {
            const recipe = crafted(candidate), item = candidate.items.find(entry => entry.recipes.includes(recipe));
            recipe.slots[0] = { kind: 'item', id: 'minecraft:dirt', qty: 7 };
            const registration = expected.registrations.find(entry => entry.id === item.id);
            registration.slots[0] = { id: 'minecraft:dirt', qty: 7 };
            assert.notEqual(registrationsSha256(expected.registrations), profiles[addon].expectedSha256);
        });
        assert.ok(found.includes('EXPECTED_PIN') && found.includes('CANDIDATE_PIN') && !found.includes('SLOT_LAYOUT'), addon);
    }
});

test('processes, holds, constructions and derived routes are pinned as well', () => {
    for (const addon of addons) {
        assert.deepEqual(codes(addon, candidate => { candidate.processes[0].outputs[0] ? candidate.processes[0].outputs[0].qty = 99 : candidate.processes.pop(); }), ['CANDIDATE_PIN'], addon);
        assert.deepEqual(codes(addon, candidate => { candidate.holds.push({ code: 'X' }); }), ['CANDIDATE_PIN'], addon);
    }
    const built = addons.filter(addon => read(addon + '.candidates.json').constructions.entries.length);
    const routed = addons.filter(addon => read(addon + '.candidates.json').coreDerived.routes.length);
    assert.ok(built.length && routed.length);
    for (const addon of built) {
        assert.ok(codes(addon, candidate => { candidate.constructions.entries[0].cells[0].block = 'minecraft:dirt'; }, { repin: true }).includes('CONSTRUCTION_CELLS'), addon);
        assert.ok(codes(addon, candidate => { candidate.constructions.entries.pop(); }, { repin: true }).includes('CONSTRUCTION_COVERAGE'), addon);
        assert.ok(codes(addon, candidate => { candidate.constructions.holds.push({ itemId: candidate.constructions.entries.pop().itemId, code: 'CUSTOM_STRUCTURE_NOT_MODELLED' }); }, { repin: true }).includes('CONSTRUCTION_HOLD'), addon);
    }
    for (const addon of routed) {
        const route = change => codes(addon, candidate => change(candidate.coreDerived.routes), { repin: true });
        assert.ok(route(routes => { routes[0].inputs[0].qty += 1; }).includes('ROUTE_CONTENT'), addon);
        assert.ok(route(routes => { routes[0].derivedFrom[0].recipeId = 'recipe-other'; }).includes('ROUTE_ORIGIN'), addon);
        assert.ok(route(routes => { routes.push(routes[0]); }).includes('ROUTE_DUPLICATE'), addon);
        assert.ok(route(routes => { routes[0].evidence.push('REGISTRATION_VERIFIED'); }).includes('ROUTE_EVIDENCE'), addon);
        assert.ok(route(routes => { routes[0].recipeProvider = 'slimefun5'; }).includes('ROUTE_PROVIDER'), addon);
        assert.ok(route(routes => { routes.pop(); }).includes('ROUTE_COVERAGE'), addon);
        assert.ok(route(routes => { routes[0].machines = []; }).includes('ROUTE_INCOMPLETE'), addon);
        const hidden = change => codes(addon, candidate => change(candidate.coreDerived), { repin: true });
        assert.ok(hidden(derived => { derived.routes = []; derived.holds.push({ code: 'CORE_METHOD_CHANGED', group: 'dispatch' }); }).includes('ROUTE_HOLD'), addon);
        assert.ok(route(routes => { routes.find(entry => entry.baseSeconds).machines.push({ id: 'slimefun:OTHER', provider: 'other', speed: 1, energyPerTick: 1, inputSlots: 6, ticks: 1 }); }).includes('ROUTE_MACHINES'), addon);
        assert.ok(hidden(derived => { derived.machineScope = 'ALL'; }).includes('ROUTE_SCOPE'), addon);
        assert.ok(hidden(derived => { derived.providedMachines.push({ machineIdentifier: 'ELECTRIC_SMELTERY', id: 'slimefun:OTHER', provider: addon, speed: 1, energyPerTick: 1, inputSlots: 6, evidence: ['SOURCE_VERIFIED'] }); }).includes('PROVIDED_MACHINE'), addon);
        for (const code of [undefined, null, '', 'INPUT_CONFLICT', 'FIRST_SLOT_EMPTY', 'toString']) assert.ok(hidden(derived => { for (const { recipeId, itemId } of derived.routes.pop().derivedFrom) derived.holds.push({ itemId, recipeId, code }); }).includes('ROUTE_COVERAGE'), addon + code);
    }
});

test('an item is only allowed to lack a recipe when the pinned expectation says it is unresolved', () => {
    for (const addon of addons) {
        const candidate = read(addon + '.candidates.json'), expected = read(addon + '.expected.json');
        const routed = new Set(candidate.coreDerived.routes.flatMap(route => route.derivedFrom.map(origin => origin.itemId)));
        const registration = expected.registrations.find(entry => entry.recipeType !== 'slimefun:multiblock' && !routed.has(entry.id));
        const item = candidate.items.find(entry => entry.id === registration.id);
        Object.assign(item, { recipes: [], acquisition: ['UNRESOLVED'] });
        const check = () => checkCandidate({ candidate, expected, profile: { ...profiles[addon], candidateSha256: candidateSha256(candidate), expectedSha256: registrationsSha256(expected.registrations) } });
        assert.deepEqual(check().failures.map(entry => [entry.code, entry.id]), [['UNRESOLVED_STATE', registration.id], ['RECIPE_COUNT', registration.id]], addon);
        expected.registrations.splice(expected.registrations.indexOf(registration), 1, { id: registration.id, unresolved: '註冊條件未確認' });
        const allowed = check();
        assert.deepEqual([allowed.failures, allowed.unresolved], [[], [registration.id]], addon);
    }
});

test('a route hold only counts with a real code, bound to its own recipe, that is derivable or declared', () => {
    const entry = (id, type, slots) => ['recipe-' + id, { item: { id }, recipe: { sourceTypeKey: type, slots } }];
    const stack = id => ({ id, qty: 1 });
    const recipes = new Map([entry('empty', 'slimefun:smeltery', [null, stack('a')]), entry('twice', 'slimefun:smeltery', [stack('a'), stack('a')]),
        entry('extra', 'slimefun:grind_stone', [stack('a'), stack('b')]), entry('plain', 'slimefun:smeltery', [stack('a'), stack('b')])]);
    const qualified = (itemId, code, { recipeId = 'recipe-' + itemId, routeHolds } = {}) => qualifiedRouteHold({ hold: { itemId, recipeId, code }, recipes, profile: { routeHolds } });
    assert.deepEqual([qualified('empty', 'FIRST_SLOT_EMPTY'), qualified('twice', 'DUPLICATE_INPUT_UNMATCHABLE'), qualified('extra', 'EXTRA_INPUTS_DROPPED')], [true, true, true]);
    assert.equal(qualified('plain', 'INPUT_CONFLICT', { routeHolds: { plain: 'INPUT_CONFLICT' } }), true);
    for (const code of [undefined, null, '', 'toString', 'FIRST_SLOT_EMPTY', 'EXTRA_INPUTS_DROPPED', 'INPUT_CONFLICT']) assert.equal(qualified('plain', code), false, String(code));
    assert.equal(qualified('plain', undefined, { routeHolds: { plain: undefined } }), false);
    assert.equal(qualified('plain', 'INPUT_CONFLICT', { routeHolds: { plain: 'OTHER' } }), false);
    assert.equal(qualified('constructor', 'Object', { recipeId: undefined, routeHolds: {} }), false);
    assert.equal(qualified('plain', 'FIRST_SLOT_EMPTY', { recipeId: 'recipe-empty' }), false);
    assert.equal(qualified('empty', 'INPUT_CONFLICT', { recipeId: 'recipe-plain', routeHolds: { empty: 'INPUT_CONFLICT' } }), false);
});
