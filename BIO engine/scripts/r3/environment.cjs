'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const fixed=require('./pins.json');
const sha=b=>require('node:crypto').createHash('sha256').update(b).digest('hex');
function inventory(root,context){
 assert.ok(['freezer-false','freezer-true'].includes(context));
 const hash=f=>sha(fs.readFileSync(path.join(root,f)));
 const list=(dir,pattern)=>fs.readdirSync(path.join(root,dir)).filter(n=>pattern.test(n)).sort().map(n=>[n,hash(path.join(dir,n))]);
 const jars=list('plugins',/\.jar$/i),settings=list('plugins/Slimefun',/\.ya?ml$/i);
 assert.ok(settings.length && [fixed.jarSha256,fixed.exporterSha256].every(h=>jars.some(x=>x[1]===h)),'preflight inventory');
 return {context,paper:hash('paper.jar'),jars,settings};
}
function verify(m,file,expected,paper){
 if(!file&&!expected&&!paper)return {status:'NOT VERIFIED'};
 assert.match(expected,/^[a-f0-9]{64}$/);
 const bytes=fs.readFileSync(file);
 assert.equal(sha(bytes),expected,'inventory digest');
 const inv=JSON.parse(bytes);
 assert.equal(path.basename(paper),'paper.jar');
 assert.deepEqual(inventory(path.dirname(paper),m.context),inv,'server file drift');
 assert.equal(m.paperSha256,inv.paper,'paper drift');
 assert.deepEqual(m.plugins.map(x=>x.sha256).sort(),inv.jars.map(x=>x[1]).sort(),'plugin inventory');
 return {status:'PRESTART_FILES_MATCH',sha256:expected,effectiveSettings:'NOT VERIFIED'};
}
module.exports={verify,inventory};
if(require.main===module){
 const [root,context,out]=process.argv.slice(2);
 const bytes=JSON.stringify(inventory(root,context),null,2);
 fs.writeFileSync(out,bytes,{flag:'wx'});console.log(sha(bytes));
}
