const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { resolveMultiBlockRecipeList } = require('../../BIO engine/BIO 相關模組/Slimefun解析器模塊/sf5_recipe_lists');
const { resolveSF5MachineRecipes } = require('../../BIO engine/BIO 相關模組/Slimefun解析器模塊/sf5_machine_recipes');

const root = path.resolve(__dirname, '..', '..');

const VERSION_FILTERED_LOAD_FROM_CA6BAEB6 = `public void load() {
        super.load();
        Preconditions.checkArgument(displayRecipes.size() % 2 == 0, "Display recipes were illegally modified");
        List<ItemStack> versionDisplayRecipes = new ArrayList<>(displayRecipes.size());
        for (int i = 0; i < displayRecipes.size(); i += 2) {
            ItemStack[] input = { displayRecipes.get(i) };
            ItemStack[] output = { displayRecipes.get(i + 1) };
            if (!VersionItemForms.resolve(input, output)) {
                continue;
            }
            versionDisplayRecipes.add(input[0]);
            versionDisplayRecipes.add(output[0]);
            SlimefunItem inputItem = SlimefunItem.getByItem(input[0]);
            SlimefunItem outputItem = SlimefunItem.getByItem(output[0]);
            if ((inputItem == null || !inputItem.isDisabled()) && (outputItem == null || !outputItem.isDisabled())) {
                recipes.add(input);
                recipes.add(output);
            }
        }
        displayRecipes.clear();
        displayRecipes.addAll(versionDisplayRecipes);
    }
}

class MultiBlockListFixture`;

function parseFixture(filtered) {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'obsf-load-compat-'));
    try {
        const sources = path.join(temp, 'src');
        fs.cpSync(path.join(root, 'tests/fixtures/slimefun-v1'), sources, { recursive: true });
        const fixture = path.join(sources, 'SlimefunFixture.java');
        const original = fs.readFileSync(fixture, 'utf8');
        const pattern = /public void load\(\) \{\s+super\.load\(\);\s+Preconditions\.checkArgument\(displayRecipes[\s\S]*?class MultiBlockListFixture/;
        assert.match(original, pattern);
        if (filtered) fs.writeFileSync(fixture, original.replace(pattern, () => VERSION_FILTERED_LOAD_FROM_CA6BAEB6));
        const output = path.join(temp, 'ast.json');
        const result = spawnSync(process.env.OBSF_JAVA || 'java', ['-Dfile.encoding=UTF-8',
            path.join(root, 'BIO engine/scripts/java/SlimefunAst.java'), sources, output],
        { encoding: 'utf8', windowsHide: true, timeout: 60000 });
        assert.equal(result.status, 0, result.error?.message || result.stderr);
        return JSON.parse(fs.readFileSync(output, 'utf8'));
    } finally { fs.rmSync(temp, { recursive: true, force: true }); }
}

function stack(node) {
    if (node?.kind === 'new' && node.type === 'ItemStack')
        return { kind: 'item', id: 'minecraft:' + node.args[0].name.split('.').at(-1).toLowerCase(), qty: node.args[1]?.value ?? 1 };
    if (node?.kind === 'new' && node.type === 'SlimefunItemStack')
        return { kind: 'item', id: 'slimefun:' + node.args[0].name.split('.').at(-1), qty: node.args[1]?.value ?? 1 };
    if (node?.kind === 'call' && node.name === 'item') return stack(node.receiver);
    if (node?.kind === 'call' && node.name === 'stack')
        return { kind: 'item', id: 'minecraft:' + node.args[0].name.split('.').at(-1).toLowerCase(), qty: node.args[1]?.value ?? 1 };
    if (node?.kind === 'ref' && node.name.startsWith('SlimefunItems.'))
        return { kind: 'item', id: 'slimefun:' + node.name.split('.').at(-1), qty: 1 };
    throw new Error('未支援的清單堆疊');
}

test('SF5 multiblock lists survive the version-filtered load() and reject near misses', () => {
    const ast = parseFixture(true);
    const run = mutate => {
        const copy = structuredClone({ classes: ast.classes, programs: ast.machinePrograms });
        const load = copy.programs.find(value => value.owner === 'MultiBlockHostFixture')
            .methods.find(method => method.name === 'load');
        if (mutate) mutate(load.body);
        const classes = new Map(copy.classes.map(cls => [cls.name, cls]));
        const program = copy.programs.find(value => value.owner === 'MultiBlockListFixture');
        return resolveMultiBlockRecipeList(program, classes.get('MultiBlockListFixture'), { classes,
            programs: copy.programs, evaluate: stack, resolveTag: () => null, substitute: node => node,
            versionBranch: condition => JSON.stringify(condition).includes('isAtLeast') ? true : null });
    };

    const list = run();
    assert.deepEqual(list.routes.map(route => [route.inputs[0].id, route.output.id, route.output.qty]), [
        ['slimefun:IRON_DUST', 'minecraft:iron_ingot', 1],
        ['minecraft:mud', 'minecraft:clay', 1],
        ['slimefun:ALLOY', 'minecraft:stone', 3]
    ]);
    assert.equal(list.warnings.length, 1);

    const loop = body => body[3].body;
    const rejected = {
        'filter keeps instead of skipping': body => { loop(body)[2].condition.raw = 'VersionItemForms.resolve(input, output)'; },
        'different filter': body => { loop(body)[2].condition.raw = '!Other.resolve(input, output)'; },
        'filter does not skip': body => { loop(body)[2].whenTrue[0].syntax = 'RETURN'; },
        'input and output recorded swapped': body => { loop(body)[7].whenTrue.reverse(); },
        'wrong array element': body => { loop(body)[3].expression.args[0].raw = 'output[0]'; },
        'extra statement in the loop': body => { loop(body).push(structuredClone(loop(body)[3])); },
        'display list not refilled': body => { body.pop(); },
        'display list refilled from another list': body => { body[5].expression.args[0].name = 'recipes'; },
        'stride of one': body => { body[3].updates[0].value.value = 1; }
    };
    for (const [name, mutate] of Object.entries(rejected)) assert.equal(run(mutate), null, name);
});

function grinderRows(filtered) {
    const base = 'io/github/thebusybiscuit/slimefun5/implementation/';
    const ast = parseFixture(filtered);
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

    const rows = [];
    resolveSF5MachineRecipes(renamed, [], {
        evaluate: stack, identify: node => 'slimefun:' + node.name.split('.').at(-1),
        substitute: node => node, resolveTag: () => null,
        versionBranch: condition => JSON.stringify(condition).includes('isAtLeast') ? true : null,
        add: value => { rows.push(value); return true; }
    });
    return rows;
}

test('SF5 version-filter warning reaches direct and ore grinder recipes only', () => {
    for (const filtered of [true, false]) {
        const rows = grinderRows(filtered);
        const direct = rows.filter(row => row.recipeKind === 'machine-default');
        const derived = rows.filter(row => row.machineId === 'slimefun:ELECTRIC_ORE_GRINDER');
        assert.deepEqual([direct.length, derived.length, rows.length], [3, 3, 6]);
        if (!filtered) {
            assert.deepEqual(rows.flatMap(row => row.warnings), []);
            continue;
        }
        for (const row of rows) assert.equal(row.warnings.length, 1, row.machineId + ' ' + row.output.id);
        assert.match(direct[0].warnings[0], /VersionItemForms/);
        for (const row of derived) assert.deepEqual(row.warnings, direct[0].warnings);
    }
});
