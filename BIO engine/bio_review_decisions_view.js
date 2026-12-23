const recipePage = 'BIO-相關介面/BIO Recipe Review.md';
const basePage = 'BIO-相關介面/BIO Base Material Review.md';
const cli = 'BIO engine/scripts/ob-cli.cjs';
const reviewRuns = globalThis[Symbol.for('obsf.normalizedReviewRuns')] ??= new WeakMap();

function decisionRows(registry) {
    const rows = Object.entries(registry.normalizedTargets || {}).map(([target, decision]) => ({
        target, adapter: 'normalized', kind: decision.external ? '外部取得' : '配方',
        name: decision.name || '', folder: decision.folder || '', detail: decision.external
            ? decision.obtainment : [decision.recipeId, ...Object.entries(decision.stageRecipeIds || {})
                .map(([stage, id]) => ({ early: '前期', mid: '中期', late: '後期' }[stage] || stage) + ' ' + id)].filter(Boolean).join(' ｜ '),
        fingerprint: decision.fingerprint, reviewed: decision.reviewed === true
    }));
    for (const [target, decision] of Object.entries(registry.targets || {})) {
        for (const item of decision.lockedAmbiguityDecisions || []) if (item.groupId) rows.push({
            target, adapter: 'minecraft', kind: '配方', id: item.groupId,
            detail: [item.subject, item.candidateId].filter(Boolean).join(' ｜ '), page: recipePage
        });
        for (const item of decision.lockedBaseDecisions || []) if (item.itemId) rows.push({
            target, adapter: 'minecraft', kind: 'Base', id: item.itemId,
            detail: item.itemId, page: basePage
        });
    }
    return rows.sort((a, b) => a.target.localeCompare(b.target) || a.kind.localeCompare(b.kind));
}

async function runDecisionReopen(app, loadNode, row) {
    const { execFile } = loadNode('node:child_process');
    const fs = loadNode('node:fs/promises'), path = loadNode('node:path');
    const root = app.vault.adapter.getBasePath?.() || app.vault.adapter.basePath;
    if (!root) throw new Error('無法取得 Vault 本機路徑');
    const args = [path.join(root, cli), 'review', 'reopen'];
    if (row.adapter === 'minecraft') args.push(row.id, '--source=minecraft');
    else args.push('--decision-fingerprint=' + row.fingerprint);
    args.push('--target=' + row.target, '--backup-current');
    const logs = path.join(root, '開發資料/logs');
    await fs.mkdir(logs, { recursive: true });
    const log = await fs.mkdtemp(path.join(logs, 'decision-reopen-' + new Date().toISOString().replace(/[:.]/g, '-') + '-'));
    const { error, stdout, stderr } = await new Promise(resolve =>
        execFile('node.exe', args, { cwd: root, encoding: 'utf8', windowsHide: true },
            (error, stdout, stderr) => resolve({ error, stdout, stderr })));
    await Promise.all([fs.writeFile(path.join(log, 'stdout.log'), stdout), fs.writeFile(path.join(log, 'stderr.log'), stderr)]);
    const reopened = row.adapter === 'minecraft' ? /^Reopened (?:Recipe|Base) Decision:/m.test(stdout) :
        stdout.split(/\r?\n/).includes('REOPENED: ' + row.target);
    return { reopened: reopened && (!error || row.adapter === 'minecraft' && error.code === 3),
        status: [stdout.trim(), stderr.trim(), error?.message, '日誌：' + log].filter(Boolean).join('\n') };
}


async function candidateContext(app,dv,parent,storage=globalThis.localStorage) {
    const adapter=app.vault.adapter;
    const helper={exports:{}};
    new Function('module',await adapter.read('BIO engine/BIO 相關模組/搜尋介面模塊/bio_reader_v4.js'))(helper);
    const reader=helper.exports;
    const base=await reader.loadCatalog(adapter);
    const catalog=parent===undefined || parent===base.parent ? base : await reader.loadCatalog(adapter,parent);
    const vaultKey=adapter.getBasePath?.() || app.vault.getName();
    if(!vaultKey || !storage)throw Error('MISSING_SCOPE');
    function presence(id) {
        const matches=dv.pages().array().filter(p=>!p.preview_manifest &&
            !p.file.path.startsWith('@自動化BIO Preview/') && !/(?:^|\/)preview\//i.test(p.file.path) &&
            reader.pageIdentity(p)===id);
        return matches.length>1?'CONFLICT':matches.length?'PRESENT':'MISSING';
    }
    const log=reader.decisionLog(storage,'obsf:p5:decision:v1:'+vaultKey+':',catalog,
        catalog===base?undefined:base,presence);
    return {log,catalog,presence,canonicalEntry:reader.canonicalEntry};
}

function readCandidate({log,catalog,presence},id) {
    if(!id)throw Error('請先選擇物品');
    const saved=log.read(id);
    if(saved.status)throw Error(saved.status);
    if(!saved.recipe)throw Error('尚未保存候選');
    if(!['PRESENT','MISSING'].includes(presence(id)))throw Error('BIO_CONFLICT');
    if(saved.canonicalId!==id || saved.parent!==catalog.parent ||
        catalog.routes[saved.recipe]?.output!==id)throw Error('STALE_DECISION');
    return saved;
}

function mountDecisions(root,doc,log,catalog,presence,canonicalEntry=require("./BIO 相關模組/搜尋介面模塊/bio_reader_v4.js").canonicalEntry) {
    const panel=doc.createElement('details');
    panel.open=true;
    root.appendChild(panel);
    function el(tag,text='') {
        const x=doc.createElement(tag);x.textContent=text;panel.appendChild(x);return x;
    }
    el('summary','HH 候選選方（本機草稿，與正式 Preferred 分開）');
    const item=el('select'),recipe=el('select'),status=el('p');
    const option=(select,text,value)=>{
        const x=doc.createElement('option');x.textContent=text;x.value=value;select.appendChild(x);
    };
    option(item,'選擇物品','');
    const routes=Object.entries(catalog.routes);
    const title=id=>canonicalEntry(catalog,id)?.display || '待確認';
    for(const id of new Set([...routes,...Object.entries(log.prior?.routes||{})].map(([,v])=>v.output)))option(item,title(id)+' · '+id,id);
    const checks={};
    for(const [field,label] of Object.entries({recipe_review:'配方',identity_review:'物品身分',localization_review:'繁中名稱',display_review:'顯示'})){
        const box=el('input');box.type='checkbox';checks[field]=box;el('span',label+'已核對');
    }
    const ack=el('input');ack.type='checkbox';el('span','確認這次操作（不改正式 BIO）');
    const save=el('button','儲存或修改候選'),revoke=el('button','撤銷候選');
    const migrate=el('button','確認沿用原決策至此候選');
    const resolve=el('button','確認解除 HOLD 並保存重選');
    const preview=el('button','Preview · 讀取已存候選');
    const result=el('pre');
    result.style && (result.style.whiteSpace='pre-wrap');
    const back=el('button','返回修改');
    back.onclick=()=>{result.textContent='';recipe.focus?.()};
    preview.onclick=()=>{
        try {
            const saved=readCandidate({log,catalog,presence},item.value);
            const route=catalog.routes[saved.recipe];
            const name=id=>title(id)+' ['+id+']';
            result.textContent=[
                '候選決策預覽 · 非正式 BIO · 修訂 '+saved.revision,
                name(item.value)+' × '+route.qty, name(route.machine),
                route.inputs.map(x=>name(x.id)+' × '+x.qty).join('、'),saved.recipe,
                '請在 BIO Recipe Review 載入、核對並重新計算，再產生 BIO Preview。'
            ].join('\n');
        } catch(error) { result.textContent='無法預覽 · '+error.message }
    };
    let revision,source,token;
    function refresh() {
        result.textContent='';
        for(const box of Object.values(checks))box.checked=false;
        ack.checked=false;revision=null;source=null;token=null;resolve.disabled=true;migrate.disabled=true;recipe.replaceChildren();option(recipe,'請明確選方','');
        const id=item.value;
        if(!id){status.textContent='尚未選擇物品';return}
        try{
            const saved=log.read(id);
            for(const [rid,r] of routes.filter(([,v])=>v.output===id)){
                const inputs=r.inputs.map(x=>title(x.id)+' × '+x.qty).join('、');
                option(recipe,title(r.machine)+' · '+r.machine+' · '+inputs+' → '+r.qty+' · '+rid,rid);
            }
            if(saved.status){
                const bio=presence(id);
                if(!['MISSING','PRESENT'].includes(bio)){
                    status.textContent='HOLD · BIO '+bio+' · 保留原決策，請先處理身分衝突';
                    return;
                }
                if(saved.status==='MIGRATION_REQUIRED'){
                    source=saved.source;migrate.disabled=false;
                    status.textContent='原決策 '+saved.recipe+' 已核對，請確認沿用 · BIO '+bio;
                }else{
                    token=log.snapshot(id);resolve.disabled=false;
                    status.textContent='HOLD 原決策 '+(saved.recipe||'')+' 保留，請重新選方、核對四項並確認 · BIO '+bio;
                }
                return;
            }
            revision=saved.revision;
            status.textContent=(saved.recipe?'已保存 '+saved.recipe:'未保存')+' · BIO '+presence(id);
        }catch{status.textContent='紀錄無法驗證，保留原資料，請人工確認'}
    }
    function apply(remove) {
        try{
            const id=item.value,rid=remove?null:recipe.value;
            if(!id||!ack.checked||revision===null||(!remove&&!rid))throw Error('請先選擇並勾選確認');
            const row=catalog.routes[rid];
            if(!remove && (!canonicalEntry(catalog,row?.machine)||!row.inputs.every(x=>canonicalEntry(catalog,x.id))))throw Error('身分待確認');
            log.change(id,rid,revision,{item:id,recipe_id:rid,bio_existence:presence(id),
                ...Object.fromEntries(Object.entries(checks).map(([k,x])=>[k,x.checked?'APPROVED':'PENDING']))});
            refresh();
        }catch(e){status.textContent='未儲存，請重新核對 '+e.message}
    }
    item.onchange=refresh;recipe.onchange=()=>{ack.checked=false;for(const box of Object.values(checks))box.checked=false};
    resolve.onclick=()=>{
        if(!ack.checked || !token || !recipe.value)return;
        try{
            const id=item.value,rid=recipe.value;
            log.resolveHold(id,rid,token,{item:id,recipe_id:rid,
                ...Object.fromEntries(Object.entries(checks).map(([k,x])=>[k,x.checked?'APPROVED':'PENDING']))});
            refresh();
        }catch(e){status.textContent='HOLD 未解除，請重新核對 '+e.message}
    };
    migrate.onclick=()=>{
        if(!ack.checked || !source)return;
        try{log.migrate(item.value,source);refresh()}
        catch{status.textContent='HOLD 遷移未確認，請重新讀取並人工核對 BIO 衝突'}
    };
    save.onclick=()=>apply(false);revoke.onclick=()=>apply(true);refresh();
    return {item,recipe,status,ack,checks,save,revoke,migrate,resolve,preview,result,back};
}
async function previewReviewed(context,id,registry,run) {
    const saved=readCandidate(context,id);
    const decision=registry.normalizedTargets?.[id];
    if(!decision?.reviewed || decision.recipeId!==saved.recipe || !decision.sourcePath)
        throw Error('請先在 BIO Recipe Review 載入此候選並重新計算');
    const output=await run(['preview','--normalized='+decision.sourcePath,'--target='+id,
        '--candidate-recipe='+saved.recipe,'--candidate-parent='+saved.parent]);
    const latest=readCandidate(context,id);
    if(latest.revision!==saved.revision || latest.recipe!==saved.recipe ||
        !output.dryRun || output.fingerprint!==decision.fingerprint ||
        output.reviewedRoutes?.length!==1 || output.reviewedRoutes[0].canonicalId!==id ||
        output.reviewedRoutes[0].recipeId!==saved.recipe)throw Error('STALE_DECISION');
    return output;
}

async function renderDecisionSummary(app, dv, registryPath, loadNode = globalThis.require) {
    const panel = dv.el('div', '', { cls: 'obsf-review-decisions' });
    try {
        const context=await candidateContext(app,dv,dv.current()?.p5CandidateParent);
        const {log,catalog,presence,canonicalEntry}=context;
        panel.createEl('p',{text:'Route Decision · '+Object.keys(catalog.routes).length+' 條 · '+catalog.parent});
        const ui=mountDecisions(panel,panel.ownerDocument,log,catalog,presence,canonicalEntry);
        const generate=panel.createEl('button',{text:'BIO Preview · 預演目前已重新計算的決策'});
        generate.addEventListener('click',async()=>{
            const id=ui.item.value;
            generate.disabled=true;
            ui.result.textContent='核對已審核決策中…';
            try {
                const root=app.vault.adapter.getBasePath?.();
                if(!loadNode || !root)throw Error('請使用桌面版 Obsidian');
                const registry=JSON.parse(await app.vault.adapter.read(registryPath));
                const result=await previewReviewed(context,id,registry,args=>new Promise((resolve,reject)=>{
                    loadNode('node:child_process').execFile('node.exe',[cli,...args],
                        {cwd:root,encoding:'utf8',windowsHide:true},(error,stdout,stderr)=>{
                            if(error)return reject(Error(stderr || error.message));
                            try{ resolve(JSON.parse(stdout)) }catch(e){ reject(e) }
                        });
                }));
                if(ui.item.value!==id)throw Error('STALE_DECISION');
                const route=result.reviewedRoutes[0];
                ui.result.textContent=['BIO Preview · 未寫檔',id,route.recipeId,
                    route.existingPreferred==='preserve'?'保留既有正式 Preferred':'請核對以下預演內容',
                    result.candidatePreview ?? '無需變更既有 BIO'].join('\n');
            } catch(error) { ui.result.textContent='無法預演 · '+error.message }
            finally { generate.disabled=false }
        });
    } catch(error) {
        panel.createEl('p',{text:'無法啟用候選選方 · '+error.message});
    }
    const status = panel.createEl('pre', { attr: { role: 'status', style: 'white-space: pre-wrap' } });
    try {
        const registry = JSON.parse(await app.vault.adapter.read(registryPath));
        const rows = decisionRows(registry);
        panel.createEl('p', { text: '已儲存的 Minecraft 目標 ' + Object.keys(registry.targets || {}).length +
            ' ｜ Normalized 決策 ' + Object.keys(registry.normalizedTargets || {}).length });
        const draft = app.vault.getAbstractFileByPath(recipePage);
        if (draft) {
            const text = await app.vault.read(draft);
            const target = text.match(/^## ([a-z][a-z0-9_.-]*:[A-Za-z0-9_./-]+)\s*$/m)?.[1];
            const folder = text.match(/^- 正式資料夾：([^\r\n]*)/m)?.[1].trim();
            if (target) {
                const row = panel.createEl('p', { text: '目前草稿 ' + target + (folder ? ' ｜ ' + folder : ' ｜ 尚未指定正式資料夾') + ' ' });
                row.createEl('a', { text: '開啟配方審核', attr: { href: '#' } }).addEventListener('click', event => {
                    event.preventDefault();
                    return app.workspace.openLinkText(recipePage, '', false);
                });
            }
        }
        const controls = panel.createEl('div');
        const search = controls.createEl('input', { attr: { type: 'search', placeholder: '搜尋物品 ID、名稱、配方或資料夾',
            'aria-label': '搜尋決策' } });
        const filters = controls.createEl('select', { attr: { 'aria-label': '決策來源' } });
        for (const [value, text] of [['normalized','Normalized'], ['minecraft','Minecraft'], ['','全部']]) {
            filters.createEl('option', { text, attr: { value } });
        }
        const result = panel.createEl('div');
        let limit = 25;
        let submitting = false;
        let run = reviewRuns.get(app.vault);
        if (!run) { run = { busy: false, message: '' }; reviewRuns.set(app.vault, run); }
        async function reopen(row, page) {
            if (run.busy) { status.textContent = '另一筆審核正在執行'; return; }
            submitting = true;
            run.busy = true;
            run.update?.();
            render();
            status.textContent = '正在退回 ' + row.target;
            try {
                const outcome = await runDecisionReopen(app, loadNode, row);
                status.textContent = outcome.status;
                if (outcome.reopened) {
                    if (row.adapter === 'normalized') row.reviewed = false;
                    await app.workspace.openLinkText(page, '', false);
                }
            } catch (error) {
                status.textContent = error.message;
            } finally {
                submitting = false;
                run.busy = false;
                run.update?.();
                render();
            }
        }
        function render() {
            result.replaceChildren();
            const query = search.value.trim().toLowerCase();
            const matches = rows.filter(row => (!filters.value || row.adapter === filters.value) &&
                [row.target, row.name, row.folder, row.detail, row.id].filter(Boolean).some(value => value.toLowerCase().includes(query)));
            if (!matches.length) { result.createEl('p', { text: '沒有符合的決策' }); return; }
            const table = result.createEl('table');
            const head = table.createEl('thead').createEl('tr');
            for (const label of ['物品／目標', '類型', '正式資料夾', '決策', '審核']) head.createEl('th', { text: label });
            const body = table.createEl('tbody');
            for (const row of matches.slice(0, limit)) {
                const tr = body.createEl('tr');
                const folder = row.adapter === 'normalized' ? row.folder || '未指定' : '—';
                const state = row.adapter === 'normalized' && !row.reviewed ? '（待重審）' : '';
                for (const value of [[row.name, row.target].filter(Boolean).join(' ｜ '), row.kind + state, folder, row.detail || '—'])
                    tr.createEl('td', { text: value });
                const actions = tr.createEl('td');
                const choices = row.adapter === 'normalized' ? [[recipePage, '退回配方'], [basePage, '退回並查看 Base']] :
                    [[row.page, row.kind === 'Base' ? '退回 Base' : '退回配方']];
                for (const [page, label] of choices) {
                    const button = actions.createEl('button', { text: label, attr: { type: 'button' } });
                    button.disabled = !loadNode || submitting;
                    button.addEventListener('click', () => reopen(row, page));
                }
            }
            if (matches.length > limit) result.createEl('button', { text: '顯示更多（' + matches.length + ' 筆）',
                attr: { type: 'button' } }).addEventListener('click', () => { limit += 25; render(); });
        }
        const filter = () => { limit = 25; render(); };
        search.addEventListener('input', filter);
        filters.addEventListener('change', filter);
        render();
    } catch (error) {
        status.textContent = '無法載入 Decisions：' + error.message;
    }
}

module.exports = { candidateContext, readCandidate, previewReviewed, mountDecisions, decisionRows, renderDecisionSummary };
