const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { inspectHealth, renderHealth } = require('../../BIO engine/scripts/lib/bio-health.cjs');
const { parseFrontmatter } = require('../../BIO engine/BIO 相關模組/MC解析器模塊/bio/bio_scanner');

const material = (name, qty = 1) => '- [item:: [[' + name + ']]] (qty:: ' + qty + ')';
const route = (lines, { machine = '無/手動', marker = '' } = {}) =>
    [marker, '- **生產設備**：(Machine:: ' + (machine === '無/手動' ? machine : '[[' + machine + ']]') + ')', ...lines.map(line => '\t' + line)].filter(Boolean).join('\n');
const source = '- 外部取得：採集';

function bio(file, { id = path.posix.basename(file, '.md').toUpperCase(), routes = [], external = false, head = '', scope = 'formal', body = '' } = {}) {
    const text = ['---', 'type: sf-item', 'id: ' + id, head, '---', body, '# 合成/取得', '', '### 常規', ...routes,
        ...(external ? ['', '### 外部取得', source] : []), ''].join('\n');
    return { path: file, text, frontmatter: parseFrontmatter(text), cacheReady: true, scope };
}
const find = (health, code, file) => health.findings.filter(value => value.code === code && (!file || value.path === file));
const check = (documents, options) => inspectHealth(documents, options);

test('AND materials and OR routes resolve; terminal resources and external sources are not errors', async () => {
    const { health, index } = await check([
        bio('A/成品.md', { routes: [route([material('鐵', 2), material('木')], { marker: '<!-- preferred -->' })] }),
        bio('A/鐵.md', { external: true }), bio('A/木.md', { external: true })
    ]);
    for (const code of ['BROKEN_REFERENCE', 'BLOCKED_CYCLE', 'PREFERRED_CYCLE', 'NO_VALID_RECIPE']) assert.equal(find(health, code).length, 0, code);
    const product = index.entries.find(entry => entry.path === 'A/成品.md');
    assert.deepEqual(product.routes[0].ingredients.map(value => [value.qty, value.choices[0].target]), [[2, 'A/鐵.md'], [1, 'A/木.md']]);
    assert.deepEqual(index.reverse['A/鐵.md'], [{ from: 'A/成品.md', route: 0, role: 'material' }]);
    assert.deepEqual(find(health, 'ORPHAN').map(value => value.path), ['A/成品.md']);
    assert.equal(find(health, 'ORPHAN')[0].severity, 'info');
});

test('a cycle with a legal alternative route is a warning; without one it blocks', async () => {
    const block = bio('A/鐵塊.md', { routes: [route([material('鐵錠', 9)])] });
    const looped = route([material('鐵塊')], { marker: '<!-- preferred -->' });
    const open = await check([block, bio('A/鐵錠.md', { routes: [looped, route([material('礦')])] }), bio('A/礦.md', { external: true })]);
    assert.equal(find(open.health, 'BLOCKED_CYCLE').length, 0);
    assert.equal(find(open.health, 'PREFERRED_CYCLE').length, 1);
    assert.equal(find(open.health, 'PREFERRED_CYCLE')[0].severity, 'warning');
    const closed = await check([block, bio('A/鐵錠.md', { routes: [looped] })]);
    assert.equal(find(closed.health, 'BLOCKED_CYCLE').length, 1);
    assert.equal(find(closed.health, 'PREFERRED_CYCLE').length, 0);
});

test('equipment dependencies take part in cycles and missing data is not reported as a cycle', async () => {
    const { health } = await check([
        bio('A/工作台.md', { routes: [route([material('不存在')], { machine: '工作台' })] })
    ]);
    assert.equal(find(health, 'BLOCKED_CYCLE')[0].equipment, true);
    assert.deepEqual(find(health, 'BROKEN_REFERENCE').map(value => value.detail), ['不存在']);
    const gap = await check([bio('A/物.md', { routes: [route([material('不存在')])] })]);
    assert.equal(find(gap.health, 'BLOCKED_CYCLE').length, 0);
});

test('an alternative that only lacks data is not turned into a blocking cycle', async () => {
    const { health } = await check([
        bio('A/物.md', { routes: [route([material('晶')], { marker: '<!-- preferred -->' }), route([material('尚未建立')])] }),
        bio('A/晶.md', { routes: [route([material('物')])] })
    ]);
    assert.equal(find(health, 'BLOCKED_CYCLE').length, 0);
    assert.equal(find(health, 'PREFERRED_CYCLE').length, 0);
    assert.equal(find(health, 'CYCLE_UNDETERMINED').length, 1);
    assert.equal(find(health, 'BROKEN_REFERENCE').length, 1);
});

test('unbuilt namespaced IDs are informational, unlike broken links', async () => {
    const { health, index } = await check([bio('A/物.md', { routes: [route(['- [item:: minecraft:stone] (qty:: 1)', material('壞連結')])] })]);
    assert.equal(find(health, 'UNBUILT_ID')[0].severity, 'info');
    assert.deepEqual(find(health, 'BROKEN_REFERENCE').map(value => value.detail), ['壞連結']);
    assert.deepEqual(index.unresolved.map(value => value.status).sort(), ['MISSING', 'UNBUILT_ID']);
});

test('shared aliases, ambiguous references and duplicate canonical IDs are distinct findings', async () => {
    const { health } = await check([
        bio('A/甲.md', { id: 'SAME', head: 'aliases:\n  - 共用', external: true }),
        bio('B/乙.md', { id: 'SAME', head: 'aliases:\n  - 共用', external: true }),
        bio('A/用.md', { routes: [route([material('共用')])] })
    ]);
    assert.equal(find(health, 'DUPLICATE_ID')[0].detail, 'item:slimefun:SAME');
    assert.ok(find(health, 'SHARED_ALIAS').some(value => value.detail === '共用'));
    assert.deepEqual(find(health, 'AMBIGUOUS_REFERENCE')[0].matches, ['A/甲.md', 'B/乙.md']);
});

test('a unique file name wins over another file using it as an alias, as in V4', async () => {
    const { index } = await check([
        bio('A/鐵.md', { external: true }), bio('B/其他.md', { head: 'aliases:\n  - 鐵', external: true }),
        bio('A/用.md', { routes: [route([material('鐵')])] })
    ]);
    assert.equal(index.entries.find(entry => entry.path === 'A/用.md').routes[0].ingredients[0].choices[0].target, 'A/鐵.md');
});

test('Tag choices stay alternatives so one productive member unblocks the consumer', async () => {
    const tag = { path: 'MC/木板.md', scope: 'formal', cacheReady: true, text: ['---', 'type: mc-tag', 'id: PLANKS', 'minecraft_tag: minecraft:planks', '---',
        '### Tag 代表材料', '- [item:: [[假木板]]]', '- [item:: [[橡木板]]]', ''].join('\n') };
    tag.frontmatter = parseFrontmatter(tag.text);
    const { health, index } = await check([tag,
        bio('A/假木板.md', { routes: [route([material('木板')])] }), bio('A/橡木板.md', { external: true })]);
    assert.equal(index.entries.find(entry => entry.path === 'MC/木板.md').routes[0].ingredients[0].choices.length, 2);
    assert.equal(find(health, 'BLOCKED_CYCLE').length, 0);
});

test('except self draws from the derived collection and never from the product itself', async () => {
    const document = (file, front, body) => {
        const text = ['---', ...front, '---', '# 合成/取得', '', ...body, ''].join('\n');
        return { path: file, text, frontmatter: parseFrontmatter(text), cacheReady: true, scope: 'formal' };
    };
    const carpet = (color, extra = []) => document('MC/' + color + '.md', ['type: mc-item', 'id: ' + color, 'minecraft_id: minecraft:' + color + '_carpet'],
        ['### 常規', ...(extra.length ? extra : ['- **生產設備**：(Machine:: 無/手動)', '\t- [item:: minecraft:string] (qty:: 1)'])]);
    const { health, index } = await check([
        document('MC/任意地毯.md', ['type: mc-tag', 'id: ANY_CARPET', 'derived_group: obsf:color_family/carpet', 'tag_identity: obsf:derived_ingredient_group'],
            ['### Tag 代表材料', '- [item:: [[white]]]', '- [item:: [[brown]]]']),
        carpet('white'),
        carpet('brown', ['- **生產設備**：(Machine:: 無/手動)', '\t<!-- except self -->', '\t- [item:: [[white|任意地毯]]] (qty:: 1)'])
    ]);
    assert.equal(find(health, 'PARSE_DIAGNOSTIC').length, 0);
    assert.deepEqual(index.entries.find(entry => entry.path === 'MC/brown.md').routes[0].ingredients[0].choices.map(value => value.target), ['MC/white.md']);
});

test('stage Preferred keeps its own routes and reports only the stage cycle', async () => {
    const { health, index } = await check([
        bio('A/物.md', { routes: [route([material('礦')], { marker: '<!-- preferred -->' }), route([material('晶')], { marker: '<!-- preferred:late -->' })] }),
        bio('A/晶.md', { routes: [route([material('物')])] }), bio('A/礦.md', { external: true })
    ]);
    assert.deepEqual(index.entries.find(entry => entry.path === 'A/物.md').routes.map(value => value.preferredStages), [[], ['late']]);
    assert.equal(find(health, 'BLOCKED_CYCLE').length, 0);
    assert.equal(find(health, 'PREFERRED_CYCLE').length, 0);
});

test('Preview may reference formal BIO but never the reverse, and counts stay separate', async () => {
    const { health } = await check([
        bio('A/正式.md', { routes: [route([material('草稿物')])] }),
        bio('A/料.md', { external: true }),
        bio('@自動化BIO Preview/批次/草稿物.md', { scope: 'preview', routes: [route([material('料')])] })
    ]);
    assert.deepEqual(find(health, 'BROKEN_REFERENCE').map(value => value.path), ['A/正式.md']);
    assert.equal(health.summary.formal.bio, 2);
    assert.equal(health.summary.preview.bio, 1);
    assert.equal(find(health, 'DUPLICATE_ID').length, 0);
    assert.ok(find(health, 'ORPHAN', 'A/料.md').length, 'a Preview draft does not count as a formal reference');
});

test('Preferred, recipe parsing, provider and unreadable files are classified without aborting', async () => {
    const mapping = ['<!-- obsf:provider-headings:start -->', '| folder | provider_id | heading | enabled |', '| --- | --- | --- | --- |',
        '| A | slimefun5 | Slimefun5 | true |', '<!-- obsf:provider-headings:end -->'].join('\n');
    const { health } = await check([
        bio('A/多路.md', { head: 'provider_id: other', routes: [route([material('料')]), route([material('料', 2)])] }),
        bio('A/料.md', { external: true }), bio('A/空.md', {}),
        { path: 'A/壞.md', cacheReady: false, readError: 'EPERM', scope: 'formal' }
    ], { mapping });
    assert.equal(health.complete, false);
    assert.equal(find(health, 'READ_ERROR')[0].detail, 'EPERM');
    assert.equal(find(health, 'MISSING_PREFERRED', 'A/多路.md').length, 1);
    assert.equal(find(health, 'NO_VALID_RECIPE', 'A/空.md').length, 1);
    assert.equal(find(health, 'PROVIDER_MISMATCH', 'A/多路.md')[0].detail, 'other ≠ slimefun5');
    assert.match(renderHealth(health), /掃描完整：否/);
});

test('image embeds are checked against vault assets', async () => {
    const { health } = await check([
        bio('A/有.md', { external: true, body: '![[有.png|100]]' }), bio('A/壞.md', { external: true, body: '![[沒有.png]]' }),
        bio('A/無.md', { external: true })
    ], { assets: ['圖片/有.png'] });
    assert.deepEqual(find(health, 'BROKEN_IMAGE').map(value => value.path), ['A/壞.md']);
    assert.deepEqual(find(health, 'NO_IMAGE').map(value => value.path), ['A/無.md']);
});

test('a long dependency chain stays usable and reports each cycle once', async () => {
    const size = 1500, documents = [];
    for (let i = 0; i < size; i++) documents.push(bio('A/n' + i + '.md', { routes: [route([material('n' + (i + 1) % size)])] }));
    const { health } = await check(documents);
    assert.equal(find(health, 'BLOCKED_CYCLE').length, 1);
});

test('ob-cli health writes the three reports outside the inspected vault and leaves BIO untouched', () => {
    const vault = fs.mkdtempSync(path.join(os.tmpdir(), 'obsf-health-')), out = path.join(vault, 'reports');
    try {
        fs.writeFileSync(path.join(vault, 'Recipe Mapping Draft.md'), ['<!-- obsf:formal-bio-roots:start -->',
            '| folder | recursive | enabled |', '| --- | --- | --- |', '| A | true | true |', '<!-- obsf:formal-bio-roots:end -->', ''].join('\n'));
        fs.mkdirSync(path.join(vault, 'A'));
        const document = bio('A/料.md', { external: true });
        fs.writeFileSync(path.join(vault, document.path), document.text);
        const cli = path.join(__dirname, '../../BIO engine/scripts/ob-cli.cjs');
        const result = JSON.parse(execFileSync(process.execPath, [cli, 'health', '--vault=' + vault, '--out=' + out], { encoding: 'utf8' }));
        assert.equal(result.complete, true);
        assert.deepEqual(fs.readdirSync(out).sort(), [result.index, result.json, result.report].sort());
        assert.equal(fs.readFileSync(path.join(vault, document.path), 'utf8'), document.text);
    } finally { fs.rmSync(vault, { recursive: true, force: true }); }
});
