'use strict';
const assert = require('node:assert/strict');
const recipes = {
    ELECTRIC_FURNACE: [1,{FURNACE:1,GILDED_IRON:4,HEATING_COIL:1,ELECTRIC_MOTOR:1}],
    CLOTH: [8,{WHITE_WOOL:1}],
    ELECTRIC_MOTOR: [1,{COPPER_WIRE:6,ELECTRO_MAGNET:1}]
};
function distribution(values) {
    values.sort((a,b)=>a-b);
    return {n:values.length,min:values[0],median:(values[(values.length-1)>>1]+values[values.length>>1])/2,max:values.at(-1)};
}
function analyze({interval,epoch,samples,version,sf}) {
    assert.equal(interval,10);
    assert.ok(Number.isInteger(epoch) && epoch>0);
    const lanes=Object.groupBy(samples,x=>x.lane);
    assert.equal(Object.keys(lanes).length,22);
    const expected=['CLOTH:clock:0'];
    for(const recipe of Object.keys(recipes))
        for(const p of recipe==='ELECTRIC_FURNACE'?[0,1,2,3,4,5,6,7,8,9]:[0,3,6,9])
            expected.push([recipe,'normal',p].join(':'));
    for(const m of ['missing','low','full'])expected.push('ELECTRIC_FURNACE:'+m+':0');
    const rows=[];
    for(const [key,list] of Object.entries(lanes)){
        const [feed]=list, {mode,phase,recipe}=feed;
        assert.equal([recipe,mode,phase].join(':'),expected[key]);
        const clock=mode==='clock', blocked=!clock && mode!=='normal';
        const [qty,input]=recipes[recipe];
        const events=[];
        let prev,restored=false,refills=0;
        for(const x of list) {
            assert.equal([x.recipe,x.mode,x.phase].join(':'),expected[key]);
            assert.ok(Number.isSafeInteger(x.ns)&&x.ns>=0);
            if(!prev){
                assert.equal(x.action,'feed');
                assert.equal(x.j,mode==='low'?15:64);
                if(!clock)assert.equal(x.mc,epoch+phase);
            } else {
                assert.ok(x.ns>prev.ns);
                if(x.action==='read'){
                    assert.equal(x.mc,prev.mc+1);
                    const delta=(x.items[recipe]||0)-(prev.items[recipe]||0);
                    assert.ok(delta===0||delta===qty,'batch');
                    assert.equal(prev.j-x.j,delta?16:0,'debit');
                    if(delta){
                        assert.ok(!blocked||restored);
                        events.push({mc:x.mc,ns:x.ns,j:prev.j-x.j});
                    }
                } else {
                    assert.equal(x.mc,prev.mc);
                    assert.equal(prev.action,'read');
                    assert.equal(x.j,64);
                    if(x.action==='restore'){
                        assert.ok(blocked&&!restored);
                        assert.equal(x.mc,epoch+55);
                        restored=true;
                    } else {
                        assert.equal(x.action,'refill');
                        assert.equal(prev.j,0);
                        refills++;
                    }
                }
            }
            const contents={};
            for(const [id,n] of Object.entries(input))
                if(events.length<8 && !(mode==='missing'&&!restored&&id==='FURNACE'))contents[id]=n*(8-events.length);
            if(events.length)contents[recipe]=qty*events.length;
            if(mode==='full'&&!restored){
                assert.equal(x.empty,-1);
                contents.STONE=(27-Object.keys(input).length)*64;
            }
            assert.deepEqual(x.items,contents,'inventory');
            prev=x;
        }
        assert.equal(prev.mc,clock?epoch:epoch+150);
        assert.equal(events.length,clock?1:8);
        if(clock){assert.equal(events[0].mc,epoch);continue;}
        assert.equal(refills,2);
        const base=blocked?list.find(x=>x.action==='restore'):feed;
        const delay=(a,b)=>({mc:b.mc-a.mc,ms:(b.ns-a.ns)/1e6});
        const first=delay(base,events[0]);
        const gaps=events.slice(1).map((x,i)=>delay(events[i],x));
        rows.push({recipe,mode,phase,first,gaps,events});
    }
    const summary={};
    for(const [name,group] of Object.entries(Object.groupBy(rows.filter(x=>x.mode==='normal'),x=>x.recipe))){
        const gaps=group.flatMap(x=>x.gaps);
        summary[name]={firstMC:distribution(group.map(x=>x.first.mc)),firstMs:distribution(group.map(x=>x.first.ms)),
            steadyMC:distribution(gaps.map(x=>x.mc)),steadyMs:distribution(gaps.map(x=>x.ms))};
    }
    return {version,sf,interval,epoch,summary,successes:rows.flatMap(x=>x.events).length,rows};
}
module.exports={analyze,recipes};
if(require.main===module)console.log(JSON.stringify(analyze(JSON.parse(require('node:fs').readFileSync(process.argv[2]))),null,2));
