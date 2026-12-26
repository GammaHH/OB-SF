'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { parseOptions } = require('./lib/cli-options.cjs');
const { spawnSync } = require('node:child_process');
const { loadSources, readTags, sha256 } = require('./lib/addon-forward-load.cjs');
const { readSF5ItemNames } = require('./lib/sf5-items-locale.cjs');

const root = path.join(__dirname, '..');
const modules = path.join(root, 'BIO 相關模組', 'Slimefun解析器模塊');
const { createVm } = require(path.join(modules, 'addon_vm.js'));
const { loadAdapters } = require(path.join(modules, 'addon_forward_adapters.js'));
const { readBundle, bindBundle, expectationHead, registrationsSha256, bundleIdentity, bindConfig } = require(path.join(modules, 'addon_forward_evidence.js'));
const { assemble, bindSnapshot } = require(path.join(modules, 'addon_forward_normalize.js'));
const { extractProcesses, methodHash } = require(path.join(modules, 'addon_forward_processes.js'));
const { extractCoreRoutes, coreLocks, MULTIBLOCK_TAGS } = require(path.join(modules, 'addon_core_routes.js'));

const { profiles: forwardProfiles, adapters } = loadAdapters();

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

function bindParity(profile, jarFile, parityFile) {
    const failures = [];
    let level = null, notPackaged = [];
    if (!profile.jar) return { bound: false, failures: ['設定檔未鎖定 JAR'] };
    if (profile.jar.commit !== profile.commit) failures.push('比對證據的原始碼版本與解析版本不同');
    if (!jarFile || !fs.existsSync(jarFile) || sha256(fs.readFileSync(jarFile)) !== profile.jar.sha256) failures.push('未提供相符的安裝 JAR');
    const bytes = parityFile && fs.existsSync(parityFile) ? fs.readFileSync(parityFile) : null;
    const accepted = [profile.jar.parityEvidenceSha256, profile.jar.structuralParitySha256].filter(Boolean);
    if (!bytes || !accepted.includes(sha256(bytes))) failures.push('未提供相符的比對證據');
    else if (sha256(bytes) === profile.jar.structuralParitySha256) {
        const evidence = JSON.parse(bytes.toString('utf8'));
        if (evidence.schema !== 'OB-SF Addon Parity 1' || evidence.verdict !== 'STRUCTURAL_MATCH' || evidence.addon !== profile.providerId ||
            evidence.commit !== profile.commit || evidence.jarSha256 !== profile.jar.sha256) failures.push('比對證據的結論或身分與設定檔不符');
        else {
            notPackaged = evidence.files.filter(entry => entry.status === 'NOT_PACKAGED').map(entry => entry.file);
            level = evidence.files.length && evidence.files.every(entry => ['MATCH', 'NOT_PACKAGED'].includes(entry.status)) ? 'JAR_SOURCE_PARITY_VERIFIED' : 'JAR_SOURCE_PARITY_PARTIAL';
        }
    }
    return failures.length ? { bound: false, failures } : { bound: true, failures, level: level || 'JAR_SOURCE_PARITY_PARTIAL', notPackaged };
}

function referencedIds(items, processes, constructions = [], routes = []) {
    const found = new Set(items.map(entry => entry.id));
    const add = value => {
        if (!value) return;
        if (value.id) found.add(value.id);
        for (const choice of value.choices || []) add(choice);
        for (const other of value.acceptsAlso || []) found.add(other);
    };
    for (const recipe of items.flatMap(item => item.recipes)) {
        if (recipe.machineId) found.add(recipe.machineId);
        add(recipe.product);
        recipe.ingredients.forEach(add);
        (recipe.slots || []).forEach(add);
    }
    for (const process of processes) {
        if (process.machine) found.add(process.machine);
        [...process.inputs, ...process.outputs, ...(process.slots || [])].forEach(add);
    }
    for (const cell of constructions.flatMap(entry => entry.cells)) found.add(cell.block);
    for (const route of routes) [...route.inputs, ...route.outputs, ...route.machines].forEach(add);
    return found;
}

function readStackSizes(profile, folder) {
    const file = profile.materialTable?.stackSizes;
    if (!file) return null;
    const data = JSON.parse(fs.readFileSync(path.join(folder, file), 'utf8'));
    if (data.minecraftVersion !== profile.minecraftVersion || data.source.jarSha256 !== profile.materialTable.serverJarSha256) throw new Error('堆疊上限表與設定檔鎖定的伺服器版本不符');
    return new Map(Object.entries(data.sizes).map(([name, size]) => ['minecraft:' + name, size]));
}

function build({ addon, repositories, snapshotFile, bundleDirectory = null, pluginsRoot = null, materialFile, tagRoot, coreLanguage, jarFile, parityFile,
    registry = { profiles: forwardProfiles, adapters }, loaded = null, locks = coreLocks }) {
    if (snapshotFile && bundleDirectory) throw new Error('--snapshot 與 --bundle 只能擇一');
    const profile = registry.profiles[addon];
    if (!profile) throw new Error('未知的附屬：' + addon);
    const sources = loaded || loadSources(profile, repositories);
    const vanilla = vanillaNames(materialFile);
    const materials = new Set([...vanilla.keys()].map(name => 'minecraft:' + name));
    const tags = readTags(tagRoot, Object.values(profile.tagCalls || {}));
    const vm = createVm({ sources, profile, materials, sinks: profile.sinks, observe: profile.observe || [],
        stackSizes: readStackSizes(profile, path.dirname(materialFile)),
        tags });
    vm.run(profile.entry.type, profile.entry.method);

    const snapshotBytes = snapshotFile ? fs.readFileSync(snapshotFile) : null;
    const bundle = bundleDirectory ? readBundle(bundleDirectory) : null;
    const snapshot = bundle ? bundle.registry : snapshotBytes ? JSON.parse(snapshotBytes.toString('utf8')) : null;
    const pluginName = profile.pluginName;
    const snapshotBinding = bundle ? bindBundle(bundle, profile) : bindSnapshot(snapshot, profile.snapshotEnvironment);
    const configBinding = pluginsRoot || profile.configFiles ? bindConfig(profile, pluginsRoot) : null;
    const parityBinding = bindParity(profile, jarFile, parityFile);
    const foreignIds = new Map((snapshot?.items || []).filter(item => item.addon !== pluginName && item.addon !== 'Slimefun')
        .map(item => ['slimefun:' + item.id, item.addon.toLowerCase()]));
    const locales = profile.locales;
    const names = new Map(locales.map(locale => [locale, languageNames(repositories.addon, profile.commit, locale)]));
    const assembled = assemble({ events: vm.events, profile: { ...profile, locales }, source: { repository: profile.repository, commit: profile.commit, pluginName },
        coreIds: vm.coreItemIds(), foreignIds, names, snapshot, snapshotBound: snapshotBinding.bound, diagnostics: [] });
    const processing = extractProcesses({ vm, profile, adapter: registry.adapters[addon] || null, tags, snapshot: snapshotBinding.bound ? snapshot : null, materials,
        itemIds: new Set([...vm.coreItemIds(), ...foreignIds.keys(), ...assembled.items.map(entry => entry.id)]) });

    const parity = record => (parityBinding.bound && !parityBinding.notPackaged.includes(record.source?.file) ? [parityBinding.level] : []);
    for (const item of assembled.items) for (const recipe of item.recipes) recipe.evidence = [...recipe.evidence, ...parity(recipe)];
    const { constructions, coreDerived } = extractCoreRoutes({ vm, profile, items: assembled.items, processes: processing.processes, snapshot: snapshotBinding.bound ? snapshot : null,
        blockTags: () => readTags(tagRoot, MULTIBLOCK_TAGS.map(name => 'block/' + name)), methodHash, locks });
    const matched = new Set(assembled.reconciliation.filter(entry => entry.status === 'MATCH').map(entry => entry.id));
    for (const entry of constructions.entries) entry.evidence = [...entry.evidence, ...(matched.has(entry.itemId) ? ['REGISTRATION_VERIFIED'] : []), ...parity(entry)];

    const coreNames = coreLanguage ? readSF5ItemNames(fs.readFileSync(coreLanguage, 'utf8')) : new Map();
    const addonItems = new Map(assembled.items.map(entry => [entry.id, entry]));
    const zhTw = id => {
        if (!id) return null;
        const bare = id.slice(id.indexOf(':') + 1);
        if (id.startsWith('minecraft:')) return vanilla.get(bare) || null;
        return addonItems.has(id) || foreignIds.has(id) ? null : coreNames.get(bare) || null;
    };
    const referenced = referencedIds(assembled.items, processing.processes, constructions.entries, coreDerived.routes);
    const localization = [...referenced].sort().map(id => {
        const bare = id.slice(id.indexOf(':') + 1);
        const own = addonItems.get(id);
        const approved = zhTw(id);
        return { id, provider: id.startsWith('minecraft:') ? 'minecraft' : own ? profile.providerId : foreignIds.get(id) || 'slimefun5',
            zhTw: approved, zhCn: own ? names.get('zh-CN')?.get(bare) || null : null, en: own ? names.get('en')?.get(bare) || null : null,
            status: approved ? 'APPROVED_ZH_TW' : 'NEEDS_REVIEW' };
    });

    const processes = processing.processes.map(process => ({ ...process,
        evidence: [...(process.evidence || ['SOURCE_VERIFIED']), ...parity(process)], execution: 'NOT_VERIFIED' }));
    const diagnostics = [...assembled.diagnostics, ...vm.diagnostics.filter(entry => !(entry.code === 'UNEVALUATED_STATEMENT' && UI_CALLS.test(entry.message)))];
    return {
        schema: 'OB-SF Addon Forward Candidate 1',
        addon: profile.providerId,
        inputs: {
            sources: sources.map(entry => ({ layer: entry.layer, name: entry.name, commit: entry.commit, astSha256: entry.sha256 })),
            snapshot: snapshotBytes ? { file: path.basename(snapshotFile), sha256: sha256(snapshotBytes) } : null,
            ...(bundle ? { bundle: { directory: path.basename(bundleDirectory), ...bundleIdentity(bundle) } } : {}),
            jar: profile.jar || null,
            providerJars: Object.fromEntries(Object.values(profile.crossMachines || {}).map(cross => [cross.providerJar.plugin, cross.providerJar.sha256])),
            binding: { snapshot: snapshotBinding, parity: parityBinding,
                ...(configBinding ? { config: configBinding } : {}),
                snapshotAddonJar: snapshotBinding.bound && bundle ? '匯出包 manifest 記錄了擷取當時的附屬 JAR 雜湊，且與鎖定值相符；registry 本身不含 sessionId 與設定檔雜湊' : '快照未記錄附屬 JAR 雜湊，無法證明擷取當時的附屬 JAR；今日 JAR parity 不代表歷史身分或執行證明' },
            configReads: Object.fromEntries(vm.configReads)
        },
        registrations: assembled.registrations,
        items: assembled.items,
        processes,
        holds: processing.holds,
        delegated: processing.delegated,
        constructions,
        coreDerived,
        reconciliation: assembled.reconciliation,
        localization,
        recipeTypeKeys: [...new Set([...assembled.items.flatMap(item => item.recipes.map(recipe => recipe.sourceTypeKey)),
            ...processing.processes.map(process => process.recipeType).filter(Boolean)])].sort(),
        diagnostics
    };
}

function expectation(profile, registrations) {
    return { ...expectationHead(profile), registrations };
}

const serialiseExpectation = ({ registrations, ...head }) => JSON.stringify(head).slice(0, -1) + ',"registrations":[\n' + registrations.map(entry => JSON.stringify(entry)).join(',\n') + '\n]}\n';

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
        '## 引用的物品與裝置（依提供者）',
        '',
        table(['提供者', '不同 ID 數'], Object.entries(byKey(result.localization, entry => entry.provider)).sort()),
        '',
        ...(Object.entries(byKey(result.localization.filter(entry => !['minecraft', 'slimefun5', result.addon].includes(entry.provider)), entry => entry.provider)).sort()
            .flatMap(([provider]) => [provider + '：' + result.localization.filter(entry => entry.provider === provider).map(entry => entry.id).join('、'), ''])),
        'RecipeType 鍵（不是物品，不列入中文名稱）：' + result.recipeTypeKeys.join('、'),
        '',
        '## 證據層級',
        '',
        table(['層級', '註冊配方', '加工流程'], ['SOURCE_VERIFIED', 'JAR_SOURCE_PARITY_VERIFIED', 'JAR_SOURCE_PARITY_PARTIAL', 'REGISTRATION_VERIFIED', 'REGISTRATION_DERIVED', 'EXECUTION_VERIFIED'].map(level => [level,
            recipes.filter(recipe => recipe.evidence.includes(level)).length,
            result.processes.filter(process => process.evidence.includes(level)).length])),
        '',
        '加工流程沒有任何一筆取得 EXECUTION_VERIFIED；實機註冊快照不含機器加工配方。',
        'REGISTRATION_VERIFIED 只限已綁定快照所觀察到的註冊內容。' + result.inputs.binding.snapshotAddonJar + '。',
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
        table(['裝置', '執行器類別', '覆寫方法', '設定', '限制'], result.delegated.map(entry => [entry.machine, entry.coreClass, entry.overrides.join(', '), JSON.stringify(entry.settings), (entry.limits || []).join('；')])),
        '',
        '## 多方塊建造資訊（不是配方，也不是加工消耗）',
        '',
        table(['物品', '用途', '觸發格', '方塊（格位：方塊）', '消耗'], result.constructions.entries.map(entry => [entry.itemId, entry.role, entry.trigger.cell,
            entry.cells.map(cell => cell.index + ': ' + cell.block.slice(10)).join('、'), entry.consumption])),
        '',
        table(['未列入的結構', '代碼', '原因'], result.constructions.holds.map(hold => [hold.itemId, hold.code, hold.reason])),
        '',
        '## 核心電動機器衍生路線（依核心分派規則推導，未經實機驗證）',
        '',
        '機器欄只含核心與本附屬的機器。核心也會派發給其他附屬中識別碼相同的機器，由 `scripts/lib/addon-core-links.cjs` 依各附屬宣告的機器關聯，不複製配方。',
        '',
        table(['產物', '材料', '來源設備', '機器（ticks）'], result.coreDerived.routes.map(route => [route.outputs.map(entry => entry.id + ' ×' + entry.qty).join('、'),
            route.inputs.map(entry => entry.id + ' ×' + entry.qty).join('、'), route.derivedFrom.map(origin => origin.sourceMachine).join('、'),
            route.machines.map(target => target.id + (target.ticks === undefined ? '' : ' (' + target.ticks + ')')).join('、')])),
        '',
        table(['本附屬提供的核心類機器', '識別碼', '速度', '每 tick 耗電', '輸入格'], result.coreDerived.providedMachines.map(entry => [entry.id, entry.machineIdentifier, entry.speed, entry.energyPerTick, entry.inputSlots])),
        '',
        table(['未推導的來源', '代碼', '原因'], result.coreDerived.holds.map(hold => [hold.itemId || hold.group, hold.code, hold.reason])),
        '',
        table(['通用規則', '機器', '適用配方數', '排除'], result.coreDerived.generalRules.map(rule => [rule.rule, rule.machine || rule.machines.join('、'), rule.applicableRecipeIds?.length ?? '—', rule.excluded.length])),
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
    const options = parseOptions(argv, ['addon', 'sources', 'core-root', 'out', 'snapshot', 'bundle', 'plugins-root', 'core-language', 'jar', 'parity']);
    for (const name of ['addon', 'sources', 'core-root', 'out']) if (!options[name]) throw new Error('缺少 --' + name);
    const profile = forwardProfiles[options.addon];
    if (!profile) throw new Error('未知的附屬：' + options.addon);
    if (options.snapshot && options.bundle) throw new Error('--snapshot 與 --bundle 只能擇一');
    const clone = name => path.join(options.sources, name.split('/').at(-1));
    const repositories = { addon: clone(profile.repository), core: options['core-root'] };
    for (const library of profile.libraries) repositories[library.name] = clone(library.repository);
    const { registrations, ...result } = build({ addon: options.addon, repositories, snapshotFile: options.snapshot || null, bundleDirectory: options.bundle || null, pluginsRoot: options['plugins-root'] || null,
        materialFile: path.join(root, '..', '參考資料', 'Minecraft', 'zh_tw.json'),
        tagRoot: path.join(root, '..', '參考資料', 'Minecraft', 'tags'),
        coreLanguage: options['core-language'] || null, jarFile: options.jar || null, parityFile: options.parity || null });
    fs.mkdirSync(options.out, { recursive: true });
    const json = path.join(options.out, options.addon + '.candidates.json');
    const markdown = path.join(options.out, options.addon + '.report.md');
    fs.writeFileSync(json, JSON.stringify(result, null, 1) + '\n');
    fs.writeFileSync(markdown, report(result));
    fs.writeFileSync(path.join(options.out, options.addon + '.expected.json'), serialiseExpectation(expectation(profile, registrations)));
    console.log(JSON.stringify({ addon: result.addon, items: result.items.length, processes: result.processes.length,
        holds: result.holds.length, reconciliation: byKey(result.reconciliation, entry => entry.status), candidates: json, report: markdown }));
}

if (require.main === module) main(process.argv.slice(2));

module.exports = { build, report, expectation, referencedIds, bindParity };
