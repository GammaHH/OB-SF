'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const dir=path.resolve(__dirname,'../../BIO engine/P6-R/passive')
const api=require(path.join(dir,'replay.cjs')),db=api.catalog()
const machine='slimefun:EXTREME_FREEZER',A='1/5/64/0',B='2/5/64/0'
const recipe=db.recipes.find(r=>r.machine===machine&&r.inputs[0].id==='minecraft:magma_block')
const before={machine,slots:{19:recipe.inputs[0]}},after={machine,slots:{24:recipe.outputs[0]}}
function capture(run) {
  const rows=[]
  function add(tick,kind,data){rows.push({session:'r3',tick,seq:rows.length+1,kind,data})}
  const state=(scope,tick,from,previous={},next=before,generation=1)=>add(tick,'STATE',{scope,generation,from,before:previous,after:next})
  const event=(tick,top,extra={})=>add(tick,'EVENT',{event:'InventoryClickEvent',actor:'player/1',manual:true,top,topIdentity:'INVENTORY_REFERENCE',...extra})
  add(0,'BEGIN',{schema:1})
  state(A,1,1)
  run(state,event,add)
  const payload=rows.map(x=>JSON.stringify(x)+'\n').join('')
  const t=rows.at(-1).tick
  add(t,'END',{written:rows.length,payloadBytes:Buffer.byteLength(payload),lost:0,gaps:0,stopTick:t,stopReason:'DISABLE'})
  return Buffer.from(payload+JSON.stringify(rows.at(-1))+'\n')
}
const edge=(r,key)=>r.findings.find(x=>x.scope===key)
test('R3 unresolved manual snapshots and R2 cross-tick energy controls',()=>{
  require(path.join(dir,'closure.test.cjs'))
  require(path.join(dir,'r2.test.cjs'))
})
test('World and live inventory references isolate concurrent identical machines and transfers',()=>{
  for(const move of [false,true])for(const target of [A,B]){
    const other=target===A?B:A
    const raw=capture((state,event,add)=>{
      state(B,1,1)
      add(1,'EVENT',{event:'InventoryOpenEvent',top:other})
      add(1,'EVENT',{event:'InventoryCloseEvent',top:other})
      add(2,'EVENT',{event:'InventoryOpenEvent',top:target})
      event(2,target)
      if(move)add(2,'EVENT',{event:'InventoryMoveItemEvent',source:other,destination:'hopper'})
      state(A,3,1,before,after)
      state(B,3,1,before,after)
    })
    const r=api.replay(raw,db)
    assert.equal(edge(r,target+'#1').identity,'SAME_MACHINE')
    assert(!edge(r,target+'#1').projection)
    assert.equal(edge(r,other+'#1').identity,'DIFFERENT_MACHINE')
    assert.equal(edge(r,other+'#1').projection?.status,move?undefined:'MATCH')
    assert.equal(r.coverage.successfulMachines.seen,Number(!move))
    const dropped=api.replay(raw,{...db,recipes:db.recipes.filter(x=>x!==recipe)})
    assert.deepEqual(dropped.missingRecipeHypotheses.entries.map(x=>x.scope),move?[]:[other+'#1'])
  }
})
test('Same-tick removal and replacement fence the old generation',()=>{
  const r=api.replay(capture((state,event,add)=>{
    event(2,A)
    add(2,'EVENT',{event:'BlockBreakEvent',block:A})
    add(2,'EVENT',{event:'BlockPlaceEvent',block:A})
    state(A,2,2,{},before,2)
    state(A,4,2,before,after,2)
  }),db)
  assert.equal(edge(r,A+'#2').projection.status,'MATCH')
})
test('Receipt must reproduce the research-only report including classification and tool identity',()=>{
  const raw=capture((state,event)=>{
    event(2,'menu/1',{identity:'UNATTRIBUTED',topIdentity:'UNRESOLVED'})
    state(A,20,1,before,after)
  })
  const r=JSON.parse(JSON.stringify(api.replay(raw,db)))
  assert.equal(r.coverage.successfulMachines.seen,0)
  assert.equal(r.governance.registryEligible,false)
  assert.equal(r.governance.includesP5,false)
  api.verifyReport(r,raw)
  for(const change of [x=>delete x.governance,x=>x.governance.approved=true,x=>x.governance.tools['replay.cjs']='old',x=>delete x.schema]){
    const old=structuredClone(r)
    change(old)
    assert.throws(()=>api.verifyReport(old,raw),/stale research report/)
  }
})
test('Ten fixed inputs accept checkout line endings and reject independent field drift',()=>{
  for(const addon of Object.keys(db.provenance))for(const ext of ['candidates','expected']){
    const bytes=fs.readFileSync(path.resolve(dir,'../../Addon Forward',addon+'.'+ext+'.json'))
    const doc=api.checkedInput(addon,ext,Buffer.from(bytes.toString().replace(/\r?\n/g,'\r\n')))
    const fields=ext==='expected'?[['commit'],['jars',0,'sha256'],['environment','sf5Commit'],['environment','jarSha256'],['registrations',0,'className']]:
      [['inputs','sources',0,'commit'],['inputs','coreCommit']]
    for(const keys of [['schema'],['addon'],...fields]){
      const changed=structuredClone(doc)
      const field=keys.pop()
      keys.reduce((obj,k)=>obj[k],changed)[field]='stale'
      assert.throws(()=>api.checkedInput(addon,ext,Buffer.from(JSON.stringify(changed,null,2)+'\n')),/drift/)
    }
  }
})
test('Live reference outranks unrelated menu state and covers a synthetic extended sampling interval',()=>{
  for(const top of [A,B]){
    const raw=capture((state,event,add)=>{
      state(B,1,1)
      state('menu/1',1,1,{}, {slots:{8:recipe.outputs[0]}})
      event(3,top)
      state('menu/1',4,1,{slots:{8:recipe.outputs[0]}},{slots:{}})
      state(A,17,1,before,after)
    })
    const r=api.replay(raw,db)
    assert.equal(edge(r,A+'#1').identity,top===A?'SAME_MACHINE':'DIFFERENT_MACHINE')
    assert.equal(r.coverage.recipeCandidates.seen,Number(top!==A))
  }
})
test('Unknown after unload does not inherit the last known GUI owner',()=>{
  const raw=capture((state,event,add)=>{
    state(B,1,1)
    add(2,'UNLOAD',{scope:B})
    event(3,B)
    state(A,4,1,before,after)
  })
  assert.equal(edge(api.replay(raw,db),A+'#1').identity,'UNKNOWN_IDENTITY')
})
test('Manual effect one tick after an intervening poll, with and without a charge-only STATE',()=>{
  for(const top of ['menu/1',A,B])for(const charge of [false,true]){
    const raw=capture((state,event)=>{
      state(B,1,1)
      event(2,top,top===A||top===B?{}:{identity:'UNATTRIBUTED',topIdentity:'NO_TRACKED_REFERENCE'})
      const mid=charge?{...before,charge:32}:before
      if(charge)state(A,3,2,before,mid)
      state(A,4,3,mid,after)
    })
    const r=api.replay(raw,db),op=r.findings.find(x=>x.scope===A+'#1'&&x.outputs?.length)
    assert.equal(r.coverage.successfulMachines.seen,Number(top===B))
    assert.equal(r.coverage.recipeCandidates.seen,Number(top===B))
    assert.equal(api.replay(raw,{...db,recipes:db.recipes.filter(x=>x!==recipe)}).missingRecipeHypotheses.total,Number(top===B))
    assert.equal(op.identity,top===A?'SAME_MACHINE':top===B?'DIFFERENT_MACHINE':'UNKNOWN_IDENTITY')
  }
})
