'use strict';
const pins=require('./addon-pins.json');
const hand={ 'slimefun:enhanced_crafting_table':['slimefun:ENHANCED_CRAFTING_TABLE',0],
    'slimefun:magic_workbench':['slimefun:MAGIC_WORKBENCH',60]};
function special(p){
    if(!p?.sourceRecord||!p.evidence?.includes('SOURCE_VERIFIED')||!p.evidence.includes('JAR_SOURCE_PARITY_VERIFIED'))return null;
    const key=p.sourceRecord.recipeType;
    if(p.provider==='dynatech'&&!p.machineId&&p.mechanism==='RECIPE_TYPE_REGISTRATION'&&
        Object.hasOwn(hand,key)&&p.source?.file?.endsWith('/registries/Recipes.java')&&
        p.slots?.length===9&&p.outputs?.length===1&&p.conditions?.includes('由 '+key+' 的核心執行裝置處理')){
        const [executor,delay]=hand[key];
        return {executor,delayMCTicks:delay,overflowDelayMCTicks:0,energy:'NOT_APPLICABLE',domain:'MC_TICK',
            condition:'core manual interaction only, full dispenser ejects immediately; automated alternatives excluded',
            evidence:'Recipes.java:'+p.source.line+' / EnhancedCraftingTable.java:67-99 / MagicWorkbench.java:99-145'};
    }
    if(p.provider==='exoticgarden'&&!p.machineId&&key==='exoticgarden:grass_seeds_use'&&p.mechanism==='BLOCK_TRANSFORM')
        return {executor:'slimefun:GRASS_SEEDS',trigger:'PLAYER_CLICK',delayMCTicks:0,domain:'MC_TICK',
            energy:'NOT_APPLICABLE',evidence:'GrassSeeds.java:25-47 / ExoticGarden.java:522-524'};
    return null;
}
function timing(p,m){
    if(!m)return null;
    if(p.machineId==='slimefun:DYNATECH_ORECHID'&&m.attemptInterval===10)
        return {kind:'PERIODIC_ATTEMPT',interval:10,domain:m.domain,delivery:'scheduled sync, random output',evidence:'Orechid.java:60-94'};
    if(p.machineId==='slimefun:STRAINER_BASE'&&m.meanTicks>0)
        return {kind:'GEOMETRIC',probabilityPerCallback:1/m.meanTicks,mean:m.meanTicks,domain:m.domain,
            condition:'waterlogged, valid strainer and independent draws',evidence:m.evidence};
    if(p.provider==='supreme'&&p.mechanism==='RANDOM_GENERATION'&&m.attemptInterval>0)
        return {kind:'SHARED_COUNTER',interval:m.attemptInterval,domain:m.domain,condition:m.condition,evidence:m.evidence};
    if(p.machineId==='slimefun:DYNATECH_PETAL_APOTHECARY')
        return {kind:'MATCH_CALLBACK',callbacksAfterMatch:1,domain:'DynaTech callback',condition:'exact dropped stacks and water present; input collection time unknown',evidence:m.evidence};
    return null;
}
function directXP(p,m){
    const shared=p?.provider==='dynatech'&&p.machineId==='slimefun:DATA_INFUSER'&&m?.implementation?.endsWith('.MobDataInfuser');
    const provider=shared?'infinityexpansion':p?.provider;
    if(!p||!m||!p.executionModel?.evidence||!p.evidence?.includes('SOURCE_VERIFIED')||
        !p.evidence.includes('JAR_SOURCE_PARITY_VERIFIED')||!Object.hasOwn(pins,p.provider)||m.version!==pins[provider].commit)return null;
    const name=m.implementation.split('.').at(-1);
    const families={
        dynatech:/^(CokeOvenController|GrowthChamber(?:End|Ocean|Nether)?(?:MK2)?|MaterialHive|MineralizedApiary|SeedPlucker|CulinaryGenerator|StardustReactor|PetalApothecary|Orechid)$/,
        networks:/^NetworkQuantumWorkbench$/,
        exoticgarden:/^Kitchen$/,
        infinityexpansion:/^(MobDataInfuser|InfinityWorkbench|StorageForge|GrowingMachine|MachineBlock|MaterialGenerator|ResourceSynthesizer|VoidHarvester|GearTransformer|Quarry|StoneworksFactory|StrainerBase|SingularityConstructor|InfinityReactor|EnergyGenerator)$/,
        supreme:/^(MultiBlock(Core|Magical|Gear)Fabricator|MobTechCollector|ElectricCoreFabricator|ElectricMagicalFabricator|ElectricGearFabricator|ElectricCrafter|MagicAltar|Foundry|ForgeIngot|ForgeMagical|MobCollector|VirtualAquarium|VirtualGarden|TechRobotic|TechMutation|TechGenerator|EnergyGenerator|GeneratorMob|AbstractQuarry)$/
    };
    if(!families[provider]?.test(name)||p.conditions?.some(c=>/\bXP\b|經驗/i.test(c)))return null;
    const evidence={version:m.version,executor:p.executionModel.evidence,scope:'direct machine XP account only',
        basis:'item and energy operations without player XP, internal XP bank or orb delivery; excludes third-party event listeners'};
    const itemXP=[...p.inputs||[],...p.outputs||[]].filter(i=>/experience_bottle|flask_of_knowledge/i.test(i?.id));
    return {input:{state:'NOT_APPLICABLE',evidence},output:{state:'NOT_APPLICABLE',evidence},itemXP};
}
function routes(entry,db){
    const {provider,row,itemId,sourceType}=entry;
    if(row.machineId)return [{machineId:row.machineId,pointer:row.process?.pointer||row.registration?.pointer||entry.ref,
        relation:'DIRECT',gate:row.gate}];
    if(entry.acquisition)return [];
    const out=[...(entry.alternatives||[])];
    for(const p of db.processes){
        if(p.provider!==provider||!p.outputs?.some(o=>o.id===itemId&&o.qty===row.outputs[0].qty))continue;
        const m=db.machines[p.machineId],type=p.sourceRecord.recipeType;
        if(p.mechanism==='RECIPE_TYPE_REGISTRATION'&&p.executionModel?.executor&&sourceType==='NULL'||
            sourceType==='TYPE'&&provider==='infinityexpansion'&&m?.implementation.endsWith('.VoidHarvester')||
            sourceType==='NULL'&&provider==='supreme'&&m?.implementation.endsWith('.AbstractQuarry')){
            out.push({machineId:p.machineId||p.executionModel.executor,pointer:p.pointer,
                relation:'POSSIBLE_SOURCE',recipeType:type,gate:'HOLD'});
        }
    }
    if(sourceType==='GEO_MINER'&&['slimefun:STARDUST_METEOR','slimefun:END_ESSENCE'].includes(itemId))
        for(const id of ['slimefun:GEO_MINER','slimefun:ADVANCED_GEO_MINER']){
            const m=db.machines[id];
            if(m?.enabled&&m.implementation.endsWith('.GEOMiner')&&m.speed>0&&m.consumption>0){
                const n=Math.ceil(14/m.speed);
                out.push({machineId:id,relation:'RESOURCE_ELIGIBILITY',gate:'HOLD',condition:'resource selected, chunk surveyed and supplied',
                    metrics:{progressTicks:n,debits:n,cycleTicks:n+2,batchJ:n*m.consumption},evidence:'GEOMiner.java:285-331'});
            }
        }
    return out;
}
module.exports={special,timing,directXP,routes};
