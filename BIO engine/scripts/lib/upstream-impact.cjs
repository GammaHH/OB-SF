const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { sourceProfiles } = require('../../BIO 相關模組/Slimefun解析器模塊/slimefun_parser');
const { diffRegistries } = require('./recipe-impact.cjs');
const { readSF5ItemNames } = require('./sf5-items-locale.cjs');

const profile = sourceProfiles.slimefun5;

const categories = Object.freeze({
    LOCALE: ['語言檔', '名稱與 alias'],
    ITEM_REGISTRY: ['物品註冊', '新增、移除物品或改註冊配方'],
    RECIPE_TYPE: ['RecipeType', '配方分類'],
    MACHINE_RECIPE: ['MachineRecipe', '配方內容與加工時間'],
    ACONTAINER: ['AContainer 系', '電動機器共用語意'],
    MULTIBLOCK: ['多方塊機器', '特殊取得方式與互動'],
    ADDON_API: ['Addon API', 'Parser、Probe 與 Addon 相容性'],
    CONFIG: ['設定與資料檔', '條件、掉落與數值'],
    PROCESSING: ['其他加工程式', '需人工判斷'],
    GUI: ['GUI', '通常不影響配方'],
    BUILD: ['建置與測試', '不影響配方'],
    OTHER: ['其他', '需人工判斷']
});

function git(repo, args) {
    const run = spawnSync('git', ['-C', repo, '-c', 'core.quotepath=false', ...args], { encoding: 'utf8', windowsHide: true, maxBuffer: 1 << 28 });
    if (run.error || run.signal || ![0, 1].includes(run.status) || (run.status === 1 && args[0] !== 'grep'))
        throw new Error(run.error?.message || run.stderr || 'Git 未完成');
    return run.stdout;
}

function pin(repo, ref) {
    if (!ref || ref.startsWith('-')) throw new Error('無效的 ref：' + ref);
    return git(repo, ['rev-parse', '--verify', ref + '^{commit}']).trim();
}

function descendants(repo, commit, rootClass) {
    const parents = new Map();
    for (const line of git(repo, ['grep', '-h', '-E', 'class [A-Za-z0-9_]+.* extends [A-Za-z0-9_]+', commit, '--', profile.sourcePrefix]).split('\n')) {
        const match = /class\s+(\w+)(?:\s*<[^{]*?>)?\s+extends\s+(?:[\w.]+\.)?(\w+)/.exec(line);
        if (match) parents.set(match[1], match[2]);
    }
    const found = new Set([rootClass]);
    let size;
    do {
        size = found.size;
        for (const [child, parent] of parents) if (found.has(parent)) found.add(child);
    } while (found.size !== size);
    return found;
}

function classify(file, changedText, { containers, multiblocks }) {
    const name = path.posix.basename(file, '.java');
    if (/(^|\/)(test|tests)\/|^\.github\/|gradle|\.kts$|\.md$|^scripts\/|^stubs\/|^Makefile$/i.test(file)) return ['BUILD'];
    if (/\/languages\/|\/translations\//.test(file)) return ['LOCALE'];
    if (!file.endsWith('.java')) return [/\.(ya?ml|json)$/.test(file) ? 'CONFIG' : 'OTHER'];
    const found = [];
    if (/\/(SlimefunItemSetup|SlimefunItems|ResearchSetup|PostSetup|ItemGroups)\.java$/.test(file) || /\/implementation\/setup\//.test(file)) found.push('ITEM_REGISTRY');
    if (name === 'RecipeType' || /new RecipeType\s*\(/.test(changedText)) found.push('RECIPE_TYPE');
    if (/\b(MachineRecipe|registerRecipe|registerDefaultRecipes|registerMachineRecipe)\b/.test(changedText)) found.push('MACHINE_RECIPE');
    if (containers.has(name)) found.push('ACONTAINER');
    if (multiblocks.has(name) || /\/multiblocks\//.test(file)) found.push('MULTIBLOCK');
    if (/\/slimefun5\/api\//.test(file)) found.push('ADDON_API');
    if (/\/(guide|menu)\/|Menu\.java$|Guide[A-Z]\w*\.java$/.test(file)) found.push('GUI');
    if (!found.length) found.push(/\/(implementation|core)\//.test(file) ? 'PROCESSING' : 'OTHER');
    return found;
}

function changedLines(repo, base, target) {
    const lines = new Map();
    let current = null;
    for (const line of git(repo, ['diff', '-M', '-U0', '--no-color', '--no-ext-diff', base, target, '--', '*.java']).split('\n')) {
        const header = /^diff --git a\/.* b\/(.*)$/.exec(line);
        if (header) { current = header[1]; lines.set(current, []); }
        else if (current && /^[+-](?![+-])/.test(line)) lines.get(current).push(line.slice(1));
    }
    return lines;
}

const parserAnchors = ['SlimefunItem', 'SlimefunItemStack', 'SlimefunItems', 'SlimefunItemSetup', 'RecipeType', 'AContainer',
    'EnhancedCraftingTable', 'AbstractSmeltery', 'MultiBlockMachine', 'GoldPan', 'OreWasher', 'Refinery', 'GEOMiner', 'NuclearReactor'];

function analyzeUpstream(repo, baseRef, targetRef) {
    const base = pin(repo, baseRef), target = pin(repo, targetRef);
    const hierarchy = commitRoot => new Set([...descendants(repo, base, commitRoot), ...descendants(repo, target, commitRoot)]);
    const containers = hierarchy('AContainer'), multiblocks = hierarchy('MultiBlockMachine');
    const lines = changedLines(repo, base, target);
    const files = git(repo, ['diff', '-M', '--name-status', base, target]).split('\n').filter(Boolean).map(row => {
        const [status, first, second] = row.split('\t');
        const file = second || first;
        return { status: status[0], file, ...(second ? { from: first } : {}),
            categories: classify(file, (lines.get(file) || []).join('\n'), { containers, multiblocks }) };
    });
    const risks = [];
    for (const row of files) {
        const previous = row.from || row.file, name = path.posix.basename(previous, '.java');
        if (!previous.endsWith('.java')) continue;
        if ((row.status === 'D' || row.status === 'R') && parserAnchors.includes(name)) risks.push({ code: 'ANCHOR_MOVED', file: previous });
        else if (row.status === 'M' && parserAnchors.includes(name)) risks.push({ code: 'ANCHOR_CHANGED', file: previous });
        if (row.status === 'R' && previous.startsWith(profile.sourcePrefix) && !row.file.startsWith(profile.sourcePrefix))
            risks.push({ code: 'LEFT_SOURCE_PREFIX', file: previous });
    }
    const machines = [...new Set(files.map(row => path.posix.basename(row.file, '.java'))
        .filter(name => containers.has(name) || multiblocks.has(name)))].sort();
    return {
        repository: profile.repository, base, target,
        commits: Number(git(repo, ['rev-list', '--count', base + '..' + target]).trim()),
        files, risks, machines,
        sharedMachineBaseChanged: files.some(row => /\/(AContainer|MultiBlockMachine)\.java$/.test(row.from || row.file)),
        translationOnly: files.length > 0 && files.every(row => row.categories.every(code => code === 'LOCALE' || code === 'BUILD')),
        counts: Object.fromEntries(Object.keys(categories).map(code => [code, files.filter(row => row.categories.includes(code)).length]))
    };
}

function systemToolsEnv() {
    if (process.platform !== 'win32') return process.env;
    const key = Object.keys(process.env).find(name => name.toLowerCase() === 'path') || 'Path';
    return { ...process.env, [key]: path.join(process.env.SystemRoot, 'System32') + path.delimiter + process.env[key] };
}

function commitLocale(repo, commit, folder) {
    try {
        const text = git(repo, ['show', commit + ':core/src/main/resources/languages/zh-TW/items.yml']);
        readSF5ItemNames(text);
        const file = path.join(folder, 'items.yml');
        fs.writeFileSync(file, text);
        return { file, error: null };
    } catch (error) {
        const missing = /does not exist|exists on disk, but not in/.test(error.message);
        return { file: null, error: missing ? '此 commit 沒有 zh-TW/items.yml' : error.message.trim() };
    }
}

function replayParser(repo, commit, workspace, side) {
    const engine = path.resolve(__dirname, '../..');
    const copy = path.join(workspace, side + '-' + commit);
    if (fs.existsSync(copy)) throw new Error('重播資料夾已存在：' + copy);
    fs.cpSync(engine, path.join(copy, 'BIO engine'), { recursive: true, filter: source => !source.includes('node_modules') });
    const parser = path.join(copy, 'BIO engine', 'BIO 相關模組', 'Slimefun解析器模塊', 'slimefun_parser.js');
    const text = fs.readFileSync(parser, 'utf8');
    if (!text.includes(profile.commit)) throw new Error('找不到 Parser 的固定 commit');
    fs.writeFileSync(parser, text.replaceAll(profile.commit, commit));
    const cli = path.join(copy, 'BIO engine', 'scripts', 'slimefun-parser.cjs');
    const source = fs.readFileSync(cli, 'utf8'), workingTreeLocale = "const defaultLocale = provider === 'slimefun5' && input.sourceRoot";
    if (!source.includes(workingTreeLocale)) throw new Error('找不到 Parser 的預設語言檔設定');
    fs.writeFileSync(cli, source.replace(workingTreeLocale, 'const defaultLocale = null && input.sourceRoot'));
    const locale = commitLocale(repo, commit, copy);
    const run = spawnSync(process.execPath, [cli, '--source-root=' + path.resolve(repo), '--source=slimefun5', '--output=run',
        ...(locale.file ? ['--locale-file=' + locale.file] : [])], { encoding: 'utf8', windowsHide: true, maxBuffer: 1 << 28, env: systemToolsEnv() });
    const result = replayOutcome(run, commit, path.join(copy, 'run', 'Normalized Recipes.json'));
    return { ...result, localeError: locale.error,
        localeSha256: locale.file ? createHash('sha256').update(fs.readFileSync(locale.file)).digest('hex') : null };
}

function replayOutcome(run, commit, output) {
    const exists = fs.existsSync(output);
    const registry = exists ? JSON.parse(fs.readFileSync(output, 'utf8')) : null;
    if (run.error || run.signal || run.status !== 0 || !registry) return { ok: false, commit, exitCode: run.status ?? null,
        error: (run.stderr || run.error?.message || (registry ? 'Parser 以結束碼 ' + run.status + ' 結束（零配方或 ERROR 診斷）'
            : 'Parser 未產生輸出')).slice(-4000), stats: registry?.stats ?? null };
    return { ok: true, commit, exitCode: run.status, registry };
}

function replayEnvironment() {
    const engine = path.resolve(__dirname, '../..');
    const hash = createHash('sha256');
    for (const folder of ['BIO 相關模組/Slimefun解析器模塊', 'scripts/java']) {
        const directory = path.join(engine, folder);
        for (const name of fs.readdirSync(directory).filter(value => /\.(?:js|java)$/.test(value)).sort())
            hash.update(name).update(fs.readFileSync(path.join(directory, name)));
    }
    hash.update(fs.readFileSync(path.join(engine, 'scripts', 'slimefun-parser.cjs')));
    const version = (command, args) => {
        const run = spawnSync(command, args, { encoding: 'utf8', windowsHide: true, env: systemToolsEnv() });
        return run.error ? null : (run.stdout || run.stderr || '').split('\n')[0].trim() || null;
    };
    return { parserSha256: hash.digest('hex'), node: process.version, java: version('java', ['-version']),
        git: version('git', ['--version']), tar: version('tar', ['--version']) };
}

const recognizers = ['dustDispatchRecipesAdded', 'multiBlockListRecipesAdded', 'staticListRecipesAdded', 'tagLoopRecipesAdded',
    'helperRecipesAdded', 'refineryRecipesAdded', 'confirmedMachineRegistrations', 'resolvedMachineCalls'];
const lostRecognizers = (before, after) => recognizers.filter(key => before[key] > 0 && !after[key]);

const gapStats = ['unresolved', 'missingItemIds', 'missingRecipeTypes', 'unresolvedConstructors', 'unresolvedIngredients', 'syntaxErrors'];
const coverageLoss = (before, after) => [
    ...recognizers.filter(key => (after[key] || 0) < (before[key] || 0)),
    ...gapStats.filter(key => (after[key] || 0) > (before[key] || 0))
].map(key => key + ' ' + (before[key] || 0) + ' → ' + (after[key] || 0));

const tally = values => values.reduce((counts, value) => ({ ...counts, [value]: (counts[value] || 0) + 1 }), {});

function replayDiff(repo, report, workspace, { replay = replayParser, environment = replayEnvironment } = {}) {
    const base = replay(repo, report.base, workspace, 'base');
    const target = report.target === report.base ? base : replay(repo, report.target, workspace, 'target');
    const shared = { environment: environment(), reusedSingleRun: target === base };
    if (!base.ok || !target.ok) return { ok: false, state: 'FAILED', confirmed: false, ...shared,
        base: { ...base, registry: undefined }, target: { ...target, registry: undefined } };
    const summary = value => ({ exitCode: value.exitCode, localeError: value.localeError, localeSha256: value.localeSha256 ?? null,
        stats: value.registry.stats, diagnostics: tally((value.registry.diagnostics || []).map(row => row.code || row.status)) });
    const degradation = coverageLoss(base.registry.stats, target.registry.stats);
    return { ok: true, state: degradation.length ? 'DEGRADED' : 'COMPARABLE', confirmed: !degradation.length, degradation, ...shared,
        base: summary(base), target: summary(target), lostRecognizers: lostRecognizers(base.registry.stats, target.registry.stats),
        diff: diffRegistries(base.registry, target.registry) };
}

function renderUpstream(report, replay, { limit = 80 } = {}) {
    const lines = ['# SF5 Upstream Impact', '', '- Baseline：`' + report.base + '`', '- Target：`' + report.target + '`',
        '- Commits：' + report.commits, '- Changed files：' + report.files.length,
        '- 只有語言檔與建置／文件類檔案變更：' + (report.translationOnly ? '是' : '否'),
        '- 共用機器基底（AContainer／MultiBlockMachine）有改：' + (report.sharedMachineBaseChanged ? '是' : '否'),
        ...(replay?.environment ? ['- 重播環境：Node ' + replay.environment.node + '；' + replay.environment.java + '；' +
            replay.environment.git + '；' + replay.environment.tar, '- Parser SHA-256：`' + replay.environment.parserSha256 + '`'] : []),
        '', '唯讀分析。檔案分類是啟發式判斷；是否真的改變配方以下方 Parser 重播為準。', '',
        '| 類型 | 檔案數 | 可能影響 |', '| --- | ---: | --- |',
        ...Object.entries(categories).filter(([code]) => report.counts[code]).map(([code, [label, effect]]) =>
            '| ' + label + ' | ' + report.counts[code] + ' | ' + effect + ' |')];
    const section = (title, rows) => {
        if (!rows.length) return;
        lines.push('', '## ' + title + '（' + rows.length + '）', '', ...rows.slice(0, limit).map(row => '- ' + row));
        if (rows.length > limit) lines.push('- 另有 ' + (rows.length - limit) + ' 筆，見 JSON');
    };
    section('Parser 相容性風險', report.risks.map(row => row.code + '：`' + row.file + '`'));
    section('可能受影響的機器類別', report.machines);
    if (replay && !replay.ok) lines.push('', '## Parser 重播失敗', '', '```', (replay.base.error || replay.target.error || '').trim(), '```');
    if (replay?.ok) {
        lines.push('', '## Parser 重播', '', '| | Baseline | Target |', '| --- | ---: | ---: |');
        for (const key of Object.keys(replay.base.stats))
            if (typeof replay.base.stats[key] === 'number') lines.push('| ' + key + ' | ' + replay.base.stats[key] + ' | ' + replay.target.stats[key] + ' |');
        for (const [label, side] of [['Baseline', replay.base], ['Target', replay.target]])
            if (side.localeError) lines.push('', label + ' 繁中語言檔無法讀取（本次不帶譯名比較）：' + side.localeError.split('\n')[0]);
        if (replay.lostRecognizers.length) lines.push('', '**Parser 辨識失效：' + replay.lostRecognizers.join('、') +
            ' 在 Target 歸零。下方的移除與減少多半是 Parser 看不懂新寫法，不能當作上游刪除配方。**');
        const { diff } = replay;
        if (!replay.confirmed) lines.push('', '**解析覆蓋退化（' + replay.degradation.join('、') +
            '），以下差異全部未確認：缺少的物品或配方可能只是 Parser 看不懂，不能當作上游刪除。**');
        const unconfirmed = replay.confirmed ? '' : '（未確認）';
        section('新增物品' + unconfirmed, diff.added);
        section(replay.confirmed ? '移除物品' : 'Target 未解析到的物品（未確認，不代表上游刪除）', diff.removed);
        section('配方變更' + unconfirmed, diff.changed.filter(row => row.semantic).map(row => row.id + '：新增 ' + row.added.length + '、移除 ' +
            row.removed.length + '、修改 ' + row.modified.length + '、改名 ' + row.renamed.length + '、狀態 ' + row.statusChanged.length + '、證據不足 ' + row.unverified.length));
        section('比較限制', diff.limitations || []);
        section('Tag 成員' + unconfirmed, diff.tags.map(row => row.tag + '：+' + row.added.length + ' −' + row.removed.length));
        const codes = [...new Set([...Object.keys(replay.base.diagnostics), ...Object.keys(replay.target.diagnostics)])]
            .filter(code => replay.base.diagnostics[code] !== replay.target.diagnostics[code]);
        section('診斷數量變化', codes.map(code => code + '：' + (replay.base.diagnostics[code] || 0) + ' → ' + (replay.target.diagnostics[code] || 0)));
    }
    return lines.join('\n') + '\n';
}

module.exports = { categories, analyzeUpstream, replayDiff, replayOutcome, renderUpstream, classify, lostRecognizers };
