'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const core = require('./lib/p6t-translation.cjs');
const { loadInputs, loadTool, existingBio, rootOf, toolPins, toolDrift } = require('./lib/p6t-sources.cjs');
const transaction = require('./lib/p6t-transaction.cjs');
const { evidenceReport, renderEvidence } = require('./lib/p6t-evidence.cjs');

const VAULT = path.resolve(__dirname, '../..');
const DECISIONS = 'P6-01 命名決策.md';
const DOCUMENTS = 'SF5-翻譯計畫/P6-附屬翻譯';
const json = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const pretty = value => JSON.stringify(value, null, 2) + '\n';
const write = (file, data) => { fs.mkdirSync(path.dirname(file), { recursive: true }); transaction.writeDurable(file, data); };
const digest = transaction.hashFile;
const IMPORTED = 'last-import-edits.json';
const editsObject = edits => Object.fromEntries([...edits].sort(([a], [b]) => (a < b ? -1 : 1)));

function options(argv) {
    const [command, ...rest] = argv, result = {};
    for (let index = 0; index < rest.length; index += 2) {
        if (!/^--[a-z]+$/.test(rest[index]) || rest[index + 1] === undefined) throw new Error('參數格式錯誤：' + rest[index]);
        if (rest[index].slice(2) in result) throw new Error('參數重複：' + rest[index]);
        result[rest[index].slice(2)] = rest[index + 1];
    }
    return { command, ...result };
}

function compute({ sources, glossary, dictionaryPath, chosen, approvals, bio }) {
    core.checkGlossary(glossary);
    const inputs = loadInputs({ vault: VAULT, sources, dictionaryPath });
    const known = bio ?? existingBio({ vault: VAULT, items: inputs.items, hints: glossary.bioHints });
    const rows = core.buildRows({ ...inputs, glossary, chosen, bio: known, approvals });
    inputs.tool.assertClosure();
    return { inputs, bio: known, rows };
}

const label = rows => rows.slice(0, 5).map(core.rowKey).join('、') + (rows.length > 5 ? ' 等 ' + rows.length + ' 項' : '');

function assertTicksMatchApprovals(rows, edits) {
    const uneven = rows.filter(row => Boolean(edits.get(row.id)?.checked) !== (row.approved?.state === 'ELIGIBLE'));
    if (uneven.length) throw new Error('勾選與人工核准紀錄不一致，已停止：' + label(uneven));
}

function render(rows, { glossary, chosen, reconfirm, edits, runId }) {
    const documents = core.planDocuments(rows, glossary), collisions = core.collisionReport(rows);
    const report = core.decisionReport(rows, glossary, chosen, reconfirm);
    const contentSha256 = core.sha(JSON.stringify(rows)), mark = core.runMarkOf({ runId, contentSha256 }), files = { [DECISIONS]: core.renderDecisions(report, collisions, mark) };
    for (const document of documents) files[document.name] = core.renderChecklist(rows, document, edits, mark);
    assertTicksMatchApprovals(rows, edits);
    return { documents, collisions, report, files, contentSha256, documentSha256: Object.fromEntries(Object.entries(files).map(([name, text]) => [name, core.sha(text)])) };
}

const MANIFEST = 'review-manifest.json';
const hashRunFiles = run => Object.fromEntries(fs.readdirSync(run, { recursive: true, withFileTypes: true }).filter(entry => !entry.isDirectory()).map(entry => path.join(entry.parentPath, entry.name))
    .filter(file => file !== path.join(run, MANIFEST)).map(file => [path.relative(run, file).replaceAll('\\', '/'), digest(file)]).sort(([a], [b]) => (a < b ? -1 : 1)));
const renderedInventory = inputs => pretty(inputs.inventory);

function writeRun(staging, state, context) {
    const { sources, glossary, dictionaryPath, chosen, approvals, edits = new Map(), reconfirm = [], orphaned = [], retired = [], history = [], decisionHistory = [], previous = null, pins, runId = randomBytes(10).toString('hex'), createdAt = new Date().toISOString() } = context;
    const output = render(state.rows, { glossary, chosen, reconfirm, edits, runId });
    const input = (name, value) => write(path.join(staging, 'inputs', name), pretty(value));
    input('sources.json', sources);
    input('glossary.json', glossary);
    write(path.join(staging, 'inputs/dictionary.md'), fs.readFileSync(dictionaryPath));
    input('decisions.json', { chosen, reconfirm });
    input('approvals.json', [...approvals.values()]);
    input('edits.json', editsObject(edits));
    input('bio.json', Object.fromEntries(state.bio));
    write(path.join(staging, 'inventory.json'), renderedInventory(state.inputs));
    write(path.join(staging, 'collisions.json'), pretty(output.collisions));
    for (const [name, text] of Object.entries(output.files)) write(path.join(staging, 'documents', name), text);
    const drift = toolDrift(pins, toolPins(sources));
    if (drift.length) throw new Error('建立期間工具被修改，已停止：' + drift.join('；'));
    const summary = core.summarize(state.rows);
    write(path.join(staging, 'review-manifest.json'), pretty({ schema: 2, kind: core.REVIEW_KIND, runId, createdAt, previous, contentSha256: output.contentSha256, tools: pins,
        dictionary: state.inputs.dictionary, summary, documents: output.documents, orphaned, retired, history, decisionHistory, documentSha256: output.documentSha256, fileSha256: hashRunFiles(staging), rows: state.rows }));
    return { contentSha256: output.contentSha256, summary, collisions: output.collisions.length, orphaned: orphaned.length, retired: retired.length,
        decisions: output.report.map(entry => ({ id: entry.id, affected: entry.affected, chosen: entry.chosen?.option ?? null, reconfirm: Boolean(entry.reconfirm) })) };
}

function finishRun(staging, run, state, context) {
    const result = writeRun(staging, state, context);
    fs.renameSync(staging, run);
    return { run, ...result };
}

function inStaging(run, action) {
    if (fs.existsSync(run)) throw new Error('執行目錄已存在：' + run);
    const staging = run + '.staging-' + process.pid;
    fs.mkdirSync(path.dirname(run), { recursive: true });
    fs.mkdirSync(staging);
    try { return action(staging); }
    catch (error) { if (fs.existsSync(staging)) fs.rmSync(staging, { recursive: true }); throw error; }
}

const pointerFile = (sources, args) => path.resolve(args.pointer || path.join(rootOf(sources.roots.translationTool), 'active-p6t.json'));

function readActive(sources, args) {
    const file = pointerFile(sources, args);
    if (fs.existsSync(transaction.journalFile(file))) throw new Error('上次交易中斷，請先執行 recover');
    if (!fs.existsSync(file)) throw new Error('還沒有進行中的 P6-T 清單，請先執行 build 與 publish');
    return json(file);
}

function assertReviewInputsUnchanged(run, manifest) {
    const recorded = Object.entries(manifest.fileSha256 || {}).filter(([name]) => name === 'inventory.json' || name.startsWith('inputs/'));
    const changed = recorded.filter(([name, hash]) => !fs.existsSync(path.join(run, name)) || digest(path.join(run, name)) !== hash).map(([name]) => name);
    if (changed.length || (manifest.kind === core.REVIEW_KIND && !recorded.length)) throw new Error('執行目錄的來源紀錄在建立後被改動：' + (changed.join('、') || '沒有雜湊') + '（' + run + '）');
}

const RELEASE_FORMAT = { provider: /^[a-z0-9_-]+$/, commit: /^[0-9a-f]{40}$/, jarSha256: /^[0-9a-f]{64}$/ };
const isRelease = entry => Object.entries(RELEASE_FORMAT).every(([field, format]) => typeof entry?.[field] === 'string' && format.test(entry[field]));

function releaseProblems(inventory, addons) {
    const sides = { 附屬版本紀錄: inventory, 來源表: addons };
    const malformed = Object.entries(sides).flatMap(([side, entries]) => (Array.isArray(entries) ? entries.flatMap((entry, index) => (isRelease(entry) ? [] : [side + '第 ' + (index + 1) + ' 筆格式不對'])) : [side + '不是清單']));
    if (malformed.length) return malformed;
    const names = entries => entries.map(entry => entry.provider), repeated = Object.entries(sides).flatMap(([side, entries]) => names(entries).filter((name, index, all) => all.indexOf(name) !== index).map(name => side + '重複 ' + name));
    const listed = (entry, entries) => entries.some(other => Object.keys(RELEASE_FORMAT).every(field => other[field] === entry[field]));
    const different = [...inventory.filter(entry => !listed(entry, addons)), ...addons.filter(entry => !listed(entry, inventory))];
    return [...repeated, ...new Set(names(different))];
}

function readVerifiedInventory(run, manifest) {
    assertReviewInputsUnchanged(run, manifest);
    const inventory = json(path.join(run, 'inventory.json')), problems = releaseProblems(inventory, json(path.join(run, 'inputs/sources.json')).addons);
    if (problems.length) throw new Error('執行目錄的附屬版本與來源表不符：' + problems.join('、') + '（' + run + '）');
    return inventory;
}

function assertListsBelongToRun(manifest, names, workspace) {
    const kindHasRunMarks = manifest.kind === core.REVIEW_KIND, expectedMark = kindHasRunMarks ? core.runMarkOf(manifest) : null;
    const foreign = names.filter(name => core.readOwningRunMark(fs.readFileSync(path.join(workspace, name), 'utf8')) !== expectedMark);
    if (foreign.length) throw new Error('清單和指標不是同一批，已停止：' + foreign.join('、') + '。請把清單與指標一起還原到同一次執行，並保留檔頭的 p6t:run 註解。');
}

function verifyChecklist(manifest, workspace, edits, approvals) {
    const decode = text => text.replace(/<br\s*\/?>/gi, '\n').replace(/\\\||&#124;/g, '|')
        .replace(/&#32;/g, ' ').replace(/&#9;/g, '\t').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    const unbold = line => line.replace(/^\*\*(?!\*)(\S(?:.*?\S)?)(?<!\*)\*\*[ \t]*$/, '$1');
    const shown = new Map();
    for (const { name } of manifest.documents) {
        let current, collecting;
        for (const line of fs.readFileSync(path.join(workspace, name), 'utf8').split(/\r?\n/)) {
            const hit = /^ {0,3}- \[([ xX])\] \d+\. 粗譯文：(.*?)[ \t]*<!-- sf5:review ([0-9a-f]{20}) -->[ \t]*$/.exec(line);
            if (hit) {
                const [, mark, rough, id] = hit;
                if (shown.has(id)) throw new Error('清單編號重複，請核對 ' + name + ' ' + id);
                current = { name, checked: mark !== ' ', rough: decode(unbold(rough)), lines: [] };
                shown.set(id, current);
                collecting = false;
                continue;
            }
            if (!current) continue;
            const field = /^  - 我的譯文：[ \t]*(.*)$/.exec(line);
            if (field) {
                collecting = true;
                if (field[1]) current.lines.push(field[1]);
            } else if (collecting && (line.startsWith('    ') || !line.trim())) {
                current.lines.push(line.slice(4));
            } else collecting = false;
        }
    }
    const mismatch = manifest.rows.filter(row => {
        const item = shown.get(row.id), edit = edits.get(row.id);
        if (!item || item.name !== row.document || item.checked !== edit?.checked) return true;
        if (!item.checked) return false;
        const first = item.lines.findIndex(line => line.trim());
        const last = item.lines.findLastIndex(line => line.trim());
        const text = first < 0 ? '' : decode(item.lines.slice(first, last + 1).map(unbold).join('\n'));
        const mine = text === core.colorPrefix(row.traditional) ? '' : text;
        return core.withoutColors(mine || item.rough) !== core.withoutColors(approvals.get(core.rowKey(row))?.value);
    });
    if (mismatch.length || shown.size !== manifest.rows.length || edits.size !== shown.size)
        throw new Error('工具讀出的勾選或譯文與清單不符，請核對清單及讀取工具後再 Sync：' + label(mismatch));
}

function readReview(sources, args, workspace) {
    const { run, documents, manifestSha256 } = readActive(sources, args);
    const manifestFile = path.join(run, 'review-manifest.json'), manifest = json(manifestFile), glossary = json(path.join(run, 'inputs/glossary.json'));
    if ((manifestSha256 || manifest.kind === core.REVIEW_KIND) && digest(manifestFile) !== manifestSha256) throw new Error('執行目錄的審查紀錄在切換後被改動，或指標沒有記錄它的雜湊：' + manifestFile);
    if (args.command !== 'sync' && (manifest.tools || manifest.kind === core.REVIEW_KIND)) {
        const drift = toolDrift(manifest.tools, toolPins(sources));
        if (drift.length) {
            const message = '讀取清單的工具已變更，請先執行 Sync 再重新匯入：' + drift.join('、');
            if (args.command === 'import') throw new Error(message);
            return { blockedTool: message };
        }
    }
    const names = [DECISIONS, ...manifest.documents.map(entry => entry.name)];
    const extra = transaction.ownedFiles(documents).filter(name => !names.includes(name));
    if (extra.length) throw new Error('清單資料夾有不屬於本次審查的檔案：' + extra.join('、'));
    const documentSha256 = transaction.snapshotDocuments(documents, names, workspace);
    assertListsBelongToRun(manifest, names, workspace);
    const invisible = names.map(name => [name, core.invisibleEntryLine(fs.readFileSync(path.join(workspace, name), 'utf8'))]).filter(([, line]) => line);
    if (invisible.length) throw new Error('填寫的內容只有不可見字元或特殊空白，請清空或重新輸入：' + invisible.map(([name, line]) => name + ' 第 ' + line + ' 行').join('、'));
    const tool = loadTool(sources), edits = tool.review.readEdits(manifest, workspace);
    const chosen = core.readDecisions(fs.readFileSync(path.join(workspace, DECISIONS), 'utf8'), glossary);
    const importFile = path.join(run, IMPORTED), imported = transaction.importProtection(importFile), editsFile = path.join(run, 'inputs/edits.json');
    const baselines = [...imported, ...(!fs.existsSync(importFile) && fs.existsSync(editsFile) ? [json(editsFile)] : [])].map(value => new Map(Object.entries(value)));
    const lost = [...new Set(baselines.flatMap(baseline => core.lostHumanText(manifest.rows, baseline, edits)))];
    if (lost.length) throw new Error('你先前寫的譯文不見了，但項目仍勾選：' + label(lost) + '。要改用粗譯文，請把粗譯文填進「我的譯文」，或先取消勾選並 import 一次再重新勾選；否則請還原原本的譯文。');
    const pins = new Map(readVerifiedInventory(run, manifest).map(entry => [entry.provider, entry]));
    const origin = row => ({ run, commit: pins.get(row.provider)?.commit ?? null, version: pins.get(row.provider)?.version ?? null, jarSha256: pins.get(row.provider)?.jarSha256 ?? null });
    const approvals = core.approvalsFrom(manifest.rows, edits, tool.review.approvedValue, manifest.retired || [], origin);
    if (args.command === 'sync') verifyChecklist(manifest, workspace, edits, approvals);
    const checked = manifest.rows.filter(row => edits.get(row.id).checked), value = row => approvals.get(core.rowKey(row));
    const unreadable = checked.filter(row => core.nameTextProblem(value(row).value));
    if (unreadable.length) throw new Error('譯文' + core.nameTextProblem(value(unreadable[0]).value) + '，請重新輸入：' + label(unreadable));
    const broken = checked.filter(row => core.approvalState(row, value(row)).stateReasons.includes('INVALID_VALUE'));
    if (broken.length) throw new Error('譯文的色碼或佔位符與粗譯文不符：' + label(broken));
    return { run, documents, manifest, manifestSha256: digest(manifestFile), glossary, documentSha256, edits, chosen, approvals, pins, history: [...(manifest.history || []), ...core.supersededApprovals(manifest.rows, approvals)] };
}

function withWorkspace(base, action) {
    fs.mkdirSync(path.dirname(base), { recursive: true });
    const workspace = fs.mkdtempSync(base + '.read-');
    try { return action(workspace); } finally { transaction.discardWithoutFailingTheResult(workspace); }
}

function build({ sources, glossary, dictionaryPath }, run) {
    const pins = toolPins(sources), chosen = {}, approvals = new Map();
    return inStaging(run, staging => finishRun(staging, run, compute({ sources, glossary, dictionaryPath, chosen, approvals }), { sources, glossary, dictionaryPath, chosen, approvals, pins }));
}

const isRunIdentity = ({ runId, createdAt }) => typeof runId === 'string' && /^[0-9a-f]{20}$/.test(runId) && typeof createdAt === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(createdAt);

function verifyRunIntegrity(run) {
    const stop = reason => { throw new Error('這不是可以使用的 P6-T 執行目錄，指標沒有切換：' + reason + '（' + run + '）'); };
    const file = path.join(run, 'review-manifest.json'), folder = path.join(run, 'documents');
    if (!fs.existsSync(file) || !fs.existsSync(folder)) stop('缺少 review-manifest.json 或 documents');
    const manifestSha256 = digest(file), manifest = json(file);
    if (manifest.kind !== core.REVIEW_KIND || !Array.isArray(manifest.rows) || !manifest.rows.length || !Array.isArray(manifest.documents) || !isRunIdentity(manifest)) stop('審查紀錄的格式不符');
    if (core.contentSha256(manifest) !== manifest.contentSha256) stop('審查內容與雜湊不符');
    const expected = [DECISIONS, ...manifest.documents.map(entry => entry.name)].sort(), same = names => JSON.stringify(names.sort()) === JSON.stringify(expected);
    if (!same(Object.keys(manifest.documentSha256 || {})) || !same(fs.readdirSync(folder))) stop('清單檔缺少或多出');
    const wrong = expected.filter(name => digest(path.join(folder, name)) !== manifest.documentSha256[name]);
    if (wrong.length) stop('清單檔與雜湊不符：' + wrong.join('、'));
    const actual = hashRunFiles(run), recorded = manifest.fileSha256 || {}, different = [...new Set([...Object.keys(actual), ...Object.keys(recorded)])].filter(name => actual[name] !== recorded[name]);
    if (different.length) stop('執行目錄的檔案缺少、多出或被改動：' + different.join('、'));
    return { manifest, manifestSha256, documentSha256: manifest.documentSha256 };
}

function differencesFromFreshBuild(run, { runId, createdAt }, { sources, glossary, dictionaryPath }) {
    return withWorkspace(run, workspace => {
        const chosen = {}, approvals = new Map(), pins = toolPins(sources);
        writeRun(workspace, compute({ sources, glossary, dictionaryPath, chosen, approvals }), { sources, glossary, dictionaryPath, chosen, approvals, pins, runId, createdAt });
        const [fresh, actual] = [workspace, run].map(folder => ({ ...hashRunFiles(folder), [MANIFEST]: digest(path.join(folder, MANIFEST)) }));
        return [...new Set([...Object.keys(fresh), ...Object.keys(actual)])].filter(name => fresh[name] !== actual[name]);
    });
}

function publishFirstReview({ sources, glossary, dictionaryPath }, args, pointer) {
    const run = path.resolve(args.run), recovered = transaction.recover(pointer);
    if (fs.existsSync(pointer)) throw new Error('進行中的清單已存在，請改用 sync：' + pointer);
    const { manifest, manifestSha256, documentSha256 } = verifyRunIntegrity(run), input = name => json(path.join(run, 'inputs', name)), decisions = input('decisions.json');
    const humanContent = [manifest.previous, ...input('approvals.json'), ...Object.keys(input('edits.json')), ...Object.keys(decisions.chosen), ...decisions.reconfirm, ...manifest.orphaned, ...manifest.retired, ...manifest.history, ...(manifest.decisionHistory || [])].filter(Boolean);
    if (humanContent.length) throw new Error('執行目錄已有人工內容，不能當成第一次發布：' + run);
    const drift = inputDrift(run, { sources, glossary, dictionaryPath });
    if (drift.length) throw new Error('執行目錄不是用目前的來源建立，請重新 build：' + drift.join('、'));
    const different = differencesFromFreshBuild(run, manifest, { sources, glossary, dictionaryPath });
    if (different.length) throw new Error('用目前來源重新計算的結果和執行目錄不同，指標沒有切換，請重新 build：' + different.join('、'));
    return { recovered, ...transaction.commitDocuments({ pointer, run, documents: path.resolve(args.documents || path.join(VAULT, DOCUMENTS)), reviewedSha256: documentSha256, manifestSha256 }) };
}

const inputDrift = (run, { sources, glossary, dictionaryPath }) => [['sources', pretty(sources), 'sources.json'], ['glossary', pretty(glossary), 'glossary.json'], ['dictionary', fs.readFileSync(dictionaryPath), 'dictionary.md']]
    .filter(([, data, file]) => core.sha(data) !== digest(path.join(run, 'inputs', file))).map(([name]) => name);

function sync(context, args, run) {
    const { sources, glossary, dictionaryPath } = context, pointer = pointerFile(sources, args), pins = toolPins(sources);
    const recovered = transaction.recover(pointer);
    let review;
    const result = inStaging(run, staging => {
        review = readReview(sources, args, path.join(staging, 'previous-documents'));
        const previousDecisions = json(path.join(review.run, 'inputs/decisions.json'));
        const { chosen, reconfirm } = core.reconcileDecisions(review.chosen, review.glossary, glossary, previousDecisions.reconfirm);
        const state = compute({ sources, glossary, dictionaryPath, chosen, approvals: review.approvals });
        const { edits, orphaned } = core.carryEdits(review.manifest.rows, review.edits, state.rows, review.manifest.orphaned);
        const present = new Set(state.rows.map(core.rowKey)), retired = [...review.approvals.values()].filter(entry => !present.has(core.rowKey(entry)));
        return finishRun(staging, run, state, { sources, glossary, dictionaryPath, chosen, reconfirm, approvals: review.approvals, edits, pins,
            orphaned, retired, history: review.history, decisionHistory: [...(review.manifest.decisionHistory || []), ...core.decisionChanges(previousDecisions.chosen || {}, chosen, review.run)], previous: review.run });
    });
    const { documentSha256, manifestSha256 } = verifyRunIntegrity(run);
    return { ...result, recovered, transaction: transaction.commitDocuments({ pointer, run, documents: review.documents, expected: review.documentSha256, reviewedSha256: documentSha256, manifestSha256 }) };
}

function importApprovals(sources, args, stamp) {
    const { run } = readActive(sources, args), out = path.resolve(args.out || path.join(run, 'approved-' + stamp + '.json'));
    return withWorkspace(out, workspace => {
        const review = readReview(sources, args, workspace), rows = new Map(review.manifest.rows.map(row => [core.rowKey(row), row])), entries = [], retired = [];
        for (const [key, entry] of [...review.approvals].sort(([a], [b]) => (a < b ? -1 : 1))) {
            const row = rows.get(key);
            if (!row) { retired.push(entry); continue; }
            const { state, stateReasons } = core.approvalState(row, entry);
            entries.push({ ...entry, eligibility: { state, reasons: stateReasons, inherited: Boolean(entry.origin) && entry.origin.run !== review.run, currentCommit: review.pins.get(entry.provider)?.commit ?? null } });
        }
        const data = pretty({ schema: 'OB-SF P6-T Approved Names 2', basis: 'HH 在審核清單勾選', reviewRun: review.run, manifestSha256: review.manifestSha256, contentSha256: review.manifest.contentSha256,
            documentSha256: review.documentSha256, entries, retired, history: review.history });
        fs.mkdirSync(path.dirname(out), { recursive: true });
        transaction.commitImport({ baseline: path.join(review.run, IMPORTED), out, data, edits: editsObject(review.edits) });
        return { approved: entries.length, eligible: entries.filter(entry => entry.eligibility.state === 'ELIGIBLE').length, retired: retired.length, total: rows.size, out };
    });
}

function replay(run) {
    const input = name => json(path.join(run, 'inputs', name)), manifest = json(path.join(run, 'review-manifest.json')), sources = input('sources.json');
    const drift = toolDrift(manifest.tools, toolPins(sources));
    if (drift.length) return { replay: 'BLOCKED_TOOL_DRIFT', drift };
    const glossary = input('glossary.json'), { chosen, reconfirm } = input('decisions.json');
    const state = compute({ sources, glossary, dictionaryPath: path.join(run, 'inputs/dictionary.md'), chosen, approvals: new Map(input('approvals.json').map(entry => [core.rowKey(entry), entry])), bio: new Map(Object.entries(input('bio.json'))) });
    const output = render(state.rows, { glossary, chosen, reconfirm, edits: new Map(Object.entries(input('edits.json'))), runId: manifest.runId });
    const same = output.contentSha256 === manifest.contentSha256 && JSON.stringify(state.rows) === JSON.stringify(manifest.rows) && JSON.stringify(output.documentSha256) === JSON.stringify(manifest.documentSha256)
        && digest(path.join(run, 'inventory.json')) === core.sha(renderedInventory(state.inputs))
        && Object.entries(manifest.documentSha256).every(([name, hash]) => digest(path.join(run, 'documents', name)) === hash);
    return { replay: same ? 'IDENTICAL' : 'DIFFERENT', expected: manifest.contentSha256, actual: output.contentSha256 };
}

function gate({ sources, glossary, dictionaryPath }, args) {
    const active = readActive(sources, args), run = path.resolve(args.run || active.run);
    return withWorkspace(pointerFile(sources, args), workspace => {
        const review = readReview(sources, args, workspace);
        if (review.blockedTool) {
            process.exitCode = 1;
            return { publication: 'BLOCKED', problems: [review.blockedTool], checked: 0, blocked: [] };
        }
        if (Boolean(args.provider) === Boolean(args.items)) throw new Error('請指定 --provider 或 --items 其中一個');
        const wanted = args.provider ? review.manifest.rows.filter(row => row.provider === args.provider).map(core.rowKey) : json(args.items);
        const origins = new Map(), manifestOf = file => {
            if (!origins.has(file)) {
                origins.set(file, null);
                try {
                    const value = json(path.join(file, MANIFEST));
                    if (core.contentSha256(value) === value.contentSha256) origins.set(file, [value, readVerifiedInventory(file, value)]);
                } catch {}
            }
            return origins.get(file);
        };
        const proveOrigin = entry => {
            const origin = entry.origin?.run ? manifestOf(entry.origin.run) : null;
            return Boolean(origin) && core.provesOrigin(origin[0], entry, origin[1]);
        };
        const result = core.evaluatePublication({ run: review.run, proveOrigin, approved: json(args.approved), manifest: review.manifest, manifestSha256: review.manifestSha256, documentSha256: review.documentSha256, live: review.approvals, wanted, inputDrift: inputDrift(review.run, { sources, glossary, dictionaryPath }), runActive: transaction.samePath(run, active.run) });
        if (result.publication !== 'NAMES_APPROVED') process.exitCode = 1;
        return { ...result, blocked: result.blocked.slice(0, 20) };
    });
}

function main(argv) {
    const args = options(argv);
    if (args.command === 'replay') {
        const result = replay(path.resolve(args.run));
        process.exitCode = { IDENTICAL: 0, DIFFERENT: 1, BLOCKED_TOOL_DRIFT: 2 }[result.replay];
        return result;
    }
    const sources = json(args.sources || path.join(VAULT, 'BIO engine/translation/p6t-sources.json'));
    const glossary = json(args.glossary || path.join(VAULT, 'BIO engine/translation/p6t-glossary.json'));
    const context = { sources, glossary, dictionaryPath: path.resolve(args.dictionary || path.join(VAULT, sources.dictionary)) };
    const pointer = pointerFile(sources, args), stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 17);
    const fresh = () => path.resolve(args.out || path.join(rootOf(sources.roots.translationTool), 'runs', 'p6t-' + stamp));
    switch (args.command) {
        case 'build': return build(context, fresh());
        case 'publish': return transaction.withLock(pointer, () => publishFirstReview(context, args, pointer));
        case 'sync': return transaction.withLock(pointer, () => sync(context, args, fresh()));
        case 'recover': return transaction.withLock(pointer, () => transaction.recover(pointer) || { state: 'NOTHING_TO_RECOVER' });
        case 'import': return transaction.withLock(pointer, () => importApprovals(sources, args, stamp));
        case 'gate': return transaction.withLock(pointer, () => gate(context, args));
        case 'evidence': {
            const run = path.resolve(args.run), inputs = loadInputs({ vault: VAULT, sources: json(path.join(run, 'inputs/sources.json')), dictionaryPath: path.join(run, 'inputs/dictionary.md') });
            const report = evidenceReport({ run, manifest: json(path.join(run, 'review-manifest.json')), glossary: json(path.join(run, 'inputs/glossary.json')), baseline: json(path.join(path.resolve(args.baseline), 'review-manifest.json')), baselineRun: path.resolve(args.baseline), inputs, sources });
            write(path.resolve(args.out), pretty(report));
            write(path.resolve(args.out).replace(/\.json$/, '') + '.md', renderEvidence(report));
            return { out: path.resolve(args.out), sets: report.decisions.counts, chinese: report.chinese.counts };
        }
        default: throw new Error('用法：build｜publish --run｜sync｜recover｜import｜replay --run｜gate --approved 檔案 (--provider 附屬｜--items 檔案)｜evidence --run --baseline --out');
    }
}

if (require.main === module) {
    try { process.stdout.write(pretty(main(process.argv.slice(2)))); }
    catch (error) { process.stderr.write(error.message + '\n'); process.exitCode = 1; }
}

module.exports = { main, options, verifyRunIntegrity, assertTicksMatchApprovals };
