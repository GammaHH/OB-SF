const reader = require('../../BIO 相關模組/搜尋介面模塊/bio_reader_v4');

function materialText(value) {
    const choices = value.choices?.length ? '擇一（' + value.choices.map(choice => (choice.label || choice.name.split('/').pop()) +
        (choice.qty === 1 || choice.qty == null ? '' : ' ×' + choice.qty)).join('、') + '）' : null;
    return (choices || value.label || value.name.split('/').pop()) + ' ×' + value.qty;
}

function compareRoutes(before, after, resolve = name => name) {
    const changes = [], add = (field, a, b) => { if (a !== b) changes.push({ field, before: a || '無', after: b || '無' }); };
    const machine = route => route.machineLabel || String(route.machine || '').split('/').pop();
    const materialKey = value => JSON.stringify([resolve(value.name), value.qty, Boolean(value.excludeSelf),
        (value.choices || []).map(choice => JSON.stringify([resolve(choice.name), choice.qty])).sort()]);
    if (resolve(before.machine) !== resolve(after.machine)) add('設備', machine(before), machine(after));
    const left = before.ingredients.map(value => [materialKey(value), materialText(value)]);
    const added = [];
    for (const value of after.ingredients) {
        const index = left.findIndex(([key]) => key === materialKey(value));
        if (index >= 0) left.splice(index, 1); else added.push(materialText(value));
    }
    if (left.length || added.length) changes.push({ field: '材料', before: left.map(([, text]) => text).join(' + ') || '無', after: added.join(' + ') || '無' });
    add('批產量', String(before.output), String(after.output));
    const chance = value => value.chance ? value.chance.numerator + '/' + value.chance.denominator : '必定產出';
    add('機率', chance(before), chance(after));
    const byproducts = value => (reader.routeOutputSemantics(value).byproducts || []).map(([name, qty]) => name.split('/').pop() + ' ×' + qty).join('、');
    add('附帶產出', byproducts(before), byproducts(after));
    return changes;
}

module.exports = { compareRoutes };
