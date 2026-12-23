'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'../..'),scripts=path.join(root,'BIO engine/scripts'),fixtures=path.join(__dirname,'../fixtures/p5');
const json=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const reader=require('../../BIO engine/BIO 相關模組/搜尋介面模塊/bio_reader_v4.js');
const cat=require('../../BIO engine/p5-identity.json');
const v4=fs.readFileSync(path.join(root,'黏液科技DB 搜尋介面V4.md'),'utf8').split('```dataviewjs')[1].split('```')[0];
const memory=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)}};
const mount=(store,presence=()=> 'MISSING')=>{
 const doc={createElement:tag=>({tag,children:[],appendChild(x){this.children.push(x)},replaceChildren(){this.children=[]}})};
 return require('../../BIO engine/bio_review_decisions_view.js').mountDecisions(doc.createElement('div'),doc,store,cat,presence);
};
test('F-U4 candidates without a BIO support explicit save reload edit revoke and stale edit rejection',()=>{
 const storage=memory(),open=()=>reader.decisionLog(storage,'draft',cat);
 const id='minecraft:bone_meal',ids=Object.keys(cat.routes).filter(k=>cat.routes[k].output===id);
 assert.ok(ids.length>1);
 const pick=()=>{const ui=mount(open());ui.item.value=id;ui.item.onchange();return ui};
 const approve=ui=>{for(const box of Object.values(ui.checks))box.checked=true;ui.ack.checked=true};
 const a=pick(),stale=pick();
 a.save.onclick();assert.equal(open().read(id).revision,0);
 a.recipe.value=ids[0];a.ack.checked=true;a.save.onclick();
 assert.equal(open().read(id).revision,0);
 approve(a);a.save.onclick();
 assert.equal(open().read(id).recipe,ids[0]);
 stale.recipe.value=ids[1];approve(stale);stale.save.onclick();
 assert.match(stale.status.textContent,/STALE_DECISION/);
 const b=pick();assert.ok(b.status.textContent.includes(ids[0]));
 b.recipe.value=ids[1];approve(b);b.save.onclick();
 assert.equal(open().read(id).recipe,ids[1]);
 approve(b);b.revoke.onclick();assert.equal(open().read(id).recipe,null);
 assert.equal(open().read(id).previous,ids[1]);
 const blocked=mount(open(),()=> 'CONFLICT');
 blocked.item.value=id;blocked.item.onchange();blocked.recipe.value=ids[0];approve(blocked);blocked.save.onclick();
 assert.equal(open().read(id).recipe,null);
});
test('F-U1 legacy choices survive reload, reorder, label and preview regeneration without claiming a source',()=>{
 const storage=memory(),open=()=>reader.choiceStore(storage,'analysis');
 const page={file:{path:'@自動化BIO Preview/1/a.md'},preview_manifest:'batch1',minecraft_id:'minecraft:bone'};
 const owner=reader.analysisOwner(page);
 const rows=[1,2].map(qty=>({provider:'MC',section:'常規',machine:'手動',output:1,ingredients:[{name:'minecraft:stone',label:'石頭',qty}]}));
 const routes=reader.analysisRoutes(rows,cat);
 assert.equal(routes[1].sourceRecipeId,undefined);
 open().set(owner,routes[1].key);
 page.preview_manifest='batch2';page.file.path='@自動化BIO Preview/2/renamed.md';
 assert.equal(reader.analysisOwner(page),owner);
 rows[1].ingredients[0].label='新標題';
 const restored=reader.restoreChoice(reader.analysisRoutes(rows.reverse(),cat),open().get(owner));
 assert.equal(restored.route.ingredients[0].qty,2);
 assert.equal(reader.restoreChoice(reader.analysisRoutes([rows[0],rows[0]],cat),open().get(owner)).route,undefined);
 assert.notEqual(owner,reader.analysisOwner({...page,minecraft_id:'minecraft:stone'}));
 assert.notEqual(owner,reader.analysisOwner({...page,preview_manifest:null,file:{path:'a.md'}}));
 const stable='obsf-route-v1:["MC",["r"]]';
 open().set(owner,stable);open().set(owner,routes[0].key);assert.equal(open().get(owner),routes[0].key);
 assert.equal(reader.chooseRecipe(owner,[{preferred:true,identityError:'BAD',ingredients:[]}],new Map(),new Map()),null);
});
test('V4 real navigation retains previous pages and ambiguous labels never resolve through path',async()=>{
 new (Object.getPrototypeOf(async()=>{}).constructor)('app','dv',v4);
 const scope={bioReaderV4:reader,canonicalCatalog:{ambiguous:['銅錠'],lookup:{}},normalize:x=>x,
  recipeChoices:new Map([['A','saved']]),ingredientChoices:new Map(),targetQtyInput:{value:'1'},rebuildAnalysis:async()=>{}};
 const section=(a,b)=>v4.slice(v4.indexOf(a),v4.indexOf(b,v4.indexOf(a)));
 const api=new Function(...Object.keys(scope),'let currentAnalysisPage,currentAnalysisQty;'+
  section('function resolveBio(','async function readCanonicalRefs(')+section('async function analyzePage(','function renderMachineTable(')+
  ';return {resolveBio,analyzePage} ')(...Object.values(scope));
 assert.equal(api.resolveBio('銅錠',{byPath:new Map([['銅錠',{}]])}),null);
 await api.analyzePage({file:{path:'B'}});assert.equal(scope.recipeChoices.get('A'),'saved');
});
test('catalog version, parent and content digest fail closed',()=>{
 const sha='1'.repeat(64);
 for(const data of [{...cat,parent:'x'},{...cat,version:2}])assert.throws(()=>reader.validateCatalog(data,sha,sha),/CATALOG_DRIFT/);
 assert.throws(()=>reader.validateCatalog(cat,sha,'2'.repeat(64)),/CATALOG_DRIFT/);
});

test('stale analysis stores and malformed legacy records never overwrite existing data',()=>{
 const storage=memory(),load=()=>reader.choiceStore(storage,'v4');
 const left=load(),right=load(),saved='obsf-route-v1:["MC",["r"]]';
 left.set('A',saved);
 assert.throws(()=>right.set('B',saved),/STALE_SELECTION/);
 assert.equal(load().get('A'),saved);
 storage.setItem('v4','["ab"]');
 assert.throws(load,/AMBIGUOUS_SELECTION/);
 assert.equal(storage.getItem('v4'),'["ab"]');
});
test('only one matching previous preview scope may restore and never crosses into formal',()=>{
 const s=memory(),id='minecraft:stone',old=batch=>JSON.stringify([batch,id]);
 const saved='obsf-route-v1:["MC",["r"]]';
 s.setItem('v',JSON.stringify([[old('preview1'),saved]]));
 const open=()=>reader.choiceStore(s,'v');
 assert.equal(open().get(old('preview')),saved);
 assert.equal(open().has(old('formal')),false);
 s.setItem('v',JSON.stringify([[old('preview1'),saved],[old('preview2'),saved]]));
 assert.equal(reader.chooseRecipe(old('preview'),[{key:saved,preferred:true,ingredients:[]}],open(),new Map()),null);
});
