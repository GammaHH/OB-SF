const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { PINNED_COMMIT, sourceProfiles, normalizeSlimefunAST, renderManifest } = require('../../BIO engine/BIO 相關模組/Slimefun解析器模塊/slimefun_parser');
const { resolveRecipeHelpers } = require('../../BIO engine/BIO 相關模組/Slimefun解析器模塊/sf5_recipe_helpers');
const { resolveSF5MachineRecipes } = require('../../BIO engine/BIO 相關模組/Slimefun解析器模塊/sf5_machine_recipes');
const { resolveStaticRecipeList, resolveMultiBlockRecipeList } = require('../../BIO engine/BIO 相關模組/Slimefun解析器模塊/sf5_recipe_lists');
const { readSF5ItemNames } = require('../../BIO engine/scripts/lib/sf5-items-locale.cjs');
const root = path.resolve(__dirname, "..", "..");

function verifyHelperCallGraph(program) {
    assert.ok(program);
    function substitute(node, bindings) {
        if (node?.kind === 'ref' && Object.hasOwn(bindings, node.name)) return bindings[node.name];
        if (Array.isArray(node)) return node.map(value => substitute(value, bindings));
        if (!node || typeof node !== 'object') return node;
        return Object.fromEntries(Object.entries(node).map(([key, value]) => [key, substitute(value, bindings)]));
    }
    const typeOf = node => {
        if (node.kind === 'literal') return 'int';
        if (node.kind === 'array') return 'ItemStack[]';
        if (node.kind === 'new' || node.name === 'item') return 'ItemStack';
        if (node.name?.startsWith('SlimefunItems.')) return 'SlimefunItemStack';
        return null;
    };
    function evaluate(node) {
        if (node.kind === 'array') return node.values.map(evaluate);
        if (node.kind === 'literal') return node.value;
        if (node.kind === 'new') return { kind: 'item', id: 'minecraft:' + node.args[0].name.split('.').at(-1).toLowerCase(), qty: 1 };
        if (node.name === 'item') return evaluate(node.receiver);
        if (node.name?.startsWith('SlimefunItems.')) return { kind: 'item', id: 'slimefun:' + node.name.split('.').at(-1), qty: 1 };
        throw new Error('unexpected fixture expression');
    }
    const run = (input, enabled) => resolveRecipeHelpers(input, { evaluate, typeOf, substitute,
        versionBranch: condition => condition.name === 'isAtLeast' ? enabled : null });
    const modern = run(program, true);
    assert.deepEqual(modern.routes.map(row => [row.inputs[0].id, row.output.id, row.seconds]), [
        ['minecraft:stone', 'minecraft:iron_ingot', 4],
        ['slimefun:TIN_CAN', 'slimefun:CHAIN', 8],
        ['minecraft:gold_ingot', 'minecraft:stone', 12]
    ]);
    assert.deepEqual(modern.routes[0].trail.map(edge => edge.method), ['addRecipe', 'forward']);
    assert.deepEqual(modern.routes[1].trail[0].signature, ['int', 'SlimefunItemStack', 'SlimefunItemStack']);
    assert.ok(modern.routes[0].registerSource.endColumn > 0 && modern.routes[0].source.column > 0);
    assert.equal(modern.routes[2].guards[0].selected, true);
    assert.deepEqual(modern.failures.map(row => row.message), [
        '設備 helper 有未確認的執行期條件', '設備 helper 實參型別未確認：addRecipe', '設備 helper 遞迴或超過追蹤深度：loop'
    ]);
    const older = run(program, false);
    assert.equal(older.skipped, 1);
    assert.equal(older.routes.length, 2);
    const ambiguous = structuredClone(program);
    ambiguous.methods.push(ambiguous.methods.find(method => method.name === 'addRecipe' && method.parameters[1].type === 'ItemStack'));
    const result = run(ambiguous, true);
    assert.equal(result.routes.length, 1);
    assert.ok(result.failures.some(row => row.message.includes('overload 無法唯一確認')));
}

function verifyStaticRecipeList(ast) {
    const program = ast.machinePrograms.find(value => value.owner === 'StaticRecipeListFixture');
    const cls = ast.classes.find(value => value.name === program.owner);
    const run = (input, version) => resolveStaticRecipeList(input, cls, {
        versionBranch: () => version,
        evaluate: node => node.kind === 'literal' ? node.value :
            { kind: 'item', id: 'minecraft:' + node.args[0].name.split('.').at(-1).toLowerCase(), qty: 1 }
    });
    const supported = run(program, true);
    assert.deepEqual(supported.routes.map(row => [row.inputs[0].id, row.output.id, row.seconds]), [
        ['minecraft:water_bucket', 'minecraft:bucket', 6], ['minecraft:mud', 'minecraft:clay', 6]
    ]);
    assert.ok(supported.routes.every(route => route.source.line < route.outputSource.line));
    assert.equal(supported.routes[1].guards[0].selected, true);
    assert.deepEqual(supported.pending.map(row => row.message), ['執行期 Tag 成員待確認：Tag.LEAVES']);
    assert.equal(run(program, false).routes.length, 1);
    assert.equal(run(program, null).routes.length, 0);
    const mutated = structuredClone(program);
    const body = mutated.methods.find(method => method.name === 'registerDefaultRecipes').body;
    body.find(statement => statement.kind === 'foreach').body.pop();
    const rejected = run(mutated, true);
    assert.equal(rejected.routes.length, 0);
    assert.match(rejected.pending[0].message, /插入方式未確認/);
}

function listStack(node) {
    if (node?.kind === 'new' && node.type === 'ItemStack')
        return { kind: 'item', id: 'minecraft:' + node.args[0].name.split('.').at(-1).toLowerCase(),
            qty: node.args[1]?.value ?? 1 };
    if (node?.kind === 'new' && node.type === 'SlimefunItemStack')
        return { kind: 'item', id: 'slimefun:' + node.args[0].name.split('.').at(-1), qty: node.args[1]?.value ?? 1 };
    if (node?.kind === 'call' && node.name === 'item') return listStack(node.receiver);
    if (node?.kind === 'call' && node.name === 'stack')
        return { kind: 'item', id: 'minecraft:' + node.args[0].name.split('.').at(-1).toLowerCase(),
            qty: node.args[1]?.value ?? 1 };
    if (node?.kind === 'ref' && node.name.startsWith('SlimefunItems.'))
        return { kind: 'item', id: 'slimefun:' + node.name.split('.').at(-1), qty: 1 };
    throw new Error('未支援的清單堆疊');
}

function verifyMultiBlockRecipeList(ast) {
    const run = (owner, version, mutate) => {
        const copy = structuredClone({ classes: ast.classes, programs: ast.machinePrograms });
        if (mutate) mutate(copy);
        const classes = new Map();
        for (const cls of copy.classes) classes.set(cls.name, classes.has(cls.name) ? null : cls);
        const program = copy.programs.find(value => value.owner === owner);
        assert.ok(program && classes.get(owner));
        return resolveMultiBlockRecipeList(program, classes.get(owner), { classes, programs: copy.programs,
            evaluate: listStack, resolveTag: () => null, substitute: node => node,
            versionBranch: condition => JSON.stringify(condition).includes('isAtLeast') ? version : null });
    };
    const host = copy => copy.programs.find(value => value.owner === 'MultiBlockHostFixture');
    const pairing = copy => host(copy).methods.find(method => method.name === 'load');

    const modern = run('MultiBlockListFixture', true);
    assert.deepEqual(modern.routes.map(route => [route.inputs[0].id, route.inputs[0].qty, route.output.id, route.output.qty]), [
        ['slimefun:IRON_DUST', 1, 'minecraft:iron_ingot', 1],
        ['minecraft:mud', 1, 'minecraft:clay', 1],
        ['slimefun:ALLOY', 2, 'minecraft:stone', 3]
    ]);
    assert.ok(modern.routes.every(route => route.source.line + 1 === route.outputSource.line));
    assert.ok(modern.routes.every(route => route.seconds === undefined));
    assert.equal(modern.routes[1].guards[0].selected, true);
    assert.equal(modern.pending.length, 0);
    assert.deepEqual([modern.list, modern.paired], ['displayRecipes', 'recipes']);
    assert.ok(modern.enabled.condition && modern.pairingSource.line < modern.entry.line);
    assert.equal(run('MultiBlockListFixture', false).routes.length, 2);

    const undecided = run('MultiBlockListFixture', null);
    assert.equal(undecided.routes.length, 2);
    assert.deepEqual(undecided.pending.map(row => row.message), ['清單分支的版本條件待確認，未納入該分支配方']);

    assert.equal(run('MultiBlockSeededFixture', true), null);
    assert.equal(run('MultiBlockHostFixture', true), null);
    assert.equal(run('MultiBlockListFixture', true, copy => {
        host(copy).methods = host(copy).methods.filter(method => method.name !== 'load');
    }), null);
    assert.equal(run('MultiBlockListFixture', true, copy => { pairing(copy).body[2].updates[0].value.value = 1; }), null);
    assert.equal(run('MultiBlockListFixture', true, copy => { pairing(copy).body[2].body[5].whenTrue.reverse(); }), null);
    assert.equal(run('MultiBlockListFixture', true, copy => { pairing(copy).body[2].body.pop(); }), null);
    assert.equal(run('MultiBlockListFixture', true, copy => { pairing(copy).body.splice(1, 1); }), null);
}

test('SF5 multiblock default recipe lists emit per registered instance and feed the ore grinder', () => {
    const base = 'io/github/thebusybiscuit/slimefun5/implementation/';
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'obsf-multiblock-test-'));
    let ast;
    try {
        const output = path.join(temp, 'ast.json');
        const result = spawnSync(process.env.OBSF_JAVA || 'java', ['-Dfile.encoding=UTF-8',
            path.join(root, 'BIO engine/scripts/java/SlimefunAst.java'),
            path.join(root, 'tests/fixtures/slimefun-v1'), output], { encoding: 'utf8', windowsHide: true, timeout: 60000 });
        assert.equal(result.status, 0, result.error?.message || result.stderr);
        ast = JSON.parse(fs.readFileSync(output, 'utf8'));
    } finally { fs.rmSync(temp, { recursive: true, force: true }); }

    const renamed = JSON.parse(JSON.stringify({ classes: ast.classes, machinePrograms: ast.machinePrograms,
        machineRecipeCalls: ast.machineRecipeCalls })
        .replaceAll('MultiBlockListFixture', 'GrindStone')
        .replaceAll('SlimefunFixture.java', base + 'items/multiblocks/GrindStone.java'));
    const ref = name => ({ kind: 'ref', name });
    const registration = (type, id, line) => ({ owner: 'SlimefunItemSetup', method: 'setup',
        source: { file: base + 'setup/SlimefunItemSetup.java', line }, arguments: [ref('plugin')],
        expression: { kind: 'new', type, args: [ref('group'), ref('SlimefunItems.' + id)] } });
    renamed.registrations = [registration('GrindStone', 'GRIND_STONE', 305),
        registration('ElectricOreGrinder', 'ELECTRIC_ORE_GRINDER', 2600)];
    renamed.machineRecipeCalls.push({ owner: 'PostSetup', method: 'loadOreGrinderRecipes',
        source: { file: base + 'setup/PostSetup.java', line: 290 },
        expression: { kind: 'call', name: 'registerMachineRecipe',
            args: [{ kind: 'literal', value: 'ELECTRIC_ORE_GRINDER', literalType: 'STRING_LITERAL' }] } });

    const seen = [];
    const resolved = resolveSF5MachineRecipes(renamed, [], {
        evaluate: listStack, identify: node => 'slimefun:' + node.name.split('.').at(-1),
        substitute: node => node, resolveTag: () => null,
        versionBranch: condition => JSON.stringify(condition).includes('isAtLeast') ? true : null,
        add: value => { seen.push(value); return true; }
    });
    assert.deepEqual(seen.map(row => [row.machineId, row.sourceType, row.inputs[0].id, row.output.id, row.recipeKind]), [
        ['slimefun:GRIND_STONE', 'GRIND_STONE', 'slimefun:IRON_DUST', 'minecraft:iron_ingot', 'machine-default'],
        ['slimefun:ELECTRIC_ORE_GRINDER', 'ELECTRIC_ORE_GRINDER', 'slimefun:IRON_DUST', 'minecraft:iron_ingot', 'machine-inherited'],
        ['slimefun:GRIND_STONE', 'GRIND_STONE', 'minecraft:mud', 'minecraft:clay', 'machine-default'],
        ['slimefun:ELECTRIC_ORE_GRINDER', 'ELECTRIC_ORE_GRINDER', 'minecraft:mud', 'minecraft:clay', 'machine-inherited'],
        ['slimefun:GRIND_STONE', 'GRIND_STONE', 'slimefun:ALLOY', 'minecraft:stone', 'machine-default'],
        ['slimefun:ELECTRIC_ORE_GRINDER', 'ELECTRIC_ORE_GRINDER', 'slimefun:ALLOY', 'minecraft:stone', 'machine-inherited']
    ]);
    assert.equal(resolved.coverage.multiBlockListRecipesAdded, 3);
    assert.equal(resolved.coverage.multiBlockListPendingSections, 0);
    assert.equal(resolved.covered.size, 6);
    assert.equal(resolved.failures.size, 0);
    const evidence = seen[0].evidence;
    assert.ok(evidence.pairingSource.line < evidence.entry.line && evidence.initializer.line < evidence.entry.line);
    assert.deepEqual([evidence.list, evidence.paired], ['displayRecipes', 'recipes']);
    assert.ok(evidence.enabled.condition && !Object.hasOwn(evidence, 'registerSource'));
    assert.ok(seen.every(row => !row.warnings.length));

    const undecided = resolveSF5MachineRecipes(renamed, [], {
        evaluate: listStack, identify: node => 'slimefun:' + node.name.split('.').at(-1),
        substitute: node => node, resolveTag: () => null, versionBranch: () => null,
        add: () => true
    });
    assert.equal(undecided.coverage.multiBlockListRecipesAdded, 2);
    assert.equal(undecided.coverage.multiBlockListPendingSections, 1);
    assert.equal([...undecided.failures.values()].filter(message => message.includes('版本條件待確認')).length, 2);

    const washer = JSON.parse(JSON.stringify({ classes: ast.classes, machinePrograms: ast.machinePrograms,
        machineRecipeCalls: ast.machineRecipeCalls })
        .replaceAll('MultiBlockListFixture', 'OreWasher')
        .replaceAll('SlimefunFixture.java', base + 'items/multiblocks/OreWasher.java'));
    washer.registrations = [registration('OreWasher', 'ORE_WASHER', 305)];
    const gated = resolveSF5MachineRecipes(washer, [], {
        evaluate: listStack, identify: node => 'slimefun:' + node.name.split('.').at(-1),
        substitute: node => node, resolveTag: () => null, machineSemantics: new Set(['ORE_WASHER']),
        versionBranch: condition => JSON.stringify(condition).includes('isAtLeast') ? true : null,
        add: () => assert.fail('機率設備的展示清單不應寫入配方')
    });
    assert.deepEqual([gated.coverage.multiBlockListRecipesAdded, gated.covered.size, gated.failures.size], [0, 0, 6]);
    assert.deepEqual([...new Set(gated.failures.values())],
        ['設備清單僅供展示，須以設備實際執行規則核對機率與副產物']);

    const containerFile = 'me/mrCookieSlime/Slimefun/Objects/SlimefunItem/abstractItems/AContainer.java';
    const literal = value => ({ kind: 'literal', value,
        literalType: typeof value === 'number' ? 'INT_LITERAL' : 'STRING_LITERAL' });
    const containers = ['ElectricIngotFactory', 'ElectricIngotPulverizer'];
    const smeltery = JSON.parse(JSON.stringify({ classes: ast.classes, machinePrograms: ast.machinePrograms,
        machineRecipeCalls: ast.machineRecipeCalls })
        .replaceAll('MultiBlockListFixture', 'Smeltery')
        .replaceAll('SlimefunFixture.java', base + 'items/multiblocks/Smeltery.java'));
    smeltery.classes.push({ name: 'AContainer', source: { file: containerFile } },
        ...containers.map(name => ({ name, extends: 'AContainer',
            source: { file: base + 'items/electric/machines/' + name + '.java' } })));
    smeltery.machinePrograms.push(...containers.map((name, index) => ({
        owner: name, source: { file: base + 'items/electric/machines/' + name + '.java' },
        methods: [{ name: 'getMachineIdentifier', returnType: 'String', parameters: [], static: false,
            body: [{ kind: 'return', value: literal(['ELECTRIC_INGOT_FACTORY', 'ELECTRIC_INGOT_PULVERIZER'][index]) }] }]
    })));
    smeltery.registrations = [registration('Smeltery', 'SMELTERY', 305),
        registration('MakeshiftSmeltery', 'MAKESHIFT_SMELTERY', 306),
        ...containers.map((name, index) => registration(name,
            ['ELECTRIC_INGOT_FACTORY', 'ELECTRIC_INGOT_PULVERIZER'][index], 2601 + index))];
    const dustArg = { values: [{ kind: 'call', name: 'get', receiver: ref('ingredients'), args: [literal(0)] }] };
    const ingotArg = { values: [{ kind: 'unsupported', raw: 'output[0]' }] };
    const postCall = (method, line, name, ...args) => ({ owner: 'PostSetup', method,
        source: { file: base + 'setup/PostSetup.java', line }, expression: { kind: 'call', name, args } });
    smeltery.machineRecipeCalls.push(
        postCall('addSmelteryRecipe', 337, 'registerMachineRecipe', literal('ELECTRIC_INGOT_FACTORY'), literal(8), dustArg, ingotArg),
        postCall('addSmelteryRecipe', 338, 'registerMachineRecipe', literal('ELECTRIC_INGOT_PULVERIZER'), literal(3), ingotArg, dustArg),
        postCall('registerMachineRecipe', 352, 'registerRecipe'));

    const dispatched = [];
    const dust = resolveSF5MachineRecipes(smeltery, [], {
        evaluate: listStack, identify: node => 'slimefun:' + node.name.split('.').at(-1),
        substitute: node => node, resolveTag: () => null, registeredIds: new Set(['slimefun:IRON_DUST']),
        versionBranch: condition => JSON.stringify(condition).includes('isAtLeast') ? true : null,
        configured: () => ({ setterOwner: { file: containerFile },
            settings: ['setCapacity', 'setEnergyConsumption', 'setProcessingSpeed'].map(name => ({ name })) }),
        add: value => { dispatched.push(value); return true; }
    });
    assert.deepEqual(dispatched.filter(row => row.recipeKind === 'machine-inherited')
        .map(row => [row.machineId, row.inputs[0].id, row.output.id]), [
        ['slimefun:MAKESHIFT_SMELTERY', 'slimefun:IRON_DUST', 'minecraft:iron_ingot'],
        ['slimefun:ELECTRIC_INGOT_FACTORY', 'slimefun:IRON_DUST', 'minecraft:iron_ingot'],
        ['slimefun:ELECTRIC_INGOT_PULVERIZER', 'minecraft:iron_ingot', 'slimefun:IRON_DUST']
    ]);
    assert.deepEqual([dust.coverage.dustDispatchSources, dust.coverage.dustDispatchRecipesAdded], [1, 3]);
    const reverse = dispatched.find(row => row.machineId === 'slimefun:ELECTRIC_INGOT_PULVERIZER');
    assert.deepEqual([reverse.evidence.direction, reverse.evidence.seconds], ['reverse', 3]);
    assert.ok(reverse.evidence.originList && reverse.evidence.originPairing &&
        !Object.hasOwn(reverse.evidence, 'originRecipeId'));
});

test('SF5 runtime setting branches preserve both calls as pending with their required value', () => {
    const base = 'io/github/thebusybiscuit/slimefun5/implementation/';
    const containerFile = 'me/mrCookieSlime/Slimefun/Objects/SlimefunItem/abstractItems/AContainer.java';
    const source = { file: base + 'items/electric/machines/SettingMachine.java', line: 1 };
    const ref = name => ({ kind: 'ref', name });
    const literal = value => ({ kind: 'literal', value });
    const rows = [3, 5].map(line => ({
        kind: 'expression', source: { ...source, line },
        expression: { kind: 'call', name: 'registerRecipe', args: [literal(4), ref('input'), ref('output')] }
    }));
    const ast = {
        classes: [{ name: 'AContainer', source: { file: containerFile } }, {
            name: 'SettingMachine', extends: 'AContainer', source,
            fields: [{ name: 'ratio', type: 'ItemSetting<Boolean>', value: {
                kind: 'new', type: 'ItemSetting<>', args: [ref('this'), literal('use-ratio'), literal(false)]
            } }]
        }],
        registrations: [{ source: { file: base + 'setup/SlimefunItemSetup.java' },
            arguments: [ref('plugin')], expression: { kind: 'new', type: 'SettingMachine', args: [ref('group'), ref('stack')] } }],
        machinePrograms: [{ owner: 'SettingMachine', source, methods: [
            { name: 'getMachineIdentifier', returnType: 'String', parameters: [],
                body: [{ kind: 'return', value: literal('SETTING_MACHINE') }] },
            { name: 'registerDefaultRecipes', returnType: 'void', parameters: [], body: [{
                kind: 'if', condition: { kind: 'call', name: 'getValue', receiver: ref('ratio'), args: [] },
                whenTrue: [rows[0]], whenFalse: [rows[1]]
            }] }
        ] }],
        machineRecipeCalls: rows.map(row => ({ owner: 'SettingMachine', method: 'registerDefaultRecipes',
            source: row.source, expression: row.expression }))
    };
    const result = resolveSF5MachineRecipes(ast, [], {
        identify: () => 'slimefun:SETTING_MACHINE',
        configured: () => ({ setterOwner: { file: containerFile },
            settings: ['setCapacity', 'setEnergyConsumption', 'setProcessingSpeed'].map(name => ({ name })) }),
        add: () => assert.fail('runtime settings must remain pending')
    });
    assert.equal(result.covered.size, 0);
    assert.match(result.failures.get(ast.machineRecipeCalls[0]), /use-ratio=true.*false/);
    assert.match(result.failures.get(ast.machineRecipeCalls[1]), /use-ratio=false.*false/);
});

test('SF5 Refinery recognizes direct scalar registrations after a source line shift', () => {
    const base = 'io/github/thebusybiscuit/slimefun5/implementation/';
    const containerFile = 'me/mrCookieSlime/Slimefun/Objects/SlimefunItem/abstractItems/AContainer.java';
    const ref = name => ({ kind: 'ref', name });
    const source = { file: base + 'items/electric/machines/Refinery.java', line: 92 };
    const expression = { kind: 'call', name: 'registerRecipe', receiver: null,
        args: [{ kind: 'literal', value: 40 }, ref('raw'), ref('processed')] };
    const direct = { owner: 'Refinery', method: 'registerDefaultRecipes', source, expression };
    const guarded = { ...direct, source: { ...source, line: 94 } };
    const entry = { name: direct.method, returnType: 'void', parameters: [], body: [
        { kind: 'expression', source, expression },
        { kind: 'if', whenTrue: [{ kind: 'expression', source: guarded.source, expression }], whenFalse: [] }
    ] };
    const ast = {
        classes: [],
        registrations: [{ source: { file: base + 'setup/SlimefunItemSetup.java' }, arguments: [ref('plugin')],
            expression: { kind: 'new', type: 'Refinery', args: [ref('group'), ref('machine')] } }],
        machineRecipeCalls: [direct, guarded],
        machinePrograms: [{ owner: 'Refinery', source, methods: [entry] }]
    };
    const rows = [];
    const result = resolveSF5MachineRecipes(ast, [], {
        identify: () => 'slimefun:REFINERY',
        configured: () => ({ setterOwner: { file: containerFile },
            settings: ['setCapacity', 'setEnergyConsumption', 'setProcessingSpeed'].map(name => ({ name })) }),
        typeOf: node => node.kind === 'literal' ? 'int' : 'SlimefunItemStack',
        evaluate: node => node.value ?? { kind: 'item', id: 'slimefun:' + node.name, qty: 1 },
        add: row => { rows.push(row); return true; }
    });
    assert.deepEqual([...result.covered], [direct]);
    assert.equal(result.coverage.refineryRecipesAdded, 1);
    assert.deepEqual(rows[0].inputs, [{ kind: 'item', id: 'slimefun:raw', qty: 1 }]);
    assert.deepEqual(rows[0].output, { kind: 'item', id: 'slimefun:processed', qty: 1 });
    assert.equal(rows[0].evidence.seconds, 40);
});

test('SF5 dust dispatch uses registered single-input dust and reverses only pulverizer routes', () => {
    const base = 'io/github/thebusybiscuit/slimefun5/implementation/';
    const containerFile = 'me/mrCookieSlime/Slimefun/Objects/SlimefunItem/abstractItems/AContainer.java';
    const ref = name => ({ kind: 'ref', name });
    const literal = value => ({ kind: 'literal', value, literalType: typeof value === 'number' ? 'INT_LITERAL' : 'STRING_LITERAL' });
    const owners = [
        ['Smeltery', 'SMELTERY'], ['MakeshiftSmeltery', 'MAKESHIFT_SMELTERY'],
        ['ElectricIngotFactory', 'ELECTRIC_INGOT_FACTORY'], ['ElectricIngotPulverizer', 'ELECTRIC_INGOT_PULVERIZER']
    ];
    const classes = owners.slice(2).map(([name]) => ({
        name, extends: 'AContainer', source: { file: base + 'items/electric/machines/' + name + '.java' }
    }));
    const registrations = owners.map(([type, id], line) => ({
        source: { file: base + 'setup/SlimefunItemSetup.java', line: line + 1 },
        arguments: [ref('plugin')], expression: { kind: 'new', type, args: [ref('group'), ref(id)] }
    }));
    const call = (method, line, name, ...args) => ({
        owner: 'PostSetup', method, source: { file: base + 'setup/PostSetup.java', line },
        expression: { kind: 'call', name, args }
    });
    const dustArg = { values: [{ kind: 'call', name: 'get', receiver: ref('ingredients'), args: [literal(0)] }] };
    const ingotArg = { values: [{ kind: 'unsupported', raw: 'output[0]' }] };
    const machineRecipeCalls = [
        call('addSmelteryRecipe', 337, 'registerMachineRecipe', literal('ELECTRIC_INGOT_FACTORY'), literal(8), dustArg, ingotArg),
        call('addSmelteryRecipe', 338, 'registerMachineRecipe', literal('ELECTRIC_INGOT_PULVERIZER'), literal(3), ingotArg, dustArg),
        call('registerMachineRecipe', 352, 'registerRecipe')
    ];
    const machinePrograms = classes.map(({ name, source }, index) => ({
        owner: name, source, methods: [{ name: 'getMachineIdentifier', returnType: 'String', parameters: [],
            body: [{ kind: 'return', value: literal(owners[index + 2][1]) }] }]
    }));
    const stack = (id, qty) => ({ kind: 'item', id: 'slimefun:' + id, qty });
    const recipe = (inputs, line) => ({
        recipeId: 'source-' + line, sourceType: 'SMELTERY', machineId: 'slimefun:SMELTERY', slots: inputs, output: 2,
        source: { file: 'Setup.java', line }
    });
    const seen = [];
    const result = resolveSF5MachineRecipes({
        classes: [...classes, { name: 'AContainer', source: { file: containerFile } }],
        registrations, machinePrograms, machineRecipeCalls
    }, [['slimefun:INGOT', recipe([stack('TEST_DUST', 3)], 7)],
        ['slimefun:OTHER', recipe([stack('UNREGISTERED_DUST', 1)], 8)],
        ['slimefun:ALLOY', recipe([stack('TEST_DUST', 1), stack('OTHER', 1)], 9)]], {
        identify: node => 'slimefun:' + node.name,
        configured: () => ({ setterOwner: { file: containerFile },
            settings: ['setCapacity', 'setEnergyConsumption', 'setProcessingSpeed'].map(name => ({ name })) }),
        registeredIds: new Set(['slimefun:TEST_DUST']),
        add: value => { seen.push(value); return true; }
    });
    assert.deepEqual(seen.map(row => [row.machineId, row.inputs[0].id, row.inputs[0].qty, row.output.id, row.output.qty]), [
        ['slimefun:MAKESHIFT_SMELTERY', 'slimefun:TEST_DUST', 3, 'slimefun:INGOT', 2],
        ['slimefun:ELECTRIC_INGOT_FACTORY', 'slimefun:TEST_DUST', 3, 'slimefun:INGOT', 2],
        ['slimefun:ELECTRIC_INGOT_PULVERIZER', 'slimefun:INGOT', 2, 'slimefun:TEST_DUST', 3]
    ]);
    assert.ok(seen.every(row => row.evidence.originRecipeId === 'source-7' && row.deduplicate));
    assert.equal(result.coverage.dustDispatchRecipesAdded, 3);
    assert.equal(result.covered.size, 0);
});

test('JDK AST parses real Java syntax without Bukkit dependencies and preserves IDs, slots, quantities and diagnostics', t => {
    const temp=fs.mkdtempSync(path.join(os.tmpdir(),'obsf-slimefun-test-'));
    t.after(()=>{ assert.equal(path.dirname(temp),path.resolve(os.tmpdir())); assert.ok(path.basename(temp).startsWith('obsf-slimefun-test-')); fs.rmSync(temp,{recursive:true,force:true}); });
    const output=path.join(temp,'ast.json');
    const result=spawnSync(process.env.OBSF_JAVA || 'java',['-Dfile.encoding=UTF-8',path.join(root,'BIO engine/scripts/java/SlimefunAst.java'),path.join(root,'tests/fixtures/slimefun-v1'),output],
        {encoding:'utf8',windowsHide:true,timeout:60000});
    assert.equal(result.status,0,result.error?.message || result.stderr);
    assert.ok(fs.statSync(output).size>0);
    const ast=JSON.parse(fs.readFileSync(output,'utf8'));
    assert.equal(ast.diagnostics.length,0);
    assert.equal(ast.registrations.length,20);
    verifyHelperCallGraph(ast.machinePrograms.find(program => program.owner === 'RecipeHelperFixture'));
    verifyStaticRecipeList(ast);
    verifyMultiBlockRecipeList(ast);
    const local = ast.registrations.find(value => value.expression.name === 'local');
    assert.equal(local.receiverOrigin.initializer.args[3].values[0].args[0].kind, 'conditional');
    assert.equal(ast.registrations.find(value => value.expression.name === 'reassigned').receiverOrigin, undefined);
    const source={repository:'Slimefun/Slimefun4',commit:PINNED_COMMIT};
    const registry=normalizeSlimefunAST(ast,source);
    const sf5 = structuredClone(ast);
    for (const cls of sf5.classes) cls.package = cls.package.replace('.slimefun4', '.slimefun5');
    sf5.classes.find(cls => cls.name === 'SlimefunItems').package = 'io.github.thebusybiscuit.slimefun5.implementation';
    const dust = sf5.classes.find(cls => cls.name === 'SlimefunItems').fields.find(field => field.name === 'IRON_DUST');
    dust.value.args[1] = { kind: 'call', name: 'parseMaterial',
        receiver: { kind: 'ref', name: 'XMaterial.GUNPOWDER' }, args: [] };
    sf5.classes.find(cls => cls.name === 'RecipeType').package = 'io.github.thebusybiscuit.slimefun5.api.recipes';
    const core = sf5.classes.find(cls => cls.name === 'SlimefunItem');
    core.package = 'io.github.thebusybiscuit.slimefun5.api.items';
    sf5.classes.unshift({ ...core, package: 'io.github.thebusybiscuit.slimefun4.api.items', constructors: [] });
    sf5.machineRecipeCalls = [{ owner: 'ExampleMachine', method: 'registerDefaultRecipes',
        expression: { kind: 'call', name: 'registerRecipe' }, source: { file: 'Machine.java', line: 10 } }];
    const sf5Registry = normalizeSlimefunAST(sf5, sourceProfiles.slimefun5);
    assert.equal(sf5Registry.provider_id, 'slimefun5');
    assert.ok(sf5Registry.diagnostics.some(issue => issue.stage === 'INGREDIENTS' && issue.itemId === 'slimefun:LOCAL_ITEM'));
    assert.ok(sf5Registry.diagnostics.some(issue => issue.stage === 'RECEIVER' && issue.expression.name === 'reassigned'));
    const staticOrigin = structuredClone(sf5);
    staticOrigin.registrations.find(value => value.expression.name === 'local')
        .receiverOrigin.initializer.args[3].values[0].args[0].condition =
        { kind: 'literal', literalType: 'BOOLEAN_LITERAL', value: true };
    const localRecipe = normalizeSlimefunAST(staticOrigin, sourceProfiles.slimefun5).items
        .find(item => item.id === 'slimefun:LOCAL_ITEM')?.recipes[0];
    assert.deepEqual(localRecipe?.ingredients, [{ kind: 'item', id: 'minecraft:iron_ingot', qty: 1 }]);
    assert.deepEqual(localRecipe.provenance.receiverOrigin, local.receiverOrigin.source);
    assert.ok(!sf5Registry.diagnostics.some(issue => issue.code === 'SOURCE_CORE_MISSING'));
    assert.ok(sf5Registry.items.find(item => item.id === 'slimefun:CAN')?.recipes[0].ingredients
        .some(ingredient => ingredient.id === 'slimefun:IRON_DUST' && ingredient.qty === 1));
    assert.ok(sf5Registry.diagnostics.some(issue => issue.code === 'MACHINE_RECIPE_CALL_PENDING' && issue.source.line === 10));
    assert.match(renderManifest(sf5Registry), /Machine\.java:10/);
    const machineAst = structuredClone(sf5);
    const implementation = 'io/github/thebusybiscuit/slimefun5/implementation/';
    const ref = name => ({ kind: 'ref', name });
    const number = value => ({ kind: 'literal', value, literalType: 'INT_LITERAL' });
    const array = (...values) => ({ kind: 'array', type: 'ItemStack', values });
    const rgbAst = structuredClone(sf5);
    const chainDefinition = rgbAst.classes.find(cls => cls.name === 'SlimefunItems').fields.find(field => field.name === 'CHAIN');
    const rgb = { kind: 'call', name: 'fromRGB', receiver: ref('Color'), args: [number(112), number(47), number(7)] };
    chainDefinition.value.args[1] = { kind: 'call', name: 'create', receiver: ref('ColoredFireworkStar'), args: [rgb] };
    const parseRgb = () => normalizeSlimefunAST(rgbAst, sourceProfiles.slimefun5, {
        modernMaterialIds: new Set(['minecraft:firework_star'])
    });
    const supportedRgb = parseRgb();
    const rgbRecipe = supportedRgb.items.find(item => item.id === 'slimefun:CHAIN').recipes[0];
    assert.equal(rgbRecipe.output, 8);
    assert.equal(rgbRecipe.slots.length, 9);
    assert.match(rgbRecipe.provenance.output.stackFactorySource.file, /ColoredFireworkStar\.java$/);
    assert.equal(supportedRgb.stats.rgbStackDefinitionsResolved, 1);
    rgb.args[0] = number(256);
    const invalidRgb = parseRgb();
    assert.ok(!invalidRgb.items.some(item => item.id === 'slimefun:CHAIN'));
    assert.ok(invalidRgb.diagnostics.some(issue => issue.constant === 'CHAIN' && issue.code === 'ITEM_DEFINITION_UNRESOLVED'));
    machineAst.classes.find(cls => cls.name === 'SlimefunItems').fields.push(
        ...['CARBON_PRESS', 'CARBON_PRESS_2'].map(name => ({
            ...dust, name, value: { ...dust.value, args: [{ ...dust.value.args[0], value: name }, ...dust.value.args.slice(1)] }
        })));
    machineAst.registrations.push(...['CARBON_PRESS', 'CARBON_PRESS_2'].map((name, index) => ({
        owner: 'SlimefunItemSetup', method: 'setup',
        source: { file: implementation + 'setup/SlimefunItemSetup.java', line: 2601 + index * 7 },
        expression: { kind: 'new', type: 'CarbonPress', args: [ref('group'), ref('SlimefunItems.' + name)] },
        arguments: [ref('plugin')]
    })));
    machineAst.machineRecipeCalls.push({
        owner: 'CarbonPress', method: 'registerDefaultRecipes',
        source: { file: implementation + 'items/electric/machines/CarbonPress.java', line: 31 },
        expression: { kind: 'call', name: 'registerRecipe', args: [
            number(30), array({ kind: 'call', name: 'create', receiver: ref('CustomItemStack'),
                args: [{ kind: 'call', name: 'item', receiver: ref('SlimefunItems.IRON_DUST'), args: [] }, number(4)] }),
            array({ kind: 'new', type: 'ItemStack', args: [ref('Material.IRON_INGOT'), number(2)] })
        ] }
    });
    
    machineAst.classes.find(cls => cls.name === 'SlimefunItems').fields.find(field => field.name === 'IRON_DUST').value.args[1] = ref('Material.GUNPOWDER');
    const machines = normalizeSlimefunAST(machineAst, sourceProfiles.slimefun5);
    const machineRoutes = machines.items.find(item => item.id === 'minecraft:iron_ingot').recipes;
    assert.deepEqual(machineRoutes.map(recipe => recipe.machineId), ['slimefun:CARBON_PRESS', 'slimefun:CARBON_PRESS_2']);
    assert.equal(new Set(machineRoutes.map(recipe => recipe.recipeId)).size, 2);
    assert.ok(machineRoutes.every(recipe => recipe.output === 2 && recipe.ingredients[0].qty === 4 && recipe.source.line === 31));
    assert.equal(machines.stats.resolvedMachineCalls, 1);
    assert.equal(machines.stats.pendingMachineCalls, 1);
    const staticCalls = structuredClone(machineAst);
    const stackOf = material => ({
        kind: 'call', name: 'stack', receiver: ref('MaterialCompat'), args: [ref(material), number(4)]
    });
    staticCalls.machineRecipeCalls.push({
        owner: 'CarbonPress', method: 'registerDefaultRecipes',
        source: { file: implementation + 'items/electric/machines/CarbonPress.java', line: 28 },
        expression: { kind: 'call', name: 'registerRecipe',
            args: [number(15), array(stackOf('XMaterial.CHARCOAL')),
                array({ kind: 'new', type: 'ItemStack', args: [ref('Material.COAL')] })] }
    }, {
        owner: 'CarbonPress', method: 'registerDefaultRecipes',
        source: { file: implementation + 'items/electric/machines/CarbonPress.java', line: 29 },
        expression: { kind: 'call', name: 'registerRecipe',
            args: [number(15), array(stackOf('XMaterial.UNKNOWN_TEST')),
                array({ kind: 'new', type: 'ItemStack', args: [ref('Material.COAL')] })] }
    });
    const materialResult = normalizeSlimefunAST(staticCalls, sourceProfiles.slimefun5, {
        modernMaterialIds: new Set(['minecraft:charcoal'])
    });
    const coalRoutes = materialResult.items.find(item => item.id === 'minecraft:coal').recipes;
    assert.equal(coalRoutes.length, 2);
    assert.ok(coalRoutes.every(recipe => recipe.ingredients[0].id === 'minecraft:charcoal' && recipe.ingredients[0].qty === 4));
    assert.equal(materialResult.stats.resolvedMachineCalls, 2);
    const named = normalizeSlimefunAST(staticCalls, sourceProfiles.slimefun5, {
        modernMaterialIds: new Set(['minecraft:charcoal']),
        modernMaterialNames: new Map([['minecraft:coal', '煤炭'], ['slimefun:CAN', '錯誤來源']])
    });
    assert.equal(named.items.find(item => item.id === 'minecraft:coal').localizedName, '煤炭');
    assert.deepEqual(named.items.find(item => item.id === 'minecraft:coal').recipes, coalRoutes);
    assert.equal(named.items.find(item => item.id === 'minecraft:iron_ingot').localizedName, undefined);
    assert.equal(named.items.find(item => item.id === 'slimefun:CAN').localizedName, undefined);
    assert.equal(named.stats.minecraftNameBackfills, 1);
    assert.ok(materialResult.diagnostics.some(issue => issue.code === 'MACHINE_RECIPE_CALL_PENDING' &&
        issue.source.line === 29 && issue.message.includes('XMaterial.UNKNOWN_TEST')));
    staticCalls.machineRecipeCalls.push({
        owner: 'CarbonPress', method: 'registerDefaultRecipes',
        source: { file: implementation + 'items/electric/machines/CarbonPress.java', line: 30 },
        expression: { kind: 'call', name: 'registerRecipe', args: [
            number(15), array({ kind: 'new', type: 'ItemStack', args: [ref('Material.WATER_BUCKET')] }),
            array(...['BUCKET', 'ICE'].map(name => ({ kind: 'new', type: 'ItemStack', args: [ref('Material.' + name)] })))
        ] }
    });
    const multiOutput = normalizeSlimefunAST(staticCalls, sourceProfiles.slimefun5);
    assert.deepEqual(multiOutput.multiOutputMachineEvidence[0].outputs,
        [{ id: 'minecraft:bucket', qty: 1 }, { id: 'minecraft:ice', qty: 1 }]);
    assert.equal(multiOutput.stats.resolvedMachineCalls, 1);
    assert.ok(multiOutput.diagnostics.some(issue => issue.code === 'MACHINE_RECIPE_CALL_PENDING' && issue.source.line === 30));
    assert.ok(!multiOutput.items.some(item => ['minecraft:bucket', 'minecraft:ice'].includes(item.id)));
    const localizedNames = readSF5ItemNames('CAN:\n  name: "&6罐頭"\nTIN_CAN:\n  name: "&c另一個 ID"\nIRON_DUST:\n  name: "鐵粉"\n');
    const localized = normalizeSlimefunAST(sf5, sourceProfiles.slimefun5, { localizedNames });
    const localizedCan = localized.items.find(item => item.id === 'slimefun:CAN');
    assert.equal(localizedCan.localizedName, '罐頭');
    assert.equal(localizedCan.recipes[0].ingredients.find(value => value.id === 'slimefun:IRON_DUST').name, '鐵粉');
    assert.equal(localized.stats.localizedItems, 1);
    assert.throws(() => readSF5ItemNames('CAN:\n  name: "甲"\nCAN:\n  name: "乙"\n'), /ID 重複/);
    const ambiguous = structuredClone(sf5);
    ambiguous.classes.push({ ...core });
    assert.ok(normalizeSlimefunAST(ambiguous, sourceProfiles.slimefun5).diagnostics
        .some(issue => issue.code === 'SOURCE_CORE_MISSING' && issue.candidates.length === 3));
    const can=registry.items.find(value=>value.id==='slimefun:CAN');
    assert.ok(can);
    assert.equal(can.javaConstant,'TIN_CAN');
    assert.equal(registry.items.some(value=>value.id==='slimefun:TIN_CAN'),false);
    assert.equal(can.recipes[0].slots.length,9);
    assert.equal(can.recipes[0].slots[1],null);
    assert.deepEqual(can.recipes[0].ingredients,[{kind:'item',id:'minecraft:iron_ingot',qty:4},{kind:'item',id:'slimefun:IRON_DUST',qty:1}]);
    assert.equal(can.recipes.length,2);
    assert.equal(can.recipes[0].status,'REVIEW');
    assert.equal(can.recipes[0].layout,'unknown');
    assert.equal(can.recipes[0].provenance.output.basis,'PROVEN_DEFAULT');
    const chain=registry.items.find(value=>value.id==='slimefun:CHAIN').recipes[0];
    assert.equal(chain.output,8);
    assert.equal(chain.provenance.output.basis,'EXPLICIT');
    const alloy=registry.items.find(value=>value.id==='slimefun:ALLOY').recipes[0];
    assert.equal(alloy.resolvedFrom,'inherited-constructor');
    assert.equal(alloy.ingredients[0].qty,2);
    assert.ok(registry.diagnostics.some(value=>value.stage==='SUBCLASS_BEHAVIOR' &&
        value.itemId==='slimefun:ALLOY' && value.status==='REVIEW'));
    assert.ok(registry.diagnostics.some(value=>/IF/.test(value.message)));
    const potion=registry.items.find(value=>value.id==='slimefun:POTION');
    assert.equal(potion.name,can.name);
    assert.equal(potion.recipes.length,1);
    assert.equal(potion.recipes[0].additionalSources.length,1);
    assert.equal(potion.recipes[0].ingredients[0].qty,2);
    assert.equal(potion.recipes[0].provenance.constructors.length,5);
    assert.ok(potion.recipes[0].provenance.identity.source.line>0);
    assert.ok(registry.diagnostics.some(value=>value.stage==='CONSTRUCTOR' && /委派循環/.test(value.message)));
    assert.ok(registry.diagnostics.some(value=>value.stage==='CONSTRUCTOR' && /overload.*AmbiguousItem/.test(value.message)));
    const legacy=registry.items.find(value=>value.id==='slimefun:LEGACY_ID').recipes[0];
    assert.equal(legacy.output,3);
    assert.equal(legacy.provenance.identity.basis,'constructor-id-argument');
    assert.ok(registry.diagnostics.some(value=>value.itemId==='slimefun:UNKNOWN_AMOUNT' &&
        value.stage==='OUTPUT' && value.outputEvidence.basis==='UNRESOLVED'));
    assert.equal(registry.items.some(value=>value.id==='slimefun:UNKNOWN_AMOUNT'),false);
    assert.equal(registry.items.find(value=>value.id==='slimefun:DIRECT_ID').recipes[0].status,'SPECIAL');
    assert.ok(registry.diagnostics.some(value=>value.itemId==='slimefun:PLASTIC_SHEET' &&
        value.stage==='MACHINE_SEMANTICS' && value.recipeType==='HEATED_PRESSURE_CHAMBER'));
    assert.equal(registry.items.some(value=>value.id==='slimefun:PLASTIC_SHEET'),false);
    const portable=registry.items.find(value=>value.id==='slimefun:PORTABLE').recipes[0];
    assert.equal(portable.status,'REVIEW');
    assert.equal(portable.output,1);
    assert.equal(portable.ingredients[0].qty,2);
    assert.ok(portable.provenance.handlerHooks[0].hook.line>0);
    assert.ok(portable.provenance.handlerHooks[0].callback.line>0);
    assert.ok(registry.diagnostics.some(value=>value.itemId==='slimefun:EAGER' &&
        value.stage==='SUBCLASS_BEHAVIOR'));
    assert.equal(registry.items.some(value=>value.id==='slimefun:EAGER'),false);
    for (const id of ['PLACEMENT', 'BOW_FIXTURE']) {
        const recipe=registry.items.find(value=>value.id==='slimefun:'+id).recipes[0];
        assert.equal(recipe.status,'REVIEW');
        assert.equal(recipe.provenance.handlerHooks.length,1);
    }
    assert.ok(can.recipes[0].source.line>0);
    assert.equal(normalizeSlimefunAST(ast,source).registryFingerprint,registry.registryFingerprint);
    assert.match(renderManifest(registry),/TIN_CAN|CAN/);
    assert.match(renderManifest(registry),new RegExp(PINNED_COMMIT));
    assert.throws(()=>normalizeSlimefunAST(ast,{...source,commit:'other'}),/commit/);
    assert.equal(fs.existsSync(path.join(temp,'CAN.md')),false);
});

test('SF5 Tag loop expansion resolves AutoDrier and ElectrifiedCrucible with version evidence and deduplication', t => {
    const base = 'io/github/thebusybiscuit/slimefun5/implementation/';
    const containerFile = 'me/mrCookieSlime/Slimefun/Objects/SlimefunItem/abstractItems/AContainer.java';
    const ref = name => ({ kind: 'ref', name });
    const literal = value => ({ kind: 'literal', value, literalType: typeof value === 'number' ? 'INT_LITERAL' : 'STRING_LITERAL' });
    const stack = (mat, qty) => ({ kind: 'new', type: 'ItemStack', anonymous: false,
        args: qty == null ? [mat] : [mat, literal(qty)] });
    const configure = (expr, line) => ['setCapacity', 'setEnergyConsumption', 'setProcessingSpeed'].reduce(
        (receiver, name) => ({ kind: 'call', name, receiver, args: [literal(10)], source: { file: base + 'setup/SlimefunItemSetup.java', line } }),
        expr);
    const ast = {
        schema: 'OB-SF Java AST V1',
        files: 4,
        classes: [
            { name: 'SlimefunItems', package: 'io.github.thebusybiscuit.slimefun5.implementation',
                source: { file: base + 'SlimefunItems.java', line: 1 },
                fields: ['AUTO_DRIER', 'ELECTRIFIED_CRUCIBLE', 'ELECTRIFIED_CRUCIBLE_2'].map((name, i) => ({
                    name, type: 'SlimefunItemStack', modifiers: 'public static final',
                    value: { kind: 'new', type: 'SlimefunItemStack', anonymous: false, args: [literal(name), stack(ref('Material.FURNACE'))] },
                    source: { file: base + 'SlimefunItems.java', line: 10 + i }
                })) },
            { name: 'SlimefunItem', package: 'io.github.thebusybiscuit.slimefun5.api.items', source: { file: 'SlimefunItem.java', line: 1 }, fields: [] },
            { name: 'RecipeType', package: 'io.github.thebusybiscuit.slimefun5.api.recipes', source: { file: 'RecipeType.java', line: 1 }, fields: [] },
            { name: 'AContainer', package: 'me.mrCookieSlime.Slimefun.Objects.SlimefunItem.abstractItems',
                source: { file: containerFile, line: 1 }, fields: [], recipeOverrides: [] },
            { name: 'AutoDrier', package: base + 'items/electric/machines', extends: 'AContainer',
                source: { file: base + 'items/electric/machines/AutoDrier.java', line: 33 },
                fields: [{ name: 'recipeList', type: 'List<ItemStack>', modifiers: 'private', source: { file: base + 'items/electric/machines/AutoDrier.java', line: 35 } }] },
            { name: 'ElectrifiedCrucible', package: base + 'items/electric/machines', extends: 'AContainer',
                source: { file: base + 'items/electric/machines/ElectrifiedCrucible.java', line: 18 }, fields: [] }
        ],
        registrations: [
            { method: 'register', owner: 'SlimefunItemSetup', source: { file: base + 'setup/SlimefunItemSetup.java', line: 100 },
                expression: configure({ kind: 'new', type: 'AutoDrier', anonymous: false, args: [ref('g'), ref('SlimefunItems.AUTO_DRIER'), ref('RecipeType.ENHANCED_CRAFTING_TABLE'), { kind: 'array', type: 'ItemStack', values: [] }] }, 100),
                arguments: [ref('plugin')] },
            { method: 'register', owner: 'SlimefunItemSetup', source: { file: base + 'setup/SlimefunItemSetup.java', line: 110 },
                expression: configure({ kind: 'new', type: 'ElectrifiedCrucible', anonymous: false, args: [ref('g'), ref('SlimefunItems.ELECTRIFIED_CRUCIBLE'), ref('RecipeType.ENHANCED_CRAFTING_TABLE'), { kind: 'array', type: 'ItemStack', values: [] }] }, 110),
                arguments: [ref('plugin')] },
            { method: 'register', owner: 'SlimefunItemSetup', source: { file: base + 'setup/SlimefunItemSetup.java', line: 120 },
                expression: configure({ kind: 'new', type: 'ElectrifiedCrucible', anonymous: false, args: [ref('g'), ref('SlimefunItems.ELECTRIFIED_CRUCIBLE_2'), ref('RecipeType.ENHANCED_CRAFTING_TABLE'), { kind: 'array', type: 'ItemStack', values: [] }] }, 120),
                arguments: [ref('plugin')] }
        ],
        machineRecipeCalls: [
            { owner: 'AutoDrier', method: 'registerDefaultRecipes', source: { file: base + 'items/electric/machines/AutoDrier.java', line: 104 },
                expression: { kind: 'call', name: 'registerRecipe', receiver: null, args: [literal(6), ref('a'), ref('b')] } },
            { owner: 'ElectrifiedCrucible', method: 'registerDefaultRecipes', source: { file: base + 'items/electric/machines/ElectrifiedCrucible.java', line: 29 },
                expression: { kind: 'call', name: 'registerRecipe', receiver: null, args: [literal(8), { kind: 'array', type: 'ItemStack', values: [stack(ref('Material.BUCKET')), stack(ref('Material.TERRACOTTA'), 12)] }, { kind: 'array', type: 'ItemStack', values: [stack(ref('Material.LAVA_BUCKET'))] }] } },
            { owner: 'ElectrifiedCrucible', method: 'registerDefaultRecipes', source: { file: base + 'items/electric/machines/ElectrifiedCrucible.java', line: 33 },
                expression: { kind: 'call', name: 'registerRecipe', receiver: null, args: [literal(8), { kind: 'array', type: 'ItemStack', values: [stack(ref('Material.BUCKET')), stack(ref('terracotta'), 12)] }, { kind: 'array', type: 'ItemStack', values: [stack(ref('Material.LAVA_BUCKET'))] }] } },
            { owner: 'ElectrifiedCrucible', method: 'registerDefaultRecipes', source: { file: base + 'items/electric/machines/ElectrifiedCrucible.java', line: 37 },
                expression: { kind: 'call', name: 'registerRecipe', receiver: null, args: [literal(10), { kind: 'array', type: 'ItemStack', values: [stack(ref('Material.BUCKET')), stack(ref('leaves'), 16)] }, { kind: 'array', type: 'ItemStack', values: [stack(ref('Material.WATER_BUCKET'))] }] } }
        ],
        machinePrograms: [
            { owner: 'AutoDrier', source: { file: base + 'items/electric/machines/AutoDrier.java', line: 33 },
                imports: ['java.util.ArrayList'],
                methods: [
                    { name: 'getMachineIdentifier', returnType: 'String', static: false, parameters: [], body: [{ kind: 'return', value: literal('AUTO_DRIER') }], source: { file: base + 'items/electric/machines/AutoDrier.java', line: 119 } },
                    { name: 'registerDefaultRecipes', returnType: 'void', static: false, parameters: [], source: { file: base + 'items/electric/machines/AutoDrier.java', line: 43 },
                        body: [
                            { kind: 'expression', expression: { kind: 'assignment', target: 'recipeList', value: { kind: 'new', type: 'ArrayList<>', anonymous: false, args: [] } }, source: { file: base + 'items/electric/machines/AutoDrier.java', line: 44 } },
                            { kind: 'foreach', variable: { kind: 'variable', name: 'sapling', type: 'Material' },
                                iterable: { kind: 'call', name: 'getValues', receiver: ref('Tag.SAPLINGS'), args: [] },
                                body: [
                                    { kind: 'expression', expression: { kind: 'call', name: 'add', receiver: ref('recipeList'), args: [stack(ref('sapling'))] }, source: { file: base + 'items/electric/machines/AutoDrier.java', line: 93 } },
                                    { kind: 'expression', expression: { kind: 'call', name: 'add', receiver: ref('recipeList'), args: [stack(ref('Material.STICK'), 2)] }, source: { file: base + 'items/electric/machines/AutoDrier.java', line: 94 } }
                                ],
                                source: { file: base + 'items/electric/machines/AutoDrier.java', line: 92 } },
                            { kind: 'foreach', variable: { kind: 'variable', name: 'leaves', type: 'Material' },
                                iterable: { kind: 'call', name: 'getValues', receiver: ref('Tag.LEAVES'), args: [] },
                                body: [
                                    { kind: 'expression', expression: { kind: 'call', name: 'add', receiver: ref('recipeList'), args: [stack(ref('leaves'))] }, source: { file: base + 'items/electric/machines/AutoDrier.java', line: 98 } },
                                    { kind: 'expression', expression: { kind: 'call', name: 'add', receiver: ref('recipeList'), args: [stack(ref('Material.STICK'))] }, source: { file: base + 'items/electric/machines/AutoDrier.java', line: 99 } }
                                ],
                                source: { file: base + 'items/electric/machines/AutoDrier.java', line: 97 } },
                            { kind: 'for', initializers: [{ kind: 'variable', name: 'i', type: 'int', value: literal(0) }],
                                condition: { kind: 'binary', operator: 'LESS_THAN', left: ref('i'), right: { kind: 'call', name: 'size', receiver: ref('recipeList'), args: [] } },
                                updates: [{ kind: 'compound', operator: 'PLUS_ASSIGNMENT', target: ref('i'), value: literal(2) }],
                                body: [{ kind: 'expression', expression: { kind: 'call', name: 'registerRecipe', receiver: null,
                                    args: [literal(6), { kind: 'call', name: 'get', receiver: ref('recipeList'), args: [ref('i')] }, { kind: 'call', name: 'get', receiver: ref('recipeList'), args: [{ kind: 'binary', operator: 'PLUS', left: ref('i'), right: literal(1) }] }] },
                                    source: { file: base + 'items/electric/machines/AutoDrier.java', line: 104 } }],
                                source: { file: base + 'items/electric/machines/AutoDrier.java', line: 103 } }
                        ] }
                ] },
            { owner: 'ElectrifiedCrucible', source: { file: base + 'items/electric/machines/ElectrifiedCrucible.java', line: 18 },
                imports: [],
                methods: [
                    { name: 'getMachineIdentifier', returnType: 'String', static: false, parameters: [], body: [{ kind: 'return', value: literal('ELECTRIFIED_CRUCIBLE') }], source: { file: base + 'items/electric/machines/ElectrifiedCrucible.java', line: 51 } },
                    { name: 'registerDefaultRecipes', returnType: 'void', static: false, parameters: [], source: { file: base + 'items/electric/machines/ElectrifiedCrucible.java', line: 25 },
                        body: [
                            { kind: 'foreach', variable: { kind: 'variable', name: 'terracotta', type: 'Material' },
                                iterable: { kind: 'call', name: 'getValues', receiver: ref('SlimefunTag.TERRACOTTA'), args: [] },
                                body: [{ kind: 'expression', expression: { kind: 'call', name: 'registerRecipe', receiver: null,
                                    args: [literal(8), { kind: 'array', type: 'ItemStack', values: [stack(ref('Material.BUCKET')), stack(ref('terracotta'), 12)] }, { kind: 'array', type: 'ItemStack', values: [stack(ref('Material.LAVA_BUCKET'))] }] },
                                    source: { file: base + 'items/electric/machines/ElectrifiedCrucible.java', line: 33 } }],
                                source: { file: base + 'items/electric/machines/ElectrifiedCrucible.java', line: 32 } },
                            { kind: 'foreach', variable: { kind: 'variable', name: 'leaves', type: 'Material' },
                                iterable: { kind: 'call', name: 'getValues', receiver: ref('Tag.LEAVES'), args: [] },
                                body: [{ kind: 'expression', expression: { kind: 'call', name: 'registerRecipe', receiver: null,
                                    args: [literal(10), { kind: 'array', type: 'ItemStack', values: [stack(ref('Material.BUCKET')), stack(ref('leaves'), 16)] }, { kind: 'array', type: 'ItemStack', values: [stack(ref('Material.WATER_BUCKET'))] }] },
                                    source: { file: base + 'items/electric/machines/ElectrifiedCrucible.java', line: 37 } }],
                                source: { file: base + 'items/electric/machines/ElectrifiedCrucible.java', line: 36 } }
                        ] }
                ] }
        ],
        diagnostics: []
    };
    const modernMaterialIds = new Set([
        'minecraft:stick', 'minecraft:bucket', 'minecraft:lava_bucket', 'minecraft:water_bucket',
        'minecraft:oak_sapling', 'minecraft:spruce_sapling', 'minecraft:oak_leaves',
        'minecraft:terracotta', 'minecraft:white_terracotta'
    ]);
    const tagDefinitions = {
        vanillaBlocks: {
            saplings: { values: ['minecraft:oak_sapling', 'minecraft:spruce_sapling'], file: 'tags/block/saplings.json', sha256: 'sha-sap' },
            leaves: { values: ['minecraft:oak_leaves'], file: 'tags/block/leaves.json', sha256: 'sha-leaf' }
        },
        slimefunTags: {
            TERRACOTTA: { values: ['minecraft:terracotta', 'minecraft:white_terracotta'], file: 'core/src/main/resources/tags/terracotta.json', sha256: 'sha-terra' }
        }
    };
    const resolved = normalizeSlimefunAST(ast, sourceProfiles.slimefun5, {
        minecraftVersion: '1.21.11', modernMaterialIds, tagDefinitions
    });
    assert.equal(resolved.stats.pendingMachineCalls, 0);
    assert.equal(resolved.stats.resolvedMachineCalls, 4);
    assert.equal(resolved.stats.staticListRecipesAdded, 3);
    assert.equal(resolved.stats.tagLoopRecipesAdded, 4);
    assert.equal(resolved.stats.machineDuplicateCandidates, 2);
    assert.equal(resolved.items.find(i => i.id === 'minecraft:stick').recipes.length, 3);
    assert.equal(resolved.items.find(i => i.id === 'minecraft:lava_bucket').recipes.length, 4);
    assert.equal(resolved.items.find(i => i.id === 'minecraft:water_bucket').recipes.length, 2);
    assert.deepEqual(Object.keys(resolved.tagSources).sort(), ['SlimefunTag.TERRACOTTA', 'Tag.LEAVES', 'Tag.SAPLINGS']);

    const unversioned = normalizeSlimefunAST(ast, sourceProfiles.slimefun5, { modernMaterialIds, tagDefinitions });
    assert.equal(unversioned.stats.pendingMachineCalls, 3);
    assert.equal(unversioned.stats.tagLoopRecipesAdded, 0);

    const legacyVersion = normalizeSlimefunAST(ast, sourceProfiles.slimefun5, { minecraftVersion: '1.12.2', tagDefinitions });
    assert.equal(legacyVersion.stats.pendingMachineCalls, 3);

    const unknownMember = normalizeSlimefunAST(ast, sourceProfiles.slimefun5, {
        minecraftVersion: '1.21.11', modernMaterialIds,
        tagDefinitions: { ...tagDefinitions, vanillaBlocks: { ...tagDefinitions.vanillaBlocks, leaves: { values: ['#minecraft:oak_logs'] } } }
    });
    assert.equal(unknownMember.stats.pendingMachineCalls, 2);

    const runs = path.join(root, '開發資料/review/parser-runs');
    fs.mkdirSync(runs, { recursive: true });
    const fixture = fs.mkdtempSync(path.join(fs.realpathSync(runs), 'sf5-from-run-test-'));
    t.after(() => fs.rmSync(fixture, { recursive: true, force: true }));
    const output = path.join(fixture, 'reused');
    const language = path.join(fixture, 'zh_tw.json');
    const locale = path.join(fixture, 'items.yml');
    const localeText = 'ELECTRIFIED_CRUCIBLE:\n  name: "電力坩堝"\n';
    const modernMaterialNames = new Map([...modernMaterialIds].map(id => [id, id.slice('minecraft:'.length)]));
    const hash = text => createHash('sha256').update(text).digest('hex');
    fs.writeFileSync(language, JSON.stringify(Object.fromEntries([...modernMaterialNames].map(([id, name]) =>
        ['block.minecraft.' + id.slice('minecraft:'.length), name]))));
    fs.writeFileSync(locale, localeText);
    fs.mkdirSync(path.join(fixture, 'tags/block'), { recursive: true });
    for (const [name, tag] of Object.entries(tagDefinitions.vanillaBlocks)) {
        const bytes = JSON.stringify({ values: tag.values });
        fs.writeFileSync(path.join(fixture, tag.file), bytes);
        tag.sha256 = hash(bytes);
    }
    const sf5ResourceTags = tagDefinitions.slimefunTags;
    const terracotta = sf5ResourceTags.TERRACOTTA;
    terracotta.commit = sourceProfiles.slimefun5.commit;
    terracotta.sha256 = hash(JSON.stringify({ values: terracotta.values }));
    const reusableAST = { ...ast, subclassEffectsVersion: 1, classes: ast.classes.map(cls => ({
        ...cls, methods: [], initializerEffects: [],
        constructors: (cls.constructors || []).map(ctor => ({ ...ctor, effects: [] }))
    })) };
    reusableAST.classes[0].constructors.push({ params: [], body: [], effects: [] });
    reusableAST.classes[0].methods.push({ name: 'fixture', params: [], effects: [], delegatesToSuper: false });
    const expected = normalizeSlimefunAST(reusableAST, sourceProfiles.slimefun5, {
        minecraftVersion: '1.21.11', modernMaterialIds, modernMaterialNames,
        localizedNames: readSF5ItemNames(localeText), tagDefinitions
    });
    const astBytes = JSON.stringify(reusableAST);
    fs.writeFileSync(path.join(fixture, 'Java AST.json'), astBytes);
    const previous = { ...expected, astSHA256: hash(astBytes) };
    const run = registry => {
        fs.writeFileSync(path.join(fixture, 'Normalized Recipes.json'), JSON.stringify(registry));
        return spawnSync(process.execPath, [path.join(root, 'BIO engine/scripts/ob-cli.cjs'), 'parse',
            '--from-run=' + fixture, '--output=' + output, '--minecraft-version=1.21.11',
            '--minecraft-language=' + language, '--locale-file=' + locale], { encoding: 'utf8', windowsHide: true });
    };
    const missing = run(previous);
    assert.equal(missing.status, 1, missing.stderr);
    assert.match(missing.stderr, /缺少 SF5 Resource Tags 快照/);
    const complete = { ...previous, sf5ResourceTags, sf5ResourceTagsSHA256: hash(JSON.stringify(sf5ResourceTags)) };
    const wrongCommit = run({ ...complete, source: { ...complete.source, commit: 'unlocked' } });
    assert.equal(wrongCommit.status, 1, wrongCommit.stderr);
    assert.match(wrongCommit.stderr, /來源與 Parser 支援版本不符/);
    const wrongAST = run({ ...complete, astSHA256: hash(astBytes + '\n') });
    assert.equal(wrongAST.status, 1, wrongAST.stderr);
    assert.match(wrongAST.stderr, /Java AST 與原批次紀錄不符/);
    for (const strip of [
        copy => { delete copy.subclassEffectsVersion; },
        copy => { delete copy.classes[0].methods; },
        copy => { delete copy.classes[0].initializerEffects; },
        copy => { delete copy.classes[0].constructors[0].effects; },
        copy => { delete copy.classes[0].methods[0].effects; },
        copy => { delete copy.classes[0].methods[0].delegatesToSuper; }
    ]) {
        const incomplete = structuredClone(reusableAST);
        strip(incomplete);
        const incompleteBytes = JSON.stringify(incomplete);
        fs.writeFileSync(path.join(fixture, 'Java AST.json'), incompleteBytes);
        const rejected = run({ ...complete, astSHA256: hash(incompleteBytes) });
        assert.equal(rejected.status, 1, rejected.stderr);
        assert.match(rejected.stderr, /缺少 SF5 子類別效果結構/);
    }
    fs.writeFileSync(path.join(fixture, 'Java AST.json'), astBytes);
    const corrupt = structuredClone(complete);
    corrupt.sf5ResourceTags.TERRACOTTA.values.pop();
    const invalid = run(corrupt);
    assert.equal(invalid.status, 1, invalid.stderr);
    assert.match(invalid.stderr, /SF5 Resource Tags 快照與原批次紀錄不符/);
    assert.equal(fs.existsSync(output), false);
    const reused = run(complete);
    assert.equal(reused.status, 0, reused.stderr || reused.stdout);
    assert.equal(fs.readFileSync(path.join(output, 'Java AST.json'), 'utf8'), astBytes);
    const actual = JSON.parse(fs.readFileSync(path.join(output, 'Normalized Recipes.json'), 'utf8'));
    for (const [field, value] of Object.entries(JSON.parse(JSON.stringify(expected))))
        assert.deepEqual(actual[field], value, field);
    assert.deepEqual(actual.sf5ResourceTags, sf5ResourceTags);
    assert.equal(actual.sf5ResourceTagsSHA256, complete.sf5ResourceTagsSHA256);
});
