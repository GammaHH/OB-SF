const { createHash } = require('node:crypto');
const { usedBy, chosenRoute } = require('./bio-explore.cjs');
const { parseMachineRecipeMappings, classifyMachineRecipe } = require('../../BIO 相關模組/MC解析器模塊/bio/machine_recipe_mapping');

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16);
const byText = (a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b));

function ingredientShape(value) {
    if (!value) return null;
    if (value.kind === 'alternatives') return { kind: value.kind, qty: value.qty, alternatives: value.alternatives.map(ingredientShape).sort(byText) };
    return { kind: value.kind || 'item', id: value.id, qty: value.qty, ...(value.values ? { values: [...value.values].sort() } : {}) };
}

function recipeFingerprint(recipe) {
    const ordered = recipe.layout === 'shaped' || recipe.layout === 'positional';
    return digest({
        machine: recipe.machineId ?? null, type: recipe.sourceType ?? null, kind: recipe.recipeKind ?? null, output: recipe.output,
        chance: recipe.chance ? [recipe.chance.numerator, recipe.chance.denominator] : null,
        byproducts: (recipe.byproducts || []).map(ingredientShape).sort(byText),
        ingredients: (recipe.ingredients || []).map(ingredientShape).sort(byText),
        slots: ordered || recipe.layout === 'unknown' ? (recipe.slots || null) && recipe.slots.map(ingredientShape) : null
    });
}

function diffItem(before, after) {
    const old = new Map(before.recipes.map(recipe => [recipe.recipeId, recipe]));
    const next = new Map(after.recipes.map(recipe => [recipe.recipeId, recipe]));
    const added = [], removed = [], modified = [], renamed = [], statusChanged = [];
    for (const [id, recipe] of next) {
        const previous = old.get(id);
        if (!previous) added.push(id);
        else if (recipeFingerprint(previous) !== recipeFingerprint(recipe)) modified.push(id);
        else if (previous.status !== recipe.status) statusChanged.push({ id, from: previous.status, to: recipe.status });
    }
    for (const id of old.keys()) if (!next.has(id)) removed.push(id);
    const shapes = (ids, source) => ids.map(id => [id, recipeFingerprint(source.get(id))]);
    for (const [from, shape] of shapes(removed, old)) {
        const sources = shapes(removed, old).filter(value => value[1] === shape);
        const targets = shapes(added, next).filter(value => value[1] === shape);
        if (sources.length === 1 && targets.length === 1) renamed.push({ from, to: targets[0][0] });
    }
    return { added: added.filter(id => !renamed.some(value => value.to === id)),
        removed: removed.filter(id => !renamed.some(value => value.from === id)), modified, renamed, statusChanged };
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

function diffRegistries(base, target) {
    const old = new Map(base.items.map(item => [item.id, item]));
    const next = new Map(target.items.map(item => [item.id, item]));
    const changed = [];
    for (const [id, item] of next) {
        const previous = old.get(id);
        if (!previous) continue;
        const recipes = diffItem(previous, item);
        const names = previous.name !== item.name || previous.localizedName !== item.localizedName;
        const semantic = Object.values(recipes).some(value => value.length);
        if (semantic || names) changed.push({ id, name: item.localizedName || item.name, semantic, renamedDisplay: names, ...recipes });
    }
    return {
        added: [...next.keys()].filter(id => !old.has(id)).sort(),
        removed: [...old.keys()].filter(id => !next.has(id)).sort(),
        changed: changed.sort((a, b) => a.id.localeCompare(b.id)),
        tags: diffTags(base.sf5ResourceTags, target.sf5ResourceTags)
    };
}

function renderImpact(diff, impact, { limit = 200 } = {}) {
    const lines = ['# 配方差異影響報告', '', '唯讀研究結果，不改寫任何 BIO 或發布資料。', '',
        '- 新增物品：' + diff.added.length, '- 移除物品：' + diff.removed.length,
        '- 配方有變的物品：' + diff.changed.filter(row => row.semantic).length,
        '- 只改顯示名稱：' + diff.changed.filter(row => !row.semantic).length, '- Tag 成員變更：' + diff.tags.length];
    const section = (title, rows) => {
        if (!rows.length) return;
        lines.push('', '## ' + title + '（' + rows.length + '）', '', ...rows.slice(0, limit).map(row => '- ' + row));
        if (rows.length > limit) lines.push('- 另有 ' + (rows.length - limit) + ' 筆，見 JSON');
    };
    section('新增物品', diff.added);
    section('移除物品', diff.removed);
    section('配方變更', diff.changed.filter(row => row.semantic).map(row => row.id + '：' +
        [['新增', row.added], ['移除', row.removed], ['修改', row.modified], ['疑似改名', row.renamed], ['狀態改變', row.statusChanged]]
            .filter(([, values]) => values.length).map(([label, values]) => label + ' ' + values.length).join('、')));
    section('Tag 成員', diff.tags.map(row => row.tag + '：+' + row.added.length + ' −' + row.removed.length));
    if (impact) {
        for (const [status, title] of [['REVIEW_PREFERRED', '需重審：Preferred 路線本身改變'], ['REVIEW_UNTRACKED', '需重審：BIO 沒有來源配方 ID'],
            ['DEPENDENCY_CHANGED', '路線未變但依賴已變'], ['KEEP_ROUTES_CHANGED', '可沿用 Preferred，其他路線有變']])
            section(title, impact.decisions.filter(row => row.status === status).map(row => row.path));
        section('有變更但沒有對應 BIO', impact.unmapped);
    }
    return lines.join('\n') + '\n';
}

function assessImpact(diff, index, { stage = '' } = {}) {
    const byIdentity = new Map(index.entries.filter(entry => entry.identity).map(entry => [entry.identity, entry]));
    const entries = new Map(index.entries.map(entry => [entry.path, entry]));
    const changes = new Map([...diff.changed.filter(row => row.semantic).map(row => [row.id, row]),
        ...diff.removed.map(id => [id, { id, itemRemoved: true }])]);
    const decisions = new Map(), unmapped = [], origins = [];
    for (const [id, change] of changes) {
        const entry = byIdentity.get('item:' + id);
        if (!entry) { unmapped.push(id); continue; }
        origins.push(entry.path);
        const route = chosenRoute(entry, { stage });
        const sourceIds = route?.recipeIds || [];
        const touched = sourceId => change.modified.includes(sourceId) || change.removed.includes(sourceId)
            || change.renamed.some(value => value.from === sourceId);
        const status = change.itemRemoved || sourceIds.some(touched) ? 'REVIEW_PREFERRED'
            : !sourceIds.length ? 'REVIEW_UNTRACKED' : 'KEEP_ROUTES_CHANGED';
        decisions.set(entry.path, { path: entry.path, status, itemId: id, preferredRecipeIds: sourceIds });
    }
    const affected = new Set(origins);
    for (const origin of origins) for (const row of usedBy(index, origin, { stage }).rows) {
        affected.add(row.path);
        if (!decisions.has(row.path) && row.preferred && chosenRoute(entries.get(row.path), { stage }))
            decisions.set(row.path, { path: row.path, status: 'DEPENDENCY_CHANGED', via: origin });
    }
    return { decisions: [...decisions.values()].sort((a, b) => a.status.localeCompare(b.status) || a.path.localeCompare(b.path, 'en')),
        closure: [...affected].sort(), unmapped: unmapped.sort(), added: diff.added.filter(id => !byIdentity.has('item:' + id)) };
}

function diffMachineMapping(beforeText, afterText, index) {
    const rules = text => parseMachineRecipeMappings(text).rules;
    const before = rules(beforeText), after = rules(afterText), rows = [];
    for (const entry of index.entries) for (const route of entry.routes) {
        const shape = { ...route, machine: route.machineName };
        const from = classifyMachineRecipe(shape, before).section, to = classifyMachineRecipe(shape, after).section;
        if (from !== to) rows.push({ path: entry.path, machine: route.machineName, from, to, preferred: route.selected });
    }
    return rows;
}

module.exports = { recipeFingerprint, diffRegistries, diffTags, diffMachineMapping, assessImpact, renderImpact };
