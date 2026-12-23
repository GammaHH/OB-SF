const test=require('node:test'),assert=require('node:assert/strict');
const view=require('../../BIO engine/bio_review_decisions_view.js');
const form=require('../../BIO engine/normalized_review_form.js');
const {inspectNormalizedReview}=require('../../BIO engine/scripts/lib/normalized-review-dependencies.cjs');
const page='BIO-相關介面/BIO Recipe Review.md';
const key='BIO-相關介面/BIO Review Decisions.json';
const target='slimefun:A';
function fixture(){
    const registry={normalizedTargets:{[target]:{recipeId:'A1',reviewed:true,fingerprint:'v1',
        stageRecipeIds:{early:'A2',mid:'A3',late:'A4'}}},revocations:[{target,key:'old',previousValue:'A0'}]};
    const files={[key]:JSON.stringify(registry),[page]:'renderReviewForm(app) 原始草稿'};
    const links=[],nodes=[];
    const createEl=(tag,opts={})=>{
        const el={tag,text:opts.text,value:'',createEl,replaceChildren(){},addEventListener(k,f){this[k]=f}};
        nodes.push(el);return el;
    };
    const app={vault:{adapter:{read:async path=>files[path]},getAbstractFileByPath:()=>null},
        workspace:{openLinkText:async(...args)=>links.push(args)}};
    const button=text=>nodes.find(n=>n.text===text);
    return {app,files,registry,nodes,links,createEl,button,row:view.decisionRows(registry).find(r=>r.adapter==='normalized')};
}
test('Decisions renders read-only history and stages. Navigation and cancellation leave all storage intact',async()=>{
    const {app,files,nodes,links,createEl,button}=fixture();
    const before=JSON.stringify(files);
    await view.renderDecisionSummary(app,{el:createEl},key,()=>assert.fail('no executable'));
    assert.deepEqual(nodes.filter(n=>n.tag==='th').map(n=>n.text),['物品／目標','類型／資料夾','階段','審核']);
    assert.ok(!nodes.some(n=>n.tag==='td' && /A[0-4]|v1/.test(n.text)));
    assert.deepEqual(nodes.filter(n=>n.tag==='button').map(n=>n.text),['詳細資訊','前往配方審核','前往審核（Base）','詳細資訊']);
    const more=nodes.filter(n=>n.text==='詳細資訊');
    more[0].click();
    assert.ok(nodes.some(n=>n.textContent?.includes('前期 A2') && n.textContent.includes('中期 A3') && n.textContent.includes('後期 A4')));
    more[1].click();
    assert.ok(nodes.some(n=>n.textContent?.includes('A0')));
    await button('前往配方審核').click();
    assert.deepEqual(links,[[page,'',true]]);
    assert.equal(form.showReturn(app,createEl('div'),()=>{}),true);
    await button('取消並返回決策總覽').click();
    assert.equal(form.showReturn(app,createEl('div'),()=>{}),false);
    assert.equal(JSON.stringify(files),before);
});
test('Decision return rejects drift on both sides of navigation and consumes confirmation only once',async()=>{
    const {app,files,row,registry}=fixture();
    const open=()=>view.navigateReview(app,key,registry,row);
    const state=()=>globalThis[Symbol.for('obsf.pendingReviewNavigation')].get(app.vault);
    const original=files[key];
    await open();const stale=state();
    files[key]=original.replace('A1','A5');
    let calls=0;
    const confirm=request=>form.confirmReopen(app,request,null,async()=>{calls++;return {reopened:true,status:'ok'}});
    await assert.rejects(open(),/決策版本過期/);
    await assert.rejects(confirm(stale),/決策版本過期/);
    files[key]=original;
    files[page]+='改動';
    await assert.rejects(confirm(stale),/草稿已變更/);
    await open();const current=state();
    await assert.rejects(confirm(stale),/決策版本過期/);
    assert.equal(calls,0);
    assert.equal(await confirm(current),'ok');
    await assert.rejects(confirm(current),/決策版本過期/);
    assert.equal(calls,1);
});
const index={documents:[],inventory:{entries:[],get:()=>({presence:'MISSING'})}};
const item=(name,...inputs)=>({id:'slimefun:'+name,recipes:inputs.map((input,i)=>({
    recipeId:name+i,machine:'無/手動',ingredients:input?[{kind:'item',id:'slimefun:'+input,qty:1}]:[]
}))});
function graph(){
    const source={fingerprint:'v',items:[item('A','B','D'),item('B','C'),item('C',null,'A'),item('D',null)]};
    const d=Object.fromEntries(source.items.map(i=>[i.id,{recipeId:i.recipes[0].recipeId,fingerprint:'v',reviewed:true}]));
    const report=(id='A')=>view.assessment({target:'slimefun:'+id},{normalizedTargets:d},source,index,inspectNormalizedReview);
    return {d,report,source};
}
test('Only selected stage and transitive consumers are held. Repair clears impact without overwriting decisions',()=>{
    const {d,report}=graph();
    d[target].stageRecipeIds={late:'A1'};
    d['slimefun:C'].stageRecipeIds={early:'gone',late:'gone'};
    const before=JSON.stringify(d);
    assert.equal(report('C')[1].state,'INVALID');
    const result=report();
    assert.deepEqual(result.map(x=>x.state),['VALID','DEPENDENCY_HOLD','VALID','VALID']);
    assert.match(result[1].reason,/slimefun:A → slimefun:B → slimefun:C → 已失效 gone/);
    assert.equal(JSON.stringify(d),before);
    delete d['slimefun:C'].stageRecipeIds;
    assert.ok(report().every(x=>x.state==='VALID'));
    d['slimefun:C'].reviewed=false;
    assert.equal(report()[0].state,'DEPENDENCY_HOLD');
    assert.equal(report()[3].state,'VALID');
});
test('Cycles, unknown sources and stale parents never silently pass or spread to unrelated routes',()=>{
    const {d,report}=graph();
    d['slimefun:C'].recipeId='C1';
    assert.match(report()[0].reason,/循環/);
    assert.equal(report('D')[0].state,'VALID');
    d['slimefun:C'].fingerprint='old';
    assert.equal(report('C')[0].state,'STALE_DECISION');
    assert.match(report()[0].reason,/決策版本過期/);
    assert.equal(view.assessment({target},{normalizedTargets:d},null)[0].state,'HOLD');
});

test('Actual registry and historical Base revocations without a target remain readable and cannot reopen',async()=>{
    const real=require('../../BIO-相關介面/BIO Review Decisions.json');
    const registry={...real,revocations:[...real.revocations,
        {target:null,kind:'base-item',key:'minecraft:sample',previousValue:'minecraft:sample',status:'ACTIVE'}]};
    const before=JSON.stringify(registry);
    const rows=view.decisionRows(registry);
    const history=rows.filter(r=>r.adapter==='history');
    assert.equal(history.length,registry.revocations.length);
    const base=history.find(r=>r.target==='minecraft:sample');
    assert.ok(base);
    await assert.rejects(view.navigateReview({},key,registry,base),/歷史紀錄/);
    assert.equal(JSON.stringify(registry),before);
});
