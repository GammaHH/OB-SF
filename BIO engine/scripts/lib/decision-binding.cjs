const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { workspaceName } = require('./bio-workspace.cjs');
const { readDecisionHistory, formalUpdateFolder } = require('./normalized-decision-history.cjs');
const { activeRevocation, createGlobalBaseDecisionIndex, createGlobalAmbiguityDecisionIndex } =
    require('../../BIO 相關模組/MC解析器模塊/dependencies/review_registry');

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

function readDecisionRegistry(root) {
    const file = path.join(root, workspaceName(root, 'decisions'));
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
}

function vanillaDecisionState(registry) {
    const base = createGlobalBaseDecisionIndex(registry), choices = createGlobalAmbiguityDecisionIndex(registry);
    return {
        globals: Object.fromEntries([
            ...[...base.externalItemIds.keys()].map(id => ['base-item:' + id, 'external']),
            ...[...base.candidateByCycle].map(([id, value]) => ['base-cycle:' + id, value.itemId]),
            ...[...choices.selections].map(([id, value]) => ['ambiguity-group:' + id, value.candidateId]),
            ...[...choices.alternativePreferences].map(([id, value]) => ['alternative-preference:' + id, value.candidateId])
        ].sort(([a], [b]) => a.localeCompare(b))),
        entry(id) {
            const saved = registry.targets?.[id];
            return digest([saved ? [saved.sourceFingerprint || null, saved.lockedBaseDecisions || [], saved.lockedAmbiguityDecisions || []] : null,
                base.externalItemIds.has(id), Boolean(activeRevocation(registry, 'base-item', id))]);
        }
    };
}

function bindVanillaDecisions(registry, identities) {
    const state = vanillaDecisionState(registry);
    return { schemaVersion: 1, globals: state.globals, entries: Object.fromEntries(identities.map(id => [id, state.entry(id)])) };
}

const itemIdOf = entry => entry.identity.startsWith('sf:') ? 'slimefun:' + entry.identity.slice(3) : entry.identity;

function provenFormalUpdate(root, entry, manifest, bound) {
    const evidence = entry.draftMetadata.preview_evidence, stamp = /\/normalized-([a-zA-Z0-9_-]+)$/.exec(manifest.batchDirectory)?.[1];
    if (!stamp || bound.mode !== 'formal-update' || Object.keys(bound).length !== 2 || !entry.sourcePath ||
        entry.draftMetadata.preview_formal_sha256 || manifest.stageChanges?.[entry.targetPath] ||
        !/^參考資料\/OB-SF Normalized\/[a-zA-Z0-9_-]+\.json$/.test(evidence)) return false;
    try {
        const text = fs.readFileSync(path.join(root, evidence), 'utf8');
        const record = JSON.parse(fs.readFileSync(path.join(root, formalUpdateFolder, stamp + '.json'), 'utf8'));
        return createHash('sha256').update(text).digest('hex') === manifest.normalizedSourceSHA256 && !JSON.parse(text).completeness &&
            record.schemaVersion === 1 && record.manifest === manifest.batchDirectory + '/BIO Publication.json' &&
            record.manifest === entry.draftMetadata.preview_manifest && record.normalizedSourceSHA256 === manifest.normalizedSourceSHA256 &&
            record.items?.[entry.targetPath] === bound.itemId;
    } catch { return false; }
}

function createDecisionGate(root, manifest, currentInput) {
    const registry = readDecisionRegistry(root), normalized = registry.normalizedTargets || {};
    const binding = manifest.vanillaDecisions?.schemaVersion === 1 ? manifest.vanillaDecisions : null;
    const inputsUnchanged = manifest.inputFingerprint === currentInput;
    let vanilla, changedGlobals, history;
    const missing = message => ({ code: 'REVIEW_BINDING_MISSING', message });
    const changed = message => ({ code: 'REVIEW_DECISION_CHANGED', message });
    return entry => {
        if (entry.draftSource) {
            const source = entry.draftMetadata.preview_registry_sha256;
            if (entry.draftSource !== 'plugin' || !source && !(manifest.normalizedSourceSHA256 && entry.draftMetadata.preview_manifest)) return null;
            const sameSource = Boolean(source) && source === manifest.normalizedSourceSHA256;
            const itemId = itemIdOf(entry), bound = sameSource && manifest.reviewDecisions?.[entry.targetPath];
            history ??= readDecisionHistory(root);
            if (!bound) return sameSource && inputsUnchanged && !manifest.reviewDecisions && !history.changed(itemId) ? null
                : missing('此 Preview 缺少來源或審核決策綁定，無法確認是否過期。請依目前決策重新產生 Preview');
            if (bound.itemId === itemId && provenFormalUpdate(root, entry, manifest, bound)) return null;
            if (bound.itemId !== itemId || typeof bound.sha256 !== 'string' || Object.keys(bound).length !== 2)
                return missing('此 Preview 的審核決策綁定與物品或更新方式不符。請依目前決策重新產生 Preview：' + itemId);
            return history.state(itemId, normalized[itemId]) === bound.sha256 ? null
                : changed('產生此 Preview 後，審核決策已變更、退回或撤銷。請依目前決策重新產生 Preview：' + bound.itemId);
        }
        if (entry.kind !== 'item') return null;
        const saved = binding?.entries?.[entry.identity];
        if (!saved) return inputsUnchanged ? null
            : missing('此 Vanilla Preview 沒有審核決策綁定，且來源／決策／Mapping 已變更。請重新產生 Preview');
        vanilla ??= vanillaDecisionState(registry);
        changedGlobals ??= Object.entries(binding.globals || {}).filter(([key, value]) => vanilla.globals[key] !== value).map(([key]) => key);
        if (saved !== vanilla.entry(entry.identity))
            return changed('產生此 Preview 後，原版審核決策已變更或撤銷。請重新產生 Preview：' + entry.identity);
        return changedGlobals.length ? changed('產生此批次後，共用原版決策已變更或撤銷：' + changedGlobals.slice(0, 5).join('、') +
            (changedGlobals.length > 5 ? ' 等 ' + changedGlobals.length + ' 項' : '') + '。請重新產生 Preview') : null;
    };
}

module.exports = { readDecisionRegistry, bindVanillaDecisions, createDecisionGate };
