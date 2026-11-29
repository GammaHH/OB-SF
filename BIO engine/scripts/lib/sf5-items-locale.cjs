

function readSF5ItemNames(text) {
    const names = new Map(), ids = new Set();
    let id;
    for (const [index, line] of text.replace(/^\uFEFF/, '').split(/\r?\n/).entries()) {
        if (/^\S/.test(line) && !/^#/.test(line)) {
            id = line.match(/^([A-Z0-9_.-]+):[ \t]*(?:#.*)?$/)?.[1];
            if (!id) throw new Error('無法辨識繁中語言檔的物品區塊，第 ' + (index + 1) + ' 行');
            if (ids.has(id)) throw new Error('繁中語言檔的物品 ID 重複：' + id);
            ids.add(id);
        }
        if (!id || !/^  name:/.test(line)) continue;
        const scalar = line.match(/^  name:[ \t]*("(?:[^"\\]|\\.)*")[ \t]*(?:#.*)?$/)?.[1];
        if (!scalar || names.has(id)) throw new Error('繁中語言檔的 name 欄位無效或重複：' + id);
        const name = JSON.parse(scalar).replace(/[&§](?:#[0-9a-f]{6}|[0-9a-fk-or])/gi, '').trim();
        names.set(id, name);
    }
    if (!names.size) throw new Error('繁中語言檔沒有可用的物品名稱');
    return names;
}

module.exports = { readSF5ItemNames };
