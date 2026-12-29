'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const {xpClass}=require('./execution.cjs');
function compare(groups,live){
    assert.equal(live.length,261);
    assert.equal(new Set(live.map(g=>g.id)).size,live.length);
    for(const g of live){
        const a=groups[g.id];
        assert.equal(g.numericId,a.numericId);
        assert.equal(g.unit,a.registered.unit);
        assert.equal(g.value,a.registered.value);
        assert.deepEqual([...g.items].sort(),[...a.items].sort());
    }
    return Object.keys(groups).filter(k=>!live.some(g=>g.id===k));
}
function report(db,layers,live){
    const absent=compare(db.research.groups,live.research.groups);
    const outputIndex=new Map();
    for(const p of db.processes)for(const o of p.outputs||[]){
        if(!o.id)continue;
        if(!outputIndex.has(o.id))outputIndex.set(o.id,new Set());
        outputIndex.get(o.id).add(p.provider+p.pointer);
    }
    const registrations=db.normalized.filter(e=>e.provider!=='slimefun5').map(e=>({
        id:e.row.recipeId,item:e.itemId,provider:e.provider,ref:e.ref,routes:e.routes,
        sameOutputOnly:[...outputIndex.get(e.itemId)||[]],
        status:e.routes.length?'ROUTE_REFERENCES':e.acquisition?'ACQUISITION':'UNRESOLVED'
    }));
    assert.equal(registrations.length,1107);
    const processes=layers.filter(x=>x.layer==='process'&&x.provider!=='slimefun5');
    assert.equal(processes.length,2804);
    const count=fn=>processes.reduce((r,p)=>{const key=fn(p);r[key]=(r[key]||0)+1;return r},{});
    const timing=count(p=>p.axes.processingTime==='UNKNOWN'&&p.timeModel?.evidence?p.timeModel.kind:p.axes.processingTime);
    return {gate:'HOLD',timing,xpInput:count(p=>xpClass(p.productionXP.input)),xpOutput:count(p=>xpClass(p.productionXP.output)),
        research:{matched:live.research.groups.length,absent,playerPayment:live.research.playerPayment},
        delegated:db.delegations.map(d=>({id:d.machine,execution:d.execution})),registrations};
}
if(require.main===module){
    const [dir,sample]=process.argv.slice(2);
    const read=p=>JSON.parse(fs.readFileSync(p));
    const result=report(read(dir+'/registry.json'),read(dir+'/layers.json'),read(sample));
    fs.writeFileSync(dir+'/reconciliation.json',JSON.stringify(result,null,2),{flag:'wx'});
    console.log(result.timing,result.xpInput,result.xpOutput,result.delegated.filter(d=>!d.execution).length,
        result.registrations.filter(r=>r.status==='UNRESOLVED').map(r=>r.item));
}
module.exports={compare,report};
