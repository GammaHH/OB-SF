const recipePage = 'BIO-相關介面/BIO Recipe Review.md';
const basePage = 'BIO-相關介面/BIO Base Material Review.md';
const pendingReview = globalThis[Symbol.for('obsf.pendingReviewNavigation')] ??= new WeakMap();
const labels = {
    VALID:'有效', HOLD:'待確認', INVALID:'已失效', DEPENDENCY_HOLD:'相依路線待確認',
    REVIEW_REQUIRED:'需重新審核', CONFLICT:'身分衝突', STALE_DECISION:'決策版本過期'
};
const stages = {'':'通用',early:'前期',mid:'中期',late:'後期'};

function decisionRows(registry) {
    const rows = Object.entries(registry.normalizedTargets || {}).map(([target, decision]) => ({
        target, adapter: 'normalized', kind: decision.external ? '外部取得' : '配方',
        name: decision.name || '', folder: decision.folder || '', detail: decision.external
            ? decision.obtainment : [decision.recipeId, ...Object.entries(decision.stageRecipeIds || {})
                .map(([stage, id]) => ({ early: '前期', mid: '中期', late: '後期' }[stage] || stage) + ' ' + id)].filter(Boolean).join(' ｜ '),
        base:decision.baseAcquisition?.confirmed===true ? decision.baseAcquisition.obtainment :
            (decision.external && decision.reviewed && !/待確認|待補充/.test(decision.obtainment) ? decision.obtainment : null),
        sourcePath:decision.sourcePath, fingerprint: decision.fingerprint, reviewed: decision.reviewed === true
    }));
    for (const [target, decision] of Object.entries(registry.targets || {})) {
        for (const item of decision.lockedAmbiguityDecisions || []) if (item.groupId) rows.push({
            target, adapter: 'minecraft', fingerprint:decision.sourceFingerprint, kind: '配方', id: item.groupId,
            detail: [item.subject, item.candidateId].filter(Boolean).join(' ｜ '), page: recipePage
        });
        for (const item of decision.lockedBaseDecisions || []) if (item.itemId) rows.push({
            target, adapter: 'minecraft', fingerprint:decision.sourceFingerprint, kind: 'Base', id: item.itemId,
            detail: item.itemId, page: basePage
        });
    }
    for(const entry of registry.revocations || [])rows.push({
        target:entry.target || entry.key || '未指定目標',adapter:'history',kind:'撤銷紀錄',detail:[entry.key,entry.previousValue,
            entry.status,entry.revokedAt,entry.resolvedAt].filter(Boolean).join(' ｜ ')
    });
    return rows.sort((a, b) => a.target.localeCompare(b.target) || a.kind.localeCompare(b.kind));
}


function assessment(row,registry,source,index,inspect,sourceFor) {
    const decision=registry.normalizedTargets[row.target];
    const item=source?.items.find(item=>item.id===row.target);
    const traces=new Map();
    if(source && item && decision.reviewed && decision.fingerprint===source.fingerprint)
        for(const trace of inspect(source,index,registry.normalizedTargets,row.target,{audit:true,sourceFor}))
            traces.set(trace.stage,trace);
    return Object.entries(stages).map(([stage,label])=>{
        const override=decision.stageRecipeIds?.[stage];
        const rid=override || decision.recipeId;
        const result=(state,reason='')=>({stage,label,recipe:decision.external?'外部取得':rid,state,reason});
        if(!decision.reviewed)return result('REVIEW_REQUIRED','已退回審核');
        if(!source)return result('HOLD','缺少可核對的來源');
        if(!decision.fingerprint)return result('HOLD','缺少來源版本');
        if(decision.provider_id && source.provider_id!==decision.provider_id)
            return result('STALE_DECISION','來源提供者不符');
        if(index.inventory.get('item',row.target).presence==='CONFLICT')return result('CONFLICT',row.target);
        if(!item || (!decision.external && !item.recipes.some(r=>r.recipeId===rid)))
            return result('INVALID','目前來源找不到此物品或配方');
        if(source.fingerprint!==decision.fingerprint)return result('STALE_DECISION','來源版本已變更，需重新比對');
        const trace=traces.get(stage) || traces.get('');
        if(!trace)return result('HOLD','相依檢查未完成');
        const causes=[
            ...trace.gaps.map(g=>g.path.join(' → ')),
            ...(trace.witness?['循環 '+trace.witness.cycle.join(' → ')]:[]),
            ...trace.fallbacks.map(f=>'階段路線需核對 '+f.path+' · '+f.recipeId)
        ];
        if(causes.length)return result('DEPENDENCY_HOLD',causes.join('；'));
        if(trace.baseFallbacks?.length)return result('VALID','循環回退 BASE · '+trace.baseFallbacks.join('、'));
        return result('VALID',decision.preferredUpdate?.mode==='preserve' && !override?'保留正式預設':'');
    });
}

function loadAssessment(app,registry,loadNode){
    const root=app.vault.adapter.getBasePath?.();
    if(!loadNode || !root)throw Error('需桌面版來源核對');
    const path=loadNode('node:path'), fs=loadNode('node:fs');
    const lib=name=>loadNode(path.join(root,'BIO engine/scripts/lib',name+'.cjs'));
    function read(relative){
        if(!relative || path.isAbsolute(relative) || relative.split(/[\\/]/).some(x=>!x || x.startsWith('.')))
            throw Error('來源路徑無效');
        const file=fs.realpathSync(path.join(root,relative));
        const local=path.relative(fs.realpathSync(root),file);
        if(path.isAbsolute(local)||local.startsWith('..'))throw Error('來源不在本庫');
        return fs.readFileSync(file,'utf8');
    }
    const index=lib('formal-bio-index').formalBIOIndex(root,read('Recipe Mapping Draft.md'));
    const sources=new Map();
    const {normalizedSource}=lib('normalized-source');
    const {inspectNormalizedReview}=lib('normalized-review-dependencies');
    const get=relative=>{
        if(!sources.has(relative)){
            try {sources.set(relative,normalizedSource(JSON.parse(read(relative))))}
            catch {sources.set(relative,null)}
        }
        return sources.get(relative);
    };
    const sourceFor=id=>{
        const relative=registry.normalizedTargets[id]?.sourcePath;
        return relative ? get(relative) : null;
    };
    return row=>{
        if(row.adapter==='minecraft'){
            const found=index.inventory.get('item',row.target);
            if(found.presence==='PRESENT'){
                row.name=found.matches[0].name;
                row.folder=path.posix.dirname(found.matches[0].path);
            }
            return;
        }
        const source=sourceFor(row.target);
        row.verifiedSource=source ? '實讀 '+source.provider_id+' · '+source.fingerprint :
            (row.sourcePath?'來源無法讀取或格式無效':'缺少核准來源路徑');
        return assessment(row,registry,source,index,inspectNormalizedReview,sourceFor);
    };
}

async function navigateReview(app,registryPath,registry,row,page=recipePage,loadNode=globalThis.require) {
    if(!['normalized','minecraft'].includes(row.adapter))throw Error('歷史紀錄僅供查閱');
    const vault=app.vault;
    const key=row.adapter==='normalized'?'normalizedTargets':'targets';
    const saved=registry[key]?.[row.target];
    const current=JSON.parse(await vault.adapter.read(registryPath))[key]?.[row.target];
    if(!saved || JSON.stringify(saved)!==JSON.stringify(current))throw Error('決策版本過期，請重新開啟總覽');
    const draft=await vault.adapter.read(recipePage);
    const minecraft=/^(?:\uFEFF)?---\r?\n(?:(?!^---\r?$)[^\n]*\n)*?type:\s*minecraft-recipe-review\s*$/m.test(draft);
    if(!minecraft && !draft.includes('renderReviewForm('))throw Error('審核頁格式無法辨識，請核對目前草稿');
    const request={registryPath,row,page,snapshot:JSON.stringify(saved),draft};
    pendingReview.set(vault,request);
    try {
        await app.workspace.openLinkText(recipePage,'',true);
        if(minecraft){
            const helper={exports:{}};
            new Function('module',await vault.adapter.read('BIO engine/normalized_review_form.js'))(helper);
            helper.exports.showMinecraftReturn(app,request,loadNode);
        }
    }
    catch(e){if(pendingReview.get(vault)===request)pendingReview.delete(vault);throw e}
}

async function renderDecisionSummary(app, dv, registryPath, loadNode = globalThis.require) {
    const panel = dv.el('div', '', { cls: 'obsf-review-decisions' });
    const status = panel.createEl('pre', { attr: { role: 'status', style: 'white-space: pre-wrap' } });
    try {
        const registry = JSON.parse(await app.vault.adapter.read(registryPath));
        const rows = decisionRows(registry);
        panel.createEl('p',{text:'Preview 前決策總覽 · 唯讀。依各決策記錄的來源檔與目前正式 BIO 核對，缺少來源時列為待確認。'});
        let assess;
        try { assess=loadAssessment(app,registry,loadNode) }
        catch(error){status.textContent='相依狀態待確認 · '+error.message}
        for(const row of rows){
            if(row.adapter==='history')continue;
            try {row.states=assess?.(row)}
            catch(error){row.note=error.message}
            if(row.adapter!=='normalized')continue;
            row.summary=row.states?.map(x=>x.label+' '+(x.recipe||'—')+' · '+labels[x.state]+
                (x.reason?' · '+x.reason:'')).join('\n') || '待確認 · '+(row.note||'未載入來源');
        }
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
                    pendingReview.delete(app.vault);
                    return app.workspace.openLinkText(recipePage, '', false);
                });
            }
        }
        const controls = panel.createEl('div');
        const search = controls.createEl('input', { attr: { type: 'search', placeholder: '搜尋物品 ID、名稱、配方或資料夾',
            'aria-label': '搜尋決策' } });
        const filters = controls.createEl('select', { attr: { 'aria-label': '決策來源' } });
        for (const [value, text] of [['normalized','Normalized'], ['minecraft','Minecraft'], ['history','撤銷紀錄'], ['','全部']]) {
            filters.createEl('option', { text, attr: { value } });
        }
        const result = panel.createEl('div',{attr:{style:'max-width:100%;overflow-x:auto',
            tabindex:'0','aria-label':'決策明細，可左右捲動'}});
        const details=panel.createEl('pre',{attr:{style:'white-space:pre-wrap;overflow-wrap:anywhere'}});
        details.hidden=true;
        let limit = 25;
        async function reopen(row,page,feedback) {
            feedback.textContent='';
            try {await navigateReview(app,registryPath,registry,row,page,loadNode)}
            catch(error) {feedback.textContent=error.message}
        }
        function render() {
            result.replaceChildren();
            details.hidden=true;
            const query = search.value.trim().toLowerCase();
            const matches = rows.filter(row => (!filters.value || row.adapter === filters.value) &&
                [row.target, row.name, row.folder, row.detail, row.id, row.base, row.summary, row.fingerprint, row.sourcePath, row.verifiedSource].filter(Boolean).some(value => String(value).toLowerCase().includes(query)));
            if (!matches.length) { result.createEl('p', { text: '沒有符合的決策' }); return; }
            const table = result.createEl('table',{attr:{style:'width:100%;min-width:36rem;table-layout:fixed'}});
            const head = table.createEl('thead').createEl('tr');
            const columns=['物品／目標','類型／資料夾','階段','審核'];
            columns.forEach((text,i)=>head.createEl('th',{text,attr:{style:'width:'+ [23,20,29,28][i]+'%'}}));
            const body = table.createEl('tbody');
            for (const row of matches.slice(0, limit)) {
                const tr = body.createEl('tr');
                const kind=[row.kind,row.folder,row.base && 'BASE'].filter(Boolean).join(' · ');
                const short=row.states?.map(x=>x.label+' '+labels[x.state]).join('\n') ||
                    (row.adapter==='history'?'已撤銷':row.adapter==='minecraft'?'已記錄':row.reviewed?'待確認':'需重新審核');
                for(const value of [row.name || (/^recipe-|^sha256:|[\\/]/.test(row.target)?'查看目標':row.target),kind,short])
                    tr.createEl('td',{text:value,attr:{style:'white-space:pre-line;overflow-wrap:anywhere;vertical-align:top'}});
                const actions = tr.createEl('td');
                const more=actions.createEl('button',{text:'詳細資訊',attr:{type:'button'}});
                more.addEventListener('click',()=>{
                    details.textContent=[row.name,row.target,row.id,row.detail,row.base && 'BASE · '+row.base,
                        row.sourcePath,row.fingerprint && '記錄 '+row.fingerprint,row.verifiedSource,row.summary,row.note]
                        .filter(Boolean).join('\n');
                    details.hidden=false;
                    details.scrollIntoView?.({block:'nearest'});
                });
                if(row.adapter==='history')continue;
                const choices = row.adapter === 'normalized' ? [[recipePage, '前往配方審核'], [basePage, '前往審核（Base）']] :
                    [[row.page, row.kind === 'Base' ? '前往審核（Base）' : '前往配方審核']];
                const feedback=actions.createEl('div',{attr:{role:'alert',style:'white-space:normal;overflow-wrap:anywhere;color:var(--text-error)'}});
                for (const [page, label] of choices) {
                    const button = actions.createEl('button', { text: label, attr: { type: 'button' } });
                    button.addEventListener('click', () => reopen(row, page,feedback));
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

module.exports = { loadAssessment, labels, decisionRows, assessment, navigateReview, renderDecisionSummary };
