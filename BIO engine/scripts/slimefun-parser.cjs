#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { sourceProfiles, normalizeSlimefunAST, renderManifest } = require('../BIO 相關模組/Slimefun解析器模塊/slimefun_parser');
const { readSF5ItemNames } = require('./lib/sf5-items-locale.cjs');
const { validateSnapshot, compareRegistry } = require('./lib/sf5-registry-runtime.cjs');
const root = path.resolve(__dirname, '..', "..");
const option = name => process.argv.find(value => value.startsWith('--' + name + '='))?.slice(name.length + 3);
function git(sourceRoot, args) {
    const run = spawnSync('git', ['-C', sourceRoot, ...args], { encoding: 'utf8', windowsHide: true });
    if (run.error || run.signal || run.status !== 0) throw new Error(run.error?.message || run.stderr || 'Git 未完成');
    return run.stdout.trim();
}
function scanJava(sourceRoot, profile, provider, astPath) {
    const runAST = directory => spawnSync(option('java') || 'java',
        ['-Dfile.encoding=UTF-8', path.join(__dirname,'java','SlimefunAst.java'), directory, astPath],
        { stdio: 'inherit', windowsHide: true });
    if (provider === 'slimefun4') return runAST(path.join(sourceRoot, profile.sourcePrefix));

    
    const temporaryRoot = fs.realpathSync(os.tmpdir());
    const snapshot = fs.mkdtempSync(path.join(temporaryRoot, 'obsf-sf5-java-'));
    try {
        const archive = path.join(snapshot, 'source.tar');
        git(sourceRoot, ['archive', '--format=tar', '--output=' + archive, profile.commit, '--', profile.sourcePrefix]);
        const unpack = spawnSync(process.platform === 'win32' ? 'tar.exe' : 'tar',
            ['-xf', archive, '-C', snapshot], { stdio: 'inherit', windowsHide: true });
        if (unpack.error || unpack.signal || unpack.status !== 0) throw new Error(unpack.error?.message || 'SF5 原始碼快照解壓失敗');
        return runAST(path.join(snapshot, profile.sourcePrefix));
    } finally {
        const resolved = fs.realpathSync(snapshot);
        if (resolved === snapshot && path.dirname(resolved) === temporaryRoot && path.basename(resolved).startsWith('obsf-sf5-java-'))
            fs.rmSync(resolved, { recursive: true, force: true });
    }
}
function checkedSource() {
    const sourceRoot = path.resolve(root, option('source-root') || '');
    if (!option('source-root')) throw new Error('請提供 --source-root=<Slimefun Git 資料夾>');
    const selected = option('source');
    const provider = selected === 'slimefun' ? 'slimefun4' : selected || Object.keys(sourceProfiles).find(id => {
        const probe = path.join(sourceRoot, sourceProfiles[id].sourcePrefix,
            'io/github/thebusybiscuit', id, 'implementation/SlimefunItems.java');
        return fs.existsSync(probe);
    });
    if (!Object.hasOwn(sourceProfiles, provider || '')) throw new Error('無法辨識來源資料夾。請指定 Slimefun4 或 Slimefun5 的 Git 根目錄');
    const profile = sourceProfiles[provider];
    const top = git(sourceRoot, ['rev-parse', '--show-toplevel']);
    if (fs.realpathSync(top) !== fs.realpathSync(sourceRoot)) throw new Error('--source-root 必須是 Git 根目錄');
    if (provider === 'slimefun4') {
        if (git(sourceRoot, ['rev-parse','HEAD']) !== profile.commit) throw new Error('來源不是鎖定 commit：' + profile.commit);
        if (git(sourceRoot, ['status','--porcelain','--untracked-files=normal'])) throw new Error('來源 checkout 有修改／未追蹤檔案，請使用乾淨的鎖定來源');
    } else {
        try { git(sourceRoot, ['cat-file', '-e', profile.commit + ':' + profile.sourcePrefix]); }
        catch { throw new Error('此 Git 資料夾缺少 SF5 v5.3.3 固定來源：' + profile.commit); }
    }
    return { provider, profile, sourceRoot };
}
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const sf5TagDirectory = 'core/src/main/resources/tags';

function loadTagDirectory(directory, prefix) {
    const result = {};
    if (!fs.existsSync(directory)) return result;
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
        const bytes = fs.readFileSync(path.join(directory, entry.name));
        const parsed = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''));
        if (!Array.isArray(parsed?.values)) continue;
        const key = entry.name.slice(0, -'.json'.length);
        result[key] = { values: parsed.values, file: prefix + '/' + entry.name, sha256: sha256(bytes) };
    }
    return result;
}

function loadSF5ResourceTags(sourceRoot, commit) {
    const result = {};
    const names = git(sourceRoot, ['ls-tree', '--name-only', commit + ':' + sf5TagDirectory])
        .split(/\r?\n/).filter(name => name.endsWith('.json'));
    if (!names.length) throw new Error('固定版本缺少 SF5 Resource Tags：' + commit);
    for (const name of names) {
        const file = sf5TagDirectory + '/' + name;
        const show = spawnSync('git', ['-C', sourceRoot, 'show', commit + ':' + file], { windowsHide: true });
        if (show.error || show.signal || show.status !== 0 || !show.stdout?.length)
            throw new Error('無法讀取 SF5 Resource Tag：' + file);
        const parsed = JSON.parse(show.stdout.toString('utf8').replace(/^\uFEFF/, ''));
        if (!Array.isArray(parsed?.values)) throw new Error('SF5 Resource Tag 缺少 values 陣列：' + file);
        const key = name.slice(0, -'.json'.length).toUpperCase();
        if (Object.hasOwn(result, key)) throw new Error('SF5 Resource Tag 名稱重複：' + file);
        result[key] = { values: parsed.values, file, commit, sha256: sha256(show.stdout) };
    }
    return result;
}

function loadExistingAST(relative) {
    if (option('source-root') || option('source') || option('java'))
        throw new Error('--from-run 已指定來源，請勿同時指定 --source-root、--source 或 --java');
    const runsRoot = fs.realpathSync(path.join(root, '開發資料/review/parser-runs'));
    const requested = path.resolve(root, relative);
    const directory = fs.realpathSync(requested);
    if (requested !== directory || path.dirname(directory) !== runsRoot)
        throw new Error('--from-run 需指向 parser-runs 下的既有實際批次資料夾');
    const previous = JSON.parse(fs.readFileSync(path.join(directory, 'Normalized Recipes.json'),'utf8'));
    const provider = previous.provider_id;
    const profile = Object.hasOwn(sourceProfiles, provider) ? sourceProfiles[provider] : null;
    if (!profile || previous.source?.repository !== profile.repository || previous.source.commit !== profile.commit ||
        previous.source.sourcePrefix !== profile.sourcePrefix)
        throw new Error('舊批次的來源與 Parser 支援版本不符');
    const bytes = fs.readFileSync(path.join(directory, 'Java AST.json'));
    const ast = JSON.parse(bytes.toString('utf8'));
    if (ast.schema !== 'OB-SF Java AST V1' || !Array.isArray(ast.classes) ||
        ast.files !== previous.stats?.parsedJavaFiles || !Array.isArray(ast.registrations) ||
        ast.registrations.length !== previous.stats?.registrations ||
        (previous.astSHA256 && sha256(bytes) !== previous.astSHA256))
        throw new Error('Java AST 與原批次紀錄不符');
    const { sf5ResourceTags, sf5ResourceTagsSHA256 } = previous;
    if (provider === 'slimefun5') {
        if (ast.subclassEffectsVersion !== 1 || ast.classes.some(cls =>
            !Array.isArray(cls?.methods) || !Array.isArray(cls.initializerEffects) || !Array.isArray(cls.constructors) ||
            cls.methods.some(method => !Array.isArray(method?.effects) || typeof method.delegatesToSuper !== 'boolean') ||
            cls.constructors.some(ctor => !Array.isArray(ctor?.effects))))
            throw new Error('舊批次缺少 SF5 子類別效果結構，請用 --source-root 重新完整 Parse');
        if (!sf5ResourceTags || !sf5ResourceTagsSHA256)
            throw new Error('舊批次缺少 SF5 Resource Tags 快照，請用 --source-root 重新完整 Parse');
        const tags = Object.entries(sf5ResourceTags);
        if (Array.isArray(sf5ResourceTags) || !tags.length || !previous.astSHA256 ||
            sha256(JSON.stringify(sf5ResourceTags)) !== sf5ResourceTagsSHA256 ||
            tags.some(([key, tag]) => tag?.commit !== profile.commit || !Array.isArray(tag.values) ||
                tag.file !== sf5TagDirectory + '/' + key.toLowerCase() + '.json' || !/^[a-f0-9]{64}$/.test(tag.sha256)))
            throw new Error('SF5 Resource Tags 快照與原批次紀錄不符，請用 --source-root 重新完整 Parse');
    }
    return { provider, profile, bytes, ast, directory, sf5ResourceTags, furnaceRuntimeSource: previous.furnaceRuntimeSource,
        registryRuntimeSource: previous.registryRuntimeSource, p4RegistrationEvidenceSource: previous.p4RegistrationEvidenceSource };
}

function main() {
    const fromRun = option('from-run');
    const input = fromRun ? loadExistingAST(fromRun) : checkedSource();
    const { provider, profile } = input;
    const reconciliation = option('p4-reconciliation');
    if (input.p4RegistrationEvidenceSource !== undefined && !reconciliation)
        throw new Error('原批次使用 P4 註冊證據，請重新提供 --p4-reconciliation');
    const registryOption = option('registry-runtime');
    const jarOption = option('registry-sf5-jar');
    if (Boolean(registryOption) !== Boolean(jarOption) || (registryOption && provider !== 'slimefun5')) {
        throw new Error('SF5 執行期對照需要同時提供 --registry-runtime 與 --registry-sf5-jar');
    }
    const registryBytes = registryOption ? fs.readFileSync(path.resolve(root, registryOption)) : null;
    if (input.registryRuntimeSource && (!registryBytes || input.registryRuntimeSource.sha256 !== sha256(registryBytes))) {
        throw new Error('原批次使用 SF5 Registry 證據，請重新提供相同的 --registry-runtime 快照');
    }
    const runtimeRegistry = registryBytes ? validateSnapshot(JSON.parse(registryBytes.toString('utf8').replace(/^\uFEFF/, '')), {
        minecraftVersion: option('minecraft-version'), sourceCommit: profile.commit,
        jarSha256: sha256(fs.readFileSync(path.resolve(root, jarOption)))
    }) : null;
    const furnaceOption = option('furnace-runtime');
    if (furnaceOption && provider !== 'slimefun5') throw new Error('--furnace-runtime 目前支援 SF5');
    if (input.furnaceRuntimeSource && !furnaceOption) throw new Error('原批次使用電爐執行期快照，請重新提供 --furnace-runtime');
    const furnaceBytes = furnaceOption ? fs.readFileSync(path.resolve(root, furnaceOption)) : null;
    const furnaceRuntime = furnaceBytes ? JSON.parse(furnaceBytes.toString('utf8').replace(/^\uFEFF/, '')) : undefined;
    if (furnaceBytes && !furnaceRuntime) throw new Error('電爐執行期快照內容無效');
    const sf5ResourceTags = provider === 'slimefun5' ?
        (fromRun ? input.sf5ResourceTags : loadSF5ResourceTags(input.sourceRoot, profile.commit)) : undefined;
    const localeOption = option('locale-file');
    if (localeOption && provider !== 'slimefun5') throw new Error('--locale-file 目前支援 SF5 items.yml');
    const defaultLocale = provider === 'slimefun5' && input.sourceRoot
        ? path.join(input.sourceRoot, 'core/src/main/resources/languages/zh-TW/items.yml') : null;
    const locale = localeOption ? path.resolve(root, localeOption) :
        defaultLocale && fs.existsSync(defaultLocale) ? defaultLocale : null;
    const localeBytes = locale ? fs.readFileSync(locale) : null;
    const localizedNames = localeBytes ? readSF5ItemNames(localeBytes.toString('utf8')) : undefined;
    const minecraftLanguage = option('minecraft-language');
    if (minecraftLanguage && provider !== 'slimefun5') throw new Error('--minecraft-language 目前支援 SF5');
    const materialBytes = minecraftLanguage ? fs.readFileSync(path.resolve(root, minecraftLanguage)) : null;
    let modernMaterialIds, modernMaterialNames;
    if (materialBytes) {
        const language = JSON.parse(materialBytes.toString('utf8').replace(/^\uFEFF/, ''));
        modernMaterialIds = new Set(Object.keys(language).flatMap(key => {
            const match = /^(?:item|block)\.minecraft\.([a-z0-9_]+)$/.exec(key);
            return match && typeof language[key] === 'string' ? ['minecraft:' + match[1]] : [];
        }));
        if (!modernMaterialIds.size) throw new Error('Minecraft 語系檔找不到原版物品或方塊 ID');
        modernMaterialNames = new Map();
        for (const id of modernMaterialIds) {
            const key = id.slice('minecraft:'.length);
            const label = [language['item.minecraft.' + key], language['block.minecraft.' + key]]
                .find(value => typeof value === 'string' && value.trim());
            if (label) modernMaterialNames.set(id, label);
        }
    }
    const stamp = new Date().toISOString().replace(/[:.]/g,'-');
    const output = path.resolve(root, option('output') || '開發資料/review/parser-runs/' + (provider === 'slimefun5' ? 'slimefun5-' : 'slimefun-') + stamp);
    const relative = path.relative(root, output);
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) throw new Error('輸出必須位於專案內的全新資料夾');
    if (fs.existsSync(output)) throw new Error('輸出已存在，拒絕覆寫：' + output);
    fs.mkdirSync(output, { recursive: true });
    const astPath = path.join(output, 'Java AST.json');
    let bytes, ast;
    if (fromRun) {
        ({ bytes, ast } = input);
        fs.writeFileSync(astPath, bytes, { flag: 'wx' });
    } else {
        const run = scanJava(input.sourceRoot, profile, provider, astPath);
        if (run.error || run.signal || ![0,2].includes(run.status) || !fs.existsSync(astPath))
            throw new Error(run.error?.message || 'Java AST 未完成或未產生 artifact');
        bytes = fs.readFileSync(astPath);
        ast = JSON.parse(bytes.toString('utf8'));
    }
    const minecraftTagsRoot = minecraftLanguage ? path.join(path.dirname(path.resolve(root, minecraftLanguage)), 'tags') : null;
    const tagDefinitions = provider === 'slimefun5' ? {
        vanillaBlocks: minecraftTagsRoot ? loadTagDirectory(path.join(minecraftTagsRoot, 'block'), 'tags/block') : {},
        vanillaItems: minecraftTagsRoot ? loadTagDirectory(path.join(minecraftTagsRoot, 'item'), 'tags/item') : {},
        slimefunTags: sf5ResourceTags
    } : undefined;
    let registry = normalizeSlimefunAST(ast, profile, { localizedNames, modernMaterialIds, modernMaterialNames,
        minecraftVersion: option('minecraft-version'), tagDefinitions, furnaceRuntime, registryRuntime: runtimeRegistry });
    if (registryBytes) registry.registryRuntimeSource = { sha256: sha256(registryBytes), jarSha256: runtimeRegistry.jarSha256 };
    if (furnaceBytes) registry.furnaceRuntimeSource = { file: path.basename(furnaceOption), sha256: sha256(furnaceBytes),
        paperBuild: furnaceRuntime.paperBuild };
    if (localeBytes) registry.localizationSource = { locale: 'zh-TW', file: path.basename(locale), sha256: sha256(localeBytes) };
    if (materialBytes) registry.materialSource = {
        profile: 'modern-minecraft', file: path.basename(minecraftLanguage), sha256: sha256(materialBytes)
    };
    registry.astSHA256 = sha256(bytes);
    if (sf5ResourceTags) {
        registry.sf5ResourceTags = sf5ResourceTags;
        registry.sf5ResourceTagsSHA256 = sha256(JSON.stringify(sf5ResourceTags));
    }
    if (reconciliation) {
        const { integrateApprovedP4 } = require('./lib/sf5-p4-registration-evidence.cjs');
        registry = integrateApprovedP4(registry, path.resolve(root, reconciliation), localizedNames, input.p4RegistrationEvidenceSource);
    }
    if(option('armor-source')) {
        const expansion=require('./lib/armor-helper.cjs')(registry,ast,fs.readFileSync(option('armor-source')),localizedNames,modernMaterialNames);
        fs.writeFileSync(path.join(output,'ArmorDefinitions.json'),JSON.stringify(expansion,null,2),{flag:'wx'});
    }
    const json = path.join(output,'Normalized Recipes.json'), manifest = path.join(output,'Slimefun Recipe Manifest.md');
    fs.writeFileSync(json, JSON.stringify(registry,null,2) + '\n', { flag: 'wx' });
    fs.writeFileSync(manifest, renderManifest(registry), { flag: 'wx' });
    const fresh = JSON.parse(fs.readFileSync(json,'utf8'));
    if (fresh.registryFingerprint !== registry.registryFingerprint || fresh.astSHA256 !== registry.astSHA256 ||
        (sf5ResourceTags && (fresh.sf5ResourceTagsSHA256 !== registry.sf5ResourceTagsSHA256 ||
            sha256(JSON.stringify(fresh.sf5ResourceTags)) !== registry.sf5ResourceTagsSHA256)) ||
        !fs.statSync(manifest).size) throw new Error('Parser artifact 校驗失敗');
    if (runtimeRegistry) {
        const evidence = {
            file: 'SF5 Runtime Registry V1.json',
            sha256: sha256(registryBytes),
            jarSha256: runtimeRegistry.jarSha256,
            sourceFile: path.basename(registryOption)
        };
        const report = compareRegistry(fresh, runtimeRegistry, evidence);
        fs.writeFileSync(path.join(output, evidence.file), registryBytes, { flag: 'wx' });
        fs.writeFileSync(path.join(output, 'SF5 Runtime Registry Comparison.json'),
            JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
    }
    console.log(JSON.stringify({ provider, ...registry.stats, normalized: path.relative(root,json), manifest: path.relative(root,manifest),
        ...(fromRun ? { reusedAST: path.relative(root, input.directory) } : {}),
        sourceCommit: profile.commit, sourceRecipesReviewed: false },null,2));
    if (!registry.stats.recipes || registry.diagnostics.some(value => value.status === 'ERROR')) process.exitCode = 2;
}
try { main(); } catch(error) { console.error('ERROR: ' + error.message); process.exitCode=1; }
