'use strict';
const {processModel}=require('./addon-models.cjs');
const numeric=n=>Number.isSafeInteger(n)&&n>=0;
function counts(values) {
    const result={VERIFIED:0,STATIC:0,UNKNOWN:0,'N/A':0};
    for(const v of values) {
        if(!Object.hasOwn(result,v)) throw Error('invalid coverage');
        result[v]++;
    }
    const n=values.length-result['N/A'];
    return {...result,applicableOrPending:n,
        coveredPct:n?Number((100*(result.STATIC+result.VERIFIED)/n).toFixed(2)):null,
        verifiedPct:n?Number((100*result.VERIFIED/n).toFixed(2)):null};
}
const axes=['batchEnergy','processingTime','consumptionParameter','productionParameter','interactionDelay','cycle'];
function dimensions(p,proc,world=false,conditional=false) {
    const source=proc?.evidence?.includes('SOURCE_VERIFIED')&&!conditional;
    const raw=source?proc.raw:null,values=source?proc.parameters:{};
    const interaction=numeric(p?.delayMCTicks);
    const nonElectric=world || (p?.energy==='NOT_APPLICABLE'&&!!p.evidence);
    const nonBatch=world||interaction||(p?.time==='NOT_APPLICABLE'&&!!p.evidence);
    const state=(na,known)=>na?'N/A':known?'STATIC':'UNKNOWN';
    return [
        state(nonElectric,numeric(p?.batchJ)),
        state(nonBatch,numeric(p?.progressTicks)||(p?.successfulInvocation&&numeric(p?.cycleTicks))),
        state(nonElectric,numeric(p?.batchJ)||['energyPerTick','energyPerUse','chargePerUse'].some(k=>numeric(values[k]))),
        state(world,numeric(values.energyProduced)),
        state(world||(!interaction&&!!p),interaction),
        state(nonBatch,numeric(p?.cycleTicks)),
        state(nonBatch,numeric(p?.progressTicks)||(p?.successfulInvocation&&numeric(p?.cycleTicks))||numeric(raw?.ticks)||numeric(raw?.everyDynaTechTicks)||numeric(raw?.meanTicks))
    ];
}
axes.push('timeParameter');
function summarize(v){
    return {records:v.length,...Object.fromEntries(axes.map((k,i)=>[k,counts(v.map(r=>r[10+i]))])),
        ready:v.filter(r=>r[8]==='READY').length};
}
function coverage(rows,normalized,processes,processing,machines) {
    const byRef=new Map();
    function put(provider,ptr,data) {
        const key=provider+ptr;
        if(byRef.has(key)) throw Error('ambiguous pointer '+key);
        byRef.set(key,data);
    }
    for(const {provider,ref,row,acquisition,sourceType} of normalized) {
        const p=row.metrics;
        put(provider,ref,[...dimensions(p,row.process,!!acquisition,row.reasons.includes('conditional')),
            acquisition||p?.evidence||row.process?.pointer||row.registration?.pointer||row.source?.file||'unbound',sourceType]);
    }
    for(const proc of processes) {
        const world=!proc.machineId && ['WORLD_HARVEST','WORLD_DROP','WORLD_GROWTH','WORLD_GENERATION'].includes(proc.mechanism);
        const model=processModel(proc,machines[proc.machineId]);
        if(model&&JSON.stringify(model)!==JSON.stringify(proc.executionModel))throw Error('process model drift');
        put(proc.provider,proc.pointer,[...dimensions(model,proc,world),model?.evidence||proc.source?.file||proc.mechanism,proc.mechanism]);
    }
    for(const r of rows) {
        const [provider,layer,ptr,,id]=r;
        const m=machines[id];
        if(layer==='registry'){
            const p=processing.get(ptr),d=dimensions(p.static,null);
            if(numeric(p.ticks))d[6]='STATIC';
            r.push(...d,ptr,'processingRecipes');
        }else r.push(...byRef.get(provider+ptr));
        r.push(m?.implementation||'UNRESOLVED',m?.ancestry?.slice(1).join(' > ')||'UNKNOWN');
    }
    const groups=Object.groupBy(rows,r=>r.slice(0,2).join('/'));
    for(const layer of ['recipe','process','registry']) groups['ALL/'+layer]=rows.filter(r=>r[1]===layer);
    groups['P6/recipe']=rows.filter(r=>r[1]==='recipe' && r[0]!=='slimefun5');
    return Object.fromEntries(Object.entries(groups).map(([k,v])=>[k,summarize(v)]));
}
function breakdown(rows) {
    const groups=Object.groupBy(rows,r=>JSON.stringify([r[0],r[1],r[4],r[19],r[20],r[5],r[18]]));
    return Object.entries(groups).map(([key,group])=>{
        const [provider,layer,machineId,implementation,parents,family,registration]=JSON.parse(key);
        const missing=axes.filter((k,i)=>group.some(r=>r[10+i]==='UNKNOWN'));
        return {provider,layer,machineId,implementation,parents,family,registration,...summarize(group),missing,
            sample:group[0][2],action:!machineId?'resolve acquisition and provider before sampling':
                missing.includes('processingTime')?'capture input, output, tick domain and charge trace':'validate controls and research'};
    });
}
module.exports={coverage,counts,axes,breakdown,dimensions};
