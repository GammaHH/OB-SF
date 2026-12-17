const test = require('node:test');
const assert = require('node:assert/strict');
const { resolveSF5MachineRecipes } = require('../../BIO engine/BIO 相關模組/Slimefun解析器模塊/sf5_machine_recipes');
const { absorbDuplicateWarnings } = require('../../BIO engine/BIO 相關模組/Slimefun解析器模塊/sf5_recipe_helpers');

const base = 'io/github/thebusybiscuit/slimefun5/implementation/';
const setupFile = base + 'setup/SlimefunItemSetup.java';
const postSetupFile = base + 'setup/PostSetup.java';
const ref = name => ({ kind: 'ref', name });
const literal = value => ({ kind: 'literal', value,
    literalType: typeof value === 'number' ? 'INT_LITERAL' : 'STRING_LITERAL' });
const registration = (type, id, line) => ({ owner: 'SlimefunItemSetup', method: 'setup',
    source: { file: setupFile, line }, arguments: [ref('plugin')],
    expression: { kind: 'new', type, args: [ref('group'), ref('SlimefunItems.' + id)] } });
const postCall = (method, line, identifier) => ({ owner: 'PostSetup', method,
    source: { file: postSetupFile, line },
    expression: { kind: 'call', name: 'registerMachineRecipe', args: [literal(identifier)] } });
const item = (id, qty = 1) => ({ kind: 'item', id, qty });
const sfId = name => 'slimefun:' + name;
const recipe = (sourceType, slots, output, line) => ({ sourceType, machineId: 'slimefun:' + sourceType, slots,
    output, source: { file: setupFile, line }, recipeId: 'recipe-' + sourceType + '-' + line,
    status: 'REVIEW', recipeKind: 'registration', provenance: {},
    warnings: ['配方 layout 語意待人工確認；保留原始 slots'] });
const nine = first => [...(Array.isArray(first) ? first : [first]), ...Array(9).fill(null)].slice(0, 9);

function astFor(...rows) {
    return { classes: [], machinePrograms: [], machineRecipeCalls: rows.filter(row => row.owner === 'PostSetup'),
        registrations: rows.filter(row => row.owner === 'SlimefunItemSetup') };
}
function run(ast, registered, extra = {}) {
    const seen = [];
    const added = new Set();
    const result = resolveSF5MachineRecipes(ast, registered, {
        evaluate: () => { throw new Error('unused'); },
        identify: node => 'slimefun:' + node.name.split('.').at(-1),
        substitute: node => node, resolveTag: () => null, versionBranch: () => null,
        registeredIds: new Set(extra.registeredIds || []),
        add: value => {
            if (value.deduplicate) {
                const key = JSON.stringify([value.machineId, value.inputs.map(row => [row.id, row.qty]), value.output.id, value.output.qty]);
                if (added.has(key)) return false;
                added.add(key);
            }
            seen.push(value);
            return true;
        }
    });
    return { seen, result };
}
const summarize = rows => rows.map(row => [row.machineId, row.inputs.map(stack => stack.id + 'x' + stack.qty).join('+'),
    row.output.id + 'x' + row.output.qty, row.recipeKind]);

const grinderAst = (...extra) => astFor(registration('GrindStone', 'GRIND_STONE', 305),
    registration('OreCrusher', 'ORE_CRUSHER', 306), registration('ElectricOreGrinder', 'ELECTRIC_ORE_GRINDER', 2600),
    postCall('loadOreGrinderRecipes', 290, 'ELECTRIC_ORE_GRINDER'), ...extra);

test('F01: RecipeType-registered GrindStone/OreCrusher recipes are forwarded to the ElectricOreGrinder', () => {
    const registered = [
        [sfId('CRUSHED_ORE'), recipe('ORE_CRUSHER', nine(item(sfId('SIFTED_ORE'))), 1, 1000)],
        [sfId('SULFATE'), recipe('ORE_CRUSHER', nine(item('minecraft:netherrack', 16)), 1, 618)],
        [sfId('WHEAT_FLOUR'), recipe('GRIND_STONE', nine(item('minecraft:wheat')), 1, 626)]
    ];
    const { seen, result } = run(grinderAst(), registered);
    assert.deepEqual(summarize(seen), [
        ['slimefun:ELECTRIC_ORE_GRINDER', 'slimefun:SIFTED_OREx1', 'slimefun:CRUSHED_OREx1', 'machine-inherited'],
        ['slimefun:ELECTRIC_ORE_GRINDER', 'minecraft:netherrackx16', 'slimefun:SULFATEx1', 'machine-inherited'],
        ['slimefun:ELECTRIC_ORE_GRINDER', 'minecraft:wheatx1', 'slimefun:WHEAT_FLOURx1', 'machine-inherited']
    ]);
    for (const row of seen) {
        assert.equal(row.sourceType, 'ELECTRIC_ORE_GRINDER');
        assert.equal(row.deduplicate, true, 'duplicate routes must be rejected by the registry');
        assert.ok(row.warnings.length > 0, 'ordering/enabled-state limits must stay visible');
        assert.ok(row.warnings.some(text => /順序/.test(text)));
        assert.ok(row.additionalSources.some(source => source.line === 290 && source.file === postSetupFile));
        assert.ok(row.evidence.registration.line >= 618 && row.evidence.sourceMachine);
    }
    assert.equal(seen[0].source.line, 1000);
    assert.equal(result.coverage.grinderRegistrationRecipesAdded, 3);
});

test('F01: a route already forwarded from the multiblock display list is not forwarded twice', () => {
    const registered = [[sfId('WHEAT_FLOUR'), recipe('GRIND_STONE', nine(item('minecraft:wheat')), 1, 626)],
        [sfId('WHEAT_FLOUR'), recipe('ORE_CRUSHER', nine(item('minecraft:wheat')), 1, 700)]];
    const { seen } = run(grinderAst(), registered);
    assert.equal(seen.length, 1);
});

test('F01 negative controls: unrelated or unconfirmed routes are not forwarded', () => {
    const wheat = nine(item('minecraft:wheat'));
    const unrelated = [
        [sfId('A'), recipe('ENHANCED_CRAFTING_TABLE', wheat, 1, 1)],
        [sfId('B'), recipe('SMELTERY', wheat, 1, 2)],
        [sfId('C'), recipe('MAGIC_WORKBENCH', wheat, 1, 3)],
        [sfId('D'), recipe('GEO_MINER', wheat, 1, 4)]
    ];
    assert.equal(run(grinderAst(), unrelated).seen.length, 0);

    const good = [sfId('WHEAT_FLOUR'), recipe('GRIND_STONE', wheat, 1, 626)];
    const noSource = astFor(registration('ElectricOreGrinder', 'ELECTRIC_ORE_GRINDER', 2600),
        postCall('loadOreGrinderRecipes', 290, 'ELECTRIC_ORE_GRINDER'));
    assert.equal(run(noSource, [good]).seen.length, 0);
    const noCall = astFor(registration('GrindStone', 'GRIND_STONE', 305), registration('ElectricOreGrinder', 'ELECTRIC_ORE_GRINDER', 2600));
    assert.equal(run(noCall, [good]).seen.length, 0);
    const wrongMachine = recipe('GRIND_STONE', wheat, 1, 626);
    wrongMachine.machineId = 'slimefun:SOMETHING_ELSE';
    assert.equal(run(grinderAst(), [[sfId('WHEAT_FLOUR'), wrongMachine]]).seen.length, 0);
    const unconfirmed = [
        [sfId('E'), recipe('GRIND_STONE', [null, item('minecraft:wheat'), ...Array(7).fill(null)], 1, 5)],
        [sfId('F'), recipe('GRIND_STONE', nine([item('minecraft:wheat'), item('minecraft:sugar')]), 1, 6)],
        [sfId('G'), recipe('GRIND_STONE', nine({ kind: 'tag', id: 'LOGS' }), 1, 7)],
        [sfId('H'), recipe('GRIND_STONE', nine(item('minecraft:wheat')), 0, 8)]
    ];
    const outcome = run(grinderAst(), unconfirmed);
    assert.equal(outcome.seen.length, 0);
    assert.equal(outcome.result.helperDiagnostics.length, 4, 'every refused route must stay visible as a pending diagnostic');
    assert.ok(outcome.result.helperDiagnostics.every(row => row.message && row.source));
});

const smelteryAst = () => astFor(registration('Smeltery', 'SMELTERY', 305),
    registration('ElectricSmeltery', 'ELECTRIC_SMELTERY', 2700),
    postCall('addSmelteryRecipe', 340, 'ELECTRIC_SMELTERY'));

test('F02: single non-dust ingredient routes reach the ElectricSmeltery', () => {
    const registered = [
        [sfId('SILICON'), recipe('SMELTERY', nine(item('minecraft:quartz_block')), 1, 818)],
        [sfId('CHRISTMAS_HOT_CHOCOLATE'), recipe('SMELTERY', nine(item(sfId('CHRISTMAS_CHOCOLATE_MILK'))), 1, 1466)],
        [sfId('GLOW_OUT'), recipe('SMELTERY', nine(item('minecraft:glowstone_dust')), 1, 710)],
        [sfId('STEEL_INGOT'), recipe('SMELTERY', nine([item('minecraft:iron_ingot'), item(sfId('CARBON'))]), 1, 700)]
    ];
    const { seen } = run(smelteryAst(), registered, { registeredIds: [sfId('CHRISTMAS_CHOCOLATE_MILK'), sfId('CARBON')] });
    assert.deepEqual(summarize(seen), [
        ['slimefun:ELECTRIC_SMELTERY', 'minecraft:quartz_blockx1', 'slimefun:SILICONx1', 'machine-inherited'],
        ['slimefun:ELECTRIC_SMELTERY', 'slimefun:CHRISTMAS_CHOCOLATE_MILKx1', 'slimefun:CHRISTMAS_HOT_CHOCOLATEx1', 'machine-inherited'],
        ['slimefun:ELECTRIC_SMELTERY', 'minecraft:glowstone_dustx1', 'slimefun:GLOW_OUTx1', 'machine-inherited'],
        ['slimefun:ELECTRIC_SMELTERY', 'minecraft:iron_ingotx1+slimefun:CARBONx1', 'slimefun:STEEL_INGOTx1', 'machine-inherited']
    ]);
    assert.ok(seen[0].warnings.length && seen[1].warnings.length, 'new single-ingredient routes carry their classification warning');
    assert.equal(seen[0].evidence.inputClass, 'non-dust');
    assert.ok(seen[0].additionalSources.some(source => source.line === 334 && source.file === postSetupFile));
});

test('F02 negative controls: dust and unconfirmed single ingredients are not sent to the ElectricSmeltery', () => {
    const registered = [
        [sfId('SILVER_INGOT'), recipe('SMELTERY', nine(item(sfId('SILVER_DUST'))), 1, 598)],
        [sfId('MYSTERY_OUT'), recipe('SMELTERY', nine(item(sfId('MYSTERY_ITEM'))), 1, 900)],
        [sfId('MYSTERY_DUST_OUT'), recipe('SMELTERY', nine(item(sfId('GHOST_DUST'))), 1, 901)],
        [sfId('SILICON'), recipe('ENHANCED_CRAFTING_TABLE', nine(item('minecraft:quartz_block')), 1, 818)],
        [sfId('NO_FIRST'), recipe('SMELTERY', [null, item('minecraft:quartz_block'), ...Array(7).fill(null)], 1, 902)]
    ];
    const { seen, result } = run(smelteryAst(), registered, { registeredIds: [sfId('SILVER_DUST')] });
    assert.deepEqual(seen, []);
    assert.equal(result.helperDiagnostics.length, 3, 'unknown classifications must stay visible');
    assert.ok(result.helperDiagnostics.every(row => /分類|未確認/.test(row.message)));
});

test('F02: multi-ingredient dispatch and missing PostSetup call keep their previous behaviour', () => {
    const multi = [[sfId('ALLOY'), recipe('SMELTERY', nine([item('minecraft:iron_ingot'), item('minecraft:coal')]), 2, 500)]];
    assert.equal(run(smelteryAst(), multi).seen.length, 1);
    const none = astFor(registration('Smeltery', 'SMELTERY', 305), registration('ElectricSmeltery', 'ELECTRIC_SMELTERY', 2700));
    assert.equal(run(none, [[sfId('SILICON'), recipe('SMELTERY', nine(item('minecraft:quartz_block')), 1, 818)]]).seen.length, 0);
});

const withSource = (base, patch) => ({ ...base, ...patch, provenance: { ...base.provenance, ...patch.provenance } });
const hookProof = { hook: { file: 'A.java', line: 1 }, callback: { file: 'A.java', line: 2 } };
const grinderRoute = patch => [sfId('WHEAT_FLOUR'), withSource(recipe('GRIND_STONE', nine(item('minecraft:wheat')), 1, 626), patch)];
const smelteryRoute = patch => [sfId('SILICON'), withSource(recipe('SMELTERY', nine(item('minecraft:quartz_block')), 1, 818), patch)];

test('inheritance: upstream warnings travel with the derived route and the layout notice does not', () => {
    const upstream = '上游：來源配方有未確認條件';
    const grinder = run(grinderAst(), [grinderRoute({ warnings: ['配方 layout 語意待人工確認；保留原始 slots', upstream] })]).seen;
    assert.equal(grinder.length, 1);
    assert.equal(grinder[0].mergeDuplicateWarnings, true);
    assert.ok(grinder[0].warnings.includes(upstream));
    assert.ok(!grinder[0].warnings.includes('配方 layout 語意待人工確認；保留原始 slots'));
    assert.ok(grinder[0].warnings.some(text => /順序/.test(text)));
    assert.deepEqual(grinder[0].evidence.inheritedFromRegistration.sourceWarnings.includes(upstream), true);
    const smeltery = run(smelteryAst(), [smelteryRoute({ warnings: [upstream] })]).seen;
    assert.equal(smeltery.length, 1);
    assert.equal(smeltery[0].mergeDuplicateWarnings, true);
    assert.ok(smeltery[0].warnings.includes(upstream));
});

test('inheritance: sources that are not ordinary reviewed registrations are refused with a diagnostic', () => {
    for (const status of ['SPECIAL', 'UNSUPPORTED', 'ERROR']) {
        const grinder = run(grinderAst(), [grinderRoute({ status })]);
        assert.equal(grinder.seen.length, 0, status);
        assert.match(grinder.result.helperDiagnostics[0].message, new RegExp(status));
        const smeltery = run(smelteryAst(), [smelteryRoute({ status })]);
        assert.equal(smeltery.seen.length, 0, status);
        assert.match(smeltery.result.helperDiagnostics[0].message, new RegExp(status));
    }
});

test('inheritance: handler and subclass behaviour must carry a proof, a proof alone is not a reason to refuse', () => {
    const unproven = [{ provenance: { handlerHooks: [null] } }, { provenance: { handlerHooks: [{}] } },
        { provenance: { subclassBehavior: { basis: 'GUESS' } } }];
    for (const patch of unproven) {
        const grinder = run(grinderAst(), [grinderRoute(patch)]);
        assert.equal(grinder.seen.length, 0);
        assert.equal(grinder.result.helperDiagnostics.length, 1);
        assert.equal(run(smelteryAst(), [smelteryRoute(patch)]).seen.length, 0);
    }
    const proven = { provenance: { handlerHooks: [hookProof, { basis: 'RECIPE_NEUTRAL_CONSTRUCTION', hook: hookProof.hook, construction: hookProof.callback }],
        subclassBehavior: { basis: 'SUBCLASS_FORWARDING' },
        receiverSettings: { setCapacity: 99, setEnergyConsumption: 77, setProcessingSpeed: 55 }, setterOwner: { file: 'AContainer.java' } } };
    const grinder = run(grinderAst(), [grinderRoute(proven)]).seen;
    assert.equal(grinder.length, 1);
    assert.equal(grinder[0].evidence.inheritedFromRegistration.handlerHooks, 2);
    assert.equal(grinder[0].evidence.inheritedFromRegistration.subclassBehavior, 'SUBCLASS_FORWARDING');
    const text = JSON.stringify(grinder[0]);
    assert.ok(!/receiverSettings|setCapacity|setEnergyConsumption|setProcessingSpeed|"99"|:99|:77|:55/.test(text),
        'source item machine parameters must never reach the target route');
    assert.equal(run(smelteryAst(), [smelteryRoute(proven)]).seen.length, 1);
});

test('duplicates: a rejected duplicate hands its warnings to the retained route', () => {
    const existing = { warnings: ['a'] };
    assert.deepEqual(absorbDuplicateWarnings(existing, ['a', 'b']), ['b']);
    assert.deepEqual(existing.warnings, ['a', 'b']);
    const bare = {};
    assert.deepEqual(absorbDuplicateWarnings(bare, ['c']), ['c']);
    assert.deepEqual(bare.warnings, ['c']);
    assert.deepEqual(absorbDuplicateWarnings({ warnings: ['x'] }, undefined), []);
});