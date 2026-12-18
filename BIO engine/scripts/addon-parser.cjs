#!/usr/bin/env node
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { addonProfiles } = require('../BIO 相關模組/Slimefun解析器模塊/addon_source_profiles');
const { normalizeAddon, coverageOf } = require('../BIO 相關模組/Slimefun解析器模塊/addon_parser');
const { sourceProfiles } = require('../BIO 相關模組/Slimefun解析器模塊/slimefun_parser');
const { readSF5ItemNames } = require('./lib/sf5-items-locale.cjs');

const root = path.resolve(__dirname, '..', '..');
const sha256 = value => createHash('sha256').update(value).digest('hex');

function run(command, args, options = {}) {
    const result = spawnSync(command, args, { windowsHide: true, maxBuffer: 1 << 28, ...options });
    if (result.error || result.status !== 0) throw new Error(result.error?.message || String(result.stderr) || command + ' 失敗');
    return result.stdout;
}

function snapshotAst(repository, commit, prefix, folder, name) {
    const archive = path.join(folder, name + '.tar');
    run('git', ['-C', repository, 'archive', '--format=tar', '--output=' + archive, commit, '--', prefix]);
    const target = path.join(folder, name);
    fs.mkdirSync(target);
    const tar = process.platform === 'win32' ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
    run(tar, ['-xf', archive, '-C', target]);
    const output = path.join(folder, name + '.json');
    const java = path.join(__dirname, 'java');
    run('java', ['-Dfile.encoding=UTF-8', path.join(java, 'AddonAst.java'), path.join(target, prefix), output]);
    const bytes = fs.readFileSync(output);
    return { ast: JSON.parse(bytes.toString('utf8')), sha256: sha256(bytes) };
}

function readNames(repository, profile) {
    const names = new Map(), files = [], problems = [];
    for (const locale of profile.locales) {
        const file = profile.languageRoot + '/' + locale + '/items.yml';
        try {
            const bytes = run('git', ['-C', repository, 'show', profile.commit + ':' + file]);
            files.push({ locale, file, sha256: sha256(bytes) });
            names.set(locale, readSF5ItemNames(bytes.toString('utf8')));
        } catch (error) { problems.push({ status: 'REVIEW', code: 'LANGUAGE_UNREADABLE', message: error.message.slice(0, 300), source: { file } }); }
    }
    return { names, files, problems };
}

function readMaterials(profile, minecraftVersion) {
    const table = profile.materialTable;
    if (!table || table.version !== minecraftVersion) return {};
    const bytes = fs.readFileSync(path.join(root, table.file));
    const keys = Object.keys(JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, '')));
    const materials = new Set(keys.flatMap(key => {
        const match = /^(?:item|block)\.minecraft\.([a-z0-9_]+)$/.exec(key);
        return match ? ['minecraft:' + match[1]] : [];
    }));
    return { materials, evidence: { ...table, sha256: sha256(bytes) } };
}

function toolVersion() {
    const result = spawnSync('java', ['-version'], { windowsHide: true, encoding: 'utf8' });
    return (result.stderr || result.stdout || '').split(/\r?\n/)[0];
}

function parseAddon({ addon, sourceRoot, coreRoot, minecraftVersion, profile = addonProfiles[addon], core = sourceProfiles[profile?.core], foreignIds }) {
    if (!profile) throw new Error('未知的 Addon profile：' + addon + '（可用：' + Object.keys(addonProfiles).join('、') + '）');
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'obsf-addon-ast-'));
    try {
        const { names, files, problems } = readNames(sourceRoot, profile);
        const addonSource = snapshotAst(sourceRoot, profile.commit, profile.sourceRoot, folder, 'addon');
        const coreSource = snapshotAst(coreRoot, core.commit, core.sourcePrefix, folder, 'core');
        const { materials, evidence } = readMaterials(profile, minecraftVersion);
        const registry = normalizeAddon({
            ast: addonSource.ast, coreAst: coreSource.ast, profile, names, minecraftVersion, materials, foreignIds,
            source: { repository: profile.repository, commit: profile.commit, ref: profile.ref, releaseAssetSha256: profile.releaseAssetSha256,
                core: { repository: core.repository, commit: core.commit }, languages: files, dependencies: profile.dependencies,
                ...(profile.configDefaults ? { configAssumptions: profile.configDefaults } : {}),
                provenance: { sourceReplay: { java: toolVersion(), addonAstSha256: addonSource.sha256, coreAstSha256: coreSource.sha256 },
                    jar: 'PROFILE_DECLARED_NOT_VERIFIED', runtime: 'NOT_VERIFIED', config: profile.configDefaults ? 'DEFAULTS_ONLY' : 'NOT_MODELLED' },
                ...(evidence ? { materialTable: evidence } : {}),
                ...(minecraftVersion ? { minecraftVersion } : {}) }
        });
        registry.diagnostics.push(...problems);
        return registry;
    } finally { fs.rmSync(folder, { recursive: true, force: true }); }
}

function renderCoverage(registry) {
    const coverage = coverageOf(registry);
    const table = (title, map) => ['', '## ' + title, '', '| 項目 | 數量 |', '| --- | ---: |', ...Object.entries(map).sort().map(([key, value]) => '| ' + key + ' | ' + value + ' |')];
    const lines = ['# Addon 覆蓋率：' + registry.provider_id, '',
        '- 來源：' + registry.source.repository + ' @ ' + registry.source.commit,
        '- 核心：' + registry.source.core.repository + ' @ ' + registry.source.core.commit,
        '- 物品 ' + coverage.items + '（其中本 Addon 註冊 ' + coverage.registeredItems + '、有顯示名稱 ' + coverage.namedItems + '）',
        '- 配方 ' + coverage.recipes,
        ...table('取得方式（一個物品可有多種）', coverage.acquisition), ...table('配方種類', coverage.recipeKinds),
        ...table('RecipeType', coverage.sourceTypes), ...table('材料參照來源', coverage.references),
        ...table('名稱語言', coverage.nameLocales), ...table('診斷', coverage.diagnostics), '', '## 診斷明細', ''];
    for (const value of registry.diagnostics) lines.push('- ' + value.code + ' ' + (value.itemId || value.reference || '') + '：' + value.message +
        (value.source?.line ? '（' + value.source.file + ':' + value.source.line + '）' : ''));
    return lines.join('\n') + '\n';
}

function main() {
    const option = name => process.argv.find(value => value.startsWith('--' + name + '='))?.slice(name.length + 3);
    const addon = option('addon'), sourceRoot = option('source-root'), coreRoot = option('core-root');
    if (!addon || !sourceRoot || !coreRoot) throw new Error('用法：addon-parse --addon=<id> --source-root=<Addon Git> --core-root=<Slimefun5 Git> [--minecraft-version=<v>] [--also=<其他 Addon registry.json,...>] [--out=<dir>]');
    const foreignIds = new Map((option('also')?.split(',') || []).flatMap(file => {
        const other = JSON.parse(fs.readFileSync(path.resolve(root, file), 'utf8'));
        return other.items.filter(item => item.registration).map(item => [item.id, other.provider_id]);
    }));
    const registry = parseAddon({ addon, sourceRoot: path.resolve(root, sourceRoot), coreRoot: path.resolve(root, coreRoot), minecraftVersion: option('minecraft-version'), foreignIds });
    const folder = path.resolve(option('out') || path.join(root, '開發資料', 'review'));
    const stem = path.join(folder, 'Addon ' + addon + '-' + new Date().toISOString().replace(/[:.]/g, '-'));
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(stem + '.json', JSON.stringify(registry, null, 2) + '\n', { flag: 'wx' });
    fs.writeFileSync(stem + '.md', renderCoverage(registry), { flag: 'wx' });
    console.log(JSON.stringify({ ...coverageOf(registry), registry: stem + '.json', report: stem + '.md' }, null, 2));
}

if (require.main === module) {
    try { main(); }
    catch (error) { console.error(error.message); process.exitCode = 1; }
}

module.exports = { parseAddon, renderCoverage };
