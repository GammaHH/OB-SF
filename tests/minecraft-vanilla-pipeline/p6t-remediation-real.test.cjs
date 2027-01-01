'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { test } = require('node:test');

const ROOT = path.resolve(__dirname, '../..');
const CLI = path.join(ROOT, 'BIO engine/scripts/p6t-translation.cjs');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const sources = read(path.join(ROOT, 'BIO engine/translation/p6t-sources.json'));
const glossary = read(path.join(ROOT, 'BIO engine/translation/p6t-glossary.json'));
const { plain, sha } = require('../../BIO engine/scripts/lib/p6t-translation.cjs');
const { onlyPending } = require('../../BIO engine/scripts/lib/p6t-evidence.cjs');
const root = entry => path.resolve(process.env[entry.env] || entry.default);
const BASELINE = path.join(root(sources.roots.translationTool), 'runs/p6t-20261225053723252');
const skip = [root(sources.roots.sources), sources.files.registry.path, BASELINE].every(file => fs.existsSync(file)) ? false : '本機沒有翻譯工具、釘選來源或 R1 基準';
const DECISIONS = 'P6-01 命名決策.md';

const F04_APPROVED_BY_HH_FOR_THESE_INPUTS = {
    inputs: { sources: '3917704e5ea25ce1e14e3b4a00aed22eb8ad6d828348792507cb1034ed645ccd', glossary: 'f1c1f0d4c6ebbe94b19bb1575e46c07b2e346a08ee4868fc1416104035908e45', dictionary: 'c765d663009785f79c16f5ba8b04f5a4664933c1003a380bf2cc07a070c06a96', registry: '80f08a63402a15a3851f4ce805962a1e8c8d3de850b4c23576ab36e4da6a9867' },
    decisions: { onlyPending: 1576, withOtherReasons: 252 }
};
const AFFECTED = F04_APPROVED_BY_HH_FOR_THESE_INPUTS.decisions.onlyPending + F04_APPROVED_BY_HH_FOR_THESE_INPUTS.decisions.withOtherReasons;
function assertAcceptedInputs(run) {
    const hash = name => sha(fs.readFileSync(path.join(run, 'inputs', name)));
    assert.deepEqual({ sources: hash('sources.json'), glossary: hash('glossary.json'), dictionary: hash('dictionary.md'), registry: sources.files.registry.sha256 }, F04_APPROVED_BY_HH_FOR_THESE_INPUTS.inputs, '釘選輸入已改變：請重新計算 F04 數量並由 HH 重新核定');
}

async function sandbox(action) {
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'p6t-real-')), documents = path.join(work, 'docs'), pointer = path.join(work, 'active.json');
    const run = (...args) => new Promise(resolve => {
        const child = spawn(process.execPath, [CLI, ...args, '--pointer', pointer]);
        let stdout = '', stderr = '';
        child.stdout.on('data', data => { stdout += data; });
        child.stderr.on('data', data => { stderr += data; });
        child.on('close', status => resolve({ status, stderr, data: stdout ? JSON.parse(stdout) : null }));
    });
    const edit = (name, change) => { const file = path.join(documents, name); fs.writeFileSync(file, change(fs.readFileSync(file, 'utf8'))); };
    const lists = () => fs.readdirSync(documents).filter(name => /^P6-0[2-4]/.test(name));
    try { return await action({ work, documents, pointer, run, edit, lists }); } finally { fs.rmSync(work, { recursive: true, force: true }); }
}
function fromBaseline({ documents, pointer }) {
    fs.cpSync(path.join(BASELINE, 'documents'), documents, { recursive: true });
    fs.writeFileSync(pointer, JSON.stringify({ run: BASELINE, documents }));
}
const ok = result => { assert.equal(result.status, 0, result.stderr); return result.data; };

test('R2 由 R1 清單升級：3433 項全部核准、往返、檢查，再改決策', { skip, concurrency: false }, async () => sandbox(async context => {
    const { work, run, edit, lists, documents } = context, at = name => path.join(work, name);
    fromBaseline(context);
    const upgraded = ok(await run('sync', '--out', at('one')));
    assert.deepEqual([upgraded.summary.total, upgraded.summary.REVIEW, upgraded.summary.REVISE, upgraded.summary.PASS, upgraded.summary.approved], [3433, 2007, 813, 613, 0]);
    assertAcceptedInputs(at('one'));
    const waiting = read(at('one/review-manifest.json')).rows.filter(row => row.reasons.some(reason => reason.code === 'DECISION_PENDING'));
    assert.equal(waiting.length, AFFECTED);
    assert.equal(onlyPending(waiting).length, F04_APPROVED_BY_HH_FOR_THESE_INPUTS.decisions.onlyPending);
    const rows = read(at('one/review-manifest.json')).rows, before = new Map(read(path.join(BASELINE, 'review-manifest.json')).rows.map(row => [row.id, row]));
    assert.deepEqual(rows.filter(row => before.get(row.id)?.traditional !== row.traditional || before.get(row.id)?.grade !== row.grade), []);
    const registry = read(sources.files.registry.path).items.filter(item => item.addon !== 'Slimefun').map(item => item.addon.toLowerCase() + ':' + item.id).sort();
    assert.deepEqual(rows.map(row => row.provider + ':' + row.itemId).sort(), registry);

    for (const name of lists()) edit(name, text => text.replace(/^- \[ \]/gm, '- [x]'));
    const all = ok(await run('sync', '--out', at('two')));
    assert.deepEqual([all.summary.approved, all.summary.eligible], [3433, 3433]);
    const approved = at('approved.json'), wanted = at('wanted.json');
    assert.equal(ok(await run('import', '--out', approved)).eligible, 3433);
    fs.writeFileSync(wanted, JSON.stringify(registry));
    assert.equal(ok(await run('gate', '--approved', approved, '--items', wanted)).publication, 'NAMES_APPROVED');
    const wrongRun = await run('gate', '--approved', approved, '--items', wanted, '--run', at('one'));
    assert.deepEqual([wrongRun.status, wrongRun.data.problems], [1, ['RUN_NOT_ACTIVE']]);
    const drifted = at('sources.json');
    fs.writeFileSync(drifted, JSON.stringify({ ...sources, dictionary: sources.dictionary, addons: sources.addons.map((addon, index) => (index ? addon : { ...addon, version: '9.9' })) }));
    assert.deepEqual((await run('gate', '--approved', approved, '--items', wanted, '--sources', drifted)).data.problems, ['INPUT_DRIFT:sources']);

    edit(DECISIONS, text => glossary.decisions.reduce((value, entry) => value.replace(new RegExp('- \\[ \\](.*p6t:decision ' + entry.id + ' B )'), '- [x]$1'), text));
    const stale = await run('gate', '--approved', approved, '--items', wanted);
    assert.deepEqual([stale.status, stale.data.problems], [1, ['DOCUMENTS_CHANGED_AFTER_IMPORT']]);
    const changed = ok(await run('sync', '--out', at('three')));
    assert.deepEqual([changed.summary.approved, changed.summary.eligible], [3433, 3433 - AFFECTED]);
    assert.ok(changed.decisions.every(entry => entry.chosen === 'B'));
    const ticks = lists().reduce((sum, name) => sum + (fs.readFileSync(path.join(documents, name), 'utf8').match(/^- \[x\]/gm) || []).length, 0);
    assert.equal(ticks, 3433 - AFFECTED);
    const old = await run('gate', '--approved', approved, '--items', wanted);
    assert.ok(old.data.problems.includes('APPROVAL_FROM_ANOTHER_RUN'));
    assert.equal(ok(await run('replay', '--run', at('three'))).replay, 'IDENTICAL');
}));

test('R5 遷移前已全部勾選的 R1 清單：3433 項都保留，FastMachines 逐項核對，而且通過發布檢查', { skip }, async () => sandbox(async context => {
    const { work, run, edit, lists, documents } = context, at = name => path.join(work, name);
    fromBaseline(context);
    for (const name of lists()) edit(name, text => text.replace(/^- \[ \]/gm, '- [x]'));
    const moved = ok(await run('sync', '--out', at('one'))), rows = read(at('one/review-manifest.json')).rows;
    assert.deepEqual([moved.summary.approved, moved.summary.eligible], [3433, 3433]);
    const fast = rows.filter(row => row.provider === 'fastmachines');
    assert.deepEqual([fast.length, fast.filter(row => row.sourceTraditional).length], [21, 18]);
    for (const row of fast) assert.match(fs.readFileSync(path.join(documents, row.document), 'utf8'), new RegExp('^- \\[x\\].*' + row.id, 'm'), row.itemId);
    fs.writeFileSync(at('wanted.json'), JSON.stringify(rows.map(row => row.provider + ':' + row.itemId)));
    ok(await run('import', '--out', at('approved.json')));
    assert.equal(ok(await run('gate', '--approved', at('approved.json'), '--items', at('wanted.json'))).publication, 'NAMES_APPROVED');
}));

test('R2 43 組決策全部展開後仍是零核准；人工譯文消失會停止', { skip }, async () => sandbox(async context => {
    const { work, run, edit, documents } = context, at = name => path.join(work, name);
    fromBaseline(context);
    edit(DECISIONS, text => glossary.decisions.reduce((value, entry) => value.replace(new RegExp('- \\[ \\](.*p6t:decision ' + entry.id + ' B )'), '- [x]$1'), text));
    const kept = ok(await run('sync', '--out', at('one')));
    assert.equal(kept.summary.approved, 0);
    assert.ok(kept.decisions.every(entry => entry.reconfirm && !entry.chosen), 'R1 的決策沒有 Schema 版本，必須重新確認');
    edit(DECISIONS, text => glossary.decisions.reduce((value, entry) => value.replace(new RegExp('- \\[ \\](.*p6t:decision ' + entry.id + ' B )'), '- [x]$1'), text));
    const result = ok(await run('sync', '--out', at('two')));
    assert.deepEqual([result.summary.approved, result.summary.eligible], [0, 0]);
    const rows = read(at('two/review-manifest.json')).rows, before = new Map(read(path.join(BASELINE, 'review-manifest.json')).rows.map(row => [row.id, row.traditional]));
    assert.equal(rows.filter(row => row.traditional !== before.get(row.id)).length, AFFECTED);
    assertAcceptedInputs(at('two'));
    assert.ok(rows.every(row => !row.reasons.some(reason => reason.code === 'DECISION_PENDING')));

    const target = rows.find(row => row.grade === 'PASS'), marker = '<!-- sf5:review ' + target.id + ' -->\n  - 我的譯文：\n    ';
    const mine = target.traditional.replace(plain(target.traditional), '人工譯名').replace(/&/g, '&amp;');
    edit(target.document, text => text.replace(new RegExp('- \\[ \\](.*' + target.id + ')'), '- [x]$1').replace(marker, marker + mine));
    const saved = ok(await run('sync', '--out', at('three')));
    assert.equal(saved.summary.eligible, 1);
    const files = fs.readdirSync(documents), row = read(at('three/review-manifest.json')).rows.find(value => value.id === target.id);
    edit(row.document, text => text.replace(marker + mine, marker));
    const refused = await run('sync', '--out', at('four'));
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /先前寫的譯文不見了/);
    fs.writeFileSync(at('three/last-import-edits.json.pending'), JSON.stringify({ out: at('never.json'), sha256: '', edits: { [target.id]: { checked: false, mine: '' } }, unresolved: [] }));
    const interrupted = await run('import', '--out', at('four.json'));
    assert.equal(interrupted.status, 1, '首次匯入中斷不可蓋掉同步時的保護');
    assert.match(interrupted.stderr, /先前寫的譯文不見了/);
    assert.ok(!fs.existsSync(at('four')) && !fs.existsSync(at('four.json')));
    assert.deepEqual(fs.readdirSync(documents), files);
}));

test('R3 匯入後清空人工譯文、偽造來源與舊自訂決策', { skip }, async () => sandbox(async context => {
    const { work, run, edit } = context, at = name => path.join(work, name);
    fromBaseline(context);
    edit(DECISIONS, text => text.replace(/- \[ \](.*p6t:decision ghost-block custom -->)(\r?\n) {4}/, '- [x]$1$2    幽靈{x}'));
    const synced = ok(await run('sync', '--out', at('one')));
    assert.deepEqual(read(at('one/inputs/decisions.json')), { chosen: {}, reconfirm: [{ id: 'ghost-block', option: 'custom', value: '幽靈{x}' }] });
    assert.equal(synced.summary.approved, 0);

    const row = read(at('one/review-manifest.json')).rows.find(value => value.provider === 'chestterminal' && value.itemId === 'MILKY_QUARTZ'), key = 'chestterminal:MILKY_QUARTZ';
    const marker = '<!-- sf5:review ' + row.id + ' -->\n  - 我的譯文：\n    ', mine = '&amp;f手填測試', items = at('items.json');
    const tick = (from, to) => edit(row.document, text => text.replace(new RegExp('- \\[' + from + '\\](.*' + row.id + ')'), '- [' + to + ']$1'));
    fs.writeFileSync(items, JSON.stringify([key]));
    tick(' ', 'x');
    edit(row.document, text => text.replace(marker, marker + mine));
    ok(await run('import', '--out', at('one.json')));
    const gate = name => run('gate', '--approved', at(name), '--items', items), first = read(at('one.json'));
    assert.equal(first.entries[0].value, '&f手填測試');
    assert.equal(ok(await gate('one.json')).publication, 'NAMES_APPROVED');
    fs.writeFileSync(at('wrong.json'), JSON.stringify({ ...first, reviewRun: 'WRONG', entries: [{ ...first.entries[0], origin: { ...first.entries[0].origin, run: 'WRONG' } }] }));
    const wrong = await gate('wrong.json');
    assert.deepEqual([wrong.status, wrong.data.problems, wrong.data.blocked[0].codes], [1, ['APPROVAL_FROM_ANOTHER_RUN'], ['NOT_CONFIRMED_IN_DOCUMENTS']]);

    edit(row.document, text => text.replace(marker + mine, marker));
    for (const args of [['import', '--out', at('two.json')], ['sync', '--out', at('two')], ['gate', '--approved', at('one.json'), '--items', items]]) {
        const refused = await run(...args);
        assert.equal(refused.status, 1, args[0]);
        assert.match(refused.stderr, /先前寫的譯文不見了/, args[0]);
    }
    assert.ok(!fs.existsSync(at('two.json')) && !fs.existsSync(at('two')));
    tick('x', ' ');
    const preload = at('fail.cjs');
    fs.writeFileSync(preload, "const fs=require('node:fs');for(const name of ['writeFileSync','linkSync']){const real=fs[name];let last='';const open=fs.openSync;if(name==='writeFileSync')fs.openSync=(file,...rest)=>{last=String(file);return open(file,...rest)};fs[name]=(a,b,...rest)=>{if((name==='linkSync'?String(b):last).split(/[\\\\/]/).pop().startsWith('discard.json'))throw new Error('simulated ENOSPC');return real(a,b,...rest)}}");
    process.env.NODE_OPTIONS = '--require ' + preload.replace(/\\/g, '/');
    const attempt = run('import', '--out', at('discard.json'));
    delete process.env.NODE_OPTIONS;
    const failed = await attempt;
    assert.equal(failed.status, 1);
    assert.match(failed.stderr, /simulated ENOSPC/);
    assert.deepEqual(fs.readdirSync(work).filter(name => name.includes('discard')), []);
    tick(' ', 'x');
    const still = await run('import', '--out', at('after.json'));
    assert.equal(still.status, 1, '失敗的匯入不可解除保護');
    assert.match(still.stderr, /先前寫的譯文不見了/);
    tick('x', ' ');
    assert.equal(ok(await run('import', '--out', at('three.json'))).approved, 0);
    tick(' ', 'x');
    ok(await run('import', '--out', at('four.json')));
    assert.equal(read(at('four.json')).entries[0].value, row.traditional);

    ok(await run('sync', '--out', at('next')));
    ok(await run('import', '--out', at('five.json')));
    assert.equal(read(at('five.json')).entries[0].origin.run, at('one'));
    assert.equal(ok(await gate('five.json')).publication, 'NAMES_APPROVED');
    fs.renameSync(at('one'), at('moved'));
    assert.deepEqual((await gate('five.json')).data.blocked[0].codes, ['ORIGIN_UNPROVEN']);
}));

test('R2 工具漂移會阻擋重播；R1 執行目錄沒有釘選工具', { skip }, async () => sandbox(async ({ work, run }) => {
    const tool = path.join(work, 'tool'), real = root(sources.roots.translationTool), built = path.join(work, 'run');
    const unpinned = await run('replay', '--run', BASELINE);
    assert.deepEqual([unpinned.status, unpinned.data.replay], [2, 'BLOCKED_TOOL_DRIFT']);
    ok(await run('build', '--out', built));
    assert.equal(ok(await run('replay', '--run', built)).replay, 'IDENTICAL');
    fs.mkdirSync(tool);
    for (const name of ['dictionary.cjs', 'review.cjs', 'message-paragraph.cjs', 'package.json', 'package-lock.json', 'node_modules']) fs.cpSync(path.join(real, name), path.join(tool, name), { recursive: true });
    const inputs = path.join(built, 'inputs/sources.json'), redirected = read(inputs);
    redirected.roots.translationTool = { env: 'P6T_TEST_UNSET', default: tool };
    fs.writeFileSync(inputs, JSON.stringify(redirected));
    assert.equal(ok(await run('replay', '--run', built)).replay, 'IDENTICAL');
    for (const file of ['dictionary.cjs', 'review.cjs', 'message-paragraph.cjs', 'node_modules/yaml/dist/index.js', 'node_modules/opencc-js/dist/umd/full.js']) {
        const target = path.join(tool, file), original = fs.readFileSync(target);
        fs.appendFileSync(target, '\n');
        const result = await run('replay', '--run', built);
        assert.deepEqual([result.status, result.data.replay, result.data.drift.length], [2, 'BLOCKED_TOOL_DRIFT', 1], file);
        fs.writeFileSync(target, original);
    }
}));
