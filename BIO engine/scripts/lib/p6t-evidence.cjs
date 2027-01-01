'use strict';

const { plain, nameKey, rowKey } = require('./p6t-translation.cjs');

const OTHER_REVIEW = ['NO_ENGLISH', 'ENGLISH_INFERRED', 'NO_CANDIDATE', 'COLLISION', 'CORE_TERM_MISMATCH', 'SF4_DIFFERS', 'BIO_DIFFERS', 'LATIN_RESIDUE', 'AGENT_COINED'];
const codes = row => row.reasons.map(reason => reason.code);
const pending = rows => rows.filter(row => codes(row).includes('DECISION_PENDING'));
const onlyPending = rows => pending(rows).filter(row => !codes(row).some(code => OTHER_REVIEW.includes(code)));
const tally = (list, key) => list.reduce((result, value) => { const name = key(value); result[name] = (result[name] || 0) + 1; return result; }, {});
const difference = (a, b) => { const keys = new Set(b.map(rowKey)); return a.map(rowKey).filter(key => !keys.has(key)); };

function decisionSets({ manifest, glossary, baseline }) {
    const sets = { baselineOnly: onlyPending(baseline.rows), baselineAll: pending(baseline.rows), currentOnly: onlyPending(manifest.rows), currentAll: pending(manifest.rows) };
    const now = new Map(manifest.rows.map(row => [rowKey(row), row]));
    const evidence = sets.baselineAll.map(before => {
        const row = now.get(rowKey(before)), extra = codes(before).filter(code => OTHER_REVIEW.includes(code));
        return { item: rowKey(before), english: plain(before.english), candidate: plain(before.traditional), decisions: before.decisions, inOnlySet: !extra.length, otherReasons: extra, stillPending: Boolean(row && codes(row).includes('DECISION_PENDING')),
            rules: (row?.hits || []).map(hit => hit.source + ':' + hit.key + (hit.value ? ' → ' + hit.value : '')) };
    });
    return {
        definitions: { baselineOnly: '含未決命名決策，且沒有其他待審原因', baselineAll: '含任何未決命名決策，不論有沒有其他待審原因（HH 核定的驗收口徑）' },
        counts: Object.fromEntries(Object.entries(sets).map(([name, list]) => [name, list.length])),
        allMinusOnly: difference(sets.baselineAll, sets.baselineOnly), onlyMinusAll: difference(sets.baselineOnly, sets.baselineAll),
        baselineVersusCurrent: { added: difference(sets.currentAll, sets.baselineAll), removed: difference(sets.baselineAll, sets.currentAll) },
        excludedBecause: tally(evidence.filter(entry => !entry.inOnlySet).flatMap(entry => entry.otherReasons), value => value),
        perDecision: glossary.decisions.map(entry => ({ id: entry.id, title: entry.title, all: sets.baselineAll.filter(row => row.decisions.includes(entry.id)).length, only: sets.baselineOnly.filter(row => row.decisions.includes(entry.id)).length,
            current: sets.currentAll.filter(row => row.decisions.includes(entry.id)).length })),
        withoutRuleEvidence: evidence.filter(entry => !entry.rules.length).map(entry => entry.item), evidence };
}

function chineseEvidence(rows, baseline) {
    const was = new Map(baseline.rows.map(row => [rowKey(row), row.grade]));
    const list = rows.filter(row => !row.simplified && was.get(rowKey(row)) !== 'REVIEW');
    const unattested = new Map();
    for (const row of list) for (const term of row.chineseBasis.terms || []) if (term.basis === null) {
        const key = term.source + ':' + term.key + ' → ' + term.value;
        (unattested.get(key) || unattested.set(key, []).get(key)).push(rowKey(row));
    }
    return { definition: '沒有簡中來源，且 R1 基準分級不是 REVIEW', counts: { total: list.length, ...tally(list, row => row.chineseBasis.kind) }, byProvider: tally(list, row => row.provider + ' ' + row.chineseBasis.kind),
        basisOfTerms: tally(list.flatMap(row => row.chineseBasis.terms || []), term => term.basis || 'agent'),
        agentTerms: [...unattested].map(([term, items]) => ({ term, count: items.length, items })).sort((a, b) => b.count - a.count || (a.term < b.term ? -1 : 1)),
        items: list.map(row => ({ item: rowKey(row), english: plain(row.english), candidate: plain(row.traditional), grade: row.grade, ...row.chineseBasis })) };
}

function latinCandidates(rows, glossary, core) {
    const approved = [...core.values()].join('\n');
    return glossary.allowLatin.map(term => {
        const pattern = new RegExp('(?<![A-Za-z])' + term.replace(/\./g, '\\.') + '(?![A-Za-z])');
        const used = rows.filter(row => pattern.test(plain(row.traditional)));
        return { term, status: '候選，未經 HH 核定', count: used.length, inApprovedCore: pattern.test(approved), keptByUpstreamChinese: used.filter(row => row.simplified && pattern.test(plain(row.simplified))).length, examples: used.slice(0, 3).map(row => rowKey(row) + ' ' + plain(row.traditional)) };
    }).sort((a, b) => b.count - a.count || (a.term < b.term ? -1 : 1));
}

const EXCEPTION_REASONS = { Refinery: 'P5 的「煉油廠」是煉油設備；附屬的 Gold Refinery 是提煉黃金，照字面沿用會誤導，所以列為例外' };
const stem = value => nameKey(value.replace(/[（(].*$/, '')).replace(/[錠粉]$/, '');

function coreNameCoverage(rows, glossary, names, source) {
    const values = new Map(), decisions = new Map(glossary.decisions.map(entry => [entry.id, entry]));
    for (const entry of names) (values.get(entry.english) || values.set(entry.english, new Set()).get(entry.english)).add(entry.approved);
    const reasonOf = (term, row) => {
        const undecided = row.decisions.map(id => decisions.get(id)).find(entry => entry?.title === term);
        if (undecided) return { code: 'NAMING_DECISION', detail: '這個名稱由命名決策「' + undecided.title + '」決定，等 HH 選定：' + undecided.why };
        const material = glossary.materials[term];
        if (material && [...values.get(term)].some(value => stem(value) === nameKey(material)) && nameKey(row.traditional).includes(nameKey(material))) return { code: 'MATERIAL_STEM', detail: '英文名在這裡是材料，只用「' + material + '」，去掉「錠」「粉」等型態' };
        return EXCEPTION_REASONS[term] && glossary.termExceptions.includes(term) ? { code: 'TERM_EXCEPTION', detail: EXCEPTION_REASONS[term] } : { code: 'UNEXPLAINED', detail: '沒有可以說明的原因' };
    };
    const cache = new Map(), usage = term => {
        if (cache.has(term)) return cache.get(term);
        const wanted = [...values.get(term)].map(value => nameKey(value.replace(/[（(].*$/, ''))), used = term ? rows.filter(row => (' ' + plain(row.english) + ' ').includes(' ' + term + ' ')) : [];
        const kept = row => wanted.some(value => nameKey(row.traditional).includes(value));
        const checked = !term ? 'NO_ENGLISH' : glossary.termExceptions.includes(term) || term in glossary.materials ? 'EXEMPT' : values.get(term).size > 1 ? 'AMBIGUOUS_IN_P5' : term.includes(' ') || term.length >= 7 ? 'ENFORCED' : 'SHORT_WORD';
        const result = { used: used.length, followed: used.filter(kept).length, checked, items: used.map(row => ({ item: rowKey(row), english: plain(row.english), candidate: plain(row.traditional), followed: kept(row), ...(kept(row) ? {} : { reason: reasonOf(term, row) }) })) };
        cache.set(term, result);
        return result;
    };
    const entries = names.map(entry => ({ ...entry, ...usage(entry.english) })), distinct = [...values.keys()].map(term => ({ term, approved: [...values.get(term)], ...usage(term) })), used = distinct.filter(entry => entry.used);
    const missing = used.flatMap(entry => entry.items.filter(item => !item.followed).map(item => ({ term: entry.term, approved: entry.approved.join('／'), ...item })));
    return { source, counts: { entries: entries.length, distinctNames: distinct.filter(entry => entry.term).length, withoutEnglish: names.filter(entry => !entry.english).length, singleWord: distinct.filter(entry => entry.term && !entry.term.includes(' ')).length, usedNames: used.length, occurrences: used.reduce((sum, entry) => sum + entry.used, 0), followed: used.reduce((sum, entry) => sum + entry.followed, 0), notFollowed: missing.length, unexplained: missing.filter(entry => entry.reason.code === 'UNEXPLAINED').length },
        byCheck: Object.fromEntries(['ENFORCED', 'SHORT_WORD', 'EXEMPT', 'AMBIGUOUS_IN_P5', 'NO_ENGLISH'].map(kind => { const list = distinct.filter(entry => entry.checked === kind); return [kind, { names: list.length, used: list.filter(entry => entry.used).length, occurrences: list.reduce((sum, entry) => sum + entry.used, 0), followed: list.reduce((sum, entry) => sum + entry.followed, 0) }]; })),
        shortWords: distinct.filter(entry => entry.checked === 'SHORT_WORD').map(({ term, approved, used: count, followed }) => ({ term, approved: approved.join('／'), used: count, followed })),
        exemptions: distinct.filter(entry => entry.checked === 'EXEMPT').map(({ term, approved, used: count, followed }) => ({ term, approved: approved.join('／'), used: count, followed })), missing, entries };
}

function evidenceReport({ run, manifest, glossary, baseline, baselineRun, inputs, sources }) {
    const legacy = manifest.rows.filter(row => row.sf4);
    return { schema: 'OB-SF P6-T Evidence 2', run, contentSha256: manifest.contentSha256, baselineRun, baselineContentSha256: baseline.contentSha256,
        grades: { baseline: tally(baseline.rows, row => row.grade), current: tally(manifest.rows, row => row.grade), changed: manifest.rows.filter(row => row.grade !== baseline.rows.find(before => before.id === row.id)?.grade).map(rowKey) },
        decisions: decisionSets({ manifest, glossary, baseline }), chinese: chineseEvidence(manifest.rows, baseline),
        sf4: { matched: legacy.length, byMatch: tally(legacy, row => row.provider + ' ' + row.sf4.match), blocked: sources.missingLegacy.map(name => ({ source: name, status: 'BLOCKED', effect: '其他附屬沒有 SF4 舊譯可比對' })), items: legacy.map(row => ({ item: rowKey(row), ...row.sf4 })) },
        latinCandidates: latinCandidates(manifest.rows, glossary, inputs.core), coreNames: { ambiguousInP5: inputs.ambiguousCore, ...coreNameCoverage(manifest.rows, glossary, inputs.coreNames, sources.files.coreApproved) } };
}

const CHECK_TEXT = { ENFORCED: '強制比對：多字名稱，或 7 個字母以上的單字', SHORT_WORD: '不強制：少於 7 個字母的單字', EXEMPT: '例外：詞彙表的例外詞或材料詞', AMBIGUOUS_IN_P5: '不強制：P5 內有多個核定譯名', NO_ENGLISH: 'P5 沒有英文名，無法比對' };

function renderEvidence(report) {
    const { decisions, chinese, sf4, latinCandidates: latin, coreNames } = report, cell = value => String(value).replace(/\|/g, '\\|');
    const table = (head, rows) => ['| ' + head.join(' | ') + ' |', '| ' + head.map(() => '---').join(' | ') + ' |', ...rows.map(row => '| ' + row.map(cell).join(' | ') + ' |'), ''];
    return ['# P6-T 證據摘要', '', '內容雜湊 `' + report.contentSha256 + '`。', '逐項資料在同名的 JSON。基準：`' + report.baselineRun + '`；本次：`' + report.run + '`。', '',
        '## 命名決策集合', '', '- 驗收數量 ' + decisions.counts.baselineAll + ' 項：' + decisions.definitions.baselineAll + '。', '- 其中 ' + decisions.counts.baselineOnly + ' 項：' + decisions.definitions.baselineOnly + '。數字都由這次的輸入計算，來源改變時要重算並重新核定。',
        '- 差集 ' + decisions.allMinusOnly.length + ' 項，反向差集 ' + decisions.onlyMinusAll.length + ' 項。差集的項目另有這些原因（可重複）：' + Object.entries(decisions.excludedBecause).map(([code, count]) => code + ' ' + count).join('、') + '。',
        '- 本次新增 ' + decisions.baselineVersusCurrent.added.length + ' 項、減少 ' + decisions.baselineVersusCurrent.removed.length + ' 項；沒有規則命中證據的有 ' + decisions.withoutRuleEvidence.length + ' 項。', '',
        ...table(['決策', '全部', '只差決策', '本次'], decisions.perDecision.map(entry => [entry.title, entry.all, entry.only, entry.current])),
        '## 缺少簡中來源', '', '共 ' + chinese.counts.total + ' 項：用詞都有既有來源 ' + (chinese.counts.NO_ZH_ATTESTED || 0) + ' 項，含 Agent 自訂用詞 ' + (chinese.counts.NO_ZH_AGENT_TERM || 0) + ' 項。分級維持不變。', '',
        ...table(['沒有既有來源的用詞', '項數'], chinese.agentTerms.map(entry => [entry.term, entry.count])),
        '## SF4 舊譯', '', '比對到 ' + sf4.matched + ' 項，保留原文、鍵與來源雜湊。', '', ...sf4.blocked.map(entry => '- **' + entry.status + '**：' + entry.source + '。' + entry.effect + '。'), '',
        '## 縮寫白名單候選', '', '都未經 HH 核定。', '', ...table(['縮寫', '項數', 'P5 核定名稱已使用', '上游簡中也保留', '例子'], latin.map(entry => [entry.term, entry.count, entry.inApprovedCore ? '是' : '否', entry.keptByUpstreamChinese, entry.examples[0] || ''])),
        '## P5 核定名稱沿用', '', '來源：`' + coreNames.source.path + '`，SHA-256 `' + coreNames.source.sha256 + '`。', '',
        '共 ' + coreNames.counts.entries + ' 筆物品名稱，不重複的英文名 ' + coreNames.counts.distinctNames + ' 個，其中單字名稱 ' + coreNames.counts.singleWord + ' 個；沒有英文名的 ' + coreNames.counts.withoutEnglish + ' 筆。附屬名稱用到 ' + coreNames.counts.usedNames + ' 個、' + coreNames.counts.occurrences + ' 次，沿用 ' + coreNames.counts.followed + ' 次，沒有沿用 ' + coreNames.counts.notFollowed + ' 次，說不出原因的 ' + coreNames.counts.unexplained + ' 次。每一筆的使用次數和項目在 JSON 的 `coreNames.entries`。', '',
        '比對方式：英文名以完整單字出現在附屬名稱裡就算用到；譯名包含核定詞就算沿用。大小寫不同或複數形不算。', '',
        ...table(['檢查方式', '名稱', '有用到', '次數', '沿用'], Object.entries(coreNames.byCheck).map(([kind, entry]) => [CHECK_TEXT[kind], entry.names, entry.used, entry.occurrences, entry.followed])),
        '短詞不強制，是因為 Salt、Cheese 這類單字常是名稱的普通成分，不一定指核心物品；實際結果仍列在下表。', '',
        ...table(['短詞', 'P5 核定', '用到', '沿用'], coreNames.shortWords.map(entry => [entry.term, entry.approved, entry.used, entry.followed])),
        '例外名稱：', '', ...table(['名稱', 'P5 核定', '用到', '沿用'], coreNames.exemptions.map(entry => [entry.term, entry.approved, entry.used, entry.followed])),
        '沒有沿用的項目：', '', ...table(['P5 名稱', 'P5 核定', '項目', '英文', '候選', '原因'], coreNames.missing.map(entry => [entry.term, entry.approved, entry.item, entry.english, entry.candidate, entry.reason.detail])),
        'P5 內同一英文有多個核定譯名：' + coreNames.ambiguousInP5.map(([term, list]) => term + '（' + list.join('／') + '）').join('、') + '。', ''].join('\n');
}

module.exports = { coreNameCoverage, evidenceReport, renderEvidence, decisionSets, chineseEvidence, onlyPending, pending };
