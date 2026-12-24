const {evaluate,digest}=require(process.argv[2]+'/review.cjs'),assert=require('node:assert/strict');
const sf='a'.repeat(64),plugins=[{name:'SF',sha256:sf}];
const prod='ELECTRIC_INGOT_FACTORY', machines=[prod,...['','_2','_3'].flatMap(s=>['FREEZER'+s,'ELECTRIC_DUST_WASHER'+s])];
const pin={paperBuild:'MC26',paperSha256:sf,jarSha256:sf,exporterSha256:sf,sessionId:'s',captureId:'c',context:'freezer-false',pluginHash:digest(JSON.stringify(plugins))};
const fixture=events=>({manifest:{...pin,plugins},registry:{...pin,items:machines.map((id,i)=>({id,enabled:true,runtimeConfiguration:{getSpeed:id.endsWith('_3')?8:id.endsWith('_2')?2:1,getEnergyConsumption:2},settings:{'use-vanilla-ratios':false}}))},
 probe:{...pin,truncated:false,failures:0,events:[{kind:'processing-registration',phase:'startup-postsetup'},...events].map((e,i)=>structuredClone({...e,sessionId:'s',captureId:'c',sequence:i+1}))}});
const state=()=>({inventory:{contents:Array(27).fill(null)},operation:{active:false,available:true}});
function tick(id,loc='L',machineId=prod){
 const a={machineId,thread:1,executionContextVerified:true,executionId:id,location:loc,deviceScopeId:loc,...state(),effectiveConfiguration:{getSpeed:1,getEnergyConsumption:2}};
 return [{...a,kind:'execution-before'},{...structuredClone(a),kind:'execution-after'}];
}
const gold={slimefunId:'GOLD_DUST',amount:1};
const pair=tick('a');pair[0].inventory.contents[19]=gold;pair[1].inventory.contents[24]={slimefunId:'GOLD_4K',amount:1};
const extra=tick('b','Y'),inter=[pair[0],...extra,pair[1]];
const results=[];
function run(name,events,modify,expected='fail'){
 const x=fixture(events);modify?.(x.probe.events,x);
 let r;try{r=evaluate(x,pin)}catch(e){r={status:'FAIL_'+e.message,rows:[]}}
 const ok=r.status==='STRUCTURAL_ONLY',salt=r.rows.filter(t=>t.status==='SALT_REVIEW_CANDIDATE').length;
 assert.ok(!r.executionVerified&&r.rows.every(t=>!t.executionVerified));
 assert.equal(ok,expected!=='fail',name+JSON.stringify(r.rows.map(t=>t.status)));
 if(expected==='salt')assert.equal(salt,3);
 if(expected==='manual')assert.ok(r.rows.every(t=>t.review.delivery==='MANUAL'));
 results.push([name,r.status,salt,r.rows.map(t=>t.status)]);
}
run('P01',tick('a'),null,'manual');run('P02',inter,null,'manual');
const cases=[
 e=>e[2].machineId='FREEZER',
 e=>e[2].inventory.contents[24].slimefunId='IRON',
 e=>e[1].inventory.contents[19].slimefunId='DIRT',
 e=>e[1].inventory.contents[19].amount=2,
 e=>e[2].inventory.contents[24]=null,
 e=>e.push({...e[2],sequence:4}),
 e=>e.pop(),
 e=>e[2].sessionId='x',
 e=>{e[1].kind='execution-after';e[2].kind='execution-before'},
 (e,x)=>x.registry.items[1].settings['use-vanilla-ratios']=true,
 e=>e[2].effectiveConfiguration.getSpeed=2,
 e=>e[4].deviceScopeId='Y',
 e=>e[2].location='Z',
 e=>e[2].thread=3,
 (e,x)=>x.probe.truncated=true,
 (e,x)=>x.manifest.jarSha256='other',
 e=>e.splice(1),
 e=>e[0].kind='other',
 e=>{delete e[1].inventory;delete e[1].operation},
 e=>{delete e[2].deviceScopeId;e[2].kind='execution-abrupt'},
 e=>e[2].sequence=2];
cases.forEach((fn,i)=>run('N'+String(i+1).padStart(2,'0'),i===11?inter:pair,fn,i>=1&&i<=4?'manual':'fail'));
function salt(s,speed){
 const id='ELECTRIC_DUST_WASHER'+s;
 const [b,a]=tick('a'+s,'X'+s,id),[f,z]=tick('f'+s,'X'+s,id);
 for(const e of [b,a,f,z])e.effectiveConfiguration={legacyMode:false,speed};
 const sand={material:'minecraft:sand',plain:true,amount:1},product={slimefunId:'SALT',amount:1};
 b.inventory.contents[19]=sand;z.inventory.contents[24]=product;
 a.operation={active:true,operationId:'op'+s,available:true};
 f.operation={...a.operation,isFinished:true,results:[product]};
 f.charge=8;z.charge=6;
 return [b,{...b,kind:'dynamic-recipe-selection',selected:true,inputs:[sand],outputs:[product],ticks:Math.floor(4/speed)},a,f,z]
}
const tiers=[...salt('',1),...salt('_2',2),...salt('_3',8)];
[null,e=>e[5].inventory.contents[24].amount=2,e=>e[5].inventory.contents[24]=null,e=>e[5].deviceScopeId='Y',e=>e[5].machineId+='_3',e=>e[5].charge++, (e,x)=>x.registry.items[2].runtimeConfiguration.getSpeed++,e=>{e.splice(3,0,{kind:'other',captureId:'c',sessionId:'s'});e.forEach((v,i)=>v.sequence=i+1)},e=>{for(const i of [4,5])e[i].effectiveConfiguration.legacyMode=true},e=>{e[4].location=e[5].location='Y'},e=>e[2].inputs[0].material='minecraft:dirt',e=>assert.equal(e[12].ticks,0)].forEach((fn,i)=>run('S'+String(i).padStart(2,'0'),tiers,fn,[0,7,11].includes(i)?'salt':'fail'));
run('cross-capture',pair,e=>e[2].captureId='z');run('registry-cross',pair,(e,x)=>x.registry.captureId='z');
run('capacity',pair,e=>e.length=50000);run('wrong-operation',tiers,e=>e[4].operation.operationId='other');
console.log(JSON.stringify(results,null,1));
const targets=require(process.argv[2]+'/targets.cjs');
assert.equal(targets('freezer-false',{}).length,16);
assert.equal(targets('freezer-true',{}).length,2);
assert.ok(targets('freezer-true',{}).every(r=>r.state==='FAIL_CAPTURE'));
assert.equal(targets('freezer-false',evaluate(fixture(pair),pin)).find(t=>t.machine===prod).state,'STRUCTURAL_ONLY');
const abrupt=fixture(pair);abrupt.probe.events[2].kind='execution-abrupt';
assert.equal(targets('freezer-false',evaluate(abrupt,pin)).find(t=>t.machine===prod).state,'FAIL_EVENT');
