'use strict';
const path=require('node:path'),fs=require('node:fs');
const test=require('node:test'),assert=require('node:assert/strict');
const repo=path.resolve(__dirname,'../..');
const reader=require(path.join(repo,'BIO engine/BIO 相關模組/搜尋介面模塊/bio_reader_v4.js'));
const cat=JSON.parse(fs.readFileSync(path.join(repo,'BIO engine/p5-identity.json'),'utf8'));
const out={real:{},controls:[]};
function ctl(name,fn,expect){let got;try{got=fn();}catch(e){got='THROW:'+e.message;}
  const pass=typeof expect==='function'?expect(got):got===expect; test(name,()=>assert.ok(pass,JSON.stringify(got))); out.controls.push({name,pass,got:typeof got==='object'?JSON.stringify(got).slice(0,160):String(got).slice(0,160)});}
const mk=(rid)=>{const s=cat.routes[rid],m=cat.items[s.machine];
  return {provider:s.provider,sourceRecipeId:rid,sourceMachineId:s.machine,output:s.qty,
   machine:m.target||m.machine.original||m.id,
   ingredients:s.inputs.map(i=>({name:cat.items[i.id].target||i.id,qty:i.qty}))};};
let ok=0,bad=[];const mut={qty:0,inputQty:0,machine:0,owner:0,inputOrder:0};
for(const rid of Object.keys(cat.routes)){
  const s=cat.routes[rid],r=mk(rid),v=reader.canonicalView(r,cat,s.output);
  if(!v.identityError) ok++; else bad.push([rid,v.identityError]);
  if(reader.canonicalView({...r,output:r.output+1},cat,s.output).identityError) mut.qty++;
  if(reader.canonicalView({...r,ingredients:r.ingredients.map((x,i)=>i?x:{...x,qty:x.qty+1})},cat,s.output).identityError) mut.inputQty++;
  if(reader.canonicalView({...r,sourceMachineId:'slimefun:ARMOR_FORGE'===s.machine?'slimefun:JUICER':'slimefun:ARMOR_FORGE'},cat,s.output).identityError) mut.machine++;
  if(reader.canonicalView(r,cat,s.output==='minecraft:diamond'?'minecraft:coal':'minecraft:diamond').identityError) mut.owner++;
  if(r.ingredients.length>1){ if(reader.canonicalView({...r,ingredients:[...r.ingredients].reverse()},cat,s.output).identityError || JSON.stringify(r.ingredients)===JSON.stringify([...r.ingredients].reverse())) mut.inputOrder++; else mut.inputOrder+=0; }
}
out.real={routes:Object.keys(cat.routes).length,wellFormedAccepted:ok,rejected:bad.slice(0,10),rejectedCount:bad.length,mutationsRejected:mut,
  multiInputRoutes:Object.values(cat.routes).filter(s=>s.inputs.length>1).length};
const rid=Object.keys(cat.routes)[0],s=cat.routes[rid];
ctl('C01 unknown SF5 sourceRecipeId',()=>reader.canonicalView({...mk(rid),sourceRecipeId:'recipe-000000000000000000000000'},cat,s.output).identityError,'UNKNOWN_SOURCE');
ctl('C02 non-SF5 provider unknown id passes through',()=>reader.canonicalView({...mk(rid),provider:'Other',sourceRecipeId:'recipe-x'},cat,s.output).identityError,undefined);
ctl('C03 multiple sourceRecipeIds rejected',()=>reader.canonicalView({...mk(rid),sourceRecipeIds:[rid,'recipe-y']},cat,s.output).identityError,'SOURCE_IDENTITY');
ctl('C04 machine label not catalog target/id/original',()=>reader.canonicalView({...mk(rid),machine:'電動壓縮機（假）'},cat,s.output).identityError,'MACHINE_LINK_IDENTITY');
ctl('C05 input name replaced by other item',()=>reader.canonicalView({...mk(rid),ingredients:[{name:'MC-物品資料庫/鑽石',qty:s.inputs[0].qty}]},cat,s.output).identityError,'INPUT_LINK_IDENTITY');
ctl('C06 canonicalEntry conflict:true -> null',()=>reader.canonicalEntry({items:{'minecraft:stone':{id:'minecraft:stone',localization:'石頭',conflict:true}}},'minecraft:stone'),null);
ctl('C07 canonicalEntry missing localization -> null',()=>reader.canonicalEntry({items:{'minecraft:stone':{id:'minecraft:stone'}}},'minecraft:stone'),null);
ctl('C08 canonicalEntry uppercase minecraft id -> null',()=>reader.canonicalEntry(cat,'minecraft:Diamond'),null);
ctl('C09 canonicalEntry lowercase slimefun id -> null',()=>reader.canonicalEntry(cat,'slimefun:copper_ingot'),null);
ctl('C10 canonicalEntry __proto__ -> null',()=>reader.canonicalEntry(cat,'__proto__'),null);
const appr={recipe_review:'APPROVED',identity_review:'APPROVED',localization_review:'APPROVED',display_review:'APPROVED'};
ctl('C11 decisionState MISSING BIO still ELIGIBLE for Preferred',()=>reader.decisionState({...appr,bio_existence:'MISSING'}).preferred_decision,'ELIGIBLE');
ctl('C12 decisionState MISSING BIO publication BLOCKED',()=>reader.decisionState({...appr,bio_existence:'MISSING'}).publish_readiness,'BLOCKED');
ctl('C13 decisionState one review pending -> HOLD',()=>reader.decisionState({...appr,display_review:'PENDING_REVIEW',bio_existence:'PRESENT'}).preferred_decision,'HOLD');
ctl('C14 decisionState unknown BIO state -> HOLD',()=>reader.decisionState({...appr,bio_existence:'NOT_RESCANNED'}).preferred_decision,'HOLD');
ctl('C15 decisionState publish needs scan + preferred_confirmed',()=>reader.decisionState({...appr,bio_existence:'PRESENT',publication_scan:'APPROVED'}).publish_readiness,'BLOCKED');
const store=new Map();
ctl('C16 recordDecision eligible first choice accepted',()=>{reader.recordDecision(store,cat,s.output,rid,{...appr,bio_existence:'MISSING',recipe_id:rid,item:s.output});return store.get(s.output).sourceRecipeId;},rid);
ctl('C17 recordDecision second choice same item rejected',()=>reader.recordDecision(store,cat,s.output,rid,{...appr,bio_existence:'MISSING',recipe_id:rid,item:s.output}),'THROW:REVIEW_REQUIRED');
const other=Object.keys(cat.routes).find(k=>cat.routes[k].output!==s.output);
ctl('C18 recordDecision route of another item rejected',()=>reader.recordDecision(new Map(),cat,s.output,other,{...appr,bio_existence:'MISSING',recipe_id:other,item:s.output}),'THROW:REVIEW_REQUIRED');
ctl('C19 recordDecision with pending review rejected',()=>reader.recordDecision(new Map(),cat,s.output,rid,{...appr,recipe_review:'PENDING_REVIEW',bio_existence:'MISSING',recipe_id:rid,item:s.output}),'THROW:REVIEW_REQUIRED');
ctl('C20 recordDecision R2 armor route (not in catalog) rejected',()=>reader.recordDecision(new Map(),cat,'minecraft:chainmail_boots','recipe-44752b83b5eb2db7b56f8761',{...appr,bio_existence:'PRESENT',recipe_id:'recipe-44752b83b5eb2db7b56f8761',item:'minecraft:chainmail_boots'}),'THROW:REVIEW_REQUIRED');
const routes=[{key:'obsf-route-v1:["SF5-原版",["recipe-a"]]',legacyKey:'abc-0',legacyUnique:true},{key:'obsf-route-v1:["SF5-原版",["recipe-b"]]',legacyKey:'def-0',legacyUnique:true}];
ctl('C21 restoreChoice exact v1 key',()=>reader.restoreChoice(routes,routes[0].key).status,'EXACT');
ctl('C22 restoreChoice unique legacy key migrates',()=>reader.restoreChoice(routes,'def-0').key,routes[1].key);
ctl('C23 restoreChoice non-unique legacy key refused',()=>reader.restoreChoice([{...routes[0],legacyUnique:false}],'abc-0').status,'AMBIGUOUS_OR_UNKNOWN');
ctl('C24 restoreChoice unknown key refused',()=>reader.restoreChoice(routes,'zzz-0').status,'AMBIGUOUS_OR_UNKNOWN');
ctl('C25 restoreChoice route with identityError refused',()=>reader.restoreChoice([{...routes[0],identityError:'X'}],routes[0].key).status,'AMBIGUOUS_OR_UNKNOWN');
ctl('C26 selectionId sorts ids and rejects duplicates',()=>[reader.selectionId({provider:'P',sourceRecipeIds:['b','a']}),reader.selectionId({provider:'P',sourceRecipeIds:['a','a']})].join('|'),'obsf-route-v1:["P",["a","b"]]|');
ctl('C27 selectionId rejects id with space',()=>reader.selectionId({provider:'P',sourceRecipeId:'recipe a'}),null);
const mem=k=>{const m=new Map(k);return {getItem:x=>m.get(x)??null,setItem:(x,v)=>m.set(x,v)};};
ctl('C28 choiceStore duplicate page in saved data',()=>reader.choiceStore(mem([['p',JSON.stringify([['A','k1'],['A','k2']])]]),'p'),'THROW:AMBIGUOUS_SELECTION');
ctl('C29 choiceStore legacy over saved -> RESET_REQUIRED',()=>{const st=reader.choiceStore(mem([['p',JSON.stringify([['A','obsf-route-v1:x']])]]),'p');st.set('A','abc-0');},'THROW:RESET_REQUIRED');
ctl('C30 choiceStore legacy key is not persisted',()=>{const s2=mem([]);const st=reader.choiceStore(s2,'p');st.set('A','abc-0');return s2.getItem('p');},null);
const pr=[{key:'obsf-route-v1:["P",["a"]]',legacyKey:'h1-0',legacyUnique:true,preferred:true,ingredients:[]},{key:'obsf-route-v1:["P",["b"]]',legacyKey:'h2-0',legacyUnique:true,ingredients:[]}];
ctl('C31 chooseRecipe unrestorable saved choice -> null (no silent preferred fallback)',()=>reader.chooseRecipe('pg',pr,new Map([['pg','gone-0']]),new Map()),null);
ctl('C32 chooseRecipe unrelated identityError preserves valid preferred',()=>reader.chooseRecipe('pg',[pr[0],{...pr[1],identityError:'AMBIGUOUS_SOURCE'}],new Map(),new Map())?.key,pr[0].key);

test('all 1213 canonical routes accept originals and reject four independent mutations',()=>{
 assert.equal(out.controls.length,32);
 assert.equal(ok,1213);assert.equal(out.real.routes,1213);
 for(const field of ['qty','inputQty','machine','owner'])assert.equal(mut[field],1213,field);
});
test('publication requires both explicit confirmation and approved scan',()=>{
 for(const [preferred_confirmed,publication_scan] of [[false,'APPROVED'],[true,'PENDING']])
  assert.equal(reader.decisionState({...appr,bio_existence:'PRESENT',preferred_confirmed,publication_scan}).publish_readiness,'BLOCKED');
});
test('distinct pages cannot claim the same canonical index entry',()=>{
 const m=new Map(); reader.uniqueIndex(m,'k',{});reader.uniqueIndex(m,'k',{});assert.equal(m.get('k'),null);
});
const inventory=require('../../BIO engine/BIO 相關模組/MC解析器模塊/bio/bio_inventory.js');
const docs=(mixed)=>[{path:'MC-物品資料庫/鐵錠.md',name:'鐵錠',frontmatter:{type:'mc-item',minecraft_id:'minecraft:iron_ingot'}},
 ...(mixed?[{path:'SF5-原版/銅錠.md',name:'銅錠',frontmatter:{type:'sf-item',id:'COPPER_INGOT'}}]:[])];
const probes=['minecraft:iron_ingot','IRON_INGOT','iron_ingot','minecraft:IRON_INGOT','slimefun:COPPER_INGOT','COPPER_INGOT','slimefun:copper_ingot','create:andesite_alloy',null];
const expected=["PRESENT", "PRESENT", "INVALID", "INVALID", "MISSING", "MISSING", "INVALID", "INVALID", "INVALID", "PRESENT", "INVALID", "INVALID", "INVALID", "PRESENT", "INVALID", "INVALID", "INVALID", "INVALID"];
test('inventory preserves vanilla-only legacy IDs and rejects mixed-vault ambiguity',()=>{
 const actual=[false,true].flatMap(m=>{const ix=inventory.buildBIOInventory(docs(m));return probes.map(p=>ix.get('item',p).presence)});
 assert.deepEqual(actual,expected);
});
