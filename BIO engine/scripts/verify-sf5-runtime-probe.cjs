const { validateBundle } = require('./lib/sf5-runtime-probe.cjs');
const option = name => process.argv.find(value => value.startsWith('--' + name + '='))?.slice(name.length + 3);
try {
    console.log(JSON.stringify(validateBundle(option('bundle'), { minecraftVersion: '26.1.2',
        sourceCommit: '3d284a62778991708f69274e4830c464e4aa8589', jarSha256: option('sf5-sha256'),
        instrumentationSha256: option('agent-sha256'), hooksSha256: option('hooks-sha256') }), null, 2));
} catch (error) { console.error(error.message); process.exitCode = 1; }
