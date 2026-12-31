<%*
try {
    const file = tp.config.target_file;
    const editor = app.workspace.activeEditor?.editor;
    const path = file?.path || '';
    const match = path.match(/^(?:@自動化BIO Preview|MC-自動化BIO\/preview)\/(mini|plugin|material-base|batch)\/(?:[^/\\:]+\/)*[^/\\:]+\.preview\.md$/);
    const active = () => editor && app.workspace.activeEditor?.editor === editor &&
        app.workspace.getActiveFile() === file && file.path === path &&
        app.vault.getAbstractFileByPath(path) === file && !editor.somethingSelected();
    if (!match || path.split('/').some(part => /^\.+$|[. ]$/.test(part)) || !active())
        throw Error('請在 Preview BIO 的編輯模式取消選取文字，再插入此模板。');
    const original = editor.getValue();
    const front = original.match(/^\uFEFF?---\r?\n([\s\S]*?)\r?\n---\r?\n/);
    if (!front) throw Error('Preview 缺少 YAML 頁首。');
    const metadata = tp.obsidian.parseYaml(front[1]);
    if (!['sf-item','mc-item','sf-drop','mc-drop','sf-GEO'].includes(metadata?.type) ||
        !(metadata.id || metadata.minecraft_id) ||
        (match[1] !== 'batch' && (metadata.preview_source !== match[1] || !metadata.publish_target)))
        throw Error('Preview 類型、身分或來源目錄不符。');
    const readerModule = { exports: {} };
    new Function('module', await app.vault.adapter.read('BIO engine/BIO 相關模組/搜尋介面模塊/bio_reader_v4.js'))(readerModule);
    const reader = readerModule.exports;
    const check = (text, callbacks = {}) => {
        const parsed = reader.parseBIO(text, metadata, { ...callbacks, isolatedPreview:true });
        if (parsed.diagnostics.length) throw Error(parsed.diagnostics.map(d => d.message).join('、'));
        return parsed;
    };
    const routes = new Map(), device = {};
    let current;
    const parsed = check(original, {
        onRecipe(route, index) {
            current = { line:index };
            routes.set(route, current);
        },
        onMetric(_, index, key) {
            (key === 'capacity' ? device : current)[key] = index;
        }
    });
    const keys = ['tick','energy','capacity'];
    const key = await tp.system.suggester(keys.map(k => {
        const field = reader.bioFields[k];
        return field.label + '（' + field.unit + '） · ' + (field.scope === 'device' ? '本頁設備' : '選擇配方');
    }), keys, false, '補充 Preview MET');
    if (!key) return;
    const field = reader.bioFields[key];
    let route;
    if (field.scope === 'recipe') {
        const choices = parsed.recipes.filter(r => r.machine && !r.external && !r.tagRepresentative && routes.has(r));
        if (!choices.length) throw Error('此 Preview 沒有可補充的製作配方。');
        route = await tp.system.suggester(choices.map(r => [
            '配方 ' + (parsed.recipes.indexOf(r)+1), r.section, r.provider, r.machine,
            r.ingredients.map(i => (i.name || '擇一材料') + ' ×' + i.qty).join('、'), '產出 ×' + r.output
        ].filter(Boolean).join(' ｜ ')), choices, false, '選擇要補充' + field.label + '的配方');
        if (!route) return;
    }
    const row = route ? routes.get(route) : device;
    const old = (route || parsed)[key];
    const label = (old ? '修改' : '新增') + field.label + '（' + field.unit + '）' +
        (old ? '，目前為 ' + (old.qty ?? old.state) : '') +
        (key === 'energy' ? '，耗能填負數、產能填正數' : '，請填正數');
    const input = await tp.system.prompt(label, old?.qty?.toString() || '');
    if (input == null) return;
    let value;
    try { value = reader.cleanMetric(reader.parseBioMetric(key,input.trim())); } catch {}
    if (!value) throw Error('請輸入有限的非零數值，不附單位。耗時、儲能必須大於零。');
    if (old?.qty === value.qty) { new Notice('數值未變，沒有修改。'); return; }
    const line = reader.formatBioMetric(key,value);
    const eol = original.includes('\r\n') ? '\r\n' : '\n';
    const lines = original.split(/\r?\n/);
    const offset = front[0].split('\n').length - 1;
    const index = offset + (old ? row[key] : route ? row.line+1 : 0);
    if (!Number.isInteger(index) || index >= lines.length) throw Error('無法確認欄位位置。');
    const start = lines.slice(0,index).reduce((sum,s) => sum + s.length + eol.length,0);
    const end = old ? lines[index].length : 0;
    const change = line + (old ? '' : eol);
    const next = check(original.slice(0,start) + change + original.slice(start+end));
    if ((route ? next.recipes[parsed.recipes.indexOf(route)] : next)?.[key]?.qty !== value.qty ||
        next.recipes.length !== parsed.recipes.length ||
        next.recipes.some((r,i) => reader.sourceRouteKey(r) !== reader.sourceRouteKey(parsed.recipes[i])))
        throw Error('配方或欄位對應不符，沒有寫入。');
    const owner = route ? '配方 ' + (parsed.recipes.indexOf(route)+1) + ' ｜ ' + route.machine : '本頁設備';
    const confirm = await tp.system.suggester(
        [(old ? '修改' : '新增') + field.label + ' ' + (old ? (old.qty ?? old.state) + ' → ' : '') + value.qty + ' ' + field.unit, '取消'],
        [true,false],false,owner + ' ｜ ' + file.basename);
    if (!confirm) return;
    if (!active() || editor.getValue() !== original) throw Error('Preview 已切換或修改，請重新操作。');
    editor.replaceRange(change,{line:index,ch:0},{line:index,ch:end});
    new Notice('已補充 Preview。儲存後執行 SCAN，勾選人工確認並再次 SCAN。V-02 HOLD。',9000);
} catch (error) {
    new Notice('MET 未寫入。' + error.message,10000);
}
// Do not let Templater replace the selection with the trailing newline or an empty string.
return;
%>
