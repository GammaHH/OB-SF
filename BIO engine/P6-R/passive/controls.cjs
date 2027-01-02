'use strict'
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {replay}=require('./replay.cjs'),{segments,sum,names,files,jars}=require('./seal.cjs')
module.exports=({clean,db,recipe,single,encode,state,a,b,c})=>{
  const dir=path.dirname(clean),write=(file,bytes)=>fs.writeFileSync(path.join(dir,file),bytes,{flag:'wx'})
  const data=x=>Buffer.from(JSON.stringify(x))
  const fixture=encode(single)
  write('recipe-control.jsonl',fixture)
  const mutate=f=>({...db,recipes:db.recipes.flatMap(r=>r.key===recipe.key?f(structuredClone(r)):[r])})
  const project=(bytes,catalog)=>replay(bytes,catalog).findings.at(-1).projection.status
  const results={}
  function expect(label,actual,expected) {
    assert.equal(actual,expected,label)
    results[label]=actual
  }
  expect('intact',project(fixture,db),'MATCH')
  expect('deleted',project(fixture,mutate(()=>[])),'MISSING_RECIPE_CANDIDATE')
  expect('quantity',project(fixture,mutate(r=>{r.inputs[0].qty++;return [r]})),'INPUT_MISMATCH')
  for(const side of ['inputs','outputs']) for(const delta of [-1,1]) {
    const actual=structuredClone(single)
    const snap=side==='inputs'?actual[0][1].after:actual[1][1].after
    const target=Object.values(snap.slots)[0]
    target.qty=2+delta
    if(side==='inputs') actual[1][1].before=structuredClone(snap)
    expect(side+delta,project(encode(actual),mutate(r=>{r[side][0].qty=2;return [r]})),
      side==='inputs'?'INPUT_MISMATCH':'OUTPUT_MISMATCH')
  }
  const kitchen=db.recipes.find(r=>r.machine==='slimefun:KITCHEN'&&r.outputs?.length===2&&r.inputs[0]?.id==='slimefun:GRAPE')
  const snap=items=>({machine:kitchen.machine,slots:{...items}})
  const input=snap(kitchen.inputs),output=snap(kitchen.outputs)
  const food=encode([state('k',{},input),['STATE',{...state('k',input,output)[1],from:1}]])
  write('byproduct-control.jsonl',food)
  expect('kitchen',project(food,db),'MATCH')
  expect('byproduct',project(food,{...db,recipes:db.recipes.map(r=>r.key===kitchen.key?{...r,outputs:r.outputs.slice(0,1)}:r)}),'MISSING_BYPRODUCT')
  for(const event of ['NetworksTransfer','InventoryMoveItemEvent','InventoryDragEvent','PlayerInteractEvent','CraftItemEvent']) {
    const report=replay(encode([single[0],['EVENT',{event,block:'a',source:'a',top:'a',cancelled:event==='CraftItemEvent'}],single[1]]),db)
    expect(event,report.findings.filter(f=>f.projection).length,0)
  }
  let shared=0,disjoint=0,random=0
  for(const r of db.recipes.filter(require('./replay.cjs').supported)) {
    const used=r.inputs.filter(i=>i.consumed)
    if(!r.machine||!used.length) continue
    const before={machine:r.machine,slots:{...used}}
    const after={machine:r.machine,slots:{...structuredClone(r.outputs)}}
    const test=()=>replay(encode([state('one',{},before),['STATE',{...state('one',before,after)[1],from:1}]]),db).findings[0]?.projection
    if(/RANDOM|MOB/.test(r.mechanism)||Object.keys(r).some(k=>/chance|prob|random/i.test(k))||
       r.outputs.some(o=>Object.keys(o).some(k=>/chance|prob|weight/i.test(k)))) {
      assert.notEqual(test()?.status,'MATCH',r.key)
      random++
    }
    if(used.some(i=>r.outputs.some(o=>o.id===i.id))) {
      const result=test()
      assert(!result||result.status==='AMBIGUOUS',r.key)
      shared++
    } else {
      after.slots[0].qty++
      const result=test()
      assert(!(result?.status==='MATCH'&&result.key===r.key),r.key)
      disjoint++
    }
  }
  expect('randomSamples',random,299)
  expect('retainedControls',shared,246)
  expect('excessControls',disjoint,1704)
  const damaged={machine:a.machine,slots:{0:{id:'slimefun:TOOL_A',material:'minecraft:stick',qty:1,damage:2}}}
  const changed=structuredClone(damaged)
  changed.slots[0].id='slimefun:TOOL_B'
  const sameMaterial=replay(encode([state('test',{},damaged),['STATE',{...state('test',damaged,changed)[1],from:1}]]),db)
  assert.equal(sameMaterial.findings[0].inputs[0].id,'slimefun:TOOL_A')
  assert.equal(sameMaterial.findings[0].outputs[0].id,'slimefun:TOOL_B')
  changed.slots[0].id='slimefun:TOOL_A'
  changed.slots[0].damage++
  const wear=replay(encode([state('test',{},damaged),['STATE',{...state('test',damaged,changed)[1],from:1}]]),db)
  expect('wearOnly',wear.coverage.recipeCandidates.seen,0)
  for(const processor of [false,true]) {
    const first=processor?{...a,operation:'idle'}:a
    const working=processor?{...b,operation:'process'}:b
    const last=processor?{...c,operation:'idle'}:c
    const steps=[state('x',{},first),['STATE',{...state('x',first,working)[1],from:1}],
      ['STATE',{...state('x',working,last)[1],from:2}]]
    const x=replay(encode(steps),mutate(()=>[]))
    expect('crossTick'+processor,x.missingRecipeHypotheses.total,1)
    assert.equal(x.missingRecipeHypotheses.corroborated,+processor)
    assert.equal(x.missingRecipeHypotheses.unlinked,+!processor)
    assert.equal(x.coverage.recipeCandidates.seen,0)
    const interrupted=replay(encode([...steps.slice(0,2),['GAP',{scope:'x',cause:'EXPIRE'}]]),db)
    assert(interrupted.partial)
    const moved=replay(encode([...steps.slice(0,2),['EVENT',{event:'NetworksTransfer',source:'x'}],steps[2]]),mutate(()=>[]))
    assert.equal(moved.missingRecipeHypotheses.total,0)
  }
  const routed=replay(encode([single[0],state('net',{},c),single[1],
    ['STATE',{...state('net',c,a)[1],from:2}]]),db)
  expect('silentCrossTransfer',routed.findings.filter(f=>f.projection).length,0)
  const rollback=replay(encode([...single,['STATE',{...state('a',c,a)[1],from:2}]]),db)
  expect('rollback',rollback.coverage.recipeCandidates.seen,0)
  const untracked=replay(encode([state('m',{}, {machine:'slimefun:UNLISTED'})]),db)
  expect('untracked',untracked.findings[0].projection.status,'UNKNOWN_MECHANISM')
  const split=encode([single[0],['UNLOAD',{scope:'a'}],['STATE',{scope:'a',generation:2,before:{},after:c,from:0}]])
  expect('replace',replay(split,db).coverage.recipeCandidates.seen,0)
  assert.throws(()=>replay(encode([single[0],['UNLOAD',{scope:'a'}],single[1]]),db))
  const idle=replay(encode([single[0],['STATE',{...state('a',a,{...a,charge:150})[1],from:1}]]),db)
  expect('supply',idle.findings[0].chargeDelta,50)
  assert(!idle.findings[0].projection)
  assert.throws(()=>replay(Buffer.from(fixture.toString().replace('"schema":1','"schema":1,"paper":"1.8"')),db),/unbound legacy/)
  const multi=path.join(dir,fs.readFileSync(path.join(dir,'multi.path'),'utf8'))
  const raw=fs.readFileSync(multi),seal=JSON.parse(fs.readFileSync(multi+'.seal.json'))
  assert.deepEqual(segments(raw).segments,seal.segments)
  expect('javaSegments',seal.segments.length,3)
  const rows=raw.toString().trimEnd().split('\n').map(x=>JSON.parse(x))
  const begin=rows[0],end=rows.pop()
  begin.data={schema:2,paper:'26.1.2.build.74-stable',versions:require('./seal.cjs').versions,fixture:true}
  const payload=rows.map(r=>JSON.stringify(r)+'\n').join('')
  end.data.payloadBytes=Buffer.byteLength(payload)
  const full=Buffer.from(payload+JSON.stringify(end)+'\n')
  const baseline=Object.fromEntries(files.map(f=>[f,sum(f)]))
  baseline[jars[0]]='ba24c1eb2a5b148c4387457fa4dcfc710e48b0a9281cf5868715a3fa8807c4fc'
  names.slice(1).forEach((name,i)=>baseline[jars[i+1]]=db.jars[name])
  const ledger={...seal,...segments(full),sources:baseline}
  const receipt=data(ledger),sources=data(baseline)
  const bind={receipt,pin:sum(receipt),sources,sourcePin:sum(sources)}
  const wrong=Buffer.from(full.toString().replace('26.1.2.build.74-stable','26.1.2.build.73-stable'))
  const changedLedger=data({...ledger,...segments(wrong)})
  assert.throws(()=>replay(wrong,db,{...bind,receipt:changedLedger,pin:sum(changedLedger)}),/Paper version drift/)
  const report=replay(full,db,bind)
  assert.deepEqual(data(report),data(replay(full,db,bind)))
  write('control.jsonl',full);write('control.jsonl.seal.json',receipt);write('profile.json',sources)
  const lines=full.toString().trimEnd().split('\n')
  for(const [label,change] of Object.entries({
    delete:l=>l.splice(128,1),duplicate:l=>l.splice(128,0,l[128]),swap:l=>l.splice(127,2,l[128],l[127]),
    tail:l=>l.pop(),missingSegment:l=>l.splice(128,128),mutate:l=>l[130]=l[130].replace('Segment','Changed')
  })) {
    const copy=lines.slice()
    change(copy)
    assert.throws(()=>replay(Buffer.from(copy.join('\n')+'\n'),db,bind))
    results[label]='REJECT'
  }
  for(const key of [jars[1],'Supreme/config.yml']) {
    const changed=data({...ledger,sources:{...baseline,[key]:sum('changed')}})
    assert.throws(()=>replay(full,db,{...bind,receipt:changed,pin:sum(changed)}),/source drift/)
    results[key]='REJECT'
  }
  assert.throws(()=>replay(full,db))
  assert.throws(()=>replay(full,db,{...bind,pin:sum('other')}))
  write('controls.json',data({mode:'SYNTHETIC',results,sourcePin:bind.sourcePin,pin:bind.pin}))
  console.log(JSON.stringify(results))
}
