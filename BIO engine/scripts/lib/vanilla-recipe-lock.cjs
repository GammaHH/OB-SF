const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const reader = require('../../BIO 相關模組/搜尋介面模塊/bio_reader_v4.js');
const { parseFrontmatter } = require('../../BIO 相關模組/MC解析器模塊/bio/bio_scanner');
const { collectionTexts } = require('./bio-workspace.cjs');

const { publicationOutputVariant } = require('../../BIO 相關模組/MC解析器模塊/bio/bio_update');
const LOCK_VERSION = 2;

const clean = name => String(name || '').replace(/\\/g, '/').replace(/\.md$/i, '');

function vanillaSourceFingerprint(root) {
    const names = [...collectionTexts(root).files];
    const visit = directory => {
        for (const entry of fs.existsSync(directory) ? fs.readdirSync(directory, { withFileTypes: true }) : []) {
            const full = path.join(directory, entry.name);
            if (entry.isSymbolicLink()) throw new Error('來源不支援符號連結：' + full);
            if (entry.isDirectory()) visit(full);
            else if (entry.isFile() && /\.json$/i.test(entry.name)) names.push(path.relative(root, full).replace(/\\/g, '/'));
        }
    };
    visit(path.join(root, '參考資料', 'Minecraft'));
    const digest = file => fs.existsSync(file) ? createHash('sha256').update(fs.readFileSync(file)).digest('hex') : null;
    return createHash('sha256').update(JSON.stringify(names.sort().map(name => [name, digest(path.join(root, name))]))).digest('hex');
}

function canonicalRoutes(text, resolveId, unresolved) {
    const id = name => {
        const known = clean(name);
        const value = resolveId(known);
        if (!value) unresolved?.add(known);
        if (value) return value;
        if (/^[A-Z0-9_]+$/.test(known)) return 'minecraft:' + known.toLowerCase();
        if (/^minecraft:[a-z0-9_./-]+$/.test(known)) return known;
        return 'name:' + known;
    };
    return reader.parseBIO(text, { ...parseFrontmatter(text), base_material: false }).recipes
        .filter(route => !route.external && !route.tagRepresentative).map(route => {
            const fixed = new Map(), independent = [];
            for (const slot of route.ingredients) {
                const explicit = Boolean(slot.choices?.length);
                if (explicit || slot.excludeSelf) {
                    const options = explicit ? slot.choices.map(choice =>
                        JSON.stringify([id(choice.name), choice.type, choice.qty ?? 1])).sort() : [];
                    independent.push(JSON.stringify([Boolean(slot.excludeSelf), slot.qty, options]));
                } else {
                    const key = JSON.stringify([id(slot.name), slot.type]);
                    fixed.set(key, (fixed.get(key) || 0) + slot.qty);
                }
            }
            return JSON.stringify({
                provider: route.provider, section: route.section,
                source: [route.sourceRecipeIds ?? route.sourceRecipeId, route.sourceMachineId],
                machine: reader.isManualMachine(route.machine) ? 'manual:' + route.machine : id(route.machine),
                output: route.output, variant: publicationOutputVariant(route), ...reader.routeOutputSemantics(route, id),
                fixed: [...fixed].sort(([a], [b]) => a < b ? -1 : 1), independent: independent.sort()
            });
        }).sort();
}

function lockVanillaRecipes(text, resolveId, source) {
    const unresolved = new Set(), routes = canonicalRoutes(text, resolveId, unresolved);
    return { schemaVersion: LOCK_VERSION, source, unresolved: [...unresolved].sort(), routes };
}

function vanillaLockIssue(entry, text, resolveId, source) {
    const lock = entry.recipeLock;
    if (lock?.schemaVersion !== LOCK_VERSION || !Array.isArray(lock.routes) || !Array.isArray(lock.unresolved))
        return { code: 'REVIEW_BINDING_MISSING', message: '此 Vanilla Preview 沒有配方綁定，無法確認連結與數量。請重新產生 Preview：' + entry.identity };
    if (lock.source !== source)
        return { code: 'VANILLA_SOURCE_CHANGED', message: '產生此 Preview 後，原版配方來源或集合已變更。請重新產生 Preview：' + entry.identity };
    const extra = canonicalRoutes(text, resolveId), missing = [];
    for (const route of lock.routes) {
        const at = extra.indexOf(route);
        if (at < 0) missing.push(route); else extra.splice(at, 1);
    }
    if (!extra.length && !missing.length) return null;
    const comparison = [{ field: '配方身分與數量', before: missing, after: extra }];
    return entry.sourcePath && extra.length + missing.length === 1
        ? { code: 'VANILLA_ROUTE_REVIEW', message: (missing.length ? 'Preview 移除了產生時的路線' : 'Preview 有手動新增的路線') + '，請確認：' + entry.identity, comparison }
        : { code: 'VANILLA_RECIPE_MISMATCH', message: '配方的來源、區段、設備、材料組合、數量或產物與產生時的來源不符：' + entry.identity, comparison };
}

module.exports = { LOCK_VERSION, vanillaSourceFingerprint, lockVanillaRecipes, vanillaLockIssue };
