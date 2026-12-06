const { validateBundle } = require('./lib/sf5-runtime-probe.cjs');
const option = name => process.argv.find(value => value.startsWith('--' + name + '='))?.slice(name.length + 3);
try {
    const report = validateBundle(option('bundle'), { minecraftVersion: '26.1.2',
        sourceCommit: '3d284a62778991708f69274e4830c464e4aa8589', jarSha256: option('sf5-sha256'),
        instrumentationSha256: option('agent-sha256'), hooksSha256: option('hooks-sha256'), exporterSha256: option('exporter-sha256') });
    console.log(JSON.stringify(report, null, 2));
    if (!report.registration || !report.registration.complete) {
        console.error('SF5 registration trace remains incomplete; inspect rejectedTargets, mismatches and unattributedRegistryRows');
        process.exitCode = 1;
    }
} catch (error) { console.error(error.message); process.exitCode = 1; }
