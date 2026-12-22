'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'../..'),scripts=path.join(root,'BIO engine/scripts'),fixtures=path.join(__dirname,'../fixtures/p5');
const json=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const side=require('../../BIO engine/scripts/lib/sf5-conditional-sidecar.cjs');
const doc=require('../fixtures/p5/R5_Sidecar.json'),settings=require('../fixtures/p5/R5_settings.json');
const cat=require('../../BIO engine/p5-identity.json'),reader=require('../../BIO engine/BIO 相關模組/搜尋介面模塊/bio_reader_v4.js');
const rows=side.compile(doc,cat.parent,settings);
test('R5 validates source version, parent, condition and signature, independently of legacy routes',()=>{
 assert.equal(rows.length,78);
 for(const bad of [{parent:'other'},{version:2},{source:{commit:'other'}},{provider:'other'}])
  assert.throws(()=>side.compile({...doc,...bad},bad.parent||cat.parent,settings));
 assert.throws(()=>side.compile({...doc,signatures:[...doc.signatures,doc.signatures[0]]},cat.parent,settings));
 assert.throws(()=>side.evaluate({...rows[0],expr:['x','foo',true]}));
 assert.throws(()=>side.preview(rows.slice(1),cat.parent,side.hash(rows),{},reader,String));
 assert.equal(Object.keys(cat.routes).length,1213);
 for(const r of rows)assert.equal(cat.routes[r.ref],undefined);
});
test('R5 27 tri-state combinations and legacy ordering remain simulation only',()=>{
 const values=[true,false,null];
 for(const ice of values)for(const ore of values)for(const legacy of values){
  const cfg={options:{'legacy-ore-grinder':legacy},'slimefun:ORE_CRUSHER':{'double-ores':ore}};
  for(const r of rows)if(r.expr[1]==='use-vanilla-ratios')cfg[r.machine]={'use-vanilla-ratios':ice};
  const q=side.preview(rows,cat.parent,side.hash(rows),cfg,reader,String);
  assert.equal(q.filter(x=>x.visible).length,(ore?66:0)+(ice===null?0:6));
  assert.equal(q.filter(x=>x.applicable==='Unknown').length,(ore===null?66:0)+(ice===null?12:0));
  assert.ok(q.every(x=>x.preferred_decision==='BLOCKED_CONDITIONAL_CONTRACT'&&x.publish_readiness==='BLOCKED'));
 }
 for(const {cases} of require('../fixtures/p5/R5_Priority.json')){
  assert.equal(side.select(cases,8,null),null);
  assert.equal(side.select(cases,8,true)[1],1);
  assert.equal(side.select(cases,8,false)[1],8);
 }
});
test('R5 cannot enter normalized Registry or Publication even with approved-looking state',t=>{
 const {normalizedSource}=require('../../BIO engine/scripts/lib/normalized-source.cjs');
 assert.throws(()=>normalizedSource({schema:'OB-SF Normalized Recipe V1',provider_id:'slimefun5',items:[{id:'minecraft:ice',recipes:[rows[0]]}]}),/CONDITIONAL_ISOLATION/);
 const vault=fs.mkdtempSync(path.join(os.tmpdir(),'r5-'));t.after(()=>fs.rmSync(vault,{recursive:true,force:true}));
 const file='@自動化BIO Preview/test/Publication.json';
 fs.mkdirSync(path.dirname(path.join(vault,file)),{recursive:true});
 fs.writeFileSync(path.join(vault,file),JSON.stringify({kind:'obsf-bio-publication',schemaVersion:1,entries:[rows[0]]}));
 assert.throws(()=>require('../../BIO engine/scripts/lib/bio-publication.cjs').preparePublication(vault,file),/CONDITIONAL_PUBLICATION_BLOCKED/);
});
