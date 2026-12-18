const { resolveRecipeHelpers } = require('./sf5_recipe_helpers');
const { resolveStaticRecipeList, resolveMultiBlockRecipeList, expandTagForeach } = require('./sf5_recipe_lists');
const { verifyFurnaceRuntime } = require('./sf5_furnace_runtime');



const grinderSources = new Set(['GrindStone', 'OreCrusher']);
const grinderRegistrationSources = new Map([
    ['GRIND_STONE', { owner: 'GrindStone', machineId: 'slimefun:GRIND_STONE', pairingLine: 258 }],
    ['ORE_CRUSHER', { owner: 'OreCrusher', machineId: 'slimefun:ORE_CRUSHER', pairingLine: 275 }]
]);
const slimefunItemLoad = { file: 'io/github/thebusybiscuit/slimefun5/api/items/SlimefunItem.java', line: 876 };

const dispatchableStatuses = new Set(['OK', 'OK_BRANCH', 'REVIEW']);
const slotLayoutWarning = '配方 layout 語意待人工確認；保留原始 slots';
const isPlainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const isSourceSite = site => isPlainObject(site) && typeof site.file === 'string' && site.file.trim() !== '' &&
    Number.isSafeInteger(site.line) && site.line > 0;
const isNonEmptyText = value => typeof value === 'string' && value.trim() !== '';
const isTextList = value => Array.isArray(value) && value.every(isNonEmptyText);

function hookProofKind(hook) {
    if (!isPlainObject(hook)) return null;
    if (hook.basis === 'RECIPE_NEUTRAL_CONSTRUCTION')
        return isSourceSite(hook.construction) && isNonEmptyText(hook.signature) && isTextList(hook.overrides) &&
            hook.hook === undefined && hook.callback === undefined ? 'neutral-construction' : null;
    if (hook.basis !== undefined || !isSourceSite(hook.hook)) return null;
    if (isSourceSite(hook.callback) && hook.construction === undefined) return 'handler';
    if (isSourceSite(hook.construction) && hook.callback === undefined) return 'machine-construction';
    return null;
}

const isOverrideProof = entry => isPlainObject(entry) && isNonEmptyText(entry.type) && isNonEmptyText(entry.member) &&
    isSourceSite(entry.source) && typeof entry.delegates === 'boolean';
const isSubclassProof = proof => isPlainObject(proof) && proof.basis === 'SUBCLASS_FORWARDING' && isSourceSite(proof.sink) &&
    isTextList(proof.chain) && proof.chain.length > 0 && Array.isArray(proof.overrides) && proof.overrides.every(isOverrideProof) &&
    isTextList(proof.recipeFields) && isTextList(proof.mutators) && isTextList(proof.valueProducers) &&
    Number.isSafeInteger(proof.mutationSites) && proof.mutationSites >= 0 && isTextList(proof.mutatedItems);

function inheritSourceRecipe(recipe) {
    if (!dispatchableStatuses.has(recipe.status))
        return { reason: '來源配方狀態為 ' + recipe.status + '，不是可分派的一般註冊配方' };
    const provenance = recipe.provenance;
    if (!isPlainObject(provenance))
        return { reason: '來源配方缺少來源證明結構，無法確認沒有影響配方語意的行為' };
    const hooks = provenance.handlerHooks ?? [];
    const kinds = Array.isArray(hooks) ? hooks.map(hookProofKind) : [null];
    if (kinds.includes(null))
        return { reason: '來源配方的處理器或建構期行為缺少證明結構，無法確認不影響配方語意' };
    const subclass = provenance.subclassBehavior;
    const neutral = kinds.includes('neutral-construction');
    if (subclass != null ? !isSubclassProof(subclass) || !neutral : neutral)
        return { reason: '來源配方的子類別行為缺少證明結構，無法確認不影響配方語意' };
    const sourceWarnings = Array.isArray(recipe.warnings) ? recipe.warnings : [];
    return { warnings: sourceWarnings.filter(text => text !== slotLayoutWarning),
        proof: { sourceStatus: recipe.status, sourceWarnings, handlerHooks: hooks.length,
            subclassBehavior: subclass?.basis ?? null } };
}

function classifySmelteryInput(stack, registeredIds) {
    if (stack?.kind !== 'item' || typeof stack.id !== 'string') return { name: 'unknown' };
    if (stack.id.startsWith('minecraft:')) return { name: 'non-dust', basis: 'plain-vanilla-stack' };
    if (stack.id.startsWith('slimefun:') && registeredIds.has(stack.id))
        return stack.id.endsWith('_DUST') ? { name: 'dust', basis: 'registered-slimefun-id-suffix' } :
            { name: 'non-dust', basis: 'registered-slimefun-id-suffix' };
    return { name: 'unknown' };
}


const containerRules = new Map([
    ['CarbonPress', ['CARBON_PRESS', [[28, 34]]]],
    ['ElectrifiedCrucible', ['ELECTRIFIED_CRUCIBLE', [[26, 30], [40, 41]]]],
    ['FoodComposter', ['FOOD_COMPOSTER', [[25, 35]]]],
    ['FoodFabricator', ['FOOD_FABRICATOR', [[24, 34]]]],
    ['Freezer', ['FREEZER', [[51, 56]]]],
    ['HeatedPressureChamber', ['HEATED_PRESSURE_CHAMBER', [[89, 96]]]],
    ['Refinery', ['REFINERY', null]],
    ['ElectricIngotPulverizer', ['ELECTRIC_INGOT_PULVERIZER', [[59, 59]]]]
]);

const modernContainerRanges = new Map([['ElectrifiedCrucible', [[44, 46]]], ['ElectricIngotPulverizer', [[62, 62]]]]);
const basePackage = 'io/github/thebusybiscuit/slimefun5/implementation/';
const setupFile = basePackage + 'setup/SlimefunItemSetup.java';
const postSetupFile = basePackage + 'setup/PostSetup.java';
const furnaceFile = basePackage + 'items/electric/machines/ElectricFurnace.java';
const freezerFile = basePackage + 'items/electric/machines/Freezer.java';
const dustWasherFile = basePackage + 'items/electric/machines/ElectricDustWasher.java';
const dustWasherReceipt = Object.freeze({
    id: 'A4-G02-20261218-freezer-false',
    sourceCommit: '3d284a62778991708f69274e4830c464e4aa8589',
    minecraftVersion: '26.1.2',
    session: '09c3e491-2931-4dc2-8e94-88ad097b61aa',
    manifestSHA256: '511fd9c5bd9df2bdd8983f709ae11081509df866ef9ea058432e8bf7377d35cd',
    registrySHA256: 'f6300aed9b21a53644505b860c9f4a4c5bfdd5bc42842f96671397989159bfe6',
    instrumentationSHA256: '4954e599b1a42e2520334a2d9c7b2e80eb4dd9b2bc57de3b5cdf12a49ff4de8a'
});
const dustWasherTiers = new Map([
    ['slimefun:ELECTRIC_DUST_WASHER', { capacity: 128, consumption: 3, speed: 1, selection: 4175, completion: 4194 }],
    ['slimefun:ELECTRIC_DUST_WASHER_2', { capacity: 128, consumption: 5, speed: 2, selection: 2005, completion: 2026 }],
    ['slimefun:ELECTRIC_DUST_WASHER_3', { capacity: 512, consumption: 15, speed: 10, selection: 2010, completion: 2015 }]
]);
const allowedFluent = new Set(['setCapacity', 'setEnergyConsumption', 'setProcessingSpeed']);
const containerFile = 'me/mrCookieSlime/Slimefun/Objects/SlimefunItem/abstractItems/AContainer.java';
const shortType = type => String(type || '').replace(/<.*>/, '').split('.').at(-1);
const configuredContainer = machine => machine.configured?.setterOwner?.file === containerFile &&
    ['setCapacity', 'setEnergyConsumption', 'setProcessingSpeed'].every(name =>
        machine.configured.settings.some(setting => setting.name === name));

function readMachines(registrations, identify, configured) {
    const result = new Map();
    for (const registration of registrations) {
        if (registration.source?.file !== setupFile || registration.contexts?.length || registration.arguments?.length !== 1) continue;
        let receiver = registration.expression;
        const origin = registration.receiverOrigin;
        if (receiver?.kind === 'ref' && origin?.name === receiver.name && origin.source?.file === setupFile &&
            origin.source.line < registration.source.line) receiver = origin.initializer;
        while (receiver?.kind === 'call' && allowedFluent.has(receiver.name) && receiver.args?.length === 1)
            receiver = receiver.receiver;
        let owner, stack;
        if (receiver?.kind === 'new' && !receiver.anonymous) {
            owner = receiver.type;
            stack = receiver.args[1];
        } else if (receiver?.kind === 'ref' && receiver.name === 'oreCrusher' && registration.source.line === 309) {
            
            owner = 'OreCrusher';
            stack = { kind: 'ref', name: 'SlimefunItems.ORE_CRUSHER' };
        }
        if (!owner || !stack) continue;
        let id;
        try { id = identify(stack, registration.source); } catch { continue; }
        if (!id) continue;
        if (!result.has(owner)) result.set(owner, new Map());
        result.get(owner).set(id, { id, source: registration.source,
            construction: receiver.kind === 'new' ? receiver.args : undefined,
            configured: configured?.(registration.expression, registration.owner) });
    }
    return result;
}

function isDirectDefaultRegistration(programs, call, typeOf) {
    const program = programs.find(value => value.owner === call.owner && value.source.file === call.source.file);
    const entry = program?.methods.filter(method => method.name === 'registerDefaultRecipes' &&
        method.returnType === 'void' && !method.static && !method.parameters.length);
    if (entry?.length !== 1 || !entry[0].body.some(row => row.kind === 'expression' &&
        row.source.line === call.source.line && row.expression?.kind === 'call' &&
        row.expression.name === 'registerRecipe' && !row.expression.receiver &&
        row.expression.args?.length === 3)) return false;
    const [time, input, output] = call.expression.args.map(node => typeOf?.(node, call.owner));
    const scalarStacks = ['ItemStack', 'SlimefunItemStack'];
    return time === 'int' && scalarStacks.includes(input) && scalarStacks.includes(output);
}

function matchFreezerRuntime(item, { input, output, seconds, vanillaRatios }) {
    if (!isRuntimeFreezer(item) ||
        item.settings?.['use-vanilla-ratios'] !== vanillaRatios || !Number.isSafeInteger(item.speed) || item.speed < 1) return null;
    const same = (stack, expected) => stack?.plain && !stack.slimefunId &&
        stack.material === expected.id && stack.amount === expected.qty;
    const rows = (item.processingRecipes ?? []).flatMap((recipe, index) =>
        recipe.inputs.length === 1 && same(recipe.inputs[0], input) ? [{ recipe, index }] : []);
    if (rows.length !== 1) return null;
    const [{ recipe, index }] = rows;
    if (recipe.outputs.length !== 1 || !same(recipe.outputs[0], output) ||
        recipe.ticks !== Math.floor((seconds * 2) / item.speed)) return null;
    return { index, ticks: recipe.ticks };
}

function isRuntimeFreezer(item) {
    return item?.id === 'FREEZER' && item.addon === 'Slimefun' && item.enabled === true &&
        item.className === freezerFile.slice(0, -5).replaceAll('/', '.');
}

function resolveSF5MachineRecipes(ast, registered, { evaluate, identify, add, atLeast117 = false,
    configured, typeOf, substitute, versionBranch, resolveTag, registeredIds = new Set(),
    machineSemantics = new Set(), furnaceRuntime, registryRuntime, minecraftVersion, sourceCommit }) {
    const machines = readMachines(ast.registrations, identify, configured);
    const calls = ast.machineRecipeCalls || [], covered = new Set(), failures = new Map(), multiOutput = [];
    const helperDiagnostics = [], listPending = new Map(), inactiveSettings = new Map(), multiBlockDust = [];
    const coverage = { helperCallsResolved: 0, helperCallsSkippedByVersion: 0, helperRecipesAdded: 0,
        dustDispatchSources: 0, dustDispatchRecipesAdded: 0,
        staticListRecipesAdded: 0, staticListPendingSections: 0, tagLoopRecipesAdded: 0, refineryRecipesAdded: 0,
        multiBlockListRecipesAdded: 0, multiBlockListPendingSections: 0,
        grinderRegistrationRecipesAdded: 0, smelteryNonDustRecipesAdded: 0 };
    const distribute = (method, identifier) => calls.find(call => call.owner === 'PostSetup' &&
        call.source?.file === postSetupFile && call.method === method &&
        call.expression?.name === 'registerMachineRecipe' && call.expression.args[0]?.value === identifier);
    const grinder = distribute('loadOreGrinderRecipes', 'ELECTRIC_ORE_GRINDER');
    const smeltery = distribute('addSmelteryRecipe', 'ELECTRIC_SMELTERY');
    function emit({ owner, sourceType, inputs, output, source, recipeKind = 'machine-default', extra = [], warnings = [],
        targets, evidence, deduplicate = false, mergeDuplicateWarnings = false, onAdd }) {
        if (!inputs?.length || inputs.some(item => item?.kind !== 'item') || output?.kind !== 'item') return false;
        const instances = targets || machines.get(owner);
        if (!instances?.size) return false;
        for (const machine of instances.values()) if (add({ sourceType, machineId: machine.id, inputs,
            output, source, recipeKind, additionalSources: [machine.source, ...extra], warnings, evidence, deduplicate, mergeDuplicateWarnings }))
            onAdd?.();
        return true;
    }
    const pendingDispatch = (method, call, message) => helperDiagnostics.push({ owner: 'PostSetup', method,
        source: call.source, expression: call.expression, message });
    const classes = new Map();
    const programs = ast.machinePrograms || [];
    for (const field of ast.classes) classes.set(field.name, classes.has(field.name) ? null : field);
    const identifier = cls => {
        const program = programs.find(value => value.owner === cls.name && value.source.file === cls.source.file);
        const methods = (program?.methods || []).filter(method => method.name === 'getMachineIdentifier' &&
            !method.static && method.returnType === 'String' && !method.parameters.length);
        if (!methods.length) return undefined;
        const statement = methods[0].body[0];
        const value = statement?.value?.value;
        return methods.length === 1 && methods[0].body.length === 1 && statement?.kind === 'return' &&
            statement.value?.kind === 'literal' && typeof value === 'string' && /^[A-Z][A-Z0-9_]+$/.test(value) ? value : null;
    };
    function lineage(owner) {
        const result = [];
        let cls = classes.get(owner);
        while (cls && !result.includes(cls)) {
            result.push(cls);
            if (cls.name === 'AContainer' && cls.source?.file === containerFile) return result;
            if (cls.recipeOverrides?.includes('registerRecipe')) break;
            cls = classes.get(shortType(cls.extends));
        }
        return [];
    }
    const qualifiedMachines = new Map();
    for (const [owner, instances] of machines) {
        const chain = lineage(owner);
        if (!chain.length) continue;
        const selected = new Map([...instances].filter(([, machine]) => configuredContainer(machine)));
        if (selected.size) qualifiedMachines.set(owner, { chain, instances: selected });
    }
    if (furnaceRuntime) {
        const callsBySource = calls.filter(call => call.owner === 'ElectricFurnace' &&
            call.method === 'registerDefaultRecipes' && call.source?.file === furnaceFile &&
            call.source.line === 43 && call.expression?.name === 'registerRecipe' &&
            call.expression.receiver == null && call.expression.args?.length === 3 &&
            call.expression.args[0]?.kind === 'literal' && call.expression.args[0].value === 4);
        const instances = qualifiedMachines.get('ElectricFurnace')?.instances;
        if (callsBySource.length !== 1 || !instances) throw new Error('無法確認固定來源的電爐註冊位置');
        const call = callsBySource[0];
        const targets = new Map([...instances].map(([id, machine]) => [id,
            machine.configured.settings.find(setting => setting.name === 'setProcessingSpeed').argument.value]));
        const rows = verifyFurnaceRuntime(furnaceRuntime, { minecraftVersion, sourceCommit, targets });
        coverage.furnaceRuntimeRecipesAdded = 0;
        for (const row of rows) {
            const machine = instances.get(row.machineId);
            if (add({ sourceType: 'ELECTRIC_FURNACE', machineId: row.machineId,
                inputs: [{ kind: 'item', id: row.input, qty: 1 }], output: { kind: 'item', id: row.output, qty: row.qty },
                recipeKind: 'machine-default', source: call.source, additionalSources: [machine.source],
                warnings: ['適用於所附執行期快照；未推算實際處理秒數。'],
                evidence: { seconds: 4, effectiveProcessingTicks: row.ticks, speed: row.speed,
                    recipeKeys: row.recipeKeys, runtimeRegistrationCount: row.recipeKeys.length } }))
                coverage.furnaceRuntimeRecipesAdded++;
        }
        covered.add(call);
    }
    for (const program of programs) {
        const cls = classes.get(program.owner);
        const instances = machines.get(program.owner);
        if (!instances?.size || cls?.source?.file !== program.source.file ||
            program.source.file !== basePackage + 'items/multiblocks/' + program.owner + '.java') continue;
        const list = resolveMultiBlockRecipeList(program, cls, { classes, programs, evaluate, versionBranch,
            resolveTag, substitute, constructions: [...instances.values()].map(machine => machine.construction) });
        if (!list) continue;
        const rows = new Map(calls.filter(call => call.owner === program.owner && call.method === 'registerDefaultRecipes' &&
            call.source?.file === program.source.file && call.expression?.name === 'add' &&
            call.expression.args?.length === 1).map(call => [call.source.line, call]));
        const targets = [...instances.values()].filter(machine => !machineSemantics.has(machine.id.split(':').at(-1)));
        if (!targets.length) {
            for (const [, call] of rows) failures.set(call, '設備清單僅供展示，須以設備實際執行規則核對機率與副產物');
            continue;
        }
        for (const route of list.routes) {
            for (const machine of targets) {
                if (add({ sourceType: machine.id.split(':').at(-1), machineId: machine.id, inputs: route.inputs,
                    output: route.output, source: route.source, recipeKind: 'machine-default',
                    additionalSources: [machine.source, route.outputSource, list.pairingSource, list.initializer],
                    warnings: list.warnings, deduplicate: false,
                    evidence: { entry: list.entry, initializer: list.initializer, pairingSource: list.pairingSource,
                        invariantSource: list.invariantSource, enabled: list.enabled, list: list.list, paired: list.paired,
                        outputSource: route.outputSource, guards: route.guards, machine: machine.source }
                })) coverage.multiBlockListRecipesAdded++;
            }
            for (const machine of targets) if (machine.id === 'slimefun:SMELTERY')
                multiBlockDust.push({ sourceType: machine.id.split(':').at(-1), machineId: machine.id,
                    slots: route.inputs, output: route.output, source: route.source,
                    origin: { originList: list.entry, originPairing: list.pairingSource } });
            for (const line of [route.source.line, route.outputSource.line])
                if (rows.has(line)) covered.add(rows.get(line));
            if (grinder && grinderSources.has(program.owner))
                emit({ owner: 'ElectricOreGrinder', sourceType: 'ELECTRIC_ORE_GRINDER', inputs: route.inputs,
                    output: route.output, source: route.source, recipeKind: 'machine-inherited', extra: [grinder.source], warnings: list.warnings });
        }
        if (!list.pending.length) continue;
        coverage.multiBlockListPendingSections += list.pending.length;
        const messages = list.pending.map(row => row.message);
        for (const [line, call] of rows) {
            if (covered.has(call)) continue;
            failures.set(call, list.pending.find(row => row.source?.line === line)?.message ||
                '已分離設備清單配方；尚有未確認來源：' + messages.join('；'));
            listPending.set(call, list.pending);
        }
    }
    for (const call of calls) {
        const rule = containerRules.get(call.owner);
        if (!rule || call.source?.file !== basePackage + 'items/electric/machines/' + call.owner + '.java' ||
            call.method !== 'registerDefaultRecipes' || call.expression?.name !== 'registerRecipe' || call.expression.receiver ||
            call.expression.args?.length !== 3) continue;
        if (rule[1] === null) {
            if (programs.length ? !isDirectDefaultRegistration(programs, call, typeOf) : call.source.line !== 22) continue;
        } else if (![...rule[1], ...(atLeast117 ? modernContainerRanges.get(call.owner) || [] : [])].some(([first, last]) =>
            call.source.line >= first && call.source.line <= last)) continue;
        try {
            const [time, inputExpr, outputExpr] = call.expression.args;
            const seconds = evaluate(time, call.owner);
            if (!Number.isSafeInteger(seconds) || seconds <= 0) continue;
            const input = evaluate(inputExpr, call.owner);
            const output = evaluate(outputExpr, call.owner);
            if (Array.isArray(input) !== Array.isArray(output)) {
                failures.set(call, '投入及產物不符合已驗證的設備 overload');
                continue;
            }
            const inputs = Array.isArray(input) ? input : [input];
            const outputs = Array.isArray(output) ? output : [output];
            if (outputs.length !== 1) {
                failures.set(call, '設備配方含多產物，V1 BIO 流程需確認完整產物組合');
                const instances = machines.get(call.owner);
                if (instances?.size && inputs.length && outputs.length > 1 &&
                    [...inputs, ...outputs].every(stack => stack?.kind === 'item' && Number.isSafeInteger(stack.qty) && stack.qty > 0)) {
                    const counts = stacks => stacks.map(({ id, qty }) => ({ id, qty }));
                    multiOutput.push({ source: call.source, sourceType: rule[0],
                        machines: [...instances.values()].map(({ id, source }) => ({ id, source })),
                        inputs: counts(inputs), outputs: counts(outputs), seconds });
                }
            }
            else if (call.owner === 'Refinery') {
                const targets = [...(machines.get(call.owner)?.values() || [])].filter(configuredContainer);
                if (targets.length && inputs.every(stack => stack?.kind === 'item') && outputs[0]?.kind === 'item') {
                    for (const machine of targets) if (add({ sourceType: rule[0], machineId: machine.id, inputs,
                        output: outputs[0], source: call.source, recipeKind: 'machine-default', additionalSources: [machine.source],
                        warnings: ['僅適用於已啟用的原始碼設備實例。'], deduplicate: true,
                        evidence: { registerSource: call.source, seconds, machine: machine.source } })) coverage.refineryRecipesAdded++;
                    covered.add(call);
                } else failures.set(call, '煉油機的設備實例或投入／產物未確認');
            } else if (emit({ owner: call.owner, sourceType: rule[0], inputs,
                output: outputs[0], source: call.source })) covered.add(call);
            else failures.set(call, '找不到已確認的設備實例或材料堆疊');
        } catch (error) { failures.set(call, error.message); }
    }
    for (const [itemId, recipe] of registered) {
        const inputs = recipe.slots.filter(Boolean);
        const output = { kind: 'item', id: itemId, qty: recipe.output };
        const sourceRule = grinder && grinderRegistrationSources.get(recipe.sourceType);
        if (sourceRule) {
            const sourceMachine = machines.get(sourceRule.owner)?.get(sourceRule.machineId);
            const first = recipe.slots[0];
            const label = recipe.sourceType + ' 註冊配方 ' + itemId;
            if (!sourceMachine || recipe.machineId !== sourceRule.machineId)
                pendingDispatch('loadOreGrinderRecipes', grinder, label + '：來源設備身分未確認，未轉發至電動礦物粉碎機');
            else if (first?.kind !== 'item' || !Number.isSafeInteger(first.qty) || first.qty <= 0 ||
                recipe.slots.slice(1).some(Boolean) || !Number.isSafeInteger(recipe.output) || recipe.output <= 0)
                pendingDispatch('loadOreGrinderRecipes', grinder,
                    label + '：材料、數量或產量未確認（PostSetup 只取第一格），未轉發至電動礦物粉碎機');
            else {
                const inherited = inheritSourceRecipe(recipe);
                if (inherited.reason) pendingDispatch('loadOreGrinderRecipes', grinder,
                    label + '：' + inherited.reason + '，未轉發至電動礦物粉碎機');
                else emit({ owner: 'ElectricOreGrinder', sourceType: 'ELECTRIC_ORE_GRINDER', inputs: [first], output,
                    source: recipe.source, recipeKind: 'machine-inherited', deduplicate: true, mergeDuplicateWarnings: true,
                    extra: [grinder.source, { file: postSetupFile, line: sourceRule.pairingLine }, sourceMachine.source],
                    warnings: ['適用於來源設備及配方物品皆啟用時的核心 PostSetup 轉發；實際比對順序取決於載入順序及輸入數量遞減排序' +
                        '（options.legacy-ore-grinder），未推算。', ...inherited.warnings],
                    evidence: { dispatch: grinder.source, registration: recipe.source, registrationRecipeId: recipe.recipeId,
                        sourceMachine: sourceRule.machineId, sourceMachineSource: sourceMachine.source,
                        pairing: { file: postSetupFile, line: sourceRule.pairingLine }, loadSource: slimefunItemLoad,
                        ordering: 'unconfirmed', inheritedFromRegistration: inherited.proof },
                    onAdd: () => coverage.grinderRegistrationRecipesAdded++ });
            }
        }
        if (smeltery && recipe.sourceType === 'SMELTERY' && inputs.length > 1)
            emit({ owner: 'ElectricSmeltery', sourceType: 'ELECTRIC_SMELTERY', inputs, output, source: recipe.source,
                recipeKind: 'machine-inherited', extra: [smeltery.source] });
        else if (smeltery && recipe.sourceType === 'SMELTERY' && inputs.length === 1) {
            const label = 'SMELTERY 註冊配方 ' + itemId;
            const kind = recipe.slots[0] ? classifySmelteryInput(recipe.slots[0], registeredIds) : null;
            if (!kind) pendingDispatch('addSmelteryRecipe', smeltery, label + '：第一格為空，未確認 PostSetup 會處理此配方');
            else if (kind.name === 'unknown') pendingDispatch('addSmelteryRecipe', smeltery,
                label + '：單一材料 ' + inputs[0].id + ' 未確認是否為已註冊粉末，無法分類，未轉發至電動冶煉爐');
            else if (kind.name === 'non-dust') {
                const inherited = inheritSourceRecipe(recipe);
                if (inherited.reason) pendingDispatch('addSmelteryRecipe', smeltery,
                    label + '：' + inherited.reason + '，未轉發至電動冶煉爐');
                else emit({ owner: 'ElectricSmeltery', sourceType: 'ELECTRIC_SMELTERY', inputs,
                    output, source: recipe.source, recipeKind: 'machine-inherited', extra: [smeltery.source,
                        { file: postSetupFile, line: 334 }], deduplicate: true, mergeDuplicateWarnings: true,
                    warnings: ['單一非粉末材料：依 PostSetup 條件（單一材料且非 _DUST）轉發；適用於來源冶煉爐啟用時的核心分派，' +
                        '電動冶煉爐比對順序由輸入數量遞減排序決定，未推算。', ...inherited.warnings],
                    evidence: { dispatch: smeltery.source, condition: { file: postSetupFile, line: 334 }, inputClass: 'non-dust',
                        classBasis: kind.basis, registration: recipe.source, registrationRecipeId: recipe.recipeId,
                        ordering: { file: postSetupFile, line: 316 }, inheritedFromRegistration: inherited.proof },
                    onAdd: () => coverage.smelteryNonDustRecipesAdded++ });
            }
        }
        if (recipe.sourceType === 'ENHANCED_CRAFTING_TABLE' && recipe.slots.length === 9 &&
            inputs.every(item => item.qty === 1))
            emit({ owner: 'EnhancedAutoCrafter', sourceType: 'ENHANCED_CRAFTING_TABLE', inputs, output, source: recipe.source,
                recipeKind: 'machine-inherited',
                extra: [{ file: basePackage + 'items/autocrafters/EnhancedAutoCrafter.java', line: 29 }],
                warnings: ['設定自動合成機時，需先持有此物品作為樣本。'] });
    }
    function markSettingBranches(program, cls, block) {
        for (const statement of block) {
            if (statement.kind !== 'if') continue;
            const condition = statement.condition;
            if (condition?.kind !== 'call' || condition.name !== 'getValue' ||
                condition.args?.length !== 0 || condition.receiver?.kind !== 'ref') continue;
            const fieldName = condition.receiver.name.replace(/^this\./, '');
            const setting = cls.fields?.find(field => field.name === fieldName &&
                field.type === 'ItemSetting<Boolean>' && field.value?.kind === 'new' &&
                shortType(field.value.type) === 'ItemSetting' && field.value.args?.length === 3 &&
                field.value.args[0]?.name === 'this' && typeof field.value.args[1]?.value === 'string' &&
                typeof field.value.args[2]?.value === 'boolean');
            if (!setting) continue;
            const [, key, defaultValue] = setting.value.args;
            for (const [selected, rows] of [[true, statement.whenTrue], [false, statement.whenFalse]]) {
                for (const row of rows || []) {
                    if (row.kind !== 'expression' || row.expression?.name !== 'registerRecipe' ||
                        row.expression.receiver || row.expression.args?.length !== 3) continue;
                    const call = calls.find(value => value.owner === program.owner &&
                        value.method === 'registerDefaultRecipes' && value.source.file === row.source.file &&
                        value.source.line === row.source.line && value.expression?.name === 'registerRecipe');
                    if (!call || covered.has(call)) continue;
                    failures.set(call, '需要設備執行期設定 ' + key.value + '=' + selected +
                        '（原始碼預設 ' + defaultValue.value + '）；缺少可確認的伺服器設定值');
                }
            }
        }
    }
    for (const program of programs) {
        const cls = classes.get(program.owner);
        if (cls?.source?.file !== program.source.file || !program.source.file.startsWith(basePackage + 'items/')) continue;
        const machineId = identifier(cls);
        if (!machineId) continue;
        const result = resolveRecipeHelpers(program, { evaluate: node => evaluate(node, program.owner),
            typeOf: node => typeOf(node, program.owner), substitute, versionBranch });
        const list = !result && resolveStaticRecipeList(program, cls, { evaluate, versionBranch, resolveTag, substitute });
        const defaultMethod = !result && !list ? program.methods.find(method => method.name === 'registerDefaultRecipes' &&
            method.returnType === 'void' && !method.static && !method.parameters.length) : null;
        const tagLoops = [];
        if (defaultMethod) {
            if (qualifiedMachines.has(program.owner)) markSettingBranches(program, cls, defaultMethod.body);
            const collectLoops = (block, guards = []) => {
                for (const statement of block || []) {
                    if (statement.kind === 'foreach') tagLoops.push({ statement, guards });
                    else if (statement.kind === 'if') {
                        const selected = versionBranch?.(statement.condition);
                        if (selected != null) collectLoops(selected ? statement.whenTrue : statement.whenFalse,
                            [...guards, { source: statement.source, condition: statement.condition, selected }]);
                    }
                }
            };
            collectLoops(defaultMethod.body);
        }
        if (!result && !list && !tagLoops.length) continue;
        const targets = new Map();
        for (const { chain, instances } of qualifiedMachines.values()) {
            const index = chain.indexOf(cls);
            if (index < 0) continue;
            const preceding = chain.slice(0, index);
            if (preceding.some(child => {
                const declaration = programs.find(value => value.owner === child.name && value.source.file === child.source.file);
                return declaration?.methods.some(method => method.name === 'registerDefaultRecipes') ||
                    (identifier(child) !== undefined && identifier(child) !== machineId);
            })) continue;
            for (const [id, instance] of instances) targets.set(id, instance);
        }
        if (list) {
            const call = calls.find(value => value.owner === program.owner && value.method === 'registerDefaultRecipes' &&
                value.source.file === list.registerSource.file && value.source.line === list.registerSource.line &&
                value.expression?.name === 'registerRecipe');
            if (!call) continue;
            if (!targets.size) list.pending.push({ source: call.source, message: '找不到適用的已核對設備實例' });
            for (const route of list.routes) for (const machine of targets.values()) {
                if (add({ sourceType: machineId, machineId: machine.id, inputs: route.inputs, output: route.output,
                    source: route.source, recipeKind: 'machine-default',
                    additionalSources: [machine.source, list.registerSource, route.outputSource, list.initializer],
                    warnings: ['僅適用於已啟用的原始碼設備實例。'], deduplicate: true,
                    evidence: { entry: list.entry, registerSource: list.registerSource, initializer: list.initializer,
                        outputSource: route.outputSource, guards: route.guards, seconds: route.seconds, machine: machine.source }
                })) coverage.staticListRecipesAdded++;
            }
            if (list.pending.length) {
                listPending.set(call, list.pending);
                coverage.staticListPendingSections += list.pending.length;
                failures.set(call, '已分離靜態清單配方；尚有未確認來源：' + list.pending.map(row => row.message).join('；'));
            } else if (list.routes.length) covered.add(call);
            continue;
        }
        if (tagLoops.length) {
            for (const { statement, guards } of tagLoops) {
                const expanded = expandTagForeach(statement, { resolveTag, substitute, owner: program.owner });
                const isDirectRegister = row => row.kind === 'expression' && row.expression?.kind === 'call' &&
                    row.expression.name === 'registerRecipe' && !row.expression.receiver && row.expression.args?.length === 3;
                if (!expanded || !statement.body.length || !statement.body.every(isDirectRegister)) continue;
                statement.body.forEach((row, index) => {
                    const call = calls.find(value => value.owner === program.owner && value.method === 'registerDefaultRecipes' &&
                        value.source.file === row.source.file && value.source.line === row.source.line &&
                        value.expression?.name === 'registerRecipe');
                    if (!call) return;
                    if (!expanded.resolved) {
                        failures.set(call, '執行期 Tag 成員待確認：' + expanded.tag);
                        return;
                    }
                    if (!targets.size) {
                        failures.set(call, '找不到適用的已核對設備實例');
                        return;
                    }
                    try {
                        for (const { body: expandedBody } of expanded.expansions) {
                            const [time, inputExpr, outputExpr] = expandedBody[index].expression.args;
                            const seconds = evaluate(time, program.owner);
                            if (!Number.isSafeInteger(seconds) || seconds <= 0) throw new Error('設備加工時間未確認');
                            const input = evaluate(inputExpr, program.owner);
                            const output = evaluate(outputExpr, program.owner);
                            if (Array.isArray(input) !== Array.isArray(output)) throw new Error('投入及產物不符合已驗證的設備 overload');
                            const inputs = Array.isArray(input) ? input : [input];
                            const outputs = Array.isArray(output) ? output : [output];
                            if (outputs.length !== 1) throw new Error('設備配方含多產物，V1 BIO 流程需確認完整產物組合');
                            for (const machine of targets.values()) {
                                if (add({ sourceType: machineId, machineId: machine.id, inputs, output: outputs[0],
                                    source: row.source, recipeKind: 'machine-default', additionalSources: [machine.source],
                                    warnings: ['僅適用於已啟用的原始碼設備實例。'], deduplicate: true,
                                    evidence: { entry: defaultMethod.source, registerSource: row.source,
                                        tag: expanded.resolved.evidence, guards, seconds, machine: machine.source }
                                })) coverage.tagLoopRecipesAdded++;
                            }
                        }
                        covered.add(call);
                    } catch (error) { failures.set(call, error.message); }
                });
            }
            continue;
        }
        const successfulSites = new Set();
        const usedLeaves = new Set();
        for (const route of result.routes) {
            if (!targets.size) {
                result.failures.push({ source: route.source, message: '找不到適用的已核對設備實例' });
                continue;
            }
            const { source, registerSource, trail, entry, seconds, guards } = route;
            for (const machine of targets.values()) {
                const added = add({ sourceType: machineId, machineId: machine.id, inputs: route.inputs, output: route.output,
                    source, recipeKind: 'machine-default', additionalSources: [machine.source, registerSource,
                        ...trail.map(hop => hop.declaration)],
                    warnings: ['僅適用於已啟用的原始碼設備實例。'], deduplicate: true,
                    evidence: { entry, registerSource, trail, guards, seconds, machine: machine.source } });
                if (added) coverage.helperRecipesAdded++;
            }
            successfulSites.add(source);
            usedLeaves.add(registerSource.line);
        }
        coverage.helperCallsResolved += successfulSites.size;
        coverage.helperCallsSkippedByVersion += result.skipped;
        helperDiagnostics.push(...result.failures.map(failure => ({ ...failure, owner: program.owner })));
        if (!result.failures.length && targets.size) {
            for (const call of calls) if (call.owner === program.owner && call.source.file === program.source.file &&
                call.expression?.name === 'registerRecipe' && usedLeaves.has(call.source.line)) covered.add(call);
        }
    }
    const factory = distribute('addSmelteryRecipe', 'ELECTRIC_INGOT_FACTORY');
    const pulverizer = distribute('addSmelteryRecipe', 'ELECTRIC_INGOT_PULVERIZER');
    const makeshiftSource = { file: postSetupFile, line: 335 };
    const dispatcher = calls.find(call => call.owner === 'PostSetup' && call.method === 'registerMachineRecipe' &&
        call.source.file === postSetupFile && call.source.line === 352 && call.expression?.name === 'registerRecipe');
    const dispatchArguments = (call, line, reverse) => {
        if (call?.source.line !== line || call.expression.args.length !== 4) return false;
        const [, seconds, input, output] = call.expression.args;
        const dust = (reverse ? output : input)?.values;
        const ingot = (reverse ? input : output)?.values;
        return seconds?.kind === 'literal' && seconds.literalType === 'INT_LITERAL' && Number.isSafeInteger(seconds.value) &&
            seconds.value > 0 && dust?.length === 1 && dust[0]?.kind === 'call' && dust[0].name === 'get' &&
            dust[0].receiver?.name === 'ingredients' && dust[0].args.length === 1 && dust[0].args[0]?.value === 0 &&
            ingot?.length === 1 && ingot[0]?.kind === 'unsupported' && ingot[0].raw === 'output[0]';
    };
    if (machines.get('Smeltery')?.has('slimefun:SMELTERY') && dispatcher &&
        dispatchArguments(factory, 337, false) && dispatchArguments(pulverizer, 338, true)) {
        const matchingContainers = id => new Map([...qualifiedMachines.values()]
            .filter(({ chain }) => chain.map(identifier).find(value => value !== undefined) === id)
            .flatMap(({ instances }) => [...instances]));
        const routes = [
            ['MAKESHIFT_SMELTERY', machines.get('MakeshiftSmeltery'), makeshiftSource, false, null],
            ['ELECTRIC_INGOT_FACTORY', matchingContainers('ELECTRIC_INGOT_FACTORY'),
                factory.source, false, factory.expression.args[1].value],
            ['ELECTRIC_INGOT_PULVERIZER', matchingContainers('ELECTRIC_INGOT_PULVERIZER'),
                pulverizer.source, true, pulverizer.expression.args[1].value]
        ];
        const smelteryRoutes = [
            ...registered.map(([itemId, recipe]) => ({ sourceType: recipe.sourceType, machineId: recipe.machineId,
                slots: recipe.slots, output: { kind: 'item', id: itemId, qty: recipe.output }, source: recipe.source,
                origin: { originRecipeId: recipe.recipeId } })),
            ...multiBlockDust
        ];
        for (const route of smelteryRoutes) {
            const inputs = route.slots.filter(Boolean);
            const dust = inputs[0];
            if (route.sourceType !== 'SMELTERY' || route.machineId !== 'slimefun:SMELTERY' || inputs.length !== 1 ||
                route.slots[0] == null || !/^slimefun:[A-Z0-9_]+_DUST$/.test(dust.id) || !registeredIds.has(dust.id)) continue;
            coverage.dustDispatchSources++;
            const output = route.output;
            for (const [sourceType, targets, dispatch, reverse, seconds] of routes) for (const machine of targets?.values() || []) {
                const added = add({ sourceType, machineId: machine.id, inputs: reverse ? [output] : [dust],
                    output: reverse ? dust : output, source: route.source, recipeKind: 'machine-inherited',
                    additionalSources: [machine.source, dispatch, { file: postSetupFile, line: 296 },
                        { file: postSetupFile, line: 344 }, ...(seconds ? [dispatcher.source] : [])], deduplicate: true,
                    warnings: ['適用於來源冶煉爐及目的設備啟用時的核心分派。'],
                    evidence: { dispatch, ...route.origin, sourceEnabled: 'slimefun:SMELTERY',
                        targetMachine: machine.source, direction: reverse ? 'reverse' : 'forward', seconds } });
                if (added) coverage.dustDispatchRecipesAdded++;
            }
        }
        if (coverage.dustDispatchSources) {
            const reason = '已分派可證明的核心單一粉末配方，其餘執行期來源仍待確認';
            failures.set(factory, reason);
            failures.set(pulverizer, reason);
        }
    }
    const freezer = qualifiedMachines.get('Freezer')?.instances.get('slimefun:FREEZER');
    if (registryRuntime && freezer) {
        const itemIndex = registryRuntime.items.findIndex(item => item.id === 'FREEZER');
        const item = registryRuntime.items[itemIndex];
        if (isRuntimeFreezer(item)) {
            const branches = new Map([[44, true], [45, true], [47, false], [48, false]]);
            coverage.freezerRuntimeRecipesAdded = 0;
            for (const call of calls) {
                if (call.owner !== 'Freezer' || call.source?.file !== freezerFile ||
                    call.method !== 'registerDefaultRecipes' || call.expression?.name !== 'registerRecipe' ||
                    call.expression.receiver || call.expression.args?.length !== 3 || !branches.has(call.source.line)) continue;
                const vanillaRatios = branches.get(call.source.line);
                if (typeof item.settings?.['use-vanilla-ratios'] === 'boolean' &&
                    item.settings['use-vanilla-ratios'] !== vanillaRatios) {
                    failures.set(call, '本次快照的 use-vanilla-ratios 未選用此分支');
                    inactiveSettings.set(call, { machineId: freezer.id, setting: 'use-vanilla-ratios',
                        required: vanillaRatios, observed: item.settings['use-vanilla-ratios'],
                        pointer: '/items/' + itemIndex + '/settings/use-vanilla-ratios' });
                    continue;
                }
                let seconds, inputs, outputs;
                try {
                    [seconds, inputs, outputs] = call.expression.args.map(arg => evaluate(arg, call.owner));
                } catch (error) {
                    failures.set(call, error.message);
                    continue;
                }
                if (!Number.isSafeInteger(seconds) || seconds <= 0 ||
                    !Array.isArray(inputs) || inputs.length !== 1 || inputs[0]?.kind !== 'item' ||
                    !Array.isArray(outputs) || outputs.length !== 1 || outputs[0]?.kind !== 'item') continue;
                const match = matchFreezerRuntime(item, { input: inputs[0], output: outputs[0], seconds, vanillaRatios });
                if (!match) continue;
                if (add({ sourceType: 'FREEZER', machineId: freezer.id, inputs, output: outputs[0],
                    source: call.source, recipeKind: 'machine-default', additionalSources: [freezer.source],
                    warnings: ['適用於本次伺服器快照的設備設定。'], rejectInputConflict: true,
                    evidence: { seconds, effectiveProcessingTicks: match.ticks,
                        registryPointer: '/items/' + itemIndex + '/processingRecipes/' + match.index } })) {
                    covered.add(call);
                    coverage.freezerRuntimeRecipesAdded++;
                }
            }
        }
    }
    const dustWasher = qualifiedMachines.get('ElectricDustWasher');
    const diagnostic = (line, message) => helperDiagnostics.push({ owner: 'ElectricDustWasher',
        method: 'findNextRecipe', source: { file: dustWasherFile, line }, message });
    if (dustWasher && (minecraftVersion !== dustWasherReceipt.minecraftVersion ||
        sourceCommit !== dustWasherReceipt.sourceCommit)) {
        diagnostic(48, `A4-G02 證據限於 SF5 ${dustWasherReceipt.sourceCommit}／Minecraft ${dustWasherReceipt.minecraftVersion}；` +
            `本次來源 ${sourceCommit ?? '未指定'}／版本 ${minecraftVersion ?? '未指定'}，配方待重新核對。`);
    } else if (dustWasher?.chain[0].source.file === dustWasherFile &&
        identifier(dustWasher.chain[0]) === 'ELECTRIC_DUST_WASHER') {
        const method = dustWasher.chain[0].methods?.find(entry => entry.name === 'findNextRecipe' &&
            entry.returnType === 'MachineRecipe' && entry.source?.line === 48 && entry.params?.length === 1 &&
            entry.params[0].type === 'BlockMenu');
        const effect = (line, name, receiver) => method?.effects?.some(entry => entry.kind === 'call' &&
            entry.line === line && entry.name === name && entry.receiver?.name === receiver);
        const verifiedShape = effect(64, 'isItemSimilar', 'SlimefunUtils') &&
            effect(65, 'item', 'SlimefunItems.PULVERIZED_ORE') && effect(65, 'item', 'SlimefunItems.PURE_ORE_CLUSTER') &&
            effect(70, 'fits', 'menu') && effect(71, 'consumeItem', 'menu');
        const input = { kind: 'item', id: 'slimefun:PULVERIZED_ORE', qty: 1 };
        const output = { kind: 'item', id: 'slimefun:PURE_ORE_CLUSTER', qty: 1 };
        const source = { file: dustWasherFile, line: 65 };
        diagnostic(67, 'SAND×1 → SALT×1：三階均缺少完成加工與入庫的實機對照。');
        for (const [id, machine] of dustWasher.instances) {
            const tier = dustWasherTiers.get(id);
            const settings = machine.configured.settings;
            if (!verifiedShape || !tier || ![id, input.id, output.id].every(value => registeredIds.has(value)) ||
                settings.length !== 3 || ![['setCapacity', tier.capacity], ['setEnergyConsumption', tier.consumption],
                    ['setProcessingSpeed', tier.speed]].every(([name, value]) => settings.some(setting =>
                    setting.name === name && setting.argument?.kind === 'literal' && setting.argument.value === value))) {
                diagnostic(65, `${id} 的加工來源、物品登錄或設備設定與既有證據不符。`);
                continue;
            }
            const added = add({ sourceType: 'ELECTRIC_DUST_WASHER', machineId: id, inputs: [input], output,
                source, recipeKind: 'machine-default', additionalSources: [machine.source, { file: dustWasherFile, line: 70 }],
                rejectInputConflict: true,
                warnings: [
                    '依輸入槽順序選方，耗料前檢查輸出容量。完成輪仍需供電，輸出槽容量不足時會丟失未入庫產物。',
                    `設備的靜態註冊檢查仍待確認：REGISTRATION_UNRESOLVED（FLUENT_RECEIVER，${machine.source.file}:${machine.source.line}）。`
                ],
                evidence: { effectiveProcessingTicks: 2 * Math.floor(4 / tier.speed), speed: tier.speed,
                    energyCapacity: tier.capacity, energyConsumption: tier.consumption,
                    operationWitness: { legacyMode: false, selection: tier.selection, completion: tier.completion,
                        verification: 'OFFLINE_RECEIPT_NOT_CHECKED_BY_PARSER',
                        receiptId: dustWasherReceipt.id, session: dustWasherReceipt.session,
                        manifestSHA256: dustWasherReceipt.manifestSHA256, registrySHA256: dustWasherReceipt.registrySHA256,
                        instrumentationSHA256: dustWasherReceipt.instrumentationSHA256 } } });
            if (!added) diagnostic(65, `${id} 已有相同投入，保留現有路線並待比對。`);
        }
    }
    return { covered, failures, multiOutput, helperDiagnostics, coverage, listPending, inactiveSettings };
}

module.exports = { resolveSF5MachineRecipes, matchFreezerRuntime };
