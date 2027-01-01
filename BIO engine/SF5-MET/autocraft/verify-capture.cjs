'use strict';
const fs=require('node:fs'), assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {analyze}=require('./analyze.cjs');
const raw=fs.readFileSync(process.argv[2]);
assert.equal(createHash('sha256').update(raw).digest('hex'),
    '966d92ec03598001414f2c9bdb1c1103120c59ae5c439a5974e7b62e0da36bf6');
const trace=JSON.parse(raw);
const result=analyze(trace);
assert.deepEqual(result,JSON.parse(fs.readFileSync(process.argv[3])));
assert.equal(result.version,'26.1.2-74-e4e17fc (MC: 26.1.2)');
assert.equal(result.sf,'5.0.0-UNOFFICIAL');
assert.equal(result.successes,168);
assert.equal(trace.samples.length,3147);
for(const row of result.rows) {
    const control=row.mode!=='normal';
    assert.equal(row.first.mc,control?5:10-row.phase);
    assert.equal(row.events[0].mc,result.epoch+(control?60:10));
    assert.ok(row.gaps.every(g=>g.mc===10 && g.ms>0));
    assert.ok(row.events.every(e=>e.j===16));
}
console.log('PASS: 21 lanes, 168 batches, 147 intervals, 3 blocked/recovered controls');
