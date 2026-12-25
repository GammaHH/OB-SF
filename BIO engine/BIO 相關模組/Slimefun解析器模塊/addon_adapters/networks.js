'use strict';

const { slimefunCore, testServerEvidence } = require('../addon_forward_profiles.js');

const COMMIT = '79d93f9fb4bf9c7c903ecd6fe818affb53d92bcf';
const JAR = 'c8aedbfc6df5b80a613532253bf0c4cc81dfa55bba901183b7a6748291cfd26e';

const profile = {
    providerId: 'networks',
    pluginName: 'Networks',
    repository: 'Slimefun5/Networks',
    ref: 'v1.0.2.9',
    commit: COMMIT,
    sourcePrefix: 'src/main/java',
    strictBodies: true,
    languageRoot: 'src/main/resources/languages',
    locales: ['zh-CN', 'en'],
    core: slimefunCore,
    libraries: [],
    entry: { type: 'Networks', method: 'onEnable' },
    minecraftVersion: '26.1.2',
    minecraftVersionConstant: 'MINECRAFT_1_26',
    materialTable: { version: '26.1.2', file: '參考資料/Minecraft/zh_tw.json' },
    jar: { commit: COMMIT, sha256: JAR, structuralParitySha256: '260f823a6b19e3207012f5813a80f85338ff0a072e2399bf4260dd9dc9abe6cb' },
    registryEvidence: testServerEvidence,
    expectedSha256: '91c065574163fe1ce577f4913c2064f3a546f6f07c7dcdef5aee7872a0daf300',
    candidateSha256: 'dbad4765bf1455a3e71d4b8bfe8cb21ff9e0d9887902a889a2fb4539eaf22afb',
    configFiles: [{ file: 'Networks/config.yml', sha256: 'cd513232722a69003b2dd713854eea115f12179fb8f26b9ab1d0126477ef2d91' }],
    config: { 'auto-update': true },
    calls: {},
    shapeLocks: {
        NetworkQuantumWorkbench: '23744315b5f2fff9'
    },
    methodLocks: {
        'NetworkAutoCrafter.craftPreFlight': '348188359803abea',
        'NetworkAutoCrafter.tryCraft': '7bff8eae9f97fecd',
        'NetworkCraftingGrid.tryCraft': '0067ca462dd571d1',
        'NetworkEncoder.tryEncode': '2fabfe7c1a635aca',
        'NetworkQuantumWorkbench.addRecipe': '7a30376dbdd939cf',
        'NetworkQuantumWorkbench.testRecipe': 'd754ec88b1ab8782',
        'SupportedRecipes.<clinit>': '9679745b92803b79',
        'SupportedRecipes.allowedRecipe': '3682fc16dcaff5a2',
        'SupportedRecipes.testRecipe': '9d0dfbaaff3eb40e'
    },
    sinks: []
};

const WORKBENCH = 'networks:quantum-workbench';
const BY_NETWORK = '配方取自所有啟用中的強化合成台物品（背包除外），其次為原版 3x3 合成';
const ONE_EACH = '比對不看數量且每格只取 1 個；強化合成台配方要求多個時，實際消耗會少於配方標示';

const workbench = ({ events, emit, tools }) => {
    const { Unresolved, values, stack, sum } = tools;
    const recipes = events.filter(event => event.recipeType?.key === WORKBENCH || event.recipeType?.constantName === 'TYPE');
    if (!recipes.length) throw new Unresolved('量子工作台沒有配方');
    const seen = new Set();
    for (const event of recipes) {
        if (event.uncertain.length) throw new Unresolved(event.id + ' 註冊條件未確認');
        const slots = values(event.slots, event.id + ' 配方').map(value => (value === null ? null : stack(value)));
        const key = JSON.stringify(slots.map(slot => slot?.id || null));
        if (seen.has(key)) throw new Unresolved(event.id + ' 與其他配方格位相同，HashMap 順序未定');
        seen.add(key);
        if (slots.some(slot => slot && slot.qty !== 1)) throw new Unresolved(event.id + ' 要求數量大於 1，但工作台每格只扣 1');
        const output = event.output ? stack(event.output) : { id: event.stack.id, qty: event.stack.qty };
        const upgrades = /NTW_QUANTUM_STORAGE_/.test(slots[4]?.id || '');
        emit({ mechanism: 'PLAYER_CRAFT', slots, inputs: sum(slots.filter(Boolean)), outputs: [output], timing: { trigger: 'PLAYER_CLICK' }, matching: 'SLOTWISE_EXACT',
            conditions: ['成品槽必須為空'], limits: upgrades ? ['中央量子儲存的已存內容會移轉到新一級'] : [] });
    }
};

function derive({ events, tools, locked, attempt, delegate }) {
    const shared = ['SupportedRecipes.testRecipe', 'SupportedRecipes.allowedRecipe', 'SupportedRecipes.<clinit>'];
    const all = names => names.map(locked).every(Boolean);
    if (all([...shared, 'NetworkAutoCrafter.craftPreFlight', 'NetworkAutoCrafter.tryCraft'])) {
        for (const event of events.filter(entry => entry.object.type === 'NetworkAutoCrafter')) attempt(event.id, () => delegate({ machine: event.id, coreClass: 'NetworkAutoCrafter',
            settings: { networkPowerPerCraft: tools.integer(tools.field(event.object, 'chargePerCraft'), 'chargePerCraft'), withholding: tools.field(event.object, 'withholding') },
            limits: [BY_NETWORK, ONE_EACH, '需放入已編碼藍圖，且網路電量須大於每次耗電', '輸出格已有成品時，合併後的數量必須小於堆疊上限；剛好等於上限也不會合成'] }));
    }
    if (all([...shared, 'NetworkCraftingGrid.tryCraft'])) delegate({ machine: 'slimefun:NTW_CRAFTING_GRID', coreClass: 'NetworkCraftingGrid', limits: [BY_NETWORK, ONE_EACH, '玩家點擊合成'] });
    if (all([...shared, 'NetworkEncoder.tryEncode'])) delegate({ machine: 'slimefun:NTW_RECIPE_ENCODER', coreClass: 'NetworkEncoder', settings: { networkPowerPerEncode: 20000 },
        limits: ['將配方寫入藍圖，消耗空白藍圖 1 個與每格材料 1 個，不產出配方成品'] });
}

module.exports = { profile, adapter: { families: { NetworkQuantumWorkbench: workbench }, dependencies: { NetworkQuantumWorkbench: ['NetworkQuantumWorkbench.testRecipe', 'NetworkQuantumWorkbench.addRecipe'] }, derive } };