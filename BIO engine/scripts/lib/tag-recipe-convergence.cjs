const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

function makeTagSnapshotLookup(root, minecraftVersion) {
    const cache = new Map();
    return tag => {
        const file = /^tags\/(block|item)\/([a-z0-9_]+)\.json$/.exec(tag?.file || '');
        if (!file || !/^[a-f0-9]{64}$/.test(tag.sha256 || '') || !minecraftVersion ||
            tag.minecraftVersion !== minecraftVersion || !/^Tag\.[A-Z0-9_]+$/.test(tag.tag || '')) return null;
        const expected = (file[1] === 'item' ? 'ITEMS_' : '') + file[2].toUpperCase();
        if (tag.tag !== 'Tag.' + expected) return null;
        const key = JSON.stringify([tag.file, tag.sha256]);
        if (!cache.has(key)) {
            let values;
            try {
                const filename = path.join(root, '參考資料/Minecraft', tag.file);
                if (fs.realpathSync(filename) === path.join(fs.realpathSync(root), '參考資料/Minecraft', tag.file)) {
                    const bytes = fs.readFileSync(filename);
                    if (createHash('sha256').update(bytes).digest('hex') === tag.sha256)
                        values = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, '')).values;
                }
            } catch {   }
            cache.set(key, Array.isArray(values) && values.every(id =>
                typeof id === 'string' && /^minecraft:[a-z0-9_]+$/.test(id)) ? [...new Set(values)] : null);
        }
        const members = cache.get(key);
        return members?.length > 1 && members.length === tag.count ? { id: 'minecraft:' + file[2], members } : null;
    };
}

function tagGroupKey(recipe) {
    const evidence = recipe.machineEvidence;
    const tag = evidence?.tag, source = evidence?.registerSource;
    if (!recipe.machineId || !tag?.tag || !source?.file || !Number.isSafeInteger(source.line) || source.line < 1 ||
        !Number.isSafeInteger(evidence.seconds) || evidence.seconds < 1 ||
        recipe.ingredients.some(value => value.kind !== 'item')) return null;
    return JSON.stringify([recipe.machineId, recipe.sourceType, recipe.section || '常規', recipe.recipeKind, recipe.layout, recipe.output,
        source.file, source.line, source.column, tag.tag, tag.minecraftVersion, tag.file, tag.sha256, tag.count,
        evidence.seconds, evidence.guards || [], recipe.chance,
        recipe.byproducts?.map(value => JSON.stringify([value.id, value.qty])).sort()]);
}

function verifyTagGroup(group, snapshotFor) {
    const first = group[0];
    const key = first && tagGroupKey(first);
    if (!key || group.some(recipe => tagGroupKey(recipe) !== key ||
        recipe.ingredients.length !== first.ingredients.length)) return null;
    const snapshot = snapshotFor(first.machineEvidence.tag);
    if (!snapshot || group.length !== snapshot.members.length) return null;
    const varying = first.ingredients.map((ingredient, i) => group.some(recipe =>
        recipe.ingredients[i].id !== ingredient.id || recipe.ingredients[i].qty !== ingredient.qty) ? i : -1)
        .filter(i => i >= 0);
    if (varying.length !== 1) return null;
    const index = varying[0], qty = first.ingredients[index].qty;
    const byMember = new Map();
    for (const recipe of group) {
        const member = recipe.ingredients[index];
        if (member.qty !== qty || byMember.has(member.id) || !snapshot.members.includes(member.id)) return null;
        byMember.set(member.id, recipe);
    }
    return { ...snapshot, index, qty, byMember };
}

module.exports = { makeTagSnapshotLookup, tagGroupKey, verifyTagGroup };
