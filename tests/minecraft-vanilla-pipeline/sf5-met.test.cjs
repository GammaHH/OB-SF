'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const met=require('../../BIO engine/SF5-MET/contract.cjs');
const {extract}=require('../../BIO engine/SF5-MET/probe.cjs');
const reader=require('../../BIO engine/BIO 相關模組/搜尋介面模塊/bio_reader_v4.js');
const {renderNormalizedReview}=require('../../BIO engine/scripts/lib/normalized-source.cjs');
const commit='3d284a62778991708f69274e4830c464e4aa8589', machineId='slimefun:ELECTRIC_FURNACE';
const machines={[machineId]:{enabled:true,version:commit,model:'AContainer@'+commit,status:'STATIC_PROVEN',
    config:'f6300aed9b21a53644505b860c9f4a4c5bfdd5bc42842f96671397989159bfe6',
    speed:1,consumption:2,intervalMC:7,intervalEvidence:'synthetic',domain:'SF_TICK'}};
const recipe={recipeId:'recipe-a',machineId,output:1,sourceType:'TEST',source:{commit,file:'fixture',line:1},
    ingredients:[{id:'minecraft:rabbit',qty:1}],machineEvidence:{seconds:4}};
const item={id:'minecraft:cooked_rabbit',recipes:[recipe]};
test('furnace model, zero and missing evidence',()=>{
    assert.deepEqual([8,4,2].map((n,i)=>met.container(n,[2,3,5][i]).batchJ),[18,15,15]);
    assert.equal(met.container(0,0).debits,1);
    assert.throws(()=>met.container(2,null));
    assert.equal(met.measure(0).state,'UNKNOWN');
    assert.equal(met.measure(0,'proof').state,'PROVEN_ZERO');
    assert.equal(met.measure(null,'manual','NOT_APPLICABLE').state,'NOT_APPLICABLE');
    assert.equal(met.measure(null,'other','UNSUPPORTED').state,'UNSUPPORTED');
    for(const change of [{intervalMC:null},{config:'other'},{consumption:null},{speed:0},{model:'custom'}])
        assert.equal(met.normalize(item.id,recipe,{[machineId]:{...machines[machineId],...change}}).gate,'HOLD');
});
test('Decision, Preview, V4, SCAN and immutable candidate',()=>{
    const id='slimefun:test',unit='XP_LEVEL',db={machines,links:[{machineId,recipeId:'recipe-a',ticks:8}],
        research:{commit,byItem:{[item.id]:[id],[machineId]:[id]},groups:{
            [id]:{id,items:[item.id,machineId],registered:{value:20,unit},
                effective:{value:15,unit,evidence:'test'},observed:null}}}};
    const row=met.normalize(item.id,recipe,machines,db);
    const unbound=structuredClone(db);
    delete unbound.research.byItem[machineId];
    const missingResearch=met.normalize(item.id,recipe,machines,unbound);
    assert(missingResearch.reasons.includes('research'));
    assert.equal(missingResearch.gate,'HOLD');
    const unknownVersion=met.normalize(item.id,recipe,{[machineId]:{...machines[machineId],version:'UNKNOWN'}},db);
    assert(unknownVersion.reasons.includes('machine/config'));
    assert.equal(unknownVersion.gate,'HOLD');
    const noCost=structuredClone(db);
    noCost.research.groups[id].effective=null;
    const guarded={...recipe,machineEvidence:{seconds:4,guards:[{selected:true,condition:{
        name:'isAtLeast',args:[{name:'MinecraftVersion.MINECRAFT_1_17'}]}}]}};
    for(const [code,value] of [
        ['research',met.normalize(item.id,recipe,machines,noCost)],
        ['ticker',met.normalize(item.id,recipe,{[machineId]:{...machines[machineId],intervalMC:null}},db)],
        ['registrationGuard',met.normalize(item.id,guarded,machines,db)]
    ]){
        assert(value.reasons.includes(code),code);
        assert.equal(value.gate,'HOLD');
    }
    assert.equal(row.metrics.cycleMCTicks,70);
    const review=renderNormalizedReview({items:[item],provider_id:'slimefun5',source:{commit},fingerprint:'fixture'}, {},{met:db});
    assert.match(review,/20 XP_LEVEL.*15 XP_LEVEL/);
    assert.match(review,/18 J/);
    const body=['---','updated: old','level: 10','---','# 合成/取得','### 常規','<!-- preferred -->',
        '- **生產設備**：(Machine:: [[電動熔爐]])','- [item:: [[兔肉]]] (qty:: 1)','- [output:: 1]',
        '<!-- obsf:source-recipe recipe-a -->',met.marker([row]),'<!-- obsf:source-machine '+machineId+' -->'].join('\n');
    const preview={body:body.replace('updated: old','updated: new'),publication:{decision:'recipe-a',itemId:item.id,config:row.config}};
    const scan=()=>met.scan(preview,item,machines,'recipe-a',reader,body,db);
    const validate=(b,dbArg=db,decision='recipe-a')=>met.scan({body:b,publication:{...preview.publication,decision}},
        item,machines,'recipe-a',reader,b,dbArg);
    assert.throws(()=>validate(body,db,'other'),/MET HOLD/);
    assert.throws(()=>validate(body.replace('<!-- preferred -->','')),/MET HOLD/);
    assert.throws(()=>met.scan(preview,item,machines,'recipe-a',reader,body.replace('level: 10','level: 11'),db),/MET drift/);
    const held=structuredClone(db);
    held.links[0].scope='ORDERED_ID_QTY_ONLY';
    const heldRow=met.normalize(item.id,recipe,machines,held);
    assert.equal(heldRow.gate,'HOLD');
    assert.throws(()=>validate(body.replace(met.marker([row]),met.marker([heldRow])),held),/MET HOLD/);
    const alias=structuredClone(db);
    alias.research.groups[id].storageAlias=true;
    assert(met.normalize(item.id,recipe,machines,alias).reasons.includes('researchStorageAlias'));
    const tag=met.marker([row]);
    const stale=structuredClone(row);
    stale.metrics.batchJ++;
    assert.throws(()=>validate(body.replace(tag,met.marker([stale]))),/MET HOLD/);
    for(const invalid of [tag+'\n'+tag,met.marker([{...row,recipeId:'other'}]),met.marker([{...row,machineId:'slimefun:OTHER'}])])
        assert(reader.parseBIO(body.replace(tag,invalid)).diagnostics.length);
    const manual='slimefun:MAGIC_WORKBENCH';
    const m={...machines[machineId],model:'INTERACTION',delay:60,energy:'NOT_APPLICABLE',evidence:'fixture'};
    assert.equal(met.normalize(item.id,{...recipe,machineId:manual},{[manual]:m}).metrics.overflowDelayMCTicks,0);
    const ticket=scan(),approved=preview.body;
    const bio=JSON.parse(JSON.stringify(met.candidateBIO(ticket)));
    assert.deepEqual(met.readBIO(bio,reader).rows,[row]);
    const badMachine=structuredClone(bio);
    badMachine.references.machines[machineId].speed++;
    assert.throws(()=>met.readBIO(badMachine,reader),/machine drift/);
    const fs=require('node:fs'),path=require('node:path'),dir=met.publishIsolated(ticket);
    try {
        const copy=JSON.parse(fs.readFileSync(path.join(dir,'references.json')));
        copy.body=fs.readFileSync(path.join(dir,'candidate.md'),'utf8').replace('updated: new','created: old\nupdated: later');
        assert.deepEqual(met.readBIO(copy,reader).rows,[row]);
        assert.throws(()=>met.readBIO({...copy,body:copy.body.replace('preferred','tampered')},reader),/BIO drift/);
        assert.throws(()=>met.readBIO({...copy,body:copy.body.replace('updated:', 'updated: old\nupdated:')},reader),/duplicate/);
        assert.throws(()=>met.publishIsolated({}),/scan required/);
    } finally {
        for(const file of ['candidate.md','references.json'])fs.unlinkSync(path.join(dir,file));
        fs.rmdirSync(dir);
    }
    assert.equal(Object.keys(bio.references.groups).length,1);
    bio.references.groups[id].effective.value=0;
    assert.throws(()=>met.readBIO(bio,reader),/research drift/);
    assert.throws(()=>met.scan(preview,item,machines,'recipe-a',reader,body),/HOLD/);
    assert.deepEqual(reader.parseBIO(body).recipes[0].machineMetrics,[row]);
    preview.body=body.replace('qty:: 1','qty:: 2');
    assert.throws(scan,/drift/);
    assert.equal(met.publishCandidate(ticket),approved);
    assert.throws(()=>met.publishCandidate({}));
    preview.body=body;
    assert.throws(()=>met.scan(preview,item,{},'recipe-a',reader,body),/HOLD/);
    assert.ok(reader.parseBIO(body.replace('obsf:met ','obsf:met %')).diagnostics.length);
});
test('player charge is not batch consumption',()=>{
    const r=met.processRecord({timing:{trigger:'PLAYER_CLICK'},source:{file:'A',line:1},
        requiredCharge:20000,chargeAfterCraft:0},'addon','/processes/1');
    assert.equal(r.family,'PLAYER_TRIGGER');
    assert.equal(r.energy.remaining.state,'PROVEN_ZERO');
    assert.equal(r.energy.perTick.state,'UNKNOWN');
    assert.equal(r.gate,'HOLD');
});
test('probe detects replenishment and missing pairs',()=>{
    const b={kind:'execution-before',executionId:'a',deviceScopeId:'s',machineId,operation:{available:true,active:false},charge:2};
    const e={...b,kind:'execution-after',charge:4,operation:{available:true,active:true}};
    const row=Object.values(extract([b,e]).scopes)[0][0];
    assert.equal(row.phase,'START'); assert.equal(row.interference,true);
    assert.throws(()=>extract([b])); assert.throws(()=>extract([b,{...e,deviceScopeId:'z'}]));
});
