const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
function build({ jdk, output, apiClasspath }) {
    if (!jdk || !output || fs.existsSync(output)) throw new Error('Provide JDK 25 and a fresh output directory');
    const exe = name => path.join(jdk, 'bin', name + (process.platform === 'win32' ? '.exe' : ''));
    const version = spawnSync(exe('javac'), ['-version'], { encoding: 'utf8', windowsHide: true });
    if (version.status !== 0 || !/^javac 25\./m.test(version.stdout)) throw new Error('JDK 25 required');
    fs.mkdirSync(output, { recursive: true });
    const classes = path.join(output, 'classes');
    fs.mkdirSync(classes);
    const source = path.join(__dirname, 'java', 'sf5-registry');
    function run(label, name, args) {
        const result = spawnSync(exe(name), args, { encoding: 'utf8', windowsHide: true, timeout: 120000 });
        fs.writeFileSync(path.join(output, label + '.stdout.log'), result.stdout || '');
        fs.writeFileSync(path.join(output, label + '.stderr.log'), result.stderr || '');
        if (result.error || result.signal || result.status !== 0) throw new Error(label + ': ' + (result.error?.message || result.stderr));
    }
    run('agent-compile', 'javac', ['-g', '-encoding', 'UTF-8', '-d', classes,
        path.join(source, 'ProbeHooks.java'), path.join(source, 'RuntimeProbeAgent.java'), path.join(source, 'ProbeBundle.java'),
        path.join(source, 'ProbePreflight.java')]);
    const manifest = path.join(output, 'agent-manifest.mf');
    fs.writeFileSync(manifest, 'Manifest-Version: 1.0\nPremain-Class: obsf.probe.RuntimeProbeAgent\nBoot-Class-Path: probe-hooks.jar\n\n');
    const hooksClasses = fs.readdirSync(path.join(classes, 'obsf/probe')).filter(name => /^ProbeHooks(?:\$.*)?\.class$/.test(name));
    run('hooks-jar', 'jar', ['--create', '--file', path.join(output, 'probe-hooks.jar'),
        ...hooksClasses.flatMap(name => ['-C', classes, 'obsf/probe/' + name])]);
    run('agent-jar', 'jar', ['--create', '--file', path.join(output, 'runtime-probe-agent.jar'), '--manifest', manifest,
        '-C', classes, 'obsf/probe/RuntimeProbeAgent.class', '-C', classes, 'obsf/probe/RuntimeProbeAgent$1.class']);
    if (apiClasspath) {
        const sf5Jar = apiClasspath.split(path.delimiter).find(file => /Slimefun[^/\\]*\.jar$/i.test(file));
        if (!sf5Jar) throw new Error('Classpath must contain the reviewed SF5 JAR');
        run('target-transform-preflight', 'java', ['-classpath', [classes, apiClasspath].join(path.delimiter),
            'obsf.probe.ProbePreflight', sf5Jar]);
        const pluginClasses = path.join(output, 'plugin-classes');
        fs.mkdirSync(pluginClasses);
        run('exporter-compile', 'javac', ['-encoding', 'UTF-8', '-classpath', apiClasspath, '-d', pluginClasses,
            path.join(source, 'Sf5RegistryExporter.java'), path.join(source, 'ProbeBundle.java')]);
        fs.copyFileSync(path.join(source, 'plugin.yml'), path.join(pluginClasses, 'plugin.yml'));
        run('exporter-jar', 'jar', ['--create', '--file', path.join(output, 'ObsfSf5Registry.jar'), '-C', pluginClasses, '.']);
    }
    return { agent: path.join(output, 'runtime-probe-agent.jar'), hooks: path.join(output, 'probe-hooks.jar'), classes };
}
module.exports = { build };
if (require.main === module) {
    const option = key => process.argv.find(value => value.startsWith('--' + key + '='))?.slice(key.length + 3);
    try { console.log(JSON.stringify(build({ jdk: option('jdk'), output: option('output'), apiClasspath: option('api-classpath') }), null, 2)); }
    catch (error) { console.error(error.message); process.exitCode = 1; }
}
