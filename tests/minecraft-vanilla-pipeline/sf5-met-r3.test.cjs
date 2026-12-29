'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {analyze}=require('../../BIO engine/SF5-MET/sample.cjs');
const {resolve,indexStorage,reload}=require('../../BIO engine/SF5-MET/research.cjs');
const {xp}=require('../../BIO engine/SF5-MET/production.cjs');
function capture(){
    const events=[];
    for(let i=0;i<6;i++)for(const before of [true,false]){
        const j=i%3,active=before?j>0:j<2;
        events.push({kind:before?'execution-before':'execution-after',deviceScopeId:'A',location:'world-1',
            executionId:'call'+i,machineId:'ELECTRIC_FURNACE',mcTick:5+i*5,charge:100-4*(Math.floor(i/3)*2+(before?Math.max(0,j-1):j)),
            inventory:{available:true,contents:[before?0:1]},
            operation:{available:true,active,operationId:active?'op'+Math.floor(i/3):null,getProgress:before?j-1:j}});
    }
    return {trace:{truncated:false,failures:0,sessionId:'s',events},
        registry:{items:[{id:'ELECTRIC_FURNACE',addon:'Slimefun',enabled:true,runtimeConfiguration:{getSpeed:1}}],
            met:{intervalMC:5}},window:{scenario:'BASELINE',afterMC:0,throughMC:30}};
}
test('time windows exclude unrelated devices, incomplete pairs and replenishment',()=>{
    const c=capture();
    const s=analyze(c).scopes[0];
    assert.equal(s.observedIntervalMC,5);
    assert.equal(s.measurements.completed[1].finishIntervalMC,15);
    assert.equal(s.measurements.completed[0].startToFinishMC,10);
    assert.equal(s.measurements.completed[0].netDeltaJ,8);
    assert.equal(s.measurements.completed[0].batchJ,null);
    c.trace.events[3].charge=110;
    assert(analyze(c).scopes[0].measurements.issues.includes('POWER_UNCERTAIN'));
    c.trace.events.pop();
    assert.throws(()=>analyze(c),/incomplete/);
    c.trace.truncated=true;
    assert.throws(()=>analyze(c),/invalid sample/);
});
test('research absence needs explicit evidence and storage aliases survive reload',()=>{
    const c=capture(),g={id:'addon:shared',numericId:173,enabled:true,items:['slimefun:ELECTRIC_FURNACE'],unit:'XP_LEVEL',value:14};
    c.window.scenario='SHARED_UNLOCK';
    c.registry.met={intervalMC:5,researching:true,groups:[g]};
    const item=c.registry.items[0];
    item.metResearch={state:'NONE'};
    assert.throws(()=>analyze(c),/false exemption/);
    item.metResearch={...g,state:'BOUND',unit:'XP_POINTS'};
    assert.throws(()=>analyze(c),/mismatch/);
    item.metResearch.unit='XP_LEVEL';
    assert.equal(analyze(c).observed,null);
    const r={groups:{a:{id:'a',numericId:173,items:['i']},b:{id:'b',numericId:173,items:['j']}},
        byItem:{i:['a']},history:{i:[{id:'a'}]}};
    indexStorage(r);
    assert.deepEqual(reload(r,[173],['a','b']),['a','b']);
    let result;
    assert.doesNotThrow(()=>{result=resolve(r,['i'],{enabled:true,evidence:'fixture',groups:{a:{enabled:true}}});});
    assert.equal(result.bindings[0].state,'STORAGE_ALIAS');
    assert.deepEqual(result.costs,[]);
});
test('production XP does not inherit research costs or guess unbound values',()=>{
    assert.equal(xp().output.state,'UNKNOWN');
    const p={provider:'dynatech',machineId:'slimefun:MOB_SIMULATION_CHAMBER',mechanism:'RANDOM_GENERATION',
        inputs:[{id:'slimefun:VEX_DATA_CARD',consumed:false}],evidence:['SOURCE_VERIFIED','JAR_SOURCE_PARITY_VERIFIED'],
        parameters:{energyPerTick:450},raw:{ticks:20},conditions:['每次產出累積 2 XP']};
    assert.doesNotThrow(()=>xp(p));
    assert.equal(xp(p).input.state,'NOT_APPLICABLE');
    assert.equal(xp(p).output.unit,'XP_POINTS');
    assert.equal(xp(p).output.value,2);
    p.parameters.energyPerTick=0;
    assert.deepEqual(xp(p).output,{state:'UNKNOWN'});
});
