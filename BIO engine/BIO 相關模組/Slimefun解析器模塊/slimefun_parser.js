const { createHash } = require('node:crypto');
const { resolveSF5MachineRecipes } = require('./sf5_machine_recipes');
const { absorbDuplicateWarnings } = require('./sf5_recipe_helpers');
const { createSubclassBehaviorProver } = require('./sf5_subclass_behavior');
const PINNED_COMMIT = '5374034c8713248909e60e6855c6f745fd7ca676';
const sourceProfiles = Object.freeze({
    slimefun4: Object.freeze({ repository: 'Slimefun/Slimefun4', commit: PINNED_COMMIT,
        sourcePrefix: 'src/main/java', branch: 'experimental' }),
    slimefun5: Object.freeze({ repository: 'Slimefun5/Slimefun5', commit: '3d284a62778991708f69274e4830c464e4aa8589',
        sourcePrefix: 'core/src/main/java', ref: 'v5.3.3' })
});
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const shortType = value => String(value).split('.').at(-1).replace(/<.*>/, '');
const cleanName = value => String(value).replace(/&[0-9a-fk-or]/gi, '').trim();
const primitives = new Set(['boolean', 'byte', 'short', 'char', 'int', 'long', 'float', 'double']);
const apiTypes = ['ItemStack', 'SlimefunItemStack', 'RecipeType', 'String', 'Material', 'HeadTexture', 'Color', 'ItemGroup'];
const primitiveWidening = { byte: ['short', 'int', 'long', 'float', 'double'], short: ['int', 'long', 'float', 'double'],
    char: ['int', 'long', 'float', 'double'], int: ['long', 'float', 'double'], long: ['float', 'double'], float: ['double'] };


const slotSemantics = {
    ENHANCED_CRAFTING_TABLE: { kind: 'POSITIONAL_3X3', className: 'EnhancedCraftingTable', line: 76 },
    SMELTERY: { kind: 'INVENTORY_SEARCH', className: 'AbstractSmeltery', line: 74 },
    ANCIENT_ALTAR: { kind: 'ALTAR_CALLBACK', className: 'RecipeType', line: 51 },
};
const requiresMachineRecipe = new Set(['GOLD_PAN', 'ORE_WASHER', 'REFINERY', 'HEATED_PRESSURE_CHAMBER',
    'FOOD_FABRICATOR', 'FOOD_COMPOSTER', 'FREEZER', 'GEO_MINER', 'NUCLEAR_REACTOR', 'MULTIBLOCK', 'INTERACT']);
const supportedUseHandlers = new Set(['ItemUseHandler', 'ItemConsumptionHandler', 'BlockUseHandler',
    'ToolUseHandler', 'BlockPlaceHandler']);
const sf5DeferredEventHandlers = new Set(['EntityInteractHandler', 'EntityKillHandler', 'WeaponUseHandler']);
const VANILLA_TAG_SPECS = Object.freeze({
    LOGS: ['blocks', 'logs'], PLANKS: ['blocks', 'planks'], LEAVES: ['blocks', 'leaves'],
    SAPLINGS: ['blocks', 'saplings'], SMALL_FLOWERS: ['blocks', 'small_flowers'],
    CORALS: ['blocks', 'corals'], CORAL_BLOCKS: ['blocks', 'coral_blocks'],
    WOODEN_SLABS: ['blocks', 'wooden_slabs'], WOODEN_BUTTONS: ['blocks', 'wooden_buttons'],
    WOODEN_FENCES: ['blocks', 'wooden_fences'], WOODEN_TRAPDOORS: ['blocks', 'wooden_trapdoors'],
    WOODEN_PRESSURE_PLATES: ['blocks', 'wooden_pressure_plates'], WOODEN_DOORS: ['blocks', 'wooden_doors'],
    STANDING_SIGNS: ['blocks', 'standing_signs'], SIGNS: ['blocks', 'signs'], FIRE: ['blocks', 'fire'],
    ITEMS_BOATS: ['items', 'boats'], ITEMS_FISHES: ['items', 'fishes']
});
function normalizeSlimefunAST(ast, source, { localizedNames, modernMaterialIds, modernMaterialNames, minecraftVersion, tagDefinitions, furnaceRuntime, registryRuntime } = {}) {
    if (ast?.schema !== 'OB-SF Java AST V1') throw new Error('不支援的 Java AST schema');
    const provider = Object.keys(sourceProfiles).find(id => source?.repository === sourceProfiles[id].repository &&
        source.commit === sourceProfiles[id].commit);
    if (!provider) throw new Error('Slimefun 來源未鎖定支援的 commit');
    const version = minecraftVersion == null ? null : /^(1|26)\.(0|[1-9][0-9]?)(?:\.(0|[1-9][0-9]?))?$/.exec(minecraftVersion);
    if (minecraftVersion != null && (!version || provider !== 'slimefun5'))
        throw new Error('--minecraft-version 請指定 SF5 目標的正式 Minecraft 版本（例如 1.21.11）');
    const atLeast113 = Boolean(version && (Number(version[1]) === 26 || Number(version[2]) >= 13));
    const atLeast117 = Boolean(version && (Number(version[1]) === 26 ||
        (Number(version[2]) >= 17 && Number(version[2]) <= 26)));
    const resolvedTags = new Map();
    function resolveTag(tagName) {
        if (resolvedTags.has(tagName)) return resolvedTags.get(tagName);
        if (provider !== 'slimefun5' || !atLeast113 || !modernMaterialIds || !tagDefinitions) return null;
        let def = null;
        if (tagName.startsWith('Tag.')) {
            const spec = VANILLA_TAG_SPECS[tagName.slice('Tag.'.length)];
            if (!spec) return null;
            const [registry, key] = spec;
            def = registry === 'blocks' ? tagDefinitions.vanillaBlocks?.[key] : tagDefinitions.vanillaItems?.[key];
        } else if (tagName.startsWith('SlimefunTag.')) {
            def = tagDefinitions.slimefunTags?.[tagName.slice('SlimefunTag.'.length)];
        }
        if (!Array.isArray(def?.values) || !def.values.length) return null;
        const members = [], seen = new Set();
        for (const entry of def.values) {
            if (typeof entry !== 'string' || !/^minecraft:[a-z0-9_]+$/.test(entry) || !modernMaterialIds.has(entry)) return null;
            if (!seen.has(entry)) { seen.add(entry); members.push(entry); }
        }
        const resolved = {
            tag: tagName, members,
            evidence: {
                tag: tagName, minecraftVersion, count: members.length,
                ...(def.file ? { file: def.file } : {}),
                ...(def.commit ? { commit: def.commit } : {}),
                ...(def.sha256 ? { sha256: def.sha256 } : {})
            }
        };
        resolvedTags.set(tagName, resolved);
        return resolved;
    }
    const sizedCopyOwners = new Set(['CarbonPress', 'HeatedPressureChamber']);
    for (const program of ast.machinePrograms || []) {
        if (program.source?.file?.startsWith('io/github/thebusybiscuit/slimefun5/implementation/items/') &&
            program.imports?.includes('io.github.bakedlibs.dough.items.CustomItemStack')) sizedCopyOwners.add(program.owner);
    }
    function sizedStackCopy(node, owner) {
        return provider === 'slimefun5' && sizedCopyOwners.has(owner) && node?.kind === 'call' && node.name === 'create' &&
            node.receiver?.kind === 'ref' && node.receiver.name === 'CustomItemStack' && node.args.length === 2;
    }
    function versionBranch(node) {
        const call = node?.receiver;
        const guard = node?.args?.[0];
        if (!version || node?.kind !== 'call' || node.name !== 'isAtLeast' || node.args.length !== 1 ||
            call?.kind !== 'call' || call.name !== 'getMinecraftVersion' || call.args.length ||
            call.receiver?.kind !== 'ref' || call.receiver.name !== 'Slimefun' || guard?.kind !== 'ref') return null;
        const target = /^MinecraftVersion\.MINECRAFT_1_(\d+)$/.exec(guard.name);
        const release = version[1] === '26' ? 26 : Number(version[2]);
        const minimum = Number(target?.[1]);
        return release >= 8 && release <= 26 && minimum >= 9 && minimum <= 26 ? release >= minimum : null;
    }
    if (version && Number(version[1]) === 1 && Number(version[2]) < 13 && modernMaterialIds)
        throw new Error('1.13 之前的 Minecraft 不適用現代原版材料資料');
    const namespace = 'io.github.thebusybiscuit.' + provider;
    const implementationItems = namespace + '.implementation.items';
    const corePackages = new Map([
        ['SlimefunItems', namespace + '.implementation'],
        ['SlimefunItem', namespace + '.api.items'],
        ['RecipeType', namespace + '.api.recipes']
    ]);
    const classes = new Map(), diagnostics = [...(ast.diagnostics || [])], definitions = new Map(), resolving = new Set();
    const classGroups = new Map();
    for (const cls of ast.classes) {
        if (!classGroups.has(cls.name)) classGroups.set(cls.name, []);
        classGroups.get(cls.name).push(cls);
    }
    for (const [name, candidates] of classGroups) {
        const core = corePackages.get(name);
        const matches = core ? candidates.filter(cls => cls.package === core) : [];
        const eligible = matches.length || (provider === 'slimefun5' && core) ? matches : candidates;
        classes.set(name, eligible.length === 1 ? eligible[0] : null);
    }
    for (const required of corePackages.keys()) if (!classes.get(required))
        diagnostics.push({ status:'ERROR', code:'SOURCE_CORE_MISSING', message:'缺少或有歧義的核心類別：'+required,
            candidates: (classGroups.get(required) || []).map(cls => ({ package: cls.package, source: cls.source })) });
    if (!ast.registrations.length) diagnostics.push({ status:'ERROR', code:'NO_REGISTRATIONS', message:'來源中沒有找到任何 register 呼叫，請確認來源目錄' });
    const itemFields = new Map((classes.get('SlimefunItems')?.fields || []).filter(field=>shortType(field.type)==='SlimefunItemStack').map(field => [field.name, field]));
    function fail(message) { throw new Error(message); }
    function integer(value) {
        if (!Number.isSafeInteger(value) || value <= 0) fail('數量不是可確認的正整數');
        return value;
    }
    function isRgbColor(node) {
        return node?.kind === 'call' && node.name === 'fromRGB' && node.receiver?.kind === 'ref' &&
            node.receiver.name === 'Color' && node.args.length === 3 && node.args.every(channel =>
                channel.kind === 'literal' && channel.literalType === 'INT_LITERAL' &&
                Number.isInteger(channel.value) && channel.value >= 0 && channel.value <= 255);
    }
    function isColoredStackSkin(node, owner) {
        return provider === 'slimefun5' && owner === 'SlimefunItems' && node?.kind === 'call' &&
            node.name === 'create' && node.receiver?.kind === 'ref' && node.receiver.name === 'ColoredFireworkStar' &&
            node.args.length === 1 && ((node.args[0]?.kind === 'ref' && /^Color\.[A-Z_]+$/.test(node.args[0].name)) ||
                isRgbColor(node.args[0]));
    }
    function evaluate(node, env = {}, owner = '', trail = []) {
        if (node == null) return null;
        if (trail.length > 30) fail('常數／表達式解析超過深度限制');
        const next = [...trail, node];
        if (node.kind === 'literal') return node.value;
        if (node.kind === 'cast') {
            const value = evaluate(node.value, env, owner, next);
            if (value === null || (shortType(node.type) === 'ItemStack' && value?.kind === 'item')) return value;
            fail('轉型的實際值未確認：' + node.type);
        }
        if (node.kind === 'ref') {
            owner = node.owner ?? owner;
            if (Object.hasOwn(env, node.name)) return evaluate(env[node.name], {}, owner, next);
            const parts = node.name.split('.'), member = parts.at(-1), cls = parts.length > 1 ? parts.at(-2) : owner;
            if (cls === 'Material') return { kind: 'item', id: 'minecraft:' + member.toLowerCase(), qty: 1 };
            if (cls === 'SlimefunItems' || (!parts.slice(0,-1).length && itemFields.has(member) && owner === 'SlimefunItems')) return definition(member);
            if (cls === 'RecipeType') return { kind: 'recipe-type', constant: member };
            const field = classes.get(cls)?.fields?.find(field => field.name === member && /static/.test(field.modifiers) && /final/.test(field.modifiers));
            if (field) return evaluate(field.value, {}, cls, next);
            fail('未解析參照：' + node.name);
        }
        if (node.kind === 'binary') {
            const left = evaluate(node.left, env, owner, next), right = evaluate(node.right, env, owner, next);
            if (provider === 'slimefun5' && (left === null || right === null)) {
                if (node.operator === 'EQUAL_TO') return left === right;
                if (node.operator === 'NOT_EQUAL_TO') return left !== right;
            }
            if (node.operator === 'PLUS' && (typeof left === 'string' || typeof right === 'string')) return String(left) + String(right);
            if (typeof left !== 'number' || typeof right !== 'number') fail('非靜態數值運算');
            if (node.operator === 'PLUS') return left + right;
            if (node.operator === 'MULTIPLY') return left * right;
            if (node.operator === 'MINUS') return left - right;
            fail('不支援的運算：' + node.operator);
        }
        if (provider === 'slimefun5' && node.kind === 'conditional') {
            const condition = evaluate(node.condition, env, owner, next);
            if (typeof condition !== 'boolean') fail('條件式缺少可靜態證明的分支');
            return evaluate(condition ? node.whenTrue : node.whenFalse, env, owner, next);
        }
        if (node.kind === 'array') {
            if (!node.values) fail('動態陣列或未提供 slots');
            return node.values.map(value => evaluate(value, env, owner, next));
        }
        if (node.kind === 'new') {
            if (node.anonymous) fail('匿名類別的行為未確認');
            const type = shortType(node.type), args = node.args;
            if (type === 'ItemStack' || type === 'SlimefunItemStack') {
                if (type === 'SlimefunItemStack' && expressionType(args[0], owner) === 'String') {
                    const id = canonicalId(evaluate(args[0], env, owner, next));
                    const base = args[1];
                    const baseType = expressionType(base, owner);
                    let qty = 1;
                    if (baseType === 'ItemStack') {
                        const value = evaluate(base, env, owner, next);
                        if (value?.kind !== 'item') fail('SlimefunItemStack 的底層 ItemStack 未確認');
                        qty = value.qty;
                    } else if (!['Material', 'HeadTexture', 'String'].includes(baseType) &&
                        !(baseType === 'Color' && expressionType(args[2], owner) === 'PotionEffect')) {
                        fail('SlimefunItemStack overload／預設數量未確認');
                    }
                    return { kind: 'item', id, qty: integer(qty) };
                }
                if (type === 'SlimefunItemStack' && (args.length !== 2 || expressionType(args[0], owner) !== 'SlimefunItemStack'))
                    fail('SlimefunItemStack overload／預設數量未確認');
                if (type === 'ItemStack' && args.length === 2 && expressionType(args[0], owner) !== 'Material')
                    fail('ItemStack 數量 overload 未確認');
                const item = evaluate(args[0], env, owner, next);
                if (item?.kind !== 'item') fail('ItemStack 來源不是可確認的物品');
                if (type === 'ItemStack' && !item.id.startsWith('minecraft:')) fail('ItemStack overload 無法確認');
                const qty = args.length === 1 ? item.qty : args.length === 2 ? integer(evaluate(args[1], env, owner, next)) : fail('不支援的 ItemStack overload');
                return { ...item, qty };
            }
            fail('不支援的材料建構子：' + type);
        }
        if (node.kind === 'call') {
            if (node.name === 'item' && node.args.length === 0 && expressionType(node.receiver, owner) === 'SlimefunItemStack')
                return evaluate(node.receiver, env, owner, next);
            if (provider === 'slimefun5' && atLeast117 && modernMaterialIds && node.name === 'parseMaterial' &&
                node.args.length === 0 && node.receiver?.kind === 'ref') {
                const match = /^(?:com\.cryptomorin\.xseries\.)?XMaterial\.([A-Z0-9_]+)$/.exec(node.receiver.name);
                if (match) {
                    const id = 'minecraft:' + match[1].toLowerCase();
                    if (modernMaterialIds.has(id)) return { kind: 'item', id, qty: 1 };
                    fail('現代 Minecraft 資料未證實此 XMaterial：' + node.receiver.name);
                }
            }
            
            
            if (isColoredStackSkin(node, owner) && modernMaterialIds?.has('minecraft:firework_star'))
                return { kind: 'item', id: 'minecraft:firework_star', qty: 1 };
            if (provider === 'slimefun5' && modernMaterialIds && node.name === 'stack' &&
                node.receiver?.kind === 'ref' && node.receiver.name === 'MaterialCompat' &&
                (node.args.length === 1 || node.args.length === 2)) {
                const material = node.args[0];
                if (material?.kind === 'ref' && /^XMaterial\.[A-Z0-9_]+$/.test(material.name)) {
                    const id = 'minecraft:' + material.name.slice('XMaterial.'.length).toLowerCase();
                    if (!modernMaterialIds.has(id)) fail('現代 Minecraft 資料未證實此 XMaterial：' + material.name);
                    const qty = node.args.length === 2 ? integer(evaluate(node.args[1], env, owner, next)) : 1;
                    return { kind: 'item', id, qty };
                }
            }
            if (sizedStackCopy(node, owner)) {
                const stack = evaluate(node.args[0], env, owner, next);
                if (stack?.kind === 'item') return { ...stack, qty: integer(evaluate(node.args[1], env, owner, next)) };
            }
            if (node.name === 'getDisplayName' && node.args.length === 0) {
                const value = evaluate(node.receiver, env, owner, next);
                if (value?.name) return value.name;
            }
            fail('動態或不支援的方法：' + node.name);
        }
        fail('不支援的 Java 語法：' + (node.syntax || node.kind));
    }
    function definition(constant) {
        if (definitions.has(constant)) return definitions.get(constant);
        if (resolving.has(constant)) fail('物品定義循環：' + constant);
        const field = itemFields.get(constant);
        if (!field) fail('缺少 Slimefun 物品定義：' + constant);
        resolving.add(constant);
        try {
            const value = evaluate(field.value, {}, 'SlimefunItems');
            if (value?.kind !== 'item') fail('物品定義不是 ItemStack');
            const skin = field.value?.args?.[1];
            const rgbSkin = isColoredStackSkin(skin, 'SlimefunItems') && isRgbColor(skin.args[0]);
            const result = { ...value, name: stackName(field.value, 'SlimefunItems'), constant, source: field.source,
                ...(rgbSkin ? { stackFactorySource: {
                    file: 'io/github/thebusybiscuit/slimefun5/utils/itemstack/ColoredFireworkStar.java', line: 26
                } } : {}) };
            definitions.set(constant, result);
            return result;
        } finally { resolving.delete(constant); }
    }
    function canonicalId(value) {
        if (typeof value !== 'string' || !/^[A-Z0-9_.-]+$/.test(value)) fail('Slimefun 實際 ID 無法確認');
        return 'slimefun:' + value;
    }
    function stackName(node, owner) {
        if (node?.kind !== 'new' || shortType(node.type) !== 'SlimefunItemStack') return null;
        const args = node.args;
        if (expressionType(args[0], owner) !== 'String') return null;
        const nameIndex = expressionType(args[1], owner) === 'Color' || expressionType(args[2], owner) === 'Color' ? 3 : 2;
        try {
            const label = evaluate(args[nameIndex], {}, owner);
            return typeof label === 'string' ? cleanName(label) || null : null;
        } catch { return null; }
    }
    function stackIdentity(node, owner, source, trail = []) {
        if (trail.length >= 16) fail('物品身分參照超過深度限制');
        if (node?.kind === 'ref') {
            const parts = node.name.split('.');
            const name = parts.pop();
            const fieldOwner = parts.at(-1) ?? node.owner ?? owner;
            const field = classes.get(fieldOwner)?.fields?.find(value => value.name === name &&
                /\bstatic\b/.test(value.modifiers) && /\bfinal\b/.test(value.modifiers));
            if (field && !trail.includes(field)) {
                const value = stackIdentity(field.value, fieldOwner, field.source, [...trail, field]);
                return { ...value, constant: fieldOwner === 'SlimefunItems' ? name : value.constant };
            }
        }
        if (node?.kind === 'new' && !node.anonymous && shortType(node.type) === 'SlimefunItemStack') {
            const firstType = expressionType(node.args[0], owner);
            if (firstType === 'String' && node.args.length >= 2)
                return { id: canonicalId(evaluate(node.args[0], {}, owner)), name: stackName(node, owner), source, basis: 'stack-id-argument' };
            if (firstType === 'SlimefunItemStack' && node.args.length === 2)
                return stackIdentity(node.args[0], owner, source, trail);
        }
        fail('註冊物品無法解析為 Slimefun 實際 ID');
    }
    for (const constant of itemFields.keys()) {
        try { definition(constant); }
        catch (error) {
            const field = itemFields.get(constant);
            let identity;
            try { identity = stackIdentity(field.value, 'SlimefunItems', field.source); } catch {}
            diagnostics.push({ status: 'REVIEW', code: 'ITEM_DEFINITION_UNRESOLVED', constant, identity,
                source: field.source, message: error.message });
        }
    }
    const recipeTypes = new Map();
    for (const field of classes.get('RecipeType')?.fields || []) {
        if (field.value?.kind !== 'new' || shortType(field.value.type) !== 'RecipeType') continue;
        let machineId = null;
        const display = field.value.args[1];
        const stack = display?.kind === 'call' && display.name === 'item' && display.args.length === 0 ? display.receiver : display;
        try { machineId = stackIdentity(stack, 'RecipeType', field.source).id; } catch {}
        recipeTypes.set(field.name, { constant: field.name, machineId, source: field.source });
    }
    function expressionType(node, owner, params = {}) {
        if (!node) return null;
        if (provider === 'slimefun5' && node.kind === 'conditional') {
            const left = expressionType(node.whenTrue, owner, params);
            const right = expressionType(node.whenFalse, owner, params);
            return left === right ? left : left === '<null>' ? right : right === '<null>' ? left : null;
        }
        if (node.kind === 'new' || node.kind === 'cast') return shortType(node.type);
        if (node.kind === 'array' && node.type && node.type !== 'null') {
            return shortType(node.type) + '[]'.repeat(Math.max(1, node.dimensions?.length || 0));
        }
        if (node.kind === 'literal') {
            if (node.value === null) return '<null>';
            const types = { STRING_LITERAL: 'String', CHAR_LITERAL: 'char', INT_LITERAL: 'int', LONG_LITERAL: 'long',
                FLOAT_LITERAL: 'float', DOUBLE_LITERAL: 'double', BOOLEAN_LITERAL: 'boolean' };
            return types[node.literalType] || (typeof node.value === 'string' ? 'String' : null);
        }
        if (node.kind === 'call' && node.name === 'item' && !node.args.length &&
            expressionType(node.receiver, owner, params) === 'SlimefunItemStack') return 'ItemStack';
        if (isColoredStackSkin(node, owner)) return 'ItemStack';
        
        
        if (provider === 'slimefun5' && node.kind === 'call' && node.name === 'parseMaterial' && !node.args.length &&
            node.receiver?.kind === 'ref' && /^(?:com\.cryptomorin\.xseries\.)?XMaterial\.[A-Z0-9_]+$/.test(node.receiver.name))
            return 'Material';
        if (node.kind !== 'ref') return null;
        if (Object.hasOwn(params, node.name)) return params[node.name];
        const parts = node.name.split('.');
        const member = parts.pop(), cls = parts.at(-1) ?? node.owner ?? owner;
        if (parts.length && ['Material', 'HeadTexture', 'Color'].includes(cls)) return cls;
        const field = classes.get(cls)?.fields?.find(value => value.name === member);
        return field ? shortType(field.type) : null;
    }
    function machineArgumentType(node, owner) {
        if (sizedStackCopy(node, owner) && machineArgumentType(node.args[0], owner) === 'ItemStack' &&
            expressionType(node.args[1], owner) === 'int') return 'ItemStack';
        if (node?.kind === 'call' && node.name === 'stack' && node.receiver?.kind === 'ref' &&
            node.receiver.name === 'MaterialCompat' &&
            (node.args.length === 1 || (node.args.length === 2 && expressionType(node.args[1], owner) === 'int')) &&
            node.args[0]?.kind === 'ref' && /^XMaterial\.[A-Z0-9_]+$/.test(node.args[0].name)) return 'ItemStack';
        return expressionType(node, owner);
    }
    function assignable(actual, expected) {
        if (!actual || actual === expected) return true;
        if (actual === '<null>') return !primitives.has(expected);
        if (primitives.has(actual) && primitives.has(expected)) return primitiveWidening[actual]?.includes(expected) || false;
        if ((primitives.has(actual) && (apiTypes.includes(expected) || expected.endsWith('[]'))) ||
            (primitives.has(expected) && (apiTypes.includes(actual) || actual.endsWith('[]')))) return false;
        if (expected === 'Object') return true;
        if (actual.endsWith('[]') && expected.endsWith('[]')) {
            const element = actual.slice(0, -2), target = expected.slice(0, -2);
            return primitives.has(element) || primitives.has(target) ? element === target : assignable(element, target);
        }
        const seen = new Set();
        let current = actual;
        while (classes.get(current)?.extends && !seen.has(current)) {
            seen.add(current);
            current = shortType(classes.get(current).extends);
            if (current === expected) return true;
        }
        
        
        if (apiTypes.includes(actual) && apiTypes.includes(expected))
            return actual === 'SlimefunItemStack' && expected === 'ItemStack';
        if (actual.endsWith('[]') && apiTypes.includes(expected)) return false;
        if (apiTypes.includes(actual) && expected.endsWith('[]')) return false;
        return true;
    }
    function substitute(node, env, owner, budget) {
        if (node == null || typeof node !== 'object') return node;
        if (--budget.nodes < 0) fail('建構子委派超過表達式工作量限制');
        if (node.kind === 'ref') return Object.hasOwn(env, node.name) ? env[node.name] : { ...node, owner };
        if (Array.isArray(node)) return node.map(value => substitute(value, env, owner, budget));
        return Object.fromEntries(Object.entries(node).map(([key,value]) => [key, substitute(value, env, owner, budget)]));
    }
    function isPinnedItemClass(cls, relativePath) {
        return provider === 'slimefun5' && cls?.source?.file ===
            'io/github/thebusybiscuit/slimefun5/implementation/items/' + relativePath + '.java';
    }
    const energySetterOwners = [
        ['AContainer', 'me/mrCookieSlime/Slimefun/Objects/SlimefunItem/abstractItems/AContainer.java',
            ['setCapacity', 'setEnergyConsumption', 'setProcessingSpeed']],
        ['AGenerator', 'me/mrCookieSlime/Slimefun/Objects/SlimefunItem/abstractItems/AGenerator.java',
            ['setCapacity', 'setEnergyProduction']],
        ['AbstractAutoCrafter', implementationItems.replaceAll('.', '/') + '/autocrafters/AbstractAutoCrafter.java',
            ['setCapacity', 'setEnergyConsumption']],
        ['GEOMiner', implementationItems.replaceAll('.', '/') + '/geo/GEOMiner.java',
            ['setCapacity', 'setEnergyConsumption', 'setProcessingSpeed']]
    ];
    function unwrapConfiguredReceiver(expression, owner) {
        if (provider !== 'slimefun5') return null;
        const setters = [];
        let receiver = expression;
        while (receiver?.kind === 'call') {
            setters.unshift(receiver);
            receiver = receiver.receiver;
        }
        if (receiver?.kind !== 'new' || receiver.anonymous) return null;
        const seen = new Set();
        let type = shortType(receiver.type);
        let profile;
        while (type && !seen.has(type)) {
            seen.add(type);
            const cls = classes.get(type);
            profile = energySetterOwners.find(([name, file]) => name === type && cls?.source?.file === file);
            if (profile) break;
            type = cls?.extends && shortType(cls.extends);
        }
        if (!profile) return null;
        let capacity;
        for (const setter of setters) {
            if (!profile[2].includes(setter.name) || setter.args.length !== 1) return null;
            let value;
            try { value = evaluate(setter.args[0], {}, owner); } catch { return null; }
            const minimum = profile[0] === 'AGenerator' && setter.name === 'setCapacity' ? 0 : 1;
            if (expressionType(setter.args[0], owner) !== 'int' || !Number.isSafeInteger(value) || value < minimum ||
                (setter.name === 'setEnergyConsumption' && !(value <= capacity))) return null;
            if (setter.name === 'setCapacity') capacity = value;
        }
        return { receiver, settings: setters.map(({name, args}) => ({name, argument: args[0]})),
            setterOwner: classes.get(profile[0]).source };
    }
    function isRecipeNeutralInitializer(statement, cls, params, env) {
        if (provider !== 'slimefun5') return false;
        if (statement.kind === 'call' && !statement.receiver && statement.name === 'addItemSetting' &&
            statement.args.length === 1 && statement.args[0].kind === 'ref' &&
            cls.package?.startsWith(implementationItems + '.')) {
            
            
            const field = cls.fields.find(entry => entry.name === statement.args[0].name &&
                /^ItemSetting<(Boolean|Integer)>$/.test(entry.type) && /\bprivate\b/.test(entry.modifiers) &&
                /\bfinal\b/.test(entry.modifiers) && !/\bstatic\b/.test(entry.modifiers));
            const initializer = field?.value;
            if (initializer?.kind === 'new' && !initializer.anonymous &&
                initializer.args[0]?.name === 'this' && typeof initializer.args[1]?.value === 'string') {
                const key = initializer.args[1].value;
                let current = cls;
                const visited = new Set();
                let matches = 0;
                while (current && !visited.has(current)) {
                    if (current.name === 'HiddenItem') return false;
                    visited.add(current);
                    matches += current.fields.filter(value => value.value?.args?.[0]?.name === 'this' &&
                        value.value?.args?.[1]?.value === key).length;
                    current = classes.get(shortType(current.extends));
                }
                if (matches !== 1) return false;
                const [min, initial, max] = initializer.args.slice(2).map(arg => {
                    if (arg.kind === 'ref' && arg.name === 'Integer.MAX_VALUE') return 2147483647;
                    try { return evaluate(arg, {}, cls.name); } catch { return null; }
                });
                if (initializer.type === 'ItemSetting<>' && initializer.args.length === 3)
                    return field.type === 'ItemSetting<Boolean>' ? typeof min === 'boolean' : Number.isInteger(min);
                return initializer.type === 'IntRangeSetting' && initializer.args.length === 5 &&
                    [min, initial, max].every(Number.isInteger) && min <= initial && initial <= max;
            }
        }
        if (isPinnedItemClass(cls, 'food/Juice') && statement.kind === 'unsupported') {
            const raw = statement.raw.replace(/\s+/g, ' ');
            return raw === 'ItemMeta meta = item.getItemMeta()' ||
                raw === 'if (meta instanceof PotionMeta) { PotionMeta potionMeta = (PotionMeta)meta; effects = potionMeta.getCustomEffects(); } else { effects = new ArrayList<>(); }';
        }
        if (statement.kind === 'assignment' && /^this\.\w+$/.test(statement.target)) {
            const name = statement.target.slice(5);
            const field = cls.fields?.find(entry => entry.name === name && /\bprivate\b/.test(entry.modifiers) &&
                /\bfinal\b/.test(entry.modifiers) && !/\bstatic\b/.test(entry.modifiers));
            if (!field) return false;
            const value = statement.value;
            const type = shortType(field.type);
            if (isPinnedItemClass(cls, 'armor/SlimefunArmorPiece') && name === 'effects' &&
                type === 'PotionEffect[]' && params.effects === type &&
                (value.kind === 'conditional' || (value.kind === 'unsupported' && value.syntax === 'CONDITIONAL_EXPRESSION')) &&
                value.raw === 'effects == null ? new PotionEffect[0] : effects') return true;
            if (isPinnedItemClass(cls, 'RadioactiveItem') && name === 'radioactivity' && type === 'Radioactivity' &&
                value.kind === 'ref' && params[value.name] === type) return true;
            if (primitives.has(type)) {
                const numericOperand = node => node?.kind === 'literal' && typeof node.value === 'number' ||
                    node?.kind === 'ref' && Object.hasOwn(params, node.name) && primitives.has(params[node.name]);
                return value.kind === 'literal' ||
                    value.kind === 'ref' && Object.hasOwn(params, value.name) && params[value.name] === type ||
                    value.kind === 'binary' && value.operator === 'MINUS' &&
                        numericOperand(value.left) && numericOperand(value.right);
            }
            return isPinnedItemClass(cls, 'blocks/RainbowBlock') && name === 'ticker' &&
                type === 'RainbowTickHandler' && value.kind === 'ref' && params[value.name] === type;
        }
        if (isPinnedItemClass(cls, 'misc/GoldIngot') && statement.kind === 'call' &&
            statement.receiver?.name === 'Validate' && statement.name === 'isTrue' && statement.args.length === 2) {
            const [condition, message] = statement.args;
            if (condition.kind !== 'binary' || condition.left?.name !== 'caratRating' ||
                condition.right?.kind !== 'literal' || typeof message.value !== 'string') return false;
            let carats;
            try { carats = evaluate(env.caratRating); } catch { return false; }
            return Number.isInteger(carats) && (
                condition.operator === 'GREATER_THAN' && condition.right.value === 0 && carats > 0 ||
                condition.operator === 'LESS_THAN_EQUAL' && condition.right.value === 24 && carats <= 24);
        }
        const handler = statement.args?.[0];
        if (isPinnedItemClass(cls, 'RadioactiveItem') && statement.kind === 'call' && !statement.receiver &&
            statement.name === 'addItemHandler' && statement.args.length === 1 &&
            handler?.kind === 'call' && !handler.receiver && handler.name === 'onRightClick' && handler.args.length === 0) return true;
        return isPinnedItemClass(cls, 'blocks/EnhancedFurnace') && statement.kind === 'call' &&
            !statement.receiver && statement.name === 'addItemHandler' && statement.args.length === 1 &&
            handler?.kind === 'new' && !handler.anonymous && handler.type === 'VanillaInventoryDropHandler<>' &&
            handler.args.length === 1 && handler.args[0].name === 'Furnace.class';
    }
    function constructor(node, owner, trail = [], argumentTypes = node?.args?.map(arg => expressionType(arg, owner)),
        budget = { nodes: 10000 }) {
        if (node?.kind !== 'new' || node.anonymous) fail('註冊對象不是受支援的靜態建構子');
        const type = shortType(node.type);
        if (trail.length >= 16) fail('建構子委派超過深度限制');
        const cls = classes.get(type);
        if (!cls) fail('缺少或有歧義的建構子類別：' + type);
        const compatible = (actual, expected) => {
            if (primitives.has(actual) && !primitives.has(expected) && expected !== 'Object') {
                const boxed = { boolean: 'Boolean', byte: 'Byte', short: 'Short', char: 'Character',
                    int: 'Integer', long: 'Long', float: 'Float', double: 'Double' }[actual];
                return boxed === expected;
            }
            return assignable(actual, expected);
        };
        const fixed = cls.constructors.filter(({ params }) => params.length === node.args.length &&
            params.every((param, index) => compatible(argumentTypes[index], shortType(param.type))) &&
            (!params.at(-1)?.varargs || argumentTypes.at(-1)?.endsWith('[]') || argumentTypes.at(-1) === '<null>'));
        const variable = () => cls.constructors.filter(({ params }) => {
            if (!params.at(-1)?.varargs || node.args.length < params.length - 1) return false;
            if (argumentTypes.slice(params.length - 1).some(actual => !actual)) return false;
            const elementType = shortType(params.at(-1).type).slice(0, -2);
            return params.slice(0, -1).every((param, index) => compatible(argumentTypes[index], shortType(param.type))) &&
                argumentTypes.slice(params.length - 1).every(actual => compatible(actual, elementType));
        });
        const useVarargs = provider === 'slimefun5' && cls.constructors.some(({ params }) => params.at(-1)?.varargs);
        const overloads = useVarargs ? (fixed.length ? fixed : variable()) :
            cls.constructors.filter(({ params }) => params.at(-1)?.varargs
                ? node.args.length >= params.length - 1
                : params.length === node.args.length && params.every((param, index) =>
                    assignable(argumentTypes[index], shortType(param.type))));
        if (overloads.length !== 1) {
            const error = new Error('建構子 overload 無法唯一確認：' + type + '/' + node.args.length);
            error.constructorEvidence = { type, argumentTypes, chain: trail,
                signatures: cls.constructors.map(candidate => ({ params: candidate.params, source: candidate.source })) };
            throw error;
        }
        const ctor = overloads[0];
        if (provider !== 'slimefun5' && ctor.params.at(-1)?.varargs) fail('建構子 varargs 未確認：' + type);
        const env = Object.fromEntries(ctor.params.map((param,index) => [param.name, node.args[index]]));
        if (ctor.params.at(-1)?.varargs && !fixed.length) {
            const position = ctor.params.length - 1;
            const { name, type: arrayType } = ctor.params[position];
            env[name] = { kind: 'array', type: shortType(arrayType).slice(0, -2), values: node.args.slice(position) };
        }
        const types = ctor.params.map(param => shortType(param.type));
        const signature = type + '(' + types.join(', ') + ')';
        if (trail.some(step => step.signature === signature)) fail('建構子委派循環：' + signature);
        const chain = [...trail, { signature, source: ctor.source }];
        const inherited = chain.some(step => !step.signature.startsWith('SlimefunItem('));
        const resolvedFrom = inherited ? 'inherited-constructor' : 'direct-constructor';
        if (type === 'SlimefunItem') {
            if (types.join(',') === 'ItemGroup,SlimefunItemStack,RecipeType,ItemStack[],ItemStack') {
                return { group: node.args[0], item: node.args[1], recipeType: node.args[2], slots: node.args[3],
                    output: node.args[4], chain, resolvedFrom, blockers: [] };
            }
            if (types.join(',') === 'ItemGroup,ItemStack,String,RecipeType,ItemStack[]') {
                return { group: node.args[0], item: node.args[1], explicitId: node.args[2], recipeType: node.args[3],
                    slots: node.args[4], output: null, chain, resolvedFrom, blockers: [] };
            }
        }
        const call = ctor.body[0];
        if (call?.kind !== 'call' || call.receiver || !['super', 'this'].includes(call.name))
            fail('缺少可確認的建構子委派：' + signature);
        const params = Object.fromEntries(ctor.params.map((param,index) => [param.name, types[index]]));
        const args = call.args.map(arg => substitute(arg, env, type, budget));
        const delegatedTypes = call.args.map(arg => expressionType(arg, type, params));
        const resolved = constructor({ kind: 'new', type: call.name === 'this' ? type : cls.extends, args },
            type, chain, delegatedTypes, budget);
        if (type !== 'SlimefunItem' && cls.recipeOverrides?.includes('getId')) fail('子類別覆寫 getId，身分未確認：' + type);
        const statements = ctor.body.slice(1).filter(statement => !isRecipeNeutralInitializer(statement, cls, params, env));
        if (statements.length || (type !== 'SlimefunItem' && cls.recipeOverrides?.length))
            resolved.blockers.push({ signature, source: ctor.source, overrides: cls.recipeOverrides, statements,
                type, ctorIndex: cls.constructors.indexOf(ctor) });
        return resolved;
    }
    function registrationKind(registration) {
        const { expression, owner, method, contexts } = registration;
        if (method === 'register' && expression?.kind === 'ref' && expression.name === 'super') return 'INTERNAL_DELEGATION';
        if ((owner === 'GEOResource' && method === 'register' && expression?.name === 'getResourceManager') ||
            (owner === 'SlimefunItem' && ((method === 'load' && expression?.name === 'recipeType') ||
                (method === 'onEnable' && expression?.name === 'itemGroup')))) return 'INTERNAL_API';
        if (contexts?.length) return 'CONDITIONAL';
        if (expression?.anonymous) return 'ANONYMOUS';
        if (expression?.kind === 'new') return 'CONSTRUCTOR';
        if (expression?.kind === 'call') {
            let receiver = expression.receiver;
            while (receiver?.kind === 'call') receiver = receiver.receiver;
            return receiver?.kind === 'new' ? 'FLUENT_RECEIVER' : 'CALL_RECEIVER';
        }
        if (expression?.kind === 'ref') return 'REFERENCE_RECEIVER';
        return 'OTHER_RECEIVER';
    }
    function localItemReceiver(registration) {
        const origin = registration.receiverOrigin;
        const receiver = origin?.initializer;
        if (provider !== 'slimefun5' || receiver?.kind !== 'new' || receiver.anonymous ||
            origin.name !== registration.expression?.name || origin.source?.file !== registration.source?.file ||
            !(origin.source.line < registration.source.line)) return null;
        let cls = classes.get(shortType(receiver.type));
        const seen = new Set();
        while (cls && !seen.has(cls)) {
            if (cls === classes.get('SlimefunItem')) return origin;
            seen.add(cls);
            cls = classes.get(shortType(cls.extends));
        }
        return null;
    }
    
    
    function handlerHookEvidence(blocker, chain) {
        if (blocker.statements.length || blocker.overrides?.length !== 1 || blocker.overrides[0] !== 'preRegister') return null;
        const owners = [...new Set(chain.map(step => step.signature.split('(')[0]))];
        const cls = classes.get(blocker.signature.split('(')[0]);
        const hook = cls?.handlerMethods?.preRegister;
        const simple = cls?.name === 'SimpleSlimefunItem' && cls.package === implementationItems;
        const bow = cls?.name === 'SlimefunBow' && cls.package === implementationItems + '.weapons';
        if (!hook || (!simple && !bow) || hook.body.length !== (bow ? 2 : 1)) return null;
        if (bow) {
            const parentCall = hook.body[0];
            if (parentCall.kind !== 'call' || parentCall.receiver?.kind !== 'ref' || parentCall.receiver.name !== 'super' ||
                parentCall.name !== 'preRegister' || parentCall.args.length ||
                shortType(cls.extends) !== 'SlimefunItem' || classes.get('SlimefunItem')?.handlerMethods?.preRegister?.body.length !== 0)
                return null;
        }
        const callbackName = bow ? 'onShoot' : 'getItemHandler';
        const add = hook.body.at(-1), callback = add.args?.[0];
        if (add.kind !== 'call' || add.name !== 'addItemHandler' || add.receiver || add.args.length !== 1 ||
            callback?.kind !== 'call' || callback.name !== callbackName || callback.receiver || callback.args.length) return null;
        const factoryOwner = owners.map(owner => classes.get(owner)).find(owner => owner?.handlerMethods?.[callbackName]);
        const factory = factoryOwner?.handlerMethods[callbackName];
        const handlerType = factory?.type.replace(/^(?:@\w+\s+)+/, '');
        
        
        const pinnedTicker = !bow && (
            isPinnedItemClass(factoryOwner, 'blocks/RainbowBlock') && handlerType === 'RainbowTickHandler' && factory.source.line === 31 ||
            isPinnedItemClass(factoryOwner, 'blocks/EnhancedFurnace') && handlerType === 'BlockTicker' && factory.source.line === 77);
        const supported = bow ? handlerType === 'BowShootHandler' : supportedUseHandlers.has(handlerType) ||
            (provider === 'slimefun5' && sf5DeferredEventHandlers.has(handlerType) &&
                classes.get(handlerType)?.package === namespace + '.core.handlers');
        if (!pinnedTicker && (!factory?.deferred || !supported)) return null;
        return { hook: hook.source, callback: factory.source };
    }
    function machineConstructionEvidence(blocker, configured) {
        const owner = classes.get('AContainer');
        if (!configured || configured.setterOwner !== owner?.source ||
            !blocker.signature.startsWith('AContainer(') ||
            !['setCapacity', 'setEnergyConsumption', 'setProcessingSpeed']
                .every(name => configured.settings.some(setting => setting.name === name)) ||
            blocker.overrides?.some(name => !['register', 'registerRecipe', 'preRegister'].includes(name))) return null;
        const [bar, preset, handler] = blocker.statements;
        const hook = owner.handlerMethods?.preRegister;
        const ticker = hook?.body?.[0];
        
        
        if (blocker.statements.length !== 3 || bar.kind !== 'call' || bar.name !== 'setProgressBar' ||
            bar.receiver?.name !== 'processor' || bar.args.length !== 1 || bar.args[0]?.name !== 'getProgressBar' ||
            preset.kind !== 'call' || preset.name !== 'createHeaderlessPreset' || preset.receiver ||
            preset.args.length !== 3 || preset.args[0]?.name !== 'this' || preset.args[1]?.name !== 'getInventoryTitle' ||
            preset.args[2]?.raw !== 'this::constructMenu' ||
            handler.kind !== 'call' || handler.name !== 'addItemHandler' || handler.receiver ||
            handler.args.length !== 1 || handler.args[0]?.name !== 'onBlockBreak' ||
            hook?.body.length !== 1 || ticker.kind !== 'call' || ticker.name !== 'addItemHandler' ||
            ticker.args.length !== 1 || ticker.args[0]?.type !== 'BlockTicker' || !ticker.args[0].anonymous) return null;
        return { hook: hook.source, construction: blocker.source };
    }
    const subclassBehavior = createSubclassBehaviorProver({ ast, classes, basePackage: namespace + '.api.items' });
    const items = new Map(), registrationKinds = {}, machineRegistrationCandidates = new Map(), registeredIds = new Set();
    let resolvedItemIds = 0;
    for (const registration of ast.registrations) {
        const kind = registrationKind(registration);
        registrationKinds[kind] = (registrationKinds[kind] || 0) + 1;
        const location = { ...source, ...registration.source };
        let identity = null, resolved, type, receiverEvidence, localOrigin, subclassProof, stage = 'RECEIVER';
        try {
            if (kind.startsWith('INTERNAL_')) {
                diagnostics.push({ status: 'SPECIAL', code: 'INTERNAL_REGISTRATION_CALL', kind, source: location,
                    expression: registration.expression, message: '內部 API／父類別註冊委派' });
                continue;
            }
            if (kind === 'CONDITIONAL') fail('條件／迴圈／Lambda 中的註冊未靜態展開：' + registration.contexts.join(', '));
            if (kind === 'FLUENT_RECEIVER') receiverEvidence = unwrapConfiguredReceiver(registration.expression, registration.owner);
            if (kind === 'REFERENCE_RECEIVER') localOrigin = localItemReceiver(registration);
            if (kind !== 'CONSTRUCTOR' && !receiverEvidence && !localOrigin) fail('註冊接收者需人工解析：' + kind);
            if (registration.arguments && registration.arguments.length !== 1) fail('註冊呼叫的參數數量與 SlimefunItem API 不符');
            stage = 'CONSTRUCTOR';
            resolved = constructor(receiverEvidence?.receiver || localOrigin?.initializer || registration.expression, registration.owner);
            stage = 'ITEM_ID';
            identity = resolved.explicitId ?
                { id: canonicalId(evaluate(resolved.explicitId)), basis: 'constructor-id-argument', source: registration.source } :
                stackIdentity(resolved.item, '', registration.source);
            if (provider === 'slimefun5' && resolved.explicitId &&
                classes.get('VanillaItem')?.package === namespace + '.implementation.items' &&
                resolved.chain.some(step => step.signature.startsWith('VanillaItem('))) {
                const vanillaId = 'minecraft:' + identity.id.slice('slimefun:'.length).toLowerCase();
                if (evaluate(resolved.item)?.id !== vanillaId) fail('VanillaItem 註冊 ID 與原版材料不一致');
                identity = { ...identity, id: vanillaId, registrationId: identity.id, basis: 'vanilla-item-stack' };
            }
            resolvedItemIds++;
            registeredIds.add(identity.id);
            const itemId = identity.id;
            stage = 'RECIPE_TYPE';
            const recipeType = evaluate(resolved.recipeType);
            if (recipeType?.kind !== 'recipe-type') fail('RecipeType 未確認');
            type = recipeTypes.get(recipeType.constant);
            if (!type) fail('缺少 RecipeType 定義：' + recipeType.constant);
            stage = 'SUBCLASS_BEHAVIOR';
            let handlerHooks = resolved.blockers.map(blocker =>
                handlerHookEvidence(blocker, resolved.chain) || machineConstructionEvidence(blocker, receiverEvidence));
            if (handlerHooks.includes(null)) {
                const proof = subclassBehavior ? subclassBehavior.prove(resolved, identity.registrationId ?? identity.id)
                    : { reason: '來源缺少成員結構，無法建立建構期語意證明' };
                if (proof.reason) fail('子類別建構或註冊行為待人工解析：' + proof.reason);
                subclassProof = proof.evidence;
                handlerHooks = handlerHooks.map((hook, index) => hook || proof.levels[index]);
            }
            stage = 'MACHINE_SEMANTICS';
            if (requiresMachineRecipe.has(recipeType.constant)) fail('需以設備實際執行或特殊取得規則核對材料與產量');
            stage = 'INGREDIENTS';
            const slots = evaluate(resolved.slots);
            if (!Array.isArray(slots)) fail('配方 slots 未確認');
            if (slots.some(value => value !== null && value?.kind !== 'item')) fail('存在無法確認的材料');
            stage = 'OUTPUT';
            const explicit = evaluate(resolved.output);
            if (explicit !== null && explicit?.kind !== 'item') fail('Recipe Output 未確認');
            const outputStack = explicit || evaluate(resolved.item);
            const output = integer(outputStack?.qty);
            if (explicit && explicit.id !== itemId) fail('明確 Recipe Output 與註冊物品不同，需特殊處理');
            const outputEvidence = { basis: explicit ? 'EXPLICIT' : 'PROVEN_DEFAULT', source: explicit ? registration.source : identity.source,
                expression: explicit ? resolved.output : resolved.item,
                ...(outputStack.stackFactorySource ? { stackFactorySource: outputStack.stackFactorySource } : {}) };
            const name = identity.name;
            const external = ['MOB_DROP','BARTER_DROP','NULL'].includes(recipeType.constant);
            stage = 'INGREDIENTS';
            const ingredients = [];
            for (const slot of slots.filter(Boolean)) {
                integer(slot.qty);
                const existing = ingredients.find(value => value.id === slot.id);
                if (existing) existing.qty = integer(existing.qty + slot.qty);
                else ingredients.push({ kind: 'item', id: slot.id, qty: slot.qty });
            }
            const warnings = external ? ['特殊取得資訊不可視為消耗材料；需人工解析取得語意'] :
                [!type?.machineId ? 'RecipeType 的 Machine 未確認' : '配方 layout 語意待人工確認；保留原始 slots'];
            const semantic = provider === 'slimefun4' ? slotSemantics[recipeType.constant] : null;
            const consumer = semantic && classes.get(semantic.className);
            const semantics = consumer ? { kind: semantic.kind, source: { file: consumer.source.file, line: semantic.line } } : null;
            if (semantics?.kind === 'POSITIONAL_3X3' && (slots.length !== 9 || slots.some(slot => slot && slot.qty !== 1)))
                warnings.push('九格比對與實際扣料量需核對；材料數量目前來自註冊 slots');
            const recipe = { sourceType: recipeType.constant, section: null, machineId: type?.machineId || null,
                recipeKind: external ? 'external' : 'registration', layout: 'unknown', output,
                ingredients: external ? [] : ingredients, slots, itemGroup: resolved.group,
                status: external ? 'SPECIAL' : 'REVIEW', warnings,
                source: location, resolvedFrom: resolved.resolvedFrom,
                provenance: { identity, constructors: resolved.chain, recipeType: type.source, output: outputEvidence, semantics,
                    handlerHooks: handlerHooks.length ? handlerHooks : undefined, subclassBehavior: subclassProof,
                    receiverSettings: receiverEvidence?.settings, setterOwner: receiverEvidence?.setterOwner,
                    receiverOrigin: localOrigin?.source } };
            recipe.recipeId = 'recipe-' + hash({ itemId, sourceType: recipe.sourceType, output, ingredients: recipe.ingredients, slots }).slice(0,24);
            if (!items.has(itemId)) items.set(itemId, { id: itemId, actualId: itemId.split(':')[1], name: name || null,
                javaConstant: identity.constant, recipes: [], warnings: name ? [] : ['缺少可確認的顯示名稱'] });
            const item = items.get(itemId);
            if (!item.name && name) Object.assign(item, { name, javaConstant: identity.constant, warnings: [] });
            const existing = item.recipes.find(value => value.recipeId === recipe.recipeId);
            if (existing) (existing.additionalSources ||= []).push(recipe.source);
            else item.recipes.push(recipe);
        } catch (error) {
            const issue = { status: identity ? 'REVIEW' : 'UNSUPPORTED', code: 'REGISTRATION_UNRESOLVED',
                itemId: identity?.id || null, identity, kind, stage, source: location, expression: registration.expression,
                receiverSettings: receiverEvidence?.settings, setterOwner: receiverEvidence?.setterOwner,
                receiverOrigin: localOrigin?.source,
                constructors: resolved?.chain, constructorEvidence: error.constructorEvidence, recipeType: type?.constant, blockers: resolved?.blockers,
                rawSlots: resolved?.slots, outputEvidence: resolved ? { basis: 'UNRESOLVED', expression: resolved.output } : undefined,
                contexts: registration.contexts, message: error.message };
            diagnostics.push(issue);
            if (provider === 'slimefun5' && stage === 'MACHINE_SEMANTICS')
                machineRegistrationCandidates.set(issue, { resolved, machineId: type?.machineId });
        }
    }
    let machineRecipes = 0;
    let resolvedMachineCalls = 0;
    let multiOutputMachineEvidence = [];
    let machineCoverage;
    const machineDuplicateCandidates = [];
    const confirmedMachineRegistrations = new Map();
    if (provider === 'slimefun5') {
        const registered = [...items.values()].flatMap(item => item.recipes
            .filter(recipe => recipe.recipeKind === 'registration')
            .map(recipe => [item.id, recipe]));
        const { covered, failures, multiOutput, helperDiagnostics, coverage, listPending, inactiveSettings } = resolveSF5MachineRecipes(ast, registered, {
            evaluate: (node, owner) => evaluate(node, {}, owner),
            identify: (stack, location) => stackIdentity(stack, 'SlimefunItemSetup', location).id,
            typeOf: machineArgumentType,
            substitute: (node, env, owner) => substitute(node, env, owner, { nodes: 10000 }),
            configured: unwrapConfiguredReceiver, versionBranch, registeredIds,
            atLeast117, resolveTag, machineSemantics: requiresMachineRecipe, furnaceRuntime, registryRuntime, minecraftVersion, sourceCommit: source.commit,
            add({ sourceType, machineId, inputs, output, source: location, recipeKind, additionalSources, warnings, evidence, deduplicate,
                rejectInputConflict, mergeDuplicateWarnings }) {
                const totals = new Map();
                for (const { id, qty } of inputs) totals.set(id, integer((totals.get(id) || 0) + integer(qty)));
                const ingredients = [...totals].map(([id, qty]) => ({ kind: 'item', id, qty }));
                const { id, name, constant } = output;
                const qty = integer(output.qty);
                if (rejectInputConflict && [...items.values()].some(item => item.recipes.some(recipe =>
                    recipe.machineId === machineId && recipe.ingredients.length === 1 &&
                    recipe.ingredients[0].id === ingredients[0].id && recipe.ingredients[0].qty === ingredients[0].qty))) return false;
                const recipeId = 'recipe-' + hash({ id, machineId, sourceType, ingredients, qty,
                    file: location.file, line: location.line, ...(evidence?.registerSource ? {
                        column: location.column, leaf: evidence.registerSource
                    } : {}) }).slice(0, 24);
                if (!items.has(id)) items.set(id, { id, actualId: id.split(':')[1], name: name || null,
                    javaConstant: constant, recipes: [], warnings: name ? [] : ['缺少可確認的顯示名稱'] });
                const item = items.get(id);
                if (deduplicate) {
                    const key = values => JSON.stringify(values.map(value => [value.id, value.qty])
                        .sort(([left], [right]) => left.localeCompare(right)));
                    const duplicate = item.recipes.find(recipe => recipe.recipeKind.startsWith('machine-') &&
                        recipe.machineId === machineId && recipe.output === qty && key(recipe.ingredients) === key(ingredients));
                    if (duplicate) {
                        const mergedWarnings = mergeDuplicateWarnings ? absorbDuplicateWarnings(duplicate, warnings) : [];
                        machineDuplicateCandidates.push({ itemId: id, candidateRecipeId: recipeId, existingRecipeId: duplicate.recipeId,
                            source: location, additionalSources, evidence,
                            ...(mergeDuplicateWarnings ? { mergedWarnings } : {}) });
                        return false;
                    }
                }
                if (item.recipes.some(recipe => recipe.recipeId === recipeId)) return false;
                item.recipes.push({ recipeId, sourceType, section: null, machineId, recipeKind, layout: 'unknown',
                    output: qty, ingredients, slots: inputs, status: 'REVIEW', warnings,
                    source: { ...source, ...location }, additionalSources: additionalSources.map(extra => ({ ...source, ...extra })),
                    ...(evidence ? { machineEvidence: evidence } : {}) });
                machineRecipes++;
                return true;
            }
        });
        machineCoverage = coverage;
        multiOutputMachineEvidence = multiOutput;
        resolvedMachineCalls = covered.size;
        for (const failure of helperDiagnostics) diagnostics.push({ status: 'REVIEW', code: 'MACHINE_HELPER_CALL_PENDING',
            kind: failure.owner + '.' + (failure.method || 'registerDefaultRecipes'), source: failure.source,
            expression: failure.expression, message: failure.message });
        for (const call of (ast.machineRecipeCalls || []).filter(value => !covered.has(value))) diagnostics.push({ status: 'REVIEW',
            code: 'MACHINE_RECIPE_CALL_PENDING', source: call.source,
            kind: call.owner + '.' + call.method, expression: call.expression,
            ...(listPending.has(call) ? { pendingSources: listPending.get(call) } : {}),
            ...(inactiveSettings.has(call) ? { inactiveSetting: inactiveSettings.get(call) } : {}),
            message: failures.get(call) || '設備加工或動態配方呼叫，須核對投入、產量及適用設備' });
        
        
        const ingredientsKey = slots => {
            if (!Array.isArray(slots) || slots.some(slot => slot !== null && slot?.kind !== 'item')) return null;
            const totals = new Map();
            for (const { id, qty } of slots.filter(Boolean)) totals.set(id, integer((totals.get(id) || 0) + integer(qty)));
            return JSON.stringify([...totals].sort(([left], [right]) => left.localeCompare(right)));
        };
        for (const [issue, { resolved, machineId }] of machineRegistrationCandidates) {
            if (!machineId) continue;
            try {
                const inputs = ingredientsKey(evaluate(resolved.slots));
                const output = evaluate(resolved.output) ?? evaluate(resolved.item);
                if (!inputs || output?.kind !== 'item' || output.id !== issue.itemId) continue;
                const matches = (items.get(issue.itemId)?.recipes || []).filter(recipe =>
                    recipe.recipeKind === 'machine-default' && recipe.sourceType === issue.recipeType &&
                    recipe.machineId === machineId && recipe.output === output.qty &&
                    ingredientsKey(recipe.ingredients) === inputs);
                if (matches.length !== 1) continue;
                confirmedMachineRegistrations.set(issue, { itemId: issue.itemId, recipeId: matches[0].recipeId,
                    source: issue.source, machineSource: matches[0].source, recipeType: issue.recipeType });
            } catch {   }
        }
        for (let index = diagnostics.length - 1; index >= 0; index--) {
            if (confirmedMachineRegistrations.has(diagnostics[index])) diagnostics.splice(index, 1);
        }
    }
    const normalized = [...items.values()].sort((a,b) => a.id.localeCompare(b.id));
    let minecraftNameBackfills = 0;
    if (provider === 'slimefun5' && modernMaterialNames) for (const item of normalized) {
        if (!item.id.startsWith('minecraft:') || item.name || item.localizedName) continue;
        const label = modernMaterialNames.get(item.id);
        if (!label) continue;
        item.localizedName = label;
        item.warnings = item.warnings.filter(warning => warning !== '缺少可確認的顯示名稱');
        minecraftNameBackfills++;
    }
    if (localizedNames) {
        const localized = id => id?.startsWith('slimefun:') ? localizedNames.get(id.slice('slimefun:'.length)) : undefined;
        for (const item of normalized) {
            const name = localized(item.id);
            if (name) {
                item.localizedName = name;
                item.warnings = item.warnings.filter(warning => warning !== '缺少可確認的顯示名稱');
            }
            for (const recipe of item.recipes) {
                const machineName = localized(recipe.machineId);
                if (machineName) recipe.machineName = machineName;
                for (const ingredient of recipe.ingredients) {
                    const ingredientName = localized(ingredient.id);
                    if (ingredientName) ingredient.name = ingredientName;
                }
            }
        }
    }
    const statuses = Object.fromEntries(['OK','OK_BRANCH','REVIEW','UNSUPPORTED','SPECIAL','ERROR'].map(status=>[status,
        normalized.flatMap(item=>item.recipes).filter(recipe=>recipe.status===status).length + diagnostics.filter(value=>value.status===status).length]));
    return { schema: 'OB-SF Normalized Recipe V1', schemaVersion: 1, adapter: 'slimefun-java-v1', provider_id: provider, source,
        registryFingerprint: 'sha256:' + hash({ source, items: normalized }),
        itemDefinitions: [...definitions.values()], recipeTypes: [...recipeTypes.values()], items: normalized, diagnostics,
        ...(provider === 'slimefun5' ? { confirmedMachineRegistrations: [...confirmedMachineRegistrations.values()],
            multiOutputMachineEvidence, machineDuplicateCandidates,
            ...(resolvedTags.size ? { tagSources: Object.fromEntries([...resolvedTags.entries()].map(([k, v]) => [k, v.evidence])) } : {}),
            ...(minecraftVersion ? { minecraftVersion } : {}) } : {}),
        registrationKinds,
        stats: { parsedJavaFiles: ast.files, registrations: ast.registrations.length, resolvedItemIds, items: normalized.length,
            recipes: normalized.reduce((sum,item) => sum + item.recipes.length,0), unresolved: diagnostics.length,
            ...(provider === 'slimefun5' ? { machineRecipes, resolvedMachineCalls,
                ...machineCoverage, machineDuplicateCandidates: machineDuplicateCandidates.length,
                rgbStackDefinitionsResolved: [...definitions.values()].filter(value => value.stackFactorySource).length,
                minecraftNameBackfills,
                pendingMachineHelperSites: diagnostics.filter(issue => issue.code === 'MACHINE_HELPER_CALL_PENDING').length,
                confirmedMachineRegistrations: confirmedMachineRegistrations.size,
                multiOutputMachineEvidence: multiOutputMachineEvidence.length,
                pendingMachineCalls: (ast.machineRecipeCalls || []).length - resolvedMachineCalls,
                unresolvedRegistrationStages: diagnostics.reduce((counts, issue) => {
                    if (issue.code === 'REGISTRATION_UNRESOLVED')
                        counts[issue.stage] = (counts[issue.stage] || 0) + 1;
                    return counts;
                }, {}) } : {}),
            missingItemIds: diagnostics.filter(value=>value.code==='REGISTRATION_UNRESOLVED'&&!value.itemId).length +
                diagnostics.filter(value=>value.code==='INTERNAL_REGISTRATION_CALL').length,
            missingNames: normalized.filter(item=>!item.name && !item.localizedName).length,
            ...(localizedNames || modernMaterialNames ? { localizedItems: normalized.filter(item=>item.localizedName).length,
                missingLocalizedNames: normalized.filter(item=>!item.localizedName).length } : {}),
            multipleRecipes: normalized.filter(item=>item.recipes.length>1).length,
            missingRecipeTypes: diagnostics.filter(value=>value.stage === 'RECIPE_TYPE').length,
            unresolvedConstructors: diagnostics.filter(value=>value.stage === 'CONSTRUCTOR').length,
            unresolvedIngredients: diagnostics.filter(value=>value.stage === 'INGREDIENTS').length,
            internalRegistrationCalls: diagnostics.filter(value=>value.code === 'INTERNAL_REGISTRATION_CALL').length,
            syntaxErrors: ast.diagnostics?.length || 0,
            ...statuses } };
}
function renderManifest(registry) {
    const escape = value => String(value ?? '').replaceAll('|','\\|').replace(/[\r\n]/g,' ');
    const lines = ['# Slimefun Recipe Manifest', '', '- Source commit: `' + registry.source.commit + '`',
        '- Registry fingerprint: `' + registry.registryFingerprint + '`',
        ...Object.entries(registry.stats).map(([key,value]) => '- ' + key + ': ' + value), '',
        'Manifest 是審核入口；REVIEW／SPECIAL／UNSUPPORTED 不代表 Base，也不自動發布。', '',
        '| Item ID | Recipe ID | Status | RecipeType | Output | Output evidence | Source | Warning |', '|---|---|---|---|---|---|---|---|'];
    for (const item of registry.items) for (const recipe of item.recipes) lines.push('| ' +
        [item.id,recipe.recipeId,recipe.status,recipe.sourceType,recipe.output,recipe.provenance?.output?.basis,recipe.source.file + ':' + recipe.source.line,recipe.warnings.join('；')].map(escape).join(' | ') + ' |');
    if (registry.confirmedMachineRegistrations?.length) {
        lines.push('', '## 已核對的設備與物品註冊', '');
        for (const row of registry.confirmedMachineRegistrations) lines.push(
            '- `' + row.itemId + '` · `' + row.recipeId + '` · ' + row.source.file + ':' + row.source.line +
            ' → ' + row.machineSource.file + ':' + row.machineSource.line);
    }
    if (registry.machineDuplicateCandidates?.length) {
        lines.push('', '## 與既有加工配方相同的候選', '');
        for (const row of registry.machineDuplicateCandidates) lines.push(
            '- `' + row.itemId + '` · `' + row.existingRecipeId + '` · ' + row.source.file + ':' + row.source.line +
            ' · 候選 `' + row.candidateRecipeId + '`');
    }
    if (registry.multiOutputMachineEvidence?.length) {
        lines.push('', '## 多產物來源證據', '');
        const stacks = values => values.map(({ id, qty }) => '`' + id + '` × ' + qty).join('、');
        for (const row of registry.multiOutputMachineEvidence) lines.push('- ' + row.source.file + ':' + row.source.line +
            ' · ' + row.machines.map(({ id }) => '`' + id + '`').join('、') + ' · ' + stacks(row.inputs) + ' → ' + stacks(row.outputs));
    }
    lines.push('', '## 未解析與語法診斷', '');
    for (const diagnostic of registry.diagnostics) lines.push('- [' + diagnostic.status + '] ' + escape(diagnostic.source?.file || diagnostic.file) + ':' +
        (diagnostic.source?.line || diagnostic.line || '') + ' · ' +
        [diagnostic.itemId, diagnostic.kind, diagnostic.stage, diagnostic.message].filter(Boolean).map(escape).join(' · '));
    return lines.join('\n') + '\n';
}
module.exports = { PINNED_COMMIT, sourceProfiles, requiresMachineRecipe, normalizeSlimefunAST, renderManifest };
