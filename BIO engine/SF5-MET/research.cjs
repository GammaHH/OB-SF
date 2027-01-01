'use strict';
const {digest}=require('./contract.cjs');
const pinned='5b2e74dbefc8a3d883c2c2607ae98c7e8d9baf1c8aaea09ce784ba422ca13fac';
function cost(value,unit,evidence) {
    if(!Number.isSafeInteger(value)||value<0||!evidence||
       !/^(XP_LEVEL|XP_POINTS|[a-z0-9_.-]+:[a-z0-9_.-]+)$/.test(unit)) throw Error('invalid research cost');
    return {value,unit,evidence};
}
function researchId(namespace,key) {
    if(!/^[a-z0-9_.-]+$/.test(namespace)||!/^[a-z0-9_./-]+$/.test(key)) throw Error('invalid research identity');
    return namespace+':'+key;
}
function research(bytes,doc,snapshot) {
    if (digest(bytes)!==pinned || doc.astSHA256!==pinned ||
        doc.source.commit!=='3d284a62778991708f69274e4830c464e4aa8589' ||
        snapshot.sf5Commit!==doc.source.commit) throw Error('unbound AST');
    const ast=JSON.parse(bytes);
    const cls=ast.classes.find(c=>c.name==='ResearchSetup' &&
        c.package==='io.github.thebusybiscuit.slimefun5.implementation.setup');
    const calls=cls.methods.find(m=>m.name==='setupResearches').controlFlow.statements;
    const definitions=Object.groupBy(doc.itemDefinitions,i=>i.constant);
    const runtime=Object.groupBy(snapshot.items.filter(i=>i.addon==='Slimefun'&&i.enabled),i=>i.id);
    const groups={},byItem={},history={},unresolved=[];
    function bind(group,item,method) {
        const id=group.id, prior=byItem[item]?.[0];
        if(prior===id) return;
        if(prior) groups[prior].items=groups[prior].items.filter(v=>v!==item);
        (history[item]??=[]).push({id,method});
        byItem[item]=[id];
        group.items.push(item);
    }
    for(const stmt of calls) {
        const call=stmt.expression;
        if(call?.kind!=='call'||call.name!=='register'||call.receiver!=null) continue;
        const [key,num,name,levels,...members]=call.args;
        const id=researchId('slimefun',key.value);
        if (![key,num,name,levels].every(x=>x.kind==='literal') || groups[id]) throw Error('unsupported research header');
        const group=groups[id]={id,numericId:num.value,registered:cost(levels.value,'XP_LEVEL',stmt.source),
            effective:null,observed:null,status:'STATIC_PROVEN',source:stmt.source,items:[]};
        for(const member of members) {
            const match=member.kind==='ref' && /^SlimefunItems\.([A-Z0-9_]+)$/.exec(member.name);
            const defs=match && definitions[match[1]];
            if(defs?.length===1) bind(group,defs[0].id,'ITEM_STACK');
            else if(member.literalType==='STRING_LITERAL' && runtime[member.value]?.length===1)
                bind(group,'slimefun:'+member.value,'GET_BY_ID');
            else if(id==='slimefun:ender_talismans' && member.kind==='array' && member.type==='String' &&
                member.dimensions?.[0]?.value===0) {
                group.lateBinding='Talisman.java:145-151';
                const variants=snapshot.items.filter(i=>i.enabled&&i.addon==='Slimefun' &&
                    i.className==='io.github.thebusybiscuit.slimefun5.implementation.items.magical.talismans.EnderTalisman');
                if(!variants.length) unresolved.push({id,member});
                for(const v of variants) bind(group,'slimefun:'+v.id,'LOAD_IF_ENABLED');
            } else unresolved.push({id,member});
        }
    }
    return {astSHA256:pinned,commit:doc.source.commit,groups,byItem,history,unresolved};
}
function indexStorage(r){
    const groups=Object.values(r.groups);
    if(!groups.every(g=>Number.isSafeInteger(g.numericId)))throw Error('numeric research identity');
    r.storageAliases=Object.values(Object.groupBy(groups,g=>g.numericId)).filter(a=>a.length>1)
        .map(a=>({numericId:a[0].numericId,ids:a.map(g=>g.id),onReload:'ALL_REGISTERED_WITH_SAME_ID',
            evidence:'JdbcStorage.java:127-137,298 / LegacyStorage.java:49-55,120-134',gate:'HOLD'}));
    for(const alias of r.storageAliases)for(const id of alias.ids)r.groups[id].storageAlias=alias;
}
function reload(r,storedIds,registeredKeys){
    const stored=new Set(storedIds);
    if(![...stored].every(Number.isSafeInteger)||!registeredKeys.every(id=>r.groups[id]))throw Error('storage identity');
    return [...new Set(registeredKeys)].filter(id=>stored.has(r.groups[id].numericId));
}
function resolve(registry,targets,settings){
    const unique=new Map(),bindings=[];
    for(const target of new Set(targets)){
        const id=registry.history[target]?.at(-1)?.id;
        const g=registry.groups[id],config=settings?.groups?.[id];
        if(!id||g?.id!==id||!g.items?.includes(target)||registry.byItem[target]?.length!==1||
            registry.byItem[target][0]!==id||!settings?.evidence||typeof settings.enabled!=='boolean'||
            (settings.enabled&&typeof config?.enabled!=='boolean')){
            bindings.push({target,id,state:'UNKNOWN'});
            continue;
        }
        const enabled=settings.enabled&&config.enabled;
        if(enabled&&g.storageAlias){bindings.push({target,id,state:'STORAGE_ALIAS',alias:g.storageAlias});continue;}
        bindings.push({target,id,state:enabled?'BOUND':'DISABLED',evidence:settings.evidence});
        if(enabled)unique.set(id,{id,registered:g.registered,
            effective:cost(config.value,config.unit,settings.evidence),observed:g.observed});
    }
    return {bindings,costs:[...unique.values()],gate:'HOLD'};
}
module.exports={indexStorage,reload,resolve,research,cost,researchId};
