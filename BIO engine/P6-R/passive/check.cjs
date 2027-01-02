'use strict'
const {catalog,replay,compare,supported}=require('./replay.cjs')
const fs=require('node:fs'),assert=require('node:assert/strict')
const db=catalog(),rows=db.recipes.filter(supported)
const [clean,flood,rowLimit,byteLimit]=process.argv.slice(2)
assert.equal(replay(fs.readFileSync(clean),db).executionVerified,0)
assert.throws(()=>replay(fs.readFileSync(flood),db),/loss/)
for(const [file,reason] of [[rowLimit,'ROW_LIMIT'],[byteLimit,'BYTE_LIMIT']]) {
  const report=replay(fs.readFileSync(file),db)
  assert(report.partial&&report.stopReason===reason)
  assert.equal(fs.readFileSync(file,'utf8').trim().split('\n').length,reason==='ROW_LIMIT'?4:3)
}
function encode(body,lost=0,stopReason="DISABLE") {
  const frames=[['BEGIN',{schema:1}],...body]
  const line=([kind,data],i)=>JSON.stringify({session:'fixture',tick:i,seq:i+1,kind,data})+'\n'
  const payload=frames.map(line).join('')
  return Buffer.from(payload+line(['END',{written:frames.length,payloadBytes:Buffer.byteLength(payload),lost,stopReason,stopTick:frames.length,gaps:body.filter(([k])=>k==="GAP").length}],frames.length))
}
const machine='slimefun:EXTREME_FREEZER'
const recipe=rows.find(r=>r.machine===machine && r.inputs[0].id==='minecraft:magma_block')
const a={machine,slots:{0:recipe.inputs[0]},charge:100}, b={machine,slots:{},charge:50},
      c={machine,slots:{1:recipe.outputs[0]},charge:10}
const state=(scope,before,after)=>['STATE',{scope,generation:1,before,after,from:0}]
const body=[state('a',{},a),state('b',{},a),state('a',a,b),state('b',a,c),state('a',b,c)]
body.forEach(([_,d],i)=>d.from=[0,0,1,2,3][i])
const analyze=x=>replay(encode(x),db)
const result=analyze(body)
assert.equal(result.findings.at(-1).possibleStart,3+1)
assert.equal(result.findings.at(-1).projection.hypothesis.status,'MATCH')
assert.equal(result.findings.at(-1).projection.status,'AMBIGUOUS')
assert.equal(result.findings[1].projection.status,'MATCH')
assert(result.findings.every(x=>x.status==='AMBIGUOUS'))
const transfer=['EVENT',{event:'InventoryMoveItemEvent',source:'a',destination:'b',cancelled:false}]
const moved=analyze([...body.slice(0,2),transfer,...body.slice(2,4),['STATE',{...body[4][1],from:4}]])
assert.equal(moved.coverage.recipeCandidates.seen,0)
assert.equal(moved.transfers.length,1)
const single=[state('a',{},a),['STATE',{...state('a',a,c)[1],from:1}]]
const menu=analyze([state('menu/2',{},{slots:a.slots}),
  ['STATE',{scope:'menu/2',generation:1,from:1,before:{slots:a.slots},after:{slots:c.slots}}]])
assert(menu.findings[0].projection.alternatives.includes(recipe.key))
assert.equal(menu.coverage.recipeCandidates.seen,0)
const missing=analyze([state('a',{},b),['STATE',{...state('a',b,c)[1],from:1}]])
assert.equal(missing.findings[0].projection.hypothesis.status,'INPUT_MISMATCH')
assert.equal(missing.findings[0].projection.status,'AMBIGUOUS')
assert.equal(missing.coverage.recipeCandidates.seen,0)
for(const event of ['InventoryClickEvent','InventoryDragEvent','CraftItemEvent']) {
  const click=analyze([single[0],['EVENT',{event,top:'a',cancelled:false}],single[1]])
  assert.equal(click.coverage.recipeCandidates.seen,0)
  assert.equal(click.findings[0].transferRisk,true)
}
assert.throws(()=>analyze([single[0],['GAP',{scope:'a',cause:'EVICT'}],single[1]]),/generation reused/)
const gap=analyze([single[0],['GAP',{scope:'other',cause:'EVICT'}],single[1],state('b',{},a),
  ['STATE',{...state('b',a,c)[1],from:4}]])
assert.equal(gap.partial,true)
assert.equal(gap.findings[0].projection.status,'MATCH')
const blocked=analyze([single[0],['GAP',{scope:'a',cause:'SAMPLE'}],single[1]])
assert.equal(blocked.findings[0].gapRisk,true)
assert.equal(gap.findings[1].projection.status,'MATCH')
for(const reason of ['ROW_LIMIT','TICK_LIMIT']) {
  const partial=replay(encode(single,0,reason),db)
  assert.equal(partial.partial,true)
  assert.equal(partial.stopReason,reason)
}
assert.equal(analyze([['EVENT',{event:'CraftItemEvent',cancelled:true}]]).cancelled,1)
assert.equal(analyze([state('u',{},a),['STATE',{...state('u',a,{...c,machine:'unknown'})[1],from:1}]]).unknown,1)
assert.throws(()=>replay(encode(body,1),db))
assert.throws(()=>replay(encode(body).subarray(0,-1),db))
assert.throws(()=>replay(Buffer.from(encode(body).toString().replace('"seq":2','"seq":8')),db))
assert.throws(()=>analyze([state('a',{},a),state('a',b,c)]))
const op={machine,inputs:recipe.inputs,outputs:recipe.outputs}
const extra={id:'other',qty:1}
for(const [patch,expected] of [
  [{},'MATCH'],[{inputs:[extra]},'INPUT_MISMATCH'],[{outputs:[extra]},'OUTPUT_MISMATCH'],
  [{outputs:[...op.outputs,extra]},'MISSING_BYPRODUCT'],[{catalysts:[extra]},'CATALYST_MISMATCH'],
  [{rate:999},'ENERGY_MISMATCH'],[{steps:999},'TIME_MISMATCH'],[{machine:'?'} ,'UNKNOWN_MECHANISM'],
  [{inputs:[extra],outputs:[extra]},'MISSING_RECIPE_CANDIDATE']
]) assert.equal(compare({...op,...patch},[recipe]).status,expected)
assert.equal(compare(op,[recipe,recipe]).status,'AMBIGUOUS')
assert.equal(result.unobserved.status,'UNOBSERVED')
require('./controls.cjs')({clean,db,recipe,single,encode,state,a,b,c})
let matched=0,tied=0
for(const r of rows) {
  const status=compare({machine:r.machine,mechanism:r.mechanism,inputs:r.inputs.filter(i=>i.consumed),
    outputs:r.outputs,catalysts:r.inputs.filter(i=>!i.consumed)},db.recipes).status
  if(status==='MATCH') matched++
  else {assert.equal(status,'AMBIGUOUS');tied++}
}
assert.equal(matched+tied,2644)
console.log(JSON.stringify({matrixHash:db.matrixHash,summary:db.summary,matched,tied,unsupported:db.recipes.length-rows.length,
  writer:'clean and overload checked',controls:'passed',executionVerified:0}))
