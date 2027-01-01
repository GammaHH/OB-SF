'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const reader = require('../../BIO engine/BIO 相關模組/搜尋介面模塊/bio_reader_v4.js');
const {bioMetrics,bioCapacity} = require('../../BIO engine/SF5-MET/contract.cjs');
const {previewSemanticHash} = require('../../BIO engine/scripts/lib/bio-publication.cjs');
const doc = (lines=[], device=[]) => ['---','type: sf-item','id: X','---',...device,
    '# 合成/取得','### 常規','##### SF5-原版','<!-- preferred -->','- (Machine:: [[M]])',
    '    - [item:: [[A]]] (qty:: 8)',...lines,'    - [output:: 4]',
    '- (Machine:: [[N]])','    - [item:: [[B]]] (qty:: 2)','    - [output:: 1]',''].join('\n');
const line = (key,value) => (key==='capacity'?'':'    ')+'- ['+key+':: '+reader.bioFields[key].label+'] '+value;
const make = (key,values) => key==='capacity'?doc([],values):doc(values);
const read = (p,k) => k==='capacity'?p.capacity:p.recipes[0][k];

for(const key of ['tick','energy','capacity']) {
    test('V5.5 '+key+' numeric round trip, states and scope',()=>{
        const plain=reader.parseBIO(doc());
        assert.equal(read(plain,key),undefined);
        const hashes=new Set();
        for(const token of ['16000000','1.6e7','1.6E7','+1.6e+7','16000000.00']){
            const body=make(key,[line(key,'(qty:: '+token+')')]);
            hashes.add(previewSemanticHash(body));
            const p=reader.parseBIO(body);
            assert.deepEqual(p.diagnostics,[]);
            assert.equal(p.bioSchemaVersion,'5.5');
            assert.deepEqual(read(p,key),{qty:16000000});
            assert.equal(p.recipes[1][key],undefined);
            if(key==='capacity') assert.equal(p.recipes[0].capacity,undefined);
            else assert.equal(p[key],undefined);
            assert.equal(reader.sourceRouteKey(p.recipes[0]),reader.sourceRouteKey(plain.recipes[0]));
            assert.equal(p.recipes[0].preferred,true);
            assert.equal(p.recipes[0].output,4);
        }
        assert.equal(hashes.size,1);
        for(const value of [{qty:0},{qty:0.125},{state:'UNKNOWN'},{state:'NOT_APPLICABLE'}]){
            const body=make(key,[reader.formatBioMetric(key,value)]);
            hashes.add(previewSemanticHash(body));
            assert.deepEqual(read(reader.parseBIO(body),key),value);
        }
        assert.equal(hashes.size,5);
    });
    test('V5.5 '+key+' rejects invalid numbers, states and duplicate fields',()=>{
        for(const token of ['NaN','Infinity','+Infinity','-Infinity','1e309','1e-999','1e','1e+','e3','1e2.1',
            '0x20','1,000','--2','1 2','','UNKNOWN','NOT_APPLICABLE',...(key==='energy'?[]:['-1','-1e-3'])]){
            assert.ok(reader.parseBIO(make(key,[line(key,'(qty:: '+token+')')])).diagnostics.length,token);
        }
        const zero=line(key,'(qty:: 0)');
        for(const lines of [[zero,zero],[zero+' [state:: UNKNOWN]'],[line(key,'[state:: BROKEN]')],[line(key,'')]])
            assert.ok(reader.parseBIO(make(key,lines)).diagnostics.length);
    });
}
test('V5.5 energy sign, device isolation, external acquisition',()=>{
    for(const token of ['-1.25e2','+1.25E2'])
        assert.equal(reader.parseBIO(doc([line('energy','(qty:: '+token+')')])).recipes[0].energy.qty,Number(token));
    assert.ok(reader.parseBIO(doc(['    '+line('capacity','(qty:: 1)')])).diagnostics.length);
    assert.ok(reader.parseBIO(doc([],[line('tick','(qty:: 3)')])).diagnostics.length);
    const external=reader.parseBIO('### 外部取得\n'+line('capacity','(qty:: 1.6E7)')+'\n- 採集：手動。\n');
    assert.equal(external.recipes.length,1);
    assert.equal(external.capacity.qty,16000000);
});
test('V5.5 no fixed conversion for callbacks, conditional delays, uncertain capacity or disagreeing routes',()=>{
    assert.deepEqual(bioMetrics([{metrics:{progressTicks:20,evidence:'x'}}]).tick,{state:'UNKNOWN'});
    const manual=n=>({metrics:{delayMCTicks:n,energy:'NOT_APPLICABLE',evidence:'fixture'}});
    const unknown={state:'UNKNOWN'};
    assert.deepEqual(bioMetrics([manual(0)]),{tick:{qty:0},energy:{state:'NOT_APPLICABLE'}});
    assert.deepEqual(bioMetrics([manual(60),manual(0)]).tick,unknown);
    assert.deepEqual(bioMetrics([{metrics:{...manual(60).metrics,overflowDelayMCTicks:0}}]).tick,unknown);
    assert.deepEqual(bioMetrics([{metrics:{progressTicks:4,batchJ:9,cycleMCTicks:60}}]),{tick:unknown,energy:unknown});
    assert.deepEqual(bioCapacity({capacity:123,effective:null,settingsOrigin:'ISOLATED_FIRST_START'}),unknown);
});

test('HH enhanced autocrafter applies full load to selected and selection-exception routes only',()=>{
    const api=require('../../BIO engine/SF5-MET/contract.cjs');
    const {db,cases}=require('./autocraft-fixture.json');
    const expected={tick:{qty:10},energy:{qty:-32}};
    const unknown={tick:{state:'UNKNOWN'},energy:{state:'UNKNOWN'}};
    assert.deepEqual(cases.map(c=>c.id),['minecraft:enchanted_golden_apple','slimefun:CLOTH','slimefun:ELECTRIC_FURNACE']);
    assert.equal(Object.keys(require('../../BIO engine/SF5-MET/autocraft/approved.json')).length,210);
    for(const {id,recipe} of cases){
        const row=api.normalize(id,recipe,db.machines,db);
        assert.deepEqual(bioMetrics([row],db),expected);
        assert.equal(row.gate,'HOLD');
        assert.equal(row.metrics.batchJ,16);
        assert.equal(row.metrics.successfulInvocation,true);
        assert.equal(row.outputs[0].qty,recipe.output);
        assert.match(api.bioSummary(row,db.machines[row.machineId],db),/滿載連續生產/);
        for(const mutate of [
            r=>r.recipeId='recipe-unreviewed',
            r=>r.source.commit='other',
            r=>r.outputs[0].qty++,
            r=>r.metrics.batchJ=32,
            r=>r.metrics.cycleTicks=2,
            r=>r.metrics.condition='custom',
            r=>r.metrics.delayMCTicks=20,
            r=>r.metrics.successfulInvocation=false,
            r=>r.model='DIRECT_CORE',
            r=>r.gate='READY',
            (r,d)=>d.config='other',
            (r,d)=>d.machines[r.machineId].intervalMC=20,
            (r,d)=>d.machines[r.machineId].enabled=false,
            (r,d)=>{const m=d.machines[r.machineId];m.consumption=32;r.machineHash=api.digest(JSON.stringify(m));}
        ]){
            const copy=structuredClone(row), data=structuredClone(db);
            mutate(copy,data);
            assert.deepEqual(bioMetrics([copy],data),unknown);
        }
        for(const machineId of ['slimefun:VANILLA_AUTO_CRAFTER','slimefun:ARMOR_AUTO_CRAFTER'])
            assert.deepEqual(bioMetrics([{...row,machineId}],db),unknown);
        const changed=structuredClone(recipe);
        changed.ingredients[0].qty++;
        assert.deepEqual(bioMetrics([api.normalize(id,changed,db.machines,db)],db),unknown);
        assert.deepEqual(bioMetrics([row]),unknown);
    }
});

test('HH enhanced autocrafter rejects a same-size substitution in the approved manifest',()=>{
    const contract=require.resolve('../../BIO engine/SF5-MET/contract.cjs');
    const manifest=require.resolve('../../BIO engine/SF5-MET/autocraft/approved.json');
    const {db,cases}=require('./autocraft-fixture.json');
    const {id,recipe}=cases[0];
    const original=require(manifest);
    const tampered=structuredClone(original);
    tampered[recipe.recipeId][0]='0'.repeat(64);
    const cached=require.cache[contract];
    try {
        delete require.cache[contract];
        require.cache[manifest].exports=tampered;
        const fresh=require(contract);
        assert.throws(()=>fresh.normalize(id,recipe,db.machines,db),/MET autocraft manifest drift/);
    } finally {
        require.cache[manifest].exports=original;
        require.cache[contract]=cached;
    }
});
