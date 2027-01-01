'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { CLI, world, sha, read, save, desk, allItems, bare } = require('./p6t-fixture.cjs');

const HOOK = `const fs=require('node:fs');let count=0,inside=false;const {mode,point,log}=JSON.parse(process.env.P6T_FAULT);
const real={...fs};const say=name=>real.appendFileSync(log,name+'\\n');
for(const name of ['openSync','writeFileSync','fsyncSync','renameSync','linkSync','unlinkSync','mkdirSync','mkdtempSync','rmSync','copyFileSync'])fs[name]=(...args)=>{
 if(name==='openSync'&&!/[wa+]/.test(String(args[1]??'r')))return real[name](...args);
 if(inside)return real[name](...args);
 inside=true;try{
 const index=count++;if(mode==='count')say(name);
 if(mode==='kill-after'&&index===point){real[name](...args);process.kill(process.pid,'SIGKILL')}
 if(mode==='kill-before'&&index===point)process.kill(process.pid,'SIGKILL');
 if((mode==='fail-once'&&index===point)||(mode==='fail-from-here'&&index>=point))throw Object.assign(new Error('EBUSY: injected '+name),{code:'EBUSY'});
 return real[name](...args)}finally{inside=false}};`;
const contents = directory => Object.fromEntries(fs.readdirSync(directory).filter(name => /^P6-0/.test(name)).sort().map(name => [name, fs.readFileSync(path.join(directory, name), 'utf8')]));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const command = (d, name, out) => [CLI, name, '--out', out, '--pointer', d.pointer, '--sources', world.sources, '--glossary', world.at('glossary.json'), '--dictionary', world.at('dictionary.md')];

function launch(d, name, out, fault) {
    const hook = d.at('hook.cjs'), log = d.at('operations.log');
    fs.writeFileSync(hook, HOOK);
    const result = spawnSync(process.execPath, ['--require', hook, ...command(d, name, out)], { encoding: 'utf8', env: { ...process.env, P6T_FAULT: JSON.stringify({ ...fault, log }) } });
    return { ...result, log };
}
function copyOf(template) {
    const d = desk(fs.mkdtempSync(path.join(os.tmpdir(), 'p6t-fault-')));
    fs.cpSync(template.work, d.work, { recursive: true });
    save(d.pointer, { ...read(d.pointer), run: d.at(path.basename(read(d.pointer).run)), documents: d.documents });
    return d;
}
function countOperations(template, name = 'sync') {
    const d = copyOf(template);
    try {
        const run = launch(d, name, d.at(name === 'sync' ? 'next' : 'out.json'), { mode: 'count', point: -1 });
        if (run.status !== 0) throw new Error(run.stderr);
        return fs.readFileSync(run.log, 'utf8').trim().split('\n').length;
    } finally { fs.rmSync(d.work, { recursive: true, force: true }); }
}

function stateAfterFault(template, mode, point, name = 'sync') {
    const d = copyOf(template), problems = [], need = (value, text) => { if (!value) problems.push(text); };
    try {
        const before = contents(d.documents), start = read(d.pointer).run, out = d.at(name === 'sync' ? 'next' : 'out.json');
        const run = launch(d, name, out, { mode, point }), switched = read(d.pointer).run !== start;
        const report = run.stdout ? JSON.parse(run.stdout) : null;
        if (name === 'sync' && ['fail-once', 'fail-from-here'].includes(mode)) need((run.status === 0) === switched, '回報與指標不一致：exit ' + run.status + ' switched ' + switched + ' ' + run.stderr);
        const recovered = d.cli(['recover']);
        need(recovered.status === 0, 'recover 失敗：' + recovered.stderr);
        need((read(d.pointer).run !== start) === switched, 'recover 改變了提交結果');
        const files = contents(d.documents);
        if (switched) {
            const manifest = read(path.join(read(d.pointer).run, 'review-manifest.json'));
            need(same(Object.fromEntries(Object.entries(files).map(([file, text]) => [file, sha(text)])), Object.fromEntries(Object.entries(manifest.documentSha256).sort(([a], [b]) => (a < b ? -1 : 1)))), '切換後清單與審查紀錄不符');
            need(same(contents(path.join(read(d.pointer).run, 'previous-documents')), before), '舊清單備份不完整');
        } else need(same(files, before), '沒有切換但清單改變');
        need(!fs.readdirSync(d.documents).some(file => file.startsWith('.p6t-')), '清單資料夾有殘留');
        if (name === 'import') need(fs.existsSync(out) === (run.status === 0) || mode === 'kill-before' || mode === 'kill-after' || /已寫出/.test(run.stderr), '匯入回報與輸出檔不一致');
        const again = d.cli(['sync', '--out', d.at('again')]);
        need(again.status === 0, '再次同步失敗：' + again.stderr);
        need(same(d.ticks(), allItems.map(bare).sort()), '勾選遺失');
        return { mode, point, switched, exit: run.status, cleanup: report?.transaction?.cleanup?.state ?? null, problems };
    } finally { fs.rmSync(d.work, { recursive: true, force: true }); }
}

module.exports = { countOperations, stateAfterFault };
