const emptyFullEvidence = require('../fixtures/sf5-p4-full.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { approvedChain, verifyLineage, digest, encode } = require('../../BIO engine/scripts/lib/sf5-p4-baseline-lineage.cjs');
const { compare } = require('../../BIO engine/scripts/lib/structured-data-diff.cjs');
const profile = require('../../BIO engine/scripts/lib/sf5-parser-diff-profile.cjs');

const protectedMachine = 'slimefun:ELECTRIC_ORE_GRINDER';
const rows = [{ machine: protectedMachine, inputs: [{ id: 'minecraft:dirt' }], outputs: [{ id: 'slimefun:CLAY' }] }];
const recipe = (recipeId, machineId) => ({ recipeId, machineId, recipeKind: 'machine-default', status: 'REVIEW', ingredients: [{ kind: 'item', id: 'minecraft:dirt', qty: 1 }], output: 1 });
const oldItem = { id: 'slimefun:CLAY', recipes: [recipe('old-recipe', protectedMachine)] };
const baseline = { ...emptyFullEvidence(), schema: 'OB-SF Normalized Recipe V1', schemaVersion: 1, provider_id: 'slimefun5', source: { commit: 'fixture' }, astSHA256: 'a'.repeat(64),
    materialSource: { sha256: 'b'.repeat(64) }, itemDefinitions: [], diagnostics: [], items: [oldItem] };
function recount(snapshot) {
    const recipes = snapshot.items.flatMap(item => item.recipes);
    snapshot.stats = { ...emptyFullEvidence().stats, unresolved: snapshot.diagnostics.length, recipes: recipes.length, items: snapshot.items.length, machineRecipes: recipes.length,
        REVIEW: recipes.length + snapshot.diagnostics.length, multipleRecipes: 0, missingNames: snapshot.items.length,
        localizedItems: 0, missingLocalizedNames: snapshot.items.length };
}
recount(baseline);
const clone = () => structuredClone(baseline);
const addition = (id = 'new-recipe', machine = 'slimefun:ELECTRIC_DUST_WASHER', output = 'slimefun:CLUSTER') =>
    ({ id: output, recipes: [recipe(id, machine)] });

function fixture(t) {
    const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'p4-lineage-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    for (const name of ['baselines', 'diffs']) fs.mkdirSync(path.join(dir, name));
    function save(kind, bytes) {
        const id = digest(bytes);
        fs.writeFileSync(path.join(dir, kind, id + '.json'), bytes);
        return id;
    }
    function approval(before, after, report) {
        const original = encode(before);
        const next = encode(after);
        const diff = report ?? compare(original, next, profile);
        return { sha256: digest(next), parentSha256: save('baselines', original),
            structuredDiffSha256: save('diffs', encode(diff)), approvedBy: 'synthetic CTO',
            approvalReference: 'fixture-review', reason: 'synthetic isolated additions' };
    }
    const root = digest(encode(baseline));
    function verify(value, approvals) {
        const bytes = encode(value);
        const chain = approvedChain(digest(bytes), root, { schemaVersion: 1, approvals });
        return verifyLineage(bytes, chain, dir, rows);
    }
    return { dir, approval, root, verify };
}

test('P4 baseline requires trusted approval and verifies each parent and Structured Diff to the root', t => {
    const f = fixture(t);
    const a = clone();
    a.items.push(addition());
    const b = structuredClone(a);
    b.items.push(addition('later-recipe', 'slimefun:OTHER', 'slimefun:OTHER_OUTPUT'));
    recount(a);
    recount(b);
    const first = f.approval(baseline, a);
    const second = f.approval(a, b);
    assert.doesNotThrow(() => f.verify(baseline, []));
    assert.doesNotThrow(() => f.verify(b, [first, second]));
    assert.throws(() => f.verify(b, []), /not approved/);
    assert.throws(() => f.verify(b, [second]), /does not descend/);
    assert.throws(() => f.verify(b, [first, { ...second, parentSha256: second.sha256 }]), /cycle/);
    assert.throws(() => f.verify(b, [first, second, second]), /duplicate approval/);
    assert.throws(() => f.verify(b, [first, { ...second, approvalReference: '' }]), /invalid or duplicate/);
    fs.appendFileSync(path.join(f.dir, 'baselines', first.parentSha256 + '.json'), ' ');
    assert.throws(() => f.verify(b, [first, second]), /baselines SHA-256/);
});

test('P4 baseline rejects semantic changes, P4 target overlap, and locked input drift despite approval', t => {
    const f = fixture(t);
    for (const [change, expected] of [
        [value => { value.items[0].recipes[0].output++; }, /existing recipe changed/],
        [value => { value.items[0].recipes = []; }, /existing recipe changed/],
        [value => { value.items[0].recipes[0].warnings = ['changed metadata']; }, /existing recipe changed/],
        [value => { value.items.push(addition('new', protectedMachine)); }, /P4 target route overlap/],
        [value => { value.items.push(addition('new', 'slimefun:SMELTERY', 'slimefun:GOLD_4K')); }, /P4 target route overlap/],
        [value => { value.materialSource.sha256 = 'c'.repeat(64); }, /locked Full inputs/],
        [value => { value.diagnostics.push({ itemId: 'slimefun:CLAY', status: 'REVIEW' }); }, /P4 source diagnostics changed/]
    ]) {
        const next = clone();
        change(next);
        recount(next);
        assert.throws(() => f.verify(next, [f.approval(baseline, next)]), expected);
    }
});

test('P4 baseline recomputes the Structured Diff and rejects forged or tampered artifacts', t => {
    const f = fixture(t);
    const next = clone();
    next.items.push(addition());
    recount(next);
    const forged = f.approval(baseline, next, compare(encode(baseline), encode(baseline), profile));
    assert.throws(() => f.verify(next, [forged]), /Structured Diff does not match/);
    const valid = f.approval(baseline, next);
    fs.appendFileSync(path.join(f.dir, 'diffs', valid.structuredDiffSha256 + '.json'), ' ');
    assert.throws(() => f.verify(next, [valid]), /diffs SHA-256/);
});


test('H2-A Full rejects missing, null, string, nonfinite and stale integer statistics', t => {
    const f = fixture(t);
    assert.doesNotThrow(() => f.verify(baseline, []));
    const { validateP4Full } = require('../../BIO engine/scripts/lib/sf5-p4-full-contract.cjs');
    for (const field of ['items', 'recipes', 'machineRecipes', 'REVIEW', 'multipleRecipes', 'missingNames',
        'localizedItems', 'missingLocalizedNames']) {
        for (const value of [undefined, null, '1', Infinity, NaN, -1, 0.5, 9007199254740992]) {
            const invalid = clone();
            if (value === undefined) delete invalid.stats[field];
            else invalid.stats[field] = value;
            assert.throws(() => validateP4Full(invalid), new RegExp('stats\\.' + field + ' must be'));
        }
        const stale = clone();
        stale.stats[field]++;
        assert.throws(() => validateP4Full(stale), new RegExp('stats\\.' + field + ' does not match'));
    }
    const noDefinitions = clone();
    delete noDefinitions.itemDefinitions;
    assert.throws(() => validateP4Full(noDefinitions), /required structure/);
});

test('H2-A validates every parent even when the requested descendant statistics are valid', t => {
    const f = fixture(t);
    const malformed = clone();
    delete malformed.stats.machineRecipes;
    const next = clone();
    next.items.push(addition());
    recount(next);
    const edge = f.approval(malformed, next);
    const brokenParent = f.approval(baseline, malformed);
    assert.throws(() => f.verify(malformed, [brokenParent]), /stats\.machineRecipes must be a nonnegative safe integer/);
    assert.throws(() => f.verify(next, [edge, brokenParent]), /stats\.machineRecipes must be a nonnegative safe integer/);
});

const { validateP4Full, validateP4Projection } = require('../../BIO engine/scripts/lib/sf5-p4-full-contract.cjs');
const producerCounts = new Set(['parsedJavaFiles', 'resolvedMachineCalls', 'helperCallsResolved',
    'helperCallsSkippedByVersion', 'dustDispatchSources', 'staticListPendingSections', 'multiBlockListPendingSections']);

function fullStatisticsFixture() {
    const full = clone();
    full.registrationKinds = { INTERNAL_API: 1, CONSTRUCTOR: 3 };
    full.itemDefinitions.push({ id: 'slimefun:RGB', stackFactorySource: {} });
    full.items[0].id = 'minecraft:clay';
    full.items[0].localizedName = '黏土';
    full.diagnostics = [
        { status: 'SPECIAL', code: 'INTERNAL_REGISTRATION_CALL' },
        { status: 'UNSUPPORTED', code: 'REGISTRATION_UNRESOLVED', stage: 'CONSTRUCTOR' },
        { status: 'REVIEW', code: 'REGISTRATION_UNRESOLVED', stage: 'RECIPE_TYPE', itemId: 'a' },
        { status: 'REVIEW', code: 'REGISTRATION_UNRESOLVED', stage: 'INGREDIENTS', itemId: 'b' },
        { status: 'REVIEW', code: 'MACHINE_HELPER_CALL_PENDING' },
        { status: 'REVIEW', code: 'MACHINE_RECIPE_CALL_PENDING' },
        { status: 'ERROR', file: 'fixture.java', line: 7, message: 'syntax' }
    ];
    full.furnaceRuntimeSource = { sha256: 'f'.repeat(64) };
    const routes = full.items[0].recipes;
    for (const [sourceType, machineEvidence] of [
        ['ELECTRIC_FURNACE', { recipeKeys: ['a'] }], ['FREEZER', { registryPointer: '/items/0' }],
        ['REFINERY', { registerSource: {} }], ['HELPER', { trail: [] }],
        ['LIST', { initializer: {}, registerSource: {} }], ['MULTI', { initializer: {}, pairingSource: {} }],
        ['TAG', { tag: {} }], ['DUST', { dispatch: {}, sourceEnabled: 'slimefun:SMELTERY', targetMachine: {} }],
        ['GRINDER', { registrationRecipeId: 'a', sourceMachine: 'grinder' }],
        ['SMELTERY', { registrationRecipeId: 'b', inputClass: 'non-dust' }]
    ]) routes.push({ ...recipe(sourceType, 'fixture'), sourceType, machineEvidence });
    Object.assign(full.stats, {
        registrations: 4, resolvedItemIds: 2, recipes: 11, machineRecipes: 11, multipleRecipes: 1,
        unresolved: 7, missingRecipeTypes: 1, unresolvedConstructors: 1, unresolvedIngredients: 1,
        missingItemIds: 2, internalRegistrationCalls: 1, pendingMachineHelperSites: 1, pendingMachineCalls: 1,
        syntaxErrors: 1, SPECIAL: 1, UNSUPPORTED: 1, REVIEW: 15, ERROR: 1,
        unresolvedRegistrationStages: { INGREDIENTS: 1, CONSTRUCTOR: 1, RECIPE_TYPE: 1 },
        localizedItems: 1, missingLocalizedNames: 0, missingNames: 0, minecraftNameBackfills: 1,
        rgbStackDefinitionsResolved: 1, furnaceRuntimeRecipesAdded: 1, freezerRuntimeRecipesAdded: 1,
        refineryRecipesAdded: 1, helperRecipesAdded: 1, staticListRecipesAdded: 1, multiBlockListRecipesAdded: 1,
        tagLoopRecipesAdded: 1, dustDispatchRecipesAdded: 1, grinderRegistrationRecipesAdded: 1, smelteryNonDustRecipesAdded: 1
    });
    return full;
}

for (const field of Object.keys(fullStatisticsFixture().stats)) {
    test('H2-A R2 stats.' + field + ' complete contract', () => {
        const source = fullStatisticsFixture();
        assert.doesNotThrow(() => validateP4Full(source));
        const histogram = field === 'unresolvedRegistrationStages';
        const expected = new RegExp('stats\\.' + field + ' ');
        const malformed = [undefined, null, '1', false, [], -1, 0.5, NaN, Infinity, 2 ** 53];
        if (histogram) malformed.push({}, { ...source.stats[field], EXTRA: 0 },
            ...malformed.map(value => ({ ...source.stats[field], INGREDIENTS: value })));
        for (const value of malformed) {
            const invalid = structuredClone(source);
            if (value === undefined) delete invalid.stats[field];
            else invalid.stats[field] = value;
            assert.throws(() => validateP4Full(invalid), expected, field + ' value ' + String(value));
        }
        const stale = structuredClone(source);
        if (histogram) stale.stats[field].CONSTRUCTOR++;
        else stale.stats[field]++;
        if (producerCounts.has(field)) {
            assert.doesNotThrow(() => validateP4Full(stale));
            assert.throws(() => validateP4Projection(stale, source), expected);
        } else assert.throws(() => validateP4Full(stale), expected);
    });
}

test('H2-A R2 separates optional source conditions and extension keys', () => {
    const full = clone();
    delete full.materialSource;
    delete full.stats.localizedItems;
    delete full.stats.missingLocalizedNames;
    full.registryRuntimeSource = {};
    full.stats.extension = { version: 1 };
    assert.doesNotThrow(() => validateP4Full(full));
    for (const name of ['materialSource', 'localizationSource', 'furnaceRuntimeSource']) {
        assert.throws(() => validateP4Full({ ...full, [name]: {} }),
            name === 'furnaceRuntimeSource' ? /stats\.furnaceRuntimeRecipesAdded/ : /stats\.localizedItems/);
    }
    for (const name of ['registrationKinds', 'machineDuplicateCandidates', 'multiOutputMachineEvidence', 'confirmedMachineRegistrations']) {
        assert.throws(() => validateP4Full({ ...full, [name]: null }), new RegExp(name));
    }
    for (const field of ['OK', 'OK_BRANCH']) {
        const positive = clone();
        positive.items[0].recipes[0].status = field;
        positive.stats.REVIEW--;
        positive.stats[field]++;
        assert.doesNotThrow(() => validateP4Full(positive));
    }
});

test('H2-A R2 binds counts for the same AST across approved edges', t => {
    const f = fixture(t);
    for (const key of ['parsedJavaFiles', 'resolvedMachineCalls']) {
        const next = clone();
        next.items.push(addition());
        recount(next);
        next.stats[key]++;
        assert.throws(() => f.verify(next, [f.approval(baseline, next)]), /locked AST statistics/);
    }
});

test('H2-A R2 rejects stale diagnostics even on an approved intermediate Full', t => {
    const f = fixture(t);
    for (const field of ['OK', 'OK_BRANCH', 'UNSUPPORTED', 'SPECIAL', 'ERROR', 'unresolved',
        'missingRecipeTypes', 'unresolvedConstructors', 'unresolvedIngredients']) {
        const middle = clone();
        middle.items.push(addition());
        recount(middle);
        const next = structuredClone(middle);
        next.items.push(addition('third', 'slimefun:THIRD', 'slimefun:OUT'));
        recount(next);
        delete middle.stats[field];
        const edge = f.approval(baseline, middle);
        const expected = new RegExp('stats\\.' + field + ' ');
        assert.throws(() => f.verify(middle, [edge]), expected);
        assert.throws(() => f.verify(next, [f.approval(middle, next), edge]), expected);
    }
});
