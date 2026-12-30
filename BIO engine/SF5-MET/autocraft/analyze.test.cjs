'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {analyze,recipes}=require('./analyze.cjs');
function synthetic(){
    const samples=[],epoch=100;
    let lane=0;
    function add(recipe,mode,phase) {
        const [qty,input]=recipes[recipe];
        const clock=mode==='clock',control=!clock&&mode!=='normal';
        let j=mode==='low'?15:64,done=0,restored=false;
        const start=clock?90:epoch+phase;
        for(let mc=start;mc<=(clock?100:250);mc++){
            function log(action){
                const items={};
                if(done<8)for(const [id,n] of Object.entries(input))
                    if(restored||mode!=='missing'||id!=='FURNACE')items[id]=(8-done)*n;
                if(done)items[recipe]=done*qty;
                const full=mode==='full'&&!restored;
                if(full)items.STONE=23*64;
                samples.push({lane,mc,ns:mc*50000000+samples.length,j,recipe,mode,phase,items,empty:full?-1:4,action});
            }
            if(mc===start){log('feed');continue;}
            if((!control||restored)&&mc%10===0&&done<8){j-=16;done++;}
            log('read');
            if(control&&mc===155){restored=true;j=64;log('restore');}
            if(!j){j=64;log('refill');}
        }
        lane++;
    }
    add('CLOTH','clock',0);
    for(const recipe of Object.keys(recipes))
        for(let i=0;i<10;i+=recipe==='ELECTRIC_FURNACE'?1:3)add(recipe,'normal',i);
    for(const mode of ['missing','low','full'])add('ELECTRIC_FURNACE',mode,0);
    return {interval:10,epoch,samples};
}
test('phase vs throughput, multi-output and recovery',()=>{
    const {successes,summary}=analyze(synthetic());
    assert.equal(successes,168);
    assert.deepEqual(summary.ELECTRIC_FURNACE.firstMC,{min:1,max:10,median:5.5,n:10});
    assert.equal(summary.CLOTH.steadyMC.median,10);
    assert.equal(summary.ELECTRIC_MOTOR.steadyMs.n,28);
});
for(const [label,mutate] of Object.entries({
    'wrong SF interval':x=>x.interval=1,
    'missing tick':x=>x.samples.splice(20,1),
    'wrong debit':x=>x.samples.find(s=>s.lane===1&&s.mc===110).j++,
    'material lost':x=>x.samples.find(s=>s.mode==='missing').items.GILDED_IRON--,
    'power drift':x=>x.samples.find(s=>s.mode==='low'&&s.mc===130).j--,
    'false full':x=>x.samples.find(s=>s.mode==='full').empty=1,
    'missing phase':x=>x.samples=x.samples.filter(s=>s.lane!==10),
    'missing refill':x=>x.samples=x.samples.filter(s=>s.action!=='refill'),
    'nonmonotonic clock':x=>x.samples[2].ns=0,
    'false batch':x=>x.samples.find(s=>s.lane===11&&s.mc===110).items.CLOTH=1
}))test('reject '+label,()=>{const x=synthetic();mutate(x);assert.throws(()=>analyze(x),assert.AssertionError);});
