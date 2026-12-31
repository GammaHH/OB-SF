'use strict';

// The desktop template has precisely one operation. Do not accept CLI verbs or free-form options here.
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {selectPublicationManifest, standaloneManifest, publicationManifest, scanPublication, insidePreview} =
    require('./lib/bio-publication.cjs');

function runPublicationScan(root, requested) {
    const manifestPath = selectPublicationManifest(root, requested);
    if (manifestPath === standaloneManifest && !fs.existsSync(insidePreview(root,manifestPath))) {
        const file = insidePreview(root,manifestPath), directory = path.dirname(file);
        const manifest = publicationManifest(root,directory,[]);
        fs.mkdirSync(directory,{recursive:true});
        fs.writeFileSync(file, JSON.stringify(manifest,null,2),{flag:'wx'});
    }
    let runtime;
    const report = scanPublication(root, manifestPath, {lookupVanilla: id => {
        runtime ??= require('./lib/minecraft-vanilla-runtime.cjs').createMinecraftVanillaRuntime(root);
        const verified = runtime.counts.recipeFiles > 0 && !runtime.loadErrors.length &&
            !runtime.pipeline.diagnostics.some(entry => ['ERROR','UNSUPPORTED','REVIEW'].includes(entry.status));
        return {verified,hasRecipes:Boolean(runtime.pipeline.itemRegistry.get(id)?.recipes.length)};
    }});
    return {manifestPath,report};
}

function digest(file) {
    return createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function runTemplateScan(root, args) {
    const [name] = args;
    if (args.length !== 1 || !/^(?:@自動化BIO Preview|MC-自動化BIO\/preview)\/(?:[^/]+\/)+BIO Publication\.json$/.test(name) ||
        name.split('/').some(s=>/[. ]$|[\\:\x00-\x1f]/.test(s))) throw Error('只接受一個 Preview 批次清單');
    const marker = path.join(root,'V55-TEST-ONLY.json');
    const demo = fs.existsSync(marker);
    if (!demo && fs.existsSync(path.join(root,'fixture-scan.cjs'))) throw Error('隔離包缺少驗證清單');
    if (demo) {
        const fixture = JSON.parse(fs.readFileSync(marker,'utf8'));
        if (fs.existsSync(path.join(root,'.git')) || fixture.scope !== 'V55-UAT-R1-demo' ||
            !/^@自動化BIO Preview\/batch\/normalized-hh-(auto|device)\/BIO Publication\.json$/.test(name) ||
            !fixture.fixed?.[name]) throw Error('隔離包只接受原有兩份樣本');
        for (const [file,hash] of Object.entries(fixture.fixed)) {
            const absolute = path.resolve(root,file);
            if (!absolute.startsWith(root + path.sep) || digest(absolute) !== hash) throw Error('樣本固定檔不符：' + file);
        }
    }
    const {manifestPath,report} = runPublicationScan(root,name);
    if (report.preflightBlocked || !report.materialReport) throw Error('預檢失敗：' + report.diagnostics[0]?.message);
    const codes = [...new Set(report.diagnostics.map(d=>d.code))];
    if (demo && (!codes.includes('MET_HOLD') || report.status !== 'BLOCKED' || report.counts.READY !== 0))
        throw Error('隔離狀態異常，請保留日誌');
    const receipt = {manifestPath,report:report.report,materialReport:report.materialReport,
        status:report.status,counts:report.counts,issueLimitReached:report.issueLimitReached,
        completedPreviews:report.completedPreviews || [],
        approved:report.approvedIssues.length,issues:report.diagnostics.length,codes,
        reviewSHA256:digest(insidePreview(root,report.report)),
        materialSHA256:digest(insidePreview(root,report.materialReport))};
    return receipt;
}

if (require.main === module) {
    try {
        const result = runTemplateScan(path.resolve(__dirname,'../..'),process.argv.slice(2));
        process.stdout.write(JSON.stringify(result)+'\n');
        process.exitCode = result.status === 'READY' ? 0 : 2;
    } catch (error) {
        console.error(error.stack || error);
        process.exitCode = 1;
    }
}
module.exports = {runPublicationScan,runTemplateScan};
