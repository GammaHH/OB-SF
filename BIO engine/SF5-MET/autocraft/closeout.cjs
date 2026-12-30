'use strict';
const fs=require('node:fs'), path=require('node:path'), A=require('node:assert/strict');
const C=require('../contract.cjs'), models=require('../models.cjs');
const {analyze}=require('./analyze.cjs');
const [tested,probe,source]=process.argv.slice(2);
const sha='3d284a62778991708f69274e4830c464e4aa8589', machine='slimefun:ENHANCED_AUTO_CRAFTER';
const evidence=path.join(tested,'evidence'), review=path.join(evidence,'review');
const hashes={};
function load(dir,name,expected) {
    const bytes=fs.readFileSync(path.join(dir,name));
    hashes[name]=C.digest(bytes);
    if(expected) A.equal(hashes[name],expected,name);
    return JSON.parse(bytes);
}
function one(list,p,key){
    const matches=list.filter(p);
    A.equal(matches.length,1,key);
    return matches[0];
}
function routes(data,count) {
    const all=data.items.flatMap(i=>i.recipes.map(r=>({...r,item:i.id})));
    A.equal(all.length,count);
    const selected=all.filter(r=>r.machineId===machine);
    A.equal(selected.length,210);
    A.equal(new Set(selected.map(r=>r.recipeId)).size,210);
    return selected;
}
const base=routes(load(evidence,'P5-1213.json','2b677d74c2a0bc6e6b3ec669a52fc00b168360b2a2e47add2a3b46ea7dd28bba'),1213);
const candidate=routes(load(review,'inputs/Normalized Recipes.json','2b0cee5432a8b3ab6ceaf461a68cc553c803347cc847794c9c54d29071ac40cc'),1237);
const db=load(review,'results/registry.json'),registry=load(review,'inputs/registry.json');
const ast=load(review,'inputs/Java AST.json','5b2e74dbefc8a3d883c2c2607ae98c7e8d9baf1c8aaea09ce784ba422ca13fac');
const audit=load(review,'results/p5-audit.json'), flows=load(evidence,'flows.json');
const raw=load(probe,'fixture.json','966d92ec03598001414f2c9bdb1c1103120c59ae5c439a5974e7b62e0da36bf6');
const capture=analyze(raw);
A.deepEqual(capture,load(probe,'lab-20261230212249345-analyze.out','a34277c6cae51f3463757c9c019b5034b3f048e943c682752ce46eb21397c605'));
A.equal(capture.successes,168);
A.ok(capture.rows.every(r=>r.gaps.length===7 && r.gaps.every(g=>g.mc===10) && r.events.every(e=>e.j===16)));
const m=db.machines[machine], clk=C.sf5Defaults;
A.equal(clk.commit,sha);
A.equal(clk.intervalMC,raw.interval);
A.equal(clk.tps,20);
A.equal(registry.sf5Commit,sha);
A.equal(audit.commit,sha);
A.equal(m.version,sha);
A.equal(m.id,machine);
A.equal(m.model,'SUCCESS_ONLY');
A.equal(m.consumption,16);
A.equal(m.intervalMC,null);
A.deepEqual(m.effective,{getCapacity:256,getEnergyConsumption:16});
const device=one(registry.items,i=>i.id==='ENHANCED_AUTO_CRAFTER','machine');
A.ok(device.enabled && device.className===m.implementation);
A.deepEqual(device.runtimeConfiguration,m.effective);
A.equal(db.normalized.length,2344);
A.ok(db.normalized.every(x=>x.row.gate==='HOLD'));
A.equal(db.processes.length,2804);
A.equal(db.normalized.filter(x=>x.row.machineId===machine).length,210);
const chain=['EnhancedAutoCrafter','SlimefunAutoCrafter','AbstractAutoCrafter','SlimefunItem'];
A.deepEqual(m.ancestry,chain);
for(let j=0;j<3;j++){
    const c=one(ast.classes,x=>x.name===chain[j],chain[j]);
    A.equal(c.extends,chain[j+1]);
    if(j===2) A.ok(models.successCharge(c));
    else A.ok(!c.methods.some(y=>['tick','craft','getEnergyConsumption'].includes(y.name)));
}
const setup=fs.readFileSync(path.join(source,'SlimefunItemSetup.java'));
A.equal(C.digest(setup),'5bd0a353973f4f693fa633f828fef2799c3ce3a3b91c5631357759a291a3ccc6');
const lines=setup.toString().split(/\r?\n/);
const stack=s=>s.slimefunId?'slimefun:'+s.slimefunId:s.material;
const records=base.map(r=>{
    const id=r.recipeId, key=r.item.split(':')[1].toUpperCase();
    const c=one(candidate,x=>x.recipeId===id,id);
    const entry=one(db.normalized,x=>x.row.recipeId===id,id), row=entry.row;
    const runtime=one(registry.items,i=>i.id===key,key);
    const proof=one(audit.rows,x=>x.id===id,id);
    const flow=one(flows,x=>x.id===id,id);
    for(const k of ['item','source','additionalSources','ingredients','slots','output','machineId','sourceType','recipeKind'])
        A.deepEqual(r[k],c[k],id+' '+k);
    A.equal(r.source.commit,sha);
    A.equal(r.source.repository,'Slimefun5/Slimefun5');
    A.ok(r.source.file.endsWith('/SlimefunItemSetup.java'));
    A.deepEqual(r.additionalSources.map(x=>[x.commit,x.file.split('/').at(-1),x.line]),
        [[sha,'SlimefunItemSetup.java',2703],[sha,'EnhancedAutoCrafter.java',29]]);
    const at=r.source.line;
    one(ast.registrations,x=>x.source.file===r.source.file&&x.source.line===at,id);
    A.equal(r.sourceType,'ENHANCED_CRAFTING_TABLE');
    A.equal(r.recipeKind,'machine-inherited');
    A.ok(runtime.enabled && runtime.state==='ENABLED' && runtime.addon==='Slimefun');
    A.equal(runtime.recipeType,'slimefun:enhanced_crafting_table');
    A.equal(runtime.ingredients.length,9);
    const inputs=runtime.ingredients.filter(Boolean);
    A.ok(inputs.length && inputs.every(s=>s.amount===1));
    A.deepEqual(inputs.map(stack),r.slots.map(s=>s.id),id);
    A.deepEqual(inputs.map(stack).sort(),r.ingredients.flatMap(s=>Array(s.qty).fill(s.id)).sort(),id);
    A.equal(stack(runtime.recipeOutput),r.item);
    A.equal(runtime.recipeOutput.amount,r.output);
    A.ok(Number.isSafeInteger(r.output)&&r.output>0);
    A.equal(entry.itemId,r.item);
    A.deepEqual(row.outputs,[{id:r.item,qty:r.output}]);
    A.equal(row.machineHash,C.digest(JSON.stringify(m)));
    A.equal(row.machineId,machine);
    A.equal(row.model,m.model);
    A.equal(row.status,'STATIC_PROVEN');
    A.equal(row.config,m.config);
    A.deepEqual(row.source,r.source);
    A.deepEqual(row.metrics,models.execution(m));
    A.ok(!row.process&&!row.registration&&!row.raw);
    A.deepEqual(proof.guards,[]);
    A.deepEqual(proof.source,r.source);
    A.deepEqual([proof.item,proof.machine,proof.qty,proof.implementation,proof.parent,proof.mode,proof.cycle,proof.joules],
        [r.item,machine,r.output,chain[0],chain[1],'SUCCESSFUL_CALLBACK',1,16]);
    A.deepEqual([flow.item,flow.scope,flow.machine,flow.qty,flow.batchJ,flow.unitJ,flow.cycle,flow.gate],
        [r.item,'BASE_ID',machine,r.output,16,16/r.output,1,'HOLD']);
    const bio=C.bioMetrics([row],db);
    A.deepEqual(bio,{tick:{qty:10},energy:{qty:-32}});
    C.checkBioMetrics({capacity:C.bioCapacity(db.machines[r.item])?.qty?C.bioCapacity(db.machines[r.item]):undefined,
        recipes:[{machineMetrics:[row],...bio}]},db,r.item);
    const selectable=runtime.item.slimefunId===key;
    const multiPotion=runtime.recipeOutput.material==='minecraft:potion' && r.output>1;
    const direct=capture.rows.filter(l=>l.recipe===key);
    if(direct.length) A.ok(selectable);
    const returns=inputs.map(s=>s.material).filter(x=>/^minecraft:(water_bucket|lava_bucket|milk_bucket|dragon_breath|potion|honey_bottle)$/.test(x))
        .map(x=>({material:x,returns:x.endsWith('_bucket')?'bucket':'glass_bottle'}));
    const intervalMC=row.metrics.cycleTicks*clk.intervalMC;
    const batchesPerSecond=clk.tps/intervalMC;
    const averageJs=-row.metrics.batchJ*batchesPerSecond;
    A.equal(averageJs,-32);
    A.equal(averageJs*intervalMC/clk.tps,-flow.batchJ);
    return {id,item:r.item,qty:r.output,ingredients:r.ingredients,machine,source:r.source,registration:lines[at-1].trim(),
        registryIndex:registry.items.indexOf(runtime),registryClass:runtime.className,ref:entry.ref,
        heldId:runtime.item.slimefunId,outputId:runtime.recipeOutput.slimefunId,outputMaterial:runtime.recipeOutput.material,
        exception:selectable?null:'Missing held Slimefun ID, no normal selection via SlimefunAutoCrafter.updateRecipe:85-94',
        multiPotion,classification:!selectable?'EXCEPTION':direct.length?'DIRECT_PROBE_VERIFIED':'STATIC_EQUIVALENCE_VERIFIED',
        probe:direct.map(l=>({mode:l.mode,phase:l.phase,batches:l.events.length})),
        rule:proof.mode,guards:proof.guards,returns,metrics:row.metrics,gate:row.gate,reasons:row.reasons,bio,
        fullLoad:{intervalMC,batchesPerSecond,itemsPerSecond:r.output*batchesPerSecond,
            signedMeanJs:averageJs,nominalJPerMainOutput:flow.unitJ,basis:'CONFIG_DERIVED'}};
});
const counts=Object.fromEntries(['DIRECT_PROBE_VERIFIED','STATIC_EQUIVALENCE_VERIFIED','EXCEPTION','UNRESOLVED']
    .map(k=>[k,records.filter(r=>r.classification===k).length]));
A.equal(counts.DIRECT_PROBE_VERIFIED,3);
A.equal(counts.STATIC_EQUIVALENCE_VERIFIED,206);
A.deepEqual(records.filter(r=>r.exception).map(r=>[r.id,r.item,r.heldId,r.outputId,r.bio.tick.qty,r.bio.energy.qty]),
    [['recipe-870b4bd1afa5cc8859db610b','minecraft:enchanted_golden_apple',null,null,10,-32]]);
A.deepEqual(records.filter(r=>r.multiPotion).map(r=>[r.item,r.qty]).sort(),[
    ['slimefun:CHRISTMAS_APPLE_CIDER',2],['slimefun:CHRISTMAS_CHOCOLATE_MILK',2],
    ['slimefun:CHRISTMAS_EGG_NOG',2],['slimefun:CHRISTMAS_MILK',4]]);
A.equal(records.flatMap(r=>r.probe).length,21);
A.equal(records.filter(r=>r.returns.length).length,7);
A.equal(records.filter(r=>r.qty>1).length,37);
console.log(JSON.stringify({sha,hashes,registryJar:registry.jarSha256,chain,clock:clk,counts,
    scope:'HH full-load parameters for all 210 routes. Selection is separate. Assume authorization, complete inputs, charge and space for output and leftovers. Multi-potion batches may need multiple slots. Partial insertion can lose inputs without debit. No BIO write.',records},null,2));
