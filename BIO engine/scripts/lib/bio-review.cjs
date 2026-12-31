const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { parseFrontmatter } = require('../../BIO 相關模組/MC解析器模塊/bio/bio_scanner');
const reader = require('../../BIO 相關模組/搜尋介面模塊/bio_reader_v4');
const { previewRoots } = require('./bio-preview-paths.cjs');
const { checkDependencies, inspectPreferredDependencies } = require('./bio-dependency-check.cjs');
const { makeTagSnapshotLookup, verifyTagGroup } = require('./tag-recipe-convergence.cjs');
const { routeKeys } = require('../../BIO 相關模組/MC解析器模塊/bio/bio_update');
const { bioIdentity } = require('../../BIO 相關模組/MC解析器模塊/bio/bio_inventory');
const stableHash = value => createHash('sha256').update(value).digest('hex');
const qualified = value => /^(?:#|[a-z0-9_.-]+:)/i.test(String(value));
const key = value => String(value).replace(/\\/g, '/').replace(/\.md$/i, '').normalize('NFC').toLowerCase();

const { formalRoots, isFormalPath, providerRecords } = require('../../BIO 相關模組/MC解析器模塊/bio/machine_recipe_mapping');

function canonicalIdentity(metadata) {
    const { kind, id } = bioIdentity(metadata);
    return id && (kind === 'tag' ? '#' + id : id);
}

function ingredientTotals(ingredients) {
    const options = value => value.kind === 'alternatives'
        ? value.alternatives.flatMap(choice => options(choice).map(([id, qty]) => [id, qty * choice.qty]))
        : value.kind === 'tag' && value.values?.length ? value.values.map(id => [id, 1])
        : [[(value.kind === 'tag' ? '#' : '') + value.id, 1]];
    const totals = new Map();
    for (const ingredient of ingredients) {
        const role = JSON.stringify([ingredient.kind === 'item', ...options(ingredient).map(option => JSON.stringify(option)).sort()]);
        totals.set(role, (totals.get(role) || 0) + ingredient.qty);
    }
    return JSON.stringify([...totals].sort(([a], [b]) => a < b ? -1 : 1));
}

function walkMarkdown(root, folder, visit, recursive = true) {
    const directory = path.join(root, folder);
    const info = fs.lstatSync(directory, { throwIfNoEntry: false });
    if (!info) return;
    if (!info.isDirectory() || info.isSymbolicLink() ||
        path.relative(fs.realpathSync(root), fs.realpathSync(directory)) !== path.normalize(folder)) throw new Error('無效 BIO 資料夾：' + folder);
    for (const entry of fs.readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
        const relative = folder + '/' + entry.name;
        if (entry.isDirectory() && recursive) walkMarkdown(root, relative, visit);
        if (entry.isFile() && /\.md$/i.test(entry.name)) visit(relative, fs.readFileSync(path.join(root, relative), 'utf8'));
    }
}

function readStandalonePreviews(root) {
    const drafts = [];
    const published = new Set();
    const receipts = path.join(root, '開發資料/review', 'bio-publications');
    if (fs.existsSync(receipts)) for (const name of fs.readdirSync(receipts)) {
        if (!name.endsWith('.json')) continue;
        const receipt = JSON.parse(fs.readFileSync(path.join(receipts, name), 'utf8'));
        if (receipt.status !== 'COMPLETE') continue;
        for (const file of receipt.files || []) if (file.written && file.draftPath) published.add(file.draftPath + '\0' + file.previewSHA256);
    }
    for (const folder of previewRoots) for (const source of ['mini', 'plugin', 'material-base']) walkMarkdown(root, folder + '/' + source, (relative, text) => {
        if (!relative.endsWith('.preview.md')) return;
        if (published.has(relative + '\0' + stableHash(text))) return;
        const metadata = parseFrontmatter(text);
        if (metadata?.preview_source !== source || !metadata.publish_target) throw new Error('Preview 來源或正式目的地未確認：' + relative);
        drafts.push({ relative, text, metadata, source });
    });
    return drafts;
}

function explicitRoutes(text, metadata) {
    return reader.parseBIO(text, { ...metadata, base_material: false });
}

function preferredChanges(before, after, resolveName) {
    const count = parsed => parsed.recipes.filter(route => route.preferred).length;
    if ((count(before) !== 1 && !(count(before) === 0 && before.recipes.length === 1)) ||
        (count(after) !== 1 && !(count(after) === 0 && after.recipes.length === 1)))
        return [];
    const identity = route => JSON.stringify([route.provider, route.section, route.external,
        route.external ? route.sourceText : routeKeys(route, resolveName).exact,
        [...(route.sourceRecipeIds || (route.sourceRecipeId ? [route.sourceRecipeId] : []))].sort()]);
    return ['', 'early', 'mid', 'late'].flatMap(stage => {
        const previous = reader.preferredRecipe(before.recipes, stage);
        const current = reader.preferredRecipe(after.recipes, stage);
        const wasExplicit = stage ? previous.preferredStages?.includes(stage) === true : previous.preferred;
        const isExplicit = stage ? current.preferredStages?.includes(stage) === true : current.preferred;
        if (identity(previous) === identity(current) && wasExplicit === isExplicit) return [];
        const unbound = (previous.sourceRecipeId || previous.sourceRecipeIds) && !current.sourceRecipeId && !current.sourceRecipeIds && !current.external;
        return [{ stage: { '': '通用', early: '前期', mid: '中期', late: '後期' }[stage],
            before: reader.recipeLabel(previous) + (wasExplicit ? '（已指定）' : '（未設標記）'),
            after: reader.recipeLabel(current) + (isExplicit ? '（已指定）' : '（未設標記）') + (unbound ? '（已無對應的來源 ID）' : '') }];
    });
}

function activeMarkdown(text) {
    let fence = null;
    return text.replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, '').split(/\r?\n/).filter(line => {
        const marker = line.match(/^\s*(`{3,}|~{3,})(.*)$/);
        if (marker) {
            if (!fence) fence = marker[1];
            else if (marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) fence = null;
            return false;
        }
        return !fence;
    });
}

function vanillaBase(text) {
    const routes = explicitRoutes(text, parseFrontmatter(text)).recipes;
    const preferred = routes.filter(route => route.preferred);
    const base = preferred.length === 1 && preferred[0].external === true;
    const newline = text.includes('\r\n') ? '\r\n' : '\n';
    return text.replace(/^(\uFEFF?---\r?\n)([\s\S]*?)(^---(?:\r?\n|$))/m, (_, start, body, end) =>
        start + body.replace(/^base_material:[^\r\n]*(?:\r?\n|$)/gm, '') + (base ? 'base_material: true' + newline : '') + end);
}

function reviewCandidates(plan, mapping, onIssue) {
    const roots = formalRoots(mapping), providers = providerRecords(mapping);
    const nodes = new Map(), aliases = new Map(), canonical = new Map(), ids = new Map(), diagnostics = [], formal = new Map(), sources = new Map();
    const sourceTexts = new Map(), normalizedSources = new Map();
    const issue = (entry, code, message, affectedPaths, details) => {
        const diagnostic = { path: entry, code, message, affectedPaths, ...details };
        diagnostics.push(diagnostic);
        onIssue?.(diagnostic);
    };
    function index(index, name, file) {
        if (!name) return;
        const entry = index === canonical ? String(name) : key(name), list = index.get(entry) || new Set();
        list.add(file); index.set(entry, list);
    }
    function add(file, text, candidate) {
        const metadata = parseFrontmatter(text);
        if (!metadata?.id || !/^(mc-item|mc-drop|mc-tag|sf-item|sf-drop|sf-GEO)$/.test(metadata.type) || reader.identityConflict(metadata)) return;
        const id = metadata.minecraft_tag ? '#' + metadata.minecraft_tag : metadata.derived_group ||
            (metadata.type === 'mc-tag' ? 'tag:custom:' + metadata.id :
                metadata.type.startsWith('mc-') ? 'minecraft:' + String(metadata.minecraft_id || metadata.id).replace(/^minecraft:/i, '') : 'sf:' + metadata.id);
        const identity = canonicalIdentity(metadata) || id;
        index(ids, identity, file);
        const named = metadata.type.startsWith('sf-') ? reader.pageIdentity(metadata)
            : id.startsWith('minecraft:') && !metadata.minecraft_id ? id.toLowerCase() : id;
        for (const name of new Set([id, named])) index(canonical, name, file);
        for (const name of [file, path.posix.basename(file), metadata.id, metadata.minecraft_id, ...[].concat(metadata.aliases || [])])
            if (!qualified(name)) index(aliases, name, file);
        if (!candidate) formal.set(file, stableHash(text));
        nodes.set(file, { metadata, text, candidate, identity });
    }
    const staged = new Set(plan.entries.map(entry => key(entry.targetPath)));
    for (const root of roots) walkMarkdown(plan.root, root.folder, (file, text) => {
        if (!staged.has(key(file)) && isFormalPath(file, roots)) add(file, text, false);
    }, root.recursive);
    for (const entry of plan.entries) add(entry.targetPath, entry.text, entry);
    const byPath = new Map([...nodes.keys()].map(file => [key(file), file]));
    const claims = name => qualified(name) ? canonical.get(String(name)) : aliases.get(key(name));
    const resolve = name => {
        const direct = !qualified(name) && byPath.get(key(name));
        if (direct) return direct;
        const matches = claims(name);
        return matches?.size === 1 ? [...matches][0] : null;
    };
    for (const [id, paths] of ids) if (paths.size > 1 && [...paths].some(file => staged.has(key(file)))) issue([...paths].join(' / '), 'DUPLICATE_ID', id, [...paths]);
    const repeated = new Set();
    function requireUnique(file, target) {
        const id = nodes.get(target).identity, paths = ids.get(key(id));
        if (paths.size < 2 || repeated.has(file + '\0' + key(id))) return;
        repeated.add(file + '\0' + key(id));
        issue(file, 'DUPLICATE_ID', '材料、設備或副產物 ID 對應多份 BIO：' + id, [file, ...paths]);
    }
    function identityOf(name) {
        const metadata = nodes.get(resolve(name))?.metadata;
        return !metadata || reader.identityConflict(metadata) ? null : canonicalIdentity(metadata);
    }
    function reviewByproducts(file, candidate, route, recipe) {
        const products = route.byproducts || [];
        if (!products.length && !recipe?.byproducts?.length) return;
        const found = [];
        function recordIdentity(product, id) {
            const prior = candidate.priorByproductLinks?.get(key(product.name));
            if (!recipe && prior && prior !== id)
                issue(file, 'NORMALIZED_BYPRODUCT_LINK_MISMATCH', '保留路線副產物身分已變更：' + product.name);
            if (id) (candidate.byproductLinks ??= new Map()).set(key(product.name), id);
        }
        for (const product of products) {
            const target = resolve(product.name);
            if (product.rawId) {
                const id = target ? identityOf(product.name) : product.name;
                const paths = ids.get(key(id));
                if (paths?.size > 1) requireUnique(file, paths.values().next().value);
                if (!target && claims(product.name)?.size > 1)
                    issue(file, 'AMBIGUOUS_BYPRODUCT', '副產物 ID 對應多份 BIO：' + product.name);
                if (!qualified(product.name)) recordIdentity(product, target ? id : null);
                found.push({ kind: 'item', id, qty: product.qty });
                continue;
            }
            if (!target || (product.name.includes('/') && key(target) !== key(product.name))) {
                issue(file, 'UNRESOLVED_BYPRODUCT', '副產物連結未對應唯一 BIO：' + product.name);
                return;
            }
            requireUnique(file, target);
            const id = identityOf(product.name);
            recordIdentity(product, id);
            found.push({ kind: 'item', id, qty: product.qty });
        }
        if (recipe && ingredientTotals(found) !== ingredientTotals(recipe.byproducts || []))
            issue(file, 'NORMALIZED_BYPRODUCT_LINK_MISMATCH', '副產物連結的 BIO 身分或數量與來源配方不符：' + recipe.recipeId);
    }
    function matchesSource(route, ingredients) {
        const linked = route.ingredients.map(ingredient => ingredient.choices?.length ? ingredient.choices : [ingredient]);
        if (linked.flat().some(choice => !choice.rawId && !resolve(choice.name))) return true;
        const tags = new Map(ingredients.filter(value => value.kind === 'tag').map(value => ['#' + value.id, value]));
        const material = choice => {
            const id = resolve(choice.name) ? identityOf(choice.name) : choice.name;
            return { ...(tags.get(id) || { kind: 'item', id }), qty: choice.qty };
        };
        const found = route.ingredients.map((ingredient, index) => ingredient.choices?.length
            ? { kind: 'alternatives', qty: ingredient.qty, alternatives: linked[index].map(material) } : material(ingredient));
        return !route.ingredients.some(ingredient => ingredient.excludeSelf) && ingredientTotals(found) === ingredientTotals(ingredients);
    }
    const pending = [...plan.entries.map(entry => entry.targetPath)];
    const visited = new Set(), dependencies = new Map(), equipmentEdges = new Set();
    const requiredMachines = new Set(), parsedNodes = new Map();
    function materialChoices(ingredient, file, metadata) {
        if (!ingredient.excludeSelf) return ingredient.choices?.length ? ingredient.choices : [ingredient];
        const candidate = nodes.get(file)?.candidate;
        if (candidate?.recipeLock && !candidate.draftSource && ingredient.choices?.length)
            return ingredient.choices.filter(choice => resolve(choice.name) !== file);
        const group = reader.inferExceptSelfGroupId(metadata);
        const collectionNode = nodes.get(group && resolve(group));
        const members = collectionNode && explicitRoutes(collectionNode.text, collectionNode.metadata).recipes
            .find(value => value.tagRepresentative)?.ingredients[0]?.choices;
        return (members || []).filter(choice => resolve(choice.name) !== file);
    }
    for (let i = 0; i < pending.length; i++) {
        const file = pending[i];
        if (visited.has(file)) continue;
        visited.add(file);
        const node = nodes.get(file);
        if (!node) { issue(file, 'INVALID_IDENTITY', '缺少有效 BIO type 或 ID'); continue; }
        const { metadata, text, candidate } = node;
        const parsed = candidate ? explicitRoutes(text, { ...metadata, sourceRecipeRefs: candidate.sourceRecipeRefs })
            : reader.parseBIO(text, { ...metadata, base_material: metadata.base_material === 'true' });
        parsedNodes.set(file, parsed);
        if (candidate?.source && candidate.kind === 'item') {
            const original = candidate.source.toString('utf8');
            const previous = explicitRoutes(original, { ...parseFrontmatter(original), sourceRecipeRefs: candidate.priorSourceRecipeRefs });
            const changes = preferredChanges(previous, parsed, name => resolve(name));
            if (changes.length) issue(file, 'PREFERRED_CHANGE_REVIEW', '確認此更新及 Preferred 變更。需要調整時請先修改 Preview，再重新 SCAN', [file], {
                sourcePath: candidate.sourcePath, changes,
                previewPath: candidate.previewPath ? path.relative(plan.root, candidate.previewPath).split(path.sep).join('/') : undefined
            });
        }
        const preferred = parsed.recipes.filter(route => route.preferred);
        const collection = reader.isTagBIO(metadata);
        if (candidate) {
            if (!/^[A-Za-z0-9_.:-]+$/.test(metadata.id)) issue(file, 'INVALID_IDENTITY', 'YAML id 格式無效');
            const body = activeMarkdown(text);
            const markerCount = body.filter(line => line.trim() === '<!-- preferred -->').length;
            for (const diagnostic of parsed.diagnostics) {
                // Publication has already reported this target's metric errors as one blocking MET_INVALID.
                if (['INVALID_BIO_METRIC','MET_INVALID'].includes(diagnostic.code) &&
                    plan.preservationIssues?.some(d => d.code === 'MET_INVALID' && d.affectedPaths?.includes(file))) continue;
                issue(file, diagnostic.code, diagnostic.message);
            }
            const validMarker = collection ? parsed.recipes[0]?.ingredients[0]?.choices?.filter(choice => choice.preferred).length === 1 : preferred.length === 1;
            const singleUnmarkedUpdate = Boolean(candidate.sourcePath && !collection &&
                parsed.recipes.length === 1 && !preferred.length && !markerCount);
            if (!singleUnmarkedUpdate && (!parsed.recipes.length || preferred.length > 1 || markerCount !== 1 || !validMarker))
                issue(file, 'PREFERRED_REQUIRED', '須恰好一條有效 Preferred 路線', undefined,
                    { previewPath: path.relative(plan.root, candidate.previewPath).split(path.sep).join('/') });
            if (!collection) {
                const machineRows = body.filter(line => /^\s*-.*\(Machine\s*::/i.test(line));
                const machineRecipes = parsed.recipes.filter(route => !route.external && !route.tagRepresentative);
                if (machineRows.length !== machineRecipes.length) issue(file, 'UNPARSED_MACHINE_ROUTE', '設備配方缺少可解析的設備或材料');
                let recipeRoot = false, section = false;
                for (const line of body) {
                    if (/^#\s/.test(line)) { recipeRoot = /^# 合成\/取得\s*$/.test(line); section = false; }
                    if (/^###\s/.test(line)) section = recipeRoot;
                    if ((/^#####\s/.test(line) || /^\s*-.*\(Machine\s*::/i.test(line)) && !section)
                        issue(file, 'INVALID_HEADING_SCOPE', '設備／五級標題須在合成/取得的三級生產體系內');
                }
                if (!body.some(line => /^# 合成\/取得\s*$/.test(line))) issue(file, 'MISSING_RECIPE_ROOT', '缺少 # 合成/取得');
            }
            if (candidate.draftSource === 'material-base') {
                if (!metadata.type.startsWith('mc-') || preferred.length !== 1 || !preferred[0].external || metadata.base_material !== 'true')
                    issue(file, 'INVALID_MATERIAL_BASE', '材料 Base 預覽須有有效原版身份及外部取得首選');
            } else if (candidate.draftSource === 'mini' && collection) {
                if (candidate.draftMetadata.preview_mode !== 'manual' || candidate.draftMetadata.preview_evidence !== 'manual')
                    issue(file, 'INVALID_PROVIDER_SOURCE', '自訂 Tag 須標明手動建立');
            } else if (candidate.draftSource) {
                const normalizedDraft = candidate.draftSource === 'plugin' && Boolean(candidate.draftMetadata.preview_registry_sha256);
                const provider = providers.get(normalizedDraft
                    ? candidate.draftMetadata.preview_recipe_provider || candidate.draftMetadata.recipe_provider
                    : candidate.draftMetadata.recipe_provider);
                const evidence = candidate.draftMetadata.preview_evidence;
                const sourcePath = typeof evidence === 'string' && /^參考資料\/[^\\:]+$/.test(evidence) &&
                    evidence.split('/').every(part => part && !part.startsWith('.')) ? path.join(plan.root, evidence) : null;
                const validSource = sourcePath && fs.lstatSync(sourcePath, { throwIfNoEntry: false })?.isFile() &&
                    path.relative(fs.realpathSync(plan.root), fs.realpathSync(sourcePath)) === path.normalize(evidence);
                if (validSource && !sourceTexts.has(evidence)) sourceTexts.set(evidence,fs.readFileSync(sourcePath,'utf8'));
                const source = validSource ? sourceTexts.get(evidence) : '';
                if (validSource && !sources.has(evidence)) sources.set(evidence, stableHash(source));
                let normalizedCited = false;
                let normalizedItem;
                let normalizedRegistry;
                if (normalizedDraft) {
                    try {
                        if (!normalizedSources.has(evidence)) normalizedSources.set(evidence,require('./normalized-source.cjs').normalizedSource(JSON.parse(source)));
                        const registry = normalizedRegistry = normalizedSources.get(evidence);
                        const itemId = metadata.type.startsWith('sf-') ? canonicalIdentity(metadata) : metadata.minecraft_id;
                        normalizedItem = registry.items.find(value => value.id === itemId);
                        if (!validSource || sources.get(evidence) !== candidate.draftMetadata.preview_registry_sha256 ||
                            registry.provider_id !== provider?.id || !normalizedItem) throw new Error('Normalized source hash／provider／物品身分不一致');
                        normalizedCited = true;
                    } catch (error) { issue(file, 'INVALID_NORMALIZED_SOURCE', error.message); }
                }
                const escapedId = String(metadata.id).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                const mode = candidate.draftMetadata.preview_mode;
                const cited = normalizedDraft ? normalizedCited : mode === 'manual' ? evidence === 'manual' : validSource &&
                    ['java', 'yaml', 'plugin'].includes(mode) && new RegExp('(?:^|[^\\w])' + escapedId + '(?![\\w])', 'm').test(source);
                if (!provider || (!normalizedDraft && metadata.provider_id !== provider.id) || !cited) {
                    issue(file, 'INVALID_PROVIDER_SOURCE', '來源插件或佐證未確認');
                }
                const priorRoutes = new Map();
                if (normalizedDraft && candidate.source) {
                    const original = candidate.source.toString('utf8');
                    const prior = explicitRoutes(original, { ...parseFrontmatter(original), sourceRecipeRefs: candidate.priorSourceRecipeRefs });
                    for (const route of prior.recipes) priorRoutes.set(route.key, (priorRoutes.get(route.key) || 0) + 1);
                }
                if (normalizedCited) {
                    const routes = parsed.recipes.filter(route => route.provider === provider.heading);
                    const byId = new Map();
                    for (const route of routes) {
                        for (const id of route.sourceRecipeIds || (route.sourceRecipeId ? [route.sourceRecipeId] : []))
                            byId.set(id, route);
                    }
                    const activeRecipes = new Map(normalizedItem.recipes.filter(recipe =>
                        !['SPECIAL', 'UNSUPPORTED', 'ERROR'].includes(recipe.status) && recipe.recipeKind !== 'external')
                        .map(recipe => [recipe.recipeId, recipe]));
                    const snapshotFor = makeTagSnapshotLookup(plan.root, normalizedRegistry.minecraftVersion);
                    for (const route of routes.filter(value => value.sourceRecipeIds?.some(id => activeRecipes.has(id)))) {
                        const group = route.sourceRecipeIds.map(id => activeRecipes.get(id));
                        const proof = group.every(Boolean) && verifyTagGroup(group, snapshotFor);
                        const correct = proof && route.output === group[0].output &&
                            matchesSource(route, group[0].ingredients.map((ingredient, index) => index !== proof.index ? ingredient
                                : { kind: 'alternatives', qty: proof.qty, alternatives: proof.members.map(id => ({ kind: 'item', id, qty: 1 })) }));
                        if (!correct) issue(file, 'NORMALIZED_TAG_GROUP_MISMATCH', 'Tag 成員、投入數量或來源配方不符：' + route.sourceRecipeIds[0]);
                    }
                    for (const route of parsed.recipes) {
                        const sourceRecipe = route.provider === provider.heading ? activeRecipes.get(route.sourceRecipeId) : undefined;
                        reviewByproducts(file, candidate, route, sourceRecipe);
                    }
                    const manualExternal = !byId.size && routes.some(route =>
                        route.external && route.sourceText?.startsWith('外部取得：') && !priorRoutes.has(route.key));
                    if (!manualExternal) {
                        for (const recipe of normalizedItem.recipes) {
                            if (['SPECIAL', 'UNSUPPORTED', 'ERROR'].includes(recipe.status) || recipe.recipeKind === 'external') continue;
                            const route = byId.get(recipe.recipeId);
                            if (!route || (recipe.machineId && recipe.machineId !== route.sourceMachineId)) {
                                issue(file, 'NORMALIZED_RECIPE_IDENTITY_MISMATCH', '配方遺失或設備身分不符：' + recipe.recipeId);
                            } else if (recipe.machineId && !reader.isManualMachine(route.machine)) {
                                if (identityOf(route.machine) !== recipe.machineId)
                                    issue(file, 'NORMALIZED_MACHINE_LINK_MISMATCH', '設備連結須對應 ' + recipe.machineId + '（' + recipe.recipeId + '）');
                            }
                            if (route && !(route.sourceRecipeIds?.length > 1) && !matchesSource(route, recipe.ingredients))
                                issue(file, 'NORMALIZED_MATERIAL_LINK_MISMATCH', '材料連結的 BIO 身分或數量與來源配方不符：' + recipe.recipeId);
                        }
                    }
                }
                if (parsed.recipes.some(route => {
                    const remaining = priorRoutes.get(route.key) || 0;
                    if (remaining) { priorRoutes.set(route.key, remaining - 1); return false; }
                    return !route.external && route.provider !== provider?.heading;
                }))
                    issue(file, 'INVALID_PROVIDER_HEADING', '五級標題須符合來源插件');
            }
        }
        const selected = preferred[0] || parsed.recipes[0];
        const selectedGroups = [];
        if (reader.isPendingAcquisition(selected)) {
            issue(file, 'PENDING_ACQUISITION', '外部取得方式待人工確認：' + selected.sourceText);
            selectedGroups.push([]);
        }
        if (selected && !selected.external && !selected.tagRepresentative && !reader.isManualMachine(selected.machine)) {
            const machine = resolve(selected.machine);
            if (!machine) {
                const matches = [...(claims(selected.machine) || [])].sort();
                issue(file, matches.length > 1 ? 'AMBIGUOUS_MACHINE' : 'UNRESOLVED_MACHINE',
                    '生產設備無法唯一解析：' + selected.machine, undefined,
                    { machine: selected.machine, matches });
                selectedGroups.push([]);
            } else {
                selectedGroups.push([machine]);
                equipmentEdges.add(JSON.stringify([file, machine]));
                requiredMachines.add(machine);
                pending.push(machine);
            }
        }
        for (const route of (candidate ? parsed.recipes : [selected].filter(Boolean))) {
            if (candidate && (!route.section || (!route.external && !route.tagRepresentative && !route.machine))) issue(file, 'INVALID_RECIPE_SECTION', '配方須位於有效三級生產體系');
            const equipment = !route.external && !route.tagRepresentative && !reader.isManualMachine(route.machine) && resolve(route.machine);
            if (equipment) requireUnique(file, equipment);
            for (const ingredient of route.ingredients) {
                const alternatives = materialChoices(ingredient, file, metadata);
                if (ingredient.excludeSelf && !alternatives.length) issue(file, 'INVALID_EXCEPT_SELF', '集合不明或沒有合法成員');
                const matches = [];
                let hasRawId = false;
                for (const choice of alternatives) {
                    const target = resolve(choice.name);
                    if (!target) {
                        const candidates = [...(claims(choice.name) || [])].sort();
                        const details = { provider: route.provider, machine: route.machine };
                        if (candidates.length > 1) {
                            issue(file, 'AMBIGUOUS_MATERIAL', choice.name, undefined, { ...details, matches: candidates });
                        } else if (choice.rawId) {
                            const approvalKey = stableHash(JSON.stringify(['raw-id', plan.currentInput, plan.manifestSHA256,
                                file, candidate?.previewSHA256 || formal.get(file), choice.name, choice.type]));
                            const previewPath = candidate ? path.relative(plan.root, candidate.previewPath).split(path.sep).join('/') : file;
                            issue(file, 'RAW_ID_REVIEW', choice.name, undefined, { ...details, previewPath, approvalKey });
                            hasRawId = true;
                        } else {
                            issue(file, 'UNRESOLVED_MATERIAL', choice.name, undefined, details);
                        }
                        continue;
                    }
                    requireUnique(file, target);
                    matches.push(target);
                    if (route === selected) pending.push(target);
                }
                if (candidate && route.tagRepresentative && new Set(matches).size !== matches.length)
                    issue(file, 'DUPLICATE_TAG_MEMBER', '多個 Tag 成員指向同一份 BIO');
                if (route === selected && !hasRawId) selectedGroups.push(matches);
            }
        }
        dependencies.set(file, selectedGroups);
    }
    for (const machine of requiredMachines) {
        if (!parsedNodes.get(machine)?.recipes.length || reader.isTagBIO(nodes.get(machine)?.metadata)) {
            dependencies.set(machine, [[]]);
            issue(machine, 'INVALID_MACHINE_RECIPE', '生產設備缺少取得路線或誤指向材料集合');
        }
    }
    const { resolved, cycleFrom } = checkDependencies(dependencies, equipmentEdges);
    for (const entry of plan.entries) if (!resolved.has(entry.targetPath)) {
        const witness = cycleFrom(entry.targetPath);
        if (witness?.equipment) issue(entry.targetPath, 'EQUIPMENT_DEPENDENCY_CYCLE',
            '設備建造依賴循環：' + witness.cycle.join(' → '), undefined,
            { cycle: witness.cycle, previewPath: path.relative(plan.root, entry.previewPath).split(path.sep).join('/') });
        issue(entry.targetPath, 'DEPENDENCY_BLOCKED', 'Preferred 依賴有循環或無有效材料／設備' +
            (witness ? '：' + witness.cycle.join(' → ') : ''), undefined,
            { previewPath: path.relative(plan.root, entry.previewPath).split(path.sep).join('/') });
    }
    function stageRoute(file, stage) {
        const node = nodes.get(file);
        if (!node) return null;
        if (!parsedNodes.has(file)) parsedNodes.set(file, reader.parseBIO(node.text, { ...node.metadata,
            base_material: !node.candidate && node.metadata.base_material === 'true' }));
        const recipes = parsedNodes.get(file).recipes;
        const recipe = reader.preferredRecipe(recipes, stage);
        if (!recipe) return null;
        const groups = recipe.ingredients.map(ingredient => {
            const choices = materialChoices(ingredient, file, node.metadata);
            return { kind: 'material', references: choices.length ? choices.map(choice => ({
                target: resolve(choice.name), label: choice.name,
                accepted: Boolean(node.candidate && choice.rawId && (claims(choice.name)?.size ?? 0) < 2)
            })) : [{ label: ingredient.name }] };
        });
        if (!recipe.external && !recipe.tagRepresentative && !reader.isManualMachine(recipe.machine)) {
            const machine = resolve(recipe.machine);
            groups.push({ kind: 'equipment', references: [{ target: machine && !reader.isTagBIO(nodes.get(machine)?.metadata)
                ? machine : null, label: recipe.machine }] });
        }
        if (reader.isPendingAcquisition(recipe))
            groups.push({ kind: 'acquisition', references: [{ target: null, label: recipe.sourceText }] });
        return { groups, recipeId: recipe.sourceRecipeId, override: recipe !== reader.preferredRecipe(recipes) };
    }
    if ([...parsedNodes.values()].some(value => value.recipes.some(route => route.preferredStages?.length))) {
        for (const entry of plan.entries) for (const stage of ['early', 'mid', 'late']) {
            const trace = inspectPreferredDependencies(entry.targetPath, stage, stageRoute);
            if (!trace.hasOverride || trace.ready) continue;
            const previewPath = path.relative(plan.root, entry.previewPath).split(path.sep).join('/');
            const witness = trace.gaps.length && trace.witness
                ? inspectPreferredDependencies(entry.targetPath, stage, stageRoute, { provisional: true }).witness : trace.witness;
            const details = { stage, recipeId: trace.recipeId, previewPath };
            if (witness) {
                issue(entry.targetPath, 'STAGE_DEPENDENCY_CYCLE', stage + ' Preferred 依賴循環：' + witness.cycle.join(' → '),
                    undefined, { ...details, cycle: witness.cycle, equipment: witness.equipment });
            } else {
                issue(entry.targetPath, 'STAGE_DEPENDENCY_INCOMPLETE', stage + ' Preferred 有材料或設備待確認：' +
                    (trace.gaps[0]?.path.join(' → ') || entry.targetPath), undefined, { ...details, gaps: trace.gaps });
            }
        }
    }
    return { diagnostics, formal: [...formal, ...sources].sort(([a], [b]) => a.localeCompare(b)) };
}

module.exports = { formalRoots, isFormalPath, providerRecords, readStandalonePreviews, vanillaBase, reviewCandidates, stableHash };
