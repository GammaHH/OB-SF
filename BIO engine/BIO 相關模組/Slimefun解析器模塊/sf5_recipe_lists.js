const ref = (node, name) => node?.kind === 'ref' && node.name === name;
const int = (node, value) => node?.kind === 'literal' && node.literalType === 'INT_LITERAL' && node.value === value;
const listCall = (node, receiver, name, count) => node?.kind === 'call' && node.name === name &&
    ref(node.receiver, receiver) && node.args.length === count;

function replaceRef(node, name, replacement) {
    if (node?.kind === 'ref' && node.name === name) return replacement;
    if (Array.isArray(node)) return node.map(item => replaceRef(item, name, replacement));
    if (!node || typeof node !== 'object') return node;
    return Object.fromEntries(Object.entries(node).map(([key, value]) => [key, replaceRef(value, name, replacement)]));
}





function expandTagForeach(statement, { resolveTag, substitute, owner } = {}) {
    if (statement?.kind !== 'foreach') return null;
    const { variable, iterable, body } = statement;
    const tag = iterable?.receiver?.name;
    if (variable?.type !== 'Material' || !/^[A-Za-z_$][\w$]*$/.test(variable.name || '') ||
        iterable?.kind !== 'call' || iterable.name !== 'getValues' || iterable.args?.length ||
        iterable.receiver?.kind !== 'ref' || !/^(?:Tag|SlimefunTag)\.[A-Z0-9_]+$/.test(tag || ''))
        return null;
    const resolved = resolveTag?.(tag) || null;
    if (!resolved) return { tag, resolved: null, expansions: [] };
    const expansions = resolved.members.map(memberId => {
        const materialNode = { kind: 'ref', name: 'Material.' + memberId.slice('minecraft:'.length).toUpperCase() };
        const boundBody = substitute
            ? substitute(body, { [variable.name]: materialNode }, owner)
            : replaceRef(body, variable.name, materialNode);
        return { memberId, body: boundBody };
    });
    return { tag, resolved, expansions };
}

function resolveStaticRecipeList(program, cls, { evaluate, versionBranch, resolveTag, substitute }) {
    const entries = program.methods.filter(method => method.name === 'registerDefaultRecipes' &&
        method.returnType === 'void' && !method.static && !method.parameters.length);
    if (entries.length !== 1) return null;
    const method = entries[0];
    const init = method.body[0], loop = method.body.at(-1);
    const assignment = init?.expression;
    const target = init?.kind === 'variable' ? init.name : assignment?.kind === 'assignment' ? assignment.target : null;
    const value = init?.kind === 'variable' ? init.value : assignment?.value;
    if (!target || !/^[A-Za-z_$][\w$]*$/.test(target) || value?.kind !== 'new' ||
        !['ArrayList', 'ArrayList<>', 'ArrayList<ItemStack>'].includes(value.type) ||
        value.anonymous || value.args.length || !program.imports?.includes('java.util.ArrayList') || loop?.kind !== 'for') return null;
    const field = cls.fields?.find(row => row.name === target);
    if (init.kind === 'variable') {
        if (!/^(?:ArrayList|List)<ItemStack>$/.test(init.type)) return null;
    } else if (!field || !/^List<ItemStack>$/.test(field.type) || !/\bprivate\b/.test(field.modifiers) ||
        /\bstatic\b/.test(field.modifiers)) return null;

    const [counter] = loop.initializers, [update] = loop.updates;
    const index = counter?.name;
    const condition = loop.condition;
    const register = loop.body[0]?.expression;
    const [secondsExpr, input, output] = register?.args || [];
    if (loop.initializers.length !== 1 || counter?.kind !== 'variable' || counter.type !== 'int' || !int(counter.value, 0) ||
        condition?.kind !== 'binary' || condition.operator !== 'LESS_THAN' || !ref(condition.left, index) ||
        !listCall(condition.right, target, 'size', 0) || loop.updates.length !== 1 || update?.kind !== 'compound' ||
        update.operator !== 'PLUS_ASSIGNMENT' || !ref(update.target, index) || !int(update.value, 2) ||
        loop.body.length !== 1 || register?.kind !== 'call' || register.name !== 'registerRecipe' || register.receiver ||
        register.args.length !== 3 || !listCall(input, target, 'get', 1) || !ref(input.args[0], index) ||
        !listCall(output, target, 'get', 1) || output.args[0]?.kind !== 'binary' || output.args[0].operator !== 'PLUS' ||
        !ref(output.args[0].left, index) || !int(output.args[0].right, 1)) return null;

    const result = { entry: method.source, initializer: init.source, registerSource: loop.body[0].source, routes: [], pending: [] };
    const values = [];
    const append = statement => listCall(statement.expression, target, 'add', 1);
    function staticStack(node) {
        if (node?.kind === 'new' && node.type === 'ItemStack' && !node.anonymous)
            return (node.args.length === 1 || node.args.length === 2) &&
                node.args[0]?.kind === 'ref' && /^Material\.[A-Z0-9_]+$/.test(node.args[0].name) &&
                (node.args.length === 1 || node.args[1]?.literalType === 'INT_LITERAL');
        if (node?.kind !== 'call') return false;
        if (node.name === 'item' && !node.args.length)
            return node.receiver?.kind === 'ref' && /^SlimefunItems\.[A-Z0-9_]+$/.test(node.receiver.name);
        return node.name === 'stack' && ref(node.receiver, 'MaterialCompat') &&
            (node.args.length === 1 || node.args.length === 2) && node.args[0]?.kind === 'ref' &&
            /^XMaterial\.[A-Z0-9_]+$/.test(node.args[0].name) &&
            (node.args.length === 1 || node.args[1]?.literalType === 'INT_LITERAL');
    }
    function collect(block, guards = []) {
        for (const statement of block) {
            if (append(statement) && staticStack(statement.expression.args[0]))
                values.push({ expression: statement.expression.args[0], source: statement.source, guards });
            else if (statement.kind === 'if') {
                const selected = versionBranch(statement.condition);
                if (selected == null) throw new Error('靜態清單缺少可證明的版本條件');
                collect(selected ? statement.whenTrue : statement.whenFalse,
                    [...guards, { source: statement.source, condition: statement.condition, selected }]);
            } else if (statement.kind === 'foreach') {
                const { variable, body } = statement;
                const expanded = expandTagForeach(statement, { resolveTag, substitute, owner: program.owner });
                
                
                const appendsPairs = body.length > 0 && body.length % 2 === 0 && body.every(row => {
                    const stack = row.expression?.args?.[0];
                    const material = stack?.args?.[0];
                    return append(row) && stack?.kind === 'new' && stack.type === 'ItemStack' && !stack.anonymous &&
                        stack.args.length <= 2 && (ref(material, variable.name) ||
                            (material?.kind === 'ref' && /^Material\.[A-Z0-9_]+$/.test(material.name))) &&
                        (stack.args.length === 1 || (stack.args[1]?.literalType === 'INT_LITERAL' &&
                            Number.isSafeInteger(stack.args[1].value) && stack.args[1].value > 0));
                });
                if (values.length % 2 || !expanded || !appendsPairs)
                    throw new Error('執行期集合的清單插入方式未確認');
                if (!expanded.resolved) {
                    result.pending.push({ source: statement.source, message: '執行期 Tag 成員待確認：' + expanded.tag });
                    continue;
                }
                const tagGuards = [...guards, { source: statement.source, ...expanded.resolved.evidence }];
                for (const { body: expandedBody } of expanded.expansions) {
                    for (const row of expandedBody)
                        values.push({ expression: row.expression.args[0], source: row.source, guards: tagGuards });
                }
            } else throw new Error('設備清單有未證明的修改或逸出');
        }
    }
    try {
        const seconds = evaluate(secondsExpr, program.owner);
        if (!Number.isSafeInteger(seconds) || seconds <= 0) throw new Error('設備清單加工時間未確認');
        collect(method.body.slice(1, -1));
        if (values.length % 2) throw new Error('設備清單投入與產物無法成對');
        for (let i = 0; i < values.length; i += 2) {
            const [first, last] = values.slice(i, i + 2);
            try {
                const inputs = [evaluate(first.expression, program.owner)];
                const output = evaluate(last.expression, program.owner);
                if ([...inputs, output].some(stack => stack?.kind !== 'item' ||
                    !Number.isSafeInteger(stack.qty) || stack.qty <= 0)) throw new Error('清單配方堆疊或數量未確認');
                result.routes.push({ inputs, output, seconds, source: first.source, outputSource: last.source,
                    guards: [...new Set([...first.guards, ...last.guards])] });
            } catch (error) { result.pending.push({ source: first.source, message: error.message }); }
        }
    } catch (error) {
        result.routes = [];
        result.pending.push({ source: loop.source, message: error.message });
    }
    return result;
}

module.exports = { resolveStaticRecipeList, expandTagForeach };
