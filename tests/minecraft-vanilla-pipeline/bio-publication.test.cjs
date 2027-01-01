const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { publicationManifest, publishBIOBatch, preparePublication, scanPublication, selectPublicationManifest, standaloneManifest, formalizePreview, previewSemanticHash, identity, allowPreferredEdits, allowLevelEdits, parseBIOLevel } = require('../../BIO engine/scripts/lib/bio-publication.cjs');
const { openBatchRefresh, finishBatchRefresh, renameBatchTemplates } = require('../../BIO engine/scripts/lib/bio-batch-refresh.cjs');
const { archivePublication } = require('../../BIO engine/scripts/lib/bio-publication-archive.cjs');
const { refreshVanillaRecipeBlocks } = require('../../BIO engine/BIO 相關模組/MC解析器模塊/bio/bio_update');

const batch = 'MC-自動化BIO/preview/batch/test';

test('publication selection prefers explicit then active, refuses ambiguous batches and keeps standalone fallback', t => {
    const f = fixture(t);
    centralMapping(f);
    draft(f, 'HM_TEST', 'minecraft:stick');
    assert.equal(selectPublicationManifest(f.root), standaloneManifest);
    f.add('stick', '木棒', item('stick')); f.save();
    assert.equal(selectPublicationManifest(f.root), f.manifestPath);
    const second = 'MC-自動化BIO/preview/batch/second/BIO Publication.json';
    fs.mkdirSync(path.dirname(path.join(f.root, second)), { recursive: true });
    fs.copyFileSync(path.join(f.root, f.manifestPath), path.join(f.root, second));
    assert.throws(() => selectPublicationManifest(f.root), error => error.message.includes(f.manifestPath) && error.message.includes(second));
    const mapping = path.join(f.root, 'Recipe Mapping Draft.md');
    fs.writeFileSync(mapping, '---\nactive_preview_manifest: "' + f.manifestPath + '"\n---\n' + fs.readFileSync(mapping, 'utf8'));
    assert.equal(selectPublicationManifest(f.root), f.manifestPath);
    assert.equal(selectPublicationManifest(f.root, second), second);
    fs.unlinkSync(path.join(f.root, f.manifestPath));
    assert.throws(() => selectPublicationManifest(f.root), /找不到發布清單/);
});

function centralMapping(f) {
    
    fs.writeFileSync(path.join(f.root, 'MC-物品資料庫/工作台.md'),
        item('crafting_table', '### 外部取得\n<!-- preferred -->\n- 採集：測試用已取得設備。\n'));
    fs.writeFileSync(path.join(f.root, 'Recipe Mapping Draft.md'),
        '<!-- obsf:formal-bio-roots:start -->\n| MC-物品資料庫 | true | true |\n| SF-海曼科技院 | true | true |\n<!-- obsf:formal-bio-roots:end -->\n' +
        '<!-- obsf:provider-headings:start -->\n| SF-海曼科技院 | hayman | 海曼科技院 | true |\n<!-- obsf:provider-headings:end -->\n');
}

test('refresh appends only missing collections and changes only the selected recipe files', t => {
    const f = fixture(t);
    const original = item('stick', '### 舊分類\n##### Minecraft 原版\n<!-- preferred -->\n- (Machine:: 工作台)\n' +
        '- [item:: OAK_PLANKS] (qty:: 1)\n- [output:: 1]\n- [note:: 人工提示]\n\n' +
        '##### 其他\n- (Machine:: 私人設備)\n- [item:: PRIVATE] (qty:: 1)\n\n# 用途\n![[圖.png]]\n');
    const updated = item('stick', '### 合成配方\n##### Minecraft 原版\n- (Machine:: 工作台)\n' +
        '- [item:: [[任意木材]]] (qty:: 1)\n- [output:: 4]\n');
    const entry = f.add('stick', '木棒', original);
    const other = f.add('piston', '活塞', item('piston'));
    f.save();
    const collection = '---\ntype: mc-tag\nid: PLANKS\nminecraft_tag: minecraft:planks\n---\n' +
        '### Tag 代表材料\n<!-- preferred -->\n- [item:: OAK_PLANKS]\n';
    const added = { content: collection, record: { identity: 'tag:minecraft:planks', kind: 'tag',
        targetPath: 'MC-物品資料庫/任意木材.md', previewFilename: '任意木材.preview.md', linkFilenames: ['任意木材.preview.md'],
        values: ['minecraft:oak_planks'], status: 'NEW', approved: false, baselineSemantic: previewSemanticHash(collection) } };
    const previewPath = path.join(f.root, batch, entry.previewFilename);
    const plan = write => {
        const context = openBatchRefresh(f.root, f.manifestPath, ['木棒.preview']);
        const updates = context.selected.map(file => ({ ...file, refreshed: refreshVanillaRecipeBlocks(file.text, updated) }));
        return finishBatchRefresh(context, updates, [added], write);
    };
    assert.equal(plan(false).dryRun, true);
    assert.equal(fs.readFileSync(previewPath, 'utf8'), original);
    const written = plan(true);
    assert.deepEqual(written.updated, [entry.previewFilename]);
    assert.deepEqual(written.added, ['任意木材.preview.md']);
    const text = fs.readFileSync(previewPath, 'utf8');
    assert.match(text, /### 舊分類\n##### Minecraft 原版\n<!-- preferred -->\n- \(Machine:: 工作台\)/);
    assert.match(text, /OAK_PLANKS[\s\S]*\[output:: 1\]\n- \[note:: 人工提示\]/);
    assert.match(text, /### 合成配方\n\n##### Minecraft 原版[\s\S]*\[output:: 4\]/);
    assert.match(text, /##### 其他\n- \(Machine:: 私人設備\)/);
    assert.match(text, /# 用途\n!\[\[圖\.png\]\]/);
    assert.doesNotMatch(text, /#未人工檢查/);
    assert.equal(refreshVanillaRecipeBlocks(text, updated), text);
    assert.equal(fs.readFileSync(path.join(f.root, batch, other.previewFilename), 'utf8'), item('piston'));
    assert.equal(fs.readFileSync(path.join(f.root, written.backup, entry.previewFilename), 'utf8'), original);
    assert.equal(fs.existsSync(path.join(f.root, added.record.targetPath)), false);
    assert.equal(openBatchRefresh(f.root, f.manifestPath, []).byIdentity.has('tag:minecraft:planks'), true);
});

test('batch template rename keeps distinct identities, rewrites exact links and preserves manual content', t => {
    const f = fixture(t);
    const coast = 'coast_armor_trim_smithing_template', bolt = 'bolt_armor_trim_smithing_template';
    const input = name => '### 合成配方\n- (Machine:: 工作台)\n- [item:: [[' +
        batch + '/' + name + '.preview|鍛造模板]]] (qty:: 1)\n- [output:: 2]\n\n# 用途\n![[圖片.png]]\n';
    const coastName = '鍛造模板--COAST', boltName = '鍛造模板';
    const source = item(coast, input(coastName));
    f.add(coast, coastName, source);
    f.add(bolt, boltName, item(bolt, input(boltName)));
    const armor = f.add('iron_chestplate', '鐵製胸甲', item('iron_chestplate', input(coastName)));
    f.save();
    const names = new Map([['minecraft:' + coast, '海岸盔甲紋樣'], ['minecraft:' + bolt, '鑲鉚盔甲紋樣']]);
    const rename = write => renameBatchTemplates(openBatchRefresh(f.root, f.manifestPath, []), names, write);
    assert.equal(rename(false).renamed.length, 2);
    assert.equal(fs.readFileSync(path.join(f.root, batch, coastName + '.preview.md'), 'utf8'), source);
    const result = rename(true);
    assert.equal(result.renamed.length, 2);
    assert.equal(fs.existsSync(path.join(f.root, batch, coastName + '.preview.md')), false);
    assert.equal(fs.readFileSync(path.join(f.root, result.backup, coastName + '.preview.md'), 'utf8'), source);
    const refreshed = openBatchRefresh(f.root, f.manifestPath, []);
    for (const [id, name] of names) {
        const entry = refreshed.byIdentity.get(id);
        const text = fs.readFileSync(path.join(f.root, batch, entry.previewFilename), 'utf8');
        assert.ok(text.includes('minecraft_id: ' + id + '\n'));
        assert.equal(entry.targetPath, 'MC-物品資料庫/' + name + '.md');
        assert.ok(text.includes('[[' + batch + '/' + name + '.preview|' + name + ']]'));
        assert.ok(text.includes('![[圖片.png]]'));
        assert.equal(entry.baselineSemantic, previewSemanticHash(text));
    }
    assert.equal(result.updated.includes(armor.previewFilename), true);
    assert.equal(rename(false).renamed.length, 0);
});

test('material report is outside the batch and only checked, verified Vanilla materials create Base previews', t => {
    const f = fixture(t);
    centralMapping(f);
    const language = path.join(f.root, '參考資料/Minecraft/zh_tw.json');
    fs.mkdirSync(path.dirname(language), { recursive: true });
    fs.writeFileSync(language, JSON.stringify({
        'block.minecraft.iron_ore': '鐵礦', 'block.minecraft.deepslate_iron_ore': '深板岩鐵礦',
        'item.minecraft.iron_dust': '鐵粉'
    }));
    const source = item('stick', '### 合成配方\n##### Minecraft 原版\n<!-- preferred -->\n- (Machine:: 工作台)\n' +
        '- [item:: 鐵礦] (qty:: 1)\n- [item:: 深板岩鐵礦] (qty:: 1)\n##### 海曼科技院\n' +
        '- (Machine:: 冶煉爐)\n- [item:: 鐵粉] (qty:: 1)\n');
    f.add('stick', '木棒', source); f.save();
    const options = { lookupVanilla: () => ({ verified: true, hasRecipes: false }) };
    const first = scanPublication(f.root, f.manifestPath, options);
    assert.equal(first.materialReport, 'MC-自動化BIO/preview/batch/test - 材料審核.md');
    const report = path.join(f.root, first.materialReport);
    const text = fs.readFileSync(report, 'utf8');
    assert.equal(text.split('\n')[0],
        '**' + ['READY', 'REVIEW', 'BLOCKED'].map(key => first.counts[key] + ' ' + key).join('、') + '**');
    assert.match(text, /- \[ \] 鐵礦 /);
    assert.match(text, /- \[ \] 深板岩鐵礦 /);
    assert.match(text, /- \[ \] 鐵粉 · 需人工處理/);
    fs.writeFileSync(report, text.replace('- [ ] 鐵礦 ', '- [x] 鐵礦 ').replace('- [ ] 鐵粉 ', '- [x] 鐵粉 '));
    const waiting = scanPublication(f.root, f.manifestPath, options);
    assert.deepEqual(waiting.basePreviews, []);
    const waitingText = fs.readFileSync(report, 'utf8');
    assert.match(waitingText, /- \[x\] 鐵礦 .*\n  - \n  - 待填取得方式/);
    fs.writeFileSync(report, waitingText.replace(
        /<!-- obsf:material-base minecraft:iron_ore -->\n  - /,
        '<!-- obsf:material-base minecraft:iron_ore -->\n  - 使用絲綢之觸挖掘鐵礦方塊。\n  - 從舊地圖採集。'));
    const second = scanPublication(f.root, f.manifestPath, options);
    assert.deepEqual(second.basePreviews, ['MC-自動化BIO/preview/material-base/鐵礦.preview.md']);
    const draftText = fs.readFileSync(path.join(f.root, second.basePreviews[0]), 'utf8');
    assert.match(draftText, /^minecraft_id: minecraft:iron_ore$/m);
    assert.match(draftText, /^publish_target: "MC-物品資料庫\/鐵礦\.md"$/m);
    assert.match(draftText, /^base_material: true$/m);
    assert.match(draftText, /^generated_by: minecraft-bio-publication-scan$/m);
    assert.doesNotMatch(draftText, /^#待補充$/m);
    assert.match(draftText, /^#需攻略補充$/m);
    assert.match(draftText, /\n\n# 用途\n\n- \n\n# 產物\n\n- \n$/);
    assert.match(draftText, /^- 外部取得：使用絲綢之觸挖掘鐵礦方塊。$/m);
    assert.match(draftText, /<!-- preferred -->\n- 外部取得：使用絲綢之觸挖掘鐵礦方塊。\n- 外部取得：從舊地圖採集。/);
    assert.equal([...draftText.matchAll(/^<!-- preferred -->$/gm)].length, 1);
    assert.doesNotMatch(draftText, /待填取得方式|工作台|MC-物品資料庫\/活塞\.md/);
    assert.ok(second.diagnostics.some(issue => issue.message === '深板岩鐵礦'));
    assert.ok(second.diagnostics.some(issue => issue.message === '鐵粉'));
    assert.match(fs.readFileSync(report, 'utf8'), /- \[x\] 鐵粉 · 需人工處理/);
    const preview = path.join(f.root, second.basePreviews[0]);
    fs.writeFileSync(preview, draftText.replace('generated_by: minecraft-bio-publication-scan\n', '').replace('#需攻略補充\n', '')
        .replace('# 用途\n\n- \n\n# 產物\n\n- \n', '# 用途\n\n- 人工補充\n'));
    const repaired = scanPublication(f.root, f.manifestPath, options);
    const repairedText = fs.readFileSync(preview, 'utf8');
    assert.match(repairedText, /^generated_by: minecraft-bio-publication-scan$/m);
    assert.doesNotMatch(repairedText, /^#(?:待補充|需攻略補充)$/m);
    assert.match(repairedText, /# 用途\n\n- 人工補充\n\n# 產物\n\n- \n$/);
    assert.equal(repaired.fingerprint, scanPublication(f.root, f.manifestPath, options).fingerprint);
    assert.equal(fs.readFileSync(preview, 'utf8'), repairedText);
    assert.equal(fs.existsSync(path.join(f.root, 'MC-物品資料庫/鐵礦.md')), false);
});

function draft(f, id, material, root = 'MC-自動化BIO/preview') {
    const name = root + '/mini/' + id + '.preview.md';
    const file = path.join(f.root, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '---\ntype: sf-item\nid: ' + id +
        '\npreview_source: mini\npreview_mode: manual\npreview_evidence: manual\nprovider_id: hayman\nrecipe_provider: SF-海曼科技院\npublish_target: SF-海曼科技院/' + id + '.md\n---\n' +
        '# 合成/取得\n### 常規\n##### 海曼科技院\n<!-- preferred -->\n- (Machine:: 工作台)\n- [item:: ' + material + '] (qty:: 1)\n- [output:: 1]\n');
    return file;
}

test('central scan validates Vanilla and Mini together, derives only Vanilla Base, and refuses edited reviewed candidates', t => {
    const f = fixture(t);
    centralMapping(f);
    f.add('stick', '木棒', item('stick', '### 外部取得\n<!-- preferred -->\n- 採集：拾取。\n'));
    f.save();
    const mini = draft(f, 'HM_TEST', 'minecraft:stick');
    assert.throws(() => publishBIOBatch(f.root, f.manifestPath, { central: true, write: true }), /scan-publication/);
    const result = scanPublication(f.root, f.manifestPath);
    assert.deepEqual(result.diagnostics, []);
    assert.equal(result.candidateCount, 2);
    assert.deepEqual(result.counts, { READY: 2, REVIEW: 0, BLOCKED: 0 });
    assert.equal(result.previousValidation, 'NONE');
    assert.match(fs.readFileSync(mini, 'utf8'), /^generated_by: obsf-mini-parser$/m);
    assert.equal(scanPublication(f.root, f.manifestPath).previousValidation, 'UNCHANGED');
    assert.equal(fs.existsSync(path.join(f.root, 'MC-物品資料庫/木棒.md')), false);
    const entries = preparePublication(f.root, f.manifestPath, { central: true }).entries;
    assert.match(entries[0].text, /^base_material: true$/m);
    assert.doesNotMatch(entries[1].text, /^base_material:/m);
    fs.appendFileSync(mini, '\n人工補充\n');
    assert.throws(() => publishBIOBatch(f.root, f.manifestPath, { central: true, write: true }), /重新執行 scan-publication/);
    assert.equal(fs.existsSync(path.join(f.root, 'SF-海曼科技院/HM_TEST.md')), false);
    const rescanned = scanPublication(f.root, f.manifestPath);
    assert.equal(rescanned.status, 'READY');
    assert.equal(rescanned.previousValidation, 'CHANGED');
    const published = publishBIOBatch(f.root, f.manifestPath, { central: true, write: true });
    assert.match(published.checkpoint, /^refs\/obsf\/bio-checkpoints\//);
    const official = fs.readFileSync(path.join(f.root, 'SF-海曼科技院/HM_TEST.md'), 'utf8');
    assert.match(official, /人工補充/);
    assert.match(official, /^generated_by: obsf-mini-parser$/m);
    assert.doesNotMatch(official, /^(?:base_material|preview_source|preview_mode|preview_evidence|publish_target):/m);
});

test('custom mc-tag uses the shared scan and publisher and requires resolvable members', t => {
    const f = fixture(t);
    centralMapping(f);
    f.add('stick', '木棒', item('stick', '### 外部取得\n<!-- preferred -->\n- 採集：拾取。\n'));
    f.save();
    const draftPath = draft(f, 'ANY_STICK', 'minecraft:stick');
    const tag = [
        '---', 'type: mc-tag', 'id: ANY_STICK', 'preview_source: mini',
        'preview_mode: manual', 'preview_evidence: manual',
        'publish_target: SF-海曼科技院/ANY_STICK.md', '---', '',
        '# 合成/取得', '### Tag 代表材料', '<!-- preferred -->',
        '- [item:: WOODEN_MEMBER]', ''
    ].join('\n');
    fs.writeFileSync(draftPath, tag);
    assert.equal(scanPublication(f.root, f.manifestPath).status, 'REVIEW');
    fs.writeFileSync(draftPath, tag.replace('WOODEN_MEMBER', 'minecraft:stick'));
    assert.equal(scanPublication(f.root, f.manifestPath).status, 'READY');
    publishBIOBatch(f.root, f.manifestPath, { central: true, write: true });
    const official = fs.readFileSync(path.join(f.root, 'SF-海曼科技院/ANY_STICK.md'), 'utf8');
    assert.match(official, /^type: mc-tag$/m);
    assert.match(official, /<!-- preferred -->\n- \[item:: minecraft:stick\]/);
});

test('a confirmed missing raw ID survives publication and requires a fresh scan', t => {
    const f = fixture(t);
    centralMapping(f);
    f.save();
    const preview = draft(f, 'HM_TEST', 'IRON_DUST');
    const first = scanPublication(f.root, f.manifestPath);
    assert.equal(first.status, 'REVIEW');
    assert.deepEqual(first.counts, { READY: 0, REVIEW: 1, BLOCKED: 0 });
    assert.equal(first.diagnostics[0].code, 'RAW_ID_REVIEW');
    const report = path.join(f.root, first.materialReport);
    const initial = fs.readFileSync(report, 'utf8');
    assert.match(initial, /保留原始 ID `IRON_DUST`/);
    fs.writeFileSync(report, initial.replace('- [ ] [RAW_ID_REVIEW]', '- [x] [RAW_ID_REVIEW]'));
    assert.throws(() => publishBIOBatch(f.root, f.manifestPath, { central: true, write: true }), /重新執行 scan-publication/);
    assert.equal(scanPublication(f.root, f.manifestPath).status, 'READY');
    fs.appendFileSync(preview, '\n人工補充\n');
    assert.equal(scanPublication(f.root, f.manifestPath).status, 'REVIEW');
    fs.writeFileSync(report, fs.readFileSync(report, 'utf8').replace('- [ ] [RAW_ID_REVIEW]', '- [x] [RAW_ID_REVIEW]'));
    assert.equal(scanPublication(f.root, f.manifestPath).status, 'READY');
    publishBIOBatch(f.root, f.manifestPath, { central: true, write: true });
    assert.match(fs.readFileSync(path.join(f.root, 'SF-海曼科技院/HM_TEST.md'), 'utf8'), /\[item:: IRON_DUST\]/);
});

test('ambiguous material references list candidates and cannot be approved as raw IDs', t => {
    const f = fixture(t);
    centralMapping(f);
    f.save();
    draft(f, 'HM_TEST', 'IRON_DUST');
    for (const [id, name] of [['first_supply', '第一材料'], ['second_supply', '第二材料']]) {
        const text = item(id, '### 外部取得\n<!-- preferred -->\n- 採集：拾取。\n');
        fs.writeFileSync(path.join(f.root, 'MC-物品資料庫', name + '.md'), text.replace('minecraft_id:', 'aliases: ["IRON_DUST"]\nminecraft_id:'));
    }
    const result = scanPublication(f.root, f.manifestPath);
    assert.equal(result.status, 'BLOCKED');
    const ambiguous = result.diagnostics.find(issue => issue.code === 'AMBIGUOUS_MATERIAL');
    assert.equal(ambiguous.matches.length, 2);
    const report = fs.readFileSync(path.join(f.root, result.materialReport), 'utf8');
    assert.match(report, /候選 BIO.*第一材料\.md/);
    assert.match(report, /候選 BIO.*第二材料\.md/);
    assert.doesNotMatch(report, /obsf:accept-raw-id/);
});

test('any active review tag blocks publication and SCAN never restores removed tags', t => {
    const f = fixture(t);
    centralMapping(f);
    const route = '### 外部取得\n<!-- preferred -->\n- 採集：拾取。\n';
    const approved = item('stick', route).replace('id: STICK\n', 'id: STICK\ntags: [需攻略補充]\n')
        + '\n# 用途\n`#待補充` 是範例。\n';
    const entry = f.add('stick', '木棒', approved, item('stick', route) + '\n#待補充\n');
    f.save();
    const preview = path.join(f.root, batch, entry.previewFilename);
    for (const marker of [
        { tag: '#待補充', text: approved + '\n#待補充 <!-- 審查中 -->\n' },
        { tag: '#未人工檢查', text: approved.replace('tags: [需攻略補充]', 'tags: [需攻略補充, 未人工檢查]') },
        { tag: '#更新需人工解析', text: approved.replace('tags: [需攻略補充]', 'tags:\n  - 需攻略補充\n  - 更新需人工解析') }
    ]) {
        fs.writeFileSync(preview, marker.text);
        const scan = scanPublication(f.root, f.manifestPath);
        assert.equal(scan.status, 'BLOCKED');
        const issue = scan.diagnostics.find(issue => issue.code === 'PUBLICATION_TAG_BLOCKED');
        assert.deepEqual(issue.tags, [marker.tag]);
        assert.equal(issue.approvalKey, undefined);
        const report = path.join(f.root, scan.materialReport);
        const markdown = fs.readFileSync(report, 'utf8');
        assert.match(markdown, /^- \[ \] \[PUBLICATION_TAG_BLOCKED\].*obsf:tag-progress /m);
        assert.ok(markdown.includes('[[' + batch + '/木棒.preview|木棒.preview.md]]'));
        fs.writeFileSync(report, markdown.replace('- [ ] [PUBLICATION_TAG_BLOCKED]', '- [x] [PUBLICATION_TAG_BLOCKED]'));
        const rescanned = scanPublication(f.root, f.manifestPath);
        assert.equal(rescanned.status, 'BLOCKED');
        assert.equal(rescanned.previousValidation, 'UNCHANGED');
        assert.match(fs.readFileSync(report, 'utf8'), /^- \[x\] \[PUBLICATION_TAG_BLOCKED\]/m);
        assert.equal(fs.readFileSync(preview, 'utf8'), marker.text);
        assert.throws(() => publishBIOBatch(f.root, f.manifestPath, { central: true, write: true }), /重新執行 scan-publication/);
    }
    fs.writeFileSync(preview, approved);
    const finalScan = scanPublication(f.root, f.manifestPath);
    assert.equal(finalScan.status, 'READY', JSON.stringify(finalScan, null, 2));
    assert.doesNotMatch(fs.readFileSync(path.join(f.root, finalScan.materialReport), 'utf8'), /\[PUBLICATION_TAG_BLOCKED\]/);
    publishBIOBatch(f.root, f.manifestPath, { central: true, write: true });
    const official = fs.readFileSync(path.join(f.root, entry.targetPath), 'utf8');
    assert.match(official, /^tags: \[需攻略補充\]$/m);
    assert.doesNotMatch(official, /^#(?:待補充|未人工檢查|更新需人工解析)$/m);
});

test('SCAN stops discovering problems at the issue limit before reading later candidates', t => {
    const f = fixture(t);
    centralMapping(f);
    const route = '### 外部取得\n<!-- preferred -->\n- 採集：拾取。\n';
    f.add('stick', '木棒', item('stick', route) + '\n#待補充\n');
    f.add('piston', '活塞', item('piston', route) + '\n#未人工檢查\n');
    const later = f.add('redstone', '紅石', item('redstone', route));
    f.save();
    const laterPreview = path.join(f.root, batch, later.previewFilename);
    fs.writeFileSync(laterPreview, 'invalid preview');
    const limited = scanPublication(f.root, f.manifestPath, { issueLimit: 2 });
    assert.equal(limited.status, 'BLOCKED');
    assert.equal(limited.issueLimitReached, 2);
    assert.deepEqual(limited.diagnostics.map(issue => issue.code), ['PUBLICATION_TAG_BLOCKED', 'PUBLICATION_TAG_BLOCKED']);
    assert.match(fs.readFileSync(path.join(f.root, limited.materialReport), 'utf8'), /掃描提前停止/);
    assert.equal(scanPublication(f.root, f.manifestPath, { issueLimit: 3 }).preflightBlocked, true);
    fs.writeFileSync(laterPreview, item('redstone', route));
    assert.throws(() => publishBIOBatch(f.root, f.manifestPath, { central: true, write: true }), /重新執行 scan-publication/);
});

test('SCAN continues past approved raw IDs to discover the next issues', t => {
    const f = fixture(t);
    centralMapping(f);
    f.save();
    const preview = draft(f, 'HM_TEST', 'FIRST_RAW');
    const text = fs.readFileSync(preview, 'utf8').replace('preview_source:', 'generated_by: obsf-mini-parser\npreview_source:')
        .replace('- [output:: 1]', '- [item:: SECOND_RAW] (qty:: 1)\n- [item:: THIRD_RAW] (qty:: 1)\n- [output:: 1]');
    fs.writeFileSync(preview, text);
    const limited = scanPublication(f.root, f.manifestPath, { issueLimit: 2 });
    assert.equal(limited.issueLimitReached, 2);
    assert.deepEqual(limited.diagnostics.map(issue => issue.message), ['FIRST_RAW', 'SECOND_RAW']);
    const report = path.join(f.root, limited.materialReport);
    const mark = () => fs.writeFileSync(report, fs.readFileSync(report, 'utf8').replaceAll('- [ ] [RAW_ID_REVIEW]', '- [x] [RAW_ID_REVIEW]'));
    mark();
    const next = scanPublication(f.root, f.manifestPath, { issueLimit: 2 });
    assert.equal(next.status, 'REVIEW');
    assert.deepEqual(next.diagnostics.map(issue => issue.message), ['THIRD_RAW']);
    assert.equal(next.approvedIssues.length, 2);
    mark();
    assert.equal(scanPublication(f.root, f.manifestPath, { issueLimit: 2 }).status, 'READY');
});

test('UAT-R1 N2 invalid metric keeps MC Preview dependencies resolved and emits one blocking error', t=>{
    const f=fixture(t);
    centralMapping(f);
    f.add('stick','木棒',item('stick','### 外部取得\n<!-- preferred -->\n- 採集：拾取。\n'));
    const entry=f.add('piston','活塞',item('piston','### 合成配方\n<!-- preferred -->\n- (Machine:: [[工作台]])\n'+
        '\t- [item:: [['+batch+'/木棒.preview|木棒]]] (qty:: 2)\n\t- [output:: 1]\n'));
    f.save();
    const file=path.join(f.root,batch,entry.previewFilename);
    const original=fs.readFileSync(file,'utf8');
    fs.writeFileSync(file,original.replace('\t- [output::','\t- [energy:: 能量] (qty:: 1e999)\n\t- [output::'));
    const result=scanPublication(f.root,f.manifestPath);
    assert.equal(result.status,'BLOCKED');
    assert.deepEqual(result.diagnostics.map(i=>i.code),['MET_INVALID']);
    assert.equal(result.diagnostics[0].approvalKey,undefined);
    fs.writeFileSync(file,original);
    assert.equal(scanPublication(f.root,f.manifestPath).status,'READY');
});

test('UAT-R1 Mini SCAN retains checked raw IDs across truncation, rejects INVALID and reopens only changed decisions', t=>{
    const f=fixture(t);
    centralMapping(f);
    f.save();
    const pathA=draft(f,'A_FIRST','FIRST_RAW'), pathZ=draft(f,'Z_LAST','LAST_RAW');
    for(const file of [pathA,pathZ])fs.writeFileSync(file,fs.readFileSync(file,'utf8')
        .replace('preview_source:','generated_by: obsf-mini-parser\npreview_source:'));
    const scan=limit=>scanPublication(f.root,f.manifestPath,{issueLimit:limit});
    const first=scan();
    const report=path.join(f.root,first.materialReport), read=()=>fs.readFileSync(report,'utf8');
    const approve=()=>fs.writeFileSync(report,read().replaceAll('[ ] [RAW_ID_REVIEW]','[x] [RAW_ID_REVIEW]'));
    assert.deepEqual(first.diagnostics.map(d=>d.code),['RAW_ID_REVIEW','RAW_ID_REVIEW']);
    approve();
    assert.equal(scan().status,'READY');
    assert.match(read(),/已確認紀錄/);
    const original=fs.readFileSync(pathA,'utf8');
    fs.writeFileSync(pathA,original.replace('FIRST_RAW','NEW_RAW'));
    assert.equal(scan(1).issueLimitReached,1);
    assert.match(read(),/尚未重驗/);
    assert.throws(()=>publishBIOBatch(f.root,f.manifestPath,{central:true,write:true}),/scan-publication/);
    const again=scan();
    assert.deepEqual(again.approvedIssues.map(i=>i.message),['LAST_RAW']);
    assert.deepEqual(again.diagnostics.map(i=>i.message),['NEW_RAW']);
    fs.writeFileSync(pathA,original.replace('- [output::','\t- [energy:: 能量] (qty:: 1e999)\n- [output::'));
    const invalid=scan();
    assert.equal(invalid.status,'BLOCKED');
    assert.ok(invalid.diagnostics.some(i=>i.code==='MET_INVALID'&&!i.approvalKey));
    assert.equal(invalid.diagnostics.filter(i=>['MET_INVALID','INVALID_BIO_METRIC'].includes(i.code)).length,1);
    assert.match(read(),/MET_INVALID.*數值超出範圍/);
    assert.match(read(),/^- \[ \] \[MET_INVALID\].*obsf:tag-progress /m);
    fs.writeFileSync(report,read().replace('[ ] [MET_INVALID]','[x] [MET_INVALID]'));
    const marked=scan();
    assert.equal(marked.status,'BLOCKED');
    assert.ok(marked.diagnostics.some(i=>i.code==='MET_INVALID'&&!i.approvalKey));
    assert.ok(!marked.approvedIssues.some(i=>i.code==='MET_INVALID'));
    assert.match(read(),/^- \[x\] \[MET_INVALID\]/m);
    fs.writeFileSync(pathA,original);
    assert.ok(!scan().diagnostics.some(i=>i.code==='MET_INVALID'));
    assert.doesNotMatch(read(),/MET_INVALID/);
    approve();
    assert.equal(scan().status,'READY');
});

test('central scan compares updated official files with the edited preview without altering either or the manifest', t => {
    const f = fixture(t);
    centralMapping(f);
    const old = item('stick', '### 外部取得\n<!-- preferred -->\n- 採集：拾取。\n').replace('id: STICK\n', 'id: STICK\nlevel: -1\n');
    const edited = old.replace('level: -1', 'level: 0');
    const entry = f.add('stick', '木棒', edited, old);
    f.save();
    const formal = path.join(f.root, entry.targetPath);
    const preview = path.join(f.root, batch, entry.previewFilename);
    const manifest = path.join(f.root, f.manifestPath);
    const manifestBefore = fs.readFileSync(manifest, 'utf8');
    fs.writeFileSync(formal, edited);
    assert.equal(scanPublication(f.root, f.manifestPath).status, 'READY');
    assert.equal(fs.readFileSync(preview, 'utf8'), edited);
    assert.equal(fs.readFileSync(formal, 'utf8'), edited);
    assert.equal(fs.readFileSync(manifest, 'utf8'), manifestBefore);

    fs.appendFileSync(formal, '\n');
    assert.throws(() => publishBIOBatch(f.root, f.manifestPath, { central: true, write: true }), /重新執行 scan-publication/);
    assert.equal(scanPublication(f.root, f.manifestPath).previousValidation, 'CHANGED');

    fs.appendFileSync(formal, '正式檔新增備註\n');
    const blocked = scanPublication(f.root, f.manifestPath);
    assert.equal(blocked.status, 'BLOCKED');
    assert.equal(blocked.diagnostics[0].code, 'PREVIEW_CONTENT_MISSING');
    assert.equal(blocked.diagnostics[0].sourceLine, fs.readFileSync(formal, 'utf8').split('\n').indexOf('正式檔新增備註') + 1);
    assert.ok(blocked.diagnostics[0].nearLine > 0);
    assert.equal(fs.readFileSync(preview, 'utf8'), edited);
    fs.appendFileSync(preview, '\n正式檔新增備註\n');
    assert.equal(scanPublication(f.root, f.manifestPath).status, 'READY');
});

test('accepted Preview differences disappear from the checklist and expire when the Preview changes', t => {
    const f = fixture(t);
    centralMapping(f);
    const draftText = item('stick', '### 外部取得\n<!-- preferred -->\n- 採集：拾取。\n\n# 用途\n');
    const original = draftText + '人工說明甲\n人工說明乙\n';
    const entry = f.add('stick', '木棒', draftText, original, { status: 'REVIEW' });
    f.save();
    const first = scanPublication(f.root, f.manifestPath);
    const missing = first.diagnostics.filter(issue => issue.code === 'PREVIEW_CONTENT_MISSING');
    assert.equal(missing.length, 2);
    assert.ok(missing.every(issue => issue.approvalKey));
    const report = path.join(f.root, first.materialReport);
    const markdown = fs.readFileSync(report, 'utf8');
    assert.ok(markdown.includes('[[' + batch + '/木棒.preview|' + entry.previewFilename + ']]'));
    assert.ok(markdown.includes('[[MC-物品資料庫/木棒|木棒.md]]:' + missing[0].sourceLine));
    const mark = only => {
        const text = fs.readFileSync(report, 'utf8').replace(/^(- )\[ \]( .*obsf:accept-preview .*)$/gm,
            (line, prefix, remainder) => !only || remainder.includes(only) ? prefix + '[x]' + remainder : line);
        fs.writeFileSync(report, text);
    };
    mark('人工說明甲');
    assert.equal(scanPublication(f.root, f.manifestPath).status, 'BLOCKED');
    const partial = fs.readFileSync(report, 'utf8');
    assert.doesNotMatch(partial, /\[PREVIEW_CONTENT_MISSING\].*人工說明甲/);
    assert.match(partial, /\[PREVIEW_CONTENT_MISSING\].*人工說明乙/);
    mark('PREVIEW_CONTENT_MISSING');
    assert.equal(scanPublication(f.root, f.manifestPath).status, 'REVIEW');
    const pendingOverwrite = fs.readFileSync(report, 'utf8');
    assert.doesNotMatch(pendingOverwrite, /\[PREVIEW_CONTENT_MISSING\]/);
    assert.match(pendingOverwrite, /^- \[ \] \[REVIEW_REQUIRED\]/m);
    assert.equal([...pendingOverwrite.matchAll(/<!-- obsf:approved-missing-content /g)].length, 2);
    mark('REVIEW_REQUIRED');
    assert.throws(() => publishBIOBatch(f.root, f.manifestPath, { central: true, write: true }), /重新執行 scan-publication/);
    const accepted = scanPublication(f.root, f.manifestPath);
    assert.equal(accepted.status, 'READY');
    assert.equal(accepted.approvedIssues.length, 3);
    assert.equal(scanPublication(f.root, f.manifestPath).previousValidation, 'UNCHANGED');
    assert.equal(fs.readFileSync(path.join(f.root, entry.targetPath), 'utf8'), original);
    fs.appendFileSync(path.join(f.root, batch, entry.previewFilename), '新預覽內容\n');
    assert.equal(scanPublication(f.root, f.manifestPath).status, 'BLOCKED');
    assert.match(fs.readFileSync(report, 'utf8'), /^- \[ \] \[PREVIEW_CONTENT_MISSING\]/m);
    assert.throws(() => publishBIOBatch(f.root, f.manifestPath, { central: true, write: true }), /重新執行 scan-publication/);
});

test('central scan inherits official timestamps and still locates other YAML conflicts in both files', t => {
    const f = fixture(t);
    centralMapping(f);
    const old = item('stick', '### 外部取得\n<!-- preferred -->\n- 採集：拾取。\n')
        .replace('id: STICK\n', 'id: STICK\nupdated: 2026-11-18 12:00\ncreated: "2026-11-17 12:00"\nsource_note: 手動\n');
    const entry = f.add('stick', '木棒', old, old);
    const piston = item('piston', '### 外部取得\n<!-- preferred -->\n- 採集：拾取。\n');
    f.add('piston', '活塞', piston.replace('id: PISTON\n', 'id: PISTON\ncreated: 2026-11-21 12:00\n'), piston);
    f.save();
    const formal = path.join(f.root, entry.targetPath);
    const preview = path.join(f.root, batch, entry.previewFilename);
    const latest = old.replace('updated: 2026-11-18', 'updated: 2026-11-20');
    fs.writeFileSync(formal, latest);
    for (const edited of [old.replace('2026-11-17', '2026-11-16'), old.replace(/^created:.*\n/m, '')]) {
        fs.writeFileSync(preview, edited);
        const result = scanPublication(f.root, f.manifestPath);
        assert.equal(result.status, 'READY', JSON.stringify(result.diagnostics, null, 2));
        const entries = preparePublication(f.root, f.manifestPath, { central: true }).entries;
        assert.match(entries[0].text, /^updated: 2026-11-20 12:00$/m);
        assert.match(entries[0].text, /^created: "2026-11-17 12:00"$/m);
        assert.match(entries[1].text, /^created: 2026-11-21 12:00$/m);
        assert.equal(fs.readFileSync(preview, 'utf8'), edited);
        assert.equal(fs.readFileSync(formal, 'utf8'), latest);
    }
    fs.writeFileSync(preview, old.replace('source_note: 手動', 'source_note: 自動'));
    const report = scanPublication(f.root, f.manifestPath);
    assert.equal(report.status, 'BLOCKED');
    const issue = report.diagnostics.find(value => value.code === 'YAML_DIFF');
    assert.equal(issue.field, 'source_note');
    assert.equal(issue.path, batch + '/' + entry.previewFilename);
    assert.equal(issue.line, 6);
    assert.equal(issue.sourcePath, entry.targetPath);
    assert.equal(issue.sourceLine, 6);
});

test('central scan blocks equipment cycles with full paths and publisher refuses them', t => {
    const f = fixture(t);
    centralMapping(f);
    const target = f.add('end_crystal', '終界水晶', item('end_crystal',
        '### 合成配方\n<!-- preferred -->\n- (Machine:: [[工作台]])\n- [item:: [[原木]]] (qty:: 1)\n'));
    const formal = (name, text) => fs.writeFileSync(path.join(f.root, 'MC-物品資料庫', name + '.md'), text);
    formal('工作台', item('crafting_table', '### 合成配方\n<!-- preferred -->\n- (Machine:: 無/從背包合成)\n- [item:: [[任意木材]]] (qty:: 4)\n'));
    formal('任意木材', '---\ntype: mc-tag\nid: PLANKS\nminecraft_tag: minecraft:planks\n---\n### Tag 代表材料\n<!-- preferred -->\n- [item:: [[橡木材]]]\n');
    const planks = item('oak_planks', '### 合成配方\n<!-- preferred -->\n- (Machine:: [[工作台]])\n- [item:: [[原木]]] (qty:: 1)\n- [output:: 4]\n');
    formal('橡木材', planks);
    formal('原木', item('oak_log', '### 外部取得\n<!-- preferred -->\n- 採集：森林。\n'));
    f.save();
    const first = scanPublication(f.root, f.manifestPath);
    assert.equal(first.status, 'BLOCKED');
    const issue = first.diagnostics.find(issue => issue.code === 'EQUIPMENT_DEPENDENCY_CYCLE');
    assert.equal(issue.path, target.targetPath);
    assert.deepEqual(issue.cycle, ['MC-物品資料庫/工作台.md', 'MC-物品資料庫/任意木材.md', 'MC-物品資料庫/橡木材.md', 'MC-物品資料庫/工作台.md']);
    assert.match(fs.readFileSync(path.join(f.root, first.materialReport), 'utf8'), /EQUIPMENT_DEPENDENCY_CYCLE.*橡木材/);
    assert.throws(() => publishBIOBatch(f.root, f.manifestPath, { central: true, write: true }), /重新執行 scan-publication/);
    assert.equal(fs.existsSync(path.join(f.root, target.targetPath)), false);
    formal('橡木材', planks.replace('(Machine:: [[工作台]])', '(Machine:: 無/手動)'));
    assert.equal(scanPublication(f.root, f.manifestPath).status, 'READY');
    assert.equal(publishBIOBatch(f.root, f.manifestPath, { central: true }).dryRun, true);
    
    formal('橡木材', planks);
    assert.throws(() => publishBIOBatch(f.root, f.manifestPath, { central: true, write: true }), /重新執行 scan-publication/);
});

test('central scan blocks missing, ambiguous and route-less equipment', t => {
    const f = fixture(t);
    centralMapping(f);
    f.add('stick', '木棒', item('stick', '### 合成配方\n<!-- preferred -->\n- (Machine:: [[未知設備]])\n- [item:: [[原木]]] (qty:: 1)\n'));
    fs.writeFileSync(path.join(f.root, 'MC-物品資料庫/原木.md'), item('oak_log', '### 外部取得\n<!-- preferred -->\n- 採集：森林。\n'));
    f.save();
    assert.ok(scanPublication(f.root, f.manifestPath).diagnostics.some(issue => issue.code === 'UNRESOLVED_MACHINE'));
    const machine = path.join(f.root, 'MC-物品資料庫/設備甲.md');
    fs.writeFileSync(machine, item('stone').replace('id: STONE\n', 'id: STONE\naliases:\n  - 未知設備\n'));
    assert.ok(scanPublication(f.root, f.manifestPath).diagnostics.some(issue => issue.code === 'INVALID_MACHINE_RECIPE'));
    fs.writeFileSync(path.join(f.root, 'MC-物品資料庫/設備乙.md'), item('dirt').replace('id: DIRT\n', 'id: DIRT\naliases:\n  - 未知設備\n'));
    assert.ok(scanPublication(f.root, f.manifestPath).diagnostics.some(issue => issue.code === 'AMBIGUOUS_MACHINE'));
});

test('central scan reports duplicate identity, multi-preferred and cycles without writing official BIOs', t => {
    const f = fixture(t);
    centralMapping(f);
    const vanilla = f.add('stick', '木棒', item('stick', '### 合成配方\n<!-- preferred -->\n- (Machine:: 工作台)\n- [item:: HM_TEST] (qty:: 1)\n'));
    f.save();
    const mini = draft(f, 'HM_TEST', 'minecraft:stick');
    let result = scanPublication(f.root, f.manifestPath);
    assert.equal(result.status, 'BLOCKED');
    const dependency = result.diagnostics.find(issue => issue.code === 'DEPENDENCY_BLOCKED' && issue.path === vanilla.targetPath);
    assert.equal(dependency?.previewPath, batch + '/' + vanilla.previewFilename);
    fs.appendFileSync(mini, '\n<!-- preferred -->\n');
    result = scanPublication(f.root, f.manifestPath);
    assert.ok(result.diagnostics.some(item => item.code === 'PREFERRED_REQUIRED'));
    fs.writeFileSync(mini.replace('HM_TEST.preview.md', 'duplicate.preview.md'), fs.readFileSync(mini, 'utf8').replace('HM_TEST.md', 'duplicate.md'));
    result = scanPublication(f.root, f.manifestPath);
    assert.ok(result.diagnostics.some(item => item.code === 'PREFLIGHT_BLOCKED' && /重複/.test(item.message)));
    assert.equal(fs.existsSync(path.join(f.root, vanilla.targetPath)), false);
});
const item = (id, body = '') => `---\ntype: mc-item\nid: ${id.toUpperCase()}\nminecraft_id: minecraft:${id}\n---\n\n# 合成/取得\n${body}`;
function git(root, ...args) {
    const run = spawnSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true });
    assert.equal(run.status, 0, run.error?.message || run.stderr);
    return run.stdout.trim();
}
function fixture(t, batchDirectory = batch) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'obsf-bio-publication-test-'));
    t.after(() => {
        assert.equal(path.dirname(root), path.resolve(os.tmpdir()));
        assert.ok(path.basename(root).startsWith('obsf-bio-publication-test-'));
        fs.rmSync(root, { recursive: true, force: true });
    });
    fs.mkdirSync(path.join(root, 'MC-物品資料庫'));
    fs.mkdirSync(path.join(root, batchDirectory), { recursive: true });
    git(root, 'init', '-b', 'codex/test');
    git(root, 'config', 'user.name', 'BIO test'); git(root, 'config', 'user.email', 'bio@example.invalid');
    git(root, 'config', 'core.autocrlf', 'false');
    fs.writeFileSync(path.join(root, 'sentinel.txt'), 'HEAD');
    git(root, 'add', 'sentinel.txt'); git(root, 'commit', '-m', 'fixture');
    const records = [];
    const add = (id, filename, text, original = null, extra = {}) => {
        const previewFilename = filename + '.preview.md', targetPath = 'MC-物品資料庫/' + filename + '.md';
        fs.writeFileSync(path.join(root, batchDirectory, previewFilename), text);
        if (original !== null) fs.writeFileSync(path.join(root, targetPath), original);
        const record = { identity: 'minecraft:' + id, kind: 'item', targetPath, sourcePath: original !== null ? targetPath : null,
            modelText: text, previewFilename, linkFilenames: [previewFilename], baselineSemantic: previewSemanticHash(text),
            baselineWithoutPreferred: previewSemanticHash(text, { ignorePreferred: true }),
            status: original !== null ? 'ADDITIVE_UPDATE' : 'NEW', approved: false, ...extra };
        records.push(record); return record;
    };
    const manifestPath = batchDirectory + '/BIO Publication.json';
    const save = () => fs.writeFileSync(path.join(root, manifestPath), JSON.stringify(publicationManifest(root, path.join(root, batchDirectory), structuredClone(records))));
    return { root, records, add, save, manifestPath };
}

test('publication identity accepts scanner entries and frontmatter with canonical identity priority', () => {
    assert.equal(identity({ minecraft_id: 'minecraft:oak_planks', id: 'OLD_PLANKS' }), 'minecraft:oak_planks');
    assert.equal(identity({ normalizedId: 'minecraft:oak_planks', legacyId: 'OLD_PLANKS' }), 'minecraft:oak_planks');
    assert.equal(identity({ id: 'STICK' }), 'minecraft:stick');
    assert.equal(identity({ legacyId: 'STICK' }), 'minecraft:stick');
    assert.equal(identity({ normalizedId: null, legacyId: 'PLANKS', tag_identity: 'minecraft:item_tag', minecraft_tag: 'minecraft:planks' }), 'tag:minecraft:planks');
    assert.equal(identity({ normalizedId: null, legacyId: 'ANY_WOOL', tag_identity: 'obsf:derived_ingredient_group', derived_group: 'obsf:color_family/wool' }), 'group:obsf:color_family/wool');
});

test('formalization rewrites links and choices but preserves images and code examples', () => {
    const source = `- [item:: [[${batch}/a.preview|A]]] (qty:: 2)\n` +
        `<!-- obsf:choices {"defaultName":"${batch}/a.preview","choices":[{"name":"${batch}/a.preview"}]} -->\n` +
        `![[${batch}/image.png]]\n\`\`\`md\n[[${batch}/a.preview]]\n\`\`\`\n`;
    const output = formalizePreview(source, new Map([[batch + '/a.preview', 'MC-物品資料庫/A']]));
    assert.match(output, /\[\[MC-物品資料庫\/A\|A\]\]/);
    assert.match(output, /"defaultName":"MC-物品資料庫\/A"/);
    assert.match(output, /!\[\[MC-自動化BIO\/preview\/batch\/test\/image.png\]\]/);
    assert.ok(output.includes('```md\n[[' + batch + '/a.preview]]'));
});

test('batch dry-run permits editable drop type and formatting without writing any BIO', t => {
    const f = fixture(t), text = item('stick', '### 外部取得\n<!-- preferred -->\n- 採集：測試。\n');
    const record = f.add('stick', '木棒', text); f.save();
    fs.writeFileSync(path.join(f.root, batch, record.previewFilename), text.replace('mc-item', 'mc-drop').replace('### 外部取得', '\n### 外部取得\n'));
    const result = publishBIOBatch(f.root, f.manifestPath);
    assert.equal(result.dryRun, true); assert.equal(result.changed, 1);
    assert.equal(fs.existsSync(path.join(f.root, record.targetPath)), false);
    assert.equal(git(f.root, 'for-each-ref', '--format=%(refname)', 'refs/obsf'), '');
});

test('publication creates linked item, drop and Tag, with a verified checkpoint and unchanged real index', t => {
    const f = fixture(t);
    centralMapping(f);
    const stick = f.add('stick', '木棒', item('stick', '### 外部取得\n<!-- preferred -->\n- 採集：拾取。\n'));
    const tagText = `---\ntype: mc-tag\nid: ANY_STICK\nminecraft_tag: minecraft:test_sticks\ntag_identity: minecraft:item_tag\n---\n\n### Tag 代表材料\n<!-- preferred -->\n- [item:: [[${batch}/木棒.preview|木棒]]]\n`;
    f.add('test_sticks', '任意木棒', tagText, null, { identity: 'tag:minecraft:test_sticks', kind: 'tag', values: ['minecraft:stick'] });
    f.add('piston', '活塞', item('piston', `### 合成配方\n<!-- preferred -->\n- (Machine:: [[工作台]])\n\t- [item:: [[${batch}/木棒.preview|木棒]]] (qty:: 2)\n\t- [output:: 1]\n`));
    f.save();
    fs.writeFileSync(path.join(f.root, batch, stick.previewFilename), fs.readFileSync(path.join(f.root, batch, stick.previewFilename), 'utf8').replace('mc-item', 'mc-drop'));
    fs.writeFileSync(path.join(f.root, 'sentinel.txt'), 'staged unrelated'); git(f.root, 'add', 'sentinel.txt');
    const staged = git(f.root, 'write-tree'), head = git(f.root, 'rev-parse', 'HEAD');
    const gitRoot = git(f.root, 'rev-parse', '--show-toplevel');
    const vaultRoot = process.platform === 'win32' ? f.root.replace(/^[a-z](?=:)/i,
        drive => gitRoot[0] === drive.toUpperCase() ? drive.toLowerCase() : drive.toUpperCase()) : f.root;
    scanForWrite(f);
    const result = publishBIOBatch(vaultRoot, f.manifestPath, { write: true });
    assert.equal(result.changed, 3); assert.equal(result.dryRun, false);
    assert.equal(git(f.root, 'write-tree'), staged); assert.equal(git(f.root, 'rev-parse', 'HEAD'), head);
    assert.match(result.checkpoint, /^refs\/obsf\/bio-checkpoints\//);
    const actual = fs.readFileSync(path.join(f.root, 'MC-物品資料庫/活塞.md'), 'utf8');
    assert.match(actual, /\[drop:: \[\[MC-物品資料庫\/木棒\|木棒\]\]\]/);
    assert.doesNotMatch(actual, /\.preview/);
    assert.match(actual, /^created: (\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2})\nupdated: \1$/m);
    const previewText = fs.readFileSync(path.join(f.root, batch, stick.previewFilename), 'utf8');
    assert.doesNotMatch(previewText, /^(?:created|updated):/m);
    const receipt = JSON.parse(fs.readFileSync(path.join(f.root, result.receipt), 'utf8'));
    assert.equal(receipt.status, 'COMPLETE'); assert.ok(receipt.files.every(file => file.created && file.written));
    for (const file of receipt.files) {
        const bytes = fs.readFileSync(path.join(f.root, file.path));
        assert.equal(file.candidateSHA256, createHash('sha256').update(bytes).digest('hex'));
        assert.notEqual(file.reviewedCandidateSHA256, file.candidateSHA256);
    }
});

test('archive compresses the verified batch and published drafts from the Chinese Preview folder', t => {
    const root = '@自動化BIO Preview';
    const f = fixture(t, root + '/batch/test');
    centralMapping(f);
    f.add('stick', '木棒', item('stick', '### 外部取得\n<!-- preferred -->\n- 採集：拾取。\n'));
    f.save();
    const publishedDraft = draft(f, 'HM_PUBLISHED', 'minecraft:stick', root);
    assert.equal(selectPublicationManifest(f.root), f.manifestPath);
    const scan = scanPublication(f.root, f.manifestPath);
    assert.equal(scan.status, 'READY');
    const publication = publishBIOBatch(f.root, f.manifestPath, { central: true, write: true });
    const unpublished = draft(f, 'HM_UNPUBLISHED', 'minecraft:stick', root);
    const original = fs.readFileSync(publishedDraft);
    const plan = archivePublication(f.root, f.manifestPath);
    assert.equal(plan.dryRun, true);
    assert.equal(plan.standalonePreviews, 1);
    assert.equal(fs.existsSync(path.join(f.root, plan.archive)), false);
    fs.appendFileSync(publishedDraft, '\n發布後新增\n');
    assert.throws(() => archivePublication(f.root, f.manifestPath, true), /在發布後已變更/);
    fs.writeFileSync(publishedDraft, original);
    const result = archivePublication(f.root, f.manifestPath, true);
    assert.equal(result.dryRun, false);
    assert.match(result.archive, /^開發資料\/review\/bio-published-previews\/[^/]+\.zip$/);
    const zip = fs.readFileSync(path.join(f.root, result.archive));
    assert.equal(zip.readUInt32LE(0), 0x04034b50);
    for (const file of [f.manifestPath, scan.materialReport, path.relative(f.root, publishedDraft),
        root + '/batch/test/木棒.preview.md']) {
        assert.equal(fs.existsSync(path.join(f.root, file)), false);
        assert.ok(zip.includes(Buffer.from(file.split(path.sep).join('/'), 'utf8')));
    }
    assert.ok(fs.existsSync(unpublished));
    assert.ok(result.removedEmptyFolders.includes(root + '/batch'));
    assert.equal(fs.existsSync(path.join(f.root, root, 'batch')), false);
    assert.ok(fs.existsSync(path.join(f.root, root)));
    assert.ok(fs.existsSync(path.join(f.root, publication.receipt)));
    assert.ok(fs.existsSync(path.join(f.root, 'MC-物品資料庫/木棒.md')));
});

test('updating an existing uncommitted BIO preserves pictures and notes in both target and checkpoint', t => {
    const f = fixture(t);
    centralMapping(f);
    const original = item('iron_ingot', '### 外部取得\n<!-- preferred -->\n- 採集：測試。\n\n![[image.png]]\n人工筆記\n')
        .replace('id: IRON_INGOT\n', 'id: IRON_INGOT\ncreated: "2026-08-08 11:22:33"\nupdated: 2026-08-08 12:00:00\n');
    f.add('iron_ingot', '鐵錠', original + '\n附加說明\n', original); f.save();
    scanForWrite(f);
    const result = publishBIOBatch(f.root, f.manifestPath, { write: true });
    assert.equal(git(f.root, 'show', result.checkpoint + ':MC-物品資料庫/鐵錠.md'), original.trim());
    const actual = fs.readFileSync(path.join(f.root, 'MC-物品資料庫/鐵錠.md'), 'utf8');
    assert.ok(actual.includes('![[image.png]]\n人工筆記'));
    assert.match(actual, /^created: "2026-08-08 11:22:33"$/m);
    assert.match(actual, /^updated: \d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/m);
    assert.doesNotMatch(actual, /^updated: 2026-08-08 12:00:00$/m);
    assert.doesNotMatch(actual, /^#更新需人工解析$/m);
});

test('stale sources and edited recipe quantities fail whole-batch preflight before any write', t => {
    const f = fixture(t), original = item('stick', '### 外部取得\n- 採集：拾取。\n');
    f.add('stick', '木棒', original, original);
    const piston = f.add('piston', '活塞', item('piston', '### 合成配方\n- (Machine:: 工作台)\n- [item:: 木棒] (qty:: 2)\n- [output:: 1]\n'));
    f.save(); fs.appendFileSync(path.join(f.root, 'MC-物品資料庫/木棒.md'), 'external edit');
    assert.throws(() => publishBIOBatch(f.root, f.manifestPath, { write: true }), /正式 BIO 已變更/);
    fs.writeFileSync(path.join(f.root, 'MC-物品資料庫/木棒.md'), original);
    const filename = path.join(f.root, batch, piston.previewFilename);
    fs.writeFileSync(filename, fs.readFileSync(filename, 'utf8').replace('qty:: 2', 'qty:: 3'));
    assert.throws(() => publishBIOBatch(f.root, f.manifestPath, { write: true }), /配方語意已變更/);
    assert.equal(fs.existsSync(path.join(f.root, piston.targetPath)), false);
    assert.equal(git(f.root, 'for-each-ref', '--format=%(refname)', 'refs/obsf'), '');
});

test('REVIEW is explicit, and skip-review cannot leave a published route pointing to an absent new BIO', t => {
    const f = fixture(t);
    f.add('stick', '木棒', item('stick'), null, { status: 'REVIEW' });
    f.add('piston', '活塞', item('piston', `### 合成配方\n- (Machine:: 工作台)\n- [item:: [[${batch}/木棒.preview]]] (qty:: 1)\n`));
    f.save();
    assert.throws(() => preparePublication(f.root, f.manifestPath), /REVIEW 尚未確認/);
    assert.throws(() => preparePublication(f.root, f.manifestPath, { skipReview: true }), /被略過/);
});

test('new-file collisions, source-data changes and main-branch writes are blocked', t => {
    const f = fixture(t);
    centralMapping(f);
    const record = f.add('stick', '木棒', item('stick', '### 外部取得\n<!-- preferred -->\n- 採集：拾取。\n'));
    f.save();
    fs.writeFileSync(path.join(f.root, record.targetPath), 'someone else');
    assert.throws(() => preparePublication(f.root, f.manifestPath), /新 BIO 已存在/);
    fs.unlinkSync(path.join(f.root, record.targetPath));
    fs.writeFileSync(path.join(f.root, 'Minecraft Review Decisions.json'), '{}');
    assert.throws(() => preparePublication(f.root, f.manifestPath), /來源／決策／Mapping 已變更/);
    fs.unlinkSync(path.join(f.root, 'Minecraft Review Decisions.json'));
    git(f.root, 'branch', '-m', 'main');
    scanForWrite(f);
    assert.throws(() => publishBIOBatch(f.root, f.manifestPath, { write: true }), /禁止在 main/);
    assert.equal(fs.existsSync(path.join(f.root, record.targetPath)), false);
});

test('renamed Recipe Mapping Draft changes invalidate a prepared publication', t => {
    const f = fixture(t);
    f.add('stick', '木棒', item('stick')); f.save();
    fs.writeFileSync(path.join(f.root, 'Recipe Mapping Draft.md'), '| provider | machine | section | enabled |\n| --- | --- | --- | --- |\n| | 工作台 | 常規 | true |\n');
    assert.throws(() => preparePublication(f.root, f.manifestPath), /來源／決策／Mapping 已變更/);
});

test('a corrupt last preview and deleted manual image prevent every earlier eligible write', t => {
    const f = fixture(t);
    f.add('stick', '木棒', item('stick'));
    const original = item('iron_ingot', '### 外部取得\n- 採集：測試。\n![[important.png]]\n手寫內容\n');
    f.add('iron_ingot', '鐵錠', original.replace('![[important.png]]\n', ''), original); f.save();
    assert.throws(() => publishBIOBatch(f.root, f.manifestPath, { write: true }), /更新預覽未保留目前正式 BIO/);
    assert.equal(fs.existsSync(path.join(f.root, 'MC-物品資料庫/木棒.md')), false);
    assert.equal(fs.readFileSync(path.join(f.root, 'MC-物品資料庫/鐵錠.md'), 'utf8'), original);
});

test('a write failure records the partial batch and leaves the old file and checkpoint recoverable', t => {
    const f = fixture(t);
    centralMapping(f);
    f.add('stick', '木棒', item('stick', '### 外部取得\n<!-- preferred -->\n- 採集：拾取。\n'));
    const original = item('iron_ingot', '### 外部取得\n<!-- preferred -->\n- 採集：測試。\n');
    f.add('iron_ingot', '鐵錠', original + '\n人工追加\n', original); f.save();
    const target = path.join(f.root, 'MC-物品資料庫/鐵錠.md'), rename = fs.renameSync;
    scanForWrite(f);
    fs.renameSync = (from, to) => { if (to === target) throw new Error('simulated locked file'); return rename(from, to); };
    try { assert.throws(() => publishBIOBatch(f.root, f.manifestPath, { write: true }), /simulated locked file.*還原點/); }
    finally { fs.renameSync = rename; }
    assert.equal(fs.readFileSync(target, 'utf8'), original);
    assert.equal(fs.existsSync(path.join(f.root, 'MC-物品資料庫/木棒.md')), true);
    const directory = path.join(f.root, '開發資料/review/bio-publications');
    const receipt = JSON.parse(fs.readFileSync(path.join(directory, fs.readdirSync(directory)[0]), 'utf8'));
    assert.equal(receipt.status, 'FAILED');
    assert.deepEqual(receipt.files.map(file => file.written), [true, false]);
    assert.equal(git(f.root, 'show', receipt.ref + ':MC-物品資料庫/鐵錠.md'), original.trim());
});

test('changing id while retaining minecraft_id is not treated as a type-only edit', t => {
    const f = fixture(t), record = f.add('stick', '木棒', item('stick')); f.save();
    const preview = path.join(f.root, batch, record.previewFilename);
    fs.writeFileSync(preview, fs.readFileSync(preview, 'utf8').replace('id: STICK', 'id: SOME_OTHER_ITEM'));
    assert.throws(() => preparePublication(f.root, f.manifestPath), /配方語意已變更/);
});

test('an existing editable preview can merge recipe headings, remove empty categories and restyle yield without regeneration', t => {
    const f = fixture(t);
    const first = '### 合成配方\n\n##### Minecraft 原版\n\n<!-- preferred -->\n' +
        '- **生產設備**：(Machine:: [[工作台]])\n\t**合成所需**：\n\t- [item:: 任意木材] (qty:: 2)\n\t**批產量**：[output:: 4]\n';
    const empty = '\n### 液體\n\n### 無限附加\n\n### 煉金術自傳-煉金術\n\n';
    const second = '### 合成配方\n\n##### Minecraft 原版\n\n' +
        '- **生產設備**：(Machine:: [[工作台]])\n\t**合成所需**：\n\t- [item:: 竹子] (qty:: 2)\n\t- [output:: 1]\n';
    const manual = '\n# 用途\n\n![[木棒.png]]\n人工用途說明\n';
    const original = item('stick', first + empty + second + manual);
    const entry = f.add('stick', '木棒', original, original); f.save();
    const editedBody = first.replace('**批產量**：', '- ') + second.replace('### 合成配方\n\n##### Minecraft 原版\n\n', '') + manual;
    const edited = item('stick', editedBody);
    assert.equal(previewSemanticHash(original), previewSemanticHash(edited));
    fs.writeFileSync(path.join(f.root, batch, entry.previewFilename), edited);
    const plan = preparePublication(f.root, f.manifestPath);
    const candidate = plan.entries[0].text;
    assert.equal((candidate.match(/^### 合成配方$/gm) || []).length, 1);
    assert.equal((candidate.match(/^##### Minecraft 原版$/gm) || []).length, 1);
    assert.doesNotMatch(candidate, /### 液體|### 無限附加|### 煉金術自傳|批產量/);
    assert.ok(candidate.includes('\t- [output:: 4]\n- **生產設備**'));
    assert.ok(candidate.endsWith(manual));
});

test('layout relaxation still refuses deleted manual prose and changed original route yield', t => {
    const f = fixture(t);
    const original = item('stick', '### 合成配方\n- (Machine:: 工作台)\n- [item:: 竹子] (qty:: 2)\n- [output:: 1]\n\n人工備註不得遺失\n');
    const entry = f.add('stick', '木棒', original.replace('人工備註不得遺失\n', ''), original); f.save();
    assert.throws(() => preparePublication(f.root, f.manifestPath), /更新預覽未保留目前正式 BIO/);
    fs.writeFileSync(path.join(f.root, batch, entry.previewFilename), original.replace('[output:: 1]', '[output:: 9]'));
    assert.throws(() => preparePublication(f.root, f.manifestPath), /配方語意已變更/);
});

test('preferred markers can be moved, added or removed without changing route values or rewriting edited layout', t => {
    const f = fixture(t);
    const original = item('stick', '### 合成配方\n<!-- preferred -->\n- (Machine:: 工作台)\n- [item:: 木材] (qty:: 2)\n- [output:: 4]\n' +
        '- (Machine:: 高爐)\n- [item:: 竹子] (qty:: 2)\n- [output:: 1]\n\n![[圖.png]]\n人工備註\n');
    const record = f.add('stick', '木棒', original, original); f.save();
    const plain = original.replace('<!-- preferred -->\n', '');
    const variants = [plain, plain.replace('- (Machine:: 高爐)', '<!-- preferred -->\n- (Machine:: 高爐)'),
        original.replace('- (Machine:: 高爐)', '<!-- preferred -->\n- (Machine:: 高爐)')];
    for (const edited of variants) {
        fs.writeFileSync(path.join(f.root, batch, record.previewFilename), edited);
        const candidate = preparePublication(f.root, f.manifestPath).entries[0].text;
        assert.equal((candidate.match(/<!-- preferred -->/g) || []).length, (edited.match(/<!-- preferred -->/g) || []).length);
        assert.ok(candidate.endsWith(edited.slice(edited.indexOf('# 合成/取得'))));
    }
    fs.writeFileSync(path.join(f.root, batch, record.previewFilename), variants[1].replace('qty:: 2', 'qty:: 9'));
    assert.throws(() => preparePublication(f.root, f.manifestPath), /配方語意已變更/);
});

test('Tag representative preferred edits retain exact membership rather than freezing the old representative name', () => {
    const header = '---\ntype: mc-item\nid: WOOL\nminecraft_tag: minecraft:wool\ntag_identity: minecraft:item_tag\n---\n';
    const first = header + '### Tag 代表材料\n<!-- preferred -->\n- [item:: 白色羊毛]\n- [item:: 黑色羊毛]\n';
    const second = header + '### Tag 代表材料\n- [item:: 白色羊毛]\n<!-- preferred -->\n- [item:: 黑色羊毛]\n';
    assert.notEqual(previewSemanticHash(first), previewSemanticHash(second));
    assert.equal(previewSemanticHash(first, { ignorePreferred: true }), previewSemanticHash(second, { ignorePreferred: true }));
    assert.notEqual(previewSemanticHash(first, { ignorePreferred: true }), previewSemanticHash(second.replace('黑色羊毛', '紅色羊毛'), { ignorePreferred: true }));
});

test('legacy batch preference upgrade backs up only its manifest, preserves edits and needs no regenerated preview', t => {
    const f = fixture(t);
    const original = item('stick', '### 外部取得\n<!-- preferred -->\n- 採集：拾取。\n- 交易：交換。\n');
    const record = f.add('stick', '木棒', original, null, { baselineWithoutPreferred: undefined }); f.save();
    const preview = path.join(f.root, batch, record.previewFilename);
    const edited = original.replace('type: mc-item', 'type: mc-drop').replace('### 外部取得', '\n### 外部取得\n');
    fs.writeFileSync(preview, edited);
    const result = allowPreferredEdits(f.root, f.manifestPath);
    assert.equal(result.upgraded, 1); assert.equal(result.formalBIOsWritten, 0);
    assert.equal(fs.readFileSync(preview, 'utf8'), edited);
    const backup = JSON.parse(fs.readFileSync(path.join(f.root, result.backup), 'utf8'));
    assert.equal(backup.entries[0].baselineWithoutPreferred, undefined);
    const moved = edited.replace('<!-- preferred -->\n', '').replace('- 交易：', '<!-- preferred -->\n- 交易：');
    fs.writeFileSync(preview, moved);
    assert.ok(preparePublication(f.root, f.manifestPath).entries[0].text.includes('<!-- preferred -->\n- 交易：'));
    assert.equal(allowPreferredEdits(f.root, f.manifestPath).alreadyEnabled, true);
    assert.equal(fs.existsSync(path.join(f.root, record.targetPath)), false);
});

test('legacy upgrade refuses to bless previously changed route values or preferences from a hash-only baseline', t => {
    const f = fixture(t);
    const original = item('stick', '### 合成配方\n<!-- preferred -->\n- (Machine:: 工作台)\n- [item:: 木材] (qty:: 2)\n- [output:: 4]\n');
    const record = f.add('stick', '木棒', original, null, { baselineWithoutPreferred: undefined }); f.save();
    const preview = path.join(f.root, batch, record.previewFilename);
    fs.writeFileSync(preview, original.replace('<!-- preferred -->\n', ''));
    assert.throws(() => preparePublication(f.root, f.manifestPath), /allow-preferred/);
    assert.throws(() => allowPreferredEdits(f.root, f.manifestPath), /先保留原 preferred/);
    fs.writeFileSync(preview, original.replace('qty:: 2', 'qty:: 9'));
    assert.throws(() => allowPreferredEdits(f.root, f.manifestPath), /先保留原 preferred/);
    assert.equal(fs.readdirSync(path.join(f.root, batch)).some(name => name.includes('.before-preferred-')), false);
});

test('LEVEL accepts blank and missing as zero, and rejects non-integer or unsafe values', () => {
    for (const metadata of [{}, { level: '' }, { level: '  ' }, { level: '0' }, { level: 0 }]) assert.equal(parseBIOLevel(metadata), 0);
    assert.equal(parseBIOLevel({ level: '0007' }), 7);
    assert.equal(parseBIOLevel({ level: '9007199254740991' }), Number.MAX_SAFE_INTEGER);
    for (const level of ['-1', '1.5', '1e3', 'NaN', 'Infinity', 'true', '9007199254740992', [], {}]) {
        assert.throws(() => parseBIOLevel({ level }), /LEVEL/);
    }
});

test('a new level-editable baseline preserves literal LEVEL and preferred edits but still locks quantity', t => {
    const f = fixture(t);
    const original = item('stick', '### 合成配方\n<!-- preferred -->\n- (Machine:: 工作台)\n- [item:: 木材] (qty:: 2)\n- [output:: 4]\n')
        .replace('id: STICK\n', 'id: STICK\nlevel:\n');
    const record = f.add('stick', '木棒', original, null, { baselineWithoutPreferredAndLevel: previewSemanticHash(original, { ignorePreferred: true, ignoreLevel: true }) });
    f.save();
    const filename = path.join(f.root, batch, record.previewFilename);
    const changed = original.replace('level:\n', 'level: 0007\n').replace('<!-- preferred -->\n', '');
    fs.writeFileSync(filename, changed);
    const candidate = preparePublication(f.root, f.manifestPath).entries[0].text;
    assert.match(candidate, /^level: 0007$/m);
    assert.doesNotMatch(candidate, /<!-- preferred -->/);
    fs.writeFileSync(filename, changed.replace('qty:: 2', 'qty:: 3'));
    assert.throws(() => preparePublication(f.root, f.manifestPath), /配方語意已變更/);
    fs.writeFileSync(filename, changed.replace('level: 0007', 'level: -1'));
    assert.throws(() => preparePublication(f.root, f.manifestPath), /LEVEL/);
    fs.writeFileSync(filename, changed.replace('level: 0007\n', ''));
    assert.doesNotMatch(preparePublication(f.root, f.manifestPath).entries[0].text, /^level:/m);
});

test('legacy level upgrade proves blank, zero and missing old values without replacing edited previews', t => {
    for (const oldLevel of [null, '', '0']) {
        const f = fixture(t);
        let original = item('stick', '### 外部取得\n<!-- preferred -->\n- 採集：拾取。\n');
        if (oldLevel !== null) original = original.replace('id: STICK\n', 'id: STICK\nlevel:' + (oldLevel ? ' ' + oldLevel : '') + '\n');
        const record = f.add('stick', '木棒', original); f.save();
        const filename = path.join(f.root, batch, record.previewFilename);
        const changed = (oldLevel === null ? original.replace('id: STICK\n', 'id: STICK\nlevel: 8\n')
            : original.replace(/^level:.*$/m, 'level: 8')).replace('type: mc-item', 'type: mc-drop');
        fs.writeFileSync(filename, changed);
        const result = allowLevelEdits(f.root, f.manifestPath);
        assert.equal(result.upgraded, 1); assert.equal(result.formalBIOsWritten, 0);
        assert.equal(fs.readFileSync(filename, 'utf8'), changed);
        const backup = JSON.parse(fs.readFileSync(path.join(f.root, result.backup), 'utf8'));
        assert.equal(backup.entries[0].baselineWithoutPreferredAndLevel, undefined);
        assert.match(preparePublication(f.root, f.manifestPath).entries[0].text, /^level: 8$/m);
        assert.equal(allowLevelEdits(f.root, f.manifestPath).alreadyEnabled, true);
        assert.equal(allowPreferredEdits(f.root, f.manifestPath).alreadyEnabled, true);
        assert.equal(fs.existsSync(path.join(f.root, record.targetPath)), false);
    }
});

test('source LEVEL is a bounded legacy proof candidate and the checkpoint retains its original value', t => {
    const f = fixture(t);
    centralMapping(f);
    const original = item('iron_ingot', '### 外部取得\n<!-- preferred -->\n- 採集：測試。\n![[原圖.png]]\n人工備註\n')
        .replace('id: IRON_INGOT\n', 'id: IRON_INGOT\nlevel: 5\n');
    const record = f.add('iron_ingot', '鐵錠', original, original); f.save();
    const filename = path.join(f.root, batch, record.previewFilename);
    fs.writeFileSync(filename, original.replace('level: 5', 'level: 007').replace('<!-- preferred -->\n', ''));
    assert.equal(allowLevelEdits(f.root, f.manifestPath).upgraded, 1);
    const initial = scanPublication(f.root, f.manifestPath);
    assert.equal(initial.status, 'REVIEW');
    assert.ok(initial.diagnostics.some(issue => issue.code === 'PREFERRED_CHANGE_REVIEW'));
    const report = path.join(f.root, initial.materialReport);
    fs.writeFileSync(report, fs.readFileSync(report, 'utf8').replace('- [ ] [PREFERRED_CHANGE_REVIEW]', '- [x] [PREFERRED_CHANGE_REVIEW]'));
    scanForWrite(f);
    const result = publishBIOBatch(f.root, f.manifestPath, { write: true });
    assert.match(fs.readFileSync(path.join(f.root, record.targetPath), 'utf8'), /^level: 007$/m);
    assert.match(git(f.root, 'show', result.checkpoint + ':' + record.targetPath), /^level: 5$/m);
});

test('legacy level upgrade never re-signs changed ingredients, identity or Base decisions', t => {
    const f = fixture(t);
    const original = item('stick', '### 合成配方\n<!-- preferred -->\n- (Machine:: 工作台)\n- [item:: 木材] (qty:: 2)\n- [output:: 4]\n')
        .replace('id: STICK\n', 'id: STICK\nlevel:\n');
    const record = f.add('stick', '木棒', original); f.save();
    const filename = path.join(f.root, batch, record.previewFilename);
    for (const changed of [original.replace('qty:: 2', 'qty:: 9'), original.replace('id: STICK\n', 'id: OTHER\n'),
        original.replace('level:\n', 'level:\nbase_material: true\n')]) {
        fs.writeFileSync(filename, changed.replace('level:\n', 'level: 7\n'));
        assert.throws(() => allowLevelEdits(f.root, f.manifestPath), /無法證明只有 LEVEL 修改/);
    }
    assert.equal(fs.readdirSync(path.join(f.root, batch)).some(name => name.includes('.before-level-')), false);
});

test('a strict legacy baseline cannot authorize preferred changes during level upgrade', t => {
    const f = fixture(t);
    const original = item('stick', '### 合成配方\n<!-- preferred -->\n- (Machine:: 工作台)\n- [item:: 木材] (qty:: 2)\n- [output:: 4]\n')
        .replace('id: STICK\n', 'id: STICK\nlevel:\n');
    const record = f.add('stick', '木棒', original, null, { baselineWithoutPreferred: undefined }); f.save();
    const filename = path.join(f.root, batch, record.previewFilename);
    fs.writeFileSync(filename, original.replace('level:\n', 'level: 1\n').replace('<!-- preferred -->\n', ''));
    assert.throws(() => allowLevelEdits(f.root, f.manifestPath), /須保留原 preferred/);
    fs.writeFileSync(filename, original.replace('level:\n', 'level: 1\n'));
    assert.equal(allowLevelEdits(f.root, f.manifestPath).upgraded, 1);
    fs.writeFileSync(filename, original.replace('level:\n', 'level: 2\n').replace('<!-- preferred -->\n', ''));
    assert.match(preparePublication(f.root, f.manifestPath).entries[0].text, /^level: 2$/m);
});

test('publication semantic hash compares reduced probability and byproduct quantities', () => {
    const body = '### 常規\n- (Machine:: 無/手動)\n- [item:: minecraft:stone] (qty:: 1)\n- [output:: 1]\n';
    const hash = suffix => previewSemanticHash(body + suffix);
    const chance = '- [chance:: 1/9]\n';
    const byproduct = '- [byproduct:: minecraft:cobblestone] (qty:: 1)\n';
    assert.equal(hash(''), hash('- [chance:: 1/1]\n'));
    assert.equal(hash(chance + byproduct), hash('- [chance:: 2/18]\n' + byproduct));
    assert.notEqual(hash(chance + byproduct), hash('- [chance:: 1/8]\n' + byproduct));
    assert.notEqual(hash(chance + byproduct), hash(chance + byproduct.replace('qty:: 1', 'qty:: 2')));
});

function scanForWrite(f) {
    const scan = scanPublication(f.root, f.manifestPath);
    assert.equal(scan.status, 'READY', JSON.stringify(scan.diagnostics));
}

function gateBatch(t, { update = false, missing = false, count = 1 } = {}) {
    const f = fixture(t);
    centralMapping(f);
    const page = (name, id) => fs.writeFileSync(path.join(f.root, 'MC-物品資料庫', name + '.md'), item(id,
        '### 外部取得\n<!-- preferred -->\n- 採集：測試。\n'));
    page('橡木材', 'oak_planks');
    if (!missing) page('樺木材', 'birch_planks');
    else {
        const dir = path.join(f.root, '參考資料/Minecraft');
        fs.mkdirSync(dir, {recursive:true});
        fs.writeFileSync(path.join(dir, 'zh_tw.json'), JSON.stringify({'block.minecraft.birch_planks':'樺木材'}));
    }
    const options = [{ name: '橡木材', qty: 1 }, { name: '樺木材', qty: 1 }];
    const route = n => '- (Machine:: 工作台)\n' +
        '<!-- obsf:choices ' + JSON.stringify({defaultName:'橡木材',choices:options}) + ' -->\n' +
        '- [item:: 橡木材] (qty:: 2)\n- [output:: ' + n + ']\n';
    const text = item('stick', '### 合成配方\n##### Minecraft 原版\n<!-- preferred -->\n' + Array.from({length:count}, (_, i) => route(4 + i)).join(''));
    const entry = f.add('stick', '木棒', text, update ? text : null);
    f.save();
    const file = path.join(f.root, batch, entry.previewFilename);
    const scan = () => scanPublication(f.root, f.manifestPath);
    const edit = value => fs.writeFileSync(file, value);
    const issue = code => {
        const result = scan();
        assert.ok(result.diagnostics.some(d => d.code === code), JSON.stringify(result.diagnostics));
        return result;
    };
    return { ...f, page, route, text, scan, edit, issue, options, file };
}

for (const [name, mutate] of Object.entries({
    machine: f => f.page('工作台', 'furnace'),
    hidden: f => f.page('樺木材', 'glass'),
    input: f => f.edit(f.text.replace('qty:: 2', 'qty:: 3')),
    output: f => f.edit(f.text.replace('output:: 4', 'output:: 9')),
    option: f => f.edit(f.text.replace(',"qty":1', ',"qty":2')),
    remove: f => f.edit(f.text.replace(',{"name":"樺木材","qty":1}', '')),
    material: f => f.edit(f.text.replaceAll('橡木材', '工作台')),
    extra: f => f.edit(f.text + f.route(5))
})) test('Vanilla gate rejects ' + name, t => {
    const f = gateBatch(t);
    assert.equal(f.scan().status, 'READY');
    mutate(f);
    const result = f.issue('VANILLA_RECIPE_MISMATCH');
    assert.equal(result.status, 'BLOCKED');
    assert.ok(!result.diagnostics.find(d => d.code === 'VANILLA_RECIPE_MISMATCH').approvalKey);
    assert.throws(() => publishBIOBatch(f.root, f.manifestPath, {central:true,write:true}), /掃描|scan-publication|阻斷/);
});

test('Vanilla gate rejects changed JSON', t => {
    const f = gateBatch(t);
    const dir = path.join(f.root, '參考資料/Minecraft');
    fs.mkdirSync(dir, {recursive:true});
    fs.writeFileSync(path.join(dir, 'changed.json'), '{}');
    assert.equal(f.issue('VANILLA_SOURCE_CHANGED').status, 'BLOCKED');
});

test('Vanilla gate rejects a missing lock', t => {
    const f = gateBatch(t);
    const file = path.join(f.root, f.manifestPath);
    const manifest = JSON.parse(fs.readFileSync(file));
    delete manifest.entries[0].recipeLock;
    fs.writeFileSync(file, JSON.stringify(manifest));
    assert.equal(f.issue('REVIEW_BINDING_MISSING').status, 'BLOCKED');
});

test('Vanilla gate requires SCAN even without central', t => {
    const f = gateBatch(t);
    assert.throws(() => publishBIOBatch(f.root, f.manifestPath, {write:true}), /scan-publication/);
});

test('Vanilla gate permits reordered options and notes', t => {
    const f = gateBatch(t);
    f.edit(f.text.replace(JSON.stringify(f.options), JSON.stringify([...f.options].reverse())) + '- [note:: 測試]\n');
    assert.equal(f.scan().status, 'READY');
});

test('Vanilla gate only reviews one pure addition on update', t => {
    const f = gateBatch(t, {update:true});
    f.edit(f.text + f.route(5));
    const result = f.issue('VANILLA_ROUTE_REVIEW');
    assert.equal(result.status, 'REVIEW');
    const report = path.join(f.root, result.materialReport);
    fs.writeFileSync(report, fs.readFileSync(report, 'utf8').replace('- [ ] [VANILLA_ROUTE_REVIEW]', '- [x] [VANILLA_ROUTE_REVIEW]'));
    assert.equal(f.scan().status, 'READY');
    assert.equal(publishBIOBatch(f.root, f.manifestPath, {central:true}).dryRun, true);
    f.edit(f.text + f.route(5) + f.route(6));
    assert.throws(() => publishBIOBatch(f.root, f.manifestPath, {central:true,write:true}), /scan-publication/);
    assert.equal(f.issue('VANILLA_RECIPE_MISMATCH').status, 'BLOCKED');
});


test('Vanilla gate checks identities after unresolved materials are created', t => {
    const f = gateBatch(t, {missing:true});
    f.page('樺木材', 'birch_planks');
    assert.equal(f.scan().status, 'READY');
    f.page('樺木材', 'stone');
    assert.equal(f.issue('VANILLA_RECIPE_MISMATCH').status, 'BLOCKED');
});

test('Vanilla gate refresh uses the source model and cannot promote an edited recipe', t => {
    const f = gateBatch(t);
    function refresh() {
        const context = openBatchRefresh(f.root, f.manifestPath, ['木棒.preview']);
        const updates = context.selected.map(file => ({...file, modelText:f.text, refreshed:file.text + '\n'}));
        finishBatchRefresh(context, updates, [], true);
    }
    refresh();
    assert.equal(f.scan().status, 'READY');
    f.page('工作台', 'furnace');
    refresh();
    assert.equal(f.issue('VANILLA_RECIPE_MISMATCH').status, 'BLOCKED');
    f.page('工作台', 'crafting_table');
    f.edit(f.text.replace('qty:: 2','qty:: 7'));
    refresh();
    assert.equal(f.issue('VANILLA_RECIPE_MISMATCH').status, 'BLOCKED');
    assert.throws(() => publishBIOBatch(f.root, f.manifestPath, {central:true,write:true}), /掃描|scan-publication/);
    assert.ok(!fs.existsSync(path.join(f.root, 'MC-物品資料庫/木棒.md')));
});

test('Vanilla gate rejects multiple removals but allows confirmation of a single removal', t => {
    const f = gateBatch(t, {update:true, count:3});
    f.edit(f.text.replace(f.route(5),'').replace(f.route(6),''));
    assert.equal(f.issue('VANILLA_RECIPE_MISMATCH').status, 'BLOCKED');
    f.edit(f.text.replace(f.route(5),''));
    const result = f.issue('VANILLA_ROUTE_REVIEW');
    assert.equal(result.status, 'REVIEW');
    const report = path.join(f.root, result.materialReport);
    fs.writeFileSync(report, fs.readFileSync(report, 'utf8').replaceAll('- [ ] ', '- [x] '));
    assert.equal(f.scan().status, 'READY');
    const reviewed = preparePublication(f.root, f.manifestPath, {central:true});
    const receipt = publishBIOBatch(f.root, f.manifestPath, {write:true});
    assert.equal(receipt.changed, 1);
    const written = JSON.parse(fs.readFileSync(path.join(f.root, receipt.receipt))).files[0];
    assert.equal(written.reviewedCandidateSHA256, reviewed.entries[0].candidateSHA256);
    assert.equal(written.previewSHA256, reviewed.entries[0].previewSHA256);
});

test('Vanilla gate blocks attempts to confirm an altered route and accepts equivalent IDs', t => {
    const f = gateBatch(t, {update:true});
    const file = path.join(f.root, 'MC-物品資料庫/工作台.md');
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('id: CRAFTING_TABLE','id: minecraft:crafting_table'));
    assert.equal(f.scan().status, 'READY');
    f.edit(f.text.replace('qty:: 2','qty:: 9'));
    const result = f.issue('VANILLA_RECIPE_MISMATCH');
    const report = path.join(f.root, result.materialReport);
    fs.writeFileSync(report, fs.readFileSync(report, 'utf8').replaceAll('- [ ] ', '- [x] '));
    assert.equal(f.issue('VANILLA_RECIPE_MISMATCH').status, 'BLOCKED');
});


test('Vanilla gate accepts a Preferred move without changing source routes', t => {
    const f = gateBatch(t, {update:true, count:2});
    f.edit(f.text.replace('<!-- preferred -->\n','').replace(f.route(5),'<!-- preferred -->\n' + f.route(5)));
    const scan = f.scan();
    assert.equal(scan.status, 'REVIEW', JSON.stringify(scan.diagnostics));
    assert.ok(scan.diagnostics.some(d => d.code === 'PREFERRED_CHANGE_REVIEW'));
    assert.ok(scan.diagnostics.every(d => !d.code.startsWith('VANILLA_')));
});

test('Vanilla gate excludes unrelated decisions from recipe locks', t => {
    const f = gateBatch(t);
    fs.writeFileSync(path.join(f.root, 'Minecraft Review Decisions.json'), JSON.stringify({
        schemaVersion:1, targets:{}, revocations:[], normalizedTargets:{'slimefun:OTHER':{reviewed:true}}
    }));
    assert.equal(f.scan().status, 'READY');
});

test('Vanilla gate binds explicit except-self choices, including quantities and hidden members', t => {
    const f = fixture(t);
    centralMapping(f);
    const put = (name, text) => fs.writeFileSync(path.join(f.root, 'MC-物品資料庫', name + '.md'), text);
    for (const [name, id] of [['白羊毛','white_wool'],['黑羊毛','black_wool']])
        put(name, item(id, '### 外部取得\n<!-- preferred -->\n- 採集：測試。\n'));
    put('任意羊毛','---\ntype: mc-tag\nid: ANY_WOOL\ntag_identity: obsf:derived_ingredient_group\nderived_group: obsf:color_family/wool\n---\n' +
        '### Tag 代表材料\n<!-- preferred -->\n- [item:: [[白羊毛]]]\n- [item:: [[黑羊毛]]]\n');
    const choices = [{name:'白羊毛',qty:1},{name:'黑羊毛',qty:2}];
    const make = options => item('red_wool', '### 合成配方\n##### Minecraft 原版\n<!-- preferred -->\n- (Machine:: 工作台)\n' +
        '<!-- obsf:choices ' + JSON.stringify({defaultName:'白羊毛',choices:options}) + ' -->\n' +
        '<!-- except self -->\n- [item:: 白羊毛] (qty:: 1)\n- [output:: 1]\n');
    const record = f.add('red_wool','紅羊毛', make(choices));
    f.save();
    scanForWrite(f);
    for (const options of [[choices[0],{name:'黑羊毛',qty:3}], [choices[0]]]) {
        fs.writeFileSync(path.join(f.root, batch, record.previewFilename), make(options));
        const scan = scanPublication(f.root, f.manifestPath);
        assert.equal(scan.status, 'BLOCKED', JSON.stringify(scan.diagnostics));
        assert.ok(scan.diagnostics.some(d => d.code === 'VANILLA_RECIPE_MISMATCH'));
    }
});

const vanillaReader = require('../../BIO engine/BIO 相關模組/搜尋介面模塊/bio_reader_v4');

function semanticBatch(t, text, id = 'stick', title = '木棒', pages = ['oak_planks', 'birch_planks']) {
    const f = fixture(t);
    centralMapping(f);
    for (const key of pages) {
        const name = ({oak_planks:'橡木材', birch_planks:'樺木材'})[key] || key.replaceAll('_', ' ');
        fs.writeFileSync(path.join(f.root, 'MC-物品資料庫', name + '.md'),
            item(key, '### 外部取得\n<!-- preferred -->\n- 採集：測試。\n'));
    }
    const record = f.add(id, title, text);
    f.save();
    const preview = path.join(f.root, batch, record.previewFilename);
    const target = path.join(f.root, record.targetPath);
    function reject(value) {
        fs.writeFileSync(preview, value);
        const scan = scanPublication(f.root, f.manifestPath);
        assert.equal(scan.status, 'BLOCKED', JSON.stringify(scan.diagnostics));
        const mismatch = scan.diagnostics.find(d => d.code === 'VANILLA_RECIPE_MISMATCH');
        assert.ok(mismatch && !mismatch.approvalKey, JSON.stringify(scan.diagnostics));
        assert.throws(() => publishBIOBatch(f.root, f.manifestPath, {central:true, write:true}), /掃描|scan-publication|阻斷/);
        assert.equal(fs.existsSync(target), false);
    }
    function publish(value) {
        fs.writeFileSync(preview, value);
        scanForWrite(f);
        assert.equal(publishBIOBatch(f.root, f.manifestPath, {central:true, write:true}).changed, 1);
        return vanillaReader.parseBIO(fs.readFileSync(target, 'utf8')).recipes[0];
    }
    scanForWrite(f);
    return { reject, publish };
}

test('Vanilla gate N01 generated poppy effect', t => {
    const vanilla = require('../../BIO engine/BIO 相關模組/MC解析器模塊');
    const sourceFile = '參考資料/Minecraft/recipe/suspicious_stew_from_poppy.json';
    const json = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../..', sourceFile), 'utf8'));
    const { itemRegistry } = vanilla.createVanillaPipeline({recipeEntries:[{sourceFile, json}]});
    const model = vanilla.bio.createBIOGenerationModel(json.result.id, {itemRegistry, bioRegistry:new Map()});
    const preview = vanilla.bio.renderBIOPreview(model, {translations:{'effect.minecraft.night_vision':'夜視'}});
    const text = item('suspicious_stew', preview.slice(preview.indexOf('### 合成配方'), preview.indexOf('# 用途')));
    assert.match(text, /效果：夜視；持續時間 100 ticks/);
    const f = semanticBatch(t, text, 'suspicious_stew', '可疑的燉湯', json.ingredients.map(id => id.slice(10)));
    f.reject(text.replace('夜視；持續時間 100', '劇毒；持續時間 999'));
    f.reject(text.replace('100 ticks', '999 ticks'));
    const route = f.publish(text.replace('type:', 'updated: 2026-12-27\ntype:') + '- [note:: 人工備忘]\n');
    assert.match(vanillaReader.recipeLabel(route), /夜視；持續時間 100 ticks/);
});

const vanillaRoute = body => item('stick', '### 合成配方\n##### Minecraft 原版\n<!-- preferred -->\n' +
    '- (Machine:: 工作台)\n' + body + '- [output:: 4]\n');
const plank = '- [item:: 橡木材] (qty:: 1)\n';

test('Vanilla gate N01 component attributes', t => {
    const text = vanillaRoute(plank) + '~~~json\n{"minecraft:suspicious_stew_effects":[{"id":"minecraft:night_vision","duration":100,"meta":{"a":1}}]}\n~~~\n';
    const f = semanticBatch(t, text);
    for (const [from,to] of [['night_vision','poison'],['100','999'],['"a":1','"a":2']]) f.reject(text.replace(from,to));
    const route = f.publish(text.replace('"id":"minecraft:night_vision","duration":100', '"duration": 100, "id":"minecraft:night_vision"'));
    assert.match(vanillaReader.recipeLabel(route), /night_vision 100 ticks/);
});

test('Vanilla gate N01 rendered variant attributes', t => {
    const text = vanillaRoute(plank);
    const f = semanticBatch(t, text);
    for (const note of ['效果:劇毒','成品資訊（color）：red','成品資訊(color):red','效果補充資訊：{"level":2}',
        '繼承輸入物品 Components：true','材料角色：["input","material"]','可以存入物品'])
        f.reject(text + '- [note:: ' + note + ']\n');
    f.publish(text + '\n- [note:: 自訂註記]\n');
});

function choiceSlots(count, reverse = false) {
    const choices = [{name:'橡木材',qty:1},{name:'樺木材',qty:2}];
    if (reverse) choices.reverse();
    const slot = '<!-- obsf:choices ' + JSON.stringify({defaultName:choices[0].name, choices}) + ' -->\n' +
        '- [item:: ' + choices[0].name + '] (qty:: ' + (2 / count) + ')\n';
    return vanillaRoute(slot.repeat(count));
}

for (const count of [2,1]) test('Vanilla gate N02 independent slots ' + count, t => {
    const f = semanticBatch(t, choiceSlots(count));
    f.reject(choiceSlots(3 - count));
    f.reject(choiceSlots(count).replace('"qty":2','"type":"drop","qty":2'));
    const route = f.publish(choiceSlots(count, true));
    const saved = new Map(['橡木材','樺木材'].map((name,i) => [vanillaReader.ingredientKey('p',route.key,i),name]));
    const selected = vanillaReader.chooseRecipe('p',[route],new Map(),saved);
    assert.deepEqual(selected.ingredients.map(i => [i.name,i.qty]),
        count === 2 ? [['橡木材',1],['樺木材',2]] : [['橡木材',2]]);
});

test('Vanilla gate N02 fixed material equivalence', t => {
    const f = semanticBatch(t, vanillaRoute(plank.repeat(2)));
    f.reject(vanillaRoute(plank.replace('item::','drop::') + plank));
    assert.equal(f.publish(vanillaRoute(plank.replace('qty:: 1','qty:: 2'))).ingredients[0].qty, 2);
});

for (const [field,from,to] of [['provider','Minecraft 原版','海曼科技院'],['section','合成配方','私人配方']])
    test('Vanilla gate N03 ' + field, t => {
        const text = vanillaRoute(plank);
        const f = semanticBatch(t, text);
        const edited = text.replace(from,to);
        const eligible = recipes => vanillaReader.allowedRecipes({recipes}, new Set(['合成配方']),
            route => vanillaReader.providerAllowed(route.provider, new Set(['MC-物品資料庫'])));
        assert.equal(eligible(vanillaReader.parseBIO(edited).recipes).length, 0);
        f.reject(edited);
        const route = f.publish(text.replace(from, '  ' + from + '  '));
        assert.equal(eligible([route]).length, 1);
    });

test('Vanilla gate N03 source identities', t => {
    const text = vanillaRoute(plank);
    const f = semanticBatch(t, text);
    for (const field of ['recipe','machine']) f.reject(text + '<!-- obsf:source-' + field + ' OTHER -->\n');
});

test('Vanilla gate N03 refresh requires current source binding', t => {
    const f = gateBatch(t);
    const manifestFile = path.join(f.root, f.manifestPath);
    const manifest = JSON.parse(fs.readFileSync(manifestFile));
    manifest.entries[0].recipeLock.schemaVersion = 1;
    fs.writeFileSync(manifestFile, JSON.stringify(manifest));
    assert.equal(f.issue('REVIEW_BINDING_MISSING').status, 'BLOCKED');
    const context = openBatchRefresh(f.root, f.manifestPath, ['木棒.preview']);
    const updates = context.selected.map(file => ({...file, modelText:f.text, refreshed:file.text + '\n'}));
    assert.throws(() => finishBatchRefresh(context, updates, [], true), /缺少配方綁定/);
});

test('Vanilla gate N01 incremental attributes do not duplicate an existing route', t => {
    const original = vanillaRoute(plank) + '- [note:: 人工說明]\n';
    const generated = vanillaRoute(plank) + '- [note:: 材料角色：["input","material"]]\n' +
        '- [note:: 繼承輸入物品 Components：true]\n';
    const merged = refreshVanillaRecipeBlocks(original, generated);
    assert.equal(vanillaReader.parseBIO(merged).recipes.length, 1);
    assert.match(merged, /人工說明/);
    const f = semanticBatch(t, generated);
    f.reject(generated.replace('true','false'));
    f.publish(generated);
});

test('Vanilla gate N02 slot multiplicity and order', t => {
    const text = choiceSlots(2);
    const slot = text.slice(text.indexOf('<!-- obsf:choices'), text.indexOf('- [output::'));
    const one = slot.slice(0, slot.indexOf('<!-- obsf:choices', 1));
    const two = one.replace('qty:: 1', 'qty:: 2');
    const f = semanticBatch(t, vanillaRoute(one + one + two));
    f.reject(vanillaRoute(one + two));
    f.reject(vanillaRoute(one + one + one + two));
    assert.deepEqual(f.publish(vanillaRoute(two + one + one)).ingredients.map(i => i.qty), [2,1,1]);
});

test('Vanilla gate N02 derived choice type follows linked batch classification', t => {
    const f = fixture(t);
    centralMapping(f);
    const oak = f.add('oak_planks','橡木材', item('oak_planks','### 外部取得\n<!-- preferred -->\n- 採集：測試。\n'));
    f.add('birch_planks','樺木材', item('birch_planks','### 外部取得\n<!-- preferred -->\n- 採集：測試。\n'));
    const text = choiceSlots(1).replace('[item:: 橡木材]', '[item:: [[橡木材]]]').replaceAll('橡木材', batch + '/橡木材.preview').replaceAll('樺木材', batch + '/樺木材.preview');
    const stick = f.add('stick','木棒',text);
    f.save();
    fs.writeFileSync(path.join(f.root,batch,oak.previewFilename), oak.modelText.replace('mc-item','mc-drop'));
    scanForWrite(f);
    assert.equal(publishBIOBatch(f.root,f.manifestPath,{central:true,write:true}).changed, 3);
    const route = vanillaReader.parseBIO(fs.readFileSync(path.join(f.root,stick.targetPath),'utf8')).recipes[0];
    assert.deepEqual(route.ingredients[0].choices.map(c => c.type), ['drop','item']);
});

test('V-02 locks a marked mini preview even with a prior READY report and manual approval', t => {
    const f = fixture(t);
    centralMapping(f);
    f.add('stick', '木棒', item('stick', '### 外部取得\n<!-- preferred -->\n- 採集：拾取。\n'));
    f.save();
    const mini = draft(f, 'HM_TEST', 'minecraft:stick');
    assert.equal(scanPublication(f.root, f.manifestPath).status, 'READY');
    fs.appendFileSync(mini, '\n- [x] approved\n<!-- obsf:met %5B%7B%22gate%22%3A%22READY%22%7D%5D -->\n');
    for (const central of [true,false])
        assert.throws(() => publishBIOBatch(f.root, f.manifestPath, { central, write:true }), /MET HOLD/);
    assert.notEqual(scanPublication(f.root, f.manifestPath).status, 'READY');
    assert.equal(fs.existsSync(path.join(f.root,'SF-海曼科技院/HM_TEST.md')),false);
});

test('V-02 rejects the generated estimate section after stripping HTML comments', t => {
    const f=fixture(t);
    centralMapping(f);
    f.add('stick','木棒',item('stick')); f.save();
    const mini=draft(f,'HM_TEST','minecraft:stick');
    fs.appendFileSync(mini,'\n## 加工估算（隔離預覽，禁止發布）\n\n- 8 J\n');
    assert.throws(()=>publishBIOBatch(f.root,f.manifestPath,{central:true,write:true}),/MET HOLD/);
});

for (const update of [false,true]) {
    test('V-02 Vanilla batch blocks mixed-case marker on ' + (update ? 'update' : 'new BIO'), t => {
        const f=fixture(t);
        centralMapping(f);
        const ext='### 外部取得\n<!-- preferred -->\n- 採集：拾取。\n';
        const original=update ? item('stick',ext) : null;
        const text=item('stick',ext+'- 交易：新增方式。\n<!-- ObSf:MeT %5B%5D -->\n');
        const record=f.add('stick','木棒',text,original);
        f.save();
        const target=path.join(f.root,record.targetPath);
        assert.equal(scanPublication(f.root,f.manifestPath).status,'BLOCKED');
        assert.throws(()=>publishBIOBatch(f.root,f.manifestPath,{central:true,write:true}),/MET HOLD/);
        assert.equal(fs.existsSync(target)?fs.readFileSync(target,'utf8'):null,original);
    });
}

test('V-02 Vanilla batch permits prose and a different comment name', t => {
    const f=fixture(t);
    centralMapping(f);
    const text=item('stick','### 外部取得\n<!-- preferred -->\n- 採集：說明 obsf:met。\n<!-- obsf:metal-note -->\n');
    const record=f.add('stick','木棒',text);
    f.save();
    assert.equal(scanPublication(f.root,f.manifestPath).status,'READY');
    publishBIOBatch(f.root,f.manifestPath,{central:true,write:true});
    assert.match(fs.readFileSync(path.join(f.root,record.targetPath),'utf8'),/obsf:metal-note/);
});

test('V5.5 SCAN accepts equivalent capacity, reviews manual edits and blocks MET provenance independently',t=>{
    const f=fixture(t);
    centralMapping(f);
    const body=item('stick','### 外部取得\n<!-- preferred -->\n- 採集：拾取。\n')
        .replace('# 合成/取得','- [capacity:: 儲能容量] (qty:: 1.6E7)\n# 合成/取得');
    const rec=f.add('stick','木棒',body);f.save();
    assert.match(body,/capacity::/);
    const file=path.join(f.root,batch,rec.previewFilename);
    fs.writeFileSync(file,body.replace('1.6E7','16000000'));
    assert.equal(scanPublication(f.root,f.manifestPath).status,'READY');
    fs.writeFileSync(file,body.replace('1.6E7','1.7e7'));
    const review=scanPublication(f.root,f.manifestPath);
    assert.equal(review.status,'REVIEW');
    const checklist=path.join(f.root,review.materialReport);
    assert.match(fs.readFileSync(checklist,'utf8'),/METRIC_EDIT_REVIEW.*obsf:accept-preview/);
    fs.writeFileSync(checklist,fs.readFileSync(checklist,'utf8').replace('[ ] [METRIC_EDIT_REVIEW]','[x] [METRIC_EDIT_REVIEW]'));
    assert.equal(scanPublication(f.root,f.manifestPath).status,'READY');
    fs.writeFileSync(file,body.replace(/- \[capacity::.*\n/,''));
    assert.throws(()=>publishBIOBatch(f.root,f.manifestPath,{central:true,write:true}),/scan-publication/);
    assert.equal(scanPublication(f.root,f.manifestPath).status,'REVIEW');
    fs.writeFileSync(file,body.replace('---\n','---\npreview_met: 5.5\n'));
    assert.match(scanPublication(f.root,f.manifestPath).diagnostics[0].message,/MET HOLD/);
    assert.throws(()=>publishBIOBatch(f.root,f.manifestPath,{central:true,write:true}),/MET HOLD/);
    for(const bad of ['NaN','-3']){
        fs.writeFileSync(file,body.replace('1.6E7',bad));
        assert.equal(scanPublication(f.root,f.manifestPath).status,'BLOCKED');
    }
    fs.writeFileSync(file,body);
    const manifest=path.join(f.root,f.manifestPath);
    fs.writeFileSync(manifest,JSON.stringify({...JSON.parse(fs.readFileSync(manifest)),metEvidence:[]}));
    assert.equal(scanPublication(f.root,f.manifestPath).status,'BLOCKED');
    assert.throws(()=>publishBIOBatch(f.root,f.manifestPath,{central:true,write:true}),/MET HOLD/);
});

test('existing BIO metric deletion uses existing review and preserves notes', t=>{
    const f=fixture(t);
    centralMapping(f);
    const original=item('iron_ingot','### 外部取得\n<!-- preferred -->\n- 採集：測試。\n\n人工筆記\n')
        .replace('# 合成/取得','- [capacity:: 儲能容量] (qty:: 64)\n# 合成/取得');
    const rec=f.add('iron_ingot','鐵錠',original,original);f.save();
    const file=path.join(f.root,batch,rec.previewFilename);
    fs.writeFileSync(file,original.replace(/- \[capacity::.*\n/,''));
    const review=scanPublication(f.root,f.manifestPath);
    assert.deepEqual(review.diagnostics.map(i=>i.code),['METRIC_EDIT_REVIEW']);
    const checklist=path.join(f.root,review.materialReport);
    fs.writeFileSync(checklist,fs.readFileSync(checklist,'utf8').replace('[ ] [METRIC_EDIT_REVIEW]','[x] [METRIC_EDIT_REVIEW]'));
    assert.equal(scanPublication(f.root,f.manifestPath).status,'READY');
    publishBIOBatch(f.root,f.manifestPath,{central:true,write:true});
    const formal=fs.readFileSync(path.join(f.root,rec.targetPath),'utf8');
    assert.doesNotMatch(formal,/capacity::|待確認清單/);
    assert.match(formal,/人工筆記/);
});

for (const layer of ['filename','diagnostics','metReview']) test('V-02 independent '+layer+' guard',t=>{
    const f=fixture(t);
    centralMapping(f);
    const body=item('stick','### 外部取得\n<!-- preferred -->\n- 採集：拾取。\n');
    const rec=f.add('stick',layer==='filename'?'木棒-隔離審查':'木棒',body);
    f.save();
    if (layer==='diagnostics') fs.appendFileSync(path.join(f.root,batch,rec.previewFilename),'\n## 待確認清單（僅供審查）\n');
    const file=path.join(f.root,f.manifestPath);
    if (layer==='metReview') fs.writeFileSync(file,JSON.stringify({...JSON.parse(fs.readFileSync(file)),metReview:[]}));
    const review=scanPublication(f.root,f.manifestPath);
    assert.equal(review.status,'BLOCKED');
    assert.match(review.diagnostics[0].message,/MET HOLD/);
    fs.writeFileSync(file+'.review.json',JSON.stringify({...review,status:'READY'}));
    assert.throws(()=>publishBIOBatch(f.root,f.manifestPath,{central:true,write:true}),/MET HOLD/);
});

function metricFixture(t, existing, duplicate = false) {
    const f = fixture(t);
    centralMapping(f);
    for (const [id,name] of [['stick','木棒'],['iron_ingot','鐵錠']])
        fs.writeFileSync(path.join(f.root,'MC-物品資料庫',name+'.md'),item(id,'### 外部取得\n<!-- preferred -->\n- 採集：測試。\n'));
    const route = (name,energy,preferred) => (preferred ? '<!-- preferred -->\n' : '') +
        '- (Machine:: [[工作台]])\n\t- [item:: [['+name+']]] (qty:: 1)\n\t- [energy:: 能量] (qty:: '+energy+')\n\t- [output:: 1]\n';
    const doc = (reverse,swap) => {
        const rows = [route('木棒',swap?-20:-10,true),route(duplicate?'木棒':'鐵錠',swap?-10:-20,false)];
        return item('piston','### 合成配方\n##### Minecraft 原版\n'+(reverse?rows.reverse():rows).join(''))
            .replace('# 合成/取得','- [capacity:: 儲能] (qty:: 64)\n# 合成/取得');
    };
    const base = doc(false,false);
    const record = f.add('piston','活塞',base,existing?base:null);
    f.save();
    return {base,doc,target:path.join(f.root,record.targetPath),
        scan(text) {
            fs.writeFileSync(path.join(f.root,batch,record.previewFilename),text);
            return scanPublication(f.root,f.manifestPath);
        },
        approve(s) {
            const file = path.join(f.root,s.materialReport);
            fs.writeFileSync(file,fs.readFileSync(file,'utf8').replace('[ ] [METRIC_EDIT_REVIEW]','[x] [METRIC_EDIT_REVIEW]'));
        },
        publish:()=>publishBIOBatch(f.root,f.manifestPath,{central:true,write:true})};
}

test('DOT-V55-N01 capacity placement survives neither unchanged value nor prior approval', t => {
    const f = metricFixture(t,true);
    assert.equal(f.scan(f.base).status,'READY');
    const valid = f.base.replace('64','65');
    f.approve(f.scan(valid));
    assert.equal(f.scan(valid).status,'READY');
    for (const text of [f.base,valid]) {
        const bad = text.replace(/(- \[capacity::.*)\n# 合成\/取得/,'# 合成/取得\n$1');
        const s = f.scan(bad);
        assert.equal(s.status,'BLOCKED');
        assert.ok(s.diagnostics.some(d=>d.code==='MET_INVALID'));
        assert.throws(f.publish);
        assert.equal(fs.readFileSync(f.target,'utf8'),f.base);
        assert.equal(f.scan(f.base).status,'READY');
    }
});

test('DOT-V55-N02 NEW reorder binds approvals and values to routes', t => {
    const f = metricFixture(t,false);
    assert.equal(f.scan(f.doc(true,false)).status,'READY');
    const wrong = f.doc(true,true);
    const s = f.scan(wrong);
    assert.equal(s.status,'REVIEW');
    assert.deepEqual(s.diagnostics.find(d=>d.code==='METRIC_EDIT_REVIEW').changes.map(c=>[c.before,c.after]),[[-10,-20],[-20,-10]]);
    assert.throws(f.publish);
    assert.ok(!fs.existsSync(f.target));
    f.approve(s);
    assert.equal(f.scan(wrong).status,'READY');
    assert.equal(f.scan(f.doc(false,true)).status,'REVIEW');
    assert.equal(f.scan(f.doc(true,false)).status,'READY');
    f.publish();
    const reader = require('../../BIO engine/BIO 相關模組/搜尋介面模塊/bio_reader_v4.js');
    assert.deepEqual(reader.parseBIO(fs.readFileSync(f.target,'utf8')).recipes.map(r=>[r.ingredients[0].name,r.energy.qty]),
        [['鐵錠',-20],['木棒',-10]]);
});

test('DOT-V55-N02 existing BIO and ambiguous routes cannot silently change owners', t => {
    const f = metricFixture(t,true);
    assert.equal(f.scan(f.base).status,'READY');
    assert.equal(f.scan(f.doc(true,true)).status,'BLOCKED');
    assert.throws(f.publish);
    assert.equal(fs.readFileSync(f.target,'utf8'),f.base);
    const dup = metricFixture(t,false,true);
    assert.ok(dup.scan(dup.base).diagnostics.some(d=>d.code==='MET_INVALID'));
    assert.throws(dup.publish);
});
