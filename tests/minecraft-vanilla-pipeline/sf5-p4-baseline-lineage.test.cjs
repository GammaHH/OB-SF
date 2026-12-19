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
const baseline = { schema: 'OB-SF Normalized Recipe V1', schemaVersion: 1, provider_id: 'slimefun5', source: { commit: 'fixture' }, astSHA256: 'a'.repeat(64),
    materialSource: { sha256: 'b'.repeat(64) }, itemDefinitions: [], diagnostics: [], items: [oldItem] };
function recount(snapshot) {
    const recipes = snapshot.items.flatMap(item => item.recipes);
    snapshot.stats = { recipes: recipes.length, items: snapshot.items.length, machineRecipes: recipes.length,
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
