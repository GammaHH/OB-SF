const test = require('node:test');
const assert = require('node:assert/strict');
const { resolveSF5MachineRecipes } = require('../../BIO engine/BIO 相關模組/Slimefun解析器模塊/sf5_machine_recipes');
const { sourceProfiles } = require('../../BIO engine/BIO 相關模組/Slimefun解析器模塊/slimefun_parser');

const version = '26.1.2';
const commit = sourceProfiles.slimefun5.commit;
const base = 'io/github/thebusybiscuit/slimefun5/implementation/';
const containerFile = 'me/mrCookieSlime/Slimefun/Objects/SlimefunItem/abstractItems/AContainer.java';
const tiers = ['', '_2', '_3'].map((suffix, index) => ({ id: 'slimefun:ELECTRIC_FURNACE' + suffix, speed: 2 ** index }));
const stack = (id, qty = 1) => ({ id: 'minecraft:' + id, qty, plain: true });
const row = (input, output, ticks) => ({ input: stack(input), output, ticks });

function fixture() {
    const output = stack('glass', 2);
    return {
        schemaVersion: 1, minecraftVersion: version, sf5Commit: commit, paperBuild: 'fixture-paper',
        phase: 'after-recipe-refresh',
        furnaceRecipes: [
            { key: 'minecraft:glass', choice: 'material', inputs: ['minecraft:sand', 'minecraft:red_sand'], output },
            { key: 'example:extra_glass', choice: 'material', inputs: ['minecraft:sand'], output },
            { key: 'example:exact', choice: 'exact' },
            { key: 'example:empty', choice: 'empty' }
        ],
        machines: tiers.map(machine => {
            const ticks = 8 / machine.speed;
            return { ...machine, recipes: [row('sand', output, ticks), row('red_sand', output, ticks), row('sand', output, ticks)] };
        })
    };
}

function resolve(furnaceRuntime) {
    const call = { owner: 'ElectricFurnace', method: 'registerDefaultRecipes',
        source: { file: base + 'items/electric/machines/ElectricFurnace.java', line: 43 },
        expression: { name: 'registerRecipe', args: [{ kind: 'literal', value: 4 }, {}, {}] } };
    const registrations = tiers.map(({ id, speed }, index) => ({
        expression: { kind: 'new', type: 'ElectricFurnace', args: [null, id], speed },
        source: { file: base + 'setup/SlimefunItemSetup.java', line: index + 1 }, arguments: [{}]
    }));
    const ast = { machineRecipeCalls: [call], registrations, classes: [
        { name: 'AContainer', source: { file: containerFile } },
        { name: 'ElectricFurnace', extends: 'AContainer', source: call.source }
    ] };
    const added = [];
    const result = resolveSF5MachineRecipes(ast, [], {
        furnaceRuntime, minecraftVersion: version, sourceCommit: commit, identify: id => id,
        configured: expression => ({ setterOwner: { file: containerFile }, settings: [
            { name: 'setCapacity', argument: { value: 64 } },
            { name: 'setEnergyConsumption', argument: { value: 2 } },
            { name: 'setProcessingSpeed', argument: { value: expression.speed } }
        ] }),
        add: recipe => { added.push(recipe); return true; }
    });
    return { ...result, added };
}

test('SF5 electric furnaces require matching Bukkit choices and observed lists for all three tiers', () => {
    const withoutRuntime = resolve();
    assert.equal(withoutRuntime.covered.size, 0);
    assert.equal(withoutRuntime.added.length, 0);
    const verified = resolve(fixture());
    assert.equal(verified.covered.size, 1);
    assert.equal(verified.coverage.furnaceRuntimeRecipesAdded, 6);
    for (const { id, speed } of tiers) {
        const routes = verified.added.filter(recipe => recipe.machineId === id);
        assert.deepEqual(routes.map(recipe => recipe.inputs[0].id), ['minecraft:sand', 'minecraft:red_sand']);
        assert.ok(routes.every(recipe => recipe.output.qty === 2 && recipe.evidence.seconds === 4 &&
            recipe.evidence.effectiveProcessingTicks === 8 / speed));
        assert.deepEqual(routes[0].evidence.recipeKeys, ['minecraft:glass', 'example:extra_glass']);
        assert.equal(routes[0].evidence.runtimeRegistrationCount, 2);
    }
});

test('SF5 electric furnaces reject partial captures and ambiguous or unknown conversions', () => {
    for (const [mutate, message] of [
        [value => { value.machines.pop(); }, /三台已確認設備/],
        [value => { value.machines[0].recipes.pop(); }, /重複次數不符/],
        [value => { value.machines[1].recipes[0].ticks = 8; }, /處理刻不符/],
        [value => { value.furnaceRecipes[2].choice = 'unavailable'; }, /未確認的 choice/],
        [value => { value.furnaceRecipes[1].output = stack('stone'); }, /結果相異/],
        [value => { value.furnaceRecipes[1].key = value.furnaceRecipes[0].key; }, /重複的 Bukkit 配方 key/],
        [value => { value.sf5Commit = 'unlocked'; }, /採集條件未確認/]
    ]) {
        const value = fixture();
        mutate(value);
        assert.throws(() => resolve(value), message);
    }
});
