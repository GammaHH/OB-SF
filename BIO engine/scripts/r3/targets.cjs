'use strict';
const tiers=(base,n)=>Array.from({length:n},(_,i)=>base+(i?'_'+(i+1):''));
const assays=[
 ...tiers('ELECTRIC_DUST_WASHER',3).map(m=>['S',m,'SAND','SALT']),
 ['F','FREEZER','LAVA_BUCKET','OBSIDIAN + BUCKET'],
 ...tiers('ELECTRIC_INGOT_FACTORY',3).map(m=>['G',m,'GOLD_DUST','GOLD_4K']),
 ['G','ELECTRIC_INGOT_PULVERIZER','GOLD_4K','GOLD_DUST'],
 ...tiers('ELECTRIC_SMELTERY',2).map(m=>['B',m,'COPPER_DUST + COPPER_INGOT + TIN_DUST','BRONZE_INGOT']),
 ...tiers('ELECTRIC_ORE_GRINDER',3).flatMap(m=>[['O1',m,'SIFTED_ORE','CRUSHED_ORE'],['O2',m,'CRUSHED_ORE','PULVERIZED_ORE']]),
 ...['FREEZER_2','FREEZER_3'].map(m=>['I',m,'ICE 8 then 9','PACKED_ICE'])
];
module.exports=(context,report)=>assays.filter(([id])=>(id==='I')===(context==='freezer-true')).map(([id,machine,input,output])=>{
 const rows=(report.rows||[]).filter(r=>r.machine===machine);
 const failure=rows.filter(r=>r.status.startsWith('FAIL')).map(r=>[r.id,r.status]);
 const state=!report.rows?'FAIL_CAPTURE':!rows.length?'NOT_OBSERVED':failure.length?'FAIL_EVENT':
 !report.registrationObserved?'FAIL_NO_REGISTRATION':id==='S'&&!rows.some(r=>r.status==='SALT_REVIEW_CANDIDATE')?'NO_SALT_WITNESS':'STRUCTURAL_ONLY';
 return {id,machine,input,output,state,failure,executionVerified:false,manualChecks:Object.fromEntries(['targetSelection','consumedIdentity','consumedQuantity','operationContinuity','physicalDelivery','byproducts','elapsedTicks','negativeControl'].map(k=>[k,'NOT VERIFIED']))};
});
