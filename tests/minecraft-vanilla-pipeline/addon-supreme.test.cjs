const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const bio = path.join(__dirname, '../../BIO engine');
const output = path.join(bio, 'Addon Forward');
const { profiles, adapters } = require(path.join(bio, 'BIO 相關模組/Slimefun解析器模塊/addon_forward_adapters.js')).loadAdapters();
const candidates = JSON.parse(fs.readFileSync(path.join(output, 'supreme.candidates.json'), 'utf8'));
const expected = JSON.parse(fs.readFileSync(path.join(output, 'supreme.expected.json'), 'utf8'));
const profile = profiles.supreme;
const of = pattern => candidates.processes.filter(entry => pattern.test(entry.machine));

test('every registration matches the pinned server capture and keeps its evidence bound', () => {
    assert.equal(candidates.items.length, 510);
    assert.equal(candidates.reconciliation.every(entry => entry.status === 'MATCH'), true);
    for (const kind of ['snapshot', 'config']) assert.deepEqual(candidates.inputs.binding[kind], { bound: true, failures: [] }, kind);
    assert.deepEqual(candidates.inputs.binding.parity, { bound: true, failures: [], level: 'JAR_SOURCE_PARITY_VERIFIED', notPackaged: [] });
    const parity = fs.readFileSync(path.join(output, 'parity/supreme.parity.json'));
    assert.equal(createHash('sha256').update(parity.toString('utf8').replaceAll('\r\n', '\n')).digest('hex'), profile.jar.structuralParitySha256);
    const report = JSON.parse(parity);
    assert.deepEqual([report.verdict, report.summary.match, report.summary.files], ['STRUCTURAL_MATCH', 105, 105]);
});

test('the expectation covers each registration once without unresolved entries', () => {
    assert.equal(new Set(expected.registrations.map(entry => entry.id)).size, 510);
    assert.equal(expected.registrations.some(entry => entry.unresolved), false);
    assert.deepEqual(expected.registrations.map(entry => entry.id), candidates.items.map(entry => entry.id));
});

test('core fabricator amounts follow the item stack limit', () => {
    const core = of(/MULTIBLOCK_CORE$/);
    assert.equal(core.length, 54);
    const slots = core.flatMap(entry => entry.slots);
    const honey = slots.filter(slot => slot.id === 'minecraft:honey_bottle');
    assert.ok(honey.length);
    assert.equal(honey.every(slot => slot.qty === 16), true);
    assert.equal(slots.filter(slot => slot.id !== 'minecraft:honey_bottle').every(slot => slot.qty === 64), true);
});

test('machine times convert seconds the way the core recipe does', () => {
    const [garden] = of(/VIRTUAL_GARDEN_I$/), [crafter] = of(/ELECTRIC_CRAFTER_I$/);
    assert.equal(crafter.timing.baseTicks, garden.timing.baseTicks);
    for (const [tier, ticks] of [['I', 31], ['II', 7], ['III', 3]])
        assert.deepEqual([...new Set(of(new RegExp('ELECTRIC_CORE_' + tier + '$')).map(entry => entry.timing.ticks))], [ticks]);
});

test('declared amounts that the executor ignores are not reported as yield', () => {
    for (const entry of of(/VIRTUAL_AQUARIUM/)) {
        assert.equal(entry.outputs.every(value => value.qty === 1), true);
        assert.equal(entry.outputs.reduce((sum, value) => sum + value.weight, 0), 100);
    }
    assert.equal(of(/VIRTUAL_GARDEN/).every(entry => entry.inputs[0].consumed === false && entry.outputs.every(value => value.qty === 1)), true);
    const collector = of(/MOB_COLLECTOR_MACHINE_III$/);
    assert.equal(collector.every(entry => entry.outputs[0].qty === 1 && entry.outputs[0].declaredQty === 15), true);
    assert.deepEqual([...new Set(collector.filter(entry => entry.inputs[0].id === 'minecraft:glass_bottle').map(entry => entry.inputs[0].qty))], [15]);
    assert.equal(of(/MOB_TECH_COLLECTOR/).every(entry => entry.inputs[0].qty === 2 && entry.inputs[0].declaredQty === 1), true);
});

function collect({ stages: [search, start] }, { cards, powered = () => true, refill = () => 0 }) {
    let spent = search.consumes.qty, attempts = 0, energy = search.energy, held = cards - spent;
    for (let tick = 1; tick < 200; tick++) {
        held += refill(tick);
        if (!powered(tick)) { assert.equal(start.withoutPower, 'WAIT_WITHOUT_COUNTING'); continue; }
        attempts++;
        energy += start.energyPerAttempt;
        if (held >= start.consumes.qty) return { started: true, spent: spent + start.consumes.qty, attempts, energy, tick };
        if (attempts >= start.maxAttempts) return { started: false, spent, attempts, energy, tick, refunded: start.whenExhausted === 'CANCEL_WITHOUT_REFUND' && !search.refundable ? 0 : spent };
    }
    return null;
}

test('a collector short of its second card retries on power and never refunds the first', () => {
    const machines = of(/MOB_TECH_COLLECTOR/);
    assert.ok(machines.length);
    for (const machine of machines) {
        const cost = machine.stages[1].energyPerAttempt;
        assert.equal(machine.stages[1].maxAttempts, profile.config['options.machine-max-attempt-consumed']);
        assert.equal(cost, machine.energyPerTick);
        assert.deepEqual(collect(machine, { cards: 2 }), { started: true, spent: 2, attempts: 1, energy: cost, tick: 1 });
        const later = at => collect(machine, { cards: 1, refill: tick => (tick === at ? 1 : 0) });
        assert.deepEqual(later(2), { started: true, spent: 2, attempts: 2, energy: 2 * cost, tick: 2 });
        assert.deepEqual(later(30), { started: true, spent: 2, attempts: 30, energy: 30 * cost, tick: 30 });
        assert.deepEqual(collect(machine, { cards: 1 }), { started: false, spent: 1, attempts: 30, energy: 30 * cost, tick: 30, refunded: 0 });
        assert.deepEqual(collect(machine, { cards: 1, powered: tick => tick > 40 }), { started: false, spent: 1, attempts: 30, energy: 30 * cost, tick: 70, refunded: 0 });
        assert.match(machine.limits.join(), /可中途補卡/);
    }
});

test('chances stay within bounds and quarry weights come from the bound server config', () => {
    for (const entry of candidates.processes) for (const value of entry.outputs)
        if (value.probability !== undefined) assert.ok(value.probability > 0 && value.probability <= 1, entry.machine);
    const stone = of(/STONE_QUARRY$/)[0].outputs.map(value => [value.id, value.weight]);
    assert.deepEqual(stone, [['minecraft:cobblestone', 80], ['minecraft:stone', 20]]);
});

test('processes stay unverified at runtime and only known gaps remain on hold', () => {
    assert.equal(candidates.processes.length, 1686);
    assert.equal(candidates.processes.every(entry => entry.execution === 'NOT_VERIFIED' && !entry.evidence.includes('EXECUTION_VERIFIED')), true);
    assert.deepEqual(candidates.holds.map(entry => entry.code).sort(), ['ENTITY_TYPE_UNAVAILABLE', 'ENTITY_TYPE_UNAVAILABLE', 'ENTITY_TYPE_UNAVAILABLE', 'NOT_A_RECIPE']);
});

test('every modelled family and dependency is locked', () => {
    const { families, dependencies } = adapters.supreme;
    for (const name of Object.keys(families)) assert.match(profile.shapeLocks[name] || '', /^[0-9a-f]{16}$/, name);
    for (const method of Object.values(dependencies).flat()) assert.match(profile.methodLocks[method] || '', /^[0-9a-f]{16}$/, method);
});

test('every recipe of the pre-audit parser is accounted for by id', () => {
    const { rows, commit } = JSON.parse(fs.readFileSync(path.join(output, 'supreme.history.json'), 'utf8'));
    const count = (audit, current) => rows.filter(row => row.audit === audit && (!current || row.current === current)).length;
    assert.equal(commit, profile.commit);
    assert.equal(new Set(rows.map(row => row.id)).size, 284);
    assert.deepEqual([count('UNCHANGED'), count('CORRECTED'), count('WITHDRAWN')], [117, 68, 99]);
    assert.deepEqual([count('UNCHANGED', 'SAME_AS_ORIGINAL'), count('CORRECTED', 'SAME_AS_CORRECTED'), count('WITHDRAWN', 'SAME_AS_ORIGINAL')], [112, 68, 99]);
    assert.equal(rows.filter(row => row.current === 'EXTERNAL_DISPLAY_NOT_COMPARED').length, 5);
    assert.equal(rows.every(row => row.registry === 'MATCH'), true);
    const slots = new Map(expected.registrations.map(entry => [entry.id, entry.slots]));
    for (const { id, diff } of rows.filter(row => row.audit === 'CORRECTED')) {
        assert.deepEqual(diff.map(entry => [entry.slot, entry.was]), [[5, null]], id);
        assert.deepEqual([slots.get(id)[4].id, slots.get(id)[4].qty], diff[0].now, id);
    }
});

const HISTORY_PARSERS = { original: 'fda913e2eaf1172535fae95e23256d476c0d8732', audited: '5b467330840334f127b8cb0c1c6e8fc5a7421b7c' };
const HISTORY_RECIPES = { original: 'd35ae60c5ec63d7f4fa43bdc065d7fb675feab4f0cafb6f62daef115e2b87b2e', audited: 'b594870b235b69617d34d2b710283b678cc0870f7cd252088e92ca084d160132' };
function historyFailures({ parsers, replay, rows }) {
    const digest = ids => createHash('sha256').update(JSON.stringify(ids)).digest('hex');
    const ids = { original: rows.map(row => row.id), audited: rows.filter(row => row.audit !== 'WITHDRAWN').map(row => row.id) };
    return Object.keys(HISTORY_PARSERS).flatMap(name => [
        ...(parsers[name] === HISTORY_PARSERS[name] && replay[name].commit === parsers[name] ? [] : [name + ' commit']),
        ...(replay[name].recipes === ids[name].length && replay[name].idsSha256 === digest([...ids[name]].sort()) ? [] : [name + ' ids']),
        ...(replay[name].recipesSha256 === HISTORY_RECIPES[name] ? [] : [name + ' recipes'])]);
}

test('the history names two replayable parser commits and the exact ids each one produced', () => {
    const history = JSON.parse(fs.readFileSync(path.join(output, 'supreme.history.json'), 'utf8'));
    assert.deepEqual(historyFailures(history), []);
    assert.deepEqual([history.replay.original.recipes, history.replay.audited.recipes], [284, 185]);
    const { parsers, replay, rows } = history;
    assert.deepEqual(historyFailures({ parsers: { ...parsers, audited: '5b467336' }, replay, rows }), ['audited commit']);
    assert.deepEqual(historyFailures({ parsers, replay: { ...replay, original: { ...replay.original, commit: HISTORY_PARSERS.audited } }, rows }), ['original commit']);
    assert.deepEqual(historyFailures({ parsers, replay, rows: rows.slice(1) }).filter(value => value.startsWith('original')), ['original ids']);
    assert.deepEqual(historyFailures({ parsers, replay: { ...replay, audited: { ...replay.audited, recipesSha256: '0' } }, rows }), ['audited recipes']);
});

test('replacing the first ingredient of a recipe is caught', () => {
    const { checkCandidate } = require(path.join(bio, 'scripts/lib/addon-candidate-integrity.cjs'));
    const changed = structuredClone(candidates);
    changed.items.find(item => item.id === 'slimefun:SUPREME_ALLOY_TITANIUM').recipes[0].slots[0] = { kind: 'item', id: 'minecraft:dirt', qty: 7 };
    const found = checkCandidate({ candidate: changed, expected, profile }).failures;
    assert.deepEqual(found.filter(entry => entry.id === 'slimefun:SUPREME_ALLOY_TITANIUM').map(entry => entry.code), ['SLOT_LAYOUT', 'RECIPE_ID', 'RECIPE_FINGERPRINT', 'ROUTE_COVERAGE']);
    assert.equal(found.some(entry => entry.code === 'CANDIDATE_PIN'), true);
});

test('the three fabricators are structures to build, not crafting ingredients', () => {
    const blocks = Object.fromEntries(candidates.constructions.entries.map(entry => [entry.itemId.slice(28), entry.cells.map(cell => cell.block.slice(10))]));
    assert.deepEqual(blocks, {
        CORE: ['shroomlight', 'orange_stained_glass', 'shroomlight', 'iron_bars', 'iron_trapdoor', 'iron_bars', 'gold_block', 'dispenser', 'gold_block'],
        MAGICAL: ['crying_obsidian', 'purple_stained_glass', 'crying_obsidian', 'iron_bars', 'iron_trapdoor', 'iron_bars', 'netherite_block', 'dispenser', 'netherite_block'],
        GEAR: ['enchanting_table', 'dispenser', 'smithing_table', 'blue_stained_glass_pane', 'anvil', 'red_stained_glass_pane', 'blue_stained_glass_pane', 'blast_furnace', 'red_stained_glass_pane']
    });
    assert.equal(candidates.constructions.entries.every(entry => entry.consumption === 'NOT_CONSUMED_BY_CRAFTING' && entry.role === 'EQUIPMENT_CONSTRUCTION'), true);
    assert.deepEqual(candidates.items.find(item => item.id === 'slimefun:SUPREME_MULTIBLOCK_CORE').recipes[0].ingredients, []);
});

test('dusts and alloys reach the electric machines of the core', () => {
    const made = identifier => candidates.coreDerived.routes.filter(route => route.machineIdentifier === identifier).map(route => route.outputs[0].id.slice(17)).sort();
    assert.deepEqual(made('ELECTRIC_ORE_GRINDER'), ['DUST_AMETHYST', 'DUST_GLOW_INK', 'DUST_NETHERITE']);
    assert.deepEqual(made('ELECTRIC_SMELTERY'), ['ALLOY_ADAMANTIUM', 'ALLOY_AURUM', 'ALLOY_IRIDIUM', 'ALLOY_MANGANESE', 'ALLOY_PLATINUM', 'ALLOY_TITANIUM', 'ALLOY_ZIRCONIUM', 'THORNERITE']);
    assert.equal(candidates.coreDerived.routes.every(route => route.recipeProvider === 'supreme' && route.machines.every(target => target.provider === 'slimefun5')), true);
    assert.deepEqual(candidates.coreDerived.holds, []);
});

test('every Supreme alloy also reaches the electric smeltery that InfinityExpansion provides', () => {
    const { linkCoreMachines } = require('../../BIO engine/scripts/lib/addon-core-links.cjs');
    const load = (name, kind) => JSON.parse(require('node:fs').readFileSync(require('node:path').join(__dirname, '../../BIO engine/Addon Forward', name + '.' + kind + '.json'), 'utf8'));
    const all = require('../../BIO engine/BIO 相關模組/Slimefun解析器模塊/addon_forward_adapters.js').loadAdapters().profiles;
    const entries = ['supreme', 'infinityexpansion'].map(name => ({ candidate: load(name, 'candidates'), expected: load(name, 'expected'), profile: all[name] }));
    const supreme = entries[0].candidate, { links } = linkCoreMachines({ entries });
    const routes = supreme.coreDerived.routes.filter(route => route.machineIdentifier === 'ELECTRIC_SMELTERY');
    assert.deepEqual(routes.map(route => route.routeId).sort(), ['core-route-011118fa8a7b5729befe324a', 'core-route-12b22d935f820322d0e09994', 'core-route-73fefa8a4e80177e87f28a47', 'core-route-865f8abe0dff4c69634fa0ad', 'core-route-b6da92e7e24936752879b4d8', 'core-route-c53c2f9cc83c4c455e188942', 'core-route-dd91751b9666a23669b599a5', 'core-route-fd58e5e0331538bd01ffc716']);
    assert.deepEqual(links.map(link => [link.routeId, link.machineId]).sort(), routes.map(route => [route.routeId, 'slimefun:ADVANCED_SMELTERY']).sort());
    assert.ok(routes.some(route => route.outputs[0].id === 'slimefun:SUPREME_ALLOY_TITANIUM'));
});
