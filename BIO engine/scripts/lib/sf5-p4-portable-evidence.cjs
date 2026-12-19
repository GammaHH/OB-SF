const fs = require('node:fs');
const path = require('node:path');

const sha = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const requireBundle = (condition, label) => {
    if (!condition) throw new Error('Invalid P4 portable evidence: ' + label);
};

function approvedFile(approved, original, filename) {
    const keys = [path.win32.join(original, filename), path.posix.join(original, filename)];
    const digests = new Set(keys.filter(key => Object.hasOwn(approved, key)).map(key => approved[key]));
    requireBundle(digests.size === 1 && sha([...digests][0]), 'missing or ambiguous approved ' + filename);
    return [...digests][0];
}

function locateBundles(directory, rows, approved) {
    const store = path.join(directory, 'bundles');
    const parent = fs.lstatSync(store, { throwIfNoEntry: false });
    requireBundle(!parent || parent.isDirectory(), 'unsafe bundles directory');

    const sessions = new Map();
    for (const row of rows) {
        for (const capture of row.runtime) {
            requireBundle(typeof capture.bundle === 'string' &&
                (path.win32.isAbsolute(capture.bundle) || path.posix.isAbsolute(capture.bundle)), 'invalid approved bundle reference');
            const manifest = approvedFile(approved, capture.bundle, 'manifest.json');
            const registry = approvedFile(approved, capture.bundle, 'registry.json');
            const prior = sessions.get(capture.context);
            if (prior) {
                requireBundle(prior.manifest === manifest && prior.registry === registry &&
                    prior.session === capture.session, 'inconsistent bundle identity for context');
                continue;
            }
            const target = parent ? path.join(store, manifest) : capture.bundle;
            requireBundle(path.isAbsolute(target) && fs.lstatSync(target, { throwIfNoEntry: false })?.isDirectory(),
                'bundle directory not found for ' + manifest);
            sessions.set(capture.context, { session: capture.session, manifest, registry, target,
                hashes: { [path.join(target, 'manifest.json')]: manifest, [path.join(target, 'registry.json')]: registry } });
        }
    }
    return sessions;
}

module.exports = { locateBundles };
