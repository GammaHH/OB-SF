'use strict';
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { world, desk, cleanup, read } = require('./p6t-fixture.cjs');
after(cleanup);
const tool = world.at('tool/review.cjs');
if (process.env.P6T_REAL_READER) {
    for (const file of ['review.cjs', 'message-paragraph.cjs'])
        fs.copyFileSync(process.env.P6T_REAL_READER + '/' + file, world.at('tool/' + file));
} else {
    const fixture = fs.readFileSync(tool, 'utf8');
    fs.writeFileSync(tool, fixture.replace("const lines = fs.readFileSync(path.join(directory, name), 'utf8')",
        "const lines = (" + normalizeChecklist.toString() + ")(fs.readFileSync(path.join(directory, name), 'utf8'))")
        .replace(".replace(/^ +| +$/g, '')", ''));
}
function normalizeChecklist(text) {
    return text.replace(/^ +- \[/gm, '- [')
        .replace(/[ \t]*<!-- sf5:review (.*?) -->[ \t]*/g, ' <!-- sf5:review $1 -->')
        .replace(/：\*\*(.*?)\*\*/g, '：$1')
        .replace(/  - 我的譯文：(.*)\n((?:    .*\n|\n)*)/g, (_, inline, body) => {
            const value = (inline.trimStart() || body.replace(/^(?: *\n)+|(?:\n *)+$/g, '').slice(4)).replace(/^\*\*(.*)\*\*$/, '$1');
            return '  - 我的譯文：\n    ' + value + '\n';
        });
}
const formats = [
    s => s.replace('手填', '手填  '),
    s => s.replace('&amp;e手填', '**&amp;e手填**'),
    s => s.replace('我的譯文：\n    ', '我的譯文：'),
    s => s.replace('    &amp;e手填', '    \n    &amp;e手填'),
    s => s.replace('手填', '手填\n    '),
    s => s.replace('我的譯文：\n', '我的譯文：\n\n'),
    s => s.replace(/粗譯文：(.*?) <!--/, '粗譯文：**$1** <!--'),
    s => s.replace(/粗譯文：.*? <!--/, '粗譯文：&amp;e改寫   <!--'),
    s => s.replace(' <!--', '<!--'),
    s => s.replace('-->', '-->  '),
    s => ' ' + s
];
for (const [index, format] of formats.entries()) test('F1-' + (index + 1) + ' checklist syntax', () => {
    const d = desk();
    d.start();
    if (index < 9) d.tick('PLAIN', index < 6 ? '&e手填' : undefined);
    const before = d.block('PLAIN');
    assert.notEqual(format(before), before);
    d.block('PLAIN', format);
    const values = () => {
        const file = d.at('values-' + (++n) + '.json');
        d.ok(['import', '--out', file]);
        return read(file).entries.map(entry => entry.value);
    };
    let n = 0;
    const expected = values();
    assert.equal(expected.length, index < 9 ? 1 : 0);
    if (index < 6) assert.equal(expected[0], '&e手填' + (index === 0 ? '  ' : ''));
    if (index === 7) assert.equal(expected[0], '&e改寫');
    d.sync();
    assert.deepEqual(values(), expected);
    if ([0, 1, 5].includes(index)) {
        d.block('PLAIN', s => format(s.replace('手填  ', '手填')));
        fs.appendFileSync(tool, '\n// harmless\n');
        d.sync();
        assert.deepEqual(values(), expected);
    }
});