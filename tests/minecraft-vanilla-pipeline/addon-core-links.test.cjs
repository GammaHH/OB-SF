const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const bio = path.join(__dirname, '../../BIO engine');
const output = path.join(bio, 'Addon Forward');
const { linkCoreMachines, joinMachines, enabledItems } = require(path.join(bio, 'scripts/lib/addon-core-links.cjs'));

const candidates = () => fs.readdirSync(output).filter(name => name.endsWith('.candidates.json')).map(name => JSON.parse(fs.readFileSync(path.join(output, name), 'utf8')));
const { profiles } = require(path.join(bio, 'BIO 相關模組/Slimefun解析器模塊/addon_forward_adapters.js')).loadAdapters();
const entries = () => candidates().map(candidate => ({ candidate, expected: JSON.parse(fs.readFileSync(path.join(output, candidate.addon + '.expected.json'), 'utf8')), profile: profiles[candidate.addon] }));
const SMELTER = 'slimefun:ADVANCED_SMELTERY';
const everything = list => new Set(['slimefun:SMELTERY', 'slimefun:GRIND_STONE', 'slimefun:ORE_CRUSHER', ...list.flatMap(candidate => candidate.items.map(item => item.id))]);

test('a core machine of one addon is linked to every matching route of the others, without copying the recipe', () => {
    const list = candidates(), before = JSON.stringify(list);
    const { links, holds } = joinMachines({ candidates: list });
    const wanted = list.filter(candidate => candidate.addon !== 'infinityexpansion').flatMap(candidate => candidate.coreDerived.routes.filter(route => route.machineIdentifier === 'ELECTRIC_SMELTERY'));
    assert.deepEqual(links.filter(link => link.recipeProvider === 'dynatech').map(link => link.routeId), ['core-route-3787275b5f590aa87ca92579']);
    assert.deepEqual(links.map(link => link.routeId).sort(), wanted.map(route => route.routeId).sort());
    assert.deepEqual(holds, []);
    for (const link of links) {
        assert.deepEqual([link.machineId, link.machineProvider, link.speed, link.energyPerTick, link.ticks, link.state, link.execution], [SMELTER, 'infinityexpansion', 24, 240, 1, 'NOT_CHECKED', 'NOT_VERIFIED']);
        assert.notEqual(link.recipeProvider, link.machineProvider);
        assert.equal('inputs' in link || 'outputs' in link, false);
    }
    assert.equal(JSON.stringify(list), before);
});

test('links follow what is enabled, and vanish without the addon that provides the machine', () => {
    const list = candidates(), all = everything(list), full = joinMachines({ candidates: list, enabled: all });
    assert.ok(full.links.length);
    assert.ok(full.links.every(link => link.state === 'ENABLED_IN_SNAPSHOT'));
    const without = id => joinMachines({ candidates: list, enabled: new Set([...all].filter(value => value !== id)) }).links;
    assert.deepEqual(without(SMELTER), []);
    assert.deepEqual(without('slimefun:SMELTERY'), []);
    assert.equal(without('slimefun:DYNATECH_STAINLESS_STEEL_INGOT').length, full.links.length - 1);
    assert.deepEqual(joinMachines({ candidates: list.filter(candidate => candidate.addon !== 'infinityexpansion'), enabled: all }).links, []);
});

test('linking is repeatable, independent of order, and refuses duplicate or mismatched candidates', () => {
    const list = candidates(), once = joinMachines({ candidates: list });
    assert.deepEqual(joinMachines({ candidates: [...list].reverse() }), once);
    assert.equal(new Set(once.links.map(link => link.routeId + link.machineId)).size, once.links.length);
    assert.throws(() => joinMachines({ candidates: [...list, list[0]] }), /多份候選/);
    const twice = structuredClone(list), offered = twice.find(candidate => candidate.addon === 'infinityexpansion').coreDerived;
    offered.providedMachines.push(offered.providedMachines[0]);
    assert.throws(() => joinMachines({ candidates: twice }), /核心類機器重複/);
    const repeated = structuredClone(list), { routes } = repeated.find(candidate => candidate.addon === 'dynatech').coreDerived;
    routes.push(routes[0]);
    assert.throws(() => joinMachines({ candidates: repeated }), /衍生路線重複/);
    const other = structuredClone(list);
    other[0].coreDerived.coreCommit = 'other';
    assert.throws(() => joinMachines({ candidates: other }), /核心版本不同/);
    const unscoped = structuredClone(list);
    delete unscoped[0].coreDerived.machineScope;
    assert.throws(() => joinMachines({ candidates: unscoped }), /範圍未確認/);
});

test('a machine with too few input slots is held instead of linked', () => {
    const list = candidates();
    list.find(candidate => candidate.addon === 'infinityexpansion').coreDerived.providedMachines[0].inputSlots = 1;
    const { links, holds } = joinMachines({ candidates: list });
    assert.deepEqual(links, []);
    assert.ok(holds.length && holds.every(hold => hold.code === 'INPUT_SLOTS_EXCEEDED'));
});

test('only items the registry reports as enabled count as enabled', () => {
    assert.deepEqual([...enabledItems({ items: [{ id: 'A', state: 'ENABLED' }, { id: 'B', state: 'DISABLED' }, { id: 'C' }] })], ['slimefun:A']);
});

test('links are only built from candidates that pass the integrity check', () => {
    const list = entries();
    assert.deepEqual(linkCoreMachines({ entries: list }), joinMachines({ candidates: candidates() }));
    list.find(entry => entry.candidate.addon === 'dynatech').candidate.coreDerived.routes[0].machineIdentifier = 'ELECTRIC_SMELTERY';
    assert.throws(() => linkCoreMachines({ entries: list }), /dynatech 未通過候選完整性檢查/);
    assert.throws(() => linkCoreMachines({ entries: entries().map(entry => ({ ...entry, profile: { ...entry.profile, candidateSha256: '0'.repeat(64) } })) }), /CANDIDATE_PIN/);
});
