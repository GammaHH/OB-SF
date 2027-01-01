'use strict';
const {counts,dimensions}=require('./coverage.cjs');
const {digest}=require('./contract.cjs');
const {isDeepStrictEqual:equal}=require('node:util');
function state(values){
    if(!values.length||values.some(v=>v==='UNKNOWN'))return 'UNKNOWN';
    if(values.every(v=>v==='N/A'))return 'N/A';
    return 'STATIC';
}
function generation(p){
    if(p.mechanism!=='WORLD_GENERATION')return undefined;
    const {variant,generates,limits}=p.sourceRecord;
    return {variant,generates,limits};
}
function matrix(db){
    const byProvider={},records=[];
    const {groups,byItem}=db.research;
    function entry(provider,layer,ref,id,targets,values,productionXP,detail){
        const unlock=[...new Set(targets.filter(Boolean))].map(target=>{
            const ids=byItem[target]||[];
            for(const key of ids)if(!groups[key]?.items.includes(target))throw Error('research reverse mapping');
            return {target,ids,state:ids.length?'STATIC':target.startsWith('minecraft:')?'N/A':'UNKNOWN'};
        });
        const one={provider,layer,ref,id,version:db.sources[provider].version,gate:'HOLD',unlock,
            researchIds:[...new Set(unlock.flatMap(t=>t.ids))],productionXP,
            axes:{batchEnergy:values[0],processingTime:values[1],registeredUnlock:state(unlock.map(u=>u.state)),
                productionXPInput:xpState(productionXP.input),productionXPOutput:xpState(productionXP.output)},...detail};
        records.push(one);
        for(const key of [provider+'/'+layer,(provider==='slimefun5'?'P5':'P6')+'/'+layer])
            (byProvider[key]??=[]).push(one);
    }
    const xpState=x=>x?.state==='NOT_APPLICABLE'&&x.evidence?'N/A':x?.state==='STATIC'&&Number.isSafeInteger(x.value)&&x.value>=0&&x.evidence?'STATIC':'UNKNOWN';
    for(const {provider,ref,itemId,row,acquisition,alternatives,routes} of db.normalized)
        entry(provider,'recipe',ref,row.recipeId,[itemId,row.machineId],
            dimensions(row.metrics,row.process,!!acquisition,row.reasons.includes('conditional')),row.productionXP,
            {machineId:row.machineId,alternatives,routes,identity:digest(JSON.stringify(row))});
    for(const p of db.processes){
        const world=!p.machineId&&['WORLD_HARVEST','WORLD_DROP','WORLD_GROWTH','WORLD_GENERATION'].includes(p.mechanism);
        entry(p.provider,'process',p.pointer,p.recipeId,[p.machineId,...(p.outputs||[]).map(o=>o.id)],
            dimensions(p.executionModel,p,world),p.productionXP,{machineId:p.machineId,source:p.source||p.sourceRecord.sourceItem,
                generation:generation(p),model:p.executionModel,timeModel:p.timeModel,stages:p.stages,parameters:p.parameters,timing:p.raw,identity:digest(JSON.stringify(p))});
    }
    for(const r of db.derivedRoutes){
        const route=db.addons[r.provider].derived.find(x=>x.routeId===r.routeId);
        const axes=r.variants.map(v=>dimensions(v.metrics,null));
        entry(r.provider,'derived',r.pointer,r.routeId,[...route.derivedFrom.map(d=>d.itemId),...r.variants.map(v=>v.machineId)],
            [0,1].map(i=>state(axes.map(v=>v[i]))),require('./production.cjs').xp(),{variants:r.variants});
        for(const v of r.variants)entry(r.provider,'variant',r.pointer,r.routeId,[v.machineId,...route.derivedFrom.map(d=>d.itemId)],
            dimensions(v.metrics,null),v.xp,{machineId:v.machineId,model:v.metrics});
    }
    for(const d of db.delegations)entry(d.provider,'delegated',d.pointer,d.machine,[d.machine],
        dimensions(d.metrics,null),d.xp,{machineId:d.machine,model:d.metrics,execution:d.execution,settings:d.settings,coreClass:d.coreClass,formula:d.formula,transfer:d.transfer,network:d.network,overrides:d.overrides,conflict:d.conflict});
    const summary={};
    for(const provider of [...Object.keys(db.addons),'P6'])for(const layer of ['recipe','process','derived','variant','delegated'])
        byProvider[provider+'/'+layer]??=[];
    for(const [key,rows] of Object.entries(byProvider)){
        const item=summary[key]={records:rows.length};
        for(const axis of Object.keys(records[0].axes))item[axis]=counts(rows.map(r=>r.axes[axis]));
    }
    return {summary,records};
}
function reconcile(doc,db){
    const key=doc.addon;
    require('./addon-models.cjs').bindAddon(doc);
    const same=(actual,expected,label)=>{if(!equal(actual,expected))throw Error(key+' drift '+label);};
    const registrations=doc.items.flatMap(i=>(i.recipes||[]).map(r=>[i.id,r]));
    const rows=db.normalized.filter(x=>x.provider===key);
    same(rows.length,registrations.length,'registration count');
    for(const [j,[id,r]] of registrations.entries()){
        same(rows[j].itemId,id,'target');
        same(rows[j].row,require('./contract.cjs').normalize(id,r,db.machines,db,key),'recipe '+r.recipeId);
    }
    const ps=db.processes.filter(p=>p.provider===key);
    same(ps.length,doc.processes.length,'process count');
    for(const [i,raw] of doc.processes.entries()){
        const p=ps[i];
        const expected=require('./contract.cjs').processRecord(raw,key,'/processes/'+i);
        same(p.sourceRecord,raw,'original process');
        for(const k of Object.keys(expected))same(p[k],expected[k],'process '+i+' '+k);
        same(p.timeModel,require('./r4-models.cjs').timing(p,p.executionModel),'timeModel');
        same(p.productionXP,require('./production.cjs').xp(p,db.machines[p.machineId]),'XP');
        same(p.executionModel,require('./addon-models.cjs').processModel(p,db.machines[p.machineId]),'execution');
    }
    same(db.addons[key].delegated,doc.delegated,'delegation');
    same(db.addons[key].derived,doc.coreDerived.routes,'derived');
    same(db.delegations,require('./production.cjs').delegated(db.addons,db.machines),'settings');
    same(db.derivedRoutes,require('./production.cjs').derive(db.addons,db.machines,db.research.commit),'variants');
    return {provider:key,commit:doc.inputs.jar.commit,registrations:rows.length,processes:ps.length,
        derived:doc.coreDerived.routes.length,delegated:doc.delegated.length};
}
module.exports={matrix,reconcile,state,generation};
