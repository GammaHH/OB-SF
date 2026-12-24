'use strict';

const comparable = value => (Number.isInteger(value) ? value : Math.fround(value));
const FOLDS = { PLUS: (a, b) => a + b, MINUS: (a, b) => a - b, MULTIPLY: (a, b) => a * b, DIVIDE: (a, b) => (Number.isInteger(a) && Number.isInteger(b) ? Math.trunc(a / b) : a / b), REMAINDER: (a, b) => a % b,
    LEFT_SHIFT: (a, b) => a << b, RIGHT_SHIFT: (a, b) => a >> b, AND: (a, b) => a & b, OR: (a, b) => a | b, XOR: (a, b) => a ^ b };
const COMPARISONS = new Set(['EQUAL_TO', 'NOT_EQUAL_TO', 'LESS_THAN', 'LESS_THAN_EQUAL', 'GREATER_THAN', 'GREATER_THAN_EQUAL']);
const LOMBOK_CONSTRUCTORS = ['AllArgsConstructor', 'NoArgsConstructor', 'Data', 'Builder'];
const SYNTHETIC = 0x1000, STATIC = 0x0008;

function completes(statements) {
    return statements.every(node => {
        if (['return', 'throw', 'break', 'continue'].includes(node.k) || (node.k === 'unsupported' && ['CONTINUE', 'BREAK'].includes(node.syntax))) return false;
        if (node.k === 'block') return completes(node.body);
        if (node.k === 'if') return !node.b.length || completes(node.a) || completes(node.b);
        if (node.k === 'try') return (!node.finalizer.length || completes(node.finalizer)) && (completes(node.body) || node.catches.some(completes));
        if (node.k === 'while' || node.k === 'for') return !(node.c === null || (node.c?.k === 'lit' && node.c.v === true)) || exits(node.body, 1).broken;
        return true;
    });
}

function exits(statements, depth = 0) {
    const found = { count: 0, broken: false, labelled: false };
    const walk = (node, loops, breakable) => {
        if (Array.isArray(node)) { node.forEach(child => walk(child, loops, breakable)); return; }
        if (!node || typeof node !== 'object' || ['lambda', 'new'].includes(node.k)) return;
        if (node.k === 'return') found.count++;
        if (node.k === 'break' && breakable <= depth) { found.count++; found.broken = true; }
        if (node.k === 'continue' && loops <= depth) found.count++;
        if (node.k === 'unsupported' && ['CONTINUE', 'BREAK'].includes(node.syntax)) { found.labelled = true; found.broken = true; }
        const loop = ['for', 'foreach', 'while', 'do'].includes(node.k) ? 1 : 0;
        Object.values(node).forEach(child => walk(child, loops + loop, breakable + (loop || node.k === 'switch' ? 1 : 0)));
    };
    walk(statements, depth, depth);
    return found;
}

function finalizerCopies(node) {
    const inside = [node.body, ...node.catches], leaving = inside.map(part => exits(part));
    return { copies: inside.filter(completes).length + 1 + leaving.reduce((sum, value) => sum + value.count, 0), exact: !leaving.some(value => value.labelled) };
}

const isEmpty = node => node?.k === 'block' && (node.body || []).every(isEmpty);
const delegates = method => { const first = method.body?.[0]; return first?.k === 'expr' && first.v?.k === 'call' && first.v.o === null && first.v.n === 'this'; };

function literals(node) {
    if (node.k === 'lit') return typeof node.v === 'number' ? [comparable(node.v)] : typeof node.v === 'string' ? [node.v] : [];
    return node.k === 'binary' ? [...literals(node.l), ...literals(node.r)] : ['unary', 'cast'].includes(node.k) ? literals(node.v) : [];
}

function sourceEffects(classes, compiledOf, constants, platform) {
    const numbers = new Map(), writes = new Map(), optionalWrites = new Map(), fixed = new Map();
    const finalLocals = new Set(classes.flatMap(cls => cls.finalLocals || []));
    const foldings = [];
    let loops = 0, lengths = 0, folding = 0, elements = 0;
    const add = (map, key, weight) => map.set(key, (map.get(key) || 0) + weight);
    const allow = (value, weight) => add(numbers, comparable(value), weight);

    function folded(node, locals) {
        if (!node) return null;
        if (node.k === 'lit') return typeof node.v === 'number' ? { values: [node.v], named: false } : node.t === 'CHAR_LITERAL' ? { values: [node.v.charCodeAt(0)], named: false } : null;
        if (node.k === 'name') {
            const known = locals.has(node.n) ? fixed.get(node.n) : constants.get(node.n);
            return known ? { values: [...known], named: true } : null;
        }
        if (node.k === 'select') {
            const owner = node.o?.k === 'name' || node.o?.k === 'select' ? node.o.n : '';
            if (platform.has(owner + '.' + node.n)) return { values: [platform.get(owner + '.' + node.n)], named: false };
            return constants.has(node.n) ? { values: [...constants.get(node.n)], named: true } : null;
        }
        if (node.k === 'cast') { const inner = folded(node.v, locals); return inner && { ...inner, values: ['int', 'long', 'short', 'byte', 'char'].includes(node.type) ? inner.values.map(Math.trunc) : inner.values }; }
        if (node.k === 'unary' && ['UNARY_MINUS', 'BITWISE_COMPLEMENT', 'UNARY_PLUS'].includes(node.op)) {
            const inner = folded(node.v, locals);
            return inner && { ...inner, values: inner.values.map(value => (node.op === 'UNARY_MINUS' ? -value : node.op === 'UNARY_PLUS' ? value : ~value)) };
        }
        if (node.k === 'binary' && FOLDS[node.op]) {
            const left = folded(node.l, locals), right = left && folded(node.r, locals);
            if (!right || left.values.length * right.values.length > 16) return null;
            return { values: [...new Set(left.values.flatMap(a => right.values.map(b => FOLDS[node.op](a, b))))], named: left.named || right.named };
        }
        return null;
    }

    function assignTo(target, locals, weight) {
        if (target.k === 'name') { if (!locals.has(target.n)) add(writes, target.n, weight); }
        else if (target.k === 'select') { expression(target.o, locals, weight); add(writes, target.n, weight); }
        else { if (target.k === 'index') elements += weight; expression(target, locals, weight); }
    }

    function expression(node, locals, weight, jump = false) {
        if (!node) return;
        const constant = folded(node, locals);
        if (constant) {
            for (const value of constant.values) if (Number.isFinite(value)) allow(value, weight);
            const inner = ['cast', 'unary'].includes(node.k) ? node.v : node;
            if (inner.k === 'binary' && !folding) foldings.push({ results: constant.values.map(comparable), parts: literals(node) });
            if (!constant.named || ['name', 'select'].includes(node.k)) return;
            if (inner.k === 'binary') {
                folding++;
                [inner.l, inner.r].forEach(child => expression(child, locals, weight));
                folding--;
                return;
            }
        }
        const visit = (child, conditional = false) => expression(child, locals, weight, conditional);
        const materialised = () => { if (!jump) { allow(1, weight); allow(0, weight); } };
        switch (node.k) {
            case 'lit': if (typeof node.v === 'boolean' && !jump) allow(node.v ? 1 : 0, weight); return;
            case 'select': if (node.n === 'length') lengths += weight; visit(node.o); return;
            case 'unary':
                if (node.op === 'LOGICAL_COMPLEMENT') { materialised(); visit(node.v, true); return; }
                if (/CREMENT$/.test(node.op)) { allow(1, weight); if (/DECREMENT$/.test(node.op) && node.v.k === 'name' && locals.has(node.v.n)) allow(-1, weight); assignTo(node.v, locals, weight); return; }
                if (node.op === 'BITWISE_COMPLEMENT') allow(-1, weight);
                visit(node.v);
                return;
            case 'binary':
                if (['CONDITIONAL_AND', 'CONDITIONAL_OR'].includes(node.op)) { materialised(); visit(node.l, true); visit(node.r, true); return; }
                if (COMPARISONS.has(node.op)) materialised();
                visit(node.l);
                visit(node.r);
                return;
            case 'cond': visit(node.c, true); visit(node.a, jump); visit(node.b, jump); return;
            case 'assign': assignTo(node.target, locals, weight); visit(node.v); return;
            case 'compound': {
                assignTo(node.target, locals, weight);
                const value = node.op === 'MINUS_ASSIGNMENT' && node.target.k === 'name' && locals.has(node.target.n) ? folded(node.v, locals) : null;
                if (value) value.values.forEach(entry => allow(-entry, weight));
                visit(node.v);
                return;
            }
            case 'lambda': statements(node.body, new Set([...locals, ...node.params]), weight); return;
            case 'new': node.args.forEach(arg => visit(arg)); if (node.anonymous) members(node.anonymous, locals, weight, 1); return;
            case 'newarray': [...node.dims, ...(node.init || [])].forEach(value => visit(value)); return;
            case 'call': visit(node.o); node.args.forEach(arg => visit(arg)); return;
            case 'index': visit(node.a); visit(node.i); return;
            case 'cast': case 'instanceof': visit(node.v); return;
            case 'methodref': visit(node.o); return;
            default:
        }
    }

    function statements(list, outer, weight) {
        const locals = new Set(outer);
        for (const node of list || []) statement(node, locals, weight);
    }

    function statement(node, locals, weight) {
        const value = (child, jump = false) => expression(child, locals, weight, jump);
        switch (node.k) {
            case 'expr': value(node.v); return;
            case 'var': {
                const constant = finalLocals.has(node.n) && ['int', 'long', 'short', 'byte', 'char', 'float', 'double'].includes(node.type) ? folded(node.v, locals) : null;
                value(node.v);
                locals.add(node.n);
                if (constant) fixed.set(node.n, constant.values); else fixed.delete(node.n);
                return;
            }
            case 'block': statements(node.body, locals, weight); return;
            case 'return': case 'throw': value(node.v); return;
            case 'if': value(node.c, true); statements(node.a, locals, weight); statements(node.b, locals, weight); return;
            case 'foreach': loops += weight; value(node.source); statements(node.body, new Set([...locals, node.n]), weight); return;
            case 'while': case 'do': value(node.c, true); statements(node.body, locals, weight); return;
            case 'for': {
                const inner = new Set(locals);
                node.init.forEach(child => statement(child, inner, weight));
                expression(node.c, inner, weight, true);
                node.update.forEach(child => statement(child, inner, weight));
                statements(node.body, inner, weight);
                return;
            }
            case 'switch': {
                value(node.v);
                const texts = node.cases.flatMap(entry => entry.labels).filter(label => label.k === 'lit' && label.t === 'STRING_LITERAL');
                if (texts.length) allow(-1, weight);
                texts.forEach((_, index) => allow(index, weight));
                statements(node.cases.flatMap(entry => entry.body), locals, weight);
                return;
            }
            case 'try': {
                if (node.body.every(isEmpty) && !node.resources) { statements(node.finalizer, locals, weight); return; }
                const inner = new Set(locals);
                (node.resources || []).forEach(child => statement(child, inner, weight));
                statements(node.body, inner, weight);
                node.catches.forEach((body, index) => statements(body, new Set([...locals, node.caught?.[index]?.n]), weight));
                if (node.finalizer.length) statements(node.finalizer, locals, weight * finalizerCopies(node).copies);
                return;
            }
            case 'unsupported': if (node.body) statements(node.body, locals, weight); return;
            default:
        }
    }

    function members(cls, outer, weight, constructors, compiled = null) {
        const locals = new Set([...outer].filter(name => !cls.fields.some(field => field.name === name)));
        const constantField = name => compiled?.fields.some(field => field.name === name && field.constant !== undefined && field.access & STATIC);
        for (const field of cls.fields) if (field.v) {
            const times = field.isStatic ? weight : weight * constructors;
            expression(field.v, locals, times);
            if (!constantField(field.name)) add(writes, field.name, times);
        }
        for (const block of cls.blocks) statements(block.body, locals, block.isStatic ? weight : weight * constructors);
        for (const method of [...cls.methods, ...cls.constructors]) statements(method.body, new Set([...locals, ...method.params.map(param => param.n)]), weight);
        cls.constants.forEach((constant, index) => {
            allow(index, weight);
            add(writes, constant.name, weight);
            constant.args.forEach(arg => expression(arg, locals, weight));
            if (constant.body && constant.body !== true) members(constant.body, locals, weight, 1);
        });
    }

    for (const cls of classes) {
        const compiled = compiledOf(cls), made = compiled?.methods.filter(method => method.name === '<init>' && !(method.access & SYNTHETIC)).length ?? 1;
        const written = cls.constructors.filter(method => !delegates(method)).length;
        const generated = cls.lombok?.some(name => LOMBOK_CONSTRUCTORS.includes(name)) ? Math.max(0, made - cls.constructors.length) : 0;
        members(cls, new Set(), 1, cls.constructors.length ? written + generated : Math.max(1, generated), compiled);
        if (generated) for (const field of cls.fields) if (!field.isStatic) add(optionalWrites, field.name, generated);
    }
    return { numbers, writes, optionalWrites, foldings, loops, lengths, elements };
}

function binaryEffects(binaries, methodsOf) {
    const hidden = new Set(binaries.flatMap(cls => cls.fields.filter(field => field.access & SYNTHETIC).map(field => cls.name + '.' + field.name)));
    const numbers = new Map(), writes = new Map();
    let arrayLengths = 0, elements = 0;
    const add = (map, key) => map.set(key, (map.get(key) || 0) + 1);
    for (const cls of binaries) {
        for (const field of cls.fields) if (typeof field.constant === 'number' && field.access & STATIC) add(numbers, comparable(field.constant));
        for (const { method, writes: found } of methodsOf(cls)) {
            if (!(cls.access & SYNTHETIC && method.name === '<clinit>')) { method.facts.plain.forEach(value => add(numbers, comparable(value))); elements += method.facts.elements; }
            arrayLengths += method.facts.lengths;
            for (const entry of found) if (!hidden.has(entry.owner + '.' + entry.name)) add(writes, entry.name);
        }
    }
    return { numbers, writes, arrayLengths, elements };
}

function compareEffects(source, binary) {
    const differences = [], unexplained = [];
    const arrays = Math.max(0, Math.min(source.loops, binary.arrayLengths - source.lengths));
    for (const name of new Set([...source.writes.keys(), ...binary.writes.keys()])) {
        const wanted = source.writes.get(name) || 0, seen = binary.writes.get(name) || 0;
        if (seen < wanted) differences.push('欄位寫入 在 JAR 缺少 ' + name + '（' + seen + '/' + wanted + '）');
        if (seen > wanted + (source.optionalWrites.get(name) || 0)) differences.push('欄位寫入 只存在於 JAR：' + name + '（' + seen + '/' + wanted + '）');
    }
    if (binary.elements !== source.elements) differences.push('陣列寫入次數' + (binary.elements > source.elements ? ' 只存在於 JAR：' : ' 在 JAR 缺少 ') + binary.elements + '/' + source.elements);
    for (const [value, seen] of binary.numbers) {
        const allowed = (source.numbers.get(value) || 0) + (value === 0 || value === 1 ? arrays : 0);
        if (seen > allowed) unexplained.push('數值 ' + value + ' 在 JAR 出現 ' + seen + ' 次，原始碼最多解釋 ' + allowed + ' 次');
    }
    return { differences, unexplained };
}

const BRIDGE = 0x40, ACCESSOR = /^access\$\d+$/, INITIALISERS = ['<init>', '<clinit>'];
const simple = name => name.slice(Math.max(name.lastIndexOf('/'), name.lastIndexOf('$')) + 1);
const capital = name => name.charAt(0).toUpperCase() + name.slice(1);
const VALUE_CALLS = new Set(['equals', 'hashCode', 'canEqual', 'toString', 'append', '<init>', 'deepEquals', 'deepHashCode', 'deepToString', 'doubleToLongBits', 'floatToIntBits', 'compare', 'valueOf']);

function anonymousClasses(classes) {
    const found = [];
    const walk = node => {
        if (Array.isArray(node)) { node.forEach(walk); return; }
        if (!node || typeof node !== 'object') return;
        const body = node.anonymous || (node.args && node.name && node.body && !Array.isArray(node.body) ? node.body : null);
        if (body && body !== true) found.push(body);
        Object.values(node).forEach(walk);
    };
    walk(classes.map(cls => [cls.fields, cls.methods, cls.constructors, cls.blocks, cls.constants]));
    return found;
}

function generatedMethods(cls, isBuilder) {
    const allowed = new Map(), on = (names, ...wanted) => (names || []).some(name => wanted.includes(name));
    for (const field of cls.fields) {
        const plain = field.type === 'boolean' && /^is[A-Z]/.test(field.name) ? field.name.slice(2) : capital(field.name);
        if (isBuilder) { allowed.set(field.name, { writes: field.name }); continue; }
        const inherited = field.isStatic ? [] : cls.lombok;
        if (on(field.lombok, 'Getter') || on(inherited, 'Getter', 'Data')) allowed.set((field.type === 'boolean' ? 'is' : 'get') + plain, {});
        if (on(field.lombok, 'Setter') || on(inherited, 'Setter', 'Data')) allowed.set('set' + plain, { writes: field.name });
    }
    if (isBuilder) { allowed.set('build', { calls: ['<init>'] }); allowed.set('toString', { value: true }); }
    else {
        if (on(cls.lombok, 'Data')) for (const name of ['equals', 'hashCode', 'canEqual', 'toString']) allowed.set(name, { value: true });
        if (on(cls.lombok, 'Builder')) allowed.set('builder', { calls: ['<init>'] });
        if (cls.kind === 'ENUM') { allowed.set('values', { calls: ['clone'] }); allowed.set('valueOf', { calls: ['valueOf'] }); }
    }
    return allowed;
}

function generatedAs(method, rule) {
    const { facts } = method;
    if (!rule || facts.writes.some(entry => entry.name !== rule.writes) || facts.writes.length > 1) return false;
    if (rule.value) return facts.calls.every(entry => VALUE_CALLS.has(entry.name) || /^(get|is)[A-Z]/.test(entry.name));
    return !facts.numbers.length && !facts.strings.length && facts.calls.every(entry => rule.calls?.includes(entry.name));
}

function declarationDifferences(classes, binaries) {
    const differences = [], anonymous = anonymousClasses(classes), anonymousNames = new Set(anonymous.flatMap(cls => cls.methods.map(method => method.name)));
    const called = new Set(binaries.flatMap(cls => cls.methods.flatMap(method => method.facts.calls.map(entry => entry.owner + '.' + entry.name))));
    const only = text => differences.push(text.replace('：', ' 只存在於 JAR：'));
    let numbered = 0;
    for (const compiled of binaries) {
        const name = simple(compiled.name), plain = compiled.methods.filter(method => !(method.access & SYNTHETIC));
        for (const method of compiled.methods.filter(entry => entry.access & SYNTHETIC || ACCESSOR.test(entry.name))) {
            const { writes, numbers, strings, calls } = method.facts;
            if (ACCESSOR.test(method.name) && !(method.access & SYNTHETIC && called.has(compiled.name + '.' + method.name))) only('存取方法：' + name + '.' + method.name);
            if (method.access & BRIDGE && (writes.length || numbers.length || strings.length || calls.length !== 1 || calls[0].name !== method.name)) only('橋接方法內容：' + name + '.' + method.name);
        }
        if (/^\d/.test(name)) {
            if (compiled.access & SYNTHETIC) continue;
            if (/^\d+$/.test(name)) numbered++;
            for (const method of plain) if (!INITIALISERS.includes(method.name) && !anonymousNames.has(method.name)) only('方法：' + name + '.' + method.name);
            continue;
        }
        const built = classes.find(cls => cls.lombok?.includes('Builder') && name === cls.name + 'Builder'), cls = classes.find(entry => entry.name === name) || built;
        if (!cls) { only('類別：' + compiled.name); continue; }
        const isBuilder = cls === built, fields = new Set([...cls.fields, ...cls.constants].map(entry => entry.name));
        const seen = compiled.fields.filter(field => !(field.access & SYNTHETIC)).map(field => field.name);
        for (const field of seen) if (!fields.has(field)) only('欄位：' + name + '.' + field);
        if (!isBuilder) for (const field of fields) if (!seen.includes(field)) differences.push('欄位在 JAR 缺少 ' + name + '.' + field);
        const declared = new Set(isBuilder ? [] : cls.methods.map(method => method.name)), allowed = generatedMethods(cls, isBuilder);
        for (const method of plain) if (!INITIALISERS.includes(method.name) && !declared.has(method.name) && !generatedAs(method, allowed.get(method.name))) only('方法：' + name + '.' + method.name);
        const made = plain.filter(method => method.name === '<init>').length, written = isBuilder ? 0 : cls.constructors.length;
        const generated = isBuilder ? 0 : (cls.lombok || []).filter(value => [...LOMBOK_CONSTRUCTORS, 'UtilityClass'].includes(value)).length;
        const wanted = ['INTERFACE', 'ANNOTATION_TYPE'].includes(cls.kind) ? 0 : written || (generated ? 0 : 1);
        if (made < wanted || made > wanted + generated) differences.push(name + ' 建構子數不同（' + made + '/' + wanted + '）');
    }
    if (numbered > anonymous.length) only('匿名類別：' + numbered + '/' + anonymous.length);
    return differences;
}

module.exports = { declarationDifferences, sourceEffects, binaryEffects, compareEffects, finalizerCopies, isEmpty };
