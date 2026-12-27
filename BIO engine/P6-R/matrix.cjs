'use strict'
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict')
const hash=x=>require('node:crypto').createHash('sha256').update(x).digest('hex')
const mod='BIO 相關模組/Slimefun解析器模塊/'
const {loadAdapters}=require('../'+mod+'addon_forward_adapters.js')
const {readBundle}=require('../'+mod+'addon_forward_evidence.js')
const {verifyAll}=require('../scripts/addon-registration-verify.cjs')
const mainModule=path.resolve(__dirname,'..',mod)
for(const [file,pin] of Object.entries({
 'addon_forward_profiles.js':'a56c5f1952245e13a1fb926c6e7403cebb8e9827fd63e9bf6ee688affe5dee1a',
 'addon_adapters/supreme.js':'bcf6c72a3b2d933dbbb8e7d4238c06b177d09f2622dff9279d4e07a35a333eb2',
 'addon_adapters/supreme.config.json':'5d0752e5747ef3f4da1c244d9619ebbfd54f9596810744df81729dd9638b09a5'
}))assert.equal(hash(fs.readFileSync(path.join(mainModule,file),'utf8').replace(/\r?\n/g,'\r\n')),pin,file)
const profiles=loadAdapters().profiles
const json=f=>JSON.parse(fs.readFileSync(f))
const pins=json('../Addon Forward/P6-2/P6-2-EVIDENCE-MANIFEST.json')
const addons=['infinityexpansion','dynatech','networks','exoticgarden','supreme']
function read(a,type){
 const file=a+'.'+type+'.json'
 const raw=fs.readFileSync('../Addon Forward/'+file,'utf8').replaceAll('\r\n','\n')
 assert.equal(hash(raw),pins.files.find(x=>x.path.endsWith('/'+file)).sha256,file)
 return JSON.parse(raw)
}
const expected=addons.map(a=>read(a,'expected'))
if(process.argv[2]==='--check-load'){
 for(const addon of addons){
  assert.ok(Object.hasOwn(profiles,addon),addon)
  read(addon,'candidates')
 }
 console.log('P6-R main profiles and evidence loaded:',addons.join(','))
}else{
const root=process.argv[2]||'D:/OB-SF-Archive/P4/runtime'
const {dynamic,exemption}=require('./fields.cjs')
let registry
const replay=[], rows=[], configs=new Map()
for(const pin of pins.bundles){
 const dirs=fs.readdirSync(root).map(d=>path.join(root,d,pin.bundle)).filter(fs.existsSync)
 assert.equal(dirs.length,1,pin.bundle)
 const b=readBundle(dirs[0])
 assert.equal(hash(b.bytes['manifest.json']),pin.manifestSha256)
 const r=verifyAll(expected,b,{profiles,pluginsRoot:'inputs/config'})
 console.log(pin.bundle,r.verdict,r.addons.map(x=>[x.addon,x.summary,x.failures]).flat().map(x=>JSON.stringify(x)).join(' '))
 assert.equal(r.verdict,pin.verdict)
 assert.equal(b.instrumentation.sessionId,pin.sessionId)
 replay.push({path:dirs[0],pin,result:r})
 if(r.verdict==='PASS')registry=b.registry
 if(r.verdict==='PASS')for(const item of b.registry.items){
 configs.set('slimefun:'+item.id,item)
 }
}
assert.equal(replay.length,16)
assert.ok(configs.size)
for(const addon of addons){
 const c=read(addon,'candidates')
 assert.deepEqual(c.items.map(i=>i.id).sort(),expected.find(e=>e.addon===addon).registrations.map(i=>i.id).sort())
 const groups={items:c.items,processes:c.processes,delegated:c.delegated,holds:c.holds,'coreDerived.generalRules':c.coreDerived.generalRules,'coreDerived.routes':c.coreDerived.routes,'coreDerived.providedMachines':c.coreDerived.providedMachines,'coreDerived.holds':c.coreDerived.holds,'constructions.entries':c.constructions.entries,'constructions.holds':c.constructions.holds}
 for(const [kind,list] of Object.entries(groups)) list.forEach((x,index)=>{
 const machines=kind==='coreDerived.routes'?x.machines:[]
 for(const target of machines?.length?machines:[x]){
 const machine=target.machine??target.id??target.itemId??target.machineIdentifier??null
 const item=configs.get(machine), cfg=item?.runtimeConfiguration??{}
 const fields={}
 for(const key of ['generates','stages','modifiers','energyPerTick','energyPerCraft','chargePerUse','energyPerUse','requiredCharge','chargeAfterCraft','energyProduced','speed','timing','conditions','inputs','outputs','matching','limits','settings','trigger','consumption','effect']){
 const value=target[key]??x[key]
 const empty=value!=null&&typeof value==='object'&&!Object.keys(value).length
 fields[key]=empty?{state:'EXPLICIT_EMPTY',reason:[addon,kind,index,key].join('/'),coverage:'NOT_VERIFIED'}:value==null?(Object.hasOwn(x,key)?'MISSING':'NOT_VERIFIED'):{state:dynamic(value)?'DYNAMIC':'SUPPORTED',value}
 }
 const reason=kind==='processes'&&exemption(addon,x)
 if(reason){
   for(const key of ['machine','energyPerTick','speed','capacity','machineTick'])if(x[key]==null)fields[key]={state:'NOT_APPLICABLE',reason}
 }
 const energy=target.energyPerTick??target.settings?.setEnergyConsumption
 const actual=cfg.getEnergyConsumption
 const speed=target.speed??x.timing?.speed
 rows.push({addon,kind,index,record:x,target,adapter:'MISSING',machine,mechanism:x.mechanism??x.rule??x.coreClass??x.role??x.code??kind,
 source:kind.endsWith('holds')?'HOLD':'SUPPORTED',execution:kind==='items'?'NOT_APPLICABLE':'NOT_VERIFIED',
 className:item?.className??'NOT_VERIFIED',config: Object.keys(cfg).length?cfg:'MISSING',
 speedComparison:typeof speed!=='number'?'NOT_VERIFIED':cfg.getSpeed==null?'MISSING':cfg.getSpeed===speed?'SUPPORTED':'HOLD',
 consumption:typeof energy!=='number'?'NOT_VERIFIED':actual==null?'MISSING':energy===actual?'SUPPORTED':'HOLD',
 fields})
 }
 })
}
for(const a of addons){
 const rr=rows.filter(r=>r.addon===a)
 console.log(a,JSON.stringify(Object.fromEntries(Object.entries(Object.groupBy(rr,r=>r.kind)).map(([k,g])=>[k,g.length]))))
 for(const state of ['MISSING','SUPPORTED','HOLD'])console.log(state,[...new Set(rr.filter(r=>r.consumption===state).map(r=>r.machine))].join(','))
}
assert.equal(rows.filter(r=>r.kind==='items').length,1107)
assert.equal(rows.filter(r=>r.kind==='processes').length,2804)
const links=require('./expand.cjs').expand(expected.map(e=>({candidate:read(e.addon,'candidates'),expected:e,profile:profiles[e.addon]})),registry)
const coverage={}
for(const r of [...rows,...links]){
 const id=[r.addon,r.machine,r.mechanism].join('|')
 const group=coverage[id]??={className:r.className,adapter:r.adapter,execution:r.execution,refs:[]}
 group.refs.push(r.kind+'/'+r.index)
}
const summary={}
for(const kind of new Set(rows.map(r=>r.kind))){
 summary[kind]=new Set(rows.filter(r=>r.kind===kind).map(r=>r.addon+'/'+r.index)).size
}
assert.deepEqual(summary,{items:1107,processes:2804,delegated:21,holds:38,'coreDerived.routes':29,'coreDerived.providedMachines':1,'coreDerived.generalRules':14,'constructions.entries':5,'constructions.holds':1})
const processRows=rows.filter(r=>r.kind==='processes')
const gaps=[...new Set(processRows.filter(r=>r.consumption==='MISSING').map(r=>[r.addon,r.machine,r.record.energyPerTick].join('/')))]
assert.equal(gaps.length,35)
assert.equal(new Set(gaps.map(g=>g.split('/')[1])).size,29)
assert.equal(processRows.filter(r=>r.record.energyPerTick===null).length,124)
assert.equal(processRows.filter(r=>!['energyPerTick','requiredCharge','chargePerUse'].some(k=>Object.hasOwn(r.record,k))).length,578)
const probability=processRows.filter(r=>r.record.outputs?.some(o=>o?.probability<1&&o.probability!=null))
assert.deepEqual(probability.map(r=>r.addon+'/'+r.index),require('./fixtures/probabilities.json'))
assert.equal(probability.length,293)
assert(probability.every(r=>r.fields.outputs.state==='DYNAMIC'))
assert.equal(processRows.filter(r=>r.fields.machine?.state==='NOT_APPLICABLE').length,118)
console.log(summary,gaps.length,probability.length,links.length)
fs.writeFileSync(process.argv[3],JSON.stringify({summary,gaps,replay,coverage,rows,links}),{flag:'wx'})
}
