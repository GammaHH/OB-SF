'use strict';
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const out=path.resolve(process.argv[2]);
fs.mkdirSync(out);
const cases=[
    ['contract','debits:n+1','debits:n'],
    ['contract','cycleTicks:n+2','cycleTicks:n+1'],
    ['contract','batchJ:(n+1)*cost','batchJ:n*cost'],
    ['coverage',"known?'STATIC':'UNKNOWN'","known?'STATIC':'STATIC'"],
    ['addon-models','cycleTicks:n+2','cycleTicks:n+1'],
    ['addon-models','m.speed===p.raw.speed','true'],
    ['production','data.xp*multiplier','data.xp+multiplier'],
    ['research','stored.has(r.groups[id].numericId)','false'],
    ['research',"namespace+':'+key","key"],
    ['research','XP_LEVEL|XP_POINTS','XP_LEVEL|ANY']
];
const root=path.resolve(__dirname,'../..'),copy=path.join(out,'workspace');
fs.mkdirSync(copy);
for(const file of ['tests','BIO engine','BIO-相關介面','參考資料','package.json']){
    fs.cpSync(path.join(root,file),path.join(copy,file),{recursive:true,errorOnExist:true,force:false});
}
const tests=['sf5-met','sf5-met-r3','sf5-met-r4','sf5-met-observations','normalized-pipeline']
    .map(name=>'tests/minecraft-vanilla-pipeline/'+name+'.test.cjs');
const variants=[...require('./review-mutations.json'),...require('./r5-mutations.json'),...require('./r6-mutations.json'),...cases.map(([file,from,to],i)=>({
    file:'BIO engine/SF5-MET/'+file+'.cjs',name:'original-'+i,from,to}))];
function run({name,file,from,to}){
    const target=file&&path.resolve(copy,file);
    if(target&&!target.startsWith(path.resolve(copy,'BIO engine')+path.sep))throw Error('invalid mutation target');
    const original=target&&fs.readFileSync(target,'utf8');
    if(target&&original.split(from).length!==2)return {name,status:'SKIPPED',executed:false};
    const files=!target||file.endsWith('normalized-bio-generator.cjs')?tests:tests.slice(0,4);
    try{
        if(target)fs.writeFileSync(target,original.replace(from,()=>to));
        const args=['--test','--test-reporter=tap','--test-concurrency=1'];
        if(target&&files===tests)args.push('--test-name-pattern=MET dry preview|Tag recipe convergence');
        const proc=spawnSync(process.execPath,[...args,...files],{cwd:copy,windowsHide:true,encoding:'utf8',
            env:{...process.env,NODE_PATH:[path.join(root,'node_modules'),process.env.NODE_PATH].filter(Boolean).join(path.delimiter)}});
        const log=proc.stdout||'';
        fs.writeFileSync(path.join(out,name+'.out'),log);
        fs.writeFileSync(path.join(out,name+'.err'),proc.stderr||String(proc.error||''));
        const failures=log.split('\n').filter(line=>line.startsWith('not ok '));
        const passed=Number(log.match(/^# pass (\d+)/m)?.[1]);
        const complete=passed>0&&/^# skipped 0$/m.test(log)&&/^# cancelled 0$/m.test(log);
        const status=!complete?'ERROR':proc.status===0&&!failures.length?'SURVIVED':
            proc.status===1&&failures.length&&log.includes('ERR_ASSERTION')?'KILLED':'ERROR';
        return {name,status,executed:proc.status!==null,exit:proc.status,passed,failures,files:files.length};
    }finally{
        if(target)fs.writeFileSync(target,original);
    }
}
const control=run({name:'control'});
fs.writeFileSync(path.join(out,'control.json'),JSON.stringify(control));
if(control.status!=='SURVIVED')throw Error('control failed');
const results=variants.map(run);
const report={executed:results.filter(r=>r.executed).length,...Object.fromEntries(['KILLED','SURVIVED','SKIPPED','ERROR']
    .map(k=>[k,results.filter(r=>r.status===k).length])),results};
fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));
console.log(report.executed,report.KILLED,results.filter(r=>r.status!=='KILLED').map(r=>r.name));
if(report.KILLED!==variants.length)process.exitCode=1;
