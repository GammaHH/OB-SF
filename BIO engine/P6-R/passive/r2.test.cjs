'use strict'
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const api=require('./replay.cjs'),db=api.catalog()
const machine='slimefun:EXTREME_FREEZER'
const recipe=db.recipes.find(r=>r.machine===machine&&r.inputs[0].id==='minecraft:magma_block')
const del={...db,recipes:db.recipes.filter(r=>r!==recipe)}
const I=recipe.inputs[0],O=recipe.outputs[0]
const cases={}
function scenario(name,fn) {
 const rows=[],last=new Map()
 function add(tick,kind,data){rows.push({tick,kind,data,session:'isolated',seq:rows.length+1})}
 add(0,'BEGIN',{schema:1})
 function state(t,n,q,operation='work',scope='a'){
   const prev=last.get(scope)
   const slots=n===-2?{1:{...I,qty:1},3:O}:n<0?{3:O}:n?{1:{...I,qty:n}}:{}
   const after={slots,machine,operation,charge:q}
   add(t,'STATE',{scope,generation:1,from:prev?.t??t,before:prev?.after??{},after})
   last.set(scope,{after,t})
 }
 function finish(catalog=del){
   const payload=rows.map(x=>JSON.stringify(x)+'\n').join('')
   const t=rows.at(-1).tick
   add(t,'END',{written:rows.length,payloadBytes:Buffer.byteLength(payload),lost:0,gaps:rows.filter(x=>x.kind==='GAP').length,stopReason:'DISABLE',stopTick:t})
   const raw=Buffer.from(payload+JSON.stringify(rows.at(-1))+'\n')
   const r=api.replay(raw,catalog)
   assert(r.energy.every(x=>x.attribution==='UNKNOWN'))
   cases[name]={hypotheses:r.missingRecipeHypotheses.total,corroborated:r.missingRecipeHypotheses.corroborated,coverage:r.coverage.recipeCandidates.seen,partial:r.partial}
   return r
 }
 state(1,2,100,'idle')
 fn(state,add,finish)
}
for(const [label,n] of [['drain',20],['charging',4],['long',1300]]) scenario(label,(s,e,end)=>{
 s(2,0,99)
 for(let i=1;i<=n;i++)s(i+2,0,label==='charging'?99+i:Math.max(0,99-i))
 s(n+3,-1,1,'idle')
 assert.equal(end().missingRecipeHypotheses.corroborated,1)
})
scenario('split',(s,e,end)=>{
 s(2,1,80);s(3,1,90);s(4,0,70);s(5,0,65);s(6,0,60);s(7,-1,60,'idle')
 const r=end();assert.equal(r.missingRecipeHypotheses.corroborated,1)
 assert.deepEqual(r.findings.at(-1).debitSequences,[3,5])
})
scenario('idle',(s,e,end)=>{
 s(2,2,90,'idle');s(3,2,110,'idle');const r=end()
 assert.equal(r.missingRecipeHypotheses.total,0);assert.equal(r.energy.length,2)
})
for(const n of [1,2]) scenario('return'+n,(s,e,end)=>{
 s(2,0,90);s(3,0,80);s(4,0,70);s(5,n,60,'idle')
 const r=end();assert.equal(r.missingRecipeHypotheses.total,0)
 assert.equal(r.findings.at(-1).returnStatus,n===2?'FULL_RETURN':'PARTIAL_RETURN')
})
scenario('cancel',(s,e,end)=>{
 s(2,0,90);e(3,'EVENT',{cancelled:true,event:'CraftItemEvent',top:'a'});s(4,-1,70,'idle')
 assert.equal(end().missingRecipeHypotheses.total,0)
})
scenario('expire',(s,e,end)=>{
 s(2,0,90);e(1203,'GAP',{scope:'a',cause:'EXPIRE'})
 const r=end();assert(r.partial);assert.equal(r.missingRecipeHypotheses.total,0)
})
scenario('delay',(s,e,end)=>{
 s(2,0,80);s(4,0,70,'idle');s(9,-1,70,'idle')
 const r=end();assert.equal(r.missingRecipeHypotheses.unlinked,1)
})
scenario('parallel',(s,e,end)=>{
 s(1,2,40,'idle','b');s(2,0,80);s(3,0,30,'work','b');s(4,0,75);s(5,0,70);s(6,-1,20,'idle','b');s(7,-1,65,'idle')
 assert.equal(end().missingRecipeHypotheses.corroborated,2)
})
for(const action of ['LEFT','SHIFT_LEFT','NUMBER_KEY','DRAG','UNATTRIBUTED','InventoryMoveItemEvent','NetworksTransfer','CLOSE_REOPEN','SWITCH','SHARED','VIEW_ONLY']){
 scenario(action,(s,e,end)=>{
  s(1,2,100,'idle','b')
  const event=(name,top='a',actor='p1',extra={})=>e(2,'EVENT',{event:name,top,actor,cancelled:false,...extra})
  event('InventoryOpenEvent')
  if(action==='CLOSE_REOPEN'||action==='SWITCH'){event('InventoryCloseEvent');event('InventoryOpenEvent',action==='SWITCH'?'b':'a')}
  if(action==='SHARED')event('InventoryOpenEvent','a','p2')
  const target=action==='SWITCH'?'b':'a'
  if(action.endsWith('Event')||action==='NetworksTransfer')event(action,'a','p1',{source:'a',destination:'other'})
  else if(action!=='VIEW_ONLY')event(action==='DRAG'?'InventoryDragEvent':'InventoryClickEvent',action==='UNATTRIBUTED'?'menu/1':target,action==='SHARED'?'p2':'p1',{manual:true,click:action})
  s(3,-1,90,'idle',target)
  const r=end(db)
  assert.equal(r.coverage.successfulMachines.seen,+(action==='VIEW_ONLY'))
  if(action==='UNATTRIBUTED')assert.equal(r.unattributed.length,1)
 })
}
for(const [label,event] of Object.entries({
 inventory:{event:'InventoryClickEvent',manual:true},craft:{event:'CraftItemEvent',topIdentity:'CRAFTING'},
 guide:{event:'InventoryClickEvent',top:'menu/other',identity:'UNATTRIBUTED',cancelled:true},
 transfer:{event:'InventoryMoveItemEvent',identity:'UNATTRIBUTED'},
 nonMachine:{event:'InventoryClickEvent',top:'menu/other',topIdentity:'NO_TRACKED_REFERENCE',identity:'UNATTRIBUTED'}
})) scenario(label,(s,e,end)=>{
 s(2,0,90);e(3,'EVENT',{actor:'other',...event});s(4,0,80);s(5,0,70);s(6,-1,60,'idle')
 assert.equal(end().missingRecipeHypotheses.corroborated,1)
})
scenario('partialContinue',(s,e,end)=>{
 s(2,1,90);s(3,0,80);s(4,1,75);s(5,-2,70,'idle')
 const r=end()
 assert.equal(r.findings.at(-2).returnStatus,'PARTIAL_RETURN')
 assert.equal(r.findings.at(-1).inputs[0].qty,1)
 assert.equal(r.missingRecipeHypotheses.corroborated,1)
})
scenario('partialReuse',(s,e,end)=>{
 s(2,1,90);s(3,0,80);s(4,1,75);s(5,-1,70,'idle')
 const r=end()
 assert.equal(r.findings.at(-2).returnStatus,'PARTIAL_RETURN')
 assert.equal(r.findings.at(-1).inputs[0].qty,2)
 assert.equal(r.missingRecipeHypotheses.corroborated,1)
})
let retained=0,missing=0
for(const r of db.recipes.filter(api.supported)){
 const used=r.inputs.filter(i=>i.consumed)
 if(!r.machine||!used.some(i=>r.outputs.some(o=>o.id===i.id)))continue
 const frames=[['BEGIN',{schema:1}]]
 let before={}
 for(const slots of [{...used},{},{...r.outputs}]){
   const after={machine:r.machine,slots}
   frames.push(['STATE',{generation:1,scope:'a',from:frames.length-1,before,after}])
   before=after
 }
 const line=([kind,data],i)=>JSON.stringify({session:'shared',kind,data,seq:i+1,tick:i})+'\n'
 const payload=frames.map(line).join('')
 const raw=Buffer.from(payload+line(['END',{stopReason:'DISABLE',stopTick:4,gaps:0,written:4,lost:0,payloadBytes:Buffer.byteLength(payload)}],4))
 assert.equal(api.replay(raw,db).missingRecipeHypotheses.total,0)
 missing+=api.replay(raw,{...db,recipes:db.recipes.filter(x=>x!==r)}).missingRecipeHypotheses.total
 retained++
}
assert.equal(retained,246);assert.equal(missing,244)
console.log(JSON.stringify({...cases,retained,missing}))
