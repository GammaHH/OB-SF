'use strict';

const fs = require('node:fs');
const path = require('node:path');

const cell = value => String(value ?? '—').replaceAll('|', '\\|').replaceAll('\n', ' ');
const table = (head, rows) => (rows.length ? ['| ' + head.join(' | ') + ' |', '| ' + head.map(() => '---').join(' | ') + ' |', ...rows.map(row => '| ' + row.map(cell).join(' | ') + ' |')].join('\n') : '無。');
const group = (list, key) => list.reduce((all, value) => all.set(key(value), [...(all.get(key(value)) || []), value]), new Map());
const slotText = value => (value ? value.id + '×' + value.qty : '空');
const signature = recipe => JSON.stringify([recipe.sourceType, recipe.output, (recipe.recipeKind === 'external' ? [] : recipe.slots || []).map(slot => slot && [slot.id, slot.qty])]);

function legacyRecipes(legacy) {
    const found = new Map();
    for (const recipe of legacy.items.flatMap(item => item.recipes.map(value => ({ id: item.id, ...value })))) found.set(recipe.id, [...(found.get(recipe.id) || []), recipe]);
    return found;
}

function acquisitionStatus(id, old, now, processes) {
    const shown = recipes => [...new Set(recipes.flatMap(recipe => recipe.slots || []).filter(Boolean).map(slot => slot.id))].sort();
    const before = shown(old), display = shown(now);
    const after = display.length ? display : [...new Set(processes.filter(entry => entry.outputs?.some(output => output.id === id)).flatMap(entry => entry.inputs.map(input => input.id)))].sort();
    if (!before.length || !after.length) return 'ACQUISITION_NOT_COMPARED';
    return JSON.stringify(before) === JSON.stringify(after) ? 'UNCHANGED' : 'ACQUISITION_CHANGED';
}

function compareHistory(result, legacy) {
    const before = legacyRecipes(legacy), known = new Map(legacy.items.map(item => [item.id, item]));
    const after = group(result.items.flatMap(item => item.recipes.map(recipe => ({ registeredAs: item.id, ...recipe }))), recipe => recipe.product?.id || recipe.registeredAs);
    const registered = new Set([...after.values()].flat().map(recipe => recipe.registeredAs)), rows = [];
    for (const id of [...new Set([...before.keys(), ...after.keys(), ...known.keys()])].sort()) {
        const old = before.get(id) || [], now = after.get(id) || [];
        const oldSet = old.map(signature).sort(), newSet = now.map(signature).sort();
        const external = [...old, ...now].some(recipe => recipe.recipeKind === 'external');
        const status = !old.length && !now.length ? (registered.has(id) ? 'PRODUCT_IS_ANOTHER_ITEM' : 'STILL_WITHOUT_RECIPE') : !old.length ? 'NEW_COVERAGE' : !now.length ? 'REGRESSION'
            : JSON.stringify(oldSet) === JSON.stringify(newSet) ? (external ? acquisitionStatus(id, old, now, result.processes || []) : 'UNCHANGED') : oldSet.every(value => newSet.includes(value)) ? 'NEW_COVERAGE' : 'CORRECTION';
        rows.push({ id, status, basis: external ? '取得方式、來源物品與產量' : '機器、九格與產量', was: known.get(id)?.acquisition.join(', ') || '未收錄', old, now });
    }
    return rows;
}

function difference({ old: [left], now: [right] }) {
    if (!left || !right) return '';
    if (left.output !== right.output) return '產量 ' + left.output + ' → ' + right.output;
    if (left.sourceType !== right.sourceType) return '機器 ' + left.sourceType + ' → ' + right.sourceType;
    const size = Math.max(left.slots?.length || 0, right.slots?.length || 0);
    return Array.from({ length: size }, (_, index) => [index, slotText(left.slots?.[index]), slotText(right.slots?.[index])])
        .filter(([, a, b]) => a !== b).map(([index, a, b]) => '第 ' + (index + 1) + ' 格 ' + a + ' → ' + b).join('；');
}

const sources = recipes => [...new Set(recipes.flatMap(recipe => recipe.slots || []).filter(Boolean).map(slot => slot.id))].join('、') || '未記錄';

function matrices(result, legacy = null) {
    const processes = result.processes, name = entry => entry.machine || entry.recipeType || '世界互動';
    const history = legacy ? compareHistory(result, legacy) : [];
    const tally = [...group(history, row => row.status)].map(([status, rows]) => [status, rows.length]).sort();
    const cross = result.items.flatMap(item => item.recipes.filter(recipe => recipe.product).map(recipe => [item.id, recipe.product.id, recipe.product.qty, recipe.product.provider, recipe.recipeProvider]));
    const obligations = [...group(processes.flatMap(entry => (entry.limits || []).map(limit => ({ limit, machine: name(entry) }))), entry => entry.limit)];
    return [
        '# ' + result.addon + ' 對帳與待證矩陣', '',
        '由 `addon-matrices.cjs` 從候選檔產生；數字不含實機執行證據。', '',
        '## 註冊對帳', '',
        table(['狀態', '筆數'], [...group(result.reconciliation, entry => entry.status)].map(([status, rows]) => [status, rows.length])), '',
        ...(legacy ? ['## 歷史差異（以產物 ID 對照舊 Parser）', '', table(['分類', '產物數'], tally), '',
            '外部取得配方的展示格不是消耗材料，只比對取得方式、來源物品 ID 與產量；兩側任一沒有來源資料即列為 ACQUISITION_NOT_COMPARED，不算相同。', '',
            '### 取得來源不同或未比對', '', table(['產物', '分類', '舊展示來源', '新來源'], history.filter(row => row.status.startsWith('ACQUISITION_')).map(row => [row.id, row.status, sources(row.old), sources(row.now) ])), '',
            '### 更正', '', table(['產物', '差異'], history.filter(row => row.status === 'CORRECTION').map(row => [row.id, difference(row)])), '',
            '### 新增涵蓋（依舊狀態）', '', table(['舊 Parser 狀態', '產物數', 'ID'], [...group(history.filter(row => row.status === 'NEW_COVERAGE'), row => row.was)].map(([was, rows]) => [was, rows.length, rows.map(row => row.id.replace('slimefun:', '')).join('、')])), '',
            '### 退步', '', table(['產物', '舊狀態'], history.filter(row => row.status === 'REGRESSION').map(row => [row.id, row.was])), ''] : []),
        '## 加工涵蓋', '',
        table(['裝置', '機制', '比對方式', '筆數', '時間（tick）', '每 tick 耗能', '狀態'], [...group(processes, name)].sort(([a], [b]) => (a < b ? -1 : 1)).map(([machine, rows]) => {
            const distinct = pick => [...new Set(rows.map(pick).filter(value => value !== undefined && value !== null))].join('、') || '—';
            return [machine, distinct(row => row.mechanism), distinct(row => row.matching), rows.length, distinct(row => row.timing?.ticks), distinct(row => row.energyPerTick), distinct(row => row.execution)];
        })), '',
        '## 他身分產物', '', table(['註冊物品', '實際產物', '數量', '物品提供者', '配方提供者'], cross), '',
        '## HOLD', '', table(['代碼', '裝置', '原因'], result.holds.map(entry => [entry.code, entry.machine, entry.reason])), '',
        '## 實機待證事項', '', '以下是讀原始碼得到的行為，尚未在伺服器上執行驗證。', '',
        table(['行為', '裝置數', '流程數', '代表裝置'], obligations.map(([limit, rows]) => { const machines = [...new Set(rows.map(row => row.machine))]; return [limit, machines.length, rows.length, machines[0]]; })), ''
    ].join('\n');
}

function main(argv) {
    const options = Object.fromEntries(argv.map(argument => {
        const match = /^--([a-z-]+)=(.*)$/.exec(argument);
        if (!match) throw new Error('參數格式應為 --名稱=值：' + argument);
        return [match[1], match[2]];
    }));
    if (!options.candidates) throw new Error('缺少 --candidates');
    const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
    const result = read(options.candidates), legacy = options.legacy ? read(options.legacy) : null;
    fs.writeFileSync(options.out || path.join(path.dirname(options.candidates), result.addon + '.matrices.md'), matrices(result, legacy));
    if (legacy) console.log(JSON.stringify(Object.fromEntries([...group(compareHistory(result, legacy), row => row.status)].map(([status, rows]) => [status, rows.length]))));
}

if (require.main === module) main(process.argv.slice(2));

module.exports = { matrices, compareHistory };
