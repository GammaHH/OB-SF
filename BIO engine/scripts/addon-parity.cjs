'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseOptions } = require('./lib/cli-options.cjs');
const { loadSources, extractArchive, sha256 } = require('./lib/addon-forward-load.cjs');
const { parseClass } = require('./lib/class-file.cjs');
const { sourceEffects, binaryEffects, compareEffects, declarationDifferences, finalizerCopies, isEmpty } = require('./lib/parity-effects.cjs');
const { loadAdapters } = require('../BIO 相關模組/Slimefun解析器模塊/addon_forward_adapters.js');

const SYNTHETIC = 0x1000, BRIDGE = 0x40;
const GENERATED_CALLS = new Set(['valueOf', 'intValue', 'doubleValue', 'longValue', 'floatValue', 'booleanValue', 'byteValue', 'shortValue', 'iterator', 'hasNext', 'next',
    'ordinal', 'values', 'clone', '$values', 'addSuppressed', 'close', 'requireNonNull', 'hashCode', 'equals', 'getClass', 'append', '<init>']);
const NEGATED = { UNARY_MINUS: value => -value };
const FOLDED = { PLUS: (a, b) => a + b, MINUS: (a, b) => a - b, MULTIPLY: (a, b) => a * b };

const ACCESSOR = /^access\$\d+$/;
const UTILITY_GUARD = 'This is a utility class and cannot be instantiated';
const PLATFORM_INLINED = new Map([['ChatColor.COLOR_CHAR', 0xa7], ['Integer.MAX_VALUE', 0x7fffffff], ['Integer.MIN_VALUE', -0x80000000], ['Short.MAX_VALUE', 0x7fff], ['Short.MIN_VALUE', -0x8000],
    ['Byte.MAX_VALUE', 0x7f], ['Byte.MIN_VALUE', -0x80], ['Double.MAX_VALUE', Number.MAX_VALUE], ['Double.MIN_VALUE', Number.MIN_VALUE], ['Long.MAX_VALUE', Number(0x7fffffffffffffffn)], ['Long.MIN_VALUE', Number(-0x8000000000000000n)]]);

const count = list => list.reduce((counts, value) => counts.set(value, (counts.get(value) || 0) + 1), new Map());
const comparable = value => (Number.isInteger(value) ? value : Math.fround(value));
const simple = name => name.slice(Math.max(name.lastIndexOf('/'), name.lastIndexOf('$'), name.lastIndexOf('.')) + 1);

const OPERANDLESS = new Set(['CONTINUE', 'BREAK', 'PRIMITIVE_TYPE', 'ARRAY_TYPE']);

function literalValue(node) {
    if (node?.k === 'lit' && typeof node.v === 'number') return node.v;
    if (node?.k === 'unary' && NEGATED[node.op]) { const value = literalValue(node.v); return value === null ? null : NEGATED[node.op](value); }
    if (node?.k === 'binary' && FOLDED[node.op]) {
        const left = literalValue(node.l), right = literalValue(node.r);
        return left === null || right === null ? null : FOLDED[node.op](left, right);
    }
    return null;
}

function sourceFacts(classes) {
    const facts = { strings: new Set(), numbers: [], names: [], constants: [], characters: new Set(), calls: [], created: [], references: [], cases: [], unsupported: [], compiled: [], decrements: new Set(), repeated: { numbers: [], names: [], calls: [] }, inexactFinalizer: false };
    const walk = node => {
        if (Array.isArray(node)) { node.forEach(walk); return; }
        if (!node || typeof node !== 'object') return;
        if (node.k === 'switch') {
            const labels = node.cases.flatMap(entry => entry.labels);
            const texts = labels.filter(label => label.k === 'lit' && label.t === 'STRING_LITERAL');
            facts.compiled.push(...texts.keys());
            facts.cases.push(...labels.map(literalValue).filter(value => value !== null));
            walk([node.v, labels.filter(label => literalValue(label) === null), node.cases.map(entry => entry.body)]);
            return;
        }
        if (node.k === 'try' && node.body.every(isEmpty)) { walk(node.finalizer); return; }
        if (node.k === 'compound' && node.op === 'MINUS_ASSIGNMENT' && node.target.k === 'name') { const step = literalValue(node.v); if (step !== null) facts.decrements.add(comparable(step)); }
        const value = literalValue(node);
        if (value !== null) { facts.numbers.push(comparable(value)); return; }
        if (node.k === 'lit' && node.t === 'CHAR_LITERAL') facts.characters.add(node.v);
        else if (node.k === 'lit' && typeof node.v === 'string') facts.strings.add(node.v);
        if (node.k === 'name') facts.names.push(node.n);
        if (node.k === 'select') {
            facts.names.push(node.n);
            const owner = node.o?.k === 'name' ? node.o.n : node.o?.k === 'select' ? node.o.n : '';
            if (PLATFORM_INLINED.has(owner + '.' + node.n)) facts.compiled.push(comparable(PLATFORM_INLINED.get(owner + '.' + node.n)));
            else if (/^[A-Z]/.test(owner) && /^[A-Z0-9_]+$/.test(node.n)) facts.constants.push(node.n);
        }
        if (node.k === 'call') (['super', 'this'].includes(node.n) ? [] : facts.calls).push(node.n);
        if (node.k === 'new') facts.created.push(simple(node.type.replace(/<.*$/s, '')));
        if (node.k === 'methodref') facts.references.push(node.n);
        if (node.k === 'unsupported' && node.syntax === 'PRIMITIVE_TYPE') facts.names.push('TYPE');
        if (node.k === 'unsupported' && !node.body) facts.unsupported.push(node.syntax);
        if (node.k === 'throw' && !node.v) facts.unsupported.push('THROW');
        if (node.k === 'try' && node.finalizer.length) {
            const { copies, exact } = finalizerCopies(node);
            if (!exact) facts.inexactFinalizer = true;
            const { finalizer, ...rest } = node;
            Object.entries(rest).forEach(([key, child]) => { if (key !== 'line') walk(child); });
            const before = Object.fromEntries(Object.keys(facts.repeated).map(key => [key, [facts[key].length, facts.repeated[key].length]]));
            walk(finalizer);
            for (const [key, [base, nested]] of Object.entries(before)) {
                const once = [...facts[key].slice(base), ...facts.repeated[key].slice(nested)];
                for (let copy = 1; copy < copies; copy++) facts.repeated[key].push(...once);
            }
            return;
        }
        Object.entries(node).forEach(([key, child]) => { if (key !== 'type' && key !== 'line') walk(child); });
    };
    for (const cls of classes) {
        walk([cls.fields, cls.methods, cls.constructors, cls.blocks, cls.constants.map(constant => [constant.args, constant.body])]);
        cls.constants.forEach(constant => { facts.strings.add(constant.name); facts.names.push(constant.name); });
        if (cls.constants.some(constant => constant.body === true)) facts.unsupported.push('ENUM_CONSTANT_BODY');
    }
    return facts;
}

function binaryFacts(classes, declared, hasLombok) {
    const facts = { strings: [], numbers: [], statics: [], calls: [], created: [], references: [], generated: [], cases: [], builders: 0 };
    const accessors = new Map(classes.flatMap(cls => cls.methods.filter(method => ACCESSOR.test(method.name)).map(method => [cls.name + '.' + method.name, method])));
    const resolved = (method, kind) => method.facts[kind].concat(method.facts.calls.flatMap(entry => {
        const accessor = accessors.get(entry.owner + '.' + entry.name);
        return accessor ? resolved(accessor, kind) : [];
    }));
    const skipped = (cls, method) => method.access & BRIDGE || ACCESSOR.test(method.name) || (hasLombok && !/\$\d+$/.test(cls.name) && !(method.access & SYNTHETIC) && !['<init>', '<clinit>'].includes(method.name) && !declared.has(method.name));
    facts.effects = binaryEffects(classes, cls => cls.methods.filter(method => !skipped(cls, method)).map(method => ({ method, writes: resolved(method, 'writes') })));
    const invoked = method => resolved(method, 'calls').map(entry => entry.name).filter(name => !ACCESSOR.test(name));
    for (const cls of classes) {
        for (const field of cls.fields) if (field.constant !== undefined)
            (typeof field.constant === 'string' ? facts.strings : facts.numbers).push(field.constant);
        for (const method of cls.methods) {
            if (method.access & BRIDGE || ACCESSOR.test(method.name)) continue;
            if (hasLombok && !/\$\d+$/.test(cls.name) && !(method.access & SYNTHETIC) && !['<init>', '<clinit>'].includes(method.name) && !declared.has(method.name)) {
                facts.generated.push(simple(cls.name) + '.' + method.name);
                continue;
            }
            for (const key of ['strings', 'numbers', 'created', 'cases']) facts[key].push(...method.facts[key]);
            facts.statics.push(...resolved(method, 'statics').filter(entry => !entry.name.startsWith('$')).map(entry => entry.name));
            facts.calls.push(...invoked(method));
            facts.builders += method.facts.created.filter(name => name === 'java/lang/StringBuilder').length;
            facts.references.push(...method.facts.references.filter(entry => !entry.name.startsWith('lambda$')).map(entry => entry.name));
        }
    }
    return facts;
}

const segmentable = (text, literals) => {
    const reachable = new Set([0]);
    for (let at = 0; at < text.length; at++) if (reachable.has(at)) {
        const digits = /^\d+/.exec(text.slice(at));
        if (digits && at) reachable.add(at + digits[0].length);
        for (const literal of literals) if (literal && text.startsWith(literal, at)) reachable.add(at + literal.length);
    }
    return reachable.has(text.length);
};

function compareFile(classes, binaries, inlined) {
    const source = sourceFacts(classes);
    const declared = new Set(classes.flatMap(cls => cls.methods.map(method => method.name)));
    const binary = binaryFacts(binaries, declared, classes.some(cls => cls.lombok || cls.fields.some(field => field.lombok)));
    const differences = [], unexplained = [];
    const expected = sourceEffects(classes, cls => binaries.find(entry => simple(entry.name) === cls.name), inlined.values, PLATFORM_INLINED), effects = compareEffects(expected, binary.effects);
    const present = new Set(binary.numbers.map(comparable)), folded = expected.foldings.filter(entry => entry.results.some(value => present.has(value) || present.has(-value)));
    const parts = new Set(folded.flatMap(entry => entry.parts)), results = new Set(folded.flatMap(entry => entry.results));
    const missing = (label, expected, actual, explained = () => false) => {
        const found = count(actual);
        for (const [value, wanted] of count(expected)) if ((found.get(value) || 0) < wanted && !explained(value)) differences.push(label + ' 在 JAR 缺少 ' + value + '（' + (found.get(value) || 0) + '/' + wanted + '）');
    };
    const extra = (label, expected, actual, explained = () => false) => {
        const known = count(expected);
        for (const [value, seen] of count(actual)) if (seen > (known.get(value) || 0) && !explained(value, seen, known.get(value) || 0)) differences.push(label + ' 只存在於 JAR：' + value + '（' + seen + '/' + (known.get(value) || 0) + '）');
    };
    const literals = new Set([...source.strings, ...source.characters, ...inlined.strings]);
    const relocated = (left, right) => left !== right && left.split('.').length > 2 && right.split('.').length > 2 && left.split('.').slice(-3).join('.') === right.split('.').slice(-3).join('.');
    const fragments = binary.strings.flatMap(text => text.split('\u0001')).filter(Boolean);
    for (const text of source.strings) if (text && !fragments.some(fragment => fragment.includes(text) || relocated(fragment, text))) differences.push('字串在 JAR 缺少 ' + text);
    for (const text of new Set(fragments)) if (!(text === UTILITY_GUARD && classes.some(cls => cls.lombok?.includes('UtilityClass'))) && !segmentable(text, literals) && ![...source.strings].some(value => relocated(value, text))) differences.push('字串只存在於 JAR：' + text);
    const codes = new Set([...source.characters].map(value => value.charCodeAt(0)));
    for (const character of source.characters) if (!parts.has(character) && !binary.numbers.includes(character.charCodeAt(0)) && !fragments.some(fragment => fragment.includes(character))) differences.push('字元在 JAR 缺少 ' + character);
    const pushed = binary.numbers.map(comparable);
    missing('數值', [...source.numbers, ...source.compiled].filter(value => value !== 0), pushed, value => parts.has(value) || (source.decrements.has(value) && pushed.includes(-value)));
    for (const entry of expected.foldings) if (!folded.includes(entry) && !entry.parts.every(value => present.has(typeof value === 'string' ? value.charCodeAt(0) : value))) differences.push('數值 在 JAR 缺少常數運算結果 ' + entry.results.join('、'));
    extra('數值', [...source.numbers, ...source.compiled, ...source.repeated.numbers], pushed, value => (Number.isInteger(value) && Math.abs(value) <= 8) || inlined.numbers.has(value) || source.decrements.has(-value) || results.has(value) || codes.has(value) || classes.some(cls => usesIndex(cls, value)));
    missing('分支標籤', source.cases, binary.cases);
    missing('常數參照', source.constants, binary.statics, value => inlined.names.has(value) || inlined.types.has(value));
    extra('常數參照', [...source.names, ...source.repeated.names], binary.statics);
    missing('呼叫', source.calls, binary.calls);
    extra('呼叫', [...source.calls, ...source.repeated.calls], binary.calls, (value, seen, known) => GENERATED_CALLS.has(value) || (value === 'toString' && seen - known <= binary.builders));
    missing('建構', source.created, [...binary.created.map(simple), ...binaries.filter(cls => /\$\d+$/.test(cls.name)).flatMap(cls => [cls.superName, ...cls.interfaces].map(simple))]);
    extra('方法參照', [...source.references, ...source.calls], [...binary.references.filter(value => value !== '<init>')]);
    for (const cls of classes) {
        const compiled = binaries.find(entry => simple(entry.name) === cls.name);
        if (!compiled) { differences.push('JAR 缺少類別 ' + cls.name); continue; }
        const names = count(compiled.methods.filter(method => !(method.access & SYNTHETIC)).map(method => method.name));
        for (const [name, wanted] of count(cls.methods.map(method => method.name))) if (names.get(name) !== wanted) differences.push(cls.name + '.' + name + ' 方法數不同');
    }
    if (source.repeated.calls.length || source.repeated.numbers.length || source.repeated.names.length) {
        const kinds = [['呼叫', source.calls, source.repeated.calls, binary.calls], ['數值', [...source.numbers, ...source.compiled], source.repeated.numbers, pushed]];
        for (const [label, once, repeated, actual] of kinds) {
            const known = count(once), found = count(actual);
            for (const [value, more] of count(repeated)) if (!(label === '數值' && value === 0) && (found.get(value) || 0) < (known.get(value) || 0) + more) unexplained.push(label + ' ' + value + ' 的 finally 重複次數無法確認');
        }
    }
    if (source.inexactFinalizer) unexplained.push('finally 內含帶標籤的跳離，重複次數無法確認');
    differences.push(...effects.differences, ...declarationDifferences(classes, binaries));
    unexplained.push(...effects.unexplained);
    return { differences, unexplained, unsupported: [...new Set(source.unsupported)].sort(), generated: binary.generated.sort() };
}

function usesIndex(cls, value) {
    let largest = cls.constants.length;
    const walk = node => {
        if (Array.isArray(node)) { node.forEach(walk); return; }
        if (!node || typeof node !== 'object') return;
        if (node.k === 'newarray' && node.init) largest = Math.max(largest, node.init.length);
        if (node.k === 'switch') largest = Math.max(largest, node.cases.flatMap(entry => entry.labels).filter(label => label.k === 'name').length);
        if (node.k === 'call' || node.k === 'new') largest = Math.max(largest, node.args.length);
        Object.values(node).forEach(walk);
    };
    walk([cls.fields, cls.methods, cls.constructors, cls.blocks, cls.constants]);
    return Number.isInteger(value) && value >= 0 && value <= largest;
}

function readClasses(folder) {
    return fs.readdirSync(folder, { recursive: true }).map(String).filter(name => name.endsWith('.class')).sort()
        .map(name => ({ file: name.replaceAll('\\', '/'), ...parseClass(fs.readFileSync(path.join(folder, name))) }));
}

function compare(ast, compiled, coreConstants = { strings: [], numbers: [], names: [] }) {
    const groups = new Map();
    for (const cls of ast.classes) groups.set(cls.file, [...(groups.get(cls.file) || []), cls]);
    const constants = compiled.flatMap(cls => cls.fields).filter(field => field.constant !== undefined);
    const values = new Map();
    for (const [name, value] of [...constants.map(field => [field.name, field.constant]), ...(coreConstants.values || [])]) if (typeof value === 'number') values.set(name, (values.get(name) || new Set()).add(value));
    const inlined = {
        values,
        strings: new Set([...constants.map(field => field.constant).filter(value => typeof value === 'string'), ...coreConstants.strings]),
        numbers: new Set([...constants.map(field => field.constant).filter(value => typeof value === 'number'), ...coreConstants.numbers]),
        names: new Set([...constants.map(field => field.name), ...coreConstants.names]), types: new Set(ast.classes.map(cls => cls.name))
    };
    const used = new Set(), files = [];
    for (const [file, classes] of [...groups].sort(([a], [b]) => (a < b ? -1 : 1))) {
        const tops = classes.filter(cls => !cls.outer).map(cls => (cls.package ? cls.package.replaceAll('.', '/') + '/' : '') + cls.name);
        const binaries = compiled.filter(cls => tops.some(top => cls.name === top || cls.name.startsWith(top + '$')));
        binaries.forEach(cls => used.add(cls.name));
        if (!binaries.length) {
            const users = compiled.filter(cls => cls.references.some(name => tops.some(top => name === top || name.startsWith(top + '$')))).map(cls => cls.name);
            files.push({ file, status: users.length ? 'DIFFERENT' : 'NOT_PACKAGED', classes: 0, ...(users.length ? { differences: ['JAR 缺少仍被引用的類別：' + users.slice(0, 3).join('、')] } : {}) });
            continue;
        }
        const { differences, unexplained, unsupported, generated } = compareFile(classes, binaries, inlined);
        const opaque = unsupported.some(syntax => !OPERANDLESS.has(syntax));
        const status = !differences.length ? (opaque || unexplained.length ? 'PARTIAL' : 'MATCH') : opaque && differences.every(text => /只存在於 JAR/.test(text)) ? 'PARTIAL' : 'DIFFERENT';
        files.push({ file, status, classes: binaries.length, ...(unsupported.length ? { unsupported } : {}), ...(generated.length ? { generated } : {}), ...(unexplained.length ? { unexplained } : {}), ...(differences.length ? { differences } : {}) });
    }
    const packages = new Set(ast.classes.map(cls => cls.package.replaceAll('.', '/')));
    const folderOf = name => name.slice(0, Math.max(name.lastIndexOf('/'), 0));
    const leftover = compiled.map(cls => cls.name).filter(name => !used.has(name));
    const unmatched = leftover.filter(name => packages.has(folderOf(name)));
    const bundled = Object.fromEntries(count(leftover.filter(name => !packages.has(folderOf(name))).map(folderOf)));
    const tally = status => files.filter(entry => entry.status === status).length;
    return { verdict: !unmatched.length && !tally('DIFFERENT') && !ast.errors.length ? 'STRUCTURAL_MATCH' : 'DIFFERENT',
        summary: { files: files.length, match: tally('MATCH'), partial: tally('PARTIAL'), different: tally('DIFFERENT'), notPackaged: tally('NOT_PACKAGED'), unmatchedClasses: unmatched.length }, unmatched, bundled, files };
}

function main(argv) {
    const options = parseOptions(argv, ['addon', 'sources', 'core-root', 'jar', 'core-jar', 'out']);
    for (const name of ['addon', 'sources', 'core-root', 'jar', 'core-jar', 'out']) if (!options[name]) throw new Error('缺少 --' + name);
    const profile = loadAdapters().profiles[options.addon];
    if (!profile) throw new Error('未知的附屬：' + options.addon);
    const jarBytes = fs.readFileSync(options.jar);
    if (sha256(jarBytes) !== profile.jar.sha256) throw new Error('JAR 與設定檔鎖定的雜湊不符');
    const clone = path.join(options.sources, profile.repository.split('/').at(-1));
    const [addon] = loadSources({ ...profile, libraries: [] }, { addon: clone, core: options['core-root'] });
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'obsf-parity-'));
    try {
        const unpack = (name, jar) => { const target = path.join(folder, name); fs.mkdirSync(target); extractArchive(jar, target); return readClasses(target); };
        const compiled = unpack('addon', options.jar);
        const core = unpack('core', options['core-jar']).flatMap(cls => cls.fields).filter(field => field.constant !== undefined);
        const result = compare(addon.ast, compiled, { strings: core.map(field => field.constant).filter(value => typeof value === 'string'),
            numbers: core.map(field => field.constant).filter(value => typeof value === 'number'), names: core.map(field => field.name), values: core.map(field => [field.name, field.constant]) });
        const evidence = { schema: 'OB-SF Addon Parity 1', addon: profile.providerId, commit: profile.commit, astSha256: addon.sha256,
            jarSha256: sha256(jarBytes), coreJarSha256: sha256(fs.readFileSync(options['core-jar'])),
            method: '逐檔雙向比對 AST 與 class 檔的字串、數值、靜態常數、呼叫、建構、欄位與陣列寫入、欄位與方法宣告；多出的數值逐一對應編譯器生成規則，無法解釋即為 PARTIAL。不比對運算子、分支方向、欄位讀取與執行順序，不是行為或位元組相同證明', ...result };
        fs.writeFileSync(options.out, JSON.stringify(evidence, null, 1) + '\n');
        console.log(JSON.stringify({ addon: evidence.addon, verdict: evidence.verdict, ...evidence.summary, sha256: sha256(fs.readFileSync(options.out)) }));
        if (evidence.verdict !== 'STRUCTURAL_MATCH') process.exitCode = 1;
    } finally { fs.rmSync(folder, { recursive: true, force: true }); }
}

if (require.main === module) main(process.argv.slice(2));

module.exports = { compare, sourceFacts };
