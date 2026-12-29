const fs = require('node:fs');
const path = require('node:path');
const reader = require('../../BIO 相關模組/搜尋介面模塊/bio_reader_v4');

function recipeRefs(recipes) {
    const counts = new Map(), refs = [];
    for (const route of recipes) {
        if (route.external || route.tagRepresentative) continue;
        const key = reader.sourceRouteKey(route);
        const index = counts.get(key) || 0;
        counts.set(key, index + 1);
        const idRef = route.sourceRecipeIds?.length > 1 ? route.sourceRecipeIds : route.sourceRecipeId;
        if (idRef) refs.push([key, index, idRef, route.sourceMachineId || null]);
    }
    return refs.length ? refs : undefined;
}

function routeSource(formalRoutes, previewRoutes, route) {
    const key = reader.sourceRouteKey(route);
    const same = routes => routes.filter(value => !value.external && !value.tagRepresentative && reader.sourceRouteKey(value) === key);
    return { key, index: same(formalRoutes).indexOf(route), total: same(previewRoutes).length };
}

function removedRoutes(rows, routes) {
    const present = new Map(), groups = new Map();
    for (const route of routes) {
        if (route.external || route.tagRepresentative) continue;
        const key = reader.sourceRouteKey(route);
        present.set(key, (present.get(key) || 0) + 1);
    }
    for (const row of rows) {
        if (!['EXISTING_ROUTE_NOT_IN_SOURCE', 'EXISTING_ROUTE_CHANGED'].includes(row.status) || !row.source) continue;
        if (!groups.has(row.source.key)) groups.set(row.source.key, []);
        groups.get(row.source.key).push(row);
    }
    return [...groups].flatMap(([key, group]) => [...group].sort((a, b) => b.source.index - a.source.index)
        .slice(0, Math.max(0, group[0].source.total - (present.get(key) || 0))));
}

function withoutRemovedRefs(refs, removed) {
    let kept = refs;
    for (const { source: { key, index } } of removed) {
        kept = kept.filter(ref => ref[0] !== key || ref[1] !== index)
            .map(ref => ref[0] === key && ref[1] > index ? [key, ref[1] - 1, ...ref.slice(2)] : ref);
    }
    return kept.length ? kept : undefined;
}

function stripRecipeSource(text) {
    return text.replace(/^[ \t]*<!-- obsf:source(?:-(?:recipe|machine))? [^\r\n]* -->[ \t]*(?:\r?\n|$)/gm, '');
}

function publishedRecipeRefs(root, byproductLinks) {
    const refs = new Map();
    const directory = path.join(root, '開發資料/review/bio-publications');
    if (!fs.existsSync(directory)) return refs;
    for (const name of fs.readdirSync(directory).filter(name => name.endsWith('.json')).sort()) {
        const receipt = JSON.parse(fs.readFileSync(path.join(directory, name), 'utf8'));
        if (receipt.status !== 'COMPLETE') continue;
        for (const file of receipt.files || []) {
            if (file.byproductLinks) byproductLinks?.set(file.path, new Map(file.byproductLinks));
            else byproductLinks?.delete(file.path);
            if (file.sourceRecipeRefs) refs.set(file.path, file.sourceRecipeRefs);
            else if (file.retiredRoutes?.length) refs.delete(file.path);
        }
    }
    return refs;
}

module.exports = { routeSource, removedRoutes, withoutRemovedRefs, recipeRefs, stripRecipeSource, publishedRecipeRefs };
