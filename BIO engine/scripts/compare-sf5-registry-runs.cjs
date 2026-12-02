const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { compare } = require('./lib/structured-data-diff.cjs');
const profile = require('./lib/sf5-parser-diff-profile.cjs');

function read(directory, name) {
    return JSON.parse(fs.readFileSync(path.join(directory, name), 'utf8'));
}

function group(values, key) {
    const result = Object.create(null);
    for (const value of values) {
        const name = key(value);
        result[name] = (result[name] ?? 0) + 1;
    }
    return result;
}

function main([baselineDir, runtimeDir, output]) {
    if (!baselineDir || !runtimeDir || !output) throw new Error('Usage: node compare-sf5-registry-runs.cjs BASELINE_DIR RUNTIME_DIR NEW_REPORT.json');
    const baseline = read(baselineDir, 'Normalized Recipes.json');
    const runtime = read(runtimeDir, 'Normalized Recipes.json');
    const comparison = read(runtimeDir, 'SF5 Runtime Registry Comparison.json');
    const bytes = fs.readFileSync(path.join(runtimeDir, comparison.evidence.file));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), comparison.evidence.sha256);
    const snapshot = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''));
    assert.equal(snapshot.jarSha256, comparison.evidence.jarSha256);
    const diff = compare(fs.readFileSync(path.join(baselineDir, 'Normalized Recipes.json')),
        fs.readFileSync(path.join(runtimeDir, 'Normalized Recipes.json')), profile, { removed: 0, modified: 0 });
    const ids = rows => rows.map(row => row.identity[0]);
    const added = ids(diff.added), removed = ids(diff.removed), modified = ids(diff.modified);
    const pending = comparison.diagnosticEvidence.filter(row => row.code === 'MACHINE_RECIPE_CALL_PENDING');
    const subclass = comparison.diagnosticEvidence.filter(row => row.classification === 'subclass-behavior');
    const beforeItems = new Set(baseline.items.map(item => item.id));
    const afterItems = new Set(runtime.items.map(item => item.id));
    const report = {
        evidence: comparison.evidence,
        baseline: baseline.stats,
        runtime: runtime.stats,
        recipes: { before: diff.summary.before, after: diff.summary.after, retained: diff.summary.unchanged, added, removed, modified },
        items: { added: [...afterItems].filter(id => !beforeItems.has(id)), removed: [...beforeItems].filter(id => !afterItems.has(id)) },
        differences: diff,
        capture: {
            items: snapshot.items.length,
            enabled: snapshot.items.filter(item => item.enabled === true).length,
            disabled: snapshot.items.filter(item => item.enabled === false).length,
            phase: snapshot.phase,
            processingRows: comparison.processing.length,
            recipeEvidence: group(comparison.recipeEvidence, row => row.classification),
            conflicts: comparison.differences.length,
            fieldIssues: group(snapshot.items.flatMap(item => item.issues), issue => issue.field)
        },
        pending: group(pending, row => row.kind.split('.')[0]),
        pendingDetails: pending,
        subclass: {
            total: subclass.length,
            byRegistration: group(subclass, row => row.registration ?? 'unknown'),
            observedEnabled: subclass.filter(row => row.registration === 'Runtime Observed' && row.enabled === true).length,
            details: subclass
        },
        machines: snapshot.items.filter(item => /^(?:FREEZER|ORE_WASHER|ELECTRIC_FURNACE(?:_[23])?)$/.test(item.id))
            .map(item => ({
                id: item.id, enabled: item.enabled, settings: item.settings,
                processing: item.processingRecipes?.length,
                ticks: item.processingRecipes ? group(item.processingRecipes, row => row.ticks) : undefined,
                multiOutput: item.processingRecipes?.filter(row => row.outputs.length > 1).length,
                multiblockRegistrations: item.multiblockRegistrations?.length, display: item.displayRecipes?.length
            }))
    };
    fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
    for (const id of added) {
        assert.ok(comparison.recipeEvidence.some(row => row.recipeId === id && row.classification === 'Runtime Verified' &&
            row.pointer && row.verifiedFields?.includes('effectiveProcessingTicks')),
            'added recipe missing evidence: ' + id);
    }
    assert.equal(diff.violations.length, 0, 'normalized recipe regression gate failed');
    console.log(JSON.stringify({ ...report.recipes, ...report.capture, pending: report.pending,
        subclass: report.subclass.byRegistration, machines: report.machines }));
}

try {
    main(process.argv.slice(2));
} catch (error) {
    console.error(error.message);
    process.exitCode = 1;
}
