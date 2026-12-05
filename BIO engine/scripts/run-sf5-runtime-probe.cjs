const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { runConsole, probeArguments } = require('./lib/sf5-probe-console.cjs');
const option = name => process.argv.find(value => value.startsWith('--' + name + '='))?.slice(name.length + 3);

(async () => {
    const executable = option('java');
    const server = option('server-root');
    const agentDirectory = option('agent-dir');
    if (![executable, server, agentDirectory].every(value => typeof value === 'string' && path.isAbsolute(value)))
        throw new Error('Provide absolute --java, --server-root and --agent-dir');
    if (!executable.toLowerCase().endsWith(process.platform === 'win32' ? 'java.exe' : '/java'))
        throw new Error('Expected an explicit Java executable');
    const agent = path.join(agentDirectory, 'runtime-probe-agent.jar');
    const jar = path.join(server, 'plugins', 'Slimefun-5.0.0-UNOFFICIAL.jar');
    const sf5Hash = option('sf5-sha256');
    for (const file of [executable, agent, path.join(agentDirectory, 'probe-hooks.jar'), path.join(server, 'paper.jar'), jar])
        if (!fs.statSync(file).isFile()) throw new Error('Missing launch file: ' + file);
    if (createHash('sha256').update(fs.readFileSync(jar)).digest('hex') !== sf5Hash)
        throw new Error('SF5 JAR SHA-256 mismatch');
    const args = probeArguments({ agent, context: option('context'), sf5Hash, captureScope: option('capture-scope') ?? 'all' });
    const output = path.resolve(option('output') || path.join('開發資料', 'logs', 'probe-live-' +
        new Date().toISOString().replaceAll(':', '-') + '-' + randomUUID()));
    console.log('Live console enabled; type obsfsf5registry or stop. Logs: ' + output);
    const result = await runConsole({ executable, args, cwd: server, output });
    console.log(JSON.stringify(result, null, 2));
    process.exitCode = !result.completed || result.loggingErrors.length ? 1 : result.exitCode ?? 130;
})().catch(error => { console.error(error.message); process.exitCode = 1; });
