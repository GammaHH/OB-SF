const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');
const { createRequire } = require('node:module');
const { normalizedSource, renderNormalizedReview, parseNormalizedReview } = require('../../BIO engine/scripts/lib/normalized-source.cjs');
const { readDraft, saveDraft, renderReviewForm } = require('../../BIO engine/normalized_review_form');
const { generateNormalizedBatch } = require('../../BIO engine/scripts/lib/normalized-bio-generator.cjs');
const { scanPublication, publishBIOBatch } = require('../../BIO engine/scripts/lib/bio-publication.cjs');
const reader = require('../../BIO engine/BIO 相關模組/搜尋介面模塊/bio_reader_v4');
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
        if (pending.status !== 'REVIEW') return pending;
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
        const process = { argv: [globalThis.process.execPath, script, 'review', action, '--normalized=' + normalized, ...args] };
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
    assert.deepEqual(quiet.unchanged, [CAN]);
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
    for (const changed of [{}, decide(registry, { recipeId: 'recipe-b' }), decide(registry, { reviewed: false })]) {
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
});
