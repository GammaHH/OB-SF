const { createHash } = require('node:crypto');
const { requiresMachineRecipe } = require('./slimefun_parser');

const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const unknown = reason => ({ kind: 'unknown', reason });
const known = value => value === null || typeof value !== 'object' || value.kind !== 'unknown';
const shortType = value => String(value).replace(/<.*$/, '').split('.').at(-1);
const coreExternalTypes = new Set(['NULL', 'MOB_DROP', 'BARTER_DROP']);
const recipeSetters = Object.freeze({ setRecipeOutput: 'output', setRecipe: 'slots', setRecipeType: 'recipeType' });
const recipeGetters = ['getRecipe', 'getRecipeOutput', 'getRecipeType'];
const corePackage = 'io.github.thebusybiscuit.slimefun5';
const preferredPackages = { SlimefunItems: corePackage + '.implementation', SlimefunItem: corePackage + '.api.items',
    RecipeType: corePackage + '.api.recipes' };

function classTable(ast) {
    const groups = new Map();
    for (const cls of ast.classes) groups.set(cls.name, [...(groups.get(cls.name) || []), cls]);
    const table = new Map();
    for (const [name, candidates] of groups) {
        const preferred = candidates.filter(cls => cls.package === preferredPackages[name]);
        const eligible = preferred.length ? preferred : candidates;
        if (eligible.length === 1) table.set(name, eligible[0]);
    }
    return table;
}

function accepts(type, value) {
    const name = shortType(type);
    if (!value || typeof value !== 'object' || !known(value)) return true;
    if (name === 'RecipeType') return value.kind === 'recipe-type';
    if (/\[\]$/.test(type)) return value.kind === 'array';
    if (name === 'SlimefunItemStack') return value.kind === 'stack';
    if (name === 'ItemStack') return value.kind === 'stack' || value.kind === 'item' && !value.material;
    if (name === 'Material') return value.kind === 'item' && value.material === true;
    return !['recipe-type', 'array', 'stack', 'item'].includes(value.kind);
}

function fits(type, value) {
    const name = shortType(type);
    if (name === 'String') return value === null || typeof value === 'string' || !known(value);
    if (['int', 'long', 'double', 'float'].includes(name)) return typeof value === 'number' || !known(value);
    if (name === 'boolean') return typeof value === 'boolean' || !known(value);
    if (name === 'Integer') return value === null || typeof value === 'number' || !known(value);
    if (value === null) return true;
    if (typeof value !== 'object') return name === 'Object';
    return accepts(type, value);
}

function overload(candidates, args) {
    const matching = candidates.filter(candidate => {
        const variadic = candidate.params.at(-1)?.varargs;
        if (variadic ? args.length < candidate.params.length - 1 : args.length !== candidate.params.length) return false;
        return args.every((value, index) => {
            const param = candidate.params[Math.min(index, candidate.params.length - 1)];
            return fits(variadic && index >= candidate.params.length - 1 ? param.type.replace(/(\[\]|\.\.\.)$/, '') : param.type, value);
        });
    });
    const fixed = matching.filter(candidate => !candidate.params.at(-1)?.varargs);
    const chosen = fixed.length ? fixed : matching;
    return chosen.length === 1 ? chosen[0] : null;
}

function bind(params, args) {
    const values = params.at(-1)?.varargs
        ? [...args.slice(0, params.length - 1), { kind: 'array', values: args.slice(params.length - 1) }] : args;
    return new Map(params.map((param, index) => [param.name, values[index]]));
}

function normalizeAddon({ ast, coreAst, profile, source, names = new Map(), minecraftVersion }) {
    if (ast?.schema !== 'OB-SF Addon AST V1' || coreAst?.schema !== 'OB-SF Addon AST V1') throw new Error('不支援的 Addon AST schema');
    if (source?.repository !== profile.repository || source.commit !== profile.commit) throw new Error('Addon 來源未鎖定支援的 commit');
    if (ast.errors.length || coreAst.errors.length) throw new Error('Java 來源解析失敗：' + [...ast.errors, ...coreAst.errors][0]);
    const addon = classTable(ast), core = classTable(coreAst);
    const diagnostics = [], registrations = [], harvests = [], registered = new Set(), visited = new Set();
    const statics = new Map(), instanceFields = new Map(), lookups = [];

    const report = (status, code, message, detail = {}) => diagnostics.push({ status, code, message, ...detail });
    const variableOf = target => target.replace(/^this\./, '').replace(/\[.*$/, '');
    const taint = (frame, name, reason) => { if (frame.vars.has(name)) frame.vars.set(name, unknown(reason)); };
    const classOf = name => addon.get(name) || core.get(name);

    function staticField(cls, name) {
        const key = cls.package + '.' + cls.name + '.' + name;
        if (instanceFields.has(key)) return instanceFields.get(key);
        if (statics.has(key)) return statics.get(key);
        const field = cls.fields.find(value => value.name === name);
        if (!field || field.value === null) return unknown('未知欄位 ' + cls.name + '.' + name);
        statics.set(key, unknown('欄位循環 ' + name));
        let value = evaluate(field.value, { cls, vars: new Map(), depth: 0 });
        if (value?.kind === 'recipe-type') value = { ...value, constant: name, namespace: addon.get(cls.name) === cls ? profile.providerId : 'slimefun5' };
        statics.set(key, value);
        return value;
    }

    function reference(name, frame) {
        if (frame.vars.has(name)) return frame.vars.get(name);
        if (name === 'this') return frame.self || { kind: 'plugin' };
        const parts = name.split('.');
        const member = parts.at(-1), owner = parts.at(-2);
        if (owner === 'XMaterial' || owner === 'Material') return { kind: 'item', id: 'minecraft:' + member.toLowerCase(), qty: 1, material: true };
        if (!owner) {
            const declares = cls => cls?.fields.some(field => field.name === member);
            if (declares(frame.cls)) return staticField(frame.cls, member);
            const holders = (frame.cls?.staticImports || []).map(value => value.split('.').slice(-2))
                .filter(([type, imported]) => (imported === member || imported === '*') && declares(classOf(type)));
            return holders.length === 1 ? staticField(classOf(holders[0][0]), member) : unknown('未知名稱 ' + name);
        }
        if (owner === 'this') return unknown('未追蹤的物件欄位 ' + member);
        if (owner === 'SlimefunItems') return core.has(owner) ? staticField(core.get(owner), member) : unknown('缺少核心 SlimefunItems');
        const holder = owner === 'RecipeType' ? core.get(owner) : classOf(owner);
        const field = holder?.fields.find(value => value.name === member);
        if (field && owner !== 'RecipeType' && shortType(field.type) === holder.name) return { kind: 'enum', name: owner + '.' + member };
        if (field) return staticField(holder, member);
        if (/^[A-Z]/.test(owner) && /^[A-Z0-9_]+$/.test(member)) return { kind: 'enum', name: owner + '.' + member };
        return unknown('未知名稱 ' + name);
    }

    function construct(type, args, frame, line) {
        const name = shortType(type);
        if (name === 'ItemStack') {
            const [base, qty = 1] = args;
            return base?.kind === 'item' || base?.kind === 'stack' ? (Number.isInteger(qty) && qty > 0 ? { kind: 'item', id: base.id, qty } : unknown('數量未確認'))
                : unknown(base?.reason || 'ItemStack 材料未確認');
        }
        if (name === 'SlimefunItemStack' && args[0]?.kind === 'stack')
            return Number.isInteger(args[1]) && args[1] > 0 ? { kind: 'stack', id: args[0].id, qty: args[1] } : unknown('數量未確認');
        if (name === 'SlimefunItemStack') return typeof args[0] === 'string' && /^[A-Z0-9_]+$/.test(args[0])
            ? { kind: 'stack', id: 'slimefun:' + args[0], qty: 1 } : unknown(args[0]?.reason || 'Slimefun ID 未確認');
        if (name === 'RecipeType') {
            const icon = args.find(value => value?.kind === 'stack');
            return { kind: 'recipe-type', constant: null, machineId: icon?.id || null };
        }
        const cls = classOf(name);
        if (!cls) return { kind: 'opaque', type: name, args };
        if (isStackClass(cls)) {
            const stack = { kind: 'object', type: name, args, chain: [], spec: null, problem: null };
            initialise(stack, cls, args, line, frame.depth + 1);
            return stack.spec?.stack || unknown(stack.problem || 'Slimefun ID 未確認');
        }
        const object = { kind: 'object', type: name, args, chain: [], spec: null, problem: null };
        if (isItemClass(cls)) initialise(object, cls, args, line, frame.depth + 1);
        return object;
    }

    function isStackClass(cls) {
        const seen = new Set();
        for (let current = cls; current && !seen.has(current); current = classOf(shortType(current.extends))) {
            if (shortType(current.extends) === 'SlimefunItemStack') return true;
            seen.add(current);
        }
        return false;
    }

    function isItemClass(cls) {
        const seen = new Set();
        for (let current = cls; current && !seen.has(current); current = classOf(shortType(current.extends))) {
            if (current.name === 'SlimefunItem') return true;
            seen.add(current);
        }
        return false;
    }

    function initialise(object, cls, args, line, depth) {
        object.chain.push({ type: cls.name, file: cls.file });
        if (depth > 20) { object.problem = '建構子鏈過深'; return; }
        if (cls.name === 'MultiBlockMachine') {
            object.multiblock = true;
            object.spec = { stack: args.find(value => value?.kind === 'stack'), layout: args.find(value => value?.kind === 'array') };
            return;
        }
        if (cls.name === 'SlimefunItem') {
            const array = args.findIndex(value => value?.kind === 'array');
            object.spec = { stack: args[1], recipeType: args[2], slots: args[array], output: args[array + 1] };
            if (array !== 3) object.problem = 'SlimefunItem 建構子參數無法確認';
            return;
        }
        if (shortType(cls.extends) === 'SlimefunItemStack' && !cls.constructors.some(ctor => ctor.params.length === args.length)) {
            object.problem = '建構子無法唯一確認：' + cls.name;
            return;
        }
        const ctor = overload(cls.constructors, args);
        if (!ctor) { object.problem = '建構子無法唯一確認：' + cls.name; return; }
        const frame = { cls, vars: bind(ctor.params, args), self: object, depth, constructing: cls };
        run(ctor.body, frame);
    }

    function invoke(cls, name, args, frame) {
        const named = cls.methods.filter(method => method.name === name);
        const method = frame.depth > 20 ? null : overload(named, args);
        if (!method) {
            if (named.length) report('UNSUPPORTED', 'UNEXPANDED_CALL', '無法唯一確認方法，內容未展開：' + cls.name + '.' + name,
                { source: { file: frame.cls?.file, line: frame.line } });
            return unknown('無法唯一確認方法 ' + cls.name + '.' + name);
        }
        const inner = { cls, vars: bind(method.params, args),
            self: frame.self, depth: frame.depth + 1, conditions: frame.conditions };
        return run(method.body, inner) ?? null;
    }

    function register(object, frame, line) {
        const file = frame.cls.file;
        visited.add(file + ':' + line);
        if (object?.kind !== 'object' || !object.spec) {
            if (object?.type !== 'Research') report('UNSUPPORTED', 'REGISTRATION_UNRESOLVED', object?.problem || object?.reason || '註冊接收者未確認',
                { source: { file, line }, type: object?.type });
            return;
        }
        const id = object.spec.stack?.kind === 'stack' ? object.spec.stack.id : null;
        if (!id || object.problem) {
            report('UNSUPPORTED', 'REGISTRATION_UNRESOLVED', object.problem || object.spec.stack?.reason || 'Slimefun ID 未確認',
                { itemId: id, source: { file, line }, type: object.type });
            return;
        }
        if (registered.has(id)) { report('ERROR', 'DUPLICATE_ID', '同一 Addon 重複註冊物品', { itemId: id, source: { file, line } }); return; }
        registered.add(id);
        registrations.push({ id, object, source: { file, line }, conditions: frame.conditions || [] });
    }

    function call(node, frame) {
        const receiverName = node.receiver?.kind === 'ref' ? node.receiver.name : null;
        const qualified = receiverName ? receiverName + '.' + node.name : node.name;
        if (profile.identityCalls.includes(qualified)) return evaluate(node.args[0], frame);
        if (profile.configDefaults && Object.hasOwn(profile.configDefaults, node.name)) return profile.configDefaults[node.name];
        const args = node.args.map(arg => evaluate(arg, frame));
        if (node.name === 'super' || (node.name === 'this' && !node.receiver)) {
            const target = node.name === 'super' ? classOf(shortType(frame.constructing?.extends)) : frame.constructing;
            if (node.name === 'super' && shortType(frame.constructing?.extends) === 'SlimefunItemStack')
                frame.self.spec = { stack: construct('SlimefunItemStack', args, frame, node.line) };
            else if (target) initialise(frame.self, target, args, node.line, frame.depth + 1);
            else if (frame.self) frame.self.problem = '找不到父類別';
            return null;
        }
        if (profile.itemLookups.includes(node.name) && args.length === 1) {
            if (typeof args[0] !== 'string') return unknown('物品查詢 ID 未確認');
            const id = 'slimefun:' + args[0];
            lookups.push({ id, registeredBefore: registered.has(id), source: { file: frame.cls.file } });
            return { kind: 'item', id, qty: 1 };
        }
        if (qualified === 'CustomItemStack.create') return args[0]?.kind === 'item' || args[0]?.kind === 'stack' ? { kind: 'item', id: args[0].id, qty: 1 } : unknown('圖示材料未確認');
        if (node.name === 'getState' && !node.receiver && frame.self) return { kind: 'enum', name: 'ItemState.UNREGISTERED' };
        if (node.name === 'isAtLeast') {
            const constant = node.args[0]?.name || '';
            const target = /MINECRAFT_(\d+)_(\d+)$/.exec(constant);
            if (!target || !minecraftVersion) return unknown('版本條件：' + (constant || '未知'));
            const [major, minor] = minecraftVersion.split('.').map(Number);
            return major > Number(target[1]) || (major === Number(target[1]) && minor >= Number(target[2]));
        }
        if (!node.receiver) {
            if (recipeSetters[node.name] && frame.self?.spec) { frame.self.spec[recipeSetters[node.name]] = args[0]; return null; }
            if (frame.cls.methods.some(method => method.name === node.name)) return invoke(frame.cls, node.name, args, frame);
            const imported = (frame.cls.staticImports || []).map(value => value.split('.').slice(-2))
                .find(([owner, member]) => addon.has(owner) && (member === node.name || member === '*' && addon.get(owner).methods.some(method => method.name === node.name)));
            return imported ? invoke(addon.get(imported[0]), node.name, args, frame) : unknown('未支援的呼叫 ' + node.name);
        }
        if (receiverName && !frame.vars.has(receiverName) && addon.has(receiverName)) {
            if (node.name === 'register') visited.add(frame.cls.file + ':' + frame.line);
            return invoke(addon.get(receiverName), node.name, args, frame);
        }
        const target = evaluate(node.receiver, frame);
        if (node.name === 'register') {
            register(target, frame, frame.line);
            return null;
        }
        if (typeof target === 'string') {
            if (node.name === 'toUpperCase') return target.toUpperCase();
            if (node.name === 'replace' && args.every(value => typeof value === 'string')) return target.split(args[0]).join(args[1]);
        }
        if (['item', 'clone'].includes(node.name) && !args.length && (target?.kind === 'item' || target?.kind === 'stack'))
            return node.name === 'item' ? target : { ...target };
        if (target?.kind === 'item' || target?.kind === 'stack') {
            if (node.name === 'setAmount' && Number.isInteger(args[0])) target.qty = args[0];
            else if (/^(set|add)/.test(node.name)) Object.assign(target, unknown('物品被未支援的方法修改：' + node.name));
            else return unknown('未支援的呼叫 ' + node.name);
            return null;
        }
        if (target?.kind === 'object') {
            if (profile.fluentSetters.includes(node.name)) return target;
            if (recipeSetters[node.name] && target.spec) { target.spec[recipeSetters[node.name]] = args[0]; return target; }
            for (let cls = classOf(shortType(target.type)); cls; cls = classOf(shortType(cls.extends))) {
                if (!cls.methods.some(method => method.name === node.name)) continue;
                return invoke(cls, node.name, args, { ...frame, self: target });
            }
        }
        if (node.name === 'add' && args[0]?.kind === 'object' && args[0].type === profile.harvestRecord?.type) {
            const [first] = args[0].args;
            const stored = args[0].args.some(value => value?.kind === 'enum' && value.name.endsWith('.' + profile.harvestRecord.storedItemType));
            if (stored && (first?.kind === 'stack' || first?.kind === 'item')) harvests.push({ id: first.id, source: { file: frame.cls.file, line: frame.line } });
            return null;
        }
        return unknown('未支援的呼叫 ' + node.name);
    }

    function evaluate(node, frame) {
        if (!node) return null;
        switch (node.kind) {
            case 'literal': return node.value;
            case 'ref': return reference(node.name, frame);
            case 'cast': return evaluate(node.value, frame);
            case 'array': return { kind: 'array', values: (node.values || []).map(value => evaluate(value, frame)) };
            case 'new': {
                const value = construct(node.type, node.args.map(arg => evaluate(arg, frame)), frame, frame.line);
                if (node.anonymous && value?.kind === 'object') value.problem = '匿名子類別可能改變註冊語意';
                return value;
            }
            case 'call': return call(node, frame);
            case 'assignment': {
                const value = evaluate(node.value, frame);
                const field = variableOf(node.target);
                if (node.target.includes('[')) taint(frame, field, '陣列元素在建立後被修改');
                else if (frame.vars.has(node.target)) frame.vars.set(node.target, value);
                else if (!frame.self && frame.cls.fields.some(entry => entry.name === field))
                    instanceFields.set(frame.cls.package + '.' + frame.cls.name + '.' + field, value);
                return value;
            }
            case 'binary': {
                const left = evaluate(node.left, frame), right = evaluate(node.right, frame);
                if (!known(left) || !known(right)) return unknown(left?.reason || right?.reason);
                if (node.operator === 'PLUS' && (typeof left === 'string' || typeof right === 'string')) return String(left) + String(right);
                const comparable = value => value === null || typeof value !== 'object';
                if (left?.kind === 'enum' && right?.kind === 'enum' && /EQUAL_TO$/.test(node.operator))
                    return (left.name === right.name) === (node.operator === 'EQUAL_TO');
                if ((node.operator === 'EQUAL_TO' || node.operator === 'NOT_EQUAL_TO') && (left === null || right === null || (comparable(left) && comparable(right))))
                    return (left === right) === (node.operator === 'EQUAL_TO');
                return unknown('未支援的運算 ' + node.operator);
            }
            default: return unknown('未支援的語法 ' + (node.syntax || node.kind));
        }
    }

    function run(statements, frame) {
        for (const statement of statements) {
            frame.line = statement.line;
            if (statement.kind === 'expr') {
                if (statement.expr?.kind === 'unsupported') for (const target of statement.assigned || []) taint(frame, variableOf(target), '被未支援的賦值修改');
                evaluate(statement.expr, frame);
            }
            else if (statement.kind === 'var') frame.vars.set(statement.name, evaluate(statement.value, frame));
            else if (statement.kind === 'return') return evaluate(statement.value, frame);
            else if (statement.kind === 'if') {
                const condition = evaluate(statement.condition, frame);
                if (condition === true || condition === false) {
                    const result = run(condition ? statement.then : statement.otherwise, frame);
                    if (result !== undefined) return result;
                } else {
                    const conditions = [...(frame.conditions || []), condition?.reason || '未確認條件'];
                    const branches = [statement.then, statement.otherwise].map(branch => {
                        const inner = { ...frame, vars: new Map(frame.vars), conditions };
                        return { inner, returned: run(branch, inner) !== undefined };
                    });
                    for (const [name, value] of frame.vars)
                        if (branches.some(branch => branch.inner.vars.get(name) !== value)) frame.vars.set(name, unknown('在未確認的分支中被重新賦值'));
                    if (branches.some(branch => branch.returned)) frame.conditions = conditions;
                }
            } else if (statement.kind === 'other') {
                for (const target of statement.assigned || []) taint(frame, variableOf(target), '在未展開的結構中被修改：' + statement.syntax);
                for (const line of statement.registrations) {
                    visited.add(frame.cls.file + ':' + line);
                    report('UNSUPPORTED', 'UNEXPANDED_REGISTRATION', '迴圈或其他結構中的註冊未展開：' + statement.syntax, { source: { file: frame.cls.file, line } });
                }
            }
        }
        return undefined;
    }

    const entry = addon.get(profile.entry.type);
    if (!entry || !core.has('SlimefunItem')) throw new Error('缺少 Addon 進入點或核心 SlimefunItem');
    invoke(entry, profile.entry.method, [], { depth: 0, vars: new Map() });
    for (const cls of ast.classes) for (const line of cls.registrationLines)
        if (!visited.has(cls.file + ':' + line)) report('UNSUPPORTED', 'UNVISITED_REGISTRATION', '註冊呼叫沒有被進入點走到', { source: { file: cls.file, line } });

    for (const cls of ast.classes) if (cls.processingLines.length)
        report('UNSUPPORTED', 'PROCESSING_NOT_EXTRACTED', '機器加工配方尚未抽取：' + cls.name + '（' + cls.processingLines.length + ' 處）',
            { source: { file: cls.file, line: cls.processingLines[0] } });

    const coreIds = new Set((core.get('SlimefunItems')?.fields || []).map(field => staticField(core.get('SlimefunItems'), field.name))
        .filter(value => value?.kind === 'stack').map(value => value.id));
    const items = new Map();
    const itemFor = id => {
        if (!items.has(id)) {
            const actualId = id.slice(id.indexOf(':') + 1);
            const locale = profile.locales.find(value => names.get(value)?.has(actualId));
            items.set(id, { id, actualId, name: locale ? names.get(locale).get(actualId) : null, nameLocale: locale || null,
                javaConstant: null, acquisition: [], recipes: [], warnings: [] });
        }
        return items.get(id);
    };
    for (const registration of registrations) {
        const { id, object, source: location, conditions } = registration;
        if (coreIds.has(id)) {
            report('ERROR', 'PROVIDER_ID_COLLISION', 'Addon 物品 ID 與核心 Slimefun 相同，不自動合併也不產生候選', { itemId: id, source: location });
            continue;
        }
        const item = itemFor(id);
        item.provider = profile.providerId;
        item.registration = { type: object.type, source: location };
        if (conditions.length) {
            item.acquisition.push('CONDITIONAL');
            report('REVIEW', 'CONDITIONAL_REGISTRATION', '註冊條件未確認：' + conditions.join('；'), { itemId: id, source: location });
            continue;
        }
        if (object.multiblock) { item.acquisition.push('MULTIBLOCK_STRUCTURE'); continue; }
        const { recipeType, slots, output } = object.spec;
        const fail = (code, message) => {
            item.acquisition.push('UNRESOLVED');
            report('UNSUPPORTED', code, message, { itemId: id, source: location });
        };
        const override = object.chain.map(step => addon.get(step.type)).flatMap(cls => cls?.methods || [])
            .find(method => recipeGetters.includes(method.name) && !method.params.length);
        if (override) { fail('RECIPE_OVERRIDE', '子類別覆寫 ' + override.name + '，配方需另行核對'); continue; }
        if (recipeType?.kind !== 'recipe-type') { fail('RECIPE_TYPE_UNRESOLVED', recipeType?.reason || 'RecipeType 未確認'); continue; }
        const addonType = recipeType.namespace === profile.providerId;
        const declared = addonType ? profile.recipeTypes[recipeType.constant] : null;
        const rule = addonType ? declared && { machineId: recipeType.machineId, ...declared }
            : coreExternalTypes.has(recipeType.constant) ? { kind: 'external', acquisition: 'EXTERNAL' }
                : recipeType.machineId && !requiresMachineRecipe.has(recipeType.constant) ? { kind: 'registration', machineId: recipeType.machineId } : null;
        if (!rule) { fail(addonType ? 'UNKNOWN_RECIPE_TYPE' : 'NEEDS_RUNTIME_EVIDENCE', '未支援的 RecipeType：' + recipeType.constant); continue; }
        const external = rule.kind === 'external';
        if (!external && !rule.machineId) { fail('MACHINE_UNRESOLVED', 'RecipeType 的 Machine 未確認：' + recipeType.constant); continue; }
        const values = slots.values;
        if (!external && values.some(value => value !== null && value.kind !== 'item' && value.kind !== 'stack')) {
            fail('INGREDIENT_UNRESOLVED', values.find(value => value && !known(value))?.reason || '存在無法確認的材料');
            continue;
        }
        const product = output || object.spec.stack;
        if (product.kind !== 'item' && product.kind !== 'stack') { fail('OUTPUT_UNRESOLVED', product.reason || 'Recipe Output 未確認'); continue; }
        const ingredients = [];
        for (const slot of external ? [] : values.filter(Boolean)) {
            const existing = ingredients.find(value => value.id === slot.id);
            if (existing) existing.qty += slot.qty;
            else ingredients.push({ kind: 'item', id: slot.id, qty: slot.qty });
        }
        if (!external && !ingredients.length) { fail('EMPTY_RECIPE', '非外部取得的配方沒有材料'); continue; }
        const slotRefs = values.map(value => value && known(value) ? { kind: 'item', id: value.id, qty: value.qty } : null);
        const recipe = { sourceType: recipeType.constant, sourceTypeProvider: addonType ? profile.providerId : 'slimefun5', section: null,
            machineId: external ? null : rule.machineId, recipeKind: external ? 'external' : 'registration', layout: 'unknown',
            output: product.qty, ingredients, slots: slotRefs, status: external ? 'SPECIAL' : 'REVIEW',
            warnings: [external ? '特殊取得資訊不可視為消耗材料；需人工解析取得語意' : '配方 layout 語意待人工確認；保留原始 slots'],
            source: { repository: source.repository, commit: source.commit, ...location } };
        const target = itemFor(product.id);
        if (product.id !== id) {
            recipe.registeredBy = id;
            recipe.warnings.push('產物屬於其他身分，由 ' + id + ' 的註冊提供');
            item.acquisition.push('CONVERSION_SOURCE');
            report('REVIEW', 'CROSS_IDENTITY_OUTPUT', '配方產物不是註冊物品本身', { itemId: id, output: product.id, source: location });
        }
        recipe.recipeId = 'recipe-' + hash({ provider: profile.providerId, itemId: target.id, sourceType: recipe.sourceType,
            output: recipe.output, ingredients, slots: slotRefs }).slice(0, 24);
        target.recipes.push(recipe);
        target.acquisition.push(external ? rule.acquisition : 'STATIC_RECIPE');
    }
    for (const harvest of harvests) {
        const item = itemFor(harvest.id);
        item.acquisition.push('WORLD_HARVEST');
        item.harvestSource = harvest.source;
    }
    const references = new Map();
    for (const item of items.values()) for (const recipe of item.recipes) for (const slot of recipe.ingredients) {
        const origin = slot.id.startsWith('minecraft:') ? 'minecraft' : coreIds.has(slot.id) ? 'slimefun5'
            : registered.has(slot.id) ? profile.providerId : null;
        references.set(slot.id, origin);
        if (!origin) report('REVIEW', 'UNRESOLVED_REFERENCE', '找不到材料物品的來源', { itemId: item.id, reference: slot.id });
    }
    for (const lookup of lookups) if (!lookup.registeredBefore && !coreIds.has(lookup.id))
        report('REVIEW', 'FORWARD_REFERENCE', '查詢物品時尚未註冊，執行時該格可能為空', { reference: lookup.id, source: lookup.source });
    for (const item of items.values()) {
        item.acquisition = [...new Set(item.acquisition)].sort();
        if (!item.name && item.id.startsWith('slimefun:')) item.warnings.push('缺少可確認的顯示名稱');
        if (!item.provider) item.provider = item.id.startsWith('minecraft:') ? 'minecraft' : null;
    }
    const sorted = [...items.values()].sort((a, b) => a.id < b.id ? -1 : 1);
    return { schema: 'OB-SF Normalized Recipe V1', schemaVersion: 1, adapter: 'slimefun-addon-java-v1', provider_id: profile.providerId,
        source, items: sorted, diagnostics,
        references: [...references].sort(([a], [b]) => a < b ? -1 : 1).map(([id, provider]) => ({ id, provider })) };
}

function coverageOf(registry) {
    const tally = values => values.reduce((map, value) => (map[value] = (map[value] || 0) + 1, map), {});
    const recipes = registry.items.flatMap(item => item.recipes);
    return { items: registry.items.length,
        registeredItems: registry.items.filter(item => item.registration).length,
        namedItems: registry.items.filter(item => item.name).length,
        nameLocales: tally(registry.items.map(item => item.nameLocale || 'none')),
        acquisition: tally(registry.items.flatMap(item => item.acquisition.length ? item.acquisition : ['NONE'])),
        recipes: recipes.length, recipeKinds: tally(recipes.map(recipe => recipe.recipeKind)),
        sourceTypes: tally(recipes.map(recipe => recipe.sourceType)),
        references: tally(registry.references.map(value => value.provider || 'unresolved')),
        diagnostics: tally(registry.diagnostics.map(value => value.code)) };
}

module.exports = { normalizeAddon, coverageOf };
