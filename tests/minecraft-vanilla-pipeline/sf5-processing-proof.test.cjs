const test = require('node:test');
const assert = require('node:assert/strict');
const { verifyProcessingRows, compareRegistry } = require('../../BIO engine/scripts/lib/sf5-registry-runtime.cjs');

function fixture(speed = 1) {
    const stack = material => ({ material: 'minecraft:' + material, amount: 1, plain: true, slimefunId: null });
    const snapshot = { items: [{ id: 'FREEZER', addon: 'Slimefun', enabled: true,
        className: 'example.Freezer', speed,
        processingRecipes: [{ inputs: [stack('water_bucket')], outputs: [stack('bucket'), stack('ice')],
            ticks: Math.floor(4 / speed) }] }] };
    const rows = [{ machines: [{ id: 'slimefun:FREEZER', source: { file: 'Setup.java', line: 1 } }],
        source: { file: 'example/Freezer.java', line: 51 }, seconds: 2,
        inputs: [{ id: 'minecraft:water_bucket', qty: 1 }],
        outputs: [{ id: 'minecraft:bucket', qty: 1 }, { id: 'minecraft:ice', qty: 1 }] }];
    return { snapshot, rows };
}

test('processing proof preserves the complete co-product group and truncates ticks at each speed', () => {
    for (const speed of [1, 2, 3]) {
        const { snapshot, rows } = fixture(speed);
        const [proof] = verifyProcessingRows(rows, snapshot);
        assert.equal(proof.classification, 'Runtime Verified');
        assert.deepEqual(proof.outputs, rows[0].outputs);
        assert.equal(proof.ticks, Math.floor(4 / speed));
        assert.equal(proof.pointer, '/items/0/processingRecipes/0');
    }
});

test('processing proof rejects incomplete outputs, metadata, wrong amounts, order and ticks', () => {
    const mutations = [row => row.outputs.pop(), row => row.outputs.reverse(),
        row => { row.outputs[1].amount = 2; }, row => { row.outputs[1].plain = false; },
        row => { row.inputs[0].amount = 2; }, row => { row.ticks++; }];
    for (const mutate of mutations) {
        const { snapshot, rows } = fixture();
        mutate(snapshot.items[0].processingRecipes[0]);
        assert.equal(verifyProcessingRows(rows, snapshot)[0].classification, 'Unresolved');
    }
});

test('processing proof rejects ambiguity, missing machines and unproven source or speed', () => {
    const mutations = [item => { item.enabled = false; }, item => { item.addon = 'Addon'; },
        item => { item.className = 'example.Other'; }, item => { item.speed = 0; },
        item => { item.speed = 1.5; }, item => { item.processingRecipes = []; },
        item => { item.processingRecipes.push(structuredClone(item.processingRecipes[0])); }];
    for (const mutate of mutations) {
        const { snapshot, rows } = fixture();
        mutate(snapshot.items[0]);
        assert.equal(verifyProcessingRows(rows, snapshot)[0].classification, 'Unresolved');
    }
    const { snapshot, rows } = fixture();
    snapshot.items = [];
    assert.equal(verifyProcessingRows(rows, snapshot)[0].classification, 'Unresolved');
    assert.deepEqual(verifyProcessingRows([], snapshot), []);
    const invalid = fixture();
    for (const seconds of [0, -1, 1.5]) {
        invalid.rows[0].seconds = seconds;
        assert.equal(verifyProcessingRows(invalid.rows, invalid.snapshot)[0].classification, 'Unresolved');
    }
});

test('inactive setting classification preserves pending diagnostics and snapshot evidence', () => {
    const { snapshot } = fixture();
    const diagnostic = { code: 'MACHINE_RECIPE_CALL_PENDING', kind: 'Freezer.registerDefaultRecipes',
        inactiveSetting: { required: true, observed: false, pointer: '/items/0/settings/use-vanilla-ratios' } };
    const registry = { items: [], itemDefinitions: [], diagnostics: [diagnostic] };
    const result = compareRegistry(registry, snapshot, {});
    assert.equal(result.diagnosticEvidence[0].resolution, 'Not Applicable In Snapshot');
    assert.deepEqual(result.diagnosticEvidence[0].inactiveSetting, diagnostic.inactiveSetting);
    delete diagnostic.inactiveSetting;
    assert.equal(compareRegistry(registry, snapshot, {}).diagnosticEvidence[0].resolution, 'Unresolved');
});
