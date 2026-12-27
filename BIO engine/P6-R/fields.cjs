'use strict'
function dynamic(value){
 if(!value||typeof value!=='object')return false
 return Object.entries(value).some(([k,v])=>
  (k==='probability'&&typeof v==='number'&&v<1)||
  (['choices','chance','random','weight','weights','meanTicks'].includes(k)&&v!=null)||dynamic(v))
}
function exemption(addon,row){
 if(row.machine!==null||!row.evidence?.includes('SOURCE_VERIFIED'))return false
 if(addon==='dynatech'&&row.mechanism==='RECIPE_TYPE_REGISTRATION')return row.source.file
 if(addon==='exoticgarden'&&(['WORLD_DROP','WORLD_GENERATION','WORLD_HARVEST','WORLD_GROWTH'].includes(row.mechanism)||row.recipeType==='exoticgarden:grass_seeds_use'))
  return 'addon_adapters/exoticgarden.js#'+row.recipeType
 return false
}
module.exports={dynamic,exemption}
