'use strict';
const {isDeepStrictEqual:equal}=require('node:util');
const natural=x=>Number.isSafeInteger(x)&&x>=0;
function extract(events) {
    const pending=new Map(), scopes=new Map(), seen=new Set();
    for(const e of events) {
        if (!['execution-before','execution-after'].includes(e.kind)) continue;
        const id=e.executionId;
        if (!id || !e.machineId || !e.deviceScopeId || seen.has(id)) throw Error('identity');
        if (e.kind==='execution-before') {
            if(pending.has(id)) throw Error('duplicate');
            pending.set(id,e);
            continue;
        }
        const b=pending.get(id);
        if (!b || ['deviceScopeId','location','machineId','sessionId'].some(k=>b[k]!==e[k]))
            throw Error('pair mismatch');
        pending.delete(id);
        seen.add(id);
        const key=JSON.stringify([e.sessionId,e.machineId,e.deviceScopeId,e.location]);
        if(!scopes.has(key)) scopes.set(key,[]);
        const before=b.operation,after=e.operation;
        const phase=!before?.available || !after?.available ? 'UNKNOWN' :
            !before.active && after.active ? 'START' : before.active && !after.active ? 'FINISH' :
            before.active && before.operationId && before.operationId===after.operationId &&
            natural(before.getProgress) && after.getProgress===before.getProgress+1 ? 'PROGRESS' : 'OTHER';
        const delta=natural(b.charge)&&natural(e.charge)?b.charge-e.charge:null;
        const inventory=b.inventory?.available && e.inventory?.available ?
            {before:b.inventory.contents,after:e.inventory.contents} : null;
        const rows=scopes.get(key),prev=rows.at(-1);
        rows.push({id,phase,mcTick:b.mcTick??null,before,after,charge:[b.charge,e.charge],delta,
            interference:delta===null || delta<0 || Boolean(prev && prev.charge[1]!==b.charge),
            inventoryChanged:inventory ? !equal(inventory.before,inventory.after):null,inventory});
    }
    if (pending.size || !seen.size) throw Error('incomplete events');
    return {gate:'HOLD',status:'UNKNOWN',scopes:Object.fromEntries(scopes)};
}
if(require.main===module) {
    const input=require('node:fs').readFileSync(process.argv[2],'utf8').trim();
    let doc;
    try { doc=JSON.parse(input); } catch { doc=input.split(/\r?\n/).map(s=>JSON.parse(s)); }
    if(doc.truncated || (doc.failures!=null && doc.failures!==0)) throw Error('invalid probe capture');
    const events=Array.isArray(doc)?doc:doc.events.map(e=>({...e,sessionId:doc.sessionId}));
    const result=extract(events);
    const options=process.argv[3]?JSON.parse(require('node:fs').readFileSync(process.argv[3],'utf8')):{};
    const {batches,observeResearch,controls}=require('./observations.cjs');
    result.measurements=Object.fromEntries(Object.entries(result.scopes).map(([k,v])=>[k,batches(v,options)]));
    result.controls=controls(options.samples||{});
    if(options.unlock) result.unlock=observeResearch(options.met,options.unlock);
    console.log(JSON.stringify(result,null,2));
}
module.exports={extract};
