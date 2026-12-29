'use strict';
const pins=require('./addon-pins.json');
const {createHash}=require('node:crypto');
const hash=obj=>createHash('sha256').update(JSON.stringify(obj)).digest('hex');
function bindAddon(doc){
    const pin=pins[doc.addon];
    if(!pin||pin.sha256!==hash(doc)||pin.commit!==doc.inputs.jar.commit||
        !['config','snapshot','parity'].every(k=>doc.inputs.binding[k]?.bound===true))throw Error('unbound addon '+doc.addon);
    return {pin,config:doc.inputs.configReads,source:doc.inputs.sources,holds:doc.holds,delegated:doc.delegated,
        constructions:doc.constructions,derived:doc.coreDerived.routes};
}
const synchronous={
    Kitchen:'Kitchen.java:52-94',
    StorageForge:'StorageForge.java:20-35 / CraftingBlock.java:42-56',
    MultiBlockCoreFabricator:'MultiBlockCoreFabricator.java:51-103',
    MultiBlockGearFabricator:'MultiBlockGearFabricator.java:54-102',
    MultiBlockMagicalFabricator:'MultiBlockMagicalFabricator.java:51-103',
    NetworkQuantumWorkbench:'NetworkQuantumWorkbench.java:101-159'
};
const resets={MobDataInfuser:'MobDataInfuser.java:34-56',InfinityWorkbench:'InfinityWorkbench.java:80-104'};
const pos=n=>Number.isSafeInteger(n)&&n>0;
function processModel(p,m){
    const special=require('./r4-models.cjs').special(p);
    if(special)return special;
    if(!m?.enabled||!p?.evidence?.includes('SOURCE_VERIFIED')||p.machineId!==m.id)return null;
    const family=require('./families.cjs').execution(p,m);
    if(family)return family;
    const sim=require('./production.cjs').simulation(p);
    if(sim&&m.version===sim.version&&m.implementation.endsWith('.MobSimulationChamber')&&m.capacity>=sim.energy)
        return {progressTicks:sim.interval,cycleTicks:sim.interval,batchJ:sim.energy*sim.interval,debits:sim.interval,
            basis:'STEADY_STATE',domain:'InfinityExpansion global SF tick counter',evidence:sim.evidence,
            condition:'persistent same card, continuous power, output attempt only; initial phase and recovery unknown'};
    if(p.provider==='infinityexpansion'&&m.version===pins.infinityexpansion.commit&&m.implementation.endsWith('.VoidHarvester')&&
        p.mechanism==='GENERATION'&&pos(p.raw?.ticks)&&pos(p.parameters.energyPerTick)){
        const n=p.raw.ticks,c=p.parameters.energyPerTick;
        return {progressTicks:n,cycleTicks:n,debits:n,batchJ:n*c,coldStart:{debits:n+1,batchJ:(n+1)*c},
            domain:'machine callback',basis:'STEADY_STATE',condition:'uninterrupted power, output fits',
            evidence:'VoidHarvester.java:47-80 / AbstractMachineBlock.java:31-39'};
    }
    const custom=require('./supreme.cjs').execution(p,m);
    if(custom)return custom;
    const name=m.implementation.split('.').at(-1);
    if(p.raw?.trigger==='PLAYER_CLICK'){
        if(Object.hasOwn(synchronous,name)&&!Object.values(p.parameters).some(n=>n!=null))
            return {delayMCTicks:0,energy:'NOT_APPLICABLE',evidence:synchronous[name],trigger:'PLAYER_CLICK'};
        if(Object.hasOwn(resets,name)&&(p.parameters.chargeAfterCraft===0||
            (name==='InfinityWorkbench'&&m.id==='slimefun:INFINITY_FORGE'&&!Object.hasOwn(p.parameters,'chargeAfterCraft')&&
             m.version===pins.infinityexpansion.commit))&&pos(m.capacity)&&
            m.capacity===p.parameters.requiredCharge)
            return {delayMCTicks:0,trigger:'PLAYER_CLICK',debits:1,batchJ:m.capacity,
                evidence:resets[name]+' / CraftingBlock.java:42-56',condition:'full buffer, no concurrent supply'};
    }
    if(['ElectricCoreFabricator','ElectricGearFabricator','ElectricMagicalFabricator','ElectricCrafter',
        'MagicAltar','Foundry','ForgeIngot','ForgeMagical'].includes(name)&&m.version===pins.supreme.commit&&
        p.provider==='supreme'&&p.raw?.searchTicks===1&&pos(p.raw.baseTicks)&&pos(m.speed)&&
        m.speed===p.raw.speed&&pos(m.consumption)&&m.consumption===p.parameters.energyPerTick){
        const n=Math.ceil(p.raw.baseTicks/m.speed);
        if(p.raw.ticks!==n+1||!pos((n+1)*m.consumption))return null;
        return {progressTicks:n,searchTicks:1,debits:n+1,cycleTicks:n+2,batchJ:(n+1)*m.consumption,
            domain:'Supreme machine callback',condition:'first search succeeds, first debit consumes all input, no stalls',
            evidence:'GenericMachine.java:272-282,344-446'};
    }
    if(name==='CokeOvenController'&&m.version===pins.dynatech.commit&&p.raw?.ticks===160)
        return {progressTicks:160,cycleTicks:161,domain:'DynaTech callback',energy:'NOT_APPLICABLE',
            evidence:'CokeOvenController.java:99,158-213',condition:'continuous input and free output'};
    if(name==='SingularityConstructor'&&p.mechanism==='ACCUMULATION'&&p.inputs?.length===1 &&
       pos(p.inputs[0].qty)&&pos(p.raw?.perTickInput)&&pos(p.parameters.energyPerTick)){
        const n=Math.ceil(p.inputs[0].qty/p.raw.perTickInput);
        if(n!==p.raw.ticks||!pos(n*p.parameters.energyPerTick))return null;
        return {progressTicks:n,debits:n,cycleTicks:n,batchJ:n*p.parameters.energyPerTick,domain:'machine callback',
            condition:'uninterrupted full input and free output',evidence:'SingularityConstructor.java:119-192 / AbstractMachineBlock.java:31-39'};
    }
    if(name==='Orechid'&&p.mechanism==='BLOCK_TRANSFORM'&&pos(p.raw?.everyDynaTechTicks)&&
       pos(m.consumption)&&m.consumption===p.parameters.energyPerTick)
        return {batchJ:m.consumption,debits:1,attemptInterval:p.raw.everyDynaTechTicks,domain:'DynaTech',
            condition:'per transformed neighbour, not per desired random output',evidence:'Orechid.java:60-94'};
    return null;
}
function eligibleWorld(item,r){
    if(!r.machineId&&r.recipeKind==='external'&&r.source?.commit===pins.dynatech.commit&&
       r.sourceTypeKey==='slimefun:mob_drop'&&r.sourceType==='MOB_DROP'&&r.evidence?.includes('REGISTRATION_VERIFIED')&&
       ['slimefun:DYNATECH_GHOSTLY_ESSENCE','slimefun:DYNATECH_VEX_GEM'].includes(item.id))
        return 'MOB_DROP DynaTechItemsSetup.java:114-123 / VexGem.java:15-35';
    return !r.machineId && r.recipeKind==='external' && ['WORLD_DROP','WORLD_HARVEST','MULTIBLOCK_STRUCTURE']
        .find(k=>item.acquisition?.length===1&&item.acquisition[0]===k)||null;
}
module.exports={bindAddon,processModel,eligibleWorld};
