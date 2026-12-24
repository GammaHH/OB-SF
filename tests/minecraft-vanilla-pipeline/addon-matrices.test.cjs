const test = require('node:test');
const assert = require('node:assert/strict');
const { matrices, compareHistory } = require('../../BIO engine/scripts/addon-matrices.cjs');

const recipe = (qty, change = {}) => ({ sourceType: 'GRIND_STONE', recipeKind: 'registration', output: 1, slots: [{ id: 'minecraft:stone', qty }, null], recipeProvider: 'demo', ...change });
const item = (id, recipes, acquisition = ['STATIC_RECIPE']) => ({ id: 'slimefun:' + id, recipes, acquisition });
const legacy = { items: [
    item('SAME', [recipe(1)]), item('FIXED', [recipe(1)]), item('LOST', [recipe(1)]), item('OPEN', [], ['UNRESOLVED']), item('ESSENCE', [], ['WORLD_HARVEST']),
    item('HARVEST', [recipe(1, { recipeKind: 'external' })]), item('BARE', [], ['UNRESOLVED'])
] };
const current = { addon: 'demo', processes: [{ machine: 'slimefun:M', mechanism: 'X', matching: 'Y', timing: { ticks: 3 }, execution: 'NOT_VERIFIED', limits: ['超出|部分遺失'] }], holds: [], reconciliation: [{ status: 'MATCH' }], items: [
    item('SAME', [recipe(1)]), item('FIXED', [recipe(2)]), item('OPEN', [recipe(1)]), item('ESSENCE', [recipe(1, { product: { id: 'minecraft:diamond', qty: 1, provider: 'minecraft' } })]),
    item('HARVEST', [recipe(1, { recipeKind: 'external', slots: [] })]), item('BARE', [])
] };

test('history separates corrections, new coverage, identity splits and regressions', () => {
    const status = Object.fromEntries(compareHistory(current, legacy).map(row => [row.id.split(':')[1], row.status]));
    assert.deepEqual(status, { SAME: 'UNCHANGED', FIXED: 'CORRECTION', LOST: 'REGRESSION', OPEN: 'NEW_COVERAGE', ESSENCE: 'PRODUCT_IS_ANOTHER_ITEM',
        HARVEST: 'UNCHANGED', BARE: 'STILL_WITHOUT_RECIPE', diamond: 'NEW_COVERAGE' });
});

test('the document names each difference and every behaviour that still needs a server', () => {
    const text = matrices(current, legacy);
    assert.match(text, /slimefun:FIXED \| 第 1 格 minecraft:stone×1 → minecraft:stone×2/);
    assert.match(text, /\| slimefun:LOST \| STATIC_RECIPE \|/);
    assert.match(text, /超出\\\|部分遺失 \| 1 \| 1 \| slimefun:M/);
    assert.equal(matrices(current).includes('歷史差異'), false);
});
