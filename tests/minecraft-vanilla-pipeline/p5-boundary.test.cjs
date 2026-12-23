'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../..');
const view=require('../../BIO engine/bio_review_decisions_view.js');
const form=require('../../BIO engine/normalized_review_form.js');
const reader=require('../../BIO engine/BIO 相關模組/搜尋介面模塊/bio_reader_v4.js');
const catalog=require('../../BIO engine/p5-identity.json');
const id='minecraft:bone_meal';
const ids=Object.keys(catalog.routes).filter(k=>catalog.routes[k].output===id);
const adapter={read:async file=>fs.readFileSync(path.join(root,file),'utf8'),getBasePath:()=>'/isolated'};
const doc={createElement:()=>({children:[],appendChild(x){this.children.push(x)},replaceChildren(){this.children=[]}})};
const dv={pages:()=>({array:()=>[]})};
function setup(){
    const m=new Map(),storage={getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)};
    const open=()=>view.candidateContext({vault:{adapter}},dv,undefined,storage);
    const mount=async()=>{
        const c=await open();
        const ui=view.mountDecisions(doc.createElement(),doc,c.log,c.catalog,c.presence,c.canonicalEntry);
        ui.item.value=id;ui.item.onchange();
        return ui;
    };
    return {open,mount,storage};
}
function save(ui,rid){
    ui.recipe.value=rid;
    for(const check of Object.values(ui.checks))check.checked=true;
    ui.ack.checked=true;ui.save.onclick();
}
test('Route Decision reopens saved drafts and previews persisted recipe independently of V4 and unsaved controls',async()=>{
    const {mount,storage,open}=setup();
    const ui=await mount();save(ui,ids[0]);
    const reopened=await mount();reopened.recipe.value=ids[1];reopened.preview.onclick();
    assert.ok(reopened.result.textContent.includes(ids[0]));
    assert.ok(!reopened.result.textContent.includes(ids[1]));
    reopened.back.onclick();assert.equal(reopened.result.textContent,'');
    const analysis=reader.analysisStore(storage,'/isolated',catalog.parent);
    const owner=JSON.stringify(['formal',id]);
    analysis.set(owner,'other');
    assert.equal((await open()).log.read(id).recipe,ids[0]);
    save(reopened,ids[1]);assert.equal(analysis.get(owner),'other');
    reopened.ack.checked=true;reopened.revoke.onclick();reopened.preview.onclick();
    assert.match(reopened.result.textContent,/尚未保存/);
    const search=fs.readFileSync(path.join(root,'黏液科技DB 搜尋介面V4.md'),'utf8');
    assert.doesNotMatch(search,/mountDecisions|decisionLog|obsf:p5:decision|bio_review_decisions_view|HH 候選選方/);
    assert.equal(reader.mountDecisions,undefined);
});
test('Recipe Review import is scoped by parent, item, route and revision, including ABA changes',async()=>{
    const {open,mount}=setup(),ui=await mount();save(ui,ids[0]);
    const c=await open();
    const opened={parent:catalog.parent,itemToken:Buffer.from(id).toString('base64url'),recipes:ids.map(id=>({id}))};
    const bind=x=>form.bindCandidate({...opened,...x},id,c,view.readCandidate);
    for(const x of [{parent:'wrong'},{itemToken:'wrong'},{recipes:[]}])assert.throws(()=>bind(x),/STALE_DECISION/);
    const bound=bind({});bound.verify(ids[0]);
    assert.throws(()=>bound.verify(ids[1]),/STALE_DECISION/);
    save(ui,ids[1]);save(ui,ids[0]);assert.throws(()=>bound.verify(ids[0]),/STALE_DECISION/);
    assert.throws(()=>view.readCandidate({...c,presence:()=>'CONFLICT'},id),/BIO_CONFLICT/);
});
test('BIO Preview requires reviewed route, no write flag, and rechecks after async generation',async()=>{
    const {open,mount}=setup(),ui=await mount(),c=await open();save(ui,ids[0]);
    const registry={normalizedTargets:{[id]:{reviewed:true,recipeId:ids[0],sourcePath:'registry.json',fingerprint:'f'}}};
    const output={dryRun:true,fingerprint:'f',reviewedRoutes:[{canonicalId:id,recipeId:ids[0]}]};
    const run=args=>{
        assert.deepEqual(args,['preview','--normalized=registry.json','--target='+id,'--candidate-recipe='+ids[0],'--candidate-parent='+catalog.parent]);
        return output;
    };
    assert.equal(await view.previewReviewed(c,id,registry,run),output);
    await assert.rejects(view.previewReviewed(c,id,{},run),/重新計算/);
    await assert.rejects(view.previewReviewed(c,id,registry,()=>({...output,dryRun:false})),/STALE/);
    await assert.rejects(view.previewReviewed(c,id,registry,args=>{save(ui,ids[1]);return run(args)}),/STALE/);
});
