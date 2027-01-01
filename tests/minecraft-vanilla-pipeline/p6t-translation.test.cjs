'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');

const ROOT = path.resolve(__dirname, '../..');
const CLI = path.join(ROOT, 'BIO engine/scripts/p6t-translation.cjs');
const p6t = require('../../BIO engine/scripts/lib/p6t-translation.cjs');
const glossary = JSON.parse(fs.readFileSync(path.join(ROOT, 'BIO engine/translation/p6t-glossary.json'), 'utf8'));
const sources = JSON.parse(fs.readFileSync(path.join(ROOT, 'BIO engine/translation/p6t-sources.json'), 'utf8'));

const core = new Map([['Solar Generator', '太陽能板'], ['Copper Ingot', '銅錠'], ['Hardened Glass', '強化玻璃'], ['Tape Measure', '捲尺']]);
const coreIds = new Map([[p6t.nameKey('捲尺'), 'TAPE_MEASURE']]);
const vanilla = { 'block.minecraft.oak_log': '橡木原木', 'entity.minecraft.pig': '豬' };
const item = (provider, itemId, english, simplified = null, extra = {}) => ({ provider, itemId, english, simplified, ...extra });
const build = (items, extra = {}) => p6t.buildRows({ items, glossary, core, coreIds, vanilla, convert: value => value, ...extra });
const codes = row => row.reasons.map(reason => reason.code);
const allChosen = Object.fromEntries(glossary.decisions.map(entry => [entry.id, { option: 'A' }]));

test('詞彙表只有候選，沒有核准標記，且所有樣板都能解析', () => {
    assert.match(glossary.status, /未經 HH 核定/);
    assert.doesNotMatch(JSON.stringify(glossary), /"approved"/i);
    const ids = new Set(glossary.decisions.map(entry => entry.id));
    assert.equal(ids.size, glossary.decisions.length);
    for (const [, id] of JSON.stringify(glossary).matchAll(/\{\$([a-z-]+)(?::\d)?\}/g)) assert.ok(ids.has(id), id);
    for (const entry of glossary.decisions) assert.ok(entry.options.length >= 2 && entry.why, entry.id);
});

test('來源表列出 21 個附屬並固定 commit 與 JAR 雜湊', () => {
    assert.equal(sources.addons.length, 21);
    assert.equal(sources.addons.reduce((sum, addon) => sum + addon.registered, 0), 3433);
    for (const addon of sources.addons) { assert.match(addon.commit, /^[0-9a-f]{40}$/); assert.match(addon.jarSha256, /^[0-9a-f]{64}$/); }
});

test('同一 ID 在不同附屬是不同項目，同附屬重複則停止', () => {
    const rows = build([item('a', 'X', '&fThing', '&f东西'), item('b', 'X', '&fThing', '&f东西')]);
    assert.notEqual(rows[0].id, rows[1].id);
    assert.throws(() => build([item('a', 'X', 'Thing'), item('a', 'X', 'Thing')]), /重複/);
});

test('三種分級依規則產生', () => {
    const rows = build([item('litexpansion', 'P', '&fCopper Plate', '&f銅板'), item('litexpansion', 'Q', '&fTin Plate', '&f錫片'), item('litexpansion', 'R', '&fMystery Thing')], { chosen: allChosen });
    assert.deepEqual(rows.map(row => row.grade), ['PASS', 'REVISE', 'REVIEW']);
    assert.deepEqual(codes(rows[2]), ['NO_CANDIDATE']);
});

test('未決定的命名群組一律是 REVIEW，選定後整組改用該詞', () => {
    const items = [item('foxymachines', 'GHOST_BLOCK_OAK_LOG', '&fGhost Block: &6Oak log')];
    assert.ok(codes(build(items)[0]).includes('DECISION_PENDING'));
    const chosen = { 'ghost-block': { option: 'custom', value: '隱形{x}' } };
    const [row] = build(items, { chosen });
    assert.equal(p6t.plain(row.traditional), '隱形橡木原木');
    assert.ok(!codes(row).includes('DECISION_PENDING'));
    assert.equal(row.approved, undefined);
});

test('撞名會標出核心與其他附屬', () => {
    const rows = build([item('sensibletoolbox', 'STB_TAPE', '&fTape Measure'), item('dynatech', 'T', '&fTape Measure')]);
    for (const row of rows) {
        const hit = row.reasons.find(reason => reason.code === 'COLLISION');
        assert.equal(hit.kind, 'CORE_OR_VANILLA');
        assert.match(hit.detail, /slimefun:TAPE_MEASURE/);
        assert.equal(row.grade, 'REVIEW');
    }
});

test('保留英文名稱的分段色碼', () => {
    const [row] = build([item('infinityexpansion', 'S', '&9Advanced &fStorage Unit')]);
    assert.equal(row.traditional, '&9高級&f儲存單元');
});

test('命名決策可往返；多選、空白自訂與刪除選項會停止', () => {
    const rows = build([item('foxymachines', 'GHOST_BLOCK_OAK_LOG', '&fGhost Block: &6Oak log')]);
    const render = chosen => p6t.renderDecisions(p6t.decisionReport(rows, glossary, chosen), []);
    assert.deepEqual(p6t.readDecisions(render({}), glossary), {});
    const chosen = { 'ghost-block': { option: 'custom', value: '隱形<{x}>&' }, infinity: { option: 'B' } };
    assert.deepEqual(p6t.readDecisions(render(chosen), glossary), chosen);
    const text = render({});
    const tick = option => new RegExp('- \\[ \\](.*p6t:decision infinity ' + option + ' )');
    assert.throws(() => p6t.readDecisions(text.replace(tick('A'), '- [x]$1').replace(tick('B'), '- [x]$1'), glossary), /只能勾一個/);
    assert.throws(() => p6t.readDecisions(text.replace(tick('custom'), '- [x]$1'), glossary), /沒有填寫/);
    assert.throws(() => p6t.readDecisions(text.replace(/.*p6t:decision infinity B .*\n/, ''), glossary), /被移除/);
});

test('來源變動後仍保留核准值，並持續標記直到 HH 改動', () => {
    const approvals = new Map([['litexpansion:P', { provider: 'litexpansion', itemId: 'P', value: '&f紅銅板', english: '&fOld Plate', simplified: null }]]);
    const [row] = build([item('litexpansion', 'P', '&fCopper Plate', '&f銅板')], { approvals });
    assert.equal(row.approved.value, '&f紅銅板');
    assert.equal(row.approved.sourceChanged, true);
    const edit = value => new Map([[row.id, { checked: true, mine: value }]]);
    const read = (_, entry) => entry.mine;
    assert.equal(p6t.approvalsFrom([row], edit('&f紅銅板'), read).get('litexpansion:P').english, '&fOld Plate');
    assert.equal(p6t.approvalsFrom([row], edit('&f銅板'), read).get('litexpansion:P').english, '&fCopper Plate');
});

test('重建保留人工修改，消失的項目另存', () => {
    const before = build([item('litexpansion', 'P', '&fCopper Plate'), item('litexpansion', 'GONE', '&fTin Plate')]);
    const byItem = Object.fromEntries(before.map(row => [row.itemId, row]));
    const edits = new Map([[byItem.P.id, { checked: false, mine: '&f我的板' }], [byItem.GONE.id, { checked: true, mine: '' }]]);
    const result = p6t.carryEdits(before, edits, build([item('litexpansion', 'P', '&fCopper Plate')]));
    assert.equal(result.edits.get(byItem.P.id).mine, '&f我的板');
    assert.deepEqual(result.orphaned.map(entry => [entry.itemId, entry.checked]), [['GONE', true]]);
});

test('未核准或空白譯名都會阻塞 Publication', () => {
    const approved = { schema: 'OB-SF P6-T Approved Names 1', entries: [{ provider: 'a', itemId: 'X', value: '甲' }, { provider: 'a', itemId: 'Y', value: '&f ' }] };
    assert.deepEqual(p6t.publicationBlockers(approved, ['a:X']), []);
    assert.deepEqual(p6t.publicationBlockers(approved, ['a:X', 'a:Y', 'b:X']), ['a:Y', 'b:X']);
    assert.throws(() => p6t.publicationBlockers({ entries: [] }, ['a:X']), /格式不符/);
});

const available = [sources.roots.translationTool, sources.roots.sources].every(entry => fs.existsSync(process.env[entry.env] || entry.default)) && fs.existsSync(sources.files.registry.path);
test('真實來源：建立、人工編輯、同步、匯入、重播與門檻', { skip: available ? false : '本機沒有翻譯工具或釘選來源' }, () => {
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'p6t-'));
    try {
        const pointer = path.join(work, 'active.json');
        const run = (...args) => { const out = spawnSync(process.execPath, [CLI, ...args, '--pointer', pointer], { encoding: 'utf8' }); return { ...out, data: out.stdout ? JSON.parse(out.stdout) : null }; };
        const first = path.join(work, 'first'), second = path.join(work, 'second'), docs = path.join(work, 'docs');
        const built = run('build', '--out', first);
        assert.equal(built.status, 0, built.stderr);
        assert.equal(built.data.summary.total, 3433);
        assert.equal(built.data.summary.approved, 0);
        assert.equal(run('publish', '--run', first, '--documents', docs).status, 0);
        assert.match(run('publish', '--run', first, '--documents', docs).stderr, /清單已存在/);

        const rows = JSON.parse(fs.readFileSync(path.join(first, 'review-manifest.json'), 'utf8')).rows;
        const target = rows.find(row => row.provider === 'galactifun'), kept = rows.find(row => row.provider === 'souljars' && row.itemId === 'PIG_SOUL_JAR');
        const change = (row, apply) => { const file = path.join(docs, row.document), text = fs.readFileSync(file, 'utf8'), at = text.indexOf('<!-- sf5:review ' + row.id), start = text.lastIndexOf('\n', at) + 1, end = text.indexOf('\n\n', at); fs.writeFileSync(file, text.slice(0, start) + apply(text.slice(start, end)) + text.slice(end)); };
        const mine = p6t.colorPrefix(target.traditional) + '測試譯名';
        change(target, text => text.replace('- [ ]', '- [x]').replace('  - 我的譯文：\n    ', '  - 我的譯文：\n    ' + mine.replace(/&/g, '&amp;')));
        change(kept, text => text.replace('- [ ]', '- [x]'));
        const decisions = path.join(docs, 'P6-01 命名決策.md');
        fs.writeFileSync(decisions, fs.readFileSync(decisions, 'utf8').replace(/- \[ \](.*p6t:decision soul-jar B )/, '- [x]$1'));

        const synced = run('sync', '--out', second);
        assert.equal(synced.status, 0, synced.stderr);
        assert.equal(synced.data.summary.approved, 2);
        const next = JSON.parse(fs.readFileSync(path.join(second, 'review-manifest.json'), 'utf8')).rows;
        assert.match(next.find(row => row.itemId === 'COW_SOUL_JAR').traditional, /靈魂瓶/);
        assert.equal(fs.readdirSync(path.join(second, 'previous-documents')).length, fs.readdirSync(path.join(first, 'documents')).length);

        const approvedFile = path.join(work, 'approved.json');
        const imported = run('import', '--out', approvedFile);
        assert.equal(imported.status, 0, imported.stderr);
        const entries = JSON.parse(fs.readFileSync(approvedFile, 'utf8')).entries;
        assert.deepEqual(entries.map(entry => entry.value).sort(), [mine, kept.traditional].sort());
        const replayed = run('replay', '--run', second);
        assert.equal(replayed.data.replay, 'IDENTICAL', replayed.stderr);
        const gate = run('gate', '--approved', approvedFile, '--run', second, '--provider', 'galactifun');
        assert.equal(gate.status, 1);
        assert.deepEqual([gate.data.publication, gate.data.unapproved], ['BLOCKED', 9]);
    } finally {
        fs.rmSync(work, { recursive: true, force: true });
    }
});
