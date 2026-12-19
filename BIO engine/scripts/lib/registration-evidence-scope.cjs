const UNVERIFIED = Object.freeze(['配方選擇', '材料消耗', '輸出交付']);
const NATIVE_DISPATCH_FIELDS = Object.freeze(['dispatch', 'originRecipeId', 'sourceEnabled', 'targetMachine', 'direction', 'seconds']);
const DIRECTION_BY_LINE = Object.freeze({ 337: 'forward', 338: 'reverse' });
const POSTSETUP = /(^|\/)PostSetup\.java$/;
const LEVELS = Object.freeze({ none: 'none', registrationOnly: 'registration-only', unrecognized: 'unrecognized' });

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = value => typeof value === 'string' && value.length > 0;
const isPositiveInteger = value => Number.isSafeInteger(value) && value > 0;
const isLocation = value => isObject(value) && isText(value.file) && isPositiveInteger(value.line);

const fieldValidators = Object.freeze({
    dispatch: isLocation,
    originRecipeId: value => isText(value) && /^[A-Za-z0-9_-]+$/.test(value),
    sourceEnabled: value => isText(value) && /^[a-z][a-z0-9_.-]*:[A-Za-z0-9_./-]+$/.test(value),
    targetMachine: isLocation,
    direction: value => value === 'forward' || value === 'reverse',
    seconds: isPositiveInteger
});

function evidenceScope(recipe) {
    const evidence = isObject(recipe) && isObject(recipe.machineEvidence) ? recipe.machineEvidence : undefined;
    if (!evidence || !Object.hasOwn(evidence, 'runtimeRegistration'))
        return { level: LEVELS.none, runtimeVerified: false, unverified: [] };
    const proof = evidence.runtimeRegistration;
    const exact = isObject(proof) && proof.scope === 'registration-only' && proof.phase === 'startup-postsetup';
    if (!exact) return { level: LEVELS.unrecognized, runtimeVerified: false, unverified: [...UNVERIFIED], witnessed: false };
    return { level: LEVELS.registrationOnly, runtimeVerified: false, unverified: [...UNVERIFIED], proof,
        witnessed: Array.isArray(proof.captures) && proof.captures.length > 0 };
}

function scopeLine(recipe) {
    const scope = evidenceScope(recipe);
    if (scope.level === LEVELS.none) return null;
    const token = ' <!-- obsf:evidence-scope-level ' + scope.level + ' -->';
    if (scope.level === LEVELS.unrecognized)
        return '證據範圍：無法辨識，視為未驗證（不是 Runtime Verified）；配方選擇、材料消耗、輸出交付皆尚未驗證。' + token;
    return '宣告的證據範圍：僅啟動註冊證據（registration-only）' + (scope.witnessed ? '' : '，缺少見證資料') +
        '；實際' + scope.unverified.join('、') + '尚未驗證，不等於 Runtime Verified。' + token;
}

function scopeLevelOf(line) {
    const match = typeof line === 'string' ? line.match(/ <!-- obsf:evidence-scope-level (registration-only|unrecognized) -->$/) : null;
    return match ? match[1] : null;
}

function dispatchCompatibility(recipe) {
    const scope = evidenceScope(recipe);
    if (scope.level !== LEVELS.registrationOnly) return null;
    const native = recipe.machineEvidence;
    const { proof } = scope;
    const present = [], invalid = [], derived = {};
    for (const field of NATIVE_DISPATCH_FIELDS) {
        if (!Object.hasOwn(native, field)) continue;
        (fieldValidators[field](native[field]) ? present : invalid).push(field);
    }
    const open = field => !present.includes(field);
    if (open('dispatch') && isLocation(proof.source) && POSTSETUP.test(proof.source.file))
        derived.dispatch = { file: proof.source.file, line: proof.source.line };
    if (open('seconds') && isPositiveInteger(proof.sourceSeconds)) derived.seconds = proof.sourceSeconds;
    const dispatchLine = present.includes('dispatch') ? native.dispatch.line : derived.dispatch?.line;
    if (open('direction') && Object.hasOwn(DIRECTION_BY_LINE, dispatchLine)) derived.direction = DIRECTION_BY_LINE[dispatchLine];
    const missing = NATIVE_DISPATCH_FIELDS.filter(field => open(field) && !Object.hasOwn(derived, field));
    const ticks = native.effectiveProcessingTicks;
    return { present, invalid, derived, missing,
        effectiveProcessingTicks: Number.isSafeInteger(ticks) && ticks >= 0 ? ticks : null };
}

function compatibilityLine(recipe) {
    const info = dispatchCompatibility(recipe);
    if (!info || (!info.missing.length && !info.invalid.length)) return null;
    if (info.present.includes('dispatch') && !info.invalid.length) return null;
    const parts = [];
    if (info.missing.length) parts.push('缺少 ' + info.missing.join('、') +
        (info.missing.includes('originRecipeId') ? '（冶煉爐主來源 SlimefunItemSetup.java:809 尚未解析，未補造）' : '（來源未提供，未補造）'));
    if (info.invalid.length) parts.push('欄位格式無效 ' + info.invalid.join('、') + '（不視為已提供來源）');
    return '路線欄位：' + parts.join('；') + '；dispatch／seconds／direction 僅來自啟動註冊證據。';
}

function groupScope(recipes) {
    const entries = recipes.map(recipe => ({ recipeId: recipe.recipeId, level: evidenceScope(recipe).level }));
    const limited = entries.filter(entry => entry.level !== LEVELS.none);
    return { entries, limited, mixed: limited.length > 0 && limited.length < entries.length };
}

function markerLines(recipes) {
    return groupScope(recipes).limited.map(entry => '<!-- obsf:evidence-scope ' + entry.level +
        '; unverified=' + UNVERIFIED.join(',') + '; recipe=' + entry.recipeId + ' -->');
}

function previewNotice(recipes) {
    const group = groupScope(recipes);
    if (!group.limited.length) return [];
    const label = level => level === LEVELS.registrationOnly ? '僅啟動註冊證據' :
        level === LEVELS.unrecognized ? '證據範圍無法辨識（視為未驗證）' : '一般來源';
    const title = group.mixed ? '混合證據範圍的合併路線' : group.limited[0].level === LEVELS.registrationOnly
        ? '僅啟動註冊證據（registration-only）' : '證據範圍無法辨識，視為未驗證';
    const lines = ['> [!warning] ' + title];
    if (group.entries.length > 1) lines.push('> 來源配方：' + group.entries.map(entry => entry.recipeId + '＝' + label(entry.level)).join('；'));
    lines.push('> ' + (group.mixed ? '上列受限來源：' : '') + UNVERIFIED.map(stage => stage + '尚未驗證').join('；') +
        '。不等於 Runtime Verified。');
    return lines;
}

module.exports = { evidenceScope, scopeLine, scopeLevelOf, dispatchCompatibility, compatibilityLine, groupScope,
    markerLines, previewNotice, NATIVE_DISPATCH_FIELDS, UNVERIFIED, LEVELS };
