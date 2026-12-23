'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const reader=require('../../BIO engine/BIO 相關模組/搜尋介面模塊/bio_reader_v4.js');
const baseline=require('../../BIO engine/p5-identity.json');
const candidate=require('../../BIO engine/p5-identity-1237.json');
const adapter={read:name=>fs.readFileSync(path.join(root,name),'utf8')};
const [rid,route]=Object.entries(baseline.routes)[0];
const id=route.output;
function setup(){
    const data=new Map();
    const storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
    const open=(cat=candidate,prior=cat===baseline?undefined:baseline)=>reader.decisionLog(storage,'vault:',cat,prior,()=> 'MISSING');
    const review={item:id,recipe_id:rid,bio_existence:'MISSING',recipe_review:'APPROVED',
        localization_review:'APPROVED',identity_review:'APPROVED',display_review:'APPROVED'};
    open(baseline).change(id,rid,0,review);
    return {data,open,review};
}
test('C-R5 quarantine only affected routes and never redirect a selected bad route',()=>{
    const good={key:'good',ingredients:[]},bad={key:'bad',identityError:'AMBIGUOUS_SOURCE',ingredients:[]};
    const saved=new Map([['page','bad']]);
    const pick=(routes,choices=new Map(),opts)=>reader.chooseRecipe('page',routes,choices,new Map(),opts);
    assert.equal(pick([bad,good]).key,'good');
    assert.equal(pick([{...bad,preferred:true},good]),null);
    assert.equal(pick([good,{...bad,preferredStages:['a']}],new Map(),{stage:'a'}),null);
    assert.equal(pick([good,bad],saved),null);
    assert.equal(saved.get('page'),'bad');
    assert.equal(pick([bad]),null);
});
test('C-I1 and C-I2 pinned parent pair, full links and distinct chains',async()=>{
    const base=await reader.loadCatalog(adapter);
    const next=await reader.loadCatalog(adapter,candidate.parent);
    assert.equal(Object.keys(base.routes).length,1213);
    assert.equal(Object.keys(next.routes).length,1237);
    for(const [key,r] of Object.entries(base.routes))assert.deepEqual(next.routes[key],r);
    for(const cat of [base,next]){
        assert.equal(cat.lookup['鐵鏈'],'minecraft:iron_chain');
        assert.equal(cat.lookup['鎖鏈'],'minecraft:chain');
        assert.equal(cat.items['minecraft:iron_chain'].target,'MC-物品資料庫/鐵鏈');
        assert.equal(cat.items['minecraft:chain'].target,null);
        assert.equal(cat.items['slimefun:CHAIN'].localization,'鋼鏈');
    }
    for(const row of require('../fixtures/p5-armor.json')){
        assert.equal(next.routes[row.id].output,row.output);
        assert.equal(next.items[row.output].display,row.display);
        assert.equal(next.lookup[row.display.toLowerCase()],row.output);
    }
    assert.equal(next.lookup['仙人掌'],'minecraft:cactus');
    await assert.rejects(reader.loadCatalog(adapter,'sha256:unknown'),/CATALOG_DRIFT/);
    await assert.rejects(reader.loadCatalog({read:n=>adapter.read(n.replace('-1237',''))},candidate.parent),/CATALOG_DRIFT/);
    const text=JSON.stringify({...next,routes:base.routes});
    const digest=require('node:crypto').createHash('sha256').update(text).digest('hex');
    await assert.rejects(reader.loadCatalog({read:n=>n.endsWith('.json')?text:digest},candidate.parent),/CATALOG_DRIFT/);
});
test('N1 explicit migration after 24 unrelated additions, restart and revoke preserve original',()=>{
    const {data,open}=setup();
    const original=[...data][0],log=open(),pending=log.read(id);
    assert.equal(pending.status,'MIGRATION_REQUIRED');
    assert.equal(pending.recipe,rid);
    assert.equal(data.size,1);
    assert.throws(()=>log.change(id,null,1),/STALE/);
    assert.equal(log.migrate(id,pending.source).recipe,rid);
    assert.equal(open().read(id).recipe,rid);
    assert.throws(()=>log.migrate(id,pending.source),/STALE/);
    open().change(id,null,2);
    assert.equal(open().read(id).recipe,null);
    assert.equal(data.get(original[0]),original[1]);
    assert.equal(open(baseline).read(id).recipe,rid);
});
for(const [label,mutate] of Object.entries({
    removed:c=>delete c.routes[rid],
    quantity:c=>c.routes[rid].qty++,
    ingredient:c=>c.routes[rid].inputs[0].qty++,
    semantics:c=>c.routes[rid].condition='different',
    conflict:c=>c.items[id].conflict=true,
    duplicateTarget:c=>c.items['minecraft:iron_chain'].target=c.items[id].target,
    parent:c=>c.parent='wrong'
}))test('N1 HOLD '+label,()=>{
    const {data,open,review}=setup(),before=[...data],next=structuredClone(candidate);
    mutate(next);
    const log=open(next);
    assert.equal(log.read(id).status,'HOLD');
    assert.throws(()=>log.change(id,rid,0,review),/STALE/);
    assert.throws(()=>log.migrate(id,before[0][1]),/STALE/);
    assert.deepEqual([...data],before);
});
test('N1 rejects wrong source parent and concurrent updates before and after confirmation',()=>{
    const {data,open}=setup(),[key,original]=[...data][0];
    const log=open(),pending=log.read(id);
    data.set(key,JSON.stringify({...JSON.parse(original),parent:candidate.parent}));
    assert.equal(log.read(id).status,'HOLD');
    assert.throws(()=>log.migrate(id,pending.source),/STALE/);
    data.set(key,original);
    log.migrate(id,pending.source);
    open(baseline).change(id,null,1);
    assert.equal(open().read(id).status,'HOLD');
});
test('N1 UI requires explicit confirmation and keeps removed routes visible',()=>{
    const {open}=setup();
    const mount=cat=>{
        const doc={createElement:()=>({children:[],appendChild(x){this.children.push(x)},replaceChildren(){this.children=[]}})};
        const ui=require('../../BIO engine/bio_review_decisions_view.js').mountDecisions(doc.createElement(),doc,open(cat),cat,()=> 'MISSING');
        assert.ok(ui.item.children.some(x=>x.value===id));
        ui.item.value=id;ui.item.onchange();return ui;
    };
    const missing=structuredClone(candidate);
    for(const [key,row] of Object.entries(missing.routes))if(row.output===id)delete missing.routes[key];
    assert.match(mount(missing).status.textContent,/HOLD/);
    const ui=mount(candidate);
    ui.migrate.onclick();assert.equal(open().read(id).status,'MIGRATION_REQUIRED');
    ui.ack.checked=true;ui.migrate.onclick();
    assert.match(mount(candidate).status.textContent,/已保存/);
});
