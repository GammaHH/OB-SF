'use strict';

const WIDTHS = (() => {
    const widths = new Uint8Array(256).fill(1);
    const set = (width, ...codes) => codes.forEach(code => { widths[code] = width; });
    const range = (width, from, to) => { for (let code = from; code <= to; code++) widths[code] = width; };
    set(2, 0x10, 0x12, 0xa9, 0xbc);
    set(3, 0x11, 0x13, 0x14, 0x84, 0xbb, 0xbd, 0xc0, 0xc1, 0xc6, 0xc7);
    range(2, 0x15, 0x19);
    range(2, 0x36, 0x3a);
    range(3, 0x99, 0xa8);
    range(3, 0xb2, 0xb8);
    set(5, 0xb9, 0xba, 0xc8, 0xc9);
    set(4, 0xc5);
    return widths;
})();

function readPool(bytes) {
    const pool = [null];
    let at = 10;
    const count = bytes.readUInt16BE(8);
    for (let index = 1; index < count; index++) {
        const tag = bytes[at++];
        if (tag === 1) { const size = bytes.readUInt16BE(at); pool[index] = bytes.toString('utf8', at + 2, at + 2 + size); at += 2 + size; }
        else if (tag === 3) { pool[index] = { number: bytes.readInt32BE(at) }; at += 4; }
        else if (tag === 4) { pool[index] = { number: bytes.readFloatBE(at) }; at += 4; }
        else if (tag === 5) { pool[index++] = { number: Number(bytes.readBigInt64BE(at)) }; at += 8; }
        else if (tag === 6) { pool[index++] = { number: bytes.readDoubleBE(at) }; at += 8; }
        else if (tag === 7 || tag === 16 || tag === 19 || tag === 20) { pool[index] = { tag, a: bytes.readUInt16BE(at) }; at += 2; }
        else if (tag === 8) { pool[index] = { tag, string: bytes.readUInt16BE(at) }; at += 2; }
        else if (tag === 15) { pool[index] = { tag, a: bytes.readUInt16BE(at + 1) }; at += 3; }
        else if ([9, 10, 11, 12, 17, 18].includes(tag)) { pool[index] = { tag, a: bytes.readUInt16BE(at), b: bytes.readUInt16BE(at + 2) }; at += 4; }
        else throw new Error('未知的常數池標記 ' + tag);
    }
    return { pool, at };
}

function parseClass(bytes) {
    if (bytes.readUInt32BE(0) !== 0xcafebabe) throw new Error('不是 class 檔');
    const { pool, at: start } = readPool(bytes);
    const className = index => pool[pool[index].a];
    const member = index => {
        const entry = pool[index], pair = pool[entry.b];
        return { owner: className(entry.a), name: pool[pair.a], descriptor: pool[pair.b] };
    };
    let at = start;
    const u2 = () => { at += 2; return bytes.readUInt16BE(at - 2); };
    const u4 = () => { at += 4; return bytes.readUInt32BE(at - 4); };
    const attributes = visit => { for (let left = u2(); left > 0; left--) { const name = pool[u2()], size = u4(), end = at + size; visit(name, end); at = end; } };
    const access = u2(), name = className(u2()), superIndex = u2(), interfaces = [];
    for (let left = u2(); left > 0; left--) interfaces.push(className(u2()));
    const fields = [], methods = [], bootstraps = [];
    for (let left = u2(); left > 0; left--) {
        const field = { access: u2(), name: pool[u2()], descriptor: pool[u2()] };
        attributes(kind => {
            if (kind !== 'ConstantValue') return;
            const entry = pool[u2()];
            field.constant = entry.string === undefined ? entry.number : pool[entry.string];
        });
        fields.push(field);
    }
    for (let left = u2(); left > 0; left--) {
        const method = { access: u2(), name: pool[u2()], descriptor: pool[u2()], code: null };
        attributes(kind => { if (kind === 'Code') { at += 4; const size = u4(); method.code = [at, at + size]; } });
        methods.push(method);
    }
    attributes(kind => {
        if (kind !== 'BootstrapMethods') return;
        for (let left = u2(); left > 0; left--) { u2(); const args = []; for (let more = u2(); more > 0; more--) args.push(u2()); bootstraps.push(args); }
    });
    for (const method of methods) {
        const facts = method.facts = { strings: [], numbers: [], statics: [], calls: [], created: [], references: [], cases: [], writes: [], plain: [], lengths: 0, elements: 0 };
        if (method.code) scan(bytes, method.code, pool, bootstraps, facts, { member, className });
    }
    const references = [...new Set(pool.filter(entry => entry?.tag === 7).map(entry => pool[entry.a]))];
    return { access, name, references, superName: superIndex ? className(superIndex) : null, interfaces, fields, methods };
}

function scan(bytes, [from, to], pool, bootstraps, facts, { member, className }) {
    const constant = entry => {
        if (entry.string !== undefined) facts.strings.push(pool[entry.string]);
        else if (entry.number !== undefined) facts.numbers.push(entry.number);
    };
    const steps = [];
    for (let at = from; at < to;) {
        const code = bytes[at], known = facts.numbers.length;
        if (code >= 0x02 && code <= 0x08) facts.numbers.push(code - 3);
        else if (code === 0x09 || code === 0x0a) facts.numbers.push(code - 9);
        else if (code >= 0x0b && code <= 0x0d) facts.numbers.push(code - 0x0b);
        else if (code === 0x0e || code === 0x0f) facts.numbers.push(code - 0x0e);
        else if (code === 0x10) facts.numbers.push(bytes.readInt8(at + 1));
        else if (code === 0x11) facts.numbers.push(bytes.readInt16BE(at + 1));
        else if (code === 0x12) constant(pool[bytes[at + 1]]);
        else if (code === 0x13 || code === 0x14) constant(pool[bytes.readUInt16BE(at + 1)]);
        else if (code === 0x84) facts.numbers.push(bytes.readInt8(at + 2));
        else if (code === 0xb3 || code === 0xb5) facts.writes.push(member(bytes.readUInt16BE(at + 1)));
        else if (code === 0xbe) facts.lengths++;
        else if (code === 0xb2) facts.statics.push(member(bytes.readUInt16BE(at + 1)));
        else if (code >= 0xb6 && code <= 0xb9) facts.calls.push(member(bytes.readUInt16BE(at + 1)));
        else if (code === 0xbb) facts.created.push(className(bytes.readUInt16BE(at + 1)));
        else if (code === 0xba) {
            for (const index of bootstraps[pool[bytes.readUInt16BE(at + 1)].a]) {
                const entry = pool[index];
                if (entry.tag === 15) facts.references.push(member(entry.a));
                else constant(entry);
            }
        }
        if (code === 0xc4 && bytes[at + 1] === 0x84) facts.numbers.push(bytes.readInt16BE(at + 4));
        steps.push({ code, numbers: facts.numbers.slice(known) });
        if (code === 0xaa || code === 0xab) {
            let next = at + 1;
            while ((next - from) % 4) next++;
            if (code === 0xaa) for (let key = bytes.readInt32BE(next + 4); key <= bytes.readInt32BE(next + 8); key++) facts.cases.push(key);
            else for (let pair = 0; pair < bytes.readInt32BE(next + 4); pair++) facts.cases.push(bytes.readInt32BE(next + 8 + pair * 8));
            at = code === 0xaa ? next + 12 + (bytes.readInt32BE(next + 8) - bytes.readInt32BE(next + 4) + 1) * 4 : next + 8 + bytes.readInt32BE(next + 4) * 8;
        } else if (code === 0xc4) at += bytes[at + 1] === 0x84 ? 6 : 4;
        else at += WIDTHS[code];
    }
    facts.plain = withoutArraySetup(steps, facts);
}

function withoutArraySetup(steps, facts) {
    const isStore = step => step?.code >= 0x4f && step?.code <= 0x56;
    facts.elements = steps.filter(isStore).length;
    const creates = step => step?.code === 0xbc || step?.code === 0xbd, pushes = step => step && step.code >= 0x02 && step.code <= 0x14 && step.numbers.length === 1;
    return steps.flatMap((step, index) => {
        const [before, after] = [steps[index - 1], steps[index + 1]], stores = steps[index - 2];
        if (pushes(step) && creates(after) && (step.numbers[0] === 0 || (steps[index + 2]?.code === 0x59 && pushes(steps[index + 3])))) return [];
        if (pushes(step) && before?.code === 0x59 && (creates(stores) || isStore(stores))) { facts.elements--; return []; }
        return step.numbers;
    });
}

module.exports = { parseClass };
