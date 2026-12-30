'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {normalizedSource,renderNormalizedReview}=require('../scripts/lib/normalized-source.cjs');
const {normalize}=require('./contract.cjs');
const [dir,file]=process.argv.slice(2);
const read=name=>JSON.parse(fs.readFileSync(path.join(dir,name)));
const db=read('registry.json'),rates=read('rates.json'),r=read('research.json');
const doc=normalizedSource(JSON.parse(fs.readFileSync(file)));
assert.deepEqual(r,db.research);
for(const machine of Object.values(db.machines).filter(m=>m.manifestSHA256)){
    assert.equal(machine.settingsOrigin,'ISOLATED_FIRST_START');
    assert.equal(machine.effective,null);
}
for(const material of ['ADAMANTIUM','THORNIUM']){
    const machine=db.machines['slimefun:SUPREME_'+material+'_CAPACITOR'];
    require('./addon-snapshot.cjs').verifyCapacity(machine,db.addons.supreme.config);
    assert.equal(machine.capacity,16000000);
}
assert.equal(Object.keys(r.groups).filter(id=>id.startsWith('slimefun:')).length,260);
assert.equal(Object.keys(r.groups).length,285);
assert.equal(Object.values(r.byItem).filter(ids=>ids[0].startsWith('slimefun:')).length,508);
assert.equal(Object.keys(r.byItem).length,655);
assert.deepEqual(r.unresolved,[]);
assert.equal(r.groups['slimefun:ender_talismans'].items.length,16);
assert.equal(Object.values(r.history).flat().filter(x=>x.method==='GET_BY_ID').length,8);
const butcher='slimefun:PROGRAMMABLE_ANDROID_BUTCHER';
assert.deepEqual(r.history[butcher].map(x=>r.groups[x.id].numericId),[179,191]);
assert.deepEqual(r.byItem[butcher],['slimefun:butcher_androids']);
assert(!r.groups['slimefun:programmable_androids'].items.includes(butcher));
for(const [id,g] of Object.entries(r.groups)){
    assert.equal(id,g.id);
    assert.equal(g.registered.unit,'XP_LEVEL');
    assert.equal(g.effective,null);
    assert.equal(g.observed,null);
    for(const target of g.items) assert.deepEqual(r.byItem[target],[id]);
}
const pair=['slimefun:ELECTRIC_FURNACE_2','slimefun:ELECTRIC_FURNACE_3'];
assert.deepEqual(pair.map(i=>r.byItem[i]),[['slimefun:better_electric_furnace'],['slimefun:better_electric_furnace']]);
assert.equal(r.groups['slimefun:better_electric_furnace'].registered.value,20);
const resolve=require('./research.cjs').resolve;
const group=r.byItem[pair[0]][0];
const settings={enabled:true,evidence:'fixture',groups:{[group]:{enabled:true,value:5,unit:'XP_POINTS'}}};
const effective=resolve(r,pair,settings);
assert.equal(effective.costs.length,1);
assert.equal(effective.costs[0].registered.unit,'XP_LEVEL');
assert.equal(effective.costs[0].effective.unit,'XP_POINTS');
assert.equal(resolve(r,pair).bindings[0].state,'UNKNOWN');
assert.equal(resolve(r,[butcher],{...settings,enabled:false}).bindings[0].state,'DISABLED');
assert.equal(resolve(r,[butcher],{...settings,groups:{[r.byItem[butcher][0]]:{enabled:false}}}).costs.length,0);
for(const {row} of db.normalized)if(row.machineHash)
    assert.equal(row.machineHash,require('./contract.cjs').digest(JSON.stringify(db.machines[row.machineId])));
assert.equal(db.normalized.length,2344);
assert.equal(db.links.filter(x=>x.scope==='REGISTRATION_ONLY').length,165);
assert.equal(db.links.filter(x=>x.scope==='ORDERED_ID_QTY_ONLY').length,398);
assert.equal(db.normalized.filter(x=>x.row.process).length,345);
assert.equal(db.processing.filter(p=>p.static).length,1251);
assert.equal(db.processing.filter(p=>p.raw).length,468);
assert.equal(db.processes.length,2804);
assert.equal(new Set(db.normalized.map(x=>x.provider+'/'+x.row.recipeId)).size,db.normalized.length);
const byId=new Map(db.normalized.filter(x=>x.provider==='slimefun5').map(x=>[x.row.recipeId,x.row]));
for(const i of doc.items) for(const recipe of i.recipes)
    assert.deepEqual(normalize(i.id,recipe,db.machines,db),byId.get(recipe.recipeId));
for(const v of Object.values(rates)) {
    for(const dim of require('./coverage.cjs').axes.map(axis=>v[axis])) {
        assert.equal(dim.VERIFIED,0);
        assert.equal(dim.STATIC+dim.UNKNOWN+dim['N/A'],v.records);
    }
    assert.equal(v.ready,0);
}
const layer=read('layers-summary.json');
assert.deepEqual(read('layers.json'),JSON.parse(JSON.stringify(require('./layers.cjs').matrix(db).records)));
for(const [kind,count] of Object.entries({recipe:1107,process:2804,derived:29,variant:78,delegated:21})){
    const s=layer.summary['P6/'+kind];
    assert.equal(s.records,count);
    for(const axis of ['batchEnergy','processingTime','registeredUnlock','productionXPInput','productionXPOutput']){
        const a=s[axis];assert.equal(a.STATIC+a.UNKNOWN+a['N/A']+a.VERIFIED,count);
        assert.equal(a.VERIFIED,0);
    }
}
for(const kind of ['recipe','process'])for(const axis of ['batchEnergy','processingTime'])
    assert.deepEqual(layer.summary['P6/'+kind][axis],rates[(kind==='process'?'ALL':'P6')+'/'+kind][axis]);
assert.equal(layer.summary['P6/process'].productionXPOutput.STATIC,21);
const generation=read('layers.json').filter(x=>x.provider==='exoticgarden'&&x.generation);
assert.equal(generation.length,33);
assert.equal(new Set(generation.map(x=>x.generation.generates.block)).size,33);
const times=layer.summary['P6/process'].processingTime;
assert.deepEqual([times.STATIC,times.UNKNOWN,times['N/A']],[2256,64,484]);
const gear=read('layers.json').filter(x=>x.layer==='process'&&db.machines[x.machineId]?.implementation.endsWith('.GearTransformer'));
assert.equal(gear.length,50);
assert(gear.every(x=>x.axes.processingTime==='UNKNOWN'&&x.axes.batchEnergy==='STATIC'));
assert.equal(db.delegations.filter(d=>d.conflict).length,0);
assert.equal(db.delegations.filter(d=>d.formula).length,4);
const mock=structuredClone(db.addons.infinityexpansion);
mock.delegated.find(d=>d.coreClass==='AutoEnchanter').overrides.push('tick');
assert.equal(require('./production.cjs').delegated({infinityexpansion:mock},db.machines).filter(d=>d.formula).length,3);
assert.equal(db.delegations.filter(d=>d.network).length,3);
assert.equal(db.delegations.filter(d=>d.transfer).length,2);
assert.equal(db.actionXP[0].input.unit,'XP_LEVEL');
assert.equal(db.actionXP[0].input.value,1);
assert.equal(db.processes.filter(p=>p.stages).length,9);
const candidates=db.normalized.filter(x=>x.alternatives);
assert.equal(candidates.filter(x=>x.alternatives.every(p=>p.mechanism.endsWith('CONVERSION'))).length,156);
assert.equal(candidates.filter(x=>x.alternatives.every(p=>p.mechanism==='MOB_COLLECTION')).length,3);
assert(candidates.every(x=>x.alternatives.length===3&&x.row.machineId===null&&x.row.gate==='HOLD'));
assert.equal(r.groups['exoticgarden:kitchen'].registered.value,30);
assert.equal(r.groups['infinityexpansion:harvesting_void'].condition.fileValue,false);
assert.equal(r.groups['infinityexpansion:harvesting_void'].registered.value,35);
assert.equal(Object.keys(r.providers).length,5);
assert.equal(new Set(Object.values(r.groups).map(g=>g.numericId)).size,284);
const colliding=['slimefun:coal_generator','slimefun:bio_reactor'];
assert.equal(r.storageAliases.length,1);
assert.deepEqual(r.storageAliases[0].ids,colliding);
assert.deepEqual(colliding.map(id=>r.groups[id].registered.value),[14,18]);
assert.deepEqual(require('./research.cjs').reload(r,[173],Object.keys(r.groups)),colliding);
assert.deepEqual(require('./research.cjs').reload(r,[173],colliding.slice(1)),colliding.slice(1));
for(const id of colliding){
    const target=r.groups[id].items[0];
    assert(!db.normalized.some(x=>x.itemId===target));
    const row=normalize(target,{recipeId:'alias-fixture',output:1},db.machines,db);
    assert(row.reasons.includes('researchStorageAlias'));
    assert.equal(row.gate,'HOLD');
}
assert.equal(layer.summary['P6/variant'].batchEnergy.STATIC,78);
assert.equal(layer.summary['P6/derived'].processingTime.STATIC,29);
assert.equal(Object.values(r.groups).flatMap(g=>g.items).length,655);
const staged=db.processes.filter(p=>p.stages);
assert(staged.every(p=>p.executionModel.debits===31&&p.executionModel.batchJ===6200));
const probe=structuredClone(staged[0]);
probe.stages[1].energyPerAttempt++;
assert.equal(require('./addon-models.cjs').processModel(probe,db.machines[probe.machineId]),null);
const xpRow=db.processes.find(p=>p.productionXP.output.state==='STATIC');
const badXp=structuredClone(xpRow); badXp.conditions=['每次產出累積 0 XP'];
assert.throws(()=>require('./production.cjs').xp(badXp),/XP candidate mismatch/);
const wrong=structuredClone(db.addons.infinityexpansion);
wrong.delegated.find(d=>d.coreClass==='ElectricSmeltery').settings.setProcessingSpeed++;
const invalid=require('./production.cjs').derive({infinityexpansion:wrong},db.machines,r.commit);
assert(invalid.every(a=>a.variants.some(v=>!v.metrics)));
const currentReview=renderNormalizedReview(doc,{},{met:db});
assert.equal((currentReview.match(/^  - V5\.5 /gm)||[]).length,1237);
const powered = [...byId.values()].filter(row=>row.metrics?.progressTicks!=null);
assert.equal(powered.length,568);
const {bioMetrics}=require('./contract.cjs');
for(const row of powered) {
    const m=db.machines[row.machineId], n=row.registration.ticks;
    assert.deepEqual(bioMetrics([row],db),{tick:{qty:(n+1)*10},energy:{qty:-2*m.effective.getEnergyConsumption}},row.recipeId);
    assert.equal(row.metrics.batchJ,(n+1)*m.effective.getEnergyConsumption);
    if (n===0) assert.equal(bioMetrics([row],db).tick.qty,10);
    assert.equal(row.metrics.cycleTicks,n+2);
    assert.equal(row.gate,'HOLD');
}
assert.equal((currentReview.match(/SF5 官方預設，含輸出扣電/g)||[]).length,568);
assert.deepEqual(bioMetrics([byId.get('recipe-43e94f105c796110d95185e5')],db),{tick:{qty:410},energy:{qty:-20}});
const auto=[...byId.values()].filter(row=>row.machineId==='slimefun:ENHANCED_AUTO_CRAFTER');
assert.equal(auto.length,210);
assert.deepEqual(auto.map(r=>r.recipeId).sort(),Object.keys(require('./autocraft/approved.json')).sort());
assert.equal((currentReview.match(/SF5 官方預設，滿載連續生產/g)||[]).length,210);
for(const row of auto){
    assert.deepEqual(bioMetrics([row],db),{tick:{qty:10},energy:{qty:-32}},row.recipeId);
    assert.equal(row.metrics.batchJ,16);
    assert.equal(row.metrics.successfulInvocation,true);
    assert.equal(row.gate,'HOLD');
}
const expectedPower=new Set([...auto,...powered]);
for(const {row} of db.normalized) {
    const actual=bioMetrics([row],db);
    assert.equal(actual.energy.qty!=null,expectedPower.has(row),row.recipeId);
}
assert.equal(expectedPower.size,568+210);
assert(db.normalized.every(({row})=>row.gate==='HOLD'));
const review=renderNormalizedReview(doc,{},{met:db,legacyR6:true});
assert.match(review,/slimefun:electric_furnaces（註冊 15 XP_LEVEL/);
assert.match(review,/slimefun:butcher_androids（註冊 32 XP_LEVEL/);
assert.equal((review.match(/登錄 \d+ ticks/g)||[]).length,568);
fs.writeFileSync(path.join(dir,'decision-example.md'),review,{flag:'wx'});
console.log('SF5-MET verified: research 285/655, Core rows 1237, processes 2804, all production gates HOLD');
