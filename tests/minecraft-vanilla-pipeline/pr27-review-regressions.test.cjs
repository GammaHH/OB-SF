const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { buildDependencyIndex } = require('../../BIO engine/scripts/lib/bio-dependency-index.cjs');
const { inspectHealth, renderHealth } = require('../../BIO engine/scripts/lib/bio-health.cjs');
const explore = require('../../BIO engine/scripts/lib/bio-explore.cjs');
const { recipeFingerprint, diffRegistries, assessImpact, renderImpact } = require('../../BIO engine/scripts/lib/recipe-impact.cjs');
const { replayDiff, replayOutcome, renderUpstream } = require('../../BIO engine/scripts/lib/upstream-impact.cjs');
const { surveyStatus, isClassName } = require('../../BIO engine/scripts/lib/addon-survey.cjs');
const { renderExplorer } = require('../../BIO engine/BIO 相關模組/搜尋介面模塊/bio_explorer_view.js');
const { parseFrontmatter } = require('../../BIO engine/BIO 相關模組/MC解析器模塊/bio/bio_scanner');

function doc(file, lines, { id = path.posix.basename(file, '.md'), head = [], scope = 'formal' } = {}) {
    const text = ['---', 'type: sf-item', 'id: ' + id, ...head, '---', '# 合成/取得', '', '### 常規', ...lines, ''].join('\n');
    return { path: file, text, frontmatter: parseFrontmatter(text), cacheReady: true, scope };
}
const item = (name, qty = 1) => '\t- [item:: [[' + name + ']]] (qty:: ' + qty + ')';
const raw = id => '\t- [item:: ' + id + '] (qty:: 1)';
const route = (lines, { machine, marker, source } = {}) => [marker, '- **生產設備**：(Machine:: ' + (machine ? '[[' + machine + ']]' : '無/手動') + ')',
    ...(source ? ['<!-- obsf:source-recipe ' + source + ' -->'] : []), ...lines].filter(Boolean).join('\n');
const preferred = '<!-- preferred -->';
const outside = (file, options) => doc(file, ['### 外部取得', '- 外部取得：採集'], options);
const of = (health, code) => health.findings.filter(value => value.code === code);

test('H1: namespaced and slashed IDs resolve; duplicate IDs stay ambiguous; explicit paths stay paths', async () => {
    const index = await buildDependencyIndex([
        outside('A/IRON.md', { id: 'IRON' }), outside('A/斜線.md', { id: 'mod/thing' }),
        doc('A/用.md', [route([raw('slimefun:IRON'), item('slimefun:IRON'), item('mod/thing'), item('B/IRON'), raw('slimefun:NOT_BUILT')])])
    ]);
    const choices = index.entries.find(entry => entry.path === 'A/用.md').routes[0].ingredients.map(value => value.choices[0]);
    assert.deepEqual(choices.map(value => [value.status, value.target]), [['RESOLVED', 'A/IRON.md'], ['RESOLVED', 'A/IRON.md'],
        ['RESOLVED', 'A/斜線.md'], ['MISSING', null], ['UNBUILT_ID', null]]);
    const two = await buildDependencyIndex([outside('A/鐵.md', { id: 'IRON' }), outside('B/鐵錠.md', { id: 'IRON' }),
        doc('A/用.md', [route([item('slimefun:IRON'), item('B/鐵錠')])])]);
    assert.deepEqual(two.entries.find(entry => entry.path === 'A/用.md').routes[0].ingredients.map(value => value.choices[0].status),
        ['AMBIGUOUS', 'RESOLVED']);
});

test('H2: an unknown-only alternative is undetermined, an unavoidable cycle stays blocked', async () => {
    const { health } = await inspectHealth([
        doc('A/甲.md', [route([item('乙')], { marker: preferred }), route([item('BIO缺失')])]), doc('A/乙.md', [route([item('甲')])]),
        doc('A/台.md', [route([item('未知')], { machine: '台' })])
    ]);
    assert.equal(of(health, 'PREFERRED_CYCLE').length, 0);
    assert.equal(of(health, 'CYCLE_UNDETERMINED').length, 1);
    assert.equal(of(health, 'BLOCKED_CYCLE')[0].equipment, true);
    assert.doesNotMatch(renderHealth(health), /另有合法路線/);
});

test('H2: a healthy Preferred still lists the structural cycle of an unused route', async () => {
    const { health } = await inspectHealth([outside('A/礦.md'),
        doc('A/錠.md', [route([item('礦')], { marker: preferred }), route([item('塊')])]), doc('A/塊.md', [route([item('錠')])])]);
    assert.equal(of(health, 'BLOCKED_CYCLE').length + of(health, 'PREFERRED_CYCLE').length, 0);
    assert.deepEqual(of(health, 'STRUCTURAL_CYCLE').map(value => value.cycle), [['A/塊.md', 'A/錠.md']]);
});

test('H2/H3: a looping stage Preferred is reported as a fallback and Explorer follows the same fallback', async () => {
    const documents = [outside('A/T.md'),
        doc('A/A.md', [route([item('T')], { marker: preferred }), route([item('A')], { marker: '<!-- preferred:late -->' })])];
    const { health, index } = await inspectHealth(documents);
    assert.deepEqual(of(health, 'STAGE_PREFERRED_FALLBACK').map(value => value.stage), ['late']);
    assert.equal(of(health, 'STAGE_PREFERRED_CYCLE').length, 0);
    const tree = explore.expandTree(index, 'A/A.md', { stage: 'late' });
    assert.deepEqual(tree.root.children.map(value => value.name), ['T']);
    assert.equal(tree.root.stageFallback, true);
    assert.deepEqual(tree.cycles, []);
});

test('H2: a stage route that is only deeper is not a fallback; an indirect stage loop is a cycle', async () => {
    const deeper = await inspectHealth([outside('A/煤.md'), doc('A/塊.md', [route([item('煤', 9)])]),
        doc('A/碳.md', [route([item('煤')], { marker: preferred }), route([item('塊')], { marker: '<!-- preferred:early -->' })])]);
    assert.deepEqual([of(deeper.health, 'STAGE_PREFERRED_FALLBACK'), of(deeper.health, 'STAGE_PREFERRED_CYCLE')], [[], []]);
    const looped = await inspectHealth([outside('A/煤.md'), doc('A/塊.md', [route([item('碳')])]),
        doc('A/碳.md', [route([item('煤')], { marker: preferred }), route([item('塊')], { marker: '<!-- preferred:early -->' })])]);
    assert.ok(of(looped.health, 'STAGE_PREFERRED_CYCLE').length);
});

test('H3: an alternative that only loops back through the target does not make it optional', async () => {
    const index = await buildDependencyIndex([outside('A/T.md'),
        doc('A/A.md', [route([item('T')], { marker: preferred }), route([item('B')])]), doc('A/B.md', [route([item('A')])])]);
    const rows = Object.fromEntries(explore.usedBy(index, 'A/T.md').rows.map(row => [row.name, row]));
    assert.deepEqual([rows.A.required, rows.A.preferred, rows.B.required, rows.B.preferred], [true, true, true, true]);
});

test('H3: an alternative that depends on missing data leaves necessity unconfirmed', async () => {
    const index = await buildDependencyIndex([outside('A/T.md'),
        doc('A/A.md', [route([item('T')], { marker: preferred }), route([item('還沒有')])])]);
    const [row] = explore.usedBy(index, 'A/T.md').rows;
    assert.deepEqual([row.required, row.unconfirmed, explore.dependencyLevel(row)], [false, true, '必要性未確認']);
});

test('M1: two alternatives of one item with different quantities can both be selected', async () => {
    const group = ['\t- **擇一材料** (qty:: 2)', '\t\t- [item:: [[T]]] (qty:: 3)', '\t\t- [item:: [[T]]] (qty:: 5)'].join('\n');
    const index = await buildDependencyIndex([outside('A/T.md'), doc('A/P.md', [route([group])])]);
    const choices = index.entries.find(entry => entry.path === 'A/P.md').routes[0].ingredients[0].choices;
    assert.equal(new Set(choices.map(choice => choice.key)).size, 2);

    const element = (tag, options = {}) => {
        const node = { tag, text: options.text || '', children: [], listeners: {}, value: '', open: false, attr: options.attr,
            createEl(child, childOptions) { const created = element(child, childOptions); node.children.push(created); return created; },
            addEventListener(name, listener) { node.listeners[name] = listener; },
            replaceChildren() { node.children = []; } };
        return node;
    };
    const all = (node, match) => [...(match(node) ? [node] : []), ...node.children.flatMap(value => all(value, match))];
    const container = element('div'), view = renderExplorer(container, index, { openLink() {} });
    view.setTarget('A/P.md');
    const box = () => all(container, node => node.tag === 'select' && node.children.some(value => value.text.startsWith('改用')))[0];
    assert.deepEqual(box().children.map(value => value.text), ['改用 T ×6', '改用 T ×10']);
    box().value = choices[1].key;
    box().listeners.change();
    assert.ok(all(container, node => node.text.includes('×10') && node.tag === 'span').length);
    assert.equal(box().value, choices[1].key);
});

test('M4: preview scope can look up formal BIOs, formal cannot use previews, batches stay separate', async () => {
    const documents = [outside('A/鐵.md'),
        doc('@自動化BIO Preview/b1/物.md', [route([item('鐵'), item('別批')])], { scope: 'preview' }),
        outside('@自動化BIO Preview/b2/別批.md', { scope: 'preview' }),
        outside('@自動化BIO Preview/b1/x/重.md', { scope: 'preview', id: 'DUP' }),
        outside('@自動化BIO Preview/b1/y/重二.md', { scope: 'preview', id: 'DUP' }),
        doc('A/正.md', [route([item('別批')])])];
    const only = await inspectHealth(documents, { reportScopes: ['preview'] });
    const both = await inspectHealth(documents);
    const preview = value => value.health.findings.filter(row => row.scope === 'preview').map(row => [row.code, row.path, row.detail]);
    assert.deepEqual(preview(only), preview(both));
    assert.equal(only.health.findings.some(row => row.scope === 'formal'), false);
    assert.deepEqual(of(only.health, 'BROKEN_REFERENCE').map(row => row.detail), ['別批']);
    assert.equal(of(only.health, 'DUPLICATE_ID').length, 1);
    assert.equal(of(both.health, 'BROKEN_REFERENCE').filter(row => row.scope === 'formal').length, 1);
});

test('M3: counts carry a unit, affected BIOs, occurrences and mapping definition errors', async () => {
    const mapping = ['| provider | machine | section | enabled |', '| --- | --- | --- | --- |', '| | 磨石 | 研磨 | maybe |'].join('\n');
    const { health } = await inspectHealth([doc('A/物.md', [route([item('缺')]), route([item('缺', 2)])])], { mapping });
    const [broken] = of(health, 'BROKEN_REFERENCE');
    assert.deepEqual([broken.occurrences, health.units.BROKEN_REFERENCE, health.summary.formal.affected.BROKEN_REFERENCE], [2, 'BIO×文字', 1]);
    assert.equal(of(health, 'INVALID_MAPPING').length, 1);
    assert.match(renderHealth(health), /統計單位/);
});

const material = (id, qty = 1) => ({ kind: 'item', id, qty });
const recipe = (recipeId, ingredients = [material('minecraft:stone')], extra = {}) =>
    ({ recipeId, machineId: 'slimefun:M', recipeKind: 'registration', layout: 'unknown', status: 'REVIEW', output: 1, ingredients, ...extra });
const registry = (items, extra = {}) => ({ provider_id: 'slimefun5',
    items: items.map(([id, recipes]) => ({ id: 'slimefun:' + id, name: id, recipes })), sf5ResourceTags: {}, ...extra });
const built = (name, ingredient, source, options) => doc('A/' + name + '.md',
    [route([ingredient.includes(':') ? raw(ingredient) : item(ingredient)], { source })], options);

test('H5: execution time, layout and receiver settings change the fingerprint; source positions do not', () => {
    const base = recipe('r', [material('minecraft:stone')], {
        machineEvidence: { seconds: 1, effectiveProcessingTicks: 20, entry: { file: 'a', line: 1 } },
        provenance: { receiverSettings: [{ name: 'setCapacity', argument: { value: 128 } }], identity: { source: { line: 2 } } } });
    const changed = patch => recipeFingerprint({ ...base, ...patch });
    assert.notEqual(changed({}), changed({ machineEvidence: { ...base.machineEvidence, effectiveProcessingTicks: 40 } }));
    assert.notEqual(changed({}), changed({ provenance: { receiverSettings: [{ name: 'setCapacity', argument: { value: 256 } }] } }));
    assert.notEqual(changed({ layout: 'shaped', slots: [null] }), changed({ layout: 'positional', slots: [null] }));
    assert.equal(changed({}), changed({ machineEvidence: { ...base.machineEvidence, entry: { file: 'b', line: 99 } },
        provenance: { ...base.provenance, identity: { source: { line: 50 } } } }));
    const mixed = diffRegistries(registry([['A', [base]]]), registry([['A', [recipe('r')]]]));
    assert.equal(mixed.comparable, false);
});

test('H5: evidence present on one side only is undetermined, not an asserted change', async () => {
    const proven = id => recipe(id, undefined, { machineEvidence: { seconds: 4 } });
    const diff = diffRegistries(registry([['INGOT', [recipe('r')]], ['OTHER', [proven('o')]]]),
        registry([['INGOT', [proven('r')]], ['OTHER', [proven('o')]]]));
    assert.deepEqual([diff.changed[0].modified, diff.changed[0].unverified], [[], ['r']]);
    const index = await buildDependencyIndex([built('INGOT', 'minecraft:stone', 'r'), built('PLATE', 'INGOT', 'p')]);
    assert.deepEqual(assessImpact(diff, index, { mappingRows: [] }).decisions.map(row => row.status), ['UNDETERMINED', 'UNDETERMINED']);
});

test('H6: a source recipe that stops being usable and per-stage Preferred are reviewed', async () => {
    const documents = [outside('A/ORE.md'), doc('A/INGOT.md', [route([item('ORE')], { marker: preferred, source: 'u' }),
        route([item('ORE', 2)], { marker: '<!-- preferred:late -->', source: 'l' })])];
    const index = await buildDependencyIndex(documents);
    const state = status => registry([['INGOT', [recipe('u'), recipe('l', [material('minecraft:dirt')], { status })]]]);
    const impact = assessImpact(diffRegistries(state('REVIEW'), state('ERROR')), index, { mappingRows: [] });
    assert.deepEqual(impact.decisions.map(row => [row.stage, row.status]).sort(), [['', 'KEEP_ROUTES_CHANGED'], ['late', 'REVIEW_PREFERRED']]);
});

test('H6: sources that cannot be matched to one BIO are undetermined', async () => {
    const diff = diffRegistries(registry([['INGOT', [recipe('r'), recipe('alt')]]]),
        registry([['INGOT', [recipe('r'), recipe('alt', [material('minecraft:dirt')])]]]));
    const twins = await buildDependencyIndex([outside('A/ORE.md'), built('INGOT', 'ORE', 'r'),
        built('INGOT2', 'ORE', 'r', { id: 'INGOT' })]);
    assert.deepEqual(assessImpact(diff, twins, { mappingRows: [] }).decisions.map(row => row.status), ['UNDETERMINED', 'UNDETERMINED']);
    const picked = assessImpact(diff, twins, { mappingRows: [], folderProviders: new Map([['A', 'slimefun4']]) });
    assert.deepEqual(picked.decisions.map(row => row.status), ['UNDETERMINED', 'UNDETERMINED']);
    const foreign = await buildDependencyIndex([outside('A/ORE.md'), built('INGOT', 'ORE', 'r'),
        built('INGOT2', 'ORE', 'r', { id: 'INGOT', head: ['provider_id: hayman'] })]);
    assert.deepEqual(assessImpact(diff, foreign, { mappingRows: [] }).decisions.map(row => [row.path, row.status]),
        [['A/INGOT.md', 'KEEP_ROUTES_CHANGED']]);
    const stale = await buildDependencyIndex([outside('A/ORE.md'), built('INGOT', 'ORE', 'gone')]);
    assert.deepEqual(assessImpact(diff, stale, { mappingRows: [] }).decisions.map(row => row.status), ['UNDETERMINED']);
});

test('H7: tag-only, mapping-only, unbuilt inputs and newly added items all reach the closure', async () => {
    const index = await buildDependencyIndex([built('USER', 'slimefun:ORE_TAG_MEMBER', 'u'), built('PLATE', 'USER', 'p')]);
    const same = [['USER', [recipe('u', [material('LOGS')])]]];
    const tags = values => registry(same, { sf5ResourceTags: { LOGS: { values } } });
    const tagged = assessImpact(diffRegistries(tags(['a']), tags(['a', 'b'])), index, { mappingRows: [] });
    assert.deepEqual(tagged.closure, ['A/PLATE.md', 'A/USER.md']);

    const mapped = assessImpact(diffRegistries(registry([]), registry([])), index,
        { mappingRows: [{ path: 'A/USER.md', from: '研磨', to: '加工', preferred: true }] });
    assert.deepEqual(mapped.decisions.map(row => [row.path, row.status]),
        [['A/PLATE.md', 'DEPENDENCY_CHANGED'], ['A/USER.md', 'REVIEW_MAPPING']]);

    const input = amount => registry([['ORE_TAG_MEMBER', [recipe('o', [material('minecraft:stone', amount)])]]]);
    const unbuilt = assessImpact(diffRegistries(input(1), input(2)), index, { mappingRows: [] });
    assert.deepEqual(unbuilt.closure, ['A/PLATE.md', 'A/USER.md']);
    assert.deepEqual(unbuilt.unmapped, ['slimefun:ORE_TAG_MEMBER']);

    const added = assessImpact(diffRegistries(registry([]), registry([['USER', [recipe('u')]]])), index, { mappingRows: [] });
    assert.deepEqual(added.closure, ['A/PLATE.md', 'A/USER.md']);
    assert.equal(added.decisions.find(row => row.path === 'A/USER.md').status, 'UNDETERMINED');
});

test('H7: an untraceable tag change suspends reuse, and non-Preferred changes are only "may be affected"', async () => {
    const index = await buildDependencyIndex([built('USER', 'minecraft:stone', 'u'), built('PLATE', 'USER', 'p')]);
    const state = (amount, values) => registry([['USER', [recipe('u'), recipe('alt', [material('minecraft:stone', amount)])]]],
        { sf5ResourceTags: { NOBODY: { values } } });
    const clean = assessImpact(diffRegistries(state(1, ['a']), state(2, ['a'])), index, { mappingRows: [] });
    assert.deepEqual(clean.decisions.map(row => [row.path, row.status]),
        [['A/USER.md', 'KEEP_ROUTES_CHANGED'], ['A/PLATE.md', 'MAY_BE_AFFECTED']].sort((a, b) => a[1].localeCompare(b[1])));
    const diff = diffRegistries(state(1, ['a']), state(2, ['b']));
    const suspended = assessImpact(diff, index, { mappingRows: [] });
    assert.equal(suspended.decisions.find(row => row.path === 'A/USER.md').status, 'UNDETERMINED');
    assert.match(renderImpact(diff, suspended), /影響範圍未知/);
});

const stats = values => ({ items: [], diagnostics: [], stats: values });
const report = { base: 'a'.repeat(40), target: 'b'.repeat(40) };
const fake = sides => (repo, commit, workspace, side) => sides[side];
const environment = () => ({});

test('H4: a Parser that exits non-zero after writing JSON is a failure, not a comparison', t => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'obsf-replay-test-'));
    t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
    const output = path.join(folder, 'Normalized Recipes.json');
    fs.writeFileSync(output, JSON.stringify(stats({ recipes: 3 })));
    const outcome = replayOutcome({ status: 2, stderr: '' }, report.target, output);
    assert.deepEqual([outcome.ok, outcome.exitCode, outcome.registry], [false, 2, undefined]);
    const result = replayDiff('.', report, folder, { environment,
        replay: fake({ base: { ok: true, registry: stats({}) }, target: outcome }) });
    assert.deepEqual([result.ok, result.state, result.diff], [false, 'FAILED', undefined]);
});

test('H4: partial loss of recognizer coverage makes every difference unconfirmed', () => {
    const side = (count, items) => ({ ok: true, exitCode: 0, registry: { items, diagnostics: [], stats: { multiBlockListRecipesAdded: count } } });
    const result = replayDiff('.', report, '.', { environment,
        replay: fake({ base: side(30, [{ id: 'slimefun:X', name: 'X', recipes: [] }]), target: side(1, []) }) });
    assert.deepEqual([result.state, result.confirmed, result.lostRecognizers], ['DEGRADED', false, []]);
    const text = renderUpstream({ ...report, commits: 1, files: [], risks: [], machines: [], counts: {} }, result);
    assert.match(text, /未確認，不代表上游刪除/);
    assert.doesNotMatch(text, /## 移除物品/);
});

test('M2: the same commit is replayed once, so a stale folder cannot fake the second side', () => {
    let runs = 0;
    const result = replayDiff('.', { base: report.base, target: report.base }, '.', { environment,
        replay: () => { runs++; return { ok: true, exitCode: 0, registry: stats({}) }; } });
    assert.deepEqual([runs, result.reusedSingleRun, result.state], [1, true, 'COMPARABLE']);
});

test('M5: partial or total survey failure is visible and JAR entry names cannot act as options', () => {
    assert.deepEqual([surveyStatus([{ error: 'x' }]), surveyStatus([{ error: 'x' }, {}]), surveyStatus([{}])],
        ['FAILED', 'PARTIAL', 'COMPLETE']);
    assert.deepEqual(['a.b.C$1', '-J-Xmx1g', '@args', 'a b'].map(isClassName), [true, false, false, false]);
});

test('audit X-H1: preview references never cross namespaces or batches, even by full path', async () => {
    const preview = (file, recipes, meta = {}) => doc('@自動化BIO Preview/' + file, recipes, { scope: 'preview', ...meta });
    const salt = outside('A/鹽.md', { id: 'minecraft:salt' });
    const shared = [salt,
        preview('batch/one/物.md', [route([item('slimefun:SALT'), item('@自動化BIO Preview/batch/two/別')])]),
        preview('batch/two/別.md', []),
        preview('plugin/甲.md', [route([item('乙')])], { head: ['preview_manifest: p/one.json'] }),
        preview('plugin/乙.md', [], { head: ['preview_manifest: p/two.json'] })];
    const { health } = await inspectHealth(shared, { reportScopes: ['preview'] });
    assert.deepEqual(of(health, 'BROKEN_REFERENCE').map(row => row.detail).sort(),
        ['@自動化BIO Preview/batch/two/別', '乙'].sort());
    assert.deepEqual(of(health, 'UNBUILT_ID').map(row => row.detail), ['slimefun:SALT']);
});

test('audit X-H2: an addon route to another owner\'s item never removes the item or an unrelated Preferred', async () => {
    const vanillaBio = source => {
        const text = ['---', 'type: mc-item', 'minecraft_id: minecraft:diamond', '---', '# 合成/取得', '', '### 常規',
            route([item('ORE')], { marker: preferred, source }), ''].join('\n');
        return buildDependencyIndex([outside('A/ORE.md'), { path: 'A/鑽石.md', text, frontmatter: parseFrontmatter(text), cacheReady: true, scope: 'formal' }]);
    };
    const essence = (recipes, extra = {}) => {
        const value = registry(recipes ? [['X', recipes]] : []);
        if (recipes) Object.assign(value.items[0], { id: 'minecraft:diamond', foreignIdentity: true });
        return Object.assign(value, extra);
    };
    const withRoute = essence([recipe('eg')]), without = essence(null);
    const removal = diffRegistries(withRoute, without);
    assert.deepEqual([removal.removed, removal.changed.map(row => [row.id, row.removed])], [[], [['minecraft:diamond', ['eg']]]]);
    const addition = diffRegistries(without, withRoute);
    assert.deepEqual([addition.added, addition.changed.map(row => row.added)], [[], [['eg']]]);
    const statuses = async (diff, source) => assessImpact(diff, await vanillaBio(source), { mappingRows: [] })
        .decisions.filter(row => row.path === 'A/鑽石.md').map(row => row.status);
    assert.deepEqual(await statuses(removal, 'vanilla'), ['KEEP_ROUTES_CHANGED']);
    assert.deepEqual(await statuses(addition, 'vanilla'), ['KEEP_ROUTES_CHANGED']);
    assert.deepEqual(await statuses(removal, 'eg'), ['REVIEW_PREFERRED']);
    assert.deepEqual(await statuses(removal, undefined), ['UNDETERMINED']);

    const rebound = diffRegistries(withRoute, essence([recipe('eg', undefined, { registeredBy: 'slimefun:OTHER' })]));
    assert.deepEqual(rebound.changed.map(row => row.modified), [['eg']]);
    const configured = diffRegistries(withRoute, essence([recipe('eg')], { source: { configAssumptions: ['defaults'] } }));
    assert.equal(configured.comparable === false || configured.limitations.some(value => value.includes('影響範圍未知')), true);
    const partial = diffRegistries(withRoute, essence(null, { completeness: { complete: false } }));
    assert.deepEqual(await statuses(partial, 'vanilla'), ['UNDETERMINED']);
    const own = diffRegistries(registry([['INGOT', [recipe('r')]]]), registry([]));
    assert.equal(own.removed.length, 1);
});
