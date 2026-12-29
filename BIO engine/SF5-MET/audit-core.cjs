'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const hash=bytes=>require('node:crypto').createHash('sha256').update(bytes).digest('hex');
const commit='3d284a62778991708f69274e4830c464e4aa8589';
const interaction={
    GrindStone:['MultiBlockMachine',0,'GrindStone.java:121-144'],
    OreCrusher:['MultiBlockMachine',0,'OreCrusher.java:206'],
    Juicer:['MultiBlockMachine',0,'Juicer.java:80'],
    EnhancedCraftingTable:['AbstractCraftingTable',0,'EnhancedCraftingTable.java:67-99'],
    Smeltery:['AbstractSmeltery',0,'AbstractSmeltery.java:90-97'],
    MakeshiftSmeltery:['AbstractSmeltery',0,'AbstractSmeltery.java:90-97'],
    Compressor:['MultiBlockMachine',60,'Compressor.java:101-114'],
    PressureChamber:['MultiBlockMachine',60,'PressureChamber.java:85-99'],
    ArmorForge:['AbstractCraftingTable',60,'ArmorForge.java:100-132',0],
    MagicWorkbench:['AbstractCraftingTable',60,'MagicWorkbench.java:99-145',0],
    AncientAltar:['SlimefunItem',null,'AncientAltarListener.java:257-258 / AncientAltarTask.java:77-108,165-174']
};
function counts(stacks,decode){
    const totals={};
    for(const stack of stacks.filter(Boolean)){
        const [id,n]=decode(stack);
        assert(id&&Number.isSafeInteger(n)&&n>0);
        totals[id]=(totals[id]||0)+n;
    }
    return JSON.stringify(Object.entries(totals).sort());
}
const input=s=>[s.id,s.qty];
const runtime=s=>[s.slimefunId?'slimefun:'+s.slimefunId:s.material,s.amount];
function batchJ(cfg,n){
    return cfg.getEnergyConsumption*(n+1);
}
function checkDelay(m,ref){
    assert.equal(m.delayMCTicks,ref.delay);
    assert.equal(m.overflowDelayMCTicks,ref.overflow);
}
function audit(inputs,model){
    const read=name=>fs.readFileSync(path.join(inputs,name+'.json'));
    const raw=read('registry'),java=read('Java AST'),normal=read('Normalized Recipes');
    assert.equal(hash(raw),'f6300aed9b21a53644505b860c9f4a4c5bfdd5bc42842f96671397989159bfe6');
    assert.equal(hash(java),'5b2e74dbefc8a3d883c2c2607ae98c7e8d9baf1c8aaea09ce784ba422ca13fac');
    assert.equal(hash(normal),'2b0cee5432a8b3ab6ceaf461a68cc553c803347cc847794c9c54d29071ac40cc');
    const snapshot=JSON.parse(raw),ast=JSON.parse(java),doc=JSON.parse(normal);
    const reference=new Map();
    for(const item of doc.items)for(const r of item.recipes){
        const k=r.recipeId;
        assert(!reference.has(k)&&r.source.commit===commit&&Number.isSafeInteger(r.output)&&r.output>0);
        const found=snapshot.items.filter(m=>'slimefun:'+m.id===r.machineId&&m.enabled&&m.addon==='Slimefun');
        assert.equal(found.length,1);
        const m=found[0],c=ast.classes.find(x=>x.package+'.'+x.name===m.className),cfg=m.runtimeConfiguration;
        const row={id:k,item:item.id,qty:r.output,machine:r.machineId,implementation:c.name,parent:c.extends,
            guards:r.machineEvidence?.guards||[],source:r.source};
        if(Object.hasOwn(interaction,c.name)){
            const [parent,delay,evidence,overflow]=interaction[c.name];
            assert.equal(c.extends,parent);
            assert(!c.implements.includes('EnergyNetComponent')&&cfg.getEnergyConsumption==null&&cfg.getCapacity==null);
            assert(!/\"name\":\"(?:takeCharge|removeCharge|setCharge|getEnergyConsumption)\"/.test(JSON.stringify(c.methods)));
            const ticks=delay??10+36*m.settings['step-delay'];
            assert(Number.isSafeInteger(ticks)&&ticks>=0);
            Object.assign(row,{batchEnergy:'N/A',time:'STATIC',domain:'MC_TICK',delay:ticks,evidence,
                mode:ticks===0?'SYNCHRONOUS':overflow===0?'CONDITIONAL_DELAY':'SCHEDULED',overflow});
        }else if(c.name==='EnhancedAutoCrafter'&&c.extends==='SlimefunAutoCrafter'){
            assert.equal(cfg.getEnergyConsumption,16);
            assert.equal(r.recipeKind,'machine-inherited');
            Object.assign(row,{batchEnergy:'STATIC',time:'STATIC',mode:'SUCCESSFUL_CALLBACK',cycle:1,joules:16});
        }else{
            assert.equal(c.extends,'AContainer');
            assert(!c.methods.some(x=>['tick','takeCharge'].includes(x.name)));
            assert(cfg.getSpeed>0&&cfg.getEnergyConsumption>0&&cfg.getCapacity>=cfg.getEnergyConsumption);
            const ins=counts(r.ingredients,input),outs=counts([{id:item.id,qty:r.output},...r.byproducts||[]],input);
            const candidates=m.processingRecipes.filter(p=>counts(p.inputs,runtime)===ins&&counts(p.outputs,runtime)===outs);
            const times=new Set(candidates.map(p=>p.ticks));
            assert.equal(times.size,1,k+' runtime time identity');
            const [n]=times;
            assert(Number.isSafeInteger(n)&&n>=0);
            if(Number.isInteger(r.machineEvidence?.seconds))assert.equal(n,Math.floor(r.machineEvidence.seconds*2/cfg.getSpeed));
            Object.assign(row,{batchEnergy:'STATIC',time:'STATIC',mode:'POWERED_OPERATION',progress:n,cycle:n+2,
                joules:batchJ(cfg,n),candidateCount:candidates.length});
        }
        reference.set(k,row);
    }
    assert.equal(reference.size,1237);
    auditRows(reference,model);
    return {commit,rows:[...reference.values()],byMode:Object.fromEntries(Object.entries(
        Object.groupBy([...reference.values()],r=>r.mode)).map(([k,v])=>[k,v.length]))};
}
function auditRows(reference,model){
    const rows=model.normalized.filter(x=>x.provider==='slimefun5');
    assert.equal(rows.length,reference.size);
    const seen=new Set();
    for(const {itemId,row} of rows){
        const ref=reference.get(row.recipeId),m=row.metrics;
        assert(ref&&!seen.has(ref.id)&&itemId===ref.item&&row.machineId===ref.machine);
        seen.add(ref.id);
        assert.equal(row.outputs[0].qty,ref.qty);
        if(ref.batchEnergy==='N/A'){
            assert.equal(m.energy,'NOT_APPLICABLE');
            checkDelay(m,ref);
            assert.equal(m.batchJ,undefined);
        }else{
            assert.equal(m.batchJ,ref.joules);
            assert.equal(m.cycleTicks,ref.cycle);
            assert.equal(m.progressTicks,ref.progress);
        }
    }
}
if(require.main===module){
    const [inputs,model,out]=process.argv.slice(2);
    const report=audit(inputs,JSON.parse(fs.readFileSync(model)));
    fs.writeFileSync(out,JSON.stringify(report,null,2),{flag:'wx'});
    console.log(report.rows.length,report.byMode);
}
module.exports={auditRows,audit,batchJ,checkDelay};
