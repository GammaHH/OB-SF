const reader = require('../../BIO 相關模組/搜尋介面模塊/bio_reader_v4');
const { inspectPreferredDependencies } = require('./bio-dependency-check.cjs');

const strategies = ['', 'early', 'mid', 'late'];
const stageNames = { '': '通用', early: '前期', mid: '中期', late: '後期' };
const key = name => String(name).replace(/\.md$/i, '').normalize('NFC').toLowerCase();

function inspectNormalizedReview(source, index, decisions, target) {
    const documents = new Map(index.documents.map(doc => [doc.path, doc]));
    const aliases = new Map(), overlays = new Map(), parsed = new Map();
    function indexNames(id, names) {
        for (const name of names.filter(Boolean)) {
            const matches = aliases.get(key(name)) || new Set();
            matches.add(id);
            aliases.set(key(name), matches);
        }
    }
    for (const entry of index.inventory.entries) {
        indexNames(entry.path, [entry.path, entry.name, entry.bioId, entry.id,
            ...[].concat(documents.get(entry.path)?.frontmatter?.aliases || [])]);
    }
    const match = (kind, id) => {
        const found = index.inventory.get(kind, id);
        return found.presence === 'PRESENT' ? found.matches[0].path : null;
    };
    for (const item of source.items) {
        const decision = decisions[item.id];
        if (!decision?.reviewed || decision.fingerprint !== source.fingerprint) continue;
        const id = match('item', item.id) || item.id;
        overlays.set(id, { item, decision });
        indexNames(id, [item.id, decision.name, item.localizedName,
            item.id.startsWith('slimefun:') ? item.id.slice('slimefun:'.length) : null]);
    }
    const resolve = name => {
        if (documents.has(name + '.md')) return name + '.md';
        const matches = aliases.get(key(name));
        return matches?.size === 1 ? [...matches][0] : null;
    };
    const reference = (label, target = resolve(label)) => ({ target, label });
    function routes(id) {
        if (!parsed.has(id)) {
            const doc = documents.get(id);
            parsed.set(id, doc ? reader.parseBIO(doc.text, { ...doc.frontmatter,
                base_material: doc.frontmatter?.base_material === 'true' }).recipes : []);
        }
        return parsed.get(id);
    }
    function normalizedReferences(ingredient) {
        if (ingredient.kind === 'alternatives') return ingredient.alternatives.flatMap(normalizedReferences);
        if (ingredient.kind === 'tag') {
            const tag = match('tag', ingredient.id);
            return tag ? [reference(ingredient.id, tag)] :
                ingredient.values?.length ? ingredient.values.map(id => reference(id)) : [reference('#' + ingredient.id, null)];
        }
        return [reference(ingredient.id)];
    }
    function load(id, stage) {
        const overlay = overlays.get(id);
        const keepStage = stage && documents.has(id) && routes(id).some(route => route.preferredStages?.includes(stage));
        const useFormal = overlay && documents.has(id) && (overlay.decision.preferredUpdate?.mode === 'preserve' || keepStage) &&
            !overlay.decision.stageRecipeIds?.[stage];
        if (overlay && !useFormal) {
            const { item, decision } = overlay;
            if (decision.external) return { groups: [] };
            const chosen = decision.stageRecipeIds?.[stage] || decision.recipeId;
            const recipe = item.recipes.find(route => route.recipeId === chosen);
            if (!recipe) return null;
            const groups = recipe.ingredients.map(ingredient => ({
                kind: 'material', references: normalizedReferences(ingredient)
            }));
            const machine = recipe.machineId || reader.readLink(recipe.machine).name;
            if (!reader.isManualMachine(machine)) groups.push({ kind: 'equipment', references: [reference(machine)] });
            return { recipeId: chosen, override: Boolean(stage && decision.stageRecipeIds?.[stage]) ||
                chosen !== decision.recipeId, groups };
        }
        const options = routes(id);
        const route = reader.preferredRecipe(options, stage);
        if (!route) return null;
        const groups = route.ingredients.map(ingredient => {
            if (ingredient.excludeSelf) {
                const group = reader.inferExceptSelfGroupId(documents.get(id)?.frontmatter || {});
                const collection = match('group', group);
                const choices = routes(collection).find(value => value.tagRepresentative)?.ingredients[0]?.choices || [];
                const references = choices.filter(choice => resolve(choice.name) !== id).map(choice => reference(choice.name));
                return { kind: 'material', references: references.length ? references : [reference(group || ingredient.name, null)] };
            }
            return { kind: 'material', references: (ingredient.choices?.length ? ingredient.choices : [ingredient])
                .map(choice => reference(choice.name)) };
        });
        if (!route.external && !route.tagRepresentative && !reader.isManualMachine(route.machine))
            groups.push({ kind: 'equipment', references: [reference(route.machine)] });
        return { recipeId: route.sourceRecipeId, override: route !== reader.preferredRecipe(options) ||
            Boolean(keepStage && overlay?.decision.preferredUpdate?.mode === 'replace'), groups };
    }
    return strategies.map(stage => ({ stage, ...inspectPreferredDependencies(match('item', target) || target, stage, load,
        { provisional: true }) })).filter(result => !result.stage || result.hasOverride);
}

function renderNormalizedBaseReview(target, results = []) {
    const note = value => /\.md$/i.test(value) ? '[[' + value + ']]' : '`' + value.replaceAll('`', '') + '`';
    const rows = ['---', 'type: bio-base-material-review', 'source_adapter: normalized', '---', '', '# BIO Base Material Review', '',
        '目前目標：`' + target + '`。', '', '從 [[BIO Recipe Review]] 重新計算，檢查已選配方的末端材料、設備和循環。', ''];
    if (!results.length) rows.push('待選擇並重新計算。');
    for (const { stage, recipeId, gaps, witness, terminals, fallbacks = [] } of results) {
        rows.push('## ' + stageNames[stage], '', ...(recipeId ? ['配方：`' + recipeId + '`', ''] : []));
        if (witness) rows.push('- 循環：' + witness.cycle.map(note).join(' → '));
        for (const fallback of fallbacks) rows.push('- 階段路線無法解決，回退通用預設：' + note(fallback.path) +
            '（`' + fallback.recipeId + '` → ' + (fallback.fallbackRecipeId ? '`' + fallback.fallbackRecipeId + '`' : '既有通用預設') + '）');
        for (const gap of gaps) rows.push('- ' + ({ equipment: '設備待確認', material: '材料待確認', recipe: '取得配方待確認' }[gap.kind]) +
            '：' + gap.path.map(note).join(' → '));
        if (terminals.length) rows.push('- 已有外部取得路線：' + terminals.map(note).join('、'));
        if (!gaps.length && !witness) rows.push('已展開，未發現未解依賴或循環。');
        rows.push('');
    }
    rows.push('缺少取得路線時，先核對或補齊對應 BIO。只有人工確認的外部取得才可作為 Base。', '');
    return rows.join('\n');
}

module.exports = { inspectNormalizedReview, renderNormalizedBaseReview, stageNames, strategies };
