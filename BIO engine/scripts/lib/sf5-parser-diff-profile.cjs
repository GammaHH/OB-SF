function validate(data) {
    if (!data || !Array.isArray(data.items)) throw new Error('Expected normalized parser items');
    let count = 0;
    for (const item of data.items) {
        if (typeof item?.id !== 'string' || !item.id.trim() || !Array.isArray(item.recipes)) {
            throw new Error('Invalid normalized parser item');
        }
        for (const recipe of item.recipes) {
            if (typeof recipe?.recipeId !== 'string' || !recipe.recipeId.trim() ||
                !Array.isArray(recipe.ingredients) || (recipe.slots !== undefined && !Array.isArray(recipe.slots))) {
                throw new Error('Invalid normalized parser recipe for ' + item.id);
            }
            count++;
        }
    }
    if (data.stats?.recipes !== undefined && data.stats.recipes !== count) throw new Error('Recipe count does not match stats');
}

const metadata = [
    '/recipe/source', '/recipe/additionalSources', '/recipe/provenance', '/recipe/warnings',
    '/recipe/resolvedFrom', '/recipe/machineName', '/recipe/ingredients/*/name', '/recipe/slots/*/name'
];
const evidenceMetadata = [
    'dispatch', 'entry', 'guards', 'initializer', 'invariantSource', 'list', 'machine',
    'originList', 'originPairing', 'originRecipeId', 'outputSource', 'pairingSource', 'recipeKeys', 'registerSource', 'registryPointer', 'runtimeRegistration', 'trail'
];

module.exports = {
    validate,
    records: data => data.items.flatMap(item => item.recipes.map(recipe => ({ itemId: item.id, recipe }))),
    identity: record => record.recipe.recipeId,
    policy: {
        metadata: [...metadata, ...evidenceMetadata.map(key => '/recipe/machineEvidence/' + key)],
        unordered: ['/recipe/ingredients', '/recipe/additionalSources', '/recipe/warnings', '/recipe/machineEvidence/recipeKeys']
    }
};
