'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomBytes } = require('node:crypto');

const SCHEMA = 'OB-SF P6-T Transaction 1';
const OWNED = /^P6-0\d /;
const hashFile = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const token = () => randomBytes(6).toString('hex');
const pretty = value => JSON.stringify(value, null, 2) + '\n';
const samePath = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();

function writeDurable(file, data) {
    const descriptor = fs.openSync(file, 'wx');
    let failed = true;
    try { fs.writeFileSync(descriptor, data); fs.fsyncSync(descriptor); failed = false; }
    finally { fs.closeSync(descriptor); if (failed) fs.rmSync(file, { force: true }); }
}

function replaceFile(file, data) {
    const temporary = file + '.tmp-' + token();
    writeDurable(temporary, data);
    try { fs.renameSync(temporary, file); } catch (error) { fs.rmSync(temporary, { force: true }); throw error; }
}

function createFile(file, data) {
    const temporary = file + '.tmp-' + token();
    writeDurable(temporary, data);
    try { fs.linkSync(temporary, file); } finally { discardWithoutFailingTheResult(temporary); }
}

function discardWithoutFailingTheResult(file) {
    try {
        if (fs.statSync(file).isDirectory()) fs.rmSync(file, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
        else fs.unlinkSync(file);
    } catch {}
}

function moveExclusive(from, to) {
    try { fs.linkSync(from, to); }
    catch (error) {
        if (error.code !== 'EXDEV') throw error;
        fs.copyFileSync(from, to, fs.constants.COPYFILE_EXCL);
        if (hashFile(from) !== hashFile(to)) throw new Error('搬移後內容不符：' + to);
    }
    fs.unlinkSync(from);
}

const ownedFiles = directory => (fs.existsSync(directory) ? fs.readdirSync(directory).filter(name => OWNED.test(name)).sort() : []);
const hashFolder = (directory, names) => Object.fromEntries(names.map(name => [name, hashFile(path.join(directory, name))]));

function snapshotDocuments(directory, names, target) {
    fs.mkdirSync(target, { recursive: true });
    const hashes = {};
    for (const name of names) {
        if (path.basename(name) !== name) throw new Error('清單檔名不安全：' + name);
        const bytes = fs.readFileSync(path.join(directory, name));
        writeDurable(path.join(target, name), bytes);
        hashes[name] = createHash('sha256').update(bytes).digest('hex');
    }
    for (const name of names) if (hashFile(path.join(directory, name)) !== hashes[name]) throw new Error('讀取期間清單被修改，已停止：' + name);
    return hashes;
}

function withLock(pointer, action) {
    const file = pointer + '.lock', own = { pid: process.pid, token: token(), at: new Date().toISOString() };
    fs.mkdirSync(path.dirname(file), { recursive: true });
    for (let attempt = 0; ; attempt++) {
        try { createFile(file, pretty(own)); break; }
        catch (error) {
            if (error.code !== 'EEXIST' || attempt) throw error.code === 'EEXIST' ? new Error('另一個 P6-T 作業正在執行：' + file) : error;
            const held = JSON.parse(fs.readFileSync(file, 'utf8'));
            let alive = true;
            try { process.kill(held.pid, 0); } catch (problem) { alive = problem.code !== 'ESRCH'; }
            if (alive) throw new Error('另一個 P6-T 作業正在執行（PID ' + held.pid + '）：' + file);
            const claimed = file + '.stale-' + own.token;
            fs.renameSync(file, claimed);
            if (JSON.parse(fs.readFileSync(claimed, 'utf8')).token !== held.token) { moveExclusive(claimed, file); throw new Error('另一個 P6-T 作業剛接手：' + file); }
            fs.unlinkSync(claimed);
        }
    }
    try { return action(); }
    finally { releaseLockWithoutFailingTheResult(file, own.token); }
}

function releaseLockWithoutFailingTheResult(file, ownToken) {
    try { if (JSON.parse(fs.readFileSync(file, 'utf8')).token === ownToken) fs.unlinkSync(file); } catch {}
}

const journalFile = pointer => pointer + '.journal';
const hidden = (record, kind, name) => path.join(record.documents, '.p6t-' + kind + '-' + record.token + '-' + name);

function preserve(record, file, name) {
    const folder = path.join(record.run, 'conflicts');
    fs.mkdirSync(folder, { recursive: true });
    for (let index = 1; ; index++) {
        const target = path.join(folder, index + '-' + name);
        if (fs.existsSync(target)) continue;
        moveExclusive(file, target);
        return target;
    }
}

function discard(record, name, known, conflicts) {
    const live = path.join(record.documents, name), gone = hidden(record, 'gone', name);
    if (fs.existsSync(live) && !fs.existsSync(gone)) fs.renameSync(live, gone);
    if (!fs.existsSync(gone)) return;
    if (hashFile(gone) === known) fs.unlinkSync(gone);
    else conflicts.push(preserve(record, gone, name));
}

function finish(record, step) {
    const conflicts = [];
    for (const [name, expected] of Object.entries(record.old)) {
        const retired = hidden(record, 'old', name), backup = path.join(record.run, 'previous-documents', name);
        if (fs.existsSync(retired)) {
            if (hashFile(retired) === expected && fs.existsSync(backup) && hashFile(backup) === expected) fs.unlinkSync(retired);
            else conflicts.push(preserve(record, retired, name));
        }
        step('finish:' + name);
    }
    for (const name of Object.keys(record.next)) fs.rmSync(hidden(record, 'new', name), { force: true });
    return conflicts;
}

function rollback(record, step) {
    const conflicts = [];
    for (const name of new Set([...Object.keys(record.next), ...Object.keys(record.old)])) {
        const retired = hidden(record, 'old', name), live = path.join(record.documents, name);
        fs.rmSync(hidden(record, 'new', name), { force: true });
        if (fs.existsSync(retired) && fs.existsSync(live) && hashFile(live) === hashFile(retired)) fs.unlinkSync(retired);
        else if (fs.existsSync(retired)) {
            discard(record, name, record.next[name], conflicts);
            moveExclusive(retired, live);
        } else if (!(name in record.old)) discard(record, name, record.next[name], conflicts);
        else if (fs.existsSync(hidden(record, 'gone', name))) discard(record, name, record.next[name], conflicts);
        step('rollback:' + name);
    }
    return conflicts;
}

const isCommitted = (pointer, record) => fs.existsSync(pointer) && samePath(JSON.parse(fs.readFileSync(pointer, 'utf8')).run, record.run);

function settle(pointer, record, step) {
    const committed = isCommitted(pointer, record);
    const conflicts = committed ? finish(record, step) : rollback(record, step);
    fs.unlinkSync(journalFile(pointer));
    return { state: committed ? 'COMMITTED' : 'ROLLED_BACK', run: record.run, documents: record.documents, conflicts };
}

function recover(pointer, step = () => {}) {
    const file = journalFile(pointer);
    if (!fs.existsSync(file)) return null;
    const record = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (record.schema !== SCHEMA || !/^[0-9a-f]{12}$/.test(record.token)) throw new Error('交易紀錄格式不符：' + file);
    return settle(pointer, record, step);
}

function verifyInstalled(record) {
    const names = Object.keys(record.next), wrong = names.filter(name => {
        const live = path.join(record.documents, name);
        return !fs.existsSync(live) || hashFile(live) !== record.next[name];
    });
    wrong.push(...ownedFiles(record.documents).filter(name => !names.includes(name)));
    if (wrong.length) throw new Error('提交前新清單不完整、被修改或多出檔案：' + wrong.join('、'));
}

function commitDocuments({ pointer, run, documents, expected: hashesWhenRead = {}, reviewedSha256, manifestSha256, step = () => {} }) {
    const file = journalFile(pointer);
    if (fs.existsSync(file)) throw new Error('上次交易尚未收尾，請先執行 recover：' + file);
    const source = path.join(run, 'documents'), names = Object.keys(reviewedSha256 || {}).sort();
    if (!names.length || !manifestSha256 || names.some(name => !OWNED.test(name) || path.basename(name) !== name)) throw new Error('沒有可核對的清單雜湊，指標沒有切換：' + run);
    if (JSON.stringify(fs.readdirSync(source).sort()) !== JSON.stringify(names) || names.some(name => hashFile(path.join(source, name)) !== reviewedSha256[name])) throw new Error('執行目錄的清單與審查紀錄不符，指標沒有切換：' + run);
    fs.mkdirSync(documents, { recursive: true });
    const extra = ownedFiles(documents).filter(name => !(name in hashesWhenRead));
    if (extra.length) throw new Error('清單已存在，為保護人工內容而停止：' + extra.join('、'));
    const record = { schema: SCHEMA, token: token(), run, documents, old: hashesWhenRead, next: Object.fromEntries(names.map(name => [name, reviewedSha256[name]])) };
    createFile(file, pretty(record));
    let failure = null, pointerReplaced = false;
    try {
        step('journal');
        for (const [name, hash] of Object.entries(record.next)) {
            writeDurable(hidden(record, 'new', name), fs.readFileSync(path.join(source, name)));
            if (hashFile(hidden(record, 'new', name)) !== hash) throw new Error('暫存內容不符：' + name);
            step('stage:' + name);
        }
        for (const [name, hash] of Object.entries(hashesWhenRead)) {
            const live = path.join(documents, name), retired = hidden(record, 'old', name);
            if (!fs.existsSync(live) || hashFile(live) !== hash) throw new Error('同步期間清單被修改，已停止：' + name);
            fs.renameSync(live, retired);
            if (hashFile(retired) !== hash) throw new Error('同步期間清單被修改，已停止：' + name);
            step('retire:' + name);
        }
        for (const name of Object.keys(record.next)) {
            moveExclusive(hidden(record, 'new', name), path.join(documents, name));
            step('install:' + name);
        }
        for (const [name, hash] of Object.entries(hashesWhenRead)) if (hashFile(hidden(record, 'old', name)) !== hash) throw new Error('同步期間清單被修改，已停止：' + name);
        verifyInstalled(record);
        replaceFile(pointer, pretty({ run, documents, manifestSha256 }));
        pointerReplaced = true;
        step('pointer');
    } catch (error) { failure = error; }
    let result;
    try { result = settle(pointer, record, failure ? () => {} : step); }
    catch (error) {
        const pointerAlreadySwitched = pointerReplaced || isCommitted(pointer, record);
        if (pointerAlreadySwitched) return { state: 'COMMITTED', run, documents, conflicts: [], cleanup: { state: 'PENDING', reason: error.message, next: '新清單與指標已經切換完成。關閉占用檔案的程式後執行 recover，清掉舊檔。' } };
        throw new Error((failure ? failure.message + '。' : '') + '清單還原到一半就停止，指標沒有切換。請關閉占用檔案的程式後執行 recover：' + error.message);
    }
    if (result.state === 'ROLLED_BACK') {
        const error = failure || new Error('提交未完成');
        error.message += '。已還原原本的清單' + (result.conflicts.length ? '；同時出現的其他版本保留在：' + result.conflicts.join('、') : '') + '。';
        throw error;
    }
    return result;
}

const pendingFile = baseline => baseline + '.pending';
const readJson = file => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null);

function importProtection(baseline) {
    const pending = readJson(pendingFile(baseline));
    if (pending && fs.existsSync(pending.out) && hashFile(pending.out) === pending.sha256) {
        replaceFile(baseline, pretty(pending.edits));
        fs.unlinkSync(pendingFile(baseline));
        return [pending.edits];
    }
    return [readJson(baseline), ...(pending ? [pending.edits, ...pending.unresolved] : [])].filter(Boolean);
}

function commitImport({ baseline, out, data, edits, step = () => {} }) {
    const file = pendingFile(baseline);
    if (samePath(out, baseline) || samePath(out, file)) throw new Error('輸出路徑不可使用匯入基線：' + out);
    if (fs.existsSync(out)) throw new Error('輸出檔已存在：' + out);
    importProtection(baseline);
    const earlier = readJson(file);
    let created = false;
    try {
        replaceFile(file, pretty({ out: path.resolve(out), sha256: createHash('sha256').update(data).digest('hex'), edits, unresolved: earlier ? [earlier.edits, ...earlier.unresolved] : [] }));
        step('pending');
        createFile(out, data);
        created = true;
        step('output');
        replaceFile(baseline, pretty(edits));
    } catch (error) {
        if (created) {
            try { fs.unlinkSync(out); }
            catch (outputStillPresent) { throw new Error('核准檔已寫出但匯入沒有收尾，下次執行會自動補完：' + out + '（' + error.message + '；' + outputStillPresent.message + '）'); }
        }
        if (earlier) replaceFile(file, pretty(earlier));
        else fs.rmSync(file, { force: true });
        throw error;
    }
    step('baseline');
    discardWithoutFailingTheResult(file);
}

module.exports = { discardWithoutFailingTheResult, commitImport, importProtection, OWNED, hashFile, hashFolder, ownedFiles, writeDurable, replaceFile, createFile, snapshotDocuments, withLock, recover, commitDocuments, journalFile, samePath };
