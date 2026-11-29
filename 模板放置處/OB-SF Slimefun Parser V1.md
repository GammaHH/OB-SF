<%*
const root = app.vault.adapter.basePath;
const Notice = tp.obsidian.Notice;
const workspace = { exports: {} };
new Function('module', await app.vault.adapter.read('BIO engine/BIO 相關模組/搜尋介面模塊/bio_workspace.js'))(workspace);
let source;
try {
    source = await workspace.exports.slimefunParseArgs(tp, app.vault);
} catch (error) {
    new Notice(error.message);
    return;
}
if (!source) return;
const helper = { exports: {} };
new Function('module', await app.vault.adapter.read('BIO engine/BIO 相關模組/搜尋介面模塊/foreground_command.js'))(helper);
const command = helper.exports.foregroundCommand(root,
    ['BIO engine/scripts/ob-cli.cjs', ...source], 'slimefun-parser');
await navigator.clipboard.writeText(command);
new Notice('已複製 PowerShell 前景指令。請手動執行並回傳日誌；此模板不啟動解析、不修改正式 BIO。', 12000);
%>
