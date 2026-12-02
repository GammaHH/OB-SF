const tiers = new Map([
    ['slimefun:ELECTRIC_FURNACE', 1],
    ['slimefun:ELECTRIC_FURNACE_2', 2],
    ['slimefun:ELECTRIC_FURNACE_3', 4]
]);
const nativeId = value => typeof value === 'string' && /^minecraft:[a-z0-9_]+$/.test(value) && value !== 'minecraft:air';
const keyId = value => typeof value === 'string' && /^[a-z0-9_.-]+:[a-z0-9_./-]+$/.test(value);
const quantity = value => Number.isSafeInteger(value) && value > 0;
const stack = value => nativeId(value?.id) && quantity(value.qty) && value.plain === true;
const rowKey = ({ input, output, qty }) => JSON.stringify([input, output, qty]);

function verifyFurnaceRuntime(snapshot, { minecraftVersion, sourceCommit, targets }) {
    if (snapshot?.schemaVersion !== 1 || snapshot.minecraftVersion !== '26.1.2' ||
        snapshot.minecraftVersion !== minecraftVersion || snapshot.sf5Commit !== sourceCommit ||
        typeof snapshot.paperBuild !== 'string' || !snapshot.paperBuild.trim() ||
        snapshot.phase !== 'after-recipe-refresh' ||
        !Array.isArray(snapshot.furnaceRecipes) || !Array.isArray(snapshot.machines))
        throw new Error('電爐執行期快照的版本或採集條件未確認');
    const expected = new Map();
    const inputs = new Map();
    const keys = new Set();
    for (const recipe of snapshot.furnaceRecipes) {
        if (!keyId(recipe?.key) || keys.has(recipe.key))
            throw new Error('電爐快照含無效或重複的 Bukkit 配方 key');
        keys.add(recipe.key);
        if (['exact', 'empty'].includes(recipe.choice)) continue;
        if (recipe.choice !== 'material' || !Array.isArray(recipe.inputs) || !recipe.inputs.length ||
            !recipe.inputs.every(nativeId) || !stack(recipe.output))
            throw new Error('電爐快照含未確認的 choice 或產物：' + recipe.key);
        for (const input of recipe.inputs) {
            const entry = { input, output: recipe.output.id, qty: recipe.output.qty };
            const key = rowKey(entry);
            if (inputs.has(input) && inputs.get(input) !== key)
                throw new Error('電爐快照含結果相異的同材料路線：' + input);
            inputs.set(input, key);
            if (!expected.has(key)) expected.set(key, { ...entry, recipeKeys: [] });
            expected.get(key).recipeKeys.push(recipe.key);
        }
    }
    if (!expected.size || snapshot.machines.length !== tiers.size || targets.size !== tiers.size)
        throw new Error('電爐快照缺少有效配方或三台已確認設備');
    const result = [];
    const seen = new Set();
    for (const machine of snapshot.machines) {
        const speed = tiers.get(machine?.id);
        if (!speed || seen.has(machine.id) || machine.speed !== speed || targets.get(machine.id) !== speed ||
            !Array.isArray(machine.recipes))
            throw new Error('電爐快照的設備身分或速度不符');
        seen.add(machine.id);
        const counts = new Map();
        const ticks = 8 / speed;
        for (const row of machine.recipes) {
            if (!stack(row?.input) || row.input.qty !== 1 || !stack(row.output) || row.ticks !== ticks)
                throw new Error('電爐快照的堆疊或處理刻不符：' + machine.id);
            const key = rowKey({ input: row.input.id, output: row.output.id, qty: row.output.qty });
            if (!expected.has(key)) throw new Error('機器清單含未對應 Bukkit 來源的配方：' + machine.id);
            counts.set(key, (counts.get(key) || 0) + 1);
        }
        for (const [key, row] of expected) {
            if (counts.get(key) !== row.recipeKeys.length)
                throw new Error('機器清單的配方缺少或重複次數不符：' + machine.id + ' / ' + row.input);
            result.push({ ...row, machineId: machine.id, speed, ticks });
        }
    }
    return result;
}

module.exports = { verifyFurnaceRuntime };
