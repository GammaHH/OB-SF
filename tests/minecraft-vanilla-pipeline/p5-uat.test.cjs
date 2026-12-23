'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const reader=require('../../BIO engine/BIO 相關模組/搜尋介面模塊/bio_reader_v4.js');
const base=require('../../BIO engine/p5-identity.json');
const next=require('../../BIO engine/p5-identity-1237.json');
const [rid,route]=Object.entries(base.routes)[0],id=route.output;
function memory(){
    const data=new Map();
    return {data,getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
}
function fixture(){
    const storage=memory(),cat=structuredClone(next);
    const state={bio:'MISSING'},presence=()=>state.bio;
    const open=()=>reader.decisionLog(storage,'HH:',cat,base,presence);
    const old=reader.decisionLog(storage,'HH:',base);
    const review={item:id,recipe_id:rid,bio_existence:'MISSING',recipe_review:'APPROVED',
        localization_review:'APPROVED',identity_review:'APPROVED',display_review:'APPROVED'};
    old.change(id,rid,0,review);
    const mount=()=>{
        const doc={createElement:()=>({children:[],appendChild(x){this.children.push(x)},replaceChildren(){this.children=[]}})};
        const ui=require('../../BIO engine/bio_review_decisions_view.js').mountDecisions(doc.createElement(),doc,open(),cat,presence);
        ui.item.value=id;ui.item.onchange();return ui;
    };
    return {storage,cat,state,open,old,review,mount};
}
test('R5a duplicate stage designation rejects both permutations and preserves explicit choices',()=>{
    const a={key:'a',preferredStages:['s'],ingredients:[]},b={...a,key:'b'};
    const bad={key:'bad',identityError:'BAD',preferred:true,ingredients:[]};
    for(const rows of [[a,b,bad],[bad,b,a]]){
        const pick=saved=>reader.chooseRecipe('p',rows,saved,new Map(),{stage:'s'});
        assert.equal(reader.ambiguousPreferred(rows,'s'),true);
        assert.equal(pick(new Map()),null);
        const saved=new Map([['p','b']]);
        assert.equal(pick(saved).key,'b');assert.equal(saved.get('p'),'b');
        saved.set('p','bad');assert.equal(pick(saved),null);assert.equal(saved.get('p'),'bad');
    }
    assert.equal(reader.chooseRecipe('p',[a,bad],new Map(),new Map(),{stage:'s',stageRouteWouldCycle:()=>true}),null);
    assert.equal(reader.chooseRecipe('p',[{...a,preferred:true},{...b,preferred:true}],new Map(),new Map(),{stage:'s'}),null);
});
test('N1a explicit re-selection after a removed route needs review, confirmation and new identity',()=>{
    const {cat,old,open,mount,storage}=fixture();
    const original=[...storage.data][0];
    delete cat.routes[rid];cat.routes.replacement={...route,qty:2};
    const ui=mount();assert.match(ui.status.textContent,/HOLD/);
    ui.recipe.value='replacement';ui.recipe.onchange();
    ui.ack.checked=true;ui.resolve.onclick();assert.equal(storage.data.size,1);
    for(const box of Object.values(ui.checks))box.checked=true;
    ui.ack.checked=false;ui.resolve.onclick();assert.equal(storage.data.size,1);
    ui.ack.checked=true;ui.resolve.onclick();
    assert.equal(open().read(id).recipe,'replacement');
    assert.equal(storage.getItem(original[0]),original[1]);assert.equal(old.read(id).recipe,rid);
});
test('N1a rechecks source, review and references before resolving a changed inherited decision',()=>{
    const {cat,old,open,review}=fixture(),log=open();
    log.migrate(id,log.read(id).source);old.change(id,null,1);
    const token=log.snapshot(id);assert.equal(log.read(id).status,'HOLD');
    assert.throws(()=>log.resolveHold(id,rid,token,{...review,identity_review:'PENDING'}),/REVIEW_REQUIRED/);
    cat.items[route.inputs[0].id].conflict=true;
    assert.throws(()=>log.resolveHold(id,rid,token,review),/REVIEW_REQUIRED/);
    cat.items[route.inputs[0].id].conflict=false;
    old.change(id,rid,2,review);
    assert.throws(()=>log.resolveHold(id,rid,token,review),/STALE/);
    const resolved=log.resolveHold(id,rid,log.snapshot(id),review);
    assert.equal(resolved.recipe,rid);assert.equal(resolved.status,undefined);
    assert.equal(JSON.parse(resolved.holdHistory).recipe,rid);
    assert.deepEqual(open().read(id),resolved);
});
test('N1b conflict at display or confirmation blocks migration and manual release without writes',()=>{
    const {open,state,storage,mount,review}=fixture(),log=open(),before=[...storage.data];
    const ui=mount(),source=log.read(id).source;
    state.bio='CONFLICT';ui.ack.checked=true;ui.migrate.onclick();
    assert.match(ui.status.textContent,/HOLD/);
    assert.equal(log.read(id).status,'HOLD');
    assert.match(mount().status.textContent,/CONFLICT/);
    assert.throws(()=>log.migrate(id,source));
    assert.throws(()=>log.resolveHold(id,rid,log.snapshot(id),review),/BIO_CONFLICT/);
    assert.deepEqual([...storage.data],before);
    state.bio='PRESENT';assert.equal(log.migrate(id,source).recipe,rid);
});
test('N2 vault, parent and preview are independent on reload and retain legacy and HH keys',()=>{
    const storage=memory(),formal=JSON.stringify(['formal',id]),preview=JSON.stringify(['preview',id]);
    const open=(v='A',p=base.parent)=>reader.analysisStore(storage,v,p);
    const key=n=>'obsf-route-v1:'+n;
    storage.setItem('HH:untouched','previous');
    storage.setItem('obsf:p5:route:v1:A',JSON.stringify([[formal,key(1)],[preview,key(2)]]));
    assert.equal(open().get(formal),key(1));assert.equal(open().get(preview),key(2));
    open('A',next.parent).set(formal,key(3));open('A',next.parent).set(preview,key(4));
    open('B').set(formal,key(5));open('A','future').set(formal,key(6));
    open().set(preview,key(7));
    assert.equal(open().get(formal),key(1));assert.equal(open().get(preview),key(7));
    assert.equal(open('A',next.parent).get(formal),key(3));assert.equal(open('A',next.parent).get(preview),key(4));
    assert.equal(open('B').get(formal),key(5));assert.equal(open('B').has(preview),false);
    assert.equal(open('A','future').get(formal),key(6));
    open().delete(preview);assert.equal(open().has(preview),false);
    assert.equal(storage.getItem('HH:untouched'),'previous');
});
