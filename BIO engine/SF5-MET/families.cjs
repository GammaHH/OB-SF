'use strict';
const pins=require('./addon-pins.json');
const positive=n=>Number.isSafeInteger(n)&&n>0;
const dyna=/^(GrowthChamber(?:Ocean|Nether|End)?(?:MK2)?|SeedPlucker|MineralizedApiary|MaterialHive)$/;
function lineage(m){
    const name=m.implementation.split('.').at(-1);
    if(m.version===pins.dynatech.commit&&dyna.test(name))
        m.ancestry=[name,'AbstractElectricMachine','AbstractMachine','AbstractTickingContainer'];
    if(m.version===pins.infinityexpansion.commit){
        if(['GrowingMachine','MachineBlock','VoidHarvester','SingularityConstructor','MaterialGenerator','ResourceSynthesizer','Quarry','StoneworksFactory'].includes(name))
            m.ancestry=[name,'AbstractMachineBlock'];
        if(name==='GearTransformer')m.ancestry=[name,'AbstractEnergyCrafter'];
    }
    if(m.version===pins.supreme.commit&&name==='TechGenerator')
        m.ancestry=[name,'SimpleItemContainerMachine','GenericMachine','AContainer'];
}
function execution(p,m){
    const t=p.raw,n=t?.ticks,c=p.parameters.energyPerTick,name=m.implementation.split('.').at(-1);
    if(!p.evidence.includes('JAR_SOURCE_PARITY_VERIFIED')||m.version!==pins[p.provider]?.commit)return null;
    if(p.provider==='exoticgarden'&&name==='Crook'&&p.mechanism==='TOOL_COLLECTION')
        return {energy:'NOT_APPLICABLE',delayMCTicks:0,trigger:'LEAF_BREAK',evidence:'Crook.java:28-57'};
    if(p.provider==='dynatech'&&name==='PetalApothecary'&&p.mechanism==='DROPPED_ITEM_CRAFT')
        return {energy:'NOT_APPLICABLE',evidence:'PetalApothecary.java:29-128',condition:'water level and matching dropped stacks; accumulation time unknown'};
    if(p.provider==='infinityexpansion'&&name==='StrainerBase'&&positive(t?.meanTicks))
        return {energy:'NOT_APPLICABLE',meanTicks:t.meanTicks,domain:'machine callback',
            condition:'water and valid strainer; waiting time stochastic',evidence:'StrainerBase.java:142-197'};
    if(p.provider==='infinityexpansion'&&name==='InfinityReactor'&&n===196000&&positive(p.parameters.energyProduced))
        return {energy:'NOT_APPLICABLE',progressTicks:n,cycleTicks:n+1,domain:'generator callback',
            condition:'uninterrupted fuel; first callback writes 1, final callback resets to zero',
            producedJ:(n+1)*p.parameters.energyProduced,evidence:'InfinityReactor.java:106-195'};
    if(p.provider==='supreme'&&name==='AbstractQuarry'&&positive(n)&&positive(m.consumption)&&
        p.parameters.energyPerUse===m.consumption&&p.mechanism==='RANDOM_GENERATION')
        return {batchJ:m.consumption,debits:1,attemptInterval:n,domain:'shared Supreme callback',
            condition:'per successful insertion, only one instance per type; failed rolls and sibling counters excluded',
            evidence:'AbstractQuarry.java:89-118'};
    if(p.provider==='dynatech'&&['CulinaryGenerator','StardustReactor'].includes(name)&&
        p.mechanism==='FUELED_GENERATION'&&positive(n)&&positive(m.production)&&p.parameters.energyProduced===m.production)
        return {progressTicks:n,cycleTicks:n+2,energy:'NOT_APPLICABLE',producedJ:n*m.production,
            domain:'generator callback',condition:'fuel available, chargeable buffer has room on every step',
            evidence:'AbstractGenerator.java:163-201'};
    if(p.provider==='supreme'&&name==='MobCollectorTools'&&p.raw?.trigger==='PLAYER_CLICK'&&
        p.parameters.chargePerUse===50&&p.mechanism==='MOB_COLLECTION')
        return {trigger:'PLAYER_CLICK',delayMCTicks:0,debits:1,batchJ:p.parameters.chargePerUse,
            condition:'successful permitted capture only',evidence:'MobCollectorTools.java:60-120'};
    if(p.mechanism==='ENVIRONMENT_ENERGY'&&positive(p.parameters.energyProduced)&&
        ((p.provider==='supreme'&&['GeneratorMob','EnergyGenerator'].includes(name))||(p.provider==='infinityexpansion'&&name==='EnergyGenerator')))
        return {energy:'NOT_APPLICABLE',time:'NOT_APPLICABLE',domain:'generator callback',
            conditionalProduction:p.parameters.energyProduced,evidence:name==='GeneratorMob'?'GeneratorMob.java:101-103':'EnergyGenerator.java:70-95'};
    if(p.provider==='dynatech'&&dyna.test(name)&&positive(n)&&positive(m.consumption)&&m.capacity>=m.consumption&&
        positive(m.speed)&&(c==null||c===m.consumption)&&positive((n+1)*m.consumption)){
        const hive=name==='MaterialHive',apiary=name==='MineralizedApiary';
        if(hive&&(!t.beeAdjusted||t.beeAdjusted.secondsBase*2!==n))return null;
        return {progressTicks:n,debits:n+1,cycleTicks:n+2,batchJ:(n+1)*m.consumption,
            domain:'DynaTech callback',condition:hive?'no bees, catalyst stack 64':
                apiary?'specified hive population, free output':'preconditions satisfied, uninterrupted charge, free output',
            basis:hive?'BASE_CONFIGURATION':'ATTEMPT',
            evidence:'AbstractMachine.java:73-101 / AbstractElectricMachine.java:41-42,94-120 / '+name+'.java'};
    }
    if(p.provider==='infinityexpansion'){
        if(['MachineBlock','GrowingMachine','MaterialGenerator','ResourceSynthesizer','Quarry','StoneworksFactory'].includes(name)&&positive(n)&&positive(c)&&m.capacity>=c&&positive(n*c))
            return {progressTicks:n,cycleTicks:n,debits:n,batchJ:n*c,basis:'STEADY_STATE',
                domain:'InfinityLib global SF tick counter',condition:'valid continuous supply and space, one complete interval; initial phase and specific random outcome unknown',
                evidence:'AbstractMachineBlock.java:31-39 / '+name+'.java:'+({
                    MachineBlock:'89-121',GrowingMachine:'57-77',MaterialGenerator:'95-113',
                    ResourceSynthesizer:'104-166',Quarry:'101-134',StoneworksFactory:'171-184'
                })[name]};
        if(name==='GearTransformer'&&positive(m.capacity)&&p.parameters.energyPerUse===m.capacity)
            return {successfulInvocation:true,debits:1,batchJ:m.capacity,domain:'machine callback',
                condition:'viewer present, charged, valid gear and free output; recharge interval unknown',
                evidence:'AbstractEnergyCrafter.java:34-64 / GearTransformer.java:205-263'};
    }
    if(p.provider==='supreme'&&name==='TechGenerator'&&positive(n)&&positive(c)&&c===m.consumption&&m.capacity>=c&&
        positive(m.speed)&&m.speed===t.speed&&t.searchTicks===1&&t.outputTicks===1&&n===Math.ceil(t.baseTicks/m.speed)&&
        p.conditions?.includes('數值為四個 MobTech 槽皆空時'))
        return {progressTicks:n,cycleTicks:n+2,debits:n,batchJ:n*c,basis:'BASE_CONFIGURATION',
            condition:'all four modifier slots empty, card retained, no stalls, output fits',
            domain:'Supreme machine callback',evidence:'TechGenerator.java:209-256,304-312,358-379 / checkUpTime'};
    return null;
}
module.exports={execution,lineage};
