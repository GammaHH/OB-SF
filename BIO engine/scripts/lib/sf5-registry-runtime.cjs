const RELEASE = 'f55657a8f6158957f301ff925c9f2481eef7d871712fbbbaa2687be29371b914';
const LOCALE_REPACK = '5dca3ca6f1bc4995ed1518a8caf22da73280e6dd8ff3b4ed0ff345d4b45ff261';
const PROBE_LOCALE_REPACK = 'ba24c1eb2a5b148c4387457fa4dcfc710e48b0a9281cf5868715a3fa8807c4fc';
const COMMIT = '3d284a62778991708f69274e4830c464e4aa8589';
const PHASE = 'after-startup-postsetup-recipe-refresh';
const key = /^[a-z0-9_.-]+:[a-z0-9_./-]+$/;
const nonempty = value => typeof value === 'string' && value.length > 0;
const itemId = value => nonempty(value) && value.trim().length > 0 && !/[\x00-\x1f\x7f]/.test(value);
const record = value => value && typeof value === 'object' && !Array.isArray(value);

function requireValue(condition, field) {
    if (!condition) throw new Error('Invalid SF5 runtime registry: ' + field);
}

function validateStack(stack) {
    if (stack === null) return;
    requireValue(record(stack) && nonempty(stack.material) && key.test(stack.material) &&
        Number.isSafeInteger(stack.amount) && stack.amount >= 0 &&
        typeof stack.plain === 'boolean' && (stack.slimefunId === null ||
            itemId(stack.slimefunId)) &&
        nonempty(stack.bytes) && Buffer.from(stack.bytes, 'base64').toString('base64') === stack.bytes, 'ItemStack');
}

function validateStacks(stacks) {
    requireValue(Array.isArray(stacks), 'ItemStack list');
    stacks.forEach(validateStack);
}

function validateProcessingRecipe(recipe) {
    requireValue(record(recipe), 'processingRecipes');
    validateStacks(recipe.inputs);
    validateStacks(recipe.outputs);
    requireValue(Number.isSafeInteger(recipe.ticks) && recipe.ticks >= 0, 'processing ticks');
}

function validateSnapshot(snapshot, { minecraftVersion, sourceCommit, jarSha256 }) {
    requireValue(record(snapshot) && snapshot.schemaVersion === 1, 'schemaVersion');
    requireValue(snapshot.phase === PHASE, 'phase');
    requireValue(snapshot.minecraftVersion === '26.1.2' && snapshot.minecraftVersion === minecraftVersion &&
        nonempty(snapshot.paperBuild), 'Minecraft or Paper build');
    requireValue(snapshot.sf5Version === '5.3.3' && snapshot.sf5Commit === COMMIT &&
        snapshot.sf5Commit === sourceCommit, 'SF5 version or commit');
    requireValue(snapshot.jarSha256 === jarSha256 &&
        ((jarSha256 === RELEASE && snapshot.descriptorVersion === '5.3.3') ||
            ([LOCALE_REPACK, PROBE_LOCALE_REPACK].includes(jarSha256) && snapshot.descriptorVersion === '5.0.0-UNOFFICIAL')), 'SF5 JAR provenance');
    requireValue(nonempty(snapshot.capturedAt) && Number.isFinite(Date.parse(snapshot.capturedAt)), 'capturedAt');
    requireValue(Array.isArray(snapshot.items) && snapshot.items.length, 'items');
    const ids = new Set();
    for (const item of snapshot.items) {
        requireValue(record(item) && itemId(item.id) && !ids.has(item.id) &&
            nonempty(item.className) && Array.isArray(item.issues) && record(item.settings), 'item row or duplicate ID');
        ids.add(item.id);
        for (const issue of item.issues) {
            requireValue(record(issue) && nonempty(issue.field) && nonempty(issue.reason), 'item issue');
        }
        if (Object.hasOwn(item, 'speed')) requireValue(Number.isSafeInteger(item.speed) && item.speed >= 0, 'speed');
        for (const [field, test] of [
            ['addon', nonempty], ['state', nonempty], ['enabled', value => typeof value === 'boolean'],
            ['item', record], ['recipeType', nonempty], ['ingredients', Array.isArray],
            ['recipeOutput', () => true]
        ]) {
            requireValue(Object.hasOwn(item, field) ? test(item[field]) : item.issues.some(issue => issue.field === field), field);
        }
        if (Object.hasOwn(item, 'item')) validateStack(item.item);
        if (Object.hasOwn(item, 'recipeOutput')) validateStack(item.recipeOutput);
        for (const field of ['ingredients', 'displayRecipes']) {
            if (Object.hasOwn(item, field)) validateStacks(item[field]);
        }
        for (const field of ['processingRecipes', 'multiblockRegistrations']) {
            if (!Object.hasOwn(item, field)) continue;
            requireValue(Array.isArray(item[field]), field);
            for (const recipe of item[field]) {
                if (field === 'processingRecipes') {
                    validateProcessingRecipe(recipe);
                    continue;
                }
                requireValue(record(recipe), field);
                validateStacks(recipe.inputs);
                validateStacks(recipe.outputs);
            }
        }
    }
    requireValue(snapshot.items.some(item => item.enabled === true), 'enabled items');
    return snapshot;
}

function verifyProcessingRows(evidenceRows, snapshot) {
    const machines = new Map(snapshot.items.map((item, index) => ['slimefun:' + item.id, { item, index }]));
    const equalStacks = (actual, expected) => actual.length === expected.length &&
        actual.every((stack, index) => plain(stack) && stack.material === expected[index].id &&
            stack.amount === expected[index].qty);
    return evidenceRows.flatMap(row => row.machines.map(machine => {
        const entry = machines.get(machine.id);
        const result = { machineId: machine.id, source: row.source, machineSource: machine.source,
            inputs: row.inputs, outputs: row.outputs, seconds: row.seconds, classification: 'Unresolved' };
        if (!entry || entry.item.addon !== 'Slimefun' || !entry.item.enabled ||
            entry.item.className.replaceAll('.', '/') + '.java' !== row.source.file ||
            !Number.isSafeInteger(entry.item.speed) || entry.item.speed < 1 ||
            !Number.isSafeInteger(row.seconds) || row.seconds <= 0 || !row.inputs.length || !row.outputs.length)
            return { ...result, reason: 'machine-or-source-unverified' };
        const matches = (entry.item.processingRecipes ?? []).flatMap((recipe, index) =>
            equalStacks(recipe.inputs, row.inputs) ? [{ recipe, index }] : []);
        if (matches.length !== 1) return { ...result, reason: matches.length ? 'ambiguous-match' : 'missing-input' };
        const [{ recipe, index }] = matches;
        const pointer = '/items/' + entry.index + '/processingRecipes/' + index;
        if (!equalStacks(recipe.outputs, row.outputs) || recipe.ticks !== Math.floor(row.seconds * 2 / entry.item.speed))
            return { ...result, pointer, reason: 'different-output-or-ticks' };
        return { ...result, classification: 'Runtime Verified', pointer, ticks: recipe.ticks };
    }));
}
function compareRegistry(registry, snapshot, evidence) {
    const evidenceId = index => '/items/' + index;
    const runtimeItems = new Map(snapshot.items.map((item, index) => ['slimefun:' + item.id, evidenceId(index)]));
    const baselineItems = new Set(registry.itemDefinitions.map(item => item.id));
    const baselineMachines = new Map();
    const recipeEvidence = [];
    const addedRecipes = [];
    for (const item of registry.items) {
        for (const recipe of item.recipes) {
            recipeEvidence.push({ recipeId: recipe.recipeId, classification:
                recipe.machineEvidence?.recipeKeys ? 'Runtime Verified' : 'Static Derived' });
            if (recipe.machineEvidence?.registryPointer) {
                addedRecipes.push({ recipeId: recipe.recipeId, pointer: recipe.machineEvidence.registryPointer });
            }
            if (!recipe.machineId || recipe.recipeKind !== 'machine-default' ||
                recipe.ingredients.length !== 1 || recipe.ingredients[0].kind !== 'item') continue;
            const ingredient = recipe.ingredients[0];
            const signature = JSON.stringify([ingredient.id, ingredient.qty]);
            const rows = baselineMachines.get(recipe.machineId) ?? new Map();
            const candidates = rows.get(signature) ?? [];
            candidates.push({ recipe, outputId: item.id });
            rows.set(signature, candidates);
            baselineMachines.set(recipe.machineId, rows);
        }
    }
    const processing = [];
    const differences = [];
    const evidenceByRecipe = new Map(recipeEvidence.map(row => [row.recipeId, row]));
    snapshot.items.forEach((item, index) => {
        const machineId = 'slimefun:' + item.id;
        const recipes = item.processingRecipes ?? [];
        const candidatesByInput = baselineMachines.get(machineId);
        const inputCounts = new Map();
        for (const recipe of recipes) {
            const signature = stackSignature(recipe.inputs);
            if (signature) inputCounts.set(signature, (inputCounts.get(signature) ?? 0) + 1);
        }
        recipes.forEach((recipe, row) => {
            const pointer = evidenceId(index) + '/processingRecipes/' + row;
            const signature = stackSignature(recipe.inputs);
            const candidates = candidatesByInput?.get(signature) ?? [];
            const [output] = recipe.outputs;
            const observed = { machineId, pointer, classification: 'Runtime Observed', ticks: recipe.ticks };
            if (item.addon === 'Slimefun' && item.enabled === true && signature && inputCounts.get(signature) === 1 &&
                recipe.outputs.length === 1 && plain(output) && candidates.length === 1) {
                const [{ recipe: baseline, outputId }] = candidates;
                if (outputId === output.material && baseline.output === output.amount) {
                    const expectedTicks = baseline.machineEvidence?.effectiveProcessingTicks;
                    if (expectedTicks !== undefined && expectedTicks !== recipe.ticks) {
                        differences.push({ machineId, pointer, recipeId: baseline.recipeId, reason: 'different-ticks',
                            expectedTicks, observedTicks: recipe.ticks });
                        processing.push(observed);
                        return;
                    }
                    observed.classification = 'Runtime Verified';
                    observed.verifiedFields = ['machineId', 'inputMaterial', 'inputAmount', 'outputMaterial', 'outputAmount'];
                    if (expectedTicks !== undefined) observed.verifiedFields.push('effectiveProcessingTicks');
                    observed.recipeId = baseline.recipeId;
                    Object.assign(evidenceByRecipe.get(baseline.recipeId), {
                        classification: observed.classification, pointer, verifiedFields: observed.verifiedFields
                    });
                } else {
                    differences.push({ machineId, pointer, recipeId: baseline.recipeId, reason: 'different-output' });
                }
            } else if (item.enabled !== true) observed.reason = 'disabled-or-unavailable';
            else if (!signature || recipe.outputs.length !== 1 || !plain(output)) observed.reason = 'stack-semantics-unverified';
            else if (inputCounts.get(signature) !== 1 || candidates.length > 1) observed.reason = 'ambiguous-match';
            else observed.reason = 'no-verified-static-match';
            processing.push(observed);
        });
    });
    const diagnosticEvidence = registry.diagnostics.flatMap(diagnostic => {
        if (diagnostic.stage !== 'SUBCLASS_BEHAVIOR' && diagnostic.code !== 'MACHINE_RECIPE_CALL_PENDING') return [];
        const pointer = runtimeItems.get(diagnostic.itemId);
        const item = pointer ? snapshot.items[Number(pointer.split('/').at(-1))] : undefined;
        const classification = diagnostic.kind?.startsWith('Freezer.') ? 'effective-settings-and-output-shape' :
            diagnostic.kind?.startsWith('OreWasher.') ? 'display-and-random-output' :
                diagnostic.kind?.startsWith('PostSetup.') ? 'runtime-dispatch-without-call-provenance' : 'subclass-behavior';
        const machineId = classification === 'effective-settings-and-output-shape' ? 'slimefun:FREEZER' :
            classification === 'display-and-random-output' ? 'slimefun:ORE_WASHER' : null;
        const machinePointer = runtimeItems.get(machineId);
        const dispatchers = diagnostic.kind === 'PostSetup.loadOreGrinderRecipes' ? ['ELECTRIC_ORE_GRINDER'] :
            diagnostic.kind === 'PostSetup.addSmelteryRecipe' ? ['ELECTRIC_INGOT_FACTORY', 'ELECTRIC_INGOT_PULVERIZER', 'ELECTRIC_SMELTERY'] : [];
        const dispatchCandidates = [...runtimeItems].filter(([id]) => dispatchers.some(name =>
            id === 'slimefun:' + name || ['_2', '_3'].some(suffix => id === 'slimefun:' + name + suffix)))
            .map(([id, pointer]) => ({ id, pointer }));
        return [{ code: diagnostic.code, kind: diagnostic.kind, itemId: diagnostic.itemId ?? null,
            source: diagnostic.source, message: diagnostic.message, resolution: diagnostic.inactiveSetting ? 'Not Applicable In Snapshot' : 'Unresolved', classification,
            ...(diagnostic.inactiveSetting ? { inactiveSetting: diagnostic.inactiveSetting } : {}),
            ...(pointer ? { registration: 'Runtime Observed', pointer, enabled: item.enabled, className: item.className } : {}),
            ...(diagnostic.itemId && !pointer ? { registration: 'not-observed-in-this-registry' } : {}),
            ...(machinePointer ? { machinePointer } : {}),
            ...(dispatchCandidates.length ? { dispatchCandidates } : {}) }];
    });
    return {
        schemaVersion: 1, evidence, recipeEvidence, processing, differences, diagnosticEvidence,
        multiOutputEvidence: verifyProcessingRows(registry.multiOutputMachineEvidence ?? [], snapshot),
        registryOnlyItems: [...runtimeItems].filter(([id]) => !baselineItems.has(id)).map(([id, pointer]) => ({ id, pointer })),
        staticOnlyItems: [...baselineItems].filter(id => !runtimeItems.has(id)),
        changes: { addedRecipes, removedRecipes: [], modifiedRecipes: [] }
    };
}

function plain(stack) {
    return stack?.plain && !stack.slimefunId && stack.amount > 0;
}

function stackSignature(stacks) {
    if (stacks.length !== 1 || !plain(stacks[0])) return null;
    return JSON.stringify([stacks[0].material, stacks[0].amount]);
}

module.exports = { validateSnapshot, compareRegistry, verifyProcessingRows, validateProcessingRecipe };
