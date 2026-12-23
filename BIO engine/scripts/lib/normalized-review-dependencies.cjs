const reader = require('../../BIO 相關模組/搜尋介面模塊/bio_reader_v4');
const { inspectPreferredDependencies } = require('./bio-dependency-check.cjs');

const strategies = ['', 'early', 'mid', 'late'];
const stageNames = { '': '通用', early: '前期', mid: '中期', late: '後期' };
const key = name => String(name).replace(/\.md$/i, '').normalize('NFC').toLowerCase();

function inspectNormalizedReview(source, index, decisions, target, { audit = false, sourceFor } = {}) {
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
    const blocked=new Map();
    const itemsBySource=new Map();
    for(const [canonical,decision] of Object.entries(decisions)){
        const own=audit && sourceFor ? sourceFor(canonical) : source;
        const id=match('item',canonical) || canonical;
        if(own && !itemsBySource.has(own))
            itemsBySource.set(own,new Map(own.items.map(item=>[item.id,item])));
        const item=itemsBySource.get(own)?.get(canonical);
        if(audit){
            if(index.inventory.get('item',canonical).presence==='CONFLICT')blocked.set(id,'身分衝突');
            else if(!decision.reviewed)blocked.set(id,'需重新審核');
            else if(!own || !decision.fingerprint)blocked.set(id,'缺少可核對的來源');
            else if(decision.fingerprint!==own.fingerprint ||
                (decision.provider_id && decision.provider_id!==own.provider_id))blocked.set(id,'決策版本過期');
            else if(!item)blocked.set(id,'已失效');
            if(blocked.has(id)){
                indexNames(id,[canonical,decision.name]);
                continue;
            }
        }
        if(!item || !decision.reviewed || decision.fingerprint!==own.fingerprint)continue;
        overlays.set(id,{item,decision});
        indexNames(id,[canonical,decision.name,item.localizedName,
            canonical.startsWith('slimefun:') ? canonical.slice('slimefun:'.length) : null]);
    }
    const resolve = name => {
        if (documents.has(name + '.md')) return name + '.md';
        const matches = aliases.get(key(name));
        return matches?.size === 1 ? [...matches][0] : null;
    };
    const reference = (label, target = resolve(label)) => ({ target, label });
    const pendingAcquisition = text => ({ kind: 'acquisition', references: [{ target: null, label: text }] });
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
        if(blocked.has(id))return {groups:[{kind:'recipe',references:[{target:null,label:blocked.get(id)}]}]};
        const overlay = overlays.get(id);
        const keepStage = stage && documents.has(id) && routes(id).some(route => route.preferredStages?.includes(stage));
        const useFormal = overlay && documents.has(id) && (overlay.decision.preferredUpdate?.mode === 'preserve' || keepStage) &&
            !overlay.decision.stageRecipeIds?.[stage];
        if (overlay && !useFormal) {
            const { item, decision } = overlay;
            if (decision.external) return { groups: reader.isPendingAcquisition({ external: true, sourceText: decision.obtainment })
                ? [pendingAcquisition(decision.obtainment)] : [] };
            const chosen = decision.stageRecipeIds?.[stage] || decision.recipeId;
            const recipe = item.recipes.find(route => route.recipeId === chosen);
            if (!recipe) return audit ? {override:Boolean(stage && decision.stageRecipeIds?.[stage]),
                groups:[{kind:'recipe',references:[{target:null,label:'已失效 '+chosen}]}]} : null;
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
        if (reader.isPendingAcquisition(route)) groups.push(pendingAcquisition(route.sourceText));
        return { recipeId: route.sourceRecipeId, override: route !== reader.preferredRecipe(options) ||
            Boolean(keepStage && overlay?.decision.preferredUpdate?.mode === 'replace'), groups };
    }
    const sourceIds = new Set(source.items.map(item => item.id));
    function cycleEntry(id) {
        const frontmatter = documents.get(id)?.frontmatter;
        const itemId = !documents.has(id) ? id : frontmatter?.type?.startsWith('sf-') ? 'slimefun:' + frontmatter.id :
            frontmatter?.minecraft_id || null;
        if (itemId && sourceIds.has(itemId)) return { entry: 'normalized', itemId };
        if (frontmatter?.type?.startsWith('mc-') && frontmatter.minecraft_id) return { entry: 'minecraft', itemId };
        return { entry: 'manual', itemId };
    }
    function cycleNode(id, stage) {
        const externals = (documents.has(id) ? routes(id) : []).filter(route => route.external);
        const effective = load(id, stage);
        return { path: id, ...cycleEntry(id), base: documents.get(id)?.frontmatter?.base_material === 'true',
            externals: externals.map(route => route.sourceText),
            legalExternal: externals.some(route => !reader.isPendingAcquisition(route)),
            effectiveRecipeId: effective?.recipeId,
            effectiveExternal: Boolean(effective && effective.groups.every(group => group.kind === 'acquisition')) };
    }
    function canEnd(id) {
        if (blocked.has(id)) return false;
        const overlay = overlays.get(id);
        if (overlay && index.inventory.get('item',overlay.item.id).presence==='CONFLICT') return false;
        if (overlay && !overlay.decision.synthetic && overlay.decision.provider_id ===
            (audit && sourceFor ? sourceFor(overlay.item.id) : source)?.provider_id &&
            require('./normalized-source.cjs').baseOf(overlay.decision)) return true;
        return documents.has(id) && Boolean(reader.acquisitionFallback(routes(id),documents.get(id).frontmatter?.base_material==='true'));
    }
    return strategies.map(stage => ({ stage, ...inspectPreferredDependencies(match('item', target) || target, stage, load,
        { provisional: true, canEnd }) })).filter(result => !result.stage || result.hasOverride)
        .map(trace => trace.witness ? { ...trace,
            cycleNodes: [...new Set(trace.witness.cycle)].map(id => cycleNode(id, trace.stage)) } : trace);
}

const cycleEntryGuide = {
    normalized: itemId => 'Normalized Review（[[BIO Recipe Review]]，目標 `' + itemId + '`）：調整通用／階段 Preferred，或指定人工確認的外部取得',
    minecraft: itemId => 'MC Update（`review start ' + itemId + ' --source=minecraft`）：在 Additional External Base Materials 勾選 `' + itemId +
        '` 設為 BASE；產生 Update Preview 後填寫實際取得方式。要改 Preferred 時在 Preview 移動 `<!-- preferred -->`，由 PUB-REVIEW 的 PREFERRED_CHANGE_REVIEW 確認',
    manual: () => '目前沒有對應的審查入口；請在該 BIO 的 Preview 中人工調整，再經 PUB-REVIEW'
};

function renderNormalizedBaseReview(target, results = []) {
    const note = value => /\.md$/i.test(value) ? '[[' + value + ']]' : '`' + value.replaceAll('`', '') + '`';
    const rows = ['---', 'type: bio-base-material-review', 'source_adapter: normalized', '---', '', '# BIO Base Material Review', '',
        '目前目標：`' + target + '`。', '', '從 [[BIO Recipe Review]] 重新計算，檢查已選配方的末端材料、設備和循環。', ''];
    if (!results.length) rows.push('待選擇並重新計算。');
    for (const { stage, recipeId, gaps, witness, terminals, baseFallbacks = [], fallbacks = [], cycleNodes = [] } of results) {
        rows.push('## ' + stageNames[stage], '', ...(recipeId ? ['配方：`' + recipeId + '`', ''] : []));
        for (const id of baseFallbacks) rows.push('- 循環回退至已確認取得方式：'+note(id)+'（保留 Preferred）');
        if (witness) rows.push('- 循環：' + witness.cycle.map(note).join(' → '));
        for (const node of cycleNodes) rows.push('\t- ' + note(node.path) + '：' + (node.base ? 'BASE' : '非 BASE') +
            '；外部取得：' + (node.externals.length ? node.externals.join('、') + (node.legalExternal ? '' : '（取得方式待人工確認）') : '無') +
            '；生效路線：' + (node.effectiveExternal ? '外部取得' : '加工配方' + (node.effectiveRecipeId ? ' `' + node.effectiveRecipeId + '`' : '')),
            '\t\t- 處理入口：' + cycleEntryGuide[node.entry](node.itemId));
        if (cycleNodes.length) rows.push('\t- 解除方式：在循環中的物品確認可用的 BASE 或修正路線；' +
            '缺少取得方式時，先補上 BASE 與外部取得。既有 BIO 須經 Preview 與 PUB-REVIEW。BASE 標記本身不會解除循環。');
        for (const fallback of fallbacks) rows.push('- 階段路線無法解決，回退通用預設：' + note(fallback.path) +
            '（`' + fallback.recipeId + '` → ' + (fallback.fallbackRecipeId ? '`' + fallback.fallbackRecipeId + '`' : '既有通用預設') + '）');
        for (const gap of gaps) rows.push('- ' + ({ equipment: '設備待確認', material: '材料待確認', recipe: '取得配方待確認', acquisition: '取得方式待確認' }[gap.kind]) +
            '：' + gap.path.map(note).join(' → '));
        if (terminals.length) rows.push('- 已有外部取得路線：' + terminals.map(note).join('、'));
        if (!gaps.length && !witness) rows.push('已展開，未發現未解依賴或循環。');
        rows.push('');
    }
    rows.push('缺少取得路線時，先核對或補齊對應 BIO。只有人工確認的外部取得才可作為 Base。', '');
    return rows.join('\n');
}

module.exports = { inspectNormalizedReview, renderNormalizedBaseReview, stageNames, strategies };
