const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../..');
const reader=require('../../BIO engine/BIO 相關模組/搜尋介面模塊/bio_reader_v4.js');
const {parseFrontmatter}=require('../../BIO engine/BIO 相關模組/MC解析器模塊/bio/bio_scanner');
const source=fs.readFileSync(path.join(root,'模板放置處/補充 Preview MET.md'),'utf8');
// Single execution tag. Fallthrough emits the literal suffix, including the final newline.
const [,script,suffix]=source.match(/^<%\*([\s\S]*?)%>(\s*)$/);
const execute=new (Object.getPrototypeOf(async function(){}).constructor)('tp','app','Notice',script+'\nreturn '+JSON.stringify(suffix)+';');
const title='@自動化BIO Preview/mini/範例.preview.md';
const body=['---','type: sf-item','id: DEMO','preview_source: mini','generated_by: obsf-mini-parser','publish_target: SF/範例.md','---',
    '# 合成/取得','### 常規','<!-- preferred -->','- (Machine:: 無/手動)','\t- [item:: [[甲]]] (qty:: 1)','\t- [output:: 2]',
    '- (Machine:: 無/手動)','\t- [item:: [[乙]]] (qty:: 3)','\t- [output:: 1]','### 外部取得','- 採集：測試。',''].join('\r\n');

async function run({text=body,file=title,answers=['energy',1,'-32',true],mutate,cursor=0,selection=0}={}){
    const target={path:file},notices=[],prompts=[];
    let writes=0,insertions=0;
    const offset=pos=>text.split(/\r?\n/).slice(0,pos.line).reduce((v,row)=>v+row.length+(text.includes('\r\n')?2:1),0)+pos.ch;
    const editor={getValue:()=>text,somethingSelected:()=>selection>0,replaceSelection(value){
        text=text.slice(0,cursor)+value+text.slice(cursor+selection);insertions++;
    },replaceRange(value,from,to=from){
        const start=offset(from),end=offset(to);
        if(cursor>=end)cursor+=value.length-(end-start);
        text=text.slice(0,start)+value+text.slice(end);writes++;
    }};
    const app={workspace:{getActiveFile:()=>target,activeEditor:{editor,file:target}},vault:{
        getAbstractFileByPath:f=>f===target.path?target:null,adapter:{read:async f=>fs.readFileSync(path.join(root,f),'utf8')}
    }};
    const tp={config:{target_file:target},obsidian:{parseYaml:yaml=>parseFrontmatter('---\n'+yaml+'\n---\n')},system:{
        suggester:async(labels,values,_,hint)=>{
            prompts.push([hint,...labels].join(' '));
            const answer=answers.shift();
            if(answer==null)return null;
            if(typeof answer==='number')return values[answer];
            assert.ok(values.includes(answer),'Unexpected menu '+values);
            return answer;
        },
        prompt:async label=>{prompts.push(label);if(mutate)text=mutate(text);return answers.shift();}
    }};
    const output=await execute(tp,app,function(message){notices.push(message)});
    if(output!=null)editor.replaceSelection(output);
    return {text,writes,insertions,prompts,notices,parsed:reader.parseBIO(text,parseFrontmatter(text),{isolatedPreview:true})};
}

module.exports={run,body};
