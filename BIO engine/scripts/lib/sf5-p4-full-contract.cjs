const profile = require('./sf5-parser-diff-profile.cjs');

const statuses = ['OK', 'OK_BRANCH', 'REVIEW', 'UNSUPPORTED', 'SPECIAL', 'ERROR'];
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const nonnegative = value => Number.isSafeInteger(value) && value >= 0;
const requireFull = (valid, label) => {
    if (!valid) throw new Error('Invalid P4 Full: ' + label);
};

function validateP4Full(full) {
    requireFull(record(full) && full.schema === 'OB-SF Normalized Recipe V1' && full.schemaVersion === 1 &&
        full.provider_id === 'slimefun5' && record(full.source) && typeof full.source.commit === 'string' &&
        full.source.commit.length > 0 && Array.isArray(full.itemDefinitions) &&
        full.itemDefinitions.every(item => record(item) && typeof item.id === 'string' && item.id.length > 0) &&
        Array.isArray(full.items) && full.items.every(item => record(item) && Array.isArray(item.recipes)) &&
        Array.isArray(full.diagnostics) && record(full.stats), 'required structure');

    const recipes = full.items.flatMap(item => item.recipes);
    requireFull(recipes.every(route => record(route) && typeof route.recipeKind === 'string' &&
        route.recipeKind.length > 0 && statuses.includes(route.status)) &&
        full.diagnostics.every(issue => record(issue) && statuses.includes(issue.status)), 'recipe or diagnostic status');

    const { stats } = full;
    const countStatus = status => recipes.filter(route => route.status === status).length +
        full.diagnostics.filter(issue => issue.status === status).length;
    const counts = {
        items: full.items.length,
        recipes: recipes.length,
        machineRecipes: recipes.filter(route => route.recipeKind.startsWith('machine-')).length,
        REVIEW: countStatus('REVIEW'),
        multipleRecipes: full.items.filter(item => item.recipes.length > 1).length,
        missingNames: full.items.filter(item => !item.name && !item.localizedName).length
    };
    if (Object.hasOwn(stats, 'localizedItems') || Object.hasOwn(stats, 'missingLocalizedNames') ||
        full.localizationSource !== undefined || full.materialSource !== undefined) {
        counts.localizedItems = full.items.filter(item => item.localizedName).length;
        counts.missingLocalizedNames = full.items.length - counts.localizedItems;
    }
    for (const status of statuses) {
        if (status !== 'REVIEW' && Object.hasOwn(stats, status)) counts[status] = countStatus(status);
    }
    if (Object.hasOwn(stats, 'unresolved')) counts.unresolved = full.diagnostics.length;
    for (const [name, expected] of Object.entries(counts)) {
        requireFull(Object.hasOwn(stats, name) && nonnegative(stats[name]), 'stats.' + name + ' must be a nonnegative safe integer');
        requireFull(stats[name] === expected, 'stats.' + name + ' does not match the Full records');
    }
    profile.validate(full);
}

module.exports = { validateP4Full };
