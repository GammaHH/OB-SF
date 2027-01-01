'use strict';
const pins=require('./addon-pins.json');
function delegation(d,m){
    if(d.conflict||!m?.enabled||d.version!==pins[d.provider]?.commit)return null;
    if(d.metrics)return d.metrics;
    if(d.formula)return d.formula;
    if(d.transfer)return {...d.transfer,acceptedCallbacks:'ceil((maximumJ - currentJ) / requestedJ)',
        deliveryCallbacks:1,requires:'standard Rechargeable, sufficient power and output space, no concurrent use',
        evidence:d.transfer.evidence+' / Rechargeable.java:addItemCharge'};
    if(d.network)return {...d.network,domain:d.coreClass==='NetworkEncoder'?'PLAYER_CLICK':'CRAFT_ATTEMPT',
        threshold:d.coreClass==='NetworkEncoder'?'>=':'>',cycleTicks:null};
    if(d.machine==='slimefun:ADVANCED_NETHER_STAR_REACTOR'&&d.provider==='infinityexpansion'&&
        d.coreClass==='NetherStarReactor'&&d.overrides.join(',')==='getCapacity,getEnergyProduction,registerDefaultFuelTypes,extraTick')
        return {domain:'FUEL_PROGRESS',capacityJ:90000,producedJ:1800,fuel:'minecraft:nether_star',progress:1200,
            condition:'sufficient buffer space, active and cooled; generation may be lost outside generator mode',
            evidence:'SlimefunExtension.java / MachineFuel.java / Reactor.java:287-352'};
    if(d.overrides.length)return null;
    if(d.machine==='slimefun:ADVANCED_SMELTERY'&&d.coreClass==='ElectricSmeltery'&&m.speed>0&&m.consumption>0)
        return {domain:'SF_TICK',speed:m.speed,perDebitJ:m.consumption,parameters:'derivedRoutes.variants',
            evidence:'ElectricSmeltery.java / AContainer.java / MachineRecipe.java'};
    if(d.machine==='slimefun:NTW_CRAFTING_GRID'&&d.coreClass==='NetworkCraftingGrid')
        return {domain:'PLAYER_CLICK',directEnergy:'NOT_APPLICABLE',refillEnergy:'UNKNOWN',
            evidence:'NetworkCraftingGrid.java:196-273, local craft with optional node refill'};
    return null;
}
function xpClass(x){
    if(!x?.evidence)return 'UNKNOWN';
    if(x.state==='NOT_APPLICABLE'&&x.value==null)return 'NOT_APPLICABLE';
    if(!['STATIC','VERIFIED'].includes(x.state)||!['XP_LEVEL','XP_POINTS'].includes(x.unit)||
        !Number.isSafeInteger(x.value)||x.value<0)return 'UNKNOWN';
    return x.value===0?'PROVEN_ZERO':'VALUE';
}
module.exports={delegation,xpClass};
