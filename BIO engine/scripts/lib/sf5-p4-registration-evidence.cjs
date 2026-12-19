const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const { validateBundle } = require('./sf5-runtime-probe.cjs');
const { approvedChain, verifyLineage, encode } = require('./sf5-p4-baseline-lineage.cjs');
const approvals = require('./sf5-p4-approved-baselines.json');
const { locateBundles } = require('./sf5-p4-portable-evidence.cjs');
const { validateP4Full, validateP4Projection } = require('./sf5-p4-full-contract.cjs');

const FULL_SHA = '5dc69f47741b2855c295d92792b448a26b7c88ad408126066c4e358172312e12';
const RECONCILIATION_SHA = '1ce0d2c44bee5bc5da8343e2e07ff2e8c6fe518b2962f41b9a694392ccfe00f6';
const inputs = {
    minecraftVersion: '26.1.2',
    sourceCommit: '3d284a62778991708f69274e4830c464e4aa8589',
    jarSha256: 'ba24c1eb2a5b148c4387457fa4dcfc710e48b0a9281cf5868715a3fa8807c4fc',
    instrumentationSha256: 'e8c1707844fba1a3304e9f1a586d0528183f4ec99f472366606056a5b918aa8b',
    hooksSha256: '0027bd481af85c14510591208f08c1770ffc32819a6d248293abff1025f95340',
    exporterSha256: 'bf7808483a3458b49548bec90e3acb961eab8e702d9907e5b61599a23153ec2f'
};
const hash = value => createHash('sha256').update(value).digest('hex');
const json = value => JSON.stringify(value);
const stackId = stack => stack.slimefunId ? 'slimefun:' + stack.slimefunId : stack.material;
const stackProof = stack => ({ id: stackId(stack), qty: stack.amount, material: stack.material,
    plain: stack.plain, serializedBytesSHA256: hash(Buffer.from(stack.bytes, 'base64')) });
const project = list => list.map(({ id, qty }) => ({ kind: 'item', id, qty }));
const supportedGold = new Map([
    ['slimefun:ELECTRIC_INGOT_FACTORY', [337, 'GOLD_DUST', 'GOLD_4K', 8, 'forward']],
    ['slimefun:ELECTRIC_INGOT_FACTORY_2', [337, 'GOLD_DUST', 'GOLD_4K', 8, 'forward']],
    ['slimefun:ELECTRIC_INGOT_FACTORY_3', [337, 'GOLD_DUST', 'GOLD_4K', 8, 'forward']],
    ['slimefun:ELECTRIC_INGOT_PULVERIZER', [338, 'GOLD_4K', 'GOLD_DUST', 3, 'reverse']]
]);
const postSetup = 'io/github/thebusybiscuit/slimefun5/implementation/setup/PostSetup.java';
const itemSetup = 'io/github/thebusybiscuit/slimefun5/implementation/setup/SlimefunItemSetup.java';

function requireEvidence(condition, label) {
    if (!condition) throw new Error('Invalid P4 registration evidence: ' + label);
}

function readSession(directory, context, approvedHashes) {
    const manifestPath = path.join(directory, 'manifest.json');
    requireEvidence(fs.lstatSync(manifestPath, { throwIfNoEntry: false })?.isFile(), 'manifest file');
    const manifestSha256 = hash(fs.readFileSync(manifestPath));
    requireEvidence(manifestSha256 === approvedHashes[manifestPath], 'manifest SHA-256');
    const report = validateBundle(directory, { ...inputs, manifestSha256 });
    requireEvidence(report.context === context && report.captureTrigger === 'console-command' &&
        report.captureTriggerVerified && report.registration?.eventAccounting.mismatched === 0, 'session or registration');
    const registryPath = path.join(directory, 'registry.json');
    const bytes = fs.readFileSync(registryPath);
    requireEvidence(hash(bytes) === report.trace.registrySha256 &&
        report.trace.registrySha256 === approvedHashes[registryPath], 'registry SHA-256');
    return { report, snapshot: JSON.parse(bytes), manifestSha256,
        matches: new Map(report.registration.matches.map(match => [match.pointer, match])) };
}

function registrationEvidence(row, capture, session) {
    const { report, snapshot, manifestSha256, matches } = session;
    requireEvidence(report.sessionId === capture.session && report.context === capture.context, 'session ID/context');
    const match = matches.get(capture.registryPointer);
    const observed = report.trace.events[capture.traceSequence - 1];
    requireEvidence(match && observed && match.sequence === capture.traceSequence &&
        observed.captureSequence === capture.captureSequence && match.phase === 'startup-postsetup' &&
        'slimefun:' + match.machineId === row.machine &&
        isDeepStrictEqual(match.source, row.source) && match.source.file === postSetup &&
        match.ticks === row.ticks && isDeepStrictEqual(match.inputs.map(stackProof), row.inputs) &&
        isDeepStrictEqual(match.outputs.map(stackProof), row.outputs), 'registration route/source/ticks/stacks');
    const device = snapshot.items[Number(capture.registryPointer.split('/')[2])];
    const speed = device?.runtimeConfiguration?.getSpeed;
    requireEvidence(device?.id === match.machineId && device.addon === 'Slimefun' && device.enabled === true &&
        device.className === row.runtimeMachineClass && isDeepStrictEqual(device.settings, row.effectiveItemSettings) &&
        isDeepStrictEqual(device.runtimeConfiguration, row.effectiveConfiguration) && Number.isSafeInteger(speed) && speed > 0 &&
        row.ticks === Math.trunc(row.sourceSeconds * 2 / speed), 'effective device settings/ticks');
    if (row.classification === 'NEW_CANDIDATE') {
        const gold = snapshot.items.find(item => item.id === 'GOLD_4K');
        const dust = snapshot.items.find(item => item.id === 'GOLD_DUST');
        const forward = row.source.line === 337;
        requireEvidence(gold?.addon === 'Slimefun' && gold.enabled && gold.recipeType === 'slimefun:smeltery' &&
            dust?.addon === 'Slimefun' && dust.enabled &&
            isDeepStrictEqual(gold.ingredients.filter(Boolean), [dust.item]) &&
            isDeepStrictEqual(gold.recipeOutput, gold.item) &&
            isDeepStrictEqual(match.inputs, [forward ? dust.item : gold.item]) &&
            isDeepStrictEqual(match.outputs, [forward ? gold.item : dust.item]), 'GOLD_4K upstream registration');
    }
    const { session: sessionId, context, registryPointer, traceSequence, captureSequence } = capture;
    return { sessionId, context, manifestSha256, registrySha256: report.trace.registrySha256,
        registryPointer, traceSequence, captureSequence };
}

function applyP4Rows(base, rows, sessions, localizedNames = new Map()) {
    validateP4Full(base);
    const registry = structuredClone(base);
    const items = new Map(registry.items.map(item => [item.id, item]));
    const definitions = new Map(registry.itemDefinitions.map(item => [item.id, item]));
    const recipes = registry.items.flatMap(item => item.recipes.map(recipe => ({ item, recipe })));
    const ids = new Set(recipes.map(({ recipe }) => recipe.recipeId));
    const cases = new Set();
    const localName = id => localizedNames.get(id.split(':')[1]);
    for (const row of rows) {
        requireEvidence(row.inputs.length === 1 && row.outputs.length === 1 &&
            Number.isSafeInteger(row.ticks) && row.ticks >= 0 &&
            row.runtime.length === 2 && new Set(row.runtime.map(c => c.session)).size === 2 &&
            new Set(row.runtime.map(c => c.context)).size === 2, 'row multiplicity or session coverage');
        const ingredients = project(row.inputs);
        const { id, qty } = row.outputs[0];
        const siblings = recipes.filter(({ recipe }) => recipe.machineId === row.machine &&
            recipe.ingredients.length === 1 && recipe.ingredients[0].id === ingredients[0].id);
        const signature = json([row.machine, ingredients, id, qty]);
        requireEvidence(!cases.has(signature), 'duplicate reconciliation route');
        cases.add(signature);
        const existing = row.classification === 'ALREADY_COVERED';
        let direction;
        if (existing) {
            requireEvidence(siblings.length === 1, 'existing route cardinality');
            const [{ item, recipe }] = siblings;
            requireEvidence(recipe.recipeId === row.static.recipeId && item.id === id && recipe.output === qty &&
                isDeepStrictEqual(project(recipe.ingredients), ingredients) &&
                recipe.machineEvidence?.dispatch?.file === row.source.file &&
                recipe.machineEvidence?.dispatch?.line === row.source.line, 'existing route identity');
        } else {
            const gold = supportedGold.get(row.machine);
            requireEvidence(row.classification === 'NEW_CANDIDATE' && row.family === 'gold' && gold &&
                siblings.length === 0 && row.source.line === gold[0] && ingredients[0].id === 'slimefun:' + gold[1] &&
                id === 'slimefun:' + gold[2] && ingredients[0].qty === 1 && qty === 1 &&
                definitions.has(row.machine) && definitions.has(id) && definitions.has(ingredients[0].id) &&
                registry.diagnostics.some(d => d.kind === 'FLUENT_RECEIVER' &&
                    d.source?.file === itemSetup && d.source.line === 809), 'approved GOLD_4K route or input conflict');
            requireEvidence(Number.isSafeInteger(row.sourceSeconds) && row.sourceSeconds > 0,
                'GOLD_4K source seconds must be a positive integer');
            requireEvidence(row.sourceSeconds === gold[3], 'GOLD_4K source seconds do not match PostSetup');
            direction = gold[4];
            requireEvidence(row.direction === undefined || row.direction === direction, 'GOLD_4K dispatch direction');
        }
        const proof = { phase: 'startup-postsetup', scope: 'registration-only', source: row.source,
            sourceCommit: inputs.sourceCommit, sf5JarSha256: inputs.jarSha256, instrumentationSha256: inputs.instrumentationSha256, hooksSha256: inputs.hooksSha256,
            exporterSha256: inputs.exporterSha256, sourceSeconds: row.sourceSeconds, ticks: row.ticks, machineClass: row.runtimeMachineClass,
            effectiveConfiguration: row.effectiveConfiguration, effectiveItemSettings: row.effectiveItemSettings,
            inputs: row.inputs, outputs: row.outputs,
            captures: row.runtime.map(capture => registrationEvidence(row, capture, sessions.get(capture.context))) };
        if (existing) {
            const [{ recipe }] = siblings;
            recipe.machineEvidence = { ...recipe.machineEvidence, runtimeRegistration: proof };
            continue;
        }
        const location = { file: itemSetup, line: 809 };
        const sourceType = row.machine.split(':')[1];
        const recipeId = 'recipe-' + hash(json({ id, machineId: row.machine, sourceType, ingredients, qty, ...location })).slice(0, 24);
        requireEvidence(!ids.has(recipeId), 'duplicate GOLD_4K Recipe ID');
        ids.add(recipeId);
        const def = definitions.get(id);
        if (!items.has(id)) {
            const item = { id, actualId: id.split(':')[1], name: def.name || null,
                javaConstant: def.constant, recipes: [],
                warnings: id === 'slimefun:GOLD_4K' ? ['主要冶煉爐來源尚未解析；本輪證據僅驗證啟動註冊。'] : [] };
            const localizedName = localName(id);
            if (localizedName) item.localizedName = localizedName;
            items.set(id, item);
            registry.items.push(item);
        }
        const item = items.get(id);
        const recipe = { recipeId, sourceType, section: null, machineId: row.machine, recipeKind: 'machine-inherited',
            layout: 'unknown', output: qty, ingredients, slots: ingredients, status: 'REVIEW',
            warnings: ['來源與設定綁定為啟動註冊證據，配方執行及交付仍須審查。'],
            source: { ...registry.source, ...location }, additionalSources: [{ ...registry.source, ...row.source }],
            machineEvidence: { runtimeRegistration: proof, effectiveProcessingTicks: row.ticks,
                seconds: proof.sourceSeconds, direction } };
        const machineName = localName(row.machine);
        if (machineName) recipe.machineName = machineName;
        recipe.slots = ingredients.map(ingredient => ({ ...ingredient }));
        for (const ingredient of ingredients) {
            const name = localName(ingredient.id);
            if (name) ingredient.name = name;
        }
        item.recipes.push(recipe);
        recipes.push({ item, recipe });
    }
    registry.items.sort((a, b) => a.id.localeCompare(b.id));
    registry.stats.items = registry.items.length;
    registry.stats.recipes = recipes.length;
    const added = recipes.length - base.stats.recipes;
    registry.stats.machineRecipes += added;
    registry.stats.REVIEW += added;
    registry.stats.multipleRecipes = registry.items.filter(item => item.recipes.length > 1).length;
    registry.stats.missingNames = registry.items.filter(item => !item.name && !item.localizedName).length;
    if (Object.hasOwn(base.stats, 'localizedItems')) {
        registry.stats.localizedItems = registry.items.filter(item => item.localizedName).length;
        registry.stats.missingLocalizedNames = registry.items.length - registry.stats.localizedItems;
    }
    validateP4Projection(registry, base);
    registry.registryFingerprint = 'sha256:' + hash(json({ source: registry.source, items: registry.items }));
    return registry;
}

function integrateApprovedP4(base, reconciliationPath, localizedNames, previousSource) {
    const baselineBytes = encode(base);
    const baselineSha256 = hash(baselineBytes);
    let chain;
    try {
        chain = approvedChain(baselineSha256, FULL_SHA, approvals);
    } catch (error) {
        throw new Error('Invalid P4 registration evidence: PR #32 Full baseline SHA-256; ' + error.message, { cause: error });
    }
    const bytes = fs.readFileSync(reconciliationPath);
    requireEvidence(hash(bytes) === RECONCILIATION_SHA, 'approved reconciliation SHA-256');
    const reconciliation = JSON.parse(bytes);
    const rows = reconciliation.rows.filter(row => row.classification === 'ALREADY_COVERED' ||
        (row.classification === 'NEW_CANDIDATE' && row.family === 'gold'));
    requireEvidence(rows.length === 21, 'approved M1 and GOLD_4K count');

    const provenance = { sha256: RECONCILIATION_SHA, baselineSha256,
        ...(chain.length ? { baselineLineage: chain } : {}) };
    requireEvidence(previousSource === undefined || isDeepStrictEqual(previousSource, provenance),
        'previous P4 replay baseline or reconciliation does not match');
    const directory = path.dirname(fs.realpathSync(reconciliationPath));
    verifyLineage(baselineBytes, chain, directory, rows);
    const locations = locateBundles(directory, rows, reconciliation.verifiedInputsSHA256);
    const sessions = new Map([...locations].map(([context, location]) => [
        context, readSession(location.target, context, location.hashes)
    ]));
    const result = applyP4Rows(base, rows, sessions, localizedNames);
    result.p4RegistrationEvidenceSource = provenance;
    return result;
}

module.exports = { integrateApprovedP4, applyP4Rows };
