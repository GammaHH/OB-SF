const { createHash } = require('node:crypto');
const { reviewFormBlock, stageLabels, clearStage, readStageRoutes, stageRouteLines, priorStageLines, readPreferredUpdate, preferredUpdateLines } = require('../../normalized_review_form');
const { formalPreferred, validatePreferredUpdate } = require('./normalized-preferred.cjs');
const { parseChance } = require('../../BIO 相關模組/搜尋介面模塊/bio_reader_v4');
const { scopeLine, compatibilityLine } = require('./registration-evidence-scope.cjs');
const digest = value => 'sha256:' + createHash('sha256').update(JSON.stringify(value)).digest('hex');
function normalizedSource(input) {
    if(input?.conditionalSidecar || input?.signatures)throw Error('CONDITIONAL_ISOLATION');
    if (input?.schemaVersion !== undefined && input.schemaVersion !== 1) throw new Error('不支援的 Normalized schemaVersion');
    if (!['OB-SF Normalized Recipe V1','OB-SF Minecraft Normalized Recipe V1'].includes(input?.schema) || !Array.isArray(input.items))
        throw new Error('不支援的 Normalized Recipe schema');
    const provider = input.provider_id || (input.schema === 'OB-SF Minecraft Normalized Recipe V1' ? 'minecraft' : null);
    if (!/^[a-z][a-z0-9_-]*$/.test(provider || '')) throw new Error('缺少有效 provider_id');
    const ids = new Set();
    function ingredientValid(ingredient, depth = 0) {
        if (depth > 30 || !ingredient || !['item','tag','alternatives'].includes(ingredient.kind) || !Number.isSafeInteger(ingredient.qty) || ingredient.qty <= 0) throw new Error('材料數量／型態或深度無效');
        const validId = id => /^[a-z][a-z0-9_.-]*:[A-Za-z0-9_./-]+$/.test(id || '');
        if (ingredient.kind === 'item' && !validId(ingredient.id)) throw new Error('材料 ID 無效');
        if (ingredient.kind === 'tag' && (!validId(ingredient.id) || (ingredient.values && (!Array.isArray(ingredient.values) || ingredient.values.some(id=>!validId(id)))))) throw new Error('Tag ID／成員無效');
        if (ingredient.kind === 'alternatives') {
            if (!Array.isArray(ingredient.alternatives) || !ingredient.alternatives.length) throw new Error('擇一材料缺少候選');
            for (const choice of ingredient.alternatives) ingredientValid(choice, depth+1);
        }
    }
    for (const item of input.items) {
        if (!/^[a-z][a-z0-9_.-]*:[A-Za-z0-9_./-]+$/.test(item.id || '') || ids.has(item.id) || !Array.isArray(item.recipes)) throw new Error('Normalized Item ID 重複或無效：' + item.id);
        ids.add(item.id);
        const recipes = new Set();
        for (const recipe of item.recipes) {
            if (recipe.ref?.startsWith('conditional:') || recipe.scope==='REGISTRATION_ONLY' && recipe.expr ||
                recipe.conditionalSidecar || recipe.conditionalRef) throw Error('CONDITIONAL_ISOLATION');
            if (Object.hasOwn(recipe, 'chance')) {
                const { numerator, denominator } = recipe.chance || {};
                const chance = Number.isSafeInteger(numerator) && Number.isSafeInteger(denominator)
                    ? parseChance(numerator + '/' + denominator) : null;
                if (!chance || recipe.recipeKind === 'external') throw new Error('配方機率無效：' + item.id);
                if (chance.numerator === chance.denominator) delete recipe.chance;
                else recipe.chance = chance;
            }
            if (Object.hasOwn(recipe, 'byproducts')) {
                if (!Array.isArray(recipe.byproducts) || recipe.byproducts.some(value => value?.kind !== 'item') ||
                    (recipe.byproducts.length && recipe.recipeKind === 'external')) throw new Error('配方副產物無效：' + item.id);
                for (const product of recipe.byproducts) ingredientValid(product);
                if (!recipe.byproducts.length) delete recipe.byproducts;
            }
            if (!recipe.recipeId) recipe.recipeId = 'recipe-' + digest({ item: item.id, recipe }).slice(7,31);
            if (!/^[A-Za-z0-9_-]+$/.test(recipe.recipeId)) throw new Error('Recipe ID 格式無效');
            if (recipes.has(recipe.recipeId)) throw new Error('Recipe ID 重複：' + recipe.recipeId);
            recipes.add(recipe.recipeId);
            if (recipe.machineId != null && !/^[a-z][a-z0-9_.-]*:[A-Za-z0-9_./-]+$/.test(recipe.machineId))
                throw new Error('設備 ID 格式無效：' + recipe.recipeId);
            if (!Number.isSafeInteger(recipe.output) || recipe.output <= 0 || !Array.isArray(recipe.ingredients)) throw new Error('配方產量／材料未確認：' + recipe.recipeId);
            for (const ingredient of recipe.ingredients) ingredientValid(ingredient);
        }
    }
    return { ...input, provider_id: provider, fingerprint: digest({ provider, source: input.source || null, items: input.items }) };
}
const token = id => Buffer.from(id).toString('base64url');
function validateStageRecipes(item, stages, external) {
    if (stages === undefined) return;
    if (!stages || typeof stages !== 'object' || Array.isArray(stages)) throw new Error('階段預設格式無效');
    if (external && Object.keys(stages).length) throw new Error('採用外部取得時請清除階段預設');
    for (const [stage, id] of Object.entries(stages)) {
        const recipe = item.recipes.find(value => value.recipeId === id);
        if (!Object.hasOwn(stageLabels, stage) || !recipe ||
            ['SPECIAL', 'UNSUPPORTED', 'ERROR'].includes(recipe.status) || recipe.recipeKind === 'external' || !recipe.ingredients.length)
            throw new Error('階段預設須選擇有效配方：' + (stageLabels[stage] || stage) + ' ' + id);
    }
}

const draftStateLine = /^sourceDecision: (\S+)[ \t]*$/m;
const rebasedNotice = '正式 BIO 在上次審核後已變更，通用預設處理已回到 preserve。請確認目前的正式 Preferred 後重新儲存。';
function draftDecisionState(text) {
    return text.match(/^(?:\uFEFF)?---\r?\n[\s\S]*?^---\r?$/m)?.[0].match(draftStateLine)?.[1] || null;
}
function draftFormalChanged(text, formalIndex, id) {
    try {
        const update = readPreferredUpdate(text);
        if (update) validatePreferredUpdate(update, formalPreferred(formalIndex, id));
        return false;
    } catch { return true; }
}
function replaceDraftDecisionState(text, state) {
    return text.replace(draftStateLine, () => 'sourceDecision: ' + state).replace(new RegExp('^' + rebasedNotice + '\\r?\\n(?:\\r?\\n)?', 'm'), '');
}

function describeMetChange(row, met, priorMet) {
    const { before, after, changed } = JSON.parse(require('../../SF5-MET/contract.cjs').delta(row, met, priorMet));
    if (!changed.length) return '無變動';
    const describe = value => {
        if (!value) return '無前次資料';
        const p = value.metrics;
        const energy = p?.energy === 'NOT_APPLICABLE' ? '電力不適用' : (p?.batchJ ?? 'UNKNOWN') + ' J/批';
        const time = p?.delayMCTicks != null ? p.delayMCTicks + ' MC ticks' :
            '週期 ' + (p?.cycleTicks ?? 'UNKNOWN') + ' ' + (p?.domain ?? value.machine?.domain ?? '');
        return [energy, time, '速度 ' + (p?.energy === 'NOT_APPLICABLE' ? '不適用' : value.machine?.speed ?? 'UNKNOWN')].join('、');
    };
    return '前次 ' + describe(before) + ' → 本次 ' + describe(after) + ' ｜ ' + changed.join('、') +
        (changed.includes('research') ? ' ｜ 解鎖資料需複核' : '');
}

function renderNormalizedReview(registry, existing = {}, { sourcePath, formalIndex, decisionState, met, priorMet, legacyR6 = false } = {}) {
    const lines = ['---','type: bio-recipe-review','source_adapter: normalized', 'sourceFingerprint: ' + registry.fingerprint,'---','',
        '# BIO Recipe Review','', '逐項填入名稱與正式資料夾，並選一條路線。勾選配方表示已閱讀來源、layout 與 warnings；不會把未知配方自動當作 Base。', '',
        '重新計算後，到 [[BIO Base Material Review]] 查看材料、設備與循環診斷。', ''];
    if (registry.provider_id==='slimefun5' && /^sha256:[0-9a-f]{64}$/.test(registry.registryFingerprint))
        lines.splice(4,0,'p5CandidateParent: '+registry.registryFingerprint);
    if (decisionState) lines.splice(4, 0, 'sourceDecision: ' + decisionState);
    if (sourcePath) lines.push('來源：`' + sourcePath + '`', '');
    if (registry.items.length === 1) lines.push(...reviewFormBlock(registry.provider_id), '');
    for (const item of registry.items) {
        const prior = existing[item.id]?.fingerprint === registry.fingerprint ? existing[item.id] : {};
        const researchKeys=met?.research?.commit===registry.source?.commit
            ? met?.research?.byItem?.[item.id] : null;
        const formal = formalIndex ? formalPreferred(formalIndex, item.id) : null;
        const rebased = Boolean(prior.preferredUpdate && formal &&
            (prior.preferredUpdate.path !== formal.path || prior.preferredUpdate.sha256 !== formal.sha256));
        if (rebased) lines.push(rebasedNotice, '');
        const preferredUpdate = !rebased && prior.preferredUpdate || (formal ? { mode: 'preserve', path: formal.path, sha256: formal.sha256 } : undefined);
        lines.push('<!-- obsf:normalized-item ' + token(item.id) + ' -->', '## ' + item.id,
            ...(researchKeys||[]).map(key=>{
                const g=met.research.groups[key];
                const label=x=>x ? x.value+' '+x.unit : 'UNKNOWN';
                return '一次性研究 '+key+'（註冊 '+label(g.registered)+'，有效 '+label(g.effective)+'，觀測 '+label(g.observed)+'）';
            }),
            '- 中文名稱：' + (prior.name || item.localizedName || ''), '- 正式資料夾：' + (prior.folder || ''),
            '- 外部取得說明：' + (prior.obtainment || ''),
            ...preferredUpdateLines(preferredUpdate),
            ...stageRouteLines({ ...Object.fromEntries((existing[item.id]?.clearedStages || []).map(stage => [stage, clearStage])), ...prior.stageRecipeIds }),
            ...priorStageLines(existing[item.id]?.stageRecipeIds),
            '- [' + (prior.external ? 'x' : ' ') + '] 改採人工確認的外部取得 <!-- obsf:normalized-external -->');
        for (const recipe of item.recipes) {
            lines.push('- [' + (prior.recipeId === recipe.recipeId && !prior.external ? 'x' : ' ') + '] `' + recipe.recipeId + '` ' +
                recipe.sourceType +
                (recipe.chance ? ' ｜ 機率 ' + recipe.chance.numerator + '/' + recipe.chance.denominator : '') +
                (recipe.byproducts?.length ? ' ｜ 副產物 ' + recipe.byproducts.map(value => value.id + ' ×' + value.qty).join('、') : '') +
                ' → ' + recipe.output + ' <!-- obsf:normalized-recipe ' + recipe.recipeId + ' -->',
                '  - 狀態：' + (recipe.status || 'OK') + '；layout：' + (recipe.layout || '來源未提供'),
                ...(recipe.machineName ? ['  - 設備：' + recipe.machineName + '（' + recipe.machineId + '）'] : []),
                ...(met && !legacyR6 ? ['  - V5.5 ' + require('../../SF5-MET/contract.cjs').bioSummary(
                    require('../../SF5-MET/contract.cjs').normalize(item.id,recipe,met.machines,met,registry.provider_id),
                    met.machines[item.id],met)] : []),
                ...(met ? ['  - 加工：' + require('../../SF5-MET/contract.cjs').describe(
                    require('../../SF5-MET/contract.cjs').normalize(item.id, recipe, met.machines,met,registry.provider_id),met)] : []),
                ...(met && priorMet ? ['  - 加工與解鎖差異 ' + describeMetChange(
                    require('../../SF5-MET/contract.cjs').normalize(item.id, recipe, met.machines,met,registry.provider_id),met,priorMet)] : []),
                ...[scopeLine(recipe), compatibilityLine(recipe)].filter(Boolean).map(line => '  - ' + line),
                '  - 材料：' + recipe.ingredients.map(value =>
                    (value.name ? value.name + '（' + value.id + '）' : value.id) + ' ×' + value.qty).join('、'),
                '  - 來源：' + (recipe.source?.file || recipe.meta?.sourceFile || '') + ':' + (recipe.source?.line || ''),
                '  - 提醒：' + (recipe.warnings || []).join('；'));
        }
        lines.push('<!-- obsf:normalized-item-end -->', '');
    }
    return lines.join('\n') + '\n';
}
function parseNormalizedReview(text, registry, roots, formalIndex) {
    if (!text.includes('sourceFingerprint: ' + registry.fingerprint)) throw new Error('Review 來源已變更，請重新 scan');
    const decisions = {}, pending = [], clearedStages = {};
    for (const item of registry.items) {
        const start = '<!-- obsf:normalized-item ' + token(item.id) + ' -->';
        const index = text.indexOf(start);
        if (index < 0 || text.indexOf(start,index+start.length) >= 0) throw new Error('Review 物品區塊缺失或重複：' + item.id);
        const end = text.indexOf('<!-- obsf:normalized-item-end -->',index);
        if (end < 0) throw new Error('Review 物品區塊未結束');
        const body = text.slice(index,end);
        const field = label => body.match(new RegExp('^- ' + label + '：[ \\t]*(.*)$','m'))?.[1]?.trim() || '';
        const name = field('中文名稱'), folder = field('正式資料夾'), obtainment = field('外部取得說明');
        const chosen = [...body.matchAll(/^- \[[xX]\].*<!-- obsf:normalized-recipe ([a-zA-Z0-9_-]+) -->/gm)].map(match => match[1]);
        const external = /^- \[[xX]\].*<!-- obsf:normalized-external -->/m.test(body);
        const recipe = item.recipes.find(value => value.recipeId === chosen[0]);
        let reason = '';
        let stageRecipeIds;
        let preferredUpdate;
        if (!name || /[\\/:*?"<>|\[\]#\r\n]/.test(name) || /[. ]$/.test(name)) reason = '缺少有效中文名稱';
        else if (!roots.some(root => root.folder === folder || (root.recursive && folder.startsWith(root.folder + '/'))) || folder.split('/').some(part => !part || part.startsWith('.'))) reason = '正式資料夾不在白名單';
        else if ((external ? 1 : 0) + chosen.length !== 1) reason = '須選擇恰好一條配方或外部取得';
        else if (external && !obtainment) reason = '外部取得缺少說明';
        else if (!external && (!recipe || ['SPECIAL','UNSUPPORTED','ERROR'].includes(recipe.status) || recipe.recipeKind === 'external')) reason = '此路線須以 Mini Parser 或外部取得補完';
        if (!reason) {
            try {
                const stages = Object.entries(readStageRoutes(body));
                clearedStages[item.id] = stages.filter(([, id]) => id === clearStage).map(([stage]) => stage);
                stageRecipeIds = Object.fromEntries(stages.filter(([, id]) => id !== clearStage));
                validateStageRecipes(item, stageRecipeIds, external);
                preferredUpdate = readPreferredUpdate(body);
                if (preferredUpdate && formalIndex) validatePreferredUpdate(preferredUpdate, formalPreferred(formalIndex, item.id));
            } catch (error) { reason = error.message; }
        }
        if (reason) { pending.push({ id: item.id, reason }); continue; }
        decisions[item.id] = { fingerprint: registry.fingerprint, provider_id: registry.provider_id, name, folder, external,
            obtainment, recipeId: external ? null : recipe.recipeId, reviewed: true,
            ...(/^reviewOrigin:[ \t]*synthetic[ \t]*\r?$/m.test(text) ? { synthetic: true } : {}),
            ...(preferredUpdate ? { preferredUpdate } : {}),
            ...(Object.keys(stageRecipeIds).length ? { stageRecipeIds } : {}),
            ...(clearedStages[item.id].length ? { clearedStages: clearedStages[item.id] } : {}) };
    }
    return { decisions, pending, clearedStages };
}
module.exports = { draftDecisionState, draftFormalChanged, replaceDraftDecisionState, normalizedSource, renderNormalizedReview, parseNormalizedReview, validateStageRecipes };
