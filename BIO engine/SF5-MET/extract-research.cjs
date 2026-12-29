'use strict';
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const {digest}=require('./contract.cjs');
const pins=require('./addon-pins.json');
const [git,root,config,output]=process.argv.slice(2);
const providers={},groups=[],cards={},tiers={};
function source(name,commit){
    function query(...args){
        return execFileSync(git,['--no-lazy-fetch','-C',path.join(root,name),...args],{encoding:'utf8',windowsHide:true,maxBuffer:16*1024*1024});
    }
    const list=query('ls-tree','-r','--name-only',commit).split('\n').filter(f=>f.endsWith('.java'));
    if(!list.length)throw Error('empty source');
    const tree=query('rev-parse',commit+'^{tree}').trim();
    const hits=[];
    const cache=new Map();
    function read(cls){
        if(cache.has(cls))return cache.get(cls);
        const matches=list.filter(f=>f.endsWith('/'+cls+'.java'));
        if(matches.length!==1)throw Error('ambiguous class '+cls);
        const value=query('show',commit+':'+matches[0]).replaceAll('\r\n','\n');
        cache.set(cls,value);
        return value;
    }
    try{
        const lines=query('grep','-in','research',commit,'--','*.java').trim().split('\n');
        for(const line of lines){
            const [,file,num]=line.match(/^[a-f0-9]+:(.+?\.java):(\d+):/);
            hits.push(file+':'+num);
        }
    }catch(err){if(err.status!==1||err.stderr)throw err;}
    providers[name.toLowerCase()]={commit,tree,javaFiles:list.length,hits,scope:'PROVIDER_STATIC_ONLY'};
    return read;
}
const readers={};
for(const name of ['DynaTech','ExoticGarden','InfinityExpansion','Networks','Supreme'])
    readers[name]=source(name,pins[name.toLowerCase()].commit);
const lib=source('InfinityLib','dfcdfd12c69bc559486488e9f69f3832be976358');
const ie=readers.InfinityExpansion;
function expect(text,needle){
    if(!text.includes(needle))throw Error('missing evidence '+needle);
}
expect(lib('AbstractAddon'),'new NamespacedKey(instance(), s)');
expect(ie('InfinityExpansion'),'getBoolean("balance-options.enable-researches")');
const cfg=fs.readFileSync(config);
function option(section,key){
    const parts=cfg.toString().replaceAll('\r\n','\n').split(/^(?=[A-Za-z])/m).filter(s=>s.startsWith(section+':'));
    if(parts.length!==1)throw Error('config section');
    const rows=parts[0].split('\n').filter(line=>line.startsWith('  '+key+':'));
    if(rows.length!==1)throw Error('config value '+key);
    return rows[0].split(':')[1].trim();
}
const enabled=option('balance-options','enable-researches');
if(!['true','false'].includes(enabled))throw Error('research switch');
const settings={sha256:digest(cfg),key:'balance-options.enable-researches',value:enabled==='true',
    interval:Number(option('mob-simulation-options','ticks-per-output')),multiplier:Number(option('mob-simulation-options','xp-multiplier'))};
const src=ie('Researches');
const base=Number(src.match(/FIRST_RESEARCH_ID = (\d+);/)[1]);
expect(src,'new Research(InfinityExpansion.createKey(key), FIRST_RESEARCH_ID + id, name, cost)');
expect(ie('Oscillator'),'"QUARRY_OSCILLATOR_" + material.name()');
expect(ie('MobDataCard'),'name.toUpperCase(Locale.ROOT).replace(" ", "_") + "_DATA_CARD"');
function card(name){return name.toUpperCase().replaceAll(' ','_')+'_DATA_CARD';}
function resolve(symbol){
    const [cls,field]=symbol.split('.');
    const lines=ie(cls).split('\n');
    const index=lines.findIndex(s=>s.includes(' SlimefunItemStack '+field+' = '));
    if(index<0)throw Error(symbol);
    const line=lines[index];
    let id=line.match(/new SlimefunItemStack\("([A-Z0-9_]+)"/)?.[1];
    const mob=line.match(/MobDataCard.create\("([^"]+)"/);
    if(mob)id=card(mob[1]);
    const ore=line.match(/Oscillator.create\(MaterialCompat.safe\(XMaterial\.(\w+)\)/);
    if(ore)id='QUARRY_OSCILLATOR_'+ore[1];
    if(!id)throw Error(symbol);
    return {symbol,item:'slimefun:'+id,line:index+1};
}
for(const m of src.matchAll(/create\((\d+), "(\w+)", "[^"]+", (\d+),([\s\S]*?)\);/g)){
    groups.push({id:'infinityexpansion:'+m[2],numericId:base+Number(m[1]),value:Number(m[3]),
        source:'Researches.java:'+src.slice(0,m.index).split('\n').length,
        members:m[4].split(',').map(s=>resolve(s.trim()))});
}
if(groups.length!==24)throw Error('research count');
const eg=readers.ExoticGarden('ExoticGarden');
const kitchen=eg.match(/new Research\(new NamespacedKey\(this, "(\w+)"\), (\d+), "Kitchen", (\d+)\);\s+kitchenResearch.addItems\(kitchen\);\s+kitchenResearch.register\(\);/);
expect(readers.ExoticGarden('Kitchen'),'"KITCHEN"');
groups.push({id:'exoticgarden:'+kitchen[1],numericId:Number(kitchen[2]),value:Number(kitchen[3]),
    source:'ExoticGarden.java:407-411',members:[{item:'slimefun:KITCHEN',symbol:'kitchen',line:407}]});
for(const m of ie('MobDataTier').matchAll(/^    ([A-Z_]+)\((\d+), (\d+),/gm))tiers[m[1]]={xp:Number(m[2]),energy:Number(m[3])};
for(const m of ie('MobData').matchAll(/MobDataCard.create\("([^"]+)", MobDataTier\.(\w+)\)/g))cards[card(m[1])]=m[2];
for(const m of readers.DynaTech('DynaTechItemsSetup').matchAll(/new MobDataCard\("([^"]+)", MobDataTier\.(\w+)/g))cards[card(m[1])]=m[2];
expect(ie('MobDataTier'),'(int) (xp * MobSimulationChamber.XP_MULTIPLIER)');
expect(ie('MobSimulationChamber'),'xp + card.tier.xp');
expect(ie('MobData'),'CHAMBER_ENERGY = 150;');
fs.writeFileSync(output,JSON.stringify({providers,groups,settings,tiers,cards},null,2)+'\n',{flag:'wx'});
console.log(groups.length,groups.flatMap(g=>g.members).length,Object.keys(cards).length);
