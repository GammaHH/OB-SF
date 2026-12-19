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
const recipe = (recipeId, machineId) => ({ recipeId, machineId, ingredients: [{ kind: 'item', id: 'minecraft:dirt', qty: 1 }], output: 1 });
const oldItem = { id: 'slimefun:CLAY', recipes: [recipe('old-recipe', protectedMachine)] };
const baseline = { schema: 'OB-SF Normalized Recipe V1', astSHA256: 'a'.repeat(64),
    materialSource: { sha256: 'b'.repeat(64) }, itemDefinitions: [], diagnostics: [], items: [oldItem] };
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
        [value => { value.diagnostics.push({ itemId: 'slimefun:CLAY' }); }, /P4 source diagnostics changed/]
    ]) {
        const next = clone();
        change(next);
        assert.throws(() => f.verify(next, [f.approval(baseline, next)]), expected);
    }
});

test('P4 baseline recomputes the Structured Diff and rejects forged or tampered artifacts', t => {
    const f = fixture(t);
    const next = clone();
    next.items.push(addition());
    const forged = f.approval(baseline, next, compare(encode(baseline), encode(baseline), profile));
    assert.throws(() => f.verify(next, [forged]), /Structured Diff does not match/);
    const valid = f.approval(baseline, next);
    fs.appendFileSync(path.join(f.dir, 'diffs', valid.structuredDiffSha256 + '.json'), ' ');
    assert.throws(() => f.verify(next, [valid]), /diffs SHA-256/);
});
