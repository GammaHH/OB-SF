'use strict';
const {spawn}=require('node:child_process'),fs=require('node:fs'),path=require('node:path');
const {digest}=require('./contract.cjs');
const [java,name]=process.argv.slice(2);
if(!/^lab-\d+$/.test(name))throw Error('lab id');
const dir=path.resolve(__dirname,'../../開發資料/MET-R4',name);
const read=f=>fs.readFileSync(path.join(dir,f));
const plan=JSON.parse(read('plan.json')),guard=JSON.parse(read('guard.pass'));
if(!guard.pass||guard.name!==name||!path.isAbsolute(java)||Date.now()-guard.at>30000||
   fs.existsSync(path.join(dir,'met-fixture'))||fs.existsSync(path.join(dir,'logs'))||
   !read('server.properties').toString().includes('server-ip=127.0.0.1\nserver-port=25753\n')||
   !/^eula=true\s*$/m.test(read('eula.txt').toString()))throw Error('lab preflight');
for(const f of plan.hashes)if(digest(read(f.target))!==f.sha256)throw Error('artifact drift '+f.target);
const sha=plan.hashes.find(f=>f.target.startsWith('plugins/Slimefun-')).sha256;
const args=['-Xms512M','-Xmx3G','-XX:ActiveProcessorCount=4','-Dfile.encoding=UTF-8','-Duser.language=en',
    '-Dobsf.probe.sf5-sha256='+sha,'-Dobsf.probe.context=met-isolated','-Dobsf.met.fixture=true',
    '-Dobsf.met.furnace=true','-javaagent:runtime-probe-agent.jar','-jar','paper.jar','--nogui'];
fs.writeFileSync(path.join(dir,'invocation.json'),JSON.stringify({java,args,dir}),{flag:'wx'});
const proc=spawn(java,args,{cwd:dir,stdio:['pipe','pipe','inherit'],windowsHide:true});
let tail='',stopped=false,success=false,forced;
function finish(reason){
    if(stopped)return;
    stopped=true;
    console.log('stop request',reason);
    proc.stdin.write('stop\n');
    forced=setTimeout(()=>proc.kill(),60000);
}
const deadline=setTimeout(()=>finish('capture deadline'),240000);
proc.stdin.on('error',err=>console.error(err.message));
proc.stdout.on('data',chunk=>{
    process.stdout.write(chunk);
    tail=(tail+chunk.toString()).slice(-16384);
    if(tail.includes('MET_CAPTURE_COMPLETE')){success=true;finish('complete');}
    else if(/MET_(FIXTURE|CAPTURE)_FAILED/.test(tail))finish('fixture failed');
});
proc.on('error',error=>console.error(error));
proc.on('close',(code,signal)=>{
    clearTimeout(deadline);clearTimeout(forced);
    console.log({completed:true,code,signal,success});
    if(code!==0||!success||!fs.existsSync(path.join(dir,'fixture.json')))process.exitCode=1;
});
