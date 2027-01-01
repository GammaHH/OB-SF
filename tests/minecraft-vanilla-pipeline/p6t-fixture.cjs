'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');

const ROOT = path.resolve(__dirname, '../..');
const CLI = path.join(ROOT, 'BIO engine/scripts/p6t-translation.cjs');
const sha = value => createHash('sha256').update(value).digest('hex');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const save = (file, value) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value, null, 2) + '\n'); };
const DECISIONS = 'P6-01 命名決策.md';
const FIELDS_ADDED_AFTER_REVIEW_1 = ['sourceTraditional', 'sf4', 'hits', 'chineseBasis'];

const REVIEW_TOOL = `'use strict';
const fs = require('node:fs'), path = require('node:path');
const prefix = text => text.match(/^(?:&(?:#[0-9a-f]{6}|[0-9a-fk-orx]))+/i)?.[0] || '';
const rough = row => row.traditional ?? row.english ?? row.simplified ?? '';
const uncell = text => text.replace(/<br>/g, '\\n').replace(/&#124;/g, '|').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
exports.approvedValue = (row, edit) => { const value = edit.mine || (edit.rough ?? rough(row)); return prefix(value) ? value : prefix(rough(row)) + value; };
exports.readEdits = (manifest, directory) => {
    const rows = new Map(manifest.rows.map(row => [row.id, row])), edits = new Map();
    for (const { name } of manifest.documents) {
        const lines = fs.readFileSync(path.join(directory, name), 'utf8').split(/\\r?\\n/);
        lines.forEach((line, index) => {
            const hit = /^- \\[([ xX])\\] \\d+\\. 粗譯文：(.*?) <!-- sf5:review ([0-9a-f]{20}) -->$/.exec(line);
            if (!hit) { if (line.includes('sf5:review')) throw new Error('Review checkbox/ID format changed'); return; }
            const row = rows.get(hit[3]), mine = [];
            if (!row || row.document !== name || edits.has(hit[3])) throw new Error('Unknown or misplaced review ID ' + hit[3]);
            for (let at = index + 2; lines[at]?.startsWith('    '); at++) mine.push(lines[at].slice(4));
            const edit = { checked: hit[1] !== ' ', mine: uncell(mine.join('\\n')).replace(/^ +| +$/g, '') }, text = uncell(hit[2]);
            if (edit.mine === prefix(rough(row))) edit.mine = '';
            if (text !== rough(row)) edit.rough = text;
            edits.set(row.id, edit);
        });
    }
    if (edits.size !== rows.size) throw new Error('Review rows are missing');
    return edits;
};`;

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'p6t-life-'));
const cleanup = () => fs.rmSync(base, { recursive: true, force: true });

function makeSmallSourcesAndTool() {
    const world = path.join(base, 'world'), tool = path.join(world, 'tool'), at = name => path.join(world, name);
    save(path.join(tool, 'package.json'), { name: 'fake' });
    save(path.join(tool, 'package-lock.json'), {});
    save(path.join(tool, 'message-paragraph.cjs'), '');
    save(path.join(tool, 'review.cjs'), REVIEW_TOOL);
    save(path.join(tool, 'dictionary.cjs'), "const fs = require('node:fs'), { createHash } = require('node:crypto'); exports.createTranslator = ({ dictionaryPath }) => ({ convert: text => text, metadata: { sha256: createHash('sha256').update(fs.readFileSync(dictionaryPath)).digest('hex'), entryCount: 0 } });");
    save(path.join(tool, 'node_modules/yaml/package.json'), { version: '0', main: 'index.js' });
    save(path.join(tool, 'node_modules/yaml/index.js'), 'exports.parse = text => JSON.parse(text);');
    save(path.join(tool, 'node_modules/opencc-js/package.json'), { version: '0' });

    const git = (directory, ...args) => { const run = spawnSync('git', ['-C', directory, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'core.autocrlf=false', ...args], { encoding: 'utf8' }); assert.equal(run.status, 0, run.stderr); return run.stdout.trim(); };
    const names = { alpha: { en: { PLATE: '&fCopper Plate', WIRE: '&fCopper Wire', GONE: '&fOdd Relic' }, cn: { PLATE: '&f铜板', WIRE: '&f铜线', GONE: '&f奇物' } }, beta: { en: { FAST_A: '&eFast Alpha', FAST_B: '&eFast Beta', PLAIN: '&ePlain Box' }, cn: { FAST_A: '&e快捷甲', FAST_B: '&e快捷乙', PLAIN: '&e普通盒' }, tw: { FAST_A: '&e快捷甲', FAST_B: '&e快捷乙' } } };
    const addons = Object.entries(names).map(([provider, tables]) => {
        const repository = at('sources/' + provider);
        for (const [language, table] of Object.entries(tables)) save(path.join(repository, 'src/main/resources', language + '.yml'), Object.fromEntries(Object.entries(table).map(([id, name]) => [id, { name }])));
        git(world, 'init', '-q', repository);
        git(repository, 'add', '.');
        git(repository, 'commit', '-q', '-m', 'x');
        return { provider, plugin: provider, version: '1', repository: 'x/' + provider, commit: git(repository, 'rev-parse', 'HEAD'), jarSha256: sha(provider), locales: { english: ['en.yml'], simplified: ['cn.yml'], ...(tables.tw ? { traditional: ['tw.yml'] } : {}) } };
    });
    const pinned = (name, value) => { save(at(name), value); return { path: at(name), sha256: sha(fs.readFileSync(at(name))) }; };
    const configure = (name, hidden = []) => {
        const items = Object.entries(names).flatMap(([provider, tables]) => Object.keys(tables.en).filter(id => !hidden.includes(id)).map(id => ({ addon: provider, id })));
        save(at(name), { roots: { translationTool: { env: 'P6T_TEST_UNSET', default: tool }, sources: { env: 'P6T_TEST_UNSET', default: at('sources') } }, legacy: [], missingLegacy: [], dictionary: 'unused',
            files: { registry: pinned(name + '.registry', { items }), registryManifest: pinned('plugins.json', { plugins: [] }), coreApproved: pinned('core.json', []) },
            vanilla: read(path.join(ROOT, 'BIO engine/translation/p6t-sources.json')).vanilla, addons: addons.map(addon => ({ ...addon, registered: items.filter(item => item.addon === addon.provider).length })) });
        return at(name);
    };
    const option = (id, a, b, extra = {}) => ({ id, schema: { kind: 'term' }, title: id, priority: 1, why: 'x', options: [['A', a], ['B', b]], ...extra });
    save(at('glossary.json'), { decisions: [option('fast', '快捷', '快速'), option('pair', '匯入／匯出', '輸入／輸出', { schema: { kind: 'pair', slots: [{ label: 'Importer', forbid: '出' }, { label: 'Exporter', forbid: '入' }] } })],
        patterns: [{ group: 'beta/fast', provider: 'beta', en: '^Fast (.+)$', tw: '{$fast}{x}', slots: { x: '1:any' } }], names: { beta: { Alpha: '甲', Beta: '乙' } }, materials: {}, slots: {}, owners: {}, localize: {}, termExceptions: [], allowLatin: [], coinedGroups: [], bioHints: {} });
    save(at('dictionary.md'), '');
    return { at, sources: configure('sources.json'), without: configure('without.json', ['GONE']) };
}
const world = makeSmallSourcesAndTool();
let serial = 0;

function desk(folder) {
    const work = folder || path.join(base, 'w' + (++serial)), documents = path.join(work, 'docs'), pointer = path.join(work, 'active.json'), at = name => path.join(work, name);
    fs.mkdirSync(work, { recursive: true });
    const cli = (args, { sources = world.sources, env } = {}) => {
        const out = spawnSync(process.execPath, [CLI, ...args, '--pointer', pointer, ...(args[0] === 'replay' ? [] : ['--sources', sources, '--glossary', world.at('glossary.json'), '--dictionary', world.at('dictionary.md')])], { encoding: 'utf8', env: { ...process.env, ...env } });
        return { ...out, data: out.stdout ? JSON.parse(out.stdout) : null };
    };
    const ok = (...args) => { const out = cli(...args); assert.equal(out.status, 0, args[0].join(' ') + '\n' + out.stderr + out.stdout); return out.data; };
    let count = 0;
    const lists = () => fs.readdirSync(documents).filter(name => /^P6-0[2-9]/.test(name));
    const sync = options => { const run = at('run' + (++count)); return { ...ok(['sync', '--out', run], options), run }; };
    const block = (id, change) => {
        for (const name of lists()) {
            const file = path.join(documents, name), text = fs.readFileSync(file, 'utf8'), blocks = text.split(/\n(?=- \[|## )/), index = blocks.findIndex(value => value.startsWith('- [') && value.split('\n').some(line => line.startsWith('  - 來源：') && line.endsWith(' ' + id)));
            if (index < 0) continue;
            if (change) { blocks[index] = change(blocks[index]); fs.writeFileSync(file, blocks.join('\n')); }
            return blocks[index];
        }
        return null;
    };
    const tick = (id, mine) => block(id, text => { const next = text.replace(/^- \[ \]/, '- [x]'); return mine === undefined ? next : next.replace(/(  - 我的譯文：\n) {4}[^\n]*/, (_, head) => head + '    ' + mine.replace(/&/g, '&amp;')); });
    const untick = id => block(id, text => text.replace(/^- \[x\]/, '- [ ]'));
    const ticks = () => lists().flatMap(name => [...fs.readFileSync(path.join(documents, name), 'utf8').matchAll(/^- \[x\][\s\S]*?  - 來源：\S+ (\S+)$/gm)].map(match => match[1])).sort();
    const decide = (id, choice, value = '') => { const file = path.join(documents, DECISIONS); fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(new RegExp('- \\[x\\](.*p6t:decision ' + id + ' )', 'g'), '- [ ]$1').replace(new RegExp('- \\[ \\](.*p6t:decision ' + id + ' ' + choice + ' -->)(\\n {4}[^\\n]*)?'), (_, rest, next) => '- [x]' + rest + (choice === 'custom' ? '\n    ' + value : next || ''))); };
    const approve = (...wanted) => {
        const approved = at('approved' + (++count) + '.json'), items = at('items' + count + '.json');
        ok(['import', '--out', approved]);
        save(items, wanted);
        return { approved, items, ...cli(['gate', '--approved', approved, '--items', items]) };
    };
    const start = () => { ok(['build', '--out', at('first')]); ok(['publish', '--run', at('first'), '--documents', documents]); return at('first'); };
    return { work, documents, pointer, at, cli, ok, lists, sync, block, tick, untick, ticks, decide, approve, start };
}
const active = d => read(d.pointer).run;
const allItems = ['alpha:GONE', 'alpha:PLATE', 'alpha:WIRE', 'beta:FAST_A', 'beta:FAST_B', 'beta:PLAIN'];
const bare = key => key.split(':')[1];

function startFromReview1Format(d) {
    d.ok(['build', '--out', d.at('legacy')]);
    const file = d.at('legacy/review-manifest.json'), { tools, runId, fileSha256, ...manifest } = read(file), folder = d.at('legacy/documents');
    for (const row of manifest.rows) for (const field of FIELDS_ADDED_AFTER_REVIEW_1) delete row[field];
    manifest.kind = 'OB-SF P6-T Review 1';
    manifest.contentSha256 = sha(JSON.stringify(manifest.rows.map(({ document, number, ...row }) => row)));
    for (const name of fs.readdirSync(folder)) { const text = fs.readFileSync(path.join(folder, name), 'utf8').replace(/<!-- p6t:run .*?-->\n\n?/, ''); fs.writeFileSync(path.join(folder, name), text); manifest.documentSha256[name] = sha(text); }
    save(file, manifest);
    fs.rmSync(d.at('legacy/inputs/edits.json'));
    fs.cpSync(folder, d.documents, { recursive: true });
    save(d.pointer, { run: d.at('legacy'), documents: d.documents });
}

const hashRunFiles = run => Object.fromEntries(fs.readdirSync(run, { recursive: true }).map(name => String(name)).filter(name => name !== 'review-manifest.json' && fs.statSync(path.join(run, name)).isFile()).map(name => [name.split(path.sep).join('/'), sha(fs.readFileSync(path.join(run, name)))]));

const inject = (d, body) => { const file = d.at('inject.cjs'); fs.writeFileSync(file, "const fs=require('node:fs'),path=require('node:path');" + body); return { env: { NODE_OPTIONS: '--require "' + file.replace(/\\/g, '/') + '"' } }; };

module.exports = { ROOT, CLI, DECISIONS, sha, read, save, world, desk, startFromReview1Format, hashRunFiles, inject, active, allItems, bare, cleanup };
