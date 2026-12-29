'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {readBundle,analyze}=require('./sample.cjs');
const {digest}=require('./contract.cjs');
function checkBatch(rows,start,ends,i,debit,expected,t){
    assert.equal(debit,(expected+1)*t.cost);
    if(i)assert.equal(rows.indexOf(start),rows.indexOf(ends[0])+1);
}
function verify(fixture,input){
    const {registry,trace,window}=input;
    const sample=analyze(input);
    assert.equal(fixture.intervalMC,registry.met.intervalMC);
    assert.equal(sample.scopes.length,6);
    assert.equal(new Set(fixture.fixtures.map(t=>t.location)).size,6);
    assert.equal(window.afterMC,fixture.start);
    assert.equal(window.throughMC,fixture.end-1);
    const state={session:trace.sessionId,gate:'HOLD',intervalMC:fixture.intervalMC,devices:[],research:{},secondary:[]};
    for(const t of fixture.fixtures){
        const s=sample.scopes.find(x=>JSON.parse(x.key)[3]===t.location);
        assert.equal(JSON.parse(s.key)[1],t.id);
        const rows=s.rows;
        const expected=Math.floor(8/t.speed);
        assert.equal(t.cost,s.configuration.getEnergyConsumption);
        assert.equal(t.speed,s.configuration.getSpeed);
        assert.equal(rows[0].charge[0],t.initialCharge);
        const report={scenario:t.scenario,id:t.id,speed:t.speed,callbackGapsMC:s.measurements.intervals,
            callbacks:rows.length,batches:[],state:'OBSERVED'};
        const recovery=t.scenario==='NO_POWER_RESTORE',blocked=t.scenario==='BLOCKED_UNBLOCK';
        const slot=(inventory,indices,material)=>indices.reduce((sum,j)=>{
            const item=inventory[j];
            if(!item)return sum;
            assert.equal(item.material,'minecraft:'+material);
            return sum+item.amount;
        },0);
        assert.equal(rows.length,42);
        assert(report.callbackGapsMC.every(x=>x>0));
        assert.equal(rows.filter(r=>r.interference).length,recovery?1:0);
        for(const r of rows){
            assert.notEqual(r.phase,'UNKNOWN');
            assert.equal(r.delta,['FINISH','PROGRESS'].includes(r.phase)?t.cost:0);
            if(r.interference)assert(recovery&&r.mcTick>=fixture.transition&&r.charge[0]===64);
            if(t.scenario==='NO_INPUT')assert(r.phase==='OTHER'&&!r.inventoryChanged&&r.charge[0]===64);
            if(blocked&&r.mcTick<fixture.transition){
                assert(r.phase==='OTHER'&&!r.inventoryChanged);
                assert.equal(slot(r.inventory.before,t.outputSlots,'dirt'),64*t.outputSlots.length);
                assert.equal(slot(r.inventory.before,t.inputSlots,'cobblestone'),2);
            }
            if(recovery&&r.mcTick<fixture.transition)assert(r.charge[1]===0&&['START','OTHER'].includes(r.phase));
        }
        verifyBatches(rows,t,slot,expected,report,fixture,recovery,blocked);
        state.devices.push(report);
    }
    const snapshots=fixture.secondary;
    const changes=snapshots.filter((r,i)=>!i||snapshots[i-1].auto!==r.auto||snapshots[i-1].generator!==r.generator||
        snapshots[i-1].output!==r.output||snapshots[i-1].chest.join()!==r.chest.join());
    for(let i=1;i<snapshots.length;i++)assert.equal(snapshots[i].mc,snapshots[i-1].mc+1);
    for(const [key,initial,cost] of [['auto',64,16],['generator',48,24]]){
        const steps=snapshots.filter((r,i)=>!i||snapshots[i-1][key]!==r[key]);
        assert.deepEqual(steps.map(x=>x[key]),[initial,initial-cost,initial-2*cost]);
    }
    assert.deepEqual(changes.at(-1).chest,['CLOTH*16']);
    assert.equal(changes.at(-1).output,'COBBLESTONE*2');
    assert(snapshots.some(x=>x.chest.includes('CLOTH*8')&&x.chest.includes('WHITE_WOOL*1')));
    assert(snapshots.some(x=>x.output==='COBBLESTONE*1'));
    state.secondary=changes;
    for(const backend of ['legacy','jdbc']){
        const pairs=fixture[backend],ids=['slimefun:bio_reactor','slimefun:coal_generator'];
        assert.deepEqual(pairs.map(v=>v.selected).sort(),ids);
        for(const x of pairs){
            assert.deepEqual(x.before,[x.selected]);
            assert.deepEqual(x.after,ids);
            assert.equal(x.costLevels,x.selected===ids[0]?18:14);
            assert.equal(x.enabled,true);
        }
        state.research[backend]=pairs;
    }
    const reverse=new Map(registry.met.groups.map(g=>[g.id,g]));
    assert.equal(reverse.size,registry.met.groups.length);
    const targets=new Map();
    for(const g of reverse.values())for(const id of g.items){
        assert(!targets.has(id));targets.set(id,g.id);
    }
    const byProvider={},items={};
    for(const i of registry.items.filter(i=>i.enabled)){
        const id='slimefun:'+i.id,b=i.metResearch;
        assert(!items[id]&&['BOUND','NONE'].includes(b.state));
        if(b.state==='BOUND'){
            const g=reverse.get(b.id);
            assert.equal(targets.get(id),b.id);
            for(const k of ['unit','value','enabled','numericId'])assert.equal(g[k],b[k]);
        }else assert(!targets.has(id));
        items[id]=b;
        const counts=byProvider[i.addon]??={BOUND:0,NONE:0};counts[b.state]++;
    }
    state.research.byProvider=byProvider;
    state.research.items=items;
    state.research.groups=registry.met.groups;
    state.research.playerPayment='NOT RUN';
    return state;
}
function verifyBatches(rows,t,slot,expected,report,fixture,recovery,blocked){
        const starts=rows.filter(r=>r.phase==='START'),ends=rows.filter(r=>r.phase==='FINISH');
        assert.equal(starts.length,t.scenario==='NO_INPUT'?0:2);
        assert.equal(ends.length,starts.length);
        for(const [i,start] of starts.entries()){
            const end=ends[i],part=rows.slice(rows.indexOf(start),rows.indexOf(end)+1);
            assert.equal(slot(start.inventory.before,t.inputSlots,'cobblestone'),2-i);
            assert.equal(slot(start.inventory.after,t.inputSlots,'cobblestone'),1-i);
            assert.equal(slot(end.inventory.before,t.outputSlots,'stone'),i);
            assert.equal(slot(end.inventory.after,t.outputSlots,'stone'),i+1);
            assert.equal(part.filter(r=>r.phase==='PROGRESS').length,expected);
            assert(part.slice(1).every(r=>r.before.operationId===start.after.operationId));
            const debit=part.reduce((n,r)=>n+r.delta,0);
            checkBatch(rows,start,ends,i,debit,expected,t);
            if(!recovery||i)assert.equal(part.length,expected+2);
            report.batches.push({progress:expected,debits:expected+1,startMC:start.mcTick,endMC:end.mcTick,
                startToDeliveryMC:end.mcTick-start.mcTick,finishGapMC:i?end.mcTick-ends[i-1].mcTick:null,
                batchJ:part.some(r=>r.interference)?null:debit,controlledRecharge:part.some(r=>r.interference)});
        }
        if(recovery)assert(starts[0].mcTick<fixture.transition&&ends[0].mcTick>fixture.transition);
        if(blocked)assert(starts[0].mcTick>=fixture.transition);
}
if(require.main===module){
    const [build,dir,fixture,out]=process.argv.slice(2);
    const parse=f=>JSON.parse(fs.readFileSync(f));
    const input=readBundle(dir,parse(path.join(build,'artifacts.json')));
    const result=verify(parse(fixture),input);
    result.files=input.files;
    result.fixtureSHA256=digest(fs.readFileSync(fixture));
    fs.writeFileSync(out,JSON.stringify(result,null,2),{flag:'wx'});
    console.log(result.devices.map(x=>[x.scenario,x.batches.map(v=>v.batchJ)]),result.research.byProvider);
}
module.exports={verifyBatches,verify,checkBatch};
