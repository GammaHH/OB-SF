'use strict';
const fs=require('node:fs'),path=require('node:path'),{container,digest}=require('./contract.cjs');
const [results,prior,current]=process.argv.slice(2);
const db=JSON.parse(fs.readFileSync(path.join(results,'registry.json')));
const report={};
function load(dir,key){
    const file=['.candidates.json','.json'].map(s=>path.join(dir,key+s)).find(f=>fs.existsSync(f));
    const bytes=fs.readFileSync(file),doc=JSON.parse(bytes),rows=new Map();
    for(const item of doc.items)for(const r of item.recipes||[]){
        if(!r.recipeId||rows.has(r.recipeId))throw Error('ambiguous ID');
        rows.set(r.recipeId,digest(JSON.stringify([item.id,r])));
    }
    return {rows,sha:digest(bytes)};
}
for(const [key,addon] of Object.entries(db.addons)){
    const a=load(prior,key),b=load(current,key);
    if(db.sources[key].sha256!==b.sha)throw Error('candidate drift');
    const variants=addon.derived.flatMap(route=>route.machines.map(v=>{
        const ok=require('./production.cjs').routeModel(route,v,db.addons,db.machines,db.research.commit);
        return {routeId:route.routeId,machine:v.id,from:route.derivedFrom,conditions:route.conditions,
            gate:'HOLD',registration:route.registration,source:route.source,baseSeconds:route.baseSeconds,
            state:ok?'STATIC':'UNKNOWN',model:ok};
    }));
    report[key]={before:a.sha,after:b.sha,removed:[...a.rows.keys()].filter(k=>!b.rows.has(k)),
        added:[...b.rows.keys()].filter(k=>!a.rows.has(k)),changed:[...a.rows.keys()].filter(k=>b.rows.has(k)&&a.rows.get(k)!==b.rows.get(k)),
        routes:addon.derived.length,variants};
    const r=report[key];
    console.log(key,r.removed.length,r.added.length,r.changed.length,r.routes,variants.length,variants.filter(v=>v.model).length);
}
fs.writeFileSync(path.join(results,'routes.json'),JSON.stringify(report,null,2),{flag:'wx'});
