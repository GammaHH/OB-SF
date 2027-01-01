'use strict';

const { isDeepStrictEqual } = require('node:util');
const { bioCapacity, digest } = require('./contract.cjs');
const reader = require('../BIO 相關模組/搜尋介面模塊/bio_reader_v4.js');

function sourceDigest(doc, record, metadata) {
    const { path, target, metBindings, sourceRecipeRefs, device, publication } = record;
    return digest(JSON.stringify({
        path, target, metBindings, sourceRecipeRefs, device,
        itemId: publication.itemId, config: publication.config, decision: publication.decision,
        evidence: publication.metEvidenceSHA256, timing: publication.timingBasis,
        page: [metadata.type, metadata.id, metadata.minecraft_id, metadata.preview_evidence, metadata.preview_recipe_provider],
        registry: doc.normalizedSourceSHA256, decisionRecord: doc.reviewDecisions[target],
        snapshot: doc.metricSnapshots?.[target]
    }));
}

function reviewFields(doc, record, metadata, parsed, approvalKey) {
    const { target, device, metBindings, publication } = record;
    const { itemId, metricSourceSHA256 } = publication;
    const previous = doc.metricValues?.[target];
    const fields = [];
    const invalid = () => { throw Error('MET 欄位來源、層級或路線身分不符'); };
    if (!metricSourceSHA256 && metBindings.every(binding => !Object.hasOwn(binding, 'metrics')))
        return { target, itemId, reason: 'NO_SOURCE_SNAPSHOT', fields };
    if (sourceDigest(doc, record, metadata) !== metricSourceSHA256 ||
        (previous ? digest(JSON.stringify(previous)) : undefined) !== doc.metricSnapshots?.[target] ||
        doc.reviewDecisions[target]?.itemId !== itemId || (device?.id && device.id !== itemId)) invalid();

    function assess(key, owner, source, submitted, original) {
        const visible = source ? reader.cleanMetric(source) : original;
        if (source && !isDeepStrictEqual(visible, original)) invalid();
        if (!submitted && !visible) return;
        const changed = !isDeepStrictEqual(visible, submitted);
        const problem = reader.metricProblem(submitted);
        const reason = problem || (changed && !approvalKey ? 'REVIEW_REQUIRED' : null);
        fields.push({
            ...owner, key, scope: reader.bioFields[key].scope, source: source ?? null,
            submitted: submitted ?? null, effective: reason ? null : submitted ?? null,
            origin: reason ? null : changed ? 'HH_MANUAL' : source ? 'SOURCE' : 'EXISTING',
            ...(changed && !problem && approvalKey ? { approvalKey } : {}), reason
        });
    }

    const capacity = bioCapacity(device);
    if (capacity || parsed.capacity || previous?.capacity)
        assess('capacity', { deviceId: itemId }, capacity, parsed.capacity, previous?.capacity);
    const byIndex = new Map(metBindings.map(binding => [binding.index, binding]));
    const initial = new Map(previous?.fields.map(row => [row.index, row]));
    if (byIndex.size !== metBindings.length ||
        [...byIndex.keys()].some(i => !Number.isSafeInteger(i) || !parsed.recipes[i]?.machineMetrics)) invalid();
    for (const [index, route] of parsed.recipes.entries()) {
        const binding = byIndex.get(index);
        const before = initial.get(index);
        if (!binding) {
            if (route.machineMetrics) invalid();
            for (const key of ['tick', 'energy']) {
                assess(key, { index, recipeIds:route.sourceRecipeIds || (route.sourceRecipeId ? [route.sourceRecipeId] : []),
                    machineId:route.sourceMachineId ?? null }, undefined, route[key], before?.[key]);
            }
            continue;
        }
        const ids = route.sourceRecipeIds || [route.sourceRecipeId];
        if (!isDeepStrictEqual(ids, binding.ids) ||
            route.machineMetrics.some(row => row.outputs?.[0]?.id !== itemId || row.outputs[0].qty !== route.output)) invalid();
        const owner = { index, recipeIds: ids, machineId: route.sourceMachineId ?? null };
        for (const key of ['tick', 'energy']) {
            const source = binding.metrics[key];
            reader.formatBioMetric(key, source);
            assess(key, owner, source, route[key], before?.[key]);
        }
    }
    return { target, itemId, metricSourceSHA256, fields, unresolved: fields.filter(field => field.reason).length };
}

function fieldReport(reviews, display) {
    const visible = reviews?.filter(row => row.reason || row.fields.length);
    if (!visible?.length) return [];
    const lines = ['', '## MET 欄位核對', '', '僅核對隔離資料，勾選後仍維持 MET HOLD。'];
    const reasons = { UNKNOWN:'UNKNOWN（未知）', NOT_APPLICABLE:'NOT_APPLICABLE（不適用）', ZERO:'零值',
        REVIEW_REQUIRED:'待勾選並重掃' };
    for (const review of visible) {
        lines.push('', '- ' + display(review.target) + (review.reason === 'NO_SOURCE_SNAPSHOT'
            ? ' · 舊清單缺少欄位來源快照，未判定有效值' : ' · 未解決 ' + review.unresolved + ' 欄'));
        for (const field of review.fields) {
            const { label, unit } = reader.bioFields[field.key];
            const owner = field.scope === 'device' ? '設備' : display(review.routeLabels[field.index]);
            const value = field.reason ? reasons[field.reason] :
                !field.effective ? '人工確認移除' : field.effective.qty + ' ' + unit +
                (field.origin === 'HH_MANUAL' ? '（人工確認）' : field.origin === 'EXISTING' ? '（既有）' : '（來源）');
            lines.push('  - ' + owner + ' ' + label + ' · ' + value);
        }
    }
    return lines;
}

module.exports = { sourceDigest, reviewFields, fieldReport };
