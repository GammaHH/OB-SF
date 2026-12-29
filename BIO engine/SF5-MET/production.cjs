'use strict';
const facts=require('./addon-research.json');
const {cost}=require('./research.cjs');
const {container}=require('./contract.cjs');
const pins=require('./addon-pins.json');
function augment(r,addons,machines){
    r.providers={};
    for(const [provider,a] of Object.entries(addons)){
        const evidence=facts.providers[provider];
        if(!evidence||evidence.commit!==a.pin.commit)throw Error('research version');
        r.providers[provider]={...evidence,unbound:'UNKNOWN',registered:[]};
    }
    for(const g of facts.groups){
        const provider=g.id.split(':')[0],meta=r.providers[provider];
        if(!meta)continue;
        if(r.groups[g.id]||!Number.isSafeInteger(g.numericId)||!g.members.length)throw Error('research identity');
        meta.registered.push(g.id);
        const source={provider,commit:meta.commit,reference:g.source};
        const group=r.groups[g.id]={id:g.id,numericId:g.numericId,source,registered:cost(g.value,'XP_LEVEL',source),
            condition:provider==='infinityexpansion'?{key:facts.settings.key,fileValue:facts.settings.value,
                configSHA256:facts.settings.sha256,registration:'CONDITIONAL'}:null,
            effective:null,observed:null,status:'STATIC_PROVEN',items:[]};
        for(const {item,symbol,line} of g.members){
            if(!machines[item]||machines[item].version!==meta.commit||r.byItem[item]||!symbol)
                throw Error('research overlap or unbound member '+item);
            r.history[item]=[{id:g.id,method:'ADD_ITEMS',symbol,line}];
            r.byItem[item]=[g.id];
            group.items.push(item);
        }
    }
}
function simulation(p){
    if(p?.machineId!=='slimefun:MOB_SIMULATION_CHAMBER'||!['dynatech','infinityexpansion'].includes(p.provider)||
        p.mechanism!=='RANDOM_GENERATION'||p.inputs?.length!==1||p.inputs[0].consumed!==false||
        !p.evidence?.includes('SOURCE_VERIFIED')||!p.evidence.includes('JAR_SOURCE_PARITY_VERIFIED'))return null;
    const tier=facts.cards[p.inputs[0].id.replace(/^slimefun:/,'')],data=facts.tiers[tier];
    const {interval,multiplier}=facts.settings;
    if(!data||!Number.isSafeInteger(interval)||interval<=0||p.raw?.ticks!==interval||
        data.energy+150!==p.parameters.energyPerTick||!Number.isFinite(multiplier)||multiplier<0)return null;
    const xp=Math.trunc(data.xp*multiplier);
    if(!p.conditions?.includes('每次產出累積 '+xp+' XP'))throw Error('XP candidate mismatch');
    return {tier,xp,interval,multiplier,baseXP:data.xp,energy:data.energy+150,
        evidence:'MobSimulationChamber.java:140-180 / MobDataTier.java / MobData.java / DynaTechItemsSetup.java',
        version:pins.infinityexpansion.commit,configSHA256:facts.settings.sha256};
}
function xp(p,m){
    const direct=require('./r4-models.cjs').directXP(p,m);
    if(direct)return direct;
    const s=simulation(p);
    return s?{input:{state:'NOT_APPLICABLE',evidence:s.evidence},output:{...s,state:'STATIC',unit:'XP_POINTS',value:s.xp,
        basis:'stored per output callback before item delivery',observed:null}}:
        {input:{state:'UNKNOWN'},output:{state:'UNKNOWN'}};
}
function delegated(addons,machines){
    return Object.entries(addons).flatMap(([provider,a])=>a.delegated.map((d,i)=>{
        const m=machines[d.machine],s=d.settings;
        const conflict=!m||[['setCapacity','capacity'],['setEnergyConsumption','consumption'],['setProcessingSpeed','speed']]
            .some(([key,value])=>key in s&&s[key]!==m[value]);
        const item={provider,pointer:'/delegated/'+i,...d,version:a.pin.commit,gate:'HOLD',
            equipment:m?.implementation,conflict,metrics:null,xp:xp()};
        const visualOnly=provider==='infinityexpansion'&&['AutoEnchanter','AutoDisenchanter'].includes(d.coreClass)&&
            d.overrides.length===1&&d.overrides[0]==='getProgressBar';
        if(conflict||!m.enabled||(d.overrides.length&&!visualOnly))return item;
        if(['AutoEnchanter','AutoDisenchanter'].includes(d.coreClass)&&m.speed>0&&m.consumption>0&&
            provider==='infinityexpansion'&&m.implementation.includes('SlimefunExtension$')){
            const enchant=d.coreClass==='AutoEnchanter';
            item.formula={parameter:'enchantmentCount',multiplier:enchant?75:90,speed:m.speed,
                progress:'2 * floor(multiplier * enchantmentCount / speed)',debitOffset:1,cycleOffset:2,
                perDebitJ:m.consumption,domain:'SF_TICK',evidence:(enchant?'AutoEnchanter.java:144':'AutoDisenchanter.java:115')+
                    ' / AbstractEnchantmentMachine / AContainer / MachineRecipe'};
        }
        if(d.coreClass==='ChargingBench'&&m.implementation.endsWith('.ChargingBench')&&m.consumption>0)
            item.transfer={requestedJ:m.consumption/2,successDebitJ:m.consumption,domain:'callback',
                condition:'accepted transfer only, item-dependent completion',evidence:'ChargingBench.java:39-71'};
        if(provider==='networks'&&['NetworkAutoCrafter','NetworkEncoder'].includes(d.coreClass))
            item.network={unit:'NETWORK_POWER',onSuccess:d.coreClass==='NetworkEncoder'?s.networkPowerPerEncode:s.networkPowerPerCraft,
                evidence:d.coreClass==='NetworkEncoder'?'NetworkEncoder.java:112-184':'NetworkAutoCrafter.java:122-154'};
        if(d.coreClass==='Capacitor')item.metrics={energy:'NOT_APPLICABLE',time:'NOT_APPLICABLE',
            evidence:'Capacitor is storage only, no production cycle'};
        if(d.coreClass==='GEOMiner'&&m.speed>0&&m.consumption>0){
            const n=Math.ceil(14/m.speed);
            item.metrics={progressTicks:n,cycleTicks:n+2,debits:n,batchJ:n*m.consumption,domain:'SF_TICK',
                evidence:'GEOMiner.java:285-331 / GEOMiningOperation.java',condition:'scanned chunk, resource supply and output space'};
        }
        if(d.coreClass==='SlimefunAutoCrafter'&&m.consumption>0&&m.implementation.endsWith('.KitchenAutoCrafter')&&provider==='dynatech')
            item.metrics={batchJ:m.consumption,cycleTicks:1,successfulInvocation:true,evidence:'KitchenAutoCrafter.java:13 / AbstractAutoCrafter.java:167-194'};
        return item;
    })).map(d=>({...d,execution:require('./execution.cjs').delegation(d,machines[d.machine])}));
}
function routeModel(route,v,addons,machines,commit){
    const m=machines[v.id];
    if(!route.evidence.includes('SOURCE_VERIFIED')||!Number.isSafeInteger(route.baseSeconds)||!m?.enabled||
       !(m.speed>0)||m.speed!==v.speed||m.consumption!==v.energyPerTick||
       v.ticks!==Math.floor(route.baseSeconds*2/v.speed))return null;
    const core=m.status==='STATIC_PROVEN'&&m.model==='AContainer@'+commit;
    const addon=addons[v.provider];
    const delegates=addon?.delegated.filter(d=>d.machine===v.id);
    const d=delegates?.length===1?delegates[0]:null;
    const inherited=d?.coreClass==='ElectricSmeltery'&&m.version===addon.pin.commit&&
        m.implementation==='io.github.thebusybiscuit.slimefun5.implementation.items.electric.machines.ElectricSmeltery'&&
        !d.overrides.length&&d.settings.setProcessingSpeed===m.speed&&d.settings.setCapacity===m.capacity&&
        d.settings.setEnergyConsumption===m.consumption&&m.capacity>=m.consumption;
    return core||inherited?container(v.ticks,v.energyPerTick):null;
}
function derive(addons,machines,commit){
    return Object.entries(addons).flatMap(([provider,a])=>a.derived.map((route,i)=>({
        provider,pointer:'/coreDerived/routes/'+i,routeId:route.routeId,gate:'HOLD',variants:route.machines.map(v=>{
            return {machineId:v.id,metrics:routeModel(route,v,addons,machines,commit),xp:xp()};
        })
    })));
}
function actionXP(commit){
    return [
        {source:'KnowledgeFlask.java:39-52',commit,action:'FILL_KNOWLEDGE_FLASK',input:{unit:'XP_LEVEL',value:1},
            condition:'eligible player uses empty flask',output:{state:'UNKNOWN'}},
        {source:'ExpCollector.java:132-174',commit,action:'XP_COLLECTOR',machineId:'slimefun:XP_COLLECTOR',
            input:{unit:'XP_POINTS',parameter:'orb.getExperience()',source:'EXPERIENCE_ORB'},
            storage:{unit:'XP_POINTS',withdrawPerFlask:10,loopBound:'storedBefore',balance:'storedBefore + orbPoints - withdrawn'},
            condition:'valid nearby orb and sufficient charge; each flask requires free output space',
            itemOutput:'slimefun:FILLED_FLASK_OF_KNOWLEDGE',output:{state:'NOT_APPLICABLE',evidence:'item delivery only'}},
        {source:'ButcherAndroidListener.java:47-67',commit,action:'BUTCHER_ANDROID_KILL',
            output:{unit:'XP_POINTS',min:1,max:6,delivery:'ORB'},input:{state:'UNKNOWN'}},
        {source:'VeinMinerRune.java:236-250',commit:pins.infinityexpansion.commit,action:'VEIN_MINER_ORE',
            output:{unit:'XP_POINTS',multiplier:2,parameter:'found.size()',delivery:'ORB'},input:{state:'UNKNOWN'}}
    ].map(a=>({...a,status:'STATIC_PROVEN',gate:'HOLD',observed:null}));
}
module.exports={actionXP,routeModel,augment,simulation,xp,delegated,derive};
