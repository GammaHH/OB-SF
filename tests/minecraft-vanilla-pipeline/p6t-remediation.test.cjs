'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');

const LIB = path.resolve(__dirname, '../../BIO engine/scripts/lib');
const p6t = require(path.join(LIB, 'p6t-translation.cjs'));
const tx = require(path.join(LIB, 'p6t-transaction.cjs'));
const { toolDrift, toolPins, folderHash } = require(path.join(LIB, 'p6t-sources.cjs'));
const { decisionSets, coreNameCoverage } = require(path.join(LIB, 'p6t-evidence.cjs'));
const glossary = JSON.parse(fs.readFileSync(path.resolve(LIB, '../../translation/p6t-glossary.json'), 'utf8'));
const clone = value => JSON.parse(JSON.stringify(value));
const decision = id => glossary.decisions.find(entry => entry.id === id);

const core = new Map([['Solar Generator', '太陽能板'], ['Copper Ingot', '銅錠']]);
const item = (itemId, english, simplified = null, extra = {}) => ({ provider: 'litexpansion', itemId, english, simplified, ...extra });
const build = (items, extra = {}) => p6t.buildRows({ items, glossary, core, vanilla: {}, convert: value => value, ...extra });
const read = (row, edit) => edit.mine || edit.rough || row.traditional;
const origin = commit => () => ({ run: 'run-' + commit, commit });

function sandbox(action) {
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'p6t-tx-'));
    try { return action(work); } finally { fs.rmSync(work, { recursive: true, force: true }); }
}

test('F03 每個決策都有 Schema，且 43 組選項都通過檢查', () => {
    assert.equal(glossary.decisions.length, 43);
    assert.ok(glossary.decisions.every(entry => entry.schema?.kind));
    p6t.checkGlossary(glossary);
    const broken = clone(glossary);
    broken.decisions.find(entry => entry.id === 'network-io').options[0][1] = '匯入';
    assert.throws(() => p6t.checkGlossary(broken), /依序填 2 個詞/);
    const misused = clone(glossary);
    misused.names.networks.Exporter = '{$network-io}器';
    assert.throws(() => p6t.checkGlossary(misused), /方式與 Schema 不符/);
});

test('F03 自訂值驗證配對、分隔符、佔位符與方向', () => {
    const bad = (id, value, message) => assert.throws(() => p6t.resolveDecisions(glossary, { [id]: { option: 'custom', value } }), message, id + ' ' + value);
    bad('network-io', '單詞', /依序填 2 個詞/);
    bad('network-io', '匯入／匯出／其他', /依序填 2 個詞/);
    bad('network-io', '匯入/匯出', /依序填 2 個詞/);
    bad('network-io', '匯入／', /不可空白/);
    bad('network-io', '搬運／搬運', /不可相同/);
    bad('network-io', '匯出／匯入', /順序或方向/);
    bad('network-io', '送出／收入', /順序或方向/);
    bad('network-tier', '完美／強化', /順序或方向/);
    bad('ghost-block', '幽靈方塊', /剛好包含一個 \{x\}/);
    bad('ghost-block', '{x}{x}', /剛好包含一個/);
    bad('ghost-block', '幽靈{y}', /未定義的佔位符/);
    bad('ghost-block', '幽靈{x', /不成對/);
    bad('solar-owner', '（附屬）', /\{owner\}/);
    bad('fast', '   ', /不可空白/);
    bad('fast', '快捷／快速', /只能填一個用詞/);
    bad('fast', '&a快捷', /色碼/);
    const good = p6t.resolveDecisions(glossary, { 'network-io': { option: 'custom', value: '引入／引出' }, 'solar-owner': { option: 'B' } });
    assert.equal(good.get('network-io').value, '引入／引出');
    assert.equal(good.get('solar-owner').value, '');
    assert.equal(p6t.resolveDecisions(glossary, { 'solar-owner': { option: 'custom', value: '（{owner}）' } }).get('solar-owner').value, '（{owner}）');
});

test('F03 決策內容改變後不沿用舊選擇，並持續要求確認', () => {
    const changed = clone(glossary);
    changed.decisions.find(entry => entry.id === 'fast').options[1][1] = '高速';
    const chosen = { fast: { option: 'B' }, infinity: { option: 'B' } };
    const result = p6t.reconcileDecisions(chosen, glossary, changed);
    assert.deepEqual(Object.keys(result.chosen), ['infinity']);
    assert.deepEqual(result.reconfirm, [{ id: 'fast', option: 'B', value: '快速' }]);
    assert.equal(p6t.reconcileDecisions({}, changed, changed, result.reconfirm).reconfirm.length, 1);
    assert.equal(p6t.reconcileDecisions({ fast: { option: 'A' } }, changed, changed, result.reconfirm).reconfirm.length, 0);
    assert.throws(() => p6t.resolveDecisions(changed, p6t.stampDecisions(chosen, glossary)), /需重新確認/);
    const removed = { ...glossary, decisions: glossary.decisions.filter(entry => entry.id !== 'fast') };
    assert.throws(() => p6t.reconcileDecisions(chosen, glossary, removed), /移除了/);
    assert.match(p6t.renderDecisions(p6t.decisionReport([], changed, {}, result.reconfirm), []), /需要重新確認.*快速/);
});

test('F03 沒有 Schema 的舊自訂值原樣保留為待確認，不直接套用', () => {
    const old = clone(glossary);
    for (const entry of old.decisions) delete entry.schema;
    const text = p6t.renderDecisions(p6t.decisionReport([], old), []);
    const fill = (id, value) => text.replace(new RegExp('- \\[ \\](.*p6t:decision ' + id + ' custom -->)\\n    '), (_, rest) => '- [x]' + rest + '\n    ' + value);
    for (const [id, value] of [['ghost-block', '幽靈{x}'], ['network-io', '單詞']]) {
        const chosen = p6t.readDecisions(fill(id, value), old);
        assert.deepEqual(chosen, { [id]: { option: 'custom', value } });
        const result = p6t.reconcileDecisions(chosen, old, glossary);
        assert.deepEqual(result, { chosen: {}, reconfirm: [{ id, option: 'custom', value }] });
        assert.ok(p6t.renderDecisions(p6t.decisionReport([], glossary, {}, result.reconfirm), []).includes('自訂（' + value + '）'));
    }
    assert.throws(() => p6t.readDecisions(fill('ghost-block', '幽靈{x}').replace(/p6t:decision ghost-block /g, 'p6t:decision unknown-one '), old), /未知的命名決策/);
});

test('F01 來源或候選改變時核准轉為待確認，等價來源可繼承', () => {
    const before = build([item('P', '&fCopper Plate', '&f铜板')]);
    const approvals = p6t.approvalsFrom(before, new Map([[before[0].id, { checked: true, mine: '&f紅銅板' }]]), read, [], origin('c1'));
    const [same] = build([item('P', '&fCopper Plate', '&f铜板')], { approvals });
    assert.equal(same.approved.state, 'ELIGIBLE');
    assert.equal(same.approved.origin.commit, 'c1');
    const [source] = build([item('P', '&fCopper Plate', '&f铜片')], { approvals });
    assert.deepEqual([source.approved.state, source.approved.stateReasons], ['RECONFIRM', ['STALE_SOURCE']]);
    const [candidate] = build([item('P', '&aCopper Plate', '&f铜板')], { approvals });
    assert.deepEqual(candidate.approved.stateReasons, ['STALE_SOURCE', 'STALE_CANDIDATE', 'INVALID_VALUE']);
    assert.equal(candidate.approved.value, '&f紅銅板');
});

test('F01 待確認項目取消勾選並保留舊譯文，重新勾選才成為當期核准', () => {
    const before = build([item('P', '&fCopper Plate', '&f铜板')]);
    const ticked = new Map([[before[0].id, { checked: true, mine: '&f紅銅板' }]]);
    const approvals = p6t.approvalsFrom(before, ticked, read, [], origin('c1'));
    const after = build([item('P', '&fCopper Plate', '&f铜片')], { approvals });
    const { edits } = p6t.carryEdits(before, ticked, after);
    assert.deepEqual(edits.get(after[0].id), { checked: false, mine: '&f紅銅板' });
    const waiting = p6t.approvalsFrom(after, edits, read, [], origin('c2')).get('litexpansion:P');
    assert.equal(waiting.origin.commit, 'c1');
    assert.equal(p6t.approvalState(after[0], waiting).state, 'RECONFIRM');
    const again = p6t.approvalsFrom(after, new Map([[after[0].id, { checked: true, mine: '&f紅銅板' }]]), read, [], origin('c2'));
    assert.equal(again.get('litexpansion:P').origin.commit, 'c2');
    assert.equal(p6t.approvalState(after[0], again.get('litexpansion:P')).state, 'ELIGIBLE');
    assert.deepEqual(p6t.supersededApprovals(after, again).map(entry => entry.ended), ['REPLACED']);
});

test('F01 取消勾選會撤銷並留下歷史；消失的項目轉為 retired', () => {
    const rows = build([item('P', '&fCopper Plate')]);
    const approvals = p6t.approvalsFrom(rows, new Map([[rows[0].id, { checked: true, mine: '' }]]), read, [], origin('c1'));
    const next = build([item('P', '&fCopper Plate')], { approvals });
    const revoked = p6t.approvalsFrom(next, new Map([[next[0].id, { checked: false, mine: '' }]]), read);
    assert.equal(revoked.size, 0);
    assert.deepEqual(p6t.supersededApprovals(next, revoked).map(entry => entry.ended), ['REVOKED']);
    assert.equal(p6t.approvalsFrom([], new Map(), read, [...approvals.values()]).size, 1);
});

test('F01 人工譯文消失而項目仍勾選時會被找出', () => {
    const [row] = build([item('P', '&fCopper Plate')]);
    const lost = (before, after) => p6t.lostHumanText([row], new Map([[row.id, before]]), new Map([[row.id, after]])).length;
    assert.equal(lost({ checked: true, mine: '&f紅銅板' }, { checked: true, mine: '' }), 1);
    assert.equal(lost({ checked: true, mine: '', rough: '&f紅銅板' }, { checked: true, mine: '' }), 1);
    assert.equal(lost({ checked: true, mine: '&f紅銅板' }, { checked: true, mine: row.traditional }), 0);
    assert.equal(lost({ checked: true, mine: '&f紅銅板' }, { checked: false, mine: '' }), 0);
    assert.equal(lost({ checked: true, mine: '', rough: row.traditional }, { checked: true, mine: '' }), 0);
    assert.equal(lost({ checked: true, mine: '&f紅銅板', rough: '&f舊粗譯' }, { checked: true, mine: '', rough: '&f舊粗譯' }), 1);
    assert.equal(lost({ checked: true, mine: '&f紅銅板', rough: '&f舊粗譯' }, { checked: true, mine: '', rough: '&f新改的' }), 0);
    assert.equal(lost({ checked: true, mine: row.traditional }, { checked: true, mine: '' }), 0);
});

test('F01 發布檢查逐項拒絕無效核准', () => {
    const rows = build([item('P', '&fCopper Plate', '&f铜板'), item('Q', '&fTin Plate', '&f锡板')]);
    const live = p6t.approvalsFrom(rows, new Map(rows.map(row => [row.id, { checked: true, mine: '' }])), read, [], origin('c1'));
    const manifest = { rows, contentSha256: p6t.sha(JSON.stringify(rows)) };
    const base = { manifest, manifestSha256: 'm', documentSha256: { a: '1' }, live, run: 'run-c2', proveOrigin: entry => entry.origin?.run === 'run-c1', wanted: ['litexpansion:P', 'litexpansion:Q'],
        approved: { schema: 'OB-SF P6-T Approved Names 2', reviewRun: 'run-c2', manifestSha256: 'm', contentSha256: manifest.contentSha256, documentSha256: { a: '1' }, entries: [...live.values()], retired: [] } };
    const check = (change = () => {}) => { const input = { ...clone({ ...base, live: null }), live: new Map(live), proveOrigin: base.proveOrigin }; change(input); return p6t.evaluatePublication(input); };
    const itemCodes = result => result.blocked.flatMap(entry => entry.codes);
    assert.equal(check().publication, 'NAMES_APPROVED');
    const rejected = (change, code, where = 'item') => { const result = check(change); assert.equal(result.publication, 'BLOCKED', code); assert.ok((where === 'item' ? itemCodes(result) : result.problems).some(value => value.startsWith(code)), code + ' ' + JSON.stringify(result)); };
    rejected(input => { input.approved.entries.pop(); }, 'NOT_APPROVED');
    rejected(input => { input.approved.entries.push({ ...input.approved.entries[0] }); }, 'DUPLICATE_APPROVAL', 'all');
    rejected(input => { input.approved.entries[0].snapshot.source = 'x'; }, 'STALE_SOURCE');
    rejected(input => { input.approved.entries[0].snapshot.candidate = 'x'; }, 'STALE_CANDIDATE');
    rejected(input => { delete input.approved.entries[0].snapshot; }, 'STALE_CANDIDATE');
    rejected(input => { input.approved.entries[0].value = '&a銅板'; }, 'INVALID_VALUE');
    rejected(input => { input.approved.entries[0].value = '&f偽造'; }, 'NOT_CONFIRMED_IN_DOCUMENTS');
    rejected(input => { input.live.delete('litexpansion:P'); }, 'NOT_CONFIRMED_IN_DOCUMENTS');
    rejected(input => { input.approved.entries[0].rowId = 'x'; }, 'ROW_ID_MISMATCH');
    rejected(input => { input.approved.retired = [input.approved.entries.shift()]; }, 'RETIRED');
    rejected(input => { input.wanted.push('litexpansion:NOPE'); }, 'UNKNOWN_ITEM');
    rejected(input => { input.wanted.push('litexpansion:P'); }, 'DUPLICATE_REQUEST', 'all');
    rejected(input => { input.approved.manifestSha256 = 'old'; }, 'APPROVAL_FROM_ANOTHER_RUN', 'all');
    rejected(input => { input.approved.reviewRun = 'WRONG'; }, 'APPROVAL_FROM_ANOTHER_RUN', 'all');
    rejected(input => { delete input.approved.reviewRun; }, 'APPROVAL_FROM_ANOTHER_RUN', 'all');
    rejected(input => { input.approved.entries[0].origin.run = 'WRONG'; }, 'NOT_CONFIRMED_IN_DOCUMENTS');
    rejected(input => { input.approved.entries[0].origin.commit = 'WRONG'; }, 'NOT_CONFIRMED_IN_DOCUMENTS');
    rejected(input => { delete input.approved.entries[0].origin; }, 'NOT_CONFIRMED_IN_DOCUMENTS');
    rejected(input => { input.proveOrigin = () => false; }, 'ORIGIN_UNPROVEN');
    rejected(input => { input.documentSha256 = { a: '2' }; }, 'DOCUMENTS_CHANGED_AFTER_IMPORT', 'all');
    rejected(input => { input.manifest.rows[0].english = '&fOther'; }, 'RUN_CONTENT_CHANGED', 'all');
    rejected(input => { input.runActive = false; }, 'RUN_NOT_ACTIVE', 'all');
    rejected(input => { input.inputDrift = ['sources']; }, 'INPUT_DRIFT:sources', 'all');
    assert.throws(() => check(input => { input.wanted = []; }), /沒有要檢查/);
    assert.throws(() => check(input => { input.approved.schema = 'OB-SF P6-T Approved Names 1'; }), /重新執行 import/);
});

test('F05 保留 SF4 原文與匹配鍵，並分辨 Agent 自訂用詞', () => {
    const [row] = build([item('P', '&fCopper Plate', '&f铜板', { legacy: '&b铜片', legacySource: { key: 'OLD_P', match: 'ALIAS' } })]);
    assert.deepEqual(row.sf4, { raw: '&b铜片', converted: '铜片', normalized: '铜片', key: 'OLD_P', match: 'ALIAS' });
    assert.equal(row.chineseBasis.kind, 'ADDON_ZH_CN');
    const rows = p6t.buildRows({ items: [{ provider: 'supreme', itemId: 'SUPREME_BERSERK_BEE_I', english: 'Berserk Mutant Bee I' }], glossary, core, vanilla: { 'entity.minecraft.bee': '蜜蜂' }, convert: value => value });
    assert.equal(rows[0].chineseBasis.kind, 'NO_ZH_AGENT_TERM');
    assert.deepEqual(rows[0].chineseBasis.terms.filter(term => term.basis === null).map(term => term.value), ['狂暴突變']);
    assert.equal(rows[0].chineseBasis.terms.find(term => term.value === '蜜蜂').basis, 'vanilla');
});

test('F04 兩個決策集合依定義重算並列出差集', () => {
    const row = (itemId, ...list) => ({ provider: 'a', itemId, english: itemId, traditional: itemId, decisions: ['fast'], reasons: list.map(code => ({ code })), hits: [] });
    const rows = [row('X', 'DECISION_PENDING', 'FILLED_FROM_RULE'), row('Y', 'DECISION_PENDING', 'COLLISION'), row('Z', 'COLLISION')];
    const result = decisionSets({ manifest: { rows }, baseline: { rows }, glossary });
    assert.deepEqual([result.counts.baselineOnly, result.counts.baselineAll, result.allMinusOnly], [1, 2, ['a:Y']]);
    assert.deepEqual(result.excludedBecause, { COLLISION: 1 });
});

test('F05 每筆 P5 名稱都有使用次數，沒有沿用的都要有原因', () => {
    const row = (itemId, english, traditional, decisions = []) => ({ provider: 'a', itemId, english, traditional, decisions });
    const rows = [row('A', 'Fast Enhanced Crafting Table', '快捷進階工作臺', ['table']), row('B', 'Magnesium Boots', '鎂靴子'), row('C', 'Salt Box', '鹽盒'), row('D', 'Gold Refinery', '煉金廠'), row('E', 'Juicer Mk2', '榨汁機')];
    const names = [['Enhanced Crafting Table', '進階合成臺'], ['Magnesium', '鎂粉'], ['Salt', '鹽'], ['Refinery', '煉油廠'], ['Juicer', '果汁機'], ['Unused Thing', '沒用到'], ['', '沒有英文']].map(([english, approved], index) => ({ itemId: 'P' + index, english, approved }));
    const result = coreNameCoverage(rows, { decisions: [{ id: 'table', title: 'Enhanced Crafting Table', why: 'x' }], materials: { Magnesium: '鎂' }, termExceptions: ['Enhanced Crafting Table', 'Refinery'] }, names, { sha256: 'x' });
    assert.equal(result.entries.length, names.length);
    assert.deepEqual(result.entries.map(entry => [entry.used, entry.followed]), [[1, 0], [1, 0], [1, 1], [1, 0], [1, 0], [0, 0], [0, 0]]);
    assert.deepEqual([result.counts.distinctNames, result.counts.withoutEnglish, result.entries.at(-1).checked], [6, 1, 'NO_ENGLISH']);
    assert.deepEqual(result.missing.map(entry => entry.reason.code), ['NAMING_DECISION', 'MATERIAL_STEM', 'TERM_EXCEPTION', 'UNEXPLAINED']);
    assert.equal(result.counts.unexplained, 1);
});

test('N-10 寫入檔案都要求落盤；備份不符時保留舊清單；Node 版本改變算漂移', () => {
    sandbox(work => {
        const real = fs.fsyncSync, setup = fixture(work);
        let count = 0;
        fs.fsyncSync = descriptor => { count++; return real(descriptor); };
        try { tx.commitDocuments(setup); } finally { fs.fsyncSync = real; }
        assert.ok(count >= Object.keys(NEW).length + 2, '清單、交易紀錄與指標都要落盤：' + count);
    });
    sandbox(work => {
        const setup = fixture(work), backup = path.join(setup.run, 'previous-documents', 'P6-01 a.md');
        const result = tx.commitDocuments({ ...setup, step: name => { if (name === 'pointer') fs.writeFileSync(backup, '壞掉的備份'); } });
        assert.equal(result.conflicts.length, 1);
        assert.equal(fs.readFileSync(result.conflicts[0], 'utf8'), OLD['P6-01 a.md']);
    });
    sandbox(work => {
        for (const file of ['dictionary.cjs', 'review.cjs', 'message-paragraph.cjs', 'package-lock.json']) fs.writeFileSync(path.join(work, file), '');
        fs.writeFileSync(path.join(work, 'package.json'), '{}');
        for (const name of ['yaml', 'opencc-js']) { fs.mkdirSync(path.join(work, 'node_modules', name), { recursive: true }); fs.writeFileSync(path.join(work, 'node_modules', name, 'package.json'), '{"version":"1"}'); }
        const pins = toolPins({ roots: { translationTool: { env: 'P6T_TEST_UNSET', default: work } } });
        assert.equal(pins['runtime:node'], process.versions.node);
        assert.equal(toolDrift({ ...pins, 'runtime:node': '0' }, pins).length, 1);
    });
});

test('R5-01 沒有審查紀錄的雜湊，或執行目錄和它不符，就不切換指標', () => {
    const attempts = { 'no-reviewed-hashes': setup => { delete setup.reviewedSha256; }, 'no-manifest': setup => { delete setup.manifestSha256; }, changed: setup => fs.appendFileSync(path.join(setup.run, 'documents', 'P6-02 b.md'), 'x'), extra: setup => fs.writeFileSync(path.join(setup.run, 'documents', 'P6-09 x.md'), 'x'), missing: setup => fs.unlinkSync(path.join(setup.run, 'documents', 'P6-03 c.md')), unsafe: setup => { setup.reviewedSha256 = { 'other.md': 'x' }; } };
    for (const [label, change] of Object.entries(attempts)) sandbox(work => {
        const setup = fixture(work);
        change(setup);
        assert.throws(() => tx.commitDocuments(setup), /指標沒有切換/, label);
        assert.deepEqual(content(setup.documents), OLD, label);
        assert.equal(activeRun(setup.pointer), 'previous', label);
        assert.ok(!fs.existsSync(tx.journalFile(setup.pointer)), label);
    });
});

test('F01 沒有快照的最早期紀錄不會卡住：先停用，再勾一次就成立', () => {
    const [bare] = build([item('P', '&fCopper Plate')]), record = { provider: 'litexpansion', itemId: 'P', value: bare.traditional, english: bare.english, simplified: null };
    let rows = build([item('P', '&fCopper Plate')], { approvals: new Map([['litexpansion:P', record]]) });
    const tick = () => p6t.approvalsFrom(rows, new Map([[bare.id, { checked: true, mine: '' }]]), read, [], origin('c1'));
    assert.ok(tick().get('litexpansion:P').suspended);
    rows = build([item('P', '&fCopper Plate')], { approvals: tick() });
    assert.equal(rows[0].approved.state, 'RECONFIRM');
    const renewed = tick();
    assert.equal(renewed.get('litexpansion:P').suspended, undefined);
    assert.equal(build([item('P', '&fCopper Plate')], { approvals: renewed })[0].approved.state, 'ELIGIBLE');
});

test('F06 任何工具、套件或執行環境改變都會列為漂移', () => {
    const pins = { 'tool:dictionary.cjs': 'a', 'tool:review.cjs': 'b', 'package:yaml': '2 c', 'runtime:node': '24' };
    assert.deepEqual(toolDrift(pins, { ...pins }), []);
    for (const name of Object.keys(pins)) assert.equal(toolDrift(pins, { ...pins, [name]: 'changed' }).length, 1, name);
    assert.equal(toolDrift(pins, { ...pins, extra: 'x' }).length, 1);
    assert.equal(toolDrift(undefined, pins).length, 1);
    sandbox(work => {
        fs.mkdirSync(path.join(work, 'dist'));
        fs.writeFileSync(path.join(work, 'dist/a.js'), '1');
        const before = folderHash(work);
        fs.writeFileSync(path.join(work, 'dist/a.js'), '2');
        assert.notEqual(folderHash(work), before);
    });
});

const OLD = { 'P6-01 a.md': '人工決策', 'P6-02 b.md': '人工譯文', 'P6-04 gone.md': '只在舊版' };
const NEW = { 'P6-01 a.md': '新決策', 'P6-02 b.md': '新清單', 'P6-03 c.md': '只在新版' };
function fixture(work) {
    const pointer = path.join(work, 'active.json'), run = path.join(work, 'run'), documents = path.join(work, 'docs');
    fs.mkdirSync(documents);
    fs.writeFileSync(path.join(documents, '說明.md'), '說明');
    for (const [name, text] of Object.entries(OLD)) fs.writeFileSync(path.join(documents, name), text);
    fs.mkdirSync(path.join(run, 'documents'), { recursive: true });
    for (const [name, text] of Object.entries(NEW)) fs.writeFileSync(path.join(run, 'documents', name), text);
    fs.writeFileSync(pointer, JSON.stringify({ run: path.join(work, 'previous'), documents }));
    return { pointer, run, documents, reviewedSha256: tx.hashFolder(path.join(run, 'documents'), Object.keys(NEW)), manifestSha256: 'm', expected: tx.snapshotDocuments(documents, Object.keys(OLD), path.join(run, 'previous-documents')) };
}
const content = directory => Object.fromEntries(fs.readdirSync(directory).filter(name => name !== '說明.md').sort().map(name => [name, fs.readFileSync(path.join(directory, name), 'utf8')]));
const activeRun = pointer => path.basename(JSON.parse(fs.readFileSync(pointer, 'utf8')).run);
function assertSettled({ pointer, run, documents }, committed, label) {
    assert.deepEqual(content(documents), committed ? NEW : OLD, label);
    assert.equal(activeRun(pointer), committed ? 'run' : 'previous', label);
    assert.deepEqual(content(path.join(run, 'previous-documents')), OLD, label);
    assert.ok(!fs.existsSync(tx.journalFile(pointer)), label);
    assert.equal(fs.readFileSync(path.join(documents, '說明.md'), 'utf8'), '說明');
    assert.ok(!fs.existsSync(path.join(run, 'conflicts')), label);
}
const steps = sandbox(work => { const names = []; tx.commitDocuments({ ...fixture(work), step: name => names.push(name) }); return names; });
const afterCommit = name => name === 'pointer' || name.startsWith('finish:');

test('F02 正常提交，且涵蓋每一種交易階段', () => {
    assert.deepEqual([...new Set(steps.map(name => name.split(':')[0]))], ['journal', 'stage', 'retire', 'install', 'pointer', 'finish']);
    sandbox(work => { const setup = fixture(work); assert.equal(tx.commitDocuments(setup).state, 'COMMITTED'); assertSettled(setup, true, 'normal'); });
});

test('F02 每個階段拋出錯誤都不遺失人工成果', () => {
    for (const fault of steps.filter(name => !name.startsWith('finish:'))) sandbox(work => {
        const setup = fixture(work), run = () => tx.commitDocuments({ ...setup, step: name => { if (name === fault) throw new Error('注入故障'); } });
        if (afterCommit(fault)) assert.equal(run().state, 'COMMITTED');
        else assert.throws(run, /注入故障。已還原/, fault);
        assertSettled(setup, afterCommit(fault), fault);
    });
});

const crash = (code, input) => spawnSync(process.execPath, ['-e', 'const tx=require(process.argv[1]),input=JSON.parse(process.argv[2]);' + code, path.join(LIB, 'p6t-transaction.cjs'), JSON.stringify(input)], { encoding: 'utf8' });
const COMMIT = 'tx.commitDocuments({...input,step:name=>{if(name===input.fault)process.kill(process.pid,"SIGKILL")}})';

test('F02 每個階段行程被終止後都能恢復，重複恢復也安全', () => {
    for (const fault of steps) sandbox(work => {
        const setup = fixture(work), result = crash(COMMIT, { ...setup, fault });
        assert.notEqual(result.status, 0, fault);
        assert.ok(fs.existsSync(tx.journalFile(setup.pointer)), fault + result.stderr);
        assert.throws(() => tx.commitDocuments(setup), /recover/);
        assert.equal(tx.recover(setup.pointer).state, afterCommit(fault) ? 'COMMITTED' : 'ROLLED_BACK', fault);
        assertSettled(setup, afterCommit(fault), fault);
        assert.equal(tx.recover(setup.pointer), null);
    });
});

test('F02 恢復途中再次中斷仍可完成', () => {
    const lastInstall = steps.filter(name => name.startsWith('install:')).at(-1);
    for (const name of Object.keys({ ...OLD, ...NEW })) sandbox(work => {
        const setup = fixture(work);
        crash(COMMIT, { ...setup, fault: lastInstall });
        const again = crash('tx.recover(input.pointer,name=>{if(name===input.fault)process.kill(process.pid,"SIGKILL")})', { ...setup, fault: 'rollback:' + name });
        assert.notEqual(again.status, 0, name);
        assert.equal(tx.recover(setup.pointer).state, 'ROLLED_BACK');
        assertSettled(setup, false, name);
    });
});

test('F02 並行編輯會中止提交，而且兩邊內容都留著', () => {
    const lastRetire = steps.filter(name => name.startsWith('retire:')).at(-1), firstInstall = steps.find(name => name.startsWith('install:'));
    sandbox(work => {
        const setup = fixture(work), file = path.join(setup.documents, 'P6-02 b.md');
        assert.throws(() => tx.commitDocuments({ ...setup, step: name => { if (name === 'journal') fs.writeFileSync(file, '同步中新增的譯文'); } }), /清單被修改/);
        assert.deepEqual(content(setup.documents), { ...OLD, 'P6-02 b.md': '同步中新增的譯文' });
        assert.equal(activeRun(setup.pointer), 'previous');
    });
    sandbox(work => {
        const setup = fixture(work), file = path.join(setup.documents, 'P6-02 b.md');
        assert.throws(() => tx.commitDocuments({ ...setup, step: name => { if (name === lastRetire) fs.writeFileSync(file, '編輯器重新建立'); } }), /已還原.*其他版本保留在/);
        assert.deepEqual(content(setup.documents), OLD);
        assert.deepEqual(Object.values(content(path.join(setup.run, 'conflicts'))), ['編輯器重新建立']);
    });
    sandbox(work => {
        const setup = fixture(work);
        assert.throws(() => tx.commitDocuments({ ...setup, step: name => { if (name === firstInstall) { const hidden = fs.readdirSync(setup.documents).find(value => value.startsWith('.p6t-old-') && value.endsWith('b.md')); fs.writeFileSync(path.join(setup.documents, hidden), '舊檔控制代碼寫入'); } } }), /清單被修改/);
        assert.equal(content(setup.documents)['P6-02 b.md'], '舊檔控制代碼寫入');
    });
});

test('F02 提交前核對完整的新清單：改名、刪除、改寫或多出檔案都會回滾', () => {
    for (const first of [true, false]) for (const target of Object.keys(NEW)) for (const kind of ['rename', 'delete', 'edit', 'extra']) sandbox(work => {
        const setup = fixture(work), label = [first, target, kind].join(' ');
        if (first) { for (const name of Object.keys(OLD)) fs.unlinkSync(path.join(setup.documents, name)); setup.expected = {}; fs.unlinkSync(setup.pointer); }
        const live = path.join(setup.documents, target), aside = path.join(setup.documents, kind === 'extra' ? 'P6-09 extra.md' : 'aside.md');
        const last = steps.filter(name => name.startsWith('install:')).at(-1);
        assert.throws(() => tx.commitDocuments({ ...setup, step: name => {
            if (name !== last) return;
            if (kind === 'rename') fs.renameSync(live, aside);
            if (kind === 'delete') fs.unlinkSync(live);
            if (kind === 'edit') fs.writeFileSync(live, '安裝後的修改');
            if (kind === 'extra') fs.writeFileSync(aside, '多出的檔案');
        } }), /新清單.*已還原/, label);
        const after = content(setup.documents), kept = after[path.basename(aside)];
        delete after[path.basename(aside)];
        assert.deepEqual(after, first ? {} : OLD, label);
        if (kind === 'rename') assert.equal(kept, NEW[target], label);
        if (kind === 'extra') assert.equal(kept, '多出的檔案', label);
        if (kind === 'edit') assert.deepEqual(Object.values(content(path.join(setup.run, 'conflicts'))), ['安裝後的修改'], label);
        assert.equal(fs.existsSync(setup.pointer) ? activeRun(setup.pointer) : null, first ? null : 'previous', label);
        assert.ok(!fs.existsSync(tx.journalFile(setup.pointer)), label);
    });
});

const HUMAN = { row: { checked: true, mine: '&f手填' } }, CLEARED = { row: { checked: false, mine: '' } };
function importFixture(work, before, after) {
    const baseline = path.join(work, 'last.json');
    if (before) tx.commitImport({ baseline, out: path.join(work, 'first.json'), data: '1', edits: before });
    return { baseline, out: path.join(work, 'second.json'), data: '2', edits: after };
}
const importSteps = sandbox(work => { const names = []; tx.commitImport({ ...importFixture(work, null, HUMAN), step: name => names.push(name) }); return names; });

test('F01 匯入成功才更新基線；任何階段出錯都保留前次基線且不留輸出', () => {
    assert.deepEqual(importSteps, ['pending', 'output', 'baseline']);
    for (const [before, after] of [[HUMAN, CLEARED], [null, HUMAN], [CLEARED, HUMAN]]) {
        const old = before ? [before] : [];
        sandbox(work => { const setup = importFixture(work, before, after); tx.commitImport(setup); assert.deepEqual(tx.importProtection(setup.baseline), [after]); assert.equal(fs.readFileSync(setup.out, 'utf8'), '2'); });
        for (const fault of ['pending', 'output']) sandbox(work => {
            const setup = importFixture(work, before, after);
            assert.throws(() => tx.commitImport({ ...setup, step: name => { if (name === fault) throw new Error('注入故障'); } }), /注入故障/);
            assert.ok(!fs.existsSync(setup.out), fault);
            assert.deepEqual(tx.importProtection(setup.baseline), old, fault);
            assert.deepEqual(fs.readdirSync(work).sort(), before ? ['first.json', 'last.json'] : [], fault);
        });
        sandbox(work => {
            const setup = importFixture(work, before, after);
            fs.writeFileSync(setup.out, '既有檔案');
            assert.throws(() => tx.commitImport(setup), /已存在/);
            assert.equal(fs.readFileSync(setup.out, 'utf8'), '既有檔案');
            assert.deepEqual(tx.importProtection(setup.baseline), old);
        });
    }
});

test('F01 匯入途中行程被終止：有輸出就完成，無法證明時兩份基線都保護', () => {
    const crashImport = setup => assert.notEqual(crash('tx.commitImport({...input,step:name=>{if(name===input.fault)process.kill(process.pid,"SIGKILL")}})', setup).status, 0);
    for (const [before, after] of [[HUMAN, CLEARED], [CLEARED, HUMAN]]) {
        for (const fault of importSteps) sandbox(work => {
            const setup = importFixture(work, before, after);
            crashImport({ ...setup, fault });
            assert.equal(fs.existsSync(setup.out), fault !== 'pending', fault);
            const expected = fault === 'pending' ? [before, after] : [after];
            assert.deepEqual(tx.importProtection(setup.baseline), expected, fault);
            assert.deepEqual(tx.importProtection(setup.baseline), expected, fault + ' again');
        });
        sandbox(work => {
            const setup = importFixture(work, before, after), next = { ...setup, out: path.join(work, 'third.json'), edits: { other: HUMAN.row } };
            crashImport({ ...setup, fault: 'output' });
            fs.renameSync(setup.out, path.join(work, 'moved.json'));
            assert.deepEqual(tx.importProtection(setup.baseline), [before, after]);
            assert.throws(() => tx.commitImport({ ...next, step: () => { throw new Error('注入故障'); } }), /注入故障/);
            assert.deepEqual(tx.importProtection(setup.baseline), [before, after]);
            crashImport({ ...next, fault: 'pending' });
            assert.deepEqual(tx.importProtection(setup.baseline), [before, next.edits, after]);
            tx.commitImport({ ...next, out: path.join(work, 'fourth.json') });
            assert.deepEqual(tx.importProtection(setup.baseline), [next.edits]);
        });
    }
});

test('F02 讀取快照不可變；清單已存在或作業重疊時停止', () => {
    sandbox(work => {
        const setup = fixture(work), before = content(path.join(setup.run, 'previous-documents'));
        fs.writeFileSync(path.join(setup.documents, 'P6-01 a.md'), '之後的修改');
        assert.deepEqual(content(path.join(setup.run, 'previous-documents')), before);
        assert.throws(() => tx.snapshotDocuments(setup.documents, Object.keys(OLD), path.join(setup.run, 'previous-documents')), /EEXIST/);
        assert.throws(() => tx.commitDocuments({ ...setup, expected: {} }), /清單已存在/);
        tx.withLock(setup.pointer, () => assert.throws(() => tx.withLock(setup.pointer, () => {}), /正在執行/));
        fs.writeFileSync(setup.pointer + '.lock', JSON.stringify({ pid: spawnSync(process.execPath, ['-e', '']).pid, token: 'dead' }));
        assert.equal(tx.withLock(setup.pointer, () => 'ok'), 'ok');
        assert.ok(!fs.existsSync(setup.pointer + '.lock'));
    });
});

test('R5-04 沒記錄的欄位只在附屬 commit、JAR 與已記錄的來源都相同時補上', () => {
    const legacyRow = { provider: 'litexpansion', itemId: 'X', english: 'X', simplified: '甲', traditional: '甲' }, row = { ...legacyRow, sourceTraditional: '甲' };
    const pin = { commit: 'c1', jarSha256: 'j1' }, record = { origin: { run: 'r', ...pin }, snapshot: p6t.rowSnapshot(legacyRow) };
    const filled = p6t.fillUnrecordedFieldsFromSameRelease(record, row, pin);
    assert.deepEqual(filled.snapshot, { ...p6t.rowSnapshot(row), basis: record.snapshot });
    const unchanged = (value, current) => assert.equal(p6t.fillUnrecordedFieldsFromSameRelease(value, row, current), value);
    unchanged(record, { ...pin, commit: 'c2' });
    unchanged(record, { ...pin, jarSha256: 'j2' });
    unchanged(record, undefined);
    unchanged({ ...record, snapshot: { ...record.snapshot, source: 'another-source' } }, pin);
});

test('R5-06 含佔位符或可以不加字的決策也拒絕不可見字元', () => {
    for (const [id, option, value] of [['ghost-block', 'custom', '幽靈\u200b{x}'], ['tinker-trait', 'B', '\u200b'], ['solar-owner', 'custom', '{owner}\u3000']]) assert.throws(() => p6t.checkDecisionValue(decision(id), value, option), /不可見字元或特殊空白/, id);
    p6t.checkDecisionValue(decision('ghost-block'), '幽靈{x}');
});

test('N-10 勾選與有效核准不同時停止，並指出是哪一項', () => {
    const { assertTicksMatchApprovals } = require(path.resolve(LIB, '../p6t-translation.cjs'));
    const row = state => ({ id: 'i', provider: 'networks', itemId: 'X', ...(state ? { approved: { state } } : {}) }), edits = checked => new Map([['i', { checked }]]);
    assertTicksMatchApprovals([row('ELIGIBLE')], edits(true));
    assertTicksMatchApprovals([row('RECONFIRM')], edits(false));
    assertTicksMatchApprovals([row()], new Map());
    for (const [state, checked] of [['ELIGIBLE', false], ['RECONFIRM', true], [undefined, true]]) assert.throws(() => assertTicksMatchApprovals([row(state)], edits(checked)), /勾選與人工核准紀錄不一致.*networks:X/);
});
