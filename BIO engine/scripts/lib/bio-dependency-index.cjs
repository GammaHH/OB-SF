const path = require('node:path');
const reader = require('../../BIO 相關模組/搜尋介面模塊/bio_reader_v4');
const { bioIdentity } = require('../../BIO 相關模組/MC解析器模塊/bio/bio_inventory');
const { rootForPreview } = require('./bio-preview-paths.cjs');

const bioTypes = /^(?:mc-(?:item|drop|geo|tag)|sf-(?:item|drop|geo))$/i;
const nameKey = value => String(value ?? '').trim().replace(/\\/g, '/').replace(/\.md$/i, '').normalize('NFC').toLowerCase();
const folderOf = file => file.slice(0, file.lastIndexOf('/') + 1);
const namespacedId = /^[a-z][a-z0-9_.-]*:[A-Za-z0-9_./-]+$/;

function batchOf(node) {
    const root = rootForPreview(node.path);
    if (!root) return null;
    const rest = node.path.slice(root.length + 1).split('/');
    if (rest[0] === 'batch' && rest.length > 2) return root + '/batch/' + rest[1];
    if (node.metadata?.preview_manifest) return String(node.metadata.preview_manifest);
    return rest.length > 1 ? root + '/' + rest[0] : root;
}

function createResolver(nodes) {
    const tiers = [new Map(), new Map(), new Map(), new Map()];
    function add(tier, name, node) {
        const key = nameKey(name);
        if (!key) return;
        if (!tiers[tier].has(key)) tiers[tier].set(key, new Set());
        tiers[tier].get(key).add(node);
    }
    for (const node of nodes) {
        const meta = node.metadata;
        add(0, node.path, node);
        add(1, path.posix.basename(node.path), node);
        for (const id of [meta.id, meta.minecraft_id, meta.derived_group, meta.minecraft_tag && '#' + meta.minecraft_tag]) add(2, id, node);
        const identity = bioIdentity(meta);
        if (identity.kind === 'item') add(2, identity.id, node);
        for (const alias of [].concat(meta.aliases || [])) add(3, alias, node);
    }
    function resolve(name, from) {
        const key = nameKey(name);
        for (let tier = 0; tier < tiers.length; tier++) {
            if (tier === 1 && key.includes('/')) continue;
            if (tier === 3 && key.includes('/') && !key.includes(':')) break;
            let matches = [...(tiers[tier].get(key) || [])].filter(node => node.scope === 'formal' ||
                (from.scope === 'preview' && batchOf(node) === batchOf(from)));
            if (!matches.length) continue;
            if (matches.length > 1 && from.scope === 'preview') {
                const local = matches.filter(node => folderOf(node.path) === folderOf(from.path));
                const batch = matches.filter(node => node.scope === 'preview');
                if (local.length) matches = local; else if (batch.length) matches = batch;
            }
            return matches.length === 1 ? { node: matches[0], matches: [matches[0].path] }
                : { node: null, matches: matches.map(value => value.path).sort() };
        }
        return { node: null, matches: [] };
    }
    function resolveCollection(groupId, owner) {
        const candidates = nodes.filter(node => node.metadata.tag_identity === 'obsf:derived_ingredient_group' &&
            node.metadata.derived_group === groupId && (owner.scope === 'preview' || node.scope === 'formal'));
        const local = candidates.filter(node => folderOf(node.path) === folderOf(owner.path));
        const pool = local.length ? local : candidates.filter(node => node.scope === 'formal');
        return pool.length === 1 ? pool[0] : null;
    }
    return { resolve, resolveCollection, aliases: tiers[3] };
}

async function buildDependencyIndex(documents) {
    const nodes = [], unreadable = [];
    for (const document of [...documents].sort((a, b) => a.path.localeCompare(b.path, 'en'))) {
        const scope = document.scope || 'formal';
        if (document.cacheReady === false) {
            unreadable.push({ path: document.path, scope, detail: document.readError || '' });
            continue;
        }
        const metadata = document.frontmatter || {};
        if (!bioTypes.test(metadata.type || '')) continue;
        const parsed = reader.parseBIO(document.text, { ...metadata, base_material: metadata.base_material === true || metadata.base_material === 'true' });
        nodes.push({ path: document.path, scope, metadata, text: document.text, parsed, collection: reader.isTagBIO(metadata) });
    }
    const { resolve, resolveCollection, aliases } = createResolver(nodes);
    const byPath = new Map(nodes.map(node => [node.path, node]));
    const page = node => node && { ...node.metadata, file: { path: node.path } };
    const entries = [], reverse = new Map(), unresolved = [];
    for (const node of nodes) {
        const owner = page(node);
        const parsed = node.parsed.recipes.some(route => route.ingredients.some(value => value.excludeSelf))
            ? await reader.resolveRecipeExclusions(node.parsed, {
                owner,
                resolvePage: name => page(resolve(name, node).node),
                resolveCollection: groupId => page(resolveCollection(groupId, node)),
                parsePage: value => byPath.get(value.file.path).parsed
            })
            : node.parsed;
        const selected = reader.preferredRecipe(parsed.recipes);
        const routes = parsed.recipes.map((recipe, index) => {
            function reference(item, role) {
                const found = resolve(item.name, node);
                let status = found.node ? 'RESOLVED' : found.matches.length ? 'AMBIGUOUS' : item.rawId || namespacedId.test(item.name) ? 'UNBUILT_ID' : 'MISSING';
                let target = found.node?.path ?? null;
                if (role === 'equipment' && found.node?.collection) { status = 'NOT_A_MACHINE'; target = null; }
                if (status !== 'RESOLVED') unresolved.push({ from: node.path, route: index, role, name: item.name, status });
                if (target) {
                    if (!reverse.has(target)) reverse.set(target, []);
                    reverse.get(target).push({ from: node.path, route: index, role });
                }
                return { name: item.name, qty: item.qty ?? 1, status, target,
                    ...(status === 'AMBIGUOUS' ? { matches: found.matches } : {}) };
            }
            const machine = !recipe.external && !recipe.tagRepresentative && !reader.isManualMachine(recipe.machine)
                ? reference({ name: recipe.machine }, 'equipment') : null;
            const chosen = reader.chooseRecipe(node.path, [recipe], new Map(), new Map());
            const choicesOf = (ingredient, position) => {
                const choices = (ingredient.choices?.length ? ingredient.choices : [ingredient]).map(choice =>
                    ({ ...reference(choice, 'material'), key: JSON.stringify([choice.name, choice.type, choice.qty]) }));
                const picked = chosen?.ingredients[position];
                const preferred = choices.findIndex(choice => picked?.selectionValue
                    ? choice.key === picked.selectionValue : choice.name === picked?.name);
                return choices.map((choice, order) => ({ ...choice, selected: order === Math.max(preferred, 0) }));
            };
            return {
                key: recipe.key, recipeId: recipe.sourceRecipeId ?? null,
                recipeIds: recipe.sourceRecipeIds || (recipe.sourceRecipeId ? [recipe.sourceRecipeId] : []), provider: recipe.provider, section: recipe.section,
                machineName: recipe.machine, machine, external: recipe.external, tagRepresentative: recipe.tagRepresentative,
                ...(reader.acquisitionFallback([recipe],owner.base_material===true || owner.base_material==='true')
                    ? { confirmedBase:true } : {}),
                pending: reader.isPendingAcquisition(recipe), preferred: recipe.preferred, preferredStages: recipe.preferredStages || [], selected: recipe === selected,
                output: recipe.output,
                label: reader.recipeLabel(recipe, { compact: true }),
                ingredients: recipe.external ? [] : recipe.ingredients.map((ingredient, position) => ({
                    qty: ingredient.qty,
                    choices: choicesOf(ingredient, position)
                })),
                byproducts: (recipe.byproducts || []).map(item => reference(item, 'byproduct'))
            };
        });
        const identity = bioIdentity(node.metadata);
        entries.push({ path: node.path, scope: node.scope, type: node.metadata.type, id: node.metadata.id ?? null,
            identity: identity.id && identity.kind + ':' + identity.id, providerId: node.metadata.provider_id ?? null,
            collection: node.collection, routes, diagnostics: parsed.diagnostics });
    }
    return {
        schemaVersion: 1,
        entries,
        unresolved,
        reverse: Object.fromEntries([...reverse].sort(([a], [b]) => a.localeCompare(b, 'en'))),
        sharedAliases: [...aliases].filter(([, matches]) => [...matches].filter(node => node.scope === 'formal').length > 1)
            .map(([alias, matches]) => ({ alias, paths: [...matches].filter(node => node.scope === 'formal').map(node => node.path) })),
        unreadable
    };
}

module.exports = { buildDependencyIndex, batchOf };
