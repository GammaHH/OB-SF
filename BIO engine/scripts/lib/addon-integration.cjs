'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');

const INPUT_SCHEMA = 'OB-SF Integration Input 2';
const SCOPE = Object.freeze({ base: 'a50ffc9327964343fb2a14aa1d793a43a8b9971f', shared: 'C',
    addons: Object.freeze({ networks: 'C', infinityexpansion: 'C', dynatech: 'C', exoticgarden: 'A', supreme: 'B' }) });
const COMMIT = /^[0-9a-f]{40}$/, sorted = values => [...new Set(values)].sort();
const EXPECTATION = /^BIO engine\/Addon Forward\/([^/]+)\.expected\.json$/;

function readInput(file, fingerprint) {
    if (!/^[0-9a-f]{64}$/.test(fingerprint || '')) throw new Error('集中驗收必須以 --integration-sha256 提供交件清單的 64 位小寫指紋');
    const bytes = fs.readFileSync(file);
    if (createHash('sha256').update(bytes).digest('hex') !== fingerprint) throw new Error('交件清單與 --integration-sha256 指紋不符');
    return JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''));
}

function realDirectory(value) {
    try {
        const real = fs.realpathSync.native(value);
        return fs.statSync(real).isDirectory() ? real : null;
    } catch { return null; }
}

function placementFailures({ expectedRoot, scriptRoot, top, scriptTop }) {
    const worktree = realDirectory(top), expected = realDirectory(expectedRoot), scripts = realDirectory(scriptRoot), scriptWorktree = scriptTop && realDirectory(scriptTop);
    if (!worktree || !expected || !scripts || !scriptWorktree) return ['無法確認整合工作樹、驗證器或預期表的實際目錄'];
    const failures = [];
    if (worktree !== scriptWorktree || !scripts.startsWith(path.join(worktree, 'BIO engine') + path.sep)) failures.push('驗證器與預期表不在同一個整合工作樹');
    if (expected !== path.join(worktree, 'BIO engine', 'Addon Forward')) failures.push('--expected 必須是整合工作樹的 BIO engine/Addon Forward');
    return failures;
}

function integrationFailures({ expectedRoot, input, scriptRoot, addons }) {
    const raw = (root, ...args) => { const run = spawnSync('git', ['-C', root, '--no-replace-objects', '-c', 'core.quotepath=false', ...args], { encoding: 'utf8', windowsHide: true, maxBuffer: 1 << 28 }); return run.status === 0 ? run.stdout : null; };
    const git = (...args) => raw(expectedRoot, ...args)?.trim() ?? null;
    if (input?.schema !== INPUT_SCHEMA) return { failures: ['不支援的集中驗收格式'] };
    const failures = [], wanted = Object.keys(SCOPE.addons).sort(), tracks = sorted(Object.values(SCOPE.addons));
    for (const id of wanted) if (!addons.includes(id)) failures.push('缺少附屬預期表：' + id);
    for (const id of sorted(addons)) {
        if (!wanted.includes(id)) failures.push('範圍外的附屬預期表：' + id);
        if (addons.filter(value => value === id).length > 1) failures.push('附屬預期表重複：' + id);
    }
    if (input.base !== SCOPE.base) failures.push('基底應為 ' + SCOPE.base + '，輸入為 ' + (input.base ?? '缺少'));
    const given = Object.keys(input.tracks || {}).sort();
    if (given.join() !== tracks.join()) failures.push('交件軌應為 ' + tracks.join('、') + '，輸入為 ' + (given.join('、') || '缺少'));
    const head = git('rev-parse', 'HEAD'), top = git('rev-parse', '--show-toplevel');
    if (!head) return { failures: [...failures, '預期表目錄不在 Git 工作樹內'] };
    failures.push(...placementFailures({ expectedRoot, scriptRoot, top, scriptTop: raw(scriptRoot, 'rev-parse', '--show-toplevel')?.trim() }));
    if (git('status', '--porcelain', '--untracked-files=all', '--', ':/') !== '') failures.push('整合工作樹有未提交的變更');
    if (git('status', '--porcelain', '--untracked-files=all', '--ignored', '--', ':/BIO engine') !== '') failures.push('BIO engine 內有未受版控的檔案');
    if ((git('ls-files', '-v', '--full-name', ':/') ?? '?').split('\n').some(line => !line.startsWith('H '))) failures.push('有檔案被標記為略過變更檢查');

    const commits = {}, trees = {};
    for (const track of tracks) {
        const entry = input.tracks?.[track], commit = entry?.commit;
        if (!COMMIT.test(commit || '') || git('cat-file', '-t', commit) !== 'commit') failures.push('軌 ' + track + ' 的 commit 無效或不存在：' + (commit ?? '缺少'));
        else if (git('rev-parse', commit + '^{tree}') !== entry.tree) failures.push('軌 ' + track + ' 的 tree 與 commit 不符');
        else commits[track] = commit;
    }
    if (Object.keys(commits).length !== tracks.length) return { failures };
    const listing = revision => new Map(git('ls-tree', '-r', '-z', '--full-tree', revision).split('\0').filter(Boolean).map(line => { const [mode, type, blob, name] = /^(\d+) (\w+) (\w+)\t([\s\S]*)$/.exec(line).slice(1); return [name, mode + ' ' + type + ' ' + blob]; }));
    const descends = (older, newer) => git('merge-base', '--is-ancestor', older, newer) !== null;
    for (const track of tracks) {
        const commit = commits[track];
        trees[track] = listing(commit);
        if (commit === head) failures.push('整合 HEAD 不能當作軌 ' + track + ' 的交件');
        if (tracks.some(other => other !== track && commits[other] === commit)) failures.push('軌 ' + track + ' 與其他軌使用同一個 commit');
        if (commit === SCOPE.base || !descends(SCOPE.base, commit)) failures.push('軌 ' + track + ' 不是建立在指定基底上');
        if (!descends(commit, head)) failures.push('軌 ' + track + ' 尚未整合進目前工作樹');
        for (const other of tracks) if (other !== track && other !== SCOPE.shared && commits[other] !== commit && descends(commits[other], commit)) failures.push('軌 ' + track + ' 的交件已包含軌 ' + other);
        const held = [...trees[track].keys()].map(name => EXPECTATION.exec(name)?.[1]).filter(Boolean).sort();
        const own = wanted.filter(id => [track, SCOPE.shared].includes(SCOPE.addons[id]));
        if (held.join() !== own.join()) failures.push('軌 ' + track + ' 的預期表應為 ' + own.join('、') + '，實際為 ' + (held.join('、') || '沒有'));
    }
    if (!failures.length) failures.push(...mergeFailures({ tracks, commits, trees, listing, git }));
    return { failures, scope: { base: SCOPE.base, sharedForks: Object.fromEntries(tracks.filter(track => track !== SCOPE.shared).map(track => [track, git('merge-base', commits[track], commits[SCOPE.shared])])), head, tree: git('rev-parse', 'HEAD^{tree}'), tracks: input.tracks, addons: wanted } };
}

function mergeFailures({ tracks, commits, trees, listing, git }) {
    const shared = trees[SCOPE.shared], merged = new Map(shared), owner = new Map(), failures = [];
    for (const track of tracks.filter(value => value !== SCOPE.shared)) {
        const forks = git('merge-base', '--all', commits[track], commits[SCOPE.shared]).split('\n');
        if (forks.length !== 1) { failures.push('軌 ' + track + ' 與共用軌的分岔點不唯一'); continue; }
        const fork = listing(forks[0]), own = trees[track];
        for (const name of new Set([...fork.keys(), ...own.keys()])) {
            const now = own.get(name);
            if (now === fork.get(name)) continue;
            if (shared.get(name) !== fork.get(name) && shared.get(name) !== now) failures.push('軌 ' + track + ' 與共用軌都改了 ' + name);
            else if (owner.has(name) && merged.get(name) !== now) failures.push('軌 ' + track + ' 與軌 ' + owner.get(name) + ' 都改了 ' + name);
            owner.set(name, track);
            if (now === undefined) merged.delete(name); else merged.set(name, now);
        }
    }
    const actual = listing('HEAD');
    const different = [...new Set([...merged.keys(), ...actual.keys()])].filter(name => merged.get(name) !== actual.get(name)).sort();
    if (different.length) failures.push('整合內容不等於三軌合併，' + different.length + ' 個檔案不同：' + different.slice(0, 5).join('、'));
    return failures;
}

module.exports = { integrationFailures, placementFailures, readInput, SCOPE, INPUT_SCHEMA };
