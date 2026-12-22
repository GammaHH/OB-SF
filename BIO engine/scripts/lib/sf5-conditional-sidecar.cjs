'use strict';
const parentPin='sha256:2f65bd5ac55334b8c01442c149eabc80d4ba1a57276719df973ec8f0610170d5',commitPin='3d284a62778991708f69274e4830c464e4aa8589';
const hash=x=>require('node:crypto').createHash('sha256').update(JSON.stringify(x)).digest('hex');
const freezer=['slimefun:FREEZER','slimefun:FREEZER_2','slimefun:FREEZER_3'];
const grinder=['slimefun:ELECTRIC_ORE_GRINDER','slimefun:ELECTRIC_ORE_GRINDER_2','slimefun:ELECTRIC_ORE_GRINDER_3'];
function compile(doc,parent,settings){
 if(parent!==parentPin||doc.source?.commit!==commitPin||doc.provider!=='slimefun5'||doc.parent!==parent||doc.version!==1)throw Error('parent');
 const seen=new Set();
 return doc.signatures.map(s=>{
  const [machine,input,output]=s.key,ice=freezer.includes(machine);
  if(!(ice?s.family==='CONDITIONAL_CONFIG_DEPENDENT':grinder.includes(machine)&&['DOUBLE_ORES_39','CONDITIONAL_ORE_DOUBLING'].includes(s.family)))throw Error('family');
  const expr=ice?[machine,'use-vanilla-ratios',input[0][1]===9]:['slimefun:ORE_CRUSHER','double-ores',true];
  const ref='conditional:'+hash([doc.version,doc.provider,parent,doc.source.commit,s.key,expr]);
  if(seen.has(ref)||!s.evidence.length||ice&&![1,9].includes(input[0][1]))throw Error('signature');
  seen.add(ref);
  for(const e of s.evidence){
   if(e.enabled!==true||e.owner!=='Slimefun'||'slimefun:'+e.id!==machine||!e.pointer||!e.manifest||!settings[e.context][expr[0]].some(x=>x[expr[1]]===expr[2]))throw Error('evidence');
  }
  return {version:doc.version,source:doc.source.commit,ref,parent,machine,input,output,expr,family:s.family,scope:'REGISTRATION_ONLY',evidence:s.evidence,selection:'UNVERIFIED'};
 });
}
function evaluate(row,config={}){
 if(row.parent!==parentPin || row.version!==1 || row.source!==commitPin || row.scope!=='REGISTRATION_ONLY')throw Error('drift');
 const [owner,key,want]=row.expr;
 if(row.ref!=='conditional:'+hash([1,'slimefun5',row.parent,row.source,[row.machine,row.input,row.output],row.expr]))throw Error('signature drift');
 const get=(o,k)=>Object.hasOwn(config,o)&&config[o]&&Object.hasOwn(config[o],k)&&typeof config[o][k]==='boolean'?config[o][k]:null;
 const value=get(owner,key),legacy=grinder.includes(row.machine)?get('options','legacy-ore-grinder'):null;
 return {applicable:value===null?'Unknown':value===want?'True':'False',priority:freezer.includes(row.machine)?'RATIO':legacy===null?'Unknown':legacy?'REGISTRATION_ORDER':'DESCENDING_QUANTITY',fingerprint:hash([row.parent,row.machine,owner,key,value,legacy])};
}
function select(cases,qty,legacy){
 if(typeof legacy!=='boolean'||!Number.isSafeInteger(qty)||qty<1)return null;
 const a=cases.filter(x=>x[1]<=qty).sort((a,b)=>legacy?a[0]-b[0]:b[1]-a[1]);
 if(!a.length||a[1]&&a[0][+!legacy]===a[1][+!legacy])return null;
 return a[0];
}
function preview(rows,parent,pin,config,reader,name){
 if(parent!==parentPin||hash(rows)!==pin||rows.some(r=>r.parent!==parent))throw Error('drift');
 return rows.map(r=>{
  const state=evaluate(r,config);
  const label=reader.recipeLabel({machine:name(r.machine),machineLabel:name(r.machine),ingredients:r.input.map(([id,qty])=>({name:name(id),qty})),output:r.output[0][1]});
  return {ref:r.ref,...state,label:name(r.output[0][0])+' ｜ '+label,visible:state.applicable==='True',preferred_decision:'BLOCKED_CONDITIONAL_CONTRACT',publish_readiness:'BLOCKED'};
 });
}
module.exports={compile,evaluate,select,preview,hash};
