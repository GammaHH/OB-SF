'use strict';

const fs = require('node:fs');
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');

const PROPERTIES = 'net/minecraft/world/item/Item$Properties';
const KEEPS_DEFAULT = new Set(['<init>', 'trimMaterial', 'food', 'craftRemainder', 'usingConvertsTo', 'useCooldown', 'fireResistant', 'rarity',
    'component', 'delayedComponent', 'delayedHolderComponent', 'useItemDescriptionPrefix', 'useBlockDescriptionPrefix', 'overrideDescription', 'requiredFeatures', 'enchantable', 'repairable', 'jukeboxPlayable']);
const PLAIN_REGISTER = /^register(Item|Block)$/;

function pushedInteger(line) {
    const constant = /\biconst_(\d)\b/.exec(line) || /\b[bs]ipush\s+(-?\d+)/.exec(line) || /\/\/ int (-?\d+)$/.exec(line);
    return constant ? Number(constant[1]) : null;
}

function parseItems(text) {
    const sizes = {}, unresolved = {};
    let current = null, previous = null;
    for (const line of text.split(/\r?\n/)) {
        const name = /\/\/ String ([a-z0-9_]+)$/.exec(line);
        if (name) { current = { name: name[1], size: 64, unknown: [] }; previous = null; continue; }
        const block = /\/\/ Field net\/minecraft\/world\/level\/block\/Blocks\.([A-Z0-9_]+):Lnet\/minecraft\/world\/level\/block\/Block;$/.exec(line);
        if (block && !current) { current = { name: block[1].toLowerCase(), size: 64, unknown: [] }; previous = null; continue; }
        const call = /\/\/ (?:Interface)?Method ([\w/$]+\.)?"?([\w<>$]+)"?:\((.*)\)(.*)$/.exec(line);
        if (call && current) {
            const owner = (call[1] || '').slice(0, -1), method = call[2];
            if (owner === PROPERTIES) {
                if (method === 'stacksTo') { if (previous === null) current.unknown.push('stacksTo'); else current.size = previous; }
                else if (method === 'durability') current.size = 1;
                else if (!KEEPS_DEFAULT.has(method)) current.unknown.push(method);
            } else if (!owner && PLAIN_REGISTER.test(method)) {
                if (call[3].includes('Ljava/util/function/UnaryOperator;')) current.unknown.push('UnaryOperator');
                if (current.unknown.length) unresolved[current.name] = [...new Set(current.unknown)].join(',');
                else if (Object.hasOwn(sizes, current.name) && sizes[current.name] !== current.size) unresolved[current.name] = 'DUPLICATE';
                else sizes[current.name] = current.size;
                current = null;
            }
        }
        const value = pushedInteger(line);
        previous = value === null ? (/\b(dup|aload|nop)\b/.test(line) ? previous : null) : value;
    }
    for (const name of Object.keys(unresolved)) delete sizes[name];
    const sorted = object => Object.fromEntries(Object.entries(object).sort(([a], [b]) => (a < b ? -1 : 1)));
    return { sizes: sorted(sizes), unresolved: sorted(unresolved) };
}

function main(argv) {
    const options = Object.fromEntries(argv.map(value => /^--([a-z-]+)=(.*)$/.exec(value)?.slice(1) || [value, true]));
    for (const name of ['jar', 'version', 'out']) if (!options[name]) throw new Error('缺少 --' + name);
    const result = spawnSync(options.javap || 'javap', ['-p', '-c', '-constants', '-classpath', options.jar, 'net.minecraft.world.item.Items'],
        { windowsHide: true, maxBuffer: 1 << 28 });
    if (result.error || result.status !== 0) throw new Error(result.error?.message || String(result.stderr));
    const { sizes, unresolved } = parseItems(result.stdout.toString('utf8'));
    const data = { schema: 'OB-SF Material Stack Sizes 1', minecraftVersion: options.version,
        source: { class: 'net.minecraft.world.item.Items', jarSha256: createHash('sha256').update(fs.readFileSync(options.jar)).digest('hex'),
            method: '反組譯釘選伺服器 JAR 的物品登錄；無法判讀的屬性呼叫列入 unresolved，不推定為 64' }, sizes, unresolved };
    fs.writeFileSync(options.out, JSON.stringify(data, null, 1) + '\n');
    console.log(JSON.stringify({ resolved: Object.keys(sizes).length, unresolved: Object.keys(unresolved).length,
        nonDefault: Object.values(sizes).filter(value => value !== 64).length }));
}

if (require.main === module) main(process.argv.slice(2));

module.exports = { parseItems };
