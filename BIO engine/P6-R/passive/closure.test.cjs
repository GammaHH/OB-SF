'use strict'
const assert=require('node:assert/strict'),api=require('./replay.cjs'),db=api.catalog()
const machine='slimefun:EXTREME_FREEZER'
const recipe=db.recipes.find(r=>r.machine===machine&&r.inputs[0].id==='minecraft:magma_block')
const deleted={...db,recipes:db.recipes.filter(r=>r!==recipe)}
for(const event of ['InventoryClickEvent','InventoryDragEvent']) for(const mirror of ['absent','initial','same','different','stale']){
 const rows=[],add=(tick,kind,data)=>rows.push({session:'close',seq:rows.length+1,tick,kind,data})
 const before={machine,slots:{19:recipe.inputs[0]},charge:100},after={machine,slots:{24:recipe.outputs[0]},charge:50}
 const state=(tick,scope,from,before,after)=>add(tick,'STATE',{scope,from,before,after,generation:1})
 add(0,'BEGIN',{schema:1})
 state(1,'a',1,{},before)
 const menu='menu/1',start={slots:mirror==='different'?{}:before.slots}
 if(mirror!=='absent')state(1,menu,1,{},start)
 if(mirror==='stale')state(2,menu,1,start,{slots:{}})
 add(3,'EVENT',{event,manual:true,actor:'player/1',top:menu,identity:'UNATTRIBUTED',topIdentity:'NO_TRACKED_REFERENCE'})
 if(['same','different'].includes(mirror))state(4,menu,1,start,{slots:after.slots})
 state(4,'a',1,before,after)
 const payload=rows.map(x=>JSON.stringify(x)+'\n').join('')
 add(4,'END',{written:rows.length,payloadBytes:Buffer.byteLength(payload),lost:0,gaps:0,stopReason:'DISABLE',stopTick:4})
 const raw=Buffer.from(payload+JSON.stringify(rows.at(-1))+'\n')
 const intact=api.replay(raw,db),removed=api.replay(raw,deleted)
 const expected=Number(mirror==='different')
 assert.equal(intact.unattributed.length,1)
 assert.equal(intact.partial,false)
 assert.equal(intact.coverage.successfulMachines.seen,expected)
 assert.equal(intact.coverage.recipeCandidates.seen,expected)
 assert.equal(removed.missingRecipeHypotheses.total,expected)
 console.log(event,mirror,expected)
}
