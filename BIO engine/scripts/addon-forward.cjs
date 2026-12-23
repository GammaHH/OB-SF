'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { loadSources, readTags, sha256 } = require('./lib/addon-forward-load.cjs');
const { readSF5ItemNames } = require('./lib/sf5-items-locale.cjs');

const root = path.join(__dirname, '..');
const modules = path.join(root, 'BIO 相關模組', 'Slimefun解析器模塊');
const { createVm } = require(path.join(modules, 'addon_vm.js'));
const { forwardProfiles } = require(path.join(modules, 'addon_forward_profiles.js'));
const { assemble } = require(path.join(modules, 'addon_forward_normalize.js'));
const { extractProcesses } = require(path.join(modules, 'addon_forward_processes.js'));

const UI_CALLS = /\.(drawBackground|addItem|addItemHandler|addMenuClickHandler|addMenuOpeningHandler|addMenuCloseHandler|setTheme|setProgressBar|getPluginManager|getScheduler|addPlayerInventoryClickHandler)\b/;

const byKey = (list, key) => list.reduce((counts, entry) => ({ ...counts, [key(entry)]: (counts[key(entry)] || 0) + 1 }), {});
const table = (head, rows) => ['| ' + head.join(' | ') + ' |', '| ' + head.map(() => '---').join(' | ') + ' |',
    ...rows.map(row => '| ' + row.map(value => String(value ?? '').replace(/\|/g, '\\|')).join(' | ') + ' |')].join('\n');

function languageNames(repository, commit, locale) {
    const result = spawnSync('git', ['-C', repository, 'show', commit + ':src/main/resources/languages/' + locale + '/items.yml'],
        { windowsHide: true, maxBuffer: 1 << 26 });
    return result.status === 0 ? readSF5ItemNames(result.stdout.toString('utf8')) : new Map();
}

function vanillaNames(file) {
    const data = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    return new Map(Object.entries(data).flatMap(([key, value]) => {
        const match = /^(?:item|block)\.minecraft\.([a-z0-9_]+)$/.exec(key);
        return match ? [[match[1], value]] : [];
    }));
}

function build({ addon, repositories, snapshotFile, materialFile, tagRoot, coreLanguage }) {
    const profile = forwardProfiles[addon];
    if (!profile) throw new Error('未知的附屬：' + addon);
    const sources = loadSources(profile, repositories);
    const vanilla = vanillaNames(materialFile);
    const materials = new Set([...vanilla.keys()].map(name => 'minecraft:' + name));
    const vm = createVm({ sources, profile, materials, sinks: profile.sinks, observe: profile.observe || [],
        tags: readTags(tagRoot, Object.values(profile.tagCalls || {})) });
    vm.run(profile.entry.type, profile.entry.method);

    const snapshotBytes = snapshotFile ? fs.readFileSync(snapshotFile) : null;
    const snapshot = snapshotBytes ? JSON.parse(snapshotBytes.toString('utf8')) : null;
    const pluginName = profile.pluginName;
    const foreignIds = new Map((snapshot?.items || []).filter(item => item.addon !== pluginName && item.addon !== 'Slimefun')
        .map(item => ['slimefun:' + item.id, item.addon.toLowerCase()]));
    const locales = ['zh-CN', 'en'];
    const names = new Map(locales.map(locale => [locale, languageNames(repositories.addon, profile.commit, locale)]));
    const assembled = assemble({ events: vm.events, profile: { ...profile, locales }, source: { repository: profile.repository, commit: profile.commit, pluginName },
        coreIds: vm.coreItemIds(), foreignIds, names, snapshot, diagnostics: [] });
    const processing = extractProcesses({ vm, profile, snapshot });

    const coreNames = coreLanguage ? readSF5ItemNames(fs.readFileSync(coreLanguage, 'utf8')) : new Map();
    const addonItems = new Map(assembled.items.map(entry => [entry.id, entry]));
    const zhTw = id => {
        if (!id) return null;
        const bare = id.slice(id.indexOf(':') + 1);
        if (id.startsWith('minecraft:')) return vanilla.get(bare) || null;
        return addonItems.has(id) || foreignIds.has(id) ? null : coreNames.get(bare) || null;
    };
    const referenced = new Set(assembled.items.map(entry => entry.id));
    for (const item of assembled.items) for (const recipe of item.recipes) recipe.ingredients.forEach(value => referenced.add(value.id));
    for (const process of processing.processes) {
        if (process.machine) referenced.add(process.machine);
        for (const value of [...process.inputs, ...process.outputs]) if (value.id) referenced.add(value.id);
    }
    const localization = [...referenced].sort().map(id => {
        const bare = id.slice(id.indexOf(':') + 1);
        const own = addonItems.get(id);
        const approved = zhTw(id);
        return { id, provider: id.startsWith('minecraft:') ? 'minecraft' : own ? profile.providerId : foreignIds.get(id) || 'slimefun5',
            zhTw: approved, zhCn: own ? names.get('zh-CN').get(bare) || null : null, en: own ? names.get('en').get(bare) || null : null,
            status: approved ? 'APPROVED_ZH_TW' : 'NEEDS_REVIEW' };
    });

    const parity = profile.jar ? ['JAR_SOURCE_PARITY_VERIFIED'] : [];
    for (const item of assembled.items) for (const recipe of item.recipes) recipe.evidence = [...recipe.evidence, ...parity];
    const processes = processing.processes.map(process => ({ ...process,
        evidence: [...(process.evidence || ['SOURCE_VERIFIED']), ...parity], execution: 'NOT_VERIFIED' }));
    const diagnostics = [...assembled.diagnostics, ...vm.diagnostics.filter(entry => !(entry.code === 'UNEVALUATED_STATEMENT' && UI_CALLS.test(entry.message)))];
    return {
        schema: 'OB-SF Addon Forward Candidate 1',
        addon: profile.providerId,
        inputs: {
            sources: sources.map(entry => ({ layer: entry.layer, name: entry.name, commit: entry.commit, astSha256: entry.sha256 })),
            snapshot: snapshotBytes ? { file: path.basename(snapshotFile), sha256: sha256(snapshotBytes) } : null,
            jar: profile.jar || null,
            configReads: Object.fromEntries(vm.configReads)
        },
        items: assembled.items,
        processes,
        holds: processing.holds,
        delegated: processing.delegated,
        reconciliation: assembled.reconciliation,
        localization,
        diagnostics
    };
}

function report(result) {
    const items = result.items;
    const recipes = items.flatMap(item => item.recipes);
    const registry = result.reconciliation.filter(entry => entry.status !== 'NOT_IN_SNAPSHOT');
    const count = status => result.reconciliation.filter(entry => entry.status === status).length;
    const review = result.localization.filter(entry => entry.status !== 'APPROVED_ZH_TW');
    const machines = [...new Set(result.processes.map(process => process.machine || process.recipeType))].sort();
    return [
        '# ' + result.addon + ' 覆蓋率與證據報告',
        '',
        '## 分母與結果',
        '',
        table(['項目', '數量'], [
            ['實機註冊物品（獨立分母）', registry.length],
            ['靜態解析物品', items.length],
            ['靜態解析註冊配方', recipes.length],
            ['與實機註冊一致', count('MATCH')],
            ['與實機註冊不一致', count('MISMATCH')],
            ['實機有、原始碼未解析', count('MISSING_FROM_SOURCE')],
            ['加工配方／機器流程', result.processes.length],
            ['HOLD（含非配方與環境依賴）', result.holds.length],
            ['沿用核心執行器的裝置', result.delegated.length],
            ['待審中文名稱', review.length]
        ]),
        '',
        '## 證據層級',
        '',
        table(['層級', '註冊配方', '加工流程'], ['SOURCE_VERIFIED', 'JAR_SOURCE_PARITY_VERIFIED', 'REGISTRATION_VERIFIED', 'REGISTRATION_DERIVED', 'EXECUTION_VERIFIED'].map(level => [level,
            recipes.filter(recipe => recipe.evidence.includes(level)).length,
            result.processes.filter(process => process.evidence.includes(level)).length])),
        '',
        '加工流程沒有任何一筆取得 EXECUTION_VERIFIED；實機註冊快照不含機器加工配方。',
        '',
        '## 加工流程（依裝置）',
        '',
        table(['裝置', '機制', '筆數'], machines.map(machine => {
            const list = result.processes.filter(process => (process.machine || process.recipeType) === machine);
            return [machine, [...new Set(list.map(process => process.mechanism))].join(', '), list.length];
        })),
        '',
        '## HOLD',
        '',
        table(['代碼', '裝置', '原因'], result.holds.map(hold => [hold.code, hold.machine, hold.reason])),
        '',
        '## 沿用核心執行器（跨 Provider 對帳）',
        '',
        table(['裝置', '核心類別', '覆寫方法', '設定'], result.delegated.map(entry => [entry.machine, entry.coreClass, entry.overrides.join(', '), JSON.stringify(entry.settings)])),
        '',
        '## 診斷',
        '',
        table(['代碼', '筆數'], Object.entries(byKey(result.diagnostics, entry => entry.code))),
        '',
        '## 待審中文名稱',
        '',
        table(['ID', 'Provider', 'zh-CN 參考', 'en 參考'], review.map(entry => [entry.id, entry.provider, entry.zhCn, entry.en])),
        ''
    ].join('\n');
}

function main(argv) {
    const options = Object.fromEntries(argv.map(argument => {
        const match = /^--([a-z-]+)=(.*)$/.exec(argument);
        if (!match) throw new Error('參數格式應為 --名稱=值：' + argument);
        return [match[1], match[2]];
    }));
    for (const name of ['addon', 'sources', 'core-root', 'out']) if (!options[name]) throw new Error('缺少 --' + name);
    const profile = forwardProfiles[options.addon];
    if (!profile) throw new Error('未知的附屬：' + options.addon);
    const clone = name => path.join(options.sources, name.split('/').at(-1));
    const repositories = { addon: clone(profile.repository), core: options['core-root'] };
    for (const library of profile.libraries) repositories[library.name] = clone(library.repository);
    const result = build({ addon: options.addon, repositories, snapshotFile: options.snapshot || null,
        materialFile: path.join(root, '..', '參考資料', 'Minecraft', 'zh_tw.json'),
        tagRoot: path.join(root, '..', '參考資料', 'Minecraft', 'tags'),
        coreLanguage: options['core-language'] || null });
    fs.mkdirSync(options.out, { recursive: true });
    const json = path.join(options.out, options.addon + '.candidates.json');
    const markdown = path.join(options.out, options.addon + '.report.md');
    fs.writeFileSync(json, JSON.stringify(result, null, 1) + '\n');
    fs.writeFileSync(markdown, report(result));
    console.log(JSON.stringify({ addon: result.addon, items: result.items.length, processes: result.processes.length,
        holds: result.holds.length, reconciliation: byKey(result.reconciliation, entry => entry.status), candidates: json, report: markdown }));
}

if (require.main === module) main(process.argv.slice(2));

module.exports = { build, report };
