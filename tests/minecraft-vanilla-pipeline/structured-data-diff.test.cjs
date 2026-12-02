const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { compare } = require('../../BIO engine/scripts/lib/structured-data-diff.cjs');
const sf5 = require('../../BIO engine/scripts/lib/sf5-parser-diff-profile.cjs');

const bytes = value => Buffer.from(JSON.stringify(value));
const generic = {
    records: value => value,
    identity: row => [row.lot, row.id],
    policy: {
        unordered: ['/measurements'], metadata: ['/source'], excluded: ['/updated'],
        tolerance: { '/measurements/*': 0.25 }
    }
};

test('compares composite identities and tolerant multisets without reordering ordered fields', () => {
    const baseline = [{ lot: '批次', id: 'Item™,(A)!', source: { line: 1 }, updated: 1,
        measurements: [1, 1.25], sequence: ['left', 'right'] }, { lot: 'other', id: 'x' }];
    const runtime = structuredClone(baseline).reverse();
    runtime[1].measurements = [1.5, 1.125];
    runtime[1].updated = 2;
    assert.equal(compare(bytes(baseline), bytes(runtime), generic).summary.unchanged, 2);
    runtime[1].source.line = 2;
    let diff = compare(bytes(baseline), bytes(runtime), generic, { semantic: 0 });
    assert.deepEqual(diff.modified[0].categories, ['metadata']);
    assert.deepEqual(diff.violations, []);
    runtime[1].sequence.reverse();
    diff = compare(bytes(baseline), bytes(runtime), generic, { semantic: 0 });
    assert.deepEqual(diff.modified[0].identity, ['批次', 'Item™,(A)!']);
    assert.deepEqual(diff.modified[0].categories, ['semantic', 'metadata']);
    assert.deepEqual(diff.violations, [{ name: 'semantic', maximum: 0, actual: 1 }]);
    assert.notEqual(diff.sources.before, diff.sources.after);
});

test('preserves every duplicate and excludes an ambiguous identity from unique classifications', () => {
    const before = [{ lot: 'a', id: 'x', n: 1 }, { lot: 'a', id: 'x', n: 2 }, { lot: 'b', id: 'gone' }];
    const after = [{ lot: 'a', id: 'x', n: 3 }, { lot: 'a', id: 'x', n: 4 }, { lot: 'b', id: 'new' }];
    const diff = compare(bytes(before), bytes(after), generic);
    assert.deepEqual(diff.duplicates[0].before.map(row => row.record.n), [1, 2]);
    assert.deepEqual(diff.duplicates[0].after.map(row => row.record.n), [3, 4]);
    assert.equal(diff.summary.added, 1);
    assert.equal(diff.summary.removed, 1);
    assert.equal(diff.summary.modified, 0);
    assert.equal(diff.violations[0].name, 'duplicates');
    assert.throws(() => compare(bytes([{ lot: 'a' }]), bytes(after), generic), /Invalid identity/);
});

test('SF5 profile ignores ingredient order but preserves slot order and separates source evidence', () => {
    const ingredient = id => ({ kind: 'item', id, qty: 1 });
    const recipe = { recipeId: 'r-1', ingredients: [{ ...ingredient('A'), name: 'one' }, { ...ingredient('B'), name: 'two' }],
        slots: [ingredient('A'), null, ingredient('B')], source: { line: 10 } };
    const wrap = value => bytes({ items: [{ id: 'slimefun:合法(道具)!', recipes: [value] }] });
    const next = structuredClone(recipe);
    next.ingredients.reverse();
    assert.equal(compare(wrap(recipe), wrap(next), sf5).summary.unchanged, 1);
    next.ingredients[0].qty = 2;
    assert.deepEqual(compare(wrap(recipe), wrap(next), sf5).modified[0].categories, ['semantic']);
    next.ingredients[0].qty = 1;
    [next.ingredients[0].name, next.ingredients[1].name] = [next.ingredients[1].name, next.ingredients[0].name];
    assert.deepEqual(compare(wrap(recipe), wrap(next), sf5).modified[0].categories, ['metadata']);
    [next.ingredients[0].name, next.ingredients[1].name] = [next.ingredients[1].name, next.ingredients[0].name];
    next.machineEvidence = { entry: { line: 14 } };
    const metadata = compare(wrap(recipe), wrap(next), sf5);
    assert.deepEqual(metadata.modified[0].categories, ['metadata']);
    next.slots.reverse();
    const changed = compare(wrap(recipe), wrap(next), sf5);
    assert.deepEqual(changed.modified[0].categories, ['semantic', 'metadata']);
    assert.throws(() => compare(bytes({ items: [{ id: 'valid', recipes: [{ recipeId: 'broken' }] }] }), wrap(next), sf5),
        /Invalid normalized parser recipe/);
});

test('CLI writes a detailed report for failed gates and returns a distinct error for invalid input', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'structured-diff-'));
    try {
        const cli = path.resolve(__dirname, '../../BIO engine/scripts/structured-diff.cjs');
        const [before, after, report, config] = ['before', 'after', 'report', 'config'].map(name => path.join(directory, name + '.json'));
        fs.writeFileSync(before, bytes([{ id: 'x', value: 1 }]));
        fs.writeFileSync(after, bytes([{ id: 'x', value: 2 }]));
        fs.writeFileSync(config, bytes({ identity: ['id'] }));
        const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
        const result = run(before, after, report, '--config=' + config, '--gate=strict');
        assert.equal(result.status, 2, result.stderr);
        assert.match(result.stdout, /Gate FAILED/);
        assert.equal(JSON.parse(fs.readFileSync(report)).modified[0].before.value, 1);
        fs.writeFileSync(after, '{invalid');
        assert.equal(run(before, after, report, '--config=' + config).status, 1);
    } finally {
        fs.rmSync(directory, { recursive: true, force: true });
    }
});
