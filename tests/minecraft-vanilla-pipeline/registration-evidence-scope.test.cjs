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
const validCaptures = () => ['freezer-false', 'freezer-true'].map((context, index) => ({ sessionId: context + '-session', context,
    manifestSha256: 'a'.repeat(64), registrySha256: 'b'.repeat(64), registryPointer: '/items/0/processingRecipes/' + index,
    traceSequence: 1 + index, captureSequence: 42 + index }));
const proof = (line, seconds, ticks) => ({ phase: 'startup-postsetup', scope: 'registration-only', source: { file: post, line },
    sourceSeconds: seconds, ticks, captures: validCaptures() });

const goldRecipe = (line = 337, machine = 'ELECTRIC_INGOT_FACTORY', ticks = 16) => ({
    recipeId: 'recipe-gold', sourceType: machine, section: null, machineId: 'slimefun:' + machine, recipeKind: 'machine-inherited',
    layout: 'unknown', output: 1, ingredients: [{ kind: 'item', id: 'slimefun:GOLD_DUST', qty: 1 }], status: 'REVIEW',
    warnings: ['來源與設定綁定為啟動註冊證據，配方執行及交付仍須審查。'],
    source: { file: setup, line: 809 }, additionalSources: [{ file: post, line }],
    machineEvidence: { runtimeRegistration: proof(line, line === 338 ? 3 : 8, ticks), effectiveProcessingTicks: ticks } });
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

test('GOLD_4K routes report each native field as present, derived or missing', () => {
    const forward = dispatchCompatibility(goldRecipe(337, 'ELECTRIC_INGOT_FACTORY_3', 2));
    assert.deepEqual(forward.derived, { dispatch: { file: post, line: 337 }, seconds: 8, direction: 'forward' });
    assert.deepEqual(forward.present, []);
    assert.deepEqual(forward.derivedFields, ['dispatch', 'direction', 'seconds']);
    assert.deepEqual(forward.missing, ['originRecipeId', 'sourceEnabled', 'targetMachine']);
    assert.equal(forward.effectiveProcessingTicks, 2);
    const reverse = dispatchCompatibility(goldRecipe(338, 'ELECTRIC_INGOT_PULVERIZER', 6));
    assert.equal(reverse.derived.direction, 'reverse');
    assert.equal(reverse.derived.seconds, 3);
    assert.equal(reverse.effectiveProcessingTicks, 6);
    assert.match(compatibilityLine(goldRecipe()), /缺少 originRecipeId、sourceEnabled、targetMachine.*SlimefunItemSetup\.java:809 尚未解析，未補造/);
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

const registry = (recipes, extra = {}) => normalizedSource({ schema: 'OB-SF Normalized Recipe V1', provider_id: 'slimefun5', ...extra,
    source: { repository: 'Slimefun5/Slimefun5', commit: 'x' },
    items: [{ id: 'slimefun:GOLD_4K', name: null, localizedName: '金錠 (4克拉)', warnings: [], recipes }] });

test('Review shows registration-only scope for P4 routes and leaves ordinary routes byte-identical', () => {
    const ordinary = registry([plainRecipe()]);
    const withMetadata = registry([nativeRecipe()]);
    const text = renderNormalizedReview(registry([goldRecipe(), plainRecipe(), nativeRecipe()]));
    const lines = text.split('\n');
    const block = id => lines.slice(lines.findIndex(line => line.includes('`' + id + '`')), lines.findIndex(line => line.includes('`' + id + '`')) + 8);
    assert.ok(block('recipe-gold').some(line => /宣告的證據範圍：僅啟動註冊證據（registration-only）.*不等於 Runtime Verified/.test(line)));
    assert.ok(block('recipe-gold').some(line => /路線欄位：.*缺少 originRecipeId/.test(line)));
    for (const id of ['recipe-plain', 'recipe-native']) {
        const nextRecipe = lines.findIndex(line => line.includes('`' + id + '`'));
        assert.ok(!lines.slice(nextRecipe, nextRecipe + 6).some(line => /(宣告的)?證據範圍|路線欄位/.test(line)), id);
    }
    const stripped = text => text.split('\n').filter(line => !/^ {2}- ((宣告的)?證據範圍|路線欄位)：/.test(line)).join('\n');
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

function generate(t, recipes, extra = {}) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'obsf-evidence-scope-'));
    t.after(() => { assert.equal(path.dirname(root), path.resolve(os.tmpdir())); fs.rmSync(root, { recursive: true, force: true }); });
    const write = (relative, text) => { const file = path.join(root, relative); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
    const git = (...args) => { const run = spawnSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true }); assert.equal(run.status, 0, run.stderr); };
    git('init', '-b', 'codex/test'); git('config', 'user.name', 'BIO test'); git('config', 'user.email', 'bio@example.invalid');
    write('sentinel.txt', 'unchanged'); git('add', 'sentinel.txt'); git('commit', '-m', 'fixture');
    write('Recipe Mapping Draft.md', mapping);
    write('MC-物品資料庫/金粉.md', '---\ntype: sf-item\nid: GOLD_DUST\n---\n# 合成/取得\n### 外部取得\n<!-- preferred -->\n- 採集：測試。\n');
    write('SF-Test/電動鑄錠機.md', '---\ntype: sf-item\nid: ELECTRIC_INGOT_FACTORY\n---\n# 合成/取得\n### 外部取得\n<!-- preferred -->\n- 採集：測試。\n');
    for (const [relative, text] of Object.entries(extra.files || {})) write(relative, text);
    const value = registry(recipes, extra.registry);
    const decisions = { 'slimefun:GOLD_4K': { fingerprint: value.fingerprint, name: '金錠4K', folder: 'SF-Test',
        recipeId: recipes[0].recipeId, reviewed: true } };
    return { root, value, result: generateNormalizedBatch(root, value, decisions, { write: true, stamp: 'scope' }) };
}

test('generated Preview marks registration-only routes and still parses cleanly with identical route content', t => {
    const marked = generate(t, [goldRecipe()]);
    const plain = generate(t, [plainRecipe()]);
    const read = f => fs.readFileSync(path.join(f.root, f.result.previews[0]), 'utf8');
    const markedText = read(marked), plainText = read(plain);
    assert.match(markedText, /<!-- obsf:evidence-scope registration-only; unverified=配方選擇,材料消耗,輸出交付; recipe=recipe-gold -->/);
    assert.doesNotMatch(plainText, /obsf:evidence-scope/);
    const stripped = markedText.replace(/^<!-- obsf:evidence-scope [^>]*-->\r?\n/gm, '').replace(/recipe-(gold|plain)/g, 'recipe-x');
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
const proofWith = (overrides = {}) => ({ ...proof(337, 8, 16), ...overrides });
const withProof = (recipe, overrides) => ({ ...recipe, machineEvidence: { ...recipe.machineEvidence, runtimeRegistration: proofWith(overrides) } });

test('malformed runtimeRegistration shapes never abort a Review and never fabricate a source', () => {
    const malformedSources = [{ file: { toString: 1 }, line: 337 }, { file: 5, line: 337 }, null, [], 'PostSetup.java', 7,
        { file: post }, { line: 337 }, { file: post, line: '337' }, { file: post, line: 0 }, { file: '', line: 337 }, undefined];
    const recipes = malformedSources.map((source, index) => ({ ...goldRecipe(), recipeId: 'recipe-bad-' + index,
        machineEvidence: { ...goldRecipe().machineEvidence, runtimeRegistration: proofWith({ source }) } }));
    const good = { ...goldRecipe(), recipeId: 'recipe-good' };
    const text = renderNormalizedReview(registry([...recipes, good]));
    assert.ok(text.includes('`recipe-good`'));
    for (const recipe of recipes) {
        const info = dispatchCompatibility(recipe);
        assert.equal(info.derived.dispatch, undefined, recipe.recipeId);
        assert.equal(info.derived.direction, undefined, recipe.recipeId);
        assert.ok(info.missing.includes('dispatch'), recipe.recipeId);
        assert.match(compatibilityLine(recipe), /缺少 dispatch/);
    }
    for (const bad of [{ scope: { toString: 1 } }, { phase: [] }, { captures: 'x' }, { sourceSeconds: '8' }, { sourceSeconds: null }]) {
        const recipe = withProof(goldRecipe(), bad);
        assert.doesNotThrow(() => renderNormalizedReview(registry([recipe, good])));
        assert.equal(evidenceScope(recipe).runtimeVerified, false);
    }
    const hostile = { ...goldRecipe(), recipeId: 'recipe-hostile', machineEvidence: { runtimeRegistration: { scope: 'registration-only', phase: 'startup-postsetup',
        get source() { throw new Error('getter must not be trusted'); } } } };
    assert.doesNotThrow(() => { try { scopeLine(hostile); } catch (error) { assert.match(error.message, /getter/); } });
});

test('declared scope without witnesses is labelled as such and never as verified', () => {
    const recipe = withProof(goldRecipe(), { captures: [] });
    assert.equal(evidenceScope(recipe).witnessed, false);
    assert.match(scopeLine(recipe), /宣告的證據範圍：僅啟動註冊證據.*缺少見證資料.*不等於 Runtime Verified/);
    assert.equal(evidenceScope(recipe).runtimeVerified, false);
    assert.equal(evidenceScope(goldRecipe()).witnessed, true);
});

test('only well-formed native dispatch fields count as provided', () => {
    const invalidValues = { dispatch: [null, false, {}, [], 'x', { file: 1, line: 2 }, { file: post, line: -1 }],
        originRecipeId: [null, false, {}, '', 'bad id!'], sourceEnabled: [null, {}, 'SMELTERY'],
        targetMachine: [null, {}, { file: setup }], direction: [null, 'up', 1], seconds: [null, 0, -1, '8', 1.5] };
    for (const [field, values] of Object.entries(invalidValues)) for (const value of values) {
        const recipe = goldRecipe();
        recipe.machineEvidence[field] = value;
        const info = dispatchCompatibility(recipe);
        assert.ok(info.invalid.includes(field), field + JSON.stringify(value));
        assert.ok(!info.present.includes(field), field + JSON.stringify(value));
        assert.match(compatibilityLine(recipe), new RegExp('欄位格式無效 [^；]*' + field));
    }
    const realistic = goldRecipe();
    Object.assign(realistic.machineEvidence, { seconds: 8, direction: 'forward' });
    const info = dispatchCompatibility(realistic);
    assert.deepEqual(info.present, ['direction', 'seconds']);
    assert.deepEqual(info.derived, { dispatch: { file: post, line: 337 } });
    assert.deepEqual(info.missing, ['originRecipeId', 'sourceEnabled', 'targetMachine']);
    assert.match(compatibilityLine(realistic), /SlimefunItemSetup\.java:809 尚未解析/);
    const complete = nativeRecipe();
    complete.machineEvidence.runtimeRegistration = proofWith();
    assert.equal(compatibilityLine(complete), null);
    const maskedByNull = nativeRecipe();
    maskedByNull.machineEvidence.runtimeRegistration = proofWith();
    maskedByNull.machineEvidence.dispatch = null;
    assert.match(compatibilityLine(maskedByNull), /欄位格式無效 dispatch/);
});

test('review form derives scope from the exact machine token, not from editable prose', () => {
    const value = registry([goldRecipe(), { ...goldRecipe(), recipeId: 'recipe-forged', machineEvidence: { runtimeRegistration: proofWith({ scope: 'other' }) } }]);
    const text = renderNormalizedReview(value);
    const opened = readDraft(text);
    const byId = Object.fromEntries(opened.recipes.map(recipe => [recipe.id, recipe]));
    assert.match(byId['recipe-gold'].scopeNote, /宣告為僅啟動註冊證據/);
    assert.match(byId['recipe-forged'].scopeNote, /無法辨識，視為未驗證/);
    const edited = text.replace(/(  - 證據範圍：無法辨識，視為未驗證)[^\n]*(<!-- obsf:evidence-scope-level unrecognized -->)/, '$1（並非 registration-only） $2');
    assert.notEqual(edited, text);
    assert.match(readDraft(edited).recipes.find(recipe => recipe.id === 'recipe-forged').scopeNote, /無法辨識/);
    const noToken = text.replace(/ <!-- obsf:evidence-scope-level registration-only -->/, '');
    assert.match(readDraft(noToken).recipes.find(recipe => recipe.id === 'recipe-gold').scopeNote, /無法辨識，視為未驗證/);
    const swapped = text.replace('obsf:evidence-scope-level unrecognized', 'obsf:evidence-scope-level verified');
    assert.match(readDraft(swapped).recipes.find(recipe => recipe.id === 'recipe-forged').scopeNote, /無法辨識/);
});

const readPreview = f => fs.readFileSync(path.join(f.root, f.result.previews[0]), 'utf8');

test('Preview carries machine-readable scope metadata only and no visible registration-only callout', t => {
    const text = readPreview(generate(t, [goldRecipe()]));
    assert.doesNotMatch(text, /\[!warning\]|僅啟動註冊證據|尚未驗證|Runtime Verified/);
    assert.doesNotMatch(text, /^> /m);
    assert.match(text, /<!-- obsf:evidence-scope registration-only; unverified=配方選擇,材料消耗,輸出交付; recipe=recipe-gold -->/);
    assert.match(text, /#未人工檢查/);
    const parsed = reader.parseBIO(text, require('../../BIO engine/BIO 相關模組/MC解析器模塊/bio/bio_scanner').parseFrontmatter(text));
    assert.deepEqual(parsed.diagnostics, []);
    assert.equal(parsed.recipes.length, 1);
    assert.match(parsed.recipes[0].machine, /電動鑄錠機/);
    const plainText = readPreview(generate(t, [plainRecipe()]));
    assert.doesNotMatch(plainText, /\[!warning\]|obsf:evidence-scope/);
});

const tagFile = 'tags/item/test_logs.json';
const tagBytes = JSON.stringify({ values: ['minecraft:oak_log', 'minecraft:birch_log'] });
const tagFixture = {
    registry: { minecraftVersion: '1.21.11' },
    files: {
        ['參考資料/Minecraft/' + tagFile]: tagBytes,
        'MC-物品資料庫/橡木原木.md': '---\ntype: mc-item\nid: OAK_LOG\nminecraft_id: minecraft:oak_log\n---\n# 合成/取得\n### 外部取得\n<!-- preferred -->\n- 採集：測試。\n',
        'MC-物品資料庫/樺木原木.md': '---\ntype: mc-item\nid: BIRCH_LOG\nminecraft_id: minecraft:birch_log\n---\n# 合成/取得\n### 外部取得\n<!-- preferred -->\n- 採集：測試。\n'
    }
};
const tagEvidence = { tag: { tag: 'Tag.ITEMS_TEST_LOGS', minecraftVersion: '1.21.11', file: tagFile,
    sha256: require('node:crypto').createHash('sha256').update(tagBytes).digest('hex'), count: 2 },
    registerSource: { file: setup, line: 900 }, seconds: 8 };
const tagRoute = (id, member, runtimeRegistration) => ({ ...plainRecipe(), recipeId: id, ingredients: [{ kind: 'item', id: member, qty: 1 }],
    machineEvidence: { ...tagEvidence, ...(runtimeRegistration ? { runtimeRegistration } : {}) } });
const members = ['minecraft:oak_log', 'minecraft:birch_log'];

test('mixed Tag groups keep per-route scope, all Recipe IDs and never mislabel ordinary routes, in either order', t => {
    const cases = [
        ['plain+registration', [undefined, proof(337, 8, 16)]],
        ['registration+plain', [proof(337, 8, 16), undefined]],
        ['registration+unrecognized', [proof(337, 8, 16), { scope: 'x', phase: 'startup-postsetup' }]],
        ['registration+registration', [proof(337, 8, 16), proof(337, 8, 16)]],
        ['plain+plain', [undefined, undefined]]
    ];
    for (const [name, scopes] of cases) for (const reverse of [false, true]) {
        const routes = members.map((member, index) => tagRoute('recipe-tag-' + index, member, scopes[index]));
        const ordered = reverse ? [...routes].reverse() : routes;
        const batch = generate(t, ordered, tagFixture);
        const text = readPreview(batch);
        const where = name + (reverse ? ' reversed' : '');
        const manifest = fs.readFileSync(path.join(batch.root, batch.result.manifest), 'utf8');
        for (const id of ['recipe-tag-0', 'recipe-tag-1']) assert.ok(manifest.includes(id), where + ' manifest ' + id);
        const markers = [...text.matchAll(/<!-- obsf:evidence-scope ([a-z-]+); [^>]*recipe=(recipe-tag-\d) -->/g)].map(match => match.slice(1, 3).join(':')).sort();
        const mixedNow = new Set(scopes.map(scope => scope ? scope.scope : 'none')).size > 1;
        const expected = scopes.map((scope, index) => { const level = scope ? (scope.scope === 'registration-only' ? 'registration-only' : 'unrecognized') : (mixedNow ? 'none' : null); return level ? level + ':recipe-tag-' + index : null; }).filter(Boolean).sort();
        assert.deepEqual(markers, expected, where);
        const limited = scopes.filter(Boolean).length;
        assert.doesNotMatch(text, /\[!warning\]|^> /m, where);
        if (!limited) { assert.doesNotMatch(text, /obsf:evidence-scope/, where); continue; }
        if (new Set(scopes.map(scope => scope ? scope.scope : 'none')).size > 1) {
            scopes.forEach((scope, index) => {
                const level = scope ? (scope.scope === 'registration-only' ? 'registration-only' : 'unrecognized') : 'none';
                assert.ok(text.includes('<!-- obsf:evidence-scope ' + level + '; ') && text.includes('recipe=recipe-tag-' + index + ' -->'), where + index);
            });
        }
        const parsed = reader.parseBIO(text, require('../../BIO engine/BIO 相關模組/MC解析器模塊/bio/bio_scanner').parseFrontmatter(text));
        assert.deepEqual(parsed.diagnostics, [], where);
        assert.equal(parsed.recipes.length, 1, where);
        assert.equal(parsed.recipes[0].output, 1, where);
    }
});

const { PRODUCER_ROUTES, POSTSETUP_FILE, STATUS } = require('../../BIO engine/scripts/lib/registration-evidence-scope.cjs');

test('fixed upstream contract constants match the P4 producer source', () => {
    const source = fs.readFileSync(path.join(__dirname, '../../BIO engine/scripts/lib/sf5-p4-registration-evidence.cjs'), 'utf8');
    const table = [...source.matchAll(/\['(slimefun:[A-Z_0-9]+)', \[(\d+), '[A-Z_0-9]+', '[A-Z_0-9]+', (\d+), '(forward|reverse)'\]\]/g)]
        .map(match => [match[1], { line: Number(match[2]), seconds: Number(match[3]), direction: match[4] }]);
    assert.equal(table.length, 4);
    assert.deepEqual(Object.fromEntries(table), JSON.parse(JSON.stringify(PRODUCER_ROUTES)));
    assert.equal(POSTSETUP_FILE, source.match(/const postSetup = '([^']+)'/)[1]);
    assert.equal(POSTSETUP_FILE, post);
});

test('valid dispatch does not hide the remaining source gaps and every field has exactly one status', () => {
    const recipe = goldRecipe();
    Object.assign(recipe.machineEvidence, { dispatch: { file: post, line: 337 } });
    const info = dispatchCompatibility(recipe);
    assert.deepEqual(info.present, ['dispatch']);
    assert.deepEqual(info.missing, ['originRecipeId', 'sourceEnabled', 'targetMachine']);
    assert.match(compatibilityLine(recipe), /已有 dispatch；推導 direction、seconds.*缺少 originRecipeId、sourceEnabled、targetMachine/);
    for (const field of ['dispatch', 'originRecipeId', 'sourceEnabled', 'targetMachine', 'direction', 'seconds'])
        assert.ok(Object.values(STATUS).includes(info.fields[field].status), field);
    const mixed = goldRecipe();
    Object.assign(mixed.machineEvidence, { dispatch: null, originRecipeId: 'recipe-x', direction: 'reverse', seconds: 9 });
    const status = dispatchCompatibility(mixed).fields;
    assert.equal(status.dispatch.status, 'invalid');
    assert.equal(status.originRecipeId.status, 'present');
    assert.equal(status.sourceEnabled.status, 'missing');
    assert.equal(status.direction.status, 'conflicting');
    assert.equal(status.seconds.status, 'conflicting');
    assert.match(compatibilityLine(mixed), /互相矛盾或來源不符 direction、seconds/);
});

test('direction and seconds are derived only when machine, PostSetup file, line and seconds all match the producer contract', () => {
    const cases = {
        'factory with the pulverizer line': goldRecipe(338, 'ELECTRIC_INGOT_FACTORY', 16),
        'pulverizer with the factory line': goldRecipe(337, 'ELECTRIC_INGOT_PULVERIZER', 6),
        'unknown line': goldRecipe(999)
    };
    for (const [name, recipe] of Object.entries(cases)) {
        const info = dispatchCompatibility(recipe);
        assert.equal(info.derived.direction, undefined, name);
        assert.equal(info.fields.direction.status, 'conflicting', name);
    }
    const foreignFile = goldRecipe();
    foreignFile.machineEvidence.runtimeRegistration.source = { file: 'other/PostSetup.java', line: 337 };
    const wrongSeconds = withProof(goldRecipe(), { sourceSeconds: 9 });
    const unknownMachine = { ...goldRecipe(), machineId: 'slimefun:SOMETHING_ELSE' };
    const noMachine = goldRecipe();
    delete noMachine.machineId;
    const wrongFileSetup = goldRecipe();
    wrongFileSetup.machineEvidence.runtimeRegistration.source = { file: setup, line: 337 };
    for (const [name, recipe, field, status] of [
        ['foreign file keeps direction unknown', foreignFile, 'direction', 'conflicting'],
        ['foreign file dispatch', foreignFile, 'dispatch', 'conflicting'],
        ['setup file dispatch', wrongFileSetup, 'dispatch', 'conflicting'],
        ['seconds disagree with contract', wrongSeconds, 'seconds', 'conflicting'],
        ['unknown machine direction', unknownMachine, 'direction', 'not-applicable'],
        ['unknown machine seconds', unknownMachine, 'seconds', 'not-applicable'],
        ['missing machine id', noMachine, 'direction', 'not-applicable']]) {
        const info = dispatchCompatibility(recipe);
        assert.equal(info.fields[field].status, status, name);
        assert.equal(info.derived[field], undefined, name);
    }
    assert.equal(dispatchCompatibility(wrongSeconds).fields.direction.status, 'conflicting');
    assert.equal(dispatchCompatibility(wrongSeconds).derived.direction, undefined);
    const stored = goldRecipe();
    Object.assign(stored.machineEvidence, { dispatch: { file: post, line: 338 } });
    assert.equal(dispatchCompatibility(stored).fields.dispatch.status, 'conflicting');
});

test('downstream helpers report contradictions without changing the stored recipe', () => {
    const recipe = goldRecipe();
    Object.assign(recipe.machineEvidence, { direction: 'reverse', seconds: 9, dispatch: { file: post, line: 338 } });
    const before = structuredClone(recipe);
    const line = compatibilityLine(recipe);
    assert.match(line, /互相矛盾或來源不符 dispatch、direction、seconds/);
    assert.deepEqual(recipe, before);
    assert.equal(recipe.machineEvidence.direction, 'reverse');
});

test('capture shape follows the producer contract and never claims independent verification', () => {
    const [first, second] = validCaptures();
    const text = captures => scopeLine(withProof(goldRecipe(), { captures }));
    assert.match(text([first, second]), /見證資料形狀完整但未於此獨立驗證/);
    assert.doesNotMatch(text([first, second]), /已(獨立)?驗證/);
    assert.equal(evidenceScope(withProof(goldRecipe(), { captures: [first, second] })).witnessed, true);
    const broken = {
        'empty list': [], 'not a list': 'x', 'null entries': [null, null], 'empty objects': [{}, {}], 'one valid': [first],
        'one valid one empty': [first, {}], 'duplicate sessions': [first, { ...second, sessionId: first.sessionId }],
        'duplicate contexts': [first, { ...second, context: first.context }], 'three entries': [first, second, { ...second, sessionId: 'z', context: 'z' }],
        'bad hash': [first, { ...second, registrySha256: 'xyz' }], 'bad manifest hash': [first, { ...second, manifestSha256: 7 }],
        'bad pointer': [first, { ...second, registryPointer: '/items/x' }], 'bad sequence': [first, { ...second, traceSequence: 0 }],
        'string sequence': [first, { ...second, captureSequence: '2' }], 'array entries': [[], []]
    };
    for (const [name, captures] of Object.entries(broken)) {
        const recipe = withProof(goldRecipe(), { captures });
        const line = scopeLine(recipe);
        assert.equal(evidenceScope(recipe).witnessed, false, name);
        assert.equal(evidenceScope(recipe).runtimeVerified, false, name);
        assert.match(line, /缺少見證資料|見證資料不完整或格式無效/, name);
        assert.doesNotMatch(line, /見證資料形狀完整/, name);
        assert.equal(evidenceScope(recipe).level, 'registration-only', name);
    }
});

const { markerLines, groupScope } = require('../../BIO engine/scripts/lib/registration-evidence-scope.cjs');

test('group scope reflects every member regardless of order and markers stay per recipe', () => {
    const reg = { ...goldRecipe(), recipeId: 'recipe-reg' };
    const unknown = { ...goldRecipe(), recipeId: 'recipe-unknown', machineEvidence: { runtimeRegistration: proofWith({ scope: 'x' }) } };
    const plain = { ...plainRecipe(), recipeId: 'recipe-plain' };
    const levels = recipes => markerLines(recipes).map(line => line.match(/evidence-scope ([a-z-]+);.*recipe=(\S+) -->/).slice(1, 3).join(':')).sort();
    for (const order of [[reg, unknown], [unknown, reg]]) {
        assert.equal(groupScope(order).mixed, true);
        assert.deepEqual(levels(order), ['registration-only:recipe-reg', 'unrecognized:recipe-unknown']);
    }
    for (const order of [[reg, plain], [plain, reg]]) {
        assert.equal(groupScope(order).mixed, true);
        assert.deepEqual(levels(order), ['none:recipe-plain', 'registration-only:recipe-reg']);
    }
    for (const order of [[unknown, plain], [plain, unknown]]) assert.deepEqual(levels(order), ['none:recipe-plain', 'unrecognized:recipe-unknown']);
    assert.deepEqual(levels([reg, { ...reg, recipeId: 'recipe-reg-2' }]), ['registration-only:recipe-reg', 'registration-only:recipe-reg-2']);
    assert.deepEqual(markerLines([plain, { ...plain, recipeId: 'recipe-plain-2' }]), []);
    assert.ok(markerLines([reg, plain]).every(line => !/\[!warning\]|^>/.test(line)));
});
test('required source fields depend on the evidence family: native grinder routes need only dispatch', () => {
    const grinder = (extra = {}) => ({ ...goldRecipe(), recipeId: 'recipe-grinder', machineId: 'slimefun:ELECTRIC_ORE_GRINDER_3', sourceType: 'ELECTRIC_ORE_GRINDER',
        machineEvidence: { ...goldRecipe().machineEvidence, dispatch: { file: post, line: 337 }, registration: { file: post, line: 337 }, ...extra } });
    const covered = dispatchCompatibility(grinder());
    assert.deepEqual(covered.present, ['dispatch']);
    assert.deepEqual(covered.missing, []);
    assert.equal(covered.fields.originRecipeId.status, 'not-applicable');
    assert.equal(compatibilityLine(grinder()), null);
    assert.match(compatibilityLine(grinder({ dispatch: null })), /欄位格式無效 dispatch/);
    const bare = grinder();
    delete bare.machineEvidence.dispatch;
    assert.deepEqual(dispatchCompatibility(bare).derived.dispatch, { file: post, line: bare.machineEvidence.runtimeRegistration.source.line });
    const stray = grinder({ originRecipeId: 'recipe-x' });
    assert.equal(dispatchCompatibility(stray).family, 'existing-registration');
    assert.equal(compatibilityLine(stray), null);
    assert.match(compatibilityLine(goldRecipe()), /缺少 originRecipeId/);
});
const emptyFullEvidence = require('../fixtures/sf5-p4-full.cjs');
const { applyP4Rows } = require('../../BIO engine/scripts/lib/sf5-p4-registration-evidence.cjs');
const { routeFamily, EXPECTED_CONTEXTS } = require('../../BIO engine/scripts/lib/registration-evidence-scope.cjs');
const sha = value => require('node:crypto').createHash('sha256').update(value).digest('hex');

function producerFixture(machineKey, { gold = true, line, seconds = 8 } = {}) {
    const machine = 'slimefun:' + machineKey, reverse = machineKey === 'ELECTRIC_INGOT_PULVERIZER';
    const stack = (slimefunId, material, data) => ({ slimefunId, material, plain: false, amount: 1, bytes: Buffer.from(data).toString('base64') });
    const dust = stack('GOLD_DUST', 'minecraft:glowstone_dust', 'registered dust'), ingot = stack('GOLD_4K', 'minecraft:gold_ingot', 'registered ingot');
    const grinderIn = { slimefunId: null, material: 'minecraft:wheat', plain: true, amount: 1, bytes: Buffer.from('plain wheat').toString('base64') };
    const grinderOut = stack('WHEAT_FLOUR', 'minecraft:sugar', 'registered flour');
    const input = gold ? (reverse ? ingot : dust) : grinderIn, output = gold ? (reverse ? dust : ingot) : grinderOut;
    const describe = value => ({ id: value.slimefunId ? 'slimefun:' + value.slimefunId : value.material, qty: 1, material: value.material,
        plain: value.plain, serializedBytesSHA256: sha(Buffer.from(value.bytes, 'base64')) });
    const sourceLine = line ?? (gold ? (reverse ? 338 : 337) : 290);
    const source = { file: post, line: sourceLine, method: 'producer-fixture' };
    const config = { getSpeed: gold ? 1 : 10, getCapacity: 128, getEnergyConsumption: 2 };
    const ticks = gold ? Math.trunc(seconds * 2) : 0;
    const definition = { id: describe(output).id, name: null, constant: output.slimefunId };
    const staticRecipe = { recipeId: 'recipe-existing', machineId: machine, ingredients: [{ kind: 'item', id: describe(input).id, qty: 1 }],
        output: 1, status: 'REVIEW', recipeKind: 'machine-inherited', machineEvidence: { dispatch: { file: post, line: sourceLine } } };
    const base = { ...emptyFullEvidence(), schema: 'OB-SF Normalized Recipe V1', schemaVersion: 1, provider_id: 'slimefun5',
        source: { commit: '3d284a62778991708f69274e4830c464e4aa8589' }, items: gold ? [] : [{ id: definition.id, recipes: [staticRecipe] }],
        itemDefinitions: [definition, { id: machine }, { id: describe(input).id }],
        diagnostics: [{ status: 'REVIEW', kind: 'FLUENT_RECEIVER', source: { file: setup, line: 809 } }],
        stats: { ...emptyFullEvidence().stats, unresolved: 1, recipes: gold ? 0 : 1, items: gold ? 0 : 1, machineRecipes: gold ? 0 : 1,
            REVIEW: gold ? 1 : 2, multipleRecipes: 0, missingNames: gold ? 0 : 1 } };
    const pointer = '/items/0/processingRecipes/0';
    const row = { classification: gold ? 'NEW_CANDIDATE' : 'ALREADY_COVERED', family: gold ? 'gold' : 'grinder', machine,
        inputs: [describe(input)], outputs: [describe(output)], ticks, sourceSeconds: gold ? seconds : 4, source,
        effectiveConfiguration: config, effectiveItemSettings: {}, runtimeMachineClass: gold ? 'ElectricIngotFactory' : 'ElectricOreGrinder',
        static: gold ? {} : { recipeId: 'recipe-existing' },
        runtime: ['freezer-false', 'freezer-true'].map(context => ({ context, session: context + '-test', traceSequence: 1, captureSequence: 42, registryPointer: pointer })) };
    const sessions = new Map(row.runtime.map(capture => {
        const device = { id: machineKey, addon: 'Slimefun', enabled: true, className: row.runtimeMachineClass, settings: {}, runtimeConfiguration: { ...config } };
        const upstream = gold ? [{ id: 'GOLD_4K', addon: 'Slimefun', enabled: true, recipeType: 'slimefun:smeltery', ingredients: [dust], item: ingot, recipeOutput: ingot },
            { id: 'GOLD_DUST', addon: 'Slimefun', enabled: true, item: dust }] : [];
        return [capture.context, { manifestSha256: 'a'.repeat(64), report: { context: capture.context, sessionId: capture.session,
            trace: { registrySha256: 'b'.repeat(64), events: [{ captureSequence: 42 }] } }, snapshot: { items: [device, ...upstream] },
            matches: new Map([[pointer, { sequence: 1, machineId: machineKey, phase: 'startup-postsetup', ticks, source,
                inputs: [structuredClone(input)], outputs: [structuredClone(output)] }]]) }];
    }));
    return { base, row, sessions };
}

const producedRecipe = (machineKey, options) => {
    const { base, row, sessions } = producerFixture(machineKey, options);
    const result = applyP4Rows(base, [row], sessions);
    return result.items.flatMap(item => item.recipes).find(recipe => recipe.machineId === 'slimefun:' + machineKey);
};

test('behavioural drift guard: real producer output agrees with the downstream contract for all four GOLD_4K routes', () => {
    for (const [machine, contract] of Object.entries(PRODUCER_ROUTES)) {
        const key = machine.replace('slimefun:', '');
        const recipe = producedRecipe(key, { seconds: contract.seconds });
        const proofSource = recipe.machineEvidence.runtimeRegistration.source;
        assert.equal(proofSource.file, POSTSETUP_FILE, key);
        assert.equal(proofSource.line, contract.line, key);
        assert.equal(recipe.machineEvidence.seconds, contract.seconds, key);
        assert.equal(recipe.machineEvidence.direction, contract.direction, key);
        const info = dispatchCompatibility(recipe);
        assert.equal(info.family, 'dust-dispatch', key);
        assert.deepEqual(info.present, ['direction', 'seconds'], key);
        assert.deepEqual(info.derivedFields, ['dispatch'], key);
        assert.deepEqual(info.missing, ['originRecipeId', 'sourceEnabled', 'targetMachine'], key);
        assert.deepEqual(info.invalid.concat(info.conflicting), [], key);
        assert.deepEqual(recipe.machineEvidence.runtimeRegistration.captures.map(capture => capture.context).sort(), [...EXPECTED_CONTEXTS], key);
        assert.equal(evidenceScope(recipe).witnessed, true, key);
        assert.match(compatibilityLine(recipe), /缺少 originRecipeId、sourceEnabled、targetMachine.*SlimefunItemSetup\.java:809/, key);
    }
    for (const [key, options] of [['ELECTRIC_INGOT_FACTORY', { seconds: 9 }], ['ELECTRIC_INGOT_PULVERIZER', { seconds: 8 }],
        ['ELECTRIC_INGOT_FACTORY', { line: 338 }], ['ELECTRIC_INGOT_PULVERIZER', { line: 337, seconds: 3 }]])
        assert.throws(() => producedRecipe(key, options), /GOLD_4K|source seconds|approved/, key + JSON.stringify(options));
});

test('behavioural drift guard: an existing producer route keeps only dispatch bound to proof.source', () => {
    const recipe = producedRecipe('ELECTRIC_ORE_GRINDER_3', { gold: false });
    const info = dispatchCompatibility(recipe);
    assert.equal(info.family, 'existing-registration');
    assert.deepEqual(info.present, ['dispatch']);
    assert.deepEqual(info.missing.concat(info.invalid, info.conflicting), []);
    assert.equal(compatibilityLine(recipe), null);
    assert.equal(recipe.machineEvidence.dispatch.line, recipe.machineEvidence.runtimeRegistration.source.line);
    assert.equal(evidenceScope(recipe).witnessed, true);
});

test('contract-conforming, consistent and well-formed are separate judgements for dispatch', () => {
    const base = () => goldRecipe();
    const mismatchedPair = base();
    Object.assign(mismatchedPair.machineEvidence, { dispatch: { file: post, line: 999 } });
    mismatchedPair.machineEvidence.runtimeRegistration.source = { file: post, line: 999 };
    const foreignPair = base();
    const foreign = { file: 'other/PostSetup.java', line: 337 };
    foreignPair.machineEvidence.dispatch = foreign;
    foreignPair.machineEvidence.runtimeRegistration.source = foreign;
    const setupPair = base();
    setupPair.machineEvidence.dispatch = { file: setup, line: 337 };
    setupPair.machineEvidence.runtimeRegistration.source = { file: setup, line: 337 };
    for (const [name, recipe] of Object.entries({ mismatchedPair, foreignPair, setupPair })) {
        const info = dispatchCompatibility(recipe);
        assert.equal(info.fields.dispatch.status, 'conflicting', name);
        assert.equal(info.derived.dispatch, undefined, name);
        assert.equal(info.fields.direction.status, 'conflicting', name);
        assert.equal(info.derived.direction, undefined, name);
        assert.equal(info.fields.seconds.status, 'conflicting', name);
        assert.ok(!info.present.includes('dispatch'), name);
    }
    const inconsistent = base();
    inconsistent.machineEvidence.dispatch = { file: post, line: 338 };
    assert.equal(dispatchCompatibility(inconsistent).fields.dispatch.status, 'conflicting');
    const conforming = base();
    conforming.machineEvidence.dispatch = { file: post, line: 337 };
    assert.equal(dispatchCompatibility(conforming).fields.dispatch.status, 'present');
    const malformed = base();
    malformed.machineEvidence.dispatch = { file: post, line: '337' };
    assert.equal(dispatchCompatibility(malformed).fields.dispatch.status, 'invalid');
});

test('source seconds must have the producer type and value; missing and contradictory are reported apart', () => {
    for (const bad of ['8', 8.5, -8, 0, NaN, null, [], {}, true]) {
        const recipe = withProof(goldRecipe(), { sourceSeconds: bad });
        const info = dispatchCompatibility(recipe);
        assert.equal(info.derived.direction, undefined, String(bad));
        assert.equal(info.derived.seconds, undefined, String(bad));
        assert.notEqual(info.fields.direction.status, 'derived', String(bad));
        assert.notEqual(info.fields.seconds.status, 'derived', String(bad));
    }
    const absent = withProof(goldRecipe(), {});
    delete absent.machineEvidence.runtimeRegistration.sourceSeconds;
    assert.equal(dispatchCompatibility(absent).fields.seconds.status, 'missing');
    assert.equal(dispatchCompatibility(absent).fields.direction.status, 'missing');
    assert.equal(dispatchCompatibility(withProof(goldRecipe(), { sourceSeconds: '8' })).fields.seconds.status, 'invalid');
    assert.equal(dispatchCompatibility(withProof(goldRecipe(), { sourceSeconds: 9 })).fields.seconds.status, 'conflicting');
    assert.equal(dispatchCompatibility(withProof(goldRecipe(), { sourceSeconds: 9 })).fields.direction.status, 'conflicting');
    const noSource = goldRecipe();
    noSource.machineEvidence.runtimeRegistration.source = null;
    assert.equal(dispatchCompatibility(noSource).fields.direction.status, 'missing');
    assert.equal(dispatchCompatibility(noSource).fields.dispatch.status, 'missing');
    const stored = goldRecipe();
    Object.assign(stored.machineEvidence, { direction: 'forward', seconds: 8 });
    stored.machineEvidence.runtimeRegistration.sourceSeconds = 9;
    const before = structuredClone(stored);
    assert.equal(dispatchCompatibility(stored).fields.direction.status, 'conflicting');
    assert.equal(dispatchCompatibility(stored).fields.seconds.status, 'conflicting');
    assert.deepEqual(stored, before);
});

test('family comes from the producer machine, not from which fields happen to exist', () => {
    const grinder = (extra = {}) => {
        const recipe = producedRecipe('ELECTRIC_ORE_GRINDER_3', { gold: false });
        Object.assign(recipe.machineEvidence, extra);
        return recipe;
    };
    for (const field of ['originRecipeId', 'sourceEnabled', 'targetMachine', 'direction', 'seconds']) {
        const info = dispatchCompatibility(grinder({ [field]: null }));
        assert.equal(info.family, 'existing-registration', field);
        assert.deepEqual(info.invalid, [field], field);
        assert.deepEqual(info.missing, [], field);
        const line = compatibilityLine(grinder({ [field]: null }));
        assert.match(line, new RegExp('欄位格式無效 ' + field));
        assert.doesNotMatch(line, /809|缺少/, field);
    }
    assert.deepEqual(dispatchCompatibility(grinder({ originRecipeId: 'recipe-x', seconds: 3 })).missing, []);
    assert.equal(compatibilityLine(grinder({ originRecipeId: 'recipe-x' })), null);
    const other = { ...goldRecipe(), machineId: 'slimefun:UNKNOWN_MACHINE' };
    Object.assign(other.machineEvidence, { originRecipeId: 'recipe-x', direction: 'forward', seconds: 8 });
    assert.equal(routeFamily(other), 'unknown');
    const line = compatibilityLine(other);
    assert.match(line, /路線家族未辨識/);
    assert.doesNotMatch(line, /809|缺少/);
    assert.equal(dispatchCompatibility(other).derivedFields.length, 0);
    for (const machineId of [undefined, null, 5, {}, 'slimefun:ELECTRIC_ORE_GRINDER_9', 'slimefun:ELECTRIC_INGOT_FACTORY_4'])
        assert.equal(routeFamily({ machineId }), 'unknown', String(machineId));
    assert.equal(routeFamily({ machineId: 'slimefun:ELECTRIC_SMELTERY_2' }), 'existing-registration');
});

test('witness contexts must be exactly freezer-false and freezer-true', () => {
    const [first, second] = validCaptures();
    const text = captures => withProof(goldRecipe(), { captures });
    assert.equal(evidenceScope(text([second, first])).witnessed, true);
    const cases = {
        'blank context': [{ ...first, context: '' }, second], 'unknown context': [{ ...first, context: 'freezer-maybe' }, second],
        'duplicate context': [first, { ...second, context: first.context }], 'both true': [{ ...first, context: 'freezer-true' }, second],
        'missing context': [first, { ...second, context: undefined }], 'case variant': [{ ...first, context: 'Freezer-False' }, second],
        'numeric context': [first, { ...second, context: 1 }]
    };
    for (const [name, captures] of Object.entries(cases)) {
        const recipe = text(captures);
        assert.equal(evidenceScope(recipe).witnessed, false, name);
        assert.match(scopeLine(recipe), /見證資料不完整或格式無效/, name);
        assert.doesNotMatch(scopeLine(recipe), /見證資料形狀完整/, name);
    }
    assert.match(scopeLine(text([first, second])), /形狀完整但未於此獨立驗證/);
});