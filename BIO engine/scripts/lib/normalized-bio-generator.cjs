const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { formalBIOIndex } = require('./formal-bio-index.cjs');
const { inputFingerprint, metricValues, metricSnapshot } = require('./bio-publication.cjs');
const { providerRecords, parseMachineDictionary, parseMachineRecipeMappings, classifyMachineRecipe } = require('../../BIO 相關模組/MC解析器模塊/bio/machine_recipe_mapping');
const { parseFrontmatter } = require('../../BIO 相關模組/MC解析器模塊/bio/bio_scanner');
const reader = require('../../BIO 相關模組/搜尋介面模塊/bio_reader_v4');
const { routeKeys } = require('../../BIO 相關模組/MC解析器模塊/bio/bio_update');
const { normalizedSource, validateStageRecipes } = require('./normalized-source.cjs');
const { recipeRefs, routeSource, stripRecipeSource, publishedRecipeRefs } = require('./normalized-recipe-refs.cjs');
const { makeTagSnapshotLookup, tagGroupKey, verifyTagGroup } = require('./tag-recipe-convergence.cjs');
const { formalPreferred, validatePreferredUpdate, replacePreferred, updateStagePreferred } = require('./normalized-preferred.cjs');
const { workspaceName } = require('./bio-workspace.cjs');
const { readDecisionHistory, formalUpdateFolder } = require('./normalized-decision-history.cjs');
const { compareRoutes } = require('./route-comparison.cjs');
const REVIEW_STATUSES = ['EXISTING_ROUTE_CHANGED', 'EXISTING_ROUTE_NOT_IN_SOURCE', 'EXISTING_ROUTE_PROVIDER_UNCONFIRMED'];
const sha = text => createHash('sha256').update(text).digest('hex');
const scalar = value => JSON.stringify(String(value));
const stageNames = { early: '前期', mid: '中期', late: '後期' };
function routeHold(message, details) {
    return Object.assign(new Error(message), { routeHold: details });
}
function generateNormalizedBatch(root, input, decisions, { write = false, targets = null, fromFormal = false, candidate = null, met, priorMet, stamp = new Date().toISOString().replace(/[:.]/g,'-') } = {}) {
    if (met && write) throw Error('MET isolated preview only');
    if (!/^[a-zA-Z0-9_-]+$/.test(stamp)) throw new Error('批次時間戳無效');
    if (fromFormal && !targets?.length) throw new Error('--from-formal 須明確指定 --target');
    const registry = normalizedSource(structuredClone(input));
    if(candidate && (write || fromFormal || targets?.length!==1 ||
        registry.provider_id!=='slimefun5' || !candidate.parent || registry.registryFingerprint!==candidate.parent ||
        !candidate.recipe || decisions[targets[0]]?.recipeId!==candidate.recipe))
        throw Error('STALE_DECISION');
    const snapshotFor = makeTagSnapshotLookup(root, registry.minecraftVersion);
    const eligible = registry.items.filter(item => targets ? targets.includes(item.id) :
        decisions[item.id]?.reviewed && decisions[item.id].fingerprint === registry.fingerprint);
    if (!eligible.length || (targets && new Set(eligible.map(item=>item.id)).size !== new Set(targets).size)) throw new Error('沒有可產生的已審核目標，或指定 ID 不存在');
    const mapping = fs.readFileSync(path.join(root,'Recipe Mapping Draft.md'),'utf8');
    const formalIndex = formalBIOIndex(root,mapping);
    const { inventory, documents, roots } = formalIndex;
    const publishedRefs = publishedRecipeRefs(root);
    if (inventory.conflicts.length || inventory.diagnostics.length) throw new Error('正式 BIO 身分有衝突或無法確認，請先盤點修正');
    const providers = [...providerRecords(mapping).entries()].filter(([,value]) => value.id === registry.provider_id);
    if (!providers.length || new Set(providers.map(([,value])=>value.heading)).size !== 1) throw new Error('Provider Mapping 缺少或有歧義');
    const provider = providers[0][1];
    const machineDictionary = parseMachineDictionary(mapping), machineRules = parseMachineRecipeMappings(mapping);
    if (machineDictionary.diagnostics.length || machineRules.diagnostics.some(value=>value.severity==='ERROR')) throw new Error('Machine Mapping 無效');
    const batch = '@自動化BIO Preview/batch/normalized-' + stamp;
    const manifestPath = batch + '/BIO Publication.json';
    const evidence = '參考資料/OB-SF Normalized/' + stamp + (met ? '-隔離審查' : '') + '.json';
    const evidenceText = JSON.stringify(registry,null,2) + '\n';
    const artifacts = [], destinationPaths = new Set(), currentDocs = new Map(documents.map(value=>[value.path,value]));
    const unchanged = [], routeDifferences = [], held = [];
    const decisionFile = path.join(root, workspaceName(root, 'decisions'));
    const storedDecisions = fs.existsSync(decisionFile) ? JSON.parse(fs.readFileSync(decisionFile, 'utf8')).normalizedTargets || {} : {};
    const decisionHistory = readDecisionHistory(root);
    const aliases = new Map();
    const normalize = value => String(value).normalize('NFC').replace(/\.md$/i, '').toLowerCase();
    for (const entry of inventory.entries) {
        const metadata = currentDocs.get(entry.path)?.frontmatter;
        for (const name of [entry.path, entry.name, entry.id, entry.bioId, ...[].concat(metadata?.aliases || [])]) {
            if (!name) continue;
            const key = normalize(name);
            const identities = aliases.get(key) || new Set();
            identities.add(entry.key);
            aliases.set(key, identities);
        }
    }
    const catalogPath=path.join(root,"BIO engine/p5-identity.json");
    const bytes=fs.existsSync(catalogPath)?fs.readFileSync(catalogPath,"utf8").replace(/\r\n/g,"\n"):null;
    const pinned=bytes===null?null:reader.validateCatalog(JSON.parse(bytes),sha(bytes),
        fs.readFileSync(path.join(root,"BIO engine/p5-identity.sha256"),"utf8").trim());
    const catalog=pinned && reader.withLiveTargets(pinned,id=>{
        const found=inventory.get('item',id);
        return found.presence==='PRESENT' ? found.matches[0].path : undefined;
    });
    const routeKey = route => route.external ? JSON.stringify([route.provider, 'external', route.sourceText]) :
        JSON.stringify([route.provider, routeKeys(route, value=>resolveName(value,catalog,aliases,normalize)).exact]);
    function reference(id) {
        if(registry.provider_id==='slimefun5' && !reader.canonicalEntry(catalog,id))throw Error('UNKNOWN_IDENTITY '+id);
        if(!/^(minecraft:[a-z0-9_./-]+|slimefun:[A-Z0-9_.-]+)$/.test(id))throw Error("UNKNOWN_IDENTITY "+id);
        const match = inventory.get('item', id);
        if (match.presence === 'CONFLICT') throw new Error('材料 BIO 身分有歧義：' + id);
        if (match.presence === 'PRESENT') return { text: '[[' + match.matches[0].path.replace(/\.md$/i,'') + '|' + match.matches[0].name + ']]',
            field: match.matches[0].type.endsWith('drop') ? 'drop' : match.matches[0].type === 'sf-GEO' ? 'GEO' : 'item' };
        return { text: id, field: 'item' };
    }
    function material(ingredient, indent='\t') {
        if (ingredient.kind === 'item') {
            const link = reference(ingredient.id);
            return [indent + '- [' + link.field + ':: ' + link.text + '] (qty:: ' + ingredient.qty + ')'];
        }
        if (ingredient.kind === 'tag') {
            const collection = inventory.get('tag',ingredient.id);
            if (collection.presence === 'CONFLICT') throw new Error('Tag BIO 身分有歧義：'+ingredient.id);
            if (collection.presence === 'PRESENT') return [indent+'- [item:: [['+collection.matches[0].path.replace(/\.md$/i,'')+'|'+collection.matches[0].name+']]] (qty:: '+ingredient.qty+')'];
        }
        const choices = ingredient.kind === 'tag' ? (ingredient.values || []).map(id=>({kind:'item',id,qty:1})) : ingredient.alternatives;
        if (!choices?.length || choices.some(value=>value.kind!=='item' || !Number.isSafeInteger(value.qty) || value.qty<=0)) throw new Error('集合／擇一材料尚未完整標準化');
        return [indent + '- **擇一材料** (qty:: ' + ingredient.qty + ')', ...choices.map(value => {
            const link = reference(value.id);
            return indent + '\t- [' + link.field + ':: ' + link.text + ']' + (value.qty===1?'':' (qty:: '+value.qty+')');
        })];
    }
    function generateItem(item) {
        if (!item.id.startsWith('slimefun:') && !item.id.startsWith('minecraft:')) throw new Error('此 namespace 尚未定義 BIO 身分 adapter：'+item.id);
        if(registry.provider_id==="slimefun5"&&!reader.canonicalEntry(catalog,item.id))throw Error("UNKNOWN_OUTPUT "+item.id);
        const existing = inventory.get('item', item.id);
        if (fromFormal && existing.presence !== 'PRESENT') throw new Error('--from-formal 需要唯一正式 BIO：' + item.id);
        const queued = !fromFormal || Boolean(registry.completeness);
        if (item.foreignIdentity && (!fromFormal || existing.presence !== 'PRESENT'))
            throw new Error('其他擁有者的物品只能用 --from-formal 併入既有正式 BIO：' + item.id);
        const decision = !queued ? { name: existing.matches[0].name, folder: path.posix.dirname(existing.matches[0].path) } : decisions[item.id];
        if (queued && (!decision?.reviewed || decision.fingerprint !== registry.fingerprint)) throw new Error('目標尚未完成目前來源的 Review：' + item.id);
        validateStageRecipes(item, decision.stageRecipeIds, decision.external);
        const stageSelections = Object.entries(decision.stageRecipeIds || {});
        if (!roots.some(value=>value.folder===decision.folder || (value.recursive && decision.folder.startsWith(value.folder+'/'))) ||
            /[\\:*?"<>|\[\]#\r\n]/.test(decision.name) || !decision.name || /[. ]$/.test(decision.name) ||
            decision.folder.split('/').some(part=>!part || part.startsWith('.'))) throw new Error('正式名稱／資料夾無效');
        const target = decision.folder + '/' + decision.name + '.md';
        const providerFolder = providers.find(([folder]) => folder === decision.folder || decision.folder.startsWith(folder + '/'))?.[0];
        if (!providerFolder && existing.presence !== 'PRESENT') throw new Error('正式目的地的 Provider 與來源不符');
        if ([...currentDocs.keys()].some(p=>p!==target && p.normalize("NFC").toLowerCase()===target.normalize("NFC").toLowerCase()))throw Error("PATH_CONFLICT");
        if (destinationPaths.has(target.toLowerCase())) throw new Error('同批正式目的地重複');
        destinationPaths.add(target.toLowerCase());
        if (existing.presence === 'PRESENT' && existing.matches[0].path !== target) throw new Error('既有 BIO 不可在生成時改名或搬移：' + item.id);
        if (currentDocs.has(target) && existing.presence !== 'PRESENT') throw new Error('正式目的地已被其他身分占用');
        const original = currentDocs.get(target)?.text;
        const originalMetadata = original ? parseFrontmatter(original) : null;
        const originalParsed = original ? reader.parseBIO(original, { ...originalMetadata, sourceRecipeRefs: publishedRefs.get(target) }) : null;
        if (originalParsed && (originalParsed.diagnostics.length || originalParsed.recipes.filter(value=>value.preferred).length!==1)) throw new Error('既有 BIO 須先確認唯一 Preferred：' + target);
        if (decision.preferredUpdate) validatePreferredUpdate(decision.preferredUpdate, formalPreferred(formalIndex, item.id));
        const selectedPreferred = route => route.provider === provider.heading && (decision.external
            ? route.external && route.sourceText === '外部取得：' + decision.obtainment
            : (route.sourceRecipeIds || [route.sourceRecipeId]).includes(decision.recipeId));
        const superseded = new Set();
        const switchesPreferred = () => Boolean(original && decision.preferredUpdate?.mode === 'replace' &&
            !originalParsed.recipes.some(route => route.preferred && !superseded.has(route) && selectedPreferred(route)));
        const sections = new Map();
        const headings = section => ['### ' + section, '', '##### ' + provider.heading, ''];
        const routeIds = route => route.sourceRecipeIds?.length ? route.sourceRecipeIds : route.sourceRecipeId ? [route.sourceRecipeId] : [];
        const existingRoutes = originalParsed?.recipes || [];
        const sourceKey = (route, recipeId) => JSON.stringify([route.provider, recipeId]);
        const seenSources = new Map();
        for (const route of existingRoutes) {
            for (const id of routeIds(route)) seenSources.set(sourceKey(route, id), route);
        }
        const seenUnidentified = new Set(existingRoutes.filter(route => !route.sourceRecipeId).map(routeKey));
        const sourceIds = new Set(item.recipes.map(recipe => recipe.recipeId));
        const confirmed = new Set(), rebound = new Map(), bound = new Map(), locatedRoutes = [];
        const contentKey = route => {
            const ingredients = route.ingredients.map(value => value.choices?.length
                ? { ...value, name: '', type: undefined } : value);
            try { return routeKey({ ...route, ingredients }); } catch { return null; }
        };
        const rebindable = existingRoutes.filter(route => !route.external && !route.tagRepresentative &&
            !routeIds(route).some(id => sourceIds.has(id))).map(route => ({ route, key: contentKey(route),
            withoutProvider: route.provider ? null : contentKey({ ...route, provider: provider.heading }) }));
        const isChosen = ids => decision.preferredUpdate?.mode === 'replace' && ids.includes(decision.recipeId) ||
            stageSelections.some(([, id]) => ids.includes(id));
        const alternativeHold = (existingRoute, route, ids) => routeHold('選定的擇一材料與正式 BIO 目前顯示的預設材料不同，須人工確認：' + target, {
            status: 'ALTERNATIVE_DEFAULT_HOLD', recipeId: ids, existingRoute: reader.recipeLabel(existingRoute), selectedRoute: reader.recipeLabel(route) });
        function addRoute(section, block, recipeIdOrIds, expectedOutputs) {
            const parsed = reader.parseBIO([...headings(section), ...block].join('\n'));
            if (parsed.diagnostics.length || parsed.recipes.length !== 1) throw new Error('候選取得路線無法唯一解析：' + item.id);
            const route = parsed.recipes[0];
            if(registry.provider_id==="slimefun5" && route.sourceRecipeId){
                const bound=reader.canonicalView(route,catalog,item.id);
                if(bound.identityError)throw Error(bound.identityError+" "+route.sourceRecipeId);
            }
            if (expectedOutputs && JSON.stringify(reader.routeOutputSemantics(route)) !== JSON.stringify(expectedOutputs))
                throw new Error('候選配方機率或副產物無法完整讀回：' + item.id);
            const ids = Array.isArray(recipeIdOrIds) ? recipeIdOrIds : recipeIdOrIds ? [recipeIdOrIds] : [];
            if (ids.length) {
                const matched = ids.map(id => seenSources.get(sourceKey(route, id)));
                const uniqueMatched = new Set(matched.filter(Boolean));
                if (uniqueMatched.size) {
                    const [existingRoute] = uniqueMatched, existingIds = routeIds(existingRoute);
                    const exact = routeKey(existingRoute) === routeKey(route), key = contentKey(route);
                    matched.forEach((value, index) => { if (value) bound.set(ids[index], value); });
                    if (uniqueMatched.size === 1 && existingIds.length === ids.length && existingIds.every((id, index) => id === ids[index]) &&
                        (exact || key && contentKey(existingRoute) === key) &&
                        (!existingRoute.sourceMachineId || existingRoute.sourceMachineId === route.sourceMachineId)) {
                        if (!exact && isChosen(ids)) throw alternativeHold(existingRoute, route, ids);
                        confirmed.add(existingRoute);
                        return;
                    }
                    if (exact || key && [...uniqueMatched].some(value => contentKey(value) === key))
                        throw routeHold('同一來源 Recipe ID 的設備或來源綁定已變更，但配方文字相同，無法並列比較，請人工核對：' + ids[0] +
                            '（' + target + '；' + reader.recipeLabel(existingRoute) + '）', { status: 'RECIPE_CONTENT_HOLD', recipeId: ids,
                            existingRoute: reader.recipeLabel(existingRoute), selectedRoute: reader.recipeLabel(route) });
                    for (const value of uniqueMatched) {
                        superseded.add(value); confirmed.add(value);
                        const previous = routeIds(value);
                        const row = { itemId: item.id, provider: registry.provider_id, recipeId: ids.length > 1 ? ids : ids[0],
                            previousRecipeId: previous.length > 1 ? previous : previous[0], status: 'EXISTING_ROUTE_CHANGED',
                            before: reader.recipeLabel(value), after: reader.recipeLabel(route),
                            changes: compareRoutes(value, route, name => resolveName(name, catalog, aliases, normalize)),
                            previousRouteKey: reader.sourceRouteKey(value), preferred: Boolean(value.preferred),
                            preferredStages: value.preferredStages || [], existingRoutesRetained: true };
                        locatedRoutes.push({ row, route: value });
                        routeDifferences.push(row);
                    }
                    for (const id of ids) seenSources.set(sourceKey(route, id), route);
                    if (!sections.has(section)) sections.set(section, []);
                    sections.get(section).push(...block.filter(line => !/^<!-- preferred(?:: \w+)? -->$/.test(line)));
                    return;
                }
                const key = contentKey(route);
                const same = key && rebindable.find(entry => entry.key === key && !confirmed.has(entry.route) &&
                    (!entry.route.sourceMachineId || entry.route.sourceMachineId === route.sourceMachineId));
                if (same) {
                    if (isChosen(ids) && routeKey(same.route) !== routeKey(route)) throw alternativeHold(same.route, route, ids);
                    confirmed.add(same.route);
                    for (const id of ids) bound.set(id, same.route);
                    rebound.set(same.route, { ids, machineId: route.sourceMachineId || null });
                    const previous = routeIds(same.route);
                    routeDifferences.push({ itemId: item.id, provider: registry.provider_id, recipeId: ids.length > 1 ? ids : ids[0],
                        previousRecipeId: previous.length > 1 ? previous : previous[0] ?? null,
                        status: 'EXISTING_ROUTE_REBOUND', existingRoutesRetained: true });
                    return;
                }
                const unlabelled = key && rebindable.find(entry => entry.withoutProvider === key && !confirmed.has(entry.route));
                if (unlabelled) {
                    confirmed.add(unlabelled.route);
                    routeDifferences.push({ itemId: item.id, provider: registry.provider_id, recipeId: ids.length > 1 ? ids : ids[0],
                        status: 'EXISTING_ROUTE_PROVIDER_UNCONFIRMED', route: reader.recipeLabel(unlabelled.route), existingRoutesRetained: true });
                }
                for (const id of ids) seenSources.set(sourceKey(route, id), route);
            } else {
                const key = routeKey(route);
                if (seenUnidentified.has(key)) return;
                seenUnidentified.add(key);
            }
            if (original) routeDifferences.push({ itemId: item.id, provider: registry.provider_id,
                recipeId: ids.length > 1 ? ids : (ids[0] ?? null), status: 'CANDIDATE_ADDITION', existingRoutesRetained: true });
            if (!sections.has(section)) sections.set(section, []);
            sections.get(section).push(...block);
        }
        if (decision.external) {
            if (!decision.obtainment?.trim() || /[\r\n<>]/.test(decision.obtainment)) throw new Error('外部取得說明無效');
            addRoute('外部取得', [...(!original ? ['<!-- preferred -->'] : []), '- 外部取得：' + decision.obtainment]);
        } else {
            if (!fromFormal && !item.recipes.some(value=>value.recipeId===decision.recipeId)) throw new Error('已選配方不存在');
            for (const recipe of item.recipes) {
                if (['SPECIAL','UNSUPPORTED','ERROR'].includes(recipe.status) || recipe.recipeKind==='external') {
                    if (fromFormal) {
                        routeDifferences.push({ itemId: item.id, recipeId: recipe.recipeId, status: 'MANUAL_REVIEW_REQUIRED' });
                        continue;
                    }
                    throw new Error('尚有特殊／動態配方，須先人工補完：'+item.id);
                }
                if (!recipe.ingredients.length) throw new Error('非外部取得路線缺少材料，不能推定為 Base：'+item.id);
            }
            const tagGroups = new Map();
            const convergedFor = new Map();
            for (const recipe of item.recipes) {
                if (['SPECIAL','UNSUPPORTED','ERROR'].includes(recipe.status) || recipe.recipeKind==='external') continue;
                const key = tagGroupKey(recipe);
                if (!key) continue;
                if (!tagGroups.has(key)) tagGroups.set(key, []);
                tagGroups.get(key).push(recipe);
            }
            for (const group of tagGroups.values()) {
                const proof = verifyTagGroup(group, snapshotFor);
                if (!proof || inventory.get('tag', proof.id).presence !== 'MISSING') continue;
                const { index: varyIndex, qty: varyQty, byMember } = proof;
                const groupIds = new Set(group.map(r => r.recipeId));
                const selectedIds = new Set([decision.recipeId, ...stageSelections.map(([, id]) => id)].filter(id => groupIds.has(id)));
                if (selectedIds.size > 1) continue;
                const orderedMembers = [...byMember.keys()].sort((a, b) => a.localeCompare(b));
                const sorted = orderedMembers.map(id => byMember.get(id));
                const stableIds = sorted.map(recipe => recipe.recipeId);
                const prior = seenSources.get(sourceKey({ provider: provider.heading }, stableIds[0]));
                const priorName = prior?.ingredients[varyIndex]?.name;
                const selected = group.find(recipe => selectedIds.has(recipe.recipeId))?.ingredients[varyIndex].id ||
                    orderedMembers.find(id => reader.readLink(reference(id).text).name === priorName);
                const alternatives = (selected ? [selected, ...orderedMembers.filter(id => id !== selected)] : orderedMembers)
                    .map(id => ({ kind: 'item', id, qty: 1 }));
                const convergedIngredients = sorted[0].ingredients.map((ing, idx) => idx === varyIndex
                    ? { kind: 'alternatives', qty: varyQty, alternatives }
                    : ing);
                const merged = { ...sorted[0], ingredients: convergedIngredients,
                    sourceRecipeIds: stableIds };
                for (const r of sorted) convergedFor.set(r.recipeId, r === sorted[0] ? merged : 'SKIP');
            }
            for (const rawRecipe of item.recipes) {
                if (['SPECIAL','UNSUPPORTED','ERROR'].includes(rawRecipe.status) || rawRecipe.recipeKind==='external') continue;
                const entry = convergedFor.get(rawRecipe.recipeId);
                if (entry === 'SKIP') continue;
                const recipe = entry || rawRecipe;
                const ids = entry?.sourceRecipeIds || [rawRecipe.recipeId];
                const machineId = recipe.machineId;
                if(registry.provider_id==="slimefun5" && machineId && !/^slimefun:[A-Z0-9_.-]+$/.test(machineId))throw Error("UNKNOWN_MACHINE "+machineId);
                const entryById=reader.canonicalEntry(catalog,machineId);
                if(registry.provider_id==="slimefun5" && machineId && (!entryById?.machine?.mapped || !entryById.machine.classified || (entryById.machine.sourceTypes && !entryById.machine.sourceTypes.includes(recipe.sourceType))))throw Error("UNKNOWN_MACHINE "+machineId);
                const machineLink = recipe.machineId ? reference(recipe.machineId).text : null;
                const machine = reader.isManualMachine(recipe.machine) && recipe.machine ? recipe.machine :
                    machineLink?.startsWith('[[') ? machineLink :
                    entryById?.machine?.original || (registry.provider_id!=="slimefun5" && (machineDictionary.machines.get(machineId?.split(":").at(-1)) || recipe.machine)) || machineLink;
                if (!machine || machine===recipe.machineId || /^[a-z]+:/.test(machine)) throw new Error('生產設備無法從共用 Mapping 確認：' + (recipe.machineId || recipe.sourceType));
                const classified = classifyMachineRecipe({ machine, sourceType: recipe.sourceType, provider: provider.heading,
                    section: recipe.section || '常規' }, machineRules.rules);
                if (classified.diagnostics.length) throw new Error('配方分類待確認：' + item.id);
                const byproducts = (recipe.byproducts || []).map(product => ({
                    ...product, text: reference(product.id).text
                }));
                const expectedOutputs = reader.routeOutputSemantics({ chance: recipe.chance,
                    byproducts: byproducts.map(product => ({ ...reader.readLink(product.text), qty: product.qty })) });
                addRoute(classified.section, [
                    ...(!original && ids.includes(decision.recipeId) ? ['<!-- preferred -->'] : []),
                    ...stageSelections.filter(([, id]) => ids.includes(id))
                        .map(([stage]) => '<!-- preferred: ' + stage + ' -->'),
                    '- **生產設備**：(Machine:: ' + (machine.startsWith('[[') || reader.isManualMachine(machine) ? machine : '[['+machine+']]') + ')',
                    ...recipe.ingredients.flatMap(value=>material(value)), '\t- [output:: ' + recipe.output + ']',
                    ...(recipe.chance ? ['\t- [chance:: ' + recipe.chance.numerator + '/' + recipe.chance.denominator + ']'] : []),
                    ...byproducts.map(product => '\t- [byproduct:: ' + product.text + '] (qty:: ' + product.qty + ')'),
                    '<!-- obsf:source-recipe ' + ids.join(',') + ' -->',
                    ...(recipe.machineId ? ['<!-- obsf:source-machine ' + recipe.machineId + ' -->'] : [])],
                    ids.length > 1 ? ids : ids[0], expectedOutputs);
            }
            for (const { route } of rebindable) {
                if (confirmed.has(route) || route.provider !== provider.heading) continue;
                const ids = routeIds(route);
                const row = { itemId: item.id, provider: registry.provider_id, recipeId: ids.length > 1 ? ids : ids[0] ?? null,
                    status: 'EXISTING_ROUTE_NOT_IN_SOURCE', route: reader.recipeLabel(route), preferred: Boolean(route.preferred),
                    preferredStages: route.preferredStages || [], existingRoutesRetained: true };
                locatedRoutes.push({ row, route });
                routeDifferences.push(row);
            }
        }
        const stageEdits = [];
        for (const [stage, id] of original ? stageSelections : []) {
            const prior = existingRoutes.find(route => route.preferredStages?.includes(stage)), selected = bound.get(id);
            if (prior === selected) continue;
            if (prior) throw routeHold('現有正式 BIO 的' + stageNames[stage] + '預設與本次選擇無法證明是同一條配方，須人工確認：' + target +
                '；正式 ' + reader.recipeLabel(prior) + '；本次選擇 ' + id + '。既有標記與決策均保留。要改選時，先以「清除既有預設」發布移除標記，再指定新配方', {
                status: 'STAGE_PREFERRED_HOLD', stage, recipeId: id, existingRecipeId: routeIds(prior), existingRoute: reader.recipeLabel(prior) });
            stageEdits.push({ stage, action: 'set', recipeId: id,
                select: route => route.provider === provider.heading && routeIds(route).includes(id) });
        }
        for (const stage of original ? decision.clearedStages || [] : []) {
            const prior = existingRoutes.find(route => route.preferredStages?.includes(stage));
            if (prior) stageEdits.push({ stage, action: 'clear', recipeId: routeIds(prior)[0] ?? null });
        }
        const switchPreferred = switchesPreferred();
        if (!sections.size && !switchPreferred && !stageEdits.length && !locatedRoutes.length) { unchanged.push(item.id); return; }
        const lines = [...sections].flatMap(([section, block]) => [...headings(section), ...block, '']);
        const preview = '@自動化BIO Preview/plugin/' + decision.name + '--' + stamp + '-' + sha(item.id).slice(0, 12) + (met ? '-隔離審查' : '') + '.preview.md';
        const metadata = { preview_source:'plugin', preview_mode:'plugin', preview_evidence:evidence,
            ...(decision.preferredUpdate ? { preview_formal_sha256: decision.preferredUpdate.sha256 } : {}),
            preview_recipe_provider: providerFolder || providers[0][0],
            preview_registry_sha256:sha(evidenceText), preview_manifest:manifestPath, publish_target:target };
        let text;
        if (original) {
            
            const rootHeading = original.match(/^# 合成\/取得\s*$/m);
            if (!rootHeading) throw new Error('既有 BIO 缺少合成/取得根標題');
            const rest = original.slice(rootHeading.index + rootHeading[0].length);
            const next = rest.search(/^#\s/m);
            const at = next < 0 ? original.length : rootHeading.index + rootHeading[0].length + next;
            text = lines.length ? original.slice(0,at) + '\n' + lines.join('\n') + '\n' + original.slice(at) : original;
            text = text.replace(/^(\uFEFF?---\r?\n[\s\S]*?)(\r?\n---)/, (_,body,end)=>body.replace(/^output:[^\r\n]*(?:\r?\n|$)/m, '')+'\n'+Object.entries(metadata).map(([key,value])=>key+': '+scalar(value)).join('\n')+end);
            text = text.replace(/\r?\n---(?:\r?\n|$)/, match=>match+'\n#未人工檢查\n#更新需人工解析\n');
        } else {
            const sf = item.id.startsWith('slimefun:');
            const fields = { type: sf?'sf-item':'mc-item', id: sf?item.id.slice(9):item.id.slice(10).toUpperCase(),
                ...(sf?{}:{minecraft_id:item.id}), provider_id:registry.provider_id, generated_by:'obsf-normalized-generator', ...metadata };
            text = '---\n'+Object.entries(fields).map(([key,value])=>key+': '+scalar(value)).join('\n')+'\n---\n\n#未人工檢查\n#需攻略補充\n\n# 合成/取得\n\n'+lines.join('\n')+'\n# 用途\n\n- \n\n# 產物\n\n- \n';
        }
        text = reader.cleanBioText(text,parseFrontmatter(text));
        const metEvidence = [], metBindings = [];
        const metadataForParse = { metEvidence, ...parseFrontmatter(text), sourceRecipeRefs: reboundRefs(existingRoutes, publishedRefs.get(target), rebound, superseded) };
        if (switchPreferred) text = replacePreferred(text, metadataForParse, selectedPreferred);
        text = updateStagePreferred(text, metadataForParse, stageEdits);
        if (met) {
            const contract = require('../../SF5-MET/contract.cjs');
            const positions = new Map();
            const prior = reader.parseBIO(text, metadataForParse, {onRecipe: (route, line) => positions.set(route,line)});
            if (prior.diagnostics.length) throw Error('MET 原配方解析失敗');
            const front = text.match(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/)?.[0] ?? '';
            const body = text.slice(front.length).split('\n');
            for (const route of [...prior.recipes].reverse()) {
                if (route.external || !route.machine) continue;
                const ids = route.sourceRecipeIds || [route.sourceRecipeId];
                const recipes = ids.map(id => item.recipes.find(r => r.recipeId === id));
                if (!ids[0] || !recipes.every(Boolean)) continue;
                const rows = recipes.map(r => contract.normalize(item.id,r,met.machines,met,registry.provider_id));
                const values = contract.bioMetrics(rows,met);
                const at = positions.get(route);
                let end = at + 1;
                while (end < body.length && !/^\s*(?:#|-\s*.*\(Machine\s*::|-\s*\[output\s*::)/i.test(body[end])) end++;
                const insert = /^\s*-\s*\[output\s*::/i.test(body[end] || '') ? end : at + 1;
                const tags = ['tick','energy'].filter(key => !route[key] && reader.cleanMetric(values[key])).map(key => reader.formatBioMetric(key,values[key]));
                if (route.machineMetrics) throw Error('MET duplicate evidence');
                metEvidence.push(rows);
                metBindings.push({ids,checksum:reader.metricChecksum(rows)});
                body.splice(insert,0,...tags);
            }
            const capacity = contract.bioCapacity(met.machines[item.id]);
            metadataForParse.metBindings = metBindings;
            if (reader.cleanMetric(capacity) && !prior.capacity) body.unshift(reader.formatBioMetric('capacity',capacity),'');
            text = front + body.join('\n');
        }
        const parsed = reader.parseBIO(text, metadataForParse);
        for (const { row, route } of locatedRoutes) row.source = routeSource(existingRoutes, parsed.recipes, route);
        if (parsed.diagnostics.length) throw new Error('產生的 BIO 未通過配方解析');
        const refs = recipeRefs(parsed.recipes);
        text = stripRecipeSource(text);
        if (met) {
            require('../../SF5-MET/contract.cjs').checkBioMetrics(parsed,met,item.id);
            const contract = require('../../SF5-MET/contract.cjs');
            const display = [];
            const name = value => String(value || '未登錄設備').split('/').pop().replace(/\.md$/,'');
            const device = met.machines[item.id];
            if (!parsed.capacity && contract.bioCapacity(device)?.state === 'UNKNOWN')
                display.push('- ' + decision.name + ' ｜ 儲能 ｜ 原始設定 ' +
                    (device.capacity ?? device.effective?.getCapacity ?? device.firstStartConfiguration?.getCapacity) +
                    ' J，尚缺正式設定及設備版本核對');
            for (const route of parsed.recipes) {
                if (!route.machineMetrics) continue;
                const values = contract.bioMetrics(route.machineMetrics,met);
                const title = decision.name + ' × ' + route.output + ' ｜ ' + name(route.machine) +
                    ' ｜ ' + route.ingredients.map(i=>name(i.name)+' × '+i.qty).join('、');
                for (const row of route.machineMetrics) {
                    const p = row.metrics, machine = met.machines[row.machineId];
                    const missing = [];
                    if (!route.tick && values.tick.state === 'UNKNOWN') missing.push('耗時：' +
                        (p?.overflowDelayMCTicks != null ? '一般 ' + p.delayMCTicks + '、滿槽 ' + p.overflowDelayMCTicks + ' MC tick，依條件不同' :
                        p?.progressTicks != null ? p.progressTicks + ' SF tick，' +
                            (machine?.status === 'STATIC_PROVEN' && Number.isInteger(machine.speed) && machine.speed > 0
                                ? '' : '尚缺有效速度，') +
                            (row.reasons.includes('ticker') ? '設備或配方證據不足，無法套用 SF5 官方預設間隔' :
                                '須確認單批完成時間，不能直接採用連續週期') :
                        row.raw?.value != null ? row.raw.value + ' ' + row.raw.unit + '，尚缺 MC tick 換算' : '尚缺可核對的固定製作時間'));
                    if (!route.energy && values.energy.state === 'UNKNOWN' && p?.energy !== 'NOT_APPLICABLE')
                        missing.push('能量：' + (p?.batchJ != null ? '每批 ' + p.batchJ + ' J' :
                            machine?.consumption != null ? '設備設定 ' + machine.consumption + ' J' : '未取得扣電資料') +
                            '，須核對扣電頻率及固定速率');
                    if (missing.length) display.push('- ' + title + ' ｜ ' + missing.join(' ｜ '));
                }
            }
            if (display.length) text += '\n\n## 待確認清單（僅供審查）\n\n' + display.join('\n') + '\n';
        }
        if (reader.parseBIO(text, { ...metadataForParse, sourceRecipeRefs: refs }).diagnostics.length) throw new Error('產生的 BIO 來源配方索引無效');
        artifacts.push({ path: preview, text, target, refs, itemId: item.id,
            ...(met ? {metEvidence,metBindings,device:met.machines[item.id],
                priorEvidence:priorMet?.normalized?.filter(x=>x.itemId===item.id && metEvidence.flat().some(row=>row.provider===x.provider && row.recipeId===x.row.recipeId)),
                publication:{timingBasis:require('../../SF5-MET/contract.cjs').sf5Defaults,metEvidenceSHA256:sha(JSON.stringify(metEvidence)),decision:decision.recipeId,itemId:item.id,config:met.config}} : {}),
            stageChanges: stageEdits.map(({ stage, action, recipeId }) => ({ stage, action, recipeId })),
            decision: queued ? { itemId: item.id, sha256: decisionHistory.state(item.id, storedDecisions[item.id] && decision) }
                : { itemId: item.id, mode: 'formal-update' } });
    }
    let firstHold;
    for (const item of eligible) {
        const checkpoint = routeDifferences.length;
        try { generateItem(item); }
        catch (error) {
            if (!error.routeHold) throw error;
            routeDifferences.length = checkpoint;
            held.push({ itemId: item.id, ...error.routeHold, message: error.message });
            firstHold ??= error;
        }
    }
    if (held.length === eligible.length) throw firstHold;
    const snapshots = artifacts.map(value => [value.target,metricSnapshot(value.text)]).filter(([,value]) => value);
    const manifest = { schemaVersion:1,
        ...(snapshots.length ? {metricSnapshots:Object.fromEntries(snapshots),
            metricValues:Object.fromEntries(artifacts.map(a=>[a.target,metricValues(a.text)]).filter(([,values])=>values))} : {}),
        ...(met ? {metEvidence:artifacts.map(value => value.metEvidence),
            metReview:artifacts.map(({path,target,refs,metBindings,publication,priorEvidence,device}) =>
                ({path,target,sourceRecipeRefs:refs,metBindings,publication,priorEvidence,device}))} : {}),
        kind:'obsf-bio-publication', batchDirectory:batch, inputFingerprint:inputFingerprint(root),
        ...(eligible.some(item => decisions[item.id]?.synthetic) ? { reviewOrigin: 'synthetic' } : {}),
        normalizedSourceSHA256:sha(evidenceText), normalizedFingerprint:registry.fingerprint, entries:[],
        normalizedRecipeRefs: Object.fromEntries(artifacts.filter(value => value.refs).map(value => [value.target,value.refs])),
        reviewDecisions: Object.fromEntries(artifacts.map(value => [value.target, value.decision])),
        stageChanges: Object.fromEntries(artifacts.filter(value => value.stageChanges.length).map(value => [value.target, value.stageChanges])),
        ...(held.length ? { heldItems: held } : {}),
        routeReviews: Object.fromEntries(artifacts.map(value => [value.target, routeDifferences.filter(row =>
            row.itemId === value.itemId && REVIEW_STATUSES.includes(row.status))])
            .filter(([, rows]) => rows.length)) };
    const formalUpdates = artifacts.filter(value => value.decision.mode === 'formal-update');
    const outputs = artifacts.length ? [{path:evidence,text:evidenceText}, ...artifacts,
        ...(formalUpdates.length ? [{ path: formalUpdateFolder + '/' + stamp + '.json', text: JSON.stringify({ schemaVersion: 1, manifest: manifestPath,
            normalizedSourceSHA256: sha(evidenceText), items: Object.fromEntries(formalUpdates.map(value => [value.target, value.itemId])) }, null, 2) + '\n' }] : []),
        {path:manifestPath,text:JSON.stringify(manifest,null,2)+'\n'}] : [];
    for (const output of outputs) if (fs.existsSync(path.join(root,output.path))) throw new Error('輸出已存在：'+output.path);
    if (write) for (const output of outputs) { fs.mkdirSync(path.dirname(path.join(root,output.path)),{recursive:true}); fs.writeFileSync(path.join(root,output.path),output.text,{flag:'wx'}); }
    return { dryRun:!write, manifest:artifacts.length ? manifestPath : null, fingerprint:registry.fingerprint, previews:artifacts.map(value=>value.path),
        ...(met ? {metManifest:manifest,metPreviews:artifacts.map(({path,text,refs,publication,metEvidence,metBindings,priorEvidence})=>({path,body:text,sourceRecipeRefs:refs,publication,metEvidence,metBindings,priorEvidence}))} : {}),
        ...(candidate ? {candidatePreview:artifacts[0]?.text ?? null,
        reviewedRoutes:eligible.filter(item=>!fromFormal && decisions[item.id]?.recipeId)
            .map(item=>({canonicalId:item.id,recipeId:decisions[item.id].recipeId,
                existingPreferred:decisions[item.id].preferredUpdate?.mode ?? null}))} : {}),
        unchanged, held, routeDifferences,
        notSelected:registry.items.length-eligible.length, formalBIOsWritten:0 };
}
function reboundRefs(routes, published, rebound, superseded) {
    if (!rebound.size && !superseded.size) return published;
    const counts = new Map(), refs = new Map((published || []).map(ref => [JSON.stringify(ref.slice(0, 2)), ref]));
    for (const route of routes) {
        if (route.external || route.tagRepresentative) continue;
        const key = reader.sourceRouteKey(route), index = counts.get(key) || 0;
        counts.set(key, index + 1);
        if (superseded.has(route)) refs.delete(JSON.stringify([key, index]));
        const next = rebound.get(route);
        if (next) refs.set(JSON.stringify([key, index]), [key, index, next.ids.length > 1 ? next.ids : next.ids[0], next.machineId]);
    }
    return refs.size ? [...refs.values()] : undefined;
}
function resolveName(value, catalog, aliases, normalize) {

        if(catalog?.ambiguous.includes(normalize(value)))throw Error("AMBIGUOUS_IDENTITY "+value);
        if (value && reader.isManualMachine(value)) return 'manual';
        if(typeof value==="string" && value.includes(":")){
            if(!reader.canonicalEntry(catalog,value))throw Error("UNKNOWN_IDENTITY "+value);
            return "item:"+value;
        }
        const matches = aliases.get(normalize(value));
        return matches?.size === 1 ? [...matches][0] : value;
    }
module.exports = { generateNormalizedBatch, resolveName };
