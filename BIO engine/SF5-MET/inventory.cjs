'use strict';
const fs=require('node:fs'), path=require('node:path');
const {registry,normalize,digest,container}=require('./contract.cjs');
const [dest,runtime,...files]=process.argv.slice(2);
fs.mkdirSync(dest);
function save(name,data) {
    fs.writeFileSync(path.join(dest,name),data,{flag:'wx'});
}
const bytesRuntime=fs.readFileSync(runtime),db=registry(bytesRuntime),snapshot=JSON.parse(bytesRuntime);
const {verifyProcessingRows}=require('../scripts/lib/sf5-registry-runtime.cjs');
const normalized=[],links=[],addons={};

function matchRegistration(item,r) {
    if(!['machine-default','machine-inherited'].includes(r.recipeKind)||r.chance||r.byproducts?.length||
       !r.ingredients.length || !r.ingredients.every(i=>i.kind==='item')) return;
    const matches=(processingByMachine[r.machineId]||[]).filter(p=>p.inputs.length===r.ingredients.length &&
        p.inputs.every((s,i)=>s?.id===r.ingredients[i].id && s.qty===r.ingredients[i].qty));
    if(!matches.length) {
        if(r.recipeKind!=='machine-inherited'||!db.machines[r.machineId]?.implementation.endsWith('.ElectricSmeltery'))return;
        const tally=rows=>{
            const map=new Map();
            for(const s of rows) {
                if(!s?.id||!Number.isSafeInteger(s.qty)||s.qty<=0)return null;
                map.set(s.id,(map.get(s.id)||0)+s.qty);
            }
            return JSON.stringify([...map].sort());
        };
        const inputs=tally(r.ingredients);
        const alike=processingByMachine[r.machineId].filter(p=>inputs&&tally(p.inputs)===inputs&&p.inputs.every(s=>s.plain)&&
            p.outputs.length===1&&p.outputs[0]?.id===item.id&&p.outputs[0].qty===r.output);
        const rule=db.registrationRules.find(r=>r.family==='ELECTRIC_SMELTERY');
        if(alike.length===1&&rule&&Math.floor(rule.seconds*2/db.machines[r.machineId].speed)===alike[0].ticks)
            links.push({recipeId:r.recipeId,machineId:r.machineId,pointer:alike[0].pointer,ticks:alike[0].ticks,
                scope:'AGGREGATED_INPUT',rule,slots:alike[0].inputs});
        return;
    }
    if(matches.length>1){
        if(matches.some(p=>p.outputs.length!==1||p.outputs[0]?.id!==item.id||p.outputs[0].qty!==r.output||
            p.ticks!==matches[0].ticks || ![...p.inputs,...p.outputs].every(s=>s?.plain)))return;
        links.push({recipeId:r.recipeId,machineId:r.machineId,pointers:matches.map(p=>p.pointer),
            ticks:matches[0].ticks,scope:'EQUIVALENT_TIMING'});
        return;
    }
    const p=matches[0],out=p.outputs[0];
    if(p.outputs.length!==1||out?.id!==item.id||out.qty!==r.output||
        ![...p.inputs,out].every(s=>s.plain||s.id.startsWith('slimefun:'))) return;
    if(r.machineEvidence?.seconds!=null && Math.floor(r.machineEvidence.seconds*2/db.machines[r.machineId].speed)!==p.ticks) return;
    links.push({recipeId:r.recipeId,machineId:r.machineId,pointer:p.pointer,ticks:p.ticks,
        scope:'ORDERED_ID_QTY_ONLY',stackHashes:[...p.inputs,out].map(s=>s.identity)});
}
const rows=[],sources={},defaults={},manual=[],processes=[];
function add(provider,layer,ref,id,machine,family,raw,energy,why) {
    rows.push([provider,layer,ref,id,machine,family,raw,energy,why?'HOLD':'READY',why]);
}
if(!files.length || JSON.parse(fs.readFileSync(files[0])).provider_id!=='slimefun5') throw Error('Core must be first');
for(const file of files) {
    const doc=JSON.parse(fs.readFileSync(file));
    if(doc.addon) addons[doc.addon]=require('./addon-models.cjs').bindAddon(doc);
}
require('./addon-snapshot.cjs').bind(db,path.resolve(path.dirname(runtime),'../bundle'),Object.keys(addons),addons);
const processingByMachine=Object.groupBy(db.processing,p=>p.machineId);
for(const m of Object.values(db.machines)){
    if(!m.version){m.version='UNKNOWN';m.gate='HOLD';}
    require('./supreme.cjs').lineage(m);
    require('./families.cjs').lineage(m);
}
for (const file of files) {
    const bytes=fs.readFileSync(file), doc=JSON.parse(bytes), provider=doc.addon||doc.provider_id;
    if (!provider || sources[provider]) throw Error('source identity');
    if (provider==='slimefun5') {
        db.research=require('./research.cjs').research(fs.readFileSync(path.join(path.dirname(file),'Java AST.json')),doc,snapshot);
        require('./models.cjs').indexCore(db,JSON.parse(fs.readFileSync(path.join(path.dirname(file),'Java AST.json'))));
        require('./production.cjs').augment(db.research,addons,db.machines);
        require('./research.cjs').indexStorage(db.research);
        save('research.json',JSON.stringify(db.research,null,2)+'\n');
    }

    sources[provider]={sha256:digest(bytes),version:doc.inputs?.sources?.[0]?.commit||doc.source?.commit,
        fingerprint:doc.registryFingerprint};
    function receiver(id,origin,ref) {
        if (!id || !origin?.receiverSettings?.length) return;
        const settings=origin.receiverSettings;
        const key=provider+'/'+id+'/'+digest(JSON.stringify(settings));
        defaults[key]??={id,settings,owner:origin.setterOwner,refs:[]};
        defaults[key].refs.push(ref);
    }
    doc.diagnostics?.forEach((d,i)=>receiver(d.itemId,d,'/diagnostics/'+i));
    doc.processes?.forEach((p,j)=>processes.push({...require('./contract.cjs').processRecord(p,provider,'/processes/'+j),
        slots:p.slots,sourceRecord:p}));
    for(const p of processes)if(p.provider===provider){
        p.executionModel=require('./addon-models.cjs').processModel(p,db.machines[p.machineId]);
        p.timeModel=require('./r4-models.cjs').timing(p,p.executionModel);
        p.productionXP=require('./production.cjs').xp(p,db.machines[p.machineId]);
    }
    doc.items.forEach((item,i)=>item.recipes?.forEach((r,j)=>{
        const ref='/items/'+i+'/recipes/'+j;
        const seed=normalize(item.id,r,db.machines);
        if (provider==='slimefun5' && seed.raw && r.source?.commit===snapshot.sf5Commit &&
            !r.chance && !r.byproducts?.length && r.ingredients.every(i=>i.kind==='item')) {
            const [match]=verifyProcessingRows([{machines:[{id:r.machineId,source:r.machineEvidence.machine}],
                inputs:r.ingredients,outputs:seed.outputs,seconds:seed.raw.value,source:r.source}],snapshot);
            if(match.classification==='Runtime Verified') {
                links.push({recipeId:r.recipeId,machineId:r.machineId,pointer:match.pointer,ticks:match.ticks,scope:'REGISTRATION_ONLY'});
            }
        }
        if(provider==='slimefun5' && r.source?.commit===snapshot.sf5Commit && links.at(-1)?.recipeId!==r.recipeId)
            matchRegistration(item,r);
        const row=normalize(item.id,r,db.machines,{...db,links,processes},provider);
        const acquisition=provider==='slimefun5'?null:require('./addon-models.cjs').eligibleWorld(item,r);
        normalized.push({provider,ref,itemId:item.id,row,acquisition,registration:r.recipeKind,sourceType:r.sourceType});
        receiver(item.id,r.provenance,ref+'/provenance');
        receiver(r.machineId,r.machineEvidence,ref+'/machineEvidence');
        add(provider,'recipe',ref,r.recipeId,row.machineId,r.recipeKind,row.raw??row.process?.raw??row.metrics?.delayMCTicks??row.registration?.ticks,
            row.metrics?.batchJ??row.process?.parameters,
            row.reasons.join('|'));
    }));
    doc.processes?.forEach((p,j)=>{
        const energy=Object.fromEntries(Object.entries(p).filter(([k,v])=>v!=null && /energy|charge|power|fuel/i.test(k)));
        add(provider,'process','/processes/'+j,p.recipeId,p.machine,p.mechanism,p.timing,
            Object.keys(energy).length?energy:null,'adapter|ticker|applicability'+(p.recipeId?'':'|recipeId'));
    });
}

for(const entry of normalized){
    const candidates=require('./supreme.cjs').alternatives(entry,processes);
    if(candidates.length)entry.alternatives=candidates;
    entry.routes=require('./r4-models.cjs').routes(entry,{processes,machines:db.machines});
}
for(const p of db.processing) {
    const machine=db.machines[p.machineId];
    if(machine.status==='STATIC_PROVEN' && db.research && machine.implementation.endsWith('.ElectricFurnace')) {
        if (p.ticks!==Math.floor(4*2/machine.speed)) throw Error('furnace timing drift');
        p.raw={value:4,unit:'registerRecipeSeconds',source:'ElectricFurnace.java:37 (lambda)',ast:db.research.astSHA256};
    }
    if(machine.status==='STATIC_PROVEN') p.static=container(p.ticks,machine.consumption);
    add(machine.provider,'registry',p.pointer,null,p.machineId,machine.model,{ticks:p.ticks},
        p.static?.batchJ,'recipeId|ticker'+(p.raw?'':'|originalParameter')+(p.static?'':'|executionModel'));
}
for(const dir of fs.readdirSync('.').filter(x=>/^SF(?:-|5-原版)/.test(x)&&fs.statSync(x).isDirectory())) {
    for(const name of fs.readdirSync(dir,{recursive:true}).filter(x=>x.endsWith('.md'))) {
        const file=path.join(dir,name);
        fs.readFileSync(file,'utf8').split(/\r?\n/).forEach((line,i)=>{
            if (/^level:|耗電|耗能|電力|能耗|加工時間|處理時間|J\s*\/\s*[t秒]|每秒|每刻|儲電/i.test(line))
                manual.push([file.replaceAll('\\','/'),i+1,line.trim()]);
        });
    }
}
const csv=table=>table.map(r=>r.map(v=>'"'+String(v==null?'UNKNOWN':typeof v==='object'?JSON.stringify(v):v).replaceAll('"','""')+'"').join(',')).join('\n')+'\n';
save('manual.csv',csv([['path','line','unverified'],...manual]));
const production=require('./production.cjs');
db.actionXP=production.actionXP(db.research.commit);
db.delegations=production.delegated(addons,db.machines);
db.derivedRoutes=production.derive(addons,db.machines,db.research.commit);
const rates=require('./coverage.cjs').coverage(rows,normalized,processes,new Map(db.processing.map(p=>[p.pointer,p])),db.machines);
save('rates.json',JSON.stringify(rates,null,2)+'\n');
const {breakdown,axes}=require('./coverage.cjs');
const matrix=breakdown(rows);
save('classes.json',JSON.stringify(matrix,null,2));
save('queue.json',JSON.stringify(matrix.map(({provider,machineId,layer,implementation,registration,sample,missing,action,records})=>
    ({provider,machineId,layer,implementation,registration,sample,missing,action,records,probe:'NOT RUN'})),null,2));
save('coverage.csv',csv([['provider','layer','pointer','recipeId','machineId','family','raw','energyEvidence','gate','missing',...axes,'basis','registration','implementation','parents'],...rows]));
const payload=JSON.stringify({...db,defaults,sources,processes,normalized,links,addons});
const canonical=JSON.parse(payload);
const layers=require('./layers.cjs');
const audit=files.slice(1).map(file=>layers.reconcile(JSON.parse(fs.readFileSync(file)),canonical));
const matrixByLayer=layers.matrix(canonical);
save('registry.json',payload);
save('layers.json',JSON.stringify(matrixByLayer.records));
save('layers-summary.json',JSON.stringify({audit,summary:matrixByLayer.summary},null,2)+'\n');
const groups=Object.groupBy(rows,r=>r.slice(0,2).join('/'));
const stats={config:db.config,sources,machines:Object.keys(db.machines).length,manual:manual.length,
    defaults:Object.keys(defaults).length,registrationMatches:links.length,
    groups:Object.fromEntries(Object.entries(groups).map(([k,v])=>[k,{records:v.length,
        machines:new Set(v.map(r=>r[4]).filter(Boolean)).size,raw:v.filter(r=>r[6]!=null).length,
        energy:v.filter(r=>r[7]!=null).length,hold:v.filter(r=>r[8]==='HOLD').length}]))};
save('summary.json',JSON.stringify(stats,null,2)+'\n');
console.log(stats.groups);
