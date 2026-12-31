<%*
try {
    const path = require('node:path');
    const root = app.vault.adapter.getBasePath();
    const load = require('node:module').createRequire(path.join(root,'BIO engine','scripts','scan-publication.cjs'));
    await load('./lib/scan-templater.cjs').scanFromEditor(app,tp,Notice);
} catch (error) {
    new Notice('SCAN 未完成。' + error.message,15000);
}
// Never replace the active editor selection, even after switching tabs.
return;
%>
