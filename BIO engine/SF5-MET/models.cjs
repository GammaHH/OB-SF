'use strict';
const pinned='5b2e74dbefc8a3d883c2c2607ae98c7e8d9baf1c8aaea09ce784ba422ca13fac';
const config='f6300aed9b21a53644505b860c9f4a4c5bfdd5bc42842f96671397989159bfe6';
const integer=n=>Number.isSafeInteger(n)&&n>=0;
function nodes(obj,select) {
    if(!obj||typeof obj!=='object') return [];
    return [...(select(obj)?[obj]:[]),...Object.values(obj).flatMap(v=>nodes(v,select))];
}
function only(a){return a.length===1?a[0]:null;}
function method(c,name){return only(c?.methods?.filter(m=>m.name===name)||[])?.controlFlow;}
function literal(node){return node?.kind==='literal'&&integer(node.value)?node.value:null;}
function ritual(task,listener,step){
    const run=method(task,'run');
    const stop=only(nodes(run,n=>n.condition?.operator==='EQUAL_TO' && n.condition.left?.name==='this.stage' &&
        nodes(n.then,x=>x.kind==='call'&&x.name==='finish').length===1));
    const stages=literal(stop?.condition.right);
    const initial=only(nodes(method(listener,'startRitual'),n=>n.name==='runSync'&&n.args?.[0]?.name==='task'));
    const start=literal(initial?.args[1]);
    const repeat=only(nodes(run,n=>n.name==='runSync'&&n.args?.[0]?.name==='this'&&n.args[1]?.name==='stepDelay'));
    if(!repeat||!integer(step)||!step||!stages||start===null||!integer(start+stages*step))return null;
    return {stages,start,step,delay:start+stages*step};
}
function successCharge(c){
    const branch=only(nodes(method(c,'tick'),n=>n.condition?.kind==='call'&&n.condition.name==='craft'));
    const debit=x=>x.kind==='call'&&x.name==='removeCharge';
    const call=only(nodes(branch?.then,debit));
    return !!call && only(nodes(method(c,'tick'),debit))===call && call.args?.[1]?.name==='getEnergyConsumption';
}
function indexCore(db,ast) {
    if(db.config!==config||db.research?.astSHA256!==pinned)throw Error('unknown model source');
    const classes=ast.classes.filter(c=>c.package.includes('slimefun5')||c.package.startsWith('me.mrCookieSlime.'));
    const byName=name=>only(classes.filter(c=>c.name===name));
    for(const m of Object.values(db.machines)){
        if(m.provider!=='Slimefun'||!m.enabled) continue;
        const c=only(classes.filter(c=>c.package+'.'+c.name===m.implementation));
        if(!c) continue;
        const chain=[c];
        while(chain.length<10){
            const parent=byName(chain.at(-1).extends);
            if(!parent||chain.includes(parent))break;
            chain.push(parent);
        }
        m.ancestry=chain.map(v=>v.name);
        if(m.status==='STATIC_PROVEN')continue;
        let delay=null,evidence=null;
        if(c.extends==='AbstractCraftingTable'){
            delay=literal(only(method(c,'getAutoCraftDelayTicks')?.statements||[])?.value);
            evidence=c.name+'.getAutoCraftDelayTicks / craft';
        }else if(c.extends==='AbstractSmeltery'&&nodes(method(c,'craft'),n=>n.name==='craft'&&n.receiver?.name==='super').length){
            delay=0;evidence='AbstractSmeltery.java:90-97 / '+c.name+'.craft';
            m.nonElectricalCondition='fire required';
        }else if(c.extends==='MultiBlockMachine'){
            if(['Juicer','OreCrusher'].includes(c.name)){
                delay=0;evidence=c.name+'.onInteract / outputInv.addItem';
            } else if(['Compressor','PressureChamber'].includes(c.name)){
                const loop=only(method(c,'craft')?.statements||[]);
                if(loop?.syntax==='FOR_LOOP'){
                    delay=3*20;evidence=c.name+'.java:'+loop.source.line+' (source-reviewed 4 stages, delivery on last callback)';
                }
            }
        }else if(c.name==='AncientAltar'){
            const schedule=ritual(byName('AncientAltarTask'),byName('AncientAltarListener'),m.settings['step-delay']);
            if(schedule){m.schedule=schedule;delay=schedule.delay;evidence='AncientAltarListener:257-258 / AncientAltarTask:77-108,165-174';}
        }else if(m.ancestry.includes('AbstractAutoCrafter') && successCharge(byName('AbstractAutoCrafter')) &&
            !chain.slice(0,m.ancestry.indexOf('AbstractAutoCrafter')).some(x=>x.methods.some(y=>['tick','craft','getEnergyConsumption'].includes(y.name))) &&
            integer(m.consumption) && m.capacity>0) {
            Object.assign(m,{model:'SUCCESS_ONLY',domain:'SF_TICK',evidence:'AbstractAutoCrafter.java:107-117,167-194,454',status:'STATIC_PROVEN'});
        }
        if(integer(delay)&&evidence)Object.assign(m,{model:'DIRECT_CORE',domain:'MC_TICK',energy:'NOT_APPLICABLE',delay,evidence,status:'STATIC_PROVEN'});
    }
    db.registrationRules=ast.machineRecipeCalls.filter(r=>r.owner==='PostSetup'&&
        r.expression.name==='registerMachineRecipe'&&typeof r.expression.args[0]?.value==='string'&&
        literal(r.expression.args[1])!==null).map(r=>({family:r.expression.args[0].value,seconds:literal(r.expression.args[1]),source:r.source}));
}
function execution(m) {
    if(!m?.enabled||m.config!==config||m.status!=='STATIC_PROVEN'||!m.evidence||!m.ancestry)return null;
    if(m.model==='DIRECT_CORE'&&integer(m.delay)&&m.energy==='NOT_APPLICABLE')
        return {delayMCTicks:m.delay,energy:m.energy,evidence:m.evidence};
    if(m.model==='SUCCESS_ONLY'&&integer(m.consumption)&&m.capacity>0)
        return {batchJ:m.consumption,debits:1,successfulInvocation:true,cycleTicks:1,domain:'SF_TICK',evidence:m.evidence};
    return null;
}
module.exports={indexCore,execution,successCharge,ritual};
