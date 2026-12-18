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
    const evidence = [
        { effectiveProcessingTicks: 8, speed: 1, energyCapacity: 128, energyConsumption: 3, selection: 4175, completion: 4194 },
        { effectiveProcessingTicks: 4, speed: 2, energyCapacity: 128, energyConsumption: 5, selection: 2005, completion: 2026 },
        { effectiveProcessingTicks: 0, speed: 10, energyCapacity: 512, energyConsumption: 15, selection: 2010, completion: 2015 }
    ];
    for (const [index, route] of routes.entries()) {
        const { selection, completion, ...machineEvidence } = evidence[index];
        assert.deepEqual(route.evidence, { ...machineEvidence, operationWitness: {
            legacyMode: false, selection, completion, verification: 'OFFLINE_RECEIPT_NOT_CHECKED_BY_PARSER',
            receiptId: 'A4-G02-20261218-freezer-false', session: '09c3e491-2931-4dc2-8e94-88ad097b61aa',
            manifestSHA256: '511fd9c5bd9df2bdd8983f709ae11081509df866ef9ea058432e8bf7377d35cd',
            registrySHA256: 'f6300aed9b21a53644505b860c9f4a4c5bfdd5bc42842f96671397989159bfe6',
            instrumentationSHA256: '4954e599b1a42e2520334a2d9c7b2e80eb4dd9b2bc57de3b5cdf12a49ff4de8a'
        } });
        assert.deepEqual(route.inputs, [{ kind: 'item', id: 'slimefun:PULVERIZED_ORE', qty: 1 }]);
        assert.deepEqual(route.output, { kind: 'item', id: 'slimefun:PURE_ORE_CLUSTER', qty: 1 });
        assert.equal(route.source.line, 65);
        assert.ok(route.rejectInputConflict);
        assert.match(route.warnings[0], /會丟失未入庫產物/);
        assert.ok(route.warnings[1].includes('REGISTRATION_UNRESOLVED'));
        assert.ok(route.warnings[1].includes('SlimefunItemSetup.java:' + (1664 + 7 * index)));
    }
    assert.deepEqual(diagnostics.map(row => row.source.line), [67]);
    assert.match(diagnostics[0].message, /SAND×1 → SALT×1/);
});

test('A4-G02 requires pinned source, match/capacity/consume shape, and both registered stack identities', () => {
    for (const overrides of [{ sourceCommit: 'unrelated' }, { minecraftVersion: '1.21.11' }, { minecraftVersion: undefined }]) {
        const { routes, diagnostics } = resolve(fixture(), overrides);
        assert.equal(routes.length, 0);
        assert.equal(diagnostics.length, 1);
        assert.equal(diagnostics[0].source.line, 48);
        assert.match(diagnostics[0].message, /證據限於 .*26\.1\.2/);
    }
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

test('A4-G02 rejects a fourth setter even when the expected literals remain', () => {
    const ast = fixture();
    const settings = ast.registrations[0].expression.settings;
    settings.push(settings[0]);
    const { routes, diagnostics } = resolve(ast);
    assert.deepEqual(routes.map(row => row.machineId), ids.slice(1).map(id => 'slimefun:' + id));
    assert.ok(diagnostics.some(row => row.source.line === 65 && row.message.includes('slimefun:' + ids[0] + ' ')));
});

test('A4-G02 requires the exact machine identifier and method location', () => {
    const wrongIdentifier = fixture();
    wrongIdentifier.machinePrograms[0].methods[0].body[0].value.value = 'ELECTRIC_DUST_WASHER_2';
    assert.equal(resolve(wrongIdentifier).routes.length, 0);

    const wrongMethodLocation = fixture();
    wrongMethodLocation.classes[0].methods[0].source.line = 49;
    const { routes, diagnostics } = resolve(wrongMethodLocation);
    assert.equal(routes.length, 0);
    assert.equal(diagnostics.filter(row => row.source.line === 65).length, 3);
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
