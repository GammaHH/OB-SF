const test = require('node:test');
const assert = require('node:assert/strict');
const reader = require('../../BIO engine/BIO 相關模組/搜尋介面模塊/bio_reader_v4.js');
const rows = require('../fixtures/p5-armor.json');

test('ARMOR_FORGE binds 24 localized outputs to distinct canonical IDs and rejects mismatches', () => {
    const items = Object.fromEntries(rows.map(r => [r.output, r.entry]));
    assert.equal(Object.keys(items).length, 24);
    assert.equal(new Set(rows.map(r => r.id)).size, 24);
    for (const r of rows) {
        const entry = reader.canonicalEntry({ items }, r.output);
        assert.equal(entry.display, r.display);
        assert.match(entry.display, /[\u3400-\u9fff]/);
        assert.equal(reader.canonicalEntry({ items: { [r.output]: { ...entry, id: 'minecraft:air' } } }, r.output), null);
        assert.equal(r.selection, 'obsf-route-v1:' + JSON.stringify(['SF5-原版', [r.id]]));
    }
});
