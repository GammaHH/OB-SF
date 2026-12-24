'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { parseOptions } = require('./lib/cli-options.cjs');
const { integrationFailures, readInput } = require('./lib/addon-integration.cjs');
const { isDeepStrictEqual } = require('node:util');

const modules = '../BIO 相關模組/Slimefun解析器模塊/';
const { loadAdapters } = require(modules + 'addon_forward_adapters.js');
const { readBundle, bundleIntegrity, bundleJars, bundleIdentity, bundleTrust, expectationHead, registrationsSha256, sha256 } = require(modules + 'addon_forward_evidence.js');
const { bindSnapshot, indexSnapshot, snapshotStack } = require(modules + 'addon_forward_normalize.js');

const SCHEMA = 'OB-SF Registration Expectation 1';
const INCOMPLETE = new Set(['NOT_COVERED', 'MISSING_EVIDENCE']);
const VERDICTS = ['FAIL', 'INCOMPLETE', 'CONTENT_MATCH', 'PASS'];

function compareRecord(expected, record, pluginName) {
    if (!record) return [{ status: 'MISSING' }];
    if (record.duplicate) return [{ status: 'DUPLICATE' }];
    if (record.addon !== pluginName) return [{ status: 'WRONG_PROVIDER', expected: pluginName, actual: record.addon }];
    if (record.enabled !== true || record.state !== 'ENABLED') return [{ status: 'DISABLED', actual: record.state }];
    const found = [];
    if (record.recipeType !== expected.recipeType) {
        const name = value => String(value).split(':').at(-1);
        found.push({ status: name(record.recipeType) === name(expected.recipeType) ? 'WRONG_NAMESPACE' : 'WRONG_RECIPE_TYPE', expected: expected.recipeType, actual: record.recipeType });
    }
    const actual = (record.ingredients || []).map(snapshotStack);
    for (let slot = 0; slot < Math.max(actual.length, expected.slots.length); slot++) {
        const left = expected.slots[slot] ?? null, right = actual[slot] ?? null;
        if (left?.id !== right?.id) found.push({ status: 'WRONG_INGREDIENT', slot, expected: left, actual: right });
        else if (left?.qty !== right?.qty) found.push({ status: 'WRONG_AMOUNT', slot, expected: left, actual: right });
    }
    const output = snapshotStack(record.recipeOutput);
    if (output?.id !== expected.output.id) found.push({ status: 'WRONG_OUTPUT', expected: expected.output, actual: output });
    else if (output.qty !== expected.output.qty) found.push({ status: 'WRONG_AMOUNT', slot: 'output', expected: expected.output, actual: output });
    return found;
}

function configFailures(files, pluginsRoot) {
    if (!files.length) return [];
    if (!pluginsRoot) return ['未提供實際設定檔目錄，無法確認設定檔雜湊'];
    return files.flatMap(({ file, sha256: expected }) => {
        const target = path.join(pluginsRoot, file);
        return fs.existsSync(target) && sha256(fs.readFileSync(target)) === expected ? [] : [file + ' 缺少或與鎖定雜湊不符'];
    });
}

function requireUniqueIds(expectations) {
    const seen = new Map();
    for (const { addon, registrations } of expectations) for (const entry of registrations) {
        if (typeof entry?.id !== 'string' || !/^slimefun:\S+$/.test(entry.id)) throw new Error(addon + ' 預期表有空白或無效的 ID');
        if (seen.has(entry.id)) throw new Error('預期表 ID 重複：' + entry.id + '（' + seen.get(entry.id) + '、' + addon + '）');
        seen.set(entry.id, addon);
    }
}

function expectationFailures({ registrations, ...head }, profile) {
    if (!profile) return ['沒有受版控的設定檔可核對預期表身分'];
    const locked = JSON.parse(JSON.stringify(expectationHead(profile)));
    const failures = [...new Set([...Object.keys(locked), ...Object.keys(head)])].filter(key => !isDeepStrictEqual(locked[key], head[key])).map(key => '預期表的 ' + key + ' 與設定檔不符');
    if (!profile.expectedSha256 || registrationsSha256(registrations) !== profile.expectedSha256) failures.push('預期表的註冊內容與設定檔鎖定的雜湊不符');
    if (Object.keys(profile.config || {}).length && !profile.configFiles?.length) failures.push('設定檔使用設定值但未鎖定來源檔案');
    return failures;
}

function verify(expectation, bundle, { pluginsRoot = null, manifestSha256 = null, profiles = loadAdapters().profiles } = {}) {
    if (expectation.schema !== SCHEMA) throw new Error('不支援的預期表格式：' + expectation.schema);
    if (!Array.isArray(expectation.registrations) || !expectation.registrations.length) throw new Error(expectation.addon + ' 預期表沒有註冊項目');
    requireUniqueIds([expectation]);
    const profile = Object.hasOwn(profiles, expectation.addon) ? profiles[expectation.addon] : null;
    const untrusted = expectationFailures(expectation, profile);
    const integrity = bundle ? bundleIntegrity(bundle) : ['未提供匯出包'];
    const environment = integrity.length || untrusted.length ? [] : [...bindSnapshot(bundle.registry, expectation.environment).failures, ...bundleJars(bundle.manifest, expectation.jars),
        ...configFailures(expectation.configFiles || [], pluginsRoot)];
    const blocked = untrusted.length ? 'UNTRUSTED_EXPECTATION' : integrity.length ? 'MISSING_EVIDENCE' : environment.length ? 'WRONG_ENVIRONMENT' : null;
    const records = blocked ? null : indexSnapshot(bundle.registry);
    const items = expectation.registrations.map(entry => {
        if (blocked) return { id: entry.id, status: blocked, findings: [] };
        if (entry.unresolved) return { id: entry.id, status: 'NOT_COVERED', findings: [{ status: 'NOT_COVERED', reason: entry.unresolved }] };
        const findings = compareRecord(entry, records.get(entry.id), expectation.pluginName);
        return { id: entry.id, status: findings[0]?.status || 'MATCH', findings };
    });
    const expected = new Set(expectation.registrations.map(entry => entry.id));
    if (records) for (const [id, record] of records)
        if (record.addon === expectation.pluginName && !expected.has(id)) items.push({ id, status: 'UNEXPECTED', findings: [{ status: 'UNEXPECTED' }] });
    const summary = {};
    for (const { status } of items) summary[status] = (summary[status] || 0) + 1;
    const failing = items.filter(entry => entry.status !== 'MATCH');
    const trust = blocked ? null : bundleTrust(bundle, profile, manifestSha256);
    return { addon: expectation.addon, commit: expectation.commit, verdict: !failing.length ? (trust.level === 'PINNED' ? 'PASS' : 'CONTENT_MATCH') : failing.every(entry => INCOMPLETE.has(entry.status)) ? 'INCOMPLETE' : 'FAIL',
        expected: expected.size, summary, failures: [...untrusted, ...integrity, ...environment], trust, items: failing,
        coverage: { registration: blocked ? 'NOT_RUN' : 'COVERED', processing: 'NOT_COVERED', execution: 'NOT_RUN' } };
}

function verifyAll(expectations, bundle, options) {
    const addons = expectations.map(entry => verify(entry, bundle, options));
    const duplicate = addons.map(entry => entry.addon).find((name, index, all) => all.indexOf(name) !== index);
    if (duplicate) throw new Error('預期表重複：' + duplicate);
    requireUniqueIds(expectations);
    const verdicts = addons.map(entry => entry.verdict);
    return { schema: 'OB-SF Registration Verification 1', bundle: bundle ? bundleIdentity(bundle) : null,
        verdict: verdicts.length ? VERDICTS.find(value => verdicts.includes(value)) : 'INCOMPLETE',
        scope: '只涵蓋註冊內容；機器加工流程與執行結果不在此證據範圍', addons };
}

function main(argv) {
    const options = parseOptions(argv, ['expected', 'bundle', 'plugins-root', 'manifest-sha256', 'integration', 'integration-sha256', 'out']);
    if (options['manifest-sha256'] && !/^[0-9a-f]{64}$/.test(options['manifest-sha256'])) throw new Error('--manifest-sha256 必須是 64 位小寫十六進位');
    if (options.integration && options.out && fs.existsSync(options.out)) throw new Error('集中驗收結果不覆寫既有檔案：' + options.out);
    if (Boolean(options.integration) !== Boolean(options['integration-sha256'])) throw new Error('--integration 與 --integration-sha256 必須一起提供');
    if (!options.expected) throw new Error('缺少 --expected');
    const files = options.expected.split(',').flatMap(target => (fs.statSync(target).isDirectory()
        ? fs.readdirSync(target).filter(name => name.endsWith('.expected.json')).sort().map(name => path.join(target, name)) : [target]));
    const expectations = files.map(file => JSON.parse(fs.readFileSync(file, 'utf8')));
    let integration = null;
    if (options.integration) {
        if (!fs.statSync(options.expected).isDirectory()) throw new Error('集中驗收的 --expected 必須是整合工作樹的預期表目錄');
        const checked = integrationFailures({ expectedRoot: path.resolve(options.expected), input: readInput(options.integration, options['integration-sha256']), scriptRoot: __dirname, addons: expectations.map(entry => entry.addon) });
        if (checked.failures.length) throw new Error('集中驗收輸入不完整：' + checked.failures.join('；'));
        integration = { ...checked.scope, inputSha256: options['integration-sha256'] };
    }
    const result = verifyAll(expectations, options.bundle ? readBundle(options.bundle) : null, { pluginsRoot: options['plugins-root'] || null, manifestSha256: options['manifest-sha256'] || null });
    result.acceptance = integration ? { mode: 'INTEGRATED', ...integration } : { mode: 'TRACK_ONLY', addons: result.addons.map(entry => entry.addon), note: '只代表列出的附屬，不是集中驗收結果' };
    if (options.out) fs.writeFileSync(options.out, JSON.stringify(result, null, 1) + '\n');
    for (const entry of result.addons) console.log(entry.verdict + ' ' + entry.addon + ' ' + JSON.stringify(entry.summary) + [...entry.failures, ...(entry.trust?.reasons || [])].map(reason => ' ' + reason).join('；'));
    console.log(result.verdict + ' ' + result.acceptance.mode + '（' + result.acceptance.addons.join('、') + '）');
    process.exitCode = result.verdict === 'PASS' ? 0 : 1;
}

if (require.main === module) main(process.argv.slice(2));

module.exports = { verify, verifyAll, SCHEMA };
