const test = require('node:test');
const assert = require('node:assert/strict');
const { recipeFingerprint, diffRegistries, diffMachineMapping, assessImpact, renderImpact } = require('../../BIO engine/scripts/lib/recipe-impact.cjs');
const { buildDependencyIndex } = require('../../BIO engine/scripts/lib/bio-dependency-index.cjs');
const { parseFrontmatter } = require('../../BIO engine/BIO 相關模組/MC解析器模塊/bio/bio_scanner');

const material = (id, qty = 1) => ({ kind: 'item', id, qty, name: id });
const recipe = (recipeId, ingredients, extra = {}) =>
    ({ recipeId, machineId: 'slimefun:TABLE', recipeKind: 'registration', layout: 'unknown', status: 'REVIEW', output: 1, ingredients, ...extra });
const registry = (items, tags = {}) => ({ items: items.map(([id, recipes, name = id]) => ({ id: 'slimefun:' + id, name, recipes })),
    sf5ResourceTags: tags });

test('the fingerprint ignores display text, source lines and shapeless order, but not quantities or machines', () => {
    const base = recipe('a', [material('minecraft:stone'), material('minecraft:dirt', 2)], { layout: 'shapeless' });
    assert.equal(recipeFingerprint(base), recipeFingerprint({ ...base, ingredients: [...base.ingredients].reverse(),
        machineName: '改名', warnings: ['x'], source: { line: 9 } }));
    for (const changed of [{ output: 2 }, { machineId: 'slimefun:OTHER' }, { chance: { numerator: 1, denominator: 2 } },
        { ingredients: [material('minecraft:stone', 3), material('minecraft:dirt', 2)] }])
        assert.notEqual(recipeFingerprint(base), recipeFingerprint({ ...base, ...changed }));
    const grid = { ...base, layout: 'shaped', slots: [material('minecraft:stone'), null] };
    assert.notEqual(recipeFingerprint(grid), recipeFingerprint({ ...grid, slots: [null, material('minecraft:stone')] }));
});

test('registry diff separates added, removed, modified, suspected rename and tag membership', () => {
    const before = registry([['KEEP', [recipe('k', [material('minecraft:stone')])]],
        ['EDIT', [recipe('e', [material('minecraft:stone')]), recipe('old', [material('minecraft:sand')])]],
        ['GONE', [recipe('g', [])]]], { LOGS: { values: ['minecraft:oak_log'] } });
    const after = registry([['KEEP', [recipe('k', [material('minecraft:stone')])]],
        ['EDIT', [recipe('e', [material('minecraft:stone', 4)]), recipe('new', [material('minecraft:sand')])]],
        ['FRESH', [recipe('f', [])]]], { LOGS: { values: ['minecraft:oak_log', 'minecraft:pale_oak_log'] } });
    const diff = diffRegistries(before, after);
    assert.deepEqual([diff.added, diff.removed], [['slimefun:FRESH'], ['slimefun:GONE']]);
    assert.deepEqual(diff.changed.map(row => [row.id, row.modified, row.renamed]), [['slimefun:EDIT', ['e'], [{ from: 'old', to: 'new' }]]]);
    assert.deepEqual(diff.tags, [{ tag: 'LOGS', added: ['minecraft:pale_oak_log'], removed: [] }]);
});

function bio(name, ingredient, sourceId) {
    const lines = ingredient ? ['### 常規', '- **生產設備**：(Machine:: 無/手動)',
        ...(sourceId ? ['<!-- obsf:source-recipe ' + sourceId + ' -->'] : []), '\t- [item:: [[' + ingredient + ']]] (qty:: 1)']
        : ['### 外部取得', '- 外部取得：採集'];
    const text = ['---', 'type: sf-item', 'id: ' + name, '---', ...lines, ''].join('\n');
    return { path: 'A/' + name + '.md', text, frontmatter: parseFrontmatter(text), cacheReady: true, scope: 'formal' };
}

test('object tag entries are compared by value, not by reference', () => {
    const tags = () => ({ ORES: { values: [{ id: '#minecraft:iron_ores', required: false }, 'minecraft:stone'] } });
    assert.deepEqual(diffRegistries(registry([], tags()), registry([], tags())).tags, []);
    const required = { ORES: { values: [{ id: '#minecraft:iron_ores' }, 'minecraft:stone'] } };
    assert.deepEqual(diffRegistries(registry([], tags()), registry([], required)).tags,
        [{ tag: 'ORES', added: ['#minecraft:iron_ores'], removed: ['#minecraft:iron_ores（選用）'] }]);
});

test('impact keeps unrelated decisions, flags changed Preferred routes and propagates downstream', async () => {
    const index = await buildDependencyIndex([bio('ORE'), bio('INGOT', 'ORE', 'ingot-1'), bio('PLATE', 'INGOT', 'plate-1'),
        bio('MACHINE', 'PLATE'), bio('OTHER', 'ORE', 'other-1')]);
    const diff = diffRegistries(registry([['INGOT', [recipe('ingot-1', [material('slimefun:ORE')])]]]),
        registry([['INGOT', [recipe('ingot-1', [material('slimefun:ORE', 2)])]], ['BRAND_NEW', []]]));
    const impact = assessImpact(diff, index);
    assert.deepEqual(impact.decisions.map(row => [row.path, row.status]), [
        ['A/MACHINE.md', 'DEPENDENCY_CHANGED'], ['A/PLATE.md', 'DEPENDENCY_CHANGED'], ['A/INGOT.md', 'REVIEW_PREFERRED']]);
    assert.deepEqual(impact.closure, ['A/INGOT.md', 'A/MACHINE.md', 'A/PLATE.md']);
    assert.deepEqual(impact.added, ['slimefun:BRAND_NEW']);
    assert.deepEqual(impact.unmapped, []);
});

test('a converged route is reviewed when any of its source recipes changes', async () => {
    const index = await buildDependencyIndex([bio('ORE'), bio('INGOT', 'ORE', 'ingot-1,ingot-2')]);
    const rows = second => registry([['INGOT', [recipe('ingot-1', [material('slimefun:ORE')]), recipe('ingot-2', [material('slimefun:ORE', second)])]]]);
    assert.deepEqual(assessImpact(diffRegistries(rows(2), rows(5)), index).decisions.map(row => row.status), ['REVIEW_PREFERRED']);
});

test('a machine mapping change only lists routes whose section really moves', async () => {
    const text = ['---', 'type: sf-item', 'id: X', '---', '### 常規', '- **生產設備**：(Machine:: [[磨石]])', '\t- [item:: minecraft:stone] (qty:: 1)', ''].join('\n');
    const index = await buildDependencyIndex([{ path: 'A/X.md', text, frontmatter: parseFrontmatter(text), cacheReady: true, scope: 'formal' }]);
    const table = section => ['| provider | machine | section | enabled |', '| --- | --- | --- | --- |', '| | 磨石 | ' + section + ' | true |'].join('\n');
    assert.deepEqual(diffMachineMapping(table('研磨'), table('研磨'), index), []);
    assert.deepEqual(diffMachineMapping(table('研磨'), table('加工'), index).map(row => [row.path, row.from, row.to]), [['A/X.md', '研磨', '加工']]);
    assert.match(renderImpact(diffRegistries(registry([]), registry([['NEW', []]])), null), /新增物品：1/);
});

test('a change outside the selected route keeps the decision, and unknown items are listed', async () => {
    const index = await buildDependencyIndex([bio('ORE'), bio('INGOT', 'ORE', 'ingot-1')]);
    const before = registry([['INGOT', [recipe('ingot-1', [material('slimefun:ORE')]), recipe('alt', [material('minecraft:stone')])]],
        ['NOBIO', [recipe('n', [])]]]);
    const after = registry([['INGOT', [recipe('ingot-1', [material('slimefun:ORE')]), recipe('alt', [material('minecraft:stone', 9)])]],
        ['NOBIO', [recipe('n', [material('minecraft:dirt')])]]]);
    const impact = assessImpact(diffRegistries(before, after), index);
    assert.deepEqual(impact.decisions.map(row => row.status), ['KEEP_ROUTES_CHANGED']);
    assert.deepEqual(impact.unmapped, ['slimefun:NOBIO']);
});
