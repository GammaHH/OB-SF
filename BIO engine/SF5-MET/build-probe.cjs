'use strict';
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const {digest}=require('./contract.cjs');
const [jdk,distribution,output]=process.argv.slice(2).map(v=>path.resolve(v));
const root=path.resolve(__dirname,'../scripts'),generated=path.join(output,'java','sf5-registry');
const sf=path.join(distribution,'plugins','Slimefun-5.0.0-UNOFFICIAL.jar');
const lib=path.join(distribution,'libraries');
const jars=fs.readdirSync(lib,{recursive:true}).filter(s=>s.endsWith('.jar')).sort().map(s=>path.join(lib,s)).concat(sf);
const hashes=jars.map(p=>({file:path.relative(distribution,p),sha256:digest(fs.readFileSync(p))}));
if(hashes.at(-1).sha256!=='ba24c1eb2a5b148c4387457fa4dcfc710e48b0a9281cf5868715a3fa8807c4fc')throw Error('unreviewed SF5');
fs.mkdirSync(output);
fs.mkdirSync(path.dirname(generated));
const prep=spawnSync(process.execPath,[path.join(__dirname,'prepare-probe.cjs'),generated],{encoding:'utf8',windowsHide:true});
if(prep.status!==0) throw Error(prep.stderr||prep.error);
for(const file of ['ProbeBundle.java','ProbePreflight.java','RuntimeProbeAgent.java','plugin.yml'])
    fs.copyFileSync(path.join(root,'java/sf5-registry',file),path.join(generated,file));
const script='build-sf5-runtime-probe.cjs';
fs.copyFileSync(path.join(root,script),path.join(output,script));
fs.writeFileSync(path.join(output,'classpath.json'),JSON.stringify(hashes,null,2));
const target=path.join(output,'build');
require(path.join(output,script)).build({jdk,output:target,apiClasspath:jars.join(path.delimiter)});
const manifest=['ObsfSf5Registry.jar','runtime-probe-agent.jar','probe-hooks.jar'].map(file=>{
    const buf=fs.readFileSync(path.join(target,file));
    if(buf.length<100 || buf.readUInt16LE(0)!==0x4b50)throw Error(file);
    return {file,bytes:buf.length,sha256:digest(buf)};
});
fs.writeFileSync(path.join(output,'artifacts.json'),JSON.stringify(manifest,null,2));
console.log(manifest);
