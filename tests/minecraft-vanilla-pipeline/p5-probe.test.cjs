'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'../..'),scripts=path.join(root,'BIO engine/scripts'),fixtures=path.join(__dirname,'../fixtures/p5');
const json=f=>JSON.parse(fs.readFileSync(f,'utf8'));
test('R3 synthetic controls preserve structural evidence and reject contaminated bundles',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'p5-r3-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const exec=(name,...args)=>{
  const p=spawnSync(process.execPath,[path.join(__dirname,'support','r3-'+name+'.cjs'),path.join(scripts,'r3'),...args],{encoding:'utf8',cwd:dir});
  assert.equal(p.status,0,p.stderr);return p.stdout;
 };
 assert.equal(JSON.parse(exec('original')).length,39);
 const log=path.join(dir,'claude.json');
 exec('claude',log);
 const cases=json(log);assert.equal(cases.length,29);
 assert.deepEqual(cases.map(x=>x.status),json(path.join(fixtures,'claude-status.json')));
 assert.ok(cases.every(x=>!x.verified));
 exec('adversarial',dir);
 const rows=json(path.join(dir,'r3-adversarial-results.json'));
 assert.equal(rows.length,44);
 for(const r of rows)if(!['C02','A27','A28','A29'].includes(r.id))assert.equal(r.verdict,'OK',r.id);
 assert.equal(json(path.join(dir,'closure.json')).length,21);
});
test('R3 runtime inputs match reviewed source contract and build pins',()=>{
 const dir=path.join(scripts,'r3'),lock=json(path.join(dir,'release.json')),pins=json(path.join(dir,'pins.json'));
 for(const [file,hash] of Object.entries(lock.sources)){
  const raw=fs.readFileSync(path.join(dir,file),'utf8').replace(/\r\n/g,'\n');
  assert.equal(require('node:crypto').createHash('sha256').update(raw).digest('hex'),hash,file);
 }
 assert.deepEqual(lock.artifacts,{
  'build-r/ObsfSf5Registry.jar':pins.exporterSha256,
  'build-r/probe-hooks.jar':pins.hooksSha256,
  'build-r/runtime-probe-agent.jar':pins.instrumentationSha256
 });
});
