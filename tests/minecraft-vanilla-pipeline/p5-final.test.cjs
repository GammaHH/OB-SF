const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const root=path.resolve(__dirname,'../..'), engine='BIO engine/';
const view=require('../../BIO engine/bio_review_decisions_view.js');
const form=require('../../BIO engine/normalized_review_form.js');
const {normalizedSource}=require('../../BIO engine/scripts/lib/normalized-source.cjs');
const registry='BIO-相關介面/BIO Review Decisions.json',page='BIO-相關介面/BIO Recipe Review.md';
const a='slimefun:A',b='slimefun:B',c='slimefun:C';
const batch=(id,input)=>({schema:'OB-SF Normalized Recipe V1',provider_id:'slimefun5',items:[{id,name:id,
    recipes:[{recipeId:'recipe-'+id.slice(-1),machine:'無/手動',output:1,sourceType:'TEST',section:'常規',
        ingredients:input?[{kind:'item',id:input,qty:1}]:[],source:{file:'Setup.java',line:1},status:'REVIEW'}]}]});
function sandbox(t){
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'obsf-return-'));
    t.after(()=>{
        assert.equal(path.dirname(dir),path.resolve(os.tmpdir()));
        assert.ok(path.basename(dir).startsWith('obsf-return-'));
        fs.rmSync(dir,{recursive:true,force:true});
    });
    const read=f=>fs.readFileSync(path.join(dir,f),'utf8');
    const put=(f,x)=>{
        fs.mkdirSync(path.dirname(path.join(dir,f)),{recursive:true});
        fs.writeFileSync(path.join(dir,f),typeof x==='string'?x:JSON.stringify(x));
    };
    const copy=f=>fs.cpSync(path.join(root,f),path.join(dir,f),{recursive:true});
    copy('Recipe Mapping Draft.md');
    const reg={schemaVersion:1,targets:{},revocations:[],normalizedTargets:{}};
    const save=(src,name)=>{
        put(name,src);
        const item=src.items[0];
        reg.normalizedTargets[item.id]={name:item.name,provider_id:src.provider_id,folder:'SF5-原版',reviewed:true,
            fingerprint:normalizedSource(src).fingerprint,recipeId:item.recipes[0].recipeId,sourcePath:name};
    };
    const elements=[];
    const element=(tag,opt={},parent)=>{
        const e={tag,attr:opt.attr||{},text:opt.text,parent,value:'',replaceChildren(){},
            createEl:(tag,opt)=>element(tag,opt,e),addEventListener(k,fn){this[k]=fn},
            setAttribute(){},showModal(){this.visible=true},remove(){this.visible=false},close(){this.visible=false}};
        elements.push(e);return e;
    };
    const doc={body:{appendChild(){}},createElement:tag=>element(tag)};
    const app={vault:{adapter:{getBasePath:()=>dir,read:async f=>read(f)},getAbstractFileByPath:()=>null},
        workspace:{openLinkText:async f=>{app.workspace.activeLeaf={view:{file:{path:f},containerEl:{ownerDocument:doc}}}}}};
    const load=n=>n==='node:child_process'?{execFile:(_,args,options,done)=>
        require(n).execFile(process.execPath,args,options,done)}:require(n);
    return {dir,read,put,copy,reg,save,app,load,elements,element};
}
test('F1 F3 use each recorded source and actual digest; missing, stale and cyclic upstream stay visible',t=>{
    const {dir,put,reg,save,app}=sandbox(t);
    save(batch(a,b),'a.json');save(batch(b,c),'b.json');save(batch(c),'c.json');
    put('unrelated.json',batch(a,c));
    put('開發資料/review/bio-normalized-review.json',{normalized:'unrelated.json'});
    const load=f=>require(f.startsWith(dir)?path.join(root,path.relative(dir,f)):f);
    const row=id=>view.decisionRows(reg).find(x=>x.target===id);
    const audit=r=>view.loadAssessment(app,reg,load)(r);
    const current=row(a);
    assert.ok(audit(current).every(x=>x.state==='VALID'));
    assert.ok(current.verifiedSource.includes(reg.normalizedTargets[a].fingerprint));
    reg.normalizedTargets[b].provider_id='wrong';
    assert.equal(audit(row(a))[0].state,'DEPENDENCY_HOLD');
    reg.normalizedTargets[b].provider_id='slimefun5';
    put('c.json',batch(c,a));
    assert.equal(audit(row(c))[0].state,'STALE_DECISION');
    assert.match(audit(row(a))[0].reason,/A → slimefun:B → slimefun:C → 決策版本過期/);
    save(batch(c,a),'c.json');
    assert.match(audit(row(a))[0].reason,/循環/);
    reg.normalizedTargets[c].sourcePath='absent.json';
    assert.match(audit(row(a))[0].reason,/缺少可核對的來源/);
    delete reg.normalizedTargets[a].sourcePath;
    const missing=row(a);
    assert.equal(audit(missing)[0].state,'HOLD');
    assert.match(missing.verifiedSource,/缺少核准來源路徑/);
    save(batch(a,b),'a.json');
    reg.normalizedTargets[a].stageRecipeIds={early:'removed'};
    assert.equal(audit(row(a))[1].state,'INVALID');
});
test('UI scrollable table wraps evidence and reports stale navigation at the clicked action',async t=>{
    const {reg,save,put,app,element,elements}=sandbox(t);
    save(batch(a,b),'a.json');put(registry,reg);
    await view.renderDecisionSummary(app,{el:element},registry,null);
    assert.ok(elements.some(x=>x.attr.style?.includes('overflow-x:auto')));
    assert.ok(elements.some(x=>x.tag==='td' && x.attr.style?.includes('overflow-wrap:anywhere')));
    const button=elements.find(x=>x.text==='前往配方審核');
    reg.normalizedTargets[a].recipeId='changed';put(registry,reg);
    await button.click();
    assert.match(elements.find(x=>x.parent===button.parent && x.attr.role==='alert').textContent,/決策版本過期/);
});
test('F2 real archived Minecraft decisions reopen through review to Minecraft and Slimefun',async t=>{
    const {put,read,copy,reg,save,app,load,elements}=sandbox(t);
    for(const f of ['BIO engine/scripts','BIO engine/BIO 相關模組','BIO engine/normalized_review_form.js',
        'BIO engine/bio_review_decisions_view.js','參考資料/Minecraft','BIO-相關介面/BIO Collection Mapping Draft.md'])copy(f);
    const original=JSON.parse(fs.readFileSync(path.join(root,registry),'utf8'));
    const mc=['minecraft:acacia_fence','minecraft:acacia_fence_gate'];
    for(const id of mc)reg.targets[id]=original.targets[id];
    save(batch(a,b),'a.json');
    put(registry,reg);
    put(page,reg.targets[mc[0]].recipeReview);
    put('BIO-相關介面/BIO Base Material Review.md',reg.targets[mc[0]].baseReview);
    const next=async id=>{
        const snapshot=read(registry),draft=read(page);
        assert.match(draft,/type: minecraft-recipe-review/);
        const saved=JSON.parse(snapshot);
        const row=view.decisionRows(saved).find(x=>x.target===id && x.kind==='配方');
        await view.navigateReview(app,registry,saved,row,page,load);
        assert.equal(read(registry),snapshot);
        assert.equal(read(page),draft);
        assert.ok(elements.findLast(x=>x.tag==='dialog')?.visible);
        const req=globalThis[Symbol.for('obsf.pendingReviewNavigation')].get(app.vault);
        const dialog=elements.findLast(x=>x.tag==='dialog');
        const confirm=elements.findLast(x=>x.text==='確認退回此項重新審核');
        assert.equal(confirm.parent,dialog);
        await confirm.click();
        const receipt=elements.findLast(x=>x.parent===dialog && x.tag==='p').textContent;
        assert.equal(dialog.visible,false,receipt);
        assert.equal(globalThis[Symbol.for('obsf.pendingReviewNavigation')].has(app.vault),false);
        await assert.rejects(form.confirmReopen(app,req,load),/決策版本過期/);
        return receipt;
    };
    const first=await next(mc[1]);
    assert.match(first,/Reopened Recipe Decision:/);
    assert.match(read(page),/target: minecraft:acacia_fence_gate/);
    assert.ok(JSON.parse(read(registry)).revocations.some(x=>x.target===mc[1]));
    assert.match(await next(a),/REOPENED: slimefun:A/);
    assert.match(read(page),/## slimefun:A/);
    assert.equal(JSON.parse(read(registry)).normalizedTargets[a].reviewed,false);
});

test('Base button invokes bound CLI, retains Preferred, exposes rejection, and reads back after reopening',async t=>{
    const {put,read,copy,reg,save,app,load,elements,element}=sandbox(t);
    for(const f of ['BIO engine/scripts','BIO engine/BIO 相關模組','BIO engine/normalized_review_form.js',
        'BIO engine/bio_review_decisions_view.js','BIO-相關介面/BIO Collection Mapping Draft.md'])copy(f);
    save(batch(a,b),'a.json');
    const record=reg.normalizedTargets[a];
    record.stageRecipeIds={late:record.recipeId};
    record.external=false;record.obtainment='未確認舊說明';
    put(registry,reg);put(page,'renderReviewForm(');
    const open=async()=>{
        const current=JSON.parse(read(registry)),row=view.decisionRows(current)[0];
        await view.navigateReview(app,registry,current,row,'BIO-相關介面/BIO Base Material Review.md',load);
        form.showReturn(app,element('div'),load);
        const input=elements.findLast(x=>x.attr['aria-label']==='BASE 取得方式');
        const confirm=elements.findLast(x=>x.text==='確認並保存 BASE');
        return {input,confirm};
    };
    const first=await open();
    assert.equal(first.input.value,'');
    first.input.value='來源待補充';
    await first.confirm.click();
    assert.match(elements.findLast(x=>x.attr.role==='alert').textContent,/BASE 必須/);
    assert.deepEqual(JSON.parse(read(registry)),reg);
    const good=await open();
    good.input.value='世界採集';
    await good.confirm.click();
    const refreshed=await open();
    assert.equal(refreshed.input.value,'世界採集');
    assert.deepEqual(JSON.parse(read(registry)).normalizedTargets[a],
        {...record,baseAcquisition:{confirmed:true,obtainment:'世界採集'}});
});
