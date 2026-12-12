const { createHash } = require('node:crypto');
const { chosenRoute, selectedDependencies, dependentClosure } = require('./bio-explore.cjs');
const { parseMachineRecipeMappings, classifyMachineRecipe } = require('../../BIO 相關模組/MC解析器模塊/bio/machine_recipe_mapping');

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16);
const byText = (a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b));

function ingredientShape(value) {
    if (!value) return null;
    if (value.kind === 'alternatives') return { kind: value.kind, qty: value.qty, alternatives: value.alternatives.map(ingredientShape).sort(byText) };
    return { kind: value.kind || 'item', id: value.id, qty: value.qty, ...(value.values ? { values: [...value.values].sort() } : {}) };
}

const locationKeys = new Set(['file', 'line', 'column', 'endLine', 'endColumn', 'path', 'commit', 'sourceCommit', 'sha256',
    'registryPointer', 'pointer', 'originRecipeId']);

function semantic(value) {
    if (value === null || typeof value !== 'object') return value;
    if (Array.isArray(value)) {
        const values = value.map(semantic).filter(item => item !== undefined);
        return values.length ? values : undefined;
    }
    const entries = Object.keys(value).sort().filter(key => !locationKeys.has(key))
        .map(key => [key, semantic(value[key])]).filter(([, item]) => item !== undefined);
    return entries.length ? Object.fromEntries(entries) : undefined;
}

function evidenceOf(recipe) {
    const provenance = recipe.provenance || {};
    return { evidence: semantic(recipe.machineEvidence) ?? null,
        behavior: semantic({ semantics: provenance.semantics, receiverSettings: provenance.receiverSettings,
            subclassBehavior: provenance.subclassBehavior, handlerHooks: provenance.handlerHooks }) ?? null };
}

function recipeShape(recipe) {
    const ordered = recipe.layout === 'shaped' || recipe.layout === 'positional';
    return digest({
        machine: recipe.machineId ?? null, type: recipe.sourceType ?? null, kind: recipe.recipeKind ?? null, output: recipe.output,
        chance: recipe.chance ? [recipe.chance.numerator, recipe.chance.denominator] : null,
        byproducts: (recipe.byproducts || []).map(ingredientShape).sort(byText),
        ingredients: (recipe.ingredients || []).map(ingredientShape).sort(byText),
        slots: ordered || recipe.layout === 'unknown' ? (recipe.slots || null) && recipe.slots.map(ingredientShape) : null,
        layout: recipe.layout ?? null,
        ...(recipe.sourceTypeProvider ? { typeProvider: recipe.sourceTypeProvider } : {}),
        ...(recipe.registeredBy ? { registeredBy: recipe.registeredBy } : {})
    });
}

const recipeFingerprint = recipe => digest([recipeShape(recipe), evidenceOf(recipe)]);

function compareEvidence(before, after) {
    const old = evidenceOf(before), next = evidenceOf(after);
    let unverified = false;
    for (const key of ['evidence', 'behavior']) {
        if (JSON.stringify(old[key]) === JSON.stringify(next[key])) continue;
        if (old[key] === null || next[key] === null) unverified = true;
        else return 'modified';
    }
    return unverified ? 'unverified' : 'same';
}

function diffItem(before, after) {
    const old = new Map(before.recipes.map(recipe => [recipe.recipeId, recipe]));
    const next = new Map(after.recipes.map(recipe => [recipe.recipeId, recipe]));
    const added = [], removed = [], modified = [], renamed = [], statusChanged = [], unverified = [];
    for (const [id, recipe] of next) {
        const previous = old.get(id);
        if (!previous) { added.push(id); continue; }
        const evidence = recipeShape(previous) !== recipeShape(recipe) ? 'modified' : compareEvidence(previous, recipe);
        if (evidence === 'modified') modified.push(id);
        else {
            if (evidence === 'unverified') unverified.push(id);
            if (previous.status !== recipe.status) statusChanged.push({ id, from: previous.status, to: recipe.status });
        }
    }
    for (const id of old.keys()) if (!next.has(id)) removed.push(id);
    const shapes = (ids, source) => ids.map(id => [id, recipeFingerprint(source.get(id))]);
    for (const [from, shape] of shapes(removed, old)) {
        const sources = shapes(removed, old).filter(value => value[1] === shape);
        const targets = shapes(added, next).filter(value => value[1] === shape);
        if (sources.length === 1 && targets.length === 1) renamed.push({ from, to: targets[0][0] });
    }
    return { added: added.filter(id => !renamed.some(value => value.to === id)),
        removed: removed.filter(id => !renamed.some(value => value.from === id)), modified, renamed, statusChanged, unverified };
}

function diffTags(before = {}, after = {}) {
    const rows = [];
    for (const name of [...new Set([...Object.keys(before), ...Object.keys(after)])].sort()) {
        const members = tag => new Set((tag?.values || []).map(value => typeof value === 'string' ? value
            : value.id + (value.required === false ? '（選用）' : '')));
        const old = members(before[name]), next = members(after[name]);
        const added = [...next].filter(value => !old.has(value)), removed = [...old].filter(value => !next.has(value));
        if (added.length || removed.length) rows.push({ tag: name, added, removed });
    }
    return rows;
}

const tagKey = value => String(value?.id ?? value ?? '').replace(/^#/, '').replace(/^SlimefunTag\./, '')
    .replace(/^(?:item|tag|group):/, '').replace(/^(?:custom|minecraft|slimefun|obsf):/, '').toLowerCase() || null;

function diffRegistries(base, target) {
    const old = new Map(base.items.map(item => [item.id, item]));
    const next = new Map(target.items.map(item => [item.id, item]));
    const changed = [];
    const foreign = item => item?.foreignIdentity === true;
    for (const [id, item] of next) {
        const previous = old.get(id) || (foreign(item) ? { ...item, recipes: [] } : null);
        if (!previous) continue;
        const recipes = diffItem(previous, item);
        const names = previous.name !== item.name || previous.localizedName !== item.localizedName;
        const provider = previous.provider && item.provider && previous.provider !== item.provider
            ? { providerChanged: { from: previous.provider, to: item.provider } } : {};
        const semantic = Object.values(recipes).some(value => value.length) || Boolean(provider.providerChanged);
        if (semantic || names) changed.push({ id, name: item.localizedName || item.name, semantic, renamedDisplay: names, ...recipes,
            ...provider, ...(foreign(item) || foreign(previous) ? { foreign: true } : {}),
            baseRecipeIds: previous.recipes.map(recipe => recipe.recipeId) });
    }
    for (const [id, previous] of old) if (!next.has(id) && foreign(previous)) {
        const recipes = diffItem(previous, { ...previous, recipes: [] });
        if (recipes.removed.length) changed.push({ id, name: previous.localizedName || previous.name, semantic: true,
            renamedDisplay: false, ...recipes, foreign: true, baseRecipeIds: previous.recipes.map(recipe => recipe.recipeId) });
    }
    const added = [...next.keys()].filter(id => !old.has(id) && !foreign(next.get(id))).sort();
    const removed = [...old.keys()].filter(id => !next.has(id) && !foreign(old.get(id))).sort();
    const tags = diffTags(base.sf5ResourceTags, target.sf5ResourceTags);
    const allItems = [...base.items, ...target.items];
    const consumersOf = test => [...new Set(allItems.filter(item => item.recipes.some(test)).map(item => item.id))].sort();
    const inputs = recipe => [...(recipe.ingredients || []), ...(recipe.slots || [])].filter(Boolean)
        .flatMap(value => value.alternatives || [value]);
    const consumers = {};
    for (const id of [...added, ...removed, ...changed.filter(row => row.semantic).map(row => row.id)]) {
        const found = consumersOf(recipe => inputs(recipe).some(value => value.id === id)).filter(value => value !== id);
        if (found.length) consumers[id] = found;
    }
    const tagConsumers = {};
    for (const row of tags) {
        const name = tagKey(row.tag);
        tagConsumers[row.tag] = consumersOf(recipe => tagKey(recipe.machineEvidence?.tag?.tag) === name ||
            inputs(recipe).some(value => tagKey(value.id) === name || (value.values || []).some(member => tagKey(member) === name)));
    }

    const limitations = [];
    const evidenced = registry => registry.items.some(item => item.recipes.some(recipe => recipe.machineEvidence || recipe.provenance));
    const recipesOf = registry => registry.items.some(item => item.recipes.length);
    const comparable = recipesOf(base) && recipesOf(target) ? evidenced(base) === evidenced(target) : true;
    if (!comparable) limitations.push('兩側 registry 只有一側帶機器設定／版型證據（版本不同的 Parser？），無法判定執行條件是否相同');
    for (const key of ['schema', 'schemaVersion', 'adapter', 'provider_id']) if ((base[key] ?? null) !== (target[key] ?? null))
        limitations.push('兩側 registry 的 ' + key + ' 不同：' + base[key] + ' → ' + target[key]);
    const assumptions = registry => JSON.stringify(registry.source?.configAssumptions ?? null);
    if (assumptions(base) !== assumptions(target)) limitations.push('兩側 registry 的設定假設不同：影響範圍未知');
    if ([base, target].some(registry => registry.completeness?.complete === false))
        limitations.push('registry 解析不完整，缺少的配方不代表已移除：影響範圍未知');
    if (!evidenced(base) && !evidenced(target)) limitations.push('兩側 registry 都沒有機器設定／版型證據，執行時間與機器設定的變化無法偵測');

    return { added, removed, changed: changed.sort((a, b) => a.id.localeCompare(b.id)), tags, consumers, tagConsumers,
        provider: target.provider_id ?? null,
        comparable: comparable && !limitations.some(value => value.includes(' 不同：')), limitations };
}

function renderImpact(diff, impact, { limit = 200 } = {}) {
    const lines = ['# 配方差異影響報告', '', '唯讀研究結果，不改寫任何 BIO 或發布資料。', '',
        '- 新增物品：' + diff.added.length, '- 移除物品：' + diff.removed.length,
        '- 配方有變的物品：' + diff.changed.filter(row => row.semantic).length,
        '- 只改顯示名稱：' + diff.changed.filter(row => !row.semantic).length, '- Tag 成員變更：' + diff.tags.length,
        ...(impact?.gaps ?? diff.limitations ?? []).slice(0, limit).map(value => '- 限制：' + value)];
    const section = (title, rows) => {
        if (!rows.length) return;
        lines.push('', '## ' + title + '（' + rows.length + '）', '', ...rows.slice(0, limit).map(row => '- ' + row));
        if (rows.length > limit) lines.push('- 另有 ' + (rows.length - limit) + ' 筆，見 JSON');
    };
    section('新增物品', diff.added);
    section('移除物品', diff.removed);
    section('配方變更', diff.changed.filter(row => row.semantic).map(row => row.id + '：' +
        [['新增', row.added], ['移除', row.removed], ['修改', row.modified], ['疑似改名', row.renamed], ['狀態改變', row.statusChanged],
            ['證據不足', row.unverified]]
            .filter(([, values]) => values.length).map(([label, values]) => label + ' ' + values.length).join('、')));
    section('Tag 成員', diff.tags.map(row => row.tag + '：+' + row.added.length + ' −' + row.removed.length));
    if (impact) {
        for (const [status, title] of [['REVIEW_PREFERRED', '需重審：Preferred 路線本身改變'], ['REVIEW_MAPPING', '需重審：所選路線的設備分類改變'],
            ['REVIEW_UNTRACKED', '需重審：BIO 沒有來源配方 ID'], ['UNDETERMINED', '未判定，需人工重審'],
            ['DEPENDENCY_CHANGED', '路線未變但依賴已變'], ['KEEP_ROUTES_CHANGED', '可沿用 Preferred，其他路線有變'],
            ['MAY_BE_AFFECTED', '可能波及（所採路線未確認受影響）']])
            section(title, impact.decisions.filter(row => row.status === status).map(row =>
                row.path + (row.stage ? '（階段 ' + row.stage + '）' : '') + '：' + row.reasons.slice(0, 3).join('；') +
                (row.reasons.length > 3 ? '；另有 ' + (row.reasons.length - 3) + ' 項，見 JSON' : '')));
        section('有變更但沒有對應 BIO', impact.unmapped);
    }
    return lines.join('\n') + '\n';
}

const providerFamily = value => /^slimefun/i.test(value || '') ? 'slimefun' : value;

function providerOf(entry, folderProviders) {
    if (entry.providerId) return entry.providerId;
    const folders = entry.path.split('/').slice(0, -1);
    while (folders.length) {
        const found = folderProviders.get(folders.join('/'));
        if (found) return typeof found === 'string' ? found : found.id;
        folders.pop();
    }
    return null;
}

const substantive = status => status !== 'KEEP_ROUTES_CHANGED' && status !== 'MAY_BE_AFFECTED';
const rank = { MAY_BE_AFFECTED: 0, KEEP_ROUTES_CHANGED: 1, DEPENDENCY_CHANGED: 2, UNDETERMINED: 3, REVIEW_UNTRACKED: 4,
    REVIEW_MAPPING: 5, REVIEW_PREFERRED: 6 };

function assessImpact(diff, index, { folderProviders = new Map(), mappingRows = null } = {}) {
    const entries = new Map(index.entries.map(entry => [entry.path, entry]));
    const byIdentity = new Map();
    for (const entry of index.entries) {
        if (!entry.identity) continue;
        if (!byIdentity.has(entry.identity)) byIdentity.set(entry.identity, []);
        byIdentity.get(entry.identity).push(entry);
    }
    const decisions = new Map(), unmapped = [], origins = new Map(), gaps = [...(diff.limitations || [])];
    const stagesOf = entry => ['', ...['early', 'mid', 'late'].filter(stage =>
        entry.routes.some(route => route.preferredStages.includes(stage)))];

    function decide(entry, stage, status, reason, extra = {}) {
        const key = entry.path + '\u0000' + stage;
        const current = decisions.get(key);
        if (!current) return decisions.set(key, { path: entry.path, stage, status, reasons: [reason], ...extra });
        if (!current.reasons.includes(reason)) current.reasons.push(reason);
        if (rank[status] > rank[current.status]) current.status = status;
    }
    const origin = (file, status) => {
        if (!origins.has(file) || substantive(status)) origins.set(file, status);
    };

    function sourcesFor(id) {
        const candidates = byIdentity.get('item:' + id) || [];
        const family = providerFamily(diff.provider);
        const matching = candidates.filter(entry => {
            const provider = providerOf(entry, folderProviders);
            return !family || !provider || providerFamily(provider) === family;
        });
        return matching.length === 1 ? { entries: matching, sure: true } : { entries: candidates, sure: false };
    }
    const owners = id => byIdentity.get('item:' + id) || [];

    function assess(id, change) {
        const found = change.foreign ? { entries: owners(id), sure: owners(id).length === 1 } : sourcesFor(id);
        for (const entry of found.entries) for (const stage of stagesOf(entry)) {
            const route = chosenRoute(entry, { stage, entries });
            const sourceIds = route?.recipeIds || [];
            const known = new Set(change.baseRecipeIds || []);
            const touched = sourceId => change.modified?.includes(sourceId) || change.removed?.includes(sourceId)
                || change.renamed?.some(value => value.from === sourceId)
                || change.statusChanged?.some(value => value.id === sourceId);
            let status, reason;
            if (change.itemRemoved) [status, reason] = ['REVIEW_PREFERRED', '物品已從 registry 移除'];
            else if (change.itemAdded) [status, reason] = ['UNDETERMINED', 'registry 新增了已有正式 BIO 的物品'];
            else if (sourceIds.some(touched)) [status, reason] = ['REVIEW_PREFERRED', '所選路線的來源配方有修改、移除、改名或狀態改變'];
            else if (sourceIds.some(sourceId => change.unverified?.includes(sourceId)))
                [status, reason] = ['UNDETERMINED', '所選路線的來源配方只有一側有執行證據，無法判定是否改變'];
            else if (!sourceIds.length) [status, reason] = change.foreign
                ? ['UNDETERMINED', '所選路線沒有來源配方 ID，無法確認是否來自這個來源']
                : ['REVIEW_UNTRACKED', '所選路線沒有來源配方 ID'];
            else if (change.foreign && !sourceIds.some(sourceId => known.has(sourceId)))
                [status, reason] = ['KEEP_ROUTES_CHANGED', '所選路線來自其他來源'];
            else if (sourceIds.some(sourceId => !known.has(sourceId))) [status, reason] = ['UNDETERMINED', '所選路線的來源配方 ID 不在舊 registry'];
            else [status, reason] = ['KEEP_ROUTES_CHANGED', '只有其他路線改變'];
            if (!found.sure && substantive(status) === false) [status, reason] = ['UNDETERMINED', '無法唯一對到這個 registry 的來源 BIO'];
            decide(entry, stage, status, reason, { itemId: id, preferredRecipeIds: sourceIds });
            origin(entry.path, status);
        }
        return found.entries.length;
    }

    function seedReferences(names, consumers, label) {
        const wanted = new Set(names);
        let seeded = 0;
        for (const row of index.unresolved) {
            if (!wanted.has(row.name)) continue;
            const entry = entries.get(row.from), used = entry.routes[row.route]?.selected;
            const status = used ? 'DEPENDENCY_CHANGED' : 'MAY_BE_AFFECTED';
            decide(entry, '', status, label + '（BIO 引用 ' + row.name + '）');
            origin(entry.path, status);
            seeded++;
        }
        for (const id of consumers) for (const entry of byIdentity.get('item:' + id) || []) {
            decide(entry, '', 'MAY_BE_AFFECTED', label + '（registry 配方使用它）');
            origin(entry.path, 'MAY_BE_AFFECTED');
            seeded++;
        }
        return seeded;
    }
    const aliasesOf = id => [id, id.split(':').pop()];

    for (const row of diff.changed.filter(value => value.semantic)) {
        if (!assess(row.id, row)) unmapped.push(row.id);
        seedReferences(aliasesOf(row.id), diff.consumers?.[row.id] || [], row.id + ' 的配方改變');
    }
    for (const id of diff.removed) {
        if (!assess(id, { itemRemoved: true })) unmapped.push(id);
        seedReferences(aliasesOf(id), diff.consumers?.[id] || [], id + ' 已移除');
    }
    for (const id of diff.added) {
        assess(id, { itemAdded: true });
        seedReferences(aliasesOf(id), diff.consumers?.[id] || [], id + ' 為新增物品');
    }
    for (const row of diff.tags) {
        const name = tagKey(row.tag);
        const matches = index.entries.filter(entry => entry.collection && [entry.identity, entry.id, entry.path.split('/').pop().replace(/\.md$/i, '')]
            .some(value => tagKey(value) === name));
        for (const entry of matches) {
            decide(entry, '', 'DEPENDENCY_CHANGED', 'Tag ' + row.tag + ' 成員改變');
            origin(entry.path, 'DEPENDENCY_CHANGED');
        }
        const referenced = index.unresolved.map(value => value.name).filter(value => tagKey(value) === name);
        if (!seedReferences(referenced, diff.tagConsumers?.[row.tag] || [], 'Tag ' + row.tag + ' 成員改變') && !matches.length)
            gaps.push('Tag ' + row.tag + ' 的變更對不到任何 BIO，影響範圍未知');
    }
    if (mappingRows === null) gaps.push('未提供前後版本的 Machine Mapping，分類規則差異未檢查');
    for (const row of mappingRows || []) {
        const entry = entries.get(row.path);
        const status = row.preferred ? 'REVIEW_MAPPING' : 'MAY_BE_AFFECTED';
        decide(entry, '', status, 'Machine Mapping 分類改變：' + row.from + ' → ' + row.to);
        origin(entry.path, status);
    }

    const incomplete = diff.comparable === false || gaps.some(value => value.includes('影響範圍未知'));

    const affected = new Set(origins.keys());
    const uses = new Map();
    for (const [file, status] of origins) for (const row of dependentClosure(index, file)) {
        if (row === file) continue;
        affected.add(row);
        if (!uses.has(row)) uses.set(row, selectedDependencies(entries, row));
        const entry = entries.get(row);
        const onPath = uses.get(row).has(file) && substantive(status);
        const unsure = status === 'UNDETERMINED' || status === 'REVIEW_UNTRACKED';
        const [next, reason] = !onPath ? ['MAY_BE_AFFECTED', '可能波及：依賴鏈上有變更 ']
            : unsure ? ['UNDETERMINED', '所採路線經過未判定的 '] : ['DEPENDENCY_CHANGED', '所採路線經過有實質變化的 '];
        decide(entry, '', next, reason + file);
        if (next === 'DEPENDENCY_CHANGED') decisions.get(row + '\u0000').via ??= file;
    }
    if (incomplete) for (const value of decisions.values()) if (value.status === 'KEEP_ROUTES_CHANGED') {
        value.status = 'UNDETERMINED';
        value.reasons.push('比較範圍不完整');
    }
    return { decisions: [...decisions.values()].sort((a, b) => a.status.localeCompare(b.status) ||
            a.path.localeCompare(b.path, 'en') || a.stage.localeCompare(b.stage)),
        closure: [...affected].sort(), unmapped: unmapped.sort(), gaps,
        added: diff.added.filter(id => !byIdentity.has('item:' + id)) };
}

function diffMachineMapping(beforeText, afterText, index) {
    const rules = text => parseMachineRecipeMappings(text).rules;
    const before = rules(beforeText), after = rules(afterText), rows = [];
    for (const entry of index.entries) for (const route of entry.routes) {
        const shape = { ...route, machine: route.machineName };
        const from = classifyMachineRecipe(shape, before).section, to = classifyMachineRecipe(shape, after).section;
        if (from !== to) rows.push({ path: entry.path, machine: route.machineName, from, to, preferred: Boolean(route.selected || route.preferredStages?.length) });
    }
    return rows;
}

module.exports = { recipeFingerprint, diffRegistries, diffTags, diffMachineMapping, assessImpact, renderImpact };
