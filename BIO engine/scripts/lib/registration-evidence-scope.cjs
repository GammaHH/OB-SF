const UNVERIFIED = Object.freeze(['配方選擇', '材料消耗', '輸出交付']);
const NATIVE_DISPATCH_FIELDS = Object.freeze(['dispatch', 'originRecipeId', 'sourceEnabled', 'targetMachine', 'direction', 'seconds']);
const POSTSETUP_FILE = 'io/github/thebusybiscuit/slimefun5/implementation/setup/PostSetup.java';
const PRODUCER_ROUTES = Object.freeze({
    'slimefun:ELECTRIC_INGOT_FACTORY': Object.freeze({ line: 337, seconds: 8, direction: 'forward' }),
    'slimefun:ELECTRIC_INGOT_FACTORY_2': Object.freeze({ line: 337, seconds: 8, direction: 'forward' }),
    'slimefun:ELECTRIC_INGOT_FACTORY_3': Object.freeze({ line: 337, seconds: 8, direction: 'forward' }),
    'slimefun:ELECTRIC_INGOT_PULVERIZER': Object.freeze({ line: 338, seconds: 3, direction: 'reverse' })
});
const EXPECTED_CAPTURES = 2;
const LEVELS = Object.freeze({ none: 'none', registrationOnly: 'registration-only', unrecognized: 'unrecognized' });
const DUST_DISPATCH_ONLY_FIELDS = Object.freeze(['originRecipeId', 'sourceEnabled', 'targetMachine', 'direction', 'seconds']);
const STATUS = Object.freeze({ notApplicable: 'not-applicable', present: 'present', derived: 'derived', missing: 'missing', invalid: 'invalid', conflicting: 'conflicting' });

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = value => typeof value === 'string' && value.length > 0;
const isPositiveInteger = value => Number.isSafeInteger(value) && value > 0;
const isLocation = value => isObject(value) && isText(value.file) && isPositiveInteger(value.line);
const sameLocation = (a, b) => isLocation(a) && isLocation(b) && a.file === b.file && a.line === b.line;
const isSha256 = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);

const fieldValidators = Object.freeze({
    dispatch: isLocation,
    originRecipeId: value => isText(value) && /^[A-Za-z0-9_-]+$/.test(value),
    sourceEnabled: value => isText(value) && /^[a-z][a-z0-9_.-]*:[A-Za-z0-9_./-]+$/.test(value),
    targetMachine: isLocation,
    direction: value => value === 'forward' || value === 'reverse',
    seconds: isPositiveInteger
});

function validCapture(capture) {
    return isObject(capture) && isText(capture.sessionId) && isText(capture.context) &&
        isSha256(capture.manifestSha256) && isSha256(capture.registrySha256) &&
        isText(capture.registryPointer) && /^\/items\/\d+\/processingRecipes\/\d+$/.test(capture.registryPointer) &&
        isPositiveInteger(capture.traceSequence) && isPositiveInteger(capture.captureSequence);
}

function witnessShape(proof) {
    const captures = Array.isArray(proof.captures) ? proof.captures : null;
    if (!captures || !captures.length) return { total: 0, valid: 0, complete: false, absent: true };
    const valid = captures.filter(validCapture);
    const distinct = key => new Set(valid.map(capture => capture[key])).size === valid.length;
    return { total: captures.length, valid: valid.length, absent: false,
        complete: captures.length === EXPECTED_CAPTURES && valid.length === EXPECTED_CAPTURES && distinct('sessionId') && distinct('context') };
}

function evidenceScope(recipe) {
    const evidence = isObject(recipe) && isObject(recipe.machineEvidence) ? recipe.machineEvidence : undefined;
    if (!evidence || !Object.hasOwn(evidence, 'runtimeRegistration'))
        return { level: LEVELS.none, runtimeVerified: false, unverified: [] };
    const proof = evidence.runtimeRegistration;
    const exact = isObject(proof) && proof.scope === 'registration-only' && proof.phase === 'startup-postsetup';
    if (!exact) return { level: LEVELS.unrecognized, runtimeVerified: false, unverified: [...UNVERIFIED], witnessed: false,
        witness: { total: 0, valid: 0, complete: false, absent: true } };
    const witness = witnessShape(proof);
    return { level: LEVELS.registrationOnly, runtimeVerified: false, unverified: [...UNVERIFIED], proof, witnessed: witness.complete, witness };
}

function witnessText(witness) {
    if (witness.complete) return '，見證資料形狀完整但未於此獨立驗證';
    if (witness.absent) return '，缺少見證資料';
    return '，見證資料不完整或格式無效（有效 ' + witness.valid + '／' + Math.max(witness.total, EXPECTED_CAPTURES) + '）';
}

function scopeLine(recipe) {
    const scope = evidenceScope(recipe);
    if (scope.level === LEVELS.none) return null;
    const token = ' <!-- obsf:evidence-scope-level ' + scope.level + ' -->';
    if (scope.level === LEVELS.unrecognized)
        return '證據範圍：無法辨識，視為未驗證（不是 Runtime Verified）；配方選擇、材料消耗、輸出交付皆尚未驗證。' + token;
    return '宣告的證據範圍：僅啟動註冊證據（registration-only）' + witnessText(scope.witness) +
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
    const contract = Object.hasOwn(PRODUCER_ROUTES, recipe.machineId) ? PRODUCER_ROUTES[recipe.machineId] : null;
    const proofSource = isLocation(proof.source) ? proof.source : null;
    const sourceBound = Boolean(contract && proofSource && proofSource.file === POSTSETUP_FILE && proofSource.line === contract.line);
    const secondsBound = sourceBound && proof.sourceSeconds === contract.seconds;
    const dustFamily = Boolean(contract) || DUST_DISPATCH_ONLY_FIELDS.some(field => Object.hasOwn(native, field));
    const fields = {}, derived = {};
    const set = (field, status, reason) => { fields[field] = { status, ...(reason ? { reason } : {}) }; };
    for (const field of NATIVE_DISPATCH_FIELDS) {
        if (!dustFamily && field !== 'dispatch') { set(field, STATUS.notApplicable); continue; }
        const stored = Object.hasOwn(native, field);
        if (stored && !fieldValidators[field](native[field])) { set(field, STATUS.invalid); continue; }
        if (stored) {
            let conflict = false;
            if (field === 'dispatch' && proofSource) conflict = !sameLocation(native.dispatch, proofSource);
            if (field === 'seconds') conflict = (contract && native.seconds !== contract.seconds) ||
                (isPositiveInteger(proof.sourceSeconds) && native.seconds !== proof.sourceSeconds);
            if (field === 'direction') conflict = Boolean(contract && native.direction !== contract.direction);
            set(field, conflict ? STATUS.conflicting : STATUS.present);
            continue;
        }
        if (field === 'dispatch') {
            if (proofSource && proofSource.file === POSTSETUP_FILE) { derived.dispatch = { file: proofSource.file, line: proofSource.line }; set(field, STATUS.derived); }
            else set(field, proofSource ? STATUS.conflicting : STATUS.missing);
        } else if (field === 'seconds' || field === 'direction') {
            const bound = field === 'seconds' ? secondsBound : sourceBound;
            if (bound) { derived[field] = contract[field]; set(field, STATUS.derived); }
            else if (contract && proofSource && (proofSource.file !== POSTSETUP_FILE || proofSource.line !== contract.line ||
                (field === 'seconds' && isPositiveInteger(proof.sourceSeconds) && proof.sourceSeconds !== contract.seconds))) set(field, STATUS.conflicting);
            else set(field, STATUS.missing);
        } else set(field, STATUS.missing);
    }
    const names = status => NATIVE_DISPATCH_FIELDS.filter(field => fields[field].status === status);
    const ticks = native.effectiveProcessingTicks;
    return { fields, derived, present: names(STATUS.present), missing: names(STATUS.missing), invalid: names(STATUS.invalid),
        conflicting: names(STATUS.conflicting), derivedFields: names(STATUS.derived),
        effectiveProcessingTicks: Number.isSafeInteger(ticks) && ticks >= 0 ? ticks : null };
}

function compatibilityLine(recipe) {
    const info = dispatchCompatibility(recipe);
    if (!info || (!info.missing.length && !info.invalid.length && !info.conflicting.length)) return null;
    const parts = [];
    if (info.present.length) parts.push('已有 ' + info.present.join('、'));
    if (info.derivedFields.length) parts.push('推導 ' + info.derivedFields.join('、') + '（限固定上游來源與啟動註冊證據）');
    if (info.missing.length) parts.push('缺少 ' + info.missing.join('、') +
        (info.missing.some(field => ['originRecipeId', 'sourceEnabled', 'targetMachine'].includes(field))
            ? '（冶煉爐主來源 SlimefunItemSetup.java:809 尚未解析，未補造）' : '（來源未提供，未補造）'));
    if (info.invalid.length) parts.push('欄位格式無效 ' + info.invalid.join('、') + '（不視為已提供來源）');
    if (info.conflicting.length) parts.push('互相矛盾或來源不符 ' + info.conflicting.join('、') + '（不推導、不修正）');
    return '路線欄位：' + parts.join('；') + '。';
}

function groupScope(recipes) {
    const entries = recipes.map(recipe => ({ recipeId: recipe.recipeId, level: evidenceScope(recipe).level }));
    const limited = entries.filter(entry => entry.level !== LEVELS.none);
    const levels = new Set(entries.map(entry => entry.level));
    return { entries, limited, levels: [...levels], mixed: levels.size > 1 };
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
    const title = group.mixed ? '混合證據範圍的合併路線' : group.levels[0] === LEVELS.registrationOnly
        ? '僅啟動註冊證據（registration-only）' : '證據範圍無法辨識，視為未驗證';
    const lines = ['> [!warning] ' + title];
    if (group.entries.length > 1) lines.push('> 來源配方：' + group.entries.map(entry => entry.recipeId + '＝' + label(entry.level)).join('；'));
    lines.push('> ' + (group.mixed ? '上列受限來源：' : '') + UNVERIFIED.map(stage => stage + '尚未驗證').join('；') +
        '。不等於 Runtime Verified。');
    return lines;
}

module.exports = { evidenceScope, scopeLine, scopeLevelOf, dispatchCompatibility, compatibilityLine, groupScope,
    markerLines, previewNotice, NATIVE_DISPATCH_FIELDS, UNVERIFIED, LEVELS, STATUS, PRODUCER_ROUTES, POSTSETUP_FILE };
