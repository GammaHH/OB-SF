'use strict';
const fs=require('node:fs'),path=require('node:path'),{digest}=require('./contract.cjs');
const [server,build,name,mode='core']=process.argv.slice(2);
if(!['core','p6'].includes(mode))throw Error('lab mode');
if(!/^lab-[0-9]+$/.test(name))throw Error('new numbered lab required');
const root=path.resolve(__dirname,'../../開發資料/MET-R4',name);
const hashes=[];
function stage(file,target,expected){
    const bytes=fs.readFileSync(file),sha256=digest(bytes);
    if(!bytes.length||!bytes.subarray(0,2).equals(Buffer.from('PK'))||(expected&&expected!==sha256))throw Error('jar identity '+target);
    fs.writeFileSync(path.join(root,target),bytes,{flag:'wx'});
    hashes.push({target,sha256});
}
fs.mkdirSync(root);
fs.mkdirSync(path.join(root,'plugins'));
stage(path.join(server,'paper.jar'),'paper.jar');
const sf='plugins/Slimefun-5.0.0-UNOFFICIAL.jar';
stage(path.join(server,sf),sf,'ba24c1eb2a5b148c4387457fa4dcfc710e48b0a9281cf5868715a3fa8807c4fc');
if(mode==='p6'){
    const plugins=path.join(server,'plugins');
    for(const [provider,pin] of Object.entries(require('./addon-pins.json'))){
        const matches=fs.readdirSync(plugins).filter(file=>file.toLowerCase().startsWith(provider+'-')&&file.endsWith('.jar'));
        if(matches.length!==1)throw Error('ambiguous addon '+provider);
        stage(path.join(plugins,matches[0]),'plugins/'+matches[0],pin.jar);
    }
}
const jars=JSON.parse(fs.readFileSync(path.join(build,'artifacts.json')));
for(const file of ['ObsfSf5Registry.jar','runtime-probe-agent.jar','probe-hooks.jar']){
    const sha=jars.find(j=>j.file===file)?.sha256;
    if(!sha)throw Error('missing tool');
    stage(path.join(build,'build',file),file.startsWith('Obsf')?'plugins/'+file:file,sha);
}
fs.writeFileSync(path.join(root,'server.properties'),[
    'server-ip=127.0.0.1','server-port=25753','online-mode=true','white-list=true','enforce-whitelist=true',
    'enable-rcon=false','enable-query=false','level-name=met-fixture','level-seed=530033','level-type=minecraft\\:flat',
    'generator-settings={"layers":[{"block":"minecraft:bedrock","height":1},{"block":"minecraft:dirt","height":2},{"block":"minecraft:grass_block","height":1}],"biome":"minecraft:plains"}',
    'view-distance=3','simulation-distance=3','max-players=1','enable-status=false','generate-structures=false','spawn-protection=0','gamemode=survival','difficulty=peaceful',''
].join('\n'));
fs.writeFileSync(path.join(root,'plan.json'),JSON.stringify({hashes,mode,config:'FRESH_DEFAULTS_NOT_SNAPSHOT',live:'NOT RUN',intervalMC:null,isolated:false,
    scenarios:['BASELINE','NO_POWER','RESTORE','NO_INPUT','OUTPUT_BLOCKED','UNBLOCK','SHARED_UNLOCK'],
    machines:['ELECTRIC_FURNACE','ELECTRIC_FURNACE_2','ELECTRIC_FURNACE_3']},null,2));
console.log(root,hashes);
