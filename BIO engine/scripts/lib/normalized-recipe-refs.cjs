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

function stripRecipeSource(text) {
    return text.replace(/^[ \t]*<!-- obsf:source(?:-(?:recipe|machine))? [^\r\n]* -->[ \t]*(?:\r?\n|$)/gm, '');
}

function publishedRecipeRefs(root) {
    const refs = new Map();
    const directory = path.join(root, '開發資料/review/bio-publications');
    if (!fs.existsSync(directory)) return refs;
    for (const name of fs.readdirSync(directory).filter(name => name.endsWith('.json')).sort()) {
        const receipt = JSON.parse(fs.readFileSync(path.join(directory, name), 'utf8'));
        if (receipt.status !== 'COMPLETE') continue;
        for (const file of receipt.files || []) {
            if (file.sourceRecipeRefs) refs.set(file.path, file.sourceRecipeRefs);
        }
    }
    return refs;
}

module.exports = { recipeRefs, stripRecipeSource, publishedRecipeRefs };
