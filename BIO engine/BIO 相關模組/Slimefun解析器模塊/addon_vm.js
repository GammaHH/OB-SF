'use strict';

const STEP_LIMIT = 3_000_000;
const CORE_PACKAGE = 'io.github.thebusybiscuit.slimefun5';

class Dbl { constructor(value) { this.value = value; } }
class Unknown { constructor(reason) { this.reason = reason; } }
class Signal { constructor(type, value) { this.type = type; this.value = value; } }
class JavaThrow extends Error {
    constructor(why, type = null) { super(why); this.type = type; }
}

const THROWABLE_PARENTS = Object.freeze({
    Exception: 'Throwable', Error: 'Throwable', RuntimeException: 'Exception', ReflectiveOperationException: 'Exception', IOException: 'Exception', CloneNotSupportedException: 'Exception',
    ClassNotFoundException: 'ReflectiveOperationException', NoSuchMethodException: 'ReflectiveOperationException', NoSuchFieldException: 'ReflectiveOperationException',
    IllegalAccessException: 'ReflectiveOperationException', InvocationTargetException: 'ReflectiveOperationException', InstantiationException: 'ReflectiveOperationException',
    IllegalArgumentException: 'RuntimeException', IllegalStateException: 'RuntimeException', NullPointerException: 'RuntimeException', ArithmeticException: 'RuntimeException',
    ClassCastException: 'RuntimeException', UnsupportedOperationException: 'RuntimeException', IndexOutOfBoundsException: 'RuntimeException', NoSuchElementException: 'RuntimeException',
    ConcurrentModificationException: 'RuntimeException', NumberFormatException: 'IllegalArgumentException', ArrayIndexOutOfBoundsException: 'IndexOutOfBoundsException',
    StringIndexOutOfBoundsException: 'IndexOutOfBoundsException', LinkageError: 'Error', NoClassDefFoundError: 'LinkageError', IncompatibleClassChangeError: 'LinkageError',
    NoSuchMethodError: 'IncompatibleClassChangeError', NoSuchFieldError: 'IncompatibleClassChangeError', ExceptionInInitializerError: 'LinkageError', AssertionError: 'Error'
});
let lastThrow = null;

const unknown = reason => new Unknown(reason);
const isUnknown = value => value instanceof Unknown;
const shortType = value => String(value ?? '').replace(/<.*>/g, '').split('.').at(-1);

class Scope {
    constructor(parent = null) { this.parent = parent; this.vars = new Map(); }
    find(name) { for (let scope = this; scope; scope = scope.parent) if (scope.vars.has(name)) return scope; return null; }
}

function expandLombok(cls) {
    const has = (target, ...names) => names.some(name => target.lombok?.includes(name));
    const fields = cls.fields.filter(field => !field.isStatic);
    const read = name => ({ k: 'select', o: { k: 'name', n: 'this' }, n: name });
    const assign = name => ({ k: 'expr', line: cls.line, v: { k: 'assign', target: read(name), v: { k: 'name', n: name } } });
    const param = field => ({ n: field.name, type: field.type, varargs: false });
    const declared = new Set(cls.methods.map(method => method.name));
    const add = (name, params, returns, body, line) => {
        if (!declared.has(name)) cls.methods.push({ name, isStatic: false, params, returns, body, line });
    };
    for (const field of fields) {
        const flag = field.type === 'boolean' && /^is[A-Z]/.test(field.name);
        const suffix = flag ? field.name.slice(2) : field.name[0].toUpperCase() + field.name.slice(1);
        if (has(cls, 'Getter', 'Data') || has(field, 'Getter'))
            add((field.type === 'boolean' ? 'is' : 'get') + suffix, [], field.type, [{ k: 'return', v: read(field.name), line: field.line }], field.line);
        if (has(cls, 'Setter', 'Data') || has(field, 'Setter'))
            add('set' + suffix, [param(field)], 'void', [assign(field.name)], field.line);
    }
    if (has(cls, 'AllArgsConstructor') || (has(cls, 'Builder') && !cls.constructors.length))
        cls.constructors.push({ name: '<init>', isStatic: false, params: fields.map(param), returns: null, body: fields.map(field => assign(field.name)), line: fields[0]?.line });
    if (has(cls, 'NoArgsConstructor') && fields.length) cls.constructors.push({ name: '<init>', isStatic: false, params: [], returns: null, body: [], line: fields[0]?.line });
}

function createVm({ sources, profile, materials, tags, sinks = [], observe = [], stackSizes = null }) {
    const observed = [];
    const dataClasses = new Set(['MachineRecipe', 'MachineFuel']);
    const byName = new Map();
    for (const { layer, name: origin, ast } of sources) {
        if (ast.schema !== 'OB-SF Addon AST X1') throw new Error('不支援的 AST schema');
        if (ast.errors.length) throw new Error('Java 來源解析失敗：' + ast.errors[0]);
        for (const cls of ast.classes) {
            cls.layer = layer;
            cls.origin = origin;
            if (!cls.lombokExpanded) { cls.lombokExpanded = true; expandLombok(cls); }
            byName.set(cls.name, [...(byName.get(cls.name) || []), cls]);
        }
    }
    const rank = { addon: 0, library: 1, dependency: 2, core: 3 };
    function classOf(name, from = null) {
        const simple = shortType(name);
        const candidates = byName.get(simple);
        if (!candidates) return null;
        if (candidates.length === 1) return candidates[0];
        const pick = list => (list.length === 1 ? list[0] : null);
        if (String(name).includes('.')) {
            const owner = String(name).replace(/<.*>/g, '').split('.').slice(0, -1).join('.');
            const exact = pick(candidates.filter(cls => cls.package === owner || cls.outer === owner.split('.').at(-1)));
            if (exact) return exact;
        }
        if (from) {
            const nested = pick(candidates.filter(cls => cls.outer === from.name && cls.file === from.file)) ||
                pick(candidates.filter(cls => cls.file === from.file));
            if (nested) return nested;
        }
        const top = candidates.filter(cls => !cls.outer);
        const best = Math.min(...top.map(cls => rank[cls.layer]));
        const layered = top.filter(cls => rank[cls.layer] === best);
        if (layered.length === 1) return layered[0];
        return pick(layered.filter(cls => cls.package.startsWith(CORE_PACKAGE + '.api') || cls.package === CORE_PACKAGE + '.implementation'));
    }
    const parentOf = cls => (cls?.extends ? classOf(cls.extends, cls) : null);
    function chainOf(cls) {
        const chain = [];
        for (let value = cls; value && !chain.includes(value); value = parentOf(value)) chain.push(value);
        return chain;
    }
    const extendsNamed = (cls, name) => chainOf(cls).some(value => value.name === name || shortType(value.extends) === name);

    const events = [], sinkCalls = [], diagnostics = [], configReads = new Map();
    const visited = new Set(), statics = new Map(), initialising = new Set(), initialised = new Set();
    const itemObjects = new Map();
    let steps = 0, objectSequence = 0;
    const uncertainty = [];
    const stack = [];
    const where = () => { const top = stack.at(-1); return top ? { file: top.cls?.file, line: top.line } : {}; };
    const report = (status, code, message, detail = {}) => diagnostics.push({ status, code, message, source: where(), ...detail });

    const makeObject = (cls, type) => ({ k: 'obj', cls, type: type || cls.name, fields: new Map(), seq: ++objectSequence, chain: [] });
    const item = (id, qty, extra = {}) => ({ k: 'item', id, qty, ...extra });
    const list = values => ({ k: 'list', values });
    const mapValue = () => ({ k: 'map', entries: new Map() });
    const materialOf = name => {
        if (materials && !materials.has('minecraft:' + name.toLowerCase())) return unknown('材料未在版本表中：' + name);
        return { k: 'mat', name: name.toLowerCase() };
    };
    function keyOf(value) {
        if (value === null || typeof value !== 'object') return typeof value + ':' + value;
        if (value.k === 'mat') return 'mat:' + value.name;
        if (value.k === 'enum') return 'enum:' + value.type + '.' + value.name;
        if (value.k === 'obj' && value.enumName) return 'enum:' + value.type + '.' + value.enumName;
        if (!value.seq) value.seq = ++objectSequence;
        return 'ref:' + value.seq;
    }

    function staticField(cls, name) {
        for (const holder of chainOf(cls)) {
            const constant = holder.constants.find(value => value.name === name);
            if (constant) return { holder, constant };
            const field = holder.fields.find(value => value.name === name && value.isStatic);
            if (field) return { holder, field };
        }
        return null;
    }
    const membersOf = (cls, isStatic) => [...cls.fields.filter(field => Boolean(field.isStatic) === isStatic), ...cls.blocks.filter(block => Boolean(block.isStatic) === isStatic)]
        .sort((left, right) => (left.order ?? 0) - (right.order ?? 0));

    const CONSTANT_TYPES = new Set(['int', 'long', 'short', 'byte', 'char', 'float', 'double', 'boolean', 'String']);
    const RUNTIME_NODES = new Set(['call', 'new', 'newarray', 'lambda', 'methodref', 'index', 'assign', 'compound', 'instanceof']);
    function constancy(node, cls, seen = new Set()) {
        const combine = nodes => { const found = nodes.map(value => constancy(value, cls, seen)); return ['RUNTIME', 'UNKNOWN'].find(value => found.includes(value)) || 'CONSTANT'; };
        if (!node) return 'UNKNOWN';
        if (node.k === 'lit') return node.v === null ? 'RUNTIME' : 'CONSTANT';
        if (RUNTIME_NODES.has(node.k)) return 'RUNTIME';
        if (node.k === 'binary') return combine([node.l, node.r]);
        if (node.k === 'cond') return combine([node.c, node.a, node.b]);
        if (node.k === 'unary') return /CREMENT/.test(node.op) ? 'RUNTIME' : combine([node.v]);
        if (node.k === 'cast') return CONSTANT_TYPES.has(shortType(node.type)) ? combine([node.v]) : 'RUNTIME';
        const holder = node.k === 'name' ? cls : node.k === 'select' && node.o?.k === 'name' ? classOf(node.o.n, cls) : null;
        const found = holder && staticField(holder, node.n);
        if (!found?.field || seen.has(found.field)) return 'UNKNOWN';
        if (!found.field.isFinal || !CONSTANT_TYPES.has(shortType(found.field.type))) return 'RUNTIME';
        seen.add(found.field);
        return constancy(found.field.v, found.holder, seen);
    }
    const constantVariables = new Map();
    function isConstantVariable({ holder, field }) {
        if (!field?.isFinal || !field.v || !CONSTANT_TYPES.has(shortType(field.type))) return false;
        if (!constantVariables.has(field)) constantVariables.set(field, constancy(field.v, holder) === 'CONSTANT');
        return constantVariables.get(field);
    }
    function valueBeforeInitialiser(field, cls, maybeFinal) {
        if (maybeFinal && field.v && CONSTANT_TYPES.has(shortType(field.type)) && constancy(field.v, cls) !== 'RUNTIME') return unknown('欄位在初始化前被讀取 ' + cls.name + '.' + field.name);
        return fieldDefault(field.type);
    }

    function initialise(cls, force = false) {
        if (initialised.has(cls)) return;
        const members = membersOf(cls, true);
        if (!force && cls.layer === 'core' && !members.some(member => member.body)) return;
        initialised.add(cls);
        const parent = cls.kind === 'INTERFACE' ? null : parentOf(cls);
        if (parent) initialise(parent);
        const keyFor = field => staticKey({ holder: cls, field });
        const pending = members.filter(member => member.body || (member.v && !statics.has(keyFor(member))));
        for (const field of members) if (!field.body && !statics.has(keyFor(field)) && !isConstantVariable({ holder: cls, field })) statics.set(keyFor(field), valueBeforeInitialiser(field, cls, field.isFinal));
        if (!cls.constants.length && !pending.length) return;
        const frame = { cls, self: null, scope: new Scope(), line: (cls.constants[0] || pending[0]).line };
        stack.push(frame);
        try {
            for (const constant of cls.constants) if (!statics.has(staticKey({ holder: cls, constant }))) evaluateStatic({ holder: cls, constant });
            for (const member of pending) {
                frame.line = member.line;
                if (member.body) scoped(member.body, frame);
                else evaluateStatic({ holder: cls, field: member });
            }
        } catch (error) {
            if (!(error instanceof JavaThrow)) throw error;
            report('ERROR', 'STATIC_INITIALISER_THREW', '靜態初始化拋出例外：' + cls.name + '（' + (lastThrow || error.message) + '）');
            for (const constant of cls.constants) statics.set(staticKey({ holder: cls, constant }), unknown('靜態初始化失敗 ' + cls.name));
            for (const field of members) if (!field.body && !isConstantVariable({ holder: cls, field })) statics.set(keyFor(field), unknown('靜態初始化失敗 ' + cls.name));
        } finally { stack.pop(); }
    }
    function readStatic(found) {
        const key = staticKey(found);
        if (!isConstantVariable(found)) initialise(found.holder);
        if (statics.has(key)) return statics.get(key);
        if (initialising.has(key)) return unknown('靜態欄位循環 ' + key);
        try { return evaluateStatic(found); }
        catch (error) {
            if (!(error instanceof JavaThrow)) throw error;
            const value = unknown('靜態初始化拋出例外 ' + key);
            statics.set(key, value);
            return value;
        }
    }
    function writeStatic(found, value) {
        initialise(found.holder, true);
        statics.set(staticKey(found), value);
    }
    function evaluateStatic({ holder, field, constant }) {
        const key = staticKey({ holder, field, constant });
        initialising.add(key);
        const frame = { cls: holder, self: null, scope: new Scope(), line: (field || constant).line };
        stack.push(frame);
        let value;
        try {
            if (constant) {
                value = makeObject(holder);
                value.enumName = constant.name;
                value.ordinal = holder.constants.indexOf(constant);
                statics.set(key, value);
                if (constant.body) value.overridden = new Set((constant.body.methods || []).map(method => method.name));
                construct(value, holder, constant.args.map(arg => evaluate(arg, frame)), frame);
            } else if (field.v === null) value = fieldDefault(field.type);
            else value = widen(evaluate(field.v, frame), field.type);
            if (value?.k === 'recipetype' && !value.constant) {
                value.constant = field.name; value.holder = holder.name; value.layer = holder.layer;
                if (holder.layer === 'core' && value.key) value.key = 'slimefun:' + value.key.split(':')[1];
            }
            if (value?.k === 'obj' && !value.constantName) value.constantName = (field || constant).name;
        } finally {
            stack.pop();
            initialising.delete(key);
        }
        statics.set(key, value);
        return value;
    }
    const staticKey = found => found.holder.file + '#' + found.holder.name + '.' + (found.field || found.constant).name;

    function fieldDefault(type) {
        const simple = shortType(type);
        if (['int', 'long', 'short', 'byte'].includes(simple)) return 0;
        if (['float', 'double'].includes(simple)) return new Dbl(0);
        if (simple === 'boolean') return false;
        return null;
    }
    function initFields(object, cls, frame) {
        const inner = { cls, self: object, scope: new Scope(), line: cls.fields[0]?.line };
        stack.push(inner);
        try {
            const members = membersOf(cls, false);
            for (const field of members) if (!field.body) object.fields.set(field.name, valueBeforeInitialiser(field, cls, true));
            for (const member of members) {
                inner.line = member.line;
                if (member.body) runBlock(member.body, inner);
                else if (member.v) object.fields.set(member.name, widen(evaluate(member.v, inner), member.type));
            }
        } finally { stack.pop(); }
    }

    function construct(object, cls, args, callerFrame, depth = 0) {
        if (depth > 40) { object.problem = '建構子鏈過深'; return; }
        if (depth === 0 && !object.constructorArgs) object.constructorArgs = args;
        initialise(cls);
        object.chain.push(cls.name);
        if (cls.layer === 'core' && cls.name === 'SlimefunItem') return slimefunItemBase(object, args);
        if (cls.layer === 'core' && cls.name === 'RecipeType') { object.recipeTypeArgs = args; return; }
        if (cls.layer === 'core' && cls.name === 'MultiBlockMachine') object.multiblockArgs = args;
        const parent = parentOf(cls);
        let chosen = null;
        if (cls.constructors.length) {
            chosen = choose(cls.constructors, args, cls);
            if (!chosen) { object.problem = '建構子無法唯一確認：' + cls.name; return; }
        }
        const body = chosen ? chosen.method.body : [];
        const frame = { cls, self: object, scope: new Scope(), line: chosen?.method.line, constructing: cls };
        if (chosen) bind(frame, chosen, args);
        stack.push(frame);
        const uncertaintyDepth = uncertainty.length;
        try {
            const first = body[0];
            const delegation = first?.k === 'expr' && first.v?.k === 'call' && first.v.o === null && ['super', 'this'].includes(first.v.n) ? first.v : null;
            if (delegation?.n === 'this') {
                object.chain.pop();
                construct(object, cls, delegation.args.map(arg => evaluate(arg, frame)), frame, depth + 1);
            } else {
                const superArgs = delegation ? delegation.args.map(arg => evaluate(arg, frame)) : [];
                if (parent) construct(object, parent, superArgs, frame, depth + 1);
                else if (cls.extends && !externalBases.has(shortType(cls.extends))) object.problem = object.problem || '缺少父類別來源：' + shortType(cls.extends);
                initFields(object, cls, frame);
            }
            runBlock(delegation ? body.slice(1) : body, frame);
        } finally {
            stack.pop();
            if (uncertainty.length > uncertaintyDepth) {
                object.constructionUncertain = uncertainty.slice(uncertaintyDepth);
                uncertainty.length = uncertaintyDepth;
            }
        }
    }
    const externalBases = new Set(['Object']);

    function slimefunItemBase(object, args) {
        const [group, stackValue, recipeType, recipe, output = null] = args.length === 2
            ? [...args, { k: 'recipetype', constant: 'NULL', key: 'slimefun:null', layer: 'core' }, { k: 'array', values: [] }]
            : args;
        object.isItem = true;
        object.spec = { group, stack: stackValue, recipeType, slots: recipe, output };
    }

    function accepts(value, type, cls) {
        const simple = shortType(type);
        if (isUnknown(value)) return null;
        if (simple.endsWith('[]')) return value === null || value?.k === 'array';
        if (['int', 'long', 'short', 'byte'].includes(simple)) return Number.isInteger(value);
        if (['double', 'float'].includes(simple)) return Number.isInteger(value) || value instanceof Dbl;
        if (simple === 'boolean') return typeof value === 'boolean';
        if (value === null) return true;
        if (simple === 'Integer') return Number.isInteger(value);
        if (simple === 'String') return typeof value === 'string';
        if (simple === 'Object' || /^[A-Z]$/.test(simple)) return true;
        if (simple === 'Material' || simple === 'XMaterial') return value.k === 'mat';
        if (simple === 'ItemStack') return value.k === 'item';
        if (['Map', 'EnumMap', 'HashMap', 'LinkedHashMap'].includes(simple)) return value.k === 'map';
        if (['List', 'ArrayList', 'Collection', 'Set'].includes(simple)) return value.k === 'list';
        if (simple === 'SlimefunItemStack') return value.k === 'stack' || Boolean(value.k === 'obj' && extendsNamed(value.cls, 'SlimefunItemStack'));
        if (simple === 'RecipeType') return value.k === 'recipetype' || Boolean(value.k === 'obj' && extendsNamed(value.cls, 'RecipeType'));
        if (value.k === 'obj') return chainOf(value.cls).some(entry => entry.name === simple || entry.interfaces.some(name => shortType(name) === simple));
        if (value.k === 'lambda') return !classOf(simple, cls) || classOf(simple, cls).kind === 'INTERFACE';
        if (value.k === 'nskey') return simple === 'NamespacedKey';
        if (value.k === 'enum') return value.type === simple;
        if (value.k === 'ext') return value.type === simple;
        return false;
    }
    function choose(candidates, args, cls) {
        const fitting = [];
        for (const method of candidates) {
            const params = method.params;
            const variadic = params.at(-1)?.varargs;
            const direct = params.length === args.length && args.every((value, index) => accepts(value, params[index].type, cls) !== false);
            if (direct) { fitting.push({ method, expand: false }); continue; }
            if (!variadic || args.length < params.length - 1) continue;
            const element = params.at(-1).type.replace(/(\[\]|\.\.\.)$/, '');
            if (args.every((value, index) => accepts(value, index >= params.length - 1 ? element : params[index].type, cls) !== false))
                fitting.push({ method, expand: true });
        }
        if (fitting.length > 1) {
            const exact = fitting.filter(entry => !entry.expand);
            if (exact.length === 1) return exact[0];
        }
        return fitting.length === 1 ? fitting[0] : null;
    }
    const typedLambda = (value, type) => {
        if (value.returns !== undefined) return value;
        const target = classOf(shortType(type), value.frame.cls);
        if (target?.kind !== 'INTERFACE') return value;
        const single = (target.methods || []).filter(method => !method.body && !method.isStatic);
        if (single.length !== 1 || single[0].params.length !== value.params.length) return value;
        return { ...value, types: single[0].params.map((param, index) => value.types?.[index] || param.type), returns: single[0].returns };
    };
    const widen = (value, type) => {
        if (value?.k === 'lambda') return typedLambda(value, type);
        return ['float', 'double'].includes(shortType(type)) && Number.isInteger(value) ? new Dbl(value) : value;
    };
    function bind(frame, { method, expand }, args) {
        const params = method.params;
        const values = expand ? [...args.slice(0, params.length - 1), { k: 'array', values: args.slice(params.length - 1) }] : args;
        params.forEach((param, index) => frame.scope.vars.set(param.n, widen(values[index], param.type)));
    }
    function methodsNamed(cls, name) {
        const found = [], signatures = new Set();
        for (const owner of chainOf(cls)) {
            for (const method of owner.methods.filter(value => value.name === name)) {
                const signature = method.params.map(param => shortType(param.type)).join(',');
                if (!signatures.has(signature)) found.push({ ...method, owner });
                signatures.add(signature);
            }
        }
        return found;
    }

    function invokeMethod(cls, name, args, self, frame) {
        const candidates = methodsNamed(cls, name);
        if (!candidates.length) return undefined;
        const chosen = choose(candidates, args, cls);
        if (!chosen) return failCall('無法唯一確認方法 ' + cls.name + '.' + name, args);
        const method = chosen.method;
        const sink = sinks.find(value => value.owner === method.owner.name && value.method === name);
        if (sink) {
            sinkCalls.push({ sink: sink.owner + '.' + name, target: self, args: args.map(snapshot), source: where(), uncertain: [...uncertainty] });
            return self;
        }
        if (observe.some(value => value.owner === method.owner.name && value.method === name)) observed.push({ owner: method.owner.name, method: name, target: self, args: args.map(snapshot), source: where(), uncertain: [...uncertainty] });
        if (method.body === null) return failCall('抽象或原生方法 ' + method.owner.name + '.' + name, args);
        if (stack.length > 60) return failCall('呼叫深度過深 ' + name, args);
        if (method.isStatic) initialise(method.owner);
        const inner = { cls: method.owner, self: method.isStatic ? null : self, scope: new Scope(), line: method.line };
        bind(inner, chosen, args);
        stack.push(inner);
        const depth = uncertainty.length;
        try {
            const signal = runBlock(method.body, inner);
            if (inner.maybeReturned) return unknown('回傳值取決於未確認路徑 ' + name);
            return signal?.type === 'return' ? widen(signal.value, method.returns || '') : null;
        } finally {
            uncertainty.length = depth;
            stack.pop();
        }
    }

    function invokeLambda(fn, args) {
        if (fn?.k === 'methodref') return callOn(fn.target, fn.name, args, fn.frame);
        if (fn?.k !== 'lambda') return failCall('不是可呼叫的函式值', args);
        const frame = { cls: fn.frame.cls, self: fn.frame.self, scope: new Scope(fn.frame.scope), line: fn.frame.line };
        stack.push(frame);
        const divides = /"(DIVIDE|REMAINDER)/.test(JSON.stringify(fn.body));
        fn.params.forEach((name, index) => {
            const type = fn.types?.[index];
            if (!type && divides && Number.isInteger(args[index])) {
                report('REVIEW', 'LAMBDA_PARAM_TYPE_UNRESOLVED', 'lambda 參數 ' + name + ' 型別未確認，除法結果不採用');
                frame.scope.vars.set(name, unknown('lambda 參數型別未確認'));
            } else frame.scope.vars.set(name, widen(args[index], type || ''));
        });
        try {
            const signal = runBlock(fn.body, frame);
            return signal?.type === 'return' ? widen(signal.value, fn.returns || '') : null;
        } finally { stack.pop(); }
    }

    function taint(value, reason, seen = new Set()) {
        if (!value || typeof value !== 'object' || seen.has(value)) return;
        seen.add(value);
        if (value.k === 'array' || value.k === 'list') value.values.forEach((entry, index) => { taint(entry, reason, seen); value.values[index] = unknown(reason); });
        else if (value.k === 'item' || value.k === 'stack') { value.tainted = reason; }
        else if (value.k === 'obj') value.tainted = reason;
        else if (value.k === 'map') value.tainted = reason;
    }
    const readOnlyCoreMethods = new Set(['convertItemStacksToMaterial', 'convertItemStacksToCustomBlockIds', 'registerMobDrop', 'registerBarterDrop']);
    function pluginNamespace() {
        const site = [...stack].reverse().find(frame => frame.cls?.layer === 'addon' || frame.cls?.layer === 'dependency');
        return site?.cls.layer === 'dependency' ? site.cls.origin : profile.providerId;
    }

    function failCall(reason, args = []) {
        if (!readOnlyCoreMethods.has(reason.split('.').at(-1)))
            for (const value of args) if (value?.k === 'array' || value?.k === 'list' || value?.k === 'map') taint(value, reason);
        return unknown(reason);
    }

    function poisonStatements(statements, frame, reason) {
        const visit = (node, deferred = false) => {
            if (!node || typeof node !== 'object') return;
            if (Array.isArray(node)) { node.forEach(child => visit(child, deferred)); return; }
            if (node.k === 'lambda') deferred = true;
            if (node.k === 'assign' || node.k === 'compound') {
                if (node.target.k === 'name') {
                    const scope = frame.scope.find(node.target.n);
                    if (scope) scope.vars.set(node.target.n, unknown(reason));
                }
            }
            if (node.k === 'call') {
                if (node.n === 'register' || node.n === 'addRecipe') report('UNSUPPORTED', 'UNEXPANDED_REGISTRATION', reason, { line: node.line });
                if (node.o?.k === 'name') {
                    const scope = frame.scope.find(node.o.n);
                    if (scope) taint(scope.vars.get(node.o.n), reason);
                }
            }
            if (!deferred && (node.k === 'return' || node.k === 'throw')) {
                if (node.k === 'return') frame.maybeReturned = true;
                uncertainty.push(reason);
            }
            for (const child of Object.values(node)) if (child && typeof child === 'object') visit(child, deferred);
        };
        visit(statements);
    }

    const javaThrow = (why, type) => { lastThrow = why + ' @ ' + where().file + ':' + where().line; return new JavaThrow(why, type); };
    const simpleType = name => name.replace(/<.*$/s, '').split('.').at(-1);

    function throwableChain(type) {
        const chain = [];
        for (let name = type; name && !chain.includes(name);) {
            chain.push(name);
            if (name === 'Throwable') return { chain, complete: true };
            const own = classOf(name);
            name = own ? own.extends && simpleType(own.extends) : THROWABLE_PARENTS[name];
        }
        return { chain, complete: false };
    }
    function catchIndex(statement, type) {
        const { chain, complete } = throwableChain(type);
        for (const [index, entry] of (statement.caught || []).entries()) {
            const accepts = entry.accepts.map(simpleType);
            if (accepts.includes('Throwable') || accepts.some(name => chain.includes(name))) return index;
            if (!complete) return null;
        }
        return statement.caught || !statement.catches.length ? -1 : null;
    }
    function thrownType(node, frame) {
        if (node?.k === 'new') return simpleType(node.type);
        if (node?.k === 'name') { const value = frame.scope.find(node.n)?.vars.get(node.n); if (value?.k === 'throwable') return value.type; }
        return null;
    }
    function attemptStatement(statement, frame) {
        let signal = null, failure = null;
        try { signal = scoped(statement.body, frame); }
        catch (error) {
            if (!(error instanceof JavaThrow)) throw error;
            const index = catchIndex(statement, error.type);
            if (index === null) report('UNSUPPORTED', 'UNRESOLVED_CATCH', '無法判定例外 ' + (error.type || '未知型別') + ' 由哪個 catch 處理：' + error.message);
            if (index === null || index < 0) failure = error;
            else {
                const outer = frame.scope;
                frame.scope = new Scope(outer);
                if (statement.caught) frame.scope.vars.set(statement.caught[index].n, { k: 'throwable', type: error.type });
                try { signal = scoped(statement.catches[index], frame); }
                catch (inner) {
                    if (!(inner instanceof JavaThrow)) throw inner;
                    failure = inner;
                } finally { frame.scope = outer; }
            }
        }
        const last = scoped(statement.finalizer, frame);
        if (last) return last;
        if (failure) throw failure;
        return signal;
    }
    function tick() { if (++steps > STEP_LIMIT) throw new Error('直譯步數超過上限'); }

    function runBlock(statements, frame) {
        for (const statement of statements) {
            const signal = execute(statement, frame);
            if (signal) return signal;
        }
        return null;
    }
    function scoped(statements, frame) {
        const outer = frame.scope;
        frame.scope = new Scope(outer);
        try { return runBlock(statements, frame); } finally { frame.scope = outer; }
    }

    function execute(statement, frame) {
        tick();
        frame.line = statement.line;
        switch (statement.k) {
            case 'expr': {
                const result = evaluate(statement.v, frame);
                if (statement.v.k === 'call' && isUnknown(result)) report('REVIEW', 'UNEVALUATED_STATEMENT', result.reason);
                return null;
            }
            case 'var': {
                let value = statement.v ? widen(evaluate(statement.v, frame), statement.type)
                    : ['float', 'double'].includes(shortType(statement.type)) ? new Dbl(0) : null;
                frame.scope.vars.set(statement.n, value);
                return null;
            }
            case 'block': return scoped(statement.body, frame);
            case 'return': return new Signal('return', statement.v ? evaluate(statement.v, frame) : null);
            case 'break': return new Signal('break');
            case 'continue': return new Signal('continue');
            case 'throw': throw javaThrow('throw', thrownType(statement.v, frame));
            case 'if': {
                const condition = evaluate(statement.c, frame);
                if (condition === true) return scoped(statement.a, frame);
                if (condition === false) return scoped(statement.b, frame);
                const reason = '未確認條件：' + (condition?.reason || '非布林值');
                const registers = JSON.stringify([statement.a, statement.b]).includes('"n":"register"');
                report(registers ? 'UNSUPPORTED' : 'REVIEW', 'UNRESOLVED_CONDITION', reason);
                poisonStatements([statement.a, statement.b], frame, reason);
                return null;
            }
            case 'foreach': {
                const source = evaluate(statement.source, frame);
                const values = source?.k === 'array' || source?.k === 'list' ? [...source.values]
                    : source?.k === 'map' && source.view ? source.view() : null;
                if (!values || source.tainted) {
                    const reason = '迴圈來源未確認：' + (source?.reason || source?.type || '非集合');
                    report('UNSUPPORTED', 'UNRESOLVED_LOOP', reason);
                    poisonStatements(statement.body, frame, reason);
                    return null;
                }
                for (const value of values) {
                    const outer = frame.scope;
                    frame.scope = new Scope(outer);
                    frame.scope.vars.set(statement.n, value);
                    let signal;
                    try { signal = runBlock(statement.body, frame); } finally { frame.scope = outer; }
                    if (signal?.type === 'break') break;
                    if (signal?.type === 'return') return signal;
                }
                return null;
            }
            case 'for':
            case 'do':
            case 'while': {
                const outer = frame.scope;
                frame.scope = new Scope(outer);
                try {
                    runBlock(statement.init || [], frame);
                    for (let first = statement.k === 'do'; ; first = false) {
                        tick();
                        const condition = statement.c && !first ? evaluate(statement.c, frame) : true;
                        if (condition === false) return null;
                        if (condition !== true) {
                            report('UNSUPPORTED', 'UNRESOLVED_LOOP', '迴圈條件未確認：' + (condition?.reason || ''));
                            poisonStatements(statement.body, frame, '迴圈條件未確認');
                            return null;
                        }
                        const signal = scoped(statement.body, frame);
                        if (signal?.type === 'break') return null;
                        if (signal?.type === 'return') return signal;
                        runBlock(statement.update || [], frame);
                    }
                } finally { frame.scope = outer; }
            }
            case 'switch': {
                const value = evaluate(statement.v, frame);
                if (value === null) throw javaThrow('switch null', 'NullPointerException');
                const matches = label => (value?.enumName ? label.k === 'name' && label.n === value.enumName
                    : value?.k === 'mat' ? label.k === 'name' && label.n.toLowerCase() === value.name : evaluate(label, frame) === value);
                const known = value?.enumName || value?.k === 'mat' || typeof value === 'string' || Number.isInteger(value);
                if (!known) {
                    const reason = '未確認條件：' + (value?.reason || 'switch 值');
                    report(JSON.stringify(statement.cases).includes('"n":"register"') ? 'UNSUPPORTED' : 'REVIEW', 'UNRESOLVED_CONDITION', reason);
                    poisonStatements(statement.cases, frame, reason);
                    return null;
                }
                let start = statement.cases.findIndex(entry => entry.labels.some(matches));
                if (start < 0) start = statement.cases.findIndex(entry => !entry.labels.length);
                if (start < 0) return null;
                const signal = scoped(statement.cases.slice(start).flatMap(entry => entry.body), frame);
                return signal?.type === 'break' ? null : signal;
            }
            case 'try': {
                if (!statement.resources) return attemptStatement(statement, frame);
                report('UNSUPPORTED', 'UNSUPPORTED_STATEMENT', '未支援的敘述 TRY_WITH_RESOURCES');
                return null;
            }
            default: {
                report('UNSUPPORTED', 'UNSUPPORTED_STATEMENT', '未支援的敘述 ' + statement.syntax);
                return null;
            }
        }
    }

    const asNumber = value => (value instanceof Dbl ? value.value : value);
    function arithmetic(op, left, right) {
        if (isUnknown(left) || isUnknown(right)) return unknown(left?.reason || right?.reason);
        if (op === 'PLUS' && (typeof left === 'string' || typeof right === 'string')) {
            const text = value => (typeof value === 'string' || typeof value === 'boolean' || Number.isInteger(value) || value === null
                ? String(value) : value?.enumName ?? (value?.k === 'enum' ? value.name : value?.k === 'mat' ? value.name.toUpperCase()
                    : value?.k === 'nskey' ? value.ns + ':' + value.key : null));
            const a = text(left), b = text(right);
            return a === null || b === null ? unknown('未支援的字串串接') : a + b;
        }
        if (op === 'EQUAL_TO' || op === 'NOT_EQUAL_TO') {
            const same = typeof left === 'object' && left && right && typeof right === 'object'
                ? keyOf(left) === keyOf(right) : asNumber(left) === asNumber(right);
            return op === 'EQUAL_TO' ? same : !same;
        }
        if (op === 'AND' || op === 'OR' || op === 'XOR') {
            if (typeof left === 'boolean' && typeof right === 'boolean')
                return op === 'AND' ? left && right : op === 'OR' ? left || right : left !== right;
        }
        const a = asNumber(left), b = asNumber(right);
        if (typeof a !== 'number' || typeof b !== 'number') return unknown('非數值運算 ' + op);
        const floating = left instanceof Dbl || right instanceof Dbl;
        const compare = { LESS_THAN: a < b, LESS_THAN_EQUAL: a <= b, GREATER_THAN: a > b, GREATER_THAN_EQUAL: a >= b }[op];
        if (compare !== undefined) return compare;
        if (!floating && (op === 'DIVIDE' || op === 'REMAINDER') && b === 0) throw javaThrow('除以零', 'ArithmeticException');
        const result = { PLUS: a + b, MINUS: a - b, MULTIPLY: a * b, DIVIDE: a / b, REMAINDER: a % b }[op];
        if (result === undefined) return unknown('未支援的運算 ' + op);
        if (floating) return new Dbl(result);
        const value = Math.trunc(result);
        return Math.abs(value) <= 0x7fffffff ? value : unknown('整數溢位');
    }

    function nameLookup(name, frame) {
        const scope = frame.scope.find(name);
        if (scope) return { get: () => scope.vars.get(name), set: value => scope.vars.set(name, value) };
        if (frame.self && frame.self.fields.has(name)) return { get: () => frame.self.fields.get(name), set: value => frame.self.fields.set(name, value) };
        for (let cls = frame.cls; cls; cls = cls.outer ? classOf(cls.outer, cls) : null) {
            const found = staticField(cls, name);
            if (found) return { get: () => readStatic(found), set: value => writeStatic(found, value) };
        }
        const imports = topImports(frame.cls).map(value => value.split('.').slice(-2))
            .filter(([owner, member]) => (member === name || member === '*') && classOf(owner, frame.cls) && staticField(classOf(owner, frame.cls), name));
        if (imports.length === 1) {
            const found = staticField(classOf(imports[0][0], frame.cls), name);
            return { get: () => readStatic(found), set: value => writeStatic(found, value) };
        }
        return null;
    }
    const topImports = cls => (cls?.staticImports || (cls?.outer ? topImports(classOf(cls.outer, cls)) : []) || []);

    function qualifiedName(node) {
        if (node?.k === 'name') return node.n;
        if (node?.k === 'select') { const owner = qualifiedName(node.o); return owner ? owner + '.' + node.n : null; }
        return null;
    }
    function typeRef(node, frame) {
        const name = qualifiedName(node);
        if (!name) return null;
        const head = name.split('.')[0];
        if (head === 'this') return null;
        if (frame.scope.find(head) || (frame.self && frame.self.fields.has(head))) return null;
        if (node.k === 'name' && nameLookup(head, frame)) return null;
        if (!/^[A-Z]/.test(name.split('.').at(-1))) return null;
        const simple = name.split('.').at(-1);
        const owner = name.split('.').at(-2);
        if (owner === 'Material' || owner === 'XMaterial') return null;
        if (owner && /^[A-Z]/.test(owner)) {
            const holder = classOf(owner, frame.cls);
            if (holder && staticField(holder, simple)) return null;
        }
        return { name, simple, cls: classOf(name, frame.cls) };
    }

    function member(target, name, node, frame) {
        if (isUnknown(target)) return target;
        if (target === null) throw javaThrow('null 欄位 ' + name, 'NullPointerException');
        if (target.k === 'array' && name === 'length') return target.values.length;
        if (target.k === 'obj') {
            if (target.fields.has(name)) return target.tainted ? unknown(target.tainted) : target.fields.get(name);
            const found = staticField(target.cls, name);
            if (found) return readStatic(found);
        }
        return unknown('未追蹤的欄位 ' + name);
    }

    function classMember(type, name, frame) {
        if (type.simple === 'Integer' && name === 'MAX_VALUE') return 0x7fffffff;
        if (type.simple === 'Integer' && name === 'MIN_VALUE') return -0x80000000;
        if (type.simple === 'XMaterial' || type.simple === 'Material') return materialOf(name);
        if (type.cls) {
            const found = staticField(type.cls, name);
            if (found) return readStatic(found);
        }
        if (/^[A-Z0-9_]+$/.test(name)) return { k: 'enum', type: type.simple, name };
        return unknown('未知靜態成員 ' + type.name + '.' + name);
    }

    const keepFloating = (previous, value) => (previous instanceof Dbl && Number.isInteger(value) ? new Dbl(value) : value);

    function writeTarget(target, value, frame) {
        if (target.k === 'name') {
            const found = nameLookup(target.n, frame);
            if (found) found.set(keepFloating(found.get(), value));
            return;
        }
        if (target.k === 'select') {
            const type = typeRef(target.o, frame);
            if (type?.cls) { const found = staticField(type.cls, target.n); if (found) writeStatic(found, keepFloating(readStatic(found), value)); return; }
            const owner = evaluate(target.o, frame);
            if (owner?.k === 'obj') owner.fields.set(target.n, keepFloating(owner.fields.get(target.n), value));
            return;
        }
        if (target.k === 'index') {
            const array = evaluate(target.a, frame), index = evaluate(target.i, frame);
            if (array?.k !== 'array') return;
            if (!Number.isInteger(index)) { taint(array, '陣列索引未確認'); return; }
            if (index < 0 || index >= array.values.length) throw javaThrow('陣列越界 ' + index + '/' + array.values.length, 'ArrayIndexOutOfBoundsException');
            array.values[index] = keepFloating(array.values[index], value);
        }
    }

    function evaluate(node, frame) {
        tick();
        switch (node.k) {
            case 'lit':
                if (node.t === 'DOUBLE_LITERAL' || node.t === 'FLOAT_LITERAL') return new Dbl(Number(node.v));
                return node.v;
            case 'name': {
                if (node.n === 'this') return frame.self || { k: 'ext', type: 'plugin' };
                const found = nameLookup(node.n, frame);
                if (found) return found.get();
                if (classOf(node.n, frame.cls)) return { k: 'class', cls: classOf(node.n, frame.cls) };
                return unknown('未知名稱 ' + node.n);
            }
            case 'select': {
                const type = typeRef(node.o, frame);
                if (type) return classMember(type, node.n, frame);
                return member(evaluate(node.o, frame), node.n, node, frame);
            }
            case 'cast': {
                const value = evaluate(node.v, frame);
                const type = shortType(node.type);
                if (['int', 'long'].includes(type) && (value instanceof Dbl || Number.isInteger(value))) return Math.trunc(asNumber(value));
                if (['double', 'float'].includes(type) && Number.isInteger(value)) return new Dbl(value);
                return value;
            }
            case 'cond': {
                const condition = evaluate(node.c, frame);
                if (condition === true || condition === false) return evaluate(condition ? node.a : node.b, frame);
                return unknown('未確認的條件運算式');
            }
            case 'binary': {
                const left = evaluate(node.l, frame);
                if (node.op === 'CONDITIONAL_AND' || node.op === 'CONDITIONAL_OR') {
                    const stop = node.op === 'CONDITIONAL_OR';
                    if (left === stop) return stop;
                    if (left === !stop) return evaluate(node.r, frame);
                    return unknown(left?.reason || '未確認條件');
                }
                return arithmetic(node.op, left, evaluate(node.r, frame));
            }
            case 'unary': {
                if (node.op.endsWith('CREMENT')) {
                    const before = evaluate(node.v, frame);
                    const after = arithmetic(node.op.endsWith('_INCREMENT') ? 'PLUS' : 'MINUS', before, 1);
                    writeTarget(node.v, after, frame);
                    return node.op.startsWith('PREFIX') ? after : before;
                }
                const value = evaluate(node.v, frame);
                if (isUnknown(value)) return value;
                if (node.op === 'LOGICAL_COMPLEMENT') return typeof value === 'boolean' ? !value : unknown('非布林值');
                if (node.op === 'UNARY_MINUS') return value instanceof Dbl ? new Dbl(-value.value) : -value;
                if (node.op === 'UNARY_PLUS') return value;
                return unknown('未支援的一元運算 ' + node.op);
            }
            case 'assign': {
                const value = evaluate(node.v, frame);
                writeTarget(node.target, value, frame);
                return value;
            }
            case 'compound': {
                const previous = evaluate(node.target, frame);
                const result = arithmetic(node.op.replace('_ASSIGNMENT', ''), previous, evaluate(node.v, frame));
                const value = Number.isInteger(previous) && result instanceof Dbl ? Math.trunc(result.value) : result;
                writeTarget(node.target, value, frame);
                return value;
            }
            case 'newarray': {
                if (node.init) return { k: 'array', values: node.init.map(value => widen(evaluate(value, frame), String(node.type || '').replace(/\[\]$/, ''))) };
                const size = node.dims.length === 1 ? evaluate(node.dims[0], frame) : null;
                if (!Number.isInteger(size) || size < 0 || size > 10000) return unknown('陣列長度未確認');
                return { k: 'array', values: Array(size).fill(fieldDefault(node.type)) };
            }
            case 'index': {
                const array = evaluate(node.a, frame), index = evaluate(node.i, frame);
                if (isUnknown(array)) return array;
                if (array?.k !== 'array' || !Number.isInteger(index)) return unknown('陣列讀取未確認');
                if (index < 0 || index >= array.values.length) throw javaThrow('陣列越界 ' + index + '/' + array.values.length, 'ArrayIndexOutOfBoundsException');
                return array.values[index];
            }
            case 'lambda': return { k: 'lambda', params: node.params, types: node.types, body: node.body, frame: { ...frame } };
            case 'methodref': {
                const type = typeRef(node.o, frame);
                const target = type ? { k: 'class', cls: type.cls, name: type.simple } : evaluate(node.o, frame);
                return { k: 'methodref', target, name: node.n, frame: { ...frame } };
            }
            case 'new': return instantiate(node, frame);
            case 'call': return call(node, frame);
            case 'instanceof': {
                const value = evaluate(node.v, frame);
                if (value?.k !== 'obj') return unknown('instanceof 未確認');
                return accepts(value, node.type, frame.cls) === true;
            }
            default: return unknown('未支援的語法 ' + node.syntax);
        }
    }

    function instantiate(node, frame) {
        const name = shortType(node.type);
        const args = node.args.map(arg => evaluate(arg, frame));
        const intrinsic = intrinsicNew[name];
        const declared = classOf(node.type, frame.cls);
        if (intrinsic && (!declared || declared.layer === 'core')) return intrinsic(args, node, frame);
        if (!declared) return { k: 'ext', type: name, args };
        if (declared.layer !== 'core' && shortType(declared.extends) === 'ItemStack') {
            const choices = args.length === 1 && args[0]?.k === 'array' ? args[0].values : args;
            if (declared.methods.some(method => method.name === 'clone') && choices.every(value => value?.k === 'item'))
                return item('random', 1, { choices: choices.map(value => ({ ...value })), randomClass: declared.name });
            return unknown('未建模的 ItemStack 子類別 ' + declared.name);
        }
        if (declared.layer !== 'core' && shortType(declared.extends) === 'SlimefunItemStack') return stackSubclass(declared, args);
        const object = makeObject(declared);
        if (node.anonymous) {
            const anonymous = { ...node.anonymous, name: declared.name + '$anonymous', file: frame.cls.file, package: frame.cls.package, layer: frame.cls.layer, extends: declared.name, outer: frame.cls.name };
            byName.set(anonymous.name, [anonymous]);
            object.cls = anonymous;
            object.anonymousOverrides = anonymous.methods.map(value => value.name);
            construct(object, declared, args, frame);
            initFields(object, anonymous, frame);
            return object;
        }
        construct(object, declared, args, frame);
        return object;
    }

    function stackSubclass(cls, args) {
        const chosen = choose(cls.constructors, args, cls);
        const [first, ...rest] = chosen?.method.body || [];
        if (first?.k !== 'expr' || first.v?.k !== 'call' || first.v.o !== null || first.v.n !== 'super' || rest.length)
            return unknown('未建模的 SlimefunItemStack 子類別 ' + cls.name);
        const inner = { cls, self: null, scope: new Scope(), line: chosen.method.line };
        bind(inner, chosen, args);
        stack.push(inner);
        try { return intrinsicNew.SlimefunItemStack(first.v.args.map(arg => evaluate(arg, inner))); }
        finally { stack.pop(); }
    }

    function stackId(value) {
        return typeof value === 'string' && /^[A-Z0-9_]+$/.test(value) ? 'slimefun:' + value : null;
    }

    const intrinsicNew = {
        Config: args => (args.length === 1 && (args[0]?.k === 'obj' || args[0]?.type === 'plugin') ? configRef() : unknown('設定檔來源未確認')),
        ItemStack: args => {
            const [base, qty = 1] = args;
            if (!Number.isInteger(qty)) return unknown('數量未確認');
            if (base?.k === 'mat') return item('minecraft:' + base.name, qty);
            if (base?.k === 'item') return { ...base, qty: args.length > 1 ? qty : base.qty };
            return unknown(base?.reason || 'ItemStack 材料未確認');
        },
        SlimefunItemStack: args => {
            const [first, second] = args;
            if (first?.k === 'stack') return { ...first, qty: Number.isInteger(second) ? second : first.qty };
            const id = stackId(first);
            if (!id) return unknown(first?.reason || 'Slimefun ID 未確認');
            const base = second?.k === 'mat' ? second.name : second?.k === 'item' ? second.id.replace('minecraft:', '') : null;
            return { k: 'stack', id, qty: 1, material: base };
        },
        RecipeType: args => {
            const icon = args.find(value => value?.k === 'stack' || value?.k === 'item');
            const key = args.find(value => value?.k === 'nskey');
            const consumer = args.find(value => value?.k === 'lambda' || value?.k === 'methodref');
            if (!args.length) return { k: 'recipetype', constant: null, key: 'slimefun:null', layer: 'core', machineId: null, consumer: null };
            return { k: 'recipetype', constant: null, key: key ? key.ns + ':' + key.key : null,
                machineId: icon?.id?.startsWith('slimefun:') ? icon.id : null, consumer: consumer || null };
        },
        ItemSetting: ([owner, key, fallback]) => ({ k: 'ext', type: 'ItemSetting', owner, key, fallback }),
        NamespacedKey: args => {
            const [owner, key] = args;
            if (typeof key !== 'string') return unknown('NamespacedKey 未確認');
            return { k: 'nskey', ns: typeof owner === 'string' ? owner.toLowerCase() : pluginNamespace(), key };
        },
        ArrayList: args => list(args[0]?.k === 'list' ? [...args[0].values] : []),
        LinkedList: () => list([]),
        HashSet: args => Object.assign(list(args[0]?.k === 'list' ? [...args[0].values] : []), { unique: true }),
        LinkedHashSet: args => Object.assign(list(args[0]?.k === 'list' ? [...args[0].values] : []), { unique: true }),
        HashMap: () => mapValue(),
        LinkedHashMap: () => mapValue(),
        EnumMap: () => mapValue(),
        TreeMap: () => mapValue(),
        ConcurrentHashMap: () => mapValue(),
        Pair: args => ({ k: 'pair', first: args[0], second: args[1] }),
        RandomizedSet: () => ({ k: 'randomized', entries: [] })
    };

    function snapshot(value, depth = 0) {
        if (value === null || typeof value !== 'object' || depth > 6) return value;
        if (value instanceof Dbl || value instanceof Unknown) return value;
        if (value.k === 'item' || value.k === 'stack') return { ...value };
        if (value.k === 'array') return { k: 'array', values: value.values.map(entry => snapshot(entry, depth + 1)) };
        if (value.k === 'list') return { k: 'list', values: value.values.map(entry => snapshot(entry, depth + 1)) };
        return value;
    }

    function register(object) {
        const site = [...stack].reverse().find(frame => frame.cls?.layer === 'addon');
        const source = site ? { file: site.cls.file, line: site.line } : where();
        const stackValue = object.spec?.stack;
        visited.add(source.file + ':' + source.line);
        if (!object.spec || stackValue?.k !== 'stack' || stackValue.tainted) {
            report('UNSUPPORTED', 'REGISTRATION_UNRESOLVED', object.problem || stackValue?.reason || stackValue?.tainted || 'Slimefun ID 未確認', { type: object.type });
            return null;
        }
        const { recipeType, slots, output } = object.spec;
        const event = { id: stackValue.id, object, source, uncertain: [...uncertainty],
            constructionUncertain: object.constructionUncertain || [],
            recipeType, slots: snapshot(slots), output: snapshot(output), stack: snapshot(stackValue) };
        events.push(event);
        object.registered = true;
        itemObjects.set(stackValue.id, object);
        const type = recipeType;
        const handled = slots?.k === 'array' ? { k: 'array', values: [...slots.values] } : slots;
        const product = output ?? { k: 'item', id: stackValue.id, qty: stackValue.qty };
        if (type?.k === 'recipetype' && type.consumer) invokeLambda(type.consumer, [handled, product]);
        else if (type?.k === 'obj' && methodsNamed(type.cls, 'register').length) invokeMethod(type.cls, 'register', [handled, product], type, stack.at(-1));
        const lifecycle = methodsNamed(object.cls, 'postRegister')[0];
        if (lifecycle && lifecycle.owner.layer !== 'core') invokeMethod(object.cls, 'postRegister', [], object, stack.at(-1));
        return null;
    }

    let coreStacks = null;
    const assumedCoreItems = new Set();
    function coreStack(id) {
        if (!coreStacks) {
            const holder = classOf('SlimefunItems');
            coreStacks = new Map();
            for (const field of holder?.fields || []) {
                const value = readStatic({ holder, field });
                if (value?.k === 'stack') coreStacks.set(value.id, value);
            }
        }
        return coreStacks.get(id);
    }
    const slimefunItemById = id => {
        const object = itemObjects.get(id);
        if (object) return object;
        const core = coreStack(id);
        if (!core) return unknown('查詢時尚未註冊：' + id);
        assumedCoreItems.add(id);
        const stub = makeObject(classOf('SlimefunItem'));
        Object.assign(stub, { isItem: true, coreStub: true, spec: { stack: core, recipeType: null, slots: null, output: null } });
        itemObjects.set(id, stub);
        return stub;
    };
    function config(path, args) {
        const table = profile.config || {};
        if (!Object.hasOwn(table, path)) return unknown('設定值未提供：' + path);
        let value = table[path];
        if (args.double && typeof value === 'number') value = new Dbl(value);
        configReads.set(path, table[path]);
        return value;
    }

    const maxStackSize = name => {
        const size = stackSizes?.get('minecraft:' + name);
        return Number.isInteger(size) ? size : unknown('版本堆疊上限未確認：' + name);
    };

    const stackMethods = {
        item: target => item(target.id, target.qty, { ...(target.material ? { material: target.material } : {}), ...(target.tainted ? { tainted: target.tainted } : {}) }),
        getMaxStackSize: target => maxStackSize(target.id.startsWith('minecraft:') ? target.id.slice(10) : target.material),
        clone: target => ({ ...target }),
        getAmount: target => target.qty,
        setAmount: (target, [qty]) => { if (Number.isInteger(qty)) target.qty = qty; else target.tainted = '數量未確認'; return null; },
        getItemId: target => (target.id.startsWith('slimefun:') ? target.id.slice(9) : unknown('非 Slimefun 物品')),
        getType: target => (target.id.startsWith('minecraft:') ? { k: 'mat', name: target.id.slice(10) }
            : target.material ? { k: 'mat', name: target.material } : unknown('物品材質未確認')),
        getItem: target => (target.k === 'stack' ? slimefunItemById(target.id) : unknown('ItemStack.getItem 未支援')),
        getDisplayName: () => unknown('顯示名稱不建模'),
        getItemMeta: () => ({ k: 'ext', type: 'ItemMeta' }),
        setItemMeta: target => { target.meta = true; return true; },
        addUnsafeEnchantment: target => { target.meta = true; return null; },
        addEnchantment: target => { target.meta = true; return null; }
    };

    const listMethods = {
        add: (target, args) => {
            if (args.length === 2 && Number.isInteger(args[0])) { target.values.splice(args[0], 0, args[1]); return null; }
            if (target.unique && target.values.some(value => keyOf(value) === keyOf(args[0]))) return false;
            target.values.push(args[0]);
            return true;
        },
        addAll: (target, [other]) => {
            if (other?.k !== 'list' && other?.k !== 'array') { taint(target, 'addAll 來源未確認'); target.tainted = 'addAll 來源未確認'; return unknown('addAll'); }
            for (const value of other.values) listMethods.add(target, [value]);
            return true;
        },
        get: (target, [index]) => (Number.isInteger(index) && index >= 0 && index < target.values.length ? target.values[index] : unknown('索引超出範圍')),
        size: target => target.values.length,
        isEmpty: target => !target.values.length,
        clear: target => {
            if (uncertainty.length) target.tainted = 'list.clear 位於未確認路徑';
            else target.values.length = 0;
            return null;
        },
        contains: (target, [value]) => (isUnknown(value) ? value : target.values.some(entry => keyOf(entry) === keyOf(value))),
        remove: (target) => { target.tainted = 'list.remove 未建模'; return unknown('list.remove'); },
        toArray: target => ({ k: 'array', values: [...target.values] }),
        forEach: (target, [fn]) => { for (const value of [...target.values]) invokeLambda(fn, [value]); return null; },
        stream: target => (target.tainted ? unknown(target.tainted) : list([...target.values])),
        filter: (target, [fn]) => {
            const kept = [];
            for (const value of target.values) {
                const accepted = invokeLambda(fn, [value]);
                if (typeof accepted !== 'boolean') return unknown('stream 篩選條件未確認');
                if (accepted) kept.push(value);
            }
            return list(kept);
        },
        map: (target, [fn]) => list(target.values.map(value => invokeLambda(fn, [value]))),
        collect: (target, [collector]) => (collector?.k === 'ext' && collector.type === 'Collectors.toList' ? list([...target.values]) : unknown('stream 收集器未建模')),
        iterator: target => (target.tainted ? unknown(target.tainted) : { k: 'iterator', source: target, values: [...target.values], index: 0, removed: true })
    };

    const iteratorMethods = {
        hasNext: target => target.index < target.values.length,
        next: target => {
            if (target.index >= target.values.length) throw javaThrow('iterator 沒有下一個元素', 'NoSuchElementException');
            target.removed = false;
            return target.values[target.index++];
        },
        remove: target => {
            if (target.removed) throw javaThrow('iterator.remove 狀態不合法', 'IllegalStateException');
            target.removed = true;
            const value = target.values[target.index - 1];
            target.source.backing?.entries.delete(keyOf(value));
            target.source.values.splice(target.source.values.indexOf(value), 1);
            return null;
        }
    };

    const mapMethods = {
        putIfAbsent: (target, [key, value]) => {
            if (isUnknown(key)) { target.tainted = key.reason; return key; }
            const existing = target.entries.get(keyOf(key));
            if (existing && existing[1] !== null) return existing[1];
            target.entries.set(keyOf(key), [key, value]);
            return null;
        },
        put: (target, [key, value]) => {
            if (isUnknown(key)) { target.tainted = key.reason; return key; }
            const previous = target.entries.get(keyOf(key))?.[1] ?? null;
            target.entries.set(keyOf(key), [key, value]);
            return previous;
        },
        get: (target, [key]) => (target.tainted ? unknown(target.tainted) : isUnknown(key) ? key : target.entries.get(keyOf(key))?.[1] ?? null),
        getOrDefault: (target, [key, fallback]) => (isUnknown(key) ? key : target.entries.has(keyOf(key)) ? target.entries.get(keyOf(key))[1] : fallback),
        containsKey: (target, [key]) => (isUnknown(key) ? key : target.entries.has(keyOf(key))),
        computeIfAbsent: (target, [key, fn]) => {
            if (!target.entries.has(keyOf(key))) target.entries.set(keyOf(key), [key, invokeLambda(fn, [key])]);
            return target.entries.get(keyOf(key))[1];
        },
        size: target => target.entries.size,
        keySet: target => Object.assign(list([...target.entries.values()].map(([key]) => key)), { backing: target }),
        values: target => list([...target.entries.values()].map(([, value]) => value)),
        entrySet: target => list([...target.entries.values()].map(([key, value]) => ({ k: 'pair', first: key, second: value }))),
        forEach: (target, [fn]) => { for (const [key, value] of [...target.entries.values()]) invokeLambda(fn, [key, value]); return null; }
    };

    const stringMethods = {
        toUpperCase: target => target.toUpperCase(),
        toLowerCase: target => target.toLowerCase(),
        replace: (target, [a, b]) => (typeof a === 'string' && typeof b === 'string' ? target.split(a).join(b) : unknown('replace')),
        concat: (target, [a]) => (typeof a === 'string' ? target + a : unknown('concat')),
        equals: (target, [a]) => (isUnknown(a) ? a : target === a),
        equalsIgnoreCase: (target, [a]) => (typeof a === 'string' ? target.toLowerCase() === a.toLowerCase() : unknown('equalsIgnoreCase')),
        startsWith: (target, [a]) => target.startsWith(a),
        endsWith: (target, [a]) => target.endsWith(a),
        contains: (target, [a]) => target.includes(a),
        length: target => target.length,
        isEmpty: target => !target.length,
        split: (target, [a]) => (typeof a === 'string' && !/[.*+?^${}()|[\]\\]/.test(a) ? { k: 'array', values: target.split(a) } : unknown('regex split'))
    };

    const loggingCalls = new Set(['log', 'warning', 'info', 'warn', 'severe', 'registerWiki', 'registerTranslations', 'addItemHandler']);

    const staticCalls = {
        'Validate.notNull': () => null,
        'Validate.isTrue': () => null,
        'Preconditions.checkArgument': () => null,
        'Preconditions.checkNotNull': args => { if (args[0] === null) throw javaThrow('checkNotNull ' + stack.slice(-4).map(f => f.cls?.name + ':' + f.line).join(' > '), 'NullPointerException'); return args[0]; },
        'Objects.requireNonNull': args => { if (args[0] === null) throw javaThrow('checkNotNull ' + stack.slice(-4).map(f => f.cls?.name + ':' + f.line).join(' > '), 'NullPointerException'); return args[0]; },
        'Arrays.copyOf': ([source, length]) => (source?.k === 'array' && Number.isInteger(length) && length >= 0 && length <= 10000
            ? { k: 'array', values: Array.from({ length }, (_, index) => (index < source.values.length ? source.values[index] : null)) } : unknown('Arrays.copyOf')),
        'Arrays.stream': ([source]) => (source?.k === 'array' ? list([...source.values]) : unknown('Arrays.stream')),
        'Collectors.toList': () => ({ k: 'ext', type: 'Collectors.toList' }),
        'Objects.nonNull': ([value]) => (isUnknown(value) ? value : value !== null),
        'Objects.isNull': ([value]) => (isUnknown(value) ? value : value === null),
        'Slimefun.getMinecraftVersion': () => {
            const holder = classOf('MinecraftVersion');
            const constant = holder?.constants.find(value => value.name === profile.minecraftVersionConstant);
            return constant ? readStatic({ holder, constant }) : unknown('伺服器版本常數未提供');
        },
        'Arrays.asList': args => list(args.length === 1 && args[0]?.k === 'array' ? [...args[0].values] : args),
        'List.of': args => list([...args]),
        'Set.of': args => Object.assign(list([...args]), { unique: true }),
        'Collections.singletonList': args => list([...args]),
        'Math.floor': ([a]) => new Dbl(Math.floor(asNumber(a))),
        'Math.ceil': ([a]) => new Dbl(Math.ceil(asNumber(a))),
        'Math.round': ([a]) => Math.round(asNumber(a)),
        'Math.min': ([a, b]) => (a instanceof Dbl || b instanceof Dbl ? new Dbl(Math.min(asNumber(a), asNumber(b))) : Math.min(a, b)),
        'Math.max': ([a, b]) => (a instanceof Dbl || b instanceof Dbl ? new Dbl(Math.max(asNumber(a), asNumber(b))) : Math.max(a, b)),
        'String.valueOf': ([a]) => (typeof a === 'string' || typeof a === 'boolean' || Number.isInteger(a) ? String(a) : unknown('String.valueOf')),
        'HeadUtils.fromHashCode': ([texture]) => (typeof texture === 'string' ? item('minecraft:player_head', 1, { meta: true, texture }) : unknown('頭顱材質未確認')),
        'Material.getMaterial': ([name]) => staticCalls['Material.matchMaterial']([name]),
        'Material.matchMaterial': ([name]) => {
            if (typeof name !== 'string') return unknown('matchMaterial');
            const found = materialOf(name.replace(/^minecraft:/i, ''));
            return isUnknown(found) && materials ? null : found;
        },
        'CustomItemStack.create': args => {
            const [base, second] = args;
            const meta = args.some(value => value?.k === 'lambda');
            if (base?.k === 'mat') return item('minecraft:' + base.name, 1, meta ? { meta: true } : {});
            if (base?.k === 'item' || base?.k === 'stack') return item(base.id, Number.isInteger(second) && args.length === 2 ? second : base.qty, base.meta || meta ? { meta: true } : {});
            return unknown(base?.reason || '圖示材料未確認');
        },
        'SlimefunItem.getById': ([id]) => (typeof id === 'string' ? slimefunItemById('slimefun:' + id) : unknown('getById')),
        'SlimefunItem.getByItem': ([value]) => (value?.id ? slimefunItemById(value.id) : unknown('getByItem')),
        'StackUtils.getId': ([value]) => (value?.id?.startsWith('slimefun:') ? value.id.slice(9) : value?.id ? null : unknown('getId')),
        'StackUtils.getIdOrType': ([value]) => (value?.id?.startsWith('slimefun:') ? value.id.slice(9)
            : value?.id ? value.id.slice(10).toUpperCase() : unknown('getIdOrType'))
    };

    const configRef = (prefix = '') => ({ k: 'ext', type: 'config', prefix });
    const pluginExt = type => ({ k: 'ext', type });
    function configCall(target, name, args) {
        const path = typeof args[0] === 'string' ? (target.prefix ? target.prefix + '.' : '') + args[0] : null;
        if (path === null) return unknown('設定路徑未確認');
        const closed = profile.closedConfig?.find(prefix => path === prefix || path.startsWith(prefix + '.'));
        if (closed && !Object.keys(profile.config).some(key => key === path || key.startsWith(path + '.'))) {
            if (name === 'getConfigurationSection' || (name === 'getString' && args.length === 1)) return null;
            if (args.length > 1) return args[1];
            return name === 'getBoolean' ? false : name === 'getInt' ? 0 : unknown('設定缺少 ' + path);
        }
        if (name === 'getConfigurationSection') return configRef(path);
        if (name === 'setDefaultValue') return null;
        if (name === 'getBoolean' || name === 'getInt' || name === 'getString') return config(path, {});
        if (name === 'getDouble') {
            const value = config(path, { double: true });
            if (isUnknown(value) || args.length < 3) return value;
            return value.value >= asNumber(args[1]) && value.value <= asNumber(args[2]) ? value : unknown('設定值超出允許範圍：' + path);
        }
        return unknown('未支援的設定讀取 ' + name);
    }
    const pluginCalls = {
        getConfig: () => configRef(), config: () => configRef(),
        createKey: ([key]) => (typeof key === 'string' ? { k: 'nskey', ns: pluginNamespace(), key } : unknown('createKey')),
        getServer: () => pluginExt('Server'), getLogger: () => pluginExt('Logger'), getAddonCommand: () => pluginExt('AddonCommand')
    };

    function namedCall(owner, name, args, node, frame) {
        const qualified = owner + '.' + name;
        if (profile.calls && Object.hasOwn(profile.calls, qualified)) {
            const value = profile.calls[qualified];
            configReads.set(qualified, value);
            return value;
        }
        const ownerClass = classOf(owner);
        if (ownerClass && pluginCalls[name] && chainOf(ownerClass).some(cls => cls.extends && ['AbstractAddon', 'JavaPlugin'].includes(shortType(cls.extends)) || cls.name === 'AbstractAddon')) return pluginCalls[name](args);
        if (profile.tagCalls && Object.hasOwn(profile.tagCalls, qualified)) {
            const values = tags?.get(profile.tagCalls[qualified]);
            return values ? list(values.map(name => ({ k: 'mat', name }))) : unknown('原版標籤未提供 ' + qualified);
        }
        if (staticCalls[qualified]) return staticCalls[qualified](args);
        if (qualified === 'MaterialCompat.safe') return args[0];
        return undefined;
    }

    function callOn(target, name, args, frame) {
        if (target?.k === 'class') {
            const result = namedCall(target.cls?.name || target.name, name, args);
            if (result !== undefined) return result;
            if (target.cls?.layer === 'core') return failCall('核心靜態呼叫未建模 ' + target.cls.name + '.' + name, args);
            if (target.cls) {
                if (target.cls.kind === 'ENUM' && name === 'values') return { k: 'array', values: target.cls.constants.map(constant => readStatic({ holder: target.cls, constant })) };
                if (name === 'builder' && !args.length && target.cls.lombok?.includes('Builder')) return { k: 'builder', cls: target.cls, values: new Map() };
                const value = invokeMethod(target.cls, name, args, null, frame);
                if (value !== undefined) return value;
            }
            return failCall('未支援的靜態呼叫 ' + (target.cls?.name || target.name) + '.' + name, args);
        }
        if (isUnknown(target)) return failCall(target.reason, args);
        if (target === null) throw javaThrow('null 呼叫 ' + name, 'NullPointerException');
        if (typeof target === 'string') return stringMethods[name] ? stringMethods[name](target, args) : failCall('String.' + name, args);
        if (typeof target !== 'object') return failCall('原始型別呼叫 ' + name, args);
        switch (target.k) {
            case 'item': case 'stack':
                if (stackMethods[name]) return stackMethods[name](target, args);
                target.tainted = '物品被未支援的方法呼叫：' + name;
                return failCall(target.tainted, args);
            case 'list': return listMethods[name] ? listMethods[name](target, args) : failCall('List.' + name, args);
            case 'array': return name === 'clone' ? { k: 'array', values: [...target.values] } : failCall('Array.' + name, args);
            case 'iterator': return iteratorMethods[name] ? iteratorMethods[name](target, args) : failCall('Iterator.' + name, args);
            case 'map': return mapMethods[name] ? mapMethods[name](target, args) : failCall('Map.' + name, args);
            case 'mat':
                if (name === 'parseMaterial') return target;
                if (name === 'parseItem') return item('minecraft:' + target.name, 1);
                if (name === 'name' || name === 'toString') return target.name.toUpperCase();
                if (name === 'getMaxStackSize') return maxStackSize(target.name);
                return failCall('Material.' + name, args);
            case 'pair':
                if (name === 'getKey' || name === 'getFirstValue' || name === 'getFirst') return target.first;
                if (name === 'getValue' || name === 'getSecondValue' || name === 'getSecond') return target.second;
                return failCall('Pair.' + name, args);
            case 'nskey':
                if (name === 'getKey') return target.key;
                if (name === 'getNamespace') return target.ns;
                if (name === 'toString') return target.ns + ':' + target.key;
                return failCall('NamespacedKey.' + name, args);
            case 'builder': {
                const fields = target.cls.fields.filter(field => !field.isStatic);
                if (name === 'build' && !args.length) {
                    const object = makeObject(target.cls);
                    construct(object, target.cls, fields.map(field => (target.values.has(field.name) ? target.values.get(field.name) : fieldDefault(field.type))), frame);
                    return object;
                }
                if (args.length !== 1 || !fields.some(field => field.name === name)) return failCall('Builder.' + name, args);
                target.values.set(name, args[0]);
                return target;
            }
            case 'randomized':
                if (name === 'add') { target.entries.push([snapshot(args[0]), args[1]]); return null; }
                return failCall('RandomizedSet.' + name, args);
            case 'recipetype':
                if (name === 'register') { if (target.consumer) invokeLambda(target.consumer, args); return null; }
                if (name === 'getKey') return target.key;
                return failCall('RecipeType.' + name, args);
            case 'ext': {
                if (target.type === 'config') return configCall(target, name, args);
                if (target.type === 'ItemSetting' && name === 'getValue') {
                    const id = target.owner?.spec?.stack?.id;
                    const configured = profile.itemSettings?.[id]?.[target.key];
                    if (configured) { configReads.set(id + '.' + target.key, configured); return list([...configured]); }
                    return id && target.fallback !== undefined ? target.fallback : unknown('物品設定未確認 ' + target.key);
                }
                if (target.type === 'AddonCommand' && name === 'addSub') return target;
                const result = namedCall(target.type, name, args);
                return result !== undefined ? result : failCall(target.type + '.' + name, args);
            }
            case 'obj': return objectCall(target, name, args, frame);
            case 'lambda': case 'methodref':
                if (['accept', 'apply', 'get', 'run', 'test'].includes(name)) return invokeLambda(target, args);
                return failCall('函式值呼叫 ' + name, args);
            default: return failCall('呼叫 ' + name, args);
        }
    }

    function objectCall(target, name, args, frame) {
        if (pluginCalls[name] && !args.length && chainOf(target.cls).some(cls => cls.name === 'AbstractAddon' || shortType(cls.extends) === 'JavaPlugin')) return pluginCalls[name](args);
        if (target.overridden?.has(name)) return failCall('列舉常數覆寫方法 ' + target.enumName + '.' + name, args);
        if (name === 'ordinal' && target.enumName) return target.ordinal;
        if (name === 'name' && target.enumName) return target.enumName;
        if (target.type === 'MinecraftVersion' && target.cls.layer === 'core' && args.length === 1 && args[0]?.enumName) {
            if (target.enumName === 'UNKNOWN' || target.enumName === 'UNIT_TEST') return unknown('虛擬伺服器版本');
            if (name === 'isAtLeast') return target.ordinal >= args[0].ordinal;
            if (name === 'isBefore') return target.ordinal < args[0].ordinal;
        }
        const sink = methodsNamed(target.cls, name).find(method => sinks.some(value => value.owner === method.owner.name && value.method === name));
        const declaring = methodsNamed(target.cls, name)[0]?.owner;
        const coreBase = declaring?.layer === 'core' && !dataClasses.has(declaring.name);
        if (!sink && (coreBase || !methodsNamed(target.cls, name).length)) {
            if (name === 'register' && target.isItem) return args.length === 1 ? register(target) : null;
            if (target.isItem) {
                if (name === 'getState') {
                    const unregistered = !events.some(event => event.object === target) && classOf('ItemState')?.constants.find(value => value.name === 'UNREGISTERED');
                    return unregistered ? readStatic({ holder: classOf('ItemState'), constant: unregistered }) : unknown('註冊後的物品狀態');
                }
                if (name === 'getSpeed' && Number.isInteger(target.coreSettings?.setProcessingSpeed)) return target.coreSettings.setProcessingSpeed;
                if (name === 'getId') return target.spec.stack?.id?.slice(9) ?? unknown('getId');
                if (name === 'getItem') return item(target.spec.stack.id, target.spec.stack.qty);
                if (name === 'getRecipe') return target.spec.slots;
                if (name === 'getRecipeType') return target.spec.recipeType;
                if (name === 'getRecipeOutput') return target.spec.output ?? item(target.spec.stack.id, target.spec.stack.qty);
                if (name === 'setRecipeOutput') { target.spec.output = args[0]; return null; }
                if (name === 'setRecipe') { target.spec.slots = args[0]; return null; }
                if (name === 'setRecipeType') { target.spec.recipeType = args[0]; return null; }
                if (name === 'setGuideType' || name === 'setUseableInWorkbench' || name === 'setHidden') return target;
                if (name === 'getAddon') return { k: 'ext', type: 'plugin' };
                if (['setCapacity', 'setEnergyConsumption', 'setProcessingSpeed'].includes(name)) {
                    (target.coreSettings ||= {})[name] = args[0];
                    return target;
                }
            }
            if (name === 'register' && args.length === 1 && extendsNamed(target.cls, 'SlimefunItem')) {
                visited.add((stack.at(-1)?.cls?.file) + ':' + stack.at(-1)?.line);
                report('UNSUPPORTED', 'REGISTRATION_UNRESOLVED', target.problem || '物品建構未完成', { type: target.type });
                return null;
            }
            if (coreBase || target.isItem) return failCall('核心方法未建模 ' + target.type + '.' + name, args);
        }
        const value = invokeMethod(target.cls, name, args, target, frame);
        if (value !== undefined) return value;
        return failCall('未知方法 ' + target.type + '.' + name, args);
    }

    function call(node, frame) {
        if (node.n === 'register' && node.args.length === 1) visited.add(frame.cls.file + ':' + node.line);
        const args = node.args.map(arg => evaluate(arg, frame));
        frame.line = node.line ?? frame.line;
        const name = node.n;
        if (node.o === null) {
            if (name === 'super' || name === 'this') return failCall('不支援的建構子委派位置', args);
            const named = namedCall(frame.cls.name, name, args);
            if (named !== undefined) return named;
            for (let cls = frame.cls; cls; cls = cls.outer ? classOf(cls.outer, cls) : null) {
                if (!methodsNamed(cls, name).length) continue;
                const self = frame.self && chainOf(frame.self.cls).includes(cls) ? frame.self : frame.self && cls === frame.cls ? frame.self : null;
                if (self) return objectCall(self, name, args, frame);
                return invokeMethod(cls, name, args, null, frame);
            }
            const imported = topImports(frame.cls).map(value => value.split('.').slice(-2))
                .find(([owner, member]) => classOf(owner, frame.cls) && (member === name || (member === '*' && methodsNamed(classOf(owner, frame.cls), name).length)));
            if (imported) return invokeMethod(classOf(imported[0], frame.cls), name, args, null, frame);
            if (frame.self) return objectCall(frame.self, name, args, frame);
            if (loggingCalls.has(name)) return null;
            return failCall('未知呼叫 ' + name, args);
        }
        if (node.o.k === 'name' && node.o.n === 'super') {
            const parent = parentOf(frame.cls);
            if (parent && methodsNamed(parent, name).some(method => method.owner.layer !== 'core')) return invokeMethod(parent, name, args, frame.self, frame);
            if (name === 'register' && frame.self?.isItem && args.length === 1) return register(frame.self);
            return null;
        }
        const type = typeRef(node.o, frame);
        if (type && name === 'register') frame.line = node.line;
        if (type) return callOn({ k: 'class', cls: type.cls, name: type.simple }, name, args, frame);
        const target = evaluate(node.o, frame);
        if (name === 'register' && (isUnknown(target) || target === null)) {
            visited.add(frame.cls.file + ':' + frame.line);
            report('UNSUPPORTED', 'REGISTRATION_UNRESOLVED', target?.reason || '註冊接收者為 null');
            return null;
        }
        if (loggingCalls.has(name) && (isUnknown(target) || target?.k === 'ext')) return null;
        if (name === 'register') frame.line = node.line;
        return callOn(target, name, args, frame);
    }

    function run(entryClass, entryMethod) {
        const cls = classOf(entryClass);
        if (!cls) throw new Error('缺少 Addon 進入點 ' + entryClass);
        initialise(cls);
        const plugin = makeObject(cls);
        initFields(plugin, cls, { cls, scope: new Scope() });
        for (const holder of chainOf(cls)) {
            const field = holder.fields.find(value => value.isStatic && value.name === 'instance');
            if (field) statics.set(holder.file + '#' + holder.name + '.instance', plugin);
        }
        try { invokeMethod(cls, entryMethod, [], plugin, null); }
        catch (error) {
            if (!(error instanceof JavaThrow)) throw error;
            report('ERROR', 'ABRUPT_TERMINATION', '進入點以例外結束，之後的註冊不會執行：' + (lastThrow || error.message));
        }
    }

    function unvisitedRegistrations() {
        const missing = [];
        for (const { layer, ast } of sources) {
            if (layer !== 'addon') continue;
            for (const cls of ast.classes) {
                const walk = node => {
                    if (!node || typeof node !== 'object') return;
                    if (node.k === 'call' && node.n === 'register' && node.args.length === 1 && !visited.has(cls.file + ':' + node.line)) missing.push({ file: cls.file, line: node.line });
                    for (const child of Object.values(node)) if (child && typeof child === 'object') walk(child);
                };
                walk([cls.methods, cls.constructors, cls.fields, cls.blocks]);
            }
        }
        return missing;
    }

    function coreItemIds() {
        const holder = classOf('SlimefunItems');
        const ids = new Set();
        for (const field of holder?.fields || []) {
            const value = readStatic({ holder, field });
            if (value?.k === 'stack') ids.add(value.id);
        }
        return ids;
    }

    const invoke = (object, name, args = []) => {
        const value = invokeMethod(object.cls, name, args, object, stack.at(-1));
        return value === undefined ? unknown('無此方法 ' + object.type + '.' + name) : value;
    };

    return { run, invoke, coreItemIds, assumedCoreItems, unvisitedRegistrations, classOf, chainOf, methodsNamed, events, observed, initialiseStatics: className => { const holder = classOf(className); return (holder?.fields || []).filter(field => field.mods?.includes('static') ?? true).map(field => ({ name: field.name, value: readStatic({ holder, field }) })); }, enumValues: className => { const holder = classOf(className); return (holder?.constants || []).map(constant => readStatic({ holder, constant })); }, sinkCalls, diagnostics, configReads, itemObjects,
        staticValue: (className, name) => { const holder = classOf(className); const found = holder && staticField(holder, name); return found ? readStatic(found) : unknown('無此靜態欄位'); } };
}

module.exports = { createVm, Dbl, Unknown, unknown, isUnknown, shortType };
