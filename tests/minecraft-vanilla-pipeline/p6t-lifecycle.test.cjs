'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test, after } = require('node:test');
const { ROOT, DECISIONS, sha, read, save, world, desk, startFromReview1Format, hashRunFiles, inject, active, allItems, bare, cleanup } = require('./p6t-fixture.cjs');
const { countOperations, stateAfterFault } = require('./p6t-faults.cjs');
const { runMarkOf } = require('../../BIO engine/scripts/lib/p6t-translation.cjs');

after(cleanup);

test('R5-01 publish 只接受內容完整的執行目錄，而且不會取代進行中的清單', () => {
    const d = desk(), files = () => (fs.existsSync(d.documents) ? fs.readdirSync(d.documents) : []);
    d.ok(['build', '--out', d.at('good')]);
    const refuse = (name, reason, change) => {
        const run = d.at('bad-' + name);
        fs.cpSync(d.at('good'), run, { recursive: true });
        change(run);
        const out = d.cli(['publish', '--run', run, '--documents', d.documents]);
        assert.equal(out.status, 1, name + ' 應該拒絕：' + out.stdout);
        assert.ok(!fs.existsSync(d.pointer) && !fs.existsSync(d.pointer + '.journal'), name);
        assert.deepEqual(files(), [], name);
        assert.match(out.stderr, reason, name);
    };
    const list = run => path.join(run, 'documents', fs.readdirSync(path.join(run, 'documents')).at(-1));
    const rewrite = change => run => { const file = path.join(run, 'review-manifest.json'), manifest = read(file); change(manifest, run); save(file, manifest); };
    const rehash = (manifest, run) => { for (const name of Object.keys(manifest.documentSha256)) manifest.documentSha256[name] = sha(fs.readFileSync(path.join(run, 'documents', name))); manifest.fileSha256 = hashRunFiles(run); };
    const rehashed = change => run => { change(run); rewrite(rehash)(run); };
    refuse('arbitrary', /缺少 review-manifest/, run => { fs.rmSync(run, { recursive: true }); save(path.join(run, 'documents/P6-02 x.md'), '亂碼'); });
    refuse('edited-list', /清單檔與雜湊不符/, run => fs.appendFileSync(list(run), '\n'));
    refuse('missing-list', /缺少或多出/, run => fs.rmSync(list(run)));
    refuse('extra-list', /缺少或多出/, run => save(path.join(run, 'documents/P6-09 x.md'), 'x'));
    refuse('unlisted-missing-list', /缺少或多出/, rewrite((manifest, run) => { const file = list(run); fs.rmSync(file); delete manifest.documentSha256[path.basename(file)]; }));
    refuse('kind', /格式不符/, rewrite(manifest => { manifest.kind = 'other'; }));
    refuse('rows', /審查內容與雜湊不符/, rewrite(manifest => { manifest.rows[0].traditional = '&f偽造'; }));
    refuse('ticked-and-rehashed', /重新計算的結果/, run => { fs.writeFileSync(list(run), fs.readFileSync(list(run), 'utf8').replace(/^- \[ \]/gm, '- [x]')); rewrite(rehash)(run); });
    refuse('rows-and-rehashed', /重新計算的結果/, rewrite(manifest => { manifest.rows[0].simplified = '&f偽造'; manifest.contentSha256 = sha(JSON.stringify(manifest.rows)); }));
    refuse('other-sources', /不是用目前的來源/, rehashed(run => { const file = path.join(run, 'inputs/sources.json'); save(file, { ...read(file), missingLegacy: ['x'] }); }));
    const otherRelease = run => { const file = path.join(run, 'inventory.json'), inventory = read(file); inventory[0].commit = '0'.repeat(40); save(file, inventory); };
    refuse('no-inventory', /inventory\.json/, run => fs.rmSync(path.join(run, 'inventory.json')));
    refuse('other-release', /inventory\.json/, otherRelease);
    refuse('other-release-and-rehashed', /重新計算的結果/, rehashed(otherRelease));
    refuse('left-over-import', /last-import-edits\.json/, run => save(path.join(run, 'last-import-edits.json'), {}));
    refuse('left-over-pending', /last-import-edits\.json\.pending/, run => save(path.join(run, 'last-import-edits.json.pending'), {}));
    refuse('edited-input', /inputs\/bio\.json/, run => save(path.join(run, 'inputs/bio.json'), { x: 1 }));
    const without = name => rehashed(run => fs.rmSync(path.join(run, name))), extra = (name, value) => rehashed(run => save(path.join(run, name), value));
    for (const name of ['inputs/bio.json', 'collisions.json', 'inventory.json']) refuse('unregistered-' + path.basename(name), new RegExp('重新計算的結果.*' + path.basename(name)), without(name));
    refuse('registered-pending', /重新計算的結果.*\.pending/, extra('last-import-edits.json.pending', { a: 1 }));
    refuse('registered-import', /重新計算的結果.*last-import-edits/, extra('last-import-edits.json', {}));
    refuse('registered-unknown', /重新計算的結果.*notes\.txt/, extra('notes.txt', 'x'));
    refuse('registered-previous', /重新計算的結果.*previous-documents/, extra('previous-documents/P6-02 x.md', 'x'));
    refuse('edited-summary', /重新計算的結果.*review-manifest/, rewrite(manifest => { manifest.summary.total = 0; }));
    refuse('edited-tools', /重新計算的結果.*review-manifest/, rewrite(manifest => { manifest.tools = {}; }));
    refuse('no-run-id', /格式不符/, rewrite(manifest => { delete manifest.runId; }));
    refuse('run-id-not-text', /格式不符/, rewrite(manifest => { manifest.runId = [manifest.runId]; }));
    refuse('created-at-not-text', /格式不符/, rewrite(manifest => { manifest.createdAt = [manifest.createdAt]; }));
    refuse('created-at-not-a-time', /格式不符/, rewrite(manifest => { manifest.createdAt = 'x'; }));
    refuse('no-file-hashes', /缺少、多出或被改動/, rewrite(manifest => { delete manifest.fileSha256; }));

    const sourceModule = JSON.stringify(path.join(ROOT, 'BIO engine/scripts/lib/p6t-sources.cjs'));
    const renamedNote = inject(d, 'require(' + sourceModule + ").existingBio=()=>new Map([['alpha:PLATE',{name:'舊名稱',path:'x.md',confirmed:true}]]);");
    d.ok(['build', '--out', d.at('before-note-changed')], renamedNote);
    const outdated = d.cli(['publish', '--run', d.at('before-note-changed'), '--documents', d.documents]);
    assert.equal(outdated.status, 1);
    assert.match(outdated.stderr, /重新計算的結果/);
    assert.ok(!fs.existsSync(d.pointer));

    d.start();
    d.tick('PLATE');
    const before = fs.readFileSync(d.pointer, 'utf8');
    for (const run of [d.at('good'), d.at('bad-arbitrary')]) {
        const out = d.cli(['publish', '--run', run, '--documents', d.at('elsewhere')]);
        assert.equal(out.status, 1, '已有進行中的清單');
        assert.equal(fs.readFileSync(d.pointer, 'utf8'), before);
    }
    assert.deepEqual(d.ticks(), ['PLATE']);

    const { run } = d.sync();
    fs.rmSync(d.pointer);
    const reused = d.cli(['publish', '--run', run, '--documents', d.at('elsewhere')]);
    assert.equal(reused.status, 1);
    assert.match(reused.stderr, /已有人工內容/);
    assert.ok(!fs.existsSync(d.pointer));
});

test('R5-02 命名決策 A → B → A 可以反覆同步；舊核准不會自動復活，重新勾選才恢復', () => {
    const d = desk();
    d.start();
    d.tick('FAST_A', '&e我的快捷');
    d.tick('FAST_B');
    d.tick('PLAIN');
    d.sync();
    for (const [round, choice] of ['B', 'A', 'B', 'A'].entries()) {
        d.decide('fast', choice);
        const result = d.sync();
        assert.deepEqual(d.ticks(), ['PLAIN'], choice);
        assert.deepEqual([result.summary.approved, result.summary.eligible], [3, 1], choice);
        assert.match(d.block('FAST_A'), /我的快捷[\s\S]*需要重新確認/, choice);
        const { data } = d.approve('beta:FAST_A', 'beta:PLAIN');
        assert.deepEqual(data.blocked.map(entry => entry.item), ['beta:FAST_A'], choice + round);
    }
    assert.equal(d.sync().contentSha256, d.sync().contentSha256, '沒有修改時重複同步結果相同');
    d.tick('FAST_A');
    d.tick('FAST_B');
    assert.equal(d.sync().summary.eligible, 3);
    const { status, data, approved } = d.approve('beta:FAST_A', 'beta:FAST_B', 'beta:PLAIN');
    assert.deepEqual([status, data.publication], [0, 'NAMES_APPROVED']);
    assert.equal(read(approved).entries.find(entry => entry.itemId === 'FAST_A').value, '&e我的快捷');
    const history = read(approved).history.filter(entry => entry.itemId === 'FAST_A').map(entry => entry.ended);
    assert.deepEqual(history, ['SUSPENDED', 'REPLACED'], '決策歷史要看得到停用與重新核准');
    assert.deepEqual(read(path.join(active(d), 'review-manifest.json')).decisionHistory.map(entry => entry.to?.option), ['B', 'A', 'B', 'A']);
});

test('R5-03、R5-04 舊格式清單在零、部分、全部勾選時都能遷移，並通過發布檢查', () => {
    for (const wanted of [[], ['alpha:PLATE', 'beta:FAST_A'], allItems]) {
        const d = desk();
        startFromReview1Format(d);
        for (const key of wanted) d.tick(bare(key), key === 'alpha:PLATE' ? '&f我的銅板' : undefined);
        const before = Object.fromEntries(fs.readdirSync(d.documents).map(name => [name, fs.readFileSync(path.join(d.documents, name), 'utf8')]));
        const result = d.sync();
        assert.deepEqual(d.ticks(), wanted.map(bare).sort());
        assert.equal(result.summary.eligible, wanted.length);
        for (const [name, text] of Object.entries(before)) assert.equal(fs.readFileSync(path.join(result.run, 'previous-documents', name), 'utf8'), text);
        if (!wanted.length) continue;
        for (let round = 0; round < 2; round++) {
            const { data, approved } = d.approve(...wanted);
            assert.deepEqual([data.publication, data.blocked, data.problems], ['NAMES_APPROVED', [], []]);
            assert.ok(read(approved).entries.every(entry => entry.origin.run === d.at('legacy')));
            d.sync();
        }
    }
});

test('R5-04 舊清單沒記錄的欄位只在來源版本相同時補上；內容真的不同仍要重新確認', () => {
    const variant = (name, change) => { const value = read(world.sources), file = world.at(name); change(value); save(file, value); return file; };
    const d = desk();
    startFromReview1Format(d);
    for (const key of allItems) d.tick(bare(key));
    const moved = variant('moved.json', value => { value.addons.find(addon => addon.provider === 'beta').jarSha256 = sha('another'); });
    assert.equal(d.sync({ sources: moved }).summary.eligible, 3, '無法證明的欄位不可當成沒有變');
    assert.deepEqual(d.ticks(), ['GONE', 'PLATE', 'WIRE']);
    assert.match(d.block('FAST_A'), /沒有記錄/);
    assert.doesNotMatch(d.block('FAST_A'), /來源文字已變動/);

    const e = desk();
    startFromReview1Format(e);
    const file = e.at('legacy/review-manifest.json'), manifest = read(file), row = manifest.rows.find(value => value.itemId === 'PLATE');
    row.simplified = '&f旧铜板';
    manifest.contentSha256 = sha(JSON.stringify(manifest.rows.map(({ document, number, ...value }) => value)));
    save(file, manifest);
    e.tick('PLATE');
    e.sync();
    assert.deepEqual(e.ticks(), []);
    assert.match(e.block('PLATE'), /來源文字已變動/);
});

test('R5-05 物品移除後重新加入：可以同步，人工文字還在，重新勾選後恢復核准', () => {
    for (const kind of ['approved', 'draft']) {
        const d = desk(), gone = { sources: world.without };
        d.start();
        d.tick('PLATE');
        d.tick('GONE', '&f我的奇物');
        if (kind === 'draft') d.untick('GONE');
        d.sync();
        assert.equal(d.sync(gone).retired, kind === 'approved' ? 1 : 0);
        assert.equal(d.block('GONE'), null);
        d.sync(gone);
        for (let round = 0; round < 2; round++) {
            const back = d.sync();
            assert.deepEqual(d.ticks(), ['PLATE'], kind);
            assert.deepEqual([back.summary.eligible, back.retired, back.orphaned], [1, 0, 0], kind);
            assert.match(d.block('GONE'), /&amp;f我的奇物/, kind);
        }
        if (kind === 'approved') assert.match(d.block('GONE'), /需要重新確認/);
        assert.deepEqual(d.approve('alpha:PLATE', 'alpha:GONE').data.blocked.map(entry => entry.item), ['alpha:GONE']);
        d.tick('GONE');
        const { data, approved } = d.approve('alpha:PLATE', 'alpha:GONE');
        assert.equal(data.publication, 'NAMES_APPROVED');
        assert.equal(read(approved).entries.find(entry => entry.itemId === 'GONE').value, '&f我的奇物');
        d.sync();
        assert.deepEqual(d.ticks(), ['GONE', 'PLATE']);
    }
});

const INVISIBLE = ['\u200b', '\u200d', '\u2060', '\u00ad', '\u3164', '\uffa0', '\u115f', '\ufeff', '\u202e', '\ufe0f', '\u2800', '\u034f', '\u{e0020}'];
const SPACES = ['\u3000', '\u00a0', '\u2003', '\u2028'];
test('R5-06 譯名與命名決策都拒絕不可見字元、特殊空白與沒有文字的內容', () => {
    const d = desk();
    d.start();
    const reject = (text, label) => {
        d.tick('PLATE', '&f' + text);
        const out = d.cli(['import', '--out', d.at('no.json')]);
        assert.equal(out.status, 1, label);
        assert.match(out.stderr, /alpha:PLATE/, label);
        assert.ok(!fs.existsSync(d.at('no.json')), label);
    };
    for (const character of [...INVISIBLE, ...SPACES]) for (const text of [character, '銅' + character + '板']) reject(text, 'U+' + character.codePointAt(0).toString(16) + ' ' + text.length);
    for (const text of ['…', '（）', '！']) reject(text, text);
    for (const space of SPACES) {
        d.tick('PLATE', space);
        d.untick('PLATE');
        const out = d.cli(['import', '--out', d.at('no.json')]);
        assert.equal(out.status, 1, '未勾選但只有特殊空白');
        assert.match(out.stderr, /只有不可見字元或特殊空白/);
    }
    d.tick('PLATE', '&f銅 板 Mk.2');
    d.ok(['import', '--out', d.at('fine.json')]);
    for (const value of [...INVISIBLE, ...SPACES].map(character => '搬' + character + '入／搬出').concat('搬運／搬 運', '搬運／搬\u200b運', '匯 出／匯入', '…／搬出')) {
        d.decide('pair', 'custom', value);
        assert.equal(d.cli(['sync', '--out', d.at('refused')]).status, 1, JSON.stringify(value));
    }
    for (const character of [...INVISIBLE, ...SPACES]) for (const value of ['搬入／搬出' + character, character + '搬入／搬出', character]) {
        d.decide('pair', 'custom', value);
        assert.equal(d.cli(['sync', '--out', d.at('refused')]).status, 1, JSON.stringify(value));
    }
    d.decide('fast', 'custom', '快\u200b捷');
    d.decide('pair', 'A');
    assert.equal(d.cli(['sync', '--out', d.at('refused')]).status, 1);
    d.decide('fast', 'custom', '迅捷');
    d.decide('pair', 'custom', '搬入／搬出');
    d.sync();
    assert.match(d.block('FAST_A'), /迅捷甲/);
});

test('N-06 改寫執行目錄不能讓沒勾選的項目得到核准', () => {
    const d = desk();
    d.start();
    d.tick('PLATE');
    const { run } = d.sync(), file = path.join(run, 'review-manifest.json'), manifest = read(file);
    const approved = manifest.rows.find(row => row.itemId === 'PLATE').approved, target = manifest.rows.find(row => row.itemId === 'WIRE');
    const snapshot = { source: sha(JSON.stringify([target.provider, target.itemId, target.english, target.simplified, null])), candidate: sha(target.traditional) };
    target.approved = { ...approved, itemId: 'WIRE', rowId: target.id, english: target.english, simplified: target.simplified, value: target.traditional, snapshot, origin: { ...approved.origin, run }, sourceChanged: false, state: 'RECONFIRM', stateReasons: ['STALE_CANDIDATE'] };
    manifest.contentSha256 = sha(JSON.stringify(manifest.rows));
    save(file, manifest);
    const refused = d.cli(['import', '--out', d.at('forged.json')]);
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /被改動/);
    const { manifestSha256, ...pointer } = read(d.pointer);
    save(d.pointer, pointer);
    assert.match(d.cli(['import', '--out', d.at('forged.json')]).stderr, /沒有記錄/);
    save(d.pointer, { ...pointer, manifestSha256: sha(fs.readFileSync(file)) });
    assert.match(d.cli(['import', '--out', d.at('forged.json')]).stderr, /不是同一批/);
    for (const name of fs.readdirSync(d.documents)) { const list = path.join(d.documents, name); fs.writeFileSync(list, fs.readFileSync(list, 'utf8').replace(/p6t:run [0-9a-f]+/, 'p6t:run ' + runMarkOf(manifest))); }
    const { data } = d.approve('alpha:WIRE');
    assert.deepEqual([data.publication, data.blocked[0].codes.includes('SUSPENDED')], ['BLOCKED', true]);
});

test('N-08 清單與指標不是同一批時停止；重播會核對清單檔', () => {
    const d = desk(), first = d.start(), old = read(d.pointer);
    d.tick('PLATE');
    const second = d.sync();
    save(d.pointer, old);
    const mixed = d.cli(['sync', '--out', d.at('mixed')]);
    assert.equal(mixed.status, 1);
    assert.match(mixed.stderr, /不是同一批/);
    fs.cpSync(path.join(second.run, 'previous-documents'), d.documents, { recursive: true });
    d.sync();
    assert.equal(d.cli(['replay', '--run', first]).data.replay, 'IDENTICAL');
    const inventoryFile = path.join(first, 'inventory.json'), inventory = fs.readFileSync(inventoryFile, 'utf8');
    fs.writeFileSync(inventoryFile, inventory.replace(/"version": "1"/, '"version": "2"'));
    assert.notEqual(fs.readFileSync(inventoryFile, 'utf8'), inventory);
    assert.equal(d.cli(['replay', '--run', first]).data.replay, 'DIFFERENT');
    fs.writeFileSync(inventoryFile, inventory);
    fs.appendFileSync(path.join(first, 'documents', DECISIONS), '\n');
    assert.deepEqual([d.cli(['replay', '--run', first]).status, d.cli(['replay', '--run', first]).data.replay], [1, 'DIFFERENT']);
});

test('N-08 內容雜湊相同但只有草稿不同的兩次執行，也能分辨清單屬於哪一次', () => {
    const d = desk();
    d.start();
    const draft = text => { d.tick('PLATE', text); d.untick('PLATE'); return d.sync(); };
    const first = draft('&f甲'), second = draft('&f乙');
    assert.equal(first.contentSha256, second.contentSha256);
    const current = d.at('current');
    fs.cpSync(d.documents, current, { recursive: true });
    fs.cpSync(path.join(first.run, 'documents'), d.documents, { recursive: true });
    const mixed = d.cli(['sync', '--out', d.at('mixed')]);
    assert.equal(mixed.status, 1);
    assert.match(mixed.stderr, /不是同一批/);
    fs.cpSync(current, d.documents, { recursive: true });
    d.sync();
    assert.match(d.block('PLATE'), /&amp;f乙/);
    assert.equal(d.cli(['replay', '--run', first.run]).data.replay, 'IDENTICAL');
});

test('N-01 切換後附屬版本紀錄或輸入被改動時停止，還原後可以繼續', () => {
    for (const [name, message] of [['inventory.json', /inventory\.json/], ['inputs/glossary.json', /glossary\.json/]]) {
        const d = desk(), run = d.start(), file = path.join(run, name), original = fs.readFileSync(file, 'utf8');
        fs.writeFileSync(file, original + ' ');
        const out = d.cli(['sync', '--out', d.at('changed')]);
        assert.equal(out.status, 1);
        assert.match(out.stderr, message);
        assert.equal(active(d), run);
        fs.writeFileSync(file, original);
        d.sync();
    }
    const legacy = desk();
    startFromReview1Format(legacy);
    legacy.tick('FAST_A');
    const file = legacy.at('legacy/inventory.json'), sourceFile = legacy.at('legacy/inputs/sources.json'), inventory = read(file), pinned = read(sourceFile), before = fs.readFileSync(legacy.pointer, 'utf8');
    const [alpha, beta] = inventory, both = change => [inventory.map(change), pinned.addons.map(change)];
    const cases = { 'other-jar': [[{ ...alpha, jarSha256: sha('another') }, beta], pinned.addons], repeated: [[alpha, alpha], pinned.addons], 'repeated-extra': [[alpha, beta, beta], pinned.addons], missing: [[alpha], pinned.addons], empty: [[], []].map((value, index) => (index ? pinned.addons : value)),
        'repeated-source': [inventory, [...pinned.addons, pinned.addons[1]]], 'repeated-both': [[alpha, beta, beta], [...pinned.addons, pinned.addons[1]]], 'no-commit': both(entry => ({ ...entry, commit: '' })), 'no-jar': both(({ jarSha256, ...entry }) => entry), 'null-commit': both(entry => ({ ...entry, commit: null })) };
    for (const field of ['provider', 'commit', 'jarSha256']) for (const [kind, value] of [['list', [beta[field]]], ['blank', ''], ['null', null], ['object', {}], ['spaced', beta[field] + ' ']]) {
        cases[field + '-' + kind] = [[alpha, { ...beta, [field]: value }], pinned.addons];
        cases[field + '-' + kind + '-both'] = [[alpha, { ...beta, [field]: value }], [pinned.addons[0], { ...pinned.addons[1], [field]: value }]];
    }
    for (const [kind, value] of [['object', {}], ['null', null], ['blank', { ...beta, provider: '' }], ['third', { ...beta, provider: 'third' }]]) cases['extra-' + kind] = [[alpha, beta, value], pinned.addons];
    cases['not-a-list'] = [{ alpha, beta }, pinned.addons];
    const lists = () => legacy.lists().map(name => fs.readFileSync(path.join(legacy.documents, name), 'utf8')), ticked = lists();
    for (const [name, [collected, addons]] of Object.entries(cases)) {
        save(file, collected);
        save(sourceFile, { ...pinned, addons });
        const out = legacy.cli(['sync', '--out', legacy.at('changed')]);
        assert.equal(out.status, 1, name);
        assert.match(out.stderr, /附屬版本與來源表不符：[^（]/, name);
        assert.deepEqual(lists(), ticked, name);
        assert.equal(fs.readFileSync(legacy.pointer, 'utf8'), before, name);
    }
    save(file, inventory);
    save(sourceFile, pinned);
    assert.equal(legacy.sync().summary.eligible, 1);
    assert.deepEqual(legacy.ticks(), ['FAST_A']);
});

test('N-07 指標切換後清理失敗會回報已切換；匯入的暫存檔刪不掉也不算失敗', () => {
    const d = desk();
    d.start();
    d.tick('PLATE');
    const busy = inject(d, "const real=fs.unlinkSync;fs.unlinkSync=file=>{if(path.basename(String(file)).startsWith('.p6t-old-'))throw Object.assign(new Error('EBUSY: locked'),{code:'EBUSY'});return real(file)};");
    const out = d.cli(['sync', '--out', d.at('busy')], busy);
    assert.equal(out.status, 0, out.stderr);
    assert.deepEqual([out.data.transaction.state, out.data.transaction.cleanup.state], ['COMMITTED', 'PENDING']);
    assert.equal(active(d), d.at('busy'));
    assert.match(d.cli(['import', '--out', d.at('early.json')]).stderr, /recover/);
    assert.equal(d.ok(['recover']).state, 'COMMITTED');
    assert.deepEqual(d.ticks(), ['PLATE']);
    const stuck = inject(d, "const real=fs.unlinkSync;fs.unlinkSync=file=>{if(path.basename(String(file)).startsWith('names.json.tmp-'))throw Object.assign(new Error('EBUSY: locked'),{code:'EBUSY'});return real(file)};");
    const imported = d.cli(['import', '--out', d.at('names.json')], stuck);
    assert.equal(imported.status, 0, imported.stderr);
    assert.equal(imported.data.approved, 1);
    assert.ok(fs.existsSync(path.join(d.at('busy'), 'last-import-edits.json')) && !fs.existsSync(path.join(d.at('busy'), 'last-import-edits.json.pending')));
});

test('N-07 指標切換後讀不到鎖定檔或指標，仍回報已切換', () => {
    for (const target of ['active.json.lock', 'active.json']) {
        const d = desk();
        d.start();
        d.tick('PLATE');
        const eio = inject(d, "let switched=false;const rename=fs.renameSync,read=fs.readFileSync;fs.renameSync=(from,to)=>{const result=rename(from,to);if(path.basename(String(to))==='active.json')switched=true;return result};fs.readFileSync=(file,...rest)=>{if(switched&&path.basename(String(file))===" + JSON.stringify(target) + ")throw Object.assign(new Error('EIO: read'),{code:'EIO'});return read(file,...rest)};");
        const out = d.cli(['sync', '--out', d.at('eio')], eio);
        assert.equal(out.status, 0, target + out.stderr);
        assert.equal(out.data.transaction.state, 'COMMITTED', target);
        assert.equal(active(d), d.at('eio'));
        d.ok(['recover']);
        d.sync();
        assert.deepEqual(d.ticks(), ['PLATE']);
    }
});

test('N-14 翻譯工具執行到一半才載入沒有釘選的檔案時停止', () => {
    const d = desk(), sources = read(world.sources), tool = d.at('tool');
    fs.cpSync(sources.roots.translationTool.default, tool, { recursive: true });
    save(path.join(tool, 'late.cjs'), '');
    fs.appendFileSync(path.join(tool, 'dictionary.cjs'), "\nconst create = exports.createTranslator; exports.createTranslator = options => ({ ...create(options), convert: text => { require('./late.cjs'); return text; } });");
    sources.roots.translationTool.default = tool;
    save(d.at('sources.json'), sources);
    const out = d.cli(['build', '--out', d.at('late')], { sources: d.at('sources.json') });
    assert.equal(out.status, 1);
    assert.match(out.stderr, /未釘選的檔案：late\.cjs/);
    assert.ok(!fs.existsSync(d.at('late')));
});

test('N-10 同步期間清單被改就停止，不會用後來的雜湊提交', () => {
    const d = desk();
    d.start();
    const list = path.join(d.documents, d.lists()[0]);
    const late = inject(d, "const real=fs.renameSync;fs.renameSync=(from,to)=>{const result=real(from,to);if(String(from).includes('.staging-'))fs.appendFileSync(" + JSON.stringify(list) + ",'人工新增');return result};");
    const out = d.cli(['sync', '--out', d.at('late')], late);
    assert.equal(out.status, 1);
    assert.match(out.stderr, /清單被修改/);
    assert.match(fs.readFileSync(list, 'utf8'), /人工新增$/);
    assert.equal(active(d), d.at('first'));
});

test('F02 每一種檔案操作都能承受中斷：抽樣終止後，清單與指標仍是同一批，再同步一次就完成', () => {
    const template = desk();
    startFromReview1Format(template);
    for (const key of allItems) template.tick(bare(key));
    const total = countOperations(template), points = [...new Set([0.35, 0.5, 0.6, 0.7, 0.8, 0.9, 0.97].map(part => Math.floor(total * part)))];
    assert.ok(total > 60, String(total));
    for (const mode of ['kill-before', 'fail-once']) for (const point of points) assert.deepEqual(stateAfterFault(template, mode, point).problems, [], mode + ' ' + point);
});
