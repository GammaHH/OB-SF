'use strict';
const {cost}=require('./research.cjs');
const int=n=>Number.isSafeInteger(n)&&n>=0;
function batches(rows,options={}) {
    let active=null,previous=null;
    const completed=[],issues=[],intervals=[];
    if(!rows.length) throw Error('empty scope');
    for (const r of rows) {
        if(!int(r.mcTick)) issues.push('MC_TICK_UNKNOWN');
        if(previous && int(r.mcTick) && int(previous.mcTick)) {
            const gap=r.mcTick-previous.mcTick;
            intervals.push(gap);
            if(gap<=0 || gap!==options.intervalMC) issues.push('TICK_GAP');
        }
        if(r.interference || !int(r.delta)) issues.push('POWER_UNCERTAIN');
        if(r.phase==='START') {
            if(active || !r.after.operationId) issues.push('START_ORDER');
            if(r.inventoryChanged!==true) issues.push('INPUT_UNCONFIRMED');
            active={start:r.mcTick,op:r.after.operationId,progress:0,debits:0,total:0};
        }
        if(active) {
            if(r.phase!=='START' && r.before.operationId!==active.op) issues.push('OPERATION_CHANGED');
            if(int(r.delta)) {active.total+=r.delta; if(r.delta>0) active.debits++;}
            if(r.phase==='PROGRESS') active.progress++;
            if(r.phase==='FINISH') {
                if(r.inventoryChanged!==true) issues.push('OUTPUT_UNCONFIRMED');
                const last=completed.at(-1);
                const elapsed=(a,b)=>int(a)&&int(b)&&b>a?b-a:null;
                completed.push({...active,end:r.mcTick,startToFinishMC:elapsed(active.start,r.mcTick),
                    finishIntervalMC:elapsed(last?.end,r.mcTick)});
                active=null;
            }
        } else if(['FINISH','PROGRESS'].includes(r.phase)) issues.push('ORPHAN');
        previous=r;
    }
    if(active) issues.push('PARTIAL_BATCH');
    if(options.isolated!==true) issues.push('EXTERNAL_SUPPLY_NOT_EXCLUDED');
    if(!int(options.intervalMC)||!options.intervalMC) issues.push('TICKER_UNKNOWN');
    if(completed.length<2) issues.push('CONTINUITY_UNKNOWN');
    const blocked=issues.length>0;
    return {gate:'HOLD',intervals,issues:[...new Set(issues)],completed:completed.map(({total,...x})=>
        ({...x,netDeltaJ:issues.includes('POWER_UNCERTAIN')?null:total,batchJ:blocked?null:total}))};
}
function observeResearch(registry,record) {
    const {id,item,other,levelsBefore,levelsAfter,unlockedBefore,unlockedAfter,secondUnlocked,
        survival,noOtherXpChanges,evidence}=record;
    const found=registry.groups.filter(g=>g.id===id);
    if(found.length!==1 || !registry.researching || !found[0].enabled || !found[0].items.includes(item) ||
        !found[0].items.includes(other) || item===other || registry.groups.some(g=>g.id!==id &&
            (g.items.includes(item)||g.items.includes(other)))) throw Error('unbound research');
    const g=found[0],effective=cost(g.value,g.unit,evidence);
    if(g.unit!=='XP_LEVEL' || !int(levelsBefore) || !int(levelsAfter) ||
        survival!==true || noOtherXpChanges!==true || unlockedBefore!==false ||
        unlockedAfter!==true || secondUnlocked!==true || levelsBefore-levelsAfter!==g.value)
        throw Error('unlock control');
    return {id,effective,observed:cost(levelsBefore-levelsAfter,'XP_LEVEL',evidence),gate:'HOLD'};
}
function controls(samples) {
    const out={};
    for(const kind of ['NO_POWER','NO_INPUT','OUTPUT_BLOCKED']) {
        const rows=samples[kind];
        out[kind]=!Array.isArray(rows)||!rows.length?'NOT RUN':
            rows.every(r=>r.phase==='OTHER' && r.delta===0 && r.interference===false &&
                r.inventoryChanged===false && r.before?.available===true && r.after?.available===true &&
                require('node:util').isDeepStrictEqual(r.before,r.after))?'UNCHANGED':'REVIEW';
    }
    return out;
}
module.exports={batches,observeResearch,controls};
