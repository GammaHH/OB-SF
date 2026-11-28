const fs = require('node:fs');
const path = require('node:path');
const names = Object.freeze({
    baseReview: 'BIO-相關介面/BIO Base Material Review.md', recipeReview: 'BIO-相關介面/BIO Recipe Review.md',
    queue: 'BIO-相關介面/BIO Review Queue.md', decisions: 'BIO-相關介面/BIO Review Decisions.json',
    decisionSummary: 'BIO-相關介面/BIO Review Decisions.md', collections: 'BIO-相關介面/BIO Collection Mapping Draft.md'
});
const legacy = Object.freeze({
    baseReview: 'Minecraft Base Material Review.md', recipeReview: 'Minecraft Recipe Review.md',
    queue: 'Minecraft Review Queue.md', decisions: 'Minecraft Review Decisions.json',
    decisionSummary: 'Minecraft Review Decisions.md', collections: 'Minecraft Tag BIO Mapping Draft.md'
});
function workspaceName(root, key) {
    if (!names[key]) throw new Error('未知 BIO workspace key：' + key);
    if (fs.existsSync(path.join(root, path.posix.dirname(names[key])))) return names[key];
    const previous = path.posix.basename(names[key]);
    if (fs.existsSync(path.join(root, path.posix.basename(names.decisions))) || fs.existsSync(path.join(root, previous)))
        return previous;
    return fs.existsSync(path.join(root, legacy[key])) ? legacy[key] : names[key];
}
function resolveLegacyDefault(root, value) {
    const key = Object.keys(names).find(key => legacy[key] === value || path.posix.basename(names[key]) === value);
    return key ? workspaceName(root, key) : value;
}
function collectionTexts(root) {
    const relative = workspaceName(root, 'collections');
    const unified = path.join(root, relative);
    if (relative !== legacy.collections && fs.existsSync(unified)) {
        const text = fs.readFileSync(unified, 'utf8');
        return { tags: text, groups: text, files: [relative] };
    }
    const read = name => fs.existsSync(path.join(root, name)) ? fs.readFileSync(path.join(root, name), 'utf8') : '';
    return { tags: read(legacy.collections), groups: read('Minecraft BIO Group Mapping Draft.md'),
        files: [legacy.collections, 'Minecraft BIO Group Mapping Draft.md'] };
}
module.exports = { names, legacy, workspaceName, resolveLegacyDefault, collectionTexts };
