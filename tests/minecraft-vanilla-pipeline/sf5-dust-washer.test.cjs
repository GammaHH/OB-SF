const test = require('node:test');
const assert = require('node:assert/strict');
const { resolveSF5MachineRecipes } = require('../../BIO engine/BIO 相關模組/Slimefun解析器模塊/sf5_machine_recipes');

const commit = '3d284a62778991708f69274e4830c464e4aa8589';
const base = 'io/github/thebusybiscuit/slimefun5/implementation/';
const washerFile = base + 'items/electric/machines/ElectricDustWasher.java';
const containerFile = 'me/mrCookieSlime/Slimefun/Objects/SlimefunItem/abstractItems/AContainer.java';
const ids = ['ELECTRIC_DUST_WASHER', 'ELECTRIC_DUST_WASHER_2', 'ELECTRIC_DUST_WASHER_3'];
const literal = value => ({ kind: 'literal', value });
const call = (line, name, owner) => ({ kind: 'call', line, name, receiver: { name: owner } });

function fixture() {
    const source = { file: washerFile, line: 31 };
    const method = { name: 'findNextRecipe', returnType: 'MachineRecipe', params: [{ type: 'BlockMenu' }],
        source: { file: washerFile, line: 48 }, effects: [
            call(64, 'isItemSimilar', 'SlimefunUtils'),
            call(65, 'item', 'SlimefunItems.PULVERIZED_ORE'),
            call(65, 'item', 'SlimefunItems.PURE_ORE_CLUSTER'),
            call(70, 'fits', 'menu'),
            call(71, 'consumeItem', 'menu')
        ] };
    const washer = { name: 'ElectricDustWasher', source, extends: 'AContainer', methods: [method] };
    const tiers = [[128, 3, 1], [128, 5, 2], [512, 15, 10]];
    const registrations = ids.map((id, index) => ({
        owner: 'SlimefunItemSetup', source: { file: base + 'setup/SlimefunItemSetup.java', line: 1664 + 7 * index },
        arguments: [{ kind: 'ref', name: 'plugin' }],
        expression: { kind: 'new', type: 'ElectricDustWasher', args: [null, { kind: 'ref', name: id }],
            settings: ['setCapacity', 'setEnergyConsumption', 'setProcessingSpeed'].map((name, position) =>
                ({ name, argument: literal(tiers[index][position]) })) }
    }));
    return { classes: [washer, { name: 'AContainer', source: { file: containerFile, line: 53 } }],
        machinePrograms: [{ owner: washer.name, source, methods: [{ name: 'getMachineIdentifier',
            returnType: 'String', parameters: [], body: [{ kind: 'return', value: literal(ids[0]) }] }] }],
        machineRecipeCalls: [], registrations };
}

function resolve(ast = fixture(), overrides = {}) {
    const routes = [];
    const result = resolveSF5MachineRecipes(ast, [], {
        identify: stack => 'slimefun:' + stack.name,
        configured: expression => ({ settings: expression.settings, setterOwner: { file: containerFile } }),
        minecraftVersion: '26.1.2', sourceCommit: commit,
        registeredIds: new Set([...ids, 'PULVERIZED_ORE', 'PURE_ORE_CLUSTER', 'SALT', 'SIFTED_ORE']
            .map(id => 'slimefun:' + id)),
        add: route => { routes.push(route); return true; }, ...overrides
    });
    return { routes, diagnostics: result.helperDiagnostics };
}

test('A4-G02 emits only the fixed pulverized ore route, independently per witnessed tier', () => {
    const { routes, diagnostics } = resolve();
    assert.deepEqual(routes.map(row => row.machineId), ids.map(id => 'slimefun:' + id));
    assert.deepEqual(routes.map(row => row.evidence.effectiveProcessingTicks), [8, 4, 0]);
    assert.deepEqual(routes.map(row => row.evidence.operationWitness.selection), [4175, 2005, 2010]);
    for (const route of routes) {
        assert.deepEqual(route.inputs, [{ kind: 'item', id: 'slimefun:PULVERIZED_ORE', qty: 1 }]);
        assert.deepEqual(route.output, { kind: 'item', id: 'slimefun:PURE_ORE_CLUSTER', qty: 1 });
        assert.equal(route.source.line, 65);
        assert.ok(route.rejectInputConflict);
    }
    assert.deepEqual(diagnostics.map(row => row.source.line), [67]);
    assert.match(diagnostics[0].message, /SAND×1 → SALT×1/);
});

test('A4-G02 requires pinned source, match/capacity/consume shape, and both registered stack identities', () => {
    assert.equal(resolve(fixture(), { sourceCommit: 'unrelated' }).routes.length, 0);
    assert.equal(resolve(fixture(), { minecraftVersion: '1.21.11' }).routes.length, 0);
    for (const line of [64, 65, 70, 71]) {
        const ast = fixture();
        const method = ast.classes[0].methods[0];
        method.effects = method.effects.filter(effect => effect.line !== line);
        const { routes, diagnostics } = resolve(ast);
        assert.equal(routes.length, 0, 'missing source line ' + line);
        assert.equal(diagnostics.length, 4);
    }
    const registeredIds = new Set(['slimefun:PULVERIZED_ORE', ...ids.map(id => 'slimefun:' + id)]);
    assert.equal(resolve(fixture(), { registeredIds }).routes.length, 0);
});

test('A4-G02 rejects changed tier configuration or a tier outside the witnessed set', () => {
    const ast = fixture();
    ast.registrations[1].expression.settings[2].argument.value = 4;
    ast.registrations[2].expression.args[1].name = 'ELECTRIC_DUST_WASHER_4';
    const { routes, diagnostics } = resolve(ast);
    assert.deepEqual(routes.map(route => route.machineId), ['slimefun:ELECTRIC_DUST_WASHER']);
    assert.ok(diagnostics.some(row => row.message.includes('ELECTRIC_DUST_WASHER_2')));
    assert.ok(diagnostics.some(row => row.message.includes('ELECTRIC_DUST_WASHER_4')));
});

test('A4-G02 keeps the diagnostic when the registry rejects a conflicting input', () => {
    const rejected = [];
    const { diagnostics } = resolve(fixture(), { add: row => {
        if (!row.rejectInputConflict) return true;
        rejected.push(row.machineId);
        return false;
    } });
    assert.deepEqual(rejected, ids.map(id => 'slimefun:' + id));
    assert.equal(diagnostics.filter(row => row.source.line === 65).length, 3);
});
