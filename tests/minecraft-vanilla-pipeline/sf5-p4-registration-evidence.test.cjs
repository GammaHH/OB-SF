const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { applyP4Rows, integrateApprovedP4 } = require('../../BIO engine/scripts/lib/sf5-p4-registration-evidence.cjs');
const { compare } = require('../../BIO engine/scripts/lib/structured-data-diff.cjs');
const profile = require('../../BIO engine/scripts/lib/sf5-parser-diff-profile.cjs');

const sha = value => createHash('sha256').update(value).digest('hex');
const setup = 'io/github/thebusybiscuit/slimefun5/implementation/setup/SlimefunItemSetup.java';
const post = setup.replace('SlimefunItemSetup', 'PostSetup');

function fixture(gold = false) {
    const machineId = gold ? 'ELECTRIC_INGOT_FACTORY' : 'ELECTRIC_ORE_GRINDER_3';
    const machine = 'slimefun:' + machineId;
    const itemClass = gold ? 'ElectricIngotFactory' : 'ElectricOreGrinder';
    const canonical = (slimefunId, material, data) => ({
        slimefunId, material, plain: !slimefunId, amount: 1, bytes: Buffer.from(data).toString('base64')
    });
    const input = gold ? canonical('GOLD_DUST', 'minecraft:glowstone_dust', 'registered dust') :
        canonical(null, 'minecraft:wheat', 'plain wheat');
    const output = gold ? canonical('GOLD_4K', 'minecraft:gold_ingot', 'registered ingot') :
        canonical('WHEAT_FLOUR', 'minecraft:sugar', 'registered flour');
    const describe = stack => ({ id: stack.slimefunId ? 'slimefun:' + stack.slimefunId : stack.material,
        qty: stack.amount, material: stack.material, plain: stack.plain,
        serializedBytesSHA256: sha(Buffer.from(stack.bytes, 'base64')) });
    const source = { file: post, line: gold ? 337 : 290, method: gold ? 'addSmelteryRecipe' : 'loadOreGrinderRecipes' };
    const config = { getSpeed: gold ? 1 : 10, getCapacity: 128, getEnergyConsumption: 2 };
    const ticks = gold ? 16 : 0;
    const definition = { id: describe(output).id, name: null, constant: output.slimefunId };
    const staticRecipe = { recipeId: 'recipe-existing', machineId: machine, ingredients: [{ kind: 'item', id: describe(input).id, qty: 1 }],
        output: 1, status: 'REVIEW', machineEvidence: { dispatch: { file: post, line: source.line } } };
    const base = { source: { commit: '3d284a62778991708f69274e4830c464e4aa8589' },
        items: gold ? [] : [{ id: definition.id, recipes: [staticRecipe] }],
        itemDefinitions: [definition, { id: machine }, { id: describe(input).id }],
        diagnostics: [{ kind: 'FLUENT_RECEIVER', source: { file: setup, line: 809 } }],
        stats: { recipes: gold ? 0 : 1, items: gold ? 0 : 1, machineRecipes: gold ? 0 : 1, REVIEW: gold ? 1 : 2 } };
    const ptr = '/items/0/processingRecipes/0';
    const row = { classification: gold ? 'NEW_CANDIDATE' : 'ALREADY_COVERED', family: gold ? 'gold' : 'grinder',
        machine, inputs: [describe(input)], outputs: [describe(output)], ticks,
        sourceSeconds: gold ? 8 : 4, source, effectiveConfiguration: config, effectiveItemSettings: {},
        runtimeMachineClass: itemClass, static: gold ? {} : { recipeId: 'recipe-existing' },
        runtime: ['freezer-false', 'freezer-true'].map(context => ({ context, session: context + '-test',
            traceSequence: 1, captureSequence: 42, registryPointer: ptr })) };
    const sessions = new Map(row.runtime.map(capture => {
        const device = { id: machineId, addon: 'Slimefun', enabled: true, className: itemClass,
            settings: {}, runtimeConfiguration: { ...config } };
        const upstream = gold ? [
            { id: 'GOLD_4K', addon: 'Slimefun', enabled: true, recipeType: 'slimefun:smeltery',
                ingredients: [input], item: output, recipeOutput: output },
            { id: 'GOLD_DUST', addon: 'Slimefun', enabled: true, item: input }
        ] : [];
        return [capture.context, { manifestSha256: 'a'.repeat(64),
            report: { context: capture.context, sessionId: capture.session,
                trace: { registrySha256: 'b'.repeat(64), events: [{ captureSequence: 42 }] } },
            snapshot: { items: [device, ...upstream] },
            matches: new Map([[ptr, { sequence: 1, machineId, phase: 'startup-postsetup', ticks, source,
                inputs: [structuredClone(input)], outputs: [structuredClone(output)] }]]) }];
    }));
    return { base, row, sessions };
}

test('P4 preserves existing recipe content and ID, adding metadata-only registration evidence with zero ticks', () => {
    const { base, row, sessions } = fixture();
    const result = applyP4Rows(base, [row], sessions);
    const recipe = result.items[0].recipes[0];
    const { runtimeRegistration, ...originalEvidence } = recipe.machineEvidence;
    assert.deepEqual({ ...recipe, machineEvidence: originalEvidence }, base.items[0].recipes[0]);
    assert.equal(runtimeRegistration.ticks, 0);
    assert.equal(runtimeRegistration.scope, 'registration-only');
    assert.equal(runtimeRegistration.captures.length, 2);
    assert.equal(result.stats.recipes, 1);
    const diff = compare(Buffer.from(JSON.stringify(base)), Buffer.from(JSON.stringify(result)), profile, { semantic: 0 });
    assert.equal(diff.violations.length, 0);
    assert.equal(diff.summary.modified, 1);
});

test('P4 integrates only a witnessed GOLD_4K dispatch, retaining its source and effective device configuration', () => {
    const { base, row, sessions } = fixture(true);
    const result = applyP4Rows(base, [row], sessions);
    const recipe = result.items[0].recipes[0];
    assert.equal(result.items[0].id, 'slimefun:GOLD_4K');
    assert.equal(recipe.source.line, 809);
    assert.equal(recipe.additionalSources[0].line, 337);
    assert.equal(recipe.machineEvidence.effectiveProcessingTicks, 16);
    assert.deepEqual(recipe.machineEvidence.runtimeRegistration.effectiveConfiguration, row.effectiveConfiguration);
    assert.equal(recipe.status, 'REVIEW');
    assert.equal(result.stats.recipes, 1);
    assert.throws(() => applyP4Rows(result, [row], sessions), /input conflict/);
    sessions.get('freezer-true').snapshot.items[1].ingredients = [];
    assert.throws(() => applyP4Rows(base, [row], sessions), /upstream registration/);
});

test('P4 rejects drift in metadata, configuration, source time, recipe ID and independent session', () => {
    const { base, row, sessions } = fixture();
    const candidate = change => ({ ...row, ...change });
    assert.throws(() => applyP4Rows(base, [candidate({ static: { recipeId: 'different' } })], sessions), /identity/);
    assert.throws(() => applyP4Rows(base, [candidate({ runtime: [row.runtime[0], row.runtime[0]] })], sessions), /session coverage/);
    assert.throws(() => applyP4Rows(base, [candidate({ effectiveItemSettings: { changed: true } })], sessions), /settings/);
    const match = sessions.get('freezer-false').matches.values().next().value;
    match.source = { ...match.source, line: 340 };
    assert.throws(() => applyP4Rows(base, [row], sessions), /source/);
    match.source = row.source;
    match.outputs[0].bytes = Buffer.from('different metadata').toString('base64');
    assert.throws(() => applyP4Rows(base, [row], sessions), /stacks/);
});

test('P4 rejects publishing a conditional Grinder row as a new fixed route and rejects an unpinned Full baseline', () => {
    const { base, row, sessions } = fixture();
    assert.throws(() => applyP4Rows(base, [{ ...row, classification: 'NEW_CANDIDATE' }], sessions), /approved GOLD_4K/);
    assert.throws(() => integrateApprovedP4(base, 'unused'), /Full baseline SHA-256/);
});
