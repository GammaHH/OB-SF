'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');

const sha256 = value => createHash('sha256').update(value).digest('hex');

function run(command, args) {
    const result = spawnSync(command, args, { windowsHide: true, maxBuffer: 1 << 28 });
    if (result.error || result.status !== 0) throw new Error(result.error?.message || String(result.stderr) || command + ' 失敗');
    return result.stdout;
}

const tar = () => (process.platform === 'win32' ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar');

function compileExporter(folder) {
    const classes = path.join(folder, 'classes');
    fs.mkdirSync(classes);
    run('javac', ['-encoding', 'UTF-8', '-d', classes, path.join(__dirname, '..', 'java', 'AddonAstX.java')]);
    return classes;
}

function exportAst(classes, folder, name, repository, commit, prefix, strict = false) {
    const archive = path.join(folder, name + '.tar'), target = path.join(folder, name), output = path.join(folder, name + '.json');
    run('git', ['-C', repository, '-c', 'core.autocrlf=false', '-c', 'core.eol=lf', 'archive', '--format=tar', '--output=' + archive, commit, '--', prefix]);
    fs.mkdirSync(target);
    run(tar(), ['-xf', archive, '-C', target]);
    run('java', ['-Dfile.encoding=UTF-8', '-Dline.separator=\n', '-cp', classes, 'AddonAstX', path.join(target, prefix), output, ...(strict ? ['strict'] : [])]);
    const bytes = fs.readFileSync(output);
    return { ast: JSON.parse(bytes.toString('utf8')), sha256: sha256(bytes) };
}

function loadSources(profile, repositories) {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'obsf-addon-astx-'));
    try {
        const classes = compileExporter(folder);
        const specs = [{ layer: 'addon', name: 'addon', commit: profile.commit, prefix: profile.sourcePrefix },
            ...profile.libraries.map(library => ({ layer: library.layer || 'library', name: library.name, commit: library.commit, prefix: library.sourcePrefix })),
            { layer: 'core', name: 'core', commit: profile.core.commit, prefix: profile.core.sourcePrefix }];
        return specs.map(spec => {
            const repository = repositories[spec.name];
            if (!repository) throw new Error('缺少來源目錄：' + spec.name);
            return { layer: spec.layer, name: spec.name, commit: spec.commit,
                ...exportAst(classes, folder, spec.name, repository, spec.commit, spec.prefix, spec.layer === 'addon' && profile.strictBodies === true) };
        });
    } finally { fs.rmSync(folder, { recursive: true, force: true }); }
}

function readTags(root, names) {
    const expand = (registry, name, seen) => {
        if (seen.has(name)) return [];
        seen.add(name);
        const file = path.join(root, registry, name + '.json');
        return JSON.parse(fs.readFileSync(file, 'utf8')).values.flatMap(value => {
            const id = typeof value === 'string' ? value : value.id;
            return id.startsWith('#') ? expand(registry, id.slice(1).replace(/^minecraft:/, ''), seen) : [id.replace(/^minecraft:/, '')];
        });
    };
    return new Map(names.map(key => {
        const [registry, name] = key.split('/');
        return [key, [...new Set(expand(registry, name, new Set()))]];
    }));
}

const extractArchive = (archive, target) => run(tar(), ['-xf', archive, '-C', target]);

module.exports = { loadSources, readTags, sha256, extractArchive };
