'use strict';
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { desk, world, read, cleanup, startFromReview1Format, allItems, bare, inject } = require('./p6t-fixture.cjs');
const core = require('../../BIO engine/scripts/lib/p6t-translation.cjs');
after(cleanup);
const tool = world.at('tool/review.cjs'), original = fs.readFileSync(tool, 'utf8');
const mine = (d, id) => d.block(id).split('\n')[2].trim().replace(/&amp;/g, '&');
function switched(value) {
    const d = desk();
    d.start();
    d.tick('FAST_A', value);
    d.sync();
    d.decide('fast', 'B');
    d.sync();
    return d;
}
function retick(d, expected) {
    d.tick('FAST_A');
    const g = d.approve('beta:FAST_A');
    assert.equal(g.data.publication, 'NAMES_APPROVED');
    assert.equal(read(g.approved).entries[0].value, expected);
}
test('17-1 automatic suggestion', () => {
    const d = switched();
    assert.deepEqual(d.ticks(), []);
    assert.equal(mine(d, 'FAST_A'), '');
    assert.match(d.block('FAST_A'), /需要重新確認：你核准過.*快捷甲/);
    assert.match(d.block('FAST_A').split('\n')[0], /快速甲/);
});
test('17-2 approve current suggestion', () => retick(switched(), '&e快速甲'));
for (const [id, value] of [[3, undefined], [4, '&e我自己取的']]) test('17-' + id + ' B A B', () => {
    const d = switched(value);
    for (const choice of ['B', 'A', 'B']) {
        d.decide('fast', choice);
        d.sync();
        retick(d, value || (choice === 'B' ? '&e快速甲' : '&e快捷甲'));
        d.sync();
    }
});
test('17-5 edited rough', () => {
    const d = desk();
    d.start();
    d.block('FAST_A', s => s.replace('快捷甲', '改寫甲'));
    d.tick('FAST_A');
    d.sync();
    d.decide('fast', 'B');
    d.sync();
    assert.deepEqual(d.ticks(), []);
    assert.equal(mine(d, 'FAST_A'), '&e改寫甲');
});
for (const [id, value] of [[6, undefined], [7, '&f我的奇物']]) test('17-' + id + ' return', () => {
    const d = desk();
    d.start();
    d.tick('GONE', value);
    d.sync();
    d.sync({ sources: world.without });
    assert.equal(d.block('GONE'), null);
    d.sync();
    assert.deepEqual(d.ticks(), []);
    assert.equal(mine(d, 'GONE'), value || '');
});
test('17-8 color change', () => {
    for (const value of ['', '&e我的']) {
        const before = { id: 'x', traditional: '&e甲' };
        const row = { ...before, traditional: '&a甲', approved: { state: 'RECONFIRM', value: value || '&e甲' } };
        const result = core.carryEdits([before], new Map([['x', { checked: true, mine: value }]]), [row]);
        assert.deepEqual(result.edits.get('x'), { checked: false, mine: value });
    }
});
function checkImport(d, options) {
    const file = d.at('refused.json'), out = d.cli(['import', '--out', file], options);
    assert.notEqual(out.status, 0);
    assert.match(out.stderr, /sync/i);
    assert.equal(fs.existsSync(file), false);
}
function checkSync(d) {
    const snapshot = () => [d.pointer, ...d.lists().map(name => d.documents + '/' + name)].map(f => fs.readFileSync(f, 'utf8'));
    const initial = snapshot(), output = d.at('refused');
    const out = d.cli(['sync', '--out', output]);
    assert.notEqual(out.status, 0);
    assert.match(out.stderr, /PLAIN|WIRE|PLATE|FAST_A|GONE|FAST_B/);
    assert.deepEqual(snapshot(), initial);
}
for (const id of [1, 2, 3, 4, 5, 6, 7, 9]) test('16-' + id + ' reader integrity', t => {
    const d = desk();
    d.start();
    d.tick('PLAIN');
    d.tick('WIRE', '&f我的線');
    d.sync();
    const g = d.approve('beta:PLAIN', 'alpha:WIRE');
    assert.equal(g.data.publication, 'NAMES_APPROVED');
    const options = id === 7 ? inject(d, "Object.defineProperty(process.versions,'node',{value:'v99.0.0'});") : {};
    const changed = id <= 3 ? original.replace('const value = edit.mine', 'if (row.itemId === "PLAIN") return "&e假名"; const value = edit.mine')
        : id <= 5 ? original.replace("checked: hit[1] !== ' '", id === 4 ? 'checked: true' : "checked: row.itemId !== 'PLAIN' && hit[1] !== ' '")
        : id === 6 ? original + '\n// harmless' : original;
    if (id < 7) assert.notEqual(changed, original);
    t.after(() => fs.writeFileSync(tool, original));
    fs.writeFileSync(tool, changed);
    if ([1, 4, 6, 7].includes(id)) checkImport(d, options);
    if ([2, 6, 7].includes(id)) {
        const out = d.cli(['gate', '--approved', g.approved, '--items', g.items], options);
        assert.equal(out.status, 1);
        assert.equal(out.data.publication, 'BLOCKED');
        assert.match(JSON.stringify(out.data.problems), id === 7 ? /node/i : /review.cjs/);
    }
    if ([3, 4, 5].includes(id)) checkSync(d);
    if (id >= 6) {
        d.sync(options);
        assert.deepEqual(d.ticks(), ['PLAIN', 'WIRE']);
        const file = d.at('fresh.json');
        d.ok(['import', '--out', file], options);
        assert.equal(d.ok(['gate', '--approved', file, '--items', g.items], options).publication, 'NAMES_APPROVED');
    }
});
test('16-8 Review 1 zero partial all', () => {
    for (const wanted of [[], ['beta:PLAIN'], allItems]) {
        const d = desk();
        startFromReview1Format(d);
        for (const key of wanted) d.tick(bare(key));
        d.sync();
        assert.deepEqual(d.ticks(), wanted.map(bare).sort());
        const g = d.approve(...(wanted.length ? wanted : ['beta:PLAIN']));
        assert.equal(g.data.publication, wanted.length ? 'NAMES_APPROVED' : 'BLOCKED');
        assert.equal(read(g.approved).entries.length, wanted.length);
    }
});
