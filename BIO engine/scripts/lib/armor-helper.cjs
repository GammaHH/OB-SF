'use strict';
const assert=require('node:assert/strict');
const sha=x=>require('node:crypto').createHash('sha256').update(x).digest('hex');
module.exports=function expand(reg,ast,java,locale,mc){
 assert.equal(reg.astSHA256,'5b2e74dbefc8a3d883c2c2607ae98c7e8d9baf1c8aaea09ce784ba422ca13fac');
 assert.equal(sha(java),'5bd0a353973f4f693fa633f828fef2799c3ce3a3b91c5631357759a291a3ccc6');
 const lines=java.toString().split(/\r?\n/);
 const setup=ast.classes.find(x=>x.name==='SlimefunItemSetup');
 const helper=setup.methods.find(m=>m.name==='registerArmorSet'&&m.params[1].type==='ItemStack');
 const body=helper.controlFlow.statements;
 const parts=JSON.parse('['+lines[body[0].source.line-1].match(/components = new String\[\] \{([^}]*)\}/)[1]+']');
 const patterns=body.filter(s=>s.expression?.receiver?.name==='recipes'&&s.expression.name==='add');
 const calls=setup.methods.flatMap(m=>m.controlFlow.statements).filter(s=>s?.expression?.name==='registerArmorSet'&&s.expression.args[2].kind==='array');
 assert.equal(parts.length,4);assert.equal(patterns.length,4);assert.equal(calls.length,6);
 const defs=new Map(reg.itemDefinitions.filter(d=>d.constant).map(d=>[d.constant,d]));
 function resolve(e){
  if(e.kind==='call'&&e.name==='item'&&!e.args.length)return resolve(e.receiver);
  if(e.kind==='new'&&e.type==='ItemStack'&&e.args.length===1)return resolve(e.args[0]);
  const [owner,key]=e.name.split('.');
  if(owner==='Material')return {id:'minecraft:'+key.toLowerCase(),kind:'item',qty:1};
  assert.equal(owner,'SlimefunItems');assert.ok(defs.has(key));return defs.get(key);
 }
 const extra=[];
 for(const {source,expression:{args:a}} of calls){
  assert.ok(lines[source.line-1].includes('registerArmorSet('));
  assert.deepEqual(a[5].dimensions.map(d=>d.value),[0,0]);
  const base=resolve(a[1]),vanilla=a[4].value;
  const ctor=helper.effects.find(e=>e.kind==='new'&&e.type===(vanilla?'VanillaItem':'SlimefunItem'));
  assert.ok(lines[ctor.line-1].includes('RecipeType.ARMOR_FORGE'));
  for(const [piece,e] of a[2].values.entries()){
   const out=resolve(e),id=out.id,actualId=a[3].value+parts[piece];
   if(!vanilla)assert.equal(id,'slimefun:'+actualId);
   else assert.ok(id.startsWith('minecraft:chainmail_'));
   assert.ok(!reg.items.some(i=>i.id===id));
   const slots=patterns[piece].expression.args[0].values.map(v=>{
    if(v.kind==='literal'&&v.value===null)return null;
    assert.equal(v.name,'baseComponent');return {kind:'item',id:base.id,qty:1};
   });
   assert.equal(slots.length,9);
   const loc={...reg.source,...source},machineId='slimefun:ARMOR_FORGE';
   const definition={...out,source:out.source||source};
   if(!reg.itemDefinitions.some(d=>d.id===id))reg.itemDefinitions.push(definition);
   const name=k=>k.startsWith('minecraft:')?mc?.get(k):locale?.get(k.split(':')[1]);
   const recipeId='recipe-'+sha(JSON.stringify([machineId,id,slots,actualId])).slice(0,24);
   const recipe={recipeId,sourceType:'ARMOR_FORGE',section:null,machineId,machineName:name(machineId),recipeKind:'registration',layout:'shaped',output:1,
    ingredients:[{kind:'item',id:base.id,qty:slots.filter(Boolean).length,name:name(base.id)}],slots,status:'REVIEW',warnings:['ARMOR_FORGE candidate; execution unverified'],source:loc,
    additionalSources:[{...reg.source,...patterns[piece].source},{...loc,line:ctor.line}]};
   reg.items.push({id,actualId,name:null,localizedName:name(id),javaConstant:out.constant||null,recipes:[recipe],warnings:[]});
   extra.push({id,actualId,recipeId,piece,definition,source,layout:patterns[piece].source,constructorLine:ctor.line});
  }
 }
 assert.equal(extra.length,24);
 reg.items.sort((a,b)=>a.id.localeCompare(b.id));
 reg.stats.items=reg.items.length;reg.stats.recipes+=extra.length;reg.stats.REVIEW+=extra.length;
 reg.stats.localizedItems=reg.items.filter(i=>i.localizedName).length;
 reg.stats.missingLocalizedNames=reg.items.length-reg.stats.localizedItems;
 reg.registryFingerprint='sha256:'+sha(JSON.stringify({source:reg.source,items:reg.items}));
 return extra;
};
