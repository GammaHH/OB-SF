const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { createRequire } = require('node:module');
const { normalizedSource, renderNormalizedReview, parseNormalizedReview } = require('../../BIO engine/scripts/lib/normalized-source.cjs');
const { readDraft, saveDraft, renderReviewForm } = require('../../BIO engine/normalized_review_form');
const { generateNormalizedBatch } = require('../../BIO engine/scripts/lib/normalized-bio-generator.cjs');
const { scanPublication, publishBIOBatch } = require('../../BIO engine/scripts/lib/bio-publication.cjs');
const reader = require('../../BIO engine/BIO 相關模組/搜尋介面模塊/bio_reader_v4');
const { publicationManifest, previewSemanticHash } = require('../../BIO engine/scripts/lib/bio-publication.cjs');
const { decisionDigest } = require('../../BIO engine/scripts/lib/normalized-decision-history.cjs');
const { serializeReviewDecisionRegistryJSON } = require('../../BIO engine/BIO 相關模組/MC解析器模塊').dependencies;

const CAN = 'slimefun:CAN', TARGET = 'SF-Test/罐頭.md';
const DECISIONS = 'BIO-相關介面/BIO Review Decisions.json', REVIEW = 'BIO-相關介面/BIO Recipe Review.md';
const HISTORY = '開發資料/review/normalized-decision-history';
const mapping = '<!-- obsf:formal-bio-roots:start -->\n| MC-物品資料庫 | true | true |\n| SF-Test | true | true |\n<!-- obsf:formal-bio-roots:end -->\n' +
    '<!-- obsf:provider-headings:start -->\n| SF-Test | slimefun4 | Slimefun4 | true |\n<!-- obsf:provider-headings:end -->\n' +
    '<!-- obsf:machine-dictionary:start -->\n| machine_id | machine | enabled |\n| --- | --- | --- |\n| TEST | 無/手動 | true |\n<!-- obsf:machine-dictionary:end -->\n' +
    '| provider | machine | section | enabled |\n| --- | --- | --- | --- |\n| Slimefun4 | 無/手動 | 常規 | true |\n';
const recipe = (recipeId, qty, output = 8) => ({ recipeId, sourceType: 'TEST', section: '常規', machine: '無/手動', output,
    ingredients: [{ kind: 'item', id: 'minecraft:iron_ingot', qty }], status: 'OK', warnings: [], source: { file: 'Setup.java', line: 2 } });
const source = (...recipes) => ({ schema: 'OB-SF Normalized Recipe V1', provider_id: 'slimefun4',
    source: { repository: 'Slimefun/Slimefun4', commit: '5374034c8713248909e60e6855c6f745fd7ca676' },
    items: [{ id: CAN, name: 'Tin Can', recipes }] });
const decide = (registry, extra = {}) => ({ [CAN]: { fingerprint: registry.fingerprint, provider_id: 'slimefun4', name: '罐頭',
    folder: 'SF-Test', external: false, obtainment: '', recipeId: 'recipe-a', reviewed: true, ...extra } });

function fixture(t) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'obsf-p5-closure-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const file = relative => path.join(root, relative);
    const f = { root, exists: relative => fs.existsSync(file(relative)), read: relative => fs.readFileSync(file(relative), 'utf8'),
        write(relative, text) { fs.mkdirSync(path.dirname(file(relative)), { recursive: true }); fs.writeFileSync(file(relative), text); } };
    for (const args of [['init', '-b', 'codex/test'], ['config', 'user.name', 'BIO test'], ['config', 'user.email', 'bio@example.invalid'],
        ['config', 'core.autocrlf', 'false'], ['commit', '--allow-empty', '-m', 'fixture']])
        assert.equal(spawnSync('git', args, { cwd: root, windowsHide: true }).status, 0);
    f.write('Recipe Mapping Draft.md', mapping);
    f.write('MC-物品資料庫/鐵錠.md', '---\ntype: mc-item\nid: IRON_INGOT\nminecraft_id: minecraft:iron_ingot\n---\n# 合成/取得\n### 外部取得\n<!-- preferred -->\n- 採集：測試。\n');
    f.decisions = normalizedTargets => f.write(DECISIONS,
        serializeReviewDecisionRegistryJSON({ schemaVersion: 1, targets: {}, revocations: [], normalizedTargets }));
    f.saved = () => JSON.parse(f.read(DECISIONS)).normalizedTargets;
    f.generate = (registry, stamp, extra) => generateNormalizedBatch(root, registry, decide(registry, extra), { write: true, stamp });
    f.accept = batch => {
        for (const preview of batch.previews) f.write(preview, f.read(preview).replace(/^#(?:未人工檢查|更新需人工解析)\r?\n/gm, ''));
        const pending = scanPublication(root, batch.manifest);
        if (!pending.materialReport || !/^- \[ \].*obsf:accept-preview/m.test(f.read(pending.materialReport))) return pending;
        f.write(pending.materialReport, f.read(pending.materialReport).replace(/^- \[ \](.*obsf:accept-preview .*)$/gm, '- [x]$1'));
        return { ...scanPublication(root, batch.manifest), pending };
    };
    f.publish = batch => {
        const scan = f.accept(batch);
        assert.equal(scan.status, 'READY', JSON.stringify(scan.diagnostics));
        publishBIOBatch(root, batch.manifest, { central: true, write: true });
        return scan;
    };
    f.cli = (normalized, action, ...args) => {
        const script = path.resolve(__dirname, '../../BIO engine/scripts/ob-cli.cjs');
        const process = { argv: [globalThis.process.execPath, script, 'review', action, ...(normalized ? ['--normalized=' + normalized] : []), ...args] };
        const out = [], log = message => out.push(message);
        vm.runInNewContext(fs.readFileSync(script, 'utf8'), { __dirname: path.join(root, 'BIO engine', 'scripts'),
            require: createRequire(script), Buffer, process, console: { log, error: log } }, { filename: script });
        return { status: process.exitCode ?? 0, output: out.join('\n') };
    };
    return f;
}
const routesIn = text => reader.parseBIO(text).recipes;

test('a published BIO whose receipts are missing is not given a second copy of the same route', t => {
    const f = fixture(t), registry = normalizedSource(source(recipe('recipe-a', 4), recipe('recipe-b', 2)));
    f.publish(f.generate(registry, 'first'));
    const formal = f.read(TARGET);
    fs.rmSync(path.join(f.root, '開發資料/review/bio-publications'), { recursive: true });
    assert.deepEqual(f.generate(registry, 'same').unchanged, [CAN]);

    const wider = normalizedSource(source(recipe('recipe-a', 4), recipe('recipe-b', 2), recipe('recipe-c', 1)));
    const batch = f.generate(wider, 'wider');
    assert.equal(routesIn(f.read(batch.previews[0])).length, 3);
    assert.deepEqual(batch.routeDifferences.filter(row => row.status === 'CANDIDATE_ADDITION').map(row => row.recipeId), ['recipe-c']);
    f.publish(batch);
    assert.equal(routesIn(f.read(TARGET)).length, 3);
    assert.equal(routesIn(f.read(TARGET)).filter(route => route.preferred)[0].ingredients[0].qty, 4);
    assert.ok(routesIn(formal).every(old => routesIn(f.read(TARGET)).some(route => route.key === old.key)));
});

test('a renamed source recipe ID with the same content keeps one route and records the binding', t => {
    const f = fixture(t);
    f.publish(f.generate(normalizedSource(source(recipe('recipe-a', 4), recipe('recipe-old', 2))), 'first'));
    const renamed = normalizedSource(source(recipe('recipe-a', 4), recipe('recipe-new', 2), recipe('recipe-c', 1)));
    const batch = f.generate(renamed, 'renamed');
    assert.equal(routesIn(f.read(batch.previews[0])).length, 3);
    assert.deepEqual(batch.routeDifferences.find(row => row.status === 'EXISTING_ROUTE_REBOUND'), {
        itemId: CAN, provider: 'slimefun4', recipeId: 'recipe-new', previousRecipeId: 'recipe-old',
        status: 'EXISTING_ROUTE_REBOUND', existingRoutesRetained: true });
    f.publish(batch);
    assert.deepEqual(f.generate(renamed, 'again').unchanged, [CAN]);
});

test('a formal route missing from the new source is retained, diagnosed and approved by hand', t => {
    const f = fixture(t);
    f.publish(f.generate(normalizedSource(source(recipe('recipe-a', 4), recipe('recipe-b', 2))), 'first'));
    const manual = f.read(TARGET).replace('# 用途\n', '# 用途\n\n人工攻略 ![[圖.png]]\n');
    f.write(TARGET, manual);

    const smaller = normalizedSource(source(recipe('recipe-b', 2)));
    const quiet = f.generate(smaller, 'smaller', { recipeId: 'recipe-b' });
    assert.deepEqual(quiet.unchanged, []);
    assert.equal(routesIn(f.read(quiet.previews[0])).length, 2);
    f.write(quiet.previews[0], f.read(quiet.previews[0]).replace(/^#(?:未人工檢查|更新需人工解析)\r?\n/gm, ''));
    const reduced = scanPublication(f.root, quiet.manifest);
    assert.equal(reduced.status, 'REVIEW');
    assert.ok(reduced.diagnostics.some(issue => issue.code === 'EXISTING_ROUTE_NOT_IN_SOURCE'));
    assert.equal(f.read(TARGET), manual);
    const missing = quiet.routeDifferences.find(row => row.status === 'EXISTING_ROUTE_NOT_IN_SOURCE');
    assert.equal(missing.recipeId, 'recipe-a');
    assert.equal(missing.preferred, true);

    const batch = f.generate(normalizedSource(source(recipe('recipe-b', 2), recipe('recipe-c', 1))), 'changed', { recipeId: 'recipe-b' });
    const preview = f.read(batch.previews[0]);
    assert.equal(routesIn(preview).length, 3);
    assert.equal(routesIn(preview).find(route => route.preferred).ingredients[0].qty, 4);
    assert.match(preview, /人工攻略 !\[\[圖\.png\]\]/);
    const scan = f.accept(batch);
    assert.ok(scan.pending.diagnostics.some(issue => issue.code === 'EXISTING_ROUTE_NOT_IN_SOURCE'));
    assert.match(f.read(scan.materialReport), /EXISTING_ROUTE_NOT_IN_SOURCE.*Preferred/);
    assert.equal(f.read(TARGET), manual);
    f.publish(batch);
    assert.equal(routesIn(f.read(TARGET)).length, 3);
});

test('changed content under one recipe ID stops the target and shows both versions', t => {
    const f = fixture(t);
    f.publish(f.generate(normalizedSource(source(recipe('recipe-a', 4))), 'first'));
    const formal = f.read(TARGET);
    assert.throws(() => f.generate(normalizedSource(source(recipe('recipe-a', 4, 6))), 'changed'),
        error => /配方內容已變更/.test(error.message) && /output 8\/批/.test(error.message) && /output 6\/批/.test(error.message));
    assert.equal(f.read(TARGET), formal);
    assert.equal(f.exists('@自動化BIO Preview/batch/normalized-changed'), false);
});

test('recalculate on another source never drops saved stage choices without an explicit clear', t => {
    const f = fixture(t);
    const oldPath = '參考資料/old Normalized Recipes.json', newPath = '參考資料/new Normalized Recipes.json';
    const old = source(recipe('recipe-a', 4), recipe('recipe-b', 2));
    f.write(oldPath, JSON.stringify(old));
    f.write(newPath, JSON.stringify(source(recipe('recipe-a', 4), recipe('recipe-b', 2), recipe('recipe-c', 1))));
    f.decisions(decide(normalizedSource(old), { stageRecipeIds: { early: 'recipe-b', late: 'recipe-b' }, sourcePath: oldPath }));
    const before = f.read(DECISIONS);

    assert.equal(f.cli(newPath, 'start', '--target=' + CAN).status, 0);
    assert.match(f.read(REVIEW), /^- 既有前期預設：recipe-b/m);
    const filled = f.read(REVIEW).replace(/^- 中文名稱：.*$/m, '- 中文名稱：罐頭').replace(/^- 正式資料夾：.*$/m, '- 正式資料夾：SF-Test')
        .replace('- [ ] `recipe-a`', '- [x] `recipe-a`');
    f.write(REVIEW, filled);
    const blocked = f.cli(newPath, 'recalculate');
    assert.equal(blocked.status, 3, blocked.output);
    assert.match(blocked.output, /前期預設.*recipe-b[\s\S]*後期預設.*recipe-b/);
    assert.equal(f.read(DECISIONS), before);

    f.write(REVIEW, filled.replace(/^(- 外部取得說明：.*)$/m, '$1\n- 前期預設：recipe-b\n- 後期預設：:clear'));
    const saved = f.cli(newPath, 'recalculate');
    assert.equal(saved.status, 0, saved.output);
    assert.deepEqual(f.saved()[CAN].stageRecipeIds, { early: 'recipe-b' });
    const [name] = fs.readdirSync(path.join(f.root, HISTORY));
    const record = JSON.parse(f.read(HISTORY + '/' + name));
    assert.equal(record.action, 'recalculate');
    assert.deepEqual(record.previous, JSON.parse(before).normalizedTargets[CAN]);
    assert.deepEqual(record.next, f.saved()[CAN]);

    assert.equal(f.cli(newPath, 'recalculate').status, 0);
    assert.equal(fs.readdirSync(path.join(f.root, HISTORY)).length, 1);
});

test('the review form writes a stage clear as an explicit choice', () => {
    const registry = normalizedSource(source(recipe('recipe-a', 4), recipe('recipe-b', 2)));
    const roots = [{ folder: 'SF-Test', recursive: true }];
    const draft = renderNormalizedReview(registry, decide(registry, { stageRecipeIds: { early: 'recipe-b' } }));
    const values = { name: '罐頭', folder: 'SF-Test', obtainment: '', route: 'recipe-a' };
    const opened = readDraft(draft);
    assert.deepEqual(opened.priorStages, { early: 'recipe-b' });
    const cleared = saveDraft(draft, opened, { ...values, stageRecipeIds: { early: ':clear' } }, roots);
    assert.deepEqual(readDraft(cleared).stageRecipeIds, { early: ':clear' });
    const parsed = parseNormalizedReview(cleared, registry, roots);
    assert.deepEqual(parsed.pending, []);
    assert.equal(parsed.decisions[CAN].stageRecipeIds, undefined);
    const external = saveDraft(draft, opened, { ...values, obtainment: '商人交易', route: ':external', stageRecipeIds: { early: ':clear' } }, roots);
    assert.equal(parseNormalizedReview(external, registry, roots).decisions[CAN].external, true);
    assert.throws(() => saveDraft(draft, opened, { ...values, route: ':external', stageRecipeIds: { early: 'recipe-b' } }, roots), /清除階段預設/);
});

test('revoking a decision keeps the revoked content in the history folder', t => {
    const f = fixture(t), file = '參考資料/old Normalized Recipes.json';
    const registry = normalizedSource(source(recipe('recipe-a', 4)));
    f.write(file, JSON.stringify(source(recipe('recipe-a', 4))));
    f.decisions(decide(registry));
    const previous = f.saved()[CAN];
    assert.equal(f.cli(file, 'revoke', CAN).status, 1);
    f.write('開發資料/review/bio-normalized-review.json', JSON.stringify({ normalized: file, fingerprint: registry.fingerprint }));
    const script = path.resolve(__dirname, '../../BIO engine/scripts/ob-cli.cjs');
    const process = { argv: [globalThis.process.execPath, script, 'review', 'revoke', CAN] };
    vm.runInNewContext(fs.readFileSync(script, 'utf8'), { __dirname: path.join(f.root, 'BIO engine', 'scripts'),
        require: createRequire(script), Buffer, process, console: { log() {}, error() {} } }, { filename: script });
    assert.equal(process.exitCode ?? 0, 0);
    assert.equal(f.saved()[CAN], undefined);
    const record = JSON.parse(f.read(HISTORY + '/' + fs.readdirSync(path.join(f.root, HISTORY))[0]));
    assert.equal(record.action, 'revoke');
    assert.deepEqual(record.previous, previous);
    assert.equal(record.next, null);
});

test('SCAN blocks a Preview whose own decision was revoked or changed, not unrelated decisions', t => {
    const f = fixture(t), registry = normalizedSource(source(recipe('recipe-a', 4), recipe('recipe-b', 2)));
    f.decisions(decide(registry));
    const batch = f.generate(registry, 'decided');
    assert.equal(f.accept(batch).status, 'READY');
    f.decisions({ ...decide(registry), 'slimefun:OTHER': { ...decide(registry)[CAN], name: '其他' } });
    assert.equal(scanPublication(f.root, batch.manifest).status, 'READY');
    const formal = { mode: 'preserve', path: TARGET, sha256: 'a'.repeat(64) };
    for (const changed of [{}, decide(registry, { recipeId: 'recipe-b' }), decide(registry, { reviewed: false }),
        decide(registry, { fingerprint: 'sha256:0' }), decide(registry, { stageRecipeIds: { early: 'recipe-b' } }),
        decide(registry, { clearedStages: ['early'] }), decide(registry, { preferredUpdate: formal })]) {
        f.decisions(changed);
        const scan = scanPublication(f.root, batch.manifest);
        assert.equal(scan.status, 'BLOCKED');
        assert.ok(scan.diagnostics.some(issue => issue.code === 'REVIEW_DECISION_CHANGED'));
        assert.throws(() => publishBIOBatch(f.root, batch.manifest, { central: true, write: true }));
        assert.equal(f.exists(TARGET), false);
    }
    f.decisions(decide(registry));
    assert.equal(scanPublication(f.root, batch.manifest).status, 'READY');
});

test('hand edits in a Preview survive SCAN and a later batch', t => {
    const f = fixture(t), registry = normalizedSource(source(recipe('recipe-a', 4), recipe('recipe-b', 2)));
    const batch = f.generate(registry, 'edited');
    const text = f.read(batch.previews[0]).replace('#需攻略補充\n', '').replace('# 用途\n\n- ', '# 用途\n\n手工補充');
    f.write(batch.previews[0], text);
    f.accept(batch);
    const edited = f.read(batch.previews[0]);
    assert.match(edited, /手工補充/);
    f.generate(registry, 'second');
    assert.equal(f.read(batch.previews[0]), edited);
});

test('the rendered form shows a saved stage and offers its clear even for an external route', async t => {
    const f = fixture(t), registry = normalizedSource(source(recipe('recipe-a', 4), recipe('recipe-b', 2)));
    let draft = renderNormalizedReview(registry, decide(registry, { fingerprint: 'sha256:0', stageRecipeIds: { early: 'recipe-b' } }));
    const controls = new Map(), buttons = new Map(), listeners = new Map();
    const element = (tag, options = {}) => ({ value: '', disabled: false, options: [], replaceChildren() {},
        createEl(child, childOptions = {}) {
            const result = element(child, childOptions);
            if (tag === 'label') controls.set(options.text.trim(), result);
            if (child === 'button') buttons.set(childOptions.text, result);
            if (child === 'option') this.options.push(childOptions.attr?.value);
            return result;
        },
        addEventListener(event, listener) { listeners.set(this, listener); } });
    const project = path.resolve(__dirname, '../..');
    const app = { vault: { adapter: { read: async file => fs.readFileSync(path.join(file.startsWith('BIO engine/') ? project : f.root, file), 'utf8') },
        getAbstractFileByPath: file => ({ path: file }), getAllLoadedFiles: () => [], getName: () => 'test',
        read: async () => draft, process: async (file, change) => (draft = change(draft)) } };
    await renderReviewForm(app, { current: () => undefined, el: () => element('div') }, 'slimefun4', null);
    const early = controls.get('前期預設'), route = controls.get('通用預設');
    assert.ok(early.options.includes(':clear'));
    assert.equal(controls.get('中期預設').options.includes(':clear'), false);
    assert.equal(early.value, '');
    Object.assign(controls.get('中文名稱'), { value: '罐頭' });
    Object.assign(controls.get('正式資料夾'), { value: 'SF-Test' });
    Object.assign(controls.get('外部取得說明'), { value: '商人交易' });
    route.value = ':external';
    listeners.get(route)();
    assert.equal(early.disabled, false);
    assert.equal(controls.get('中期預設').disabled, true);
    early.value = ':clear';
    await listeners.get(buttons.get('儲存審核草稿'))();
    assert.deepEqual(readDraft(draft).stageRecipeIds, { early: ':clear' });
    assert.equal(readDraft(draft).route, ':external');
    controls.clear();
    draft = renderNormalizedReview(registry, decide(registry, { clearedStages: ['mid'] }));
    await renderReviewForm(app, { current: () => undefined, el: () => element('div') }, 'slimefun4', null);
    assert.ok(controls.get('中期預設').options.includes(':clear'));
    assert.equal(controls.get('中期預設').value, ':clear');
});

const loseReceipts = f => fs.rmSync(path.join(f.root, '開發資料/review/bio-publications'), { recursive: true });
const untag = (f, batch) => { for (const preview of batch.previews) f.write(preview, f.read(preview).replace(/^#(?:未人工檢查|更新需人工解析)\r?\n/gm, '')); };
const codes = scan => scan.diagnostics.map(issue => issue.code);

function leafFixture(t) {
    const f = fixture(t), names = ['oak', 'spruce', 'birch'];
    const text = JSON.stringify({ values: names.map(name => 'minecraft:' + name + '_leaves') });
    f.write('參考資料/Minecraft/tags/block/leaves.json', text);
    for (const name of names) f.write('MC-物品資料庫/' + name + '.md', '---\ntype: mc-item\nid: ' + name.toUpperCase() + '_LEAVES\nminecraft_id: minecraft:' + name +
        '_leaves\n---\n# 合成/取得\n### 外部取得\n<!-- preferred -->\n- 採集：測試。\n');
    const tag = { tag: 'Tag.LEAVES', minecraftVersion: '1.21.11', count: 3, file: 'tags/block/leaves.json', sha256: createHash('sha256').update(text).digest('hex') };
    f.leaves = (prefix, qty, ...extra) => normalizedSource({ ...source(...names.map(name => ({ ...recipe(prefix + name, 1), machineId: 'slimefun:TEST', recipeKind: 'machine-default',
        ingredients: [{ kind: 'item', id: 'minecraft:iron_ingot', qty: 1 }, { kind: 'item', id: 'minecraft:' + name + '_leaves', qty }],
        machineEvidence: { registerSource: { file: 'Setup.java', line: 2 }, seconds: 10, guards: [], tag } })), ...extra), minecraftVersion: '1.21.11' });
    return f;
}

test('an alternatives route is recognised after lost receipts or renamed IDs whichever member is displayed first', t => {
    for (const prefix of ['leaf-', 'renamed-']) {
        const f = leafFixture(t), plain = recipe('recipe-b', 2);
        f.publish(f.generate(f.leaves('leaf-', 16, plain), 'first', { recipeId: 'leaf-spruce' }));
        assert.equal(routesIn(f.read(TARGET)).length, 2);
        assert.match(routesIn(f.read(TARGET)).find(route => route.preferred).ingredients[1].name, /spruce/);
        if (prefix === 'leaf-') loseReceipts(f);
        const batch = f.generate(f.leaves(prefix, 16, plain, recipe('recipe-c', 1)), 'second', { recipeId: 'recipe-b' });
        assert.equal(routesIn(f.read(batch.previews[0])).length, 3);
        assert.equal(batch.routeDifferences.some(row => row.status === 'EXISTING_ROUTE_NOT_IN_SOURCE'), false);
        f.publish(batch);
        const kept = routesIn(f.read(TARGET)).filter(route => route.ingredients.length === 2);
        assert.equal(kept.length, 1);
        assert.match(kept[0].ingredients[1].name, /spruce/);
        assert.equal(kept[0].preferred, true);
    }
});

test('alternatives with another quantity stay separate and an explicit different default is held', t => {
    const f = leafFixture(t), plain = recipe('recipe-b', 2);
    f.publish(f.generate(f.leaves('leaf-', 16, plain), 'first', { recipeId: 'leaf-spruce' }));
    assert.throws(() => f.generate(f.leaves('leaf-', 16, plain), 'kept', { recipeId: 'recipe-b', stageRecipeIds: { early: 'leaf-oak' } }), /擇一材料.*人工確認/);
    loseReceipts(f);
    const other = f.generate(f.leaves('leaf-', 8, plain), 'quantity', { recipeId: 'recipe-b' });
    assert.equal(routesIn(f.read(other.previews[0])).length, 3);
    assert.throws(() => f.generate(f.leaves('leaf-', 16, plain), 'default', { recipeId: 'recipe-b', stageRecipeIds: { early: 'leaf-oak' } }), /擇一材料.*人工確認/);
    assert.equal(f.exists('@自動化BIO Preview/batch/normalized-default'), false);
});

test('a retired route removed from the Preview needs approval and leaves its history in the receipt', t => {
    const f = fixture(t);
    f.publish(f.generate(normalizedSource(source(recipe('recipe-a', 4), recipe('recipe-b', 2))), 'first'));
    const formal = f.read(TARGET).replace('# 用途\n', '# 用途\n\n人工攻略 ![[圖.png]]\n');
    f.write(TARGET, formal);
    const smaller = normalizedSource(source(recipe('recipe-a', 4), recipe('recipe-c', 1)));
    const batch = f.generate(smaller, 'retire');
    untag(f, batch);
    const block = qty => new RegExp('- \\*\\*生產設備\\*\\*[^\\n]*\\n[^\\n]*\\(qty:: ' + qty + '\\)\\n[^\\n]*output[^\\n]*\\n');
    const draft = f.read(batch.previews[0]);
    f.write(batch.previews[0], draft.replace(block(1), ''));
    assert.equal(scanPublication(f.root, batch.manifest).status, 'BLOCKED');
    assert.ok(codes(scanPublication(f.root, batch.manifest)).includes('PREFLIGHT_BLOCKED'));

    f.write(batch.previews[0], draft.replace(block(2), ''));
    const pending = scanPublication(f.root, batch.manifest);
    assert.notEqual(pending.status, 'READY');
    assert.ok(codes(pending).includes('EXISTING_ROUTE_RETIRED'));
    assert.ok(codes(pending).includes('PREVIEW_CONTENT_MISSING'));
    assert.throws(() => publishBIOBatch(f.root, batch.manifest, { central: true, write: true }));
    assert.equal(f.read(TARGET), formal);
    f.write(pending.materialReport, f.read(pending.materialReport).replace(/^- \[ \](.*obsf:accept-preview .*)$/gm, '- [x]$1'));
    assert.equal(scanPublication(f.root, batch.manifest).status, 'READY');
    const published = publishBIOBatch(f.root, batch.manifest, { central: true, write: true });
    assert.deepEqual(routesIn(f.read(TARGET)).map(route => route.ingredients[0].qty), [4, 1]);
    assert.match(f.read(TARGET), /人工攻略 !\[\[圖\.png\]\]/);
    const receipt = JSON.parse(f.read(published.receipt));
    assert.ok(receipt.files[0].retiredRoutes?.length);
    assert.equal(receipt.files[0].retiredRoutes[0].recipeId, 'recipe-b');
    assert.equal(spawnSync('git', ['show', receipt.ref + ':' + TARGET], { cwd: f.root, encoding: 'utf8' }).stdout, formal);
    assert.deepEqual(f.generate(smaller, 'after').unchanged, [CAN]);
});

test('retiring one of two routes with the same content keeps the other route bound, also without receipts', t => {
    for (const lost of [false, true]) for (const kept of ['recipe-b1', 'recipe-b2']) {
        const f = fixture(t);
        f.publish(f.generate(normalizedSource(source(recipe('recipe-a', 4), recipe('recipe-b1', 2), recipe('recipe-b2', 2))), 'first'));
        if (lost) loseReceipts(f);
        const next = normalizedSource(source(recipe('recipe-a', 4), recipe(kept, 2)));
        const batch = f.generate(next, 'retire');
        f.write(batch.previews[0], f.read(batch.previews[0]).replace(/- \*\*生產設備\*\*[^\n]*\n[^\n]*\(qty:: 2\)\n[^\n]*output[^\n]*\n/, ''));
        f.publish(batch);
        assert.deepEqual(routesIn(f.read(TARGET)).map(route => route.ingredients[0].qty), [4, 2]);
        const same = f.generate(next, 'after');
        assert.deepEqual(same.unchanged, [CAN]);
        assert.deepEqual(same.routeDifferences, []);
    }
});

test('a stage marker follows a renamed or receipt-less route and unprovable stages hold only that item', t => {
    for (const lost of [false, true]) {
        const f = fixture(t), renamed = lost ? 'recipe-b' : 'recipe-b9';
        f.publish(f.generate(normalizedSource(source(recipe('recipe-a', 4), recipe('recipe-b', 2))), 'first', { stageRecipeIds: { early: 'recipe-b' } }));
        if (lost) loseReceipts(f);
        const batch = f.generate(normalizedSource(source(recipe('recipe-a', 4), recipe(renamed, 2), recipe('recipe-c', 1))), 'second',
            { stageRecipeIds: { early: renamed } });
        const routes = routesIn(f.read(batch.previews[0]));
        assert.equal(routes.length, 3);
        assert.deepEqual(routes.find(route => route.ingredients[0].qty === 2).preferredStages, ['early']);
    }
    const f = fixture(t), input = (...recipes) => ({ ...source(...recipes), items: [...source(...recipes).items, { id: 'slimefun:OTHER', name: 'Other', recipes: [recipe('recipe-o', 3)] }] });
    f.publish(f.generate(normalizedSource(input(recipe('recipe-a', 4), recipe('recipe-b', 2))), 'first', { stageRecipeIds: { early: 'recipe-b' } }));
    const formal = f.read(TARGET), registry = normalizedSource(input(recipe('recipe-a', 4), recipe('recipe-z', 7)));
    const decisions = { ...decide(registry, { stageRecipeIds: { early: 'recipe-z' } }),
        'slimefun:OTHER': { ...decide(registry)[CAN], name: '其他', recipeId: 'recipe-o' } };
    const batch = generateNormalizedBatch(f.root, registry, decisions, { write: true, stamp: 'mixed' });
    assert.deepEqual(batch.held.map(row => [row.itemId, row.status, row.stage, row.recipeId, row.existingRecipeId]),
        [[CAN, 'STAGE_PREFERRED_HOLD', 'early', 'recipe-z', ['recipe-b']]]);
    assert.equal(batch.previews.length, 1);
    assert.match(batch.previews[0], /其他--/);
    assert.equal(batch.routeDifferences.some(row => row.itemId === CAN), false);
    const scan = scanPublication(f.root, batch.manifest);
    assert.ok(scan.heldItems?.length);
    assert.equal(scan.heldItems[0].itemId, CAN);
    assert.match(f.read(scan.materialReport), /STAGE_PREFERRED_HOLD.*slimefun:CAN.*前期/);
    f.publish(batch);
    assert.equal(f.read(TARGET), formal);
});

test('changed content under one recipe ID holds that item and still generates the others', t => {
    const f = fixture(t), input = (...recipes) => ({ ...source(...recipes), items: [...source(...recipes).items, { id: 'slimefun:OTHER', name: 'Other', recipes: [recipe('recipe-o', 3)] }] });
    f.publish(f.generate(normalizedSource(input(recipe('recipe-a', 4), recipe('recipe-b', 2))), 'first', { stageRecipeIds: { early: 'recipe-b' } }));
    const formal = f.read(TARGET), registry = normalizedSource(input(recipe('recipe-a', 4), recipe('recipe-b', 7)));
    const decisions = { ...decide(registry, { stageRecipeIds: { early: 'recipe-b' } }),
        'slimefun:OTHER': { ...decide(registry)[CAN], name: '其他', recipeId: 'recipe-o' } };
    const batch = generateNormalizedBatch(f.root, registry, decisions, { write: true, stamp: 'content' });
    assert.deepEqual(batch.held.map(row => [row.itemId, row.status, row.recipeId]), [[CAN, 'RECIPE_CONTENT_HOLD', ['recipe-b']]]);
    assert.equal(batch.previews.length, 1);
    f.publish(batch);
    assert.equal(f.read(TARGET), formal);
});

test('clearing a stage goes through decision, Preview, SCAN and Publication before another route can take it', t => {
    const f = fixture(t), registry = normalizedSource(source(recipe('recipe-a', 4), recipe('recipe-b', 2)));
    f.publish(f.generate(registry, 'first', { stageRecipeIds: { early: 'recipe-b', late: 'recipe-b' } }));
    const formal = f.read(TARGET);
    const roots = [{ folder: 'SF-Test', recursive: true }];
    const review = renderNormalizedReview(registry, decide(registry, { stageRecipeIds: { early: 'recipe-b' } }))
        .replace(/^- 前期預設：recipe-b$/m, '- 前期預設：:clear');
    const cleared = parseNormalizedReview(review, registry, roots).decisions[CAN];
    assert.deepEqual(cleared.clearedStages, ['early']);
    assert.match(renderNormalizedReview(registry, { [CAN]: cleared }), /^- 前期預設：:clear$/m);
    const { clearedStages, ...plain } = cleared;
    assert.notEqual(decisionDigest(cleared), decisionDigest(plain));

    const batch = f.generate(registry, 'clear', { clearedStages: ['early'] });
    assert.equal(batch.previews.length, 1);
    assert.deepEqual(routesIn(f.read(batch.previews[0])).map(route => route.preferredStages || []), [[], ['late']]);
    untag(f, batch);
    const pending = scanPublication(f.root, batch.manifest);
    assert.equal(pending.status, 'REVIEW', JSON.stringify(pending.diagnostics));
    const change = pending.diagnostics.find(issue => issue.code === 'PREFERRED_CHANGE_REVIEW');
    assert.deepEqual(change.changes.map(value => value.stage), ['前期']);
    assert.equal(codes(pending).includes('PREVIEW_CONTENT_MISSING'), false);
    assert.throws(() => publishBIOBatch(f.root, batch.manifest, { central: true, write: true }));
    assert.equal(f.read(TARGET), formal);
    f.publish(batch);
    assert.deepEqual(routesIn(f.read(TARGET)).map(route => route.preferredStages || []), [[], ['late']]);
    assert.deepEqual(f.generate(registry, 'again', { clearedStages: ['early'] }).unchanged, [CAN]);

    const moved = f.generate(registry, 'set', { stageRecipeIds: { early: 'recipe-a' } });
    assert.deepEqual(routesIn(f.read(moved.previews[0])).map(route => route.preferredStages || []), [['early'], ['late']]);
    untag(f, moved);
    assert.ok(codes(scanPublication(f.root, moved.manifest)).includes('PREFERRED_CHANGE_REVIEW'));
});

test('a draft opened on an older decision cannot replace, clear or restore the current decision', t => {
    const f = fixture(t), file = '參考資料/old Normalized Recipes.json';
    f.write(file, JSON.stringify(source(recipe('recipe-a', 4), recipe('recipe-b', 2), recipe('recipe-c', 1))));
    const fill = (route, stage) => {
        let text = f.read(REVIEW).replace(/^- 中文名稱：.*$/m, '- 中文名稱：罐頭').replace(/^- 正式資料夾：.*$/m, '- 正式資料夾：SF-Test')
            .replace(/^- \[x\]/gm, '- [ ]').replace(/^- 前期預設：.*\n/gm, '').replace('- [ ] `' + route + '`', '- [x] `' + route + '`');
        if (stage) text = text.replace(/^(- 外部取得說明：.*)$/m, '$1\n- 前期預設：' + stage);
        f.write(REVIEW, text);
    };
    const ok = result => assert.equal(result.status, 0, result.output);
    const stale = () => {
        const before = f.read(DECISIONS), draft = f.read(REVIEW), result = f.cli(file, 'recalculate');
        assert.equal(result.status, 3, result.output);
        assert.match(result.output, /決策已變更、撤銷或無法確認[\s\S]*--backup-current/);
        assert.equal(f.read(DECISIONS), before);
        assert.equal(f.read(REVIEW), draft);
    };
    ok(f.cli(file, 'start', '--target=' + CAN));
    fill('recipe-a', 'recipe-b');
    f.write(REVIEW, f.read(REVIEW).replace(/^sourceDecision: .*\n/m, ''));
    const unbound = f.cli(file, 'recalculate');
    assert.equal(unbound.status, 3);
    assert.equal(f.exists(DECISIONS), false);
    ok(f.cli(file, 'start', '--target=' + CAN, '--backup-current'));
    fill('recipe-a', 'recipe-b');
    ok(f.cli(file, 'recalculate'));
    ok(f.cli(file, 'reopen', '--target=' + CAN, '--backup-current'));
    fill('recipe-a', ':clear');
    const old = f.read(REVIEW);
    fill('recipe-b', 'recipe-c');
    ok(f.cli(file, 'recalculate'));
    f.write(REVIEW, old);
    stale();
    assert.deepEqual(f.saved()[CAN].stageRecipeIds, { early: 'recipe-c' });
    assert.equal(f.cli(file, 'start', '--target=' + CAN).status, 1);
    assert.equal(f.read(REVIEW), old);
    ok(f.cli(file, 'start', '--target=' + CAN, '--backup-current'));
    assert.match(f.read(REVIEW), /^- 前期預設：recipe-c$/m);
    ok(f.cli(file, 'recalculate'));

    const history = path.join(f.root, HISTORY);
    const writeFile = fs.writeFileSync;
    t.mock.method(fs, 'writeFileSync', (target, ...rest) => {
        if (String(target).startsWith(history)) throw new Error('history is not writable');
        return writeFile(target, ...rest);
    });
    fill('recipe-a', 'recipe-c');
    const kept = f.read(DECISIONS);
    assert.equal(f.cli(file, 'recalculate').status, 1);
    assert.equal(f.read(DECISIONS), kept);
    t.mock.restoreAll();
    ok(f.cli(file, 'recalculate'));

    const current = JSON.parse(f.read(DECISIONS));
    delete current.normalizedTargets[CAN];
    f.write(DECISIONS, JSON.stringify(current));
    stale();
    assert.equal(f.saved()[CAN], undefined);
});

test('a draft stays stale after the decision returned to the same content', t => {
    const f = fixture(t), file = '參考資料/old Normalized Recipes.json';
    f.write(file, JSON.stringify(source(recipe('recipe-a', 4), recipe('recipe-b', 2), recipe('recipe-c', 1))));
    const pick = route => f.write(REVIEW, f.read(REVIEW).replace(/^- 中文名稱：.*$/m, '- 中文名稱：罐頭').replace(/^- 正式資料夾：.*$/m, '- 正式資料夾：SF-Test')
        .replace(/^- \[x\]/gm, '- [ ]').replace('- [ ] `' + route + '`', '- [x] `' + route + '`'));
    const ok = result => assert.equal(result.status, 0, result.output);
    const save = route => { pick(route); ok(f.cli(file, 'recalculate')); };
    const stale = (draft, route) => {
        const before = f.read(DECISIONS), current = f.read(REVIEW);
        f.write(REVIEW, draft);
        const result = f.cli(file, 'recalculate');
        assert.equal(result.status, 3, result.output);
        assert.equal(f.read(DECISIONS), before);
        assert.equal(f.cli(file, 'start', '--target=' + CAN).status, 1);
        assert.equal(f.saved()[CAN]?.recipeId, route);
        f.write(REVIEW, current);
    };
    ok(f.cli(file, 'start', '--target=' + CAN));
    pick('recipe-c');
    const beforeAny = f.read(REVIEW);
    f.write(HISTORY + '/2026-12-25T00-00-00-000Z-other.json', JSON.stringify({ target: 'slimefun:OTHER' }));
    save('recipe-a');
    pick('recipe-c');
    const old = f.read(REVIEW);
    save('recipe-b');
    save('recipe-a');
    stale(old, 'recipe-a');
    save('recipe-a');
    ok(f.cli(null, 'revoke', CAN));
    stale(beforeAny, undefined);
});

test('a READY Preview is refused after its decision was changed and changed back', t => {
    const f = fixture(t), file = '參考資料/old Normalized Recipes.json', raw = source(recipe('recipe-a', 4), recipe('recipe-b', 2));
    f.write(file, JSON.stringify(raw));
    const save = (route, ...open) => {
        assert.equal(f.cli(file, ...open).status, 0);
        f.write(REVIEW, f.read(REVIEW).replace(/^- 中文名稱：.*$/m, '- 中文名稱：罐頭').replace(/^- 正式資料夾：.*$/m, '- 正式資料夾：SF-Test')
            .replace(/^- \[x\]/gm, '- [ ]').replace('- [ ] `' + route + '`', '- [x] `' + route + '`'));
        assert.equal(f.cli(file, 'recalculate').status, 0);
    };
    const generate = stamp => generateNormalizedBatch(f.root, normalizedSource(raw), f.saved(), { write: true, stamp });
    save('recipe-a', 'start', '--target=' + CAN);
    const old = generate('old');
    assert.equal(f.accept(old).status, 'READY');
    f.write(HISTORY + '/2026-12-25T00-00-00-000Z-other.json', JSON.stringify({ target: 'slimefun:OTHER' }));
    assert.equal(scanPublication(f.root, old.manifest).status, 'READY');
    save('recipe-b', 'reopen', '--target=' + CAN, '--backup-current');
    save('recipe-a', 'reopen', '--target=' + CAN, '--backup-current');
    assert.throws(() => publishBIOBatch(f.root, old.manifest, { central: true, write: true }));
    assert.ok(scanPublication(f.root, old.manifest).diagnostics.some(issue => issue.code === 'REVIEW_DECISION_CHANGED'));
    const unbound = JSON.parse(f.read(old.manifest));
    delete unbound.reviewDecisions;
    f.write(old.manifest, JSON.stringify({ ...unbound, inputFingerprint: JSON.parse(f.read(generate('probe').manifest)).inputFingerprint }));
    assert.ok(scanPublication(f.root, old.manifest).diagnostics.some(issue => issue.code === 'REVIEW_BINDING_MISSING'));
    assert.equal(f.exists(TARGET), false);
    fs.rmSync(path.join(f.root, '@自動化BIO Preview/plugin'), { recursive: true });
    f.publish(generate('fresh'));
    assert.ok(f.exists(TARGET));
});

test('an altered decision binding never passes as an update that needs no decision', t => {
    const f = fixture(t), first = normalizedSource(source(recipe('recipe-a', 4), recipe('recipe-b', 2)));
    const attempt = (batch, change) => {
        const original = f.read(batch.manifest), manifest = JSON.parse(original);
        change(manifest);
        f.write(batch.manifest, JSON.stringify(manifest));
        const codes = scanPublication(f.root, batch.manifest).diagnostics.map(issue => issue.code);
        assert.throws(() => publishBIOBatch(f.root, batch.manifest, { central: true, write: true }));
        f.write(batch.manifest, original);
        return codes.includes('REVIEW_BINDING_MISSING');
    };
    const formalUpdate = manifest => { manifest.reviewDecisions[TARGET] = { itemId: CAN, mode: 'formal-update' }; };
    const changes = [formalUpdate, manifest => { manifest.reviewDecisions[TARGET].mode = 'formal-update'; },
        manifest => { manifest.reviewDecisions[TARGET].itemId = 'slimefun:OTHER'; }, manifest => { manifest.reviewDecisions[TARGET].mode = 'other'; },
        manifest => { delete manifest.reviewDecisions[TARGET].sha256; }, manifest => { delete manifest.reviewDecisions[TARGET]; }];
    f.decisions(decide(first));
    const created = f.generate(first, 'created');
    assert.equal(f.accept(created).status, 'READY');
    for (const change of changes) assert.equal(attempt(created, change), true, String(change));
    f.publish(created);

    const wider = normalizedSource(source(recipe('recipe-a', 4), recipe('recipe-b', 2), recipe('recipe-c', 1)));
    const formal = { path: TARGET, sha256: createHash('sha256').update(f.read(TARGET)).digest('hex') };
    const extra = { preferredUpdate: { mode: 'replace', ...formal }, recipeId: 'recipe-c' };
    f.decisions(decide(wider, extra));
    const replaced = f.generate(wider, 'replaced', extra);
    assert.equal(f.accept(replaced).status, 'READY');
    for (const change of changes) assert.equal(attempt(replaced, change), true, String(change));
    const reviewed = f.read(replaced.previews[0]);
    f.write(replaced.previews[0], reviewed.replace(/^preview_formal_sha256:.*\n/m, ''));
    assert.notEqual(f.read(replaced.previews[0]), reviewed);
    f.decisions({});
    assert.equal(attempt(replaced, formalUpdate), true);
    fs.rmSync(path.join(f.root, replaced.previews[0]));

    const staged = f.generate(wider, 'staged', { stageRecipeIds: { early: 'recipe-b' } });
    assert.equal(attempt(staged, formalUpdate), true);
    fs.rmSync(path.join(f.root, staged.previews[0]));

    const direct = generateNormalizedBatch(f.root, wider, {}, { write: true, stamp: 'direct', targets: [CAN], fromFormal: true });
    f.decisions({});
    assert.equal(f.accept(direct).status, 'READY');
    const recordFile = '開發資料/review/normalized-formal-updates/direct.json', record = JSON.parse(f.read(recordFile));
    assert.deepEqual(fs.readdirSync(path.dirname(path.join(f.root, recordFile))), ['direct.json']);
    for (const change of [{ schemaVersion: 2 }, { manifest: replaced.manifest }, { normalizedSourceSHA256: 'a'.repeat(64) }, { items: {} }, { items: { [TARGET]: 'slimefun:OTHER' } }]) {
        f.write(recordFile, JSON.stringify({ ...record, ...change }));
        assert.equal(attempt(direct, () => {}), true, JSON.stringify(change));
    }
    fs.rmSync(path.join(f.root, recordFile));
    assert.equal(attempt(direct, () => {}), true);
    f.write(recordFile, JSON.stringify(record));
    const evidence = JSON.parse(f.read('參考資料/OB-SF Normalized/direct.json'));
    f.write('參考資料/OB-SF Normalized/complete.json', JSON.stringify({ ...evidence, completeness: { status: 'COMPLETE' } }));
    const preview = f.read(direct.previews[0]);
    f.write(direct.previews[0], preview.replace(/^preview_evidence:.*$/m, 'preview_evidence: "參考資料/OB-SF Normalized/complete.json"'));
    assert.equal(attempt(direct, () => {}), true);
    f.write(direct.previews[0], preview.replace(/^preview_evidence:/m, 'preview_formal_sha256: "' + formal.sha256 + '"\npreview_evidence:'));
    assert.notEqual(f.read(direct.previews[0]), preview);
    assert.equal(attempt(direct, () => {}), true);
    f.write(direct.previews[0], preview);
    assert.equal(attempt(direct, manifest => { manifest.stageChanges = { [TARGET]: [{ stage: 'early', kind: 'set', routeId: 'recipe-b' }] }; }), true);
    const existing = f.read(TARGET);
    fs.rmSync(path.join(f.root, TARGET));
    assert.equal(attempt(direct, () => {}), true);
    f.write(TARGET, existing);
    f.publish(direct);
    assert.equal(routesIn(f.read(TARGET)).length, 3);
});

test('a Preview link must still lead to the only BIO of the source material or machine', t => {
    const page = (type, fields) => '---\ntype: ' + type + '\n' + fields + '\n---\n# 合成/取得\n### 外部取得\n<!-- preferred -->\n- 外部取得：測試。\n';
    const item = (id, qty) => ({ kind: 'item', id, qty }), plate = 'SF-Test/鐵板.md', copper = 'MC-物品資料庫/銅錠.md', wood = 'MC-物品資料庫/任意木材.md';
    const pages = { [plate]: page('sf-item', 'id: PLATE'), [copper]: page('mc-item', 'id: COPPER_INGOT\nminecraft_id: minecraft:copper_ingot'),
        [wood]: page('mc-item', 'id: PLANKS\nminecraft_tag: minecraft:planks\ntag_identity: minecraft:item_tag'), 'SF-Test/工作桌.md': page('sf-item', 'id: BENCH') };
    const iron = page('mc-item', 'id: IRON_INGOT\nminecraft_id: minecraft:iron_ingot'), stone = 'id: STONE\nminecraft_id: minecraft:stone';
    const made = (recipeId, ...ingredients) => ({ ...recipe(recipeId, 1), sourceType: 'BENCH', machine: undefined, machineId: 'slimefun:BENCH', ingredients });
    const plain = [made('recipe-a', item('minecraft:iron_ingot', 4), item('slimefun:PLATE', 2))];
    const second = [recipe('recipe-a', 4), made('recipe-b', item('slimefun:PLATE', 2))];
    const alternatives = [made('recipe-a', { kind: 'alternatives', qty: 3, alternatives: [item('minecraft:iron_ingot', 1), item('minecraft:copper_ingot', 1)] })];
    const tag = [made('recipe-a', { kind: 'tag', id: 'minecraft:planks', qty: 3 })];
    const cases = [[plain, {}], [second, {}], [alternatives, {}], [tag, {}], [plain, { 'SF-Test/甲.md': page('sf-item', 'id: SPARE'), 'SF-Test/乙.md': page('sf-item', 'id: SPARE') }],
        [plain, { [plate]: page('sf-item', 'id: OTHER') }, 'MATERIAL'], [plain, { [plate]: page('mc-item', stone) }, 'MATERIAL'],
        [plain, { [plate]: page('sf-item', 'id: OTHER\naliases:\n  - slimefun:PLATE') }, 'MATERIAL'], [plain, { [plate]: page('sf-item', 'id: plate') }, 'MATERIAL'],
        [plain, { [plate]: page('sf-item', 'id: PLATE\nminecraft_id: minecraft:stone') }, 'CONFLICT'],
        [plain, { [plate]: iron, 'MC-物品資料庫/鐵錠.md': pages[plate] }, 'MATERIAL'], [second, { [plate]: page('sf-item', 'id: OTHER') }, 'MATERIAL'],
        [alternatives, { [copper]: page('mc-item', stone) }, 'MATERIAL'], [tag, { [wood]: page('mc-item', 'id: PLANKS\nderived_group: obsf:planks\ntag_identity: obsf:derived_ingredient_group') }, 'MATERIAL'],
        [plain, { 'SF-Test/重複.md': pages[plate] }, 'DUPLICATE'], [second, { 'SF-Test/重複.md': pages[plate] }, 'DUPLICATE'], [plain, { 'SF-Test/重複.md': pages['SF-Test/工作桌.md'] }, 'DUPLICATE'],
        [second, { 'SF-Test/重複.md': pages['SF-Test/工作桌.md'] }, 'DUPLICATE'], [plain, { 'SF-Test/工作桌.md': page('sf-item', 'id: BENCH\nminecraft_id: minecraft:stone') }, 'MACHINE']];
    for (const [index, [recipes, changed, expected]] of cases.entries()) {
        const f = fixture(t), registry = normalizedSource(source(...recipes)), label = index + JSON.stringify(changed);
        f.write('Recipe Mapping Draft.md', mapping.replace('| TEST | 無/手動 | true |', '| TEST | 無/手動 | true |\n| BENCH | 工作桌 | true |')
            .replace('| Slimefun4 | 無/手動 | 常規 | true |', '| Slimefun4 | 無/手動 | 常規 | true |\n| Slimefun4 | 工作桌 | 常規 | true |'));
        for (const [file, text] of Object.entries(pages)) f.write(file, text);
        f.decisions(decide(registry));
        const batch = f.generate(registry, 'links');
        for (const [file, text] of Object.entries(changed)) f.write(file, text);
        const scan = f.accept(batch);
        assert.equal(scan.status, expected ? 'BLOCKED' : 'READY', label + JSON.stringify(codes(scan)));
        if (!expected) continue;
        const accepted = { MATERIAL: ['NORMALIZED_MATERIAL_LINK_MISMATCH'], CONFLICT: ['NORMALIZED_MATERIAL_LINK_MISMATCH', 'UNRESOLVED_MATERIAL'],
            MACHINE: ['NORMALIZED_MACHINE_LINK_MISMATCH'], DUPLICATE: ['DUPLICATE_ID'] }[expected];
        assert.ok(codes(scan).some(code => accepted.includes(code)), label + JSON.stringify(codes(scan)));
        assert.throws(() => publishBIOBatch(f.root, batch.manifest, { central: true, write: true }));
        assert.equal(f.exists(TARGET), false);
    }
});

function linkedFixture(t, recipes) {
    const f = fixture(t), page = (type, fields) => '---\ntype: ' + type + '\n' + fields + '\n---\n# 合成/取得\n### 外部取得\n<!-- preferred -->\n- 外部取得：測試。\n';
    f.write('Recipe Mapping Draft.md', mapping.replace('| TEST | 無/手動 | true |', '| TEST | 無/手動 | true |\n| BENCH | 工作桌 | true |')
        .replace('| Slimefun4 | 無/手動 | 常規 | true |', '| Slimefun4 | 無/手動 | 常規 | true |\n| Slimefun4 | 工作桌 | 常規 | true |'));
    const ingot = id => page('mc-item', 'id: ' + id.toUpperCase() + '_INGOT\nminecraft_id: minecraft:' + id + '_ingot');
    const paths = { iron: 'MC-物品資料庫/鐵錠.md', gold: 'MC-物品資料庫/金錠.md', copper: 'MC-物品資料庫/銅錠.md' };
    for (const [id, file] of Object.entries(paths)) f.write(file, ingot(id));
    f.write('SF-Test/鐵板.md', page('sf-item', 'id: PLATE'));
    f.write('SF-Test/工作桌.md', page('sf-item', 'id: BENCH'));
    const registry = normalizedSource(source(...recipes));
    f.decisions(decide(registry));
    const rejects = (batch, expected, label) => {
        const scan = f.accept(batch);
        assert.equal(scan.status, 'BLOCKED', label);
        assert.ok(codes(scan).some(code => expected.includes(code)), label + JSON.stringify(codes(scan)));
        assert.throws(() => publishBIOBatch(f.root, batch.manifest, { central: true, write: true }));
        assert.equal(f.exists(TARGET), false, label);
    };
    return { f, page, ingot, paths, registry, rejects, batch: () => f.generate(registry, 'links') };
}

test('the short and the full Slimefun ID are one identity for materials, machines and products', t => {
    const plate = { ...recipe('recipe-a', 1), sourceType: 'BENCH', machine: undefined, machineId: 'slimefun:BENCH',
        ingredients: [{ kind: 'item', id: 'slimefun:PLATE', qty: 2 }] };
    for (const preferred of [true, false]) for (const id of ['slimefun:PLATE', 'slimefun:BENCH', 'PLATE', 'BENCH']) {
        const { f, page, rejects, batch } = linkedFixture(t, preferred ? [plate] : [recipe('recipe-a', 4), { ...plate, recipeId: 'recipe-b' }]), made = batch();
        f.write('SF-Test/重複.md', page('sf-item', 'id: ' + id));
        rejects(made, ['DUPLICATE_ID'], id);
    }
    for (const id of ['CAN', 'slimefun:CAN']) {
        const { f, page, rejects, batch } = linkedFixture(t, [plate]), made = batch();
        f.write('SF-Test/重複.md', page('sf-item', 'id: ' + id));
        rejects(made, ['PREFLIGHT_BLOCKED'], id);
        assert.match(scanPublication(f.root, made.manifest).diagnostics[0].message, /正式身份位置已變更/);
    }
    const { f, page, batch, registry } = linkedFixture(t, [plate]);
    f.write('SF-Test/鐵板.md', page('sf-item', 'id: slimefun:PLATE'));
    f.write('SF-Test/工作桌.md', page('sf-item', 'id: slimefun:BENCH'));
    f.write('SF-Test/甲.md', page('sf-item', 'id: SPARE'));
    const made = batch();
    f.write('SF-Test/乙.md', page('sf-item', 'id: slimefun:SPARE'));
    f.publish(made);
    fs.rmSync(path.join(f.root, 'SF-Test/乙.md'));
    f.write(TARGET, f.read(TARGET).replace(/^id: .*$/m, 'id: slimefun:CAN'));
    const wider = normalizedSource(source(plate, { ...plate, recipeId: 'recipe-b', output: 3 }));
    f.decisions(decide(wider));
    f.publish(f.generate(wider, 'full'));
    assert.equal(routesIn(f.read(TARGET)).length, 2);
    assert.match(f.read(TARGET), /^id: "?slimefun:CAN"?$/m);
    assert.notEqual(registry.fingerprint, wider.fingerprint);
});

test('fixed materials and alternative groups are compared by identity with its quantity, never by position', t => {
    const item = (id, qty) => ({ kind: 'item', id: 'minecraft:' + id + '_ingot', qty });
    const any = (qty, ...alternatives) => ({ kind: 'alternatives', qty, alternatives });
    const made = (...ingredients) => [{ ...recipe('recipe-a', 7), ingredients: [{ kind: 'item', id: 'slimefun:PLATE', qty: 7 }] }, { ...recipe('recipe-b', 1), ingredients }];
    const first = any(1, item('iron', 1), item('gold', 3)), second = any(2, item('iron', 1), item('copper', 2)), fixed = item('iron', 5);
    const swap = (a, b) => ({ f, paths, ingot }) => { f.write(paths[a], ingot(b)); f.write(paths[b], ingot(a)); };
    const edit = (from, to) => ({ f }, batch) => {
        const text = f.read(batch.previews[0]);
        assert.equal(text.split(from).length, 2, from);
        f.write(batch.previews[0], text.replace(from, () => to));
    };
    const row = (name, qty, depth = 1) => '\t'.repeat(depth) + '- [item:: [[MC-物品資料庫/' + name + '|' + name + ']]]' + (qty ? ' (qty:: ' + qty + ')' : '') + '\n';
    const group = qty => '\t- **擇一材料** (qty:: ' + qty + ')\n';
    const none = () => {}, permutations = [[first, second, fixed], [first, fixed, second], [second, first, fixed], [second, fixed, first], [fixed, first, second], [fixed, second, first]];
    const valid = [...permutations.map(value => [value, none]), [[first, first], none], [[fixed, item('iron', 2)], none], [[any(2, item('iron', 3)), fixed], none],
        [[item('iron', 2), item('gold', 2)], swap('iron', 'gold')], [[any(1, item('iron', 2), item('gold', 2))], swap('iron', 'gold')]];
    const invalid = [[[any(2, item('iron', 1)), item('gold', 2)], swap('iron', 'gold')], [[item('gold', 2), any(2, item('iron', 1))], swap('iron', 'gold')], [[first], swap('iron', 'gold')], [[first, second], swap('gold', 'copper')], [[fixed, item('gold', 2)], swap('iron', 'gold')], [[item('iron', 1), item('iron', 2), item('gold', 2)], swap('iron', 'gold')], [[any(1, item('iron', 1), item('gold', 1)), fixed], swap('iron', 'gold')],
        [[any(1, item('iron', 1), item('copper', 1)), any(2, item('gold', 1), item('copper', 1))], swap('iron', 'gold')], ...permutations.map(value => [value, swap('iron', 'gold')]),
        [[first], edit(row('金錠', 3, 2), row('金錠', 2, 2))], [[first], edit(row('金錠', 3, 2), row('金錠', 0, 2))], [[first], edit(row('金錠', 3, 2), '')],
        [[first], edit(row('金錠', 3, 2), row('金錠', 3, 2) + row('銅錠', 0, 2))], [[first], edit(group(1), group(2))],
        [[first, fixed], edit(group(1) + row('鐵錠', 0, 2) + row('金錠', 3, 2) + row('鐵錠', 5), group(5) + row('鐵錠', 0, 2) + row('金錠', 3, 2) + row('鐵錠', 1))],
        [[first, fixed], edit(row('鐵錠', 5), '')], [[fixed], edit(row('鐵錠', 5), row('鐵錠', 5) + row('金錠', 1))],
        [[first, second], edit(group(1), group(3))], [[any(2, item('iron', 3)), item('iron', 1)], edit(group(2), group(1))],
        [[first], edit(row('鐵錠', 0, 2) + row('金錠', 3, 2), '\t\t- [item:: minecraft:gold_ingot]\n' + row('鐵錠', 3, 2))], [[fixed], edit(row('鐵錠', 5), '\t<!-- except self -->\n' + row('鐵錠', 5))]];
    for (const [index, [ingredients, change]] of [...valid, ...invalid].entries()) {
        const linked = linkedFixture(t, made(...ingredients)), batch = linked.batch(), label = index + JSON.stringify(ingredients);
        change(linked, batch);
        if (index < valid.length) linked.f.publish(batch);
        else linked.rejects(batch, ['NORMALIZED_MATERIAL_LINK_MISMATCH', 'PREFLIGHT_BLOCKED'], label);
    }

    const planks = { kind: 'tag', id: 'minecraft:planks', values: ['minecraft:iron_ingot', 'minecraft:copper_ingot'], qty: 3 };
    for (const paged of [true, false]) {
        const { f, page, ingot, paths, rejects, batch } = linkedFixture(t, made(planks, fixed));
        if (paged) f.write('MC-物品資料庫/木材.md', page('mc-item', 'id: PLANKS\nminecraft_tag: minecraft:planks\ntag_identity: minecraft:item_tag'));
        const tagged = batch();
        assert.equal(f.read(tagged.previews[0]).includes('木材'), paged);
        assert.deepEqual(codes(f.accept(tagged)), []);
        if (!paged) f.write(paths.copper, ingot('stone'));
        if (paged) assert.equal(f.accept(tagged).status, 'READY');
        else rejects(tagged, ['NORMALIZED_MATERIAL_LINK_MISMATCH'], 'tag');
    }
    for (const missing of ['before', 'after']) {
        const { f, paths, batch } = linkedFixture(t, made(first));
        if (missing === 'before') fs.rmSync(path.join(f.root, paths.gold));
        const unlinked = batch();
        if (missing === 'after') fs.rmSync(path.join(f.root, paths.gold));
        const found = codes(f.accept(unlinked));
        assert.ok(found.includes(missing === 'before' ? 'RAW_ID_REVIEW' : 'UNRESOLVED_MATERIAL'), found.join());
        assert.equal(found.includes('NORMALIZED_MATERIAL_LINK_MISMATCH'), false);
    }

    const { f, registry, batch } = linkedFixture(t, made(first, second, fixed));
    f.publish(batch());
    const formal = f.read(TARGET), rows = group(1) + row('鐵錠', 0, 2) + row('金錠', 3, 2) + group(2) + row('鐵錠', 0, 2) + row('銅錠', 2, 2) + row('鐵錠', 5);
    assert.ok(formal.includes(rows));
    f.write(TARGET, formal.replace(rows, () => row('鐵錠', 5) + group(2) + row('銅錠', 2, 2) + row('鐵錠', 0, 2) + group(1) + row('金錠', 3, 2) + row('鐵錠', 0, 2)));
    loseReceipts(f);
    const wider = normalizedSource(source(...registry.items[0].recipes, { ...registry.items[0].recipes[0], recipeId: 'recipe-c', output: 2 }));
    f.decisions(decide(wider));
    f.publish(f.generate(wider, 'reordered'));
    assert.equal(routesIn(f.read(TARGET)).length, 3);
});

test('a converged Tag group is accepted in any row order and only with its exact members and materials', t => {
    const files = { iron: 'MC-物品資料庫/鐵錠.md', oak: 'MC-物品資料庫/oak.md', birch: 'MC-物品資料庫/birch.md' };
    for (const [a, b, expected] of [['oak', 'birch', false], ['iron', 'oak', true], ['iron', 'birch', true]]) {
        const f = leafFixture(t), registry = f.leaves('leaf-', 16);
        f.decisions(decide(registry, { recipeId: 'leaf-oak' }));
        const batch = f.generate(registry, 'leaves', { recipeId: 'leaf-oak' }), text = f.read(files[a]);
        f.write(files[a], f.read(files[b]));
        f.write(files[b], text);
        const scan = f.accept(batch);
        assert.equal(codes(scan).includes('NORMALIZED_TAG_GROUP_MISMATCH'), expected, a + b);
        assert.equal(scan.status, expected ? 'BLOCKED' : 'READY', a + b + JSON.stringify(codes(scan)));
        if (expected) assert.throws(() => publishBIOBatch(f.root, batch.manifest, { central: true, write: true }));
    }
    const f = leafFixture(t);
    f.publish(f.generate(f.leaves('leaf-', 16), 'first', { recipeId: 'leaf-oak' }));
    const formal = f.read(TARGET), [block, iron, group] = formal.match(/(^\t- \[item::[^\n]*鐵錠[^\n]*\n)(^\t- \*\*擇一材料\*\*[^\n]*\n(?:^\t\t- [^\n]*\n){3})/m);
    f.write(TARGET, formal.replace(block, () => group + iron));
    loseReceipts(f);
    f.publish(f.generate(f.leaves('leaf-', 16, recipe('recipe-c', 1)), 'reordered', { recipeId: 'leaf-oak' }));
    assert.equal(routesIn(f.read(TARGET)).length, 2);
});

test('reopening a review after its own publication takes the current formal BIO as the baseline', t => {
    const f = fixture(t), file = '參考資料/new Normalized Recipes.json';
    f.publish(f.generate(normalizedSource(source(recipe('recipe-a', 4), recipe('recipe-b', 2))), 'first'));
    const raw = source(recipe('recipe-a', 4), recipe('recipe-b', 2), recipe('recipe-c', 1));
    f.write(file, JSON.stringify(raw));
    const formalHash = () => createHash('sha256').update(f.read(TARGET)).digest('hex');
    const choose = (route, mode) => f.write(REVIEW, f.read(REVIEW).replace(/^- 通用預設處理：.*$/m, '- 通用預設處理：' + mode)
        .replace(/^- \[x\]/gm, '- [ ]').replace('- [ ] `' + route + '`', '- [x] `' + route + '`'));
    const generate = stamp => generateNormalizedBatch(f.root, normalizedSource(raw), f.saved(), { write: true, stamp });
    assert.equal(f.cli(file, 'start', '--target=' + CAN).status, 0);
    choose('recipe-c', 'replace');
    assert.equal(f.cli(file, 'recalculate').status, 0);
    const before = formalHash();
    f.publish(generate('replace'));
    assert.notEqual(formalHash(), before);
    assert.throws(() => generate('stale'), /重新開啟審核/);

    assert.equal(f.cli(file, 'recalculate').status, 3);
    assert.equal(f.cli(file, 'start', '--target=' + CAN).status, 1);
    assert.equal(f.cli(file, 'reopen', '--target=' + CAN).status, 1);
    assert.equal(f.saved()[CAN].preferredUpdate.sha256, before);
    assert.equal(f.cli(file, 'reopen', '--target=' + CAN, '--backup-current').status, 0);
    assert.equal(f.saved()[CAN].reviewed, false);
    assert.match(f.read(REVIEW), /正式 BIO 在上次審核後已變更/);
    assert.match(f.read(REVIEW), new RegExp('^- 通用預設處理：preserve\\n- 既有正式 BIO：.*\\n- 既有 BIO SHA256：' + formalHash() + '$', 'm'));
    assert.equal(f.cli(file, 'recalculate').status, 0);
    assert.deepEqual(f.saved()[CAN].preferredUpdate, { mode: 'preserve', path: TARGET, sha256: formalHash() });
    assert.deepEqual(generate('again').unchanged, [CAN]);
    assert.equal(routesIn(f.read(TARGET)).find(route => route.preferred).ingredients[0].qty, 1);
    assert.equal(f.cli(file, 'reopen', '--target=' + CAN).status, 0);
    assert.doesNotMatch(f.read(REVIEW), /正式 BIO 在上次審核後已變更/);
});

test('a Normalized Preview without its binding is accepted only while every recorded input is unchanged', t => {
    const f = fixture(t), registry = normalizedSource(source(recipe('recipe-a', 4)));
    f.decisions(decide(registry));
    const batch = f.generate(registry, 'legacy'), manifest = JSON.parse(f.read(batch.manifest));
    delete manifest.reviewDecisions;
    f.write(batch.manifest, JSON.stringify(manifest));
    assert.equal(f.accept(batch).status, 'READY');
    f.decisions({});
    const scan = scanPublication(f.root, batch.manifest);
    assert.equal(scan.status, 'BLOCKED');
    assert.ok(codes(scan).includes('REVIEW_BINDING_MISSING'));
    assert.throws(() => publishBIOBatch(f.root, batch.manifest, { central: true, write: true }));
    assert.equal(f.exists(TARGET), false);

    const from = generateNormalizedBatch(f.root, registry, decide(registry), { write: true, stamp: 'bound' });
    assert.equal(scanPublication(f.root, from.manifest).diagnostics.some(issue => /^REVIEW_(?:BINDING|DECISION)/.test(issue.code)), false);
    f.write(from.previews[0], f.read(from.previews[0]).replace(/^preview_registry_sha256: .*$/m, 'preview_registry_sha256: "' + 'b'.repeat(64) + '"'));
    assert.ok(codes(scanPublication(f.root, from.manifest)).includes('REVIEW_BINDING_MISSING'));
});

test('a from-formal update states that it uses no review decision and stays publishable', t => {
    const f = fixture(t);
    f.publish(f.generate(normalizedSource(source(recipe('recipe-a', 4))), 'first'));
    const wider = normalizedSource(source(recipe('recipe-a', 4), recipe('recipe-b', 2)));
    const batch = generateNormalizedBatch(f.root, wider, {}, { write: true, stamp: 'formal', targets: [CAN], fromFormal: true });
    assert.deepEqual(JSON.parse(f.read(batch.manifest)).reviewDecisions, { [TARGET]: { itemId: CAN, mode: 'formal-update' } });
    f.decisions(decide(wider));
    f.publish(batch);
    assert.equal(routesIn(f.read(TARGET)).length, 2);
});

test('Vanilla previews share the stale decision gate without being expired by unrelated reviews', t => {
    const f = fixture(t), folder = '@自動化BIO Preview/batch/vanilla', manifest = folder + '/BIO Publication.json';
    const stick = '---\ntype: mc-item\nid: STICK\nminecraft_id: minecraft:stick\n---\n# 合成/取得\n### 外部取得\n<!-- preferred -->\n- 採集：測試。\n';
    const target = (...decisions) => ({ sourceFingerprint: 'sha256:1', lockedBaseDecisions: decisions, lockedAmbiguityDecisions: [], baseReview: '', recipeReview: '' });
    const choice = candidateId => ({ ...target(), lockedAmbiguityDecisions: [{ groupId: 'g1', type: 'recipe', candidateId, subject: null }] });
    const save = (targets, revocations = [], normalizedTargets) => f.write(DECISIONS, JSON.stringify({ schemaVersion: 1, revocations, targets, ...(normalizedTargets ? { normalizedTargets } : {}) }));
    const revoke = (kind, key) => ({ kind, key, target: null, previousValue: key, status: 'ACTIVE', revokedAt: '2026-12-24T00:00:00.000Z' });
    const initial = { 'minecraft:stick': target(), 'minecraft:piston': choice('recipe-1') };
    f.write(folder + '/木棒.preview.md', stick);
    save(initial);
    f.write(manifest, JSON.stringify(publicationManifest(f.root, path.join(f.root, folder), [{ identity: 'minecraft:stick', kind: 'item',
        targetPath: 'MC-物品資料庫/木棒.md', previewFilename: '木棒.preview.md', linkFilenames: ['木棒.preview.md'], status: 'NEW', baselineSemantic: previewSemanticHash(stick) }])));
    const scan = () => scanPublication(f.root, manifest);
    assert.equal(scan().status, 'READY');
    for (const [targets, revocations] of [
        [{ ...initial, 'minecraft:stick': target({ itemId: 'minecraft:stick', kind: 'external' }) }, []],
        [{ 'minecraft:piston': choice('recipe-1') }, []],
        [initial, [revoke('base-item', 'minecraft:stick')]],
        [{ ...initial, 'minecraft:piston': choice('recipe-2') }, []],
        [initial, [revoke('ambiguity-group', 'g1')]]
    ]) {
        save(targets, revocations);
        const result = scan();
        assert.equal(result.status, 'BLOCKED');
        assert.ok(codes(result).includes('REVIEW_DECISION_CHANGED'));
        assert.throws(() => publishBIOBatch(f.root, manifest, { central: true, write: true }));
        assert.equal(f.exists('MC-物品資料庫/木棒.md'), false);
    }
    save({ ...initial, 'minecraft:chest': target({ itemId: 'minecraft:chest', kind: 'external' }) }, [], { 'slimefun:OTHER': { reviewed: true } });
    assert.equal(scan().status, 'READY');

    const legacy = JSON.parse(f.read(manifest));
    delete legacy.vanillaDecisions;
    f.write(manifest, JSON.stringify(legacy));
    assert.ok(codes(scan()).includes('REVIEW_BINDING_MISSING'));
    save(initial);
    assert.equal(scan().status, 'READY');
});

test('rebinding needs the same machine ID, uses each route once and reports an unlabelled duplicate', t => {
    const machine = (value, id) => ({ ...value, machineId: 'slimefun:' + id });
    const f = fixture(t);
    f.publish(f.generate(normalizedSource(source(recipe('recipe-a', 4), machine(recipe('recipe-b', 2), 'PRESS_A'))), 'first'));
    const other = f.generate(normalizedSource(source(recipe('recipe-a', 4), machine(recipe('recipe-b9', 2), 'PRESS_B'))), 'machine');
    assert.equal(other.previews.length, 1);
    assert.equal(routesIn(f.read(other.previews[0])).length, 3);
    assert.equal(other.routeDifferences.some(row => row.status === 'EXISTING_ROUTE_REBOUND'), false);

    const twin = fixture(t), twins = [recipe('recipe-a', 4), recipe('recipe-a9', 4), recipe('recipe-b', 2)];
    twin.publish(twin.generate(normalizedSource(source(...twins)), 'first'));
    loseReceipts(twin);
    const wider = twin.generate(normalizedSource(source(...twins, recipe('recipe-c', 1))), 'wider');
    assert.equal(routesIn(twin.read(wider.previews[0])).length, 4);
    assert.deepEqual(wider.routeDifferences.filter(row => row.status === 'EXISTING_ROUTE_REBOUND').map(row => row.recipeId), ['recipe-a', 'recipe-a9', 'recipe-b']);
    twin.publish(wider);
    assert.deepEqual(twin.generate(normalizedSource(source(...twins, recipe('recipe-c', 1))), 'again').unchanged, [CAN]);

    const plain = fixture(t), registry = normalizedSource(source(recipe('recipe-a', 4)));
    plain.publish(plain.generate(registry, 'first'));
    loseReceipts(plain);
    plain.write(TARGET, plain.read(TARGET).replace(/^##### Slimefun4\r?\n/m, ''));
    const unlabelled = plain.generate(registry, 'unlabelled');
    assert.ok(unlabelled.routeDifferences.some(row => row.status === 'EXISTING_ROUTE_PROVIDER_UNCONFIRMED' && row.recipeId === 'recipe-a'));
    assert.ok(codes(scanPublication(plain.root, unlabelled.manifest)).includes('EXISTING_ROUTE_PROVIDER_UNCONFIRMED'));
});
