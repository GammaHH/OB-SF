const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { finished } = require('node:stream/promises');

async function runConsole({ executable, args, cwd, output, input = process.stdin, stdout = process.stdout,
    stderr = process.stderr, signals = process, stopCommand = 'stop\n' }) {
    if (!path.isAbsolute(executable) || !Array.isArray(args) || args.some(value => typeof value !== 'string') ||
        !path.isAbsolute(cwd) || !path.isAbsolute(output) || fs.existsSync(output) || /\.(bat|cmd)$/i.test(executable))
        throw new Error('Explicit executable, cwd and fresh log directory required');
    fs.mkdirSync(output, { recursive: true });
    const out = fs.createWriteStream(path.join(output, 'server.stdout.log'), { flags: 'wx' });
    const err = fs.createWriteStream(path.join(output, 'server.stderr.log'), { flags: 'wx' });
    const commands = fs.createWriteStream(path.join(output, 'server.stdin.log'), { flags: 'wx' });
    const state = { executable, args, cwd, startedAt: new Date().toISOString(), spawned: false,
        completed: false, exitCode: null, signal: null, interrupted: false, loggingErrors: [] };
    const record = () => fs.writeFileSync(path.join(output, 'process.json'), JSON.stringify(state, null, 2) + '\n');
    record();
    const child = spawn(executable, args, { cwd, shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    const stop = () => {
        state.interrupted = true;
        if (child.stdin.writable && !child.stdin.destroyed) {
            if (commands.writable && !commands.destroyed) commands.write(stopCommand);
            child.stdin.write(stopCommand);
        }
    };
    const logError = error => { state.loggingErrors.push(error.message); stop(); };
    out.on('error', logError); err.on('error', logError); commands.on('error', logError);
    child.stdin.on('error', error => { if (error.code !== 'EPIPE') state.stdinError = error.message; });
    const outFinished = finished(out, { cleanup: true }).catch(error => { state.loggingErrors.push(error.message); });
    const errFinished = finished(err, { cleanup: true }).catch(error => { state.loggingErrors.push(error.message); });
    const commandsFinished = finished(commands, { cleanup: true }).catch(error => { state.loggingErrors.push(error.message); });
    child.stdout.pipe(out); child.stdout.pipe(stdout, { end: false });
    child.stderr.pipe(err); child.stderr.pipe(stderr, { end: false });
    input.pipe(child.stdin);
    input.pipe(commands);
    signals.on('SIGINT', stop);
    child.once('spawn', () => { state.spawned = true; state.pid = child.pid; record(); });
    child.once('error', error => { state.spawnError = error.message; });
    await new Promise(resolve => child.once('close', (code, signal) => {
        state.completed = state.spawned;
        state.exitCode = state.completed ? code : null;
        state.signal = signal;
        input.unpipe(child.stdin); input.unpipe(commands); input.pause(); signals.removeListener('SIGINT', stop);
        if (!out.writableEnded) out.end();
        if (!err.writableEnded) err.end();
        if (!commands.writableEnded) commands.end();
        resolve();
    }));
    await Promise.all([outFinished, errFinished, commandsFinished]);
    state.finishedAt = new Date().toISOString(); record();
    return state;
}

function probeArguments({ agent, context, sf5Hash, captureScope = 'all' }) {
    if (!path.isAbsolute(agent) || !['observe', 'freezer-false', 'freezer-true'].includes(context) ||
        !/^[a-f0-9]{64}$/.test(sf5Hash) || !['all', 'p4-targets'].includes(captureScope)) throw new Error('Invalid probe launch context');
    return ['-javaagent:' + agent, '-Dobsf.probe.sf5-sha256=' + sf5Hash, '-Dobsf.probe.context=' + context,
        ...(captureScope === 'p4-targets' ? ['-Dobsf.probe.lifecycle-targets=' +
            Object.keys(require('../java/sf5-registry/probe-targets.json').conditional).join(',')] : []),
        '-Dterminal.jline=false', '-Dterminal.ansi=false', '-Xms2G', '-Xmx4G', '-jar', 'paper.jar', 'nogui'];
}

module.exports = { runConsole, probeArguments };
