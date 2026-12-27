const { BIO_UPDATE_MERGE_VERSION } = require("../../BIO 相關模組/MC解析器模塊/bio/bio_update");
const { stripManagedBIOtags } = require("../../BIO 相關模組/MC解析器模塊/bio/bio_tags");
const reader = require("../../BIO 相關模組/搜尋介面模塊/bio_reader_v4");
const { normalizeMachineRecipeSections } = require("../../BIO 相關模組/MC解析器模塊/bio/machine_recipe_mapping");
const { normalizeBIOOutput } = require("../../BIO 相關模組/MC解析器模塊/bio/bio_output");

function addsOnlyLines(original, candidate) {
    const before = original.split(/\r?\n/), after = candidate.split(/\r?\n/);
    let index = 0;
    for (const line of after) if (index < before.length && line === before[index]) index++;
    return index === before.length;
}

function preservesBIOContent(original, candidate, rules = [], onDifference) {
    
    
    const providers = new Map();
    for (const route of reader.parseBIO(candidate).recipes) {
        if (!route.machine || !route.provider) continue;
        const values = providers.get(route.machine) ?? new Set();
        values.add(route.provider); providers.set(route.machine, values);
    }
    const resolveProvider = route => {
        const values = providers.get(route.machine);
        return values?.size === 1 ? [...values][0] : "";
    };
    const sourceOutput = normalizeBIOOutput(original), candidateOutput = normalizeBIOOutput(candidate);
    if ([...sourceOutput.diagnostics, ...candidateOutput.diagnostics].some(entry => entry.severity === "ERROR")) return false;
    const before = normalizeMachineRecipeSections(sourceOutput.text, { rules, resolveProvider }).text;
    const after = normalizeMachineRecipeSections(candidateOutput.text, { rules }).text;
    const oldBody = stripManagedBIOtags(before), newBody = stripManagedBIOtags(after);
    const preserved = addsOnlyLines(oldBody, newBody);
    if (!preserved && onDifference) onDifference(oldBody, newBody);
    return preserved;
}

module.exports = { addsOnlyLines, preservesBIOContent, BIO_UPDATE_MERGE_VERSION };
