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

async function renderReviewForm(app, dv, providerId, loadNode = globalThis.require, existingPanel) {
    const panel = existingPanel ?? dv.el('div', '', { cls: 'normalized-review-form' });
    if (existingPanel) panel.replaceChildren();
    const message = panel.createEl('pre', { attr: { role: 'status', style: 'white-space: pre-wrap' } });
    try {
        const path = dv.current()?.file?.path ?? activeReviewPath;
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
        const recalculate = panel.createEl('button', { text: '儲存並重新計算', attr: { type: 'button' } });
        const next = panel.createEl('button', { text: '儲存並前往下一筆', attr: { type: 'button' } });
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
        if(providerId==='slimefun5' && opened.parent) {
            const load=panel.createEl('button',{text:'從 BIO Review Decisions 載入已存候選',attr:{type:'button'}});
            load.addEventListener('click',async()=>{
                if(session.busy)return;
                try {
                    const helper={exports:{}};
                    new Function('module',await app.vault.adapter.read('BIO engine/bio_review_decisions_view.js'))(helper);
                    const context=await helper.exports.candidateContext(app,dv,opened.parent);
                    const id=atob(opened.itemToken.replace(/-/g,'+').replace(/_/g,'/'));
                    candidate=bindCandidate(opened,id,context,helper.exports.readCandidate);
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

module.exports = { bindCandidate, stageLabels, readStageRoutes, stageRouteLines, reviewFormBlock, readDraft, saveDraft, renderReviewForm,
    readPreferredUpdate, preferredUpdateLines };
