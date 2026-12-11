const path = require('node:path');
const reader = require('../../BIO 相關模組/搜尋介面模塊/bio_reader_v4');
const { buildDependencyIndex, batchOf } = require('./bio-dependency-index.cjs');
const { checkDependencies } = require('./bio-dependency-check.cjs');
const { routeFor, dependenciesOf } = require('./bio-explore.cjs');
const { auditPreferred } = require('./bio-preferred-audit.cjs');
const { buildBIOInventory, bioIdentity } = require('../../BIO 相關模組/MC解析器模塊/bio/bio_inventory');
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
    PREFERRED_CYCLE: ['warning', 'Preferred 循環（另有已確認可行路線）'],
    CYCLE_UNDETERMINED: ['warning', '循環能否解開未確認（缺資料）'],
    STAGE_PREFERRED_CYCLE: ['warning', '階段有效路線仍然循環'],
    INVALID_MAPPING: ['warning', 'Machine Mapping 定義問題'],
    BROKEN_IMAGE: ['warning', '圖片連結失效'],
    MACHINE_MAPPING: ['warning', '設備沒有唯一分類規則'],
    SHARED_ALIAS: ['info', '多份 BIO 共用 alias'],
    STAGE_PREFERRED_FALLBACK: ['info', '階段 Preferred 循環，已回退通用預設'],
    STRUCTURAL_CYCLE: ['info', '配方間的結構循環（不影響目前取得）'],
    UNBUILT_ID: ['info', '尚未建立 BIO 的 ID'],
    NO_IMAGE: ['info', '沒有圖片'],
    ORPHAN: ['info', '沒有任何配方引用']
});

const referenceUnit = 'BIO×文字';
const cycleUnit = '循環成員組';
const units = Object.freeze({ BROKEN_REFERENCE: referenceUnit, AMBIGUOUS_REFERENCE: referenceUnit, UNBUILT_ID: referenceUnit,
    DUPLICATE_ID: '身分群組', INVALID_IDENTITY: '檔案', BLOCKED_CYCLE: cycleUnit, PREFERRED_CYCLE: cycleUnit,
    CYCLE_UNDETERMINED: cycleUnit, STAGE_PREFERRED_CYCLE: cycleUnit + '×階段', STRUCTURAL_CYCLE: '強連通群組',
    STAGE_PREFERRED_FALLBACK: 'BIO×階段', INVALID_RECIPE_ID: '診斷事件', PARSE_DIAGNOSTIC: '診斷事件',
    INVALID_MAPPING: '定義列', MACHINE_MAPPING: '設備×Provider', PROVIDER_MISMATCH: 'BIO', SHARED_ALIAS: 'alias',
    BROKEN_IMAGE: '嵌入', READ_ERROR: '檔案' });
const unitOf = code => units[code] || 'BIO';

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

function dependencyGraph(entries, onlySelected, certain) {
    const graph = new Map([[external, certain ? [[]] : []]]), equipmentEdges = new Set();
    const missing = certain ? [[]] : [];
    const groupsOf = (route, node) => [...routeGroups(route, node, equipmentEdges), ...(certain && route.pending ? [[]] : [])];
    for (const entry of entries) {
        if (onlySelected) {
            const route = entry.routes.find(value => value.selected);
            graph.set(entry.path, route ? groupsOf(route, entry.path) : missing);
            continue;
        }
        graph.set(entry.path, entry.routes.length ? [entry.routes.map((_, index) => routeNode(entry.path, index))] : missing);
        entry.routes.forEach((route, index) => {
            const node = routeNode(entry.path, index);
            graph.set(node, groupsOf(route, node));
        });
    }
    return checkDependencies(graph, equipmentEdges);
}

function stronglyConnected(entries) {
    const edges = new Map(entries.map(entry => [entry.path, [...new Set(entry.routes.flatMap(route =>
        [...route.ingredients.flatMap(ingredient => ingredient.choices), ...(route.machine ? [route.machine] : [])]
            .map(choice => choice.target).filter(Boolean)))]]));
    const order = new Map(), low = new Map(), stack = [], active = new Set(), groups = [];
    for (const start of edges.keys()) {
        if (order.has(start)) continue;
        const frames = [];
        const enter = file => {
            order.set(file, order.size); low.set(file, order.get(file)); stack.push(file); active.add(file);
            frames.push({ file, next: 0 });
        };
        enter(start);
        while (frames.length) {
            const frame = frames.at(-1), targets = edges.get(frame.file) || [];
            if (frame.next < targets.length) {
                const target = targets[frame.next++];
                if (!edges.has(target)) continue;
                if (!order.has(target)) enter(target);
                else if (active.has(target)) low.set(frame.file, Math.min(low.get(frame.file), order.get(target)));
                continue;
            }
            frames.pop();
            if (frames.length) low.set(frames.at(-1).file, Math.min(low.get(frames.at(-1).file), low.get(frame.file)));
            if (low.get(frame.file) !== order.get(frame.file)) continue;
            const group = stack.splice(stack.indexOf(frame.file));
            for (const file of group) active.delete(file);
            if (group.length > 1 || targets.includes(frame.file)) groups.push(group.sort());
        }
    }
    return groups;
}

function stageCycle(entries, start, stage) {
    const trail = [start], roles = [], seen = new Set();
    let staged = false;
    return (function walk(file) {
        const entry = entries.get(file);
        const { route, items } = dependenciesOf(entry, { stage, entries, trail });
        if (route && route !== reader.preferredRecipe(entry.routes)) staged = true;
        for (const item of items) {
            const target = item.choice.target;
            if (!target) continue;
            if (reader.dependencyWouldCycle(target, trail, value => entries.get(value).collection)) {
                const from = trail.lastIndexOf(target);
                if (staged) return { cycle: [...trail.slice(from), target], equipment: [...roles.slice(from), item.role].includes('equipment') };
                continue;
            }
            if (seen.has(target)) continue;
            seen.add(target); trail.push(target); roles.push(item.role);
            const found = walk(target);
            trail.pop(); roles.pop();
            if (found) return found;
        }
        return null;
    })(start);
}

function analyzeCycles(entries, report) {
    const possible = dependencyGraph(entries, false, false), selected = dependencyGraph(entries, true, false);
    const certain = dependencyGraph(entries, false, true);
    const seen = new Set(), reported = new Set();
    function add(code, entry, cycle, details) {
        const members = collapse(cycle);
        const key = JSON.stringify([code, details.stage ?? null, [...new Set(members)].sort()]);
        for (const member of members) reported.add(member);
        if (seen.has(key)) return;
        seen.add(key);
        report(code, entry, members.join(' → '), { cycle: members, ...details });
    }
    for (const entry of entries) {
        const blocked = !possible.resolved.has(entry.path);
        const confirmed = certain.resolved.has(entry.path);
        const preferredLoops = !selected.resolved.has(entry.path);
        if (!blocked && confirmed && !preferredLoops) continue;
        const code = blocked ? 'BLOCKED_CYCLE' : confirmed ? 'PREFERRED_CYCLE' : 'CYCLE_UNDETERMINED';
        const witness = (blocked ? possible : preferredLoops ? selected : certain).cycleFrom(entry.path);
        if (witness) add(code, entry, witness.cycle, { equipment: witness.equipment });
    }
    const byPath = new Map(entries.map(entry => [entry.path, entry]));
    if (entries.some(entry => entry.routes.some(route => route.preferredStages.length)))
        for (const stage of ['early', 'mid', 'late']) for (const entry of entries) {
            if (!entry.routes.length) continue;
            if (routeFor(entry, { stage, entries: byPath }).stageFallback)
                report('STAGE_PREFERRED_FALLBACK', entry, stage, { cycle: [entry.path], stage });
            const cycle = selected.resolved.has(entry.path) && stageCycle(byPath, entry.path, stage);
            if (cycle) add('STAGE_PREFERRED_CYCLE', entry, cycle.cycle, { stage, equipment: cycle.equipment });
        }
    for (const group of stronglyConnected(entries)) if (!group.some(file => reported.has(file)))
        report('STRUCTURAL_CYCLE', byPath.get(group[0]), group.join('、'), { cycle: group });
}

function previewDuplicates(entries) {
    const groups = new Map();
    for (const entry of entries) {
        if (entry.scope !== 'preview' || !entry.identity) continue;
        const key = JSON.stringify([batchOf(entry.path), entry.identity]);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(entry);
    }
    return [...groups.values()].filter(values => values.length > 1);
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

async function inspectHealth(documents, { assets = [], mapping = '', reportScopes = ['formal', 'preview'] } = {}) {
    const index = await buildDependencyIndex(documents);
    const findings = [];
    const report = (code, entry, detail, extra = {}) =>
        findings.push({ code, severity: categories[code][0], scope: entry.scope, path: entry.path, detail, ...extra });
    const byPath = new Map(index.entries.map(entry => [entry.path, entry]));

    for (const row of index.unreadable) report('READ_ERROR', row, row.detail);

    const { rules, diagnostics: mappingDiagnostics } = parseMachineRecipeMappings(mapping), unmapped = new Map();
    for (const diagnostic of mappingDiagnostics) {
        if (diagnostic.code === 'MISSING_MACHINE_MAPPING_TABLE') continue;
        report('INVALID_MAPPING', { path: 'Recipe Mapping Draft.md', scope: 'formal' },
            '第 ' + diagnostic.line + ' 列：' + diagnostic.message);
    }
    for (const entry of index.entries) {
        const seen = new Map();
        entry.routes.forEach(route => {
            const references = [...route.ingredients.flatMap(ingredient => ingredient.choices), ...route.byproducts,
                ...(route.machine ? [route.machine] : [])];
            for (const value of references) {
                if (value.status === 'RESOLVED') continue;
                const previous = seen.get(value.name + value.status);
                if (previous) { previous.occurrences++; continue; }
                const code = value.status === 'AMBIGUOUS' ? 'AMBIGUOUS_REFERENCE'
                    : value.status === 'UNBUILT_ID' ? 'UNBUILT_ID' : 'BROKEN_REFERENCE';
                report(code, entry, value.name, { occurrences: 1, ...(value.matches ? { matches: value.matches } : {}) });
                seen.set(value.name + value.status, findings.at(-1));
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
    for (const group of previewDuplicates(index.entries))
        report('DUPLICATE_ID', group[0], group[0].identity, { matches: group.map(entry => entry.path) });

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

    const reportedFindings = findings.filter(value => reportScopes.includes(value.scope));
    findings.length = 0;
    findings.push(...reportedFindings);
    const summary = Object.fromEntries(['formal', 'preview'].map(scope => {
        const rows = code => findings.filter(value => value.scope === scope && value.code === code);
        return [scope, {
            bio: reportScopes.includes(scope) ? index.entries.filter(entry => entry.scope === scope).length : 0,
            counts: Object.fromEntries(Object.keys(categories).map(code => [code, rows(code).length])),
            affected: Object.fromEntries(Object.keys(categories).map(code =>
                [code, new Set(rows(code).flatMap(value => value.cycle || [value.path])).size]))
        }];
    }));
    findings.sort((a, b) => a.code.localeCompare(b.code) || a.scope.localeCompare(b.scope) || a.path.localeCompare(b.path, 'en'));
    return { health: { schemaVersion: 2, complete: !index.unreadable.length, units: Object.fromEntries(
        Object.keys(categories).map(code => [code, unitOf(code)])), summary, findings }, index };
}

function renderHealth(health, { limit = 100 } = {}) {
    const cell = value => String(value ?? '').replaceAll('|', '\\|').replace(/[\r\n]/g, ' ');
    const link = value => /[\[\]|#]/.test(value) ? cell(value) : '[[' + value.replace(/\.md$/i, '') + ']]';
    const labels = { error: '錯誤', warning: '警告', info: '資訊' };
    const lines = ['# BIO Health Report', '', '- 掃描完整：' + (health.complete ? '是' : '否'),
        '- 正式 BIO：' + health.summary.formal.bio, '- Preview BIO：' + health.summary.preview.bio,
        '- 本報告唯讀產生，未修改任何 BIO。',
        '- 各列的統計單位不同，不可互相加總；「影響 BIO」是不重複的檔案數。',
        '- provider_id 只檢查有明寫且資料夾有設定的 BIO；缺欄的舊檔視為合法。', '',
        '| 項目 | 等級 | 統計單位 | 正式 | 正式影響 BIO | Preview | Preview 影響 BIO |', '| --- | --- | --- | ---: | ---: | ---: | ---: |'];
    for (const [code, [severity, label]] of Object.entries(categories))
        lines.push('| ' + label + ' | ' + labels[severity] + ' | ' + unitOf(code) + ' | ' +
            ['formal', 'preview'].map(scope => health.summary[scope].counts[code] + ' | ' + health.summary[scope].affected[code]).join(' | ') + ' |');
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
