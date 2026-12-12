const { collectBIODocuments } = require('../../scripts/lib/bio-documents.cjs');
const { buildDependencyIndex } = require('../../scripts/lib/bio-dependency-index.cjs');
const explore = require('../../scripts/lib/bio-explore.cjs');

const stages = [['', '通用預設'], ['early', '前期'], ['mid', '中期'], ['late', '後期']];
const autoNodeLimit = 150;
const listLimit = 100;

function renderExplorer(container, index, { openLink }) {
    const entries = new Map(index.entries.map(entry => [entry.path, entry]));
    const state = { target: null, mode: 'dependencies', stage: '', depth: 2,
        routeChoices: new Map(), ingredientChoices: new Map(), opened: new Map() };

    const controls = container.createEl('div', { cls: 'obsf-explorer-controls' });
    const query = controls.createEl('input', { attr: { type: 'search', placeholder: '物品名稱或 ID' } });
    const matches = controls.createEl('div');
    const select = (label, options, value, apply) => {
        const wrapper = controls.createEl('label', { text: label + ' ' });
        const box = wrapper.createEl('select');
        for (const [optionValue, text] of options) box.createEl('option', { text, attr: { value: optionValue } });
        box.value = value;
        box.addEventListener('change', () => { apply(box.value); draw(); });
        return box;
    };
    select('檢視', [['dependencies', '需要什麼'], ['usedBy', '能做什麼']], state.mode, value => { state.mode = value; });
    select('階段', stages, state.stage, value => { state.stage = value; });
    select('預設展開層數', [1, 2, 3, 4, 5].map(value => [String(value), String(value)]), String(state.depth),
        value => { state.depth = Number(value); state.opened.clear(); });
    const output = container.createEl('div');

    function setTarget(file) {
        state.target = file;
        state.opened.clear();
        matches.replaceChildren();
        query.value = explore.bioName(file);
        draw();
    }

    function search() {
        const found = explore.findTargets(index, query.value);
        matches.replaceChildren();
        if (found.length === 1) return setTarget(found[0]);
        if (!found.length) matches.createEl('p', { text: '找不到符合的 BIO' });
        for (const file of found.slice(0, 20))
            matches.createEl('button', { text: file.replace(/\.md$/i, '') }).addEventListener('click', () => setTarget(file));
        if (found.length > 20) matches.createEl('p', { text: '另有 ' + (found.length - 20) + ' 筆，請輸入更完整的名稱' });
    }
    query.addEventListener('change', search);

    function bioLink(parent, file) {
        const anchor = parent.createEl('a', { text: explore.bioName(file), cls: 'internal-link', attr: { href: file } });
        anchor.addEventListener('click', event => {
            event?.preventDefault?.();
            event?.stopPropagation?.();
            openLink(file);
        });
        return anchor;
    }

    function choiceBox(parent, options, value, apply) {
        const box = parent.createEl('select');
        for (const [optionValue, text] of options) box.createEl('option', { text, attr: { value: optionValue } });
        box.value = value;
        box.addEventListener('change', () => { apply(box.value); draw(); });
    }

    function drawNode(parent, node, trail, level, auto) {
        const { file, item } = node;
        const row = [];
        if (item?.role === 'equipment') row.push('設備');
        if (item?.role === 'material') row.push('×' + item.qty);
        const entry = file && entries.get(file);
        const cycle = file && trail.includes(file);
        const dependencies = entry && !cycle
            ? explore.dependenciesOf(entry, { ...state, entries, trail: [...trail, file] }) : { route: null, items: [] };
        const { route, items, stageFallback, simulated } = dependencies;
        if (item?.cycleFallback) row.push('Tag 代表材料遇到循環，改用另一個成員');
        if (!file) row.push(explore.states[item.choice.status] + (item.choice.status === 'AMBIGUOUS'
            ? '：' + item.choice.matches.join('、') + '。V4 搜尋介面可能已取其中一份，請改用完整路徑' : ''));
        else if (cycle) row.push(explore.states.cycle);
        else if (!route) row.push(explore.states['no-route']);
        else {
            if (route.external) row.push('外部取得');
            if (route.output > 1) row.push('每批產 ' + route.output);
            if (stageFallback) row.push('階段 Preferred 循環，已改用通用預設');
            if (simulated) row.push('手動指定（模擬）');
        }

        const branch = items.length > 0 || (entry && !cycle && entry.routes.length > 1);
        const element = parent.createEl(branch ? 'details' : 'div', { cls: 'obsf-explorer-node', attr: { style: 'margin-left: 1em' } });
        const label = element.createEl(branch ? 'summary' : 'span');
        if (file) bioLink(label, file); else label.createEl('span', { text: item.choice.name });
        if (row.length) label.createEl('span', { text: ' （' + row.join('；') + '）' });
        if (item?.choices.length > 1) choiceBox(label, item.choices.map(choice =>
            [choice.key, '改用 ' + choice.name.split('/').pop() + ' ×' + node.item.qty / item.choice.qty * choice.qty]),
            item.choice.key, value => state.ingredientChoices.set(item.key, value));
        if (!branch) return;

        const id = [...trail, file, item?.key ?? ''].join('\u0000');
        let filled = false;
        const fill = () => {
            if (filled) return;
            filled = true;
            if (entry.routes.length > 1) choiceBox(element, entry.routes.map(value => [value.key, value.label]), route.key,
                value => state.routeChoices.set(file, value));
            for (const child of items)
                drawNode(element, { file: child.choice.target, item: child }, [...trail, file], level + 1, auto);
        };
        element.addEventListener('toggle', () => {
            state.opened.set(id, element.open);
            if (element.open) fill();
        });
        let open = state.opened.get(id);
        if (open === undefined) {
            open = level < state.depth && auto.count < autoNodeLimit && !auto.seen.has(file);
            if (open) { auto.count += items.length; auto.seen.add(file); }
        }
        if (open) { element.open = true; fill(); }
    }

    function drawUsedBy() {
        const result = explore.usedBy(index, state.target, { stage: state.stage });
        for (const [title, rows] of [['直接使用', result.rows.filter(row => row.direct)], ['間接影響', result.rows.filter(row => !row.direct)]]) {
            const section = output.createEl('details', {});
            section.open = title === '直接使用';
            section.createEl('summary', { text: title + '（' + rows.length + '）' });
            for (const row of rows.slice(0, listLimit)) {
                const line = section.createEl('div');
                bioLink(line, row.path);
                const notes = [explore.dependencyLevel(row), row.roles.includes('equipment') ? '作為設備' : '', row.final ? '最終產品' : ''].filter(Boolean);
                line.createEl('span', { text: ' （' + notes.join('；') + '） ' });
                line.createEl('button', { text: '查看' }).addEventListener('click', () => setTarget(row.path));
            }
            if (rows.length > listLimit) section.createEl('p', { text: '另有 ' + (rows.length - listLimit) + ' 筆，完整清單請用 CLI explore --used-by' });
        }
        if (result.byproductOf.length) {
            output.createEl('p', { text: '作為副產物出現於：' });
            for (const file of result.byproductOf) bioLink(output.createEl('div'), file);
        }
    }

    function draw() {
        output.replaceChildren();
        if (!state.target) return output.createEl('p', { text: '輸入物品名稱後按 Enter。' });
        if (state.mode === 'usedBy') return drawUsedBy();
        drawNode(output, { file: state.target, item: null }, [], 0, { count: 0, seen: new Set() });
    }

    draw();
    return { setTarget, search, state };
}

async function openExplorer(container, app) {
    const vault = app.vault.adapter.getBasePath();
    const index = await buildDependencyIndex(collectBIODocuments(vault, 'formal'));
    return renderExplorer(container, index, { openLink: file => app.workspace.openLinkText(file, '', false) });
}

module.exports = { renderExplorer, openExplorer };
