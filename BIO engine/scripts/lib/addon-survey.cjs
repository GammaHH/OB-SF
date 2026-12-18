const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const bases = ['AContainer', 'AGenerator', 'MultiBlockMachine', 'SlimefunItem'];
const simple = name => name.replace(/<.*$/, '').split(/[./$]/).at(-1);
const count = (map, key) => { map[key] = (map[key] || 0) + 1; };

function parseJavap(text) {
    const classes = [];
    let current = null;
    for (const line of text.split(/\r?\n/)) {
        const header = /^(?:[\w ]*\s)?(?:class|interface|enum)\s+([\w.$]+)(?:<.*?>)?(?:\s+extends\s+([\w.$]+))?/.exec(line);
        if (header && !line.startsWith(' ')) {
            current = { name: header[1], parent: header[2] || null, registrations: 0, itemStacks: 0, customRecipeTypes: 0,
                recipeTypes: {}, machineRecipes: 0, random: false, config: false, namespaces: new Set() };
            classes.push(current);
            continue;
        }
        if (!current) continue;
        const note = /\/\/ (Method|Field|class|InterfaceMethod) (.*)$/.exec(line);
        if (!note) continue;
        const target = note[2];
        for (const [namespace, marker] of [['slimefun5', 'thebusybiscuit/slimefun5/'], ['slimefun4', 'thebusybiscuit/slimefun4/'], ['legacy', 'me/mrCookieSlime/']])
            if (target.includes(marker)) current.namespaces.add(namespace);
        if (/(^|\.)register:\([^)]*SlimefunAddon;\)V/.test(target)) current.registrations++;
        if (/invokespecial/.test(line) && /SlimefunItemStack\."<init>"/.test(target)) current.itemStacks++;
        if (/invokespecial/.test(line) && /\/RecipeType\."<init>"/.test(target)) current.customRecipeTypes++;
        const type = /getstatic/.test(line) && /\/RecipeType\.(\w+):/.exec(target);
        if (type) count(current.recipeTypes, type[1]);
        if (/MachineRecipe\."<init>"|\.registerRecipe:|\.registerMachineRecipe:/.test(target)) current.machineRecipes++;
        if (/java\/util\/Random|ThreadLocalRandom/.test(target)) current.random = true;
        if (/\.getConfig:|\/Config\.get/.test(target)) current.config = true;
    }
    return classes;
}

function summarize(classes) {
    const parents = new Map(classes.map(value => [value.name, value.parent]));
    function baseOf(name) {
        const seen = new Set();
        for (let current = name; current && !seen.has(current); current = parents.get(current)) {
            seen.add(current);
            const parent = parents.get(current);
            if (parent && bases.includes(simple(parent))) return simple(parent);
        }
        return null;
    }
    const totals = { classes: classes.length, registrations: 0, itemStacks: 0, customRecipeTypes: 0, machineRecipeSites: 0,
        randomClasses: 0, configClasses: 0, machineBases: {}, recipeTypes: {}, namespaces: [] };
    const namespaces = new Set();
    for (const value of classes) {
        totals.registrations += value.registrations;
        totals.itemStacks += value.itemStacks;
        totals.customRecipeTypes += value.customRecipeTypes;
        totals.machineRecipeSites += value.machineRecipes;
        totals.randomClasses += Number(value.random);
        totals.configClasses += Number(value.config);
        const base = baseOf(value.name);
        if (base) count(totals.machineBases, base);
        for (const [type, uses] of Object.entries(value.recipeTypes)) totals.recipeTypes[type] = (totals.recipeTypes[type] || 0) + uses;
        for (const namespace of value.namespaces) namespaces.add(namespace);
    }
    totals.namespaces = [...namespaces].sort();
    return totals;
}

function run(command, args, cwd) {
    const result = spawnSync(command, args, { cwd, encoding: 'utf8', windowsHide: true, maxBuffer: 1 << 28 });
    if (result.error || result.status !== 0) throw new Error(result.error?.message || result.stderr || command + ' 失敗');
    return result.stdout;
}

const isClassName = name => /^[\p{L}_$][\p{L}\p{N}_$]*(?:\.[\p{L}\p{N}_$]+)*$/u.test(name);

const surveyStatus = rows => {
    const failed = rows.filter(row => row.error).length;
    if (!rows.length || failed === rows.length) return 'FAILED';
    return failed || rows.some(row => row.skippedEntries) ? 'PARTIAL' : 'COMPLETE';
};

function surveyJar(jar) {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'obsf-addon-'));
    try {
        const entries = run('jar', ['tf', jar]).split(/\r?\n/);
        const names = entries.filter(name => name.endsWith('.class') && !/(^|\/)(module-info|package-info)\.class$/.test(name))
            .map(name => name.slice(0, -'.class'.length).replaceAll('/', '.'));
        const classes = names.filter(isClassName);
        let text = '';
        for (let start = 0; start < classes.length; start += 100)
            text += run('javap', ['-c', '-p', '-classpath', jar, ...classes.slice(start, start + 100)], folder);
        return { jar: path.basename(jar), ...summarize(parseJavap(text)), skippedEntries: names.length - classes.length };
    } finally { fs.rmSync(folder, { recursive: true, force: true }); }
}

function surveyDirectory(directory) {
    return fs.readdirSync(directory).filter(name => name.endsWith('.jar')).sort().map(name => {
        try { return surveyJar(path.resolve(directory, name)); }
        catch (error) { return { jar: name, error: error.message.slice(0, 300) }; }
    });
}

function renderSurvey(rows) {
    const standard = row => Object.values(row.recipeTypes).reduce((sum, value) => sum + value, 0);
    const lines = ['# Slimefun Addon 普查', '', '靜態讀取 JAR 的 bytecode，不執行任何程式。呼叫點數不等於執行時的物品數（迴圈與設定會改變數量）。', '',
        '| JAR | classes | 物品定義 | register 呼叫點 | 內建 RecipeType 引用 | 自訂 RecipeType | AContainer | AGenerator | 多方塊 | MachineRecipe 點 | 用亂數 | 讀設定 | API |',
        '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |',
        ...rows.filter(row => !row.error).sort((a, b) => b.itemStacks - a.itemStacks).map(row => '| ' + [row.jar, row.classes, row.itemStacks,
            row.registrations, standard(row), row.customRecipeTypes, row.machineBases.AContainer || 0, row.machineBases.AGenerator || 0,
            row.machineBases.MultiBlockMachine || 0, row.machineRecipeSites, row.randomClasses, row.configClasses,
            row.namespaces.join('、') || '—'].join(' | ') + ' |')];
    for (const row of rows.filter(value => value.error)) lines.push('', '- 讀取失敗 ' + row.jar + '：' + row.error.replace(/\s+/g, ' '));
    return lines.join('\n') + '\n';
}

module.exports = { parseJavap, summarize, surveyJar, surveyDirectory, surveyStatus, isClassName, renderSurvey };
