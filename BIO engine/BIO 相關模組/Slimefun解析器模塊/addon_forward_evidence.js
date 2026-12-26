'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { bindSnapshot } = require('./addon_forward_normalize.js');

const sha256 = value => createHash('sha256').update(value).digest('hex');
const bundleFiles = Object.freeze(['instrumentation.json', 'registry.json']);
const SESSION_WINDOW_MS = 60_000;

function readBundle(directory) {
    const read = name => {
        const file = path.join(directory, name);
        return fs.existsSync(file) ? fs.readFileSync(file) : null;
    };
    const parse = bytes => { try { return JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, '')); } catch { return null; } };
    const bytes = Object.fromEntries(['manifest.json', ...bundleFiles].map(name => [name, read(name)]));
    const data = Object.fromEntries(Object.entries(bytes).map(([name, value]) => [name, value && parse(value)]));
    return { bytes, manifest: data['manifest.json'], registry: data['registry.json'], instrumentation: data['instrumentation.json'] };
}

function pluginRecord(manifest, name) {
    const records = (Array.isArray(manifest?.plugins) ? manifest.plugins : []).filter(entry => entry?.name === name);
    return records.length === 1 ? records[0] : null;
}

function expectedJars(profile) {
    const jars = [{ plugin: profile.pluginName, sha256: profile.jar?.sha256 }];
    for (const cross of Object.values(profile.crossMachines || {})) jars.push(cross.providerJar);
    for (const provider of profile.providerJars || []) jars.push(provider);
    return jars;
}

const expectationHead = profile => ({ schema: 'OB-SF Registration Expectation 1', addon: profile.providerId, pluginName: profile.pluginName, commit: profile.commit,
    jars: expectedJars(profile), configFiles: profile.configFiles || [], environment: profile.registryEvidence?.environment || profile.snapshotEnvironment || null });

const registrationsSha256 = registrations => sha256(JSON.stringify(registrations));

function bundleTrust(bundle, profile, manifestSha256 = null) {
    const pinned = profile.registryEvidence, reasons = [];
    const actual = sha256(bundle.bytes['manifest.json']), wanted = manifestSha256 ?? pinned?.manifestSha256;
    if (!wanted) reasons.push('匯出包 manifest 未經外部指紋釘選');
    else if (wanted !== actual) reasons.push(manifestSha256 ? '匯出包 manifest 與本次指定的指紋不符' : '匯出包 manifest 與設定檔釘選的指紋不符');
    if (!pinned?.exporterSha256 || bundle.manifest.exporterSha256 !== pinned.exporterSha256) reasons.push('匯出器雜湊缺少或與鎖定值不符');
    return { level: reasons.length ? 'CONTENT_ONLY' : 'PINNED', source: manifestSha256 ? 'OPERATOR' : 'PROFILE', profilePin: !pinned?.manifestSha256 ? 'NONE' : pinned.manifestSha256 === actual ? 'MATCH' : 'DIFFERENT', reasons, sessionLink: 'registry 不含 sessionId，只能經由釘選的 manifest 與 instrumentation 關聯' };
}

function bundleIntegrity(bundle) {
    const failures = [];
    const need = (condition, reason) => { if (!condition) failures.push(reason); };
    const { bytes, manifest, registry, instrumentation } = bundle;
    if (!manifest || !registry || !instrumentation) return ['匯出包缺少可解析的 manifest、registry 或 instrumentation'];

    need(manifest.schemaVersion === 1 && manifest.bundle === 'SF5 Runtime Probe V1', '不支援的匯出包格式');
    const listed = Array.isArray(manifest.files) ? manifest.files : [];
    need(JSON.stringify(listed.map(entry => entry?.path).sort()) === JSON.stringify(bundleFiles), 'manifest 檔案清單不完整或重複');
    for (const name of bundleFiles) {
        const entry = listed.find(value => value?.path === name);
        need(entry && entry.bytes === bytes[name].length && entry.sha256 === sha256(bytes[name]), name + ' 與 manifest 的長度或雜湊不符');
    }

    const core = pluginRecord(manifest, 'Slimefun');
    for (const [label, value] of [['manifest', manifest.jarSha256], ['registry', registry.jarSha256], ['instrumentation', instrumentation.jarSha256]])
        need(core?.sha256 && value === core.sha256, label + ' 的核心 JAR 與插件清單不符');
    for (const [label, value] of [['manifest', manifest.sf5Commit], ['instrumentation', instrumentation.sourceCommit]])
        need(value && value === registry.sf5Commit, label + ' 的核心版本與 registry 不符');

    const times = [instrumentation.startedAt, registry.capturedAt, instrumentation.capturedAt, manifest.capturedAt].map(value => Date.parse(value));
    need(times.every(Number.isFinite) && times.every((value, index) => index === 0 || value >= times[index - 1]) &&
        times[3] - times[1] <= SESSION_WINDOW_MS, 'registry、instrumentation 與 manifest 的時間不屬於同一次擷取');
    need(instrumentation.sessionId, '缺少 instrumentation sessionId');
    need(instrumentation.truncated === false && instrumentation.failures === 0, 'instrumentation 不完整');
    need(Array.isArray(registry.items) && registry.items.length, 'registry 沒有物品');
    return failures;
}

const bundleJars = (manifest, jars) => jars.flatMap(({ plugin, sha256: expected }) => {
    const record = pluginRecord(manifest, plugin);
    return expected && record?.enabled === true && record.sha256 === expected ? [] : [plugin + ' 的 JAR 未啟用、重複或與鎖定雜湊不符'];
});

function bindBundle(bundle, profile) {
    const pinned = profile.registryEvidence;
    const integrity = bundleIntegrity(bundle);
    if (!bundle.manifest || !bundle.registry || !bundle.instrumentation) return { bound: false, failures: integrity };
    const failures = [
        ...(!pinned?.manifestSha256 ? ['設定檔未釘選匯出包 manifest'] : sha256(bundle.bytes['manifest.json']) === pinned.manifestSha256 ? [] : ['manifest 不是設定檔釘選的匯出包']),
        ...bindSnapshot(bundle.registry, pinned?.environment).failures, ...integrity, ...bundleJars(bundle.manifest, expectedJars(profile))
    ];
    return { bound: !failures.length, failures };
}

const bundleIdentity = bundle => ({
    manifestSha256: bundle.bytes['manifest.json'] && sha256(bundle.bytes['manifest.json']),
    registrySha256: bundle.bytes['registry.json'] && sha256(bundle.bytes['registry.json']),
    instrumentationSha256: bundle.bytes['instrumentation.json'] && sha256(bundle.bytes['instrumentation.json']),
    sessionId: bundle.instrumentation?.sessionId ?? null, capturedAt: bundle.manifest?.capturedAt ?? null,
    captureTrigger: bundle.manifest?.captureTrigger ?? null, context: bundle.manifest?.context ?? null, coreJarSha256: bundle.manifest?.jarSha256 ?? null
});

const unquote = text => {
    const quoted = /^(['"])(.*)\1$/.exec(text);
    if (quoted) return quoted[2];
    if (text === 'true' || text === 'false') return text === 'true';
    return /^-?\d+(\.\d+)?$/.test(text) ? Number(text) : text;
};

function flattenYaml(text) {
    const found = new Map(), parents = [];
    for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
        const match = /^( *)(?:'([^']+)'|"([^"]+)"|([^\s#:'"-][^:]*)):(?:\s+(.*))?$/.exec(line);
        if (!match) continue;
        const indent = match[1].length, key = (match[2] ?? match[3] ?? match[4]).trim();
        while (parents.length && parents.at(-1).indent >= indent) parents.pop();
        const full = [...parents.map(entry => entry.key), key].join('.');
        const value = (match[5] || '').replace(/\s+#.*$/, '').trim();
        if (value && !value.startsWith('#')) found.set(full, unquote(value));
        parents.push({ indent, key });
    }
    return found;
}

function bindConfig(profile, pluginsRoot) {
    const files = profile.configFiles || [];
    if (!files.length) return { bound: false, failures: ['設定檔未鎖定設定檔雜湊'] };
    if (!pluginsRoot) return { bound: false, failures: ['未提供實際設定檔目錄'] };
    const failures = [], actual = new Map();
    for (const { file, sha256: expected } of files) {
        const target = path.join(pluginsRoot, file);
        if (!fs.existsSync(target)) { failures.push('缺少設定檔 ' + file); continue; }
        const bytes = fs.readFileSync(target);
        if (sha256(bytes) !== expected) failures.push(file + ' 與鎖定雜湊不符');
        for (const [key, value] of flattenYaml(bytes.toString('utf8'))) actual.set(key, value);
    }
    for (const [key, value] of Object.entries(profile.config || {}))
        if (actual.get(key) !== value) failures.push('設定值 ' + key + ' 應為 ' + value + '，實際為 ' + actual.get(key));
    for (const key of actual.keys())
        if ((profile.closedConfig || []).some(prefix => key.startsWith(prefix + '.')) && !Object.hasOwn(profile.config, key))
            failures.push('設定檔有未鎖定的鍵 ' + key);
    return { bound: !failures.length, failures };
}

module.exports = { expectationHead, registrationsSha256, bundleTrust, readBundle, bindBundle, bundleIntegrity, bundleJars, expectedJars, bundleIdentity, bindConfig, flattenYaml, pluginRecord, sha256 };
