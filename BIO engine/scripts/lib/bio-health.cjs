const path = require('node:path');
const reader = require('../../BIO 相關模組/搜尋介面模塊/bio_reader_v4');
const { buildDependencyIndex } = require('./bio-dependency-index.cjs');
const { checkDependencies, inspectPreferredDependencies } = require('./bio-dependency-check.cjs');
const { auditPreferred } = require('./bio-preferred-audit.cjs');
const { buildBIOInventory } = require('../../BIO 相關模組/MC解析器模塊/bio/bio_inventory');
const { parseMachineRecipeMappings, classifyMachineRecipe, providerRecords } = require('../../BIO 相關模組/MC解析器模塊/bio/machine_recipe_mapping');

const categories = Object.freeze({
    READ_ERROR: ['error', '無法讀取'],
    BROKEN_REFERENCE: ['error', '找不到的物品連結'],
    AMBIGUOUS_REFERENCE: ['error', '連結對應多份 BIO'],
    DUPLICATE_ID: ['error', '重複物品身分'],
    INVALID_IDENTITY: ['error', '身分欄位無效'],
    BLOCKED_CYCLE: ['error', '所有路線都被循環阻塞'],
    INVALID_RECIPE_ID: ['error', '來源配方 ID 無效或重複'],
    NO_VALID_RECIPE: ['warning', '沒有有效配方路線'],
    INVALID_PREFERRED: ['warning', 'Preferred 標記無效或重複'],
    MISSING_PREFERRED: ['warning', '多條路線但沒有 Preferred'],
    PARSE_DIAGNOSTIC: ['warning', '配方解析診斷'],
    PROVIDER_MISMATCH: ['warning', 'provider_id 與資料夾設定不符'],
    PREFERRED_CYCLE: ['warning', 'Preferred 循環（另有合法路線）'],
    STAGE_PREFERRED_CYCLE: ['warning', '階段 Preferred 循環'],
    BROKEN_IMAGE: ['warning', '圖片連結失效'],
    MACHINE_MAPPING: ['warning', '設備沒有唯一分類規則'],
    SHARED_ALIAS: ['info', '多份 BIO 共用 alias'],
    UNBUILT_ID: ['info', '尚未建立 BIO 的 ID'],
    NO_IMAGE: ['info', '沒有圖片'],
    ORPHAN: ['info', '沒有任何配方引用']
});

const imagePattern = /!\[\[([^\]|#]+\.(?:png|jpe?g|gif|webp|svg))(?:[|#][^\]]*)?\]\]|!\[[^\]]*\]\(\s*<?([^)>]+\.(?:png|jpe?g|gif|webp|svg))>?\s*\)/gi;
const external = '\u0000unresolved';
const routeNode = (file, index) => '\u0000' + file + '\u0000' + index;
const ownerOf = value => value.startsWith('\u0000') ? value.split('\u0000')[1] : value;

function collapse(cycle) {
    const owners = cycle.map(ownerOf);
    return owners.filter((value, index) => index === 0 || value !== owners[index - 1]);
}

function routeGroups(route, node, equipmentEdges) {
    const groups = route.ingredients.map(ingredient => ingredient.choices.map(choice => choice.target ?? external));
    if (route.machine) {
        groups.push([route.machine.target ?? external]);
        if (route.machine.target) equipmentEdges.add(JSON.stringify([node, route.machine.target]));
    }
    return groups;
}

function dependencyGraph(entries, onlySelected) {
    const graph = new Map([[external, []]]), equipmentEdges = new Set();
    for (const entry of entries) {
        if (onlySelected) {
            const route = entry.routes.find(value => value.selected);
            graph.set(entry.path, route ? routeGroups(route, entry.path, equipmentEdges) : []);
            continue;
        }
        graph.set(entry.path, entry.routes.length ? [entry.routes.map((_, index) => routeNode(entry.path, index))] : []);
        entry.routes.forEach((route, index) => {
            const node = routeNode(entry.path, index);
            graph.set(node, routeGroups(route, node, equipmentEdges));
        });
    }
    return checkDependencies(graph, equipmentEdges);
}

function analyzeCycles(entries, report) {
    const any = dependencyGraph(entries, false), selected = dependencyGraph(entries, true);
    const seen = new Set();
    function add(code, entry, cycle, details) {
        const members = collapse(cycle);
        const key = JSON.stringify([code, details.stage ?? null, [...new Set(members)].sort()]);
        if (seen.has(key)) return;
        seen.add(key);
        report(code, entry, members.join(' → '), { cycle: members, ...details });
    }
    for (const entry of entries) {
        const blocked = !any.resolved.has(entry.path);
        if (!blocked && selected.resolved.has(entry.path)) continue;
        const witness = (blocked ? any : selected).cycleFrom(entry.path);
        if (witness) add(blocked ? 'BLOCKED_CYCLE' : 'PREFERRED_CYCLE', entry, witness.cycle, { equipment: witness.equipment });
    }
    if (!entries.some(entry => entry.routes.some(route => route.preferredStages.length))) return;
    const byPath = new Map(entries.map(entry => [entry.path, entry]));
    function load(file, stage) {
        const routes = byPath.get(file)?.routes;
        if (!routes?.length) return null;
        const fallback = routes.find(route => route.selected);
        const staged = stage ? routes.filter(route => route.preferredStages.includes(stage)) : [];
        const route = staged.length === 1 ? staged[0] : fallback;
        const reference = value => ({ target: value.target, label: value.name });
        const groups = route.ingredients.map(ingredient => ({ kind: 'material', references: ingredient.choices.map(reference) }));
        if (route.machine) groups.push({ kind: 'equipment', references: [reference(route.machine)] });
        return { groups, recipeId: route.recipeId, override: route !== fallback };
    }
    for (const stage of ['early', 'mid', 'late']) for (const entry of entries) {
        const trace = inspectPreferredDependencies(entry.path, stage, load, { provisional: true });
        if (trace.hasOverride && !trace.ready && trace.witness && selected.resolved.has(entry.path))
            add('STAGE_PREFERRED_CYCLE', entry, trace.witness.cycle, { stage, equipment: trace.witness.equipment });
    }
}

function analyzeImages(documents, assets, report) {
    const paths = new Set(assets.map(value => value.normalize('NFC').toLowerCase()));
    const names = new Set([...paths].map(value => path.posix.basename(value)));
    for (const { entry, text } of documents) {
        const embeds = [...text.matchAll(imagePattern)].map(match => (match[1] || match[2]).trim());
        if (!embeds.length) report('NO_IMAGE', entry, '');
        for (const embed of embeds) {
            if (/^[a-z]+:\/\//i.test(embed)) continue;
            let target = embed;
            try { target = decodeURIComponent(embed); } catch { target = embed; }
            target = target.replace(/\\/g, '/').normalize('NFC').toLowerCase();
            const relative = path.posix.join(path.posix.dirname(entry.path).toLowerCase(), target);
            if (!(target.includes('/') ? paths.has(target) || paths.has(relative) : names.has(target)))
                report('BROKEN_IMAGE', entry, embed);
        }
    }
}

async function inspectHealth(documents, { assets = [], mapping = '' } = {}) {
    const index = await buildDependencyIndex(documents);
    const findings = [];
    const report = (code, entry, detail, extra = {}) =>
        findings.push({ code, severity: categories[code][0], scope: entry.scope, path: entry.path, detail, ...extra });
    const byPath = new Map(index.entries.map(entry => [entry.path, entry]));

    for (const row of index.unreadable) report('READ_ERROR', row, row.detail);

    const rules = parseMachineRecipeMappings(mapping).rules, unmapped = new Map();
    for (const entry of index.entries) {
        const seen = new Set();
        entry.routes.forEach(route => {
            const references = [...route.ingredients.flatMap(ingredient => ingredient.choices), ...route.byproducts,
                ...(route.machine ? [route.machine] : [])];
            for (const value of references) {
                if (value.status === 'RESOLVED' || seen.has(value.name + value.status)) continue;
                seen.add(value.name + value.status);
                const code = value.status === 'AMBIGUOUS' ? 'AMBIGUOUS_REFERENCE'
                    : value.status === 'UNBUILT_ID' ? 'UNBUILT_ID' : 'BROKEN_REFERENCE';
                report(code, entry, value.name, value.matches ? { matches: value.matches } : {});
            }
            if (reader.isManualMachine(route.machineName)) return;
            const classified = classifyMachineRecipe({ ...route, machine: route.machineName }, rules);
            for (const diagnostic of classified.diagnostics) {
                const key = JSON.stringify([entry.scope, diagnostic.machine, diagnostic.provider]);
                if (!unmapped.has(key)) unmapped.set(key, { entry, diagnostic, uses: new Set() });
                unmapped.get(key).uses.add(entry.path);
            }
        });
    }
    for (const { entry, diagnostic, uses } of unmapped.values())
        report('MACHINE_MAPPING', entry, diagnostic.machine + (diagnostic.provider ? '（' + diagnostic.provider + '）' : ''),
            { matches: diagnostic.matches, uses: uses.size });

    const inventory = buildBIOInventory(documents.filter(value => (value.scope || 'formal') === 'formal' && value.cacheReady !== false));
    for (const conflict of inventory.conflicts)
        report('DUPLICATE_ID', byPath.get(conflict.paths[0]) || { path: conflict.paths[0], scope: 'formal' }, conflict.key, { matches: conflict.paths });
    for (const diagnostic of inventory.diagnostics)
        report('INVALID_IDENTITY', { path: diagnostic.path, scope: 'formal' }, diagnostic.code);

    for (const row of index.sharedAliases)
        report('SHARED_ALIAS', byPath.get(row.paths[0]), row.alias, { matches: row.paths });

    const preferred = auditPreferred(documents);
    for (const row of preferred.rows) {
        for (const status of ['NO_VALID_RECIPE', 'MISSING_PREFERRED']) if (row.statuses.includes(status)) report(status, row, '');
        const invalid = row.statuses.filter(status => /INVALID_.*PREFERRED|MULTIPLE_.*PREFERRED/.test(status));
        if (invalid.length) report('INVALID_PREFERRED', row, invalid.join('、'));
        for (const diagnostic of row.diagnostics || []) {
            if (/PREFERRED/.test(diagnostic.code)) continue;
            report(/SOURCE_RECIPE/.test(diagnostic.code) ? 'INVALID_RECIPE_ID' : 'PARSE_DIAGNOSTIC', row,
                diagnostic.code + '：' + diagnostic.message);
        }
    }
    for (const entry of index.entries) for (const diagnostic of entry.diagnostics)
        if (diagnostic.code.startsWith('EXCEPT_SELF_') && diagnostic.route)
            report('PARSE_DIAGNOSTIC', entry, diagnostic.code + '：' + diagnostic.message);

    let providers = new Map();
    try { providers = providerRecords(mapping); }
    catch (error) { report('PROVIDER_MISMATCH', { path: 'Recipe Mapping Draft.md', scope: 'formal' }, error.message); }
    for (const entry of index.entries) {
        if (!entry.providerId || entry.scope !== 'formal') continue;
        const configured = providers.get(entry.path.split('/')[0]);
        if (configured && configured.id !== entry.providerId)
            report('PROVIDER_MISMATCH', entry, entry.providerId + ' ≠ ' + configured.id);
    }

    for (const scope of ['formal', 'preview']) {
        const entries = scope === 'formal' ? index.entries.filter(entry => entry.scope === 'formal') : index.entries;
        if (scope === 'preview' && !entries.some(entry => entry.scope === 'preview')) continue;
        analyzeCycles(entries, (code, entry, detail, extra) => {
            if (scope === 'formal' || extra.cycle.some(file => byPath.get(file)?.scope === 'preview'))
                report(code, { path: entry.path, scope }, detail, extra);
        });
    }

    const texts = new Map(documents.map(value => [value.path, value.text]));
    analyzeImages(index.entries.map(entry => ({ entry, text: texts.get(entry.path) })), assets, report);

    for (const entry of index.entries) if (!(index.reverse[entry.path] || []).some(value => value.from !== entry.path &&
        (entry.scope === 'preview' || byPath.get(value.from).scope === 'formal')))
        report('ORPHAN', entry, '');

    const summary = Object.fromEntries(['formal', 'preview'].map(scope => [scope, {
        bio: index.entries.filter(entry => entry.scope === scope).length,
        counts: Object.fromEntries(Object.keys(categories).map(code =>
            [code, findings.filter(value => value.scope === scope && value.code === code).length]))
    }]));
    findings.sort((a, b) => a.code.localeCompare(b.code) || a.scope.localeCompare(b.scope) || a.path.localeCompare(b.path, 'en'));
    return { health: { schemaVersion: 1, complete: !index.unreadable.length, summary, findings }, index };
}

function renderHealth(health, { limit = 100 } = {}) {
    const cell = value => String(value ?? '').replaceAll('|', '\\|').replace(/[\r\n]/g, ' ');
    const link = value => /[\[\]|#]/.test(value) ? cell(value) : '[[' + value.replace(/\.md$/i, '') + ']]';
    const labels = { error: '錯誤', warning: '警告', info: '資訊' };
    const lines = ['# BIO Health Report', '', '- 掃描完整：' + (health.complete ? '是' : '否'),
        '- 正式 BIO：' + health.summary.formal.bio, '- Preview BIO：' + health.summary.preview.bio,
        '- 本報告唯讀產生，未修改任何 BIO。', '', '| 項目 | 等級 | 正式 | Preview |', '| --- | --- | ---: | ---: |'];
    for (const [code, [severity, label]] of Object.entries(categories))
        lines.push('| ' + label + ' | ' + labels[severity] + ' | ' + health.summary.formal.counts[code] + ' | ' + health.summary.preview.counts[code] + ' |');
    for (const [code, [, label]] of Object.entries(categories)) for (const scope of ['formal', 'preview']) {
        const rows = health.findings.filter(value => value.code === code && value.scope === scope);
        if (!rows.length) continue;
        lines.push('', '## ' + label + '（' + (scope === 'formal' ? '正式' : 'Preview') + '，' + rows.length + '）', '',
            '| BIO | 內容 |', '| --- | --- |',
            ...rows.slice(0, limit).map(row => '| ' + link(row.path) + ' | ' + cell(row.detail) +
                (row.matches?.length ? '：' + cell(row.matches.join('、')) : '') + ' |'));
        if (rows.length > limit) lines.push('', '另有 ' + (rows.length - limit) + ' 筆，完整清單見 JSON。');
    }
    return lines.join('\n') + '\n';
}

module.exports = { categories, inspectHealth, renderHealth };
