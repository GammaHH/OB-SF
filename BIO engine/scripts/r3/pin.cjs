'use strict';

const fs=require('node:fs'),assert=require('node:assert/strict');
const {digest}=require('./review.cjs');
const {validateBundle}=require('../lib/sf5-runtime-probe.cjs');
const [dir,manifestSha256,paper,context,out,inventory,inventoryHash]=process.argv.slice(2);
assert.match(manifestSha256,/^[a-f0-9]{64}$/);
const fixed=require('./pins.json');
const {snapshotData:{registry:r,manifest:m,probe:p}}=validateBundle(dir,{...fixed,includeSnapshot:true,manifestSha256});
assert.equal(m.context,context);
assert.equal(m.paperSha256,digest(fs.readFileSync(paper)));
assert.equal(m.exporterSha256,fixed.exporterSha256);
for(const k of ['sessionId','captureId'])assert.ok(m[k]&&p[k]===m[k]&&r[k]===m[k]);
const environment=require('./environment.cjs').verify(m,inventory,inventoryHash,inventory||inventoryHash?paper:undefined);
const receipt={environment,manifestSha256,paperBuild:r.paperBuild,paperSha256:m.paperSha256,context,sessionId:m.sessionId,captureId:m.captureId,jarSha256:m.jarSha256,exporterSha256:m.exporterSha256,plugins:m.plugins,pluginHash:digest(JSON.stringify(m.plugins)),settingsHash:digest(JSON.stringify(r.items.map(i=>[i.id,i.settings,i.runtimeConfiguration]))),used:p.events.length,remaining:50000-p.events.length,stop:p.events.length>=45000};
fs.writeFileSync(out,JSON.stringify(receipt,null,2),{flag:'wx'});
console.log(receipt.sessionId,receipt.captureId,receipt.used,receipt.remaining,receipt.stop);
