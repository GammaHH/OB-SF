'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {xpClass,delegation}=require('../../BIO engine/SF5-MET/execution.cjs');
const {special,timing,directXP}=require('../../BIO engine/SF5-MET/r4-models.cjs');
const {compare}=require('../../BIO engine/SF5-MET/reconcile.cjs');
const pins=require('../../BIO engine/SF5-MET/addon-pins.json');
test('XP needs evidence, unit and explicit magnitude',()=>{
    const x={state:'STATIC',value:0,evidence:'tier',unit:'XP_POINTS'};
    assert.equal(xpClass(x),'PROVEN_ZERO');
    assert.equal(xpClass({...x,value:3}),'VALUE');
    for(const patch of [{value:null},{unit:'J'},{value:-1},{evidence:null},{state:'UNKNOWN'}])
        assert.equal(xpClass({...x,...patch}),'UNKNOWN');
    assert.equal(xpClass({state:'NOT_APPLICABLE'}),'UNKNOWN');
});
test('same numeric research key does not collapse two registrations',()=>{
    const live=Array.from({length:261},(_,i)=>({id:'a:'+i,numericId:i||173,unit:'XP_LEVEL',value:i,items:[String(i)]}));
    const groups=Object.fromEntries(live.map(g=>[g.id,{numericId:g.numericId,registered:{unit:g.unit,value:g.value},items:g.items}]));
    assert.deepEqual(compare(groups,live),[]);
    live[173].items=[];
    assert.throws(()=>compare(groups,live));
    live[173].items=['173'];
    live[173].unit='XP_POINTS';
    assert.throws(()=>compare(groups,live));
    live[173]=live[0];
    assert.throws(()=>compare(groups,live));
});
test('manual delay and dropped item trigger stay conditional',()=>{
    const p={provider:'dynatech',mechanism:'RECIPE_TYPE_REGISTRATION',sourceRecord:{recipeType:'slimefun:magic_workbench'},
        source:{file:'a/registries/Recipes.java',line:1},slots:Array(9),outputs:[{}],
        evidence:['SOURCE_VERIFIED','JAR_SOURCE_PARITY_VERIFIED'],conditions:['由 slimefun:magic_workbench 的核心執行裝置處理']};
    assert.equal(special(p).delayMCTicks,60);
    assert.equal(special(p).overflowDelayMCTicks,0);
    assert.equal(special({...p,slots:[]}),null);
    assert.equal(special({...p,evidence:[]}),null);
    assert.equal(timing({machineId:'slimefun:STRAINER_BASE'},{meanTicks:0}),null);
    assert.equal(timing({machineId:'slimefun:STRAINER_BASE'},{meanTicks:20}).probabilityPerCallback,0.05);
});
test('conflicting delegation and unpinned XP source fail closed',()=>{
    const d={provider:'networks',version:pins.networks.commit,network:{unit:'NETWORK_POWER'},coreClass:'NetworkEncoder'};
    assert.equal(delegation(d,{enabled:true}).threshold,'>=');
    assert.equal(delegation({...d,conflict:true},{enabled:true}),null);
    const p={provider:'networks',executionModel:{evidence:'executor'},evidence:['SOURCE_VERIFIED','JAR_SOURCE_PARITY_VERIFIED']};
    const m={version:d.version,implementation:'NetworkQuantumWorkbench'};
    assert.equal(directXP(p,m).input.state,'NOT_APPLICABLE');
    assert.equal(directXP(p,{...m,version:'changed'}),null);
});

const lib=name=>require('../../BIO engine/SF5-MET/'+name+'.cjs');
test('successful GearTransformer invocation proves a debit but no recharge time',()=>{
    const m={implementation:'GearTransformer',capacity:120,version:pins.infinityexpansion.commit};
    const p={provider:'infinityexpansion',parameters:{energyPerUse:120},evidence:['SOURCE_VERIFIED','JAR_SOURCE_PARITY_VERIFIED']};
    const model=lib('families').execution(p,m);
    assert.equal(model.batchJ,120);
    const axes=lib('coverage').dimensions(model,p);
    assert.deepEqual([axes[0],axes[1],axes[5],axes[6]],['STATIC','UNKNOWN','UNKNOWN','UNKNOWN']);
    assert.equal(lib('layers').state(['STATIC','UNKNOWN']),'UNKNOWN');
    assert.equal(lib('coverage').dimensions({successfulInvocation:true,cycleTicks:1},null)[1],'STATIC');
});
test('conditional executors preserve intervals, debit counts and source restrictions',()=>{
    assert.equal(timing({machineId:'slimefun:DYNATECH_ORECHID'},{attemptInterval:10}).interval,10);
    assert.equal(timing({provider:'supreme',mechanism:'RANDOM_GENERATION'},{attemptInterval:3}).interval,3);
    const machine={enabled:true,implementation:'MaterialHive',version:pins.dynatech.commit,capacity:500,speed:2,consumption:20};
    const p={provider:'dynatech',raw:{ticks:6,beeAdjusted:{secondsBase:3}},parameters:{energyPerTick:20},
        executionModel:{evidence:'callback'},evidence:['SOURCE_VERIFIED','JAR_SOURCE_PARITY_VERIFIED']};
    assert.equal(lib('families').execution(p,machine).batchJ,140);
    assert.equal(directXP(p,{...machine,implementation:'Other'}),null);
    const s={...p,provider:'supreme',source:{file:'A.java',line:1},raw:{speed:2,searchTicks:1,baseTicks:6,ticks:4}};
    assert.equal(lib('supreme').execution(s,{...machine,implementation:'VirtualGarden',version:pins.supreme.commit}).debits,4);
    const d={provider:'networks',version:pins.networks.commit,network:{unit:'NETWORK_POWER'},coreClass:'NetworkAutoCrafter'};
    assert.equal(delegation(d,machine).threshold,'>');
});
test('delegation and alternative routes retain eligibility and uncertainty',()=>{
    const machine='slimefun:GEO_MINER',m={enabled:true,speed:2,consumption:4,implementation:'a.GEOMiner'};
    const entry={row:{outputs:[{qty:1}]},provider:'dynatech',sourceType:'GEO_MINER',itemId:'slimefun:END_ESSENCE'};
    const {routes}=lib('r4-models');
    assert.equal(routes(entry,{machines:{[machine]:m},processes:[]})[0].metrics.debits,7);
    const process={provider:entry.provider,mechanism:'RECIPE_TYPE_REGISTRATION',executionModel:{executor:machine},
        outputs:[{id:entry.itemId,qty:1}],sourceRecord:{recipeType:'test'}};
    assert.equal(routes({...entry,sourceType:'NULL'},{machines:{},processes:[process]})[0].gate,'HOLD');
    const delegated=['GEOMiner','AutoEnchanter','AutoDisenchanter'].map((coreClass,i)=>({coreClass,machine:String(i),settings:{},overrides:[]}));
    const en={...m,implementation:'a.SlimefunExtension$1'};
    const rows=lib('production').delegated({infinityexpansion:{pin:pins.infinityexpansion,delegated}},{0:m,1:en,2:en});
    assert.equal(rows[0].metrics.debits,7);
    assert.deepEqual(rows.slice(1).map(r=>r.formula.multiplier),[75,90]);
});
test('independent audit, live cadence and research evidence reject near misses',()=>{
    const {batchJ,checkDelay}=lib('audit-core');
    assert.equal(batchJ({getEnergyConsumption:2},8),18);
    assert.throws(()=>checkDelay({delayMCTicks:0},{delay:60}),assert.AssertionError);
    const {checkBatch}=lib('verify-live');
    const verify=(rows,j)=>checkBatch(rows,'start',['finish'],1,j,8,{cost:2});
    verify(['finish','start'],18);
    assert.throws(()=>verify(['finish','wait','start'],18),assert.AssertionError);
    assert.throws(()=>verify(['finish','start'],16),assert.AssertionError);
    const collector=lib('production').actionXP('fixture').find(a=>a.action==='XP_COLLECTOR');
    assert.equal(collector.input.unit,'XP_POINTS');
    assert.equal(collector.storage.withdrawPerFlask,10);
    assert.equal(collector.storage.loopBound,'storedBefore');
});

test('container, speed and XP mutation controls run through node test',()=>{
    const model=lib('addon-models').processModel;
    const m={id:'test',implementation:'Foundry',version:pins.supreme.commit,speed:2,consumption:20,enabled:true};
    const p={provider:'supreme',machineId:m.id,evidence:['SOURCE_VERIFIED'],parameters:{energyPerTick:20},
        raw:{searchTicks:1,baseTicks:29,ticks:16,speed:2}};
    assert.equal(model(p,m).cycleTicks,17);
    p.raw.speed=1;
    assert.equal(model(p,m),null);
    assert.equal(lib('contract').container(8,4).debits,9);
    assert.equal(lib('contract').container(8,4).cycleTicks,10);
    assert.throws(()=>lib('research').cost(1,'ANY','test'));
    const card={machineId:'slimefun:MOB_SIMULATION_CHAMBER',provider:'infinityexpansion',mechanism:'RANDOM_GENERATION',
        inputs:[{id:'slimefun:ZOMBIE_DATA_CARD',consumed:false}],evidence:['SOURCE_VERIFIED','JAR_SOURCE_PARITY_VERIFIED'],
        raw:{ticks:20},parameters:{energyPerTick:450},conditions:['每次產出累積 2 XP']};
    assert.doesNotThrow(()=>assert.equal(lib('production').xp(card).output.value,2));
});

test('world generation preserves distinct targets even with empty item output',()=>{
    const {generation}=lib('layers');
    const project=block=>generation({mechanism:'WORLD_GENERATION',outputs:[],sourceRecord:{
        variant:'BUSH',generates:{block,attemptChancePerChunk:0.01},limits:['soil']}});
    assert.notDeepEqual(project('grape'),project('berry'));
    assert.equal(project('grape').generates.attemptChancePerChunk,0.01);
});

test('unverified JAR, missing electricity and callback duration fail closed',()=>{
    const {verifyPlugins}=lib('addon-snapshot');
    const plugin={name:'InfinityExpansion',enabled:true,sha256:pins.infinityexpansion.jar};
    verifyPlugins([plugin],['infinityexpansion']);
    for(const plugins of [[],[plugin,plugin],[{...plugin,enabled:false}],[{...plugin,sha256:'0'.repeat(64)}]])
        assert.throws(()=>verifyPlugins(plugins,['infinityexpansion']),/JAR mismatch/);
    assert.equal(lib('coverage').dimensions(null,null)[0],'UNKNOWN');
    const row={metrics:{successfulInvocation:true,batchJ:120},reasons:[]};
    assert.match(lib('contract').describe(row),/週期 UNKNOWN/);
});
test('Core audit rejects wrong scheduled and overflow delay on a normalized row',()=>{
    const reference=new Map([['r',{id:'r',item:'x',machine:'m',qty:1,batchEnergy:'N/A',delay:60,overflow:0}]]);
    const run=(delayMCTicks,overflowDelayMCTicks)=>lib('audit-core').auditRows(reference,{normalized:[{
        provider:'slimefun5',itemId:'x',row:{recipeId:'r',machineId:'m',outputs:[{qty:1}],
            metrics:{energy:'NOT_APPLICABLE',delayMCTicks,overflowDelayMCTicks}}}]});
    run(60,0);
    assert.throws(()=>run(0,0),assert.AssertionError);
    assert.throws(()=>run(60,60),assert.AssertionError);
});
test('batch trace verification rejects a missing debit or extra idle callback',()=>{
    const run=(debit,idle)=>{
        const rows=[0,1].flatMap(i=>[
            {phase:'START',inventory:{before:2-i,after:1-i},after:{operationId:i},delta:0},
            {phase:'FINISH',inventory:{before:i,after:i+1},before:{operationId:i},delta:debit}
        ]);
        if(idle)rows.splice(2,0,{phase:'OTHER'});
        const report={batches:[]};
        lib('verify-live').verifyBatches(rows,{cost:2},n=>n,0,report,{},false,false);
        assert.equal(report.batches.length,2);
    };
    run(2,false);
    assert.throws(()=>run(0,false),assert.AssertionError);
    assert.throws(()=>run(2,true),assert.AssertionError);
});

test('registry ticks do not imply a known power value or an exemption',()=>{
    const row=['Supreme','registry','/r',null,'m','UNKNOWN',{},null,'HOLD','executionModel'];
    const rates=lib('coverage').coverage([row],[],[],new Map([['/r',{ticks:4}]]),{});
    const energy=rates['ALL/registry'].batchEnergy;
    assert.equal(energy.UNKNOWN,1);
    assert.equal(energy['N/A'],0);
    assert.equal(energy.applicableOrPending,1);
});
test('addon binding verifies both digests and replaces earlier registrations',t=>{
    const fs=require('node:fs'),path=require('node:path');
    const tmp=fs.mkdtempDisposableSync(path.join(require('node:os').tmpdir(),'met-bind-'));
    t.after(()=>tmp.remove());
    const file=name=>path.join(tmp.path,name);
    const dir=path.resolve(__dirname,'../../BIO engine/SF5-MET');
    for(const name of ['addon-snapshot.cjs','contract.cjs','addon-pins.json'])fs.copyFileSync(path.join(dir,name),file(name));
    const {digest}=lib('contract');
    const id='slimefun:SUPREME_ADAMANTIUM_CAPACITOR';
    const items=[{id:id.slice(9),addon:'Supreme',className:'EnergyCapacitor',enabled:true,runtimeConfiguration:{getCapacity:16000}}];
    const raw=JSON.stringify({items});
    const manifest=JSON.stringify({plugins:[{name:'Supreme',enabled:true,sha256:pins.supreme.jar}],
        files:[{path:'registry.json',bytes:raw.length,sha256:digest(raw)}]});
    fs.writeFileSync(file('approved-manifest.json'),JSON.stringify({sha256:digest(manifest)}));
    const {bind,verifyCapacity,derivedCapacity}=require(file('addon-snapshot.cjs'));
    const config={'power-section.capacitor-adamantium-capacity':16000000,
        'power-section.capacitor-thornium-capacity':100000000,'options.limit-production-generators':false};
    const db={machines:{old:{provider:'Supreme'},core:{provider:'Slimefun'}},processing:[{machineId:'old'},{machineId:'core'}]};
    const apply=()=>bind(db,tmp.path,['supreme'],{supreme:{config}});
    fs.writeFileSync(file('manifest.json'),manifest+' ');
    fs.writeFileSync(file('registry.json'),raw);
    assert.throws(apply,/unapproved addon manifest/);
    fs.writeFileSync(file('manifest.json'),manifest);
    fs.writeFileSync(file('registry.json'),raw.replace('16000','16001'));
    assert.throws(apply,/addon registry drift/);
    fs.writeFileSync(file('registry.json'),raw);
    apply();
    assert.deepEqual(db.processing,[{machineId:'core'}]);
    assert(!db.machines.old);
    const m=db.machines[id];
    assert.equal(m.capacity,16000000);
    assert.equal(m.capacityEvidence.status,'CONFIG_DERIVED');
    assert.equal(m.firstStartConfiguration.getCapacity,16000);
    assert.equal(m.settingsOrigin,'ISOLATED_FIRST_START');
    assert.equal(m.effective,null);
    assert.equal(derivedCapacity('slimefun:SUPREME_THORNIUM_CAPACITOR',config).value,16000000);
    assert.throws(()=>verifyCapacity({...m,capacity:16000},config),/configReads/);
    assert.throws(()=>verifyCapacity(m,{...config,'power-section.capacitor-adamantium-capacity':42}),/configReads/);
});

require('node:test')('R6-01 pins approval and counts unknown registry processing time', () => {
    const check = require('node:assert/strict');
    const {coverage} = require('../../BIO engine/SF5-MET/coverage.cjs');
    check.equal(require('../../BIO engine/SF5-MET/approved-manifest.json').sha256,
        'e1080e7703e5fca19be7e4a5e23271fa48f4bbf0f5d3c91bd14c693c79e801ff');
    const rows = ['a','b'].map(ptr => ['sf','registry',ptr,'','machine','','','','HOLD','']);
    const processing = new Map([['a',{ticks:5,static:{progressTicks:5}}],['b',{ticks:7,static:null}]]);
    const time = coverage(rows,[],[],processing,{})['ALL/registry'].processingTime;
    check.deepEqual([time.UNKNOWN,time['N/A'],time.coveredPct],[1,0,50]);
});
