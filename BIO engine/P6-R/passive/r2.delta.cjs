'use strict'
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const [old,fixtures]=process.argv.slice(2)
const current=require('./replay.cjs'),previous=require(path.resolve(old,'replay.cjs')),db=current.catalog()
const del={...db,recipes:db.recipes.filter(r=>!(r.machine==='slimefun:EXTREME_FREEZER'&&r.inputs[0]?.id==='minecraft:magma_block'))}
assert.equal(db.recipes.length-del.recipes.length,1)
for(const file of fs.readdirSync(fixtures).filter(n=>/^(op-drain-|gui-swap-|d6-extract)/.test(n)&&n.endsWith('.jsonl'))){
 const raw=fs.readFileSync(path.join(fixtures,file))
 const pair=[previous,current].map(api=>{
  const r=api.replay(raw,db),d=api.replay(raw,del)
  return [r.coverage.recipeCandidates.seen,r.missingRecipeHypotheses.total,d.missingRecipeHypotheses.corroborated]
 })
 if(file.startsWith('op-')){
  assert.equal(pair[0][2],+(/-(0|1)\.jsonl/.test(file)))
  assert.equal(pair[1][2],1)
 }
 if(file.startsWith('gui-')){
  assert.equal(pair[0][0]+pair[0][1],1)
  assert.deepEqual(pair[1],[0,0,0])
 }
 console.log(file,JSON.stringify(pair))
}
