#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { names: defaults, governed, workspaceName, collectionTexts } = require('./lib/bio-workspace.cjs');
const { normalizedSource, renderNormalizedReview, parseNormalizedReview, draftDecisionState, draftFormalChanged, replaceDraftDecisionState } = require('./lib/normalized-source.cjs');
const { stageLabels } = require('../normalized_review_form.js');
const { recordDecisionChange, decisionState } = require('./lib/normalized-decision-history.cjs');
const { inspectNormalizedReview, renderNormalizedBaseReview, stageNames } = require('./lib/normalized-review-dependencies.cjs');
const { formalBIOIndex } = require('./lib/formal-bio-index.cjs');
const { collectBIODocuments } = require('./lib/bio-documents.cjs');
const { readReviewDecisionStore, writeReviewDecisionStore } = require('./lib/review-decision-store.cjs');
const { generateNormalizedBatch } = require('./lib/normalized-bio-generator.cjs');
const root = path.resolve(__dirname,'..', "..");
const args = process.argv.slice(2), command=args[0];
const official=governed(root);
const names=official ? {...defaults,recipeReview:workspaceName(root,'recipeReview'),baseReview:workspaceName(root,'baseReview')} : defaults;
const option = name => args.find(value=>value.startsWith('--'+name+'='))?.slice(name.length+3);
const flag = name => args.includes('--'+name);
function inside(relative) {
    if (!relative || path.isAbsolute(relative) || path.win32.isAbsolute(relative)) throw new Error('請使用 Vault 相對路徑');
    const result=path.resolve(root,relative), local=path.relative(root,result);
    if (!local || local.startsWith('..') || path.isAbsolute(local) || local.split(path.sep).some(part=>part.startsWith('.'))) throw new Error('路徑超出 Vault 或位於隱藏目錄');
    return result;
}
function write(relative,text) { const file=inside(relative); fs.mkdirSync(path.dirname(file),{recursive:true}); fs.writeFileSync(file,text); }
function child(script,childArgs) {
    const run=spawnSync(process.execPath,[path.join(__dirname,script),...childArgs],{stdio:'inherit',windowsHide:true});
    if(run.error || run.signal || run.status===null) throw new Error(run.error?.message || '子程序未完成');
    process.exitCode=run.status;
}
function store() {
    const paths={jsonPath:path.join(root,workspaceName(root,'decisions')),summaryMarkdownPath:path.join(root,workspaceName(root,'decisionSummary'))};
    const registry=readReviewDecisionStore({...paths,legacyMarkdownPath:paths.summaryMarkdownPath}).registry;
    return {registry,paths};
}
function context(relativeOverride) {
    const statePath='開發資料/review/bio-normalized-review.json';
    const state=fs.existsSync(inside(statePath))?JSON.parse(fs.readFileSync(inside(statePath),'utf8')):{};
    const pinned=official && command==='review';
    const api=require('./lib/approved-source.cjs');
    const relative=relativeOverride || option('normalized') || (pinned ? api.snapshot : state.normalized);
    if(pinned && relative!==api.snapshot) throw Error('正式 Review 拒絕非核定路徑');
    if(pinned && fs.existsSync(path.join(root,'@BIO-相關介面'))) throw Error('舊 @BIO-相關介面 尚未對帳，保留原件並停止');
    if(state.approved && !official) throw Error('核定入口與來源缺失');
    if(!relative) throw new Error('請指定 --normalized=<Normalized Recipes.json 相對路徑>');
    const source=pinned || relative===api.snapshot ? api.approvedSource(root,option('provider')) :
        normalizedSource(JSON.parse(fs.readFileSync(inside(relative),'utf8')));
    if(pinned && (state.normalized!==relative || state.fingerprint!==source.fingerprint || !state.approved)) {
        if(!['scan','start'].includes(args[1] || 'scan')) throw Error('請先初始化核定來源');
        state.current=null;
    }
    const mapping=fs.readFileSync(path.join(root,'Recipe Mapping Draft.md'),'utf8');
    const index=formalBIOIndex(root,mapping);
    return {statePath,state,relative,source,index,...store()};
}
function reviewRows(ctx) {
    const saved=ctx.registry.normalizedTargets || {};
    const candidates=ctx.source.items.filter(item=>saved[item.id]?.fingerprint===ctx.source.fingerprint && saved[item.id]?.reviewed);
    const source={...ctx.source,items:candidates};
    const checked=parseNormalizedReview(renderNormalizedReview(source,saved),source,ctx.index.roots,ctx.index);
    return ctx.source.items.map(item=>{
        const decision=checked.decisions[item.id];
        const ready=decision && (!official || (!saved[item.id].synthetic && saved[item.id].provider_id===ctx.source.provider_id && ctx.index.inventory.get('item',item.id).presence!=='CONFLICT')) && decision.name===saved[item.id].name && decision.folder===saved[item.id].folder;
        return {id:item.id,status:ready?'READY':'PENDING'};
    });
}
function renderQueue(ctx, rows) {
    return ['---','type: bio-review-queue','source_adapter: normalized','sourceFingerprint: '+ctx.source.fingerprint,'---','',
        '# BIO Review Queue','', '- Normalized source: `'+ctx.relative+'`', '- Provider: '+ctx.source.provider_id,
        '- Parser 診斷：'+(ctx.source.diagnostics || []).length+'（完整來源仍須查看 Parser Manifest，不代表全部來源已解析）','',
        '| Target | Status |','|---|---|',...rows.map(value=>'| '+value.id+' | '+(value.id===ctx.state.current&&value.status!=='READY'?'IN_REVIEW':value.status)+' |'),''].join('\n');
}
function queue(ctx) {
    const rows=reviewRows(ctx);
    write(names.queue,renderQueue(ctx,rows));
    write(ctx.statePath,JSON.stringify({...ctx.state,...(official ? {approved:true} : {}),normalized:ctx.relative,fingerprint:ctx.source.fingerprint},null,2)+'\n');
    return rows;
}
function renderActiveReviews(ctx,item,decision=ctx.registry.normalizedTargets?.[item.id]) {
    const id=item.id;
    const current=ctx.registry.normalizedTargets || {};
    const match=ctx.index.inventory.get('item',id);
    const defaults={...current};
    if(!current[id] && match.presence==='PRESENT') defaults[id]={fingerprint:ctx.source.fingerprint,name:match.matches[0].name,folder:path.posix.dirname(match.matches[0].path)};
    return {
        [names.recipeReview]:renderNormalizedReview({...ctx.source,items:[item]},defaults,{sourcePath:ctx.relative,formalIndex:ctx.index,decisionState:decisionState(root,id,decision)}),
        [names.baseReview]:renderNormalizedBaseReview(id, current[id]?.fingerprint === ctx.source.fingerprint
            ? inspectNormalizedReview(ctx.source, ctx.index, current, id) : [])
    };
}
function draftHash(text) {
    return require('node:crypto').createHash('sha256').update(text).digest('hex');
}
function activate(ctx,id) {
    delete ctx.state.savedDraft;
    const item=ctx.source.items.find(value=>value.id===id);
    if(!item) throw new Error('Review target 不存在：'+id);
    for(const [file,content] of Object.entries(renderActiveReviews(ctx,item))) write(file,content);
    ctx.state.current=id;
    queue(ctx);
    console.log('IN_REVIEW: '+id+' → '+names.recipeReview);
}
function readReviewFile(file) {
    try { return fs.readFileSync(inside(file)); }
    catch(error) { if(error.code==='ENOENT') return null; throw error; }
}
function backupReviewFiles(snapshot) {
    const parent=inside('開發資料/review/normalized-start-backups');
    fs.mkdirSync(parent,{recursive:true});
    const backup=fs.mkdtempSync(path.join(parent,'draft-'));
    for(const [file,content] of snapshot) {
        if(content!==null) fs.writeFileSync(path.join(backup,path.basename(file)),content,{flag:'wx'});
    }
    console.log('Review 備份：'+path.relative(root,backup));
}
function normalizedDecisionSource(id, decision, { explicit=option('normalized'), optional=false } = {}) {
    const stateFile=path.join(root,'開發資料/review/bio-normalized-review.json');
    const active=fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile,'utf8')).normalized : null;
    const candidates=new Set(explicit ? [explicit] : [decision.sourcePath,active].filter(Boolean));
    if (!explicit) {
        for(const folder of ['參考資料','參考資料/OB-SF Normalized','開發資料/review/parser-runs','開發資料/MC-自動化實作']) {
            const directory=path.join(root,folder);
            if(!fs.existsSync(directory)) continue;
            for(const entry of fs.readdirSync(directory,{withFileTypes:true}).sort((a,b)=>b.name.localeCompare(a.name))) {
                if(entry.isDirectory() && folder.endsWith('/parser-runs')) candidates.add(folder+'/'+entry.name+'/Normalized Recipes.json');
                if(entry.isFile() && (/normalized[ -]recipes\.json$/i.test(entry.name) || folder==='參考資料/OB-SF Normalized' && entry.name.endsWith('.json')))
                    candidates.add(folder+'/'+entry.name);
            }
        }
    }
    for(const file of candidates) {
        let source;
        try {
            const absolute=inside(file);
            if(!fs.lstatSync(absolute,{throwIfNoEntry:false})?.isFile()) continue;
            source=normalizedSource(JSON.parse(fs.readFileSync(absolute,'utf8')));
        }
        catch(error) { if(explicit) throw error; continue; }
        if(source.fingerprint===decision.fingerprint && source.items.some(item=>item.id===id)) return file;
    }
    if(optional) return null;
    throw new Error('找不到這筆決策使用的原始 Normalized JSON：'+id+'。可用 --normalized 指定原檔。');
}
function startNormalizedReview(ctx, { reopen=false, target=option('target') ?? args.slice(2).find(value=>!value.startsWith('--')) } = {}) {
    if(!target) throw new Error('review start 需要 --target=<ID>');
    const item=ctx.source.items.find(value=>value.id===target);
    if(!item) throw new Error('Review target 不存在：'+target);
    const dryRun=flag('dry-run'), backupCurrent=flag('backup-current');
    const files=[names.recipeReview,names.baseReview,names.queue,ctx.statePath];
    const snapshot=new Map(files.map(file=>[file,readReviewFile(file)]));
    const recipeText=snapshot.get(names.recipeReview)?.toString('utf8') || '';
    const rows=reviewRows(ctx);
    const current=ctx.state.fingerprint===ctx.source.fingerprint ?
        ctx.source.items.find(item=>item.id===ctx.state.current) : null;
    const marker='<!-- obsf:normalized-item '+Buffer.from(target).toString('base64url')+' -->';
    const alreadyActive=current?.id===target && recipeText.includes('sourceFingerprint: '+ctx.source.fingerprint) && recipeText.includes(marker);
    const staleFormal=alreadyActive && draftFormalChanged(recipeText,ctx.index,target);
    const staleDraft=alreadyActive && draftDecisionState(recipeText)!==decisionState(root,target,ctx.registry.normalizedTargets?.[target]) || staleFormal;
    if(alreadyActive && !reopen && !staleDraft) {
        console.log((dryRun?'DRY-RUN: ':'')+'目前已啟用 '+target+'，保留審核內容');
        return;
    }
    const currentReady=rows.some(row=>row.id===current?.id && row.status==='READY');
    const hasCurrentFiles=[...snapshot.values()].some(content=>content!==null);
    const comparable=text=>text.replace(/^\uFEFF/,'').replace(/\r\n/g,'\n');
    const savedDocs=currentReady ? {...renderActiveReviews(ctx,current),[names.queue]:renderQueue(ctx,rows)} : {};
    const verifiedSave=official && currentReady && ctx.state.savedDraft===draftHash(recipeText) &&
        draftDecisionState(recipeText)===decisionState(root,current.id,ctx.registry.normalizedTargets[current.id]) &&
        !draftFormalChanged(recipeText,ctx.index,current.id) &&
        [names.baseReview,names.queue].every(file=>snapshot.get(file) && comparable(snapshot.get(file).toString('utf8'))===savedDocs[file]);
    const needsBackup=!verifiedSave && (staleDraft || hasCurrentFiles && !alreadyActive && (!currentReady || Object.entries(savedDocs).some(([file,expected])=>{
        const content=snapshot.get(file);
        return content!==null && comparable(content.toString('utf8'))!==expected;
    })));
    if(needsBackup && !backupCurrent) {
        const message=staleFormal ? '審核草稿依據的正式 BIO 或 Preferred 已變更。請用 --backup-current 備份草稿並依目前正式 BIO 重新開啟 '+target : staleDraft ? '審核草稿依據的決策已變更、撤銷或無法確認。請用 --backup-current 備份草稿並依目前決策重新開啟 '+target :
            '目前 Review 可能含未保存決策或屬於其他來源。請先儲存編輯，再用 --backup-current 備份並切換至 '+target;
        if(dryRun) { console.log('DRY-RUN BLOCKED: '+message); process.exitCode=3; return; }
        throw new Error(message);
    }
    if(dryRun) {
        console.log('DRY-RUN: 啟用 '+target+(needsBackup?'，先備份現有 Review':''));
        return;
    }
    if(needsBackup) backupReviewFiles(snapshot);
    for(const [file,original] of snapshot) {
        const latest=readReviewFile(file);
        if(original===null ? latest!==null : !latest?.equals(original))
            throw new Error('Review 已變更，請確認最新內容後重試：'+file);
    }
    if (!reopen) return activate(ctx,target);
    const saved=ctx.registry.normalizedTargets[target];
    const latest=store().registry;
    if (JSON.stringify(latest.normalizedTargets?.[target]) !== JSON.stringify(saved))
        throw new Error('決策已變更，請重新載入 Decisions');
    const next={...saved,reviewed:false,sourcePath:ctx.relative};
    if(official) recordDecisionChange(root,'reopen',target,saved,next);
    const drafts=renderActiveReviews(ctx,item,next);
    for(const [file,content] of Object.entries(drafts)) {
        const keepEdits=alreadyActive && !staleDraft && file===names.recipeReview;
        write(file,keepEdits ? replaceDraftDecisionState(recipeText,decisionState(root,target,next)) : content);
    }
    ctx.registry=latest;
    ctx.registry.normalizedTargets[target]=next;
    writeReviewDecisionStore(ctx.registry,ctx.paths);
    ctx.state.current=target;
    queue(ctx);
    console.log('REOPENED: '+target);
}
function review() {
    const action=args[1] || 'scan';
    const source=option('source');
    if(option('provider')!==undefined && (!official || option('provider')!=='slimefun5' || source==='minecraft'))
        throw Error('核定 Provider 或入口無效');
    if(official && source && !['minecraft','normalized'].includes(source)) throw Error('未知來源');
    if(official && action==='reopen' && source!=='minecraft') {
        const ctx=context();
        const id=option('target') ?? args[2];
        if(!id || id.startsWith('--')) throw Error('缺少決策 ID');
        if(ctx.index.inventory.get('item',id).presence==='CONFLICT') throw Error('BIO CONFLICT '+id);
        const prior=ctx.registry.normalizedTargets?.[id];
        if(!prior || prior.fingerprint!==ctx.source.fingerprint ||
            (option('decision-fingerprint') && option('decision-fingerprint')!==prior.fingerprint))
            throw Error('歷史決策僅供查閱，請從核定來源 start 重新確認');
        return startNormalizedReview(ctx,{reopen:true});
    }
    if(source==='minecraft') {
        if(action==='reopen') {
            const files=[names.recipeReview,names.baseReview,names.queue,'開發資料/review/bio-normalized-review.json'];
            const snapshot=new Map(files.map(file=>[file,readReviewFile(file)]));
            if ([names.recipeReview,names.baseReview].some(file=>/^source_adapter: normalized\s*$/m.test(snapshot.get(file)?.toString('utf8') || ''))) {
                if (!flag('backup-current')) throw new Error('請先儲存目前的 Normalized Review，再使用 --backup-current 切換');
                backupReviewFiles(snapshot);
            }
        }
        return child('minecraft-review.cjs',args.slice(1).filter(value=>!value.startsWith('--source=')));
    }
    if(action==='reopen') {
        const target=option('target') ?? args[2];
        const saved=store().registry.normalizedTargets?.[target];
        if(!saved && !option('normalized') && !fs.existsSync(path.join(root,'開發資料/review/bio-normalized-review.json')))
            return child('minecraft-review.cjs',args.slice(1));
        if(!saved) throw new Error('找不到此 Normalized 決策：'+target);
        if(option('decision-fingerprint') && option('decision-fingerprint')!==saved.fingerprint)
            throw new Error('決策來源已變更，請重新載入 Decisions');
        return startNormalizedReview(context(normalizedDecisionSource(target,saved)),{reopen:true});
    }
    if(!official && !option('normalized') && !fs.existsSync(path.join(root,'開發資料/review/bio-normalized-review.json')))
        return child('minecraft-review.cjs',args.slice(1).filter(value=>!value.startsWith('--source=')));
    const ctx=context();
    if(action==='start') {
        startNormalizedReview(ctx);
    } else if(action==='scan') {
        if(official) {
            const rows=reviewRows(ctx);
            const target=rows.find(r=>r.id===ctx.state.current) || rows.find(r=>r.status==='PENDING');
            if(target) startNormalizedReview(ctx,{target:target.id});
            if(!flag('dry-run') && !process.exitCode) queue(ctx);
            console.log(JSON.stringify({targets:rows.length,recipes:ctx.source.items.reduce((n,i)=>n+i.recipes.length,0),ready:rows.filter(r=>r.status==='READY').length,provider:ctx.source.provider_id}));
            return;
        }
        const rows=queue(ctx);
        const current=rows.find(value=>value.id===ctx.state.current && value.status==='PENDING');
        const target=current || rows.find(value=>value.status==='PENDING');
        
        const reviewPath=path.join(root,names.recipeReview);
        if(current && fs.existsSync(reviewPath) && fs.readFileSync(reviewPath,'utf8').includes('sourceFingerprint: '+ctx.source.fingerprint))
            console.log('保留目前未完成的 Review：'+current.id);
        else if(target) activate(ctx,target.id);
        console.log(JSON.stringify({targets:rows.length,ready:rows.filter(value=>value.status==='READY').length,provider:ctx.source.provider_id}));
    } else if(action==='recalculate') {
        const item=ctx.source.items.find(value=>value.id===ctx.state.current);
        if(!item) throw new Error('請先 scan / next 啟用目標');
        if(official && ctx.index.inventory.get('item',item.id).presence==='CONFLICT') throw Error('BIO CONFLICT '+item.id);
        const prior=ctx.registry.normalizedTargets?.[item.id], priorState=decisionState(root,item.id,prior);
        if(!official && prior?.reviewed && prior.fingerprint!==ctx.source.fingerprint) {
            const priorPath=normalizedDecisionSource(item.id,prior,{explicit:null,optional:true});
            if(priorPath) {
                const priorItems=JSON.parse(fs.readFileSync(inside(priorPath),'utf8')).items;
                const priorCount=priorItems.find(value=>value.id===item.id).recipes.length;
                if(priorCount>item.recipes.length) throw new Error('目前來源只有 '+item.recipes.length+
                    ' 條配方。已儲存決策使用 '+priorCount+' 條的來源：'+priorPath+'。請從 Decisions 退回原來源修改。');
            }
        }
        const draft=fs.readFileSync(path.join(root,names.recipeReview),'utf8');
        const blockStale=()=>{
            console.log('審核草稿依據的決策已變更、撤銷或無法確認，決策未變更。請執行 review start --target='+item.id+' --backup-current，備份草稿並依目前決策重新確認。');
            process.exitCode=3;
        };
        if(draft.includes('sourceFingerprint: '+ctx.source.fingerprint) && draftDecisionState(draft)!==priorState) return blockStale();
        const result=parseNormalizedReview(draft,{...ctx.source,items:[item]},ctx.index.roots,ctx.index);
        if(result.pending.length) { console.log(JSON.stringify(result.pending,null,2)); process.exitCode=3; return; }
        const next=result.decisions[item.id];
        const dropped=Object.entries(prior?.stageRecipeIds || {}).filter(([stage])=>
            !next.stageRecipeIds?.[stage] && !result.clearedStages[item.id]?.includes(stage));
        if(dropped.length) {
            console.log('既有階段預設尚未處理，決策未變更。請重選配方，或選「清除既有預設」。頁面沒有此選項時，在該階段欄位填入 :clear：');
            for(const [stage,id] of dropped) console.log('- '+stageLabels[stage]+'：'+id);
            process.exitCode=3;
            return;
        }
        next.sourcePath=ctx.relative;
        const decisions={...(ctx.registry.normalizedTargets || {}),...result.decisions};
        const dependencies=inspectNormalizedReview(ctx.source, ctx.index, decisions, item.id);
        write(names.baseReview,renderNormalizedBaseReview(item.id, dependencies));
        for (const trace of dependencies) {
            if (trace.witness) console.log(stageNames[trace.stage] + ' Preferred 依賴循環：' + trace.witness.cycle.join(' → '));
            for (const fallback of trace.fallbacks || [])
                console.log(stageNames[trace.stage] + ' 回退通用預設：' + fallback.path + '（' + fallback.recipeId + ' → ' + (fallback.fallbackRecipeId || '既有通用預設') + '）');
            if (trace.gaps.length) console.log(stageNames[trace.stage] + '有 ' + trace.gaps.length + ' 項依賴待確認，見 ' + names.baseReview);
        }
        if (dependencies.some(trace => trace.witness)) { process.exitCode=3; return; }
        if(official && readReviewFile(names.recipeReview).toString()!==draft) return blockStale();
        const latest=store().registry;
        if(decisionState(root,item.id,latest.normalizedTargets?.[item.id])!==priorState) return blockStale();
        recordDecisionChange(root,'recalculate',item.id,prior,next);
        ctx.registry=latest;
        ctx.registry.normalizedTargets={...(latest.normalizedTargets || {}),...result.decisions};
        writeReviewDecisionStore(ctx.registry,ctx.paths);
        const saved=fs.readFileSync(path.join(root,names.recipeReview),'utf8');
        if(official && saved!==draft) {
            delete ctx.state.savedDraft;
            queue(ctx);
            throw Error('決策已儲存，草稿另有編輯。已保留草稿，請重新確認。');
        }
        if(draftDecisionState(saved)===priorState) {
            const refreshed=replaceDraftDecisionState(saved,decisionState(root,item.id,next));
            write(names.recipeReview,refreshed);
            if(official) ctx.state.savedDraft=draftHash(refreshed);
        }
        queue(ctx);
        console.log('READY: '+item.id);
    } else if(action==='next') {
        const rows=official ? reviewRows(ctx) : queue(ctx);
        if(rows.some(value=>value.id===ctx.state.current && value.status==='PENDING')) throw new Error('目前目標尚未 READY，請先修改 Review 後 recalculate');
        const next=rows.find(value=>value.status==='PENDING');
        if(next && official) startNormalizedReview(ctx,{target:next.id}); else if(next) activate(ctx,next.id); else console.log('已解析目標 Review Queue: READY；來源另有 '+(ctx.source.diagnostics || []).length+' 項 Parser 診斷，請查看 Manifest');
    } else if(action==='revoke') {
        const id=args[2];
        if(!ctx.registry.normalizedTargets?.[id]) throw new Error('沒有此 Normalized 決策');
        const saved=recordDecisionChange(root,'revoke',id,ctx.registry.normalizedTargets[id],null);
        delete ctx.registry.normalizedTargets[id];
        writeReviewDecisionStore(ctx.registry,ctx.paths); queue(ctx);
        console.log('Revoked: '+id+'，原決策保存於 '+saved);
    } else throw new Error('Normalized review 支援 scan / start / next / recalculate / revoke');
}
function main() {
    if(command==='prepare-source') {
        const destination=inside(option('destination') || '參考資料/Slimefun4-source');
        if(fs.existsSync(destination)) throw new Error('來源目的地已存在，拒絕覆寫：'+destination);
        const commit=require('../BIO 相關模組/Slimefun解析器模塊/slimefun_parser').PINNED_COMMIT;
        const operations=[['clone','--no-checkout','--filter=blob:none','--single-branch','--branch','experimental','https://github.com/Slimefun/Slimefun4.git',destination],
            ['-C',destination,'fetch','--depth=1','origin',commit],['-C',destination,'checkout','--detach',commit]];
        for(const operation of operations) {
            const run=spawnSync('git',operation,{stdio:'inherit',windowsHide:true});
            if(run.error || run.signal || run.status!==0) throw new Error(run.error?.message || '來源準備未完成；已保留現有下載內容，未自動重試');
        }
        console.log('Slimefun pinned source: '+destination+' @ '+commit); return;
    }
    if(command==='test') {
        const testRoot=path.join(root,'tests/minecraft-vanilla-pipeline');
        if(!fs.existsSync(testRoot)) throw new Error('缺少測試目錄：tests/minecraft-vanilla-pipeline');
        const files=fs.readdirSync(testRoot).filter(name=>name.endsWith('.test.cjs')).sort().map(name=>path.join(testRoot,name));
        const run=spawnSync(process.execPath,['--test','--test-concurrency=1',...files],{stdio:'inherit',windowsHide:true});
        if(run.error || run.signal || run.status===null) throw new Error(run.error?.message || '測試程序未完成');
        process.exitCode=run.status; return;
    }
    if(command==='parse') {
        if(option('source') && !['slimefun','slimefun4','slimefun5'].includes(option('source')))
            throw new Error('目前支援 Slimefun4／Slimefun5；Minecraft Vanilla 沿用既有 Parser 模板');
        return child('slimefun-parser.cjs',args.slice(1));
    }
    if(command==='addon-parse') return child('addon-parser.cjs',args.slice(1));
    if(command==='review') return review();
    if(command==='preview') {
        const candidate=option('candidate-recipe')!==undefined || option('candidate-parent')!==undefined ?
            {recipe:option('candidate-recipe'),parent:option('candidate-parent')} : null;
        if(candidate && (flag('write') || flag('from-formal') || !option('normalized')))throw Error('STALE_DECISION');
        if(!option('normalized')) return child('minecraft-bio-generator.cjs',args);
        if(official && option('normalized')!==require('./lib/approved-source.cjs').snapshot)
            throw Error('正式 Preview 拒絕非核定路徑');
        const source = flag('from-formal') && (official ? require('./lib/approved-source.cjs').approvedSource(root,option('provider')) :
            JSON.parse(fs.readFileSync(inside(option('normalized')), 'utf8')));
        if(source && !source.completeness) {
            const result = generateNormalizedBatch(root, source, {}, {
                write: flag('write'), targets: option('target')?.split(',') || null, fromFormal: true
            });
            console.log(JSON.stringify(result,null,2));
            return;
        }
        const ctx=context();
        const result=generateNormalizedBatch(root,ctx.source,ctx.registry.normalizedTargets || {},{candidate,write:flag('write'),targets:option('target')?.split(',') || null,fromFormal:flag('from-formal')});
        console.log(JSON.stringify(result,null,2));
        return;
    }
    if(['scan-publication','publish','archive-publication','refresh-batch','apply-update'].includes(command)) {
        return child('minecraft-bio-generator.cjs',[command==='apply-update'?'publish':command,...args.slice(1)]);
    }
    if(command==='audit-preferred') {
        const { auditPreferred, renderPreferredAudit } = require('./lib/bio-preferred-audit.cjs');
        const scope = option('scope') || 'formal';
        const documents = collectBIODocuments(root, scope);
        const audit = auditPreferred(documents);
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        const output = '開發資料/review/BIO Preferred Audit-' + scope + '-' + stamp + '.md';
        const file = inside(output);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, renderPreferredAudit(audit), { flag: 'wx' });
        console.log(JSON.stringify({ formal: audit.formal, preview: audit.preview, complete: audit.complete, counts: audit.counts, report: output }, null, 2));
        if (!audit.complete) process.exitCode = 2;
        return;
    }
    if(command==='health') {
        const { inspectHealth, renderHealth } = require('./lib/bio-health.cjs');
        const { listAssets } = require('./lib/bio-documents.cjs');
        const vault = path.resolve(option('vault') || root), scope = option('scope') || 'formal';
        const mappingFile = path.join(vault,'Recipe Mapping Draft.md');
        const target = path.resolve(option('out') || path.join(root,'開發資料','review'));
        inspectHealth(collectBIODocuments(vault, scope === 'preview' ? 'all' : scope), { assets: listAssets(vault),
            mapping: fs.readFileSync(mappingFile,'utf8'), reportScopes: scope === 'all' ? ['formal','preview'] : [scope] }).then(({ health, index }) => {
            const stamp = new Date().toISOString().replace(/[:.]/g, '-');
            const files = { report: 'BIO Health-' + stamp + '.md', json: 'BIO Health-' + stamp + '.json', index: 'BIO Dependency Index-' + stamp + '.json' };
            fs.mkdirSync(target, { recursive: true });
            const save = (name, text) => fs.writeFileSync(path.join(target, name), text, { flag: 'wx' });
            save(files.report, renderHealth(health));
            save(files.json, JSON.stringify({ ...health, vault, scope }, null, 2) + '\n');
            save(files.index, JSON.stringify(index) + '\n');
            console.log(JSON.stringify({ complete: health.complete, summary: health.summary, directory: target, ...files }, null, 2));
            if (!health.complete) process.exitCode = 2;
        }).catch(error => { console.error('ERROR: '+error.message); process.exitCode=1; });
        return;
    }
    if(command==='explore') {
        const { buildDependencyIndex } = require('./lib/bio-dependency-index.cjs');
        const explore = require('./lib/bio-explore.cjs');
        const vault = path.resolve(option('vault') || root), query = option('target');
        const stage = option('stage') || '', depth = Number(option('depth') || 4);
        if (!query) throw new Error('請指定 --target=<名稱或 ID>');
        if (!['','early','mid','late'].includes(stage)) throw new Error('--stage 須為 early、mid 或 late');
        if (!Number.isInteger(depth) || depth < 1) throw new Error('--depth 須為正整數');
        buildDependencyIndex(collectBIODocuments(vault, 'formal')).then(index => {
            const found = explore.findTargets(index, query);
            if (found.length !== 1) throw new Error(found.length ? '符合多份 BIO，請改用完整路徑：' + found.slice(0, 20).join('、') : '找不到 BIO：' + query);
            const reverse = flag('used-by');
            const text = reverse ? explore.renderUsedBy(explore.usedBy(index, found[0], { stage }))
                : explore.renderTree(explore.expandTree(index, found[0], { stage, depth }));
            if (!flag('write')) { console.log(text); return; }
            const folder = path.resolve(option('out') || path.join(root,'開發資料','review'));
            const output = path.join(folder, 'BIO ' + (reverse ? 'Used By' : 'Dependency Tree') + '-' + explore.bioName(found[0]) + '-' + new Date().toISOString().replace(/[:.]/g,'-') + '.md');
            fs.mkdirSync(folder, { recursive: true });
            fs.writeFileSync(output, text, { flag: 'wx' });
            console.log('Report: ' + output);
        }).catch(error => { console.error('ERROR: '+error.message); process.exitCode=1; });
        return;
    }
    if(command==='impact') {
        const { diffRegistries, diffMachineMapping, assessImpact, renderImpact } = require('./lib/recipe-impact.cjs');
        const { providerRecords } = require('../BIO 相關模組/MC解析器模塊/bio/machine_recipe_mapping');
        const { buildDependencyIndex } = require('./lib/bio-dependency-index.cjs');
        const baseFile = option('base'), targetFile = option('target');
        if (!baseFile || !targetFile) throw new Error('請指定 --base=<Normalized Recipes.json> 與 --target=<Normalized Recipes.json>');
        const read = file => JSON.parse(fs.readFileSync(path.resolve(root, file), 'utf8'));
        const diff = diffRegistries(read(baseFile), read(targetFile));
        const vault = path.resolve(option('vault') || root);
        buildDependencyIndex(collectBIODocuments(vault, 'formal')).then(index => {
            const mappingBefore = option('base-mapping'), mappingAfter = option('target-mapping');
            if (Boolean(mappingBefore) !== Boolean(mappingAfter)) throw new Error('--base-mapping 與 --target-mapping 須一起指定');
            const text = file => fs.readFileSync(path.resolve(root, file), 'utf8');
            const impact = assessImpact(diff, index, {
                folderProviders: providerRecords(fs.readFileSync(path.join(vault,'Recipe Mapping Draft.md'),'utf8')),
                mappingRows: mappingBefore ? diffMachineMapping(text(mappingBefore), text(mappingAfter), index) : null });
            const folder = path.resolve(option('out') || path.join(root,'開發資料','review'));
            const stamp = new Date().toISOString().replace(/[:.]/g,'-');
            fs.mkdirSync(folder, { recursive: true });
            const save = (name, text) => fs.writeFileSync(path.join(folder, name), text, { flag: 'wx' });
            save('Recipe Impact-' + stamp + '.md', renderImpact(diff, impact));
            save('Recipe Impact-' + stamp + '.json', JSON.stringify({ diff, impact }, null, 2) + '\n');
            console.log(JSON.stringify({ added: diff.added.length, removed: diff.removed.length,
                changed: diff.changed.length, decisions: impact.decisions.length, report: path.join(folder, 'Recipe Impact-' + stamp + '.md') }, null, 2));
        }).catch(error => { console.error('ERROR: '+error.message); process.exitCode=1; });
        return;
    }
    if(command==='upstream') {
        const { analyzeUpstream, replayDiff, renderUpstream } = require('./lib/upstream-impact.cjs');
        const repo = option('repo'), from = option('base'), to = option('target');
        if (!repo || !from || !to) throw new Error('請指定 --repo=<SF5 Git 資料夾> --base=<commit> --target=<commit>');
        const report = analyzeUpstream(path.resolve(root, repo), from, to);
        const folder = path.resolve(option('out') || path.join(root,'開發資料','review'));
        const stamp = new Date().toISOString().replace(/[:.]/g,'-');
        fs.mkdirSync(folder, { recursive: true });
        let replay = null;
        if (flag('replay')) {
            const workspace = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'obsf-replay-'));
            try { replay = replayDiff(path.resolve(root, repo), report, workspace); }
            finally { fs.rmSync(workspace, { recursive: true, force: true }); }
        }
        const save = (name, text) => fs.writeFileSync(path.join(folder, name), text, { flag: 'wx' });
        save('Upstream Impact-' + stamp + '.md', renderUpstream(report, replay));
        save('Upstream Impact-' + stamp + '.json', JSON.stringify({ report, replay }, null, 2) + '\n');
        console.log(JSON.stringify({ base: report.base, target: report.target, commits: report.commits, files: report.files.length,
            risks: report.risks.length, replay: replay ? replay.state : 'skipped', report: path.join(folder, 'Upstream Impact-' + stamp + '.md') }, null, 2));
        if (replay && !replay.confirmed) process.exitCode = 2;
        return;
    }
    if(command==='addon-survey') {
        const { surveyDirectory, surveyStatus, renderSurvey } = require('./lib/addon-survey.cjs');
        const jars = option('jars');
        if (!jars) throw new Error('請指定 --jars=<Addon JAR 資料夾>');
        const rows = surveyDirectory(path.resolve(root, jars));
        const folder = path.resolve(option('out') || path.join(root,'開發資料','review'));
        const stamp = new Date().toISOString().replace(/[:.]/g,'-');
        fs.mkdirSync(folder, { recursive: true });
        const save = (name, text) => fs.writeFileSync(path.join(folder, name), text, { flag: 'wx' });
        save('Addon Survey-' + stamp + '.md', renderSurvey(rows));
        save('Addon Survey-' + stamp + '.json', JSON.stringify(rows, null, 2) + '\n');
        const status = surveyStatus(rows);
        if (status !== 'COMPLETE') process.exitCode = 2;
        console.log(JSON.stringify({ status, jars: rows.length, failed: rows.filter(row => row.error).length, report: path.join(folder, 'Addon Survey-' + stamp + '.md') }, null, 2));
        return;
    }
    if(command==='inventory') {
        const mapping=fs.readFileSync(path.join(root,'Recipe Mapping Draft.md'),'utf8');
        const inventory=formalBIOIndex(root,mapping).inventory;
        if(flag('write')) {
            const stamp=new Date().toISOString().replace(/[:.]/g,'-');
            const output='BIO-相關介面/BIO-輸出報告/BIO Inventory-'+stamp+'.json';
            if(fs.existsSync(inside(output))) throw new Error('盤點輸出已存在');
            write(output,JSON.stringify(inventory,null,2)+'\n'); console.log('Inventory: '+output);
        }
        console.log(JSON.stringify(inventory.stats,null,2));
        if(inventory.conflicts.length || inventory.diagnostics.length) process.exitCode=2;
        return;
    }
    if(command==='collections') {
        const texts=collectionTexts(root);
        const bio=require('../BIO 相關模組/MC解析器模塊').bio;
        console.log(JSON.stringify({file:texts.files,tags:bio.parseTagBIOMappingMarkdown(texts.tags).mappings.size,
            groups:bio.parseBIOGroupMappingMarkdown(texts.groups).mappings.size},null,2)); return;
    }
    console.log('OB-CLI: parse --source-root=<Slimefun4 或 Slimefun5 Git 資料夾> [--source=slimefun4|slimefun5] | review scan/next/recalculate --normalized=<json> | review start --normalized=<json> --target=<ID> [--dry-run] [--backup-current] | review <action> --source=minecraft | preview --normalized=<json> [--write] | collections | inventory [--write] | audit-preferred [--scope=formal|preview|all] | health [--scope=formal|preview|all] [--vault=<path>] [--out=<dir>] | explore --target=<名稱或ID> [--used-by] [--depth=4] [--stage=early|mid|late] [--write] | impact --base=<json> --target=<json> [--base-mapping=<md> --target-mapping=<md>] [--vault=<path>] [--out=<dir>] | upstream --repo=<git> --base=<commit> --target=<commit> [--replay] [--out=<dir>] | addon-survey --jars=<dir> [--out=<dir>] | scan-publication/publish/archive-publication --manifest=<path> [--write]');
    process.exitCode=1;
}
try { main(); } catch(error) { console.error('ERROR: '+error.message); process.exitCode=1; }
