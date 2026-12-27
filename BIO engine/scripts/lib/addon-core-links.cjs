'use strict';

const path = require('node:path');

const { DERIVED_SCHEMA, routeTicks } = require(path.join(__dirname, '..', '..', 'BIO 相關模組', 'Slimefun解析器模塊', 'addon_core_routes.js'));

const { checkCandidate } = require(path.join(__dirname, 'addon-candidate-integrity.cjs'));

const LINK_SCHEMA = 'OB-SF Addon Core Machine Links 1';

function joinMachines({ candidates, enabled = null }) {
    const derived = [...new Map(candidates.map(candidate => [candidate.addon, candidate])).values()].sort((left, right) => (left.addon < right.addon ? -1 : 1));
    if (derived.length !== candidates.length) throw new Error('同一附屬提供了多份候選');
    if (new Set(derived.map(candidate => candidate.coreDerived.coreCommit)).size > 1) throw new Error('候選的核心版本不同，不能互相關聯');
    for (const { addon, coreDerived } of derived) if (coreDerived.schema !== DERIVED_SCHEMA || coreDerived.machineScope !== 'CORE_AND_PROVIDER') throw new Error(addon + ' 的衍生路線範圍未確認');
    const duplicated = (values, label) => { if (new Set(values).size !== values.length) throw new Error(label + '重複，無法建立唯一關聯'); };
    duplicated(derived.flatMap(candidate => candidate.coreDerived.routes.map(route => route.routeId)), '衍生路線');
    duplicated(derived.flatMap(candidate => candidate.coreDerived.providedMachines.map(machine => machine.id)), '核心類機器');
    const active = id => !enabled || enabled.has(id);
    const machines = derived.flatMap(candidate => candidate.coreDerived.providedMachines).filter(machine => active(machine.id));
    const links = [], holds = [];
    for (const { addon, coreDerived } of derived) for (const route of coreDerived.routes) {
        if (!route.derivedFrom.some(origin => active(origin.itemId) && active(origin.sourceMachine))) continue;
        for (const machine of machines.filter(entry => entry.machineIdentifier === route.machineIdentifier && entry.provider !== addon)) {
            const identity = { routeId: route.routeId, machineIdentifier: route.machineIdentifier, recipeProvider: route.recipeProvider, machineId: machine.id, machineProvider: machine.provider };
            if (route.inputs.length > machine.inputSlots) { holds.push({ ...identity, code: 'INPUT_SLOTS_EXCEEDED' }); continue; }
            links.push({ ...identity, speed: machine.speed, energyPerTick: machine.energyPerTick, ticks: routeTicks(route.baseSeconds, machine.speed),
                state: enabled ? 'ENABLED_IN_SNAPSHOT' : 'NOT_CHECKED', evidence: ['SOURCE_VERIFIED'], execution: 'NOT_VERIFIED' });
        }
    }
    return { schema: LINK_SCHEMA, addons: derived.map(candidate => candidate.addon), links, holds };
}

function linkCoreMachines({ entries, enabled = null }) {
    for (const { candidate, expected, profile } of entries) {
        const { failures } = checkCandidate({ candidate, expected, profile });
        if (failures.length) throw new Error(candidate.addon + ' 未通過候選完整性檢查，不建立關聯：' + [...new Set(failures.map(entry => entry.code))].join('、'));
    }
    return joinMachines({ candidates: entries.map(entry => entry.candidate), enabled });
}

const enabledItems = registry => new Set(registry.items.filter(item => item.state === 'ENABLED').map(item => 'slimefun:' + item.id));

module.exports = { linkCoreMachines, joinMachines, enabledItems, LINK_SCHEMA };
