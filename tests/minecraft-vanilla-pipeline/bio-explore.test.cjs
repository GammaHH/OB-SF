const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { buildDependencyIndex } = require('../../BIO engine/scripts/lib/bio-dependency-index.cjs');
const explore = require('../../BIO engine/scripts/lib/bio-explore.cjs');
const { renderExplorer } = require('../../BIO engine/BIO 相關模組/搜尋介面模塊/bio_explorer_view.js');
const { parseFrontmatter } = require('../../BIO engine/BIO 相關模組/MC解析器模塊/bio/bio_scanner');

const item = (name, qty = 1) => '\t- [item:: [[' + name + ']]] (qty:: ' + qty + ')';
const route = (lines, { machine, marker } = {}) =>
    [marker, '- **生產設備**：(Machine:: ' + (machine ? '[[' + machine + ']]' : '無/手動') + ')', ...lines].filter(Boolean).join('\n');
const either = (...names) => ['\t- **擇一材料** (qty:: 2)', ...names.map(name => '\t\t- [item:: [[' + name + ']]]')].join('\n');

function bio(name, routes, external = false, id = name.toUpperCase()) {
    const text = ['---', 'type: sf-item', 'id: ' + id, '---', '### 常規', ...routes,
        ...(external ? ['### 外部取得', '- 外部取得：採集'] : []), ''].join('\n');
    return { path: 'A/' + name + '.md', text, frontmatter: parseFrontmatter(text), cacheReady: true, scope: 'formal' };
}

const vault = () => buildDependencyIndex([
    bio('礦', [], true), bio('沙', [], true), bio('煤', [], true),
    bio('台', [route([item('沙')])]),
    bio('錠', [route([item('礦', 2), item('煤')], { machine: '台', marker: '<!-- preferred -->' }), route([item('沙', 4)])], false, 'IRON_INGOT'),
    bio('板', [route([item('錠', 3), either('煤', '沙')])]),
    bio('機', [route([item('板'), item('錠')], { machine: '台' })]),
    bio('支線', [route([item('沙')], { marker: '<!-- preferred -->' }), route([item('礦')])]),
    bio('環甲', [route([item('環乙')])]), bio('環乙', [route([item('環甲')])])
]);
const child = (node, name) => node.children.find(value => value.name === name);

test('a target tree follows Preferred routes, marks shared materials, equipment and substitutes', async () => {
    const result = explore.expandTree(await vault(), 'A/機.md');
    assert.deepEqual(result.root.children.map(value => [value.name, value.role]), [['板', 'material'], ['錠', 'material'], ['台', 'equipment']]);
    const ingot = child(child(result.root, '板'), '錠');
    assert.equal(ingot.qty, 3);
    assert.deepEqual(ingot.children.map(value => value.name), ['礦', '煤', '台']);
    assert.equal(child(result.root, '錠').state, 'shared');
    assert.equal(child(child(result.root, '板'), '煤').alternatives, 2);
    assert.deepEqual(result.equipment, ['A/台.md']);
    assert.ok(result.shared.some(value => value.path === 'A/錠.md' && value.count === 2));
    assert.match(explore.renderTree(result), /\[\[A\/錠\|錠\]\] ×3/);
});

test('route choice, substitute choice, depth limit and cycles are explicit', async () => {
    const index = await vault();
    const ingot = index.entries.find(entry => entry.path === 'A/錠.md');
    const other = explore.expandTree(index, 'A/錠.md', { routeChoices: new Map([['A/錠.md', ingot.routes[1].key]]) });
    assert.deepEqual(other.root.children.map(value => [value.name, value.qty]), [['沙', 4]]);

    const plate = index.entries.find(entry => entry.path === 'A/板.md');
    const key = explore.dependenciesOf(plate).items[1].key;
    const swapped = explore.expandTree(index, 'A/板.md', { ingredientChoices: new Map([[key, '沙']]) });
    assert.equal(swapped.root.children[1].name, '沙');

    const shallow = explore.expandTree(index, 'A/機.md', { depth: 1 });
    assert.equal(shallow.truncated, true);
    assert.equal(child(shallow.root, '板').state, 'collapsed');

    const loop = explore.expandTree(index, 'A/環甲.md');
    assert.equal(loop.root.children[0].children[0].state, 'cycle');
    assert.deepEqual(loop.cycles, [['A/環甲.md', 'A/環乙.md', 'A/環甲.md']]);
});

test('reverse lookup separates required, preferred-only and optional dependants', async () => {
    const index = await vault();
    const rows = file => Object.fromEntries(explore.usedBy(index, file).rows.map(row => [row.name, row]));
    const ore = rows('A/礦.md');
    assert.deepEqual([ore['錠'].direct, ore['錠'].required, ore['錠'].preferred], [true, false, true]);
    assert.deepEqual([ore['機'].direct, ore['機'].required, ore['機'].preferred, ore['機'].final], [false, false, true, true]);
    assert.deepEqual([ore['支線'].required, ore['支線'].preferred], [false, false]);
    assert.equal(explore.dependencyLevel(ore['支線']), '僅可選');

    const sand = rows('A/沙.md');
    assert.deepEqual([sand['台'].required, sand['錠'].required, sand['機'].required], [true, true, true]);
    assert.deepEqual(sand['台'].roles, ['material']);
    assert.equal(rows('A/台.md')['機'].roles[0], 'equipment');
    assert.match(explore.renderUsedBy(explore.usedBy(index, 'A/沙.md')), /必要/);
});

test('target search prefers exact names and reports ambiguity', async () => {
    const index = await vault();
    assert.deepEqual(explore.findTargets(index, '錠'), ['A/錠.md']);
    assert.deepEqual(explore.findTargets(index, 'slimefun:IRON_INGOT'), ['A/錠.md']);
    assert.equal(explore.findTargets(index, '環').length, 2);
    assert.deepEqual(explore.findTargets(index, '沒有'), []);
});

function element(tag, options = {}) {
    const node = { tag, text: options.text || '', children: [], listeners: {}, value: '', open: false,
        createEl(child, childOptions) { const created = element(child, childOptions); node.children.push(created); return created; },
        addEventListener(name, listener) { node.listeners[name] = listener; },
        replaceChildren() { node.children = []; } };
    return node;
}
const all = (node, test) => [...(test(node) ? [node] : []), ...node.children.flatMap(value => all(value, test))];
const links = node => all(node, value => value.tag === 'a').map(value => value.text);

test('the Obsidian view expands lazily, switches routes and opens BIO links', async () => {
    const index = await vault(), container = element('div'), opened = [];
    const view = renderExplorer(container, index, { openLink: file => opened.push(file) });
    const output = container.children.at(-1);
    view.state.depth = 1;
    view.setTarget('A/機.md');
    assert.deepEqual(links(output), ['機', '板', '錠', '台']);

    const plate = all(output, value => value.tag === 'details' && links(value)[0] === '板')[0];
    plate.open = true;
    plate.listeners.toggle();
    assert.deepEqual(links(plate), ['板', '錠', '煤']);

    all(plate, value => value.tag === 'a')[0].listeners.click({ preventDefault() {}, stopPropagation() {} });
    assert.deepEqual(opened, ['A/板.md']);

    view.setTarget('A/錠.md');
    const routes = all(output, value => value.tag === 'select')[0];
    routes.value = index.entries.find(entry => entry.path === 'A/錠.md').routes[1].key;
    routes.listeners.change();
    assert.deepEqual(links(output), ['錠', '沙']);

    view.state.mode = 'usedBy';
    view.setTarget('A/沙.md');
    assert.ok(links(output).includes('機'));
});

test('ob-cli explore prints a tree without writing files', () => {
    const { execFileSync } = require('node:child_process');
    const cli = path.join(__dirname, '../../BIO engine/scripts/ob-cli.cjs');
    const fs = require('node:fs'), os = require('node:os');
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'obsf-explore-'));
    try {
        fs.writeFileSync(path.join(root, 'Recipe Mapping Draft.md'), ['<!-- obsf:formal-bio-roots:start -->',
            '| folder | recursive | enabled |', '| --- | --- | --- |', '| A | true | true |', '<!-- obsf:formal-bio-roots:end -->', ''].join('\n'));
        fs.mkdirSync(path.join(root, 'A'));
        for (const document of [bio('礦', [], true), bio('錠', [route([item('礦')])])])
            fs.writeFileSync(path.join(root, document.path), document.text);
        const run = (...args) => execFileSync(process.execPath, [cli, 'explore', '--vault=' + root, ...args], { encoding: 'utf8' });
        assert.match(run('--target=錠'), /# 依賴樹：錠/);
        assert.match(run('--target=礦', '--used-by'), /直接使用：1/);
        assert.deepEqual(fs.readdirSync(root).sort(), ['A', 'Recipe Mapping Draft.md']);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('a confirmed acquisition ends an explorer back edge and leaves the primary route selected',async()=>{
    const first=bio('甲',[route([item('乙')],{marker:'<!-- preferred -->'})],true);
    first.frontmatter.base_material='true';
    const index=await buildDependencyIndex([first,bio('乙',[route([item('甲',3)])])]);
    const before=structuredClone(index);
    const tree=explore.expandTree(index,'A/甲.md');
    assert.deepEqual(tree.cycles,[]);
    assert.equal(tree.root.children[0].children[0].baseFallback,true);
    assert.equal(tree.root.children[0].children[0].qty,3);
    assert.deepEqual(index,before);
});
