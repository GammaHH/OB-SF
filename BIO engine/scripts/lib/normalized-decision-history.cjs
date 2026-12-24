const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');

const historyFolder = '開發資料/review/normalized-decision-history';

function decisionDigest(decision) {
    if (!decision) return null;
    const { reviewed, fingerprint, name, folder, external, obtainment, recipeId, stageRecipeIds = {}, clearedStages = [], preferredUpdate } = decision;
    return createHash('sha256').update(JSON.stringify([Boolean(reviewed), fingerprint, name, folder, Boolean(external),
        obtainment || '', recipeId || null, Object.entries(stageRecipeIds).sort(([a], [b]) => a.localeCompare(b)),
        preferredUpdate ? [preferredUpdate.mode, preferredUpdate.path, preferredUpdate.sha256] : null,
        ...(clearedStages.length ? [[...clearedStages].sort()] : [])])).digest('hex');
}

function recordDecisionChange(root, action, target, previous, next) {
    if (!previous || decisionDigest(previous) === decisionDigest(next)) return null;
    const recordedAt = new Date().toISOString();
    const relative = historyFolder + '/' + recordedAt.replace(/[:.]/g, '-') + '-' + randomUUID() + '.json';
    const file = path.join(root, relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ schemaVersion: 1, action, target, recordedAt, previous, next: next || null }, null, 2) + '\n', { flag: 'wx' });
    return relative;
}

function decisionState(root, target, decision) {
    const directory = path.join(root, historyFolder);
    const records = !fs.existsSync(directory) ? [] : fs.readdirSync(directory).filter(name => {
        if (!name.endsWith('.json')) return false;
        try { return JSON.parse(fs.readFileSync(path.join(directory, name), 'utf8')).target === target; } catch { return true; }
    }).sort();
    return (decisionDigest(decision) || 'none') + '.' + createHash('sha256').update(JSON.stringify(records)).digest('hex').slice(0, 16);
}

module.exports = { decisionState, decisionDigest, recordDecisionChange, historyFolder };
