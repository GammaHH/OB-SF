const recipePage = 'BIO-相關介面/BIO Recipe Review.md';
const basePage = 'BIO-相關介面/BIO Base Material Review.md';
const cli = 'BIO engine/scripts/ob-cli.cjs';
const reviewRuns = globalThis[Symbol.for('obsf.normalizedReviewRuns')] ??= new WeakMap();

function decisionRows(registry) {
    const rows = Object.entries(registry.normalizedTargets || {}).map(([target, decision]) => ({
        target, adapter: 'normalized', kind: decision.external ? '外部取得' : '配方',
        name: decision.name || '', folder: decision.folder || '', detail: decision.external
            ? decision.obtainment : [decision.recipeId, ...Object.entries(decision.stageRecipeIds || {})
                .map(([stage, id]) => ({ early: '前期', mid: '中期', late: '後期' }[stage] || stage) + ' ' + id)].filter(Boolean).join(' ｜ '),
        fingerprint: decision.fingerprint, reviewed: decision.reviewed === true
    }));
    for (const [target, decision] of Object.entries(registry.targets || {})) {
        for (const item of decision.lockedAmbiguityDecisions || []) if (item.groupId) rows.push({
            target, adapter: 'minecraft', kind: '配方', id: item.groupId,
            detail: [item.subject, item.candidateId].filter(Boolean).join(' ｜ '), page: recipePage
        });
        for (const item of decision.lockedBaseDecisions || []) if (item.itemId) rows.push({
            target, adapter: 'minecraft', kind: 'Base', id: item.itemId,
            detail: item.itemId, page: basePage
        });
    }
    return rows.sort((a, b) => a.target.localeCompare(b.target) || a.kind.localeCompare(b.kind));
}

async function runDecisionReopen(app, loadNode, row) {
    const { execFile } = loadNode('node:child_process');
    const fs = loadNode('node:fs/promises'), path = loadNode('node:path');
    const root = app.vault.adapter.getBasePath?.() || app.vault.adapter.basePath;
    if (!root) throw new Error('無法取得 Vault 本機路徑');
    const args = [path.join(root, cli), 'review', 'reopen'];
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
        stdout.split(/\r?\n/).includes('REOPENED: ' + row.target);
    return { reopened: reopened && (!error || row.adapter === 'minecraft' && error.code === 3),
        status: [stdout.trim(), stderr.trim(), error?.message, '日誌：' + log].filter(Boolean).join('\n') };
}

async function renderDecisionSummary(app, dv, registryPath, loadNode = globalThis.require) {
    const panel = dv.el('div', '', { cls: 'obsf-review-decisions' });
    const status = panel.createEl('pre', { attr: { role: 'status', style: 'white-space: pre-wrap' } });
    try {
        const registry = JSON.parse(await app.vault.adapter.read(registryPath));
        const rows = decisionRows(registry);
        panel.createEl('p', { text: '已儲存的 Minecraft 目標 ' + Object.keys(registry.targets || {}).length +
            ' ｜ Normalized 決策 ' + Object.keys(registry.normalizedTargets || {}).length });
        const draft = app.vault.getAbstractFileByPath(recipePage);
        if (draft) {
            const text = await app.vault.read(draft);
            const target = text.match(/^## ([a-z][a-z0-9_.-]*:[A-Za-z0-9_./-]+)\s*$/m)?.[1];
            const folder = text.match(/^- 正式資料夾：([^\r\n]*)/m)?.[1].trim();
            if (target) {
                const row = panel.createEl('p', { text: '目前草稿 ' + target + (folder ? ' ｜ ' + folder : ' ｜ 尚未指定正式資料夾') + ' ' });
                row.createEl('a', { text: '開啟配方審核', attr: { href: '#' } }).addEventListener('click', event => {
                    event.preventDefault();
                    return app.workspace.openLinkText(recipePage, '', false);
                });
            }
        }
        const controls = panel.createEl('div');
        const search = controls.createEl('input', { attr: { type: 'search', placeholder: '搜尋物品 ID、名稱、配方或資料夾',
            'aria-label': '搜尋決策' } });
        const filters = controls.createEl('select', { attr: { 'aria-label': '決策來源' } });
        for (const [value, text] of [['normalized','Normalized'], ['minecraft','Minecraft'], ['','全部']]) {
            filters.createEl('option', { text, attr: { value } });
        }
        const result = panel.createEl('div');
        let limit = 25;
        let submitting = false;
        let run = reviewRuns.get(app.vault);
        if (!run) { run = { busy: false, message: '' }; reviewRuns.set(app.vault, run); }
        async function reopen(row, page) {
            if (run.busy) { status.textContent = '另一筆審核正在執行'; return; }
            submitting = true;
            run.busy = true;
            run.update?.();
            render();
            status.textContent = '正在退回 ' + row.target;
            try {
                const outcome = await runDecisionReopen(app, loadNode, row);
                status.textContent = outcome.status;
                if (outcome.reopened) {
                    if (row.adapter === 'normalized') row.reviewed = false;
                    await app.workspace.openLinkText(page, '', false);
                }
            } catch (error) {
                status.textContent = error.message;
            } finally {
                submitting = false;
                run.busy = false;
                run.update?.();
                render();
            }
        }
        function render() {
            result.replaceChildren();
            const query = search.value.trim().toLowerCase();
            const matches = rows.filter(row => (!filters.value || row.adapter === filters.value) &&
                [row.target, row.name, row.folder, row.detail, row.id].filter(Boolean).some(value => value.toLowerCase().includes(query)));
            if (!matches.length) { result.createEl('p', { text: '沒有符合的決策' }); return; }
            const table = result.createEl('table');
            const head = table.createEl('thead').createEl('tr');
            for (const label of ['物品／目標', '類型', '正式資料夾', '決策', '審核']) head.createEl('th', { text: label });
            const body = table.createEl('tbody');
            for (const row of matches.slice(0, limit)) {
                const tr = body.createEl('tr');
                const folder = row.adapter === 'normalized' ? row.folder || '未指定' : '—';
                const state = row.adapter === 'normalized' && !row.reviewed ? '（待重審）' : '';
                for (const value of [[row.name, row.target].filter(Boolean).join(' ｜ '), row.kind + state, folder, row.detail || '—'])
                    tr.createEl('td', { text: value });
                const actions = tr.createEl('td');
                const choices = row.adapter === 'normalized' ? [[recipePage, '退回配方'], [basePage, '退回並查看 Base']] :
                    [[row.page, row.kind === 'Base' ? '退回 Base' : '退回配方']];
                for (const [page, label] of choices) {
                    const button = actions.createEl('button', { text: label, attr: { type: 'button' } });
                    button.disabled = !loadNode || submitting;
                    button.addEventListener('click', () => reopen(row, page));
                }
            }
            if (matches.length > limit) result.createEl('button', { text: '顯示更多（' + matches.length + ' 筆）',
                attr: { type: 'button' } }).addEventListener('click', () => { limit += 25; render(); });
        }
        const filter = () => { limit = 25; render(); };
        search.addEventListener('input', filter);
        filters.addEventListener('change', filter);
        render();
    } catch (error) {
        status.textContent = '無法載入 Decisions：' + error.message;
    }
}

module.exports = { decisionRows, renderDecisionSummary };
