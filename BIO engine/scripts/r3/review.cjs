'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),{isDeepStrictEqual:eq}=require('node:util');
const digest=b=>require('node:crypto').createHash('sha256').update(b).digest('hex');
const prod=/^ELECTRIC_(INGOT_FACTORY(_[23])?|INGOT_PULVERIZER|ORE_GRINDER(_[23])?|SMELTERY(_2)?)$/;
const washer=/^ELECTRIC_DUST_WASHER(_[23])?$/;
const cold=/^FREEZER(_[23])?$/;
const good=x=>typeof x==='string'&&x.trim().length>0;
const binding=['machineId','location','deviceScopeId','thread','effectiveConfiguration'];
const operationBinding=binding.filter(key=>key!=='thread');
function evaluate({manifest:m,probe:p,registry:r},pin){
 const check=(x,msg)=>{if(!x)throw Error(msg)};
 for(const key of ['sessionId','captureId']){
  check(good(m[key])&&m[key]===p[key]&&m[key]===r[key]&&m[key]===pin[key],'CAPTURE_'+key);
 }
 for(const k of ['context','paperSha256','exporterSha256','jarSha256'])check(good(pin[k])&&m[k]===pin[k],'ARTIFACT_'+k);
 check(pin.paperBuild===r.paperBuild&&good(r.paperBuild)&&pin.pluginHash===digest(JSON.stringify(m.plugins))&&m.plugins.length&&m.plugins.every(t=>/^[a-f0-9]{64}$/.test(t.sha256)),'ENVIRONMENT');
 check(['freezer-true','freezer-false'].includes(m.context)&&['FREEZER','FREEZER_2','FREEZER_3'].every(id=>r.items.find(x=>x.id===id)?.settings?.['use-vanilla-ratios']===(m.context==='freezer-true')),'FREEZER_CONFIG');
 check(p.truncated===false&&p.failures===0&&p.events.length<50000,'INCOMPLETE');
 const groups=new Map(),rows=[],n=p.events.length;
 for(const [idx,e] of p.events.entries()){
  check(e.sessionId===m.sessionId&&e.captureId===m.captureId&&e.sequence===idx+1,'EVENT_BINDING');
  if(![prod,washer,cold].some(t=>t.test(e.machineId))||!['execution-before','execution-after','execution-abrupt','dynamic-recipe-selection'].includes(e.kind))continue;
  check(good(e.executionId),'NO_EXECUTION');
  if(!groups.has(e.executionId))groups.set(e.executionId,[]);
  groups.get(e.executionId).push(e);
 }
 const pairs=[];
 for(const [id,g] of groups){
  const b=g[0],a=g.at(-1),machine=r.items.find(t=>t.id===b.machineId&&t.enabled);
  const status={id,machine:b.machineId,scope:b.deviceScopeId,location:b.location,thread:b.thread,sequences:g.map(x=>x.sequence),config:b.effectiveConfiguration,operationBefore:b.operation?.operationId,operationAfter:a.operation?.operationId,status:'STRUCTURAL_ONLY',executionVerified:false};
  rows.push(status);
  try{
   check(!g.some(e=>e.kind==='execution-abrupt'),'ABRUPT');
   check(machine&&b.kind==='execution-before'&&a.kind==='execution-after'&&g.length<=3&&g.slice(1,-1).every(e=>e.kind==='dynamic-recipe-selection'),'PAIR_ORDER');
   check(good(b.location)&&good(b.deviceScopeId)&&Number.isSafeInteger(b.thread)&&b.thread>0&&b.effectiveConfiguration&&Object.keys(b.effectiveConfiguration).length&&g.every(e=>e.executionContextVerified===true&&binding.every(k=>eq(b[k],e[k]))),'CONTEXT');
   const cfg=machine.runtimeConfiguration;
   if(washer.test(b.machineId))check(b.effectiveConfiguration.speed===cfg.getSpeed&&typeof b.effectiveConfiguration.legacyMode==='boolean','SPEED');
   else check(Object.keys(b.effectiveConfiguration).every(k=>eq(cfg[k],b.effectiveConfiguration[k]))&&Object.keys(cfg).filter(k=>['getCapacity','getSpeed','getEnergyConsumption'].includes(k)).every(k=>eq(cfg[k],b.effectiveConfiguration[k])),'CONFIG');
   for(const e of [b,a])check(Array.isArray(e.inventory?.contents)&&e.inventory.contents.length&&e.operation?.available===true&&typeof e.operation.active==='boolean'&&(!e.operation.active||good(e.operation.operationId)),'STATE_MISSING');
   check(!(b.operation.active&&a.operation.active)||b.operation.operationId===a.operation.operationId,'OPERATION');
   status.inventoryBefore=b.inventory.contents;status.inventoryAfter=a.inventory.contents;
   status.charge=[b.charge,a.charge];status.operation=[b.operation,a.operation];
   status.review={material:'MANUAL',quantity:'MANUAL',selection:'MANUAL',delivery:'MANUAL',elapsed:'NOT VERIFIED'};
   pairs.push({b,a,s:g.length===3?g[1]:null,status,cfg});
  }catch(error){status.status='FAIL_'+error.message}
 }
 for(const {b,a,s,status,cfg} of pairs){
  if(!s||!washer.test(b.machineId)||!s.selected)continue;
  try{
   const sand=x=>x?.material==='minecraft:sand'&&x.plain===true&&!x.slimefunId?x.amount:0;
   const salt=x=>x?.slimefunId==='SALT'?x.amount:0;
   const tally=e=>[24,25].reduce((sum,i)=>sum+salt(e.inventory.contents[i]),0);
   check(s.inputs?.length===1&&sand(s.inputs[0])===1&&s.outputs?.length===1&&salt(s.outputs[0])===1,'SELECTION');
   check(!b.operation.active&&a.operation.active&&sand(b.inventory.contents[19])===1&&a.inventory.contents[19]===null,'CONSUMPTION');
   const op=a.operation.operationId;
   const chain=pairs.filter(q=>q.b.operation.operationId===op||q.a.operation.operationId===op);
   const ends=chain.filter(q=>q.b.operation.active&&q.b.operation.operationId===op&&!q.a.operation.active);
   check(ends.length===1,'FINISH_COUNT');
   const {b:f,a:z}=ends[0];
   check(f.sequence>a.sequence&&operationBinding.every(k=>eq(f[k],b[k]))&&f.operation.isFinished===true&&f.operation.active&&!z.operation.active&&eq(f.operation.results,s.outputs),'COMPLETION');
   check(chain[0].b===b&&chain.at(-1)===ends[0],'OPERATION_BOUNDS');
   let waiting=false;
   for(const [i,q] of chain.entries()){
    check(operationBinding.every(k=>eq(q.b[k],b[k])),'OPERATION_CHAIN');
    if(!i)continue;
    check(q.b.sequence>chain[i-1].a.sequence&&q.b.operation.active&&q.b.operation.operationId===op,'OPERATION_ORDER');
    if(q===ends[0])break;
    if(waiting||q.b.operation.isFinished===true){
     check(q.b.operation.isFinished===true&&eq(q.b.operation,q.a.operation)&&eq(q.b.operation.results,s.outputs)&&
      Number.isFinite(q.b.charge)&&q.b.charge>=0&&q.b.charge<cfg.getEnergyConsumption&&q.b.charge===q.a.charge&&
      eq(q.b.inventory,q.a.inventory),'STARVED_STATE');
     waiting=true;
    }
   }
   check(f.inventory.contents.length>25&&z.inventory.contents.length>25&&tally(z)-tally(f)===1,'DELIVERY');
   check(cfg.getSpeed>0&&cfg.getEnergyConsumption>0&&Number.isFinite(f.charge)&&Number.isFinite(z.charge)&&f.charge-z.charge===cfg.getEnergyConsumption&&s.ticks===Math.floor(4/cfg.getSpeed),'ENERGY_OR_TICKS');
   status.status='SALT_REVIEW_CANDIDATE';status.completion=z.sequence;status.configuredTicks=s.ticks;
  }catch(error){status.status='FAIL_'+error.message}
 }
 const registration=p.events.some(e=>e.kind==='processing-registration'&&e.phase==='startup-postsetup');
 return {session:m.sessionId,capture:m.captureId,used:n,remaining:50000-n,stop:n>=45000,registrationObserved:registration,executionVerified:false,rows,
 status:!registration?'FAIL_NO_REGISTRATION':!rows.length?'FAIL_NO_TARGET':rows.some(x=>x.status.startsWith('FAIL'))?'FAIL_TARGET':'STRUCTURAL_ONLY'};
}
module.exports={evaluate,digest};
if(require.main===module){
 const [folder,pinPath,out,inventory,inventoryHash,paper]=process.argv.slice(2);
 let context; let receipt={executionVerified:false,status:'FAIL_VALIDATION'};
 try{
  const pinBytes=fs.readFileSync(pinPath),pin=JSON.parse(pinBytes);
  context=pin.context; assert.match(pin.manifestSha256,/^[a-f0-9]{64}$/);
  const fixed=JSON.parse(fs.readFileSync(__dirname+'/pins.json'));
  const {validateBundle}=require('../lib/sf5-runtime-probe.cjs');
  const report=validateBundle(folder,{...fixed,manifestSha256:pin.manifestSha256,includeSnapshot:true});
  const {snapshotData:s}=report;
  receipt={...receipt,pinSha256:digest(pinBytes),manifestSha256:pin.manifestSha256,used:s.probe.events.length,remaining:50000-s.probe.events.length};
  assert.equal(pin.settingsHash,digest(JSON.stringify(s.registry.items.map(i=>[i.id,i.settings,i.runtimeConfiguration]))));
  receipt.environment=require('./environment.cjs').verify(s.manifest,inventory,inventoryHash,paper);
  assert.deepEqual(receipt.environment,pin.environment);
  Object.assign(receipt,evaluate(s,pin),{registrationComplete:report.registration?.complete===true,chainLookup:s.registry.plainChainmailLookup});
  process.exitCode=receipt.status==='STRUCTURAL_ONLY'?2:1;
 }catch(e){receipt.reason=e.message;process.exitCode=1}
 receipt.targets=(context?[context]:['freezer-false','freezer-true']).flatMap(c=>require('./targets.cjs')(c,receipt)); fs.writeFileSync(out,JSON.stringify(receipt,null,2),{flag:'wx'});
 console.log(receipt.status,receipt.used,receipt.remaining,receipt.reason||'');
}
