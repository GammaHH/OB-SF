'use strict'
const assert=require('node:assert/strict')
const {linkCoreMachines,enabledItems}=require('../scripts/lib/addon-core-links.cjs')
function expand(entries,registry){
 const result=linkCoreMachines({entries,enabled:enabledItems(registry)})
 assert.deepEqual(result.holds,[])
 assert.equal(result.links.length,9)
 assert.equal(result.links.filter(l=>l.recipeProvider==='supreme').length,8)
 assert.equal(result.links.filter(l=>l.recipeProvider==='dynatech').length,1)
 const rows=[]
 for(const {candidate:c} of entries){
  const addon=c.addon
  function add(kind,index,machine,mechanism,record){
   const items=registry.items.filter(i=>'slimefun:'+i.id===machine)
   assert.equal(items.length,1,machine)
   const [item]=items
   assert.equal(item.state,'ENABLED')
   rows.push({addon,kind,index,machine,mechanism,record,className:item.className,adapter:'MISSING',execution:'NOT_VERIFIED'})
  }
  for(const link of result.links.filter(l=>l.recipeProvider===addon)){
   const index=c.coreDerived.routes.findIndex(r=>r.routeId===link.routeId)
   assert(index>=0)
   assert.equal(link.machineId,'slimefun:ADVANCED_SMELTERY')
   add('coreDerived.routes',index,link.machineId,link.machineIdentifier,link)
  }
  c.coreDerived.generalRules.forEach((rule,index)=>{
   if(rule.rule==='REDSTONE_MULTIBLOCK')for(const id of rule.machines)add('coreDerived.generalRules',index,id,rule.rule,rule)
  })
 }
 return rows
}
module.exports={expand}
