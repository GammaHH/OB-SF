const fs = require('node:fs');
const { compare, formatSummary } = require('./lib/structured-data-diff.cjs');
const sf5 = require('./lib/sf5-parser-diff-profile.cjs');

function jsonProfile(config) {
    const { recordsField, identity, policy, gate, schemaVersion } = config;
    if (!Array.isArray(identity) || !identity.length || !identity.every(field => typeof field === 'string' && field)) {
        throw new Error('JSON profile requires a nonempty identity field list');
    }
    return {
        validate: data => {
            if (schemaVersion !== undefined && data?.schemaVersion !== schemaVersion) {
                throw new Error('Unexpected input schemaVersion');
            }
        },
        records: data => recordsField ? data?.[recordsField] : data,
        identity: record => identity.map(field => record?.[field]),
        policy,
        gate
    };
}

function main([before, after, output, ...flags]) {
    if (!before || !after || !output) {
        throw new Error('Usage: node structured-diff.cjs BEFORE AFTER NEW_REPORT (--profile=sf5|--config=FILE) [--gate=report|retain|semantic|strict]');
    }
    const options = Object.create(null);
    for (const arg of flags) {
        const match = /^--(profile|config|gate)=(.+)$/.exec(arg);
        if (!match || Object.hasOwn(options, match[1])) throw new Error('Invalid argument: ' + arg);
        options[match[1]] = match[2];
    }
    const profile = options.profile === 'sf5' && !options.config ? sf5 :
        options.config && !options.profile ? jsonProfile(JSON.parse(fs.readFileSync(options.config, 'utf8').replace(/^\uFEFF/, ''))) : null;
    if (!profile) throw new Error('Select --profile=sf5 or --config=FILE');
    const gates = {
        report: {}, retain: { removed: 0, modified: 0 },
        semantic: { added: 0, removed: 0, semantic: 0 }, strict: { added: 0, removed: 0, modified: 0 }
    };
    const mode = options.gate ?? 'report';
    if (!Object.hasOwn(gates, mode)) throw new Error('Unknown gate: ' + mode);
    const report = compare(fs.readFileSync(before), fs.readFileSync(after), profile, gates[mode]);
    fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
    console.log(formatSummary(report));
    if (report.violations.length) process.exitCode = 2;
}

try {
    main(process.argv.slice(2));
} catch (error) {
    console.error(error.message);
    process.exitCode = 1;
}
