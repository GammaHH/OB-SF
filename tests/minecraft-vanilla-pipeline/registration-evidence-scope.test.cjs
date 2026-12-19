const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { evidenceScope, scopeLine, dispatchCompatibility, compatibilityLine, UNVERIFIED } =
    require('../../BIO engine/scripts/lib/registration-evidence-scope.cjs');
const { normalizedSource, renderNormalizedReview, parseNormalizedReview } = require('../../BIO engine/scripts/lib/normalized-source.cjs');
const { generateNormalizedBatch } = require('../../BIO engine/scripts/lib/normalized-bio-generator.cjs');
const { readDraft } = require('../../BIO engine/normalized_review_form');
const { scanPublication, publishBIOBatch } = require('../../BIO engine/scripts/lib/bio-publication.cjs');
const reader = require('../../BIO engine/BIO 相關模組/搜尋介面模塊/bio_reader_v4');

const setup = 'io/github/thebusybiscuit/slimefun5/implementation/setup/SlimefunItemSetup.java';
const post = setup.replace('SlimefunItemSetup', 'PostSetup');
const proof = (line, seconds, ticks) => ({ phase: 'startup-postsetup', scope: 'registration-only', source: { file: post, line },
    sourceSeconds: seconds, ticks, captures: [{}, {}] });

const goldRecipe = (line = 337, machine = 'ELECTRIC_INGOT_FACTORY', ticks = 16) => ({
    recipeId: 'recipe-gold', sourceType: machine, section: null, machineId: 'slimefun:' + machine, recipeKind: 'machine-inherited',
    layout: 'unknown', output: 1, ingredients: [{ kind: 'item', id: 'slimefun:GOLD_DUST', qty: 1 }], status: 'REVIEW',
    warnings: ['來源與設定綁定為啟動註冊證據，配方執行及交付仍須審查。'],
    source: { file: setup, line: 809 }, additionalSources: [{ file: post, line }],
    machineEvidence: { runtimeRegistration: proof(line, 8, ticks), effectiveProcessingTicks: ticks } });
const nativeRecipe = () => ({ ...goldRecipe(), recipeId: 'recipe-native', machineEvidence: {
    dispatch: { file: post, line: 337 }, originRecipeId: 'recipe-origin', sourceEnabled: 'slimefun:SMELTERY',
    targetMachine: { file: setup, line: 1762 }, direction: 'forward', seconds: 8 } });
const plainRecipe = () => { const { machineEvidence, ...rest } = goldRecipe(); return { ...rest, recipeId: 'recipe-plain' }; };

test('only the exact P4 proof shape is registration-only; forged or unknown scopes never become verified', () => {
    assert.deepEqual(evidenceScope(plainRecipe()), { level: 'none', runtimeVerified: false, unverified: [] });
    assert.equal(evidenceScope(nativeRecipe()).level, 'none');
    const ok = evidenceScope(goldRecipe());
    assert.equal(ok.level, 'registration-only');
    assert.equal(ok.runtimeVerified, false);
    assert.deepEqual(ok.unverified, ['配方選擇', '材料消耗', '輸出交付']);
    for (const mutate of [p => { p.scope = 'runtime-verified'; }, p => { p.scope = 'runtime'; }, p => { delete p.scope; },
        p => { p.phase = 'runtime'; }, p => { delete p.phase; }]) {
        const recipe = goldRecipe();
        mutate(recipe.machineEvidence.runtimeRegistration);
        const scope = evidenceScope(recipe);
        assert.equal(scope.level, 'unrecognized');
        assert.equal(scope.runtimeVerified, false);
        assert.match(scopeLine(recipe), /無法辨識.*不是 Runtime Verified/);
    }
    for (const bad of [null, 'x', [], 0]) {
        const recipe = goldRecipe();
        recipe.machineEvidence.runtimeRegistration = bad;
        assert.equal(evidenceScope(recipe).level, 'unrecognized');
    }
    assert.equal(scopeLine(plainRecipe()), null);
    assert.equal(scopeLine(nativeRecipe()), null);
    assert.equal(evidenceScope(undefined).level, 'none');
});

test('scope line names the three unverified stages and denies Runtime Verified', () => {
    const line = scopeLine(goldRecipe());
    assert.match(line, /僅啟動註冊證據（registration-only）/);
    for (const stage of UNVERIFIED) assert.ok(line.includes(stage), stage);
    assert.match(line, /不等於 Runtime Verified/);
});

test('GOLD_4K routes expose only derivable native fields and list the rest as missing', () => {
    const forward = dispatchCompatibility(goldRecipe(337, 'ELECTRIC_INGOT_FACTORY_3', 2));
    assert.deepEqual(forward.derived, { dispatch: { file: post, line: 337 }, seconds: 8, direction: 'forward' });
    assert.deepEqual(forward.present, []);
    assert.deepEqual(forward.missing, ['originRecipeId', 'sourceEnabled', 'targetMachine']);
    assert.equal(forward.effectiveProcessingTicks, 2);
    const reverse = dispatchCompatibility(goldRecipe(338, 'ELECTRIC_INGOT_PULVERIZER', 6));
    assert.equal(reverse.derived.direction, 'reverse');
    assert.equal(reverse.effectiveProcessingTicks, 6);
    assert.match(compatibilityLine(goldRecipe()), /缺少 originRecipeId、sourceEnabled、targetMachine.*SlimefunItemSetup\.java:809 尚未解析，未補造/);
    assert.equal(dispatchCompatibility(goldRecipe(999)).derived.direction, undefined);
    assert.ok(dispatchCompatibility(goldRecipe(999)).missing.includes('direction'));
    const foreign = goldRecipe();
    foreign.machineEvidence.runtimeRegistration.source = { file: setup, line: 337 };
    assert.equal(dispatchCompatibility(foreign).derived.dispatch, undefined);
    assert.ok(dispatchCompatibility(foreign).missing.includes('dispatch'));
    assert.equal(dispatchCompatibility(nativeRecipe()), null);
    assert.equal(compatibilityLine(nativeRecipe()), null);
    assert.equal(compatibilityLine(plainRecipe()), null);
});

test('helpers never mutate recipes, IDs, quantities or ticks', () => {
    const recipe = goldRecipe();
    const before = structuredClone(recipe);
    scopeLine(recipe); compatibilityLine(recipe); dispatchCompatibility(recipe); evidenceScope(recipe);
    assert.deepEqual(recipe, before);
    assert.equal(recipe.status, 'REVIEW');
});

const registry = recipes => normalizedSource({ schema: 'OB-SF Normalized Recipe V1', provider_id: 'slimefun5',
    source: { repository: 'Slimefun5/Slimefun5', commit: 'x' },
    items: [{ id: 'slimefun:GOLD_4K', name: null, localizedName: '金錠 (4克拉)', warnings: [], recipes }] });

test('Review shows registration-only scope for P4 routes and leaves ordinary routes byte-identical', () => {
    const ordinary = registry([plainRecipe()]);
    const withMetadata = registry([nativeRecipe()]);
    const text = renderNormalizedReview(registry([goldRecipe(), plainRecipe(), nativeRecipe()]));
    const lines = text.split('\n');
    const block = id => lines.slice(lines.findIndex(line => line.includes('`' + id + '`')), lines.findIndex(line => line.includes('`' + id + '`')) + 8);
    assert.ok(block('recipe-gold').some(line => /證據範圍：僅啟動註冊證據（registration-only）.*不等於 Runtime Verified/.test(line)));
    assert.ok(block('recipe-gold').some(line => /路線欄位：缺少 originRecipeId/.test(line)));
    for (const id of ['recipe-plain', 'recipe-native']) {
        const nextRecipe = lines.findIndex(line => line.includes('`' + id + '`'));
        assert.ok(!lines.slice(nextRecipe, nextRecipe + 6).some(line => /證據範圍|路線欄位/.test(line)), id);
    }
    const stripped = text => text.split('\n').filter(line => !/^ {2}- (證據範圍|路線欄位)：/.test(line)).join('\n');
    for (const value of [ordinary, withMetadata]) assert.equal(renderNormalizedReview(value), stripped(renderNormalizedReview(value)));
    assert.ok(renderNormalizedReview(withMetadata).includes('recipe-native'));
});

test('Review round trip keeps the human approval requirement and the stored Recipe ID/quantity/ticks', () => {
    const value = registry([goldRecipe()]);
    const untouched = parseNormalizedReview(renderNormalizedReview(value), value, [{ folder: 'SF-Test', recursive: true }]);
    assert.deepEqual(untouched.decisions, {});
    assert.equal(untouched.pending.length, 1);
    const checked = renderNormalizedReview(value)
        .replace('- 中文名稱：金錠 (4克拉)', '- 中文名稱：金錠4K').replace('- 正式資料夾：', '- 正式資料夾：SF-Test')
        .replace('- [ ] `recipe-gold`', '- [x] `recipe-gold`');
    const approved = parseNormalizedReview(checked, value, [{ folder: 'SF-Test', recursive: true }]);
    assert.equal(approved.decisions['slimefun:GOLD_4K'].recipeId, 'recipe-gold');
    assert.equal(value.items[0].recipes[0].output, 1);
    assert.equal(value.items[0].recipes[0].machineEvidence.effectiveProcessingTicks, 16);
    assert.equal(value.items[0].recipes[0].status, 'REVIEW');
});

const mapping = '<!-- obsf:formal-bio-roots:start -->\n| MC-物品資料庫 | true | true |\n| SF-Test | true | true |\n<!-- obsf:formal-bio-roots:end -->\n' +
    '<!-- obsf:provider-headings:start -->\n| SF-Test | slimefun5 | Slimefun5 | true |\n<!-- obsf:provider-headings:end -->\n' +
    '<!-- obsf:machine-dictionary:start -->\n| machine_id | machine | enabled |\n| --- | --- | --- |\n' +
    '| ELECTRIC_INGOT_FACTORY | 電動鑄錠機 | true |\n<!-- obsf:machine-dictionary:end -->\n' +
    '| provider | machine | section | enabled |\n| --- | --- | --- | --- |\n| Slimefun5 | 電動鑄錠機 | 常規 | true |\n';

function generate(t, recipes) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'obsf-evidence-scope-'));
    t.after(() => { assert.equal(path.dirname(root), path.resolve(os.tmpdir())); fs.rmSync(root, { recursive: true, force: true }); });
    const write = (relative, text) => { const file = path.join(root, relative); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
    const git = (...args) => { const run = spawnSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true }); assert.equal(run.status, 0, run.stderr); };
    git('init', '-b', 'codex/test'); git('config', 'user.name', 'BIO test'); git('config', 'user.email', 'bio@example.invalid');
    write('sentinel.txt', 'unchanged'); git('add', 'sentinel.txt'); git('commit', '-m', 'fixture');
    write('Recipe Mapping Draft.md', mapping);
    write('MC-物品資料庫/金粉.md', '---\ntype: sf-item\nid: GOLD_DUST\n---\n# 合成/取得\n### 外部取得\n<!-- preferred -->\n- 採集：測試。\n');
    write('SF-Test/電動鑄錠機.md', '---\ntype: sf-item\nid: ELECTRIC_INGOT_FACTORY\n---\n# 合成/取得\n### 外部取得\n<!-- preferred -->\n- 採集：測試。\n');
    const value = registry(recipes);
    const decisions = { 'slimefun:GOLD_4K': { fingerprint: value.fingerprint, name: '金錠4K', folder: 'SF-Test',
        recipeId: recipes[0].recipeId, reviewed: true } };
    return { root, value, result: generateNormalizedBatch(root, value, decisions, { write: true, stamp: 'scope' }) };
}

test('generated Preview marks registration-only routes and still parses cleanly with identical route content', t => {
    const marked = generate(t, [goldRecipe()]);
    const plain = generate(t, [plainRecipe()]);
    const read = f => fs.readFileSync(path.join(f.root, f.result.previews[0]), 'utf8');
    const markedText = read(marked), plainText = read(plain);
    assert.match(markedText, /<!-- obsf:evidence-scope registration-only; unverified=配方選擇,材料消耗,輸出交付 -->/);
    assert.doesNotMatch(plainText, /obsf:evidence-scope/);
    const stripped = markedText.replace(/<!-- obsf:evidence-scope [^>]*-->\r?\n/, '').replace(/recipe-(gold|plain)/g, 'recipe-x');
    assert.equal(stripped.replace(/preview_registry_sha256: .*\n/, ''), plainText.replace(/recipe-(gold|plain)/g, 'recipe-x').replace(/preview_registry_sha256: .*\n/, ''));
    const parsed = reader.parseBIO(markedText, { ...require('../../BIO engine/BIO 相關模組/MC解析器模塊/bio/bio_scanner').parseFrontmatter(markedText) });
    assert.deepEqual(parsed.diagnostics, []);
    assert.equal(parsed.recipes.length, 1);
    assert.equal(parsed.recipes[0].output, 1);
    assert.equal(parsed.recipes[0].ingredients[0].qty, 1);
    assert.match(markedText, /#未人工檢查/);
});

test('forged scope markers are recorded as unrecognized, never as verified', t => {
    const recipe = goldRecipe();
    recipe.machineEvidence.runtimeRegistration.scope = 'runtime-verified';
    const { root, result } = generate(t, [recipe]);
    const text = fs.readFileSync(path.join(root, result.previews[0]), 'utf8');
    assert.match(text, /obsf:evidence-scope unrecognized;/);
    assert.doesNotMatch(text, /evidence-scope runtime/);
});

test('review form lists registration-only routes with their scope and leaves ordinary options unchanged', () => {
    const value = registry([goldRecipe(), plainRecipe()]);
    const opened = readDraft(renderNormalizedReview(value));
    const byId = Object.fromEntries(opened.recipes.map(recipe => [recipe.id, recipe]));
    assert.match(byId['recipe-gold'].scopeNote, /僅啟動註冊證據.*配方選擇.*材料消耗.*輸出交付未驗證/);
    assert.equal(byId['recipe-plain'].scopeNote, undefined);
    const forged = goldRecipe();
    forged.machineEvidence.runtimeRegistration.scope = 'runtime-verified';
    const unknown = readDraft(renderNormalizedReview(registry([forged]))).recipes[0];
    assert.match(unknown.scopeNote, /無法辨識，視為未驗證/);
    assert.equal(opened.route, '');
});

test('Preview with the scope comment stays blocked until a human clears it, then publishes the same route', t => {
    const f = generate(t, [goldRecipe()]);
    const manifest = f.result.manifest;
    const preview = path.join(f.root, f.result.previews[0]);
    const blocked = scanPublication(f.root, manifest);
    assert.equal(blocked.status, 'BLOCKED', JSON.stringify(blocked.diagnostics));
    assert.throws(() => publishBIOBatch(f.root, manifest, { central: true, write: true }), /審核有阻斷問題/);
    fs.writeFileSync(preview, fs.readFileSync(preview, 'utf8').replace(/^#(?:未人工檢查|需攻略補充)\r?\n/gm, ''));
    const ready = scanPublication(f.root, manifest);
    assert.equal(ready.status, 'READY', JSON.stringify(ready.diagnostics));
    const published = publishBIOBatch(f.root, manifest, { central: true, write: true });
    const receipt = JSON.parse(fs.readFileSync(path.join(f.root, published.receipt), 'utf8'));
    const formal = reader.parseBIO(fs.readFileSync(path.join(f.root, 'SF-Test/金錠4K.md'), 'utf8'), { sourceRecipeRefs: receipt.files[0].sourceRecipeRefs });
    assert.deepEqual(formal.diagnostics, []);
    assert.equal(formal.recipes.length, 1);
    assert.equal(formal.recipes[0].output, 1);
    assert.equal(formal.recipes[0].ingredients[0].qty, 1);
});