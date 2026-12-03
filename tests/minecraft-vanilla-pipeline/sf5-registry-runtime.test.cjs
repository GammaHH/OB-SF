const assert = require('node:assert/strict');
const test = require('node:test');
const { compareRegistry, validateSnapshot } = require('../../BIO engine/scripts/lib/sf5-registry-runtime.cjs');
const { matchFreezerRuntime } = require('../../BIO engine/BIO 相關模組/Slimefun解析器模塊/sf5_machine_recipes');

const context = {
    minecraftVersion: '26.1.2',
    sourceCommit: '3d284a62778991708f69274e4830c464e4aa8589',
    jarSha256: '5dca3ca6f1bc4995ed1518a8caf22da73280e6dd8ff3b4ed0ff345d4b45ff261'
};

function stack(material, amount = 1) {
    return { material: 'minecraft:' + material, amount, plain: true, slimefunId: null, bytes: 'AQID' };
}

function fixture() {
    return {
        schemaVersion: 1, phase: 'after-startup-postsetup-recipe-refresh', minecraftVersion: context.minecraftVersion,
        sf5Version: '5.3.3', descriptorVersion: '5.0.0-UNOFFICIAL', sf5Commit: context.sourceCommit,
        jarSha256: context.jarSha256, paperBuild: '26.1.2-74-e4e17fc', capturedAt: '2026-12-02T13:00:00Z',
        items: [{
            id: 'FREEZER', addon: 'Slimefun', className: 'example.Freezer', state: 'ENABLED', enabled: true,
            item: stack('dispenser'), recipeType: 'slimefun:enhanced_crafting_table', ingredients: [null],
            recipeOutput: stack('dispenser'), settings: { 'use-vanilla-ratios': true }, issues: [],
            processingRecipes: [{ inputs: [stack('ice', 9)], outputs: [stack('packed_ice')], ticks: 8 }],
            displayRecipes: [stack('snowball'), stack('blue_ice')]
        }]
    };
}

function baseline() {
    return {
        itemDefinitions: [{ id: 'slimefun:FREEZER' }],
        items: [{ id: 'minecraft:packed_ice', recipes: [{
            recipeId: 'recipe-existing', machineId: 'slimefun:FREEZER', output: 1, recipeKind: 'machine-default',
            ingredients: [{ kind: 'item', id: 'minecraft:ice', qty: 9 }]
        }] }],
        diagnostics: [{ code: 'MACHINE_RECIPE_CALL_PENDING', kind: 'Freezer.registerDefaultRecipes' },
            { code: 'REGISTRATION_UNRESOLVED', stage: 'SUBCLASS_BEHAVIOR', itemId: 'slimefun:FREEZER' }]
    };
}

test('validates snapshot provenance and rejects early, unsupported or malformed captures', () => {
    const good = fixture();
    assert.equal(validateSnapshot(good, context), good);
    for (const [field, value, reason] of [
        ['phase', 'startup', 'phase'], ['schemaVersion', 2, 'schemaVersion'],
        ['minecraftVersion', '26.1', 'Minecraft'], ['sf5Version', '5.3.2', 'SF5 version'],
        ['descriptorVersion', '5.3.3', 'JAR provenance'], ['jarSha256', 'abcd', 'JAR provenance'],
        ['sf5Commit', 'unknown', 'SF5 version'], ['items', [], 'items']
    ]) {
        assert.throws(() => validateSnapshot({ ...good, [field]: value }, context), new RegExp(reason));
    }
    assert.throws(() => validateSnapshot(good, { ...context, jarSha256: 'abcd' }), /JAR provenance/);
    const item = good.items[0];
    assert.throws(() => validateSnapshot({ ...good, items: [item, item] }, context), /duplicate ID/);
    item.processingRecipes[0].ticks = -1;
    assert.throws(() => validateSnapshot(good, context), /processing ticks/);
    item.processingRecipes[0].ticks = 8;
    item.processingRecipes[0].inputs[0].bytes = '!!!';
    assert.throws(() => validateSnapshot(good, context), /ItemStack/);
});

test('links exact live evidence without mutating recipes or promoting displays', () => {
    const registry = baseline();
    const original = structuredClone(registry);
    const report = compareRegistry(registry, validateSnapshot(fixture(), context), {});
    assert.deepEqual(registry, original);
    assert.equal(report.processing.length, 1);
    assert.equal(report.recipeEvidence[0].classification, 'Runtime Verified');
    assert.equal(report.recipeEvidence[0].pointer, '/items/0/processingRecipes/0');
    assert.deepEqual(report.changes, { addedRecipes: [], removedRecipes: [], modifiedRecipes: [] });
    assert.equal(report.diagnosticEvidence[0].machinePointer, '/items/0');
    assert.equal(report.diagnosticEvidence[1].registration, 'Runtime Observed');
    assert.equal(report.diagnosticEvidence[1].resolution, 'Unresolved');
});

test('preserves opaque add-on item identities including punctuation and Unicode', () => {
    const snapshot = fixture();
    const item = snapshot.items[0];
    item.id = 'LADDER_SIMULATOR™_(ADDON)!';
    item.item.slimefunId = item.id;
    assert.equal(validateSnapshot(snapshot, context).items[0].id, item.id);
    item.id = 'invalid\nidentity';
    assert.throws(() => validateSnapshot(snapshot, context), /item row/);
});

test('reports a conflicting output and preserves ambiguous and multi-output rows as observations', () => {
    const snapshot = fixture();
    const recipes = snapshot.items[0].processingRecipes;
    recipes[0].outputs = [stack('blue_ice')];
    let report = compareRegistry(baseline(), snapshot, {});
    assert.equal(report.recipeEvidence[0].classification, 'Static Derived');
    assert.equal(report.differences[0].recipeId, 'recipe-existing');
    recipes[0].outputs.push(stack('snowball'));
    report = compareRegistry(baseline(), snapshot, {});
    assert.equal(report.processing[0].reason, 'stack-semantics-unverified');
    assert.equal(report.differences.length, 0);
    recipes[0].outputs = [stack('packed_ice')];
    recipes.push(structuredClone(recipes[0]));
    report = compareRegistry(baseline(), snapshot, {});
    assert.deepEqual(report.processing.map(row => row.reason), ['ambiguous-match', 'ambiguous-match']);
});

test('Freezer admission requires the active setting, exact stacks, unique input and observed processing ticks', () => {
    const machine = fixture().items[0];
    machine.className = 'io.github.thebusybiscuit.slimefun5.implementation.items.electric.machines.Freezer';
    machine.speed = 1;
    const branch = { input: { id: 'minecraft:ice', qty: 9 }, output: { id: 'minecraft:packed_ice', qty: 1 },
        seconds: 4, vanillaRatios: true };
    assert.deepEqual(matchFreezerRuntime(machine, branch), { index: 0, ticks: 8 });
    assert.equal(matchFreezerRuntime(machine, { ...branch, vanillaRatios: false }), null);
    assert.equal(matchFreezerRuntime(machine, { ...branch, seconds: 6 }), null);
    const row = machine.processingRecipes[0];
    row.outputs[0].plain = false;
    assert.equal(matchFreezerRuntime(machine, branch), null);
    row.outputs[0].plain = true;
    row.outputs.push(stack('snowball'));
    assert.equal(matchFreezerRuntime(machine, branch), null);
    row.outputs.pop();
    machine.processingRecipes.push(structuredClone(row));
    assert.equal(matchFreezerRuntime(machine, branch), null);
});
