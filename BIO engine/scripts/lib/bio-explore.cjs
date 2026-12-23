const path = require('node:path');
const reader = require('../../BIO 相關模組/搜尋介面模塊/bio_reader_v4');

const bioName = file => path.posix.basename(file).replace(/\.md$/i, '');
const entryMap = index => new Map(index.entries.map(entry => [entry.path, entry]));

function findTargets(index, query) {
    const wanted = String(query ?? '').trim().replace(/\.md$/i, '').normalize('NFC').toLowerCase();
    if (!wanted) return [];
    const matches = test => index.entries.filter(entry => test(value => String(value ?? '').replace(/\.md$/i, '').normalize('NFC').toLowerCase(), entry));
    for (const test of [
        (key, entry) => key(entry.path) === wanted,
        (key, entry) => key(bioName(entry.path)) === wanted,
        (key, entry) => key(entry.id) === wanted || key(entry.identity) === wanted || String(entry.identity).toLowerCase().endsWith(':' + wanted),
        (key, entry) => key(bioName(entry.path)).includes(wanted) || key(entry.id).includes(wanted)
    ]) {
        const found = matches(test);
        if (found.length) return found.map(entry => entry.path);
    }
    return [];
}

const wouldCycle = (entries, target, trail) =>
    reader.dependencyWouldCycle(target, trail, file => Boolean(entries?.get(file)?.collection));

function stageRouteWouldCycle(entries, route, trail) {
    if (route.external || route.tagRepresentative) return false;
    if (route.machine?.target && trail.includes(route.machine.target)) return true;
    return route.ingredients.some(ingredient => ingredient.choices.every(choice =>
        choice.target && wouldCycle(entries, choice.target, trail)));
}

function routeFor(entry, { stage = '', routeChoices = new Map(), entries, trail = [entry.path] } = {}) {
    const manual = entry.routes.find(route => route.key === routeChoices.get(entry.path));
    if (manual) return { route: manual, manual: true, stageFallback: false };
    const staged = reader.preferredRecipe(entry.routes, stage) || null;
    const universal = staged && reader.preferredRecipe(entry.routes);
    const stageFallback = Boolean(staged && universal !== staged && stageRouteWouldCycle(entries, staged, trail));
    return { route: stageFallback ? universal : staged, manual: false, stageFallback };
}

const chosenRoute = (entry, options) => routeFor(entry, options).route;

const choiceKey = (file, route, position) => reader.ingredientKey(file, route.key, position);

function dependenciesOf(entry, options = {}) {
    const { entries, trail = [entry.path] } = options;
    const { route, manual: manualRoute, stageFallback } = routeFor(entry, options);
    if (!route) return { route: null, items: [] };
    let simulated = manualRoute;
    const items = route.ingredients.map((ingredient, position) => {
        const key = choiceKey(entry.path, route, position);
        const wanted = options.ingredientChoices?.get(key);
        const manual = ingredient.choices.find(value => value.key === wanted) || ingredient.choices.find(value => value.name === wanted);
        let choice = manual || ingredient.choices.find(value => value.selected) || ingredient.choices[0];
        let cycleFallback = null;
        if (!manual && route.tagRepresentative && choice.target && wouldCycle(entries, choice.target, trail)) {
            const viable = ingredient.choices.find(value => !value.target || !wouldCycle(entries, value.target, trail));
            if (viable) { cycleFallback = { from: choice.name, to: viable.name }; choice = viable; }
        }
        if (manual) simulated = true;
        return { role: 'material', qty: ingredient.qty * (ingredient.choices.length > 1 ? choice.qty : 1), key, choice,
            choices: ingredient.choices, cycleFallback };
    });
    if (route.machine) items.push({ role: 'equipment', qty: 1, key: null, choice: route.machine, choices: [route.machine] });
    return { route, items, stageFallback, simulated };
}

function expandTree(index, target, { depth = 4, stage = '', routeChoices = new Map(), ingredientChoices = new Map(), maxNodes = 2000 } = {}) {
    const entries = entryMap(index);
    const occurrences = new Map(), equipment = new Set(), unresolved = new Map(), cycles = [];
    const expanded = new Set(), stack = [];
    let nodes = 0, truncated = false;
    function visit(file, qty, role, level) {
        const entry = entries.get(file);
        const node = { path: file, name: bioName(file), qty, role, children: [] };
        nodes++;
        occurrences.set(file, (occurrences.get(file) || 0) + 1);
        if (stack.includes(file)) {
            const base=role==='material' && entry.routes.find(r=>r.external && r.confirmedBase && !r.pending);
            if (base) return {...node, external:true, baseFallback:true, routeLabel:base.label, output:base.output};
            node.state = 'cycle';
            cycles.push([...stack.slice(stack.indexOf(file)), file]);
            return node;
        }
        const { route, items, stageFallback, simulated } = dependenciesOf(entry,
            { stage, routeChoices, ingredientChoices, entries, trail: [...stack, file] });
        if (!route) { node.state = 'no-route'; return node; }
        Object.assign(node, { output: route.output, routeLabel: route.label, routes: entry.routes.length, external: route.external,
            stageFallback, simulated });
        if (!items.length) return node;
        if (expanded.has(file)) { node.state = 'shared'; return node; }
        if (level >= depth || nodes >= maxNodes) { node.state = 'collapsed'; truncated = true; return node; }
        expanded.add(file);
        stack.push(file);
        for (const item of items) {
            if (nodes >= maxNodes) { truncated = true; node.state = 'collapsed'; break; }
            if (item.role === 'equipment' && item.choice.target) equipment.add(item.choice.target);
            if (!item.choice.target) {
                unresolved.set(item.choice.name, { status: item.choice.status, matches: item.choice.matches || [] });
                nodes++;
                node.children.push({ path: null, name: item.choice.name, qty: item.qty, role: item.role, state: item.choice.status, children: [] });
                continue;
            }
            const child = visit(item.choice.target, item.qty, item.role, level + 1);
            if (item.choices.length > 1) child.alternatives = item.choices.length;
            if (item.cycleFallback) child.cycleFallback = item.cycleFallback;
            node.children.push(child);
        }
        stack.pop();
        return node;
    }
    if (!entries.has(target)) throw new Error('索引中沒有這份 BIO：' + target);
    const root = visit(target, 1, 'target', 0);
    return { root, truncated, cycles, equipment: [...equipment], unresolved: [...unresolved],
        shared: [...occurrences].filter(([file, count]) => count > 1 && file !== target).map(([file, count]) => ({ path: file, count })) };
}

const states = { cycle: '循環，停止展開', 'no-route': '沒有配方路線', shared: '共用，見前面展開處', collapsed: '超過深度，未展開',
    MISSING: '找不到 BIO', AMBIGUOUS: '多份 BIO 同名', UNBUILT_ID: '尚未建立 BIO', NOT_A_MACHINE: '設備指向材料集合' };
const notes_ = { stageFallback: '階段 Preferred 循環，已改用通用預設', cycleFallback: 'Tag 代表材料遇到循環，改用另一個成員',
    simulated: '手動指定（模擬，不代表 V4 實際取得路線）', ambiguous: 'V4 搜尋介面可能已取其中一份，請改用完整路徑' };
const link = (file, name) => /[\[\]|#]/.test(file) ? name : '[[' + file.replace(/\.md$/i, '') + '|' + name + ']]';

function renderTree(result) {
    const lines = ['# 依賴樹：' + result.root.name, '', '數量是上一層配方每批的投入量，未依產量換算；總量請用 V4 計算器。', ''];
    (function walk(node, level) {
        const notes = [node.role === 'equipment' ? '設備' : '', node.alternatives ? '另有 ' + (node.alternatives - 1) + ' 種替代材料' : '',
            node.routes > 1 ? '共 ' + node.routes + ' 條路線' : '', node.output > 1 ? '每批產 ' + node.output : '',
            node.baseFallback ? '循環回退 BASE' : node.external ? '外部取得' : '', node.stageFallback ? notes_.stageFallback : '',
            node.cycleFallback ? notes_.cycleFallback : '', node.simulated ? notes_.simulated : '', states[node.state] || ''].filter(Boolean);
        lines.push('\t'.repeat(level) + '- ' + (node.path ? link(node.path, node.name) : node.name) +
            (node.role === 'material' ? ' ×' + node.qty : '') + (notes.length ? ' （' + notes.join('；') + '）' : ''));
        for (const child of node.children) walk(child, level + 1);
    })(result.root, 0);
    const section = (title, values) => { if (values.length) lines.push('', '## ' + title, '', ...values.map(value => '- ' + value)); };
    section('生產設備', result.equipment.map(file => link(file, bioName(file))));
    section('重複使用', result.shared.map(row => link(row.path, bioName(row.path)) + '：' + row.count + ' 處'));
    section('未解析', result.unresolved.map(([name, { status, matches }]) => name + '（' + states[status] + '）' +
        (status === 'AMBIGUOUS' ? '：' + matches.join('、') + '。' + notes_.ambiguous : '')));
    section('循環', result.cycles.map(cycle => cycle.map(bioName).join(' → ')));
    return lines.join('\n') + '\n';
}

const routeGroups = route => [...route.ingredients.map(ingredient => ingredient.choices), ...(route.machine ? [[route.machine]] : [])];

function obtainable(entries, { assumeUnknown, without }) {
    const found = new Set();
    const available = choice => choice.target ? found.has(choice.target) : assumeUnknown;
    let size;
    do {
        size = found.size;
        for (const entry of entries) if (entry.path !== without && !found.has(entry.path) && (entry.routes.length
            ? entry.routes.some(route => (assumeUnknown || !route.pending) &&
                routeGroups(route).every(choices => choices.some(available)))
            : assumeUnknown)) found.add(entry.path);
    } while (found.size !== size);
    return found;
}

function selectedDependencies(entries, file, stage = '') {
    const seen = new Set(), trail = [file];
    (function walk(current) {
        for (const item of dependenciesOf(entries.get(current), { stage, entries, trail }).items) {
            const target = item.choice.target;
            if (!target) continue;
            const repeated = trail.includes(target) || seen.has(target);
            seen.add(target);
            if (repeated) continue;
            trail.push(target);
            walk(target);
            trail.pop();
        }
    })(file);
    seen.delete(file);
    return seen;
}

const dependentEdges = (index, file) => (index.reverse[file] || []).filter(edge => edge.role !== 'byproduct' && edge.from !== file);

function dependentClosure(index, target) {
    const closure = new Set([target]);
    for (const file of closure) for (const edge of dependentEdges(index, file)) closure.add(edge.from);
    return closure;
}

function usedBy(index, target, { stage = '' } = {}) {
    const entries = entryMap(index);
    if (!entries.has(target)) throw new Error('索引中沒有這份 BIO：' + target);
    const edges = file => dependentEdges(index, file);
    const closure = dependentClosure(index, target);
    const [possible, possibleWithout, certain, certainWithout] = [[true], [true, target], [false], [false, target]]
        .map(([assumeUnknown, without]) => obtainable(index.entries, { assumeUnknown, without }));

    const direct = new Map();
    for (const edge of edges(target)) {
        if (!direct.has(edge.from)) direct.set(edge.from, new Set());
        direct.get(edge.from).add(edge.role);
    }
    const rows = [...closure].filter(file => file !== target).map(file => {
        const required = possible.has(file) && !possibleWithout.has(file);
        return {
            path: file, name: bioName(file), direct: direct.has(file), roles: [...(direct.get(file) || [])],
            required, unconfirmed: !required && certain.has(file) && !certainWithout.has(file), blocked: !possible.has(file),
            preferred: selectedDependencies(entries, file, stage).has(target),
            final: !edges(file).some(edge => closure.has(edge.from))
        };
    }).sort((a, b) => Number(b.direct) - Number(a.direct) || Number(b.required) - Number(a.required) ||
        Number(b.preferred) - Number(a.preferred) || a.path.localeCompare(b.path, 'en'));
    return { target, rows,
        byproductOf: [...new Set((index.reverse[target] || []).filter(edge => edge.role === 'byproduct').map(edge => edge.from))] };
}

const dependencyLevel = row => row.blocked ? '目前沒有可行路線' : row.required ? '必要' : row.unconfirmed ? '必要性未確認'
    : row.preferred ? 'Preferred 採用' : '僅可選';

function renderUsedBy(result, { limit = 200 } = {}) {
    const name = bioName(result.target);
    const direct = result.rows.filter(row => row.direct), indirect = result.rows.filter(row => !row.direct);
    const lines = ['# 反向查詢：' + name, '', '- 直接使用：' + direct.length, '- 間接影響：' + indirect.length,
        '- 其中必要依賴：' + result.rows.filter(row => row.required).length,
        '- 其中 Preferred 路線採用：' + result.rows.filter(row => row.preferred).length,
        '', '必要＝少了它就沒有任何路線可做；必要性未確認＝其他路線依賴尚未確認的資料；Preferred 採用＝依 V4 的有效選擇實際會用到；僅可選＝只出現在其他路線或替代材料。'];
    function table(title, rows, extra) {
        if (!rows.length) return;
        lines.push('', '## ' + title + '（' + rows.length + '）', '', '| BIO | 依賴 | ' + extra[0] + ' |', '| --- | --- | --- |',
            ...rows.slice(0, limit).map(row => '| ' + link(row.path, row.name).replace('|', '\\|') + ' | ' + dependencyLevel(row) + ' | ' + extra[1](row) + ' |'));
        if (rows.length > limit) lines.push('', '另有 ' + (rows.length - limit) + ' 筆未列出。');
    }
    table('直接使用', direct, ['方式', row => row.roles.map(role => role === 'equipment' ? '作為設備' : '作為材料').join('、')]);
    table('間接影響', indirect, ['最終產品', row => row.final ? '是' : '']);
    if (result.byproductOf.length) lines.push('', '## 作為副產物出現', '', ...result.byproductOf.map(file => '- ' + link(file, bioName(file))));
    return lines.join('\n') + '\n';
}

module.exports = { bioName, findTargets, routeFor, chosenRoute, dependenciesOf, obtainable, selectedDependencies, dependentClosure, expandTree, renderTree, usedBy, dependencyLevel, renderUsedBy, states };
