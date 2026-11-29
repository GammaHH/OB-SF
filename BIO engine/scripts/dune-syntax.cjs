const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const { createHash } = require('node:crypto');

const input = JSON.parse(fs.readFileSync(0, 'utf8'));
const rootRequire = createRequire(path.join(input.root, 'package.json'));
let parser;
let typescript;
let parserName;
let parserPath;
for (const name of ['typescript', '@babel/parser']) {
    let location;
    try { location = rootRequire.resolve(name); }
    catch (error) {
        if (error.code !== 'MODULE_NOT_FOUND') throw error;
        continue;
    }
    parser = rootRequire(location);
    typescript = name === 'typescript';
    parserName = name;
    parserPath = location;
    break;
}
if (!parser) {
    process.stdout.write(JSON.stringify({ unsupported: '缺少專案內已安裝的 TypeScript／Babel 解析器' }));
} else {
    const text = input.text;
    const ranges = [];
    const preserved = [];
    let semanticHash;
    const directives = new Set(['use strict', 'use asm', 'use client', 'use server']);
    const comment = (start, end) => {
        const value = text.slice(start, end);
        if (start === 0 && value.startsWith('#!')) return;
        if (/\.[cm]?tsx?$/i.test(input.file) && /^\/\/\/\s*<reference\b/.test(value)) return;
        const license = /@license\b|@preserve\b|SPDX-License-Identifier:|\bcopyright\b/i.test(value);
        const directive = /^\s*(?:[#@]\s*source(?:Mapping)?URL=|[#@]__PURE__\b|@ts-(?:check|nocheck|ignore|expect-error)\b|@jsx(?:Runtime|ImportSource|Frag)?\b)/.test(value.slice(2));
        if (license || directive) {
            preserved.push({ start, end, reason: license ? 'license' : 'compiler-directive' });
            return;
        }
        ranges.push({ start, end, kind: 'comment' });
    };
    if (typescript) {
        const kind = /\.tsx$/i.test(input.file) ? parser.ScriptKind.TSX :
            /\.jsx$/i.test(input.file) ? parser.ScriptKind.JSX :
            /\.[cm]?ts$/i.test(input.file) ? parser.ScriptKind.TS : parser.ScriptKind.JS;
        const tree = parser.createSourceFile(input.file, text, parser.ScriptTarget.Latest, true, kind);
        if (tree.parseDiagnostics.length) throw new Error(tree.parseDiagnostics.map(value =>
            parser.flattenDiagnosticMessageText(value.messageText, '\n')).join('\n'));
        const seen = new Set();
        const collect = position => {
            for (const value of [...(parser.getLeadingCommentRanges(text, position) || []),
                ...(parser.getTrailingCommentRanges(text, position) || [])]) {
                if (seen.has(value.pos)) continue;
                seen.add(value.pos);
                comment(value.pos, value.end);
            }
        };
        function visit(node) {
            collect(node.pos);
            collect(node.end);
            if (parser.isExpressionStatement(node) && parser.isStringLiteral(node.expression) &&
                !directives.has(node.expression.text)) ranges.push({ start: node.getStart(tree), end: node.end, kind: 'statement' });
            if (parser.isJsxExpression(node) && !node.expression && text.slice(node.pos, node.end).includes('/*'))
                ranges.push({ start: node.getStart(tree), end: node.end, kind: 'jsx' });
            parser.forEachChild(node, visit);
        }
        visit(tree);
        if (input.semantic) throw new Error('本輪語意比對需使用已安裝的 Babel 解析器');
    } else {
        const tree = parser.parse(text, { sourceType: 'unambiguous', plugins: [
            ...(/\.[cm]?tsx?$/i.test(input.file) ? ['typescript'] : []),
            ...(/\.[jt]sx$/i.test(input.file) ? ['jsx'] : [])
        ] });
        for (const value of tree.comments || []) comment(value.start, value.end);
        function visit(node) {
            if (!node || typeof node !== 'object') return;
            if (node.type === 'ExpressionStatement' && node.expression?.type === 'StringLiteral')
                ranges.push({ start: node.start, end: node.end, kind: 'statement' });
            if (node.type === 'Directive' && !directives.has(node.value.value))
                ranges.push({ start: node.start, end: node.end, kind: 'statement' });
            if (node.type === 'JSXExpressionContainer' && node.expression.type === 'JSXEmptyExpression' &&
                node.expression.innerComments?.length && !node.expression.innerComments.some(value =>
                    preserved.some(item => item.start === value.start))) ranges.push({ start: node.start, end: node.end, kind: 'jsx' });
            for (const [key, value] of Object.entries(node)) {
                if (['comments', 'leadingComments', 'trailingComments', 'innerComments', 'tokens', 'loc'].includes(key)) continue;
                if (Array.isArray(value)) value.forEach(visit);
                else if (value && typeof value === 'object') visit(value);
            }
        }
        visit(tree.program);
        if (input.semantic) {
            const discarded = new Set(ranges.filter(value => value.kind !== 'comment').map(value => value.start + ':' + value.end));
            const ignored = new Set(['start', 'end', 'loc', 'extra', 'comments', 'leadingComments', 'trailingComments', 'innerComments', 'tokens']);
            function normalize(value) {
                if (!value || typeof value !== 'object') return value;
                if (Array.isArray(value)) return value.map(normalize).filter(item => item !== undefined);
                if (discarded.has(value.start + ':' + value.end)) return undefined;
                return Object.fromEntries(Object.keys(value).filter(key => !ignored.has(key)).sort()
                    .map(key => [key, normalize(value[key])]));
            }
            semanticHash = createHash('sha256').update(JSON.stringify(normalize(tree.program))).digest('hex');
        }
    }
    const bytes = position => Buffer.byteLength(text.slice(0, position), 'utf8');
    const positions = value => ({
        ...value, start: bytes(value.start), end: bytes(value.end),
        line: text.slice(0, value.start).split('\n').length,
        endLine: text.slice(0, value.end).split('\n').length
    });
    process.stdout.write(JSON.stringify({ parser: { name: parserName, path: parserPath }, semanticHash,
        ranges: ranges.map(positions), preserved: preserved.map(positions) }));
}
