'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'../..'),scripts=path.join(root,'BIO engine/scripts'),fixtures=path.join(__dirname,'../fixtures/p5');
const json=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const unpack=n=>require('node:zlib').gunzipSync(fs.readFileSync(path.join(fixtures,n+'.gz')));
test('ARMOR_FORGE --armor-source replays locked AST, preserves 1209 routes and rejects drift',t=>{
 const runs=path.join(root,'開發資料/review/parser-runs');
 fs.mkdirSync(runs,{recursive:true});
 const input=fs.mkdtempSync(path.join(runs,'p5-test-'));
 t.after(()=>fs.rmSync(input,{recursive:true,force:true}));
 const java=path.join(input,'Setup.java');
 fs.writeFileSync(java,unpack('setup'));
 fs.writeFileSync(path.join(input,'Java AST.json'),unpack('ast'));
 fs.copyFileSync(path.join(fixtures,'locked.json'),path.join(input,'Normalized Recipes.json'));
 function run(name,...extra){
  const dest=path.join(input,name);
  const p=spawnSync(process.execPath,[path.join(scripts,'slimefun-parser.cjs'),'--from-run='+input,'--output='+dest,
   '--minecraft-version=26.1.2','--minecraft-language=參考資料/Minecraft/zh_tw.json','--locale-file=參考資料/SF5-繁中/items.yml',...extra],
   {cwd:root,encoding:'utf8'});
  if(name==='bad'){assert.equal(p.status,1,p.stderr);assert.match(p.stderr,/assert|equal/i);assert.ok(!fs.existsSync(path.join(dest,'Normalized Recipes.json')));return}
  assert.equal(p.status,0,p.stderr);
  return json(path.join(dest,'Normalized Recipes.json'));
 }
 const plain=run('plain'),armor=run('armor','--armor-source='+java);
 const map=r=>new Map(r.items.flatMap(i=>i.recipes.map(v=>[v.recipeId,{item:i.id,v}])));
 const a=map(plain),b=map(armor);
 assert.equal(a.size,1209);assert.equal(b.size,1233);
 for(const [id,row] of a)assert.deepEqual(b.get(id),row);
 const expected=json(path.join(fixtures,'armor-expected.json'));
 for(const entry of require('../fixtures/p5-armor.json')){
  assert.ok(!a.has(entry.id));
  const {item,v}=b.get(entry.id);
  assert.equal(item,entry.output);assert.equal(v.machineId,'slimefun:ARMOR_FORGE');
  assert.equal(v.status,'REVIEW');assert.equal(v.output,1);
  assert.deepEqual(v.slots.map(x=>x&&[x.id,x.qty]),expected.find(x=>x.output===item).slots);
 }
 const ast=JSON.parse(unpack('ast'));
 const calls=ast.classes.find(c=>c.name==='SlimefunItemSetup').methods.flatMap(m=>m.controlFlow.statements)
  .filter(s=>s?.expression?.name==='registerArmorSet'&&s.expression.args[2].kind==='array'&&!s.expression.args[4].value);
 calls[0].expression.args[3].value='CORRUPTED_';
 assert.throws(()=>require('../../BIO engine/scripts/lib/armor-helper.cjs')(plain,ast,unpack('setup')),/CORRUPTED_/);
 fs.appendFileSync(java,' ');run('bad','--armor-source='+java);
});
