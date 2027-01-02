const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {normalizedSource} = require('./normalized-source.cjs');
const snapshot = '參考資料/OB-SF Normalized/approved/p5-1213.json';
const manifest = path.posix.dirname(snapshot) + '/providers.json';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');

function approvedSource(root, provider = 'slimefun5') {
    function read(relative) {
        const file = path.join(root,relative);
        assert.equal(path.relative(fs.realpathSync(root),fs.realpathSync(file)),path.normalize(relative),'非核定實體路徑');
        return fs.readFileSync(file);
    }
    const catalog = JSON.parse(read(manifest));
    assert.equal(catalog.version,1);
    assert.equal(provider,'slimefun5','未核定 Provider');
    const pin = catalog.providers[provider];
    assert.equal(pin.status,'APPROVED');
    assert.equal(pin.version,'P5-1213');
    assert.equal(pin.path,snapshot);
    const bytes = read(snapshot);
    assert.equal(pin.sha256,'2b677d74c2a0bc6e6b3ec669a52fc00b168360b2a2e47add2a3b46ea7dd28bba');
    assert.equal(sha(bytes),pin.sha256,'P5 原始位元組不符');
    const source = normalizedSource(JSON.parse(bytes));
    assert.equal(source.provider_id,provider);
    assert.equal(source.schema,pin.schema);
    assert.equal(source.schemaVersion,pin.schemaVersion);
    assert.equal(source.source.commit,pin.sourceCommit);
    assert.equal(source.registryFingerprint,pin.parent);
    assert.equal(source.fingerprint,pin.reviewFingerprint);
    const identity = read('BIO engine/p5-identity.json');
    assert.equal(sha(identity.toString().replaceAll('\r\n','\n')),'1018d0b6d972d2d997d1c681fad9ca0d8760b0994be1aada30dd3e11ea5492ce');
    const {parent,routes} = JSON.parse(identity);
    assert.equal(parent,pin.parent);
    const ids = new Set();
    for (const item of source.items) for (const r of item.recipes) {
        const route = routes[r.recipeId];
        assert(!ids.has(r.recipeId) && route, r.recipeId);
        ids.add(r.recipeId);
        assert.deepEqual([route.output,route.machine,route.qty,route.inputs],
            [item.id,r.machineId,r.output,r.ingredients.map(({id,qty})=>({id,qty}))]);
    }
    assert.equal(ids.size,1213);
    assert.equal(Object.keys(routes).length,ids.size);
    return source;
}
module.exports = {approvedSource, snapshot, manifest};
