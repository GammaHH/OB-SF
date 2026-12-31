'use strict';

const { createHash } = require('node:crypto');

const CODE = /&x(?:&[0-9a-f]){6}|§x(?:§[0-9a-f]){6}|[&§](?:#[0-9a-f]{6}|[0-9a-fk-orx])/gi;
const GRADES = ['REVIEW', 'REVISE', 'PASS'];
const REVIEW_CODES = new Set(['NO_ENGLISH', 'ENGLISH_INFERRED', 'NO_CANDIDATE', 'DECISION_PENDING', 'COLLISION',
    'CORE_TERM_MISMATCH', 'SF4_DIFFERS', 'BIO_DIFFERS', 'LATIN_RESIDUE', 'AGENT_COINED']);

const sha = value => createHash('sha256').update(value).digest('hex');
const withoutColors = value => String(value ?? '').replace(CODE, '');
const plain = value => withoutColors(value).replace(/\s+/g, ' ').trim();
const colorPrefix = value => String(value ?? '').match(new RegExp('^(?:' + CODE.source + ')+', 'i'))?.[0] || '';
const CJK = '[\\u3400-\\u9fff\\uff08\\uff09\\uff1a]';
const tidy = value => value.replace(new RegExp('(' + CJK + '(?:' + CODE.source + ')*)[ ]+(?=(?:' + CODE.source + ')*' + CJK + ')', 'gi'), '$1').replace(/：[ ]+/g, '：');
const nameKey = value => plain(value).normalize('NFKC').replace(/台/g, '臺').replace(/板手/g, '扳手').replace(/[\s:：()\[\]【】-]/g, '').toLowerCase();
const reviewId = (provider, itemId) => sha(JSON.stringify(['p6t', provider, itemId, 'name'])).slice(0, 20);
const rowKey = row => row.provider + ':' + row.itemId;
const humanize = id => id.toLowerCase().split('_').filter(Boolean).map(word => word[0].toUpperCase() + word.slice(1)).join(' ');
const PROTECTED = /%[^%\r\n]+%|\{[^{}\r\n]+\}|&(?:#[0-9a-f]{6}|[0-9a-fk-orx])|§[0-9a-fk-orx]|<[^>\r\n]+>|https?:\/\/[^\s<>"']+/gi;
const tokensOf = value => (String(value ?? '').match(PROTECTED) || []).join('\n');
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const REVIEW_KIND = 'OB-SF P6-T Review 2', LEGACY_REVIEW_KIND = 'OB-SF P6-T Review 1';
const HIDDEN = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Default_Ignorable_Code_Point}\u2800]|[^\S ]/u;

function nameTextProblem(value) {
    const hidden = HIDDEN.exec(String(value ?? ''));
    if (hidden) return '含有不可見字元或特殊空白 U+' + hidden[0].codePointAt(0).toString(16).toUpperCase().padStart(4, '0');
    return /[\p{L}\p{N}]/u.test(plain(value)) ? null : '沒有任何文字';
}

const invisibleEntryLine = text => text.split(/\r?\n/).findIndex(line => /^(?: {4}|  - 我的譯文：)\s+$/.test(line) && /[^ \t]/.test(line.replace('  - 我的譯文：', ''))) + 1;

const withoutPlacementFields = rows => rows.map(({ document, number, ...row }) => row);
const hashedRowsByKind = { [LEGACY_REVIEW_KIND]: withoutPlacementFields };

function contentSha256(manifest) {
    const hashedRows = hashedRowsByKind[manifest.kind] || (rows => rows);
    return sha(JSON.stringify(hashedRows(manifest.rows)));
}

function decisionVersion(entry) {
    return sha(JSON.stringify([entry.id, entry.title, entry.schema, entry.options])).slice(0, 16);
}

function checkDecisionValue(entry, value, optionId = 'custom') {
    const fail = message => { throw new Error('命名決策「' + entry.title + '」（' + entry.id + ' ' + optionId + '）' + message); };
    const { kind, placeholders = [], plainOptions = [], slots } = entry.schema || {};
    if (typeof value !== 'string') fail('不是文字');
    if (/[\r\n\t]/.test(value) || new RegExp(CODE.source, 'i').test(value)) fail('不可包含換行或色碼');
    if (HIDDEN.test(value)) fail(nameTextProblem(value));
    const used = [...value.matchAll(/\{([^{}]*)\}/g)].map(match => match[1]);
    if (/[{}]/.test(value.replace(/\{[^{}]*\}/g, ''))) fail('的大括號不成對');
    const unknown = used.filter(name => !placeholders.includes(name));
    if (unknown.length) fail('有未定義的佔位符：{' + unknown.join('}、{') + '}');
    if (plainOptions.includes(optionId)) return;
    if (!value.trim()) fail('不可空白');
    if (kind !== 'pair' && /[／|]/.test(value)) fail('只能填一個用詞，不可使用分隔符');
    if (value.trim().length > 40) fail('過長');
    const wordless = (kind === 'pair' ? value.split('／') : [value]).find(word => word.trim() && nameTextProblem(word));
    if (!placeholders.length && wordless) fail('的用詞' + nameTextProblem(wordless));
    for (const name of placeholders) if (used.filter(value => value === name).length !== 1) fail('必須剛好包含一個 {' + name + '}');
    if (kind === 'pair') {
        const names = slots.map(slot => slot.label).join('／'), parts = value.split('／').map(part => part.trim());
        if (parts.length !== slots.length) fail('必須用全形斜線依序填 ' + slots.length + ' 個詞：' + names);
        if (parts.some(part => !part || /[/|]/.test(part))) fail('每個詞都不可空白，也不可再含分隔符：' + names);
        if (new Set(parts.map(nameKey)).size !== parts.length) fail('的詞不可相同：' + names);
        slots.forEach((slot, index) => {
            const others = entry.options.flatMap(option => option[1].split('／').filter((_, position) => position !== index)).map(nameKey);
            if ((slot.forbid && parts[index].includes(slot.forbid)) || others.includes(nameKey(parts[index]))) fail('的順序或方向不符：' + names);
        });
    } else if (!['term', 'template', 'affix'].includes(kind)) fail('沒有有效的 Schema');
}

function checkGlossary(glossary) {
    const ids = new Set();
    for (const entry of glossary.decisions) {
        if (!/^[a-z0-9-]+$/.test(entry.id) || ids.has(entry.id)) throw new Error('命名決策 ID 無效或重複：' + entry.id);
        ids.add(entry.id);
        const letters = entry.options.map(option => option[0]);
        if (letters.length < 2 || new Set(letters).size !== letters.length || letters.some(letter => !/^[A-Z]$/.test(letter))) throw new Error('命名決策選項無效：' + entry.id);
        for (const option of entry.options) checkDecisionValue(entry, option[1], option[0]);
    }
    for (const [, id, part] of JSON.stringify([glossary.patterns, glossary.names, glossary.materials, glossary.slots]).matchAll(/\{\$([a-z0-9-]+)(?::(\d+))?\}/g)) {
        const entry = glossary.decisions.find(value => value.id === id);
        if (!entry) throw new Error('詞彙表引用未知決策：' + id);
        if ((entry.schema.kind === 'pair') !== (part !== undefined) || (part !== undefined && !entry.schema.slots[Number(part)])) throw new Error('詞彙表引用決策的方式與 Schema 不符：' + id);
    }
}

const stampDecisions = (chosen, glossary) => Object.fromEntries(Object.entries(chosen).map(([id, pick]) => [id, { ...pick, version: decisionVersion(glossary.decisions.find(entry => entry.id === id)) }]));

function reconcileDecisions(chosen, previousGlossary, glossary, pending = []) {
    const kept = {}, reconfirm = new Map(pending.map(entry => [entry.id, entry]));
    for (const [id, pick] of Object.entries(chosen)) {
        const before = previousGlossary.decisions.find(entry => entry.id === id), after = glossary.decisions.find(entry => entry.id === id);
        if (!after) throw new Error('詞彙表移除了 HH 已選定的決策：' + id);
        const value = pick.option === 'custom' ? pick.value : before.options.find(option => option[0] === pick.option)[1];
        if (before.schema && decisionVersion(before) === decisionVersion(after)) { kept[id] = pick; reconfirm.delete(id); }
        else reconfirm.set(id, { id, option: pick.option, value });
    }
    return { chosen: stampDecisions(kept, glossary), reconfirm: [...reconfirm.values()].sort((a, b) => compare(a.id, b.id)) };
}

function resolveDecisions(glossary, chosen = {}) {
    const known = new Set(glossary.decisions.map(entry => entry.id));
    for (const id of Object.keys(chosen)) if (!known.has(id)) throw new Error('未知的命名決策：' + id);
    return new Map(glossary.decisions.map(entry => {
        const pick = chosen[entry.id];
        const option = pick && pick.option !== 'custom' ? entry.options.find(value => value[0] === pick.option) : null;
        if (pick && pick.option !== 'custom' && !option) throw new Error('命名決策 ' + entry.id + ' 沒有選項 ' + pick.option);
        if (pick?.version && pick.version !== decisionVersion(entry)) throw new Error('命名決策內容已變更，需重新確認：' + entry.id);
        if (pick) checkDecisionValue(entry, option ? option[1] : pick.value, pick.option);
        return [entry.id, { value: pick ? (option ? option[1] : pick.value) : entry.options[0][1], decided: Boolean(pick) }];
    }));
}

function createEngine({ glossary, core, vanilla, decisions, siblings = new Map(), localize = value => value }) {
    const patterns = glossary.patterns.map(entry => ({ ...entry, enRe: entry.en && new RegExp(entry.en), idRe: entry.id && new RegExp(entry.id) }));
    const vanillaOf = (text, kinds) => {
        const key = text.toLowerCase().replace(/[' ]+/g, '_');
        for (const kind of kinds) if (vanilla[kind + '.minecraft.' + key]) return vanilla[kind + '.minecraft.' + key];
        return null;
    };
    const mark = (trace, source, key, value) => { trace.sources.add(source); trace.hits.set(source + '|' + key, { source, key, value }); };
    const newTrace = () => ({ decisions: new Set(), sources: new Set(), hits: new Map(), group: null });

    function expand(template, context, slots = {}) {
        return template.replace(/\{([^{}]+)\}/g, (_, name) => {
            if (name === 'owner') return glossary.owners[context.provider] || '';
            if (!name.startsWith('$')) {
                if (!(name in slots)) throw new Error('樣板缺少欄位：' + name);
                return slots[name];
            }
            const [id, part] = name.slice(1).split(':');
            const decision = decisions.get(id);
            if (!decision) throw new Error('樣板引用未知決策：' + id);
            context.trace.decisions.add(id);
            return expand(part === undefined ? decision.value : decision.value.split('／')[Number(part)].trim(), context, slots);
        });
    }
    function named(text, context) {
        for (const scope of [context.provider, '*']) {
            const value = glossary.names[scope]?.[text];
            if (value !== undefined) { const result = expand(value, context); mark(context.trace, 'glossary', text, result); return result; }
        }
        return null;
    }
    function material(text, context) {
        const value = glossary.materials[text];
        if (value !== undefined) { const result = expand(value, context); mark(context.trace, 'glossary', text, result); return result; }
        const ingot = core.get(text + ' Ingot');
        if (ingot?.endsWith('錠')) { mark(context.trace, 'core', text + ' Ingot', ingot); return ingot.slice(0, -1); }
        return null;
    }
    function original(text, context, kinds = ['item', 'block', 'entity']) {
        const value = vanillaOf(text, kinds);
        if (value) mark(context.trace, 'vanilla', text, value);
        return value;
    }
    function sibling(text, context) {
        const value = siblings.get(context.provider)?.get(text);
        if (value) mark(context.trace, 'zh-CN', text, value);
        return value ? localize(value) : null;
    }
    function exact(text, context) {
        const value = named(text, context);
        if (value !== null) return value;
        if (core.has(text)) { mark(context.trace, 'core', text, core.get(text)); return core.get(text); }
        return null;
    }
    function any(text, context) {
        return exact(text, context) ?? pattern(text, context, null) ?? material(text, context) ?? original(text, context) ?? sibling(text, context);
    }
    function slot(spec, captures, context) {
        const [, index, space, type, optional] = /^(i?\d+):( ?)([a-z-]+)(\??)$/.exec(spec) || [];
        if (!index) throw new Error('樣板欄位格式錯誤：' + spec);
        const raw = index[0] === 'i' ? captures.id?.[Number(index.slice(1))] : captures.en?.[Number(index)];
        if (raw === undefined) { if (optional) return ''; return null; }
        if (type === 'keep') return space + raw;
        const text = index[0] === 'i' ? humanize(raw) : raw.trim();
        const table = glossary.slots[type];
        const value = table ? (table[text] === undefined ? null : expand(table[text], context).replace(type === 'alloy' ? /合金$/ : /$^/, ''))
            : type === 'any' ? any(text, context)
                : type === 'material' ? material(text, context) ?? any(text, context)
                    : type === 'mob' ? named(text, context) ?? original(text, context, ['entity'])
                        : type === 'vanilla' ? original(text, context, ['block', 'item', 'entity'])
                            : type === 'trait' ? named(text, context) ?? sibling(text, context) ?? pattern(text, context, null)
                                : undefined;
        if (value === undefined) throw new Error('未知的欄位型別：' + type);
        if (table && value !== null) mark(context.trace, 'glossary', text, value);
        return value === null ? null : space + value;
    }
    function pattern(text, context, itemId) {
        for (const entry of patterns) {
            if (entry.provider && entry.provider !== context.provider) continue;
            if (entry.idRe && itemId === null) continue;
            const captures = { id: entry.idRe?.exec(itemId ?? ''), en: entry.enRe?.exec(text) };
            if ((entry.idRe && !captures.id) || (entry.enRe && !captures.en)) continue;
            const trace = newTrace();
            const inner = { ...context, trace };
            const slots = Object.fromEntries(Object.entries(entry.slots || {}).map(([name, spec]) => [name, slot(spec, captures, inner)]));
            if (Object.values(slots).includes(null)) continue;
            const value = expand(entry.tw, inner, slots);
            trace.decisions.forEach(id => context.trace.decisions.add(id));
            trace.sources.forEach(id => context.trace.sources.add(id));
            trace.hits.forEach((hit, key) => context.trace.hits.set(key, hit));
            mark(context.trace, 'pattern', entry.group, entry.tw.replace(/\{[^{}]*\}/g, '').trim());
            context.trace.group ??= entry.group;
            return value;
        }
        return null;
    }
    function segmented(english, context) {
        const parts = english.split(new RegExp('(' + CODE.source + ')', 'gi')).filter(part => part !== undefined && part !== '');
        if (parts.filter(part => plain(part)).length < 2) return null;
        let result = '';
        for (const part of parts) {
            const text = plain(part);
            if (!text || /^[^A-Za-z]*(?:[IVXLKM]+[^A-Za-z]*)?$/.test(text)) { result += part; continue; }
            const bracket = /^([[(]?)(.*?)([\])]?)$/.exec(text);
            const value = any(text, context) ?? any(bracket[2], context);
            if (value === null) return null;
            const body = any(text, context) !== null ? value : bracket[1] + value + bracket[3];
            result += part.match(/^\s*/)[0] + body.trim() + part.match(/\s*$/)[0];
        }
        return result;
    }
    function translate({ provider, itemId, english }) {
        const attempt = run => {
            const trace = newTrace();
            const value = run({ provider, trace }), text = value === null ? null : tidy(value);
            return text === null ? null : { text, group: trace.group, decisions: [...trace.decisions].sort(), sources: [...trace.sources].sort(), hits: [...trace.hits.values()] };
        };
        const text = plain(english);
        const byParts = english ? attempt(context => segmented(english, context)) : null;
        if (byParts) return { ...byParts, group: byParts.group ?? attempt(context => pattern(text, context, itemId))?.group ?? null };
        const whole = attempt(context => pattern(text, context, itemId)) ?? (text ? attempt(context => exact(text, context) ?? any(text, context)) : null);
        return whole && { ...whole, text: colorPrefix(english) + whole.text.trim() };
    }
    return { translate };
}

function coreTermIssues(english, candidate, core, exceptions = []) {
    let text = ' ' + plain(english) + ' ';
    const issues = [];
    const terms = [...core].filter(([term]) => (term.includes(' ') || term.length >= 7) && !exceptions.includes(term)).sort((a, b) => b[0].length - a[0].length || compare(a[0], b[0]));
    for (const [term, value] of terms) {
        if (text.trim() === term || !text.includes(' ' + term + ' ')) continue;
        text = text.replace(' ' + term + ' ', '  ');
        const wanted = nameKey(value.replace(/[（(].*$/, ''));
        if (wanted && !nameKey(candidate).includes(wanted)) issues.push(term + ' → ' + value);
    }
    return issues;
}

function latinResidue(value, allowed) {
    const accepted = new Set(allowed);
    return [...new Set((plain(value).match(/[A-Za-z][A-Za-z.]*/g) || []).map(word => word.replace(/\.$/, '')).filter(word => !accepted.has(word)))];
}

function buildRows({ items, glossary, core, coreIds = new Map(), vanilla, chosen = {}, convert, bio = new Map(), approvals = new Map(), inventory = [] }) {
    const decisions = resolveDecisions(glossary, chosen);
    const pairs = Object.entries(glossary.localize).sort((a, b) => b[0].length - a[0].length || compare(a[0], b[0]));
    const localize = value => {
        let result = '';
        for (let index = 0; index < value.length;) {
            const hit = pairs.find(([from]) => value.startsWith(from, index));
            result += hit ? hit[1] : value[index];
            index += hit ? hit[0].length : 1;
        }
        return result;
    };
    const siblings = new Map();
    for (const item of items) {
        if (!item.simplified || !item.english) continue;
        const map = siblings.get(item.provider) || siblings.set(item.provider, new Map()).get(item.provider);
        const text = plain(convert(item.simplified)).replace(/^特性\s*[：:]\s*/, '');
        if (!map.has(plain(item.english))) map.set(plain(item.english), text);
    }
    const attest = attestation(items, core, vanilla, value => localize(plain(convert(value))), glossary);
    const engine = createEngine({ glossary, core, vanilla, decisions, siblings, localize });
    const seen = new Set();
    const rows = items.map(item => {
        if (seen.has(rowKey(item))) throw new Error('附屬物品重複：' + rowKey(item));
        seen.add(rowKey(item));
        const converted = item.traditional || (item.simplified ? convert(item.simplified) : null);
        const mechanical = converted && (item.english ? colorPrefix(item.english) + plain(converted) : converted);
        const found = engine.translate(item);
        const candidate = found?.text ?? (mechanical && localize(mechanical));
        const legacyText = item.legacy ? plain(convert(item.legacy)) : null, legacy = legacyText && localize(legacyText);
        const reasons = [], add = (code, detail) => reasons.push(detail ? { code, detail } : { code });
        if (!item.english) add('NO_ENGLISH');
        if (item.englishInferred) add('ENGLISH_INFERRED', item.englishInferred);
        if (!candidate) add('NO_CANDIDATE');
        else {
            const pending = (found?.decisions || []).filter(id => !decisions.get(id).decided);
            if (pending.length) add('DECISION_PENDING', pending.join('、'));
            const terms = coreTermIssues(item.english, candidate, core, [...glossary.termExceptions, ...Object.keys(glossary.materials)]);
            if (terms.length) add('CORE_TERM_MISMATCH', terms.join('；'));
            const latin = latinResidue(candidate, glossary.allowLatin);
            if (latin.length) add('LATIN_RESIDUE', latin.join('、'));
            if (legacy && nameKey(legacy) !== nameKey(candidate)) add('SF4_DIFFERS', legacyText);
            const title = bio.get(rowKey(item));
            if (title && nameKey(title.name) !== nameKey(candidate)) add('BIO_DIFFERS', title.name);
            const evidence = mechanical && !latinResidue(mechanical, glossary.allowLatin).length || legacy || siblings.get(item.provider)?.has(plain(item.english).replace(/ [IVX]+$/, ''));
            if (found?.sources.includes('glossary') && !evidence && (!found.sources.includes('pattern') || glossary.coinedGroups.includes(found.group))) add('AGENT_COINED');
            if (!mechanical) add('FILLED_FROM_RULE');
            else if (nameKey(mechanical) !== nameKey(candidate)) add('TERM_REVISED', plain(mechanical));
        }
        return { id: reviewId(item.provider, item.itemId), provider: item.provider, itemId: item.itemId, file: 'p6/' + item.provider + '/items.yml', path: [item.itemId, 'name'],
            english: item.english ?? null, englishSource: item.englishSource ?? null, simplified: item.simplified ?? null, mechanical: mechanical ? plain(mechanical) : null,
            sourceTraditional: item.traditional ?? null, sf4: item.legacy ? { raw: item.legacy, converted: legacyText, normalized: legacy, ...(item.legacySource || {}) } : null, bio: bio.get(rowKey(item)) ?? null, traditional: candidate ?? null, group: found?.group || item.provider + '/single',
            decisions: found?.decisions || [], sources: found?.sources || (candidate ? ['zh-CN'] : []), hits: found?.hits || [], chineseBasis: attest(item, found), reasons };
    });
    for (const row of rows) {
        const record = approvals.get(rowKey(row)), approved = record && fillUnrecordedFieldsFromSameRelease(record, row, inventory.find(entry => entry.provider === row.provider));
        if (approved) row.approved = { ...approved, ...approvalState(row, approved) };
    }
    markCollisions(rows, coreIds, vanilla);
    for (const row of rows) row.grade = row.reasons.some(reason => REVIEW_CODES.has(reason.code)) ? 'REVIEW' : row.reasons.length ? 'REVISE' : 'PASS';
    return rows.sort((a, b) => compare(rowKey(a), rowKey(b)));
}

const SOURCE_FIELDS = ['provider', 'itemId', 'english', 'simplified', 'sourceTraditional'];
const sourceHash = (row, without = []) => sha(JSON.stringify(SOURCE_FIELDS.map(field => (without.includes(field) ? null : row[field] ?? null))));

const fieldsNeverRecorded = row => SOURCE_FIELDS.filter(field => row[field] === undefined);
const sameAddonRelease = (origin, pin) => Boolean(origin?.commit && origin.jarSha256 && pin) && origin.commit === pin.commit && origin.jarSha256 === pin.jarSha256;

function rowSnapshot(row) {
    const unrecorded = fieldsNeverRecorded(row);
    return { source: sourceHash(row), candidate: sha(String(row.traditional)), ...(unrecorded.length ? { unrecorded } : {}) };
}

function fillUnrecordedFieldsFromSameRelease(record, row, pin) {
    const was = record.snapshot, now = rowSnapshot(row);
    if (!was?.unrecorded || now.unrecorded || !sameAddonRelease(record.origin, pin)) return record;
    return sourceHash(row, was.unrecorded) === was.source ? { ...record, snapshot: { source: now.source, candidate: was.candidate, basis: was } } : record;
}

function suspendUntilReticked(record, reasons) {
    return record.suspended ? record : { ...record, suspended: reasons };
}

function approvalState(row, approved) {
    const now = rowSnapshot(row), was = approved.snapshot, reasons = [];
    const sourceChanged = approved.english !== row.english || approved.simplified !== row.simplified || Boolean(was && was.source !== sourceHash(row, was.unrecorded));
    if (sourceChanged) reasons.push('STALE_SOURCE');
    else if (was?.unrecorded?.some(field => row[field] !== undefined)) reasons.push('SOURCE_UNRECORDED');
    if (!was || was.candidate !== now.candidate) reasons.push('STALE_CANDIDATE');
    if (!plain(approved.value) || tokensOf(approved.value) !== tokensOf(row.traditional)) reasons.push('INVALID_VALUE');
    if (nameTextProblem(approved.value)) reasons.push('UNREADABLE_VALUE');
    if (approved.suspended) reasons.push('SUSPENDED');
    return { sourceChanged, state: reasons.length ? 'RECONFIRM' : 'ELIGIBLE', stateReasons: reasons };
}

function attestation(items, core, vanilla, translate, glossary) {
    const corpus = new Map(), official = new Set(Object.values(vanilla)), contains = (text, term) => (' ' + text + ' ').includes(' ' + term + ' ');
    for (const item of items) {
        if (!item.english || !(item.simplified || item.traditional)) continue;
        (corpus.get(item.provider) || corpus.set(item.provider, []).get(item.provider)).push([plain(item.english), translate(item.simplified || item.traditional)]);
    }
    const cache = new Map();
    const find = (provider, hit) => {
        if (hit.source !== 'glossary' && hit.source !== 'pattern') return hit.source;
        if (!hit.value) return 'structure';
        const rules = hit.source === 'pattern' ? glossary.patterns.filter(entry => entry.group === hit.key && entry.en && entry.tw.replace(/\{[^{}]*\}/g, '').trim() === hit.value).map(entry => new RegExp(entry.en)) : null;
        const agrees = ([english, chinese]) => chinese.includes(hit.value) && (rules ? rules.some(rule => rule.test(english)) : contains(english, hit.key));
        if ((corpus.get(provider) || []).some(agrees)) return 'addon-zh-CN';
        if ([...core].some(agrees)) return 'core-approved';
        if (official.has(hit.value)) return 'vanilla';
        return [...corpus].some(([other, entries]) => other !== provider && entries.some(agrees)) ? 'other-addon-zh-CN' : null;
    };
    return (item, found) => {
        if (item.simplified) return { kind: 'ADDON_ZH_CN' };
        if (item.traditional) return { kind: 'ADDON_ZH_HANT' };
        const terms = (found?.hits || []).map(hit => {
            const key = JSON.stringify([item.provider, hit.source, hit.key, hit.value]);
            if (!cache.has(key)) cache.set(key, find(item.provider, hit));
            return { ...hit, basis: cache.get(key) };
        });
        const agent = terms.filter(term => term.basis === null);
        return { kind: agent.length || !terms.length ? 'NO_ZH_AGENT_TERM' : 'NO_ZH_ATTESTED', terms };
    };
}

function markCollisions(rows, coreIds, vanilla) {
    const byName = new Map();
    const originals = new Map(Object.entries(vanilla).filter(([key]) => /^(?:item|block)\.minecraft\.[a-z0-9_]+$/.test(key)).map(([key, value]) => [nameKey(value), key]));
    for (const row of rows) {
        const value = row.approved?.state === 'ELIGIBLE' ? row.approved.value : row.traditional;
        if (value) (byName.get(nameKey(value)) || byName.set(nameKey(value), []).get(nameKey(value))).push(row);
    }
    for (const [name, members] of byName) {
        const external = [coreIds.get(name) && 'slimefun:' + coreIds.get(name), originals.get(name)].filter(Boolean);
        if (members.length + external.length < 2) continue;
        for (const row of members) {
            const others = members.filter(value => value !== row);
            const kind = external.length ? 'CORE_OR_VANILLA' : others.some(value => value.provider !== row.provider) ? 'CROSS_PROVIDER'
                : members.every(value => plain(value.english) === plain(row.english)) ? 'UPSTREAM_SAME' : 'SAME_PROVIDER';
            const list = [...external, ...others.map(rowKey)];
            row.reasons.push({ code: 'COLLISION', kind, detail: list.slice(0, 4).join('、') + (list.length > 4 ? ' 等 ' + list.length + ' 項' : '') });
        }
    }
}

function summarize(rows) {
    const count = list => Object.fromEntries(GRADES.map(grade => [grade, list.filter(row => row.grade === grade).length]));
    const reasons = {};
    for (const row of rows) for (const code of new Set(row.reasons.map(reason => reason.code))) reasons[code] = (reasons[code] || 0) + 1;
    const providers = Object.fromEntries([...new Set(rows.map(row => row.provider))].sort().map(provider => {
        const list = rows.filter(row => row.provider === provider);
        return [provider, { total: list.length, ...count(list), approved: list.filter(row => row.approved).length }];
    }));
    return { total: rows.length, ...count(rows), approved: rows.filter(row => row.approved).length, eligible: rows.filter(row => row.approved?.state === 'ELIGIBLE').length,
        reasons: Object.fromEntries(Object.entries(reasons).sort(([a], [b]) => compare(a, b))), providers };
}

function decisionReport(rows, glossary, chosen = {}, reconfirm = []) {
    return glossary.decisions.map(entry => {
        const members = rows.filter(row => row.decisions.includes(entry.id));
        return { ...entry, chosen: chosen[entry.id] || null, reconfirm: reconfirm.find(value => value.id === entry.id) || null, affected: members.length,
            providers: [...new Set(members.map(row => row.provider))].sort(),
            examples: members.filter((_, index) => index % Math.max(1, Math.ceil(members.length / 4)) === 0).slice(0, 4)
                .map(row => plain(row.english) + ' → ' + plain(row.traditional)) };
    }).sort((a, b) => Boolean(a.chosen) - Boolean(b.chosen) || a.priority - b.priority || b.affected - a.affected || compare(a.id, b.id));
}

const encode = value => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\|/g, '&#124;').replace(/\r?\n/g, '<br>');
const optionText = option => option[2] || option[1] || '（不加）';

const runMarkOf = ({ runId, contentSha256 }) => sha(runId + contentSha256).slice(0, 20);
const owningRunMark = mark => '<!-- p6t:run ' + (mark || '-') + ' -->';
const readOwningRunMark = text => /^<!-- p6t:run ([0-9a-f]{20}|-) -->$/m.exec(text)?.[1] ?? null;

function renderDecisions(report, collisions, mark = null) {
    const lines = ['# P6-01 命名決策', '', owningRunMark(mark), '', '先決定這裡，再看其他清單。每題勾一個選項，或勾「自訂」並在下一行縮排四格填寫。勾選只決定用詞，不等於核准譯名；存檔後執行 Sync，相關譯名會一起更新。', '',
        '選項 A 是 Agent 的建議。`{x}`、`{material}` 會換成各項的名稱。', ''];
    report.forEach((entry, index) => {
        lines.push('## ' + (index + 1) + '. ' + entry.title + '（影響 ' + entry.affected + ' 項）', '', entry.why, '');
        if (entry.reconfirm) lines.push('**需要重新確認**：這題的內容已變更。你先前選的是 ' + (entry.reconfirm.option === 'custom' ? '自訂' : entry.reconfirm.option) + '（' + encode(entry.reconfirm.value || '不加') + '），目前視為未決定。', '');
        for (const option of entry.options) lines.push('- [' + (entry.chosen?.option === option[0] ? 'x' : ' ') + '] ' + option[0] + '. ' + encode(optionText(option)) + (option === entry.options[0] ? '（建議）' : '') + ' <!-- p6t:decision ' + entry.id + ' ' + option[0] + ' -->');
        const custom = entry.chosen?.option === 'custom';
        lines.push('- [' + (custom ? 'x' : ' ') + '] 自訂' + (entry.schema?.kind === 'pair' ? '（用全形斜線依序填 ' + entry.schema.slots.map(slot => slot.label).join('／') + '）' : entry.schema?.placeholders ? '（必須包含 {' + entry.schema.placeholders.join('}、{') + '}）' : '') + '： <!-- p6t:decision ' + entry.id + ' custom -->', '    ' + (custom ? encode(entry.chosen.value) : ''), '');
        if (entry.examples.length) lines.push('例：' + entry.examples.map(encode).join('；'), '');
    });
    lines.push('## 撞名清單（' + collisions.length + ' 組）', '', '同名但 ID 不同。要改名請在「P6-02 待決譯名」直接修改；勾選採用表示接受同名。', '');
    if (collisions.length) lines.push('| 譯名 | 範圍 | 項目 |', '| --- | --- | --- |');
    for (const entry of collisions) lines.push('| ' + encode(entry.name) + ' | ' + entry.scope + ' | ' + entry.members.map(encode).join('<br>') + ' |');
    return lines.join('\n') + '\n';
}

function collisionReport(rows) {
    const groups = new Map(), scopes = { CORE_OR_VANILLA: '與核心或原版同名', CROSS_PROVIDER: '跨附屬', SAME_PROVIDER: '同一附屬', UPSTREAM_SAME: '同一附屬，英文原名也相同' };
    const order = Object.keys(scopes);
    for (const row of rows) {
        const hit = row.reasons.find(reason => reason.code === 'COLLISION');
        if (!hit) continue;
        const value = row.approved?.state === 'ELIGIBLE' ? row.approved.value : row.traditional, key = nameKey(value);
        const entry = groups.get(key) || groups.set(key, { name: plain(value), kind: hit.kind, scope: scopes[hit.kind], members: [] }).get(key);
        entry.members.push(rowKey(row));
        if (hit.kind === 'CORE_OR_VANILLA') for (const other of hit.detail.split('、')) if (/^(?:slimefun:|item\.|block\.)/.test(other) && !entry.members.includes(other)) entry.members.unshift(other);
    }
    return [...groups.values()].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || b.members.length - a.members.length || compare(a.name, b.name));
}

function readDecisions(text, glossary) {
    const lines = text.split(/\r?\n/), result = {}, seen = new Set();
    lines.forEach((line, index) => {
        const match = /^- \[([ xX])\] .*<!-- p6t:decision ([a-z0-9-]+) (custom|[A-Z]) -->\s*$/.exec(line);
        if (!match) { if (line.includes('p6t:decision')) throw new Error('命名決策格式已改變，第 ' + (index + 1) + ' 行'); return; }
        const [, mark, id, option] = match, entry = glossary.decisions.find(value => value.id === id);
        if (!entry) throw new Error('未知的命名決策：' + id);
        if (seen.has(id + ' ' + option)) throw new Error('命名決策選項重複：' + id + ' ' + option);
        seen.add(id + ' ' + option);
        if (mark === ' ') return;
        if (result[id]) throw new Error('命名決策只能勾一個選項：' + id);
        result[id] = { option };
        if (option === 'custom') {
            const value = /^ {4}(.*)$/s.exec(lines[index + 1] || '')?.[1].replace(/ +$/, '');
            if (!value) throw new Error('自訂命名決策沒有填寫內容：' + id);
            result[id].value = value.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#124;/g, '|').replace(/&amp;/g, '&');
            if (entry.schema) checkDecisionValue(entry, result[id].value);
        }
    });
    for (const entry of glossary.decisions) for (const option of [...entry.options.map(value => value[0]), 'custom']) if (!seen.has(entry.id + ' ' + option)) throw new Error('命名決策選項被移除：' + entry.id + ' ' + option);
    return result;
}

const STATE_TEXT = { STALE_SOURCE: '來源文字已變動', STALE_CANDIDATE: '候選譯名已變動', INVALID_VALUE: '色碼或佔位符與現在的候選不符', UNREADABLE_VALUE: '譯文含有看不見的字元或沒有文字',
    SOURCE_UNRECORDED: '核准當時沒有記錄附屬自帶的繁中，附屬版本又不同，無法確認來源是否相同', SUSPENDED: '這項核准曾因內容變動或項目移除而停用' };
const REASON_TEXT = { NO_ENGLISH: '來源沒有英文名', ENGLISH_INFERRED: '英文名為推定', NO_CANDIDATE: '沒有候選譯名', DECISION_PENDING: '等待命名決策', COLLISION: '撞名',
    CORE_TERM_MISMATCH: '與已核定的核心用詞不同', SF4_DIFFERS: 'SF4 舊譯不同', BIO_DIFFERS: '既有 BIO 名稱不同', LATIN_RESIDUE: '仍有未譯英文', AGENT_COINED: '沒有任何中文來源，由 Agent 新譯',
    FILLED_FROM_RULE: '缺中文，依系列規則補上', TERM_REVISED: '調整簡中直轉' };

function planDocuments(rows, glossary, maximum = 1000) {
    const priority = new Map(glossary.decisions.map(entry => [entry.id, entry.priority])), size = new Map();
    for (const row of rows) size.set(row.grade + row.group, (size.get(row.grade + row.group) || 0) + 1);
    const rank = row => Math.min(row.reasons.some(reason => reason.code === 'COLLISION' && ['CORE_OR_VANILLA', 'CROSS_PROVIDER'].includes(reason.kind)) ? 0 : 9, ...row.decisions.map(id => priority.get(id)));
    const groupRank = new Map();
    for (const row of rows) groupRank.set(row.grade + row.group, row.group.endsWith('/single') ? 5 : Math.min(groupRank.get(row.grade + row.group) ?? 9, rank(row)));
    const documents = [];
    GRADES.forEach((grade, index) => {
        const label = 'P6-0' + (index + 2) + ' ' + { REVIEW: '待決譯名', REVISE: '修訂譯名', PASS: '通過譯名' }[grade];
        const list = rows.filter(row => row.grade === grade).sort((a, b) => groupRank.get(grade + a.group) - groupRank.get(grade + b.group) || size.get(grade + b.group) - size.get(grade + a.group) || compare(a.group, b.group) || compare(rowKey(a), rowKey(b)));
        for (let page = 0; page * maximum < list.length; page++) {
            const name = label + (list.length > maximum ? '-' + String(page + 1).padStart(3, '0') : '') + '.md';
            const slice = list.slice(page * maximum, (page + 1) * maximum);
            slice.forEach((row, offset) => { row.document = name; row.number = page * maximum + offset + 1; });
            documents.push({ name, grade, count: slice.length });
        }
    });
    return documents;
}

function renderChecklist(rows, document, edits = new Map(), mark = null) {
    const lines = ['# ' + document.name.replace(/\.md$/, ''), '', owningRunMark(mark), '', '本檔 ' + document.count + ' 項。勾選 [x] 才採用。「我的譯文」填在下一行並縮排四格；留空就採用粗譯文，也可以直接修改粗譯文。保留隱藏 ID，不要刪除項目。', ''];
    let group = null;
    for (const row of rows.filter(value => value.document === document.name).sort((a, b) => a.number - b.number)) {
        if (row.group !== group) { group = row.group; lines.push('## ' + group, ''); }
        const edit = edits.get(row.id) || { checked: false, mine: '' };
        lines.push('- [' + (edit.checked ? 'x' : ' ') + '] ' + row.number + '. 粗譯文：' + encode(edit.rough ?? row.traditional ?? row.english ?? '') + ' <!-- sf5:review ' + row.id + ' -->', '  - 我的譯文：');
        for (const line of (edit.mine || '').split('\n')) lines.push('    ' + encode(line));
        lines.push('  - 英文參考：' + encode(row.english), '  - 簡中原文：' + encode(row.simplified));
        if (row.sf4) lines.push('  - SF4 舊譯：' + encode(row.sf4.raw) + '（鍵 ' + encode(row.sf4.key) + '，轉換為 ' + encode(row.sf4.converted) + '）');
        if (row.bio) lines.push('  - 既有 BIO：' + encode(row.bio.name) + (row.bio.confirmed ? '' : '（檔名推測對照）'));
        lines.push('  - 來源：' + encode(row.provider + ' ' + row.itemId), '  - 分級：' + row.grade + (row.reasons.length ? '；' + row.reasons.map(reason => REASON_TEXT[reason.code] + (reason.detail ? '（' + encode(reason.detail) + '）' : '')).join('；') : ''));
        if (row.chineseBasis?.terms) lines.push('  - 中文依據：' + (row.chineseBasis.kind === 'NO_ZH_ATTESTED' ? '用詞都有既有來源' : '含 Agent 自訂用詞：' + encode(row.chineseBasis.terms.filter(term => term.basis === null).map(term => term.value).join('、') || '全部')));
        if (row.approved?.state === 'RECONFIRM') lines.push('  - 需要重新確認：你核准過「' + encode(row.approved.value) + '」，但' + stateDetails(row.approved).map(code => STATE_TEXT[code]).join('、') + '。確認後請重新勾選。');
        lines.push('');
    }
    return lines.join('\n') + '\n';
}

const stateDetails = ({ stateReasons }) => (stateReasons.length > 1 ? stateReasons.filter(code => code !== 'SUSPENDED') : stateReasons);

function carryEdits(previousRows, edits, rows, earlier = []) {
    const previous = new Map(previousRows.map(row => [row.id, row])), current = new Map(rows.map(row => [row.id, row]));
    const next = new Map(), orphaned = [];
    for (const [id, edit] of edits) {
        const before = previous.get(id), row = current.get(id);
        const touched = edit.checked || edit.mine || edit.rough !== undefined;
        if (!touched) continue;
        if (!row) { orphaned.push({ provider: before.provider, itemId: before.itemId, checked: edit.checked, mine: edit.mine || null, rough: edit.rough ?? before.traditional, edited: edit.rough !== undefined }); continue; }
        const rough = edit.checked || edit.rough !== undefined ? edit.rough ?? before.traditional ?? before.english ?? '' : undefined;
        if (row.approved?.state === 'RECONFIRM') { next.set(id, { checked: false, mine: edit.mine || edit.rough || '' }); continue; }
        if (rough !== undefined && tokensOf(rough) !== tokensOf(row.traditional)) { next.set(id, { checked: false, mine: edit.mine || edit.rough || '' }); continue; }
        next.set(id, { checked: edit.checked, mine: edit.mine || '', ...(rough !== undefined ? { rough } : {}) });
    }
    const returned = restoreHumanTextUnticked(rows.filter(row => !previous.has(row.id)), earlier, next);
    return { edits: next, orphaned: [...earlier.filter(entry => !returned.has(rowKey(entry))), ...orphaned] };
}

function restoreHumanTextUnticked(returnedRows, earlier, next) {
    const returned = new Set();
    for (const row of returnedRows) {
        const last = earlier.filter(entry => rowKey(entry) === rowKey(row)).at(-1);
        const mine = last?.mine || (last?.edited ? last.rough : null);
        if (last) returned.add(rowKey(row));
        if (mine) next.set(row.id, { checked: false, mine });
    }
    return returned;
}

function lostHumanText(rows, baseline, edits) {
    return rows.filter(row => {
        const before = baseline.get(row.id), after = edits.get(row.id), rough = edit => edit.rough ?? row.traditional;
        if (!before || !after?.checked || after.mine) return false;
        const wrote = before.mine || (rough(before) !== row.traditional ? rough(before) : null);
        return Boolean(wrote) && wrote !== rough(after) && (rough(after) === rough(before) || rough(after) === row.traditional);
    });
}

function approvalsFrom(previousRows, edits, approvedValue, retired = [], origin = null) {
    const list = [];
    for (const row of previousRows) {
        const old = row.approved, waiting = old?.state === 'RECONFIRM';
        if (!edits.get(row.id)?.checked) { if (waiting) list.push(suspendUntilReticked(approvalRecord(old), old.stateReasons)); continue; }
        const value = approvedValue(row, edits.get(row.id));
        if (old?.value === value && !waiting) { list.push(approvalRecord(old)); continue; }
        const cannotTellWhetherTickIsNew = old?.value === value && !old.snapshot && !old.suspended;
        if (cannotTellWhetherTickIsNew) { list.push(suspendUntilReticked(approvalRecord(old), old.stateReasons)); continue; }
        list.push({ provider: row.provider, itemId: row.itemId, value, english: row.english, simplified: row.simplified, rowId: row.id, snapshot: rowSnapshot(row), ...(origin ? { origin: origin(row) } : {}) });
    }
    const keys = new Set(list.map(rowKey));
    return new Map([...retired.filter(entry => !keys.has(rowKey(entry))).map(entry => suspendUntilReticked(entry, ['ITEM_REMOVED'])), ...list].map(entry => [rowKey(entry), entry]));
}

function approvalRecord({ sourceChanged, state, stateReasons, ...record }) {
    return record;
}

function supersededApprovals(previousRows, approvals) {
    return previousRows.filter(row => row.approved && JSON.stringify(approvalRecord(row.approved)) !== JSON.stringify(approvals.get(rowKey(row))))
        .map(row => {
            const now = approvals.get(rowKey(row)), ended = !now ? 'REVOKED' : now.suspended && !row.approved.suspended ? 'SUSPENDED' : 'REPLACED';
            return { ...approvalRecord(row.approved), ended, ...(ended === 'SUSPENDED' ? { reasons: now.suspended } : {}) };
        });
}

function provesOrigin(manifest, entry, inventory) {
    const row = manifest.rows.find(value => value.id === entry.rowId), pin = inventory.find(value => value.provider === entry.provider);
    const snapshotAtApproval = entry.snapshot?.basis ?? entry.snapshot;
    return Boolean(row) && rowKey(row) === rowKey(entry) && JSON.stringify(rowSnapshot(row)) === JSON.stringify(snapshotAtApproval) && sameAddonRelease(entry.origin, pin);
}

function decisionChanges(before, after, run) {
    const known = value => (value ? { option: value.option, ...(value.value === undefined ? {} : { value: value.value }) } : null);
    return [...new Set([...Object.keys(before), ...Object.keys(after)])].sort().filter(id => JSON.stringify(known(before[id])) !== JSON.stringify(known(after[id])))
        .map(id => ({ id, from: known(before[id]), to: known(after[id]), run }));
}

function publicationBlockers(approved, wanted) {
    if (!/^OB-SF P6-T Approved Names [12]$/.test(approved?.schema)) throw new Error('核准譯名檔格式不符');
    const names = new Map(approved.entries.map(entry => [rowKey(entry), entry.value]));
    return [...new Set(wanted)].filter(key => !plain(names.get(key)));
}

function evaluatePublication({ approved, manifest, manifestSha256, documentSha256, live, wanted, run, proveOrigin, inputDrift = [], runActive = true }) {
    const problems = [], blocked = new Map(), block = (key, code) => (blocked.get(key) || blocked.set(key, []).get(key)).push(code);
    if (approved?.schema !== 'OB-SF P6-T Approved Names 2') throw new Error('核准譯名檔格式不符，請重新執行 import');
    if (!Array.isArray(wanted) || !wanted.length || wanted.some(key => typeof key !== 'string')) throw new Error('沒有要檢查的物品，或格式不符');
    if (!runActive) problems.push('RUN_NOT_ACTIVE');
    if (contentSha256(manifest) !== manifest.contentSha256) problems.push('RUN_CONTENT_CHANGED');
    if (approved.reviewRun !== run || approved.manifestSha256 !== manifestSha256 || approved.contentSha256 !== manifest.contentSha256) problems.push('APPROVAL_FROM_ANOTHER_RUN');
    if (JSON.stringify(approved.documentSha256) !== JSON.stringify(documentSha256)) problems.push('DOCUMENTS_CHANGED_AFTER_IMPORT');
    problems.push(...inputDrift.map(name => 'INPUT_DRIFT:' + name));
    if (new Set(wanted).size !== wanted.length) problems.push('DUPLICATE_REQUEST');
    const rows = new Map(manifest.rows.map(row => [rowKey(row), row])), entries = new Map(), duplicates = new Set();
    if (rows.size !== manifest.rows.length) problems.push('DUPLICATE_ROW');
    for (const entry of approved.entries) { if (entries.has(rowKey(entry))) duplicates.add(rowKey(entry)); entries.set(rowKey(entry), entry); }
    if (duplicates.size) problems.push('DUPLICATE_APPROVAL');
    const retired = new Set((approved.retired || []).map(rowKey));
    for (const key of publicationBlockers(approved, wanted)) block(key, 'NOT_APPROVED');
    for (const key of new Set(wanted)) {
        const row = rows.get(key), entry = entries.get(key), current = live.get(key);
        if (retired.has(key)) block(key, 'RETIRED');
        if (!row) { block(key, 'UNKNOWN_ITEM'); continue; }
        if (!entry) continue;
        if (duplicates.has(key)) block(key, 'DUPLICATE_APPROVAL');
        if (entry.rowId !== row.id) block(key, 'ROW_ID_MISMATCH');
        for (const code of approvalState(row, entry).stateReasons) block(key, code);
        const { eligibility, ...record } = entry;
        if (!current || JSON.stringify(record) !== JSON.stringify(current)) block(key, 'NOT_CONFIRMED_IN_DOCUMENTS');
        else if (!proveOrigin(current)) block(key, 'ORIGIN_UNPROVEN');
    }
    return { publication: problems.length || blocked.size ? 'BLOCKED' : 'NAMES_APPROVED', checked: new Set(wanted).size, unapproved: blocked.size, problems,
        blocked: [...blocked].map(([item, codes]) => ({ item, codes: [...new Set(codes)] })) };
}

module.exports = { REVIEW_KIND, contentSha256, nameTextProblem, invisibleEntryLine, runMarkOf, readOwningRunMark, decisionChanges, tokensOf, decisionVersion, checkDecisionValue, checkGlossary, stampDecisions, reconcileDecisions, rowSnapshot, fillUnrecordedFieldsFromSameRelease, approvalState, lostHumanText, supersededApprovals, approvalRecord, provesOrigin, evaluatePublication,
     GRADES, sha, plain, withoutColors, colorPrefix, nameKey, reviewId, rowKey, humanize, resolveDecisions, createEngine, coreTermIssues, latinResidue, buildRows, summarize,
    decisionReport, collisionReport, renderDecisions, readDecisions, planDocuments, renderChecklist, carryEdits, approvalsFrom, publicationBlockers };
