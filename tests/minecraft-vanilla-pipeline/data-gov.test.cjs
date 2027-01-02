const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'../..');
const {approvedSource,snapshot,manifest}=require('../../BIO engine/scripts/lib/approved-source.cjs');
const {readDraft,saveDraft}=require('../../BIO engine/normalized_review_form.js');
const ui='BIO-相關介面/', draft=ui+'BIO Recipe Draft.md',entry=ui+'BIO Recipe Review.md';
const decisions=ui+'BIO Review Decisions.json',state='開發資料/review/bio-normalized-review.json';
function fixture(t,files=[]) {
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'obsf-gov-'));
    t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
    const at=f=>path.join(dir,f);
    const read=f=>fs.readFileSync(at(f),'utf8');
    const put=(f,x)=>{fs.mkdirSync(path.dirname(at(f)),{recursive:true});fs.writeFileSync(at(f),x);};
    for(const f of [snapshot,manifest,'BIO engine/p5-identity.json',...files])
        fs.cpSync(path.join(root,f),at(f),{recursive:true});
    function cli(ok,...args){
        const r=spawnSync(process.execPath,[at('BIO engine/scripts/ob-cli.cjs'),'review',...args],{cwd:dir,encoding:'utf8',windowsHide:true});
        assert.equal(r.status,typeof ok==='number'?ok:ok?0:1,r.stdout+r.stderr);
        return r.stdout+r.stderr;
    }
    return {dir,at,read,put,cli};
}
test('P5 pins raw bytes, parent, review semantics, provider and recipe identity',t=>{
    const {dir,at,read,put}=fixture(t);
    const s=approvedSource(dir);
    assert.equal(s.items.length,474);
    assert.equal(s.items.flatMap(i=>i.recipes).length,1213);
    for(const id of ['unknown','p6'])assert.throws(()=>approvedSource(dir,id));
    const identity='BIO engine/p5-identity.json',original=read(identity);
    put(identity,original.replace(/\r?\n/g,'\r\n'));
    assert.equal(approvedSource(dir).fingerprint,s.fingerprint);
    put(identity,original+' ');
    assert.throws(()=>approvedSource(dir));
    put(identity,original);
    const bytes=read(snapshot),doc=JSON.parse(read(manifest));
    for(const field of ['parent','reviewFingerprint','sourceCommit','path','status','sha256']){
        const bad=structuredClone(doc);
        bad.providers.slimefun5[field]='ARMOR_FORGE-1237';
        put(manifest,JSON.stringify(bad));
        assert.throws(()=>approvedSource(dir));
    }
    put(manifest,JSON.stringify(doc));
    put(snapshot,bytes+'\r\n');
    assert.throws(()=>approvedSource(dir),/位元組/);
    fs.unlinkSync(at(snapshot));
    assert.throws(()=>approvedSource(dir),/ENOENT/);
});
test('Isolated review preserves the entry, backs up legacy state, saves and advances without parser runs',t=>{
    const {dir,at,read,put,cli}=fixture(t,['BIO engine/scripts','BIO engine/BIO 相關模組','BIO engine/normalized_review_form.js',
        entry,decisions,'Recipe Mapping Draft.md',ui+'BIO Collection Mapping Draft.md']);
    const fixed=read(entry),registry=read(decisions);
    const old=JSON.stringify({normalized:'1048.json',fingerprint:'old',current:'minecraft:red_sandstone'});
    put(state,old);put(draft,'manual');
    fs.mkdirSync(at('@BIO-相關介面'));
    assert.match(cli(false,'scan','--backup-current'),/@BIO-相關介面 尚未對帳/);
    fs.rmdirSync(at('@BIO-相關介面'));
    for(const bad of ['--normalized=1048.json','--normalized=ARMOR_FORGE-1237.json','--provider=p6'])
        assert.match(cli(false,'scan',bad),/核定/);
    assert.match(cli(false,'scan'),/backup-current/);
    assert.equal(read(state),old);
    assert.equal(read(draft),'manual');
    assert.match(cli(true,'scan','--provider=slimefun5','--backup-current'),/"recipes":1213,"ready":0/);
    const folder='開發資料/review/normalized-start-backups/';
    const backup=folder+fs.readdirSync(at(folder))[0]+'/';
    assert.equal(read(backup+path.basename(draft)),'manual');
    assert.equal(read(backup+path.basename(state)),old);
    assert.equal(read(decisions),registry);
    const before=read(draft),opened=readDraft(before);
    assert.equal(JSON.parse(read(state)).normalized,snapshot);
    put(draft,saveDraft(before,opened,{name:'紫水晶方塊',folder:'MC-物品資料庫',route:opened.recipes[0].id,obtainment:''},[{folder:'MC-物品資料庫'}]));
    assert.match(cli(true,'recalculate'),/READY/);
    const saved=read(draft);
    put(draft,saved+'new manual note');
    assert.match(cli(false,'next'),/backup-current/);
    put(draft,saved);
    assert.match(cli(true,'next'),/amethyst_shard/);
    assert.equal(read(entry),fixed);
    const history='開發資料/review/normalized-decision-history/';
    const records=fs.readdirSync(at(history));
    assert.equal(records.length,1);
    const change=JSON.parse(read(history+records[0]));
    assert.equal(change.target,'minecraft:amethyst_block');
    const updated=JSON.parse(read(decisions)).normalizedTargets;
    assert.deepEqual(change.next,updated[change.target]);
    for(const [id,d] of Object.entries(JSON.parse(registry).normalizedTargets))
        assert.deepEqual(id===change.target ? change.previous : updated[id],d);
    const flags=['--target=minecraft:amethyst_block','--backup-current'];
    assert.match(cli(false,'reopen','--decision-fingerprint=old',...flags),/歷史決策/);
    const fp='--decision-fingerprint='+JSON.parse(read(state)).fingerprint;
    const bio=fs.readFileSync(path.join(root,'MC-物品資料庫/紫水晶方塊.md'),'utf8');
    put('MC-物品資料庫/a.md',bio);
    put('MC-物品資料庫/b.md',bio);
    assert.match(cli(false,'reopen',fp,...flags),/BIO CONFLICT/);
    fs.unlinkSync(at('MC-物品資料庫/a.md'));
    fs.unlinkSync(at('MC-物品資料庫/b.md'));
    const reviewFiles=()=>['BIO-相關介面','開發資料'].flatMap(folder=>
        fs.readdirSync(at(folder),{recursive:true}).sort().map(name=>{
            const file=path.join(folder,name),stat=fs.statSync(at(file));
            return [file,stat.mtimeMs,stat.isFile()?read(file):null];
        }));
    const beforeDryRun=reviewFiles();
    assert.match(cli(true,'reopen',fp,...flags,'--dry-run'),/DRY-RUN/);
    assert.deepEqual(reviewFiles(),beforeDryRun);
    assert.match(cli(true,'reopen',fp,...flags),/REOPENED/);
    assert.equal(JSON.parse(read(decisions)).normalizedTargets[change.target].reviewed,false);
    const reopened=read(draft),form=readDraft(reopened);
    const alternate=form.recipes.find(recipe=>recipe.id!==change.next.recipeId);
    assert.ok(alternate);
    put(draft,saveDraft(reopened,form,{name:'紫水晶方塊',folder:'MC-物品資料庫',route:alternate.id,obtainment:''},[{folder:'MC-物品資料庫'}]));
    assert.match(cli(true,'recalculate'),/READY/);
    const committed=read(decisions),result=JSON.parse(committed).normalizedTargets;
    assert.equal(result[change.target].reviewed,true);
    assert.equal(result[change.target].recipeId,alternate.id);
    const changes=fs.readdirSync(at(history)).map(file=>JSON.parse(read(history+file)));
    assert.equal(changes.length,3);
    const reopen=changes.find(row=>row.action==='reopen');
    assert.deepEqual(reopen.previous,change.next);
    const recalculated=changes.find(row=>row.action==='recalculate' && row.next.recipeId===alternate.id);
    assert.deepEqual(recalculated.previous,reopen.next);
    assert.deepEqual(recalculated.next,result[change.target]);
    for(const id of Object.keys(updated)) if(id!==change.target) assert.deepEqual(result[id],updated[id]);
    const fresh=read(draft);
    put(draft,saved);
    assert.match(cli(3,'recalculate'),/決策已變更/);
    assert.equal(read(decisions),committed);
    put(draft,fresh);
    const preview=spawnSync(process.execPath,[at('BIO engine/scripts/ob-cli.cjs'),'preview','--normalized=1048.json','--write'],{cwd:dir,encoding:'utf8'});
    assert.equal(preview.status,1);
    assert.match(preview.stderr,/非核定/);
    const current=read(draft);
    fs.unlinkSync(at(snapshot));
    assert.match(cli(false,'scan'),/ENOENT/);
    assert.equal(read(draft),current);
});
test('Dataview excludes restore copies and reports duplicate live pages',async()=>{
    const {candidateContext}=require('../../BIO engine/normalized_review_form.js');
    const adapter={getBasePath:()=>root,read:async f=>fs.readFileSync(path.join(root,f),'utf8')};
    const pages=['MC-物品資料庫/紅砂岩.md','開發資料/MC圖片還原點/old/MC-物品資料庫/紅砂岩.md']
        .map(path=>({file:{path},minecraft_id:'minecraft:red_sandstone'}));
    const ctx=await candidateContext({vault:{adapter}},{pages:()=>({array:()=>pages})},undefined,{getItem:()=>null});
    assert.equal(ctx.presence('minecraft:red_sandstone'),'PRESENT');
    pages.push({...pages[0],file:{path:'MC-物品資料庫/重複.md'}});
    assert.equal(ctx.presence('minecraft:red_sandstone'),'CONFLICT');
});
