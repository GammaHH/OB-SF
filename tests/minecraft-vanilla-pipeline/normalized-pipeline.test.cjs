const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {spawnSync}=require('node:child_process');
const {createRequire}=require('node:module');
const {createHash}=require('node:crypto');
const vm=require('node:vm');
const {normalizedSource,renderNormalizedReview,parseNormalizedReview}=require('../../BIO engine/scripts/lib/normalized-source.cjs');
const {readDraft,saveDraft,renderReviewForm}=require('../../BIO engine/normalized_review_form');
const {generateNormalizedBatch}=require('../../BIO engine/scripts/lib/normalized-bio-generator.cjs');
const {scanPublication,publishBIOBatch}=require('../../BIO engine/scripts/lib/bio-publication.cjs');
const {archivePublication}=require('../../BIO engine/scripts/lib/bio-publication-archive.cjs');
const {formalBIOIndex}=require('../../BIO engine/scripts/lib/formal-bio-index.cjs');
const {formalPreferred,replacePreferred}=require('../../BIO engine/scripts/lib/normalized-preferred.cjs');
const {parseFrontmatter}=require('../../BIO engine/BIO 相關模組/MC解析器模塊/bio/bio_scanner');
const reader=require('../../BIO engine/BIO 相關模組/搜尋介面模塊/bio_reader_v4');
const {workspaceName,collectionTexts}=require('../../BIO engine/scripts/lib/bio-workspace.cjs');
const {serializeReviewDecisionRegistryJSON,parseReviewDecisionRegistryJSON}=require('../../BIO engine/BIO 相關模組/MC解析器模塊').dependencies;
const input=()=>({schema:'OB-SF Normalized Recipe V1',provider_id:'slimefun4',source:{repository:'Slimefun/Slimefun4',commit:'5374034c8713248909e60e6855c6f745fd7ca676'},items:[{
    id:'slimefun:CAN',name:'Tin Can',recipes:[{recipeId:'recipe-can',sourceType:'TEST',section:'常規',machine:'無/手動',output:8,
        ingredients:[{kind:'item',id:'minecraft:iron_ingot',qty:4}],status:'REVIEW',warnings:['確認來源'],source:{file:'Setup.java',line:2}}]
}]});
const mapping='<!-- obsf:formal-bio-roots:start -->\n| MC-物品資料庫 | true | true |\n| SF-Test | true | true |\n<!-- obsf:formal-bio-roots:end -->\n'+
    '<!-- obsf:provider-headings:start -->\n| SF-Test | slimefun4 | Slimefun4 | true |\n<!-- obsf:provider-headings:end -->\n'+
    '<!-- obsf:machine-dictionary:start -->\n| machine_id | machine | enabled |\n| --- | --- | --- |\n| TEST | 無/手動 | true |\n<!-- obsf:machine-dictionary:end -->\n'+
    '| provider | machine | section | enabled |\n| --- | --- | --- | --- |\n| Slimefun4 | 無/手動 | 常規 | true |\n';
const roots=[{folder:'SF-Test',recursive:true}];
function fixture(t){
    const root=fs.mkdtempSync(path.join(os.tmpdir(),'obsf-normalized-test-'));
    t.after(()=>{assert.equal(path.dirname(root),path.resolve(os.tmpdir()));assert.ok(path.basename(root).startsWith('obsf-normalized-test-'));fs.rmSync(root,{recursive:true,force:true});});
    const write=(relative,text)=>{const file=path.join(root,relative);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,text);};
    const git=(...args)=>{const run=spawnSync('git',args,{cwd:root,encoding:'utf8',windowsHide:true});assert.equal(run.status,0,run.stderr);return run.stdout.trim();};
    git('init','-b','codex/test');git('config','user.name','BIO test');git('config','user.email','bio@example.invalid');git('config','core.autocrlf','false');
    write('sentinel.txt','unchanged');git('add','sentinel.txt');git('commit','-m','fixture');
    write('Recipe Mapping Draft.md',mapping);
    write('MC-物品資料庫/鐵錠.md','---\ntype: mc-item\nid: IRON_INGOT\nminecraft_id: minecraft:iron_ingot\n---\n# 合成/取得\n### 外部取得\n<!-- preferred -->\n- 採集：測試。\n');
    return {root,write,git};
}
function decision(registry){return {'slimefun:CAN':{fingerprint:registry.fingerprint,name:'罐頭',folder:'SF-Test',recipeId:'recipe-can',reviewed:true}};}

test('MET dry preview preserves source ID, Preferred and missing-model hold',t=>{
    const f=fixture(t),raw=input();
    raw.items[0].recipes[0].machineId='slimefun:TEST';
    const registry=normalizedSource(raw), decisions=decision(registry),met={machines:{}};
    const result=generateNormalizedBatch(f.root,registry,decisions,{met,stamp:'met'});
    assert.doesNotMatch(result.metPreviews[0].body,/待確認清單|tick::|energy::/);
    assert.deepEqual(result.metPreviews[0].metBindings[0].metrics,{tick:{state:'UNKNOWN'},energy:{state:'UNKNOWN'}});
    const parsed=reader.parseBIO(result.metPreviews[0].body,result.metPreviews[0]);
    assert.equal(parsed.recipes[0].sourceRecipeId,'recipe-can');
    assert.equal(parsed.recipes[0].preferred,true);
    assert.equal(parsed.recipes[0].machineMetrics[0].gate,'HOLD');
    assert.throws(()=>generateNormalizedBatch(f.root,registry,decisions,{met,write:true}),/isolated/);
});

test('Preferred rewriting preserves fenced examples, CRLF and independent stage markers', () => {
    const example = '```text\n<!-- preferred -->\n```';
    const text = ('\uFEFF---\ntype: sf-item\nid: CAN\n---\n# 合成/取得\n### 常規\n##### Slimefun4\n' +
        '<!-- preferred -->\n<!-- preferred: early -->\n- **生產設備**：(Machine:: 無/手動)\n' +
        '\t- [item:: OLD] (qty:: 1)\n\t- [output:: 1]\n' + example + '\n' +
        '- **生產設備**：(Machine:: 無/手動)\n\t- [item:: NEW] (qty:: 1)\n\t- [output:: 1]\n' +
        '<!-- obsf:source-recipe selected -->\n').replaceAll('\n', '\r\n');
    const output = replacePreferred(text, {}, route => route.sourceRecipeId === 'selected');
    assert.ok(output.startsWith('\uFEFF---\r\n'));
    assert.ok(output.includes(example.replaceAll('\n', '\r\n')));
    const parsed = reader.parseBIO(output);
    assert.deepEqual(parsed.diagnostics, []);
    assert.equal(reader.preferredRecipe(parsed.recipes).sourceRecipeId, 'selected');
    assert.equal(reader.preferredRecipe(parsed.recipes, 'early').ingredients[0].name, 'OLD');
});

test('existing BIO default choice round-trips and generates a unique retained or replaced Preferred', t => {
    for (const mode of ['preserve', 'replace']) {
        const f = fixture(t);
        const target = 'SF-Test/罐頭.md';
        const original = '---\ntype: sf-item\nid: CAN\n---\n# 合成/取得\n### 外部取得\n##### Slimefun4\n<!-- preferred -->\n<!-- preferred: early -->\n- 外部取得：原有取得方式。\n';
        f.write(target, original);
        const registry = normalizedSource(input());
        const index = formalBIOIndex(f.root, mapping);
        const formal = formalPreferred(index, 'slimefun:CAN');
        let draft = renderNormalizedReview(registry, decision(registry), { formalIndex: index });
        const opened = readDraft(draft);
        assert.equal(opened.preferredUpdate.mode, 'preserve');
        draft = saveDraft(draft, opened, { name: '罐頭', folder: 'SF-Test', route: 'recipe-can', obtainment: '',
            preferredUpdate: { mode, path: formal.path, sha256: formal.sha256 } }, index.roots);
        const reviewed = parseNormalizedReview(draft, registry, index.roots, index);
        assert.deepEqual(reviewed.pending, []);
        assert.equal(reviewed.decisions['slimefun:CAN'].preferredUpdate.mode, mode);
        const batch = generateNormalizedBatch(f.root, registry, reviewed.decisions, { write: true, stamp: mode });
        const manifest = JSON.parse(fs.readFileSync(path.join(f.root, batch.manifest), 'utf8'));
        const refs = manifest.normalizedRecipeRefs[target];
        let candidate = fs.readFileSync(path.join(f.root, batch.previews[0]), 'utf8');
        const parsed = reader.parseBIO(candidate, { sourceRecipeRefs: refs });
        assert.deepEqual(parsed.diagnostics, []);
        assert.equal(parsed.recipes.length, 2);
        assert.equal(parsed.recipes.filter(route => route.preferred).length, 1);
        assert.equal(reader.preferredRecipe(parsed.recipes).external, mode === 'preserve');
        assert.equal(reader.preferredRecipe(parsed.recipes, 'early').external, true);
        assert.equal(fs.readFileSync(path.join(f.root, target), 'utf8'), original);
        candidate = candidate.replace(/^#(?:未人工檢查|更新需人工解析)\r?\n/gm, '');
        f.write(batch.previews[0], candidate);
        const pending = scanPublication(f.root, batch.manifest);
        assert.equal(pending.status, 'REVIEW', JSON.stringify(pending.diagnostics));
        const reviewCode = mode === 'replace' ? 'PREFERRED_CHANGE_REVIEW' : 'REVIEW_REQUIRED';
        assert.deepEqual(pending.diagnostics.map(issue => issue.code), [reviewCode]);
        if (mode === 'replace') {
            assert.deepEqual(pending.diagnostics[0].changes.map(change => change.stage), ['通用', '中期', '後期']);
        }
        assert.throws(() => publishBIOBatch(f.root, batch.manifest, { central: true }), /審核有阻斷問題/);
        const report = path.join(f.root, pending.materialReport);
        fs.writeFileSync(report, fs.readFileSync(report, 'utf8')
            .replace(new RegExp('^(- )\\[ \\]( \\[' + reviewCode + '\\].*obsf:accept-preview .*)$', 'gm'), '$1[x]$2'));
        const scan = scanPublication(f.root, batch.manifest);
        assert.equal(scan.status, 'READY', JSON.stringify(scan.diagnostics));
        const published = publishBIOBatch(f.root, batch.manifest, { central: true, write: true });
        const receipt = JSON.parse(fs.readFileSync(path.join(f.root, published.receipt), 'utf8'));
        const formalText = fs.readFileSync(path.join(f.root, target), 'utf8');
        const formalRoutes = reader.parseBIO(formalText, { sourceRecipeRefs: receipt.files[0].sourceRecipeRefs });
        assert.equal(formalRoutes.recipes.filter(route => route.preferred).length, 1);
        assert.equal(reader.preferredRecipe(formalRoutes.recipes).external, mode === 'preserve');
        const updated = formalPreferred(formalBIOIndex(f.root, mapping), 'slimefun:CAN');
        const replacement = { ...reviewed.decisions['slimefun:CAN'], preferredUpdate: {
            mode: 'replace', path: updated.path, sha256: updated.sha256 } };
        const repeated = generateNormalizedBatch(f.root, registry, { 'slimefun:CAN': replacement }, { write: true, stamp: mode + '-again' });
        if (mode === 'replace') assert.deepEqual(repeated.unchanged, ['slimefun:CAN']);
        else {
            assert.equal(repeated.previews.length, 1);
            const repeatedManifest = JSON.parse(fs.readFileSync(path.join(f.root, repeated.manifest), 'utf8'));
            const changed = reader.parseBIO(fs.readFileSync(path.join(f.root, repeated.previews[0]), 'utf8'), {
                sourceRecipeRefs: repeatedManifest.normalizedRecipeRefs[target] });
            assert.equal(changed.recipes.length, 2);
            assert.equal(reader.preferredRecipe(changed.recipes).sourceRecipeId, 'recipe-can');
        }
    }
});

test('existing BIO changes invalidate saved Preferred decisions and publication previews', t => {
    const f = fixture(t);
    const target = 'SF-Test/罐頭.md';
    const original = '---\ntype: sf-item\nid: CAN\n---\n# 合成/取得\n### 外部取得\n<!-- preferred -->\n- 外部取得：原有取得方式。\n';
    f.write(target, original);
    const registry = normalizedSource(input());
    const index = formalBIOIndex(f.root, mapping);
    const formal = formalPreferred(index, 'slimefun:CAN');
    const decisions = decision(registry);
    decisions['slimefun:CAN'].preferredUpdate = { mode: 'replace', path: formal.path, sha256: formal.sha256 };
    const draft = renderNormalizedReview(registry, decisions, { formalIndex: index });
    const batch = generateNormalizedBatch(f.root, registry, decisions, { write: true, stamp: 'before-formal-change' });
    f.write(target, original + '\n');
    const latest = formalBIOIndex(f.root, mapping);
    assert.match(parseNormalizedReview(draft, registry, latest.roots, latest).pending[0].reason, /正式 BIO 或 Preferred 已變更/);
    assert.throws(() => generateNormalizedBatch(f.root, registry, decisions, { stamp: 'stale' }), /正式 BIO 或 Preferred 已變更/);
    const scan = scanPublication(f.root, batch.manifest);
    assert.equal(scan.status, 'BLOCKED');
    assert.ok(scan.diagnostics.some(issue => /通用預設審核後變更/.test(issue.message)));
});

test('publication review gates stage Preferred changes and invalidates approval after further edits', t => {
    const f = fixture(t);
    const target = 'SF-Test/罐頭.md';
    f.write(target, '---\ntype: sf-item\nid: CAN\n---\n# 合成/取得\n### 外部取得\n##### Slimefun4\n<!-- preferred -->\n- 外部取得：原有取得方式。\n');
    const registry = normalizedSource(input());
    const batch = generateNormalizedBatch(f.root, registry, decision(registry), { write: true, stamp: 'stage-review' });
    const preview = path.join(f.root, batch.previews[0]);
    const text = fs.readFileSync(preview, 'utf8').replace(/^#(?:未人工檢查|更新需人工解析)\r?\n/gm, '')
        .replace('- **生產設備**：', '<!-- preferred: early -->\n- **生產設備**：');
    fs.writeFileSync(preview, text);
    const pending = scanPublication(f.root, batch.manifest);
    assert.equal(pending.status, 'REVIEW', JSON.stringify(pending.diagnostics));
    assert.deepEqual(pending.diagnostics.map(issue => issue.code), ['PREFERRED_CHANGE_REVIEW']);
    assert.deepEqual(pending.diagnostics[0].changes.map(change => change.stage), ['前期']);
    const report = path.join(f.root, pending.materialReport);
    const markdown = fs.readFileSync(report, 'utf8');
    assert.match(markdown, /前期 · 舊 .* → 新 /);
    assert.throws(() => publishBIOBatch(f.root, batch.manifest, { central: true }), /審核有阻斷問題/);
    fs.writeFileSync(report, markdown.replace(/^(- )\[ \]( \[PREFERRED_CHANGE_REVIEW\].*obsf:accept-preview .*)$/gm, '$1[x]$2'));
    assert.equal(scanPublication(f.root, batch.manifest).status, 'READY');
    fs.writeFileSync(preview, text.replace('preferred: early', 'preferred: late'));
    const changed = scanPublication(f.root, batch.manifest);
    assert.equal(changed.status, 'REVIEW', JSON.stringify(changed.diagnostics));
    assert.deepEqual(changed.diagnostics[0].changes.map(change => change.stage), ['後期']);
    assert.notEqual(changed.diagnostics[0].approvalKey, pending.diagnostics[0].approvalKey);
    fs.writeFileSync(preview, text.replace('<!-- preferred -->\n', ''));
    const invalid = scanPublication(f.root, batch.manifest);
    assert.equal(invalid.status, 'BLOCKED');
    assert.ok(invalid.diagnostics.some(issue => issue.code === 'PREFERRED_REQUIRED'));
});

test('existing BIO form distinguishes its formal default from the source review recipe', async t => {
    const f = fixture(t);
    const target = 'SF-Test/罐頭.md';
    const original = '---\ntype: sf-item\nid: CAN\n---\n# 合成/取得\n### 外部取得\n<!-- preferred -->\n- 外部取得：原有取得方式。\n';
    f.write(target, original);
    const registry = normalizedSource(input());
    let draft = renderNormalizedReview(registry, decision(registry));
    const controls = new Map(), buttons = new Map(), messages = [];
    function element(tag, options = {}) {
        const node = { value: '', textContent: options.text || '', disabled: false,
            createEl(child, childOptions = {}) {
                const result = element(child, childOptions);
                if (tag === 'label') controls.set(options.text.trim(), result);
                if (child === 'button') buttons.set(childOptions.text, result);
                if (child === 'p' || child === 'option') messages.push(childOptions.text);
                return result;
            },
            addEventListener(event, listener) { if (event === 'click') node.click = listener; }
        };
        return node;
    }
    const project = path.resolve(__dirname, '../..');
    const app = { vault: {
        adapter: { getBasePath: () => f.root, read: async file => fs.readFileSync(path.join(
            file.startsWith('BIO engine/') ? project : f.root, file), 'utf8') },
        getAbstractFileByPath: file => ({ path: file }), getAllLoadedFiles: () => [],
        read: async () => draft, process: async (file, transform) => (draft = transform(draft))
    } };
    const loadNode = id => id === 'node:module' ? { createRequire: () => file =>
        require(path.join(project, path.relative(f.root, file))) } : require(id);
    await renderReviewForm(app, { current: () => undefined, el: () => element('div') }, 'slimefun4', loadNode);
    assert.ok(messages.some(value => value?.includes('目前正式預設：')));
    assert.equal(controls.get('正式 BIO 通用預設').value, 'preserve');
    assert.ok(controls.has('本次來源審核配方'));
    assert.equal(controls.has('通用預設'), false);
    controls.get('正式 BIO 通用預設').value = 'replace';
    await buttons.get('儲存審核草稿').click();
    assert.equal(readDraft(draft).preferredUpdate.mode, 'replace');
    assert.equal(readDraft(draft).route, 'recipe-can');
    assert.equal(fs.readFileSync(path.join(f.root, target), 'utf8'), original);
    draft = renderNormalizedReview(registry,decision(registry),{met:{machines:{}}});
    await renderReviewForm(app, { current: () => undefined, el: () => element('div') }, 'slimefun4', loadNode);
    assert.ok(messages.some(value => value?.includes('耗時 UNKNOWN ｜ 能量 UNKNOWN')));
});

test('normalized START targets one item, preserves drafts and keeps saved decisions',async t=>{
    const f=fixture(t);
    const data=input();
    data.items.push({
        ...data.items[0],id:'slimefun:CARBON',
        recipes:[{...data.items[0].recipes[0],recipeId:'recipe-carbon'}]
    });
    const source='開發資料/review/pilot.json';
    f.write(source,JSON.stringify(data));
    const decisionsFile='BIO-相關介面/BIO Review Decisions.json';
    const initialDecisions=serializeReviewDecisionRegistryJSON({
        schemaVersion:1,targets:{},revocations:[],normalizedTargets:decision(normalizedSource(data))
    });
    f.write(decisionsFile,initialDecisions);
    const script=path.resolve(__dirname,'../../BIO engine/scripts/ob-cli.cjs');
    const code=fs.readFileSync(script,'utf8');
    function cli(action,...args){
        const proc={argv:[process.execPath,script,'review',action,'--normalized='+source,...args]};
        const out=[];
        vm.runInNewContext(code,{__dirname:path.join(f.root,'BIO engine','scripts'),require:createRequire(script),
            Buffer,process:proc,console:{log:msg=>out.push(msg),error:msg=>out.push(msg)}},{filename:script});
        return {status:proc.exitCode ?? 0,output:out.join('\n')};
    }
    const start=(...args)=>cli('start',...args);
    const read=file=>fs.readFileSync(path.join(f.root,file),'utf8');
    const exists=file=>fs.existsSync(path.join(f.root,file));
    const recipeReview='BIO-相關介面/BIO Recipe Review.md', baseReview='BIO-相關介面/BIO Base Material Review.md',
        queue='BIO-相關介面/BIO Review Queue.md';
    const state='開發資料/review/bio-normalized-review.json', backups='開發資料/review/normalized-start-backups';
    const carbon='--target=slimefun:CARBON';
    assert.match(start('--target=slimefun:MISSING','--dry-run').output,/不存在.*MISSING/);
    assert.equal(start(carbon,'--dry-run').status,0);
    assert.equal(exists(recipeReview),false);
    assert.equal(exists(state),false);

    const vanillaDraft='---\ntype: minecraft-recipe-review\n---\n人工備註\n';
    f.write(recipeReview,vanillaDraft);
    assert.equal(start(carbon,'--dry-run').status,3);
    assert.equal(start(carbon).status,1);
    assert.equal(read(recipeReview),vanillaDraft);
    assert.equal(start(carbon,'--backup-current','--dry-run').status,0);
    assert.equal(exists(backups),false);
    assert.equal(exists(queue),false);
    assert.equal(start(carbon,'--backup-current').status,0);
    const [saved]=fs.readdirSync(path.join(f.root,backups));
    assert.equal(read(path.join(backups,saved,path.basename(recipeReview))),vanillaDraft);
    assert.match(read(recipeReview),/## slimefun:CARBON/);
    assert.doesNotMatch(read(recipeReview),/## slimefun:CAN\b/);
    assert.match(read(recipeReview),/狀態：REVIEW/);
    assert.match(read(queue),/slimefun:CARBON \| IN_REVIEW/);
    assert.match(read(queue),/slimefun:CAN \| READY/);
    assert.equal(read(decisionsFile),initialDecisions);

    const draft=read(recipeReview);
    f.write(recipeReview,draft+'\n未保存備註\n');
    assert.equal(start(carbon).status,0);
    assert.match(read(recipeReview),/未保存備註/);
    const blockedSwitch=start('slimefun:CAN');
    assert.equal(blockedSwitch.status,1,blockedSwitch.output);
    assert.match(blockedSwitch.output,/--backup-current/);
    f.write(recipeReview,draft.replace('- 中文名稱：','- 中文名稱：碳')
        .replace('- 正式資料夾：','- 正式資料夾：SF-Test').replace('- [ ] `recipe-carbon`','- [x] `recipe-carbon`'));
    assert.equal(cli('recalculate').status,0);
    const afterSave=read(decisionsFile);
    const savedSwitch=start('slimefun:CAN');
    assert.equal(savedSwitch.status,0,savedSwitch.output);
    assert.match(read(recipeReview),/## slimefun:CAN\b/);
    assert.match(read(queue),/slimefun:CARBON \| READY/);
    assert.equal(read(decisionsFile),afterSave);
    const savedDecisions=parseReviewDecisionRegistryJSON(afterSave).normalizedTargets;
    assert.deepEqual(Object.keys(savedDecisions).sort(),
        ['slimefun:CAN','slimefun:CARBON']);
    const preview=generateNormalizedBatch(f.root,data,savedDecisions,{targets:['slimefun:CARBON']});
    assert.equal(preview.dryRun,true);
    assert.equal(preview.previews.length,1);
    assert.equal(exists('@自動化BIO Preview'),false);
    assert.equal(read(source),JSON.stringify(data));

    const view=require('../../BIO engine/bio_review_decisions_view.js');
    const form=require('../../BIO engine/normalized_review_form.js');
    const app={vault:{adapter:{read:async file=>read(file)}},workspace:{openLinkText:async page=>assert.equal(page,recipeReview)}};
    const registry=JSON.parse(afterSave);
    const row=view.decisionRows(registry).find(r=>r.target==='slimefun:CARBON');
    assert.ok(row);
    const snapshot=()=>[decisionsFile,recipeReview,baseReview,queue,source,'開發資料/review/bio-normalized-review.json'].map(read);
    const before=snapshot();
    await view.navigateReview(app,decisionsFile,registry,row);
    assert.deepEqual(snapshot(),before);
    const request=globalThis[Symbol.for('obsf.pendingReviewNavigation')].get(app.vault);
    let reopened;
    await form.confirmReopen(app,request,null,async (_app,_loadNode,selected)=>{
        reopened=cli('reopen','--target='+selected.target,'--backup-current','--decision-fingerprint='+selected.fingerprint);
        return {reopened:reopened.status===0,status:reopened.output};
    });
    assert.equal(reopened.status,0,reopened.output);
    assert.match(reopened.output,/REOPENED: slimefun:CARBON/);
    assert.match(read(recipeReview),/- \[x\] `recipe-carbon`/);
    assert.match(read(baseReview),/slimefun:CARBON/);
    assert.match(read(queue),/slimefun:CARBON \| IN_REVIEW/);
    const reopenedRegistry=parseReviewDecisionRegistryJSON(read(decisionsFile)).normalizedTargets;
    assert.equal(reopenedRegistry['slimefun:CARBON'].reviewed,false);
    assert.equal(reopenedRegistry['slimefun:CARBON'].recipeId,'recipe-carbon');
    assert.equal(reopenedRegistry['slimefun:CAN'].reviewed,true);
    const invalidStore=JSON.parse(read(decisionsFile));
    invalidStore.normalizedTargets['slimefun:CAN'].folder='SF-Renamed';
    f.write(decisionsFile,JSON.stringify(invalidStore));
    assert.equal(cli('scan').status,0);
    assert.match(read(queue),/slimefun:CAN \| PENDING/);
    assert.doesNotMatch(read(queue),/slimefun:CAN \| READY/);
    assert.equal(JSON.parse(read(decisionsFile)).normalizedTargets['slimefun:CAN'].reviewed,true);
});

test('shared review requires explicit choice/name/folder and invalidates decisions on source changes',()=>{
    const registry=normalizedSource(input());
    let text=renderNormalizedReview(registry);
    assert.equal(parseNormalizedReview(text,registry,roots).pending.length,1);
    text=text.replace('- 中文名稱：','- 中文名稱：罐頭').replace('- 正式資料夾：','- 正式資料夾：SF-Test').replace('- [ ] `recipe-can`','- [x] `recipe-can`');
    const result=parseNormalizedReview(text,registry,roots);
    assert.equal(result.pending.length,0);assert.equal(result.decisions['slimefun:CAN'].reviewed,true);
    const changed=input();changed.items[0].recipes[0].output=9;
    assert.throws(()=>parseNormalizedReview(text,normalizedSource(changed),roots),/來源已變更/);
    const special=input();special.items[0].recipes[0].status='SPECIAL';
    const specialRegistry=normalizedSource(special);
    const marked=renderNormalizedReview(specialRegistry).replace('- 中文名稱：','- 中文名稱：罐頭').replace('- 正式資料夾：','- 正式資料夾：SF-Test').replace('- [ ] `recipe-can`','- [x] `recipe-can`');
    assert.match(parseNormalizedReview(marked,specialRegistry,roots).pending[0].reason,/Mini Parser/);
});

test('DataviewJS form opens the canonical review note before Dataview indexes it',async ()=>{
    const paths=[];
    const status={};
    const app={vault:{
        getAbstractFileByPath(relative) { paths.push(relative); return null; }
    }};
    const dv={current:()=>undefined,el:()=>({createEl:()=>status})};
    await renderReviewForm(app,dv,'slimefun5');
    assert.deepEqual(paths,['BIO-相關介面/BIO Recipe Review.md']);
    assert.match(status.textContent,/找不到審核筆記/);
});

test('DataviewJS renders three stage selectors and saves original recipe IDs', async t => {
    const f = fixture(t);
    const registry = normalizedSource(input());
    let draft = renderNormalizedReview(registry);
    const nextItem = { ...registry.items[0], id: 'slimefun:NEXT', localizedName: '下一筆' };
    const root = path.resolve(__dirname, '../..');
    const controls = new Map();
    const buttons = new Map();
    const commands = [];
    const statePath = '開發資料/review/bio-normalized-review.json';
    const state = { current: 'slimefun:CAN', fingerprint: registry.fingerprint, normalized: '參考資料/pilot.json' };
    f.write(statePath, JSON.stringify(state));
    let failRecalculate = true;
    let status;
    let hint;
    function element(label) {
        return {
            value: '',
            createEl(tag, options = {}) {
                const child = element(options.text);
                if (tag === 'select' || tag === 'input') controls.set(label.trim(), child);
                if (tag === 'button') buttons.set(options.text, child);
                if (tag === 'pre') status = child;
                if (tag === 'p' && options.attr?.role === 'alert') hint = child;
                return child;
            },
            addEventListener(name, listener) { this[name] = listener; },
            replaceChildren() { controls.clear(); buttons.clear(); }
        };
    }
    const app = { vault: {
        getAbstractFileByPath: () => ({}),
        getAllLoadedFiles: () => [],
        read: async () => draft,
        process: async (_, change) => { draft = change(draft); return draft; },
        adapter: { getBasePath: () => f.root,
            read: async file => fs.readFileSync(path.join(file === 'Recipe Mapping Draft.md' ? f.root : root, file), 'utf8') }
    } };
    const loadNode = id => {
        if (id === 'node:module') return { createRequire: () => file =>
            require(path.join(root, path.relative(f.root, file))) };
        if (id === 'node:fs/promises') return { ...fs.promises,
            readFile: (file, encoding) => file.endsWith('BIO Recipe Review.md') ? Promise.resolve(draft) : fs.promises.readFile(file, encoding)
        };
        if (id === 'node:child_process') return { execFile: (exe, args, { cwd }, callback) => {
            assert.equal(exe, 'node.exe');
            assert.equal(cwd, f.root);
            assert.equal(args[3], '--normalized=' + state.normalized);
            assert.equal(buttons.get('儲存審核草稿').disabled, true);
            commands.push(args[2]);
            const error = failRecalculate ? Object.assign(new Error('pending'), { code: 3 }) : null;
            if (args[2] === 'next') {
                draft = renderNormalizedReview({ ...registry, items: [nextItem] });
                f.write(statePath, JSON.stringify({ ...state, current: nextItem.id }));
            }
            callback(error, error ? '配方待確認' : 'READY', '');
        } };
        return require(id);
    };
    await renderReviewForm(app, { current: () => undefined, el: () => element('') }, 'slimefun4', loadNode);
    assert.doesNotMatch(status.textContent || '', /無法載入審核表單/);
    for (const label of ['前期預設', '中期預設', '後期預設']) assert.equal(controls.get(label).value, '');
    assert.match(hint.textContent, /請先核對並選擇「通用預設」/);
    assert.equal(buttons.get('儲存審核草稿').disabled, true);
    controls.get('中文名稱').value = '罐頭';
    controls.get('通用預設').value = 'recipe-can';
    controls.get('通用預設').change();
    assert.equal(hint.textContent, '');
    assert.equal(buttons.get('儲存審核草稿').disabled, false);
    controls.get('中期預設').value = 'recipe-can';
    await buttons.get('儲存審核草稿').click();
    assert.deepEqual(readDraft(draft).stageRecipeIds, { mid: 'recipe-can' });
    await buttons.get('儲存並前往下一筆').click();
    assert.deepEqual(commands, ['recalculate']);
    assert.match(status.textContent, /配方待確認/);
    failRecalculate = false;
    await buttons.get('儲存並前往下一筆').click();
    assert.deepEqual(commands, ['recalculate', 'recalculate', 'next']);
    assert.equal(controls.get('中文名稱').value, '下一筆');
    assert.match(hint.textContent, /請先核對並選擇「通用預設」/);
    assert.equal(buttons.get('儲存並前往下一筆').disabled, true);
    controls.get('通用預設').value = 'recipe-can';
    controls.get('通用預設').change();
    assert.equal(buttons.get('儲存並前往下一筆').disabled, false);
});

test('review form refuses to touch the note without an atomic read-modify-write', async () => {
    const forbidden = [];
    const status = {};
    const app = { vault: {
        getAbstractFileByPath: () => ({ path: 'BIO-相關介面/BIO Recipe Review.md' }),
        read: async () => { forbidden.push('read'); return ''; },
        modify: async () => { forbidden.push('modify'); },
        adapter: { write: async () => { forbidden.push('write'); } }
    } };
    await renderReviewForm(app, { current: () => undefined, el: () => ({ createEl: () => status }) }, 'slimefun4');
    assert.match(status.textContent, /Vault\.process/);
    assert.deepEqual(forbidden, []);
});

function writeContractHarness(f, registry, duringCLI) {
    const controls = new Map();
    const buttons = new Map();
    const commands = [];
    const writes = [];
    const project = path.resolve(__dirname, '../..');
    const state = { current: 'slimefun:CAN', fingerprint: registry.fingerprint, normalized: '參考資料/pilot.json' };
    f.write('開發資料/review/bio-normalized-review.json', JSON.stringify(state));
    const harness = { controls, buttons, commands, writes, draft: renderNormalizedReview(registry) };
    const element = label => ({
        value: '',
        createEl(tag, options = {}) {
            const child = element(options.text);
            if (tag === 'select' || tag === 'input') controls.set(label.trim(), child);
            if (tag === 'button') buttons.set(options.text, child);
            if (tag === 'pre') harness.status = child;
            return child;
        },
        addEventListener(name, listener) { this[name] = listener; },
        replaceChildren() { controls.clear(); buttons.clear(); }
    });
    harness.app = { vault: {
        getAbstractFileByPath: () => ({}),
        getAllLoadedFiles: () => [],
        read: async () => harness.draft,
        process: async (file, change) => { writes.push(file); harness.draft = change(harness.draft); return harness.draft; },
        adapter: { getBasePath: () => f.root,
            read: async file => fs.readFileSync(path.join(file === 'Recipe Mapping Draft.md' ? f.root : project, file), 'utf8') }
    } };
    harness.loadNode = id => {
        if (id === 'node:module') return { createRequire: () => file =>
            require(path.join(project, path.relative(f.root, file))) };
        if (id === 'node:fs/promises') return { ...fs.promises, readFile: (file, encoding) =>
            file.endsWith('BIO Recipe Review.md') ? Promise.resolve(harness.draft) : fs.promises.readFile(file, encoding) };
        if (id === 'node:child_process') return { execFile: (exe, args, options, callback) => {
            commands.push(args[2]);
            Promise.resolve(duringCLI?.(harness, args[2])).then(() => callback(null, 'READY', ''));
        } };
        return require(id);
    };
    harness.open = async () => {
        await renderReviewForm(harness.app, { current: () => undefined, el: () => element('') }, 'slimefun4', harness.loadNode);
        controls.get('中文名稱').value = '罐頭';
        controls.get('通用預設').value = 'recipe-can';
        controls.get('通用預設').change();
    };
    return harness;
}

test('review form writes the draft once while the review CLI holds the note', async t => {
    const f = fixture(t);
    const registry = normalizedSource(input());
    let reentered = false;
    const harness = writeContractHarness(f, registry, async ({ buttons }) => {
        if (reentered) return;
        reentered = true;
        await buttons.get('儲存審核草稿').click();
        await buttons.get('儲存並重新計算').click();
    });
    await harness.open();
    await harness.buttons.get('儲存並重新計算').click();
    assert.ok(reentered);
    assert.deepEqual(harness.commands, ['recalculate']);
    assert.equal(harness.writes.length, 1);
    await harness.buttons.get('儲存審核草稿').click();
    assert.equal(harness.writes.length, 2);
});

test('review form stops advancing and keeps the edit when the note changed under it', async t => {
    const f = fixture(t);
    const registry = normalizedSource(input());
    const harness = writeContractHarness(f, registry, context => {
        context.draft = context.draft.replace('- 外部取得說明：', '- 外部取得說明：第三方插件寫入');
    });
    await harness.open();
    await harness.buttons.get('儲存並前往下一筆').click();
    assert.deepEqual(harness.commands, ['recalculate']);
    assert.match(harness.status.textContent, /已停止切換/);
    assert.match(harness.draft, /第三方插件寫入/);
    assert.equal(harness.writes.length, 1);
});

test('DataviewJS form saves only the active draft and passes the same CLI review validation',()=>{
    const registry=normalizedSource(input());
    const original=renderNormalizedReview(registry).replaceAll('\n','\r\n');
    assert.match(original,/```dataviewjs\r?\n/);
    const opened=readDraft(original);
    assert.equal(opened.route,'');
    const values={name:'罐頭',folder:'SF-Test',route:'recipe-can',obtainment:''};
    const notes=original+'\r\n## 人工備註\r\n保留這段\r\n';
    const saved=saveDraft(notes,opened,values,roots);
    assert.ok(saved.endsWith('## 人工備註\r\n保留這段\r\n'));
    assert.match(saved,/狀態：REVIEW/);
    assert.equal(readDraft(saved).route,'recipe-can');
    assert.equal(parseNormalizedReview(saved,registry,roots).decisions['slimefun:CAN'].name,'罐頭');
    assert.throws(()=>saveDraft(saved,opened,values,roots),/審核內容已變更/);
    assert.throws(()=>saveDraft(original,opened,{...values,folder:'Preview'},roots),/白名單/);
    const external=saveDraft(saved,readDraft(saved),{...values,route:':external',obtainment:'自然取得'},roots);
    assert.equal(parseNormalizedReview(external,registry,roots).decisions['slimefun:CAN'].external,true);
    assert.match(external,/- \[ \] `recipe-can`/);
});

test('normalized Preview enters the existing scanner/publisher/archive with source hashes and no YAML output',t=>{
    const f=fixture(t),registry=normalizedSource(input()),decisions=decision(registry);
    const plan=generateNormalizedBatch(f.root,registry,decisions,{stamp:'dry'});
    assert.equal(plan.dryRun,true);assert.equal(fs.existsSync(path.join(f.root,'@自動化BIO Preview')),false);
    const result=generateNormalizedBatch(f.root,registry,decisions,{write:true,stamp:'test'});
    const file=path.join(f.root,result.previews[0]);
    let text=fs.readFileSync(file,'utf8');
    assert.equal(parseFrontmatter(text).id,'CAN');assert.doesNotMatch(text,/^output:/m);
    assert.equal(reader.parseBIO(text).recipes[0].output,8);
    assert.match(text,/\[\[MC-物品資料庫\/鐵錠\|鐵錠\]\]/);
    assert.equal(scanPublication(f.root,result.manifest).status,'BLOCKED');
    text=text.replace(/^#未人工檢查\r?\n/m,'');fs.writeFileSync(file,text);
    let scan=scanPublication(f.root,result.manifest);
    assert.equal(scan.status,'READY',JSON.stringify(scan.diagnostics));
    const sourceFile=path.join(f.root,parseFrontmatter(text).preview_evidence),sourceBytes=fs.readFileSync(sourceFile);
    fs.appendFileSync(sourceFile,' ');
    assert.throws(()=>publishBIOBatch(f.root,result.manifest,{central:true,write:true}),/重新執行 scan-publication/);
    fs.writeFileSync(sourceFile,sourceBytes);scan=scanPublication(f.root,result.manifest);
    assert.equal(scan.status,'READY',JSON.stringify(scan.diagnostics));
    const published=publishBIOBatch(f.root,result.manifest,{central:true,write:true});
    const formal=fs.readFileSync(path.join(f.root,'SF-Test/罐頭.md'),'utf8');
    assert.match(formal,/output:: 8/);assert.doesNotMatch(formal,/^preview_[a-z0-9_]+:/m);
    assert.equal(JSON.parse(fs.readFileSync(path.join(f.root,published.receipt),'utf8')).status,'COMPLETE');
    assert.equal(archivePublication(f.root,result.manifest,true).dryRun,false);
    assert.equal(fs.existsSync(path.join(f.root,'SF-Test/罐頭.md')),true);
    assert.equal(fs.readFileSync(path.join(f.root,'sentinel.txt'),'utf8'),'unchanged');
});

test('existing Slimefun updates preserve manual prose, old routes and Preferred',t=>{
    const f=fixture(t),registry=normalizedSource(input());
    const original='---\ntype: sf-item\nid: CAN\n---\n# 合成/取得\n### 外部取得\n<!-- preferred -->\n- 採集：原本的人工來源。\n\n# 用途\n\n人工圖片 ![[保留.png]]\n';
    f.write('SF-Test/罐頭.md',original);
    const result=generateNormalizedBatch(f.root,registry,decision(registry),{write:true,stamp:'existing'});
    const preview=fs.readFileSync(path.join(f.root,result.previews[0]),'utf8');
    assert.match(preview,/原本的人工來源/);assert.match(preview,/保留.png/);
    const parsed=reader.parseBIO(preview);
    assert.equal(parsed.recipes.filter(value=>value.preferred).length,1);
    assert.equal(parsed.recipes.find(value=>value.preferred).external,true);
    assert.equal(fs.readFileSync(path.join(f.root,'SF-Test/罐頭.md'),'utf8'),original);
});

test('SF5 pilot keeps registered and inherited production routes through Preview and publication', t => {
    const f = fixture(t);
    const source = JSON.parse(fs.readFileSync(path.resolve(__dirname,
        '../../參考資料/Slimefun5-v5.3.3-Normalized-Recipes.json'), 'utf8'));
    const carbon = source.items.find(item => item.id === 'slimefun:CARBON');
    const data = { ...source, items: [carbon] };
    const machineIds = [...new Set(carbon.recipes.map(recipe => recipe.machineId.split(':').at(-1)))];
    assert.deepEqual(Object.fromEntries(source.items.map(item => [item.id, item.recipes.length])),
        { 'slimefun:BATTERY': 2, 'slimefun:CARBON': 16, 'slimefun:STEEL_INGOT': 3 });
    assert.equal(machineIds.length, 9);
    const allMachines = [...new Set(source.items.flatMap(item => item.recipes)
        .map(recipe => recipe.machineId.split(':').at(-1)))];
    f.write('Recipe Mapping Draft.md', mapping.replaceAll('slimefun4', 'slimefun5').replaceAll('Slimefun4', 'Slimefun5') +
        allMachines.map(id => '| Slimefun5 | ' + id + ' | 常規 | true |\n').join(''));
    require('../fixtures/p5-catalog.cjs')(f.write, {
        'slimefun:BATTERY':'電池', 'slimefun:STEEL_INGOT':'鋼錠',
        'slimefun:IRON_DUST':'鐵粉', 'slimefun:COPPER_INGOT':'銅錠', 'slimefun:SULFATE':'硫酸鹽',
        'slimefun:ZINC_INGOT':'鋅錠', 'minecraft:redstone':'紅石', 'minecraft:iron_ingot':'鐵錠',
        'slimefun:CARBON':'碳', 'slimefun:COMPRESSED_CARBON':'壓縮碳',
        'minecraft:coal':'煤炭', 'minecraft:coal_block':'煤炭方塊', 'minecraft:diamond':'鑽石'
    }, allMachines);
    for (const id of allMachines)
        f.write('SF-Test/' + id + '.md', '---\ntype: sf-item\nid: ' + id +
            '\n---\n# 合成/取得\n### 外部取得\n- 採集：測試。\n');
    for (const id of ['coal', 'coal_block', 'diamond'])
        f.write('MC-物品資料庫/' + id + '.md', '---\ntype: mc-item\nid: ' + id.toUpperCase() +
            '\nminecraft_id: minecraft:' + id + '\n---\n# 合成/取得\n### 外部取得\n- 採集：測試。\n');
    f.write('SF-Test/壓縮碳.md', '---\ntype: sf-item\nid: COMPRESSED_CARBON\n---\n# 合成/取得\n### 外部取得\n- 採集：測試。\n');
    const registry = normalizedSource(data);
    const expected = carbon.recipes.map(recipe => [recipe.recipeId, recipe.machineId]);
    const verify = (text, refs) => {
        const parsed = reader.parseBIO(text, { sourceRecipeRefs: refs });
        assert.deepEqual(parsed.diagnostics, []);
        assert.doesNotMatch(text, /obsf:source|^obsf_recipe_refs:/m);
        assert.doesNotMatch(text, /\[output::[^\r\n]*\]\r?\n(?:[ \t]*\r?\n)+(?=(?:<!-- preferred[^\r\n]*\r?\n)*- \*\*生產設備\*\*)/);
        assert.equal([...text.matchAll(/^### 常規$/gm)].length, 1);
        assert.equal([...text.matchAll(/^##### Slimefun5$/gm)].length, 1);
        assert.equal(reader.parseBIO(text).recipes.length, 16);
        assert.deepEqual(parsed.recipes.map(route => [route.sourceRecipeId, route.sourceMachineId]), expected);
        assert.equal(new Set(parsed.recipes.map(route => route.key)).size, 16);
        assert.deepEqual(reader.recipeRouteGroups(parsed.recipes).map(group => group.recipes.length), [4, 4, 4, 4]);
        const diamond = parsed.recipes.find(route => route.sourceRecipeId === 'carbon-grind-stone-diamond');
        assert.equal(diamond.sourceMachineId, 'slimefun:GRIND_STONE');
        assert.equal(diamond.output, 4);
        assert.deepEqual(diamond.ingredients.map(({ name, qty }) => [name, qty]), [['MC-物品資料庫/diamond', 1]]);
        return parsed;
    };
    const stageRecipeIds = { early: expected[1][0], mid: expected[4][0], late: 'carbon-grind-stone-diamond' };
    const draft = renderNormalizedReview(registry);
    const values = { name: '碳', folder: 'SF-Test', obtainment: '', route: expected[0][0], stageRecipeIds };
    const saved = saveDraft(draft, readDraft(draft), values, roots);
    assert.deepEqual(readDraft(saved).stageRecipeIds, stageRecipeIds);
    const { decisions, pending } = parseNormalizedReview(saved, registry, roots);
    assert.deepEqual(pending, []);
    assert.deepEqual(readDraft(renderNormalizedReview(registry, decisions)).stageRecipeIds, stageRecipeIds);
    assert.match(parseNormalizedReview(saved.replace(stageRecipeIds.late, 'missing-recipe'), registry, roots)
        .pending[0].reason, /階段預設須選擇有效配方/);
    const cleared = saveDraft(saved, readDraft(saved), { ...values, stageRecipeIds: {} }, roots);
    assert.deepEqual(readDraft(cleared).stageRecipeIds, {});
    assert.equal(parseNormalizedReview(cleared, registry, roots).decisions[carbon.id].stageRecipeIds, undefined);
    const result = generateNormalizedBatch(f.root, data, decisions, { write: true, stamp: 'carbon-test' });
    const preview = result.previews[0];
    const staged = fs.readFileSync(path.join(f.root, preview), 'utf8').replace(/^#未人工檢查\r?\n/m, '');
    const manifestText = fs.readFileSync(path.join(f.root, result.manifest), 'utf8');
    const manifest = JSON.parse(manifestText);
    const target = 'SF-Test/碳.md';
    const refs = manifest.normalizedRecipeRefs[target];
    verify(staged, refs);
    f.write(preview, staged);
    manifest.normalizedRecipeRefs[target] = refs.filter(ref => ref[2] !== expected[1][0]);
    f.write(result.manifest, JSON.stringify(manifest));
    assert.ok(scanPublication(f.root, result.manifest).diagnostics
        .some(issue => issue.code === 'NORMALIZED_RECIPE_IDENTITY_MISMATCH'));
    f.write(result.manifest, manifestText);
    const scan = scanPublication(f.root, result.manifest);
    assert.equal(scan.status, 'READY', JSON.stringify(scan.diagnostics));
    const published = publishBIOBatch(f.root, result.manifest, { central: true, write: true });
    const receipt = JSON.parse(fs.readFileSync(path.join(f.root, published.receipt), 'utf8'));
    assert.deepEqual(receipt.files.find(file => file.path === target).sourceRecipeRefs, refs);
    const formal = verify(fs.readFileSync(path.join(f.root, target), 'utf8'), refs);
    for (const [stage, recipeId] of Object.entries(stageRecipeIds))
        assert.equal(reader.preferredRecipe(formal.recipes, stage).sourceRecipeId, recipeId);

    const otherSamples = { ...source, items: source.items.filter(item => item.id !== carbon.id) };
    const otherRegistry = normalizedSource(otherSamples);
    const otherDecisions = Object.fromEntries(otherRegistry.items.map(item => [item.id, {
        fingerprint: otherRegistry.fingerprint, name: item.localizedName, folder: 'SF-Test',
        recipeId: item.recipes[0].recipeId, reviewed: true
    }]));
    const otherBatch = generateNormalizedBatch(f.root, otherSamples, otherDecisions, { write: true, stamp: 'other-pilot' });
    assert.equal(otherBatch.previews.length, otherRegistry.items.length);
    const otherRefs = JSON.parse(fs.readFileSync(path.join(f.root, otherBatch.manifest), 'utf8')).normalizedRecipeRefs;
    for (const preview of otherBatch.previews) {
        const text = fs.readFileSync(path.join(f.root, preview), 'utf8');
        const item = otherRegistry.items.find(item => item.actualId === parseFrontmatter(text).id);
        assert.ok(item);
        assert.deepEqual(reader.parseBIO(text, { sourceRecipeRefs: otherRefs['SF-Test/' + item.localizedName + '.md'] })
            .recipes.map(route => [route.sourceRecipeId, route.sourceMachineId]),
            item.recipes.map(recipe => [recipe.recipeId, recipe.machineId]));
    }
});

test('normalized generation preserves different IDs for otherwise identical records', t => {
    const f = fixture(t);
    const data = input();
    const recipe = data.items[0].recipes[0];
    data.items[0].recipes.push({ ...recipe, recipeId: 'same-materials-other-id' });
    const registry = normalizedSource(data);
    const result = generateNormalizedBatch(f.root, data, decision(registry), { write: true });
    const preview = fs.readFileSync(path.join(f.root, result.previews[0]), 'utf8');
    const refs = JSON.parse(fs.readFileSync(path.join(f.root, result.manifest), 'utf8')).normalizedRecipeRefs['SF-Test/罐頭.md'];
    assert.doesNotMatch(preview, /obsf:source|^obsf_recipe_refs:/m);
    assert.equal(new Set(reader.parseBIO(preview).recipes.map(route => route.key)).size, 2);
    assert.deepEqual(reader.parseBIO(preview, { sourceRecipeRefs: refs }).recipes.map(route => route.sourceRecipeId),
        ['recipe-can', 'same-materials-other-id']);
});

test('SF5 routes for a native item reuse its Minecraft BIO and link the same item from other recipes', t => {
    const f = fixture(t);
    const sf5Mapping = mapping.replaceAll('slimefun4', 'slimefun5').replaceAll('Slimefun4', 'Slimefun5');
    f.write('Recipe Mapping Draft.md', sf5Mapping);
    require('../fixtures/p5-catalog.cjs')(f.write, {
        'slimefun:CAN':'罐頭', 'minecraft:iron_ingot':'鐵錠', 'minecraft:raw_iron':'粗鐵'
    });
    const data = input();
    data.provider_id = 'slimefun5';
    const nativeId = 'minecraft:iron_ingot';
    const nativePath = 'MC-物品資料庫/鐵錠.md';
    const nativeRecipe = { ...data.items[0].recipes[0], recipeId: 'sf5-native-route',
        ingredients: [{ kind: 'item', id: 'minecraft:raw_iron', qty: 1 }] };
    data.items.push({ id: nativeId, name: '鐵錠', recipes: [nativeRecipe] });
    const registry = normalizedSource(data);
    const decisions = decision(registry);
    decisions[nativeId] = { fingerprint: registry.fingerprint, name: '鐵錠', folder: 'MC-物品資料庫',
        recipeId: nativeRecipe.recipeId, reviewed: true };
    const result = generateNormalizedBatch(f.root, data, decisions, { write: true });
    const previews = result.previews.map(file => fs.readFileSync(path.join(f.root, file), 'utf8'));
    const native = previews.find(text => parseFrontmatter(text).minecraft_id === nativeId);
    const other = previews.find(text => parseFrontmatter(text).id === 'CAN');
    assert.equal(parseFrontmatter(native).type, 'mc-item');
    assert.equal(parseFrontmatter(native).publish_target, nativePath);
    assert.ok(reader.parseBIO(native).recipes.some(recipe => recipe.provider === 'Slimefun5'));
    assert.match(other, /\[\[MC-物品資料庫\/鐵錠\|鐵錠\]\]/);
    const inventory = formalBIOIndex(f.root, sf5Mapping).inventory;
    assert.equal(inventory.get('item', nativeId).matches[0].path, nativePath);
    assert.equal(inventory.get('item', 'slimefun:IRON_INGOT').presence, 'MISSING');
});

test('Normalized Review and Publication SCAN fall back to the universal default when a phase cycles', t => {
    const { inspectNormalizedReview, renderNormalizedBaseReview } =
        require('../../BIO engine/scripts/lib/normalized-review-dependencies.cjs');
    const { formalBIOIndex } = require('../../BIO engine/scripts/lib/formal-bio-index.cjs');
    const f = fixture(t);
    const data = input();
    data.items[0].recipes.push({ ...data.items[0].recipes[0], recipeId: 'recycle',
        ingredients: [{ kind: 'item', id: 'slimefun:RECYCLED', qty: 1 }] });
    const registry = normalizedSource(data);
    const decisions = decision(registry);
    decisions['slimefun:CAN'].stageRecipeIds = { mid: 'recycle' };
    const index = () => formalBIOIndex(f.root, mapping);
    const inspect = () => inspectNormalizedReview(registry, index(), decisions, 'slimefun:CAN');
    const before = inspect().find(trace => trace.stage === 'mid');
    assert.equal(before.witness, null);
    assert.deepEqual(before.gaps[0].path, ['slimefun:CAN', 'slimefun:RECYCLED']);
    f.write('SF-Test/回收材料.md', '---\ntype: sf-item\nid: RECYCLED\n---\n# 合成/取得\n### 常規\n' +
        '- (Machine:: 無/手動)\n- [item:: CAN] (qty:: 1)\n- [output:: 1]\n');
    const traces = inspect();
    assert.equal(traces[0].witness, null);
    
    const mid = traces.find(trace => trace.stage === 'mid');
    assert.equal(mid.ready, true);
    assert.equal(mid.witness, null);
    assert.deepEqual(mid.fallbacks, [{ path: 'slimefun:CAN', recipeId: 'recycle', fallbackRecipeId: 'recipe-can' }]);
    assert.match(renderNormalizedBaseReview('slimefun:CAN', traces),
        /## 中期[\s\S]*回退通用預設：`slimefun:CAN`（`recycle` → `recipe-can`）/);
    const batch = generateNormalizedBatch(f.root, data, decisions, { write: true, stamp: 'cycle-phase' });
    const preview = batch.previews[0];
    f.write(preview, fs.readFileSync(path.join(f.root, preview), 'utf8').replace(/^#未人工檢查\r?\n/m, ''));
    const scan = scanPublication(f.root, batch.manifest);
    assert.ok(!scan.diagnostics.some(value => ['STAGE_DEPENDENCY_CYCLE', 'DEPENDENCY_BLOCKED'].includes(value.code)),
        JSON.stringify(scan.diagnostics));
    assert.equal(scan.status, 'READY', JSON.stringify(scan.diagnostics));
});

test('stage Preferred falls back per node and still reports cycles the universal default cannot break', () => {
    const { inspectPreferredDependencies } = require('../../BIO engine/scripts/lib/bio-dependency-check.cjs');
    const ref = (kind, target) => ({ kind, references: [{ target, label: target }] });
    
    const graph = cobbleDefault => (id, stage) => ({
        water: { recipeId: 'water', groups: [ref('equipment', 'compressor')] },
        compressor: { recipeId: 'compressor', groups: [ref('material', 'dispenser')] },
        dispenser: { recipeId: 'dispenser', groups: [ref('material', 'cobble')] },
        cobble: stage === 'early' ? { recipeId: 'cobble-compress', override: true, groups: [ref('equipment', 'compressor')] }
            : cobbleDefault,
    })[id];
    const base = { recipeId: 'cobble-base', groups: [] };
    const early = inspectPreferredDependencies('water', 'early', graph(base));
    assert.equal(early.hasOverride, true);
    assert.equal(early.ready, true);
    assert.equal(early.witness, null);
    assert.deepEqual(early.fallbacks, [{ path: 'cobble', recipeId: 'cobble-compress', fallbackRecipeId: 'cobble-base' }]);
    assert.deepEqual(early.terminals, ['cobble']);
    assert.deepEqual(early.gaps, []);

    const loop = { recipeId: 'cobble-loop', groups: [ref('material', 'dispenser')] };
    const blocked = inspectPreferredDependencies('water', 'early', graph(loop));
    assert.equal(blocked.ready, false);
    assert.deepEqual(blocked.fallbacks, []);
    assert.deepEqual(blocked.witness, { equipment: true, cycle: ['compressor', 'dispenser', 'cobble', 'compressor'] });
    const universal = inspectPreferredDependencies('water', '', graph(loop));
    assert.equal(universal.ready, false);
    assert.deepEqual(universal.witness, { equipment: false, cycle: ['dispenser', 'cobble', 'dispenser'] });

    const incomplete = (id, stage) => id === 'water' ? { recipeId: 'water', groups: [ref('material', 'cobble')] } :
        stage === 'early' ? { recipeId: 'cobble-missing', override: true, groups: [ref('material', null)] } : base;
    const publication = inspectPreferredDependencies('water', 'early', incomplete);
    assert.equal(publication.ready, false, 'a missing stage material is not a cycle and must stay visible');
    assert.deepEqual(publication.fallbacks, []);
    assert.equal(publication.witness, null);
    assert.deepEqual(publication.gaps, [{ kind: 'material', path: ['water', 'cobble', null] }]);
    const review = inspectPreferredDependencies('water', 'early', incomplete, { provisional: true });
    assert.equal(review.ready, true);
    assert.deepEqual(review.fallbacks, []);
});

test('BASE items whose effective Preferred routes process each other still block and are listed for review', t => {
    const { inspectNormalizedReview } = require('../../BIO engine/scripts/lib/normalized-review-dependencies.cjs');
    const { formalBIOIndex } = require('../../BIO engine/scripts/lib/formal-bio-index.cjs');
    const f = fixture(t);
    const bio = (id, other) => '---\ntype: sf-item\nid: ' + id + '\nbase_material: true\n---\n# 合成/取得\n### 外部取得\n' +
        '- 採集：測試\n### 常規\n<!-- preferred -->\n- (Machine:: 無/手動)\n- [item:: [[SF-Test/' + other + ']]] (qty:: 1)\n- [output:: 1]\n';
    f.write('SF-Test/甲.md', bio('ALPHA', '乙'));
    f.write('SF-Test/乙.md', bio('BETA', '甲'));
    const data = input();
    data.items[0].recipes[0].ingredients = [{ kind: 'item', id: 'slimefun:ALPHA', qty: 1 }];
    const registry = normalizedSource(data);
    const [universal] = inspectNormalizedReview(registry, formalBIOIndex(f.root, mapping), decision(registry), 'slimefun:CAN');
    assert.equal(universal.ready, false);
    assert.deepEqual(universal.witness.cycle, ['SF-Test/甲.md', 'SF-Test/乙.md', 'SF-Test/甲.md']);
    const node = (path, itemId) => ({ path, entry: 'manual', itemId, base: true, externals: ['採集：測試'], legalExternal: true,
        effectiveRecipeId: undefined, effectiveExternal: false });
    assert.deepEqual(universal.cycleNodes, [node('SF-Test/甲.md', 'slimefun:ALPHA'), node('SF-Test/乙.md', 'slimefun:BETA')]);
    const { renderNormalizedBaseReview } = require('../../BIO engine/scripts/lib/normalized-review-dependencies.cjs');
    assert.match(renderNormalizedBaseReview('slimefun:CAN', [universal]), /\t\t- 處理入口：目前沒有對應的審查入口/);
    const vanilla = renderNormalizedBaseReview('minecraft:nether_wart', [{ ...universal, cycleNodes: [{
        path: 'MC-物品資料庫/地獄疙瘩塊.md', entry: 'minecraft', itemId: 'minecraft:nether_wart_block', base: false,
        externals: [], legalExternal: false, effectiveRecipeId: undefined, effectiveExternal: false }] }]);
    assert.match(vanilla, /處理入口：MC Update（`review start minecraft:nether_wart_block --source=minecraft`）/);
    assert.match(vanilla, /PREFERRED_CHANGE_REVIEW/);
});

test('placeholder external acquisition keeps BASE but is a gap in Review and blocks Publication SCAN', t => {
    const { inspectNormalizedReview, renderNormalizedBaseReview } =
        require('../../BIO engine/scripts/lib/normalized-review-dependencies.cjs');
    const { formalBIOIndex } = require('../../BIO engine/scripts/lib/formal-bio-index.cjs');
    const f = fixture(t);
    f.write('SF-Test/待確認.md', '---\ntype: sf-item\nid: PENDING\nbase_material: true\n---\n# 合成/取得\n### 外部取得\n' +
        '<!-- preferred -->\n- 外部取得：具體來源待人工確認。\n');
    const data = input();
    data.items[0].recipes[0].ingredients = [{ kind: 'item', id: 'slimefun:PENDING', qty: 1 }];
    const registry = normalizedSource(data);
    const decisions = decision(registry);
    const [universal] = inspectNormalizedReview(registry, formalBIOIndex(f.root, mapping), decisions, 'slimefun:CAN');
    assert.equal(universal.witness, null);
    assert.deepEqual(universal.gaps, [{ kind: 'acquisition',
        path: ['slimefun:CAN', 'SF-Test/待確認.md', '外部取得：具體來源待人工確認。'] }]);
    assert.ok(!universal.terminals.includes('SF-Test/待確認.md'));
    assert.match(renderNormalizedBaseReview('slimefun:CAN', [universal]), /取得方式待確認：`slimefun:CAN` → \[\[SF-Test\/待確認\.md\]\]/);

    const batch = generateNormalizedBatch(f.root, data, decisions, { write: true, stamp: 'pending-acquisition' });
    const preview = batch.previews[0];
    f.write(preview, fs.readFileSync(path.join(f.root, preview), 'utf8').replace(/^#未人工檢查\r?\n/m, ''));
    const scan = scanPublication(f.root, batch.manifest);
    assert.equal(scan.status, 'BLOCKED');
    const codes = scan.diagnostics.map(value => value.code);
    assert.ok(scan.diagnostics.some(value => value.code === 'PENDING_ACQUISITION' && value.path === 'SF-Test/待確認.md'), JSON.stringify(scan.diagnostics));
    assert.ok(codes.includes('DEPENDENCY_BLOCKED'), JSON.stringify(scan.diagnostics));
    assert.ok(!codes.some(code => ['STAGE_DEPENDENCY_CYCLE', 'EQUIPMENT_DEPENDENCY_CYCLE'].includes(code)));
    assert.ok(!scan.diagnostics.find(value => value.code === 'DEPENDENCY_BLOCKED').message.includes('→'));
});

test('preserved formal default allows every combination of optional stages and checks explicit source selections', t => {
    const { inspectNormalizedReview } = require('../../BIO engine/scripts/lib/normalized-review-dependencies.cjs');
    const f = fixture(t);
    const data = input();
    data.items[0].recipes[0].ingredients = [{ kind: 'item', id: 'slimefun:CAN', qty: 1 }];
    f.write('SF-Test/罐頭.md', '---\ntype: sf-item\nid: CAN\n---\n# 合成/取得\n### 外部取得\n' +
        '<!-- preferred -->\n- 商人交易\n');
    const registry = normalizedSource(data);
    const index = formalBIOIndex(f.root, mapping);
    const formal = formalPreferred(index, 'slimefun:CAN');
    const stages = ['early', 'mid', 'late'];
    for (let mask = 0; mask < 8; mask++) {
        const stageRecipeIds = Object.fromEntries(stages.filter((stage, i) => mask & (1 << i))
            .map(stage => [stage, 'recipe-can']));
        const draft = renderNormalizedReview(registry, {}, { formalIndex: index });
        const saved = saveDraft(draft, readDraft(draft), { name: '罐頭', folder: 'SF-Test', route: 'recipe-can',
            obtainment: '', stageRecipeIds, preferredUpdate: { mode: 'preserve', path: formal.path, sha256: formal.sha256 } }, index.roots);
        const reviewed = parseNormalizedReview(saved, registry, index.roots, index);
        assert.deepEqual(reviewed.pending, []);
        const traces = inspectNormalizedReview(registry, index, reviewed.decisions, 'slimefun:CAN');
        assert.equal(traces[0].witness, null);
        assert.deepEqual(traces.slice(1).map(trace => trace.stage), Object.keys(stageRecipeIds));
        
        for (const trace of traces.slice(1)) {
            assert.equal(trace.ready, true);
            assert.equal(trace.witness, null);
            assert.deepEqual(trace.fallbacks.map(value => [value.path, value.recipeId]), [['SF-Test/罐頭.md', 'recipe-can']]);
            assert.deepEqual(trace.terminals, ['SF-Test/罐頭.md']);
        }
        const replaced = structuredClone(reviewed.decisions);
        replaced['slimefun:CAN'].preferredUpdate.mode = 'replace';
        const universal = inspectNormalizedReview(registry, index, replaced, 'slimefun:CAN')[0];
        assert.deepEqual(universal.witness.cycle, ['SF-Test/罐頭.md', 'SF-Test/罐頭.md']);
        assert.deepEqual(universal.cycleNodes, [{ path: 'SF-Test/罐頭.md', entry: 'normalized', itemId: 'slimefun:CAN', base: false,
            externals: ['商人交易'], legalExternal: true, effectiveRecipeId: 'recipe-can', effectiveExternal: false }]);
        const report = require('../../BIO engine/scripts/lib/normalized-review-dependencies.cjs')
            .renderNormalizedBaseReview('slimefun:CAN', [universal]);
        assert.match(report, /\t- \[\[SF-Test\/罐頭\.md\]\]：非 BASE；外部取得：商人交易；生效路線：加工配方 `recipe-can`/);
        assert.match(report, /\t\t- 處理入口：Normalized Review（\[\[BIO Recipe Review\]\]，目標 `slimefun:CAN`）/);
        assert.match(report, /BASE 標記本身不會解除循環/);
    }
});

test('Preferred stages audit independently and manual overrides select the exact recipe', () => {
    const { inspectPreferred } = require('../../BIO engine/scripts/lib/bio-preferred-audit.cjs');
    const route = (id, markers) => [
        ...markers, '- **生產設備**：(Machine:: 無/手動)', '- [item:: 煤炭] (qty:: 8)',
        '- [output:: 1]', '<!-- obsf:source-recipe ' + id + ' -->'
    ].join('\n');
    const generic = route('common', ['<!-- preferred -->']);
    const phase = route('phase', ['<!-- preferred: early -->', '<!-- preferred: mid -->']);
    const header = '# 合成/取得\n### 常規\n##### Slimefun5\n';
    const text = header + generic + '\n' + phase;
    const parsed = reader.parseBIO(text);
    assert.deepEqual(parsed.stagePreferred, { early: 1, mid: 1, late: 0 });
    const manual = new Map();
    const choose = stage => reader.chooseRecipe('碳.md', parsed.recipes, manual, new Map(), { stage }).sourceRecipeId;
    assert.equal(choose('early'), 'phase');
    assert.equal(choose('late'), 'common');
    manual.set('碳.md', parsed.recipes[0].key);
    assert.equal(choose('mid'), 'common');
    const row = inspectPreferred({ path: '碳.md', frontmatter: { type: 'sf-item', id: 'CARBON' },
        text: text + '\n' + route('duplicate', ['<!-- preferred: early -->']) + '\n<!-- preferred: late -->' });
    assert.equal(row.preferred, 1);
    assert.ok(row.statuses.includes('MULTIPLE_STAGE_PREFERRED'));
    assert.ok(row.statuses.includes('INVALID_STAGE_PREFERRED'));
});

test('generic decisions survive the legacy Minecraft serializer and canonical workspace paths win',t=>{
    const f=fixture(t);
    const registry={schemaVersion:1,targets:{},revocations:[],normalizedTargets:decision(normalizedSource(input()))};
    assert.deepEqual(parseReviewDecisionRegistryJSON(serializeReviewDecisionRegistryJSON(registry)).normalizedTargets,registry.normalizedTargets);
    f.write('BIO-相關介面/BIO Review Decisions.json','{}');f.write('Minecraft Review Decisions.json','historical');
    assert.equal(workspaceName(f.root,'decisions'),'BIO-相關介面/BIO Review Decisions.json');
    f.write('BIO-相關介面/BIO Collection Mapping Draft.md','merged');
    assert.equal(collectionTexts(f.root).tags,'merged');assert.equal(collectionTexts(f.root).groups,'merged');
});

test('formal update works without decision JSON and keeps other providers, alternatives and Preferred', t => {
    const f = fixture(t);
    const addonMapping = mapping.replace('| SF-Test | true | true |', '| SF-Test | true | true |\n| SF-Addon | true | true |')
        .replace('| SF-Test | slimefun4 | Slimefun4 | true |', '| SF-Test | slimefun4 | Slimefun4 | true |\n| SF-Addon | addon | Addon | true |')
        .replace('| Slimefun4 | 無/手動 | 常規 | true |', '| Slimefun4 | 無/手動 | 常規 | true |\n| Addon | 無/手動 | 常規 | true |');
    f.write('Recipe Mapping Draft.md', addonMapping);
    const target = 'SF-Test/罐頭.md';
    const original = [
        '---', 'type: sf-item', 'id: CAN', 'provider_id: slimefun4', '---', '# 合成/取得',
        '### 外部取得', '- 採集：舊來源。', '### 常規', '##### Slimefun4', '<!-- preferred -->',
        '- (Machine:: 無/手動)', '- **擇一材料** (qty:: 2)',
        '\t- [item:: [[MC-物品資料庫/鐵錠]]]', '- [output:: 1]',
        '##### InfinityExpansion', '- (Machine:: 無/手動)', '- [item:: [[MC-物品資料庫/鐵錠|鐵錠]]] (qty:: 4)', '- [output:: 8]',
        '# 用途', '手工筆記', ''
    ].join('\n');
    f.write(target, original);
    const source = { ...input(), provider_id: 'addon', source: { repository: 'example/addon' } };
    const options = { fromFormal: true, targets: ['slimefun:CAN'], write: true };
    const first = generateNormalizedBatch(f.root, source, {}, { ...options, stamp: 'addon' });
    assert.equal(first.routeDifferences[0].status, 'CANDIDATE_ADDITION');
    assert.equal(fs.existsSync(path.join(f.root, 'BIO-相關介面/BIO Review Decisions.json')), false);
    const previewPath = path.join(f.root, first.previews[0]);
    const preview = fs.readFileSync(previewPath, 'utf8');
    const parsed = reader.parseBIO(preview);
    assert.equal(parsed.recipes.length, 4);
    assert.equal(parsed.recipes.find(route => route.preferred).provider, 'Slimefun4');
    assert.equal(parsed.recipes.find(route => route.preferred).ingredients[0].choices.length, 1);
    assert.equal(parsed.recipes.find(route => route.provider === 'Addon').output, 8);
    assert.deepEqual(parsed.recipes.find(route => route.provider === 'InfinityExpansion'),
        reader.parseBIO(original).recipes.find(route => route.provider === 'InfinityExpansion'));
    assert.match(preview, /舊來源.*\n[\s\S]*手工筆記/);
    assert.equal(fs.readFileSync(path.join(f.root, target), 'utf8'), original);
    assert.throws(() => generateNormalizedBatch(f.root, source, {}, { ...options, stamp: 'addon' }), /輸出已存在/);
    const clean = preview.replace(/^#(?:未人工檢查|更新需人工解析)\r?\n/gm, '');
    fs.writeFileSync(previewPath, clean);
    const scan = scanPublication(f.root, first.manifest);
    assert.equal(scan.status, 'REVIEW', JSON.stringify(scan.diagnostics));
    assert.deepEqual(scan.diagnostics.map(issue => issue.code), ['REVIEW_REQUIRED']);
    f.write(target, clean.replace(/^preview_[a-z0-9_]+:.*\n|^publish_target:.*\n/gm, ''));
    const manifest = JSON.parse(fs.readFileSync(path.join(f.root, first.manifest), 'utf8'));
    f.write('開發資料/review/bio-publications/addon.json', JSON.stringify({
        status: 'COMPLETE', files: [{ path: target, sourceRecipeRefs: manifest.normalizedRecipeRefs[target] }]
    }));
    const repeat = generateNormalizedBatch(f.root, source, {}, { ...options, stamp: 'repeat' });
    assert.deepEqual(repeat.unchanged, ['slimefun:CAN']);
    assert.equal(repeat.manifest, null);
    const incomplete = structuredClone(source);
    incomplete.items[0].recipes[0].status = 'UNSUPPORTED';
    const partial = generateNormalizedBatch(f.root, incomplete, {}, { ...options, stamp: 'partial' });
    assert.equal(partial.manifest, null);
    assert.equal(partial.routeDifferences[0].status, 'MANUAL_REVIEW_REQUIRED');
});

test('an explicitly reviewed external route is appended without changing the formal BIO or its Preferred', t => {
    const f = fixture(t);
    const registry = normalizedSource(input());
    const target = 'SF-Test/罐頭.md';
    const original = '---\ntype: sf-item\nid: CAN\n---\n# 合成/取得\n### 外部取得\n<!-- preferred -->\n- 採集：舊來源\n';
    f.write(target, original);
    const decisions = decision(registry);
    Object.assign(decisions['slimefun:CAN'], { external: true, obtainment: '商人交易' });
    const result = generateNormalizedBatch(f.root, registry, decisions, { write: true, stamp: 'external' });
    const preview = fs.readFileSync(path.join(f.root, result.previews[0]), 'utf8');
    const routes = reader.parseBIO(preview).recipes;
    assert.equal(routes.find(route => route.preferred).sourceText, '採集：舊來源');
    assert.ok(routes.some(route => route.sourceText === '外部取得：商人交易'));
    assert.equal(fs.readFileSync(path.join(f.root, target), 'utf8'), original);
});

test('Tag recipe convergence: merges verified groups, blocks invalid merges, tracks multi-IDs through publish/archive/update, and preserves V4 + legacy compatibility', t => {
    const f = fixture(t);
    f.write('Recipe Mapping Draft.md', mapping.replace(
        '| TEST | 無/手動 | true |',
        '| TEST | 無/手動 | true |\n| ELECTRIFIED_CRUCIBLE | 電動坩堝 | true |\n| ELECTRIFIED_CRUCIBLE_2 | 電動坩堝 - II | true |'
    ).replace(
        '| Slimefun4 | 無/手動 | 常規 | true |',
        '| Slimefun4 | 無/手動 | 常規 | true |\n| Slimefun4 | 電動坩堝 | 常規 | true |\n| Slimefun4 | 電動坩堝 - II | 常規 | true |'
    ));
    f.write('MC-物品資料庫/鐵桶.md', '---\ntype: mc-item\nid: BUCKET\nminecraft_id: minecraft:bucket\n---\n# 合成/取得\n### 外部取得\n<!-- preferred -->\n- 外部取得：鐵錠合成。\n');
    f.write('MC-物品資料庫/橡木樹葉.md', '---\ntype: mc-item\nid: OAK_LEAVES\nminecraft_id: minecraft:oak_leaves\n---\n# 合成/取得\n### 外部取得\n<!-- preferred -->\n- 外部取得：剪刀採集。\n');
    f.write('MC-物品資料庫/杉木樹葉.md', '---\ntype: mc-item\nid: SPRUCE_LEAVES\nminecraft_id: minecraft:spruce_leaves\n---\n# 合成/取得\n### 外部取得\n<!-- preferred -->\n- 外部取得：剪刀採集。\n');
    f.write('MC-物品資料庫/樺木樹葉.md', '---\ntype: mc-item\nid: BIRCH_LEAVES\nminecraft_id: minecraft:birch_leaves\n---\n# 合成/取得\n### 外部取得\n<!-- preferred -->\n- 外部取得：剪刀採集。\n');
    f.write('SF-Test/電動坩堝.md', '---\ntype: sf-item\nid: ELECTRIFIED_CRUCIBLE\n---\n# 合成/取得\n### 外部取得\n<!-- preferred -->\n- 外部取得：測試機台。\n');
    f.write('SF-Test/電動坩堝 - II.md', '---\ntype: sf-item\nid: ELECTRIFIED_CRUCIBLE_2\n---\n# 合成/取得\n### 外部取得\n<!-- preferred -->\n- 外部取得：測試機台。\n');
    const target = 'MC-物品資料庫/水桶.md';
    const original = '---\ntype: mc-item\nid: WATER_BUCKET\nminecraft_id: minecraft:water_bucket\n---\n# 合成/取得\n### 外部取得\n<!-- preferred -->\n- 外部取得：裝水。\n';
    f.write(target, original);
    const tagFile = 'tags/block/leaves.json';
    const writeLeaves = names => {
        const text = JSON.stringify({ values: names.map(name => 'minecraft:' + name + '_leaves') });
        f.write('參考資料/Minecraft/' + tagFile, text);
        return createHash('sha256').update(text).digest('hex');
    };
    let tagSHA256 = writeLeaves(['oak', 'spruce']);
    const makeLeafRecipe = (id, machineId, leafId, { qty = 16, output = 1, seconds = 10, count = 2, line = 37 } = {}) => ({
        recipeId: id, sourceType: 'ELECTRIFIED_CRUCIBLE', section: '常規', machineId,
        recipeKind: 'machine-default', output, status: 'REVIEW', warnings: [],
        source: { file: 'ElectrifiedCrucible.java', line },
        ingredients: [{ kind: 'item', id: 'minecraft:bucket', qty: 1 }, { kind: 'item', id: leafId, qty }],
        machineEvidence: {
            registerSource: { file: 'ElectrifiedCrucible.java', line },
            tag: { tag: 'Tag.LEAVES', minecraftVersion: '1.21.11', count, file: tagFile, sha256: tagSHA256 },
            seconds, guards: []
        }
    });
    const makeSource = recipes => ({
        schema: 'OB-SF Normalized Recipe V1', provider_id: 'slimefun4',
        minecraftVersion: '1.21.11',
        source: { repository: 'Slimefun/Slimefun4', commit: '5374034c8713248909e60e6855c6f745fd7ca676' },
        items: [{ id: 'minecraft:water_bucket', name: 'Water Bucket', recipes }]
    });

    
    let mergedMet;
    assert.doesNotThrow(()=>{ mergedMet = generateNormalizedBatch(f.root, makeSource([
        makeLeafRecipe('recipe-m1', 'slimefun:ELECTRIFIED_CRUCIBLE', 'minecraft:oak_leaves'),
        makeLeafRecipe('recipe-m2', 'slimefun:ELECTRIFIED_CRUCIBLE', 'minecraft:spruce_leaves')
    ]), {}, {met:{machines:{}}, fromFormal:true, targets:['minecraft:water_bucket'], stamp:'merged-met'}); });
    const previewMet = mergedMet.metPreviews[0];
    const parsedMet = reader.parseBIO(previewMet.body,previewMet);
    assert.deepEqual(parsedMet.diagnostics,[]);
    assert.deepEqual(parsedMet.recipes.find(r=>r.machineMetrics)?.machineMetrics.map(r=>r.recipeId),['recipe-m1','recipe-m2']);
    f.write(mergedMet.manifest,JSON.stringify(mergedMet.metManifest));
    f.write(previewMet.path,previewMet.body);
    const mergedScan = scanPublication(f.root,mergedMet.manifest);
    assert.deepEqual(mergedScan.diagnostics.map(d=>d.code),['MET_HOLD']);
    assert.deepEqual(mergedScan.metFieldReview[0].fields,[]);
    f.write(previewMet.path,insertRouteMetrics(previewMet.body,10,-32));
    const mergedEdit=scanPublication(f.root,mergedMet.manifest);
    assert.deepEqual(mergedEdit.diagnostics.map(i=>i.code),['MET_HOLD','METRIC_EDIT_REVIEW']);
    assert.deepEqual(mergedEdit.metFieldReview[0].fields.map(field=>field.recipeIds),
        [['recipe-m1','recipe-m2'],['recipe-m1','recipe-m2']]);
    assert.equal(fs.readFileSync(path.join(f.root,target),'utf8'),original);
    const incompleteSource = makeSource([
        makeLeafRecipe('recipe-m1', 'slimefun:ELECTRIFIED_CRUCIBLE', 'minecraft:oak_leaves', { count: 2 }),
    ]);
    const incompleteBatch = generateNormalizedBatch(f.root, incompleteSource, {}, {
        write: true, fromFormal: true, targets: ['minecraft:water_bucket'], stamp: 'incomplete'
    });
    const incompleteText = fs.readFileSync(path.join(f.root, incompleteBatch.previews[0]), 'utf8');
    assert.equal(reader.parseBIO(incompleteText).recipes.filter(r => r.provider === 'Slimefun4').length, 1);
    assert.doesNotMatch(incompleteText, /擇一材料/);

    const duplicateMemberSource = makeSource([
        makeLeafRecipe('recipe-d1', 'slimefun:ELECTRIFIED_CRUCIBLE', 'minecraft:oak_leaves', { count: 2 }),
        makeLeafRecipe('recipe-d2', 'slimefun:ELECTRIFIED_CRUCIBLE', 'minecraft:oak_leaves', { count: 2 })
    ]);
    const dupBatch = generateNormalizedBatch(f.root, duplicateMemberSource, {}, {
        write: true, fromFormal: true, targets: ['minecraft:water_bucket'], stamp: 'dup-member'
    });
    assert.doesNotMatch(fs.readFileSync(path.join(f.root, dupBatch.previews[0]), 'utf8'), /擇一材料/);
    const wrongMemberSource = makeSource([
        makeLeafRecipe('recipe-w1', 'slimefun:ELECTRIFIED_CRUCIBLE', 'minecraft:oak_leaves'),
        makeLeafRecipe('recipe-w2', 'slimefun:ELECTRIFIED_CRUCIBLE', 'minecraft:birch_leaves')
    ]);
    const wrong = generateNormalizedBatch(f.root, wrongMemberSource, {}, {
        write: true, fromFormal: true, targets: ['minecraft:water_bucket'], stamp: 'wrong-member'
    });
    assert.doesNotMatch(fs.readFileSync(path.join(f.root, wrong.previews[0]), 'utf8'), /擇一材料/);

    
    for (const [label, r2Opts] of [
        ['diff-qty', { qty: 8 }],
        ['diff-output', { output: 2 }],
        ['diff-seconds', { seconds: 8 }]
    ]) {
        const diffSource = makeSource([
            makeLeafRecipe('recipe-q1', 'slimefun:ELECTRIFIED_CRUCIBLE', 'minecraft:oak_leaves'),
            makeLeafRecipe('recipe-q2', 'slimefun:ELECTRIFIED_CRUCIBLE', 'minecraft:spruce_leaves', r2Opts)
        ]);
        const diffBatch = generateNormalizedBatch(f.root, diffSource, {}, {
            write: true, fromFormal: true, targets: ['minecraft:water_bucket'], stamp: label
        });
        const diffText = fs.readFileSync(path.join(f.root, diffBatch.previews[0]), 'utf8');
        assert.equal(reader.parseBIO(diffText).recipes.filter(r => r.provider === 'Slimefun4').length, 2);
        assert.doesNotMatch(diffText, /擇一材料/);
    }

    
    const conflicting = makeSource([
        makeLeafRecipe('recipe-c1', 'slimefun:ELECTRIFIED_CRUCIBLE', 'minecraft:oak_leaves'),
        makeLeafRecipe('recipe-c2', 'slimefun:ELECTRIFIED_CRUCIBLE', 'minecraft:spruce_leaves')
    ]);
    conflicting.items[0].id = 'minecraft:lava_bucket';
    const conflictSource = normalizedSource(conflicting);
    const conflictDecisions = {
        'minecraft:lava_bucket': {
            reviewed: true, fingerprint: conflictSource.fingerprint, name: '熔岩桶', folder: 'SF-Test',
            recipeId: 'recipe-c1', stageRecipeIds: { early: 'recipe-c1', late: 'recipe-c2' }, external: false
        }
    };
    const conflictBatch = generateNormalizedBatch(f.root, conflictSource, conflictDecisions, {
        write: true, targets: ['minecraft:lava_bucket'], stamp: 'stage-conflict'
    });
    const conflictText = fs.readFileSync(path.join(f.root, conflictBatch.previews[0]), 'utf8');
    assert.equal(reader.parseBIO(conflictText).recipes.filter(r => r.provider === 'Slimefun4').length, 2);
    assert.doesNotMatch(conflictText, /擇一材料/);

    
    const validSource = makeSource([
        makeLeafRecipe('recipe-a1', 'slimefun:ELECTRIFIED_CRUCIBLE', 'minecraft:oak_leaves'),
        makeLeafRecipe('recipe-a2', 'slimefun:ELECTRIFIED_CRUCIBLE', 'minecraft:spruce_leaves'),
        makeLeafRecipe('recipe-b1', 'slimefun:ELECTRIFIED_CRUCIBLE_2', 'minecraft:oak_leaves'),
        makeLeafRecipe('recipe-b2', 'slimefun:ELECTRIFIED_CRUCIBLE_2', 'minecraft:spruce_leaves')
    ]);
    const preferredSource = structuredClone(validSource);
    preferredSource.items[0].id = 'minecraft:lava_bucket';
    const preferredRegistry = normalizedSource(preferredSource);
    const preferredBatch = generateNormalizedBatch(f.root, preferredRegistry, {
        'minecraft:lava_bucket': { reviewed: true, fingerprint: preferredRegistry.fingerprint,
            name: '熔岩桶', folder: 'SF-Test', recipeId: 'recipe-a2' }
    }, { write: true, targets: ['minecraft:lava_bucket'], stamp: 'preferred-leaf' });
    const preferredText = fs.readFileSync(path.join(f.root, preferredBatch.previews[0]), 'utf8');
    const preferred = reader.chooseRecipe('SF-Test/熔岩桶.md', reader.parseBIO(preferredText).recipes, new Map(), new Map());
    assert.deepEqual(preferred.ingredients.map(({ name, qty }) => [name, qty]), [
        ['MC-物品資料庫/鐵桶', 1], ['MC-物品資料庫/杉木樹葉', 16]
    ]);
    const batch = generateNormalizedBatch(f.root, validSource, {}, {
        write: true, fromFormal: true, targets: ['minecraft:water_bucket'], stamp: 'converged'
    });
    const previewPath = path.join(f.root, batch.previews[0]);
    const previewText = fs.readFileSync(previewPath, 'utf8');
    const manifest = JSON.parse(fs.readFileSync(path.join(f.root, batch.manifest), 'utf8'));
    const refs = manifest.normalizedRecipeRefs[target];
    assert.equal(refs.length, 2);
    assert.deepEqual(refs.map(r => r[2]), [['recipe-a1', 'recipe-a2'], ['recipe-b1', 'recipe-b2']]);

    
    const v4 = reader.parseBIO(previewText, { ...parseFrontmatter(previewText), sourceRecipeRefs: refs });
    assert.equal(v4.diagnostics.length, 0);
    const sfRoutes = v4.recipes.filter(r => r.provider === 'Slimefun4');
    assert.equal(sfRoutes.length, 2);
    assert.deepEqual(sfRoutes.map(r => r.machine), ['SF-Test/電動坩堝', 'SF-Test/電動坩堝 - II']);
    const chosen = reader.chooseRecipe(target, v4.recipes, new Map([[target, sfRoutes[0].key]]),
        new Map([[reader.ingredientKey(target, sfRoutes[0].key, 1), 'MC-物品資料庫/杉木樹葉']]));
    assert.deepEqual(chosen.ingredients.map(i => [i.name, i.qty]), [
        ['MC-物品資料庫/鐵桶', 1], ['MC-物品資料庫/杉木樹葉', 16]
    ]);

    
    const clean = previewText.replace(/^#(?:未人工檢查|更新需人工解析)\r?\n/gm, '');
    const modified = clean.replace('[[MC-物品資料庫/橡木樹葉|橡木樹葉]]', '[[MC-物品資料庫/樺木樹葉|樺木樹葉]]');
    const modifiedRoute = reader.parseBIO(modified).recipes.find(route => route.provider === 'Slimefun4');
    const modifiedManifest = structuredClone(manifest);
    modifiedManifest.normalizedRecipeRefs[target][0][0] = reader.sourceRouteKey(modifiedRoute);
    f.write(batch.manifest, JSON.stringify(modifiedManifest));
    fs.writeFileSync(previewPath, modified);
    assert.ok(scanPublication(f.root, batch.manifest).diagnostics.some(issue => issue.code === 'NORMALIZED_TAG_GROUP_MISMATCH'));
    f.write(batch.manifest, JSON.stringify(manifest));
    fs.writeFileSync(previewPath, clean);
    const pending = scanPublication(f.root, batch.manifest);
    assert.equal(pending.status, 'REVIEW', JSON.stringify(pending.diagnostics));
    assert.deepEqual(pending.diagnostics.map(issue => issue.code), ['REVIEW_REQUIRED']);
    const report = path.join(f.root, pending.materialReport);
    fs.writeFileSync(report, fs.readFileSync(report, 'utf8')
        .replace(/^(- )\[ \]( \[REVIEW_REQUIRED\].*obsf:accept-preview .*)$/gm, '$1[x]$2'));
    const scan = scanPublication(f.root, batch.manifest);
    assert.equal(scan.status, 'READY', JSON.stringify(scan.diagnostics));
    const pub = publishBIOBatch(f.root, batch.manifest, { central: true, write: true });
    const receipt = JSON.parse(fs.readFileSync(path.join(f.root, pub.receipt), 'utf8'));
    assert.equal(receipt.status, 'COMPLETE');
    assert.deepEqual(receipt.files.find(file => file.path === target).sourceRecipeRefs, refs);
    const formal = reader.parseBIO(fs.readFileSync(path.join(f.root, target), 'utf8'));
    assert.equal(reader.preferredRecipe(formal.recipes).sourceText, '外部取得：裝水。');
    const arc = archivePublication(f.root, batch.manifest, true);
    assert.equal(arc.dryRun, false);

    
    const repeat = generateNormalizedBatch(f.root, validSource, {}, {
        write: true, fromFormal: true, targets: ['minecraft:water_bucket'], stamp: 'repeat-converged'
    });
    assert.deepEqual(repeat.unchanged, ['minecraft:water_bucket']);
    assert.equal(repeat.manifest, null);

    
    tagSHA256 = writeLeaves(['oak', 'spruce', 'birch']);
    const updatedSource = makeSource([
        makeLeafRecipe('recipe-a1', 'slimefun:ELECTRIFIED_CRUCIBLE', 'minecraft:oak_leaves', { count: 3 }),
        makeLeafRecipe('recipe-a2', 'slimefun:ELECTRIFIED_CRUCIBLE', 'minecraft:spruce_leaves', { count: 3 }),
        makeLeafRecipe('recipe-a3', 'slimefun:ELECTRIFIED_CRUCIBLE', 'minecraft:birch_leaves', { count: 3 }),
        makeLeafRecipe('recipe-b1', 'slimefun:ELECTRIFIED_CRUCIBLE_2', 'minecraft:oak_leaves', { count: 3 }),
        makeLeafRecipe('recipe-b2', 'slimefun:ELECTRIFIED_CRUCIBLE_2', 'minecraft:spruce_leaves', { count: 3 }),
        makeLeafRecipe('recipe-b3', 'slimefun:ELECTRIFIED_CRUCIBLE_2', 'minecraft:birch_leaves', { count: 3 })
    ]);
    const beforeUpdate = fs.readFileSync(path.join(f.root, target), 'utf8');
    const widened = generateNormalizedBatch(f.root, updatedSource, {}, {
        write: true, fromFormal: true, targets: ['minecraft:water_bucket'], stamp: 'updated-tag'
    });
    const changed = widened.routeDifferences.filter(row => row.status === 'EXISTING_ROUTE_CHANGED');
    assert.deepEqual(changed.map(row => [row.previousRecipeId.length, row.recipeId.length]), [[2, 3], [2, 3]]);
    assert.deepEqual(changed[0].changes.map(change => change.field), ['材料']);
    assert.equal(reader.parseBIO(fs.readFileSync(path.join(f.root, widened.previews[0]), 'utf8')).recipes
        .filter(route => route.provider === 'Slimefun4').length, 4);
    assert.equal(fs.readFileSync(path.join(f.root, target), 'utf8'), beforeUpdate);

    
    const legacyText = '---\ntype: mc-item\n---\n# 合成/取得\n### 常規\n##### Slimefun4\n<!-- preferred -->\n- **生產設備**：(Machine:: [[電動坩堝]])\n\t- [item:: [[MC-物品資料庫/鐵桶|鐵桶]]] (qty:: 1)\n\t- [output:: 1]\n<!-- obsf:source-recipe recipe-legacy-1 -->\n';
    const legacyParsed = reader.parseBIO(legacyText);
    assert.equal(legacyParsed.diagnostics.length, 0);
    assert.equal(legacyParsed.recipes[0].sourceRecipeId, 'recipe-legacy-1');
    assert.equal(legacyParsed.recipes[0].sourceRecipeIds, undefined);
});

test('Normalized fingerprint preserves legacy recipes and treats default output semantics identically', () => {
    const data = input();
    const legacy = 'sha256:' + createHash('sha256').update(JSON.stringify({
        provider: data.provider_id, source: data.source, items: data.items
    })).digest('hex');
    const recipe = data.items[0].recipes[0];
    assert.equal(normalizedSource(structuredClone(data)).fingerprint, legacy);
    Object.assign(recipe, { chance: { numerator: 1, denominator: 1 }, byproducts: [] });
    assert.equal(normalizedSource(structuredClone(data)).fingerprint, legacy);
    recipe.chance = { numerator: 1, denominator: 9 };
    const random = normalizedSource(structuredClone(data)).fingerprint;
    assert.notEqual(random, legacy);
    recipe.chance = { numerator: 2, denominator: 18 };
    assert.equal(normalizedSource(structuredClone(data)).fingerprint, random);
    recipe.byproducts = [{ kind: 'item', id: 'minecraft:cobblestone', qty: 1 }];
    assert.notEqual(normalizedSource(structuredClone(data)).fingerprint, random);
    recipe.chance = { numerator: 1, denominator: 0 };
    assert.throws(() => normalizedSource(structuredClone(data)), /配方機率無效/);
    recipe.chance = { numerator: 1, denominator: 9 };
    recipe.byproducts[0].qty = 0;
    assert.throws(() => normalizedSource(structuredClone(data)), /材料數量/);
});

test('probabilistic Preview keeps amount, byproduct and Preferred selections through publication', t => {
    const f = fixture(t);
    const data = input();
    Object.assign(data.items[0].recipes[0], {
        chance: { numerator: 2, denominator: 18 },
        byproducts: [{ kind: 'item', id: 'minecraft:cobblestone', qty: 1 }]
    });
    const registry = normalizedSource(data);
    const decisions = decision(registry);
    decisions['slimefun:CAN'].stageRecipeIds = { mid: 'recipe-can' };
    const draft = renderNormalizedReview(registry, decisions);
    const opened = readDraft(draft);
    assert.match(opened.recipes[0].label, /機率 1\/9.*副產物 minecraft:cobblestone ×1 → 8$/);
    assert.deepEqual(opened.stageRecipeIds, { mid: 'recipe-can' });
    const reviewed = parseNormalizedReview(draft, registry, roots);
    assert.deepEqual(reviewed.pending, []);
    const batch = generateNormalizedBatch(f.root, registry, reviewed.decisions, { write: true, stamp: 'chance-roundtrip' });
    const target = 'SF-Test/罐頭.md';
    const preview = fs.readFileSync(path.join(f.root, batch.previews[0]), 'utf8')
        .replace(/^#(?:未人工檢查|更新需人工解析)\r?\n/gm, '');
    assert.match(preview, /\[output:: 8\]\r?\n\s*- \[chance:: 1\/9\]\r?\n\s*- \[byproduct:: minecraft:cobblestone\] \(qty:: 1\)/);
    f.write(batch.previews[0], preview.replace('chance:: 1/9', 'chance:: 1/8'));
    assert.notEqual(scanPublication(f.root, batch.manifest).status, 'READY');
    f.write(batch.previews[0], preview);
    const ready = scanPublication(f.root, batch.manifest);
    assert.equal(ready.status, 'READY', JSON.stringify(ready.diagnostics));
    const published = publishBIOBatch(f.root, batch.manifest, { central: true, write: true });
    const receipt = JSON.parse(fs.readFileSync(path.join(f.root, published.receipt), 'utf8'));
    const refs = receipt.files.find(file => file.path === target).sourceRecipeRefs;
    const parsed = reader.parseBIO(fs.readFileSync(path.join(f.root, target), 'utf8'), { sourceRecipeRefs: refs });
    assert.deepEqual(parsed.diagnostics, []);
    const route = reader.preferredRecipe(parsed.recipes, 'mid');
    assert.equal(route.sourceRecipeId, 'recipe-can');
    assert.equal(route.preferred, true);
    assert.deepEqual(route.chance, { numerator: 1, denominator: 9 });
    assert.deepEqual(route.byproducts.map(({ name, qty }) => [name, qty]), [['minecraft:cobblestone', 1]]);
    assert.equal(route.output, 8);
});

test('audit H5/H7: foreign outputs, addon --from-formal and synthetic reviews are gated', t => {
    const f = fixture(t);
    f.write('Recipe Mapping Draft.md', mapping.replace('| SF-Test | true | true |', '| SF-Test | true | true |\n| SF-Addon | true | true |')
        .replace('| SF-Test | slimefun4 | Slimefun4 | true |', '| SF-Test | slimefun4 | Slimefun4 | true |\n| SF-Addon | addon | Addon | true |')
        .replace('| Slimefun4 | 無/手動 | 常規 | true |', '| Slimefun4 | 無/手動 | 常規 | true |\n| Addon | 無/手動 | 常規 | true |'));
    const source = extra => ({ ...input(), provider_id: 'addon', source: { repository: 'example/addon' }, completeness: { complete: true }, ...extra });
    const options = { fromFormal: true, targets: ['slimefun:CAN'], write: true, stamp: 'gate' };
    f.write('SF-Test/罐頭.md', ['---', 'type: sf-item', 'id: CAN', 'provider_id: slimefun4', '---', '# 合成/取得',
        '### 外部取得', '- 採集：舊來源。', ''].join('\n'));
    assert.throws(() => generateNormalizedBatch(f.root, source(), {}, options), /Review/);
    const foreign = source();
    foreign.items[0].foreignIdentity = true;
    assert.throws(() => generateNormalizedBatch(f.root, foreign, {}, { ...options, fromFormal: false }), /--from-formal/);

    const registry = normalizedSource(input());
    const review = renderNormalizedReview(registry).replaceAll('- 中文名稱：', '- 中文名稱：罐頭').replaceAll('- 正式資料夾：', '- 正式資料夾：SF-Test')
        .replace('- [ ] `', '- [x] `');
    const roots = [{ folder: 'SF-Test', recursive: true }];
    const human = parseNormalizedReview(review, registry, roots).decisions;
    const synthetic = parseNormalizedReview(review.replace('---\n', '---\nreviewOrigin: synthetic\n'), registry, roots).decisions;
    const id = registry.items[0].id;
    assert.deepEqual([human[id].synthetic, synthetic[id].synthetic], [undefined, true]);

    fs.rmSync(path.join(f.root, 'SF-Test/罐頭.md'));
    const batch = generateNormalizedBatch(f.root, registry, synthetic, { write: true, stamp: 'synthetic' });
    assert.equal(JSON.parse(fs.readFileSync(path.join(f.root, batch.manifest), 'utf8')).reviewOrigin, 'synthetic');
    assert.throws(() => publishBIOBatch(f.root, batch.manifest, { central: true, write: true }), /合成 Review/);
});
test('MET SF5 end-to-end: Normalized + Decision + generated Preview + SCAN + serialized BIO + V4',t=>{
    const f=fixture(t),raw=input(),key='slimefun:shared',machineId='slimefun:ELECTRIC_FURNACE';
    const commit='3d284a62778991708f69274e4830c464e4aa8589';
    const config='f6300aed9b21a53644505b860c9f4a4c5bfdd5bc42842f96671397989159bfe6';
    raw.provider_id='slimefun5';
    raw.source={commit,repository:'Slimefun5/Slimefun5'};
    raw.registryFingerprint=require('../../BIO engine/p5-identity.json').parent;
    const r=raw.items[0].recipes[0];
    Object.assign(r,{machineId,machine:'電動熔爐',machineEvidence:{seconds:4}});
    Object.assign(r.source,raw.source);
    const db={config,machines:{[machineId]:{id:machineId,enabled:true,version:commit,config,status:'STATIC_PROVEN',
        model:'AContainer@'+commit,domain:'SF_TICK',speed:1,consumption:2,intervalMC:6,intervalEvidence:'fixture'}},
        links:[{machineId,recipeId:r.recipeId,ticks:8,scope:'REGISTRATION_ONLY'}],
        research:{commit,groups:{[key]:{id:key,items:['slimefun:CAN',machineId],
            registered:{value:7,unit:'XP_LEVEL'},effective:{value:4,unit:'XP_LEVEL',evidence:'fixture'},observed:null}},
            byItem:{'slimefun:CAN':[key],[machineId]:[key]}}};
    f.write('Recipe Mapping Draft.md',mapping.replaceAll('slimefun4','slimefun5').replaceAll('Slimefun4','Slimefun5')
        .replaceAll('無/手動','電動熔爐').replaceAll('| TEST |','| ELECTRIC_FURNACE |'));
    require('../fixtures/p5-catalog.cjs')(f.write,{'slimefun:CAN':'罐頭','minecraft:iron_ingot':'鐵錠',[machineId]:'電動熔爐'},['ELECTRIC_FURNACE']);
    const registry=normalizedSource(raw), decisions=decision(registry);
    const review=renderNormalizedReview(registry,decisions,{met:db});
    assert.match(review,/7 XP_LEVEL.*4 XP_LEVEL/);
    assert.match(review,/18 J/);
    const preview=generateNormalizedBatch(f.root,raw,decisions,{met:db,stamp:'met-test'}).metPreviews[0];
    assert.doesNotMatch(preview.body,/尚缺有效速度|尚缺伺服器 SF tick 間隔/);
    const noInterval=structuredClone(db);
    delete noInterval.machines[machineId].intervalMC;
    const pending=generateNormalizedBatch(f.root,raw,decisions,{met:noInterval,stamp:'interval'}).metPreviews[0];
    assert.doesNotMatch(pending.body,/待確認清單|tick::|energy::/);
    assert.equal(pending.metEvidence[0][0].metrics.progressTicks,8);
    assert.ok(pending.metEvidence[0][0].reasons.includes('ticker'));
    assert.doesNotMatch(pending.body,/尚缺有效速度/);
    const api=require('../../BIO engine/SF5-MET/contract.cjs');
    const standard=structuredClone(noInterval);
    Object.assign(standard.machines[machineId],{provider:'Slimefun',effective:{getSpeed:1,getEnergyConsumption:2}});
    const form=renderNormalizedReview(registry,decisions,{met:standard});
    assert.match(readDraft(form).recipes[0].bioMetrics,/耗時 90 MC tick.*能量 -4 J\/s.*SF5 官方預設/);
    const [derived]=generateNormalizedBatch(f.root,raw,decisions,{met:standard,stamp:'standard'}).metPreviews;
    assert.doesNotMatch(derived.body,/待確認清單|obsf:met|UNKNOWN/);
    assert.throws(()=>api.scan(derived,registry.items[0],standard.machines,r.recipeId,reader,derived.body,standard),/MET HOLD/);
    const route=reader.parseBIO(derived.body,derived).recipes[0];
    const [row]=route.machineMetrics;
    assert.equal(row.metrics.batchJ,18);
    assert.equal(row.metrics.cycleTicks,10);
    assert.equal(row.gate,'HOLD');
    for (const mutate of [
        (v)=>delete v.source.repository,
        (v)=>v.provider='other',
        (v)=>v.metrics.debits--,
        (v)=>v.metrics.condition='conditional',
        (v)=>v.registration.ticks++,
        (v)=>v.domain='MC_TICK',
        (v)=>v.machineHash='changed',
        (_,data)=>data.links=[],
        (_,data)=>data.machines[machineId].speed=2,
        (_,data)=>data.config='other'
    ]) {
        const v=structuredClone(row), data=structuredClone(standard);
        mutate(v,data);
        assert.deepEqual(api.bioMetrics([v],data),{tick:{state:'UNKNOWN'},energy:{state:'UNKNOWN'}});
    }
    assert.equal(route.tick.qty,90);
    assert.equal(route.energy.qty,-4);
    assert.equal(derived.publication.timingBasis.basis,'CONFIG_DERIVED');
    for (const [name,change] of [
        ['D4', (machine)=>machine.settingsOrigin='ISOLATED_FIRST_START'],
        ['D5', (_,value)=>value.reasons.push('conditional')],
        ['D6', (machine)=>machine.intervalMC=10]
    ]) {
        const data=structuredClone(standard), value=structuredClone(row);
        const machine=data.machines[machineId];
        assert.deepEqual(api.bioMetrics([value],data),{tick:{qty:90},energy:{qty:-4}},name+' control');
        change(machine,value);
        value.machineHash=api.digest(JSON.stringify(machine));
        assert.deepEqual(api.bioMetrics([value],data),{tick:{state:'UNKNOWN'},energy:{state:'UNKNOWN'}},name);
    }
    assert.throws(()=>api.scan({...derived,body:derived.body.replace('qty:: 90','qty:: 80')},
        registry.items[0],standard.machines,r.recipeId,reader,derived.body,standard),/drift/);
    const scan=value=>api.scan(value,registry.items[0],db.machines,r.recipeId,reader,preview.body,db);
    assert.equal(reader.parseBIO(preview.body,preview).recipes[0].rateMode,'PER_DEBIT');
    assert.throws(()=>scan({...preview,metEvidence:[]}),/evidence drift/);
    const ticket=scan(preview);
    const bio=JSON.parse(JSON.stringify(api.candidateBIO(ticket)));
    assert.equal(bio.publication,undefined);
    const result=api.readBIO(bio,reader);
    assert.equal(result.rows[0].metrics.batchJ,18);
    assert.equal(result.rows[0].metrics.cycleMCTicks,60);
    assert.equal(result.groups[key].effective.value,4);
    assert.equal(result.machines[machineId].consumption,2);
    assert.throws(()=>scan({...preview,sourceRecipeRefs:[]}));
    assert.throws(()=>scan({...preview,metBindings:[]}));
    db.research.groups[key].effective.value=9;
    assert.throws(()=>scan(preview));
    assert.equal(api.readBIO(api.candidateBIO(ticket),reader).groups[key].effective.value,4);
});

test('MET keeps unknowns in evidence without creating missing-field work and binds prior estimates by source', t => {
    const f=fixture(t), registry=normalizedSource(input()), met={machines:{}};
    const options={met,stamp:'missing'};
    const gen=()=>generateNormalizedBatch(f.root,registry,decision(registry),options).metPreviews[0];
    const first=gen();
    assert.doesNotMatch(first.body,/obsf:met|recipe-can|preview_met/);
    assert.doesNotMatch(first.body,/待確認清單|耗時：|能量：/);
    assert.equal(first.metBindings[0].metrics.energy.state,'UNKNOWN');
    const row=reader.parseBIO(first.body,first).recipes[0].machineMetrics[0];
    assert.equal(row.gate,'HOLD');
    options.priorMet={machines:{},normalized:[{itemId:'slimefun:CAN',provider:row.provider,row}]};
    assert.deepEqual(gen().priorEvidence[0].row,row);
});

test('MET manual preview and prior comparison distinguish non-applicable speed from unknown', t => {
    const f=fixture(t), raw=input(), id='slimefun:GRIND_STONE';
    raw.items[0].recipes[0].machineId=id;
    const registry=normalizedSource(raw), met={machines:{[id]:{
        version:'3d284a62778991708f69274e4830c464e4aa8589',
        config:'f6300aed9b21a53644505b860c9f4a4c5bfdd5bc42842f96671397989159bfe6',
        model:'INTERACTION',enabled:true,energy:'NOT_APPLICABLE',delay:0,evidence:'fixture'
    }}};
    const batch=generateNormalizedBatch(f.root,registry,decision(registry),{met});
    const [preview]=batch.metPreviews;
    assert.doesNotMatch(preview.body,/待確認清單|tick::|energy::|state::|obsf:met/);
    assert.equal(preview.metEvidence[0][0].metrics.delayMCTicks,0);
    assert.equal(preview.metEvidence[0][0].metrics.energy,'NOT_APPLICABLE');
    const review=isolatedFieldScan(f,batch);
    const hidden=review.scan();
    assert.deepEqual(hidden.metFieldReview[0].fields,[]);
    assert.equal(hidden.metFieldReview[0].unresolved,0);
    assert.deepEqual(hidden.diagnostics.map(issue=>issue.code),['MET_HOLD']);
    const edited=insertRouteMetrics(preview.body.split('## 待確認清單')[0],20,-4);
    const approved=review.confirm(review.scan(edited));
    assert.deepEqual(approved.metFieldReview[0].fields.map(field=>[field.source,field.effective.qty,field.origin]),
        [[{qty:0},20,'HH_MANUAL'],[{state:'NOT_APPLICABLE'},-4,'HH_MANUAL']]);
    assert.equal(approved.status,'BLOCKED');
    assert.deepEqual(review.scan(preview.body).metFieldReview,hidden.metFieldReview);
    assert.match(renderNormalizedReview(registry,{},{met,priorMet:{normalized:[]}}),/加工與解鎖差異 .*電力不適用.*速度 不適用/);
});

test('V5.5 generated Preview, device capacity, form and detached evidence stay bound', t=>{
    const f=fixture(t),raw=input(),id='slimefun:CAN';
    const registry=normalizedSource(raw), decisions=decision(registry);
    const met={machines:{[id]:{provider:'Slimefun',enabled:true,status:'STATIC_PROVEN',
        version:'3d284a62778991708f69274e4830c464e4aa8589',
        config:'f6300aed9b21a53644505b860c9f4a4c5bfdd5bc42842f96671397989159bfe6',
        capacity:16000000,effective:{getCapacity:16000000}}}};
    const draft=readDraft(renderNormalizedReview(registry,decisions,{met}));
    assert.match(draft.recipes[0].bioMetrics,/耗時 UNKNOWN.*能量 UNKNOWN.*16000000 J/);
    const result=generateNormalizedBatch(f.root,raw,decisions,{met});
    const [preview]=result.metPreviews;
    assert.ok(result.metManifest.metEvidence.length);
    assert.doesNotMatch(preview.body,/obsf:met|state::|UNKNOWN/);
    assert.doesNotMatch(preview.body,/obsf:met %/);
    const parse=(p)=>reader.parseBIO(p.body,p);
    const parsed=parse(preview);
    assert.deepEqual(parsed.diagnostics,[]);
    assert.equal(parsed.capacity.qty,16000000);
    assert.equal(parsed.recipes[0].tick,undefined);
    assert.equal(parsed.recipes[0].energy,undefined);
    assert.equal(parsed.recipes[0].rateMode,'UNKNOWN');
    const api=require('../../BIO engine/SF5-MET/contract.cjs');
    const changed=parse({...preview,body:preview.body.replace('16000000','0')});
    assert.throws(()=>api.checkBioMetrics(changed,met,id),/drift/);
    for(const metEvidence of [undefined,[],[[{...preview.metEvidence[0][0],gate:'READY'}]]])
        assert.ok(parse({...preview,metEvidence}).diagnostics.some(d=>d.code==='MET_INVALID'));
});

test('Clean MET manual fields use the SCAN checklist while evidence stays isolated', t=>{
    const f=fixture(t), registry=normalizedSource(input());
    const result=generateNormalizedBatch(f.root,registry,decision(registry),{met:{machines:{}},stamp:'clean'});
    const [preview]=result.metPreviews;
    const scan=()=>scanPublication(f.root,result.manifest);
    f.write(result.manifest,JSON.stringify(result.metManifest));
    f.write(preview.path,preview.body);
    assert.deepEqual(scan().diagnostics.map(d=>d.code),['MET_HOLD']);
    const change=preview.body.split('## 待確認清單')[0].replace('# 合成/取得','- [capacity:: 儲能] (qty:: 1.6E7)\n# 合成/取得')
        .replace(/^\s*- \[output::/m,'\n\t- [tick:: 耗時] (qty:: 60)\n\t- [energy:: 能量] (qty:: -100)\n\t- [output::');
    f.write(preview.path,change);
    const first=scan();
    assert.deepEqual(first.diagnostics.map(d=>d.code),['MET_HOLD','METRIC_EDIT_REVIEW']);
    assert.equal(first.diagnostics[1].changes.length,3);
    assert.match(first.diagnostics[1].changes[1].stage,/配方 1.*手動.*鐵錠.*耗時/);
    assert.match(first.diagnostics[1].message,/MET HOLD/);
    const report=fs.readFileSync(path.join(f.root,first.materialReport),'utf8');
    f.write(first.materialReport,report.replace('[ ] [METRIC_EDIT_REVIEW]','[x] [METRIC_EDIT_REVIEW]'));
    const approved=scan();
    assert.equal(approved.approvedIssues[0].origin,'HH_MANUAL');
    assert.equal(approved.status,'BLOCKED');
    assert.equal(approved.diagnostics[0].approvalKey,undefined);
    f.write(result.manifest+'.review.json',JSON.stringify({...approved,status:'READY'}));
    assert.throws(()=>publishBIOBatch(f.root,result.manifest,{central:true,write:true}),/MET HOLD/);
    f.write(preview.path,change.replace('-100','+2e2'));
    assert.equal(scan().approvedIssues.length,0);
    f.write(preview.path,change.replace('-100','1e999'));
    assert.ok(scan().diagnostics.some(d=>d.code==='MET_INVALID'));
    f.write(preview.path,change);
    result.metManifest.metEvidence[0][0][0].gate='READY';
    f.write(result.manifest,JSON.stringify(result.metManifest));
    assert.ok(scan().diagnostics.some(d=>d.code==='MET_INVALID'));
});

test('plain manifest cannot clear MET origin, plain edits remain reviewable and clean', t=>{
    const f=fixture(t), registry=normalizedSource(input()), decisions=decision(registry);
    const isolated=generateNormalizedBatch(f.root,registry,decisions,{met:{machines:{}},stamp:'paired'});
    const result=generateNormalizedBatch(f.root,registry,decisions,{write:true,stamp:'paired'});
    const file=result.previews[0], scan=()=>scanPublication(f.root,result.manifest);
    const plain=fs.readFileSync(path.join(f.root,file),'utf8').replace(/^#未人工檢查\r?\n/m,'');
    const body=isolated.metPreviews[0].body.replace(/^#未人工檢查\r?\n/m,'').split('## 待確認清單')[0];
    f.write(file,body);
    assert.match(scan().diagnostics[0].message,/MET HOLD/);
    assert.throws(()=>publishBIOBatch(f.root,result.manifest,{central:true,write:true}),/MET HOLD/);
    f.write(file,plain.replace(/^\s*- \[output::/m,'\n\t- [tick:: 耗時] (qty:: 0)\n\t- [energy:: 能量] (qty:: -1e2)\n\t- [output::')
        .replace('# 合成/取得','- [capacity:: 儲能] [state:: UNKNOWN]\n# 合成/取得'));
    const invalid=scan();
    assert.equal(invalid.status,'BLOCKED');
    assert.deepEqual(invalid.diagnostics.filter(i=>i.code==='MET_UNRESOLVED').map(i=>i.reason),['UNKNOWN','ZERO']);
    f.write(invalid.materialReport,fs.readFileSync(path.join(f.root,invalid.materialReport),'utf8')
        .replace('[ ] [METRIC_EDIT_REVIEW]','[x] [METRIC_EDIT_REVIEW]'));
    assert.equal(scan().status,'BLOCKED');
    assert.throws(()=>publishBIOBatch(f.root,result.manifest,{central:true,write:true}),/scan-publication/);
    f.write(file,plain.replace(/^\s*- \[output::/m,'\n\t- [energy:: 能量] (qty:: -1e2)\n\t- [output::'));
    const review=scan();
    assert.equal(review.status,'REVIEW',JSON.stringify(review.diagnostics));
    assert.doesNotMatch(review.diagnostics[0].message,/MET HOLD/);
    f.write(review.materialReport,fs.readFileSync(path.join(f.root,review.materialReport),'utf8')
        .replace('[ ] [METRIC_EDIT_REVIEW]','[x] [METRIC_EDIT_REVIEW]'));
    assert.equal(scan().status,'READY');
    const published=publishBIOBatch(f.root,result.manifest,{central:true,write:true});
    assert.equal(JSON.parse(fs.readFileSync(path.join(f.root,published.receipt))).files[0].metricEdit.origin,'HH_MANUAL');
    const formal=fs.readFileSync(path.join(f.root,'SF-Test/罐頭.md'),'utf8');
    assert.match(formal,/energy:: 能量\] \(qty:: -100\)/);
    assert.doesNotMatch(formal,/tick::|capacity::|UNKNOWN|待確認清單/);
});

test('V-02 independent evidence digest mismatch',t=>{
    const f=fixture(t), registry=normalizedSource(input());
    const batch=generateNormalizedBatch(f.root,registry,decision(registry),{met:{machines:{}},stamp:'digest'});
    const [preview]=batch.metPreviews;
    f.write(preview.path,preview.body);
    batch.metManifest.metReview[0].publication.metEvidenceSHA256='0'.repeat(64);
    f.write(batch.manifest,JSON.stringify(batch.metManifest));
    const review=scanPublication(f.root,batch.manifest);
    assert.deepEqual(review.diagnostics.map(i=>i.code),['MET_HOLD','MET_INVALID']);
    assert.ok(review.diagnostics.every(i=>!i.approvalKey));
});

test('HH enhanced autocrafter Decision and Preview preserve conditional evidence through SCAN and V-02',t=>{
    const f=fixture(t);
    const {db,cases}=require('./autocraft-fixture.json');
    const {id,recipe}=cases.find(c=>c.id==='slimefun:ELECTRIC_FURNACE');
    const machine=recipe.machineId;
    f.write('Recipe Mapping Draft.md',mapping.replaceAll('slimefun4','slimefun5').replaceAll('Slimefun4','Slimefun5')
        .replaceAll('無/手動',recipe.machineName).replaceAll('| TEST |','| ENHANCED_AUTO_CRAFTER |'));
    require('../fixtures/p5-catalog.cjs')(f.write,{[id]:'電動熔爐',[machine]:recipe.machineName,
        ...Object.fromEntries(recipe.ingredients.map(i=>[i.id,i.name||'熔爐']))},['ENHANCED_AUTO_CRAFTER']);
    const raw={...input(),provider_id:'slimefun5',source:{commit:recipe.source.commit,repository:recipe.source.repository},
        registryFingerprint:require('../../BIO engine/p5-identity.json').parent,
        items:[{id,name:'電動熔爐',recipes:[structuredClone(recipe)]}]};
    const registry=normalizedSource(raw);
    const decisions={[id]:{fingerprint:registry.fingerprint,name:'電動熔爐',folder:'SF-Test',recipeId:recipe.recipeId,reviewed:true}};
    const form=renderNormalizedReview(registry,decisions,{met:db});
    assert.match(readDraft(form).recipes[0].bioMetrics,/耗時 10 MC tick.*能量 -32 J\/s.*滿載連續生產/);
    const result=generateNormalizedBatch(f.root,registry,decisions,{met:db,stamp:'auto-210'});
    const [preview]=result.metPreviews;
    assert.doesNotMatch(preview.body,/待確認清單|obsf:met|UNKNOWN/);
    const route=reader.parseBIO(preview.body,preview).recipes[0];
    assert.deepEqual([route.tick.qty,route.energy.qty,route.rateMode,route.machineMetrics[0].metrics.batchJ],[10,-32,'CONDITIONAL',16]);
    f.write(result.manifest,JSON.stringify(result.metManifest));
    f.write(preview.path,preview.body);
    const scan=()=>scanPublication(f.root,result.manifest);
    const initial=scan();
    assert.deepEqual(initial.diagnostics.map(d=>d.code),['MET_HOLD']);
    assert.deepEqual(initial.metFieldReview[0].fields.map(field=>[field.key,field.effective.qty,field.origin]),
        [['tick',10,'SOURCE'],['energy',-32,'SOURCE']]);
    f.write(preview.path,preview.body.replace('qty:: -32','qty:: -16'));
    const changed=scan();
    assert.deepEqual(changed.diagnostics.map(d=>d.code),['MET_HOLD','METRIC_EDIT_REVIEW']);
    const report=fs.readFileSync(path.join(f.root,changed.materialReport),'utf8');
    f.write(changed.materialReport,report.replace('[ ] [METRIC_EDIT_REVIEW]','[x] [METRIC_EDIT_REVIEW]'));
    const accepted=scan();
    assert.deepEqual(accepted.diagnostics.map(d=>d.code),['MET_HOLD']);
    const [tick,energy]=accepted.metFieldReview[0].fields;
    assert.equal(tick.origin,'SOURCE');
    assert.equal(energy.origin,'HH_MANUAL');
    assert.deepEqual(energy.recipeIds,[recipe.recipeId]);
    assert.equal(energy.machineId,machine);
    assert.equal(energy.source.qty,-32);
    assert.equal(energy.effective.qty,-16);
    assert.equal(energy.approvalKey,accepted.approvedIssues[0].approvalKey);
    assert.equal(result.metManifest.metEvidence[0][0][0].metrics.batchJ,16);
    assert.throws(()=>publishBIOBatch(f.root,result.manifest,{central:true,write:true}),/MET HOLD/);
    f.write(preview.path,preview.body.replace('qty:: -32','qty:: -30'));
    assert.equal(scan().metFieldReview[0].fields[1].reason,'REVIEW_REQUIRED');
    const deleted=preview.body.replace(/^.*\[energy::.*/m,'');
    const review=isolatedFieldScan(f,result);
    const deletion=review.scan(deleted);
    assert.equal(deletion.metFieldReview[0].fields[1].reason,'REVIEW_REQUIRED');
    const removed=review.confirm(deletion);
    assert.equal(removed.metFieldReview[0].fields[1].origin,'HH_MANUAL');
    assert.equal(removed.metFieldReview[0].unresolved,0);
    assert.equal(removed.metFieldReview[0].fields[1].effective,null);
    assert.deepEqual(review.scan(preview.body).metFieldReview,initial.metFieldReview);
});

function isolatedFieldScan(f,batch) {
    const [preview]=batch.metPreviews;
    const read=file=>fs.readFileSync(path.join(f.root,file),'utf8');
    f.write(batch.manifest,JSON.stringify(batch.metManifest));
    f.write(preview.path,preview.body);
    function scan(body) {
        if (body !== undefined) f.write(preview.path,body);
        const result=scanPublication(f.root,batch.manifest);
        assert.equal(result.status,'BLOCKED');
        assert.deepEqual(result.counts,{READY:0,REVIEW:0,BLOCKED:1});
        assert.equal(result.diagnostics[0].code,'MET_HOLD');
        assert.equal(result.diagnostics[0].approvalKey,undefined);
        return result;
    }
    function confirm(result) {
        const report=read(result.materialReport);
        assert.match(report,/\[ \] \[METRIC_EDIT_REVIEW\]/);
        f.write(result.materialReport,report.replace('[ ] [METRIC_EDIT_REVIEW]','[x] [METRIC_EDIT_REVIEW]'));
        const next=scan();
        assert.deepEqual(next.approvedIssues.map(issue=>issue.code),['METRIC_EDIT_REVIEW']);
        return next;
    }
    return {scan,confirm,read};
}

function insertRouteMetrics(body,tick,energy) {
    const lines=[['tick',tick],['energy',energy]].filter(([,value])=>value!==undefined)
        .map(([key,value])=>reader.formatBioMetric(key,typeof value==='number'?{qty:value}:{state:value}));
    return body.replace(/^([ \t]*- \[output::)/m,lines.join('\n')+'\n$1');
}

test('MET optional omissions stay silent while explicit abnormal values survive confirmation of adjacent fields',t=>{
    const f=fixture(t), registry=normalizedSource(input());
    const batch=generateNormalizedBatch(f.root,registry,decision(registry),{met:{machines:{}},stamp:'states'});
    const {scan,confirm,read}=isolatedFieldScan(f,batch);
    const body=batch.metPreviews[0].body.split('## 待確認清單')[0];
    assert.deepEqual(scan(body).metFieldReview[0].fields,[]);
    const timeOnly=confirm(scan(insertRouteMetrics(body,12)));
    assert.deepEqual(timeOnly.metFieldReview[0].fields.map(f=>f.key),['tick']);
    assert.equal(timeOnly.metFieldReview[0].unresolved,0);
    for (const [value,reason] of [[0,'ZERO'],['UNKNOWN','UNKNOWN'],['NOT_APPLICABLE','NOT_APPLICABLE']]) {
        const edited=insertRouteMetrics(body,12,value);
        const approved=confirm(scan(edited));
        const [tick,energy]=approved.metFieldReview[0].fields;
        assert.equal(tick.effective.qty,12);
        assert.equal(energy.reason,reason);
        assert.equal(energy.approvalKey,undefined);
        assert.deepEqual(approved.diagnostics.map(i=>i.code),['MET_HOLD','MET_UNRESOLVED']);
        assert.equal(energy.effective,null);
        assert.equal(approved.metFieldReview[0].unresolved,1);
        assert.equal(read(batch.previews[0]),edited);
        assert.match(read(approved.materialReport),/未解決 1 欄/);
        assert.deepEqual(JSON.parse(read(approved.report)).metFieldReview,approved.metFieldReview);
    }
    const added=insertRouteMetrics(body,12,5).replace('# 合成/取得','- [capacity:: 儲能] (qty:: 100)\n# 合成/取得');
    const extra=confirm(scan(added)).metFieldReview[0].fields;
    assert.equal(extra[0].source,null);
    assert.equal(extra[0].origin,'HH_MANUAL');
    assert.equal(extra[0].effective.qty,100);
    assert.equal(extra[2].effective.qty,5);
    assert.equal(fs.existsSync(path.join(f.root,'SF-Test/罐頭.md')),false);
});

test('MET device capacity is page scoped, removal requires confirmation and invalid values block',t=>{
    const f=fixture(t), registry=normalizedSource(input()), id='slimefun:CAN';
    const device={id,provider:'Slimefun',enabled:true,status:'STATIC_PROVEN',
        version:'3d284a62778991708f69274e4830c464e4aa8589',
        config:'f6300aed9b21a53644505b860c9f4a4c5bfdd5bc42842f96671397989159bfe6',
        capacity:64,effective:{getCapacity:64}};
    const batch=generateNormalizedBatch(f.root,registry,decision(registry),{met:{machines:{[id]:device}},stamp:'device'});
    const {scan,confirm}=isolatedFieldScan(f,batch);
    const body=batch.metPreviews[0].body, line=reader.formatBioMetric('capacity',{qty:64});
    const original=scan();
    assert.equal(original.metFieldReview[0].fields[0].deviceId,id);
    assert.equal(original.metFieldReview[0].fields[0].effective.qty,64);
    const changed=confirm(scan(body.replace(line,line.replace('64','1.6e7'))));
    assert.equal(changed.metFieldReview[0].fields[0].effective.qty,16000000);
    assert.equal(changed.metFieldReview[0].fields[0].source.qty,64);
    assert.equal(changed.metFieldReview[0].unresolved,0);
    const deleted=scan(body.replace(line,''));
    assert.equal(deleted.metFieldReview[0].fields[0].reason,'REVIEW_REQUIRED');
    assert.equal(confirm(deleted).metFieldReview[0].fields[0].effective,null);
    const zero=scan(body.replace(line,line.replace('64','0')));
    assert.equal(zero.metFieldReview[0].fields[0].reason,'ZERO');
    assert.equal(zero.metFieldReview[0].fields[0].effective,null);
    assert.deepEqual(zero.diagnostics.map(i=>i.code),['MET_HOLD','MET_UNRESOLVED']);
    for (const bad of [body.replace(line,line+'\n'+line),body.replace(line,line.replace('64','-1')),
        body.replace(line,'').replace('# 合成/取得','# 合成/取得\n'+line),
        body.replace(line,'').replace(/\[output::/,'[capacity:: 儲能] (qty:: 64)\n\t- [output::')]) {
        assert.deepEqual(scan(bad).diagnostics.map(issue=>issue.code),['MET_HOLD','MET_INVALID']);
    }
    assert.deepEqual(scan(body).metFieldReview,original.metFieldReview);
    const uncertain=generateNormalizedBatch(f.root,registry,decision(registry),{
        met:{machines:{[id]:{...device,status:'UNKNOWN'}}},stamp:'unknown-capacity'});
    const deviceReview=isolatedFieldScan(f,uncertain);
    assert.deepEqual(deviceReview.scan().metFieldReview[0].fields,[]);
    const added=uncertain.metPreviews[0].body.replace('# 合成/取得',line+'\n# 合成/取得');
    const field=deviceReview.confirm(deviceReview.scan(added)).metFieldReview[0].fields[0];
    assert.deepEqual([field.source.state,field.effective.qty,field.origin],['UNKNOWN',64,'HH_MANUAL']);
});

test('MET two routes retain independent fields when evidence is in reverse order',t=>{
    const f=fixture(t),raw=input();
    const other=structuredClone(raw.items[0].recipes[0]);
    other.recipeId='recipe-other';
    other.ingredients[0].qty=2;
    raw.items[0].recipes.push(other);
    const registry=normalizedSource(raw);
    const batch=generateNormalizedBatch(f.root,registry,decision(registry),{met:{machines:{}},stamp:'two-routes'});
    const {scan,confirm,read}=isolatedFieldScan(f,batch);
    const body=batch.metPreviews[0].body;
    const {metBindings}=batch.metManifest.metReview[0];
    assert.deepEqual(metBindings.map(row=>row.index),[1,0]);
    const edited=insertRouteMetrics(body,10,-32);
    const result=confirm(scan(edited));
    const fields=result.metFieldReview[0].fields;
    assert.deepEqual(fields.map(field=>field.recipeIds),[metBindings[1].ids,metBindings[1].ids]);
    assert.deepEqual(fields.map(field=>field.effective),[{qty:10},{qty:-32}]);
    assert.equal(result.metFieldReview[0].unresolved,0);
    assert.doesNotMatch(read(result.materialReport),/配方 2.*未知/);
    const both=edited.replace(/(\[item::.*\(qty:: 2\))/, '$1\n\t- [energy:: 能量] (qty:: 2)');
    const second=confirm(scan(both));
    assert.deepEqual(second.metFieldReview[0].fields[2].recipeIds,metBindings[0].ids);
    assert.match(read(second.materialReport),/配方 2.*手動.*鐵錠 × 2.*能量.*2 J\/s/);
    const moved=edited.replace('# 合成/取得','# 合成/取得\n### 外部取得\n- 採集：插入另一條來源。');
    assert.equal(scan(moved).diagnostics[1].code,'MET_INVALID');
    const foreign=edited.replace('two-routes-隔離審查.json','another-隔離審查.json');
    assert.equal(scan(foreign).diagnostics[1].code,'MET_INVALID');
});

test('MET formal-update keeps retained routes separate and rejects stale, hidden or foreign approvals',t=>{
    const f=fixture(t),registry=normalizedSource(input()),target='SF-Test/罐頭.md';
    const original='---\ntype: sf-item\nid: CAN\n---\n# 合成/取得\n### 外部取得\n<!-- preferred -->\n- 採集：舊來源。\n# 用途\n手工筆記\n';
    f.write(target,original);
    const batch=generateNormalizedBatch(f.root,registry,{},{
        met:{machines:{}},stamp:'fields-update',fromFormal:true,targets:['slimefun:CAN']});
    assert.equal(batch.metManifest.reviewDecisions[target].mode,'formal-update');
    const {scan,confirm,read}=isolatedFieldScan(f,batch);
    const edited=insertRouteMetrics(batch.metPreviews[0].body,10,-32);
    const pending=scan(edited);
    const key=pending.diagnostics.find(issue=>issue.code==='METRIC_EDIT_REVIEW').approvalKey;
    assert.deepEqual(pending.metFieldReview[0].fields.map(field=>[field.index,field.reason]),
        [[1,'REVIEW_REQUIRED'],[1,'REVIEW_REQUIRED']]);
    for (const marker of ['<!-- obsf:approved-missing-content '+key+' -->',
        '- [x] [RAW_ID_REVIEW] other <!-- obsf:accept-raw-id '+key+' -->']) {
        f.write(pending.materialReport,marker+'\n');
        assert.equal(scan().approvedIssues.length,0);
        assert.equal(scan().approvedIssues.length,0);
    }
    const approved=confirm(pending);
    assert.equal(approved.metFieldReview[0].unresolved,0);
    assert.deepEqual(approved.metFieldReview[0].fields.map(field=>field.effective.qty),[10,-32]);
    f.write(approved.report,JSON.stringify({...approved,status:'READY'}));
    assert.throws(()=>publishBIOBatch(f.root,batch.manifest,{central:true,write:true}),/MET HOLD/);
    assert.equal(scan(edited.replace('-32','-30')).approvedIssues.length,0);
    assert.equal(scan(edited.replace('id: CAN','id: OTHER')).diagnostics[1].code,'MET_INVALID');
    assert.equal(read(target),original);
    assert.equal(read(batch.manifest),JSON.stringify(batch.metManifest));
});

test('MET malformed source bindings cannot silently become field overrides and older snapshots stay on hold',t=>{
    const f=fixture(t), registry=normalizedSource(input());
    const batch=generateNormalizedBatch(f.root,registry,decision(registry),{met:{machines:{}},stamp:'source-bindings'});
    const {scan}=isolatedFieldScan(f,batch);
    for (const change of [
        (doc,record)=>record.metBindings[0].metrics.energy={qty:-4},
        (doc,record)=>record.metBindings[0].index=5,
        (doc,record)=>record.publication.itemId='slimefun:FOREIGN',
        (doc,record)=>record.device={id:'slimefun:OTHER',capacity:64},
        (doc,record)=>doc.metricValues={[record.target]:{fields:[]}},
        (doc,record)=>delete record.publication.metricSourceSHA256
    ]) {
        const doc=structuredClone(batch.metManifest);
        change(doc,doc.metReview[0]);
        f.write(batch.manifest,JSON.stringify(doc));
        const result=scan();
        assert.deepEqual(result.diagnostics.map(issue=>issue.code),['MET_HOLD','MET_INVALID']);
        assert.deepEqual(result.metFieldReview,[]);
    }
    const legacy=structuredClone(batch.metManifest),record=legacy.metReview[0];
    delete record.publication.metricSourceSHA256;
    delete record.metBindings[0].index;
    delete record.metBindings[0].metrics;
    f.write(batch.manifest,JSON.stringify(legacy));
    const missingSource=scan();
    assert.equal(missingSource.metFieldReview[0].reason,'NO_SOURCE_SNAPSHOT');
    assert.deepEqual(missingSource.diagnostics.map(i=>i.code),['MET_HOLD','NO_SOURCE_SNAPSHOT']);
    assert.equal(missingSource.diagnostics[1].approvalKey,undefined);
    const legacyEdit=scan(insertRouteMetrics(batch.metPreviews[0].body,15));
    assert.deepEqual(legacyEdit.diagnostics.map(i=>i.code),['MET_HOLD','NO_SOURCE_SNAPSHOT']);
    assert.deepEqual(legacyEdit.approvedIssues,[]);
});

test('V5.5 SCAN refuses duplicate owners, duplicate identity keys and missing previews without reusing confirmations', t=>{
    const f=fixture(t),registry=normalizedSource(input());
    const batch=generateNormalizedBatch(f.root,registry,decision(registry),{met:{machines:{}},stamp:'duplicate'});
    const {scan,confirm,read}=isolatedFieldScan(f,batch);
    const text=insertRouteMetrics(batch.metPreviews[0].body,10,-32);
    const approved=confirm(scan(text));
    const report=read(approved.materialReport);
    const duplicate=structuredClone(batch.metManifest);
    duplicate.metReview.push(structuredClone(duplicate.metReview[0]));
    duplicate.metEvidence.push(structuredClone(duplicate.metEvidence[0]));
    f.write(batch.manifest,JSON.stringify(duplicate));
    const result=scanPublication(f.root,batch.manifest);
    assert.equal(result.status,'BLOCKED');
    assert.equal(result.counts.BLOCKED,2);
    assert.deepEqual(result.diagnostics.map(d=>d.code),['MET_HOLD','MET_INVALID','MET_INVALID']);
    assert.equal(result.diagnostics[0].affectedPaths.length,2);
    assert.deepEqual(result.approvedIssues,[]);
    assert.deepEqual(result.metFieldReview,[]);
    for(const [a,b] of [
        [{},{path:'other.md'}],
        [{},{target:'other.md'}],
        [{},{path:'other.md',target:duplicate.metReview[0].target.toLowerCase()}],
        [{path:'Café.md'},{path:'Cafe\u0301.md',target:'other.md'}]
    ]) {
        const pair=structuredClone(duplicate);
        Object.assign(pair.metReview[0],a);
        Object.assign(pair.metReview[1],b);
        f.write(batch.manifest,JSON.stringify(pair));
        const rejected=scanPublication(f.root,batch.manifest);
        assert.equal(rejected.status,'BLOCKED');
        assert.equal(rejected.diagnostics.filter(d=>d.code==='MET_INVALID'&&/多次/.test(d.message)).length,2);
        assert.deepEqual(rejected.metFieldReview,[]);
        assert.deepEqual(rejected.approvedIssues,[]);
    }
    f.write(batch.manifest,JSON.stringify(batch.metManifest));
    for (const invalid of [text.replace('id: "CAN"','id: "FOREIGN"\nid: "CAN"'),
        text.replace('id: "CAN"','id: "CAN"\nminecraft_id: minecraft:other')]) {
        assert.notEqual(invalid,text);
        f.write(approved.materialReport,report);
        const rejected=scan(invalid);
        assert.deepEqual(rejected.diagnostics.map(d=>d.code),['MET_HOLD','MET_INVALID']);
        assert.deepEqual(rejected.approvedIssues,[]);
    }
    fs.unlinkSync(path.join(f.root,batch.previews[0]));
    const missing=scan();
    assert.deepEqual(missing.diagnostics.map(d=>d.code),['MET_HOLD','MET_INVALID']);
    assert.deepEqual(missing.metFieldReview,[]);
    const restored=scan(text);
    assert.equal(restored.metFieldReview[0].unresolved,2);
    assert.equal(confirm(restored).metFieldReview[0].unresolved,0);
    assert.throws(()=>publishBIOBatch(f.root,batch.manifest,{central:true,write:true}),/MET HOLD/);
});

test('V5.5 MET issue limit retains truthful blocked totals, partial fields and split guidance',t=>{
    const f=fixture(t),registry=normalizedSource(input());
    const batch=generateNormalizedBatch(f.root,registry,decision(registry),{met:{machines:{}},stamp:'limited'});
    const {read}=isolatedFieldScan(f,batch);
    const doc=batch.metManifest;
    doc.metReview.push({...doc.metReview[0],target:'other.md',path:'other.preview.md'});
    doc.metEvidence.push(doc.metEvidence[0]);
    f.write(batch.manifest,JSON.stringify(doc));
    const limited=scanPublication(f.root,batch.manifest,{issueLimit:2});
    assert.equal(limited.status,'BLOCKED');
    assert.equal(limited.issueLimitReached,2);
    assert.equal(limited.candidateCount,2);
    assert.equal(limited.counts.BLOCKED,2);
    assert.deepEqual(limited.diagnostics.map(i=>i.code),['MET_HOLD','MET_INVALID']);
    assert.equal(limited.metFieldReview.length,1);
    assert.equal(limited.metFieldReview[0].unresolved,0);
    assert.match(read(limited.materialReport),/僅.*部分.*分批/);
    assert.doesNotMatch(read(limited.materialReport),/完成整批驗證後才能發布/);
    assert.deepEqual(limited.approvedIssues,[]);
});

test('V55 MET_INVALID checkbox is progress only and exits after repair',t=>{
    const f=fixture(t),registry=normalizedSource(input());
    const batch=generateNormalizedBatch(f.root,registry,decision(registry),{met:{machines:{}},stamp:'progress'});
    const {scan,read}=isolatedFieldScan(f,batch);
    const body=batch.metPreviews[0].body;
    for(const row of ['\t- [energy:: 能量] (qty:: 1e999)','\t- [energy:: 能量] (qty:: 2e999)',
        '\t- energy:: -32','- [energy:: 能量] (qty:: -32)']){
        const result=scan(body.replace(/^([ \t]*- \[output::)/m,row+'\n$1'));
        const file=result.materialReport;
        assert.match(read(file),/^- \[ \] \[MET_INVALID\].*obsf:tag-progress /m);
        assert.doesNotMatch(read(file),/obsf:accept-|^- \[[ x]\] \[MET_HOLD\]/m);
        f.write(file,read(file).replace('[ ] [MET_INVALID]','[x] [MET_INVALID]'));
        const checked=scan();
        assert.deepEqual(checked.diagnostics.map(i=>i.code),['MET_HOLD','MET_INVALID']);
        assert.equal(checked.diagnostics[1].approvalKey,undefined);
        assert.deepEqual(checked.approvedIssues,[]);
        assert.deepEqual(checked.metFieldReview,[]);
        assert.match(read(file),/^- \[x\] \[MET_INVALID\]/m);
    }
    const fixed=scan(body);
    assert.deepEqual(fixed.diagnostics.map(i=>i.code),['MET_HOLD']);
    assert.doesNotMatch(read(fixed.materialReport),/MET_INVALID|obsf:tag-progress/);
});

test('UAT-R1 C1 distinguishes the schema states from illegal tokens, overflow and zero',t=>{
    const f=fixture(t),registry=normalizedSource(input());
    const batch=generateNormalizedBatch(f.root,registry,decision(registry),{met:{machines:{}},stamp:'c1'});
    const {scan,read}=isolatedFieldScan(f,batch);
    const body=batch.metPreviews[0].body;
    const energy=value=>body.replace(/^([ \t]*- \[output::)/m,'\t- [energy:: 能量] '+value+'\n$1');
    for(const value of ['UNKNOWN','NOT_APPLICABLE']){
        const result=scan(energy('[state:: '+value+']'));
        assert.deepEqual(result.diagnostics.map(d=>d.code),['MET_HOLD','MET_UNRESOLVED']);
        assert.equal(result.metFieldReview[0].fields[0].reason,value);
        assert.match(read(result.materialReport),new RegExp(value));
        assert.doesNotMatch(read(result.materialReport),/obsf:accept-preview/);
    }
    for(const bad of ['(qty:: UNKNOWN)','(qty:: NOT_APPLICABLE)','(qty:: 1e999)','(state:: UNKNOWN)','[state:: unknown]']){
        const invalid=scan(energy(bad));
        assert.deepEqual(invalid.diagnostics.map(d=>d.code),['MET_HOLD','MET_INVALID']);
        assert.match(read(invalid.materialReport),/正文第 .*行.*state:: UNKNOWN/);
        assert.doesNotMatch(read(invalid.materialReport),/obsf:accept-preview/);
    }
    const bare=scan(energy('(qty:: -32)').replace('[energy:: 能量] (qty:: -32)','energy:: -32'));
    assert.deepEqual(bare.diagnostics.map(i=>i.code),['MET_HOLD','MET_INVALID']);
    assert.match(read(bare.materialReport),/欄位或狀態語法不符/);
    const zero=scan(energy('(qty:: 0)'));
    assert.deepEqual(zero.diagnostics.map(i=>i.code),['MET_HOLD','MET_UNRESOLVED']);
    assert.match(read(zero.materialReport),/零值/);
    assert.equal(zero.diagnostics[1].approvalKey,undefined);
    f.write(zero.materialReport,read(zero.materialReport).replace('- [MET_UNRESOLVED]','- [x] [MET_UNRESOLVED]'));
    assert.equal(scan().diagnostics[1].code,'MET_UNRESOLVED');
    assert.deepEqual(scan(body).diagnostics.map(i=>i.code),['MET_HOLD']);
});

test('UAT-R1 Preview Templater to SCAN confirms one route, invalidates edits and never changes the source',async t=>{
    const f=fixture(t),raw=input(),{run}=require('../fixtures/preview-met-editor.cjs');
    const copy=structuredClone(raw.items[0].recipes[0]);
    copy.recipeId='second';
    copy.ingredients[0].qty=9;
    raw.items[0].recipes.push(copy);
    const registry=normalizedSource(raw);
    const batch=generateNormalizedBatch(f.root,registry,decision(registry),{met:{machines:{}},stamp:'templater'});
    const {scan,read,confirm}=isolatedFieldScan(f,batch);
    const manifest=read(batch.manifest),file=batch.previews[0];
    const first=await run({file,text:read(file),answers:['energy',1,'-4',true]});
    assert.equal(first.writes,1,first.notices.join());
    const accepted=confirm(scan(first.text));
    assert.equal(accepted.metFieldReview[0].fields.length,1);
    const [field]=accepted.metFieldReview[0].fields;
    assert.deepEqual([field.recipeIds,field.source,field.origin,field.effective.qty],[['second'],{state:'UNKNOWN'},'HH_MANUAL',-4]);
    const changed=await run({file,text:read(file),answers:['energy',1,'-8',true]});
    assert.equal(changed.writes,1);
    const pending=scan(changed.text);
    assert.equal(pending.approvedIssues.length,0);
    assert.equal(pending.metFieldReview[0].fields[0].effective,null);
    assert.equal(confirm(pending).metFieldReview[0].fields[0].effective.qty,-8);
    assert.equal(read(batch.manifest),manifest);
    assert.equal(fs.existsSync(path.join(f.root,'SF-Test/罐頭.md')),false);
});

test('UAT-R1 C2 missing source creates no work, manual capacity remains separate from recipe values',t=>{
    const f=fixture(t),registry=normalizedSource(input());
    const batch=generateNormalizedBatch(f.root,registry,decision(registry),{met:{machines:{}},stamp:'c2'});
    const {scan,read,confirm}=isolatedFieldScan(f,batch);
    const body=batch.metPreviews[0].body, initial=scan();
    assert.doesNotMatch(body,/待確認清單|耗時：|能量：/);
    assert.deepEqual(initial.metFieldReview[0].fields,[]);
    assert.doesNotMatch(read(initial.materialReport),/未知|未解決|MET 欄位核對|\[ \]/);
    const edited=body.replace('# 合成/取得','- [capacity:: 儲能] (qty:: 64)\n# 合成/取得');
    const pending=scan(edited);
    assert.equal(pending.metFieldReview[0].fields[0].reason,'REVIEW_REQUIRED');
    const result=confirm(pending);
    const [field]=result.metFieldReview[0].fields;
    assert.deepEqual([field.source,field.effective.qty,field.origin,field.deviceId],[null,64,'HH_MANUAL','slimefun:CAN']);
    assert.equal(scan().approvedIssues.length,1);
    assert.match(read(result.materialReport),/已確認紀錄/);
    assert.doesNotMatch(read(result.materialReport),/未知|待勾選/);
    assert.equal(scan(edited.replace('64)','128)')).approvedIssues.length,0);
    assert.deepEqual(scan(body).metFieldReview[0].fields,[]);
    assert.equal(fs.existsSync(path.join(f.root,'SF-Test/罐頭.md')),false);
});

test('UAT-R1 2001 optional recipes stay quiet, capped rescans retain later approvals and expose subsequent edits',t=>{
    const f=fixture(t),raw=input(),sample=raw.items[0],total=2001;
    raw.items=Array.from({length:total},(_,i)=>({
        id:'slimefun:CAN_'+i,name:'Can '+i,recipes:[{...sample.recipes[0],recipeId:'recipe-can-'+i}]
    }));
    const registry=normalizedSource(raw);
    const decisions=Object.fromEntries(registry.items.map((item,i)=>[item.id,{
        fingerprint:registry.fingerprint,name:'罐頭'+i,folder:'SF-Test',recipeId:item.recipes[0].recipeId,reviewed:true
    }]));
    const batch=generateNormalizedBatch(f.root,registry,decisions,{met:{machines:{}},stamp:'coverage'});
    f.write(batch.manifest,JSON.stringify(batch.metManifest));
    for(const {path,body} of batch.metPreviews) f.write(path,body);
    const scan=options=>scanPublication(f.root,batch.manifest,options);
    const fresh=scan(),read=()=>fs.readFileSync(path.join(f.root,fresh.materialReport),'utf8');
    assert.equal(fresh.candidateCount,total);
    assert.equal(fresh.counts.BLOCKED,total);
    assert.equal(fresh.issueLimitReached,undefined);
    assert.deepEqual(fresh.diagnostics.map(d=>d.code),['MET_HOLD']);
    assert.equal(fresh.metFieldReview.length,total);
    assert.ok(fresh.metFieldReview.every(r=>!r.fields.length));
    assert.doesNotMatch(read(),/未知|未解決|obsf:accept|\[ \]/);
    assert.ok(read().length<1200);
    function edit(i,qty){
        const preview=batch.metPreviews[i];
        f.write(preview.path,insertRouteMetrics(preview.body,qty));
    }
    const approve=()=>f.write(fresh.materialReport,read().replaceAll('[ ] [METRIC_EDIT_REVIEW]','[x] [METRIC_EDIT_REVIEW]'));
    edit(total-1,90);
    const first=scan();
    assert.equal(first.diagnostics[1].path,batch.metPreviews.at(-1).path);
    approve();
    const original=scan().approvedIssues[0].approvalKey;
    for(let i=0;i<total-1;i++)edit(i,10);
    const limited=scan();
    assert.equal(limited.issueLimitReached,2000);
    assert.equal(limited.diagnostics.length,2000);
    assert.equal(limited.status,'BLOCKED');
    assert.equal(limited.counts.READY,0);
    assert.match(read(),/尚未重驗/);
    assert.ok(read().includes(original));
    approve();
    const tail=scan();
    assert.equal(tail.issueLimitReached,undefined);
    assert.equal(tail.approvedIssues.length,total-1);
    assert.ok(tail.approvedIssues.some(i=>i.approvalKey===original));
    assert.deepEqual(tail.diagnostics.map(d=>d.code),['MET_HOLD','METRIC_EDIT_REVIEW']);
    assert.equal(tail.diagnostics[1].path,batch.metPreviews[total-2].path);
    approve();
    const accepted=scan();
    assert.deepEqual(accepted.diagnostics.map(i=>i.code),['MET_HOLD']);
    assert.equal(accepted.approvedIssues.length,total);
    assert.equal(accepted.status,'BLOCKED');
    assert.doesNotMatch(read(),/\[ \] \[METRIC_EDIT_REVIEW\]/);
    edit(0,11);
    assert.equal(scan().diagnostics[1].path,batch.metPreviews[0].path);
    assert.throws(()=>publishBIOBatch(f.root,batch.manifest,{central:true,write:true}),/MET HOLD/);
});
