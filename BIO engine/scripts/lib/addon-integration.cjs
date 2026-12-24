'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const SCOPE_SCHEMA = 'OB-SF Integration Scope 1', INPUT_SCHEMA = 'OB-SF Integration Input 1';
const COMMIT = /^[0-9a-f]{40}$/;

function integrationFailures({ expectedRoot, inputFile, scriptRoot, addons }) {
    const git = (...args) => { const run = spawnSync('git', ['-C', expectedRoot, ...args], { encoding: 'utf8', windowsHide: true }); return run.status === 0 ? run.stdout.trim() : null; };
    const scopeFile = path.join(expectedRoot, 'P6-2', 'P6-2-INTEGRATION-SCOPE.json');
    if (!fs.existsSync(scopeFile)) return { failures: ['缺少集中驗收範圍檔 ' + scopeFile] };
    const scope = JSON.parse(fs.readFileSync(scopeFile, 'utf8')), input = JSON.parse(fs.readFileSync(inputFile, 'utf8'));
    if (scope.schema !== SCOPE_SCHEMA || input.schema !== INPUT_SCHEMA) return { failures: ['不支援的集中驗收格式'] };
    const failures = [], wanted = Object.keys(scope.addons).sort(), tracks = [...new Set(Object.values(scope.addons))].sort();
    for (const id of wanted) if (!addons.includes(id)) failures.push('缺少附屬預期表：' + id);
    for (const id of addons) if (!wanted.includes(id)) failures.push('範圍外的附屬預期表：' + id);
    for (const id of new Set(addons)) if (addons.filter(value => value === id).length > 1) failures.push('附屬預期表重複：' + id);
    if (input.base !== scope.base) failures.push('基底應為 ' + scope.base + '，輸入為 ' + (input.base ?? '缺少'));
    const given = Object.keys(input.tracks || {}).sort();
    if (given.join() !== tracks.join()) failures.push('交件軌應為 ' + tracks.join('、') + '，輸入為 ' + (given.join('、') || '缺少'));
    const head = git('rev-parse', 'HEAD'), top = git('rev-parse', '--show-toplevel'), scriptTop = spawnSync('git', ['-C', scriptRoot, 'rev-parse', '--show-toplevel'], { encoding: 'utf8', windowsHide: true }).stdout?.trim();
    if (!head) return { failures: [...failures, '預期表目錄不在 Git 工作樹內'] };
    if (top !== scriptTop) failures.push('驗證器與預期表不在同一個整合工作樹');
    if (git('status', '--porcelain', '--untracked-files=all', '--', ':/') !== '') failures.push('整合工作樹有未提交的變更');
    const descends = (older, newer) => git('merge-base', '--is-ancestor', older, newer) !== null;
    for (const track of tracks) {
        const commit = input.tracks?.[track];
        if (!COMMIT.test(commit || '') || git('cat-file', '-t', commit) !== 'commit') { failures.push('軌 ' + track + ' 的 commit 無效或不存在：' + (commit ?? '缺少')); continue; }
        if (!descends(scope.base, commit)) failures.push('軌 ' + track + ' 不是建立在指定基底上');
        if (!descends(commit, 'HEAD')) { failures.push('軌 ' + track + ' 尚未整合進目前工作樹'); continue; }
        for (const id of wanted.filter(value => scope.addons[value] === track)) {
            const blob = revision => git('rev-parse', '--verify', '--quiet', revision + ':./' + id + '.expected.json');
            if (!blob(commit) || blob(commit) !== blob('HEAD')) failures.push(id + ' 的預期表與軌 ' + track + ' 交件不同');
        }
    }
    return { failures, scope: { base: scope.base, head, tracks: input.tracks, addons: wanted } };
}

module.exports = { integrationFailures, SCOPE_SCHEMA, INPUT_SCHEMA };