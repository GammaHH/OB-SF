const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const { compare } = require('./structured-data-diff.cjs');
const profile = require('./sf5-parser-diff-profile.cjs');
const { validateP4Full } = require('./sf5-p4-full-contract.cjs');

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const encode = value => Buffer.from(JSON.stringify(value, null, 2) + '\n');
const sha = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const text = value => typeof value === 'string' && value.trim().length > 0;
const requireLineage = (valid, label) => {
    if (!valid) throw new Error('Invalid P4 baseline lineage: ' + label);
};
const lockedInputs = [
    'schema', 'schemaVersion', 'adapter', 'provider_id', 'source', 'minecraftVersion',
    'astSHA256', 'localizationSource', 'materialSource', 'tagSources',
    'sf5ResourceTags', 'sf5ResourceTagsSHA256', 'recipeTypes', 'itemDefinitions'
];

function approvedChain(candidate, root, catalogue) {
    requireLineage(sha(candidate) && sha(root) && catalogue?.schemaVersion === 1 &&
        Array.isArray(catalogue.approvals), 'invalid catalogue');
    const approvals = new Map();
    for (const entry of catalogue.approvals) {
        requireLineage(sha(entry?.sha256) && entry.sha256 !== root && !approvals.has(entry.sha256) &&
            sha(entry.parentSha256) && sha(entry.structuredDiffSha256) &&
            text(entry.approvedBy) && text(entry.approvalReference) && text(entry.reason), 'invalid or duplicate approval');
        approvals.set(entry.sha256, entry);
    }
    const visited = new Set();
    const chain = [];
    for (let current = candidate; current !== root;) {
        requireLineage(!visited.has(current), 'cycle');
        const entry = approvals.get(current);
        requireLineage(entry, 'baseline is not approved or does not descend from the approved root');
        visited.add(current);
        chain.push(entry);
        current = entry.parentSha256;
    }
    return chain;
}

function contentFile(directory, kind, id) {
    const parent = path.join(directory, kind);
    requireLineage(fs.lstatSync(parent, { throwIfNoEntry: false })?.isDirectory(), 'missing or unsafe ' + kind + ' directory');
    const file = path.join(parent, id + '.json');
    requireLineage(fs.lstatSync(file, { throwIfNoEntry: false })?.isFile(), 'missing or unsafe ' + kind + ' file');
    const bytes = fs.readFileSync(file);
    requireLineage(digest(bytes) === id, kind + ' SHA-256');
    return bytes;
}

function verifyAdditionsOnly(beforeBytes, afterBytes, diffBytes, rows) {
    const calculated = compare(beforeBytes, afterBytes, profile);
    requireLineage(isDeepStrictEqual(JSON.parse(diffBytes), calculated), 'Structured Diff does not match the snapshots');
    requireLineage(calculated.violations.length === 0 && calculated.summary.removed === 0 && calculated.summary.modified === 0,
        'existing recipe changed, removed or duplicated');

    const before = JSON.parse(beforeBytes);
    const after = JSON.parse(afterBytes);
    requireLineage(lockedInputs.every(key => isDeepStrictEqual(before[key], after[key])), 'locked Full inputs changed');
    if (before.astSHA256 !== undefined) {
        const machineCalls = ({ stats }) => BigInt(stats.resolvedMachineCalls) + BigInt(stats.pendingMachineCalls);
        requireLineage(before.stats.parsedJavaFiles === after.stats.parsedJavaFiles &&
            before.stats.registrations === after.stats.registrations && before.stats.syntaxErrors === after.stats.syntaxErrors &&
            machineCalls(before) === machineCalls(after), 'locked AST statistics changed');
    }
    const items = new Map(after.items.map(item => [item.id, item]));
    requireLineage(items.size === after.items.length && new Set(before.items.map(item => item.id)).size === before.items.length,
        'duplicate item definitions');
    for (const prior of before.items) {
        const current = items.get(prior.id);
        requireLineage(current, 'existing item removed');
        const { recipes: oldRecipes, ...oldItem } = prior;
        const { recipes: newRecipes, ...newItem } = current;
        const oldIds = new Set(oldRecipes.map(recipe => recipe.recipeId));
        requireLineage(isDeepStrictEqual(oldItem, newItem) &&
            isDeepStrictEqual(oldRecipes, newRecipes.filter(recipe => oldIds.has(recipe.recipeId))), 'existing item, recipe bytes or order changed');
    }

    const protectedMachines = new Set(rows.map(row => row.machine));
    requireLineage(calculated.added.every(({ after: { itemId, recipe } }) =>
        !protectedMachines.has(recipe.machineId) && itemId !== 'slimefun:GOLD_4K'), 'P4 target route overlap');
    const protectedIds = new Set(rows.flatMap(row => [row.machine, ...row.inputs.map(stack => stack.id), ...row.outputs.map(stack => stack.id)]));
    const protectedDiagnostic = issue => protectedIds.has(issue.itemId ?? issue.identity?.id) ||
        (issue.source?.file?.endsWith('/SlimefunItemSetup.java') && issue.source.line === 809);
    requireLineage(isDeepStrictEqual(before.diagnostics.filter(protectedDiagnostic), after.diagnostics.filter(protectedDiagnostic)),
        'P4 source diagnostics changed');
}

function verifyLineage(currentBytes, chain, directory, rows) {
    let child = currentBytes;
    validateP4Full(JSON.parse(child));
    for (const entry of chain) {
        const parent = contentFile(directory, 'baselines', entry.parentSha256);
        validateP4Full(JSON.parse(parent));
        const diff = contentFile(directory, 'diffs', entry.structuredDiffSha256);
        verifyAdditionsOnly(parent, child, diff, rows);
        child = parent;
    }
}

module.exports = { approvedChain, verifyLineage, digest, encode };
