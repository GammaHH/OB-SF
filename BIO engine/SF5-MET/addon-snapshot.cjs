'use strict';
const fs=require('node:fs'),path=require('node:path');
const {digest,registry}=require('./contract.cjs');
const pins=require('./addon-pins.json');
const approved=require('./approved-manifest.json').sha256;
function verifyPlugins(plugins,providers){
    for(const key of providers){
        const matches=plugins.filter(p=>p.name.toLowerCase()===key);
        if(!Object.hasOwn(pins,key)||matches.length!==1||matches[0].enabled!==true||matches[0].sha256!==pins[key].jar)
            throw Error('MET addon JAR mismatch '+key);
    }
}
const origin='ISOLATED_FIRST_START';
const keys={
    'slimefun:SUPREME_ADAMANTIUM_CAPACITOR':'power-section.capacitor-adamantium-capacity',
    'slimefun:SUPREME_THORNIUM_CAPACITOR':'power-section.capacitor-thornium-capacity'
};
function derivedCapacity(id,config){
    const key=keys[id],raw=config?.[key],limit=config?.['options.limit-production-generators'];
    if(!key||!Number.isSafeInteger(raw)||raw<0||raw>2147483647||typeof limit!=='boolean')
        throw Error('invalid capacitor configReads '+id);
    return {value:Math.min(limit?Math.floor(raw/5):raw,16000000),status:'CONFIG_DERIVED',
        key,raw,limitProductionGenerators:limit,cap:16000000,commit:pins.supreme.commit,
        source:'supreme.candidates.json inputs.configReads / Supreme.java:80-81 / SetupGenerators.java:114,118 / ItemUtil.java:34-35'};
}
function verifyCapacity(machine,config){
    const proof=derivedCapacity(machine.id,config);
    if(machine.provider!=='Supreme'||machine.capacity!==proof.value||
        !require('node:util').isDeepStrictEqual(machine.capacityEvidence,proof)||
        machine.effective!==null||machine.settingsOrigin!==origin)
        throw Error('capacity differs from configReads '+machine.id);
}
function bind(db,dir,providers,addons){
    if(!providers.length)return;
    const raw=fs.readFileSync(path.join(dir,'manifest.json')),manifest=JSON.parse(raw);
    verifyPlugins(manifest.plugins,providers);
    if(digest(raw)!==approved)throw Error('unapproved addon manifest');
    const bytes=fs.readFileSync(path.join(dir,'registry.json')),record=manifest.files.find(f=>f.path==='registry.json');
    if(record?.sha256!==digest(bytes)||record.bytes!==bytes.length)throw Error('addon registry drift');
    const snapshot=registry(bytes);
    const target=m=>providers.includes(m.provider.toLowerCase());
    db.processing=db.processing.filter(r=>!target(db.machines[r.machineId]));
    for(const [id,m] of Object.entries(db.machines))if(target(m))delete db.machines[id];
    for(const [id,m] of Object.entries(snapshot.machines)){
        if(!target(m))continue;
        if(Object.hasOwn(db.machines,id))throw Error('machine collision '+id);
        const pin=pins[m.provider.toLowerCase()];
        const machine={...m,version:pin.commit,jarSHA256:pin.jar,manifestSHA256:approved,
            settingsOrigin:origin,firstStartConfiguration:m.effective,effective:null};
        if(Object.hasOwn(keys,id)){
            const config=addons.supreme.config;
            machine.capacityEvidence=derivedCapacity(id,config);
            machine.capacity=machine.capacityEvidence.value;
            verifyCapacity(machine,config);
        }
        db.machines[id]=machine;
    }
    for(const r of snapshot.processing)if(target(snapshot.machines[r.machineId]))
        db.processing.push({...r,pointer:'addon:'+r.pointer,config:snapshot.config});
    db.addonSnapshot={settingsOrigin:origin,manifestSHA256:approved,registrySHA256:snapshot.config};
}
module.exports={bind,verifyPlugins,derivedCapacity,verifyCapacity};
