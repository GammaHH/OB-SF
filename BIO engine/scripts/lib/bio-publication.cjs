
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createHash, randomUUID } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { parseFrontmatter, scanMinecraftBIOs } = require('../../BIO 相關模組/MC解析器模塊/bio/bio_scanner');
const { preservesBIOContent } = require('./bio-apply.cjs');
const { metadataIsAdditive, extractLegacyRecipeReviews } = require('../../BIO 相關模組/MC解析器模塊/bio/bio_update');
const { formalRoots, isFormalPath, readStandalonePreviews, vanillaBase, reviewCandidates } = require('./bio-review.cjs');
const { RECIPE_MAPPING_FILE, parseMachineRecipeMappings } = require('../../BIO 相關模組/MC解析器模塊/bio/machine_recipe_mapping');
const { publicationBlockingTags, stripManagedBIOtags } = require('../../BIO 相關模組/MC解析器模塊/bio/bio_tags');
const { publishedRecipeRefs, removedRoutes, withoutRemovedRefs, stripRecipeSource } = require('./normalized-recipe-refs.cjs');
const reader = require('../../BIO 相關模組/搜尋介面模塊/bio_reader_v4');
const { colorFamily } = require('../../BIO 相關模組/MC解析器模塊/bio/bio_group_mapping');
const { resolveTranslatedName } = require('../../BIO 相關模組/MC解析器模塊/bio/bio_generator');
const { previewRoot, previewRoots, rootForPreview } = require('./bio-preview-paths.cjs');
const { workspaceName, collectionTexts } = require('./bio-workspace.cjs');
const { formalBIOIndex } = require('./formal-bio-index.cjs');
const { readDecisionRegistry, bindVanillaDecisions, createDecisionGate } = require('./decision-binding.cjs');
const { vanillaSourceFingerprint, lockVanillaRecipes, vanillaLockIssue } = require('./vanilla-recipe-lock.cjs');
const hash = value => createHash('sha256').update(value).digest('hex');
const slash = value => value.replaceAll('\\', '/');
const withoutMD = value => value.replace(/\.md$/i, '');
const standaloneManifest = previewRoot + '/standalone/BIO Publication.json';
const isStandaloneManifest = relative => previewRoots.some(folder => relative === folder + '/standalone/BIO Publication.json');
const PUBLICATION_ISSUE_LIMIT = 2000;
const standaloneGenerators = new Map([
    ['mini', 'obsf-mini-parser'],
    ['plugin', 'obsf-normalized-generator'],
    ['material-base', 'minecraft-bio-publication-scan']
]);

function selectPublicationManifest(root, explicit, {
    command = 'scan-publication', useActive = true, includeStandalone = true, includeSavedStandalone = false
} = {}) {
    root = path.resolve(root);
    const select = relative => {
        const file = insidePreview(root, relative);
        const local = slash(path.relative(root, file));
        if (path.basename(file) !== 'BIO Publication.json') throw new Error('請指定 BIO Publication.json');
        if (!includeStandalone && isStandaloneManifest(local))
            throw new Error('請指定既有 Vanilla 批次的 BIO Publication.json');
        if (local !== standaloneManifest && !fs.statSync(file, { throwIfNoEntry: false })?.isFile())
            throw new Error('找不到發布清單：' + relative);
        return local;
    };
    if (explicit !== undefined && explicit !== null) return select(explicit);
    const mappingFile = path.join(root, RECIPE_MAPPING_FILE);
    const active = fs.existsSync(mappingFile) ? parseFrontmatter(fs.readFileSync(mappingFile, 'utf8'))?.active_preview_manifest : null;
    if (useActive && active) return select(active);

    const candidates = [];
    function visit(directory) {
        for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
            const file = path.join(directory, entry.name);
            if (entry.isDirectory() && !entry.isSymbolicLink()) visit(file);
            else if (entry.isFile() && entry.name === 'BIO Publication.json') {
                const relative = slash(path.relative(root, file));
                if (!isStandaloneManifest(relative)) candidates.push(relative);
            }
        }
    }
    for (const folder of previewRoots.map(relative => insidePreview(root, relative))) {
        if (fs.existsSync(folder)) visit(folder);
    }
    candidates.sort();
    if (candidates.length === 1) return select(candidates[0]);
    if (candidates.length > 1) {
        const commands = candidates.map(relative => "  node 'BIO engine/scripts/minecraft-bio-generator.cjs' " + command + ' --manifest=' + JSON.stringify(relative));
        const advice = useActive ? '請選擇一條指令，或設定 active_preview_manifest' : '請用 --manifest 指定';
        throw new Error('找到多個 Preview 批次，' + advice + '：\n' + commands.join('\n'));
    }
    if (includeStandalone && readStandalonePreviews(root).length) return select(standaloneManifest);
    if (includeStandalone && includeSavedStandalone) {
        for (const folder of previewRoots) {
            const relative = folder + '/standalone/BIO Publication.json';
            if (fs.existsSync(insidePreview(root, relative))) return select(relative);
        }
    }
    throw new Error('找不到可掃描的 Preview 批次');
}

function inside(root, relative, prefix) {
    if (typeof relative !== 'string' || path.isAbsolute(relative) || path.win32.isAbsolute(relative)) throw new Error('發布路徑必須是 Vault 相對路徑');
    const absolute = path.resolve(root, relative), local = slash(path.relative(root, absolute));
    if (!local || local.startsWith('../') || local === '..' || (prefix && !local.startsWith(prefix + '/'))) throw new Error('發布路徑超出允許範圍：' + relative);
    let cursor = absolute;
    while (cursor !== root) {
        if (fs.lstatSync(cursor, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error('發布不支援連結路徑：' + relative);
        cursor = path.dirname(cursor);
    }
    return absolute;
}

function insidePreview(root, relative, childFolder) {
    const file = inside(root, relative);
    const local = slash(path.relative(root, file));
    const folder = rootForPreview(local);
    if (!folder || (childFolder && !local.startsWith(folder + '/' + childFolder + '/')))
        throw new Error('路徑不在指定的 BIO Preview 範圍：' + relative);
    return file;
}

function identity(metadata) {
    if (metadata?.type?.startsWith('sf-') && metadata.id) return 'sf:' + String(metadata.id).replace(/^slimefun:/, '');
    const explicitTag = metadata?.type === 'mc-tag';
    if ((explicitTag || metadata?.tag_identity === 'minecraft:item_tag') && metadata.minecraft_tag) return 'tag:' + String(metadata.minecraft_tag).replace(/^#/, '');
    if ((explicitTag || metadata?.tag_identity === 'obsf:derived_ingredient_group') && metadata.derived_group) return 'group:' + metadata.derived_group;
    if (explicitTag) {
        const id = metadata.id || metadata.legacyId;
        return /^[A-Za-z0-9_.:-]+$/.test(id || '') ? 'tag:custom:' + id.toLowerCase() : null;
    }
    
    
    const id = String(metadata?.minecraft_id || metadata?.normalizedId || metadata?.id || metadata?.legacyId || '').toLowerCase();
    return id ? (id.includes(':') ? id : 'minecraft:' + id) : null;
}

function inputFingerprint(root) {
    const names = [workspaceName(root, 'decisions'), ...collectionTexts(root).files, RECIPE_MAPPING_FILE];
    function visit(directory) {
        if (!fs.existsSync(directory)) return;
        for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
            const full = path.join(directory, entry.name);
            if (entry.isSymbolicLink()) throw new Error('來源不支援符號連結：' + full);
            if (entry.isDirectory()) visit(full);
            else if (entry.isFile() && /\.json$/i.test(entry.name)) names.push(slash(path.relative(root, full)));
        }
    }
    visit(path.join(root, '參考資料', 'Minecraft'));
    return hash(JSON.stringify(names.sort().map(name => [name, fs.existsSync(path.join(root, name)) ? hash(fs.readFileSync(path.join(root, name))) : null])));
}

function linkNames(root, formal, records, entries) {
    const names = new Map();
    const registerName = (name, id) => {
        if (!name || !id) return;
        const ids = names.get(withoutMD(slash(name))) || new Set(); ids.add(id); names.set(withoutMD(slash(name)), ids);
    };
    for (const value of formal) for (const name of [value.name, value.path, ...(value.aliases || [])]) registerName(name, identity(value));
    for (const value of records) for (const name of [value.targetPath, path.basename(value.targetPath)]) registerName(name, value.identity);
    const languagePath = path.join(root, '參考資料', 'Minecraft', 'zh_tw.json');
    const language = fs.existsSync(languagePath) ? JSON.parse(fs.readFileSync(languagePath, 'utf8')) : {};
    for (const value of entries.filter(value => value.kind !== 'item')) for (const id of value.values || []) {
        registerName(id, id); registerName(resolveTranslatedName(id, language), id);
    }
    return names;
}

function nameResolver(root, names) {
    const file = path.join(root, '參考資料', 'Minecraft', 'zh_tw.json');
    const language = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
    const translated = new Map();
    for (const [key, label] of Object.entries(language)) {
        const match = key.match(/^(?:item|block)\.minecraft\.([a-z0-9_]+)$/);
        if (!match || typeof label !== 'string') continue;
        const ids = translated.get(label) || new Set();
        ids.add('minecraft:' + match[1]);
        translated.set(label, ids);
    }
    return name => {
        const key = withoutMD(slash(name));
        const ids = names.get(key);
        if (ids) return ids.size === 1 ? [...ids][0] : 'ambiguous:' + key;
        const candidates = translated.get(key);
        return candidates?.size === 1 ? [...candidates][0] : null;
    };
}

function formalLinkEntries(root) {
    const mappingPath = path.join(root, RECIPE_MAPPING_FILE);
    const mapping = fs.existsSync(mappingPath) ? fs.readFileSync(mappingPath, 'utf8') : '';
    return [...scanMinecraftBIOs(path.join(root, 'MC-物品資料庫'), { vaultRoot: root }).entries,
        ...formalBIOIndex(root, mapping).documents.filter(value => value.frontmatter?.type?.startsWith('sf-')).map(value => ({
            ...value.frontmatter, path: value.path, name: path.posix.basename(value.path, '.md'), aliases: [].concat(value.frontmatter.aliases || []) }))];
}

function metricOwner(route) {
    const ids = route.sourceRecipeIds ?? (route.sourceRecipeId ? [route.sourceRecipeId] : []);
    return hash(JSON.stringify([reader.sourceRouteKey(route), [...ids].sort(), route.sourceMachineId,
        route.ingredients.map(slot => [slot.type, slot.excludeSelf, slot.choices?.map(choice => choice.type)])]));
}

function parsedMetricValues({capacity, recipes}) {
    const owners = recipes.map(metricOwner);
    const counts = new Map();
    for (const owner of owners) counts.set(owner,(counts.get(owner) ?? 0) + 1);
    const fields = recipes.flatMap((r,index) => r.tick || r.energy ? [{
        index, owner:counts.get(owners[index]) === 1 ? owners[index] : null,
        tick:r.tick, energy:r.energy
    }] : []);
    return capacity || fields.length ? {capacity,fields} : null;
}

function metricValues(text) {
    return parsedMetricValues(reader.parseBIO(text,parseFrontmatter(text)));
}

function metricSnapshot(text) {
    const values = metricValues(text);
    return values ? hash(JSON.stringify(values)) : null;
}

function metricRouteLabel(route, index) {
    const name = value => String(value || '').split('/').pop();
    return ['配方 ' + (index+1), name(route?.machine),
        route?.ingredients.map(item=>name(item.name)+' × '+item.qty).join('、')].filter(Boolean).join(' ｜ ');
}

function metricProblems(parsed, file, target) {
    const issues = [];
    function check(key, value, owner) {
        const reason = reader.metricProblem(value);
        if (!reason) return;
        const {label, unit} = reader.bioFields[key];
        const why = { ZERO:'零值', UNKNOWN:'UNKNOWN（未知）', NOT_APPLICABLE:'NOT_APPLICABLE（不適用）' }[reason];
        issues.push({code:'MET_UNRESOLVED',path:file,affectedPaths:[target],field:key,reason,
            message:owner + ' ｜ ' + label + '為' + why + '，不能勾選放行。請改填' +
                (key === 'energy' ? '非零數值' : '正數') + '（' + unit + '），或移除選填行後重掃。'});
    }
    check('capacity',parsed.capacity,'設備');
    for (const [index,route] of parsed.recipes.entries())
        for (const key of ['tick','energy'])
            if (route[key]) check(key,route[key],metricRouteLabel(route,index));
    return issues;
}

function metricReview(root, entry, values, previous, recipes, isolated = false) {
    const changes = [];
    const add = (key, scope, before, after) => {
        if (reader.metricProblem(after)) return;
        const show = value => value?.qty ?? value?.state ?? '省略';
        if (show(before) !== show(after)) changes.push({stage:scope + reader.bioFields[key].label, before:show(before), after:show(after)});
    };
    add('capacity','設備 ',previous?.capacity,values?.capacity);
    const rows = data => new Map(data?.fields.map(row=>[row.owner,row]));
    const old = rows(previous), current = rows(values);
    const routes = new Map();
    for (const [index, route] of recipes.entries()) {
        const owner = metricOwner(route);
        routes.set(owner, routes.has(owner) ? null : index);
    }
    for (const owner of new Set([...old.keys(), ...current.keys()])) {
        const i = routes.get(owner);
        if (!owner || i === null || (i === undefined && current.has(owner)) || old.size !== (previous?.fields.length ?? 0) || current.size !== (values?.fields.length ?? 0))
            return {code:'MET_INVALID', path:slash(path.relative(root,entry.previewPath)), affectedPaths:[entry.targetPath],
                message:'MET 配方身分缺失或不唯一，請核對路線並從可信來源重建基準。'};
        const scope = i === undefined ? '原配方 ' + (old.get(owner).index + 1) + '（已移除）' : metricRouteLabel(recipes[i],i);
        for (const key of ['tick','energy']) add(key,scope + ' ｜ ',old.get(owner)?.[key],current.get(owner)?.[key]);
    }
    if (!changes.length) return null;
    return {code:'METRIC_EDIT_REVIEW', path:slash(path.relative(root,entry.previewPath)), sourcePath:entry.sourcePath,
        affectedPaths:[entry.targetPath], origin:'HH_MANUAL', changes,
        message:'確認人工新增、變更或移除的有效欄位，勾選後請重掃。' +
            (isolated ? '確認不會解除 MET HOLD。' : '')};
}

function bindVanillaRecipes(root, batchDirectory, entries, texts, prior = null) {
    const bindings = new Map(), directory = slash(path.relative(root, batchDirectory));
    for (const entry of entries) for (const name of entry.linkFilenames || [])
        bindings.set(withoutMD(path.posix.normalize(directory + '/' + slash(name))), withoutMD(entry.targetPath));
    const resolve = nameResolver(root, linkNames(root, formalLinkEntries(root), entries, entries)), source = vanillaSourceFingerprint(root);
    for (const entry of entries) {
        if (entry.kind !== 'item' || !texts.has(entry)) continue;
        if (prior) {
            const original = formalizePreview(prior.get(entry), bindings);
            const issue = vanillaLockIssue(entry, original, resolve, source);
            if (issue) continue;
        }
        const generated = formalizePreview(texts.get(entry), bindings);
        entry.recipeLock = lockVanillaRecipes(generated, resolve, source);
        const snapshot = metricSnapshot(texts.get(entry));
        if (snapshot) { entry.metricSnapshot = snapshot; entry.metricValues = metricValues(texts.get(entry)); }
        else { delete entry.metricSnapshot; delete entry.metricValues; }
    }
}

function publicationManifest(root, batchDirectory, records, decisionRegistry = readDecisionRegistry(root)) {
    const targets = new Set(), identities = new Set();
    for (const record of records) {
        inside(root, record.targetPath, 'MC-物品資料庫');
        if (!record.targetPath.endsWith('.md')) throw new Error('發布目的必須是 Markdown BIO');
        if (targets.has(record.targetPath.toLowerCase()) || identities.has(record.identity)) throw new Error('發布身份／目的檔名重複：' + record.identity);
        targets.add(record.targetPath.toLowerCase()); identities.add(record.identity);
        const source = path.join(root, record.targetPath);
        if (record.sourcePath) {
            if (record.sourcePath !== record.targetPath) throw new Error('既有 BIO 發布路徑不可搬移');
            record.sourceSHA256 = hash(fs.readFileSync(inside(root, record.sourcePath, 'MC-物品資料庫')));
        } else if (fs.existsSync(source)) throw new Error('新 BIO 檔名已被其他資料占用：' + record.targetPath);
    }
    const texts = new Map();
    for (const record of records) {
        if (record.kind !== 'item') continue;
        if (typeof record.modelText !== 'string') throw new Error('缺少 Vanilla 來源模型：' + record.identity);
        texts.set(record, record.modelText);
        delete record.modelText;
    }
    if (texts.size) bindVanillaRecipes(root, batchDirectory, records, texts);
    return { schemaVersion: 1, kind: 'obsf-bio-publication', batchDirectory: slash(path.relative(root, batchDirectory)),
        inputFingerprint: inputFingerprint(root),
        vanillaDecisions: bindVanillaDecisions(decisionRegistry, records.filter(value => value.kind === 'item').map(value => value.identity)), entries: records };
}

function parseBIOLevel(metadata) {
    const value = metadata?.level;
    if (value == null || (typeof value === 'string' && !value.trim())) return 0;
    const raw = typeof value === 'number' ? String(value) : value;
    if (typeof raw !== 'string' || !/^\d+$/.test(raw.trim())) throw new Error('LEVEL 必須為空白或非負安全整數');
    const level = Number(raw.trim());
    if (!Number.isSafeInteger(level) || level < 0) throw new Error('LEVEL 必須為空白或非負安全整數');
    return level;
}

function previewSemanticPayload(text, { ignorePreferred = false, ignoreLevel = false, ignoreBase = false } = {}) {
    const metadata = parseFrontmatter(text);
    const parsed = reader.parseBIO(text, { ...metadata, base_material: !ignoreBase && metadata?.base_material === 'true' });
    const ingredient = (value, representative = false) => ({ name: representative ? undefined : value.name, qty: value.qty, excludeSelf: Boolean(value.excludeSelf),
        defaultName: representative ? undefined : value.defaultName, choiceId: value.choiceId, choiceKind: value.choiceKind,
        choices: value.choices?.map(choice => ingredient(choice)) });
    const fields = Object.fromEntries(Object.entries(metadata || {}).filter(([key]) => key !== 'type' && (!ignoreLevel || key !== 'level') && (!ignoreBase || key !== 'base_material')).sort(([a], [b]) => a.localeCompare(b)));
    return { metadata: fields, ...(parsed.capacity ? {capacity:parsed.capacity} : {}), recipes: parsed.recipes.filter(route => !ignoreBase || !route.external).map(route => ({ section: route.section, provider: route.provider,
        machine: route.machine, preferred: ignorePreferred ? undefined : route.preferred, external: route.external, sourceText: route.sourceText,
        sourceRecipeId: route.sourceRecipeId, ...(route.sourceRecipeIds ? { sourceRecipeIds: route.sourceRecipeIds } : {}), sourceMachineId: route.sourceMachineId,
        preferredStages: ignorePreferred ? undefined : route.preferredStages,
        ...(route.tick ? {tick:route.tick} : {}), ...(route.energy ? {energy:route.energy} : {}),
        tagRepresentative: route.tagRepresentative, output: route.output, notes: route.notes,
        ...reader.routeOutputSemantics(route),
        ingredients: route.ingredients.map(value => ingredient(value, ignorePreferred && route.tagRepresentative)) })) };
}

function previewSemanticHash(text, options = {}) {
    return hash(JSON.stringify(previewSemanticPayload(text, options)));
}

function allowPreferredEdits(root, manifestRelative) {
    root = path.resolve(root);
    const manifestPath = insidePreview(root, manifestRelative);
    const bytes = fs.readFileSync(manifestPath), manifest = JSON.parse(bytes.toString('utf8'));
    if (manifest.kind !== 'obsf-bio-publication' || manifest.schemaVersion !== 1 || !Array.isArray(manifest.entries) || !manifest.entries.length) throw new Error('不是完整的 BIO Publication.json');
    if (manifest.reviewOrigin === 'synthetic') throw new Error('合成 Review 的預覽不可發布');
    const batchDirectory = insidePreview(root, manifest.batchDirectory);
    if (path.dirname(manifestPath) !== batchDirectory) throw new Error('發布清單與批次不一致');
    if (manifest.inputFingerprint !== inputFingerprint(root)) throw new Error('來源／決策／Mapping 已變更，請重新產生預覽');
    let upgraded = 0;
    for (const entry of manifest.entries) {
        const preview = inside(root, slash(path.relative(root, path.resolve(batchDirectory, entry.previewFilename))), manifest.batchDirectory);
        const text = fs.readFileSync(preview, 'utf8');
        parseBIOLevel(parseFrontmatter(text));
        if (entry.baselineWithoutPreferredAndLevel) {
            if (previewSemanticHash(text, { ignorePreferred: true, ignoreLevel: true }) !== entry.baselineWithoutPreferredAndLevel) throw new Error('預覽配方或身份已變更：' + entry.identity);
            continue;
        }
        const signature = previewSemanticHash(text, { ignorePreferred: true });
        if (entry.baselineWithoutPreferred) {
            if (signature !== entry.baselineWithoutPreferred) throw new Error('預覽配方或身份已變更：' + entry.identity);
            continue;
        }
        
        
        if (identity(parseFrontmatter(text)) !== entry.identity || previewSemanticHash(text) !== entry.baselineSemantic) {
            throw new Error('舊批次須先保留原 preferred 與配方再升級：' + entry.identity + '；type／等價排版可保留');
        }
        entry.baselineWithoutPreferred = signature; upgraded++;
    }
    if (!upgraded) return { upgraded: 0, alreadyEnabled: true };
    const suffix = new Date().toISOString().replace(/[:.]/g, '-') + '-' + randomUUID();
    const backup = manifestPath + '.before-preferred-' + suffix + '.json';
    fs.writeFileSync(backup, bytes, { flag: 'wx' });
    const temporary = manifestPath + '.' + suffix + '.tmp';
    try {
        fs.writeFileSync(temporary, JSON.stringify(manifest, null, 2), { flag: 'wx' });
        if (hash(fs.readFileSync(manifestPath)) !== hash(bytes)) throw new Error('升級期間清單已變更');
        fs.renameSync(temporary, manifestPath);
    } finally { if (fs.existsSync(temporary)) fs.unlinkSync(temporary); }
    return { upgraded, backup: slash(path.relative(root, backup)), formalBIOsWritten: 0 };
}




function allowLevelEdits(root, manifestRelative) {
    root = path.resolve(root);
    const manifestPath = insidePreview(root, manifestRelative);
    const bytes = fs.readFileSync(manifestPath), manifest = JSON.parse(bytes.toString('utf8'));
    if (manifest.kind !== 'obsf-bio-publication' || manifest.schemaVersion !== 1 || !Array.isArray(manifest.entries) || !manifest.entries.length) throw new Error('不是完整的 BIO Publication.json');
    if (manifest.reviewOrigin === 'synthetic') throw new Error('合成 Review 的預覽不可發布');
    const batchDirectory = insidePreview(root, manifest.batchDirectory);
    if (path.dirname(manifestPath) !== batchDirectory) throw new Error('發布清單與批次不一致');
    if (manifest.inputFingerprint !== inputFingerprint(root)) throw new Error('來源／決策／Mapping 已變更，請重新產生預覽');
    const absent = Symbol('absent-level');
    let upgraded = 0;
    for (const entry of manifest.entries) {
        const preview = inside(root, slash(path.relative(root, path.resolve(batchDirectory, entry.previewFilename))), manifest.batchDirectory);
        const text = fs.readFileSync(preview, 'utf8'), metadata = parseFrontmatter(text);
        parseBIOLevel(metadata);
        if (identity(metadata) !== entry.identity) throw new Error('預覽身份被修改：' + entry.identity);
        const signature = previewSemanticHash(text, { ignorePreferred: true, ignoreLevel: true });
        if (entry.baselineWithoutPreferredAndLevel) {
            if (!/^[a-f0-9]{64}$/.test(entry.baselineWithoutPreferredAndLevel) || signature !== entry.baselineWithoutPreferredAndLevel) throw new Error('預覽配方或身份已變更：' + entry.identity);
            continue;
        }
        const ignorePreferred = Boolean(entry.baselineWithoutPreferred);
        const expected = entry.baselineWithoutPreferred || entry.baselineSemantic;
        if (!/^[a-f0-9]{64}$/.test(expected || '')) throw new Error('舊批次缺少有效的已簽語意基準：' + entry.identity);
        const candidates = [absent, '', '0'];
        if (entry.sourcePath) {
            if (entry.sourcePath !== entry.targetPath) throw new Error('既有 BIO 發布路徑不可搬移');
            const source = fs.readFileSync(inside(root, entry.sourcePath, 'MC-物品資料庫'));
            if (hash(source) !== entry.sourceSHA256) throw new Error('原 BIO 已變更：' + entry.identity);
            const sourceMetadata = parseFrontmatter(source.toString('utf8'));
            if (identity(sourceMetadata) !== entry.identity) throw new Error('原 BIO 身份不符：' + entry.identity);
            if (Object.hasOwn(sourceMetadata || {}, 'level')) candidates.push(sourceMetadata.level);
        }
        const payload = previewSemanticPayload(text, { ignorePreferred });
        
        let proved = hash(JSON.stringify(payload)) === expected;
        for (const oldLevel of candidates) {
            if (proved) break;
            const fields = { ...payload.metadata };
            if (oldLevel === absent) delete fields.level;
            else fields.level = oldLevel;
            const previous = { ...payload, metadata: Object.fromEntries(Object.entries(fields).sort(([a], [b]) => a.localeCompare(b))) };
            proved = hash(JSON.stringify(previous)) === expected;
        }
        if (!proved) throw new Error('無法證明只有 LEVEL 修改：' + entry.identity + '；請保留原配方／身份，舊嚴格基準也須保留原 preferred');
        entry.baselineWithoutPreferredAndLevel = signature; upgraded++;
    }
    if (!upgraded) return { upgraded: 0, alreadyEnabled: true, formalBIOsWritten: 0 };
    const suffix = new Date().toISOString().replace(/[:.]/g, '-') + '-' + randomUUID();
    const backup = manifestPath + '.before-level-' + suffix + '.json';
    fs.writeFileSync(backup, bytes, { flag: 'wx' });
    const temporary = manifestPath + '.' + suffix + '.tmp';
    try {
        fs.writeFileSync(temporary, JSON.stringify(manifest, null, 2), { flag: 'wx' });
        if (hash(fs.readFileSync(manifestPath)) !== hash(bytes)) throw new Error('升級期間清單已變更');
        fs.renameSync(temporary, manifestPath);
    } finally { if (fs.existsSync(temporary)) fs.unlinkSync(temporary); }
    return { upgraded, backup: slash(path.relative(root, backup)), formalBIOsWritten: 0 };
}



function mapBodyLines(text, transform) {
    let fence = null, comment = false, frontmatter = /^\uFEFF?---\r?\n/.test(text), first = true;
    return (String(text).match(/[^\n]*\n|[^\n]+$/g) || []).map((line, index) => {
        if (frontmatter) {
            if (!first && /^---\r?\n?$/.test(line)) frontmatter = false;
            first = false; return line;
        }
        if (comment) { comment = !line.includes('-->'); return line; }
        const marker = line.match(/^\s*(`{3,}|~{3,})/);
        if (marker) { if (!fence) fence = marker[1][0]; else if (marker[1][0] === fence) fence = null; return line; }
        if (fence) return line;
        if (line.includes('<!--') && line.trim() !== '<!-- preferred -->' && !/<!--\s*(?:obsf:choices\s|preferred\s*:)/.test(line)) { comment = !line.includes('-->'); return line; }
        return transform(line, index);
    }).join('');
}

function formalizePreview(text, bindings) {
    const resolve = name => bindings.get(withoutMD(slash(String(name)))) ?? name;
    return mapBodyLines(text, line => {
        if (/<!--\s*obsf:choices\s/.test(line)) {
            return line.replace(/(<!--\s*obsf:choices\s+)([\s\S]*?)(\s*-->)/g, (_, start, json, end) => {
                const data = JSON.parse(json);
                if (data.defaultName) data.defaultName = resolve(data.defaultName);
                for (const choice of data.choices || []) choice.name = resolve(choice.name);
                return start + JSON.stringify(data).replaceAll('<', '\\u003c') + end;
            });
        }
        return line.replace(/(?<!!)\[\[([^\]|]+)(\|[^\]]+)?\]\]/g, (_, name, alias = '') => '[[' + resolve(name) + alias + ']]');
    });
}

function applyTypeFields(text, types) {
    return mapBodyLines(text, line => line.replace(/\[(item|drop)(\s*::\s*)\[\[([^\]|]+)(\|[^\]]+)?\]\]\]/g,
        (whole, field, separator, name, alias = '') => {
            if (!types.has(withoutMD(name))) return whole;
            const next = types.get(withoutMD(name)) === 'mc-drop' ? 'drop' : 'item';
            return next === field ? whole : '[' + next + separator + '[[' + name + alias + ']]]';
        })
        .replace(/(<!--\s*obsf:choices\s+)([^\n]*?)(\s*-->)/g, (_, start, json, end) => {
            const data = JSON.parse(json);
            for (const choice of data.choices || []) if (types.has(withoutMD(choice.name))) choice.type = types.get(withoutMD(choice.name)) === 'mc-drop' ? 'drop' : 'item';
            return start + JSON.stringify(data).replaceAll('<', '\\u003c') + end;
        }));
}

function frontmatterLine(text, key) {
    const lines = text.split(/\r?\n/);
    if (lines[0]?.replace(/^\uFEFF/, '') !== '---') return null;
    for (let index = 1; index < lines.length && lines[index] !== '---'; index++) {
        if (lines[index].startsWith(key + ':')) return index + 1;
    }
    return null;
}

function preserveTimestampField(original, candidate, field, { keepCandidateIfMissing = false } = {}) {
    const sourceLine = frontmatterLine(original, field), candidateLine = frontmatterLine(candidate, field);
    if (!sourceLine && (!candidateLine || keepCandidateIfMissing)) return candidate;
    const newline = candidate.includes('\r\n') ? '\r\n' : '\n';
    const lines = candidate.split(/\r?\n/);
    const timestamp = sourceLine ? original.split(/\r?\n/)[sourceLine - 1] : null;
    if (candidateLine) lines.splice(candidateLine - 1, 1, ...(timestamp ? [timestamp] : []));
    else if (timestamp) lines.splice(lines.indexOf('---', 1), 0, timestamp);
    return lines.join(newline);
}

function stampPublicationTimestamps(text, timestamp) {
    const newline = text.includes('\r\n') ? '\r\n' : '\n';
    const lines = text.split(/\r?\n/);
    const created = frontmatterLine(text, 'created');
    const updated = frontmatterLine(text, 'updated');
    const missing = [];
    if (updated) lines[updated - 1] = 'updated: ' + timestamp;
    else missing.push('updated: ' + timestamp);
    if (!parseFrontmatter(text)?.created) {
        if (created) lines[created - 1] = 'created: ' + timestamp;
        else missing.unshift('created: ' + timestamp);
    }
    lines.splice(lines.indexOf('---', 1), 0, ...missing);
    return lines.join(newline);
}

function retainsContent(original, candidate, rules, resolveName = () => null, options = {}) {
    
    
    const before = parseFrontmatter(original), after = parseFrontmatter(candidate);
    try { parseBIOLevel(after); } catch { return false; }
    if (['mc-item', 'mc-drop'].includes(before?.type) && ['mc-item', 'mc-drop'].includes(after?.type)) before.type = after.type;
    if (before?.type === 'mc-item' && after?.type === 'mc-tag' && reader.isTagBIO(before) &&
        identity(before) === identity(after)) before.type = after.type;
    
    
    if (before) delete before.level;
    if (after) delete after.level;
    if (options.ignoreUpdated) {
        if (before) delete before.updated;
        if (after) delete after.updated;
    }
    
    
    if (options.allowCreatedAddition && before && after && !Object.hasOwn(before, 'created')) {
        delete after.created;
    }
    if (options.vanillaBase && before && after) {
        delete before.base_material;
        delete after.base_material;
    }
    const metadataOptions = { allowOutputRemoval: true, allowManagedTags: true };
    const metadataRetained = metadataIsAdditive(before, after, metadataOptions);
    if (!metadataRetained) {
        if (!options.onDifference || !before || !after) return false;
        for (const field of new Set([...Object.keys(before), ...Object.keys(after)])) {
            const oldValue = Object.hasOwn(before, field) ? { [field]: before[field] } : {};
            const newValue = Object.hasOwn(after, field) ? { [field]: after[field] } : {};
            if (!metadataIsAdditive(oldValue, newValue, metadataOptions)) options.onDifference({
                code: 'YAML_DIFF', field, line: frontmatterLine(options.previewText ?? candidate, field),
                sourceLine: frontmatterLine(original, field), message: 'YAML 欄位有歧異：' + field
            });
        }
    }
    const fullSource = original;
    const saved = extractLegacyRecipeReviews(original);
    const added = extractLegacyRecipeReviews(candidate).filter(record => !saved.some(previous =>
        original.slice(previous.envelopeStart, previous.envelopeEnd) === candidate.slice(record.envelopeStart, record.envelopeEnd)));
    let limit = original.length;
    for (const record of added.sort((a, b) => b.start - a.start)) {
        if (record.end > limit || original.slice(record.start, record.end) !== record.source || record.itemId !== identity(before)) return false;
        if (!/^\s*(?:<!-- preferred -->\s*)?-.*\(Machine\s*::/i.test(record.source)) return false;
        original = original.slice(0, record.start) + original.slice(record.end);
        limit = record.start;
    }
    const stripFM = value => value.replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, '');
    const recipeHeadings = new Set();
    for (const text of [original, candidate]) for (const route of reader.parseBIO(text, parseFrontmatter(text) || {}).recipes) {
        if (route.section) recipeHeadings.add(route.section);
        if (route.provider) recipeHeadings.add(route.provider);
    }
    const recipeLayout = value => {
        const rows = value.match(/[^\n]*\n|[^\n]+$/g) || [];
        return mapBodyLines(value, (line, index) => {
            if (line.trim() === '<!-- preferred -->') return '';
            if (options.stageChanges?.includes(line.match(/^\s*<!--\s*preferred\s*:\s*(.*?)\s*-->\s*$/)?.[1])) return '';
            const heading = line.trim().match(/^(?:###|#####)\s+(.+)$/);
            if (heading) {
                let next = index + 1;
                while (next < rows.length && !rows[next].trim()) next++;
                
                
                
                if (recipeHeadings.has(heading[1]) || next === rows.length || /^#{1,6}\s/.test(rows[next].trim())) return '';
            }
            if (/^\s*\*\*(?:合成所需|所需)\*\*\s*[:：]\s*$/.test(line)) return '';
            const output = line.match(/^\s*(?:-\s*)?(?:\*\*批產量\*\*\s*[:：]\s*)?\[output\s*::\s*([0-9.]+)\]\s*$/i);
            if (output) return '- [output:: ' + Number(output[1]) + ']\n';
            const chance = line.match(/^\s*-\s*\[chance\s*::\s*([^\]]+)\]\s*$/i);
            if (chance) {
                const fraction = reader.parseChance(chance[1]);
                if (fraction) return fraction.numerator === fraction.denominator ? ''
                    : '- [chance:: ' + fraction.numerator + '/' + fraction.denominator + ']\n';
            }
            const byproduct = line.match(/^\s*-\s*\[byproduct\s*::\s*(\[\[.*?\]\]|[^\]]+)\]\s*\(qty\s*::\s*(\d+)\s*\)\s*$/i);
            if (byproduct) {
                const name = reader.readLink(byproduct[1]).name;
                return '- [byproduct:: ' + (resolveName(name) || name) + '] (qty:: ' + Number(byproduct[2]) + ')\n';
            }
            const machine = line.match(/^\s*-\s*(?:\*\*(?:生產設備|設備)\*\*\s*[:：]\s*)?(\(Machine\s*::\s*(?:\[\[.*?\]\]|[^)]+)\))\s*$/i);
            if (machine) return '- ' + machine[1] + '\n';
            return line;
        });
    };
    const canonicalLinks = value => mapBodyLines(value, line => line
        .replace(/\[(item|drop|GEO)::\s*(\[\[[^\n]*?\]\]|[^\]\n]+)\]/g, (whole, field, link) => {
            const name = link.startsWith('[[') ? link.slice(2, -2).split('|')[0] : link.trim();
            const id = resolveName(name);
            return id ? '[' + field + ':: ' + id + ']' : whole;
        }).replace(/(?<!!)\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g, (whole, name) => {
            const id = resolveName(name); return id ? '[[' + id + ']]' : whole;
        }));
    const compact = value => recipeLayout(canonicalLinks(reader.cleanBioText(value,parseFrontmatter(value),true))).split(/\r?\n/).map(line => line.trim().replace(/[ \t]+/g, ' ')
        .replace(/\[(?:item|drop)::/gi, '[item::')).filter(Boolean).join('\n');
    
    const comparableBody = text => {
        const body = stripManagedBIOtags(stripFM(text));
        return compact(options.normalizedRecipeRefs ? stripRecipeSource(body) : body);
    };
    const bodyRetained = preservesBIOContent(comparableBody(original), comparableBody(candidate), rules, (oldBody, newBody) => {
        if (!options.onDifference) return;
        const normalize = line => compact(line).trim();
        const mapLines = text => text.split(/\r?\n/).map((line, index) => ({ value: normalize(line), line: index + 1 }));
        const sourceRows = mapLines(fullSource), previewRows = mapLines(options.previewText ?? candidate);
        const newLines = newBody.split(/\r?\n/);
        let cursor = 0, sourceCursor = 0, previewCursor = 0, lastPreviewLine = null;
        for (const line of oldBody.split(/\r?\n/)) {
            if (!line) continue;
            const sourceIndex = sourceRows.findIndex((row, index) => index >= sourceCursor && row.value === line);
            if (sourceIndex >= 0) sourceCursor = sourceIndex + 1;
            const next = newLines.indexOf(line, cursor);
            if (next >= 0) {
                cursor = next + 1;
                const previewIndex = previewRows.findIndex((row, index) => index >= previewCursor && row.value === line);
                if (previewIndex >= 0) { previewCursor = previewIndex + 1; lastPreviewLine = previewRows[previewIndex].line; }
                continue;
            }
            options.onDifference({ code: 'PREVIEW_CONTENT_MISSING', sourceLine: sourceRows[sourceIndex]?.line ?? null,
                nearLine: lastPreviewLine, message: '更新預覽缺少或改動了正式內容：' + line.slice(0, 180) });
        }
    });
    return metadataRetained && bodyRetained;
}

function preparePublication(root, manifestRelative, options = {}) {
    root = path.resolve(root);
    const manifestPath = insidePreview(root, manifestRelative);
    const manifestBytes = fs.readFileSync(manifestPath);
    options.trackScanInput?.(manifestPath,manifestBytes);
    const manifest = JSON.parse(manifestBytes.toString('utf8'));
    if (Object.hasOwn(manifest,'metReview') || Object.hasOwn(manifest, 'metEvidence') || manifest.entries?.some?.(entry => entry && Object.hasOwn(entry,'metEvidence'))) throw Error('MET HOLD (V-02) manifest');
    if (manifest.conditionalSidecar || manifest.signatures ||
        manifest.entries?.some?.(entry=>entry?.conditionalRef || entry?.ref?.startsWith('conditional:')) ||
        JSON.stringify(manifest.normalizedRecipeRefs || {}).includes('"conditional:'))
        throw Error('CONDITIONAL_PUBLICATION_BLOCKED');
    if (manifest.kind !== 'obsf-bio-publication' || manifest.schemaVersion !== 1 || !Array.isArray(manifest.entries) || (!manifest.entries.length && !options.central)) throw new Error('不是完整的 BIO Publication.json');
    if (manifest.reviewOrigin === 'synthetic') throw new Error('合成 Review 的預覽不可發布');
    const batchDirectory = insidePreview(root, manifest.batchDirectory);
    if (path.dirname(manifestPath) !== batchDirectory) throw new Error('發布清單與批次路徑不一致');
    const currentInput = inputFingerprint(root);
    if (manifest.inputFingerprint !== currentInput && !options.central) throw new Error('來源／決策／Mapping 已變更，請重新產生整批預覽');
    const mappingPath = path.join(root, RECIPE_MAPPING_FILE);
    const mapping = fs.existsSync(mappingPath) ? fs.readFileSync(mappingPath, 'utf8') : '';
    const roots = formalRoots(mapping);
    const mappings = parseMachineRecipeMappings(mapping);
    if (mappings.diagnostics.some(value => value.severity === 'ERROR')) throw new Error('Machine Mapping 格式錯誤');
    const registry = scanMinecraftBIOs(path.join(root, 'MC-物品資料庫'), { vaultRoot: root });
    const formalIndex = options.central ? formalBIOIndex(root, mapping) : null;
    for (const document of formalIndex?.documents || []) if (document.frontmatter?.type?.startsWith('sf-')) {
        registry.entries.push({ ...document.frontmatter, path: document.path,
            name: path.posix.basename(document.path,'.md'), aliases: [].concat(document.frontmatter.aliases || []) });
    }
    if (registry.collisions.length) throw new Error('正式 BIO 含重複身份，停止發布');
    const bindings = new Map(), types = new Map(), targetPaths = new Set(), identityKeys = new Set(), prepared = [], skipped = [];
    const preservationIssues = [];
    function recordPreservationIssue(issue, entry) {
        preservationIssues.push(issue);
        options.onIssue?.(issue, entry, currentInput);
    }
    const checkDecision = createDecisionGate(root, manifest, currentInput);
    const standalone = options.central ? readStandalonePreviews(root)
        .filter(draft => !draft.metadata.preview_manifest || draft.metadata.preview_manifest === manifestRelative).map(draft => ({
        identity: identity(draft.metadata),
        kind: draft.metadata.type === 'mc-tag' ? 'tag' : 'item', targetPath: draft.metadata.publish_target,
        sourcePath: draft.source === 'plugin' && formalIndex.documents.some(value => value.path === draft.metadata.publish_target) ? draft.metadata.publish_target : null,
        status: draft.source === 'plugin' && formalIndex.documents.some(value => value.path === draft.metadata.publish_target) ? 'REVIEW' : 'NEW', draftSource: draft.source,
        draftPath: draft.relative, draftMetadata: draft.metadata, baselineSemantic: previewSemanticHash(draft.text), linkFilenames: []
    })) : [];
    if (manifest.entries.some(entry => entry.draftSource || entry.draftPath))
        throw new Error('批次清單不得冒用獨立 Preview 來源');
    const records = [...manifest.entries, ...standalone];
    if (!records.length) throw new Error('找不到待審核的 Preview');
    for (const entry of records) {
        if (!['item', 'tag', 'group'].includes(entry.kind) || !/^[a-f0-9]{64}$/.test(entry.baselineSemantic || '')) throw new Error('發布項目格式不完整');
        if (options.central && !isFormalPath(entry.targetPath, roots)) throw new Error('正式目的地不在白名單：' + entry.targetPath);
        const target = inside(root, entry.targetPath, entry.draftSource ? undefined : 'MC-物品資料庫');
        if (!/\.md$/i.test(entry.targetPath)) throw new Error('正式目的必須是 Markdown BIO');
        if (targetPaths.has(target.toLowerCase()) || identityKeys.has(entry.identity)) throw new Error('發布身份或目的路徑重複');
        targetPaths.add(target.toLowerCase()); identityKeys.add(entry.identity);
        if (!Array.isArray(entry.linkFilenames) || (!entry.draftSource && !entry.linkFilenames.length)) throw new Error('缺少預覽連結對照');
        for (const name of entry.linkFilenames) {
            const absolute = inside(root, slash(path.relative(root, path.resolve(batchDirectory, name))), manifest.batchDirectory);
            bindings.set(withoutMD(slash(path.relative(root, absolute))), withoutMD(entry.targetPath));
        }
        if (!['NEW', 'ADDITIVE_UPDATE', 'REVIEW', 'UNCHANGED'].includes(entry.status)) throw new Error('未知的發布狀態');
        let source = null, sourceSHA256 = entry.sourceSHA256;
        if (entry.sourcePath) {
            if (entry.sourcePath !== entry.targetPath || !fs.statSync(target, { throwIfNoEntry: false })?.isFile())
                throw new Error('找不到原正式 BIO：' + entry.targetPath);
            source = fs.readFileSync(target);
            sourceSHA256 = hash(source);
            if (entry.draftMetadata?.preview_formal_sha256 && entry.draftMetadata.preview_formal_sha256 !== sourceSHA256)
                throw new Error('正式 BIO 已在通用預設審核後變更，請重新確認：' + entry.targetPath);
            if (!options.central && sourceSHA256 !== entry.sourceSHA256) throw new Error('正式 BIO 已變更，請重產：' + entry.targetPath);
            if (identity(parseFrontmatter(source.toString('utf8'))) !== entry.identity)
                throw new Error('正式 BIO 身份已變更：' + entry.targetPath);
        } else if (fs.existsSync(target)) throw new Error('新 BIO 已存在，請重產：' + entry.targetPath);
        const registered = registry.entries.filter(value => identity(value) === entry.identity);
        if ((entry.sourcePath && (registered.length !== 1 || registered[0].path !== entry.sourcePath)) || (!entry.sourcePath && registered.length)) throw new Error('正式身份位置已變更：' + entry.identity);
        if (entry.status === 'REVIEW' && entry.approved !== true) {
            if (options.skipReview) { skipped.push(entry); continue; }
            if (!options.central) throw new Error('REVIEW 尚未確認：' + entry.identity + '；請驗收後設 approved=true，或使用 --skip-review');
        }
        const preview = entry.draftSource ? insidePreview(root, entry.draftPath, entry.draftSource)
            : inside(root, slash(path.relative(root, path.resolve(batchDirectory, entry.previewFilename))), manifest.batchDirectory);
        const text = fs.readFileSync(preview, 'utf8'), metadata = parseFrontmatter(text);
        options.trackScanInput?.(preview,text);
        if (String(metadata?.preview_evidence).endsWith('-隔離審查.json') || preview.endsWith('-隔離審查.preview.md') || text.includes('待確認清單（僅供審查）') || Object.hasOwn(metadata, 'preview_met') || /<!--\s*obsf:met(?=\s|-->|$|[%[{])|加工估算（隔離預覽，禁止發布）/i.test(text)) throw new Error('MET HOLD (V-02) ' + entry.identity + ' ｜ ' + slash(path.relative(root, preview)));
        const expectedMetrics = entry.metricSnapshot ?? manifest.metricSnapshots?.[entry.targetPath];
        const priorMetrics = entry.metricValues ?? manifest.metricValues?.[entry.targetPath] ??
            (source ? metricValues(source.toString('utf8')) : null);
        const editedMetrics = metricSnapshot(text) !== (expectedMetrics ?? (priorMetrics ? hash(JSON.stringify(priorMetrics)) : null));
        if (editedMetrics && !options.central) throw Error('V5.5 修改須經 SCAN 人工確認 ' + entry.identity);
        const previewId = identity(metadata);
        const allowedTypes = entry.kind === 'item'
            ? ['mc-item', 'mc-drop', ...(entry.draftSource ? ['sf-item', 'sf-drop', 'sf-GEO'] : [])]
            : ['mc-item', 'mc-tag'];
        if (!previewId || previewId !== entry.identity || !allowedTypes.includes(metadata?.type)) throw new Error('預覽身份被修改：' + entry.identity);
        if (entry.kind !== 'item' && !reader.isTagBIO(metadata)) throw new Error('集合身份被修改：' + entry.identity);
        if (entry.draftSource && entry.kind === 'tag' && (entry.draftSource !== 'mini' || !previewId.startsWith('tag:custom:') ||
            metadata.minecraft_tag || metadata.derived_group || metadata.tag_identity || metadata.minecraft_id))
            throw new Error('Mini Tag 預覽須使用獨立的自訂集合 ID：' + entry.identity);
        const previewPath = slash(path.relative(root, preview));
        const reportDifference = issue => recordPreservationIssue({ path: previewPath, sourcePath: entry.sourcePath,
            affectedPaths: [entry.targetPath], ...issue }, entry);
        const decisionIssue = checkDecision(entry);
        if (decisionIssue) {
            if (!options.central) throw new Error(decisionIssue.message);
            reportDifference(decisionIssue);
        }
        const tags = publicationBlockingTags(text);
        if (tags.length) {
            const message = 'Preview 仍有待審查標籤：' + tags.join('、');
            if (!options.central) throw new Error(message + '｜' + previewPath);
            reportDifference({ code: 'PUBLICATION_TAG_BLOCKED', message, tags });
        }
        try { parseBIOLevel(metadata); }
        catch (error) {
            if (!options.central) throw error;
            reportDifference({ code: 'YAML_INVALID', field: 'level', line: frontmatterLine(text, 'level'), message: error.message });
        }
        let levelIssue;
        if (options.central && source && sourceSHA256 !== entry.sourceSHA256) {
            const latestLevel = parseFrontmatter(source.toString('utf8')).level;
            const levelKey = value => value == null || !String(value).trim() ? '0' : String(value).trim();
            if (levelKey(latestLevel) !== levelKey(metadata.level)) levelIssue = {
                code: 'YAML_DIFF', field: 'level', line: frontmatterLine(text, 'level'),
                sourceLine: frontmatterLine(source.toString('utf8'), 'level'), message: '正式 BIO 與更新預覽的 LEVEL 不一致'
            };
        }
        const ignoreLevel = Boolean(entry.baselineWithoutPreferredAndLevel);
        if (ignoreLevel && !/^[a-f0-9]{64}$/.test(entry.baselineWithoutPreferredAndLevel)) throw new Error('LEVEL 編輯基準格式不完整');
        const ignorePreferred = ignoreLevel || Boolean(entry.baselineWithoutPreferred);
        if (!ignoreLevel && ignorePreferred && !/^[a-f0-9]{64}$/.test(entry.baselineWithoutPreferred)) throw new Error('preferred 編輯基準格式不完整');
        if (!options.central && previewSemanticHash(text, { ignorePreferred, ignoreLevel }) !== (entry.baselineWithoutPreferredAndLevel || entry.baselineWithoutPreferred || entry.baselineSemantic)) {
            throw new Error('預覽配方語意已變更（允許 type／排版' + (ignorePreferred ? '／preferred' : '；舊批次改 preferred 前請執行 allow-preferred') + (ignoreLevel ? '／LEVEL' : '；改 LEVEL 前請執行 allow-level') + '）：' + entry.identity);
        }
        if (entry.kind === 'item') types.set(withoutMD(entry.targetPath), metadata.type);
        prepared.push({ ...entry, path: target, text, source, sourceSHA256, previewPath: preview, previewSHA256: hash(text), editedMetrics, priorMetrics, levelIssue });
    }
    const names = linkNames(root, registry.entries, records, manifest.entries);
    let linkIdentity;
    let vanillaSource;
    const priorByproducts = new Map();
    const priorRecipeRefs = manifest.normalizedRecipeRefs ? publishedRecipeRefs(root, priorByproducts) : new Map();
    for (const entry of prepared) {
        const boundPreview = formalizePreview(entry.text, bindings);
        let text = applyTypeFields(boundPreview, types);
        if (entry.draftSource === 'plugin' && manifest.normalizedSourceSHA256) {
            entry.sourceRecipeRefs = Object.hasOwn(manifest.normalizedRecipeRefs || {}, entry.targetPath)
                ? manifest.normalizedRecipeRefs[entry.targetPath] : undefined;
            entry.priorSourceRecipeRefs = priorRecipeRefs.get(entry.targetPath);
            entry.priorByproductLinks = priorByproducts.get(entry.targetPath);
        }
        if (entry.draftSource) text = text.replace(/^(\uFEFF?---\r?\n)([\s\S]*?)(^---(?:\r?\n|$))/m,
            (_, start, body, end) => start + body.replace(/^(?:preview_[a-z0-9_]+|publish_target):[^\r\n]*(?:\r?\n|$)/gm, '') + end);
        const deriveBase = options.central && !entry.draftSource && entry.kind === 'item';
        const lockIssue = deriveBase && vanillaLockIssue(entry, boundPreview, linkIdentity ??= nameResolver(root, names),
            vanillaSource ??= vanillaSourceFingerprint(root));
        if (lockIssue && !entry.sourcePath) recordPreservationIssue({
            path: slash(path.relative(root, entry.previewPath)), affectedPaths: [entry.targetPath], ...lockIssue
        }, entry);
        if (deriveBase) text = vanillaBase(text);
        let metadata = parseFrontmatter(text);
        if ('output' in metadata) throw new Error('預覽仍含 YAML output：' + entry.identity);
        const routeReviews = entry.draftSource === 'plugin' && manifest.routeReviews?.[entry.targetPath] || [];
        const removed = routeReviews.length ? removedRoutes(routeReviews, reader.parseBIO(text, metadata).recipes) : [];
        entry.retiredRoutes = removed.filter(row => row.status === 'EXISTING_ROUTE_NOT_IN_SOURCE');
        if (removed.length && entry.sourceRecipeRefs) entry.sourceRecipeRefs = withoutRemovedRefs(entry.sourceRecipeRefs, removed);
        const parsed = reader.parseBIO(text, { ...metadata, base_material: metadata.base_material === 'true',
            sourceRecipeRefs: entry.sourceRecipeRefs }, {isolatedPreview:true});
        const invalidMetric = parsed.diagnostics.filter(d => ['INVALID_BIO_METRIC','MET_INVALID'].includes(d.code));
        if (options.central && invalidMetric.length && invalidMetric.length === parsed.diagnostics.length) {
            recordPreservationIssue({code:'MET_INVALID',path:slash(path.relative(root,entry.previewPath)),
                affectedPaths:[entry.targetPath],message:invalidMetric.map(d=>d.message).join('、')},entry);
            entry.text = text;
            continue;
        }
        if (parsed.diagnostics.length) throw new Error('預覽配方未完整解析：' + entry.identity + ' ' + JSON.stringify(parsed.diagnostics));
        if (entry.kind !== 'item') {
            const route = parsed.recipes.length === 1 && parsed.recipes[0].tagRepresentative ? parsed.recipes[0] : null;
            const members = route?.ingredients[0]?.choices || [];
            const actual = members.map(value => { const ids = names.get(withoutMD(slash(value.name))); return ids?.size === 1 ? [...ids][0] : null; });
            const expected = new Set(entry.values || []);
            if (!members?.length || (!entry.draftSource && (!expected.size || actual.includes(null) ||
                actual.length !== new Set(actual).size || expected.size !== actual.length || actual.some(id => !expected.has(id)))))
                throw new Error('正式集合成員不完整或身份不明：' + entry.identity);
        }
        for (const recipe of parsed.recipes) for (const ingredient of recipe.ingredients) {
            if (ingredient.excludeSelf && !ingredient.choices?.length) {
                const groupId = 'group:obsf:color_family/' + colorFamily(entry.identity);
                if (skipped.some(value => value.identity === groupId)) throw new Error('except self 所需集合尚未驗收：' + groupId);
            }
            for (const choice of [ingredient, ...(ingredient.choices || [])]) {
                const name = slash(String(choice.name || ''));
                if (rootForPreview(name) || /(?:^|\/)preview\/|\.preview(?:\.md)?$/i.test(name)) throw new Error('未轉換的預覽連結：' + name);
                const known = names.get(withoutMD(name));
                const resolved = known?.size === 1 ? [...known][0] : null;
                if (skipped.some(value => (!value.sourcePath || value.kind !== 'item') &&
                    (withoutMD(value.targetPath) === withoutMD(name) || value.identity === resolved))) throw new Error('引用了被略過且未確認的 BIO／集合：' + name);
            }
        }
        text = reader.cleanBioText(text, metadata);
        if (entry.sourceRecipeRefs) text = stripRecipeSource(text);
        if (entry.sourcePath) {
            const original = entry.source.toString('utf8');
            text = preserveTimestampField(original, text, 'created', { keepCandidateIfMissing: true });
            if (options.central) text = preserveTimestampField(original, text, 'updated');
            entry.candidateSHA256 = hash(text);
            const resolveName = name => { const ids = names.get(withoutMD(slash(name))); return ids?.size === 1 ? [...ids][0] : null; };
            const start = preservationIssues.length, previewPath = slash(path.relative(root, entry.previewPath));
            const onDifference = issue => recordPreservationIssue({ path: previewPath, sourcePath: entry.sourcePath,
                affectedPaths: [entry.targetPath], ...issue }, entry);
            if (lockIssue) onDifference(lockIssue);
            if (entry.levelIssue) onDifference(entry.levelIssue);
            for (const row of routeReviews) {
                if (row.status === 'EXISTING_ROUTE_CHANGED') {
                    const kept = parsed.recipes.filter(route => reader.sourceRouteKey(route) === row.previousRouteKey);
                    const held = [...(kept.some(route => route.preferred) ? ['通用'] : []),
                        ...['early', 'mid', 'late'].filter(stage => kept.some(route => route.preferredStages?.includes(stage)))];
                    onDifference({ code: held.length ? 'PREFERRED_ROUTE_CHANGED' : row.status, recipeId: row.recipeId, message: (held.length
                        ? '來源已改變目前 Preferred 的配方內容（' + held.join('、') + '）。Preferred 仍指向舊版，請在 Preview 改選，或確認保留舊版：'
                        : kept.length ? '同一來源 ID 的配方內容已變更，新舊兩版並列。請確認保留兩者，或在 Preview 移除舊版：'
                            : '同一來源 ID 的配方內容已變更，Preview 已移除或改寫舊版，請確認採用新版：') + [].concat(row.recipeId).join('、'),
                    comparison: [{ field: '完整配方', before: row.before, after: row.after }, ...row.changes] });
                    continue;
                }
                const missing = row.status === 'EXISTING_ROUTE_NOT_IN_SOURCE', retired = entry.retiredRoutes.includes(row);
                const marks = [...(row.preferred ? ['通用'] : []), ...(row.preferredStages || [])];
                onDifference({ code: retired ? 'EXISTING_ROUTE_RETIRED' : row.status, recipeId: row.recipeId, message: (retired
                    ? 'Preview 已移除這條新來源沒有的正式路線。勾選代表核准退役，發布後從正式 BIO 移除，原內容保留在還原點與發布紀錄：'
                    : missing ? '新來源沒有這條正式路線，已保留。來源缺少不代表已退役。要保留請勾選，要退役請在 Preview 刪除整條路線後重跑 SCAN 核准：'
                    : '正式 BIO 有相同內容但未標示來源插件的路線，請確認保留兩者，或在 Preview 移除重複項：') + row.route +
                    (marks.length ? '（目前 Preferred：' + marks.join('、') + '）' : '') });
            }
            if (!retainsContent(original, text, mappings.rules, resolveName, {
                vanillaBase: deriveBase, ignoreUpdated: options.central, allowCreatedAddition: true, previewText: entry.text,
                normalizedRecipeRefs: entry.sourceRecipeRefs || entry.retiredRoutes.length,
                stageChanges: entry.draftSource === 'plugin' ? manifest.stageChanges?.[entry.targetPath]?.map(value => value.stage) : undefined,
                onDifference: options.central ? onDifference : undefined
            })) {
                const message = '更新預覽未保留目前正式 BIO 的圖片、人工內容或 YAML';
                if (!options.central) throw new Error(message + '：' + entry.targetPath);
                if (start === preservationIssues.length && !preservationIssues.some(issue => issue.path === previewPath))
                    onDifference({ code: 'PREVIEW_RETENTION_CONFLICT', message });
            }
        }
        for (const issue of metricProblems(parsed,slash(path.relative(root,entry.previewPath)),entry.targetPath)) {
            if (!options.central) throw Error(issue.message);
            recordPreservationIssue(issue,entry);
        }
        if (entry.editedMetrics || entry.priorMetrics?.fields.length) {
            entry.metricEdit = metricReview(root, entry, metricValues(entry.text), entry.priorMetrics, reader.parseBIO(entry.text,parseFrontmatter(entry.text)).recipes);
            entry.candidateSHA256 ??= hash(text);
            if (entry.metricEdit) recordPreservationIssue(entry.metricEdit, entry);
        }
        entry.text = text; entry.candidateSHA256 ??= hash(text);
        entry.changed = !entry.sourcePath || entry.sourceSHA256 !== entry.candidateSHA256;
    }
    return { root, manifestPath, heldItems: manifest.heldItems || [], manifestSHA256: hash(manifestBytes), entries: prepared, skipped, mapping, currentInput, preservationIssues };
}

function materialReportPath(root, manifestPath) {
    const batch = path.dirname(manifestPath);
    return insidePreview(root, slash(path.relative(root, path.join(path.dirname(batch),
        path.basename(batch) + ' - 材料審核.md'))));
}

const hiddenPreservationApproval = /^<!-- obsf:approved-missing-content ([a-f0-9]{64}) -->[ \t]*$/gm;

function readPreviewApprovals(markdown) {
    const checkedRows = markdown.matchAll(/^- \[[xX]\] [^\r\n]*<!-- obsf:accept-(?:preview|raw-id) ([a-f0-9]{64}) -->[ \t]*$/gm);
    return new Set([...checkedRows, ...markdown.matchAll(hiddenPreservationApproval)].map(match => match[1]));
}

const editableIssues = new Set(['METRIC_EDIT_REVIEW', 'PREVIEW_CONTENT_MISSING', 'YAML_DIFF', 'REVIEW_REQUIRED', 'PREFERRED_CHANGE_REVIEW',
    'EXISTING_ROUTE_NOT_IN_SOURCE', 'EXISTING_ROUTE_RETIRED', 'EXISTING_ROUTE_PROVIDER_UNCONFIRMED', 'EXISTING_ROUTE_CHANGED', 'PREFERRED_ROUTE_CHANGED', 'VANILLA_ROUTE_REVIEW']);
const identityFields = new Set(['id', 'minecraft_id', 'minecraft_tag', 'tag_identity', 'derived_group']);

function setIssueApprovalKey(issue, entry, currentInput, isolatedMetric = false) {
    if (!issue.approvalKey && (entry?.sourcePath || entry && issue.code === 'METRIC_EDIT_REVIEW') && editableIssues.has(issue.code) && !identityFields.has(issue.field)) {
        const identity = issue.code === 'METRIC_EDIT_REVIEW' ? { ...issue,
            message:'確認人工修改後的耗時、能量及儲能。零值及狀態行將省略。' +
                (isolatedMetric ? '確認不會解除 MET HOLD。' : '') } : issue;
        issue.approvalKey = hash(JSON.stringify([currentInput, entry.targetPath, entry.sourceSHA256,
            entry.previewSHA256, entry.candidateSHA256, identity]));
    }
}

function reviewSnapshot(plan, checked, onIssue) {
    if (!checked) {
        const reportPath = materialReportPath(plan.root, plan.manifestPath);
        checked = readPreviewApprovals(fs.existsSync(reportPath) ? fs.readFileSync(reportPath, 'utf8') : '');
    }
    const byTarget = new Map(plan.entries.map(entry => [entry.targetPath, entry]));
    const { diagnostics, formal } = reviewCandidates(plan, plan.mapping, issue => {
        const entry = issue.affectedPaths?.length === 1 && byTarget.get(issue.affectedPaths[0]);
        setIssueApprovalKey(issue, entry, plan.currentInput);
        onIssue?.(issue, entry, plan.currentInput);
    });
    const awaitingReview = plan.entries.filter(entry => entry.status === 'REVIEW' && entry.approved !== true);
    for (const entry of awaitingReview) {
        if (diagnostics.some(issue => issue.code === 'PREFERRED_CHANGE_REVIEW' && issue.affectedPaths?.includes(entry.targetPath))) continue;
        const issue = { path: slash(path.relative(plan.root, entry.previewPath)), affectedPaths: [entry.targetPath],
            sourcePath: entry.sourcePath, code: 'REVIEW_REQUIRED', message: '確認這筆更新採用目前的 Preview' };
        diagnostics.push(issue);
        onIssue?.(issue, entry, plan.currentInput);
    }
    const issues = [], approvedIssues = [];
    for (const issue of [...plan.preservationIssues, ...diagnostics]) {
        const entry = issue.affectedPaths?.length === 1 && byTarget.get(issue.affectedPaths[0]);
        setIssueApprovalKey(issue, entry, plan.currentInput);
        if (issue.approvalKey && checked.has(issue.approvalKey)) approvedIssues.push(issue);
        else issues.push(issue);
    }
    const changedVanilla = new Set(plan.preservationIssues
        .filter(issue => issue.code === 'VANILLA_ROUTE_REVIEW' && issue.comparison[0].before.length === 1)
        .map(issue => issue.sourcePath));
    const requiresReview = issue => (issue.code === 'PREVIEW_CONTENT_MISSING' && issue.approvalKey &&
        changedVanilla.has(issue.sourcePath)) || ['METRIC_EDIT_REVIEW', 'REVIEW_REQUIRED', 'RAW_ID_REVIEW', 'PREFERRED_CHANGE_REVIEW',
        'EXISTING_ROUTE_NOT_IN_SOURCE', 'EXISTING_ROUTE_RETIRED', 'EXISTING_ROUTE_PROVIDER_UNCONFIRMED', 'EXISTING_ROUTE_CHANGED', 'PREFERRED_ROUTE_CHANGED', 'VANILLA_ROUTE_REVIEW'].includes(issue.code);
    const blockedPaths = new Set(issues.filter(issue => !requiresReview(issue)).flatMap(issue => issue.affectedPaths || [issue.path]));
    const awaitingPaths = new Set(issues.filter(requiresReview).flatMap(issue => issue.affectedPaths || [issue.path]));
    const counts = { READY: 0, REVIEW: 0, BLOCKED: 0 };
    for (const entry of plan.entries) counts[blockedPaths.has(entry.targetPath) ? 'BLOCKED' : awaitingPaths.has(entry.targetPath) ? 'REVIEW' : 'READY']++;
    return { schemaVersion: 1, status: issues.some(issue => !requiresReview(issue)) ? 'BLOCKED' : issues.length ? 'REVIEW' : 'READY',
        diagnostics: issues, approvedIssues, counts,
        fingerprint: hash(JSON.stringify({ manifest: plan.manifestSHA256, inputs: plan.currentInput, formal,
            approvedIssues: approvedIssues.map(issue => issue.approvalKey),
            candidates: plan.entries.map(entry => [entry.identity, entry.targetPath, entry.sourceSHA256, entry.previewSHA256, entry.candidateSHA256]) })),
        candidateCount: plan.entries.length, ...(plan.heldItems.length ? { heldItems: plan.heldItems } : {}) };
}

function scanPublicationCandidates(root, manifest, checked, issueLimit, materialReport, trackScanInput) {
    const limitReached = Symbol('publication issue limit');
    const diagnostics = [], approvedIssues = [];
    const onIssue = (issue, entry, currentInput) => {
        setIssueApprovalKey(issue, entry, currentInput);
        if (issue.approvalKey && checked.has(issue.approvalKey)) approvedIssues.push(issue);
        else {
            diagnostics.push(issue);
            if (diagnostics.length >= issueLimit) throw limitReached;
        }
    };
    let plan, isolated;
    try {
        const bytes = fs.readFileSync(insidePreview(root,manifest));
        trackScanInput(insidePreview(root,manifest),bytes);
        const doc = JSON.parse(bytes);
        if (Object.hasOwn(doc,'metReview')) {
            const count = doc.metReview?.length, versions = [], metFieldReview = [];
            if (!Array.isArray(doc.metReview) || !count || !Array.isArray(doc.metEvidence) ||
                doc.metEvidence.length !== count) throw Error('MET HOLD (V-02) 證據缺失');
            if (doc.kind !== 'obsf-bio-publication' || doc.schemaVersion !== 1 ||
                doc.batchDirectory + '/BIO Publication.json' !== manifest ||
                !Array.isArray(doc.entries) || doc.entries.length) throw Error('MET HOLD (V-02) 清單或批次不符');
            const { reviewFields } = require('../../SF5-MET/field-review.cjs');
            isolated = {candidateCount:count,counts:{READY:0,REVIEW:0,BLOCKED:count},metFieldReview};
            const confirmed = materialReport.matchAll(/^- \[[xX]\] \[METRIC_EDIT_REVIEW\] [^\r\n]*<!-- obsf:accept-preview ([a-f0-9]{64}) -->[ \t]*$/gm);
            checked = new Set([...confirmed].map(match => match[1]));
            const input = hash(bytes);
            const paths = new Set(), targets = new Set(), duplicates = new Set();
            const normalized = name => name.replaceAll('\\','/').normalize('NFC').toLowerCase();
            for (const record of doc.metReview) {
                if (typeof record?.path !== 'string' || typeof record.target !== 'string')
                    throw Error('MET HOLD (V-02) 缺少預覽或目標路徑');
                for (const [set,name] of [[paths,record.path],[targets,record.target]]) {
                    const key = normalized(name);
                    if (set.has(key)) duplicates.add(key);
                    set.add(key);
                }
            }
            onIssue({code:'MET_HOLD',path:count === 1 ? doc.metReview[0].path : manifest,
                affectedPaths:doc.metReview.map(record=>record.target),message:'MET HOLD (V-02) 整批隔離審查，禁止發布'});
            for (const [index,record] of doc.metReview.entries()) {
                if (duplicates.has(normalized(record.path)) || duplicates.has(normalized(record.target))) {
                    onIssue({code:'MET_INVALID',path:record.path,message:'同一預覽或目標在批次中出現多次，無法綁定人工確認'});
                    continue;
                }
                let previewPath, text;
                try {
                    previewPath = insidePreview(root,record.path,'plugin');
                    text = fs.readFileSync(previewPath,'utf8');
                    trackScanInput(previewPath,text);
                } catch (error) {
                    onIssue({code:'MET_INVALID',message:'無法讀取隔離預覽 ' + record.path + ' ' + (error.code || '路徑無效')});
                    continue;
                }
                const metadata = parseFrontmatter(text);
                versions.push(hash(text));
                const metEvidence = doc.metEvidence[index];
                const header = text.match(/^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)?.[1] || '';
                const keys = [...header.matchAll(/^(type|id|minecraft_id|publish_target|preview_[\w-]+):/gm)].map(m=>m[1]);
                if (new Set(keys).size !== keys.length || !metadata || reader.identityConflict(metadata) ||
                    !Array.isArray(metEvidence) || !Array.isArray(record.metBindings) ||
                    (metEvidence.length && !Array.isArray(record.sourceRecipeRefs)) || record.target !== metadata.publish_target ||
                    metadata.preview_manifest !== manifest || !record.publication?.itemId ||
                    identity(metadata)?.replace(/^sf:/,'slimefun:') !== record.publication.itemId ||
                    metadata.preview_registry_sha256 !== doc.normalizedSourceSHA256 ||
                    hash(JSON.stringify(metEvidence)) !== record.publication.metEvidenceSHA256 ||
                    JSON.stringify(record.sourceRecipeRefs) !== JSON.stringify(doc.normalizedRecipeRefs?.[record.target])) {
                    onIssue({code:'MET_INVALID',path:record.path,message:'請核對頁首身分、來源證據與配方索引'});
                    continue;
                }
                const parsed = reader.parseBIO(text,{...metadata,...record,metEvidence},{isolatedPreview:true});
                if (parsed.diagnostics.length) {
                    onIssue({code:'MET_INVALID',path:record.path,message:parsed.diagnostics.map(d=>d.code+' '+d.message).join('、')});
                    continue;
                }
                let edit;
                const values = metricValues(text);
                if (values?.fields.length || (values && hash(JSON.stringify(values))) !== (doc.metricSnapshots?.[record.target] ?? null)) {
                    const entry = {previewPath,targetPath:record.target,previewSHA256:hash(text),candidateSHA256:hash(reader.cleanBioText(text,metadata))};
                    edit = metricReview(root,entry,values,doc.metricValues?.[record.target],reader.parseBIO(text,parseFrontmatter(text)).recipes,true);
                    if (edit) setIssueApprovalKey(edit,entry,input,true);
                }
                let review;
                try {
                    const key = edit && checked.has(edit.approvalKey) ? edit.approvalKey : undefined;
                    review = reviewFields(doc,record,metadata,parsed,key);
                    if (review.fields.length) review.routeLabels = parsed.recipes.map(metricRouteLabel);
                    metFieldReview.push(review);
                } catch (error) {
                    onIssue({code:'MET_INVALID',path:record.path,message:error.message});
                    continue;
                }
                for (const issue of metricProblems(parsed,record.path,record.target)) onIssue(issue);
                if (review.reason === 'NO_SOURCE_SNAPSHOT') {
                    onIssue({code:review.reason,path:record.path,affectedPaths:[record.target],
                        message:'舊清單沒有可驗證的欄位來源快照，請由原始資料重新產生隔離預覽。'});
                    continue;
                }
                if (edit) onIssue(edit);
            }
            return {result:{schemaVersion:1,status:'BLOCKED',diagnostics,approvedIssues,...isolated,
                fingerprint:hash(JSON.stringify([input,versions,diagnostics,approvedIssues,metFieldReview]))}};
        }
        plan = preparePublication(root, manifest, { central: true, onIssue, trackScanInput });
        return { plan, result: reviewSnapshot(plan, checked, onIssue) };
    } catch (error) {
        if (error !== limitReached) throw error;
        return { plan, result: { schemaVersion: 1, status: 'BLOCKED', diagnostics, approvedIssues, issueLimitReached: issueLimit,
            candidateCount: plan?.entries.length ?? 0, counts: { READY: 0, REVIEW: 0, BLOCKED: 0 }, ...isolated } };
    }
}

function materialReviewRows(root, diagnostics, lookupVanilla) {
    const unresolved = diagnostics.filter(issue => issue.code === 'UNRESOLVED_MATERIAL' || issue.code === 'RAW_ID_REVIEW');
    if (!unresolved.length) return [];
    const labels = new Map(), names = new Map(), rows = new Map();
    const translationPath = path.join(root, '參考資料', 'Minecraft', 'zh_tw.json');
    const translations = fs.existsSync(translationPath) ? JSON.parse(fs.readFileSync(translationPath, 'utf8')) : {};
    for (const [key, label] of Object.entries(translations)) {
        const match = key.match(/^(?:block|item)\.minecraft\.([a-z0-9_]+)$/);
        if (!match || typeof label !== 'string') continue;
        const id = 'minecraft:' + match[1];
        const ids = names.get(label) || new Set();
        ids.add(id); names.set(label, ids); labels.set(id, label);
    }
    for (const issue of unresolved) {
        const name = issue.message;
        const fromVanilla = issue.provider === 'Minecraft 原版' || labels.has(name);
        const vanillaId = issue.code === 'RAW_ID_REVIEW' && !name.includes(':') ? 'minecraft:' + name.toLowerCase() : name;
        const matches = labels.has(vanillaId) ? [vanillaId] : [...(names.get(name) || [])];
        const id = fromVanilla && matches.length === 1 ? matches[0] : null;
        const entry = id && lookupVanilla?.(id);
        const label = id ? labels.get(id) : name;
        const safeName = label && !/[<>:"/\\|?*\[\]#\r\n]/.test(label) && !/[. ]$/.test(label);
        const selectable = Boolean(entry?.verified && !entry.hasRecipes && safeName);
        const rowKey = selectable ? id : JSON.stringify([name, issue.provider]);
        if (!rows.has(rowKey)) rows.set(rowKey, { id, label, selectable, manualKey: selectable ? null : hash(rowKey), references: new Set() });
        rows.get(rowKey).references.add(issue.path + (issue.machine ? ' · ' + issue.machine : ''));
    }
    return [...rows.values()];
}

function readMaterialDecisions(markdown) {
    const decisions = new Map();
    const lines = markdown.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
        const checkbox = lines[i].match(/^- \[([ xX])\] .*<!-- obsf:material-base (minecraft:[a-z0-9_]+) -->\s*$/);
        if (!checkbox) continue;
        const acquisitions = [];
        for (let j = i + 1; j < lines.length; j++) {
            if (!lines[j].trim()) continue;
            const bullet = lines[j].match(/^ {2}-(?:[ \t]+(.*))?$/);
            if (!bullet) break;
            const value = (bullet[1] || '').trim();
            if (/^(?:引用[：:]|[^\[\]]+\.md(?: · |$))/.test(value)) break;
            if (value === '待填取得方式') continue;
            const description = value.replace(/^取得方式[：:][ \t]*/, '');
            if (description) acquisitions.push(description);
        }
        if (decisions.has(checkbox[2])) throw new Error('材料審核表有重複的 Base 勾選項目：' + checkbox[2]);
        decisions.set(checkbox[2], { checked: checkbox[1] !== ' ', acquisitions });
    }
    return decisions;
}

function createSelectedMaterialBases(root, rows, decisions, plan) {
    const draftFolder = rootForPreview(slash(path.relative(root, plan.manifestPath))) + '/material-base';
    const entries = [];
    const selected = rows.filter(row => {
        const decision = decisions.get(row.id);
        return row.selectable && decision?.checked && decision.acquisitions.length;
    });
    if (!selected.length) return [];
    const existing = scanMinecraftBIOs(path.join(root, 'MC-物品資料庫'), { vaultRoot: root });
    const selectedTargets = new Set();
    for (const row of selected) {
        const target = 'MC-物品資料庫/' + row.label + '.md';
        const file = insidePreview(root, draftFolder + '/' + row.label + '.preview.md', 'material-base');
        const formalPath = inside(root, target, 'MC-物品資料庫');
        if (fs.existsSync(formalPath) || existing.has(row.id) || selectedTargets.has(target.toLowerCase()) ||
            plan.entries.some(entry => entry.targetPath.toLowerCase() === target.toLowerCase() || entry.identity === row.id))
            throw new Error('已存在同名或同 ID 的 BIO，請改用既有項目：' + row.id);
        selectedTargets.add(target.toLowerCase());
        if (fs.existsSync(file)) throw new Error('Base Preview 已存在，請核對既有預覽：' + row.id);
        const id = row.id.slice('minecraft:'.length).toUpperCase();
        const text = [
            '---', 'type: mc-item', 'id: ' + id, 'minecraft_id: ' + row.id,
            'aliases: ' + JSON.stringify([row.label, row.id]), 'base_material: true',
            'generated_by: ' + standaloneGenerators.get('material-base'),
            'preview_source: material-base', 'publish_target: ' + JSON.stringify(target), '---', '',
            '#需攻略補充', '', '# 合成/取得', '', '### 外部取得', '', '<!-- preferred -->',
            ...decisions.get(row.id).acquisitions.map(description => '- 外部取得：' + description),
            '', '# 用途', '', '- ', '', '# 產物', '', '- ', ''
        ].join('\n');
        entries.push({ file, text });
    }
    for (const { file, text } of entries) {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, text, { flag: 'wx' });
    }
    return entries.map(({ file }) => slash(path.relative(root, file)));
}

function completeStandalonePreviews(plan) {
    const completed = [];
    for (const entry of plan.entries) {
        const generator = standaloneGenerators.get(entry.draftSource);
        if (!generator) continue;
        const original = fs.readFileSync(entry.previewPath, 'utf8');
        if (hash(original) !== entry.previewSHA256) throw new Error('預覽在掃描期間已變更，請重新掃描：' + entry.draftPath);
        const newline = original.includes('\r\n') ? '\r\n' : '\n';
        let text = original;
        if (!Object.hasOwn(entry.draftMetadata, 'generated_by')) {
            text = text.replace(/^(\uFEFF?---\r?\n[\s\S]*?\r?\n)(---\r?\n)/,
                (_, frontmatter, end) => frontmatter + 'generated_by: ' + generator + newline + end);
        }
        if (entry.draftSource === 'material-base') {
            const lines = original.split(/\r?\n/).map(line => line.trimEnd());
            for (const heading of ['# 用途', '# 產物']) {
                if (lines.includes(heading)) continue;
                if (!text.endsWith(newline)) text += newline;
                if (!text.endsWith(newline + newline)) text += newline;
                text += [heading, '', '- ', ''].join(newline);
            }
        }
        if (text === original) continue;
        const temporary = entry.previewPath + '.' + randomUUID() + '.tmp';
        try {
            fs.writeFileSync(temporary, text, { flag: 'wx' });
            if (fs.readFileSync(entry.previewPath, 'utf8') !== original)
                throw new Error('預覽在掃描期間已變更，請重新掃描：' + entry.draftPath);
            fs.renameSync(temporary, entry.previewPath);
        } finally { if (fs.existsSync(temporary)) fs.unlinkSync(temporary); }
        completed.push(entry.draftPath);
    }
    return completed;
}

function carryReviewProgress(lines, oldReport, decisions, materialRows) {
    const marker = /<!-- obsf:(?:accept-preview|accept-raw-id|material-manual|tag-progress) ([a-f0-9]{64}) -->[ \t]*$/;
    const printed = new Set(lines.map(line=>line.match(marker)?.[1]).filter(Boolean));
    const carried = [];
    for (const line of oldReport.split(/\r?\n/)) {
        const key = line.match(marker)?.[1];
        if (!key || printed.has(key) || !/^- \[[xX]\] /.test(line)) continue;
        printed.add(key);
        carried.push(line);
    }
    const shown = new Set(materialRows.filter(row=>row.selectable).map(row=>row.id));
    for (const [id,decision] of decisions) {
        if (shown.has(id) || !(decision.checked || decision.acquisitions.length)) continue;
        carried.push('- [' + (decision.checked ? 'x' : ' ') + '] ' + id + ' <!-- obsf:material-base ' + id + ' -->',
            ...decision.acquisitions.map(value=>'  - 取得方式：' + value));
    }
    if (carried.length) lines.push('', '## 尚未重驗的舊紀錄', '',
        '掃描提前停止，以下保留原勾選及取得方式。後續 SCAN 仍須核對相同識別碼。', '', ...carried);
}

function scanPublication(root, manifestRelative, options) {
    const manifest = insidePreview(path.resolve(root),manifestRelative);
    if (path.basename(manifest) !== 'BIO Publication.json') throw Error('請指定 BIO Publication.json');
    const lock = manifest + '.publishing.lock';
    let fd;
    try { fd = fs.openSync(lock,'wx'); }
    catch (error) {
        if (error.code === 'EEXIST') throw Error('批次鎖已存在。請核對掃描、發布、封存或刷新程序及日誌。');
        throw error;
    }
    try {
        fs.writeFileSync(fd,JSON.stringify({operation:'SCAN',pid:process.pid,started:new Date().toISOString(),manifestRelative}));
        return scanLocked(root,manifestRelative,options);
    } finally { fs.closeSync(fd); fs.unlinkSync(lock); }
}

function scanLocked(root, manifestRelative, { lookupVanilla, issueLimit = PUBLICATION_ISSUE_LIMIT } = {}) {
    root = path.resolve(root);
    const manifest = insidePreview(root, manifestRelative);
    const report = insidePreview(root, slash(path.relative(root, manifest)) + '.review.json');
    const materialReport = materialReportPath(root, manifest);
    const readMaterial = () => fs.existsSync(materialReport) ? fs.readFileSync(materialReport, 'utf8') : null;
    const initialMaterial = readMaterial();
    const oldMaterialReport = initialMaterial ?? '';
    const inputs = new Map();
    const track = (file,content) => inputs.set(file,hash(content));
    function verifyInputs() {
        for (const [file,digest] of inputs) {
            if (hash(fs.readFileSync(file)) !== digest)
                throw Error('掃描期間內容已變更，請儲存後重掃：' + slash(path.relative(root,file)));
        }
        if (readMaterial() !== initialMaterial) throw Error('掃描期間材料審核已變更，未覆蓋勾選。請重掃。');
    }
    const decisions = readMaterialDecisions(oldMaterialReport);
    const previewApprovals = readPreviewApprovals(oldMaterialReport);
    const markedProgress = new Set([...oldMaterialReport.matchAll(/^- \[[xX]\] [^\r\n]*<!-- obsf:(?:material-manual|tag-progress) ([a-f0-9]{64}) -->[ \t]*$/gm)]
        .map(match => match[1]));
    let previous;
    try { previous = JSON.parse(fs.readFileSync(report, 'utf8')); }
    catch (error) { if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error; }
    let result, materialRows = [], basePreviews = [], completedPreviews = [];
    try {
        let plan;
        ({ plan, result } = scanPublicationCandidates(root, manifestRelative, previewApprovals, issueLimit, oldMaterialReport, track));
        materialRows = materialReviewRows(root, result.diagnostics, lookupVanilla);
        if (plan) basePreviews = createSelectedMaterialBases(root, materialRows, decisions, plan);
        if (plan && !result.issueLimitReached) completedPreviews = completeStandalonePreviews(plan);
        if (!result.issueLimitReached && (basePreviews.length || completedPreviews.length)) {
            inputs.clear();
            ({ result } = scanPublicationCandidates(root, manifestRelative, previewApprovals, issueLimit, oldMaterialReport, track));
            materialRows = materialReviewRows(root, result.diagnostics, lookupVanilla);
        }
    }
    catch (error) {
        result = { schemaVersion: 1, status: 'BLOCKED', diagnostics: [{ code: 'PREFLIGHT_BLOCKED', message: error.message }],
            candidateCount: 0, counts: { READY: 0, REVIEW: 0, BLOCKED: 0 }, preflightBlocked: true };
    }
    result.previousValidation = !previous?.fingerprint ? 'NONE'
        : previous.fingerprint === result.fingerprint ? 'UNCHANGED' : 'CHANGED';
    if (!result.preflightBlocked) {
        const display = value => String(value).replace(/[<>\r\n]/g, ' ');
        const noteLink = (file, line) => {
            const label = display(file) + (line ? ':' + line : '');
            if (!/\.md$/i.test(file) || /[\[\]#|\r\n]/.test(file) || !fs.existsSync(path.join(root, file))) return label;
            const target = slash(file).replace(/\.md$/i, '');
            return '[[' + target + '|' + display(path.basename(file)) + ']]' + (line ? ':' + line : '');
        };
        const summary = ['READY', 'REVIEW', 'BLOCKED'].map(key => result.counts[key].toLocaleString('en-US') + ' ' + key).join('、');
        const lines = ['**' + summary + '**', '', '# 材料審核', '', '勾選可確認為外部取得的原版材料，在勾選框下、「引用」上方每行填一種取得方式。重跑 SCAN 建立 Base 預覽，第一條為首選。', '',
            '「需人工處理」的勾選框只記錄處理進度。SCAN 每次都會核對材料 Preview 或正式 BIO。', ''];
        if (result.issueLimitReached && result.metFieldReview)
            lines.push('> 達到 ' + result.issueLimitReached + ' 筆診斷上限，僅列出部分核對結果。請分批產生隔離預覽再重掃，整批維持 MET HOLD。', '');
        else if (result.issueLimitReached)
            lines.push('> 已找到 ' + result.issueLimitReached + ' 項待處理問題，掃描提前停止。處理後重掃，完成整批驗證後才能發布。', '');
        for (const row of materialRows) {
            if (row.selectable) {
                const decision = decisions.get(row.id);
                const acquisitions = decision?.acquisitions.length ? decision.acquisitions : [''];
                lines.push('- [' + (decision?.checked ? 'x' : ' ') + '] ' + display(row.label) + ' · `' + row.id + '` <!-- obsf:material-base ' + row.id + ' -->',
                    ...acquisitions.map(description => '  - ' + description));
                if (decision?.checked && !decision.acquisitions.length) lines.push('  - 待填取得方式');
            } else {
                const checked = markedProgress.has(row.manualKey) ? 'x' : ' ';
                lines.push('- [' + checked + '] ' + display(row.label) + (row.id ? ' · `' + row.id + '`' : '') +
                    ' · 需人工處理 <!-- obsf:material-manual ' + row.manualKey + ' -->');
            }
            lines.push('  - 引用：', ...[...row.references].map(reference => '    - ' + display(reference)));
        }
        if (!materialRows.length) lines.push('- 無待處理材料');
        if (basePreviews.length) lines.push('', ...basePreviews.map(file => '- 已建立 `' + file + '`'));
        if (completedPreviews.length) lines.push('', ...completedPreviews.map(file => '- 已補欄位 ' + noteLink(file)));
        const hiddenApprovals = new Set(result.approvedIssues
            .filter(issue => issue.code === 'PREVIEW_CONTENT_MISSING').map(issue => issue.approvalKey));
        if (result.issueLimitReached) {
            for (const [, key] of oldMaterialReport.matchAll(hiddenPreservationApproval)) hiddenApprovals.add(key);
        }
        const rawReviews = new Map(result.diagnostics.filter(issue => issue.code === 'RAW_ID_REVIEW').map(issue => [issue.approvalKey, issue]));
        if (rawReviews.size) {
            lines.push('', '## 保留原始材料 ID', '', '目前找不到對應 BIO。勾選後重跑 SCAN，即可確認按原始 ID 發布。', '');
            for (const [approvalKey, issue] of rawReviews) {
                const checked = previewApprovals.has(approvalKey) ? 'x' : ' ';
                lines.push('- [' + checked + '] [RAW_ID_REVIEW] ' + noteLink(issue.previewPath) +
                    ' · 保留原始 ID `' + issue.message + '` <!-- obsf:accept-raw-id ' + approvalKey + ' -->');
            }
        }
        if (result.metFieldReview)
            lines.push(...require('../../SF5-MET/field-review.cjs').fieldReport(result.metFieldReview, display));
        const otherIssues = result.diagnostics.filter(issue => !['UNRESOLVED_MATERIAL', 'RAW_ID_REVIEW'].includes(issue.code));
        if (otherIssues.length) {
            lines.push('', '## 其他審核問題', '',
                'MET 異常與待審查標籤的勾選只記錄進度，仍阻擋。請修正 Preview 後重掃。未附勾選框的異常也不能放行。', '');
            for (const issue of otherIssues) {
                const progressKey = issue.code === 'PUBLICATION_TAG_BLOCKED'
                    ? hash(JSON.stringify(['publication-tag', issue.path, issue.tags]))
                    : issue.code === 'MET_INVALID'
                        ? hash(JSON.stringify([issue.code,issue.path,issue.message,
                            typeof issue.path === 'string' && inputs.get(path.resolve(root,issue.path))]))
                        : null;
                const checkKey = issue.approvalKey || progressKey;
                const checked = progressKey && markedProgress.has(progressKey);
                const checkbox = checkKey ? (checked ? '[x] ' : '[ ] ') : '';
                const marker = checkKey ? ' <!-- obsf:' + (progressKey ? 'tag-progress' : 'accept-preview') + ' ' + checkKey + ' -->' : '';
                const source = issue.sourcePath ? '（正式檔 ' + noteLink(issue.sourcePath, issue.sourceLine) + '）' : '';
                lines.push('- ' + checkbox + '[' + issue.code + '] ' + noteLink(issue.previewPath || issue.path || '', issue.line) +
                    ' · ' + display(issue.message) + source + marker);
                if (issue.code === 'PREFERRED_CHANGE_REVIEW' || issue.code === 'METRIC_EDIT_REVIEW') {
                    for (const change of issue.changes)
                        lines.push('  - ' + display(change.stage) + ' · 舊 ' + display(change.before) + ' → 新 ' + display(change.after));
                }
                for (const change of issue.comparison || [])
                    lines.push('  - ' + display(change.field) + ' · 正式 ' + display(change.before) + ' → 來源 ' + display(change.after));
                if (issue.code === 'AMBIGUOUS_MATERIAL')
                    lines.push(...issue.matches.map(file => '  - 候選 BIO · ' + noteLink(file)));
                if (issue.code === 'EQUIPMENT_DEPENDENCY_CYCLE' || issue.code === 'STAGE_DEPENDENCY_CYCLE')
                    lines.push(...[...new Set(issue.cycle)].map(file => '  - 循環涉及 BIO · ' + noteLink(file)));
            }
        }
        if (result.heldItems?.length) lines.push('', '## 本批保留未更新（HOLD）', '',
            '以下物品沒有放進本批 Preview，正式 BIO 與審核決策均未變更。', '',
            ...result.heldItems.map(row => '- [' + display(row.status) + '] ' + display(row.itemId) + ' · ' + display(row.message)));
        const approved = new Map(result.approvedIssues.filter(issue => issue.code !== 'PREVIEW_CONTENT_MISSING')
            .map(issue => [issue.approvalKey,issue]));
        if (approved.size) {
            lines.push('', '## 已確認紀錄', '', '已退出待處理清單。請保留識別碼，修改後重掃會重新核對。', '');
            for (const [key,issue] of approved) {
                const raw = issue.code === 'RAW_ID_REVIEW';
                const label = raw ? '保留原始 ID `' + display(issue.message) + '`' : display(issue.message);
                lines.push('- [x] [' + issue.code + '] ' + noteLink(issue.previewPath || issue.path || '') +
                    ' · ' + label + ' <!-- obsf:accept-' + (raw ? 'raw-id' : 'preview') + ' ' + key + ' -->');
                for (const change of issue.changes || [])
                    lines.push('  - ' + display(change.stage) + ' · 舊 ' + display(change.before) + ' → 新 ' + display(change.after));
                for (const change of issue.comparison || [])
                    lines.push('  - ' + display(change.field) + ' · 正式 ' + display(change.before) + ' → 來源 ' + display(change.after));
            }
        }
        if (result.issueLimitReached) carryReviewProgress(lines,oldMaterialReport,decisions,materialRows);
        if (hiddenApprovals.size) {
            lines.push('', ...[...hiddenApprovals].map(key => '<!-- obsf:approved-missing-content ' + key + ' -->'));
        }
        const temporaryMaterial = materialReport + '.' + randomUUID() + '.tmp';
        try {
            fs.writeFileSync(temporaryMaterial, lines.join('\n') + '\n', { flag: 'wx' });
            verifyInputs();
            fs.renameSync(temporaryMaterial, materialReport);
        } finally { if (fs.existsSync(temporaryMaterial)) fs.unlinkSync(temporaryMaterial); }
        result.materialReport = slash(path.relative(root, materialReport));
    }
    result.basePreviews = basePreviews;
    const temporary = report + '.' + randomUUID() + '.tmp';
    try {
        fs.writeFileSync(temporary, JSON.stringify(result, null, 2), { flag: 'wx' });
        fs.renameSync(temporary, report);
    } finally {
        if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
    }
    return { ...result, report: slash(path.relative(root, report)),
        ...(completedPreviews.length ? {completedPreviews:completedPreviews.map(file=>({
            file, sha256:inputs.get(insidePreview(root,file))
        }))} : {}) };
}

function assertReview(plan) {
    const report = plan.manifestPath + '.review.json';
    if (!fs.existsSync(report)) throw new Error('請先執行 scan-publication');
    const approved = JSON.parse(fs.readFileSync(report, 'utf8'));
    if (approved.status !== 'READY' || approved.issueLimitReached)
        throw new Error('審核有阻斷問題或掃描尚未完成，請重新執行 scan-publication');
    const fresh = reviewSnapshot(plan);
    if (fresh.status !== 'READY' || approved.fingerprint !== fresh.fingerprint)
        throw new Error('審核有阻斷問題或內容已變更，請重新執行 scan-publication');
}

function git(root, args, input, env = {}) {
    const run = spawnSync('git', args, { cwd: root, env: { ...process.env, ...env }, input, windowsHide: true, maxBuffer: 32 * 1024 * 1024 });
    if (run.error || run.status !== 0) throw new Error('Git 還原點失敗：' + (run.error?.message || run.stderr?.toString()));
    return run.stdout;
}

function checkpointPublication(root, entries) {
    const gitRoot = git(root, ['rev-parse', '--show-toplevel']).toString().trim();
    if (fs.realpathSync.native(gitRoot) !== fs.realpathSync.native(root)) throw new Error('Vault 必須是 Git 根目錄');
    const branch = git(root, ['branch', '--show-current']).toString().trim();
    if (!branch || ['main', 'master'].includes(branch)) throw new Error('禁止在 main/master 或 detached HEAD 發布');
    const head = git(root, ['rev-parse', 'HEAD']).toString().trim();
    const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'obsf-bio-publish-'));
    const index = path.join(temporary, 'index'), env = { GIT_INDEX_FILE: index };
    const ref = 'refs/obsf/bio-checkpoints/' + new Date().toISOString().replace(/[:.]/g, '-') + '-' + randomUUID();
    try {
        git(root, ['read-tree', head], null, env);
        for (const entry of entries) {
            if (entry.sourcePath) {
                const current = fs.readFileSync(entry.path);
                if (hash(current) !== entry.sourceSHA256) throw new Error('建立還原點時原檔已變更：' + entry.targetPath);
                const blob = git(root, ['hash-object', '-w', '--stdin'], current).toString().trim();
                git(root, ['update-index', '--add', '--cacheinfo', '100644', blob, entry.targetPath], null, env);
            } else git(root, ['update-index', '--force-remove', '--', entry.targetPath], null, env);
        }
        const tree = git(root, ['write-tree'], null, env).toString().trim();
        const commit = git(root, ['-c', 'commit.gpgsign=false', 'commit-tree', tree, '-p', head, '-m', 'BIO batch pre-publication checkpoint']).toString().trim();
        git(root, ['update-ref', ref, commit, '0'.repeat(head.length)]);
        for (const entry of entries.filter(value => value.sourcePath)) if (hash(git(root, ['show', ref + ':' + entry.targetPath])) !== entry.sourceSHA256) throw new Error('還原點內容驗證失敗');
        return { ref, commit, branch };
    } finally {
        for (const name of ['index', 'index.lock']) if (fs.existsSync(path.join(temporary, name))) fs.unlinkSync(path.join(temporary, name));
        fs.rmdirSync(temporary);
    }
}

function publishBIOBatch(root, manifestRelative, options = {}) {
    if (options.write && !options.central) {
        const report = insidePreview(root, manifestRelative) + '.review.json';
        if (!fs.existsSync(report)) preparePublication(root, manifestRelative, options);
        options = { ...options, central: true };
    }
    const plan = preparePublication(root, manifestRelative, options), changed = plan.entries.filter(entry => entry.changed);
    if (options.central) assertReview(plan);
    if (!options.write) return { dryRun: true, changed: changed.length, unchanged: plan.entries.length - changed.length, skipped: plan.skipped.map(value => value.identity) };
    const lockPath = plan.manifestPath + '.publishing.lock';
    const lock = fs.openSync(lockPath, 'wx');
    let receiptPath, receipt;
    try {
        const publishedAt = new Date();
        const timestamp = new Date(publishedAt.getTime() - publishedAt.getTimezoneOffset() * 60000)
            .toISOString().slice(0, 19).replace('T', ' ');
        const writes = changed.map(entry => {
            const text = stampPublicationTimestamps(entry.text, timestamp);
            return { entry, text, sha256: hash(text) };
        });
        const point = checkpointPublication(plan.root, changed);
        const receiptDirectory = path.join(plan.root, '開發資料/review', 'bio-publications');
        fs.mkdirSync(receiptDirectory, { recursive: true });
        receiptPath = path.join(receiptDirectory, publishedAt.toISOString().replace(/[:.]/g, '-') + '-' + randomUUID() + '.json');
        receipt = { ...point, manifestPath: manifestRelative, manifestSHA256: plan.manifestSHA256, status: 'WRITING',
            skipped: plan.skipped.map(value => value.identity), files: writes.map(({ entry, sha256 }) => ({ path: entry.targetPath, created: !entry.sourcePath,
                sourceSHA256: entry.sourceSHA256 || null, reviewedCandidateSHA256: entry.candidateSHA256, candidateSHA256: sha256, written: false,
                draftPath: entry.draftPath, previewSHA256: entry.previewSHA256, sourceRecipeRefs: entry.sourceRecipeRefs,
                ...(entry.metricEdit ? {metricEdit:entry.metricEdit} : {}),
                ...(entry.byproductLinks ? { byproductLinks: [...entry.byproductLinks] } : {}),
                ...(entry.retiredRoutes.length ? { retiredRoutes: entry.retiredRoutes.map(row => ({ recipeId: row.recipeId, route: row.route,
                    preferred: row.preferred, preferredStages: row.preferredStages })) } : {}) })),
            unchanged: plan.entries.filter(entry => !entry.changed).map(entry => ({ path: entry.targetPath, draftPath: entry.draftPath,
                candidateSHA256: entry.candidateSHA256, previewSHA256: entry.previewSHA256 })) };
        fs.writeFileSync(receiptPath, JSON.stringify(receipt, null, 2), { flag: 'wx' });
        
        const fresh = preparePublication(root, manifestRelative, options);
        if (options.central) assertReview(fresh);
        if (fresh.manifestSHA256 !== plan.manifestSHA256 || fresh.entries.length !== plan.entries.length || fresh.entries.some((entry, index) =>
            entry.sourceSHA256 !== plan.entries[index]?.sourceSHA256 || entry.previewSHA256 !== plan.entries[index]?.previewSHA256 ||
            entry.candidateSHA256 !== plan.entries[index]?.candidateSHA256)) throw new Error('建立還原點期間正式 BIO 或預覽已變更');
        for (let index = 0; index < writes.length; index++) {
            const { entry, text, sha256 } = writes[index];
            inside(plan.root, entry.targetPath, entry.draftSource ? undefined : 'MC-物品資料庫');
            if (entry.sourcePath && hash(fs.readFileSync(entry.path)) !== entry.sourceSHA256) throw new Error('原 BIO 已變更：' + entry.targetPath);
            if (!entry.sourcePath && fs.existsSync(entry.path)) throw new Error('新 BIO 已被建立：' + entry.targetPath);
            fs.mkdirSync(path.dirname(entry.path), { recursive: true });
            const temporaryPath = path.join(path.dirname(entry.path), '.bio-publish-' + randomUUID() + '.tmp');
            try {
                const descriptor = fs.openSync(temporaryPath, 'wx');
                try { fs.writeFileSync(descriptor, text); fs.fsyncSync(descriptor); }
                finally { fs.closeSync(descriptor); }
                if (entry.sourcePath) {
                    if (hash(fs.readFileSync(entry.path)) !== entry.sourceSHA256) throw new Error('替換前原 BIO 已變更：' + entry.targetPath);
                    fs.renameSync(temporaryPath, entry.path);
                } else fs.linkSync(temporaryPath, entry.path); 
            } finally { if (fs.existsSync(temporaryPath)) fs.unlinkSync(temporaryPath); }
            if (hash(fs.readFileSync(entry.path)) !== sha256) throw new Error('寫回驗證失敗：' + entry.targetPath);
            receipt.files[index].written = true;
            fs.writeFileSync(receiptPath, JSON.stringify(receipt, null, 2));
        }
        receipt.status = 'COMPLETE'; fs.writeFileSync(receiptPath, JSON.stringify(receipt, null, 2));
        return { dryRun: false, changed: changed.length, skipped: receipt.skipped, checkpoint: point.ref, receipt: slash(path.relative(plan.root, receiptPath)) };
    } catch (error) {
        if (receipt) {
            receipt.status = 'FAILED'; receipt.error = error.message;
            try { fs.writeFileSync(receiptPath, JSON.stringify(receipt, null, 2)); }
            catch (receiptError) { error.message += '；紀錄寫入失敗：' + receiptError.message; }
            error.message += '；還原點：' + receipt.ref + '；發布紀錄：' + receiptPath;
        }
        throw error;
    } finally { fs.closeSync(lock); fs.unlinkSync(lockPath); }
}

module.exports = { metricValues, metricSnapshot, publicationManifest, bindVanillaRecipes, preparePublication, publishBIOBatch, scanPublication, selectPublicationManifest, standaloneManifest, isStandaloneManifest, formalizePreview, inputFingerprint, identity, retainsContent, previewSemanticHash, allowPreferredEdits, allowLevelEdits, parseBIOLevel, publicationPath: inside, insidePreview };
