'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {spawnSync} = require('node:child_process');
const repo = path.resolve(__dirname,'../..');
const lib = '../../BIO engine/scripts/lib/';
const {scanFromEditor,choices} = require(lib+'scan-templater.cjs');
const {publicationManifest,scanPublication} = require(lib+'bio-publication.cjs');
const {runTemplateScan} = require('../../BIO engine/scripts/scan-publication.cjs');
const template = fs.readFileSync(path.join(repo,'模板放置處/BIO 掃描與材料審核.md'),'utf8');
const folder = "@自動化BIO Preview/batch/測試 批次 & (R1) $'!";
const manifest = folder+'/BIO Publication.json';
const report = folder+' - 材料審核.md';
const mini = '@自動化BIO Preview/mini/HM_TEST.preview.md';
const logs = '開發資料/SCAN';
const worker = 'BIO engine/scripts/scan-publication.cjs';

function make(t,withModules=false) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(),'obsf scan 測試 & '));
    t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
    const abs = name=>path.join(root,name);
    const read = name=>fs.readFileSync(abs(name),'utf8');
    const write = (name,value)=>{
        fs.mkdirSync(path.dirname(abs(name)),{recursive:true});
        fs.writeFileSync(abs(name),value);
    };
    if (withModules) {
        const source = path.join(repo,'BIO engine');
        fs.cpSync(source,abs('BIO engine'),{recursive:true,filter:f=>fs.statSync(f).isDirectory() || /\.(?:js|cjs|sha256)$/.test(f)});
    }
    write('Recipe Mapping Draft.md','<!-- obsf:formal-bio-roots:start -->\n| MC-物品資料庫 | true | true |\n| SF-海曼科技院 | true | true |\n<!-- obsf:formal-bio-roots:end -->\n'+
        '<!-- obsf:provider-headings:start -->\n| SF-海曼科技院 | hayman | 海曼科技院 | true |\n<!-- obsf:provider-headings:end -->\n');
    write('MC-物品資料庫/工作台.md','---\ntype: mc-item\nid: CRAFTING_TABLE\nminecraft_id: minecraft:crafting_table\n---\n# 合成/取得\n### 外部取得\n<!-- preferred -->\n- 採集：已取得設備。\n');
    write(mini,'---\ntype: sf-item\nid: HM_TEST\ngenerated_by: obsf-mini-parser\npreview_source: mini\npreview_mode: manual\npreview_evidence: manual\n'+
        'provider_id: hayman\nrecipe_provider: SF-海曼科技院\npublish_target: SF-海曼科技院/HM_TEST.md\n---\n'+
        '# 合成/取得\n### 常規\n##### 海曼科技院\n<!-- preferred -->\n- (Machine:: 工作台)\n- [item:: RAW_MATERIAL] (qty:: 1)\n- [output:: 1]\n');
    write(manifest,JSON.stringify(publicationManifest(root,abs(folder),[])));
    const notices=[],opened=[],leaves=[];
    class Notice {constructor(msg){notices.push(msg);} hide(){}}
    const workspace = {getActiveFile:()=>({path:report}),getLeavesOfType:()=>leaves,
        getLeaf:()=>({openFile:async f=>opened.push(f.path)}),revealLeaf:async leaf=>opened.push(leaf.view.file.path),
        on:(name,callback)=>{workspace.change=callback;return name;},offref:()=>{delete workspace.change;}};
    const app = {workspace,vault:{adapter:{getBasePath:()=>root},
        getAbstractFileByPath:f=>fs.existsSync(abs(f))?{path:f}:null}};
    const tp = {system:{suggester:async(labels,values)=>{assert.match(labels[0],/目前批次/);return values[0];}}};
    const run = ()=>scanFromEditor(app,tp,Notice);
    const runs = ()=>fs.readdirSync(abs(logs)).map(id=>JSON.parse(read(logs+'/'+id+'/run.json')));
    return {app,tp,Notice,run,root,write,read,abs,notices,opened,leaves,runs};
}

test('SCAN template runs real Node on literal paths, opens the report, confirms, invalidates and matches OB-CLI',async t=>{
    const f=make(t,true);
    const first=await f.run();
    assert.equal(first.status,'REVIEW');
    assert.deepEqual(first.codes,['RAW_ID_REVIEW']);
    assert.deepEqual(f.opened,[report]);
    assert.equal(f.runs()[0].exit,2);
    const original=f.read(report);
    const cli=spawnSync(process.execPath,[f.abs('BIO engine/scripts/ob-cli.cjs'),'scan-publication','--manifest='+manifest],
        {cwd:f.root,encoding:'utf8',windowsHide:true});
    assert.equal(cli.status,2,cli.stderr);
    assert.match(cli.stdout,/RAW_ID_REVIEW/);
    assert.equal(f.read(report),original);
    f.write(report,original.replace('[ ] [RAW_ID_REVIEW]','[x] [RAW_ID_REVIEW]'));
    f.leaves.push({view:{file:{path:report},editor:{getValue:()=>f.read(report)}}});
    const second=await f.run();
    assert.equal(second.status,'READY');
    assert.equal(second.approved,1);
    assert.match(f.read(report),/已確認紀錄/);
    f.write(mini,f.read(mini).replace('RAW_MATERIAL','OTHER_RAW'));
    assert.equal((await f.run()).status,'REVIEW');
    assert.match(f.read(report),/OTHER_RAW/);
    assert.deepEqual(f.opened,[report,report,report]);
    assert.deepEqual(f.runs().map(x=>x.exit).sort(),[0,2,2]);
    assert.ok(f.runs().every(m=>m.invoked&&m.completed&&m.ended&&m.args.length===2&&m.args[1]===manifest));
    for(const dir of fs.readdirSync(f.abs(logs)))assert.deepEqual(fs.readdirSync(f.abs(logs+'/'+dir)).sort(),['run.json','stderr.log','stdout.log']);
    assert.ok(!fs.existsSync(f.abs('SF-海曼科技院/HM_TEST.md')));
});

test('SCAN template consumes the full execution tag and returns no inserted text on cancel and error',async t=>{
    const f=make(t,true);
    const [,script,suffix]=template.match(/^<%\*([\s\S]*?)%>(\s*)$/);
    const execute=new (Object.getPrototypeOf(async function(){}).constructor)('app','tp','Notice','require',script+'\nreturn '+JSON.stringify(suffix));
    f.tp.system.suggester=async()=>null;
    assert.equal(await execute(f.app,f.tp,f.Notice,require),undefined);
    assert.match(f.notices.join(),/已取消/);
    f.tp.system.suggester=async()=>'/publish';
    assert.equal(await execute(f.app,f.tp,f.Notice,require),undefined);
    assert.match(f.notices.join(),/未選取有效批次/);
    assert.ok(!fs.existsSync(f.abs(logs)));
    f.tp.system.suggester=async()=>manifest;
    assert.equal(await execute(f.app,f.tp,f.Notice,require),undefined);
    assert.deepEqual(f.opened,[report],f.notices.join());
    assert.equal(f.runs()[0].exit,2);
});

test('SCAN template refuses unsaved editors, duplicate clicks, existing locks and obsolete reports',async t=>{
    const f=make(t,true);
    f.leaves.push({view:{file:{path:mini},editor:{getValue:()=>f.read(mini)+'未存'}}});
    await assert.rejects(f.run(),/請先儲存/);
    f.leaves.pop();
    const first=f.run();
    await assert.rejects(f.run(),/已有 SCAN/);
    await first;
    const previous=f.read(report);
    f.write(manifest+'.publishing.lock','foreign');
    await assert.rejects(f.run(),/批次鎖/);
    assert.equal(f.read(manifest+'.publishing.lock'),'foreign');
    fs.unlinkSync(f.abs(manifest+'.publishing.lock'));
    f.write(manifest,'{}');
    await assert.rejects(f.run(),/預檢失敗/);
    assert.equal(f.read(report),previous);
    assert.deepEqual(f.opened,[report]);
    assert.equal(f.runs().filter(x=>x.exit===1&&x.completed&&x.error).length,2);
});

test('SCAN template rejects extra verbs, traversal, tampered fixtures and attempts outside Preview',t=>{
    const f=make(t);
    for(const args of [[manifest,'--write'],['publish'],['archive-publication'],['SF/Archive/BIO Publication.json'],
        ['@自動化BIO Preview/batch/../x/BIO Publication.json'],['@自動化BIO Preview/x\\..\\y/BIO Publication.json']])
        assert.throws(()=>runTemplateScan(f.root,args),/只接受/);
    f.write('V55-TEST-ONLY.json',JSON.stringify({scope:'V55-UAT-R1-demo',fixed:{}}));
    assert.throws(()=>runTemplateScan(f.root,[manifest]),/隔離包/);
    assert.ok(!fs.existsSync(f.abs(report)));
});

test('SCAN template stops if editor changes during work and never opens a stale report',async t=>{
    const f=make(t,true);
    const action=f.run();
    await Promise.resolve();
    f.app.workspace.change(null,{file:{path:mini}});
    await assert.rejects(action,/內容有變動/);
    assert.deepEqual(f.opened,[]);
    assert.equal(f.app.workspace.change,undefined);
});

test('SCAN template validates returned hashes and cannot treat a stale exit 0 as successful',async t=>{
    const f=make(t,true);
    f.write(worker,'process.exitCode=0;');
    await assert.rejects(f.run(),/JSON/);
    f.write(worker,"console.log(JSON.stringify("+JSON.stringify({manifestPath:manifest,report:manifest+'.review.json',materialReport:report,status:'READY'})+"))");
    f.write(manifest+'.review.json','{}');
    f.write(report,'prior');
    await assert.rejects(f.run(),/結果在掃描後已變更/);
    assert.deepEqual(f.opened,[]);
    assert.equal(f.read(report),'prior');
});

test('SCAN template chooses explicit current batch first, supports legacy Preview and a standalone manual scan',t=>{
    const f=make(t);
    const other='MC-自動化BIO/preview/batch/測試/BIO Publication.json';
    f.write(other,'{}');
    f.write(mini,f.read(mini).replace('id: HM_TEST','id: HM_TEST\npreview_manifest: "'+other+'"'));
    assert.equal(choices(f.root,mini)[0].name,other);
    assert.equal(choices(f.root,report)[0].name,manifest);
    assert.ok(choices(f.root,mini).some(row=>row.name.endsWith('/standalone/BIO Publication.json')));
});

test('SCAN template initializes standalone Mini Preview only on explicit selection and retains the review',async t=>{
    const f=make(t,true);
    fs.unlinkSync(f.abs(manifest));
    f.app.workspace.getActiveFile=()=>({path:mini});
    f.tp.system.suggester=async(_,values)=>values.find(n=>n.includes('/standalone/'));
    const selected=await f.run();
    assert.equal(selected.manifestPath,'@自動化BIO Preview/standalone/BIO Publication.json');
    assert.deepEqual(selected.codes,['RAW_ID_REVIEW']);
    assert.match(f.read(selected.materialReport),/RAW_MATERIAL/);
    assert.ok(!fs.existsSync(f.abs(manifest)));
});

test('SCAN template never falls back to ordinary scanning if the sample marker is missing',t=>{
    const f=make(t);
    f.write('fixture-scan.cjs','');
    assert.throws(()=>runTemplateScan(f.root,[manifest]),/隔離包缺少/);
    assert.ok(!fs.existsSync(f.abs(report)));
});

test('SCAN preserves concurrent manual changes to the report, Preview or manifest before replacing anything',t=>{
    const f=make(t);
    const previous='勾選保留';
    f.write(report,previous);
    const original=fs.writeFileSync;
    for(const target of [report,manifest,mini]){
        const initial=f.read(target);
        t.mock.method(fs,'writeFileSync',function(file,...args){
            original(file,...args);
            if(typeof file==='string'&&file.startsWith(f.abs(report)+'.')&&file.endsWith('.tmp'))
                original(f.abs(target),initial+' ');
        });
        try { assert.throws(()=>scanPublication(f.root,manifest),/掃描期間/); }
        finally { t.mock.restoreAll(); }
        assert.equal(f.read(target),initial+' ');
        assert.equal(f.read(report),target===report?previous+' ':previous);
        f.write(target,initial);
    }
    assert.ok(!fs.existsSync(f.abs(manifest+'.publishing.lock')));
});

test('SCAN template N1 N2 holds the publication mutex with owner details and leaves existing locks untouched',t=>{
    const f=make(t);
    const lock=manifest+'.publishing.lock';
    const original=fs.renameSync;
    let observed=false;
    t.mock.method(fs,'renameSync',(a,b)=>{
        if (b===f.abs(report)) {
            const record=JSON.parse(f.read(lock));
            assert.equal(record.pid,process.pid);
            assert.equal(record.operation,'SCAN');
            assert.ok(Number.isFinite(Date.parse(record.started)));
            assert.throws(()=>fs.openSync(f.abs(lock),'wx'),{code:'EEXIST'});
            observed=true;
        }
        return original(a,b);
    });
    assert.equal(scanPublication(f.root,manifest).status,'REVIEW');
    assert.ok(observed);
    assert.ok(!fs.existsSync(f.abs(lock)));
    f.write(lock,'existing');
    assert.throws(()=>scanPublication(f.root,manifest),/發布/);
    assert.equal(f.read(lock),'existing');
});

test('SCAN template N3 ignores only its own metadata refresh, not an unrelated saved edit',async t=>{
    const f=make(t,true);
    f.write(mini,f.read(mini).replace('generated_by: obsf-mini-parser\n',''));
    function reflect() {
        f.app.workspace.change({getValue:()=>f.read(mini)},{file:{path:mini}});
    }
    const first=f.run();
    await Promise.resolve();
    reflect();
    assert.equal((await first).status,'REVIEW');
    assert.match(f.read(mini),/^generated_by: obsf-mini-parser$/m);
    const second=f.run();
    await Promise.resolve();
    reflect();
    await assert.rejects(second,/內容有變動/);
    assert.deepEqual(f.opened,[report]);
});

test('SCAN template N4 missing Node gives an actionable error and a non-invoked log',async t=>{
    const f=make(t);
    const stat=fs.statSync;
    t.mock.method(fs,'statSync',(file,...args)=>file===process.execPath?undefined:stat(file,...args));
    await assert.rejects(f.run(),/找不到 Node\.js/);
    const [failed]=f.runs();
    assert.equal(failed.invoked,false);
    assert.equal(failed.completed,false);
    assert.equal(failed.exit,null);
    assert.ok(failed.ended);
});

test('SCAN template N5 refuses a late save on a Preview just completed by the worker',async t=>{
    const f=make(t,true);
    f.write(mini,f.read(mini).replace('generated_by: obsf-mini-parser\n',''));
    const read=fs.readFileSync;
    let saved=false;
    t.mock.method(fs,'readFileSync',(file,...args)=>{
        const data=read(file,...args);
        // Save after the child has returned its receipt, before the editor opens the result.
        if (!saved && typeof file==='string' && path.basename(file)==='stdout.log' &&
            file.startsWith(f.abs(logs)+path.sep)) {
            const completed=f.read(mini);
            assert.match(completed,/^generated_by: obsf-mini-parser$/m);
            saved=true;
            f.write(mini,completed.replace('RAW_MATERIAL','LATE_EDIT'));
            f.app.workspace.change({getValue:()=>f.read(mini)},{file:{path:mini}});
        }
        return data;
    });
    await assert.rejects(f.run(),/結果在掃描後已變更/);
    assert.equal(saved,true);
    assert.deepEqual(f.opened,[]);
    assert.match(f.read(mini),/LATE_EDIT/);
    const [failed]=f.runs();
    assert.equal(failed.exit,2);
    assert.equal(failed.result,undefined);
    assert.match(failed.error,/重掃/);
    t.mock.restoreAll();
    const rescanned=await f.run();
    assert.equal(rescanned.status,'REVIEW');
    assert.match(f.read(report),/LATE_EDIT/);
    assert.deepEqual(f.opened,[report]);
});
