const { createHash } = require('node:crypto');
const reader = require('../../BIO 相關模組/搜尋介面模塊/bio_reader_v4');

function formalPreferred(index, id) {
    const match = index.inventory.get('item', id);
    if (match.presence === 'MISSING') return null;
    if (match.presence !== 'PRESENT') throw new Error('正式 BIO 身分有歧義：' + id);
    const file = match.matches[0].path;
    const doc = index.documents.find(value => value.path === file);
    const parsed = reader.parseBIO(doc.text, doc.frontmatter);
    const preferred = parsed.recipes.filter(route => route.preferred);
    if (parsed.diagnostics.length || preferred.length !== 1)
        throw new Error('既有 BIO 須先確認唯一 Preferred：' + file);
    const route = preferred[0];
    return { path: file, sha256: createHash('sha256').update(doc.text).digest('hex'),
        label: [route.provider, route.machine, reader.recipeLabel(route)].filter(Boolean).join(' ｜ ') };
}

function validatePreferredUpdate(update, formal) {
    if (!update) return;
    if (!['preserve', 'replace'].includes(update.mode) || !formal ||
        update.path !== formal.path || update.sha256 !== formal.sha256)
        throw new Error('正式 BIO 或 Preferred 已變更，請重新開啟審核並確認通用預設');
}

function replacePreferred(text, metadata, select) {
    const positions = [], markers = [];
    const parsed = reader.parseBIO(text, metadata, {
        onRecipe: (route, line) => positions.push({ route, line }), onPreferred: line => markers.push(line)
    });
    const selected = positions.filter(value => select(value.route));
    if (parsed.diagnostics.length || selected.length !== 1)
        throw new Error('無法唯一對應要改用的通用預設配方');
    if (selected[0].route.preferred) return text;
    const front = text.match(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/);
    const firstLine = front ? front[0].split('\n').length - 1 : 0;
    const remove = new Set(markers.map(line => firstLine + line));
    const target = firstLine + selected[0].line;
    const newline = text.includes('\r\n') ? '\r\n' : '\n';
    const rows = text.match(/[^\n]*\n|[^\n]+$/g) || [];
    const output = rows.map((line, index) => (index === target ? '<!-- preferred -->' + newline : '') +
        (remove.has(index) ? '' : line)).join('');
    const verified = reader.parseBIO(output, metadata);
    if (verified.diagnostics.length || verified.recipes.filter(route => route.preferred).length !== 1 ||
        !verified.recipes.some(route => route.preferred && select(route)))
        throw new Error('通用預設更新未通過唯一性驗證');
    return output;
}

function updateStagePreferred(text, metadata, edits) {
    if (!edits.length) return text;
    const positions = [], removed = new Set(), added = new Map();
    const parsed = reader.parseBIO(text, metadata, { onRecipe: (route, line) => positions.push({ route, line }) });
    const front = text.match(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/);
    const firstLine = front ? front[0].split('\n').length - 1 : 0;
    const newline = text.includes('\r\n') ? '\r\n' : '\n';
    const rows = text.match(/[^\n]*\n|[^\n]+$/g) || [];
    for (const { stage, select } of edits) {
        const owners = positions.filter(value => select ? select(value.route) : value.route.preferredStages?.includes(stage));
        if (parsed.diagnostics.length || owners.length !== 1) throw new Error('無法唯一對應階段預設配方：' + stage);
        const at = firstLine + owners[0].line;
        if (select) { added.set(at, [...(added.get(at) || []), '<!-- preferred: ' + stage + ' -->' + newline]); continue; }
        let index = at - 1;
        while (index >= firstLine && rows[index].match(/^\s*<!--\s*preferred\s*:\s*(.*?)\s*-->\s*$/)?.[1] !== stage) index--;
        if (index < firstLine) throw new Error('找不到階段預設標記：' + stage);
        removed.add(index);
    }
    const output = rows.map((line, index) => (added.get(index) || []).join('') + (removed.has(index) ? '' : line)).join('');
    const verified = reader.parseBIO(output, metadata);
    if (verified.diagnostics.length || edits.some(({ stage, select }) => {
        const owners = verified.recipes.filter(route => route.preferredStages?.includes(stage));
        return select ? owners.length !== 1 || !select(owners[0]) : owners.length;
    })) throw new Error('階段預設更新未通過唯一性驗證');
    return output;
}

module.exports = { formalPreferred, validatePreferredUpdate, replacePreferred, updateStagePreferred };
