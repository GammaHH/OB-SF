'use strict';
const fs=require('node:fs'),path=require('node:path');
const {digest}=require('./contract.cjs');
const {extract}=require('./probe.cjs');
const {batches,controls}=require('./observations.cjs');
const commit='3d284a62778991708f69274e4830c464e4aa8589';
const jar='ba24c1eb2a5b148c4387457fa4dcfc710e48b0a9281cf5868715a3fa8807c4fc';
const text=x=>typeof x==='string'&&x.trim().length>0;
const natural=n=>Number.isSafeInteger(n)&&n>=0;
function readBundle(dir,artifacts){
    const manifest=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json')));
    if(manifest.bundle!=='SF5 Runtime Probe V1'||manifest.sf5Commit!==commit||manifest.jarSha256!==jar||
       manifest.captureTrigger!=='console-command'||manifest.files.length!==2||
       !artifacts.some(a=>a.file==='ObsfSf5Registry.jar'&&a.sha256===manifest.exporterSha256&&/^[a-f0-9]{64}$/.test(a.sha256)))
        throw Error('capture origin');
    function read(name){
        const bytes=fs.readFileSync(path.join(dir,name));
        const match=manifest.files.filter(f=>f.path===name&&f.bytes===bytes.length&&f.sha256===digest(bytes));
        if(match.length!==1)throw Error('capture digest');
        return JSON.parse(bytes);
    }
    const registry=read('registry.json'),trace=read('instrumentation.json');
    if(registry.sf5Commit!==commit||registry.jarSha256!==jar)throw Error('registry origin');
    return {registry,trace,window:manifest.metWindow,files:manifest.files};
}
function analyze({trace,registry,window,files}){
    const {scenario,afterMC,throughMC}=window;
    const {met}=registry;
    if(!['BASELINE','NO_POWER','RESTORE','NO_INPUT','OUTPUT_BLOCKED','UNBLOCK','SHARED_UNLOCK'].includes(scenario)||
       !natural(afterMC)||!natural(throughMC)||throughMC<=afterMC||throughMC-afterMC>=6000||
       !natural(met.intervalMC)||!met.intervalMC||trace.truncated!==false||trace.failures!==0||!text(trace.sessionId))
        throw Error('invalid sample');
    const result={scenario,window,files,session:trace.sessionId,intervalMC:met.intervalMC,gate:'HOLD',scopes:[]};
    if(scenario==='SHARED_UNLOCK'){
        if(!Array.isArray(met.groups)||!met.groups.length||typeof met.researching!=='boolean')throw Error('research missing');
        const groups=new Set(),targets=new Set();
        for(const g of met.groups){
            if(!/^[a-z0-9_.-]+:[a-z0-9_./-]+$/.test(g.id)||groups.has(g.id)||g.unit!=='XP_LEVEL'||
               !natural(g.value)||typeof g.enabled!=='boolean'||!Array.isArray(g.items))throw Error('research identity');
            groups.add(g.id);
            for(const id of g.items){
                if(!text(id)||targets.has(id))throw Error('research collision');
                targets.add(id);
            }
        }
        const byId=new Map(met.groups.map(g=>[g.id,g])),members=new Map();
        if(!Array.isArray(registry.items)||!registry.items.length)throw Error('missing items');
        for(const i of registry.items){
            if(i.enabled!==true)continue;
            const target='slimefun:'+i.id,b=i.metResearch;
            if(!text(i.id)||members.has(target)||!b)throw Error('item identity');
            if(b.state==='NONE'){
                if(targets.has(target)||Object.keys(b).length!==1)throw Error('false exemption');
            }else{
                const g=byId.get(b.id);
                if(b.state!=='BOUND'||!g||!g.items.includes(target)||!Number.isSafeInteger(g.numericId)||
                    b.numericId!==g.numericId||b.enabled!==g.enabled||b.value!==g.value||b.unit!==g.unit)
                    throw Error('item research mismatch');
            }
            members.set(target,b);
        }
        if(!members.size)throw Error('no enabled items');
        const aliases=Object.values(Object.groupBy(met.groups,g=>g.numericId)).filter(a=>a.length>1)
            .map(a=>a.map(g=>g.id));
        return {...result,effective:met,members:Object.fromEntries(members),aliases,observed:null};
    }
    const events=[];
    for(const e of trace.events){
        if(!['execution-before','execution-after'].includes(e.kind)||!/^ELECTRIC_FURNACE(?:_[23])?$/.test(e.machineId))continue;
        if(!natural(e.mcTick))throw Error('clock missing');
        if(e.mcTick<=afterMC||e.mcTick>throughMC)continue;
        if(!text(e.location)||!text(e.deviceScopeId)||!e.operation?.available||
           (e.sessionId!=null&&e.sessionId!==trace.sessionId))throw Error('capture scope');
        events.push({...e,sessionId:trace.sessionId});
    }
    for(const [key,rows] of Object.entries(extract(events).scopes)){
        const [,machineId]=JSON.parse(key);
        const models=registry.items.filter(i=>i.id===machineId&&i.enabled&&i.addon==='Slimefun');
        if(models.length!==1)throw Error('machine identity');
        const configuration=models[0].runtimeConfiguration;
        const measurements=batches(rows,{intervalMC:met.intervalMC,isolated:false});
        const gaps=measurements.intervals;
        const continuous=gaps.length>0&&gaps.every(n=>n===met.intervalMC)&&
            rows[0].mcTick-afterMC<=met.intervalMC&&throughMC-rows.at(-1).mcTick<met.intervalMC;
        const control=controls({[scenario]:rows})[scenario];
        result.scopes.push({key,configuration,observedIntervalMC:continuous?gaps[0]:null,measurements,
            control:control===undefined?null:continuous?control:'REVIEW',rows});
    }
    return result;
}
if(require.main===module){
    const [build,output,...dirs]=process.argv.slice(2);
    if(!dirs.length)throw Error('supply at least one capture');
    const tools=JSON.parse(fs.readFileSync(path.join(build,'artifacts.json')));
    const results=dirs.map(dir=>analyze(readBundle(dir,tools)));
    const keys=new Set(results.map(r=>JSON.stringify([r.session,r.window.afterMC,r.window.throughMC])));
    if(keys.size!==results.length)throw Error('repeated capture');
    fs.writeFileSync(output,JSON.stringify(results,null,2),{flag:'wx'});
    console.log(results.map(r=>[r.scenario,r.scopes.length,r.gate]));
}
module.exports={readBundle,analyze};
