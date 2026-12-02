const { createHash } = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const order = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const encode = parts => '/' + parts.map(part => String(part).replace(/~/g, '~0').replace(/\//g, '~1')).join('/');
const object = value => value !== null && typeof value === 'object';

function matches(path, patterns = []) {
    return patterns.some(pattern => {
        const parts = pattern.split('/').slice(1);
        return parts.length === path.length && parts.every((part, index) =>
            part === '*' || part === encode([path[index]]).slice(1));
    });
}

function normalize(value, path, policy, category, inherited = 'semantic', associate = false) {
    if (matches(path, policy.excluded)) return undefined;
    const type = inherited === 'metadata' || matches(path, policy.metadata) ? 'metadata' : 'semantic';
    if (!object(value)) return type === category ? value : undefined;
    if (Array.isArray(value)) {
        const entries = value.map((entry, index) => normalize(entry, [...path, index], policy, category, type, associate));
        if (type !== category && entries.every(entry => entry === undefined)) return undefined;
        if (matches(path, policy.unordered)) {
            const present = entries.flatMap((entry, index) => {
                if (entry === undefined) return [];
                if (!associate || category !== 'metadata' || type === 'metadata') return [entry];
                return [{ value: entry, record: normalize(value[index], [...path, index], policy, 'semantic', type) }];
            });
            return present.sort((left, right) => order(JSON.stringify(left), JSON.stringify(right)));
        }
        return entries.map(entry => entry === undefined ? null : entry);
    }
    const entries = Object.keys(value).sort(order).flatMap(key => {
        const child = normalize(value[key], [...path, key], policy, category, type, associate);
        return child === undefined ? [] : [[key, child]];
    });
    return entries.length || (type === category && !Object.keys(value).length) ? Object.fromEntries(entries) : undefined;
}

function same(left, right, path, policy) {
    if (isDeepStrictEqual(left, right)) return true;
    const tolerances = policy.tolerance ?? {};
    const tolerance = tolerances[encode(path)] ??
        Object.entries(tolerances).find(([pattern]) => matches(path, [pattern]))?.[1];
    if (typeof left === 'number' && typeof right === 'number' && Number.isFinite(tolerance) && tolerance >= 0) {
        return Math.abs(left - right) <= tolerance;
    }
    if (!object(left) || !object(right) || Array.isArray(left) !== Array.isArray(right)) return false;
    if (Array.isArray(left)) {
        if (left.length !== right.length) return false;
        if (!matches(path, policy.unordered)) return left.every((entry, index) => same(entry, right[index], [...path, index], policy));
        if (!Object.keys(tolerances).length) return false;
        const assigned = Array(right.length).fill(-1);
        function assign(index, visited) {
            for (let candidate = 0; candidate < right.length; candidate++) {
                if (visited.has(candidate) || !same(left[index], right[candidate], [...path, '*'], policy)) continue;
                visited.add(candidate);
                if (assigned[candidate] < 0 || assign(assigned[candidate], visited)) {
                    assigned[candidate] = index;
                    return true;
                }
            }
            return false;
        }
        return left.every((_, index) => assign(index, new Set()));
    }
    const keys = Object.keys(left);
    return keys.length === Object.keys(right).length &&
        keys.every(key => Object.hasOwn(right, key) && same(left[key], right[key], [...path, key], policy));
}

function index(source, profile) {
    const data = JSON.parse(source.toString('utf8').replace(/^\uFEFF/, ''));
    profile.validate?.(data);
    const records = profile.records(data);
    if (!Array.isArray(records)) throw new Error('Adapter must return an array');
    const grouped = new Map();
    records.forEach((record, index) => {
        const key = profile.identity(record);
        const parts = Array.isArray(key) ? key : [key];
        if (!parts.length || !parts.every(part =>
            (typeof part === 'string' && part.trim().length > 0) ||
            (typeof part === 'number' && Number.isFinite(part)) || typeof part === 'boolean')) {
            throw new Error('Invalid identity at record ' + index);
        }
        const encoded = JSON.stringify(parts);
        const bucket = grouped.get(encoded) ?? [];
        bucket.push({ index, record });
        grouped.set(encoded, bucket);
    });
    return { sha256: hash(source), total: records.length, grouped };
}

function compare(beforeBytes, afterBytes, profile, gate = {}) {
    const policy = profile.policy ?? {};
    for (const field of ['metadata', 'excluded', 'unordered']) {
        if (policy[field] !== undefined && (!Array.isArray(policy[field]) ||
            !policy[field].every(pattern => typeof pattern === 'string' && pattern.startsWith('/')))) {
            throw new Error('Invalid comparison paths: ' + field);
        }
    }
    if (policy.tolerance !== undefined && (!object(policy.tolerance) || Array.isArray(policy.tolerance) ||
        Object.entries(policy.tolerance).some(([pattern, value]) =>
            !pattern.startsWith('/') || !Number.isFinite(value) || value < 0))) {
        throw new Error('Invalid numeric tolerance');
    }
    const before = index(beforeBytes, profile);
    const after = index(afterBytes, profile);
    const added = [], removed = [], modified = [], unchanged = [], duplicates = [];
    const keys = [...new Set([...before.grouped.keys(), ...after.grouped.keys()])].sort(order);
    for (const key of keys) {
        const identity = JSON.parse(key);
        const old = before.grouped.get(key) ?? [];
        const current = after.grouped.get(key) ?? [];
        if (old.length > 1 || current.length > 1) {
            duplicates.push({ identity, before: old, after: current });
            continue;
        }
        if (!old.length) added.push({ identity, after: current[0].record });
        else if (!current.length) removed.push({ identity, before: old[0].record });
        else {
            const previous = old[0].record;
            const next = current[0].record;
            const changed = (category, associate) => !same(
                normalize(previous, [], policy, category, 'semantic', associate),
                normalize(next, [], policy, category, 'semantic', associate), [], policy);
            const semantic = changed('semantic');
            const metadata = changed('metadata') || (!semantic && changed('metadata', true));
            const categories = [...(semantic ? ['semantic'] : []), ...(metadata ? ['metadata'] : [])];
            if (categories.length) modified.push({ identity, categories, before: previous, after: next });
            else unchanged.push(identity);
        }
    }
    const summary = {
        before: before.total, after: after.total, added: added.length, removed: removed.length,
        modified: modified.length, unchanged: unchanged.length, duplicates: duplicates.length,
        semantic: modified.filter(row => row.categories.includes('semantic')).length,
        metadata: modified.filter(row => row.categories.includes('metadata')).length
    };
    const limits = { ...profile.gate, ...gate, duplicates: 0 };
    const violations = Object.entries(limits).filter(([name, maximum]) => {
        if (!['added', 'removed', 'modified', 'duplicates', 'semantic', 'metadata'].includes(name) ||
            !Number.isSafeInteger(maximum) || maximum < 0) throw new Error('Invalid regression limit: ' + name);
        return summary[name] > maximum;
    }).map(([name, maximum]) => ({ name, maximum, actual: summary[name] }));
    return { schemaVersion: 1, sources: { before: before.sha256, after: after.sha256 },
        summary, violations, added, removed, modified, unchanged, duplicates };
}

function formatSummary({ summary, violations }) {
    const { added, removed, modified, unchanged, duplicates, semantic, metadata } = summary;
    return `Added ${added}, removed ${removed}, modified ${modified} (semantic ${semantic}, metadata ${metadata}), unchanged ${unchanged}, duplicate identities ${duplicates}. Gate ${violations.length ? 'FAILED' : 'passed'}.`;
}

module.exports = { compare, formatSummary };
