'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createRequire } = require('node:module');
const { sha, plain, nameKey, humanize } = require('./p6t-translation.cjs');

const COMMIT = /^[0-9a-f]{40}$/;
const rootOf = entry => path.resolve(process.env[entry.env] || entry.default);

function readPinned(file, expected) {
    const bytes = fs.readFileSync(file), actual = sha(bytes);
    if (actual !== expected) throw new Error('來源內容與釘選的 SHA-256 不符：' + file + '（' + actual + '）');
    return bytes.toString('utf8').replace(/^\uFEFF/, '');
}

function git(directory, args, allowMissing = false) {
    const run = spawnSync('git', ['-C', directory, '--no-replace-objects', ...args], { windowsHide: true, maxBuffer: 1 << 28 });
    if (run.status === 0) return run.stdout;
    if (allowMissing) return null;
    throw new Error('git ' + args.join(' ') + ' 失敗：' + directory + '：' + String(run.stderr).trim());
}

const TOOL_FILES = ['dictionary.cjs', 'review.cjs', 'message-paragraph.cjs', 'package.json', 'package-lock.json'];
const TOOL_PACKAGES = ['yaml', 'opencc-js'];
const OWN_FILES = ['p6t-translation.cjs', 'lib/p6t-translation.cjs', 'lib/p6t-sources.cjs'];

function folderHash(directory) {
    const list = [];
    (function visit(folder) {
        for (const entry of fs.readdirSync(path.join(directory, folder), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
            const name = folder + entry.name;
            if (entry.isDirectory()) visit(name + '/');
            else list.push([name, sha(fs.readFileSync(path.join(directory, name)))]);
        }
    })('');
    return sha(JSON.stringify(list));
}

function toolPins(sources) {
    const root = rootOf(sources.roots.translationTool), own = path.join(__dirname, '..');
    const pins = {};
    for (const file of TOOL_FILES) pins['tool:' + file] = sha(fs.readFileSync(path.join(root, file)));
    for (const name of TOOL_PACKAGES) {
        const directory = path.join(root, 'node_modules', name);
        pins['package:' + name] = JSON.parse(fs.readFileSync(path.join(directory, 'package.json'), 'utf8')).version + ' ' + folderHash(directory);
    }
    for (const file of OWN_FILES) pins['p6t:' + file] = sha(fs.readFileSync(path.join(own, file), 'utf8').replace(/\r\n/g, '\n'));
    for (const name of ['node', 'icu', 'unicode']) pins['runtime:' + name] = String(process.versions[name]);
    return pins;
}

function toolDrift(expected, actual) {
    if (!expected) return ['這個執行目錄沒有記錄工具版本'];
    return [...new Set([...Object.keys(expected), ...Object.keys(actual)])].sort().filter(name => expected[name] !== actual[name])
        .map(name => name + '：' + (expected[name] ?? '沒有記錄') + ' → ' + (actual[name] ?? '不存在'));
}

function assertPinnedClosure(root) {
    const prefix = fs.realpathSync(root).toLowerCase() + path.sep;
    const allowed = new Set(TOOL_FILES.map(file => file.toLowerCase()));
    for (const file of Object.keys(require.cache)) {
        if (!file.toLowerCase().startsWith(prefix)) continue;
        const name = file.slice(prefix.length).replace(/\\/g, '/').toLowerCase();
        if (!allowed.has(name) && !TOOL_PACKAGES.some(entry => name.startsWith('node_modules/' + entry + '/'))) throw new Error('翻譯工具載入了未釘選的檔案：' + name);
    }
}

function loadTool(sources) {
    const root = rootOf(sources.roots.translationTool), load = createRequire(path.join(root, 'package.json'));
    const tool = { root, YAML: load('yaml'), createTranslator: load('./dictionary.cjs').createTranslator, review: load('./review.cjs'), assertClosure: () => assertPinnedClosure(root) };
    tool.assertClosure();
    return tool;
}

function dynamicNames(kind, text, proof) {
    const names = new Map();
    if (kind === 'ghost-block') {
        if (!text.includes(proof)) throw new Error('幽靈方塊的命名程式碼已改變');
        return id => { const hit = /^GHOST_BLOCK_(?!REMOVER$)(.+)$/.exec(id); if (!hit) return null; const words = hit[1].replace(/_/g, ' ').toLowerCase(); return '&fGhost Block: &6' + words[0].toUpperCase() + words.slice(1); };
    }
    if (kind === 'mobtech') {
        for (const [, id, name] of text.matchAll(/new MobTechGeneric\(\s*"([A-Z_]+)",\s*"([^"]+)"/g)) names.set(id, name);
        if (!names.size) throw new Error('找不到 MobTech 名稱');
        return id => { const hit = /^(.+)_(0|[IVX]+)$/.exec(id), name = hit && names.get(hit[1]); return name ? name + (hit[2] === '0' ? '' : ' ' + hit[2]) : null; };
    }
    if (kind === 'chicken') {
        for (const [, typing, body] of text.matchAll(/TYPES\.put\((\d+), new ChickenProduct\((.+)\)\);/g)) {
            const product = /^"([A-Z_]+)"/.exec(body)?.[1] || /(?:XMaterial|SlimefunItems)\.([A-Z_]+)/.exec(body)?.[1];
            if (product) names.set('GCE_CHICKEN_ICON_' + typing, '&f' + humanize(product) + ' Chicken');
        }
        if (!names.size) throw new Error('找不到雞隻產物表');
        return id => names.get(id) || null;
    }
    if (kind === 'themed-stack') {
        for (const [, id, name] of text.matchAll(/themedSlimefunItemStack\(\s*"([A-Z0-9_]+)",[^;]*?Theme\.[A-Z_]+,\s*"([^"]+)"/g)) names.set(id, name);
        return id => names.get(id) || null;
    }
    throw new Error('未知的動態命名規則：' + kind);
}

function lookup(files, addon, id) {
    const bare = addon.idPrefix && id.startsWith(addon.idPrefix) ? id.slice(addon.idPrefix.length) : id;
    for (const { file, table } of files) {
        for (const key of new Set([id, bare, ...(addon.lowercaseIds ? [id.toLowerCase()] : [])])) if (typeof table[key]?.name === 'string') return { name: table[key].name, file, key };
        for (const key of Object.keys(table)) {
            if (!key.includes('%MOB%') || typeof table[key]?.name !== 'string') continue;
            const [head, tail] = key.split('%MOB%');
            if (id.length > head.length + tail.length && id.startsWith(head) && id.endsWith(tail) && !Object.keys(table).some(other => other !== key && other.length > key.length && other.includes('%MOB%') && id.startsWith(other.split('%MOB%')[0]) && id.endsWith(other.split('%MOB%')[1])))
                return { name: table[key].name.replace(/%mob%/g, humanize(id.slice(head.length, id.length - tail.length))), file };
        }
    }
    return null;
}

function loadInputs({ vault, sources, dictionaryPath }) {
    const tool = loadTool(sources), sourceRoot = rootOf(sources.roots.sources);
    const parse = text => tool.YAML.parse(text, { maxAliasCount: 0, uniqueKeys: true }) || {};
    const items = table => (table.items && typeof table.items === 'object' ? table.items : table);
    const registry = JSON.parse(readPinned(sources.files.registry.path, sources.files.registry.sha256));
    const manifest = JSON.parse(readPinned(sources.files.registryManifest.path, sources.files.registryManifest.sha256));
    const approvedCore = JSON.parse(readPinned(sources.files.coreApproved.path, sources.files.coreApproved.sha256));
    const vanilla = JSON.parse(readPinned(path.join(vault, sources.vanilla.path), sources.vanilla.sha256));
    const byPlugin = new Map();
    for (const item of registry.items) (byPlugin.get(item.addon) || byPlugin.set(item.addon, []).get(item.addon)).push(item.id);
    const known = new Set([...sources.addons.map(addon => addon.plugin), 'Slimefun']);
    const unexpected = [...byPlugin.keys()].filter(plugin => !known.has(plugin));
    if (unexpected.length) throw new Error('註冊匯出包有未列入的附屬：' + unexpected.join('、'));

    const inventory = [], collected = [];
    for (const addon of sources.addons) {
        const ids = (byPlugin.get(addon.plugin) || []).sort();
        if (ids.length !== addon.registered) throw new Error(addon.plugin + ' 註冊數應為 ' + addon.registered + '，實際為 ' + ids.length);
        const plugin = manifest.plugins.find(entry => entry.name === addon.plugin);
        if (plugin && plugin.sha256 !== addon.jarSha256) throw new Error(addon.plugin + ' 的 JAR 雜湊與匯出包不符');
        const record = { provider: addon.provider, plugin: addon.plugin, version: addon.version, repository: addon.repository, commit: addon.commit, jarSha256: addon.jarSha256, jarInBundle: Boolean(plugin), items: ids.length, files: [] };
        inventory.push(record);
        if (!ids.length) continue;
        if (!COMMIT.test(addon.commit)) throw new Error(addon.plugin + ' 沒有有效的來源 commit');
        const directory = path.join(sourceRoot, addon.repository.split('/')[1]);
        if (String(git(directory, ['cat-file', '-t', addon.commit])).trim() !== 'commit') throw new Error(addon.plugin + ' 的來源 commit 不存在');
        const show = file => { const bytes = git(directory, ['cat-file', 'blob', addon.commit + ':' + file]); record.files.push({ file, sha256: sha(bytes) }); return bytes.toString('utf8'); };
        const tables = Object.fromEntries(Object.entries(addon.locales).map(([kind, files]) => [kind, files.map(file => ({ file, table: items(parse(show('src/main/resources/' + file))) }))]));
        const dynamic = (addon.dynamic || []).map(entry => ({ file: entry.file, find: dynamicNames(entry.kind, show(entry.file), entry.proof) }));
        const legacy = sources.legacy.find(entry => entry.provider === addon.provider);
        const legacyTable = legacy && [{ file: legacy.path, table: items(parse(readPinned(legacy.path, legacy.sha256))) }];
        for (const itemId of ids) {
            const alias = addon.aliases?.[itemId];
            const english = lookup(tables.english, addon, itemId) || dynamic.map(entry => ({ name: entry.find(itemId), file: entry.file })).find(entry => entry.name) || (alias && { name: alias.english, file: null });
            const old = legacyTable && lookup(legacyTable, { ...addon, idPrefix: legacy.idPrefix }, legacy.aliases?.[itemId] || itemId);
            collected.push({ provider: addon.provider, itemId, english: english?.name ?? null, englishSource: english?.file ?? null, ...(alias && !english?.file ? { englishInferred: alias.reason } : {}),
                simplified: lookup(tables.simplified || [], addon, itemId)?.name ?? null, traditional: lookup(tables.traditional || [], addon, itemId)?.name ?? null, legacy: old?.name ?? null,
                ...(old ? { legacySource: { key: old.key, requested: itemId, match: old.key === itemId ? 'SAME_ID' : legacy.aliases?.[itemId] === old.key ? 'ALIAS' : 'PREFIX_REMOVED', origin: legacy.origin, file: legacy.path, sha256: legacy.sha256 } } : {}) });
        }
    }

    const names = approvedCore.filter(row => row.file === 'items.yml' && row.path.length === 2 && row.path[1] === 'name');
    const values = new Map();
    for (const row of names) if (plain(row.english)) (values.get(plain(row.english)) || values.set(plain(row.english), new Set()).get(plain(row.english))).add(plain(row.value));
    const core = new Map([...values].filter(([, set]) => set.size === 1).map(([english, set]) => [english, [...set][0]]));
    const coreIds = new Map(names.map(row => [nameKey(row.value), row.path[0]]));
    const translator = tool.createTranslator({ dictionaryPath });
    const ambiguousCore = [...values].filter(([, set]) => set.size > 1).map(([english, set]) => [english, [...set]]);
    const coreNames = names.map(row => ({ reviewId: row.id, itemId: row.path[0], english: plain(row.english), approved: plain(row.value) }));
    return { items: collected, inventory, core, coreNames, ambiguousCore, coreIds, vanilla, tool, convert: text => translator.convert(text), dictionary: { sha256: translator.metadata.sha256, entries: translator.metadata.entryCount } };
}

function existingBio({ vault, items, hints }) {
    const { collectBIODocuments } = require('./bio-documents.cjs');
    const result = new Map(), byId = new Map();
    for (const item of items) (byId.get(item.itemId) || byId.set(item.itemId, []).get(item.itemId)).push(item);
    for (const document of collectBIODocuments(vault, 'formal')) {
        if (document.path.startsWith('MC-')) continue;
        const id = String(document.frontmatter?.id ?? '').replace(/^slimefun:/, ''), owners = byId.get(id);
        if (owners?.length === 1) result.set(owners[0].provider + ':' + id, { name: path.posix.basename(document.path, '.md'), path: document.path, confirmed: true });
    }
    const folders = { fluffymachines: 'SF-Fluffy機器', simpleutils: 'SF-簡單實用工具' };
    for (const [provider, table] of Object.entries(hints)) {
        const files = new Map();
        (function visit(folder) {
            for (const entry of fs.readdirSync(path.join(vault, folder), { withFileTypes: true })) {
                if (entry.isDirectory()) visit(folder + '/' + entry.name);
                else if (entry.name.endsWith('.md')) files.set(entry.name.slice(0, -3), folder + '/' + entry.name);
            }
        })(folders[provider]);
        for (const [itemId, name] of Object.entries(table)) {
            if (!byId.get(itemId)?.some(item => item.provider === provider)) throw new Error('既有 BIO 對照的 ID 不在盤點內：' + provider + ':' + itemId);
            if (files.has(name) && !result.has(provider + ':' + itemId)) result.set(provider + ':' + itemId, { name, path: files.get(name), confirmed: false });
        }
    }
    return result;
}

module.exports = { toolPins, toolDrift, folderHash, loadInputs, loadTool, existingBio, dynamicNames, lookup, readPinned, rootOf };
