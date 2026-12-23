const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const reader=require('../../BIO engine/BIO 相關模組/搜尋介面模塊/bio_reader_v4.js');
const report=require('../../BIO engine/BIO 相關模組/搜尋介面模塊/bio_report_v4.js');
const form=require('../../BIO engine/normalized_review_form.js');
const view=require('../../BIO engine/bio_review_decisions_view.js');
const src=fs.readFileSync(path.resolve(__dirname,'../../黏液科技DB 搜尋介面V4.md'),'utf8');
function part(a,b){
    const i=src.indexOf(a),j=src.indexOf(b,i);
    assert.ok(i>=0 && j>i);
    return src.slice(i,j);
}
const code=part('function treeNode(','function truncatedNode(')+
    part('function materialStep(','function renderRecipeControls(');
const route=(name,qty,output)=>({machine:'手動',ingredients:[{name,qty}],output,preferred:true});
const base={external:true,sourceText:'世界採集',ingredients:[],output:1};
async function expand(items,start,amount,stage='',depth=30){
    const pages=new Map(Object.entries(items).map(([name,routes])=>
        [name,{file:{name,path:name},base_material:routes.some(x=>x.external),recipes:routes}]));
    const leaves=[],snap=structuredClone(items);
    const env={bioReaderV4:reader,bioReportsV4:report,analysisWarnings:new Map(),
        getAllowedRecipes:p=>p.recipes,parseResolvedBio:async p=>p,canonicalDisplay:p=>p?.file.name,
        resolveBio:name=>pages.get(name),getBioType:()=>'',registerMachine:async()=>true,
        dependencyWouldCycle:(target,trail)=>reader.dependencyWouldCycle(target.file.path,trail),
        chooseRecipe:(page,p)=>reader.preferredRecipe(p.recipes,stage),
        admitExpansion:async d=>({allowed:d<=depth}),analysisBudget:{check:d=>({allowed:d<=depth})},
        truncatedNode:()=>({truncated:true}),addLeaf:(id,name,type,qty)=>leaves.push([id,qty])};
    vm.runInNewContext(code,env);
    const tree=await env.expandBio(pages.get(start),amount,{});
    assert.deepEqual(items,snap);
    return {tree,leaves};
}
test('V4 amethyst cycle counts rounded batches; neither shared siblings nor stages leak',async()=>{
    const a='紫水晶碎片',b='紫水晶方塊';
    const items={[a]:[route(b,1,4),base,...['early','mid','late'].map((s,i)=>({
        ...route(b,i+2,4),preferred:false,preferredStages:[s]}))],[b]:[route(a,4,1)]};
    for(const [i,stage] of ['','early','mid','late'].entries()){
        const {leaves,tree}=await expand(items,a,5,stage);
        assert.equal(tree.batches,2);
        assert.deepEqual(leaves,[[a,8*(i+1)]]);
        assert.equal(tree.children[0].children[0].acquisition,'世界採集');
    }
    const shared={...route(a,3,2),ingredients:[{name:a,qty:3},{name:a,qty:5}]};
    assert.deepEqual((await expand({X:[shared],[a]:[base]},'X',3)).leaves,[[a,6],[a,10]]);
    const limited=await expand(items,a,5,'',1);
    assert.equal(limited.tree.children[0].children[0].truncated,true);
    assert.deepEqual(limited.leaves,[]);
});
test('V4 cobblestone with interior BASE ends, missing or pending acquisition stays blocked',async()=>{
    const graph={A:[route('鵝卵石',2,1)],鵝卵石:[route('B',1,2),base],B:[route('A',1,1)]};
    assert.deepEqual((await expand(graph,'A',1)).leaves,[['鵝卵石',2]]);
    for(const extra of [[],[{...base,sourceText:'來源待補充'}],[{...base,identityError:'CONFLICT'}]]){
        graph.鵝卵石=[route('B',1,2),...extra];
        const {tree,leaves}=await expand(graph,'A',1);
        assert.equal(tree.children[0].children[0].children[0].cycle,true);
        assert.deepEqual(leaves,[]);
    }
});
test('Base navigation and cancel do not submit. Explicit confirmation reads back the bound target',async()=>{
    const id='slimefun:A',registry={normalizedTargets:{[id]:{name:'甲',recipeId:'R',reviewed:true}}};
    const key='registry',page='BIO-相關介面/BIO Base Material Review.md',nodes=[];
    const app={vault:{adapter:{read:async p=>p===key?JSON.stringify(registry):'renderReviewForm('}},
        workspace:{openLinkText:async()=>{}}};
    const open=async()=>{
        const row=view.decisionRows(registry)[0];
        await view.navigateReview(app,key,registry,row,page);
        form.showReturn(app,{createEl:(tag,opts)=>{const el={tag,...opts,addEventListener(k,fn){this[k]=fn}};
            nodes.push(el);return el}},()=>{});
    };
    const snapshot=structuredClone(registry);
    await open();
    assert.ok(nodes.some(n=>n.text==='確認並保存 BASE'));
    await nodes.find(n=>n.text==='取消並返回決策總覽').click();
    assert.deepEqual(registry,snapshot);
    await open();
    const request=globalThis[Symbol.for('obsf.pendingReviewNavigation')].get(app.vault);
    request.base={text:'世界採集',snapshot:request.snapshot};
    await form.confirmReopen(app,request,null,async(_,__,row,base)=>{
        registry.normalizedTargets[row.target].baseAcquisition={confirmed:true,obtainment:base.text};
        return {reopened:true,status:'ok'};
    });
    assert.equal(view.decisionRows(registry)[0].base,'世界採集');
    assert.equal(registry.normalizedTargets[id].recipeId,'R');
    await assert.rejects(form.confirmReopen(app,request,null),/過期/);
});

test('Cobblestone BASE breaks a material edge without waiving machine or shared ingredient checks',()=>{
    const {inspectPreferredDependencies}=require('../../BIO engine/scripts/lib/bio-dependency-check.cjs');
    const ref=(target,kind='material')=>({kind,references:[{target,label:target}]});
    const graph={cobble:{groups:[ref('compressor','equipment'),ref('stone')]},
        compressor:{groups:[ref('dispenser')]},dispenser:{groups:[ref('cobble')]}};
    const inspect=anchor=>inspectPreferredDependencies('cobble','',id=>graph[id],{canEnd:id=>id===anchor});
    const gap=inspect('cobble');
    assert.equal(gap.ready,false);
    assert.deepEqual(gap.gaps[0].path,['cobble','stone']);
    graph.stone={groups:[]};
    assert.equal(inspect('compressor').ready,false);
    assert.equal(inspect('unknown').witness.equipment,true);
    assert.deepEqual(inspect('cobble').baseFallbacks,['cobble']);
    assert.equal(inspect('cobble').ready,true);
});
