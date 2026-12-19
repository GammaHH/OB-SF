const UNVERIFIED = Object.freeze(['配方選擇', '材料消耗', '輸出交付']);
const NATIVE_DISPATCH_FIELDS = Object.freeze(['dispatch', 'originRecipeId', 'sourceEnabled', 'targetMachine', 'direction', 'seconds']);
const DIRECTION_BY_LINE = Object.freeze({ 337: 'forward', 338: 'reverse' });
const POSTSETUP = /(^|\/)PostSetup\.java$/;

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

function evidenceScope(recipe) {
    const proof = recipe?.machineEvidence?.runtimeRegistration;
    if (proof === undefined) return { level: 'none', runtimeVerified: false, unverified: [] };
    if (!isObject(proof) || proof.scope !== 'registration-only' || proof.phase !== 'startup-postsetup')
        return { level: 'unrecognized', runtimeVerified: false, unverified: [...UNVERIFIED] };
    return { level: 'registration-only', runtimeVerified: false, unverified: [...UNVERIFIED], proof };
}

function scopeLine(recipe) {
    const scope = evidenceScope(recipe);
    if (scope.level === 'none') return null;
    if (scope.level === 'unrecognized')
        return '證據範圍：無法辨識，視為未驗證（不是 Runtime Verified）；配方選擇、材料消耗、輸出交付皆尚未驗證。';
    return '證據範圍：僅啟動註冊證據（registration-only）；實際' + scope.unverified.join('、') + '尚未驗證，不等於 Runtime Verified。';
}

function dispatchCompatibility(recipe) {
    const scope = evidenceScope(recipe);
    if (scope.level !== 'registration-only') return null;
    const native = recipe.machineEvidence;
    const { proof } = scope;
    const derived = {};
    if (!Object.hasOwn(native, 'dispatch') && isObject(proof.source) && POSTSETUP.test(proof.source.file || '') &&
        Number.isSafeInteger(proof.source.line)) derived.dispatch = { file: proof.source.file, line: proof.source.line };
    if (!Object.hasOwn(native, 'seconds') && Number.isSafeInteger(proof.sourceSeconds) && proof.sourceSeconds > 0)
        derived.seconds = proof.sourceSeconds;
    if (!Object.hasOwn(native, 'direction') && derived.dispatch && Object.hasOwn(DIRECTION_BY_LINE, derived.dispatch.line))
        derived.direction = DIRECTION_BY_LINE[derived.dispatch.line];
    const present = NATIVE_DISPATCH_FIELDS.filter(field => Object.hasOwn(native, field));
    const missing = NATIVE_DISPATCH_FIELDS.filter(field => !present.includes(field) && !Object.hasOwn(derived, field));
    return { present, derived, missing,
        effectiveProcessingTicks: Object.hasOwn(native, 'effectiveProcessingTicks') ? native.effectiveProcessingTicks : null };
}

function compatibilityLine(recipe) {
    const info = dispatchCompatibility(recipe);
    if (!info || info.present.includes('dispatch') || !info.missing.length) return null;
    const reason = info.missing.includes('originRecipeId')
        ? '（冶煉爐主來源 SlimefunItemSetup.java:809 尚未解析，未補造）' : '（來源未提供，未補造）';
    return '路線欄位：缺少 ' + info.missing.join('、') + reason + '；dispatch／seconds／direction 僅來自啟動註冊證據。';
}

module.exports = { evidenceScope, scopeLine, dispatchCompatibility, compatibilityLine, NATIVE_DISPATCH_FIELDS, UNVERIFIED };
