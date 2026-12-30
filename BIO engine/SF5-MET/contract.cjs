'use strict';
const {createHash} = require('node:crypto');
const {isDeepStrictEqual} = require('node:util');
const digest = value => createHash('sha256').update(value).digest('hex');
const commit = '3d284a62778991708f69274e4830c464e4aa8589';
const snapshot = 'f6300aed9b21a53644505b860c9f4a4c5bfdd5bc42842f96671397989159bfe6';
const integer = n => Number.isSafeInteger(n) && n >= 0;
const text = s => typeof s === 'string' && s.trim().length > 0;
const furnace = /^ELECTRIC_FURNACE(?:_[23])?$/;
const interactions={
    ENHANCED_CRAFTING_TABLE:['EnhancedCraftingTable',0,'EnhancedCraftingTable.java:39-99 / AbstractCraftingTable.java:210-243'],
    MAGIC_WORKBENCH:['MagicWorkbench',60,'MagicWorkbench.java:83-86,128-145'],
    GRIND_STONE:['GrindStone',0,'GrindStone.java:121-145']
};
const inherited=new Set(['AutoDrier','CarbonPress','ElectricFurnace','ElectricIngotFactory',
    'ElectricIngotPulverizer','ElectricOreGrinder','ElectricPress','ElectricSmeltery',
    'ElectrifiedCrucible','FoodComposter','FoodFabricator','Freezer','HeatedPressureChamber','Refinery']);
function registry(bytes) {
    const source = JSON.parse(bytes), config = digest(bytes);
    const machines = {}, processing = [];
    source.items.forEach((item,index) => {
        const c = item.runtimeConfiguration || {};
        const interaction=config===snapshot && item.enabled && item.addon==='Slimefun' && interactions[item.id];
        if (!item.processingRecipes && !Object.keys(c).length && !interaction &&
            !['DynaTech','InfinityExpansion','Supreme','Networks','ExoticGarden'].includes(item.addon) &&
            !(item.addon==='Slimefun' && /\.(multiblocks|altar)\./.test(item.className))) return;
        const id = 'slimefun:' + item.id;
        if (machines[id]) throw Error('duplicate machine '+id);
        const known = config === snapshot && source.sf5Commit === commit &&
            item.addon === 'Slimefun' && item.enabled && c.getCapacity>0 &&
            integer(c.getEnergyConsumption) && item.className.startsWith('io.github.thebusybiscuit.slimefun5.implementation.items.electric.machines.') &&
            inherited.has(item.className.split('.').at(-1));
        machines[id] = {
            id, provider:item.addon, implementation:item.className, enabled:item.enabled,
            version:item.addon === 'Slimefun' ? source.sf5Commit : null,
            config, pointer:'/items/'+index, effective:c, settings:item.settings,
            capacity:c.getCapacity ?? null, consumption:c.getEnergyConsumption ?? null,
            production:c.getEnergyProduction ?? null, speed:c.getSpeed ?? item.speed ?? null,
            domain:known ? 'SF_TICK' : 'UNKNOWN', intervalMC:null,
            model:known ? 'AContainer@'+commit : 'UNKNOWN',
            status:known ? 'STATIC_PROVEN' : 'UNKNOWN', probe:'NOT RUN'
        };
        if (interaction && item.className.endsWith('.'+interaction[0])) {
            Object.assign(machines[id],{model:'INTERACTION',domain:'MC_TICK',status:'STATIC_PROVEN',
                delay:interaction[1],evidence:interaction[2],energy:'NOT_APPLICABLE'});
        }
        const stack = s => s && ({id:s.slimefunId ? 'slimefun:'+s.slimefunId : s.material,
            qty:s.amount,plain:s.plain,identity:s.bytes ? digest(s.bytes) : null});
        item.processingRecipes?.forEach((r,j)=>processing.push({
            machineId:id, pointer:'/items/'+index+'/processingRecipes/'+j,
            ticks:r.ticks, inputs:r.inputs.map(stack), outputs:r.outputs.map(stack)
        }));
    });
    return {schema:'SF5-MET/1',config,machines,processing};
}
function container(n, cost, intervalMC=null) {
    if (!integer(n) || !integer(cost) || (intervalMC!==null && !(integer(intervalMC)&&intervalMC>0)))
        throw Error('invalid container parameters');
    const result = {progressTicks:n,debits:n+1,cycleTicks:n+2,batchJ:(n+1)*cost};
    if (intervalMC!==null) result.cycleMCTicks = (n+2)*intervalMC;
    if (!Object.values(result).every(integer)) throw Error('overflow');
    return result;
}
function measure(value, evidence, disposition='UNKNOWN') {
    if (integer(value) && text(evidence)) return {state:value===0?'PROVEN_ZERO':'VALUE',value,evidence};
    if (value==null && text(evidence) && ['UNSUPPORTED','NOT_APPLICABLE'].includes(disposition))
        return {state:disposition,evidence};
    return {state:'UNKNOWN'};
}
function processRecord(p,provider,pointer) {
    const {timing,mechanism,machine,recipeId,outputs,conditions,source}=p;
    const evidence=source?.file && source.line ? provider+pointer : null;
    const family=timing?.trigger==='PLAYER_CLICK'?'PLAYER_TRIGGER':
        timing?.searchTicks!=null?'SEARCH_AND_PROCESS':
        timing?.perTickInput!=null?'ACCUMULATION':
        timing?.ticks!=null?'PERIODIC':'UNSUPPORTED';
    return {provider,pointer,machineId:machine,recipeId:recipeId??null,mechanism,family,
        raw:timing,outputs,conditions,source,domain:'UNKNOWN',status:'UNKNOWN',gate:'HOLD',
        parameters:Object.fromEntries(Object.entries(p).filter(([k])=>/energy|charge|power|fuel/i.test(k))),
        inputs:p.inputs,stages:p.stages,speed:timing?.speed,trigger:timing?.trigger,evidence:p.evidence,
        energy:{perTick:measure(p.energyPerTick,evidence),perUse:measure(p.energyPerUse,evidence),
            produced:measure(p.energyProduced,evidence),required:measure(p.requiredCharge,evidence),
            remaining:measure(p.chargeAfterCraft,evidence)},limits:p.limits,matching:p.matching};
}
function processMatch(itemId,r,provider,processes=[]) {
    if(r.chance || r.byproducts?.length) return null;
    const same=(a,b)=>a?.length>0 && a.length===b?.length && a.every((s,i)=>
        s==null?b[i]==null:s.kind==='item' && s.id===b[i]?.id && s.qty===b[i]?.qty);
    const hits=processes.filter(p=>p.provider===provider && (p.machineId===r.machineId ||
        (!r.machineId&&((provider==='networks'&&r.sourceType==='TYPE'&&p.mechanism==='PLAYER_CRAFT')||
        (provider==='dynatech'&&r.sourceType==='OVENING'&&p.mechanism==='MULTIBLOCK_PROCESS')))) &&
        p.outputs?.some(o=>o.id===itemId&&o.qty===r.output) &&
        ((p.outputs[0].id===itemId && p.outputs[0].probability==null &&
            p.outputs.slice(1).every(o=>o.byProduct===true))||p.mechanism==='BLOCK_TRANSFORM') &&
        p.evidence?.includes('SOURCE_VERIFIED') &&
        (p.slots ? same(r.slots,p.slots) : same(r.ingredients,p.inputs)));
    return hits.length===1?hits[0]:null;
}
const enhancedAuto='slimefun:ENHANCED_AUTO_CRAFTER';
let reviewedAutocraft;
function reviewedRoute(recipeId) {
    if (!reviewedAutocraft) {
        const records=require('./autocraft/approved.json');
        if (digest(JSON.stringify(records))!=='59562fc4dd318062c721de9cb0f4d51684a3e14b4375efc855a0c91f008ba214')
            throw Error('MET autocraft manifest drift');
        reviewedAutocraft=new Map(Object.entries(records).map(([id,pair])=>[id,Object.freeze(pair)]));
    }
    return reviewedAutocraft.get(recipeId);
}
function matchesAutocraftInputs(recipe) {
    const inputs=values=>Array.isArray(values) ? values.map(i=>[i?.kind,i?.id,i?.qty]) : null;
    const signature=[recipe.sourceType,recipe.recipeKind,inputs(recipe.ingredients),inputs(recipe.slots)];
    return reviewedRoute(recipe.recipeId)?.[1]===digest(JSON.stringify(signature));
}
function normalize(itemId, recipe, machines, db, provider='slimefun5') {
    const {recipeId,output,source,machineEvidence:e={}} = recipe;
    const process=processMatch(itemId,recipe,provider,db?.processes);
    const scoop=provider==='dynatech'&&recipe.sourceType==='SCOOPING'&&recipe.sourceTypeKey==='dynatech:scooping'&&
        recipe.source?.commit===require('./addon-pins.json').dynatech.commit&&itemId==='slimefun:DYNATECH_BEE'&&
        !recipe.machineId&&recipe.output===1&&recipe.evidence?.includes('SOURCE_VERIFIED');
    const machineId=recipe.machineId??process?.machineId??(scoop?'slimefun:DYNATECH_SCOOP':null);
    const m = machines[machineId], reasons=[];
    const raw = integer(e?.seconds) ? {value:e.seconds,unit:'registerRecipeSeconds'} : null;
    const link=provider==='slimefun5' && db?.links?.find(x=>x.recipeId===recipeId && x.machineId===machineId);
    const bindings=[...new Set([itemId,machineId].filter(Boolean))].map(target=>{
        const ids=db?.research?.byItem?.[target]||[];
        const state=ids.length?'BOUND':/^minecraft:[a-z0-9_./-]+$/.test(target)?'NOT_APPLICABLE':'UNKNOWN';
        return {target,ids,state,identity:ids.map(id=>digest(JSON.stringify(db.research.groups[id])))};
    });
    if(db&&bindings.some(b=>b.ids.some(id=>db.research.groups[id].storageAlias)))reasons.push('researchStorageAlias');
    const outputs = [{id:itemId,qty:output,chance:recipe.chance},...(recipe.byproducts||[])];
    if (!text(recipeId)) reasons.push('recipeId');
    if (machineId===enhancedAuto && !matchesAutocraftInputs(recipe)) reasons.push('autocraftInputs');
    if (!machineId) reasons.push('applicability');
    if (!m?.enabled || !m.version || m.version==='UNKNOWN' || !m.config) reasons.push('machine/config');
    const modeled=scoop&&m?.enabled&&m.implementation.endsWith('.Scoop')&&m.version===source.commit?
        {trigger:'PLAYER_CLICK',delayMCTicks:0,batchJ:8,debits:1,condition:'permitted interaction on bee, charge >= 8',
            evidence:'Scoop.java:28-49 / Rechargeable.removeItemCharge / ChargeUtils.java'}:require('./models.cjs').execution(m)||require('./addon-models.cjs').processModel(process,m);
    const direct=!!modeled || m?.model==='INTERACTION' && m.config===snapshot && m.version===commit && m.evidence &&
        interactions[machineId?.split(':')[1]]?.[1]===m.delay && integer(m.delay) && m.energy==='NOT_APPLICABLE';
    if (!raw && !direct && !process?.raw) reasons.push('rawTime');
    if (!outputs.every(o=>text(o.id)&&integer(o.qty)&&o.qty>0)) reasons.push('batch');
    if (!direct && (!m || m.model!=='AContainer@'+commit || m.status!=='STATIC_PROVEN' ||
        m.config!==snapshot || (!furnace.test(machineId?.split(':')[1]) && !link) ||
        source?.commit!==commit || !source?.file || !integer(source?.line) ||
        !integer(m.speed) || !m.speed || !integer(m.consumption))) reasons.push('executionModel');
    if ((!direct || modeled?.successfulInvocation) && (!integer(m?.intervalMC) || !m.intervalMC || !text(m.intervalEvidence))) reasons.push('ticker');
    const guards=e?.guards||[];
    const selected=guards.length>0 && source?.commit===commit && (!!link||direct) && guards.every(g=>
        (g.selected===true && g.condition?.name==='isAtLeast' &&
            ['MinecraftVersion.MINECRAFT_1_17','MinecraftVersion.MINECRAFT_1_19'].includes(g.condition.args?.[0]?.name)) ||
        (['Tag.LEAVES','Tag.SAPLINGS'].includes(g.tag)&&g.minecraftVersion==='26.1.2'&&/^[0-9a-f]{64}$/.test(g.sha256)));
    if (recipe.chance || recipe.conditions?.length || (guards.length&&!selected)) reasons.push('conditional');
    if (selected) reasons.push('registrationGuard');
    if (process||scoop) reasons.push('addonExecution');
    if (db && !direct && !process && (!link || (raw && link.ticks!==Math.floor(raw.value*2/m?.speed)))) reasons.push('registration');
    if (link?.scope==='ORDERED_ID_QTY_ONLY') reasons.push('stackIdentity');
    if (link?.scope==='EQUIVALENT_TIMING') reasons.push('ambiguousRegistration');
    if (link?.scope==='AGGREGATED_INPUT') reasons.push('slotIdentity');
    if (!db || bindings.some(b=>b.state!=='NOT_APPLICABLE' && (b.ids.length!==1 || b.ids.some(id=>{
        const g=db.research.groups[id],v=g.effective;
        return g.id!==id || !g.items?.includes(b.target) || !integer(v?.value) || !text(v?.unit) ||
            !text(v?.evidence) || v.unit!==g.registered?.unit;
    }))))
        reasons.push('research');
    const ticks=link?.ticks ?? (raw ? Math.floor(raw.value*2/m?.speed) : null);
    const metrics = reasons.includes('conditional') ? null : modeled || (direct ? {delayMCTicks:m.delay,energy:m.energy,evidence:m.evidence} :
        !reasons.includes('executionModel') && integer(ticks) ?
        container(ticks,m.consumption,reasons.includes('ticker')?null:m.intervalMC) : null);
    if(metrics&&['slimefun:MAGIC_WORKBENCH','slimefun:ARMOR_FORGE'].includes(machineId)&&metrics.delayMCTicks===60){
        metrics.overflowDelayMCTicks=0;
        metrics.condition='manual output space available; otherwise immediate ejection';
    }
    return JSON.parse(JSON.stringify({recipeId,machineId,config:m?.config,raw,outputs,
        ...(db?{provider,bindings,productionXP:require("./production.cjs").xp(process,m),machineHash:m?digest(JSON.stringify(m)):null,registration:link||null,process}:{}),
        conditions:recipe.conditions || e?.guards,source,model:m?.model,domain:metrics?.domain||m?.domain,
        metrics,status:metrics?'STATIC_PROVEN':'UNKNOWN',gate:reasons.length?'HOLD':'READY',reasons}));
}
const sf5Defaults = Object.freeze({basis:'CONFIG_DERIVED',commit,intervalMC:10,tps:20,
    source:'core/src/main/resources/config.yml#URID.custom-ticker-delay'});

function standardContainer(row, db) {
    const {machineId,metrics:p,registration:link,source,raw} = row;
    const m = db?.machines?.[machineId];
    if (row.provider!=='slimefun5' || db?.config!==snapshot || row.config!==snapshot ||
        source?.repository!=='Slimefun5/Slimefun5' || source.commit!==commit || !text(source.file) || !integer(source.line) ||
        row.status!=='STATIC_PROVEN' || row.domain!=='SF_TICK' || row.model!=='AContainer@'+commit ||
        !m?.enabled || m.id!==machineId || m.provider!=='Slimefun' || m.version!==commit || m.config!==snapshot ||
        m.settingsOrigin==='ISOLATED_FIRST_START' || row.process || row.reasons?.includes('conditional') ||
        m.status!=='STATIC_PROVEN' || m.domain!==row.domain || m.model!==row.model || m.intervalMC!=null ||
        !integer(m.speed) || !m.speed || m.effective?.getSpeed!==m.speed ||
        !integer(m.consumption) || !m.consumption || m.effective?.getEnergyConsumption!==m.consumption ||
        row.machineHash!==digest(JSON.stringify(m)) || !text(row.recipeId) || link?.recipeId!==row.recipeId ||
        link.machineId!==machineId || !integer(link.ticks) || link.ticks!==p?.progressTicks ||
        !db.links?.some(entry=>entry.recipeId===row.recipeId && isDeepStrictEqual(entry,link)) ||
        (raw && (raw.unit!=='registerRecipeSeconds' || !integer(raw.value) || Math.floor(raw.value*2/m.speed)!==link.ticks)) ||
        !integer(m.consumption*sf5Defaults.tps) || !integer((link.ticks+2)*sf5Defaults.intervalMC) || !integer((link.ticks+1)*m.consumption) ||
        !isDeepStrictEqual(p,container(link.ticks,m.consumption))) return;
    return {tick:{qty:p.debits*sf5Defaults.intervalMC},energy:{qty:-m.consumption*sf5Defaults.tps/sf5Defaults.intervalMC}};
}

function fullLoadAutocraft(row,db) {
    const m=db?.machines?.[enhancedAuto];
    if (!m || db.config!==snapshot || row.config!==snapshot || row.source?.commit!==commit ||
        m.id!==enhancedAuto || m.intervalMC!==null || m.model!=='SUCCESS_ONLY' ||
        row.machineHash!==digest(JSON.stringify(m)) || row.gate!=='HOLD' ||
        reviewedRoute(row.recipeId)?.[0]!==digest(JSON.stringify(row))) return;
    const {cycleTicks,batchJ}=row.metrics;
    const interval=cycleTicks*sf5Defaults.intervalMC;
    return {tick:{qty:interval},energy:{qty:-batchJ*sf5Defaults.tps/interval}};
}

function bioMetrics(rows,db) {
    const unknown = {state:'UNKNOWN'};
    const common = values => values.length && values.every(v=>isDeepStrictEqual(v,values[0])) ? values[0] : unknown;
    const values = rows.map(row=>{
        if (row.machineId===enhancedAuto) return fullLoadAutocraft(row,db) ?? {tick:unknown,energy:unknown};
        const derived = standardContainer(row,db);
        if (derived) return derived;
        const p = row.metrics;
        return {tick:p?.evidence && integer(p.delayMCTicks) &&
            p.overflowDelayMCTicks == null && !p.condition ? {qty:p.delayMCTicks} : unknown,
            energy:p?.energy === 'NOT_APPLICABLE' && p.evidence ? {state:'NOT_APPLICABLE'} : unknown};
    });
    return {tick:common(values.map(v=>v.tick)),energy:common(values.map(v=>v.energy))};
}
function bioCapacity(machine) {
    if (!machine) return undefined;
    const capacity = machine.effective?.getCapacity;
    if (machine.provider === 'Slimefun' && machine.config === snapshot && machine.version === commit &&
        machine.enabled && machine.status === 'STATIC_PROVEN' && integer(capacity) && capacity === machine.capacity) return {qty:capacity};
    return machine.capacity != null || machine.firstStartConfiguration?.getCapacity != null ||
        machine.effective?.getCapacity != null ? {state:'UNKNOWN'} : undefined;
}
function checkBioMetrics(parsed, db, itemId) {
    const visible = metric => metric?.qty ? metric : undefined;
    const expectedCapacity = visible(bioCapacity(db?.machines?.[itemId]));
    if (!isDeepStrictEqual(parsed.capacity, expectedCapacity)) throw Error('MET capacity drift');
    for (const route of parsed.recipes) {
        if (!route.machineMetrics) continue;
        const expected = bioMetrics(route.machineMetrics,db);
        if (!isDeepStrictEqual(route.tick, visible(expected.tick)) || !isDeepStrictEqual(route.energy, visible(expected.energy)))
            throw Error('MET tick/energy drift');
    }
}
function metricLabel(value,unit) {
    return value.state === 'NOT_APPLICABLE' ? '不適用' : value.state ?? (value.qty + ' ' + unit);
}
function bioSummary(row,machine,db) {
    const {tick,energy}=bioMetrics([row],db), capacity=bioCapacity(machine);
    return ['耗時 '+metricLabel(tick,'MC tick'),'能量 '+metricLabel(energy,'J/s'),
        ...(capacity ? ['儲能 '+metricLabel(capacity,'J')] : []),
        ...(energy.qty!=null ? [row.machineId===enhancedAuto ?
            'SF5 官方預設，滿載連續生產，每批成功扣 16 J' : 'SF5 官方預設，含輸出扣電'] : [])].join(' ｜ ');
}


function describe(row, db) {
    const p=row.metrics;
    const registration=db?.links?.find(link=>link.recipeId===row.recipeId && link.machineId===row.machineId);
    const cost=db?.machines?.[row.machineId]?.consumption;
    if(row.process) return [row.gate,row.process.family,JSON.stringify(row.process.raw),JSON.stringify(p),
        JSON.stringify(row.process.parameters),...row.reasons].join(' ｜ ');
    return [row.gate,row.status,...(registration?['登錄 '+registration.ticks+' ticks']:[]),
        ...(integer(cost)?['設備設定 '+cost+' J（扣電時點另核）']:[]),
        p?.trigger==='PLAYER_CLICK'&&integer(p.batchJ)?p.batchJ+' J / 玩家操作 '+p.delayMCTicks+' MC ticks' :
        p?.energy==='NOT_APPLICABLE' ? p.delayMCTicks+' MC ticks / 電力不適用'+(p.overflowDelayMCTicks===0?'，滿槽直接彈出':'') :
        p?.successfulInvocation ? '單次呼叫成功扣 '+p.batchJ+' J / '+(integer(p.cycleTicks)?'理想間隔 '+p.cycleTicks+' '+p.domain:'週期 UNKNOWN') :
        p ? p.progressTicks+' SF ticks / '+p.batchJ+' J / 週期 '+p.cycleTicks+' SF ticks'
        : (row.raw ? row.raw.value+' '+row.raw.unit : '時間未知')+' / 耗能未知',...row.reasons].join(' ｜ ');
}
function delta(row,db,prior){
    const previous=prior.normalized.find(x=>x.provider===row.provider&&x.row.recipeId===row.recipeId)?.row;
    function view(r,d){
        if(!r)return null;
        return {machine:d.machines[r.machineId],raw:r.raw,metrics:r.metrics,process:r.process,
            research:r.bindings.map(b=>[b.target,b.state,b.ids.map(id=>{
                const {registered,effective,observed}=d.research.groups[id];
                return {id,registered,effective,observed};
            })])};
    }
    const before=view(previous,prior),after=view(row,db);
    return JSON.stringify({before,after,changed:Object.keys(after).filter(k=>!isDeepStrictEqual(before?.[k],after[k]))});
}
function marker(rows) {
    return '<!-- obsf:met '+encodeURIComponent(JSON.stringify(rows)).replaceAll('-','%2D')+' -->';
}
function semantic(body){
    return body.replaceAll('\r\n','\n').replace(/^---\n([\s\S]*?)\n---\n/,(_,fields)=>{
        const keys=new Set();
        const kept=fields.split('\n').filter(line=>{
            const match=/^(updated|created|last-modified):[ \t]*([a-zA-Z0-9 .:+_-]+)$/.exec(line);
            if(!match)return true;
            if(keys.has(match[1]))throw Error('MET duplicate metadata');
            keys.add(match[1]);
            return false;
        });
        return '---\n'+kept.join('\n')+'\n---\n';
    });
}
function receipt(body,refs){return digest(JSON.stringify([semantic(body),refs]));}
const approved = new WeakMap();
function scan(preview,item,machines,decision,reader,baseline,db,provider='slimefun5') {
    const expected=item.recipes.map(r=>normalize(item.id,r,machines,db,provider));

    if (typeof baseline!=='string' || semantic(preview.body)!==semantic(baseline)) throw Error('MET drift');
    if (preview.metEvidence && digest(JSON.stringify(preview.metEvidence)) !== preview.publication?.metEvidenceSHA256)
        throw Error('MET evidence drift');
    const parsed=reader.parseBIO(preview.body,preview);
    if (preview.metEvidence || parsed.capacity || parsed.recipes.some(r=>r.tick || r.energy)) checkBioMetrics(parsed,db,item.id);
    const rows=parsed.recipes.flatMap(r=>r.machineMetrics||[]);
    const ordered=rs=>[...rs].sort((a,b)=>a.recipeId.localeCompare(b.recipeId));
    const routes=parsed.recipes.filter(r=>r.machineMetrics);
    if (!expected.length || parsed.diagnostics.length || !text(decision) ||
        preview.publication?.itemId!==item.id || expected.some(r=>r.config!==preview.publication?.config) ||
        !expected.some(r=>r.recipeId===decision) || preview.publication?.decision!==decision ||
        !isDeepStrictEqual(ordered(rows),ordered(expected)) || routes.some(r=>
            !isDeepStrictEqual(r.sourceRecipeIds||[r.sourceRecipeId],r.machineMetrics.map(v=>v.recipeId)) ||
            r.machineMetrics.some(v=>v.machineId!==r.sourceMachineId) ||
            r.machineMetrics.some(v=>v.recipeId===decision) && !r.preferred) ||
        expected.some(r=>r.gate!=='READY')) throw Error('MET HOLD');
    const ticket=Object.freeze({});
    const references={machines:{},groups:{}};
    if(db) for(const r of rows) {
        references.machines[r.machineId]=machines[r.machineId];
        for(const binding of r.bindings) for(const id of binding.ids) references.groups[id]=db.research.groups[id];
    }
    const rowHash=digest(JSON.stringify(rows));
    approved.set(ticket,structuredClone({body:preview.body,...(preview.metEvidence ? {metEvidence:preview.metEvidence,metBindings:preview.metBindings} : {}),sourceRecipeRefs:preview.sourceRecipeRefs,references,rowHash,receipt:receipt(preview.body,preview.sourceRecipeRefs)}));
    return ticket;
}
function publishCandidate(ticket) {
    if (!approved.has(ticket)) throw Error('scan required');
    return approved.get(ticket).body;
}
function candidateBIO(ticket) {
    if (!approved.has(ticket)) throw Error('scan required');
    return structuredClone(approved.get(ticket));
}
function readBIO(bio,reader) {
    if(receipt(bio.body,bio.sourceRecipeRefs)!==bio.receipt)throw Error('MET BIO drift');
    const parsed=reader.parseBIO(bio.body,bio);
    const rows=parsed.recipes.flatMap(r=>r.machineMetrics||[]);
    if(parsed.diagnostics.length||!rows.length||digest(JSON.stringify(rows))!==bio.rowHash) throw Error('MET missing');
    for(const row of rows) {
        const machine=bio.references.machines[row.machineId];
        if(!machine || digest(JSON.stringify(machine))!==row.machineHash) throw Error('MET machine drift');
        for(const binding of row.bindings) binding.ids.forEach((id,i)=>{
            const g=bio.references.groups[id];
            if(!g || digest(JSON.stringify(g))!==binding.identity[i]) throw Error('MET research drift');
        });
    }
    return {rows,...bio.references};
}
function publishIsolated(ticket){
    const fs=require('node:fs'),path=require('node:path');
    const {body,...meta}=candidateBIO(ticket);
    const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'obsf-met-'));
    fs.writeFileSync(path.join(dir,'candidate.md'),body,{flag:'wx'});
    fs.writeFileSync(path.join(dir,'references.json'),JSON.stringify(meta),{flag:'wx'});
    return dir;
}
module.exports={sf5Defaults,bioMetrics,bioCapacity,checkBioMetrics,bioSummary,delta,publishIsolated,registry,container,normalize,describe,marker,scan,publishCandidate,candidateBIO,readBIO,digest,measure,processRecord};
