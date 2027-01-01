'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const {batches,observeResearch,controls}=require('../../BIO engine/SF5-MET/observations.cjs');
const {counts}=require('../../BIO engine/SF5-MET/coverage.cjs');
const {researchId,cost}=require('../../BIO engine/SF5-MET/research.cjs');
test('namespaces and units remain distinct, including true zero',()=>{
    assert.notEqual(researchId('a','same'),researchId('b','same'));
    assert.throws(()=>researchId('a:b','same'));
    assert.notDeepEqual(cost(0,'XP_LEVEL','a'),cost(0,'XP_POINTS','a'));
    assert.equal(cost(3,'addon:token','a').value,3);
    for(const v of [null,undefined,-1,NaN]) assert.throws(()=>cost(v,'XP_LEVEL','a'));
    assert.throws(()=>cost(4,'XP','a'));
});
test('denominators exclude N/A but retain unknowns',()=>{
    const v=counts(['VERIFIED','STATIC','UNKNOWN','UNKNOWN','N/A']);
    assert.equal(v.coveredPct,50); assert.equal(v.verifiedPct,25);
    assert.equal(counts(['N/A']).coveredPct,null);
});
test('two uninterrupted batches vs replenishment, missing tick, partial and negative controls',()=>{
    const rows=Array.from({length:6},(_,i)=>({mcTick:100+i*7,phase:['START','PROGRESS','FINISH'][i%3],
        before:{operationId:String(Math.floor(i/3))},after:{operationId:String(Math.floor(i/3))},
        inventoryChanged:true,delta:i%3?4:0,interference:false}));
    const opts={intervalMC:7,isolated:true};
    const data=batches(rows,opts);
    assert.deepEqual(data.intervals,[7,7,7,7,7]);
    assert.equal(data.completed[1].startToFinishMC,14);
    assert.equal(data.completed[1].finishIntervalMC,21);
    assert.equal(data.completed[0].batchJ,8);
    for(const change of [{mcTick:null},{interference:true},{delta:-2},{inventoryChanged:false}]) {
        const altered=structuredClone(rows);
        Object.assign(altered[0],change);
        assert.equal(batches(altered,opts).completed[0].batchJ,null);
    }
    assert.equal(batches(rows,{}).completed[0].batchJ,null);
    assert.equal(batches(rows.slice(0,5),opts).completed[0].batchJ,null);
    const state={available:true,active:false};
    const quiet={phase:'OTHER',delta:0,interference:false,inventoryChanged:false,before:state,after:state};
    assert.deepEqual(controls({NO_INPUT:[quiet],NO_POWER:[{...quiet,delta:1}]}),
        {NO_INPUT:'UNCHANGED',NO_POWER:'REVIEW',OUTPUT_BLOCKED:'NOT RUN'});
});
test('shared group requires distinct items, controlled survival XP and evidence',()=>{
    const g={id:'slimefun:better_electric_furnace',enabled:true,value:20,unit:'XP_LEVEL',items:['ii','iii']};
    const met={groups:[g],researching:true},record={item:'ii',other:'iii',id:g.id,levelsBefore:30,levelsAfter:10,
        survival:true,noOtherXpChanges:true,unlockedBefore:false,unlockedAfter:true,secondUnlocked:true,evidence:'fixture'};
    assert.equal(observeResearch(met,record).observed.value,20);
    for(const change of [{other:'ii'},{levelsAfter:11},{secondUnlocked:false},{survival:false},{evidence:null}])
        assert.throws(()=>observeResearch(met,{...record,...change}));
});
