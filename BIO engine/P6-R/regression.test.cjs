'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {verify,digest,legacy}=require('./verify.cjs')
const raw=fs.readFileSync(path.join(__dirname,'fixtures/accepted.json'))
const bytes=x=>Buffer.from(JSON.stringify(x))
const original=()=>JSON.parse(raw)
function expectFailure(data,code,pin=digest(data)){
 assert.throws(()=>verify(data,pin),{code})

}
test('only external reviewed sample returns fixture deliveries',()=>{
 const r=verify(raw,digest(raw))
 assert.equal(r.level,'FIXTURE_ONLY')
 assert.equal(r.delivered.length,2)
 assert.equal(r.execution,'NOT_VERIFIED')
 assert.deepEqual(verify(raw).delivered,[])
 expectFailure(raw,'digest','wrong')
})
function variant(label,edit){
 test(label,()=>{
  const v=original()
  edit(v[5],v[5][0])
  v[6][5]=v[5].reduce((n,o)=>n+o[7].length,0)
  v[6][6]=v[5].length
  const data=bytes(v)
  const r=verify(data,digest(data))
  assert.deepEqual(r,{level:'CONTENT_ONLY',delivered:[],execution:'NOT_VERIFIED'})
 })
}
variant('operation order',ops=>ops.reverse())
variant('second success',(ops,op)=>{
 const copy=structuredClone(op)
 for(const i of [3,4]){
  copy[i]=require('node:crypto').randomUUID()
  for(const e of copy[7])e[i-1]=copy[i]
 }
 ops.push(copy)
})
variant('starting charge',(_,op)=>{
 op[6][0]+=5
 for(const e of op[7]){
  e[10]+=5
  for(const d of e[14]){d[1]+=5;d[2]+=5}
 }
})
variant('elapsed offset',(_,op)=>op[7].forEach(e=>e[9]++))
function reject(label,code,edit){
 test(label,()=>{
  const v=original()
  edit(v[5][0][7],v[5],v)
  expectFailure(bytes(v),code)
 })
}
for(const [i,k] of 'session capture operation device thread order phase mcTick machineTick elapsed charge input output'.split(' ').entries()){
 reject(k,['identity','identity','identity','identity','thread','order','transition','clock','clock','clock','balance','inventory','inventory'][i],e=>{
  e[1][i]=i<4?require('node:crypto').randomUUID():i>=7&&i<=9?e[0][i]:e[1][i]+1
 })
}
reject('missing delivery','terminal',e=>e.pop())
reject('middle missing','order',e=>e.splice(2,1))
reject('duplicate','order',e=>e.push(e.at(-1)))
reject('reused operation','reuse',(_,o)=>{o[1][3]=o[0][3];for(const r of o[1][7])r[2]=o[0][3]})
reject('false success','outcome',(_,o)=>o[3][0]='success')
reject('target','target',(_,o,v)=>v[1]='x')
reject('live','schema',(_,o,v)=>v[0]='LIVE')
reject('empty','empty',(_,o,v)=>v[5]=[])
reject('lost operation','retention',(_,o)=>o.pop())
reject('loss counter','loss',(_,o,v)=>v[6][1]++)
reject('duration mismatch','duration',e=>e[2][9]++)
reject('cut','truncated',(_,o)=>o[0][5][4]=true)
reject('open','incomplete',(_,o)=>o[0][5][3]=1)
reject('unattributed','accounting',e=>e[1][14][0][1]++)
reject('changed debit','request',e=>e[1][14][0][0]++)
reject('missing debit','debitCount',e=>e[1][14].pop())
reject('failed debit','request',(_,o)=>o[1][7][1][14][0][3]=true)
reject('foreign supply','accounting',(_,o)=>o[5][7][1][13]=0)
reject('forged time','clock',e=>e[3][9]=-1)
const bad=require('./fixtures/quarantine.json')
for(const [i,reason] of ['abrupt','dropped','dropped','failures','incomplete'].entries()){
 test('java '+bad[5][i][0],()=>{
  const v=structuredClone(bad)
  v[5]=[v[5][i]]
  expectFailure(bytes(v),reason)
  if(i===4){v[5][0][5][3]=0;expectFailure(bytes(v),'accounting')}
 })
}
for(const addon of ['dynatech','infinityexpansion']){
 test('legacy quarantine '+addon,()=>{
  const c=require('../Addon Forward/'+addon+'.candidates.json')
  const dump={schema:'OB-SF Addon Processing Probe 1',items:[{id:'X',data:[{cycle:'x'},{opaque:'y'},{truncated:'z'}]}],failures:['X.error']}
  const r=legacy(dump,c)
  assert.equal(r.level,'HOLD')
  assert.equal(r.record.binding,'BINDING_FAIL')
  assert.deepEqual(r.gaps,['failure:X.error','cycle','opaque','truncated'])
  assert.throws(()=>legacy({...dump,schema:'unknown'},c),/格式不符/)
 })
}
test('legacy disallows unknown addon',()=>assert.throws(()=>legacy({},{addon:'networks'}),{code:'ERR_ASSERTION'}))
test('matrix structural controls',()=>{
 const {dynamic}=require('./fields.cjs')
 const {rows,links}=require('./COVERAGE-MATRIX-R3.json')
 const processes=rows.filter(r=>r.kind==='processes')
 assert.equal(processes.length,2804)
 const probability=processes.filter(r=>r.record.outputs?.some(o=>typeof o?.probability==='number'&&o.probability<1))
 assert.equal(probability.length,293)
 assert.deepEqual(probability.map(r=>r.addon+'/'+r.index),require('./fixtures/probabilities.json'))
 assert(probability.every(r=>dynamic(r.record.outputs)&&r.fields.outputs.state==='DYNAMIC'))
 assert(!dynamic({id:'random choices'}))
 assert(dynamic({weight:2}))
 assert.equal(links.length,13)
 for(const [field,total] of Object.entries({inputs:183,outputs:100,conditions:96,limits:604,settings:9})){
  const selected=rows.filter(r=>r.kind===(field==='settings'?'delegated':'processes')&&r.fields[field].state==='EXPLICIT_EMPTY')
  assert.equal(selected.length,total)
  assert(selected.every(r=>r.fields[field].reason&&r.fields[field].coverage==='NOT_VERIFIED'&&Object.keys(r.record[field]).length===0))
 }
 for(const [field,total] of Object.entries({generates:33,stages:9,modifiers:69})){
  const selected=processes.filter(r=>['DYNAMIC','SUPPORTED'].includes(r.fields[field].state))
  assert.equal(selected.length,total)
  for(const r of selected)assert.deepEqual(r.fields[field].value,r.record[field])
 }
 assert.equal(processes.filter(r=>r.machine===null&&r.source==='SUPPORTED'&&r.fields.machine?.state==='NOT_APPLICABLE').length,118)
})
test('P6-R loads main profiles and pinned evidence without archives',()=>{
 const result=require('node:child_process').spawnSync(process.execPath,['matrix.cjs','--check-load'],{cwd:__dirname,encoding:'utf8'})
 assert.equal(result.status,0,result.stderr)
 assert.equal(result.stdout.trim(),'P6-R main profiles and evidence loaded: infinityexpansion,dynatech,networks,exoticgarden,supreme')
})
test('archive replay',{skip:process.env.P6R_ARCHIVE?false:'Set P6R_ARCHIVE and prepare pinned config inputs per REGRESSION.md'},t=>{
 const out=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'p6r-'))
 t.after(()=>fs.rmSync(out,{recursive:true}))
 const run=require('node:child_process').spawnSync(process.execPath,['matrix.cjs',process.env.P6R_ARCHIVE,path.join(out,'matrix.json')],{cwd:__dirname,encoding:'utf8'})
 assert.equal(run.status,0,run.stderr)
 assert.equal(require(path.join(out,'matrix.json')).replay.length,16)
})


reject('extra field','shape',e=>e[0].push(1))
reject('changed capacity','config',(_,o,v)=>v[4][0]++)
reject('invalid id','uuid',(_,o,v)=>v[2]='bad')
reject('operation scope','scope',(_,o)=>o[0][1]=o[0][2])
reject('over capacity','initial',(_,o)=>o[0][6][0]=65)
reject('no events','count',(_,o)=>o[0][7]=[])
reject('flow overflow','flow',e=>e[0][13]=100)
reject('invalid ledger','ledger',e=>e[0][14]=null)
reject('false shortage','threshold',(_,o)=>{o[1][6][0]=8;o[1][7][0][10]=8})
reject('false no material','material',(_,o)=>{o[2][6][1]=1;o[2][7][0][11]=1})
reject('false full','room',(_,o)=>{o[3][6][2]=0;for(const e of o[3][7])e[12]=0})
const home=process.env.OBSF_PROBE_JDK||process.env.JAVA_HOME
const bin=name=>path.resolve(home||'.','bin',name+(process.platform==='win32'?'.exe':''))
const available=home&&fs.existsSync(bin('javac'))&&fs.existsSync(bin('java'))
function run(name,args){
 const r=require('node:child_process').spawnSync(bin(name),args,{cwd:__dirname,encoding:'utf8',timeout:30000})
 assert.ifError(r.error)
 assert.equal(r.status,0,r.stderr)
 return r.stdout
}
test('JDK 25 bytecode, collector and isolated captures',t=>{
 if(!available||!/^javac 25(?:[.\s]|$)/.test(run('javac',['-version']))){
  if(process.env.CI)assert.fail('CI requires JDK 25')
  return t.skip('Set OBSF_PROBE_JDK or JAVA_HOME to JDK 25')
 }
 const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'p6r-java-'))
 t.after(()=>fs.rmSync(dir,{recursive:true}))
 run('javac',['-g:none','-d',dir,'Core.java','Collector.java','Preflight.java','Probe.java','Toy.java','Controls.java'])
 const toy=path.join(dir,'Toy.class'),clean=path.join(dir,'clean.json'),invalid=path.join(dir,'invalid.json')
 assert.match(run('java',['-Xverify:all','-cp',dir,'Controls',toy]),/L1 L2 reentry concurrency disabled research guards PASS/)
 assert.match(run('java',['-Xverify:all','-cp',dir,'Probe',toy,clean,invalid]),/6 clean and 5 quarantined/)
 const data=fs.readFileSync(clean)
 assert.equal(verify(data).level,'CONTENT_ONLY')
 assert.deepEqual(JSON.parse(data)[6],original()[6])
 const rejected=fs.readFileSync(invalid)
 expectFailure(rejected,'abrupt')
 assert.deepEqual(JSON.parse(rejected)[6],[4,5,1,5,1,27,5])
})
test('pinned offline class preflight',{skip:process.env.P6R_PLUGINS&&process.env.P6R_CLASSPATH?false:'Requires archived JARs, P6R_PLUGINS and P6R_CLASSPATH'},t=>{
 const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'p6r-pre-'))
 t.after(()=>fs.rmSync(dir,{recursive:true}))
 run('javac',['-d',dir,'Core.java','Preflight.java','Collector.java'])
 const report=run('java',['-cp',dir+path.delimiter+process.env.P6R_CLASSPATH,'Preflight',process.env.P6R_PLUGINS])
 assert.equal(report.match(/verify=PASS controls=8/g)?.length,3)
})
