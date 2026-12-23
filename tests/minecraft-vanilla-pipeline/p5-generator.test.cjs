const {spawnSync}=require('node:child_process');
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {generateNormalizedBatch,resolveName}=require('../../BIO engine/scripts/lib/normalized-bio-generator.cjs');
const {normalizedSource}=require('../../BIO engine/scripts/lib/normalized-source.cjs');
const input=()=>({schema:'OB-SF Normalized Recipe V1',provider_id:'slimefun4',source:{repository:'Slimefun/Slimefun4',commit:'5374034c8713248909e60e6855c6f745fd7ca676'},items:[{
    id:'slimefun:CAN',name:'Tin Can',recipes:[{recipeId:'recipe-can',sourceType:'TEST',section:'常規',machine:'無/手動',output:8,
        ingredients:[{kind:'item',id:'minecraft:iron_ingot',qty:4}],status:'REVIEW',warnings:['確認來源'],source:{file:'Setup.java',line:2}}]
}]});
const mapping='<!-- obsf:formal-bio-roots:start -->\n| MC-物品資料庫 | true | true |\n| SF-Test | true | true |\n<!-- obsf:formal-bio-roots:end -->\n'+
    '<!-- obsf:provider-headings:start -->\n| SF-Test | slimefun4 | Slimefun4 | true |\n<!-- obsf:provider-headings:end -->\n'+
    '<!-- obsf:machine-dictionary:start -->\n| machine_id | machine | enabled |\n| --- | --- | --- |\n| TEST | 無/手動 | true |\n<!-- obsf:machine-dictionary:end -->\n'+
    '| provider | machine | section | enabled |\n| --- | --- | --- | --- |\n| Slimefun4 | 無/手動 | 常規 | true |\n';
const roots=[{folder:'SF-Test',recursive:true}];
function fixture(t){
    const root=fs.mkdtempSync(path.join(os.tmpdir(),'obsf-normalized-test-'));
    t.after(()=>{assert.equal(path.dirname(root),path.resolve(os.tmpdir()));assert.ok(path.basename(root).startsWith('obsf-normalized-test-'));fs.rmSync(root,{recursive:true,force:true});});
    const write=(relative,text)=>{const file=path.join(root,relative);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,text);};
    const git=(...args)=>{const run=spawnSync('git',args,{cwd:root,encoding:'utf8',windowsHide:true});assert.equal(run.status,0,run.stderr);return run.stdout.trim();};
    git('init','-b','codex/test');git('config','user.name','BIO test');git('config','user.email','bio@example.invalid');git('config','core.autocrlf','false');
    write('sentinel.txt','unchanged');git('add','sentinel.txt');git('commit','-m','fixture');
    write('Recipe Mapping Draft.md',mapping);
    write('MC-物品資料庫/鐵錠.md','---\ntype: mc-item\nid: IRON_INGOT\nminecraft_id: minecraft:iron_ingot\n---\n# 合成/取得\n### 外部取得\n<!-- preferred -->\n- 採集：測試。\n');
    return {root,write,git};
}
function decision(registry){return {'slimefun:CAN':{fingerprint:registry.fingerprint,name:'罐頭',folder:'SF-Test',recipeId:'recipe-can',reviewed:true}};}

test('generator rejects unknown, ambiguous and noncanonical names including colon aliases',()=>{
 const catalog={items:{},ambiguous:['name:alias','銅錠']};
 const resolve=v=>resolveName(v,catalog,new Map(),x=>x.toLowerCase());
 assert.throws(()=>resolve('name:alias'),/AMBIGUOUS_IDENTITY/);
 assert.throws(()=>resolve('銅錠'),/AMBIGUOUS_IDENTITY/);
 assert.throws(()=>resolve('other:item'),/UNKNOWN_IDENTITY/);
});
for(const issue of ['UNKNOWN_MACHINE','UNKNOWN_IDENTITY','PATH_CONFLICT','SOURCE_IDENTITY','CATALOG_DRIFT']){
 test('generator refuses '+issue+' before Preview writes',t=>{
  const f=fixture(t),raw=input();raw.provider_id='slimefun5';
  const r=raw.items[0].recipes[0];
  if(issue==='UNKNOWN_MACHINE')r.machineId='slimefun:TEST';
  f.write('Recipe Mapping Draft.md',mapping.replaceAll('slimefun4','slimefun5').replaceAll('Slimefun4','Slimefun5'));
  const name='BIO engine/p5-identity.json';
  require('../fixtures/p5-catalog.cjs')(f.write,{'slimefun:CAN':'罐頭','minecraft:iron_ingot':'鐵錠','slimefun:TEST':'設備'});
  const cat=JSON.parse(fs.readFileSync(path.join(f.root,name)));
  if(issue==='UNKNOWN_IDENTITY')delete cat.items['minecraft:iron_ingot'];
  if(issue==='SOURCE_IDENTITY')cat.routes[r.recipeId]={output:'minecraft:other'};
  if(issue==='PATH_CONFLICT')f.write('SF-Test/can.md','---\ntype: sf-item\nid: OTHER\n---\n# 合成/取得\n');
  const text=JSON.stringify(cat);
  f.write(name,text);
  f.write('BIO engine/p5-identity.sha256',issue==='CATALOG_DRIFT'?'0'.repeat(64):require('node:crypto').createHash('sha256').update(text).digest('hex'));
  const decisions=decision(normalizedSource(raw));
  decisions['slimefun:CAN'].name='CAN';
  assert.throws(()=>generateNormalizedBatch(f.root,raw,decisions,{write:true}),new RegExp(issue));
  assert.equal(fs.existsSync(path.join(f.root,'@自動化BIO Preview')),false);
 });
}

test('scoped BIO Preview uses the reviewed recipe, preserves formal files and rejects source drift or write',t=>{
 const f=fixture(t),raw=input();raw.provider_id='slimefun5';
 raw.registryFingerprint=require('../../BIO engine/p5-identity.json').parent;
 f.write('Recipe Mapping Draft.md',mapping.replaceAll('slimefun4','slimefun5').replaceAll('Slimefun4','Slimefun5'));
 require('../fixtures/p5-catalog.cjs')(f.write,{'slimefun:CAN':'罐頭','minecraft:iron_ingot':'鐵錠'});
 const decisions=decision(normalizedSource(raw)),targets=['slimefun:CAN'];
 const candidate={parent:raw.registryFingerprint,recipe:'recipe-can'};
 const run=options=>generateNormalizedBatch(f.root,raw,decisions,{candidate,targets,...options});
 const before=f.git('status','--porcelain','--untracked-files=all');
 const result=run({});
 assert.equal(result.reviewedRoutes[0].recipeId,candidate.recipe);
 assert.match(result.candidatePreview,/<!-- preferred -->/);
 assert.match(result.candidatePreview,/鐵錠/);
 for(const options of [{write:true},{fromFormal:true},{candidate:{...candidate,parent:'wrong'}},
  {candidate:{...candidate,recipe:'wrong'}},{targets:[]}])assert.throws(()=>run(options),/STALE_DECISION/);
 assert.equal(f.git('status','--porcelain','--untracked-files=all'),before);
 assert.equal(fs.existsSync(path.join(f.root,'@自動化BIO Preview')),false);
});
