


function readLink(value) {
    const match = String(value ?? "").trim().match(/^\[\[([^\]|]+)(?:\|([^\]]+))?\]\]$/);
    return match
        ? { name: match[1].replaceAll("\\|", "|"), label: match[2] || match[1].split("/").pop() }
        : { name: String(value ?? "").trim(), label: String(value ?? "").trim() };
}

function readMaterial(value) {
    const reference = readLink(value);
    if (/^(?:[A-Z_][A-Z0-9_]*|[a-z0-9_.-]+:[a-z0-9_./-]+)$/.test(value.trim())) reference.rawId = true;
    return reference;
}

function positive(value, fallback = 1) {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? number : fallback;
}

function hash(value) {
    let result = 2166136261;
    for (const character of value) {
        result ^= character.charCodeAt(0);
        result = Math.imul(result, 16777619);
    }
    return (result >>> 0).toString(16);
}

function formatRecipeNote(value) {
    return String(value).trim()
        .replace(/^烹調時間（原始 ticks）：\s*(.+)$/, "處理時間 $1 ticks")
        .replace(/^烹調時間\s+/, "處理時間 ")
        .replace(/持續時間（原始 ticks）：\s*(.+)$/, "持續時間 $1 ticks")
        .replace(/^經驗值：\s*(.+)$/, "經驗值 $1");
}

function recipeNoteKey(value) {
    const note = formatRecipeNote(value);
    if (/^處理時間\s/.test(note)) return "處理時間";
    if (/^經驗值\s/.test(note)) return "經驗值";
    return note.split("：", 1)[0];
}

function isTagBIO(metadata) {
    return Boolean(metadata && (metadata.type === "mc-tag" || metadata.tag_identity ||
        metadata.minecraft_tag || metadata.derived_group));
}

const preferredStages = Object.freeze(["early", "mid", "late"]);

function parseChance(value) {
    const match = /^(\d+)\s*\/\s*(\d+)$/.exec(String(value ?? "").trim());
    if (!match) return null;
    const [numerator, denominator] = match.slice(1).map(Number);
    if (!Number.isSafeInteger(numerator) || !Number.isSafeInteger(denominator) ||
        numerator < 1 || numerator > denominator) return null;
    let a = BigInt(numerator), b = BigInt(denominator);
    while (b !== 0n) [a, b] = [b, a % b];
    return { numerator: numerator / Number(a), denominator: denominator / Number(a) };
}

function routeOutputSemantics(recipe, resolveName = name => name) {
    const result = {};
    if (recipe.chance && recipe.chance.numerator !== recipe.chance.denominator) {
        result.chance = [recipe.chance.numerator, recipe.chance.denominator];
    }
    if (recipe.byproducts?.length) {
        result.byproducts = recipe.byproducts.map(item => [resolveName(item.name) || item.name, item.qty])
            .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
    }
    return result;
}

function sourceRouteKey(recipe) {
    const outputs = routeOutputSemantics(recipe);
    return hash(JSON.stringify([recipe.section, recipe.provider, recipe.machine, recipe.output,
        recipe.ingredients.map(item => [item.name, item.qty, item.choices?.map(choice => [choice.name, choice.qty]) ?? null]),
        ...(Object.keys(outputs).length ? [outputs] : [])]));
}

const bioFields = Object.freeze({
    tick: Object.freeze({ label: '耗時', legacy: '生產耗時', unit: 'MC tick', scope: 'recipe' }),
    energy: Object.freeze({ label: '能量', legacy: '能量速率', unit: 'J/s', scope: 'recipe' }),
    capacity: Object.freeze({ label: '儲能', legacy: '儲能容量', unit: 'J', scope: 'device' })
});

function parseBioMetric(key, token) {
    if (!Object.hasOwn(bioFields, key) || typeof token !== 'string') throw Error('INVALID_METRIC');
    if (token === 'UNKNOWN' || token === 'NOT_APPLICABLE') return { state: token };
    if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(token)) throw Error('INVALID_METRIC');
    const qty = Number(token);
    if (!Number.isFinite(qty) || (qty === 0 && /[1-9]/.test(token.split(/[eE]/)[0])) ||
        (key !== 'energy' && qty < 0)) throw Error('INVALID_METRIC');
    return { qty: qty === 0 ? 0 : qty };
}

function formatBioMetric(key, value) {
    if (!value || Object.keys(value).length !== 1) throw Error('INVALID_METRIC');
    const numeric = Object.hasOwn(value, 'qty');
    if (numeric && !Number.isFinite(value.qty)) throw Error('INVALID_METRIC');
    const parsed = parseBioMetric(key, numeric ? String(value.qty) : value.state);
    if (numeric !== Object.hasOwn(parsed, 'qty')) throw Error('INVALID_METRIC');
    const field = bioFields[key];
    return (field.scope === 'recipe' ? '\t' : '') + '- [' + key + ':: ' + field.label + '] ' +
        (numeric ? '(qty:: ' + parsed.qty + ')' : '[state:: ' + parsed.state + ']');
}

function cleanMetric(value) {
    return Number.isFinite(value?.qty) && value.qty !== 0 ? value : undefined;
}

function metricProblem(value) {
    return value?.state || (value?.qty === 0 ? 'ZERO' : null);
}

function cleanBioText(text, metadata, omit = false) {
    const changes = new Map();
    let header = '';
    parseBIO(text, metadata || {}, {onMetric(front, index, key, value) {
        header = front;
        changes.set(index, !omit && cleanMetric(value) ? formatBioMetric(key,value) : '');
    }});
    if (!changes.size) return text;
    return header + text.slice(header.length).split('\n').flatMap((line,i) =>
        !changes.has(i) ? [line] : changes.get(i) ? [changes.get(i) + (line.endsWith('\r') ? '\r' : '')] : []).join('\n');
}

function metRateMode(rows) {
    return rows.every(r=>r.metrics?.energy === 'NOT_APPLICABLE') ? 'NOT_APPLICABLE' :
        rows.some(r=>r.metrics?.condition || r.metrics?.successfulInvocation) ? 'CONDITIONAL' :
        rows.every(r=>r.metrics?.debits != null) ? 'PER_DEBIT' : 'UNKNOWN';
}

function parseBIO(text, metadata = {}, { onRecipe, onPreferred, onMetric, isolatedPreview = false } = {}) {
    
    const deviceFields = {};
    const defaultOutput = 1;
    const recipes = [];
    const diagnostics = [];
    const tagMembers = [];
    const tagRows = [];
    const isTag = isTagBIO(metadata);
    const document = String(text ?? "");
    const front = document.match(/^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
    const body = front ? document.slice(front[0].length) : document;
    const lines = body.split(/\r?\n/);
    let section = "";
    let provider = "";
    let current = null;
    let preferred = false;
    let preferredMarkers = 0;
    const stageMarkers = Object.fromEntries(preferredStages.map(stage => [stage, 0]));
    let pendingStages = [];
    let pendingChoices = null;
    let alternative = null;
    let alternativeIndent = 0;
    let codeFence = null;
    let codeLines = [];
    let pendingExceptSelf = false;
    let htmlComment = false;
    let currentLine = 0;

    function warning(code, message) {
        diagnostics.push({ code, message });
    }

    function discardExclusion() {
        if (!pendingExceptSelf) return;
        warning("EXCEPT_SELF_DANGLING", "except self 必須緊接同一配方的材料行");
        if (current) current.invalid = true;
        pendingExceptSelf = false;
    }

    function route(properties) {
        const value = {
            section, provider, machine: "", output: defaultOutput, ingredients: [],
            preferred, external: false, tagRepresentative: false,
            ...(pendingStages.length ? { preferredStages: [...new Set(pendingStages)] } : {}), ...properties
        };
        preferred = false;
        pendingStages = [];
        recipes.push(value);
        if (onRecipe) onRecipe(value, currentLine);
        return value;
    }

    function choicesFrom(value) {
        if (!value || !Array.isArray(value.choices) || value.choices.length === 0) {
            throw new Error("choices 必須是非空陣列");
        }
        const seen = new Set();
        return value.choices.map(choice => {
            if (!choice || typeof choice.name !== "string" || !choice.name.trim()) {
                throw new Error("choice 缺少 BIO 連結或名稱");
            }
            const type = String(choice.type || "item").toLowerCase();
            if (!["item", "drop", "geo"].includes(type)) throw new Error("choice type 無效");
            if (choice.qty != null && (!Number.isFinite(Number(choice.qty)) || Number(choice.qty) <= 0)) {
                throw new Error("choice qty 必須大於 0");
            }
            const name = choice.name.trim();
            if (seen.has(name)) throw new Error("choice 重複：" + name);
            seen.add(name);
            return { name, label: choice.label || name.split("/").pop(), type: type === "geo" ? "GEO" : type, qty: positive(choice.qty) };
        });
    }

    for (const [lineIndex, line] of lines.entries()) {
        currentLine = lineIndex;
        if (htmlComment) { if (line.includes("-->")) htmlComment = false; continue; }
        const fence = line.match(/^\s*(`{3,}|~{3,})(.*)$/);
        if (fence) {
            discardExclusion();
            if (!codeFence) {
                codeFence = fence[1][0];
                codeLines = [];
            } else if (fence[1][0] === codeFence) {
                if (current && codeLines.length) {
                    try {
                        const components = JSON.parse(codeLines.join("\n"));
                        if (components && typeof components === "object") current.components = components;
                    } catch {
                        
                    }
                }
                codeFence = null;
            }
            continue;
        }
        if (codeFence) { codeLines.push(line); continue; }
        if (/^\s*(?:[-*+]\s*)?(?:[\[(](?:tick|energy|capacity|state)\s*[:：]|(?:tick|energy|capacity|state)\s*(?:::|：：))/i.test(line)) {
            discardExclusion();
            const match = line.match(/^([ \t]*)-\s*\[(tick|energy|capacity)\s*::\s*([^\]]+)\]\s+(?:\(qty\s*::\s*([^\s)]+)\s*\)|\[state\s*::\s*(UNKNOWN|NOT_APPLICABLE)\s*\])\s*$/);
            try {
                if (!match) throw Error('欄位或狀態語法不符');
                const [, indent, key, label, number, state] = match;
                const device = key === 'capacity';
                const owner = device ? deviceFields : current;
                if (device && isolatedPreview && lineIndex >= lines.findIndex(row => /^# 合成\/取得\s*$/.test(row))) {
                    warning('MET_INVALID', '儲能需位於設備頁頂層，在合成/取得之前');
                    continue;
                }
                if (![bioFields[key].label,bioFields[key].legacy].includes(label.trim())) throw Error('欄位名稱不符');
                if (!owner || (device ? indent || current : !indent || !current.machine || current.external))
                    throw Error(bioFields[key].label + '放置層級錯誤');
                if (Object.hasOwn(owner,key)) throw Error(bioFields[key].label + '重複');
                const value = parseBioMetric(key, number ?? state);
                if (number !== undefined && value.state) throw Error('qty 只能填數字，狀態請改用 state');
                owner[key] = value;
                onMetric?.(front?.[0] || '', lineIndex, key, value);
            } catch (error) {
                const why = error.message === 'INVALID_METRIC' ? '數值超出範圍或格式有誤，耗時與儲能不可為負' : error.message;
                warning('INVALID_BIO_METRIC', '正文第 ' + (lineIndex + 1) + ' 行，' + why + '。' +
                    '耗時和能量縮排在配方內，儲能在設備頁頂層。用 (qty:: 數字)、[state:: UNKNOWN] 或 [state:: NOT_APPLICABLE]。');
            }
            continue;
        }
        if (line.trim() === "<!-- except self -->") {
            discardExclusion(); pendingExceptSelf = true; continue;
        }
        if (line.trim().startsWith('<!-- obsf:met ')) {
            try {
                const token = line.trim().match(/^<!-- obsf:met (\S+) -->$/)[1];
                const ref = token.match(/^@(\d+):([a-f0-9]+)$/);
                const rows = ref ? metadata.metEvidence?.[Number(ref[1])] :
                    JSON.parse(decodeURIComponent(token));
                if (ref && (!rows || hash(JSON.stringify(rows)) !== ref[2])) throw Error();
                if (current.machineMetrics || !Array.isArray(rows) || !rows.length ||
                    rows.some(row => !row.recipeId ||
                        !['READY','HOLD'].includes(row.gate))) throw Error();
                current.machineMetrics = rows;
                if (ref) {
                    current.rateMode = metRateMode(rows);
                }
            } catch { warning('MET_INVALID', '加工資料無法對應配方'); }
            continue;
        }
        const sourceRoute = line.match(/^\s*<!-- obsf:source-(recipe|machine) ([A-Za-z0-9_.,:/-]+) -->\s*$/);
        if (sourceRoute) {
            if (current) {
                if (sourceRoute[1] === "recipe") {
                    const ids = sourceRoute[2].split(",").filter(Boolean);
                    current.sourceRecipeId = ids[0];
                    if (ids.length > 1) current.sourceRecipeIds = ids;
                } else {
                    current.sourceMachineId = sourceRoute[2];
                }
            }
            continue;
        }
        if (line.includes("<!--") && !/^\s*<!-- (?:preferred|obsf:choices\s)/.test(line)) {
            discardExclusion(); htmlComment = !line.includes("-->"); continue;
        }
        const heading = line.match(/^(#{1,6})\s+(.+)$/);
        if (heading) {
            discardExclusion();
            if (heading[1].length === 5) provider = heading[2].trim();
            else {
                section = heading[1].length === 3 ? heading[2].trim() : "";
                provider = "";
            }
            current = null;
            alternative = null;
            preferred = false;
            pendingStages = [];
            pendingChoices = null;
            continue;
        }
        if (line.trim() === "<!-- preferred -->") {
            if (onPreferred) onPreferred(currentLine);
            preferredMarkers++;
            preferred = true;
            continue;
        }
        const stageMarker = line.match(/^\s*<!--\s*preferred\s*:\s*(.*?)\s*-->\s*$/);
        if (stageMarker) {
            const stage = stageMarker[1];
            if (isTag || !preferredStages.includes(stage)) {
                warning("INVALID_STAGE_PREFERRED", "無效的階段 Preferred：" + stage);
            } else {
                stageMarkers[stage]++;
                pendingStages.push(stage);
            }
            continue;
        }
        const choiceComment = line.match(/^\s*<!-- obsf:choices (.+) -->\s*$/);
        if (choiceComment) {
            try {
                const value = JSON.parse(choiceComment[1]);
                pendingChoices = { ...value, choices: choicesFrom(value) };
            } catch (error) {
                pendingChoices = { invalid: true };
                warning("INVALID_CHOICES", error.message);
            }
            continue;
        }
        const member = isTag && line.match(/^\|\s*`(minecraft:[^`]+)`\s*\|\s*(\[\[.*\]\])\s*\|$/);
        if (member) {
            tagMembers.push({ ...readLink(member[2].replaceAll("\\|", "|")), type: "item", qty: 1 });
            continue;
        }
        const note = line.match(/^\s*-\s*\[note\s*::\s*(.*)\]\s*$/i);
        if (note && section !== "外部取得") {
            discardExclusion();
            if (current && note[1].trim()) (current.notes ||= []).push(formatRecipeNote(note[1]));
            continue;
        }
        const machine = note ? null : line.match(/\(Machine\s*::\s*(\[\[.*?\]\]|[^)]+)\)/i);
        if (machine) {
            discardExclusion();
            current = route({ machine: readLink(machine[1]).name });
            alternative = null;
            continue;
        }
        const row = line.match(/^\s*-\s*\[(item|drop|GEO)\s*::\s*(\[\[.*?\]\]|[^\]]+)\](?:\s*\(qty\s*::\s*([0-9.]+)\s*\))?/i);
        if (isTag && section === "Tag 代表材料" && row && !row[3] && !current) {
            discardExclusion();
            const type = row[1].toLowerCase();
            tagRows.push({
                ...readMaterial(row[2]), type: type === "geo" ? "GEO" : type,
                qty: 1, preferred
            });
            preferred = false;
            continue;
        }
        const chanceLine = /^\s*-\s*\[chance\s*::/i.test(line);
        const byproductLine = /^\s*-\s*\[byproduct\s*::/i.test(line);
        if (chanceLine || byproductLine) {
            discardExclusion();
            if (section === "外部取得") {
                warning(chanceLine ? "CHANCE_ON_EXTERNAL" : "INVALID_BYPRODUCT", "外部取得不可標示配方機率或副產物");
            } else if (chanceLine) {
                const raw = line.match(/^\s*-\s*\[chance\s*::\s*([^\]]*)\]\s*$/i)?.[1].trim();
                const chance = parseChance(raw);
                if (!current || !chance || current.chance) {
                    if (current) current.invalid = true;
                    warning("INVALID_CHANCE", "機率須為單一大於 0 且不超過 1 的分數");
                } else {
                    current.chance = chance;
                    current.chanceRaw = raw;
                }
            } else {
                const match = line.match(/^\s*-\s*\[byproduct\s*::\s*(\[\[.*?\]\]|[^\]]+)\]\s*\(qty\s*::\s*(\d+)\s*\)\s*$/i);
                const qty = Number(match?.[2]);
                const product = match && readMaterial(match[1]);
                if (!current || !product?.name.trim() || (!product.rawId && !/^\[\[[^\]|]+(?:\|[^\]]+)?\]\]$/.test(match[1].trim())) ||
                    !Number.isSafeInteger(qty) || qty < 1) {
                    if (current) current.invalid = true;
                    warning("INVALID_BYPRODUCT", "副產物須指定物品連結或 ID 與正整數數量");
                } else (current.byproducts ||= []).push({ ...product, type: "item", qty });
            }
            continue;
        }
        if (section === "外部取得" && /^\s*-\s+/.test(line) && !machine) {
            const sourceText = (note ? note[1] : line.replace(/^\s*-\s+/, "")).replace(/\*\*/g, "").trim();
            if (sourceText && !row && !/^\[output\s*::/i.test(sourceText)) {
                const separator = sourceText.indexOf("：");
                route({
                    external: true, output: 1,
                    category: separator > 0 ? sourceText.slice(0, separator).trim() : "外部取得",
                    description: separator > 0 ? sourceText.slice(separator + 1).trim() : sourceText,
                    sourceText
                });
                current = null;
            }
            continue;
        }
        if (!current) { if (line.trim()) discardExclusion(); continue; }
        const alternativesHeader = line.match(/^\s*-\s*\*\*擇一材料\*\*\s*\(qty\s*::\s*([0-9.]+)\s*\)/);
        if (alternativesHeader) {
            if (pendingChoices?.invalid) current.invalid = true;
            alternativeIndent = line.match(/^\s*/)[0].replaceAll("\t", "    ").length;
            alternative = {
                name: pendingChoices?.defaultName || "", label: "擇一材料",
                type: "item", qty: positive(alternativesHeader[1]),
                choices: pendingChoices?.choices || [],
                defaultName: pendingChoices?.defaultName,
                metadataChoices: Boolean(pendingChoices?.choices)
            };
            pendingChoices = null;
            current.ingredients.push(alternative);
            continue;
        }
        if (row) {
            if (pendingExceptSelf && !row[3]) discardExclusion();
            if (line.includes("(qty") && (!row[3] || !Number.isFinite(Number(row[3])) || Number(row[3]) <= 0)) {
                current.invalid = true;
                warning("INVALID_QUANTITY", "材料數量必須大於 0");
                pendingExceptSelf = false;
                continue;
            }
            const type = row[1].toLowerCase();
            const ingredient = { ...readMaterial(row[2]), type: type === "geo" ? "GEO" : type, qty: positive(row[3]) };
            if (pendingExceptSelf) { ingredient.excludeSelf = true; pendingExceptSelf = false; }
            if (alternative && (!row[3] || line.match(/^\s*/)[0].replaceAll("\t", "    ").length > alternativeIndent)) {
                if (!alternative.metadataChoices) alternative.choices.push(ingredient);
                if (!alternative.name) alternative.name = ingredient.name;
            } else if (row[3]) {
                if (pendingChoices?.invalid) current.invalid = true;
                if (pendingChoices?.choices) {
                    ingredient.choices = pendingChoices.choices;
                    ingredient.choiceKind = pendingChoices.kind;
                    ingredient.choiceId = pendingChoices.id;
                    ingredient.defaultName = pendingChoices.defaultName;
                }
                current.ingredients.push(ingredient);
                pendingChoices = null;
                alternative = null;
            }
        }
        const output = line.match(/\[output\s*::\s*([0-9.]+)\]/i);
        if (output) {
            discardExclusion();
            if (Number(output[1]) > 0) current.output = Number(output[1]);
            else { current.invalid = true; warning("INVALID_OUTPUT", "配方產量必須大於 0"); }
        }
        if (!row && !alternativesHeader && line.trim()) discardExclusion();
    }
    discardExclusion();
    if (codeFence) warning("UNCLOSED_CODE_FENCE", "BIO 的程式碼區塊尚未結束");
    if (tagRows.length) {
        const representative = tagRows.find(member => member.preferred) || tagRows[0];
        const choices = tagRows.length > 1 ? tagRows : tagMembers.length ? tagMembers : tagRows;
        const names = new Set(choices.map(member => member.name));
        if (names.size !== choices.length) warning("DUPLICATE_TAG_MEMBER", "Tag BIO 有重複成員");
        route({
            section: "Tag 代表材料", tagRepresentative: true, preferred: true, output: 1,
            ingredients: [{ ...representative, choices: choices.filter((member, index) =>
                choices.findIndex(other => other.name === member.name) === index
            ) }]
        });
    }
    for (const recipe of recipes) {
        for (const ingredient of recipe.ingredients) {
            if (ingredient.choices?.length === 0) {
                recipe.invalid = true;
                warning("EMPTY_ALTERNATIVES", "擇一材料缺少候選");
            }
        }
    }
    const valid = recipes.filter(recipe =>
        !recipe.invalid && (recipe.external || recipe.ingredients.length > 0)
    );
    const explicitPreferred = valid.filter(recipe => recipe.preferred && !recipe.tagRepresentative).length +
        tagRows.filter(member => member.preferred).length;
    const stagePreferred = Object.fromEntries(preferredStages.map(stage => [stage,
        valid.filter(recipe => recipe.preferredStages?.includes(stage)).length]));
    for (const stage of preferredStages) {
        if (stageMarkers[stage] > stagePreferred[stage])
            warning("INVALID_STAGE_PREFERRED", stage + " 的 Preferred 標記未能對應到有效路線");
        if (stageMarkers[stage] > 1)
            warning("MULTIPLE_STAGE_PREFERRED", stage + " 有多個 Preferred 標記");
    }
    if (metadata.sourceRecipeRefs !== undefined) {
        try {
            const refs = metadata.sourceRecipeRefs;
            if (!Array.isArray(refs) || !refs.length) throw new Error("索引沒有有效條目");
            const byKey = new Map();
            for (const recipe of valid) {
                if (recipe.external || recipe.tagRepresentative) continue;
                const key = sourceRouteKey(recipe);
                if (!byKey.has(key)) byKey.set(key, []);
                byKey.get(key).push(recipe);
            }
            const seen = new Set(), assignments = [];
            for (const ref of refs) {
                if (!Array.isArray(ref) || ref.length !== 4) throw new Error("索引條目格式不符");
                const [key, index, rawId, machineId] = ref;
                const ids = Array.isArray(rawId) ? rawId : [rawId];
                const recipe = byKey.get(key)?.[index];
                const validIds = ids.length > 0 && ids.every(id => typeof id === "string" && /^[A-Za-z0-9_-]+$/.test(id)) &&
                    new Set(ids).size === ids.length;
                const existingIds = recipe?.sourceRecipeIds || (recipe?.sourceRecipeId ? [recipe.sourceRecipeId] : null);
                const matchesExisting = !existingIds || (existingIds.length === ids.length && existingIds.every((id, i) => id === ids[i]));
                if (!recipe || seen.has(recipe) || !Number.isSafeInteger(index) || !validIds ||
                    (machineId !== null && (typeof machineId !== "string" || !/^[a-z][a-z0-9_.-]*:[A-Za-z0-9_./-]+$/.test(machineId))) ||
                    !matchesExisting || (recipe.sourceMachineId && recipe.sourceMachineId !== machineId)) {
                    throw new Error(validIds
                        ? "配方 " + ids[0] + " 找不到相符的分類、Provider、設備或材料" : "配方 ID 格式不符");
                }
                seen.add(recipe);
                assignments.push([recipe, ids, machineId]);
            }
            for (const [recipe, ids, machineId] of assignments) {
                recipe.sourceRecipeId = ids[0];
                if (ids.length > 1) recipe.sourceRecipeIds = ids;
                if (machineId) recipe.sourceMachineId = machineId;
            }
        } catch (error) {
            warning("INVALID_SOURCE_RECIPE_REFS", "批次來源配方索引與正文配方不相符：" + error.message);
        }
    }
    const sourceIds = new Set();
    for (const recipe of valid) {
        const ids = recipe.sourceRecipeIds || (recipe.sourceRecipeId ? [recipe.sourceRecipeId] : []);
        for (const id of ids) {
            const sourceId = JSON.stringify([recipe.provider, id]);
            if (sourceIds.has(sourceId)) warning("DUPLICATE_SOURCE_RECIPE", "同一來源有重複 Recipe ID：" + id);
            sourceIds.add(sourceId);
        }
    }
    if (metadata.base_material === true && !valid.some(recipe => recipe.external)) {
        valid.unshift({
            section: "外部取得", machine: "", output: 1, ingredients: [],
            external: true, preferred: !valid.some(recipe => recipe.preferred),
            sourceText: "外部取得：來源待補充", category: "外部取得", description: "來源待補充"
        });
    } else if (metadata.base_material === true && !valid.some(recipe => recipe.preferred)) {
        const external = valid.find(recipe => recipe.external);
        if (external) external.preferred = true;
    }
    const duplicates = new Map();
    for (const recipe of valid) {
        const identity = hash(JSON.stringify({
            section: recipe.section, machine: recipe.machine, output: recipe.output,
            ingredients: recipe.ingredients, sourceText: recipe.sourceText, components: recipe.components,
            notes: recipe.notes ?? [], ...routeOutputSemantics(recipe),
            ...(recipe.provider ? { provider: recipe.provider } : {}),
            ...(recipe.sourceRecipeId ? { sourceRecipeId: recipe.sourceRecipeId } : {}),
            ...(recipe.sourceRecipeIds ? { sourceRecipeIds: recipe.sourceRecipeIds } : {})
        }));
        const ordinal = duplicates.get(identity) || 0;
        duplicates.set(identity, ordinal + 1);
        recipe.legacyKey = identity + "-" + ordinal;
        recipe.key = selectionId(recipe) || recipe.legacyKey;
    }
    const bindings = metadata.metBindings;
    if (bindings !== undefined && (!Array.isArray(bindings) || !Array.isArray(metadata.metEvidence) ||
        bindings.length !== metadata.metEvidence.length)) warning('MET_INVALID','加工證據缺失或筆數不符');
    const consumed = new Set();
    for(const recipe of valid) {
        if (Array.isArray(bindings)) {
            const ids = recipe.sourceRecipeIds || [recipe.sourceRecipeId];
            const index = bindings.findIndex(b=>JSON.stringify(b?.ids) === JSON.stringify(ids));
            if (index >= 0) {
                const rows = metadata.metEvidence?.[index];
                if (!Array.isArray(rows) || !rows.length || rows.some(row=>!row?.recipeId || !['HOLD','READY'].includes(row.gate)) ||
                    consumed.has(index) || recipe.machineMetrics || hash(JSON.stringify(rows)) !== bindings[index].checksum) {
                    warning('MET_INVALID','加工證據無法驗證');
                } else {
                    consumed.add(index);
                    recipe.machineMetrics = rows;
                    recipe.rateMode = metRateMode(rows);
                }
            }
        }
        if (recipe.machineMetrics) {
            const ids = recipe.sourceRecipeIds || [recipe.sourceRecipeId];
            if (ids.length !== recipe.machineMetrics.length || recipe.machineMetrics.some((r,i) =>
                r.recipeId !== ids[i] || r.machineId !== (recipe.sourceMachineId ?? null))) {
                delete recipe.machineMetrics;
                warning('MET_INVALID', '加工資料來源不一致');
            }
        }
        recipe.legacyUnique = duplicates.get(recipe.legacyKey.split("-")[0])===1;
        if(valid.filter(x=>x.key===recipe.key).length!==1 || diagnostics.some(d=>["INVALID_SOURCE_RECIPE_REFS","DUPLICATE_SOURCE_RECIPE"].includes(d.code))) recipe.identityError="AMBIGUOUS_SOURCE";
    }
    if (Array.isArray(bindings) && consumed.size !== bindings.length) warning('MET_INVALID','加工路線未完整對應');
    if (metadata.metEvidence?.length && valid.reduce((n,r)=>n+Number(!!r.machineMetrics),0) !== metadata.metEvidence.length)
        warning('MET_INVALID','加工證據數量不符');
    const version = deviceFields.capacity || valid.some(r=>r.tick || r.energy) ? {bioSchemaVersion:'5.5'} : {};
    return { ...version, ...deviceFields, defaultOutput, recipes: valid, diagnostics, preferredMarkers, explicitPreferred, stageMarkers, stagePreferred };
}

function exclusionItemIdentity(page) {
    if (!page || isTagBIO(page)) return null;
    const raw = String(page.minecraft_id || page.id || "").trim().toLowerCase();
    const id = raw.includes(":") ? raw : "minecraft:" + raw;
    return /^minecraft:[a-z0-9_./-]+$/.test(id) ? id : null;
}

function inferExceptSelfGroupId(owner) {
    const identity = exclusionItemIdentity(owner);
    if (!identity) return null;
    const colors = ["black", "blue", "brown", "cyan", "gray", "green", "light_blue", "light_gray",
        "lime", "magenta", "orange", "pink", "purple", "red", "white", "yellow"];
    for (const color of colors) {
        const prefix = "minecraft:" + color + "_";
        if (identity.startsWith(prefix) && identity.length > prefix.length) return "obsf:color_family/" + identity.slice(prefix.length);
    }
    return null;
}

async function resolveRecipeExclusions(parsed, { owner, resolvePage, parsePage, resolveCollection } = {}) {
    const result = { ...parsed, recipes: [], diagnostics: [...(parsed.diagnostics ?? [])],
        exclusionFailures: Boolean(parsed.exclusionFailures || parsed.diagnostics?.some(value => value.code.startsWith("EXCEPT_SELF_"))) };
    const safely = async (fn, value) => { try { return await fn?.(value); } catch { return null; } };
    for (const source of parsed.recipes ?? []) {
        const recipe = { ...source, ingredients: source.ingredients.map(value => ({ ...value,
            ...(value.choices ? { choices: value.choices.map(choice => ({ ...choice })) } : {}) })) };
        let invalid = false;
        for (let index = 0; index < recipe.ingredients.length; index++) {
            const ingredient = recipe.ingredients[index];
            if (!ingredient.excludeSelf) continue;
            const fail = (code, message) => { invalid = true; result.exclusionFailures = true;
                result.diagnostics.push({ code, message, route: source.key, ingredient: index + 1 }); };
            const ownerId = exclusionItemIdentity(owner);
            if (!ownerId) { fail("EXCEPT_SELF_OWNER_IDENTITY_MISSING", "無法確認成品身份，停止此路線的自身排除"); continue; }
            let candidates = ingredient.choices;
            const groupId = inferExceptSelfGroupId(owner);
            let groupPreferred = ingredient.defaultName;
            if (!candidates?.length) {
                const group = await safely(resolveCollection, groupId);
                if (!group || !groupId || group.derived_group !== groupId ||
                    group.tag_identity !== "obsf:derived_ingredient_group") {
                    fail("EXCEPT_SELF_COLLECTION_MISSING", "找不到目前批次或唯一正式集合 BIO：" + (groupId || ownerId)); continue;
                }
                const collection = await safely(parsePage, group);
                const members = (collection?.recipes ?? []).filter(route => route.tagRepresentative);
                if (!collection || members.length !== 1 || collection.diagnostics?.length) {
                    fail("EXCEPT_SELF_COLLECTION_INVALID", "集合 BIO 成員未完整解析：" + groupId); continue;
                }
                const member = members[0].ingredients[0];
                candidates = member?.choices?.length ? member.choices : member ? [member] : [];
                groupPreferred = member?.defaultName || member?.name;
            }
            const representative = await safely(resolvePage, ingredient.name);
            const representativePath = representative?.file?.path;
            const allowed = [];
            for (const candidate of candidates ?? []) {
                const page = await safely(resolvePage, candidate.name);
                const memberId = exclusionItemIdentity(page);
                if (memberId === ownerId ||
                    page?.file?.path && page.file.path === owner?.file?.path) continue;
                if (memberId && groupId && inferExceptSelfGroupId(page) !== groupId) {
                    fail("EXCEPT_SELF_MEMBER_FAMILY_MISMATCH", "集合成員不屬於成品的顏色家族：" + candidate.name); break;
                }
                
                
                const name = page?.file?.path?.replace(/\.md$/i, "") || candidate.name;
                allowed.push({ ...candidate, name,
                    preferred: Boolean(representativePath && representativePath === page?.file?.path) ||
                        candidate.name === ingredient.name,
                    groupPreferred: candidate.preferred === true || candidate.name === groupPreferred });
            }
            if (invalid) continue;
            if (!allowed.length) { fail("EXCEPT_SELF_EMPTY", "排除成品自身後沒有合法材料"); continue; }
            const preferred = allowed.find(choice => choice.preferred) || allowed.find(choice => choice.groupPreferred) || allowed[0];
            ingredient.choices = allowed.map(choice => ({ ...choice, preferred: choice === preferred }));
            ingredient.defaultName = preferred.name;
        }
        if (!invalid) result.recipes.push(recipe);
    }
    return result;
}

function allowedRecipes(parsed, sections, isRouteAllowed = () => true) {
    return parsed.recipes.filter(recipe =>
        isRouteAllowed(recipe) && (recipe.tagRepresentative || sections.has(recipe.section))
    );
}

function providerAllowed(provider, folders) {
    if (!provider) return true; 
    if (provider === "Minecraft 原版") return [...folders].some(folder => /^MC(?:-|$)/.test(folder));
    const originalRoots = ["SF5-原版", "SF5-原版科技"];
    const originalSelected = originalRoots.some(root => folders.has(root));
    const legacyOriginalFolder = /^SF-.*\(原版\)$/;
    if (provider === "Slimefun 原版" || provider === "Slimefun4")
        return originalSelected || [...folders].some(folder => legacyOriginalFolder.test(folder));
    if (originalSelected && (provider === "Slimefun5" || legacyOriginalFolder.test(provider) ||
        originalRoots.some(root => provider === root || provider.startsWith(root + "/")))) return true;
    return folders.has(provider);
}

function ingredientKey(pagePath, recipeKey, index) {
    return JSON.stringify([pagePath, recipeKey, index]);
}

function dependencyWouldCycle(targetPath, stack, isCollectionPath = () => false) {
    const previous = stack.lastIndexOf(targetPath);
    if (previous < 0) return false;
    if (!isCollectionPath(targetPath)) return true;
    
    
    return !stack.slice(previous + 1).some(value => !isCollectionPath(value));
}

function isPendingAcquisition(recipe) {
    return Boolean(recipe?.external && /具體來源待人工確認|來源待補充/.test(recipe.sourceText || ""));
}

function preferredRecipe(recipes, stage) {
    const matches = stage ? recipes.filter(recipe => recipe.preferredStages?.includes(stage)) : [];
    return (matches.length === 1 ? matches[0] : null) || recipes.find(recipe => recipe.preferred) || recipes[0];
}

function ambiguousPreferred(recipes,stage) {
    const designated=recipes.filter(r=>stage && r.preferredStages?.includes(stage));
    return designated.length>1;
}

function chooseRecipe(pagePath, recipes, routeChoices, ingredientChoices,
    { isChoiceAllowed = () => true, stage, stageRouteWouldCycle = () => false } = {}) {
    const saved=routeChoices.has(pagePath)?restoreChoice(recipes,routeChoices.get(pagePath)):null;
    if(saved && !saved.route)return null;
    const manual=saved?.route;

    if (!manual && ambiguousPreferred(recipes,stage)) return null;
    const eligible = recipes.filter(r=>!r.identityError);
    const designated = recipes.filter(r=>stage && r.preferredStages?.includes(stage));
    const defaults = recipes.filter(r=>r.preferred);
    if (!manual && (designated.length ? designated : defaults).some(r=>r.identityError)) return null;
    const staged = manual ? null : preferredRecipe(eligible, stage);
    const universal = staged && (defaults[0] || eligible[0]);
    const stageFallback = Boolean(staged && universal !== staged && stageRouteWouldCycle(staged));
    const recipe = manual || (stageFallback ? universal : staged);
    if (!recipe || recipe.identityError) return null;
    let blocked = false;
    const ingredients = recipe.ingredients.map((ingredient, index) => {
        if (!ingredient.choices?.length) return ingredient;
        const key = ingredientKey(pagePath, recipe.key, index);
        const duplicateNames = new Set(ingredient.choices.map(choice => choice.name)).size !== ingredient.choices.length;
        const choices = duplicateNames ? ingredient.choices.map(choice => ({
            ...choice, selectionValue: JSON.stringify([choice.name, choice.type, choice.qty])
        })) : ingredient.choices;
        const preferred = choices.find(choice => (choice.selectionValue ?? choice.name) === ingredientChoices.get(key)) ||
            choices.find(choice => choice.preferred) ||
            choices.find(choice => choice.name === (ingredient.defaultName || ingredient.name)) ||
            choices[0];
        const viable = recipe.tagRepresentative ? choices.filter(choice => isChoiceAllowed(choice)) : choices;
        if (!viable.length) { blocked = true; return ingredient; }
        const selected = viable.includes(preferred) ? preferred : viable[0];
        return {
            ...ingredient, choices, name: selected.name, type: selected.type,
            qty: ingredient.qty * selected.qty, selectionKey: key,
            ...(selected.selectionValue ? { selectionValue: selected.selectionValue } : {}),
            ...(selected.name !== preferred.name ? { cycleFallback: { from: preferred.name, to: selected.name } } : {})
        };
    });
    return blocked ? null : { ...recipe, ingredients,
        ...(stageFallback ? { stageFallback: { from: staged.key, to: recipe.key } } : {}) };
}

function recipeVariantLabels(recipe) {
    return (recipe.notes ?? []).filter(note => /^(?:效果[:：]|成品資訊[（(:：])/.test(note));
}

function recipeLabel(recipe, options = {}) {
    if (recipe.external) return recipe.sourceText;
    if (recipe.tagRepresentative) return "Tag 代表材料";
    const effects = recipe.components?.["minecraft:suspicious_stew_effects"];
    const noteLabels = !recipe.components
        ? recipeVariantLabels(recipe) : [];
    const effectLabel = Array.isArray(effects)
        ? " ｜ " + effects.map(effect => effect.id + " " + effect.duration + " ticks").join(", ")
        : noteLabels.length ? " ｜ " + noteLabels.join("；") : "";
    const materials = recipe.ingredients.map(ingredient =>
        (ingredient.label || ingredient.name.split("/").pop()) + " ×" + ingredient.qty
    ).join(" + ");
    const outcomes = outputLabel(recipe);
    if (options.compact) return (recipe.machineLabel || recipe.machine || "無/手動") + " ｜ " + materials + effectLabel + outcomes;
    return (recipe.provider ? recipe.provider + " ｜ " : "") + (recipe.section || "未分類") + " ｜ " + (recipe.machineLabel || recipe.machine || "無/手動") +
        " ｜ " + materials + " ｜ output " + recipe.output + "/批" + effectLabel + outcomes;
}

function outputLabel(recipe) {
    const chance = recipe.chance && recipe.chance.numerator !== recipe.chance.denominator
        ? " ｜ 機率 " + recipe.chance.numerator + "/" + recipe.chance.denominator : "";
    const byproducts = recipe.byproducts?.length ? " ｜ 附帶產出：" + recipe.byproducts.map(item =>
        (item.label || item.name) + " ×" + item.qty).join("、") : "";
    return chance + byproducts;
}

function recipeRouteGroups(recipes) {
    const groups = new Map();
    for (const recipe of recipes) {
        const materials = recipe.ingredients.map(({ label, displayLabel, ...ingredient }) => JSON.stringify({
            ...ingredient,
            choices: ingredient.choices?.map(({ label, ...choice }) => choice)
        })).sort();
        const outputs = routeOutputSemantics(recipe);
        const key = recipe.external || recipe.tagRepresentative
            ? recipe.key
            : JSON.stringify([recipe.provider, recipe.section, recipe.output, materials, recipe.notes, ...(Object.keys(outputs).length ? [outputs] : [])]);
        if (!groups.has(key)) {
            const inputs = recipe.ingredients.map(ingredient => (ingredient.label || ingredient.name) + " ×" + ingredient.qty);
            groups.set(key, {
                key, provider: recipe.provider,
                label: recipe.external || recipe.tagRepresentative ? recipeLabel(recipe, { compact: true })
                    : (inputs.join(" + ") || recipe.section) + " → ×" + recipe.output + outputLabel(recipe),
                recipes: []
            });
        }
        groups.get(key).recipes.push(recipe);
    }
    const result=[...groups.values()];
    const counts=new Map();
    for(const group of result)counts.set(group.label,(counts.get(group.label)||0)+1);
    for(const group of result)if(counts.get(group.label)>1)
        group.label+=" ｜ "+group.recipes.map(r=>r.sourceRecipeId||"待辨識").sort().join(",");
    return result;
}

function recipeMenuOptions(recipes) {
    const options = recipes.map(recipe => ({ value: recipe.key,
        group: recipe.provider || (recipe.external ? "外部取得" : recipe.tagRepresentative ? "Tag 材料" : "其他"),
        label: recipeLabel(recipe, { compact: true }), title: recipeLabel(recipe), recipe }));
    const counts = new Map();
    for (const option of options) {
        const key = JSON.stringify([option.group, option.label]);
        counts.set(key, (counts.get(key) || 0) + 1);
    }
    for (const option of options) {
        const key = JSON.stringify([option.group, option.label]);
        if (counts.get(key)>1) option.label += " ｜ 產量 " + option.recipe.output + "/批 ｜ " + (option.recipe.sourceRecipeId || "待辨識");
        if (option.recipe.canonicalId) option.title += " ｜ "+[option.recipe.canonicalId,option.recipe.canonicalMachineId,...option.recipe.ingredients.map(i=>i.canonicalId),option.recipe.sourceRecipeId].join(" / ");
        if(option.recipe.identityError) option.label="〔待確認〕"+option.label;
    }
    return options.map(({ recipe, ...option }) => option);
}

function isManualMachine(value) {
    return !value || ["無/手動", "手動/無", "無/從背包合成", "外部取得"].includes(String(value).trim());
}

module.exports = { cleanBioText, cleanMetric, metricChecksum: rows => hash(JSON.stringify(rows)), bioSchemaVersion: '5.5', bioFields, parseBioMetric, formatBioMetric, parseBIO, parseChance, routeOutputSemantics, sourceRouteKey, isTagBIO, isManualMachine, inferExceptSelfGroupId, resolveRecipeExclusions, allowedRecipes, providerAllowed, chooseRecipe, preferredRecipe, isPendingAcquisition, dependencyWouldCycle, ingredientKey, recipeVariantLabels, recipeLabel, recipeRouteGroups, recipeMenuOptions, formatRecipeNote, recipeNoteKey, readLink };

function selectionId(route) {
    const ids = route.sourceRecipeIds || (route.sourceRecipeId ? [route.sourceRecipeId] : []);
    if (!ids.length || !ids.every(id=>typeof id==="string" && /^[A-Za-z0-9_-]+$/.test(id)) ||
        new Set(ids).size !== ids.length) return null;
    return "obsf-route-v1:"+JSON.stringify([route.provider || "", [...ids].sort()]);
}
function restoreChoice(routes, saved) {
    const matches=routes.filter(r=>r.key===saved || (r.legacyKey===saved && r.legacyUnique));
    if(matches.length!==1 || matches[0].identityError || routes.filter(r=>r.key===matches[0].key).length!==1)
        return {status:"AMBIGUOUS_OR_UNKNOWN",previous:saved};
    return {status:matches[0].key===saved?"EXACT":"UNIQUE_LEGACY",previous:saved,key:matches[0].key,route:matches[0]};
}
function canonicalEntry(catalog,id) {
    if(typeof id!=="string" || !/^(?:minecraft:[a-z0-9_./-]+|slimefun:[A-Z0-9_.-]+)$/.test(id) ||
       !catalog || !Object.hasOwn(catalog.items,id)) return null;
    const x=catalog.items[id];
    return x.id===id && x.localization && !x.conflict ? x : null;
}
function identityConflict(page) {
    const type=String(page?.type ?? ""), id=String(page?.id ?? "");
    const group=page?.derived_group, tag=page?.minecraft_tag;
    if(type.startsWith("sf-"))return Boolean(page.minecraft_id || tag || group || (id.includes(":") && !id.startsWith("slimefun:")));
    if(group || tag)return Boolean(group && tag || page.minecraft_id || id.includes(":")) || (group
        ? typeof group!=="string" || !/^obsf:[a-z0-9_./-]+$/.test(group)
        : typeof tag!=="string" || !/^#?(?:minecraft:)?[a-z0-9_./-]+$/.test(tag));
    if(!/^mc-(?:item|drop)$/.test(type))return false;
    const names=[id,page.minecraft_id].filter(Boolean).map(value=>String(value).toLowerCase());
    return names.some(value=>value.includes(":") && !value.startsWith("minecraft:")) ||
        new Set(names.map(value=>value.replace(/^minecraft:/,""))).size>1;
}
function pageIdentity(page) {
    const raw=page?.minecraft_id || page?.id;
    if(typeof raw!=="string" || isTagBIO(page) || identityConflict(page))return null;
    if(raw.includes(":"))return raw;
    if(String(page.type).startsWith("sf-"))return "slimefun:"+raw;
    return null;
}
function withLiveTargets(catalog,targetOf) {
    const taken=new Set(Object.values(catalog.items).map(x=>x.target).filter(Boolean)), items={...catalog.items};
    for(const x of Object.values(catalog.items)){
        if(x.target || !canonicalEntry(catalog,x.id))continue;
        const target=targetOf(x.id)?.replace(/\.md$/i,"");
        if(target && !taken.has(target))items[x.id]={...x,target};
    }
    return {...catalog,items};
}
function liveTargets(pages) {
    const index=new Map();
    for(const page of pages){
        const file=page.file.path;
        if(/^(?:@自動化BIO Preview|開發資料|參考資料)\//.test(file) || /(?:^|\/)preview\//i.test(file) || /\.preview\.md$/i.test(file))continue;
        uniqueIndex(index,pageIdentity(page),file);
    }
    return id=>index.get(id);
}
function canonicalView(route,catalog,owner) {
    const id=route.sourceRecipeId;
    if(!id)return route;
    const src=Object.hasOwn(catalog.routes,id)?catalog.routes[id]:null;
    if(!src) return route.provider==="SF5-原版" ? {...route,identityError:"UNKNOWN_SOURCE"} : route;
    const fail=identityError=>({...route,identityError});
    if(route.sourceRecipeIds?.length>1 || owner!==src.output || route.sourceMachineId!==src.machine ||
       route.output!==src.qty || route.ingredients.length!==src.inputs.length || route.provider!==src.provider)
        return fail("SOURCE_IDENTITY");
    const machine=canonicalEntry(catalog,src.machine),output=canonicalEntry(catalog,owner);
    if(!machine||!output||!machine.machine || ![machine.target,machine.id,machine.machine.original].filter(Boolean).includes(route.machine))
        return fail("MACHINE_LINK_IDENTITY");
    const ingredients=[];
    for(const [i,a] of route.ingredients.entries()){
        const want=src.inputs[i], item=canonicalEntry(catalog,want.id);
        if(!item || a.qty!==want.qty || ![item.target,item.id].filter(Boolean).includes(a.name))
            return fail("INPUT_LINK_IDENTITY");
        ingredients.push({...a,canonicalId:item.id,linkTarget:item.target,displayLabel:item.display,label:item.display});
    }
    return {...route,ingredients,canonicalId:owner,displayLabel:output.display,canonicalMachineId:machine.id,
        machineTarget:machine.target,machineLabel:machine.display+(machine.machine.mapped&&machine.machine.classified?"":"〔待映射 "+machine.id+"〕")};
}
function decisionState(x){
    const blockers=["recipe_review","identity_review","localization_review","display_review"].filter(k=>x[k]!=="APPROVED");
    if(!["PRESENT","MISSING"].includes(x.bio_existence))blockers.push("PATH_CONFLICT_OR_UNKNOWN");
    const ready=!blockers.length;
    const publish=ready && x.bio_existence==="PRESENT" && x.publication_scan==="APPROVED" && x.preferred_confirmed===true;
    return {preferred_decision:ready?"ELIGIBLE":"HOLD",publish_readiness:publish?"SCAN_APPROVED":"BLOCKED",
        blocker_reasons:[...blockers,...(x.bio_existence==="MISSING"?["PUBLISH_ONLY_MISSING_BIO"]:[]),
            ...(!publish?["PUBLICATION_GATE"]:[])].join("|")};
}
function recordDecision(store,catalog,id,rid,review){
    if(!canonicalEntry(catalog,id)||catalog.routes[rid]?.output!==id || review.recipe_id!==rid ||
        review.item!==id || decisionState(review).preferred_decision!=="ELIGIBLE" || store.has(id))
        throw Error("REVIEW_REQUIRED");
    store.set(id,{canonicalId:id,sourceRecipeId:rid});
}
function pageFor(index,id){
    if(typeof id!=="string"||!/^(?:minecraft:[a-z0-9_./-]+|slimefun:[A-Z0-9_.-]+)$/.test(id))return null;
    return index.byCanonical?.get(id)||null;
}
function uniqueIndex(map,key,value){
    if(!key)return;
    if(!map.has(key))map.set(key,value);
    else if(map.get(key)!==value)map.set(key,null);
}
function choiceStore(storage,prefix){
    let cache=new Map();
    function persist(next){
        if(storage.getItem(prefix)!==saved)throw Error('STALE_SELECTION');
        const encoded=JSON.stringify([...next]);
        storage.setItem(prefix,encoded);
        if(storage.getItem(prefix)!==encoded)throw Error('PERSISTENCE_FAILED');
        saved=encoded;cache=next;
    }
    let saved=storage.getItem(prefix);
    const entries=saved==null?[]:JSON.parse(saved);
    if(!Array.isArray(entries)||entries.some(row=>!Array.isArray(row)||row.length!==2))throw Error("AMBIGUOUS_SELECTION");
    for(const [page,key] of entries){
        if(cache.has(page)||typeof page!=="string"||typeof key!=="string")throw Error("AMBIGUOUS_SELECTION");
        cache.set(page,key);
    }
    const previous=new Map();
    for(const [raw,value] of cache){
        if(!raw.startsWith("["))continue;
        const [scope,id]=JSON.parse(raw);
        if(typeof scope!=="string"||["formal","preview"].includes(scope))continue;
        const owner=JSON.stringify(["preview",id]);
        if(!cache.has(owner))previous.set(owner,previous.has(owner)?"AMBIGUOUS_PREVIEW":value);
    }
    const transient=new Map(previous);
    return {get:p=>transient.get(p)??cache.get(p),has:p=>transient.has(p)||cache.has(p),
        set(p,k){if(!k.startsWith("obsf-legacy-v1:")){
            if(!k.startsWith("obsf-route-v1:")){
            if(cache.has(p)) throw Error("RESET_REQUIRED");
            transient.set(p,k);return;
        }
        }
        persist(new Map(cache).set(p,k));transient.delete(p);},
        delete(p){
            const next=new Map(cache);next.delete(p);
            for(const raw of [...cache.keys()]){
                if(!raw.startsWith("["))continue;
                const [scope,id]=JSON.parse(raw);
                if(scope!=="formal"&&scope!=="preview"&&JSON.stringify(["preview",id])===p)next.delete(raw);
            }
            persist(next);transient.delete(p);
        }};
}
Object.assign(module.exports,{selectionId,restoreChoice,canonicalEntry,canonicalView,withLiveTargets,liveTargets,decisionState,recordDecision,identityConflict,pageIdentity,pageFor,uniqueIndex,choiceStore});

const baselineParent='sha256:2f65bd5ac55334b8c01442c149eabc80d4ba1a57276719df973ec8f0610170d5';
const candidateParent='sha256:d559a3bd3dbbe0b50586cb2b7d6976b723baaef5e9ee7cb8faa45ddc4e9d7d71';
function validateCatalog(catalog, actual, expected, parent) {
    if (catalog?.version!==1 || catalog.parent!==(parent ?? baselineParent) ||
        !/^[a-f0-9]{64}$/.test(expected) || actual!==expected) throw Error('CATALOG_DRIFT');
    if (parent===undefined) return catalog;
    const candidate=parent===candidateParent;
    const digest=candidate?'47632b34fcd723cd497357ca5ce82beb144bae14220f4d20885cd95a5909cda0':'1018d0b6d972d2d997d1c681fad9ca0d8760b0994be1aada30dd3e11ea5492ce';
    if ((!candidate && parent!==baselineParent) || expected!==digest ||
        Object.keys(catalog.routes).length!==(candidate?1237:1213) ||
        Object.keys(catalog.items).length!==(candidate?729:704)) throw Error('CATALOG_DRIFT');
    for(const route of Object.values(catalog.routes)){
        if(!canonicalEntry(catalog,route.output) || !canonicalEntry(catalog,route.machine)?.machine ||
            !route.inputs.every(x=>canonicalEntry(catalog,x.id))) throw Error('CATALOG_DRIFT');
    }
    return catalog;
}

async function loadCatalog(adapter,parent=baselineParent) {
    const file='BIO engine/p5-identity'+(parent===candidateParent?'-1237':'');
    const raw=(await adapter.read(file+'.json')).replace(/\r\n/g,'\n');
    const expected=(await adapter.read(file+'.sha256')).trim();
    const hash=await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw));
    const actual=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
    return validateCatalog(JSON.parse(raw),actual,expected,parent);
}

function analysisStore(storage,vault,parent) {
    if(!vault || !parent)throw Error('MISSING_SCOPE');
    const stores=new Map();
    function store(owner){
        const [scope]=JSON.parse(owner);
        if(!['formal','preview'].includes(scope))throw Error('MISSING_SCOPE');
        if(!stores.has(scope)){
            const key=scope==='formal' && parent===baselineParent ? 'obsf:p5:route:v1:'+vault :
                'obsf:p5:route:v2:'+JSON.stringify([vault,parent,scope]);
            const scoped=choiceStore(storage,key);
            if(scope==='preview' && parent===baselineParent && storage.getItem(key)===null){
                const previous=stores.get('formal');
                const initial=new Map();
                const raw=storage.getItem('obsf:p5:route:v1:'+vault);
                for(const [owner] of JSON.parse(raw??'[]')){
                    if(!owner.startsWith('['))continue;
                    const [kind,id]=JSON.parse(owner);
                    const target=JSON.stringify(['preview',id]);
                    if(kind!=='formal' && previous.has(target))initial.set(target,previous.get(target));
                }
                if(initial.size){
                    storage.setItem(key,JSON.stringify([...initial]));
                    if(storage.getItem(key)!==JSON.stringify([...initial]))throw Error('PERSISTENCE_FAILED');
                    stores.set(scope,choiceStore(storage,key));
                    return stores.get(scope);
                }
            }
            stores.set(scope,scoped);
        }
        return stores.get(scope);
    }
    for(const scope of ['formal','preview'])store(JSON.stringify([scope]));
    return {get:p=>store(p).get(p),has:p=>store(p).has(p),
        set:(p,k)=>store(p).set(p,k),delete:p=>store(p).delete(p)};
}

function analysisOwner(page) {
    const preview = page.preview_manifest || page.file.path.startsWith('@自動化BIO Preview/') ||
        /(?:^|\/)preview\//i.test(page.file.path);
    const id = pageIdentity(page);
    return JSON.stringify([preview ? 'preview' : 'formal', id || page.file.path]);
}

function analysisRoutes(routes, catalog) {
    function identity(name) {
        if (!name) return name;
        const key = name.normalize('NFC').replace(/\.md$/i,'').toLowerCase();
        if (catalog.ambiguous.includes(key)) throw Error('AMBIGUOUS_IDENTITY');
        return catalog.lookup[key] || name;
    }
    const mapped=routes.map(route=>{
        if (route.identityError || selectionId(route)) return route;
        if (route.sourceRecipeId || route.sourceRecipeIds?.length) return {...route,identityError:'INVALID_SOURCE'};
        try {
            const material = x=>({...x,name:identity(x.name),label:undefined,displayLabel:undefined,
                choices:x.choices?.map(material)});
            const key='obsf-legacy-v1:'+JSON.stringify([route.provider,route.section,identity(route.machine),
                route.output,route.ingredients.map(material),route.sourceText,route.components,route.notes,
                routeOutputSemantics(route),route.external]);
            return {...route,key};
        } catch {
            return {...route,identityError:'AMBIGUOUS_IDENTITY'};
        }
    });
    return mapped.map(r=>mapped.filter(x=>x.key===r.key).length===1?r:{...r,identityError:'AMBIGUOUS_SOURCE'});
}

function decisionLog(storage,prefix,catalog,prior,presence) {
    const key=(parent,id)=>prefix+JSON.stringify([parent,id]);
    const name=id=>key(catalog.parent,id);
    const valid=(row,id,parent)=>row?.canonicalId===id && row.parent===parent &&
        Number.isSafeInteger(row.revision) && row.revision>0 &&
        (row.recipe===null || typeof row.recipe==='string');
    function inherited(id) {
        if(catalog.parent===baselineParent && !prior)return {revision:0,recipe:null};
        const previous=key(baselineParent,id);
        const raw=storage.getItem(previous);
        const hold={status:'HOLD',revision:null,recipe:null};
        if(catalog.parent!==candidateParent || prior?.parent!==baselineParent)return hold;
        if(raw===null)return {revision:0,recipe:null};
        let row;
        try{row=JSON.parse(raw)}catch{return hold}
        if(!valid(row,id,baselineParent))return hold;
        if(row.recipe===null)return {revision:0,recipe:null};
        const before=prior.routes[row.recipe],after=catalog.routes[row.recipe];
        const blocked={...hold,recipe:row.recipe};
        if(!before || before.output!==id || JSON.stringify(before)!==JSON.stringify(after))return blocked;
        for(const ref of [id,before.machine,...before.inputs.map(x=>x.id)]){
            const old=canonicalEntry(prior,ref),next=canonicalEntry(catalog,ref);
            if(!old || !next || old.target!==next.target || (next.target &&
                Object.values(catalog.items).some(x=>x.id!==ref && x.target===next.target)))return blocked;
        }
        return {status:'MIGRATION_REQUIRED',recipe:row.recipe,revision:row.revision,source:raw};
    }
    function read(id) {
        if(prior && (catalog.parent!==candidateParent || prior.parent!==baselineParent))
            return {status:'HOLD',revision:null,recipe:null};
        const raw=storage.getItem(name(id));
        if(raw===null){
            const pending=inherited(id);
            if(pending.status==='MIGRATION_REQUIRED' && !['MISSING','PRESENT'].includes(presence?.(id)))
                return {...pending,status:'HOLD'};
            return pending;
        }
        const row=JSON.parse(raw);
        if(!valid(row,id,catalog.parent) || (row.recipe!==null && catalog.routes[row.recipe]?.output!==id))
            throw Error('STALE_DECISION');
        if(row.source!==undefined && storage.getItem(key(baselineParent,id))!==row.source)
            return {...row,status:'HOLD'};
        return row;
    }
    function snapshot(id){
        return JSON.stringify([storage.getItem(key(baselineParent,id)),storage.getItem(name(id))]);
    }
    function checkedPresence(id){
        const state=presence?.(id);
        if(!['MISSING','PRESENT'].includes(state))throw Error('BIO_CONFLICT');
        return state;
    }
    function resolveHold(id,rid,token,review){
        if(catalog.parent!==candidateParent || prior?.parent!==baselineParent ||
            read(id).status!=='HOLD' || token!==snapshot(id))throw Error('STALE_DECISION');
        const [source,current]=JSON.parse(token);
        const old=JSON.parse(source),active=JSON.parse(current);
        if((source!==null && !valid(old,id,baselineParent)) ||
            (current!==null && !valid(active,id,candidateParent)))throw Error('STALE_DECISION');
        const route=catalog.routes[rid];
        if(!route || !canonicalEntry(catalog,route.machine)?.machine)throw Error('REVIEW_REQUIRED');
        for(const ref of [id,route.machine,...route.inputs.map(x=>x.id)]){
            const entry=canonicalEntry(catalog,ref);
            if(!entry || (entry.target && Object.values(catalog.items).some(x=>x.id!==ref &&
                x.target===entry.target)))throw Error('REVIEW_REQUIRED');
        }
        recordDecision(new Map(),catalog,id,rid,{...review,bio_existence:checkedPresence(id)});
        const revision=(active?.revision ?? old?.revision ?? 0)+1;
        if(!Number.isSafeInteger(revision) || snapshot(id)!==token)throw Error('STALE_DECISION');
        const row={canonicalId:id,parent:catalog.parent,recipe:rid,revision,source,
            previous:active ? active.recipe : old?.recipe,holdHistory:current};
        storage.setItem(name(id),JSON.stringify(row));
        if(storage.getItem(name(id))!==JSON.stringify(row))throw Error('PERSISTENCE_FAILED');
        return read(id);
    }
    function migrate(id,source) {
        const row=read(id);
        if(row.status!=='MIGRATION_REQUIRED' || row.source!==source)throw Error('STALE_DECISION');
        checkedPresence(id);
        const fresh=read(id);
        if(fresh.status!=='MIGRATION_REQUIRED' || fresh.source!==source)throw Error('STALE_DECISION');
        const value={canonicalId:id,parent:catalog.parent,recipe:row.recipe,revision:row.revision+1,source};
        storage.setItem(name(id),JSON.stringify(value));
        if(storage.getItem(name(id))!==JSON.stringify(value))throw Error('PERSISTENCE_FAILED');
        return read(id);
    }
    function change(id,rid,revision,review) {
        const prev=read(id);
        if (prev.status || prev.revision!==revision)throw Error('STALE_DECISION');
        if (rid===null) {
            if(!prev.recipe)throw Error('NO_DECISION');
        } else {
            const next=new Map();
            recordDecision(next,catalog,id,rid,review);
            if(next.get(id)?.sourceRecipeId!==rid)throw Error('REVIEW_REQUIRED');
        }
        const row={canonicalId:id,parent:catalog.parent,recipe:rid,revision:revision+1,previous:prev.recipe,source:prev.source,holdHistory:prev.holdHistory};
        storage.setItem(name(id),JSON.stringify(row));
        const verified=read(id);
        if(verified.revision!==row.revision || verified.recipe!==rid)throw Error('PERSISTENCE_FAILED');
        return verified;
    }
    return {read,change,migrate,prior,snapshot,resolveHold};
}

Object.assign(module.exports,{ambiguousPreferred,analysisStore,loadCatalog,validateCatalog,analysisOwner,analysisRoutes,decisionLog,metricProblem});
