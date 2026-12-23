'use strict';

const fs = require('node:fs');
const crypto = require('node:crypto');

const key = id => String(id).replace(/^[a-z_]+:/, '').toUpperCase();
const bare = id => (/^(minecraft|slimefun):/.test(String(id)) ? String(id) : 'slimefun:' + String(id));
const total = list => {
    const counts = new Map();
    for (const { id, qty } of list.filter(Boolean)) counts.set(bare(id), (counts.get(bare(id)) || 0) + qty);
    return [...counts].map(([id, qty]) => id + '*' + qty).sort().join('+');
};
const slotwise = list => {
    const slots = list.map(value => (value ? bare(value.id) + '*' + value.qty : '-'));
    while (slots.at(-1) === '-') slots.pop();
    return slots.join(',');
};
const conversion = (inputs, outputs, ticks) => total(inputs) + '>' + total(outputs) + '@' + ticks;
const weights = (list, qtyOf = entry => entry.qty) => {
    const sum = list.reduce((value, entry) => value + entry.weight, 0);
    return list.map(entry => bare(entry.id) + '*' + qtyOf(entry) + '~' + (entry.weight / sum)).sort().join('+');
};
const dumpWeighted = value => value.weighted.map.map(entry => ({ ...entry.key, weight: entry.value }));

const oneBlockEach = list => {
    const blocks = new Map();
    for (const { id, weight } of list) blocks.set(id, (blocks.get(id) || 0) + weight);
    return [...blocks].map(([id, weight]) => ({ id, qty: 1, weight }));
};

const close = (left, right) => Math.abs(left - right) <= 1e-6 * Math.max(Math.abs(left), Math.abs(right));
const NUMBER = /~([0-9.]+(?:e-?[0-9]+)?)/g;
const sameSignature = (left, right) => {
    if (left.replace(NUMBER, '~') !== right.replace(NUMBER, '~')) return false;
    const expected = [...left.matchAll(NUMBER)], actual = [...right.matchAll(NUMBER)];
    return expected.every((match, index) => close(Number(match[1]), Number(actual[index][1])));
};
const productOf = recipe => (Array.isArray(recipe?.output) ? recipe.output[0]?.id : recipe?.output?.id);

const byClass = {
    MachineBlockRecipe: (recipe, fields) => recipe.strings.map((value, index) => key(value) + '*' + recipe.amounts[index]).sort().join('+')
        + '>' + total([recipe.output]) + '@' + fields.ticksPerOutput,
    CraftingBlockRecipe: recipe => slotwise(recipe.recipe) + '>' + total([recipe.output])
};

function actualSignatures(mechanism, machine, item, dump, inScope) {
    const fields = Array.isArray(item.fields.recipes)
        ? { ...item.fields, recipes: item.fields.recipes.filter(recipe => !productOf(recipe) || inScope(productOf(recipe))) }
        : item.fields;
    const shortName = item.className.split('.').at(-1);
    if (mechanism === 'ACCUMULATION') {
        return dump.statics['SingularityConstructor.RECIPE_LIST']?.filter(recipe => inScope(recipe.output.id)).map(recipe => conversion([{ id: recipe.input.id, qty: recipe.amount }], [recipe.output], 'sum'));
    }
    if (mechanism === 'BLOCK_TRANSFORM') {
        return dump.statics['Orechid.oreMap']?.map.map(entry => bare(entry.key) + '>' + weights(oneBlockEach(dumpWeighted(entry.value))));
    }
    if (mechanism === 'MULTIBLOCK_PROCESS') {
        return dump.statics['Registries.RECIPES']?.filter(recipe => recipe.TYPE === 'dynatech:ovening')
            .map(recipe => total(recipe.INPUT) + '>' + total(recipe.OUTPUT));
    }
    if (shortName === 'MaterialGenerator') return [total([{ id: fields.material, qty: fields.speed }])];
    if (shortName === 'Quarry') {
        return [fields.outputs.map(bare).sort().join(',') + '|chance=' + fields.chance + '|speed=' + fields.speed];
    }
    if (shortName === 'MobSimulationChamber') {
        return dump.items.filter(card => card.fields.drops?.weighted && inScope(bare(card.id)))
            .map(card => bare(card.id) + '>' + weights(dumpWeighted(card.fields.drops)));
    }
    if (shortName === 'ResourceSynthesizer') {
        const list = fields.recipes;
        const pairs = new Map();
        for (let index = 0; index + 2 < list.length; index += 3) {
            const pair = [bare(list[index].id), bare(list[index + 1].id)].sort().join('+');
            pairs.set(pair, pair + '>' + total([list[index + 2]]));
        }
        return [...pairs.values()];
    }
    if (shortName === 'GrowingMachine') {
        return fields.recipes.map.map(entry => conversion([{ id: entry.key, qty: 1 }], entry.value, fields.ticksPerOutput));
    }
    if (mechanism === 'FUELED_GENERATION') return fields.fuels?.map(fuel => total(fuel.input ? [fuel.input] : [fuel.fuel]) + '@' + fuel.ticks);
    if (!Array.isArray(fields.recipes)) return undefined;
    if (mechanism === 'CATALYST_GROWTH') return fields.recipes.map(recipe => total(recipe.input.map(value => ({ id: value.id, qty: 1 }))));
    return fields.recipes.map(recipe => {
        const kind = recipe.class?.split('.').at(-1);
        if (byClass[kind]) return byClass[kind](recipe, fields);
        return conversion(recipe.input, recipe.output, recipe.ticks);
    });
}

function expectedSignature(process, shortName) {
    if (process.mechanism === 'PLAYER_CRAFT') return slotwise(process.slots) + '>' + total(process.outputs);
    if (process.mechanism === 'ACCUMULATION') return conversion(process.inputs, process.outputs, 'sum');
    if (process.mechanism === 'BLOCK_TRANSFORM') {
        return bare(process.inputs[0].id) + '>' + weights(process.outputs);
    }
    if (process.mechanism === 'MULTIBLOCK_PROCESS') return total(process.inputs) + '>' + total(process.outputs);
    if (shortName === 'MaterialGenerator') return total(process.outputs);
    if (shortName === 'MobSimulationChamber') return bare(process.variant) + '>' + weights(process.outputs);
    if (shortName === 'ResourceSynthesizer') {
        return process.inputs.map(value => bare(value.id)).sort().join('+') + '>' + total(process.outputs);
    }
    if (process.mechanism === 'FUELED_GENERATION') return total(process.inputs) + '@' + process.timing.ticks;
    if (process.mechanism === 'CATALYST_GROWTH' && shortName !== 'GrowingMachine') return total(process.outputs);
    if (process.keyedBy === 'SLIMEFUN_ID_OR_MATERIAL_NAME') {
        return process.inputs.map(value => key(value.id) + '*' + value.qty).sort().join('+') + '>' + total(process.outputs) + '@' + process.timing.ticks;
    }
    return conversion(process.inputs, process.outputs, process.timing.ticks);
}

function quarryStatus(processes, item, dump) {
    const { outputs, chance, speed } = item.fields;
    const pool = outputs.map(bare);
    const oscillators = dump.items.filter(entry => entry.className.split('.').at(-1) === 'Oscillator');
    const distribution = oscillator => {
        const rate = oscillator ? oscillator.fields.chance : 0;
        const result = new Map([['minecraft:cobblestone', 1 - 1 / chance]]);
        for (const id of pool) result.set(id, (result.get(id) || 0) + (1 - rate) / pool.length / chance);
        if (oscillator) {
            const chosen = 'minecraft:' + oscillator.id.replace(/^QUARRY_OSCILLATOR_/, '').toLowerCase();
            result.set(chosen, (result.get(chosen) || 0) + rate / chance);
        }
        return result;
    };
    const same = (process, expected) => process.outputs.length === expected.size
        && new Set(process.outputs.map(output => bare(output.id))).size === expected.size
        && process.outputs.every(output => output.qty === speed && close(expected.get(bare(output.id)) ?? -1, output.probability));
    const base = processes.filter(process => !process.variant);
    const variants = processes.filter(process => process.variant);
    if (base.length !== 1 || variants.length !== oscillators.length || !same(base[0], distribution(null))) return false;
    return oscillators.every(oscillator => variants.some(process =>
        process.variant === bare(oscillator.id) && same(process, distribution(oscillator))));
}

const NOT_COMPARABLE = new Set(['GearTransformer', 'PetalApothecary', 'VoidHarvester', 'StoneworksFactory', 'StrainerBase', 'InfinityReactor', 'EnergyGenerator', 'MineralizedApiary']);

function verify(dump, candidates) {
    if (dump.schema !== 'OB-SF Addon Processing Probe 1') throw new Error('探針輸出格式不符');
    const plugin = candidates.addon === 'dynatech' ? 'DynaTech' : 'InfinityExpansion';
    const expectedJar = candidates.inputs.jar?.sha256;
    const binding = expectedJar && dump.jarSha256?.[plugin] === expectedJar ? 'BOUND' : 'BINDING_FAIL';
    const items = new Map(dump.items.filter(entry => entry.addon === plugin).map(item => ['slimefun:' + item.id, item]));
    const duplicated = new Set(dump.items.map(item => item.id)).size !== dump.items.length;
    const unreadable = new Set((dump.failures || []).map(failure => 'slimefun:' + String(failure).split('.')[0]));
    const owners = new Map(dump.items.map(item => ['slimefun:' + item.id, item.addon]));
    const providers = new Map(dump.items.map(item => ['slimefun:' + item.id, item]));
    const providerBound = Object.entries(candidates.inputs.providerJars || {}).every(([name, sha]) => dump.jarSha256?.[name] === sha)
        && Object.keys(candidates.inputs.providerJars || {}).length > 0;
    const groups = new Map();
    for (const process of candidates.processes) {
        if (!process.machine || process.mechanism === 'RECIPE_TYPE_REGISTRATION') continue;
        const name = process.machine + (process.crossProvider ? ' (crossProvider)' : '');
        groups.set(name, [...(groups.get(name) || []), process]);
    }
    const machines = [...groups].sort(([a], [b]) => (a < b ? -1 : 1)).map(([label, processes]) => {
        const [{ machine, crossProvider }] = processes;
        const item = crossProvider ? providers.get(machine) : items.get(machine);
        const inScope = id => (crossProvider ? owners.get(id) === plugin : !owners.has(id) || owners.get(id) === plugin);
        const result = (status, detail = {}) => ({ machine: label, expected: processes.length, status, ...detail });
        if (binding !== 'BOUND' || (crossProvider && !providerBound)) return result('BINDING_FAIL');
        if (!item) return result('MISSING_IN_DUMP');
        if (duplicated) return result('DUPLICATE_IN_DUMP');
        if (crossProvider && !Object.hasOwn(candidates.inputs.providerJars, item.addon)) return result('WRONG_OWNER');
        const involved = [machine, ...processes.map(process => process.variant).filter(Boolean)];
        if (involved.some(id => unreadable.has(id))) return result('UNREADABLE');
        const shortName = item.className.split('.').at(-1);
        if (NOT_COMPARABLE.has(shortName)) return result('NOT_COVERED');
        try {
            if (processes.some(process => [...process.inputs, ...process.outputs].some(value => value.choices))) return result('NOT_COVERED');
            if (shortName === 'Quarry') return result(quarryStatus(processes, item, dump) ? 'MATCH' : 'MISMATCH');
            const actual = actualSignatures(processes[0].mechanism, machine, item, dump, inScope);
            if (!actual) return result('MISSING_IN_DUMP');
            const left = processes.map(process => expectedSignature(process, shortName)).sort();
            const right = actual.sort();
            const remaining = [...right];
            const missing = left.filter(value => {
                const index = remaining.findIndex(other => sameSignature(value, other));
                if (index < 0) return true;
                remaining.splice(index, 1);
                return false;
            });
            return result(missing.length || remaining.length ? 'MISMATCH' : 'MATCH',
                missing.length || remaining.length ? { onlyInCandidates: missing, onlyInDump: remaining } : {});
        } catch (error) {
            return result('UNREADABLE', { error: error.message });
        }
    });
    const summary = machines.reduce((counts, entry) => ({ ...counts, [entry.status]: (counts[entry.status] || 0) + 1 }), {});
    return { addon: candidates.addon, binding, evidenceLevel: 'REGISTRATION_ONLY', summary, machines };
}

if (require.main === module) {
    const [dumpFile, candidateFile, out] = process.argv.slice(2);
    if (!dumpFile || !candidateFile || !out) throw new Error('用法：verify-addon-processing-probe.cjs <探針輸出> <candidates.json> <結果.json>');
    const bytes = fs.readFileSync(dumpFile);
    const result = { dumpSha256: crypto.createHash('sha256').update(bytes).digest('hex'),
        ...verify(JSON.parse(bytes.toString('utf8')), JSON.parse(fs.readFileSync(candidateFile, 'utf8'))) };
    fs.writeFileSync(out, JSON.stringify(result, null, 1) + '\n', { flag: 'wx' });
    console.log(JSON.stringify({ binding: result.binding, summary: result.summary }));
}

module.exports = { verify, NOT_COMPARABLE };
