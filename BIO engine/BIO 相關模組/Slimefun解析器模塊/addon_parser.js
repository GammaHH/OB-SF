const { createHash } = require('node:crypto');
const { requiresMachineRecipe } = require('./slimefun_parser');
const { createTypeRules, shortType } = require('./addon_java_types');

const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const unknown = (reason, reference) => ({ kind: 'unknown', reason, ...(reference ? { reference } : {}) });
const known = value => value === null || typeof value !== 'object' || value.kind !== 'unknown';
const isStackValue = value => value?.kind === 'item' || value?.kind === 'stack';
const positive = value => Number.isInteger(value) && value > 0;
const coreExternalTypes = new Set(['NULL', 'MOB_DROP', 'BARTER_DROP']);
const recipeSetters = Object.freeze({ setRecipeOutput: 'output', setRecipe: 'slots', setRecipeType: 'recipeType' });
const recipeGetters = ['getRecipe', 'getRecipeOutput', 'getRecipeType'];
const readOnlyCalls = new Set(['Arrays.asList', 'List.of', 'Set.of', 'Collections.singletonList', 'Objects.requireNonNull']);
const mutatorName = /^(set|add|remove|fill|replace|put|clear|sort|swap|reverse|shuffle|copy)/;
const corePackage = 'io.github.thebusybiscuit.slimefun5';
const preferredPackages = { SlimefunItems: corePackage + '.implementation', SlimefunItem: corePackage + '.api.items',
    RecipeType: corePackage + '.api.recipes' };

class Abrupt extends Error {}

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

const exclusive = (left, right) => left.some(a => right.some(b => a.id === b.id && a.arm !== b.arm));

function normalizeAddon({ ast, coreAst, profile, source, names = new Map(), minecraftVersion, materials, foreignIds = new Map() }) {
    if (ast?.schema !== 'OB-SF Addon AST V1' || coreAst?.schema !== 'OB-SF Addon AST V1') throw new Error('不支援的 Addon AST schema');
    if (source?.repository !== profile.repository || source.commit !== profile.commit) throw new Error('Addon 來源未鎖定支援的 commit');
    if (ast.errors.length || coreAst.errors.length) throw new Error('Java 來源解析失敗：' + [...ast.errors, ...coreAst.errors][0]);
    if (minecraftVersion && !/^\d+\.\d+(\.\d+)?$/.test(minecraftVersion)) throw new Error('Minecraft 版本格式不正確：' + minecraftVersion);
    const addon = classTable(ast), core = classTable(coreAst);
    const diagnostics = [], events = [], harvests = [], visited = new Set(), lookups = [], journals = [], ambient = [];
    const statics = new Map();
    let branchSequence = 0;

    const report = (status, code, message, detail = {}) => diagnostics.push({ status, code, message, ...detail });
    const classOf = name => addon.get(name) || core.get(name);
    const types = createTypeRules(classOf);
    const current = frame => [...ambient, ...(frame.conditions || [])];

    function write(target, key, value, kind = 'state') {
        const map = target instanceof Map;
        journals.at(-1)?.push({ target, key, kind, had: map ? target.has(key) : Object.hasOwn(target, key),
            previous: map ? target.get(key) : target[key] });
        if (map) target.set(key, value);
        else target[key] = value;
    }

    function poison(value, reason, deep = false, seen = new Set()) {
        if (!value || typeof value !== 'object' || !known(value) || seen.has(value)) return;
        seen.add(value);
        if (value.kind === 'object') {
            write(value, 'problem', reason);
            for (const field of value.fields.values()) poison(field, reason, deep, seen);
            return;
        }
        if (value.kind === 'array' && deep) for (const element of value.values) poison(element, reason, deep, seen);
        if (['array', 'item', 'stack', 'recipe-type'].includes(value.kind)) {
            write(value, 'reason', reason);
            write(value, 'kind', 'unknown');
        }
    }

    function speculate(body) {
        journals.push([]);
        let value, thrown = false;
        try { value = body(); }
        catch (error) {
            if (!(error instanceof Abrupt)) throw error;
            thrown = true;
        }
        const entries = journals.pop();
        for (const { target, key, had, previous } of [...entries].reverse()) {
            if (target instanceof Map) had ? target.set(key, previous) : target.delete(key);
            else if (had) target[key] = previous;
            else delete target[key];
        }
        return { entries, value, thrown };
    }

    function merge(results) {
        const reason = '在未確認的執行路徑中被修改';
        for (const { target, key, kind, had } of results.flatMap(result => result.entries)) {
            if (kind === 'local' && !had) continue;
            if (target instanceof Map) {
                poison(target.get(key), reason);
                write(target, key, unknown(reason), kind);
            } else if (isStackValue(target) || target.kind === 'recipe-type') poison(target, reason);
            else if (key === 'problem') write(target, key, reason);
            else if (key !== 'kind' && key !== 'reason') write(target, key, unknown(reason), kind);
            else poison(target, reason);
        }
    }

    function branches(frame, reason, bodies) {
        const id = ++branchSequence;
        const results = bodies.map((body, arm) => speculate(() => {
            const inner = { ...frame, conditions: [...(frame.conditions || []), { id, arm, reason }] };
            const value = body(inner);
            return { value, maybeReturned: inner.maybeReturned };
        }));
        merge(results);
        const thrown = results.map(result => result.thrown);
        const returned = results.map(result => !result.thrown && (result.value.value !== undefined || Boolean(result.value.maybeReturned)));
        const finished = results.map(result => !result.thrown && result.value.value !== undefined);
        if (thrown.every(Boolean)) throw new Abrupt();
        const survivor = results.findIndex((result, arm) => !thrown[arm] && !finished[arm]);
        if (survivor < 0) return unknown('未確認分支的回傳值');
        if (thrown.some(Boolean)) ambient.push({ id, arm: survivor, reason });
        if (returned.some(Boolean)) {
            frame.conditions = [...(frame.conditions || []), { id, arm: survivor, reason }];
            frame.maybeReturned = true;
        }
        return undefined;
    }

    function findField(cls, name) {
        const seen = new Set();
        for (let holder = cls; holder && !seen.has(holder); holder = classOf(shortType(holder.extends))) {
            seen.add(holder);
            const field = holder.fields.find(value => value.name === name);
            if (field) return { field, holder };
        }
        return null;
    }

    function fieldSlot({ field, holder }, frame) {
        return !field.isStatic && frame?.self ? { map: frame.self.fields, key: field.name }
            : { map: statics, key: holder.package + '.' + holder.name + '.' + field.name };
    }

    function readField(found, frame) {
        const { field, holder } = found;
        const { map, key } = fieldSlot(found, frame);
        if (map.has(key)) return map.get(key);
        if (field.value === null) return unknown('未知欄位 ' + holder.name + '.' + field.name);
        const suspended = journals.splice(0), reachable = ambient.length;
        try {
            map.set(key, unknown('欄位循環 ' + field.name));
            let value = evaluate(field.value, { cls: holder, vars: new Map(), types: new Map(), depth: 0, self: map === statics ? null : frame.self });
            if (value?.kind === 'recipe-type') value = { ...value, constant: field.name, namespace: addon.get(holder.name) === holder ? profile.providerId : 'slimefun5' };
            map.set(key, value);
            return value;
        } finally {
            journals.push(...suspended);
            ambient.length = reachable;
        }
    }

    function lookupName(name, frame) {
        const parts = name.split('.');
        const member = parts.at(-1), owner = parts.at(-2);
        if (!owner || owner === 'this') {
            const found = findField(frame.cls, member);
            if (found) return { found };
            if (owner) return {};
            const holders = (frame.cls?.staticImports || []).map(value => value.split('.').slice(-2))
                .filter(([type, imported]) => (imported === member || imported === '*') && findField(classOf(type), member));
            return holders.length === 1 ? { found: findField(classOf(holders[0][0]), member), isImported: true } : {};
        }
        const holder = owner === 'RecipeType' || owner === 'SlimefunItems' ? core.get(owner) : classOf(owner);
        return { found: holder ? findField(holder, member) : null, holder, owner, member };
    }

    function material(name) {
        const id = 'minecraft:' + name.toLowerCase();
        if (profile.materialTable && !materials?.has(id)) return unknown('材料未在版本表中確認：' + id);
        return { kind: 'item', id, qty: 1, material: true };
    }

    function reference(name, frame) {
        if (frame.vars.has(name)) return frame.vars.get(name);
        if (name === 'this') return frame.self || { kind: 'plugin' };
        const parts = name.split('.');
        const member = parts.at(-1), owner = parts.at(-2);
        if (owner === 'XMaterial' || owner === 'Material') return material(member);
        if (owner && frame.vars.has(owner)) return frame.vars.get(owner)?.fields?.get(member) ?? unknown('未追蹤的物件欄位 ' + member);
        const { found, holder, isImported } = lookupName(name, frame);
        if (owner === 'this') return found ? readField(found, frame) : unknown('未追蹤的物件欄位 ' + member);
        if (owner === 'SlimefunItems' && !core.has(owner)) return unknown('缺少核心 SlimefunItems');
        if (found && owner && owner !== 'RecipeType' && owner !== 'SlimefunItems' && shortType(found.field.type) === holder.name)
            return { kind: 'enum', name: owner + '.' + member };
        if (found) return readField(found, owner || isImported ? { ...frame, self: null } : frame);
        if (/^[A-Z]/.test(owner || '') && /^[A-Z0-9_]+$/.test(member)) return { kind: 'enum', name: owner + '.' + member };
        return unknown('未知名稱 ' + name);
    }

    function staticType(node, frame) {
        if (!node) return null;
        switch (node.kind) {
            case 'literal': return types.literal(node.literalType);
            case 'cast': case 'new': return node.type;
            case 'array': return node.type && node.type !== 'null' ? node.type + '[]' : null;
            case 'ref': {
                if (frame.types.has(node.name)) return frame.types.get(node.name);
                if (node.name === 'this') return frame.cls?.name || null;
                const owner = node.name.split('.').at(-2);
                if (owner === 'XMaterial' || owner === 'Material') return owner;
                return lookupName(node.name, frame).found?.field.type || null;
            }
            case 'call': {
                const receiver = node.receiver?.kind === 'ref' ? node.receiver.name : null;
                const qualified = receiver ? receiver + '.' + node.name : node.name;
                if (qualified === 'MaterialCompat.safe') return 'Material';
                if (qualified === 'CustomItemStack.create' || node.name === 'item' && !node.args.length) return 'ItemStack';
                const cls = !node.receiver ? frame.cls : receiver && addon.get(receiver);
                const returns = [...new Set(methodsNamed(cls, node.name).map(method => method.returns))];
                return returns.length === 1 ? returns[0] : null;
            }
            case 'binary': {
                const sides = [staticType(node.left, frame), staticType(node.right, frame)];
                if (/EQUAL|LESS|GREATER|CONDITIONAL/.test(node.operator)) return 'boolean';
                if (node.operator === 'PLUS' && sides.includes('String')) return 'String';
                return sides.every(side => side === 'int') ? 'int' : null;
            }
            default: return null;
        }
    }

    function methodsNamed(cls, name) {
        const found = [], signatures = new Set(), seen = new Set();
        for (let owner = cls; owner && !seen.has(owner); owner = classOf(shortType(owner.extends))) {
            seen.add(owner);
            for (const method of owner.methods.filter(value => value.name === name)) {
                const signature = method.params.map(param => shortType(param.type)).join(',');
                if (!signatures.has(signature)) found.push({ ...method, owner, signature });
                signatures.add(signature);
            }
        }
        return found;
    }

    function isStackClass(cls) {
        const seen = new Set();
        for (let value = cls; value && !seen.has(value); value = classOf(shortType(value.extends))) {
            if (shortType(value.extends) === 'SlimefunItemStack') return true;
            seen.add(value);
        }
        return false;
    }

    function isItemClass(cls) {
        const seen = new Set();
        for (let value = cls; value && !seen.has(value); value = classOf(shortType(value.extends))) {
            if (value.name === 'SlimefunItem') return true;
            seen.add(value);
        }
        return false;
    }

    const newObject = (type, args) => ({ kind: 'object', type, args, chain: [], spec: null, problem: null, registered: false, fields: new Map() });

    function construct(type, args, argTypes, frame) {
        const name = shortType(type);
        if (name === 'ItemStack') {
            const [base, qty = 1] = args;
            if (!isStackValue(base)) return unknown(base?.reason || 'ItemStack 材料未確認', base?.reference);
            return positive(qty) ? { kind: 'item', id: base.id, qty } : unknown('數量未確認');
        }
        if (name === 'SlimefunItemStack' && args[0]?.kind === 'stack') {
            const qty = args.length > 1 ? args[1] : args[0].qty;
            return positive(qty) ? { kind: 'stack', id: args[0].id, qty } : unknown('數量未確認');
        }
        if (name === 'SlimefunItemStack') return typeof args[0] === 'string' && /^[A-Z0-9_]+$/.test(args[0])
            ? { kind: 'stack', id: 'slimefun:' + args[0], qty: 1 } : unknown(args[0]?.reason || 'Slimefun ID 未確認');
        if (name === 'RecipeType') {
            const icon = args.find(value => value?.kind === 'stack');
            return { kind: 'recipe-type', constant: null, machineId: icon?.id || null };
        }
        const cls = classOf(name);
        if (!cls) return { kind: 'opaque', type: name, args };
        const object = newObject(name, args);
        if (isStackClass(cls)) {
            initialise(object, cls, args, argTypes, frame);
            if (object.problem) return unknown(object.problem);
            return object.spec?.stack || unknown('Slimefun ID 未確認');
        }
        if (isItemClass(cls)) initialise(object, cls, args, argTypes, frame);
        return object;
    }

    function initialise(object, cls, args, argTypes, frame) {
        const depth = frame.depth + 1;
        object.chain.push({ type: cls.name, file: cls.file });
        if (depth > 20) { write(object, 'problem', '建構子鏈過深'); return; }
        if (cls.name === 'MultiBlockMachine') {
            object.multiblock = true;
            object.spec = { stack: args.find(value => value?.kind === 'stack'), layout: args.find(value => value?.kind === 'array') };
            return;
        }
        if (cls.name === 'SlimefunItem') {
            write(object, 'spec', { stack: args[1], recipeType: args[2], slots: args[3], output: args[4] ?? null });
            if (!['array', 'unknown'].includes(args[3]?.kind)) write(object, 'problem', 'SlimefunItem 建構子參數無法確認');
            return;
        }
        const chosen = types.resolve(cls.constructors, argTypes);
        if (!chosen) { write(object, 'problem', '建構子無法唯一確認：' + cls.name); return; }
        const inner = { cls, ...bind(chosen, args), self: object, depth, constructing: cls, conditions: frame.conditions };
        const [first] = chosen.method.body;
        const delegates = first?.kind === 'expr' && first.expr?.kind === 'call' && ['super', 'this'].includes(first.expr.name) && !first.expr.receiver;
        const parent = addon.get(shortType(cls.extends));
        if (!delegates && parent && isItemClass(parent)) initialise(object, parent, [], [], inner);
        run(chosen.method.body, inner);
    }

    function bind({ method, expand }, args) {
        const params = method.params;
        const values = expand ? [...args.slice(0, params.length - 1), { kind: 'array', values: args.slice(params.length - 1) }] : args;
        return { vars: new Map(params.map((param, index) => [param.name, values[index]])),
            types: new Map(params.map(param => [param.name, param.type])) };
    }

    function methodEffects(cls, name, seen = new Set()) {
        for (const method of methodsNamed(cls, name)) {
            const key = method.owner.file + ':' + method.line;
            if (seen.has(key)) continue;
            seen.add(key);
            const frame = { cls: method.owner, vars: new Map(), types: new Map(), self: null, depth: 0 };
            const visit = statements => {
                for (const statement of statements || []) {
                    disturb(statement.refs, statement.assigned, frame);
                    for (const call of statement.calls || []) if (!call.includes('.')) methodEffects(method.owner, call, seen);
                    for (const nested of [statement.then, statement.otherwise, statement.block, statement.finalizer, ...statement.catches || []]) visit(nested);
                }
            };
            visit(method.body);
        }
    }

    function taint(name, frame, reason) {
        const base = name.replace(/\[.*$/, '');
        if (frame.vars.has(base)) {
            poison(frame.vars.get(base), reason, true);
            write(frame.vars, base, unknown(reason), 'local');
            return;
        }
        const { found } = lookupName(base, frame);
        if (!found) return;
        poison(readField(found, frame), reason, true);
        const { map, key } = fieldSlot(found, frame);
        write(map, key, unknown(reason));
    }

    function disturb(refs, assigned, frame, reason = '在未展開的結構中被使用') {
        for (const name of assigned || []) taint(name, frame, reason);
        for (const name of refs || []) {
            if (frame.vars.has(name)) poison(frame.vars.get(name), reason, true);
            else {
                const { found } = lookupName(name, frame);
                if (found && !name.startsWith('RecipeType.')) poison(readField(found, frame), reason, true);
            }
        }
    }

    function assign(target, value, frame) {
        if (target.includes('[')) { taint(target, frame, '陣列元素被無法追蹤的方式修改'); return; }
        if (frame.vars.has(target)) { write(frame.vars, target, value, 'local'); return; }
        const split = target.lastIndexOf('.');
        const owner = target.slice(0, split);
        if (split >= 0 && frame.vars.has(owner)) {
            const holder = frame.vars.get(owner);
            if (holder?.fields) write(holder.fields, target.slice(split + 1), value);
            return;
        }
        const { found } = lookupName(target, frame);
        if (!found) return;
        const { map, key } = fieldSlot(found, frame);
        write(map, key, value);
    }

    function invoke(cls, name, args, argTypes, frame, self = frame.self) {
        const candidates = methodsNamed(cls, name);
        let chosen = frame.depth > 20 ? null : types.resolve(candidates, argTypes);
        if (!chosen) {
            if (candidates.length) report('UNSUPPORTED', 'UNEXPANDED_CALL', '無法唯一確認方法，內容未展開：' + cls.name + '.' + name,
                { source: { file: frame.cls?.file, line: frame.line } });
            for (const value of args) poison(value, '傳入未展開的方法 ' + name);
            methodEffects(cls, name);
            return unknown('無法唯一確認方法 ' + cls.name + '.' + name);
        }
        const runtime = self && !chosen.method.isStatic ? classOf(shortType(self.type)) : null;
        const dispatched = runtime && methodsNamed(runtime, name).find(method => method.signature === chosen.method.signature);
        if (dispatched) chosen = { ...chosen, method: dispatched };
        const method = chosen.method;
        const inner = { cls: method.owner, ...bind(chosen, args), self: method.isStatic ? null : self, depth: frame.depth + 1,
            conditions: frame.conditions };
        const result = run(method.body, inner);
        if (inner.maybeReturned && method.returns !== 'void') return unknown('回傳值取決於未確認的路徑');
        return result === undefined ? null : result;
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
        if (!id) {
            report('UNSUPPORTED', 'REGISTRATION_UNRESOLVED', object.problem || object.spec.stack?.reason || 'Slimefun ID 未確認',
                { source: { file, line }, type: object.type });
            return;
        }
        write(object, 'registered', true);
        events.push({ id, object, source: { file, line }, conditions: current(frame) });
    }

    function setRecipeField(object, setter, value) {
        const field = recipeSetters[setter];
        if (field === 'slots') {
            if (value?.kind === 'array' && value.values.length === 9) write(object.spec, field, value);
            else write(object.spec, field, unknown(value?.reason || 'setRecipe 參數不是九格陣列'));
        } else if (field === 'recipeType') write(object.spec, field, value?.kind === 'recipe-type' ? value : unknown(value?.reason || 'RecipeType 未確認'));
        else write(object.spec, field, isStackValue(value) ? value : unknown(value?.reason || 'Recipe Output 未確認'));
        return unknown('recipe setter 沒有回傳值');
    }

    function unsupported(node, args, frame, qualified) {
        if (!readOnlyCalls.has(qualified)) for (const value of args)
            if (value?.kind !== 'object') poison(value, '傳入未支援的呼叫 ' + qualified);
        if (mutatorName.test(node.name) && node.receiver && !isKnownReceiver(node.receiver, frame)) disturb(frame.refs, [], frame);
        return unknown('未支援的呼叫 ' + node.name);
    }

    const isKnownReceiver = (receiver, frame) => receiver.kind === 'ref' && frame.vars.has(receiver.name) && known(frame.vars.get(receiver.name));

    function call(node, frame) {
        const receiverName = node.receiver?.kind === 'ref' ? node.receiver.name : null;
        const qualified = receiverName ? receiverName + '.' + node.name : node.name;
        if (profile.identityCalls.includes(qualified)) return evaluate(node.args[0], frame);
        if (!node.args.length && profile.configDefaults && Object.hasOwn(profile.configDefaults, node.name)) return profile.configDefaults[node.name];
        const argTypes = node.args.map(arg => staticType(arg, frame));
        const args = node.args.map(arg => evaluate(arg, frame));
        if (node.name === 'super' || (node.name === 'this' && !node.receiver)) {
            const parent = shortType(frame.constructing?.extends);
            const target = node.name === 'super' ? classOf(parent) : frame.constructing;
            if (node.name === 'super' && parent === 'SlimefunItemStack')
                write(frame.self, 'spec', { stack: construct('SlimefunItemStack', args, argTypes, frame) });
            else if (target) initialise(frame.self, target, args, argTypes, frame);
            else if (frame.self) write(frame.self, 'problem', '找不到父類別');
            return null;
        }
        if (profile.itemLookups.includes(node.name) && args.length === 1) {
            if (typeof args[0] !== 'string') return unknown('物品查詢 ID 未確認');
            const id = 'slimefun:' + args[0];
            const path = current(frame);
            const present = coreIds.has(id) || events.some(event => event.id === id &&
                event.conditions.every(tag => path.some(other => other.id === tag.id && other.arm === tag.arm)));
            lookups.push({ id, present, source: { file: frame.cls.file, line: frame.line } });
            return present ? { kind: 'item', id, qty: 1 } : unknown('查詢時尚未確認註冊：' + id, id);
        }
        if (qualified === 'CustomItemStack.create') return isStackValue(args[0]) ? { kind: 'item', id: args[0].id, qty: 1 }
            : unknown(args[0]?.reason || '圖示材料未確認');
        if (node.name === 'getState' && !node.receiver && frame.self)
            return frame.self.registered === false ? { kind: 'enum', name: 'ItemState.UNREGISTERED' } : unknown('物品狀態未確認');
        if (node.name === 'isAtLeast' && (node.receiver?.name === 'getMinecraftVersion' || /version/i.test(receiverName || ''))) {
            const constant = node.args[0]?.name || '';
            const target = /MINECRAFT_(\d+)_(\d+)$/.exec(constant);
            if (!target || !minecraftVersion) return unknown('版本條件：' + (constant || '未知'));
            const [major, minor] = minecraftVersion.split('.').map(Number);
            return major > Number(target[1]) || (major === Number(target[1]) && minor >= Number(target[2]));
        }
        if (!node.receiver) {
            if (recipeSetters[node.name] && frame.self?.spec) return setRecipeField(frame.self, node.name, args[0]);
            if (methodsNamed(frame.cls, node.name).some(({ owner }) => owner === frame.cls || addon.get(owner.name) === owner))
                return invoke(frame.cls, node.name, args, argTypes, frame);
            const imported = (frame.cls.staticImports || []).map(value => value.split('.').slice(-2))
                .find(([owner, member]) => addon.has(owner) && (member === node.name || member === '*' && methodsNamed(addon.get(owner), node.name).length));
            return imported ? invoke(addon.get(imported[0]), node.name, args, argTypes, frame, null) : unsupported(node, args, frame, qualified);
        }
        if (receiverName && !frame.vars.has(receiverName) && addon.has(receiverName) && !findField(frame.cls, receiverName)) {
            if (node.name === 'register') visited.add(frame.cls.file + ':' + frame.line);
            return invoke(addon.get(receiverName), node.name, args, argTypes, frame, null);
        }
        const target = evaluate(node.receiver, frame);
        if (node.name === 'register') {
            register(target, frame, frame.line);
            return null;
        }
        if (node.name === 'item' && !args.length && !known(target)) return target;
        if (typeof target === 'string') {
            if (node.name === 'toUpperCase') return target.toUpperCase();
            if (node.name === 'replace' && args.every(value => typeof value === 'string')) return target.split(args[0]).join(args[1]);
        }
        if (node.name === 'item' && !args.length && isStackValue(target)) return { kind: 'item', id: target.id, qty: target.qty };
        if (node.name === 'clone' && !args.length && isStackValue(target)) return { ...target };
        if (node.name === 'clone' && !args.length && target?.kind === 'array') return { ...target, values: [...target.values] };
        if (isStackValue(target)) {
            if (node.name === 'setAmount' && positive(args[0])) write(target, 'qty', args[0]);
            else if (mutatorName.test(node.name)) poison(target, '物品被未支援的方法修改：' + node.name);
            else return unsupported(node, args, frame, qualified);
            return null;
        }
        if (target?.kind === 'object') {
            if (profile.fluentSetters.includes(node.name)) return target;
            if (recipeSetters[node.name] && target.spec) return setRecipeField(target, node.name, args[0]);
            const cls = classOf(shortType(target.type));
            if (methodsNamed(cls, node.name).length) return invoke(cls, node.name, args, argTypes, frame, target);
        }
        if (node.name === 'add' && args[0]?.kind === 'object' && args[0].type === profile.harvestRecord?.type) {
            const [first] = args[0].args;
            const stored = args[0].args.some(value => value?.kind === 'enum' && value.name.endsWith('.' + profile.harvestRecord.storedItemType));
            if (stored && isStackValue(first)) harvests.push({ id: first.id, conditions: current(frame),
                source: { file: frame.cls.file, line: frame.line } });
            return null;
        }
        return unsupported(node, args, frame, qualified);
    }

    function evaluate(node, frame) {
        if (!node) return null;
        switch (node.kind) {
            case 'literal': return node.value;
            case 'ref': return reference(node.name, frame);
            case 'cast': return evaluate(node.value, frame);
            case 'array': return node.values ? { kind: 'array', values: node.values.map(value => evaluate(value, frame)) }
                : unknown('只宣告長度的陣列內容未追蹤');
            case 'new': {
                const argTypes = node.args.map(arg => staticType(arg, frame));
                const value = construct(node.type, node.args.map(arg => evaluate(arg, frame)), argTypes, frame);
                if (node.anonymous && value?.kind === 'object') write(value, 'problem', '匿名子類別可能改變註冊語意');
                return value;
            }
            case 'call': return call(node, frame);
            case 'assignment': {
                const value = evaluate(node.value, frame);
                assign(node.target, value, frame);
                return value;
            }
            case 'conditional': {
                const condition = evaluate(node.condition, frame);
                if (condition === true || condition === false) return evaluate(condition ? node.whenTrue : node.whenFalse, frame);
                branches(frame, condition?.reason || '未確認條件', [node.whenTrue, node.whenFalse]
                    .map(part => inner => { evaluate(part, inner); }));
                return unknown('未確認的條件運算式');
            }
            case 'binary': {
                const left = evaluate(node.left, frame);
                if (/^CONDITIONAL_(AND|OR)$/.test(node.operator)) {
                    const stop = node.operator.endsWith('OR');
                    if (left === stop) return stop;
                    if (left === !stop) return evaluate(node.right, frame);
                    branches(frame, left?.reason || '未確認條件', [inner => { evaluate(node.right, inner); }, () => {}]);
                    return unknown(left?.reason || '未確認條件');
                }
                const right = evaluate(node.right, frame);
                if (!known(left) || !known(right)) return unknown(left?.reason || right?.reason);
                if (node.operator === 'PLUS' && (typeof left === 'string' || typeof right === 'string')) {
                    return [left, right].every(value => ['string', 'number', 'boolean'].includes(typeof value))
                        ? String(left) + String(right) : unknown('未支援的字串串接');
                }
                const comparable = value => value === null || typeof value !== 'object';
                if (left?.kind === 'enum' && right?.kind === 'enum' && /EQUAL_TO$/.test(node.operator))
                    return (left.name === right.name) === (node.operator === 'EQUAL_TO');
                if ((node.operator === 'EQUAL_TO' || node.operator === 'NOT_EQUAL_TO') && (left === null || right === null || (comparable(left) && comparable(right))))
                    return (left === right) === (node.operator === 'EQUAL_TO');
                if ([left, right].every(value => Number.isInteger(value))) {
                    const compare = { LESS_THAN: left < right, LESS_THAN_EQUAL: left <= right,
                        GREATER_THAN: left > right, GREATER_THAN_EQUAL: left >= right }[node.operator];
                    if (compare !== undefined) return compare;
                    const value = { PLUS: left + right, MINUS: left - right, MULTIPLY: left * right }[node.operator];
                    if (value !== undefined && (value | 0) === value) return value;
                }
                return unknown('未支援的運算 ' + node.operator);
            }
            default: return unknown('未支援的語法 ' + (node.syntax || node.kind));
        }
    }

    function run(statements, frame) {
        for (const statement of statements) {
            frame.line = statement.line;
            frame.refs = statement.refs;
            if (statement.kind === 'expr') {
                if (statement.expr?.kind === 'unsupported') for (const target of statement.assigned || []) taint(target, frame, '被未支援的賦值修改');
                evaluate(statement.expr, frame);
            } else if (statement.kind === 'var') {
                const type = statement.type && statement.type !== 'var' ? statement.type : staticType(statement.value, frame);
                write(frame.vars, statement.name, evaluate(statement.value, frame), 'local');
                frame.types.set(statement.name, type);
            } else if (statement.kind === 'arrayset') {
                const array = evaluate(statement.array, frame), index = evaluate(statement.index, frame), value = evaluate(statement.value, frame);
                if (array?.kind !== 'array') continue;
                if (Number.isInteger(index) && index >= 0 && index < array.values.length) write(array.values, index, value);
                else poison(array, '陣列索引未確認');
            } else if (statement.kind === 'return') return evaluate(statement.value, frame);
            else if (statement.kind === 'throw') throw new Abrupt();
            else if (statement.kind === 'if') {
                const condition = evaluate(statement.condition, frame);
                const result = condition === true || condition === false
                    ? run(condition ? statement.then : statement.otherwise, frame)
                    : branches(frame, condition?.reason || '未確認條件',
                        [statement.then, statement.otherwise].map(body => inner => run(body, inner)));
                if (result !== undefined) return result;
            } else if (statement.kind === 'try') {
                let result, pending;
                try {
                    result = statement.catches.length ? branches(frame, 'try/catch 的例外路徑未確認',
                        [statement.block, ...statement.catches].map(body => inner => run(body, inner))) : run(statement.block, frame);
                } catch (error) { pending = error; }
                const final = run(statement.finalizer, frame);
                if (final !== undefined) return final;
                if (pending) throw pending;
                if (result !== undefined) return result;
            } else if (statement.kind === 'other') {
                disturb(statement.refs, statement.assigned, frame, '在未展開的結構中被使用：' + statement.syntax);
                for (const name of statement.calls || []) {
                    const [first, second] = name.split('.');
                    if (!second) methodEffects(frame.cls, first);
                    else if (addon.has(first)) methodEffects(addon.get(first), second);
                }
                if (statement.syntax !== 'LAMBDA') {
                    if (statement.throws) ambient.push({ id: ++branchSequence, arm: 0, reason: statement.syntax + ' 可能拋出例外' });
                    if (statement.returns) {
                        frame.conditions = [...(frame.conditions || []), { id: ++branchSequence, arm: 0, reason: statement.syntax + ' 可能提早返回' }];
                        frame.maybeReturned = true;
                    }
                }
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
    const coreItems = core.get('SlimefunItems');
    const coreIds = new Set();
    for (const field of coreItems?.fields || []) {
        const value = readField({ field, holder: coreItems });
        if (value?.kind === 'stack') coreIds.add(value.id);
    }
    try { invoke(entry, profile.entry.method, [], [], { depth: 0, vars: new Map(), types: new Map() }, null); }
    catch (error) {
        if (!(error instanceof Abrupt)) throw error;
        report('ERROR', 'ABRUPT_TERMINATION', '進入點以例外結束，之後的註冊不會執行', { source: { file: entry.file } });
    }
    for (const cls of ast.classes) for (const line of cls.registrationLines)
        if (!visited.has(cls.file + ':' + line)) report('UNSUPPORTED', 'UNVISITED_REGISTRATION', '註冊呼叫沒有被進入點走到', { source: { file: cls.file, line } });

    for (const cls of ast.classes) if (cls.processingLines.length)
        report('UNSUPPORTED', 'PROCESSING_NOT_EXTRACTED', '機器加工配方尚未抽取：' + cls.name + '（' + cls.processingLines.length + ' 處）',
            { source: { file: cls.file, line: cls.processingLines[0] } });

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

    const groups = new Map();
    for (const event of events) groups.set(event.id, [...(groups.get(event.id) || []), event]);
    const confirmed = new Map(), conditionalIds = new Set(), duplicateIds = new Set();
    for (const [id, group] of groups) {
        const [event] = group;
        const location = event.source;
        const owner = coreIds.has(id) ? 'slimefun5' : foreignIds.get(id);
        if (owner) {
            report('ERROR', 'PROVIDER_ID_COLLISION', 'Addon 物品 ID 與 ' + owner + ' 相同，不自動合併也不產生候選',
                { itemId: id, provider: owner, source: location });
            continue;
        }
        const item = itemFor(id);
        item.provider = profile.providerId;
        item.registration = { type: event.object.type, source: location };
        if (group.some((left, index) => group.slice(index + 1).some(right => !exclusive(left.conditions, right.conditions)))) {
            duplicateIds.add(id);
            item.acquisition.push('UNRESOLVED');
            report('ERROR', 'DUPLICATE_ID', '同一 Addon 重複註冊物品', { itemId: id, source: group[1].source });
        } else if (group.length > 1 || event.conditions.length) {
            conditionalIds.add(id);
            item.acquisition.push('CONDITIONAL');
            report('REVIEW', 'CONDITIONAL_REGISTRATION', '註冊條件未確認：' +
                [...new Set(group.flatMap(value => value.conditions.map(tag => tag.reason)))].join('；'), { itemId: id, source: location });
        } else confirmed.set(id, event);
    }

    const origin = id => id.startsWith('minecraft:') ? 'minecraft' : coreIds.has(id) ? 'slimefun5'
        : confirmed.has(id) ? profile.providerId : null;
    const references = new Map();
    for (const [id, { object, source: location }] of confirmed) {
        const item = items.get(id);
        const fail = (code, message) => {
            item.acquisition.push('UNRESOLVED');
            report('UNSUPPORTED', code, message, { itemId: id, source: location });
        };
        const unresolved = (target, message) => {
            references.set(target, null);
            report('REVIEW', 'UNRESOLVED_REFERENCE', message, { itemId: id, reference: target });
            fail('INGREDIENT_UNRESOLVED', message);
        };
        if (object.problem) { fail('REGISTRATION_UNRESOLVED', object.problem); continue; }
        if (object.multiblock) { item.acquisition.push('MULTIBLOCK_STRUCTURE'); continue; }
        const { recipeType, slots, output } = object.spec;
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
        const values = slots?.kind === 'array' ? slots.values : null;
        if (!external) {
            if (values?.length !== 9) { fail('INGREDIENT_UNRESOLVED', slots?.reason || '配方不是九格陣列'); continue; }
            const bad = values.find(value => value !== null && !(isStackValue(value) && positive(value.qty)));
            if (bad !== undefined) {
                if (bad?.reference) unresolved(bad.reference, bad.reason);
                else fail('INGREDIENT_UNRESOLVED', bad?.reason || '存在無法確認的材料');
                continue;
            }
            const missing = values.find(value => value && !origin(value.id));
            if (missing) { unresolved(missing.id, '材料沒有已確認的來源：' + missing.id); continue; }
        }
        const product = output ?? object.spec.stack;
        if (!isStackValue(product) || !positive(product.qty)) { fail('OUTPUT_UNRESOLVED', product?.reason || 'Recipe Output 未確認'); continue; }
        const owner = origin(product.id);
        if (!owner) { fail('OUTPUT_UNRESOLVED', '產物沒有已確認的來源：' + product.id); continue; }
        const ingredients = [];
        for (const slot of external ? [] : values.filter(Boolean)) {
            const existing = ingredients.find(value => value.id === slot.id);
            if (existing) existing.qty += slot.qty;
            else ingredients.push({ kind: 'item', id: slot.id, qty: slot.qty });
        }
        if (!external && !ingredients.length) { fail('EMPTY_RECIPE', '非外部取得的配方沒有材料'); continue; }
        const slotRefs = (values || []).map(value => isStackValue(value) ? { kind: 'item', id: value.id, qty: value.qty } : null);
        const recipe = { sourceType: recipeType.constant, sourceTypeProvider: addonType ? profile.providerId : 'slimefun5',
            recipeProvider: profile.providerId, section: null,
            machineId: external ? null : rule.machineId, recipeKind: external ? 'external' : 'registration', layout: 'unknown',
            output: product.qty, ingredients, slots: slotRefs, status: external ? 'SPECIAL' : 'REVIEW',
            warnings: [external ? '特殊取得資訊不可視為消耗材料；需人工解析取得語意' : '配方 layout 語意待人工確認；保留原始 slots'],
            source: { repository: source.repository, commit: source.commit, ...location } };
        const target = itemFor(product.id);
        if (product.id !== id) {
            recipe.registeredBy = id;
            recipe.warnings.push('產物屬於其他身分，由 ' + id + ' 的註冊提供');
            item.acquisition.push('CONVERSION_SOURCE');
            if (owner !== profile.providerId) { target.provider = owner; target.foreignIdentity = true; }
            report('REVIEW', 'CROSS_IDENTITY_OUTPUT', '配方產物不是註冊物品本身', { itemId: id, output: product.id, source: location });
        }
        recipe.recipeId = 'recipe-' + hash({ provider: profile.providerId, itemId: target.id, sourceTypeProvider: recipe.sourceTypeProvider,
            sourceType: recipe.sourceType, machineId: recipe.machineId, registeredBy: id, output: recipe.output, ingredients,
            slots: slotRefs }).slice(0, 24);
        recipe.proof = { level: 'STATIC_SOURCE', fingerprint: hash(recipe) };
        target.recipes.push(recipe);
        target.acquisition.push(external ? rule.acquisition : 'STATIC_RECIPE');
        for (const slot of ingredients) references.set(slot.id, origin(slot.id));
    }
    for (const harvest of harvests) {
        if (harvest.conditions.length || !origin(harvest.id)) continue;
        const item = itemFor(harvest.id);
        item.acquisition.push('WORLD_HARVEST');
        item.harvestSource = harvest.source;
    }
    for (const lookup of lookups) if (!lookup.present)
        report('REVIEW', 'FORWARD_REFERENCE', '查詢物品時尚未確認註冊，執行時該格可能為空', { reference: lookup.id, source: lookup.source });
    for (const item of items.values()) {
        item.acquisition = [...new Set(item.acquisition)].sort();
        if (!item.name && item.id.startsWith('slimefun:')) item.warnings.push('缺少可確認的顯示名稱');
        if (!item.provider) item.provider = origin(item.id);
    }
    const sorted = [...items.values()].sort((a, b) => a.id < b.id ? -1 : 1);
    const blocking = [...new Set(diagnostics.filter(value => value.status !== 'REVIEW').map(value => value.code))].sort();
    return { schema: 'OB-SF Normalized Recipe V1', schemaVersion: 1, adapter: 'slimefun-addon-java-v1', provider_id: profile.providerId,
        source, items: sorted, diagnostics,
        completeness: { complete: !blocking.length, blocking },
        registrationFunnel: { callSites: ast.classes.reduce((sum, cls) => sum + cls.registrationLines.length, 0),
            observedEvents: events.length, confirmed: confirmed.size, conditional: conditionalIds.size, duplicate: duplicateIds.size,
            unresolved: diagnostics.filter(value => value.code === 'REGISTRATION_UNRESOLVED').length,
            foreignIdentities: sorted.filter(item => item.foreignIdentity).length },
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
        registrationFunnel: registry.registrationFunnel, completeness: registry.completeness,
        diagnostics: tally(registry.diagnostics.map(value => value.code)) };
}

module.exports = { normalizeAddon, coverageOf };
