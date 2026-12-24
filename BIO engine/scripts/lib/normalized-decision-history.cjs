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

module.exports = { decisionDigest, recordDecisionChange, historyFolder };
