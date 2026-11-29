
const previewRoot = '@自動化BIO Preview';
const reportRoot = 'BIO-相關介面/BIO-輸出報告';
const parserRunsRoot = '開發資料/review/parser-runs';

async function slimefunParseArgs(tp, vault) {
    const mode = await tp.system.suggester(['解析 Git 原始碼', '重用既有 Java AST'], ['source', 'run'],
        false, '選擇 Slimefun Parser 來源');
    if (!mode) return null;
    if (mode === 'source') {
        const source = await tp.system.prompt('Slimefun4 或 Slimefun5 的 Git 根目錄：');
        return source?.trim() ? ['parse', '--source-root=' + source.trim()] : null;
    }
    const runs = vault.getFiles().filter(file => file.name === 'Java AST.json' &&
        file.parent?.parent?.path === parserRunsRoot &&
        vault.getAbstractFileByPath(file.parent.path + '/Normalized Recipes.json'))
        .map(file => file.parent.path).sort((a, b) => b.localeCompare(a));
    if (!runs.length) throw new Error('找不到可重用的 Java AST 批次');
    const run = await tp.system.suggester(runs, runs, false, '選擇 Parser Run');
    if (!run) return null;
    const args = ['parse', '--from-run=' + run];
    if (run.split('/').at(-1).startsWith('slimefun5-')) {
        const locale = await tp.system.prompt('SF5 繁中 items.yml 路徑（留空即可不補名稱）：');
        if (locale?.trim()) args.push('--locale-file=' + locale.trim());
    }
    return args;
}

module.exports = { previewRoot, miniPreviewRoot: previewRoot + '/mini',
    previewRoots: [previewRoot, 'MC-自動化BIO/preview'], reportRoot,
    collectionMapping: 'BIO-相關介面/BIO Collection Mapping Draft.md', slimefunParseArgs };
