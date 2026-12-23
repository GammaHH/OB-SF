const fieldLabels = { name: '中文名稱', folder: '正式資料夾', obtainment: '外部取得說明' };
const recipeLine = /^- \[([ xX])\] (.+) <!-- obsf:normalized-recipe ([A-Za-z0-9_-]+) -->[ \t]*$/;
const scopeLevelToken = / <!-- obsf:evidence-scope-level (registration-only|unrecognized) -->$/;
const externalLine = /^- \[([ xX])\] .*<!-- obsf:normalized-external -->[ \t]*$/;
const externalRoute = ':external';
const activeReviewPath = 'BIO-相關介面/BIO Recipe Review.md';
const stageLabels = { early: '前期預設', mid: '中期預設', late: '後期預設' };
const stageField = /^- (前期預設|中期預設|後期預設)：(.*)$/;
const reviewStatePath = '開發資料/review/bio-normalized-review.json';
const runningReviews = globalThis[Symbol.for('obsf.normalizedReviewRuns')] ??= new WeakMap();
const preferredFields = ['通用預設處理', '既有正式 BIO', '既有 BIO SHA256'];

function readPreferredUpdate(body) {
    const values = preferredFields.map(label => {
        const rows = body.split(/\r?\n/).filter(line => line.startsWith('- ' + label + '：'));
        if (rows.length > 1) throw new Error('通用預設欄位重複：' + label);
        return rows[0]?.slice(('- ' + label + '：').length).trim();
    });
    if (values.every(value => value === undefined)) return undefined;
    const [mode, path, sha256] = values;
    if (!['preserve', 'replace'].includes(mode) || !path || /[<>\r\n]/.test(path) || !/^[a-f0-9]{64}$/.test(sha256 || ''))
        throw new Error('既有 BIO 通用預設設定不完整');
    return { mode, path, sha256 };
}

function preferredUpdateLines(update) {
    return update ? ['- 通用預設處理：' + update.mode, '- 既有正式 BIO：' + update.path, '- 既有 BIO SHA256：' + update.sha256] : [];
}

function readStageRoutes(body) {
    const stages = {};
    const seen = new Set();
    const labels = Object.entries(stageLabels);
    for (const line of body.split(/\r?\n/)) {
        const match = line.match(stageField);
        if (!match) continue;
        const [, label, value] = match;
        const [stage] = labels.find(([, text]) => text === label);
        if (seen.has(stage)) throw new Error('階段預設欄位重複：' + label);
        seen.add(stage);
        if (value.trim()) stages[stage] = value.trim();
    }
    return stages;
}

function stageRouteLines(stages = {}) {
    return Object.entries(stageLabels).filter(([stage]) => stages[stage])
        .map(([stage, label]) => '- ' + label + '：' + stages[stage]);
}

function reviewFormBlock(providerId) {
    return [
        '```dataviewjs',
        'const helper = { exports: {} };',
        "new Function('module', await app.vault.adapter.read('BIO engine/normalized_review_form.js'))(helper);",
        'await helper.exports.renderReviewForm(app, dv, ' + JSON.stringify(providerId) + ', typeof require === "function" ? require : undefined);',
        '```'
    ];
}

function readDraft(text) {
    const fingerprint = text.match(/^(?:\uFEFF)?---\r?\n([\s\S]*?)^---\r?$/m)?.[1]
        .match(/^sourceFingerprint: (sha256:[a-f0-9]+)\r?$/m)?.[1];
    const starts = [...text.matchAll(/^<!-- obsf:normalized-item ([A-Za-z0-9_-]+) -->\r?$/gm)];
    const start = starts[0];
    const end = text.indexOf('<!-- obsf:normalized-item-end -->', start?.index);
    if (!fingerprint || starts.length !== 1 || end < start.index) throw new Error('找不到目前的單筆 Normalized Review');
    const block = text.slice(start.index, end);
    const lines = block.split(/\r?\n/);
    const fields = {};
    for (const [key, label] of Object.entries(fieldLabels)) {
        const prefix = '- ' + label + '：';
        const rows = lines.filter(line => line.startsWith(prefix));
        if (rows.length !== 1) throw new Error('審核欄位缺失或重複：' + label);
        fields[key] = rows[0].slice(prefix.length).trim();
    }
    const recipes = [];
    let recipe;
    for (const line of lines) {
        const match = line.match(recipeLine);
        if (match) {
            const [, checked, label, id] = match;
            recipe = { id, label: label.replaceAll('`', ''), checked: checked !== ' ' };
            recipes.push(recipe);
        } else if (recipe && line.startsWith('  - 設備：')) {
            recipe.machine = line.slice('  - 設備：'.length);
        } else if (recipe && /^  - (宣告的)?證據範圍：/.test(line)) {
            const level = line.match(scopeLevelToken)?.[1];
            recipe.scopeNote = level === 'registration-only' ? '宣告為僅啟動註冊證據，配方選擇／材料消耗／輸出交付未驗證' :
                '證據範圍無法辨識，視為未驗證';
        } else if (recipe && line.startsWith('  - 材料：')) {
            const output = recipe.label.match(/ → (\d+)$/)?.[1];
            if (output) recipe.materialRoute = line.slice('  - 材料：'.length) + ' → ×' + output;
        }
    }
    const externalRows = lines.map(line => line.match(externalLine)).filter(Boolean);
    if (externalRows.length !== 1 || new Set(recipes.map(recipe => recipe.id)).size !== recipes.length)
        throw new Error('審核路線標記缺失或重複');
    const chosen = recipes.filter(recipe => recipe.checked).map(recipe => recipe.id);
    if (externalRows[0][1] !== ' ') chosen.push(externalRoute);
    const parent=text.split(/^---\r?$/m)[1]?.match(/^p5CandidateParent: (sha256:[a-f0-9]{64})\r?$/m)?.[1];
    return { fingerprint, parent, itemToken: start[1], start: start.index, end, block, fields, recipes, stageRecipeIds: readStageRoutes(block),
        preferredUpdate: readPreferredUpdate(block),
        route: chosen.length === 1 ? chosen[0] : '' };
}

function saveDraft(text, opened, values, roots) {
    const draft = readDraft(text);
    if (draft.parent !== opened.parent || draft.fingerprint !== opened.fingerprint || draft.block !== opened.block)
        throw new Error('審核內容已變更，請重新開啟頁面後再儲存');
    const fields = Object.fromEntries(Object.keys(fieldLabels).map(key => [key, values[key].trim()]));
    if ([...Object.values(fields), values.route].some(value => /[\r\n]/.test(value))) throw new Error('欄位請使用單行文字');
    if (fields.name && (/[\\/:*?"<>|\[\]#]/.test(fields.name) || fields.name.endsWith('.')))
        throw new Error('中文名稱含有無效字元');
    if (/[<>]/.test(fields.obtainment)) throw new Error('外部取得說明含有無效字元');
    if (fields.folder && (/[\\:*?"<>|]/.test(fields.folder) || !roots.some(root => root.folder === fields.folder ||
        (root.recursive && fields.folder.startsWith(root.folder + '/'))) ||
        fields.folder.split('/').some(part => !part || part.startsWith('.'))))
        throw new Error('正式資料夾不在白名單');
    if (values.route && values.route !== externalRoute && !draft.recipes.some(recipe => recipe.id === values.route))
        throw new Error('找不到選定的配方');
    const stageRecipeIds = values.stageRecipeIds ?? draft.stageRecipeIds;
    for (const [stage, id] of Object.entries(stageRecipeIds)) {
        if (!Object.hasOwn(stageLabels, stage) || !draft.recipes.some(recipe => recipe.id === id))
            throw new Error('找不到選定的階段配方：' + id);
    }
    if (values.route === externalRoute && Object.keys(stageRecipeIds).length)
        throw new Error('採用外部取得時請清除階段預設');
    const newline = draft.block.includes('\r\n') ? '\r\n' : '\n';
    const preferredUpdate = values.preferredUpdate ?? draft.preferredUpdate;
    if (preferredUpdate) readPreferredUpdate(preferredUpdateLines(preferredUpdate).join('\n'));

    const block = draft.block.split(/\r?\n/).flatMap(line => {
        if (stageField.test(line) || preferredFields.some(label => line.startsWith('- ' + label + '：'))) return [];
        for (const [key, label] of Object.entries(fieldLabels)) {
            const prefix = '- ' + label + '：';
            if (line.startsWith(prefix)) {
                const field = prefix + fields[key];
                return key === 'obtainment' ? [field, ...preferredUpdateLines(preferredUpdate), ...stageRouteLines(stageRecipeIds)] : field;
            }
        }
        const recipe = line.match(recipeLine);
        if (recipe || externalLine.test(line)) {
            const id = recipe ? recipe[3] : externalRoute;
            return line.replace(/^- \[[ xX]\]/, values.route === id ? '- [x]' : '- [ ]');
        }
        return line;
    }).join(newline);
    return text.slice(0, draft.start) + block + text.slice(draft.end);
}

async function runReviewCLI(app, loadNode, opened, advance, report) {
    if (!loadNode) throw new Error('執行 OB-CLI 需要支援 Node.js 的 Obsidian 桌面版');
    const { execFile } = loadNode('node:child_process');
    const fs = loadNode('node:fs/promises');
    const path = loadNode('node:path');
    const { Buffer } = loadNode('node:buffer');
    const adapter = app.vault.adapter;
    const vault = adapter.getBasePath?.() || adapter.basePath;
    if (!vault) throw new Error('無法取得 Vault 的本機路徑');
    const readState = async () => JSON.parse(await fs.readFile(path.join(vault, reviewStatePath), 'utf8'));
    const state = await readState();
    const verifyState = latest => {
        if (!state.normalized || latest.normalized !== state.normalized || latest.fingerprint !== opened.fingerprint ||
            Buffer.from(latest.current || '', 'utf8').toString('base64url') !== opened.itemToken)
            throw new Error('目前審核目標或來源已變更，請重新開啟審核頁面');
    };
    verifyState(state);
    const logRoot = path.join(vault, '開發資料/logs');
    await fs.mkdir(logRoot, { recursive: true });
    const logDir = await fs.mkdtemp(path.join(logRoot, 'review-form-' + new Date().toISOString().replace(/[:.]/g, '-') + '-'));
    const output = [];
    async function run(action) {
        report([...output, '執行中：review ' + action].join('\n'));
        const { error, stdout, stderr } = await new Promise(resolve => {
            execFile('node.exe', [path.join(vault, 'BIO engine/scripts/ob-cli.cjs'), 'review', action,
                '--normalized=' + state.normalized], { cwd: vault, encoding: 'utf8', windowsHide: true },
            (error, stdout, stderr) => resolve({ error, stdout, stderr }));
        });
        await Promise.all([
            fs.writeFile(path.join(logDir, action + '.stdout.log'), stdout),
            fs.writeFile(path.join(logDir, action + '.stderr.log'), stderr)
        ]);
        output.push('review ' + action + ' · ' + (error ? '退出 ' + (error.code ?? error.signal ?? '未完成') : '退出 0'),
            ...[stdout.trim(), stderr.trim(), error?.code === 'ENOENT' ? '找不到 node.exe，請檢查 Obsidian 啟動環境的 PATH。' : error?.message].filter(Boolean));
        report([...output, '日誌：' + logDir].join('\n'));
        if(error)report(['未完成：請核對決策庫及日誌', ...output,'日誌：'+logDir].join('\n'));
        return !error;
    }
    if (!await run('recalculate') || !advance) return false;
    verifyState(await readState());
    const note = await fs.readFile(path.join(vault, activeReviewPath), 'utf8');
    if (readDraft(note).block !== opened.block) throw new Error('儲存後的草稿已有新編輯，已停止切換');
    if (!await run('next')) return false;
    return (await readState()).current !== state.current;
}

function bindCandidate(opened, id, context, readCandidate) {
    const saved=readCandidate(context,id);
    if (opened.parent!==saved.parent || opened.itemToken!==btoa(id).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'') ||
        !opened.recipes.some(recipe=>recipe.id===saved.recipe)) throw Error('STALE_DECISION');
    return {
        recipe:saved.recipe,
        verify(route) {
            const current=readCandidate(context,id);
            if(route!==saved.recipe || current.revision!==saved.revision || current.recipe!==saved.recipe)
                throw Error('STALE_DECISION');
        }
    };
}

async function runDecisionReopen(app, loadNode, row, base) {
    const { execFile } = loadNode('node:child_process');
    const fs = loadNode('node:fs/promises'), path = loadNode('node:path');
    const root = app.vault.adapter.getBasePath?.() || app.vault.adapter.basePath;
    if (!root) throw new Error('無法取得 Vault 本機路徑');
    const args = [path.join(root, cli), 'review', base ? 'confirm-base' : 'reopen'];
    if(base)args.push('--expected='+loadNode('node:crypto').createHash('sha256').update(base.snapshot).digest('hex'),
        '--obtainment='+base.text);
    if (row.adapter === 'minecraft') args.push(row.id, '--source=minecraft');
    else args.push('--decision-fingerprint=' + row.fingerprint);
    args.push('--target=' + row.target, '--backup-current');
    const logs = path.join(root, '開發資料/logs');
    await fs.mkdir(logs, { recursive: true });
    const log = await fs.mkdtemp(path.join(logs, 'decision-reopen-' + new Date().toISOString().replace(/[:.]/g, '-') + '-'));
    const { error, stdout, stderr } = await new Promise(resolve =>
        execFile('node.exe', args, { cwd: root, encoding: 'utf8', windowsHide: true },
            (error, stdout, stderr) => resolve({ error, stdout, stderr })));
    await Promise.all([fs.writeFile(path.join(log, 'stdout.log'), stdout), fs.writeFile(path.join(log, 'stderr.log'), stderr)]);
    const reopened = row.adapter === 'minecraft' ? /^Reopened (?:Recipe|Base) Decision:/m.test(stdout) :
        stdout.split(/\r?\n/).includes((base ? 'BASE_CONFIRMED: ' : 'REOPENED: ') + row.target);
    return { reopened: reopened && (!error || row.adapter === 'minecraft' && error.code === 3),
        status: [stdout.trim(), stderr.trim(), error?.message, '日誌：' + log].filter(Boolean).join('\n') };
}


async function candidateContext(app,dv,parent,storage=globalThis.localStorage) {
    const adapter=app.vault.adapter;
    const helper={exports:{}};
    new Function('module',await adapter.read('BIO engine/BIO 相關模組/搜尋介面模塊/bio_reader_v4.js'))(helper);
    const reader=helper.exports;
    const base=await reader.loadCatalog(adapter);
    const catalog=parent===undefined || parent===base.parent ? base : await reader.loadCatalog(adapter,parent);
    const vaultKey=adapter.getBasePath?.() || app.vault.getName();
    if(!vaultKey || !storage)throw Error('MISSING_SCOPE');
    function presence(id) {
        const matches=dv.pages().array().filter(p=>!p.preview_manifest &&
            !p.file.path.startsWith('@自動化BIO Preview/') && !/(?:^|\/)preview\//i.test(p.file.path) &&
            reader.pageIdentity(p)===id);
        return matches.length>1?'CONFLICT':matches.length?'PRESENT':'MISSING';
    }
    const log=reader.decisionLog(storage,'obsf:p5:decision:v1:'+vaultKey+':',catalog,
        catalog===base?undefined:base,presence);
    return {log,catalog,presence,canonicalEntry:reader.canonicalEntry};
}

function readCandidate({log,catalog,presence},id) {
    if(!id)throw Error('請先選擇物品');
    const saved=log.read(id);
    if(saved.status)throw Error(saved.status);
    if(!saved.recipe)throw Error('尚未保存候選');
    if(!['PRESENT','MISSING'].includes(presence(id)))throw Error('BIO_CONFLICT');
    if(saved.canonicalId!==id || saved.parent!==catalog.parent ||
        catalog.routes[saved.recipe]?.output!==id)throw Error('STALE_DECISION');
    return saved;
}

function mountDecisions(root,doc,log,catalog,presence,canonicalEntry=require("./BIO 相關模組/搜尋介面模塊/bio_reader_v4.js").canonicalEntry) {
    const panel=doc.createElement('details');
    panel.open=true;
    root.appendChild(panel);
    function el(tag,text='') {
        const x=doc.createElement(tag);x.textContent=text;panel.appendChild(x);return x;
    }
    el('summary','HH 候選選方（本機草稿，與正式 Preferred 分開）');
    const item=el('select'),recipe=el('select'),status=el('p');
    const option=(select,text,value)=>{
        const x=doc.createElement('option');x.textContent=text;x.value=value;select.appendChild(x);
    };
    option(item,'選擇物品','');
    const routes=Object.entries(catalog.routes);
    const title=id=>canonicalEntry(catalog,id)?.display || '待確認';
    for(const id of new Set([...routes,...Object.entries(log.prior?.routes||{})].map(([,v])=>v.output)))option(item,title(id)+' · '+id,id);
    const checks={};
    for(const [field,label] of Object.entries({recipe_review:'配方',identity_review:'物品身分',localization_review:'繁中名稱',display_review:'顯示'})){
        const box=el('input');box.type='checkbox';checks[field]=box;el('span',label+'已核對');
    }
    const ack=el('input');ack.type='checkbox';el('span','確認這次操作（不改正式 BIO）');
    const save=el('button','儲存或修改候選'),revoke=el('button','撤銷候選');
    const migrate=el('button','確認沿用原決策至此候選');
    const resolve=el('button','確認解除 HOLD 並保存重選');
    const preview=el('button','Preview · 讀取已存候選');
    const result=el('pre');
    result.style && (result.style.whiteSpace='pre-wrap');
    const back=el('button','返回修改');
    back.onclick=()=>{result.textContent='';recipe.focus?.()};
    preview.onclick=()=>{
        try {
            const saved=readCandidate({log,catalog,presence},item.value);
            const route=catalog.routes[saved.recipe];
            const name=id=>title(id)+' ['+id+']';
            result.textContent=[
                '候選決策預覽 · 非正式 BIO · 修訂 '+saved.revision,
                name(item.value)+' × '+route.qty, name(route.machine),
                route.inputs.map(x=>name(x.id)+' × '+x.qty).join('、'),saved.recipe,
                '請在 BIO Recipe Review 載入、核對並重新計算，再產生 BIO Preview。'
            ].join('\n');
        } catch(error) { result.textContent='無法預覽 · '+error.message }
    };
    let revision,source,token;
    function refresh() {
        result.textContent='';
        for(const box of Object.values(checks))box.checked=false;
        ack.checked=false;revision=null;source=null;token=null;resolve.disabled=true;migrate.disabled=true;recipe.replaceChildren();option(recipe,'請明確選方','');
        const id=item.value;
        if(!id){status.textContent='尚未選擇物品';return}
        try{
            const saved=log.read(id);
            for(const [rid,r] of routes.filter(([,v])=>v.output===id)){
                const inputs=r.inputs.map(x=>title(x.id)+' × '+x.qty).join('、');
                option(recipe,title(r.machine)+' · '+r.machine+' · '+inputs+' → '+r.qty+' · '+rid,rid);
            }
            if(saved.status){
                const bio=presence(id);
                if(!['MISSING','PRESENT'].includes(bio)){
                    status.textContent='HOLD · BIO '+bio+' · 保留原決策，請先處理身分衝突';
                    return;
                }
                if(saved.status==='MIGRATION_REQUIRED'){
                    source=saved.source;migrate.disabled=false;
                    status.textContent='原決策 '+saved.recipe+' 已核對，請確認沿用 · BIO '+bio;
                }else{
                    token=log.snapshot(id);resolve.disabled=false;
                    status.textContent='HOLD 原決策 '+(saved.recipe||'')+' 保留，請重新選方、核對四項並確認 · BIO '+bio;
                }
                return;
            }
            revision=saved.revision;
            status.textContent=(saved.recipe?'已保存 '+saved.recipe:'未保存')+' · BIO '+presence(id);
        }catch{status.textContent='紀錄無法驗證，保留原資料，請人工確認'}
    }
    function apply(remove) {
        try{
            const id=item.value,rid=remove?null:recipe.value;
            if(id && presence(id)==='CONFLICT')throw Error('身分衝突（BIO CONFLICT）');
            if(!id||!ack.checked||revision===null||(!remove&&!rid))throw Error('請先選擇並勾選確認');
            const row=catalog.routes[rid];
            if(!remove && (!canonicalEntry(catalog,row?.machine)||!row.inputs.every(x=>canonicalEntry(catalog,x.id))))throw Error('身分待確認');
            log.change(id,rid,revision,{item:id,recipe_id:rid,bio_existence:presence(id),
                ...Object.fromEntries(Object.entries(checks).map(([k,x])=>[k,x.checked?'APPROVED':'PENDING']))});
            refresh();
        }catch(e){status.textContent='未儲存，請重新核對 '+(e.message==='STALE_DECISION'?'決策版本過期（STALE_DECISION）':e.message)}
    }
    item.onchange=refresh;recipe.onchange=()=>{ack.checked=false;for(const box of Object.values(checks))box.checked=false};
    resolve.onclick=()=>{
        if(!ack.checked || !token || !recipe.value){
            status.textContent='待確認（HOLD）· 請重新選方並勾選最後確認';
            return;
        }
        try{
            const id=item.value,rid=recipe.value;
            log.resolveHold(id,rid,token,{item:id,recipe_id:rid,
                ...Object.fromEntries(Object.entries(checks).map(([k,x])=>[k,x.checked?'APPROVED':'PENDING']))});
            refresh();
        }catch(e){status.textContent='HOLD 未解除，請重新核對 '+e.message}
    };
    migrate.onclick=()=>{
        if(!ack.checked || !source){status.textContent='待確認（HOLD）· 請勾選最後確認';return;}
        try{log.migrate(item.value,source);refresh()}
        catch{status.textContent='HOLD 遷移未確認，請重新讀取並人工核對 BIO 衝突'}
    };
    save.onclick=()=>apply(false);revoke.onclick=()=>apply(true);refresh();
    return {item,recipe,status,ack,checks,save,revoke,migrate,resolve,preview,result,back};
}
async function previewReviewed(context,id,registry,run) {
    const saved=readCandidate(context,id);
    const decision=registry.normalizedTargets?.[id];
    if(!decision?.reviewed || decision.recipeId!==saved.recipe || !decision.sourcePath)
        throw Error('請先在 BIO Recipe Review 載入此候選並重新計算');
    const output=await run(['preview','--normalized='+decision.sourcePath,'--target='+id,
        '--candidate-recipe='+saved.recipe,'--candidate-parent='+saved.parent]);
    const latest=readCandidate(context,id);
    if(latest.revision!==saved.revision || latest.recipe!==saved.recipe ||
        !output.dryRun || output.fingerprint!==decision.fingerprint ||
        output.reviewedRoutes?.length!==1 || output.reviewedRoutes[0].canonicalId!==id ||
        output.reviewedRoutes[0].recipeId!==saved.recipe)throw Error('STALE_DECISION');
    return output;
}

async function renderCandidates(app,dv,panel,opened,loadNode) {
    try {
        const context=await candidateContext(app,dv,opened.parent);
        const {log,catalog,presence,canonicalEntry}=context;
        panel.createEl('p',{text:'Route Decision · '+Object.keys(catalog.routes).length+' 條 · '+catalog.parent});
        const ui=mountDecisions(panel,panel.ownerDocument,log,catalog,presence,canonicalEntry);
        const current=atob(opened.itemToken.replace(/-/g,'+').replace(/_/g,'/'));
        ui.item.value=current;
        ui.item.onchange();
        const registryPath='BIO-相關介面/BIO Review Decisions.json';
        const generate=panel.createEl('button',{text:'BIO Preview · 預演目前已重新計算的決策'});
        generate.addEventListener('click',async()=>{
            const id=ui.item.value;
            generate.disabled=true;
            ui.result.textContent='核對已審核決策中…';
            try {
                const root=app.vault.adapter.getBasePath?.();
                if(!loadNode || !root)throw Error('請使用桌面版 Obsidian');
                const registry=JSON.parse(await app.vault.adapter.read(registryPath));
                const result=await previewReviewed(context,id,registry,args=>new Promise((resolve,reject)=>{
                    loadNode('node:child_process').execFile('node.exe',[cli,...args],
                        {cwd:root,encoding:'utf8',windowsHide:true},(error,stdout,stderr)=>{
                            if(error)return reject(Error(stderr || error.message));
                            try{ resolve(JSON.parse(stdout)) }catch(e){ reject(e) }
                        });
                }));
                if(ui.item.value!==id)throw Error('STALE_DECISION');
                const route=result.reviewedRoutes[0];
                ui.result.textContent=['BIO Preview · 未寫檔',id,route.recipeId,
                    route.existingPreferred==='preserve'?'保留既有正式 Preferred':'請核對以下預演內容',
                    result.candidatePreview ?? '無需變更既有 BIO'].join('\n');
            } catch(error) { ui.result.textContent='無法預演 · '+error.message }
            finally { generate.disabled=false }
        });
    } catch(error) {
        panel.createEl('p',{text:'無法啟用候選選方 · '+error.message});
    }
}

const pendingReview = globalThis[Symbol.for('obsf.pendingReviewNavigation')] ??= new WeakMap();
const cli = 'BIO engine/scripts/ob-cli.cjs';

async function confirmReopen(app, request, loadNode, execute=runDecisionReopen) {
    const vault=app.vault;
    if(pendingReview.get(vault)!==request)throw Error('決策版本過期');
    const session=runningReviews.get(vault) || {busy:false};
    if(session.busy)throw Error('另一筆審核正在執行');
    runningReviews.set(vault,session);
    session.busy=true;
    try {
        const registry=JSON.parse(await vault.adapter.read(request.registryPath));
        const {row}=request;
        const saved=(row.adapter==='normalized'?registry.normalizedTargets:registry.targets)?.[row.target];
        if(!saved || JSON.stringify(saved)!==request.snapshot || pendingReview.get(vault)!==request)
            throw Error('決策版本過期，請返回決策總覽重新核對');
        const draft=await vault.adapter.read(activeReviewPath);
        if(draft!==request.draft || pendingReview.get(vault)!==request)
            throw Error('審核草稿已變更，請重新核對');
        pendingReview.delete(vault);
        const result=await execute(app,loadNode,row,request.base);
        if(request.base){
            if(!result.reopened)throw Error(result.status);
            const latest=JSON.parse(await vault.adapter.read(request.registryPath)).normalizedTargets[row.target];
            if(latest?.baseAcquisition?.confirmed!==true || latest.baseAcquisition.obtainment!==request.base.text)
                throw Error('BASE 讀回不符，請重新核對');
            await app.workspace.openLinkText('BIO-相關介面/BIO Review Decisions.md','',false);
            return result.status;
        }
        if(!result.reopened)throw Error(result.status);
        await app.workspace.openLinkText(request.page,'',false);
        return result.status;
    } finally {
        session.busy=false;
        session.update?.();
    }
}

function showMinecraftReturn(app,request,loadNode) {
    const view=app.workspace.activeLeaf?.view;
    if(view?.file?.path!==activeReviewPath || pendingReview.get(app.vault)!==request)
        throw Error('未切換到指定審核頁或要求已過期');
    const doc=view.containerEl.ownerDocument;
    const dialog=doc.createElement('dialog');
    dialog.className='modal';
    dialog.setAttribute('aria-label','配方重新審核');
    const cleanup=()=>{
        if(pendingReview.get(app.vault)===request)pendingReview.delete(app.vault);
        dialog.remove();
    };
    dialog.addEventListener('close',cleanup,{once:true});
    try {
        doc.body.appendChild(dialog);
        showReturn(app,dialog,loadNode,()=>dialog.close());
        dialog.showModal();
    } catch(error){cleanup();throw error}
}

function showReturn(app,panel,loadNode,close=()=>{}) {
    const request=pendingReview.get(app.vault);
    if(!request)return false;
    const {row}=request;
    panel.createEl('p',{text:'準備重新審核 '+row.target+' ｜ '+row.detail+' ｜ '+(row.fingerprint||'來源版本待確認')});
    const baseMode=row.adapter==='normalized' && request.page==='BIO-相關介面/BIO Base Material Review.md';
    let source;
    if(baseMode){
        panel.createEl('p',{text:'BASE · 人工確認的外部取得。僅保存取得方式，保留配方、各階段及原審核狀態。'});
        source=panel.createEl('input',{attr:{type:'text','aria-label':'BASE 取得方式',placeholder:'請輸入已確認的取得方式'}});
        source.value=row.base || '';
    }else panel.createEl('p',{text:'尚未變更決策。確認後會依既有流程備份及切換草稿，將目標退回審核。'});
    const message=panel.createEl('p',{attr:{role:'alert'}});
    const confirm=panel.createEl('button',{text:baseMode?'確認並保存 BASE':'確認退回此項重新審核'});
    confirm.disabled=!loadNode;
    confirm.addEventListener('click',async()=>{
        if(baseMode){
            if(!source.value.trim()){message.textContent='請先填寫 BASE 取得方式';return}
            request.base={text:source.value.trim(),snapshot:request.snapshot};
        }
        confirm.disabled=true;
        cancel.disabled=true;
        try { message.textContent=await confirmReopen(app,request,loadNode);close() }
        catch(error){message.textContent=error.message;cancel.disabled=false}
    });
    const cancel=panel.createEl('button',{text:'取消並返回決策總覽'});
    cancel.addEventListener('click',()=>{
        if(pendingReview.get(app.vault)===request)pendingReview.delete(app.vault);
        close();
        return app.workspace.openLinkText('BIO-相關介面/BIO Review Decisions.md','',false);
    });
    return true;
}

async function renderReviewForm(app, dv, providerId, loadNode = globalThis.require, existingPanel) {
    const panel = existingPanel ?? dv.el('div', '', { cls: 'normalized-review-form' });
    if (existingPanel) panel.replaceChildren();
    const message = panel.createEl('pre', { attr: { role: 'status', style: 'white-space: pre-wrap' } });
    try {
        const path = dv.current()?.file?.path ?? activeReviewPath;
        if(path===activeReviewPath && showReturn(app,panel,loadNode))return;
        const file = app.vault.getAbstractFileByPath(path);
        if (!file) throw new Error('找不到審核筆記：' + path);
        if (typeof app.vault.process !== 'function') throw new Error('此介面需要 Obsidian 的 Vault.process');
        let opened = readDraft(await app.vault.read(file));
        const mappingModule = { exports: {} };
        const mappingCode = await app.vault.adapter.read('BIO engine/BIO 相關模組/MC解析器模塊/bio/machine_recipe_mapping.js');
        new Function('module', mappingCode)(mappingModule);
        const mapping = await app.vault.adapter.read(mappingModule.exports.RECIPE_MAPPING_FILE);
        const roots = mappingModule.exports.formalRoots(mapping);
        const providers = mappingModule.exports.providerRecords(mapping);
        const belongs = folder => [...providers].some(([path, provider]) =>
            provider.id === providerId && (folder === path || folder.startsWith(path + '/')));
        const rootFolders = roots.map(root => root.folder);
        const providerRoots = rootFolders.filter(belongs);
        const subfolders = app.vault.getAllLoadedFiles()
            .filter(file => Array.isArray(file.children) && roots.some(root =>
                root.recursive && file.path.startsWith(root.folder + '/')))
            .map(file => file.path);
        const choices = [...new Set([...rootFolders, ...subfolders])];
        choices.sort((a, b) => Number(belongs(b)) - Number(belongs(a)) || a.localeCompare(b, 'zh-TW'));
        let formal = null;
        if (loadNode) {
            const nodePath = loadNode('node:path');
            const vault = app.vault.adapter.getBasePath?.() || app.vault.adapter.basePath;
            if (vault) {
                const requireModule = loadNode('node:module').createRequire(nodePath.join(vault, 'BIO engine/normalized_review_form.js'));
                const { formalBIOIndex } = requireModule(nodePath.join(vault, 'BIO engine/scripts/lib/formal-bio-index.cjs'));
                const { formalPreferred } = requireModule(nodePath.join(vault, 'BIO engine/scripts/lib/normalized-preferred.cjs'));
                const id = loadNode('node:buffer').Buffer.from(opened.itemToken, 'base64url').toString('utf8');
                formal = formalPreferred(formalBIOIndex(vault, mapping), id);
            }
        }
        if (!formal && opened.preferredUpdate) throw new Error('找不到先前審核的正式 BIO，請重新確認來源');

        const labeled = (label, kind, attr) => {
            const row = panel.createEl('p');
            const control = row.createEl('label', { text: label + ' ' });
            return control.createEl(kind, { attr });
        };
        const name = labeled(fieldLabels.name, 'input', { type: 'text' });
        const listId = 'normalized-folders-' + Math.random().toString(36).slice(2);
        const folder = labeled(fieldLabels.folder, 'input', { type: 'text', list: listId });
        folder.placeholder = '選擇或輸入正式資料夾';
        const list = panel.createEl('datalist', { attr: { id: listId } });
        for (const choice of choices) list.createEl('option', { attr: { value: choice } });
        let preferredMode;
        if (formal) {
            panel.createEl('p', { text: '目前正式預設：' + formal.label });
            preferredMode = labeled('正式 BIO 通用預設', 'select');
            preferredMode.createEl('option', { text: '保留既有預設', attr: { value: 'preserve' } });
            preferredMode.createEl('option', { text: '改用本次配方', attr: { value: 'replace' } });
            preferredMode.value = opened.preferredUpdate?.mode || 'preserve';
        }
        const routeLabel = formal ? '本次來源審核配方' : '通用預設';
        const route = labeled(routeLabel, 'select');
        const addRouteOption = (parent, value, text) => parent.createEl('option', { text, attr: { value } });
        addRouteOption(route, '', '請先核對並選擇路線');
        function addRecipeOptions(control) {
            const grouped = new Map();
            for (const recipe of opened.recipes) {
                const key = recipe.materialRoute;
                const note = recipe.scopeNote ? ' ｜ ' + recipe.scopeNote : '';
                if (!key) { addRouteOption(control, recipe.id, recipe.label + note); continue; }
                if (!grouped.has(key)) grouped.set(key, control.createEl('optgroup', { attr: { label: key } }));
                addRouteOption(grouped.get(key), recipe.id, (recipe.machine ? recipe.machine + ' ｜ ' + recipe.id : recipe.label) + note);
            }
        }
        addRecipeOptions(route);
        addRouteOption(route, externalRoute, '人工確認的外部取得');
        panel.createEl('p',{text:'已有配方時，請從決策總覽的「前往審核（Base）」另存取得方式。儲存草稿不提交決策，確認並重新計算才會寫入決策庫。'});
        const routeHint = panel.createEl('p', { attr: { role: 'alert' } });
        const routeMissing = '請先核對並選擇「' + routeLabel + '」；未選定路線無法儲存草稿。';
        const stages = Object.entries(stageLabels).map(([stage, label]) => {
            const control = labeled(label, 'select');
            addRouteOption(control, '', '留空');
            addRecipeOptions(control);
            control.value = opened.stageRecipeIds[stage] || '';
            return [stage, control];
        });
        panel.createEl('p', { text: '前／中／後期皆可留空。留空保留既有階段設定，沒有時沿用通用預設；指定配方時獨立檢查該階段。保留既有通用預設時，本次來源審核配方不取代通用計算路線。' });
        const obtainment = labeled(fieldLabels.obtainment, 'input', { type: 'text' });
        const showExternal = () => {
            const external = route.value === externalRoute;
            obtainment.disabled = !external;
            for (const [, control] of stages) control.disabled = external;
        };
        name.value = opened.fields.name;
        folder.value = opened.fields.folder || (providerRoots.length === 1 ? providerRoots[0] : '');
        route.value = opened.route;
        obtainment.value = opened.fields.obtainment;
        route.addEventListener('change', () => { showExternal(); session.update(); });
        showExternal();
        const button = panel.createEl('button', { text: '儲存審核草稿', attr: { type: 'button' } });
        const recalculate = panel.createEl('button', { text: '確認決策並重新計算', attr: { type: 'button' } });
        const next = panel.createEl('button', { text: '確認決策並前往下一筆', attr: { type: 'button' } });
        const cancel=panel.createEl('button',{text:'取消未儲存編輯',attr:{type:'button'}});
        cancel.addEventListener('click',()=>{if(!session.busy)return session.refresh()});
        let session = runningReviews.get(app.vault);
        if (!session) {
            session = { busy: false, message: '' };
            runningReviews.set(app.vault, session);
        }
        session.update = () => {
            const pendingRoute = !route.value;
            routeHint.textContent = pendingRoute ? routeMissing : '';
            message.textContent = session.message;
            button.disabled = session.busy || pendingRoute;
            recalculate.disabled = next.disabled = button.disabled || !loadNode || path !== activeReviewPath;
        };
        session.refresh = () => renderReviewForm(app, dv, providerId, loadNode, panel);
        session.update();
        const report = text => { session.message = text; session.update(); };
        let candidate;
        if(providerId==='slimefun5') {
            await renderCandidates(app,dv,panel,opened,loadNode);
        }
        if(providerId==='slimefun5' && opened.parent) {
            const load=panel.createEl('button',{text:'載入本頁已存候選',attr:{type:'button'}});
            load.addEventListener('click',async()=>{
                if(session.busy)return;
                try {
                    const context=await candidateContext(app,dv,opened.parent);
                    const id=atob(opened.itemToken.replace(/-/g,'+').replace(/_/g,'/'));
                    candidate=bindCandidate(opened,id,context,readCandidate);
                    route.value=candidate.recipe;
                    showExternal();
                    report('已載入 '+candidate.recipe+'，請核對名稱、資料夾及原 Preferred 保留方式，再重新計算。');
                } catch(error) { report('無法載入候選 · '+error.message) }
            });
        }
        async function saveAndRun(action) {
            if (session.busy) return;
            if (!route.value) return report(routeMissing);
            session.busy = true;
            report('儲存審核草稿中');
            try {
                const stageRecipeIds = route.value === externalRoute ? {} :
                    Object.fromEntries(stages.map(([stage, control]) => [stage, control.value]).filter(([, id]) => id));
                const values = { name: name.value, folder: folder.value, route: route.value,
                    obtainment: obtainment.value, stageRecipeIds,
                    ...(formal ? { preferredUpdate: { mode: preferredMode.value, path: formal.path, sha256: formal.sha256 } } : {}) };
                const saved = await app.vault.process(file, text => {
                    candidate?.verify(values.route);
                    return saveDraft(text, opened, values, roots);
                });
                opened = readDraft(saved);
                if (action) {
                    if (await runReviewCLI(app, loadNode, opened, action === 'next', report)) await session.refresh();
                } else report('草稿已儲存。');
            } catch (error) {
                report([session.message, error.message].filter(Boolean).join('\n'));
            } finally {
                session.busy = false;
                session.update();
            }
        }
        button.addEventListener('click', () => saveAndRun());
        recalculate.addEventListener('click', () => saveAndRun('recalculate'));
        next.addEventListener('click', () => saveAndRun('next'));
        if (!loadNode) panel.createEl('p', { text: '執行 OB-CLI 需要支援 Node.js 的 Obsidian 桌面版。' });
    } catch (error) {
        message.textContent = '無法載入審核表單：' + error.message;
    }
}

module.exports = { showMinecraftReturn, confirmReopen, showReturn, candidateContext, readCandidate, previewReviewed, mountDecisions, bindCandidate, stageLabels, readStageRoutes, stageRouteLines, reviewFormBlock, readDraft, saveDraft, renderReviewForm,
    readPreferredUpdate, preferredUpdateLines };
