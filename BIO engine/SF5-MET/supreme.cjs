'use strict';
const pin=require('./addon-pins.json').supreme.commit;
const parent='SimpleItemWithLargeContainerMachine';
const families={
    TechRobotic:['SimpleItemContainerMachine','TechRobotic.java:157-234','ITEM_CONVERSION'],
    TechMutation:['SimpleItemContainerMachine','TechMutation.java:163-239','RANDOM_CONVERSION'],
    MobTechCollector:[parent,'MobTechCollector.java:107 / GenericMachine.java:272-282,344-446'],
    MobCollector:[parent,'MobCollector.java:354-401'],
    VirtualGarden:[parent,'VirtualGarden.java:140-187'],
    VirtualAquarium:[parent,'VirtualAquarium.java:161-208']
};
const pos=x=>Number.isSafeInteger(x)&&x>0;
function lineage(m){
    const name=m.implementation.split('.').at(-1);
    if(m.version!==pin||!Object.hasOwn(families,name))return;
    m.ancestry=[name,families[name][0],'GenericMachine','AContainer','SlimefunItem'];
}
function execution(p,m){
    const t=p.raw,name=m.implementation.split('.').at(-1);
    if(!Object.hasOwn(families,name)||p.provider!=='supreme'||m.version!==pin||
        !p.evidence.includes('JAR_SOURCE_PARITY_VERIFIED')||!p.source?.file||!pos(p.source.line)||
        !pos(m.speed)||m.speed!==t?.speed||!pos(t.baseTicks)||t.searchTicks!==1||
        !pos(m.consumption)||m.consumption!==p.parameters.energyPerTick||!(m.capacity>=m.consumption))return null;
    const [,source,mechanism]=families[name];
    const n=Math.ceil(t.baseTicks/t.speed);
    if(mechanism){
        if(p.mechanism!==mechanism||t.ticks!==n||t.outputTicks!==1||
            !p.inputs?.length||!p.outputs?.length||!p.inputs.every(i=>i.consumed&&pos(i.qty)))return null;
    }else if(t.ticks!==n+1||t.outputTicks!=null)return null;
    if(name==='MobTechCollector'&&(!Array.isArray(p.stages)||p.stages.length!==3||
        p.stages[0].energy!==0||p.stages[1].energyPerAttempt!==m.consumption||
        p.stages[2].energyPerTick!==m.consumption||p.inputs[0]?.qty!==2))return null;
    const debits=mechanism?n:n+1;
    if(!pos(debits*m.consumption)||!pos(n+2))return null;
    return {progressTicks:n,searchTicks:1,outputTicks:1,cycleTicks:n+2,debits,batchJ:debits*m.consumption,
        basis:'ATTEMPT',domain:'Supreme machine callback',outputDebited:!mechanism,
        condition:'first match, sufficient power, free output; random success and delivery not guaranteed',
        evidence:source+' / Slimefun5 3d284a6 AContainer.takeCharge'};
}
function alternatives(entry,processes){
    if(entry.provider!=='supreme'||entry.sourceType!=='NULL'||entry.registration!=='external'||
        entry.row.machineId||entry.row.source?.commit!==pin)return [];
    return processes.filter(p=>p.provider==='supreme'&&p.executionModel?.basis==='ATTEMPT'&&
        p.outputs?.length===1&&p.outputs[0].id===entry.itemId&&p.outputs[0].qty===entry.row.outputs[0].qty)
        .map(p=>({pointer:p.pointer,machineId:p.machineId,mechanism:p.mechanism,
            processStatus:'STATIC_PROVEN',relation:'POSSIBLE_SOURCE',gate:'HOLD'}));
}
module.exports={execution,lineage,alternatives};
