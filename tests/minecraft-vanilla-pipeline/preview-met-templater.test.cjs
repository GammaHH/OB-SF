const test=require('node:test');
const assert=require('node:assert/strict');
const reader=require('../../BIO engine/BIO 相關模組/搜尋介面模塊/bio_reader_v4.js');
const {parseFrontmatter}=require('../../BIO engine/BIO 相關模組/MC解析器模塊/bio/bio_scanner');
const {run,body}=require('../fixtures/preview-met-editor.cjs');

for(const [label,options] of [
    ['selected text',{cursor:body.indexOf('甲'),selection:3}],
    ['non Preview',{file:'SF/正式.md'}],
    ['stale document',{mutate:s=>s+'外部修改'}],
    ['cancel',{answers:['energy',1,'-32',null]}],
    ['unchanged value',{text:body.replace('---\r\n# 合成','---\r\n- [capacity:: 儲能] (qty:: 32)\r\n# 合成'),answers:['capacity','32']}]
])test('UAT-R1 F1 Templater leaves no implicit insertion on '+label,async()=>{
    const result=await run(options);
    assert.equal(result.writes,0);
    assert.equal(result.insertions,0);
    assert.equal(result.text,options.mutate?options.mutate(body):options.text||body);
});

for(const cursor of [0,body.indexOf('乙')])test('UAT-R1 F1 Templater preserves frontmatter and materials at cursor '+cursor,async()=>{
    const result=await run({cursor});
    assert.equal(result.writes,1);
    assert.equal(result.insertions,0);
    assert.equal(result.text.replace('\t- [energy:: 能量] (qty:: -32)\r\n',''),body);
    assert.deepEqual(result.parsed.recipes.slice(0,2).map(r=>r.ingredients.map(i=>i.name)),[['甲'],['乙']]);
});

test('MET Templater uses the selected recipe, replaces once and keeps independent device scope',async()=>{
    const a=await run();
    assert.equal(a.writes,1,a.notices.join());
    assert.match(a.prompts[1],/甲.*乙/);
    assert.doesNotMatch(a.prompts[1],/外部取得/);
    assert.match(a.prompts.join(),/新增.*J\/s/);
    assert.equal(a.parsed.recipes[0].energy,undefined);
    assert.deepEqual(a.parsed.recipes[1].energy,{qty:-32});
    const b=await run({text:a.text,answers:['energy',1,'2.5',true]});
    assert.match(b.prompts.join(),/修改.*-32/);
    assert.equal(b.parsed.recipes[1].energy.qty,2.5);
    assert.equal(b.text.match(/\[energy::/g).length,1);
    const c=await run({text:b.text,answers:['tick',0,'1e1',true]});
    assert.equal(c.parsed.recipes[0].tick.qty,10);
    assert.equal(c.parsed.recipes[1].tick,undefined);
    const d=await run({text:c.text,answers:['capacity','64',true]});
    assert.equal(d.parsed.capacity.qty,64);
    assert.ok(d.text.indexOf('[capacity::')<d.text.indexOf('# 合成/取得'));
    assert.doesNotMatch(d.text,/(?<!\r)\n/);
    assert.deepEqual(d.parsed.diagnostics,[]);
    assert.equal(d.text.replace(/^[\t ]*- \[(?:capacity|energy|tick)::.*\r\n/gm,''),body);
    assert.match(d.notices.join(),/SCAN/);
});

test('MET Templater cancels at each prompt and refuses stale edits, malformed values or duplicate fields',async()=>{
    for(const answers of [[null],['tick',null],['tick',0,null],['energy',1,'-16',null],['capacity','1',false],
        ['tick',1,'-3'],['capacity','0'],['energy',0,'UNKNOWN'],['energy',0,'1e999'],['tick',1,'3 J']]){
        const a=await run({answers});
        assert.equal(a.writes,0);assert.equal(a.text,body);
    }
    const stale=await run({mutate:s=>s+'外部修改'});
    assert.equal(stale.writes,0);assert.equal(stale.text,body+'外部修改');
    const duplicate=body.replace('# 合成/取得','- [capacity:: 儲能] (qty:: 1)\n- [capacity:: 儲能] (qty:: 2)\n# 合成/取得');
    assert.equal((await run({text:duplicate,answers:['capacity','9',true]})).writes,0);
});

test('MET Templater requires an actual item Preview and preserves frontmatter and route evidence',async()=>{
    for(const file of ['SF/範例.md','SF/範例.preview.md','@自動化BIO Preview/mini/../../SF/範例.preview.md',
        '@自動化BIO Preview/mini/範例.md','@自動化BIO Preview/plugin/範例.preview.md','@自動化BIO Preview/standalone/範例.preview.md',
        '@自動化BIO Preview/mini/..\\SF\\範例.preview.md']){
        const result=await run({file});assert.equal(result.writes,0,file);assert.match(result.notices.join(),/Preview/);
    }
    assert.equal((await run({text:body.replace('sf-item','mc-tag')})).writes,0);
    const plugin=body.replace('preview_source: mini','preview_source: plugin').replace('obsf-mini-parser','obsf-normalized-generator')
        .replace('publish_target:','preview_evidence: demo-隔離審查.json\r\npublish_target:');
    const a=await run({text:plugin,file:'@自動化BIO Preview/plugin/範例-隔離審查.preview.md'});
    assert.equal(a.writes,1);
    assert.deepEqual(parseFrontmatter(a.text),parseFrontmatter(plugin));
    assert.deepEqual(a.parsed.recipes.map(reader.sourceRouteKey),reader.parseBIO(plugin).recipes.map(reader.sourceRouteKey));
    const old=body.replace('sf-item','mc-item').replace('preview_source: mini','preview_source: batch');
    assert.equal((await run({text:old,file:'MC-自動化BIO/preview/batch/demo/物品.preview.md'})).writes,1);
});
