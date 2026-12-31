'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {spawn} = require('node:child_process');
const {createHash,randomUUID} = require('node:crypto');
const {previewRoot,previewRoots,rootForPreview} = require('./bio-preview-paths.cjs');
const process = require('node:process');
// Obsidian's process.execPath is Electron. Only use execPath when hosted by Node itself.
const node = process.versions.electron ? 'C:\\Program Files\\nodejs\\node.exe' : process.execPath;
const worker = 'BIO engine/scripts/scan-publication.cjs';
const basename = 'BIO Publication.json';
const standalone = previewRoot+'/standalone/'+basename;
const active = new Set();

function checkedPath(root,relative) {
    let cursor = root;
    for (const part of relative.split('/')) {
        if (!part || /[. ]$|[\\:\x00-\x1f]/.test(part)) throw Error('不合法的相對路徑');
        cursor = path.join(cursor,part);
        if (fs.lstatSync(cursor,{throwIfNoEntry:false})?.isSymbolicLink()) throw Error('拒絕連結路徑：'+relative);
    }
    return cursor;
}
function material(name) {
    return path.posix.dirname(name)+' - 材料審核.md';
}

function choices(root,file) {
    const items = [];
    let hasManual = false;
    function visit(folder) {
        const dir = checkedPath(root,folder);
        if (!fs.existsSync(dir)) return;
        for (const entry of fs.readdirSync(dir,{withFileTypes:true})) {
            if (entry.isSymbolicLink()) continue;
            const name = folder+'/'+entry.name;
            if (entry.isDirectory()) visit(name);
            else if (entry.isFile() && entry.name === basename && !previewRoots.includes(folder)) items.push(name);
            else if (/\/(?:mini|plugin|material-base)\/.*\.preview\.md$/.test(name) &&
                !name.endsWith('-隔離審查.preview.md')) hasManual = true;
        }
    }
    for (const folder of previewRoots) visit(folder);
    if (hasManual && !items.includes(standalone) && !fs.existsSync(path.join(root,'V55-TEST-ONLY.json')))
        items.push(standalone);
    let declared;
    if (file && rootForPreview(file) && file.endsWith('.preview.md')) {
        const front = fs.readFileSync(checkedPath(root,file),'utf8').match(/^\uFEFF?---\r?\n([\s\S]*?)\r?\n---\r?\n/);
        declared = front?.[1].match(/^preview_manifest:[ \t]*["']?([^"'\r\n]+?)["']?[ \t]*$/m)?.[1];
    }
    const current = items.find(name => name === file || material(name) === file ||
        name === declared || file?.startsWith(path.posix.dirname(name)+'/'));
    return items.sort().map(name=>({name,label:(name===current?'目前批次 ｜ ':'')+path.posix.dirname(name)}))
        .sort((a,b)=>Number(b.name===current)-Number(a.name===current));
}

function checkSaved(app,root) {
    const normalize = text=>text.replace(/^\uFEFF/,'').replace(/\r\n/g,'\n');
    for (const leaf of app.workspace.getLeavesOfType('markdown')) {
        const view = leaf.view, file = view.file?.path;
        if (!file || !rootForPreview(file) || !view.editor || view.getMode?.()==='preview') continue;
        if (normalize(view.editor.getValue()) !== normalize(fs.readFileSync(checkedPath(root,file),'utf8')))
            throw Error('請先儲存或重新載入：'+file);
    }
}

function runChild(exe,args,root,log,meta) {
    const fds = [];
    try {
        for (const file of ['stdout.log','stderr.log']) fds.push(fs.openSync(path.join(log,file),'wx'));
        if (!fs.statSync(exe,{throwIfNoEntry:false})?.isFile())
            throw Error('找不到 Node.js，請確認桌面版安裝路徑：'+exe);
        return new Promise((resolve,reject)=>{
            const child = spawn(exe,args,{cwd:root,shell:false,windowsHide:true,stdio:['ignore',...fds]});
            child.once('spawn',()=>{meta.invoked = true;});
            child.once('error',reject);
            child.once('close',(code,signal)=>{
                meta.completed = true;
                meta.exit = code;
                meta.signal = signal;
                resolve();
            });
        });
    } finally { for (const fd of fds) fs.closeSync(fd); }
}

function readReceipt(root,name,log,meta) {
    if (!meta.invoked || !meta.completed || meta.signal || ![0,2].includes(meta.exit)) {
        const reason = fs.readFileSync(path.join(log,'stderr.log'),'utf8').split(/\r?\n/)[0].slice(0,240);
        throw Error(reason || '掃描程序未正常完成');
    }
    const result = JSON.parse(fs.readFileSync(path.join(log,'stdout.log'),'utf8'));
    if (result.manifestPath !== name || result.report !== name+'.review.json' ||
        result.materialReport !== material(name) || !['READY','REVIEW','BLOCKED'].includes(result.status) ||
        (result.status==='READY') !== (meta.exit===0)) throw Error('SCAN 回件與所選批次或結束碼不符');
    function verified(file,digest) {
        const data = fs.readFileSync(checkedPath(root,file));
        if (!data.length || createHash('sha256').update(data).digest('hex') !== digest)
            throw Error('結果在掃描後已變更，請重掃。');
        return data;
    }
    const review = JSON.parse(verified(result.report,result.reviewSHA256));
    verified(result.materialReport,result.materialSHA256);
    for (const {file,sha256} of result.completedPreviews) {
        if (!rootForPreview(file) || !file.endsWith('.preview.md')) throw Error('補欄回件路徑不符');
        verified(file,sha256);
    }
    if (review.preflightBlocked || review.status!==result.status || review.materialReport!==result.materialReport)
        throw Error('審核結果不完整，請查看日誌。');
    return result;
}

async function openReport(app,file) {
    let target = app.vault.getAbstractFileByPath(file);
    if (!target) {
        // A first scan can finish before Obsidian indexes the newly created report.
        target = await new Promise(resolve=>{
            const ref = app.vault.on('create',entry=>{ if (entry.path===file) finish(entry); });
            const timer = setTimeout(()=>finish(app.vault.getAbstractFileByPath(file)),2500);
            function finish(value) { clearTimeout(timer); app.vault.offref(ref); resolve(value); }
        });
    }
    if (!target) throw Error('等待索引，請稍後手動開啟 '+file);
    const leaf = app.workspace.getLeavesOfType('markdown').find(l=>l.view.file?.path===file);
    if (leaf) await app.workspace.revealLeaf(leaf);
    else await app.workspace.getLeaf('tab').openFile(target);
}

async function scanFromEditor(app,tp,Notice) {
    const exe = node;
    const root = fs.realpathSync(app.vault.adapter.getBasePath());
    if (active.has(root)) throw Error('此 Vault 已有 SCAN 執行中。');
    active.add(root);
    let log,meta,timer,progress,watch;
    const changes = new Map();
    try {
        const options = choices(root,app.workspace.getActiveFile()?.path);
        if (!options.length) throw Error('找不到可掃描的 Preview 批次。');
        const name = await tp.system.suggester(options.map(o=>o.label),options.map(o=>o.name),false,
            'SCAN 並開啟材料審核表 ｜ Esc 取消');
        if (!name) { new Notice('已取消 SCAN。'); return; }
        if (!options.some(o=>o.name===name)) throw Error('未選取有效批次。');
        checkedPath(root,name);
        checkSaved(app,root);
        const id = new Date().toISOString().replaceAll(':','-')+'-'+randomUUID();
        const relative = '開發資料/SCAN/'+id;
        log = checkedPath(root,relative);
        fs.mkdirSync(path.dirname(log),{recursive:true});
        fs.mkdirSync(log);
        const args = [checkedPath(root,worker),name];
        meta = {root,name,exe,args,started:new Date().toISOString(),invoked:false,completed:false,exit:null};
        fs.writeFileSync(path.join(log,'run.json'),JSON.stringify(meta,null,2),{flag:'wx'});
        progress = new Notice('SCAN 執行中，請暫停編輯 Preview 與審核表。',0);
        timer = setTimeout(()=>new Notice('SCAN 已超過 60 秒，仍在執行，請勿重複啟動。',10000),60000);
        watch = app.workspace.on('editor-change',(editor,view)=>{
            if (!view?.file || !rootForPreview(view.file.path)) return;
            changes.set(view.file.path,editor);
        });
        await runChild(exe,args,root,log,meta);
        const result = readReceipt(root,name,log,meta);
        // The host can reflect SCAN's own writes into already open editors.
        const refreshed = new Set([result.materialReport,...result.completedPreviews.map(item=>item.file)]);
        for (const [file,editor] of changes) {
            const normalized = value => value.replace(/\r\n/g,'\n');
            if (!refreshed.has(file) || !editor?.getValue ||
                normalized(editor.getValue()) !== normalized(fs.readFileSync(checkedPath(root,file),'utf8')))
                throw Error('掃描時編輯器內容有變動，請核對、儲存並重掃。');
        }
        meta.result = result;
        const codes = result.codes.slice(0,5).join('、');
        const label = result.issueLimitReached ? '達診斷上限，僅部分掃描' : '掃描完成';
        new Notice([label+' ｜ '+result.status, codes,
            '已確認 '+result.approved+' 項，診斷 '+result.issues+' 項','日誌 '+relative].filter(Boolean).join('\n'),13000);
        try { await openReport(app,result.materialReport); }
        catch (error) { meta.openError=error.message; new Notice('請手動開啟 '+result.materialReport+'\n'+error.message,12000); }
        return result;
    } catch (error) {
        if (meta) meta.error = error.message;
        throw Error(error.message+(meta?'\n日誌 '+log:''));
    } finally {
        active.delete(root);
        clearTimeout(timer);
        if (watch) app.workspace.offref(watch);
        progress?.hide();
        if (meta) fs.writeFileSync(path.join(log,'run.json'),JSON.stringify({...meta,ended:new Date().toISOString()},null,2));
    }
}
module.exports = {scanFromEditor,choices};
