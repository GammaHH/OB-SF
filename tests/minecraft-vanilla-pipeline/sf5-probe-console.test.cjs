const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { PassThrough } = require('node:stream');
const { EventEmitter } = require('node:events');
const { runConsole, probeArguments } = require('../../BIO engine/scripts/lib/sf5-probe-console.cjs');
const child = path.resolve(__dirname, '../fixtures/sf5-probe/console-child.cjs');
function cleanupFakeChild(root) {
    const recordFile = path.join(root, 'run/process.json');
    if (!fs.existsSync(recordFile)) return;
    const record = JSON.parse(fs.readFileSync(recordFile));
    if (record.completed || !record.spawned) return;
    assert.equal(record.executable, process.execPath);
    assert.deepEqual(record.args, [child]);
    try { process.kill(record.pid); } catch (error) { if (error.code !== 'ESRCH') throw error; }
}

test('foreground console forwards commands and live output while preserving complete separate logs', { timeout: 15000 }, async t => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'obsf-console-'));
    t.after(() => cleanupFakeChild(root));
    const input = new PassThrough(), stdout = new PassThrough(), stderr = new PassThrough(), signals = new EventEmitter();
    let out = '', err = '';
    let sent = false, stopped = false;
    stdout.on('data', data => {
        out += data.toString();
        if (!sent && out.includes('READY')) { sent = true; input.write('obsfsf5registry\n'); }
        if (!stopped && out.includes('BUNDLE captured')) { stopped = true; input.write('stop\n'); }
    });
    stderr.on('data', data => { err += data.toString(); });
    try {
        const output = path.join(root, 'run');
        const result = await runConsole({ executable: process.execPath, args: [child], cwd: root, output,
            input, stdout, stderr, signals });
        assert.equal(result.completed, true); assert.equal(result.exitCode, 0);
        assert.deepEqual(result.loggingErrors, []);
        assert.match(out, /READY 即時主控台[\s\S]*BUNDLE captured[\s\S]*STOPPED/);
        assert.equal(err, 'diagnostic warning\n');
        assert.equal(fs.readFileSync(path.join(output, 'server.stdout.log'), 'utf8'), out);
        assert.equal(fs.readFileSync(path.join(output, 'server.stderr.log'), 'utf8'), err);
        assert.equal(fs.readFileSync(path.join(output, 'server.stdin.log'), 'utf8'), 'obsfsf5registry\nstop\n');
        assert.equal(JSON.parse(fs.readFileSync(path.join(output, 'process.json'))).exitCode, 0);
        assert.equal(signals.listenerCount('SIGINT'), 0);
    } finally { input.destroy(); stdout.destroy(); stderr.destroy(); fs.rmSync(root, { recursive: true, force: true }); }
});

test('console records failed invocation without fabricating a completed exit and refuses log overwrite', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'obsf-console-'));
    const input = new PassThrough(), stdout = new PassThrough(), stderr = new PassThrough();
    stdout.resume(); stderr.resume();
    try {
        const options = { executable: path.join(root, 'missing.exe'), args: [], cwd: root, output: path.join(root, 'run'),
            input, stdout, stderr, signals: new EventEmitter() };
        const result = await runConsole(options);
        assert.equal(result.completed, false); assert.equal(result.exitCode, null);
        assert.ok(result.spawnError);
        await assert.rejects(runConsole(options), /fresh log directory/);
        await assert.rejects(runConsole({ ...options, executable: path.join(root, 'launcher.cmd'), output: path.join(root, 'other') }), /Explicit executable/);
    } finally { input.destroy(); stdout.destroy(); stderr.destroy(); fs.rmSync(root, { recursive: true, force: true }); }
});

test('probe launch arguments retain startup instrumentation, safe context and plain interactive input', () => {
    const agent = path.resolve('測試空間', 'runtime-probe-agent.jar');
    const args = probeArguments({ agent, context: 'freezer-false', sf5Hash: 'a'.repeat(64) });
    assert.equal(args[0], '-javaagent:' + agent);
    assert.ok(args.includes('-Dterminal.jline=false'));
    assert.ok(args.includes('-Dobsf.probe.context=freezer-false'));
    assert.ok(!args.some(arg => arg.startsWith('-Dobsf.probe.lifecycle-targets=')));
    const scoped = probeArguments({ agent, context: 'freezer-true', sf5Hash: 'a'.repeat(64), captureScope: 'p4-targets' });
    assert.equal(scoped.find(arg => arg.startsWith('-Dobsf.probe.lifecycle-targets=')).split('=')[1].split(',').length, 26);
    assert.throws(() => probeArguments({ agent, context: 'observe', sf5Hash: 'a'.repeat(64), captureScope: 'unknown' }), /Invalid probe/);
    assert.throws(() => probeArguments({ agent, context: 'observe', sf5Hash: 'a'.repeat(64), captureScope: '' }), /Invalid probe/);
    assert.throws(() => probeArguments({ agent, context: 'mixed', sf5Hash: 'a'.repeat(64) }), /Invalid probe/);
    assert.throws(() => probeArguments({ agent, context: 'freezer-true', sf5Hash: 'unknown' }), /Invalid probe/);
});

test('console interruption sends a normal stop command and records cancellation without a force kill', { timeout: 15000 }, async t => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'obsf-console-'));
    t.after(() => cleanupFakeChild(root));
    const input = new PassThrough(), stdout = new PassThrough(), stderr = new PassThrough(), signals = new EventEmitter();
    let out = '', interrupted = false;
    stdout.on('data', data => {
        out += data.toString();
        if (!interrupted && out.includes('READY')) { interrupted = true; signals.emit('SIGINT'); }
    });
    stderr.resume();
    try {
        const result = await runConsole({ executable: process.execPath, args: [child], cwd: root,
            output: path.join(root, 'run'), input, stdout, stderr, signals });
        assert.equal(result.interrupted, true); assert.equal(result.exitCode, 0);
        assert.match(out, /STOPPED/); assert.equal(signals.listenerCount('SIGINT'), 0);
        assert.equal(fs.readFileSync(path.join(root, 'run/server.stdin.log'), 'utf8'), 'stop\n');
    } finally { input.destroy(); stdout.destroy(); stderr.destroy(); fs.rmSync(root, { recursive: true, force: true }); }
});
