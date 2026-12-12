const ref = (node, name) => node?.kind === 'ref' && node.name === name;
const int = (node, value) => node?.kind === 'literal' && node.literalType === 'INT_LITERAL' && node.value === value;
const listCall = (node, receiver, name, count) => node?.kind === 'call' && node.name === name &&
    ref(node.receiver, receiver) && node.args.length === count;
const named = (node, name) => node?.kind === 'ref' && (node.name === name || node.name === 'this.' + name);
const fieldCall = (node, field, name, count) => node?.kind === 'call' && node.name === name &&
    named(node.receiver, field) && node.args.length === count;
const shortType = type => String(type || '').replace(/<.*>/, '').split('.').at(-1);
const identifierName = name => /^[A-Za-z_$][\w$]*$/.test(String(name || ''));
const listType = 'List<ItemStack>';
const pairedListType = 'List<ItemStack[]>';

function replaceRef(node, name, replacement) {
    if (node?.kind === 'ref' && node.name === name) return replacement;
    if (Array.isArray(node)) return node.map(item => replaceRef(item, name, replacement));
    if (!node || typeof node !== 'object') return node;
    return Object.fromEntries(Object.entries(node).map(([key, value]) => [key, replaceRef(value, name, replacement)]));
}

function mentions(node, name) {
    if (named(node, name)) return true;
    if (Array.isArray(node)) return node.some(item => mentions(item, name));
    if (!node || typeof node !== 'object') return false;
    return Object.values(node).some(value => mentions(value, name));
}

function expandTagForeach(statement, { resolveTag, substitute, owner } = {}) {
    if (statement?.kind !== 'foreach') return null;
    const { variable, iterable, body } = statement;
    const tag = iterable?.receiver?.name;
    if (variable?.type !== 'Material' || !identifierName(variable.name) ||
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

function collectAppends({ block, target, program, versionBranch, resolveTag, substitute, accept, values, pending,
    skipUndecidedBranch = false }) {
    const append = statement => listCall(statement.expression, target, 'add', 1);
    function pairedBranch(rows) {
        let count = 0;
        for (const statement of rows) {
            if (append(statement)) { count++; continue; }
            if (statement.kind !== 'if') return null;
            const arms = [pairedBranch(statement.whenTrue || []), pairedBranch(statement.whenFalse || [])];
            if (arms.some(value => value === null || value % 2)) return null;
        }
        return count;
    }
    function collect(rows, guards = []) {
        for (const statement of rows) {
            if (append(statement) && accept(statement.expression.args[0]))
                values.push({ expression: statement.expression.args[0], source: statement.source, guards });
            else if (statement.kind === 'if') {
                const selected = versionBranch(statement.condition);
                if (selected == null) {
                    const arms = [pairedBranch(statement.whenTrue || []), pairedBranch(statement.whenFalse || [])];
                    if (!skipUndecidedBranch || values.length % 2 ||
                        arms.some(value => value === null || value % 2)) throw new Error('靜態清單缺少可證明的版本條件');
                    pending.push({ source: statement.source, message: '清單分支的版本條件待確認，未納入該分支配方' });
                    continue;
                }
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
                    pending.push({ source: statement.source, message: '執行期 Tag 成員待確認：' + expanded.tag });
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
    collect(block);
}

function pairAppends(values, { evaluate, owner, seconds }) {
    const routes = [], pending = [];
    if (values.length % 2) throw new Error('設備清單投入與產物無法成對');
    for (let i = 0; i < values.length; i += 2) {
        const [first, last] = values.slice(i, i + 2);
        try {
            const inputs = [evaluate(first.expression, owner)];
            const output = evaluate(last.expression, owner);
            if ([...inputs, output].some(stack => stack?.kind !== 'item' ||
                !Number.isSafeInteger(stack.qty) || stack.qty <= 0)) throw new Error('清單配方堆疊或數量未確認');
            routes.push({ inputs, output, ...(seconds === undefined ? {} : { seconds }),
                source: first.source, outputSource: last.source,
                guards: [...new Set([...first.guards, ...last.guards])] });
        } catch (error) { pending.push({ source: first.source, message: error.message }); }
    }
    return { routes, pending };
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
    if (!target || !identifierName(target) || value?.kind !== 'new' ||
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

    const pending = [];
    const result = { entry: method.source, initializer: init.source, registerSource: loop.body[0].source, routes: [], pending };
    const values = [];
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
    try {
        const seconds = evaluate(secondsExpr, program.owner);
        if (!Number.isSafeInteger(seconds) || seconds <= 0) throw new Error('設備清單加工時間未確認');
        collectAppends({ block: method.body.slice(1, -1), target, program, versionBranch, resolveTag, substitute,
            accept: staticStack, values, pending });
        const paired = pairAppends(values, { evaluate, owner: program.owner, seconds });
        result.routes = paired.routes;
        pending.push(...paired.pending);
    } catch (error) {
        result.routes = [];
        pending.push({ source: loop.source, message: error.message });
    }
    return result;
}

function listInitializer(cls, ctor) {
    const body = ctor.body || [];
    const start = body.findIndex(statement => statement?.kind === 'assignment' &&
        ['ArrayList', 'ArrayList<>', 'ArrayList<ItemStack>'].includes(statement.value?.type) &&
        statement.value?.kind === 'new' && !statement.value.anonymous && !statement.value.args.length &&
        cls.fields?.some(row => row.type === listType && /\bfinal\b/.test(row.modifiers) &&
            !/\bstatic\b/.test(row.modifiers) && ['this.' + row.name, row.name].includes(statement.target)));
    if (start < 0) return null;
    const field = String(body[start].target).replace(/^this\./, '');
    const call = body.findIndex((statement, index) => index > start && statement?.kind === 'call' &&
        statement.name === 'registerDefaultRecipes' && !statement.receiver && statement.args.length === 1 &&
        named(statement.args[0], field));
    if (call < 0 || body.slice(call + 1).some(statement => mentions(statement, field))) return null;
    let seed;
    for (const statement of body.slice(start + 1, call)) {
        if (!mentions(statement, field)) continue;
        const argument = statement?.kind === 'call' && statement.name === 'addAll' &&
            named(statement.receiver, field) && statement.args.length === 1 &&
            statement.args[0]?.kind === 'call' && statement.args[0].name === 'asList' &&
            ref(statement.args[0].receiver, 'Arrays') && statement.args[0].args.length === 1
            ? statement.args[0].args[0] : null;
        const parameter = ctor.params?.find(param => !param.varargs && param.type === 'ItemStack[]' &&
            ref(argument, param.name));
        if (seed || !parameter) return null;
        seed = parameter.name;
    }
    return { field, seed };
}

const rawNode = (node, syntax, raw) => node?.kind === 'unsupported' && node.syntax === syntax &&
    (raw === undefined || node.raw === raw);
const pairEntry = (node, field, index, offset) => fieldCall(node, field, 'get', 1) && (offset === 0 ? ref(node.args[0], index) :
    node.args[0]?.kind === 'binary' && node.args[0].operator === 'PLUS' &&
    ref(node.args[0].left, index) && int(node.args[0].right, offset));

function pairCounter(loop, field) {
    const [counter] = loop?.initializers || [], [update] = loop?.updates || [];
    const index = counter?.name;
    return loop?.kind === 'for' && loop.initializers.length === 1 && counter?.kind === 'variable' &&
        counter.type === 'int' && int(counter.value, 0) && loop.condition?.kind === 'binary' &&
        loop.condition.operator === 'LESS_THAN' && ref(loop.condition.left, index) &&
        fieldCall(loop.condition.right, field, 'size', 0) && loop.updates.length === 1 &&
        update?.kind === 'compound' && update.operator === 'PLUS_ASSIGNMENT' && ref(update.target, index) &&
        int(update.value, 2) ? index : null;
}

function versionFilteredPairing(statements, field) {
    const [declaration, loop, clear, refill] = statements;
    const kept = declaration?.name;
    if (declaration?.kind !== 'variable' || declaration.type !== 'List<ItemStack>' || !identifierName(kept) ||
        declaration.value?.kind !== 'new' || declaration.value.type !== 'ArrayList<>' || declaration.value.anonymous ||
        declaration.value.args.length !== 1 || !fieldCall(declaration.value.args[0], field, 'size', 0)) return null;
    const index = pairCounter(loop, field);
    if (!index || loop.body.length !== 8) return null;
    const [first, second, filter, keepInput, keepOutput, inputItem, outputItem, register] = loop.body;
    const input = first?.name, output = second?.name;
    const single = (statement, offset) => statement?.kind === 'variable' && statement.type === 'ItemStack[]' &&
        identifierName(statement.name) && statement.value?.kind === 'array' && statement.value.values?.length === 1 &&
        pairEntry(statement.value.values[0], field, index, offset);
    if (!single(first, 0) || !single(second, 1) || input === output) return null;
    if (filter?.kind !== 'if' || filter.whenFalse?.length || filter.whenTrue.length !== 1 ||
        !rawNode(filter.whenTrue[0], 'CONTINUE') || !rawNode(filter.condition, 'LOGICAL_COMPLEMENT',
            `!VersionItemForms.resolve(${input}, ${output})`)) return null;
    const head = (node, stack) => rawNode(node, 'ARRAY_ACCESS', `${stack}[0]`);
    const keep = (statement, stack) => statement?.kind === 'expression' &&
        fieldCall(statement.expression, kept, 'add', 1) && head(statement.expression.args[0], stack);
    const lookup = (statement, stack) => statement?.kind === 'variable' && statement.type === 'SlimefunItem' &&
        identifierName(statement.name) && statement.value?.kind === 'call' && statement.value.name === 'getByItem' &&
        ref(statement.value.receiver, 'SlimefunItem') && statement.value.args.length === 1 &&
        head(statement.value.args[0], stack);
    if (!keep(keepInput, input) || !keep(keepOutput, output) || !lookup(inputItem, input) ||
        !lookup(outputItem, output) || register?.kind !== 'if' || register.whenFalse?.length ||
        register.whenTrue.length !== 2) return null;
    const target = String(register.whenTrue[0]?.expression?.receiver?.name || '').replace(/^this\./, '');
    const add = (statement, stack) => statement?.kind === 'expression' &&
        fieldCall(statement.expression, target, 'add', 1) && ref(statement.expression.args[0], stack);
    if (!add(register.whenTrue[0], input) || !add(register.whenTrue[1], output) ||
        clear?.kind !== 'expression' || !fieldCall(clear.expression, field, 'clear', 0) ||
        refill?.kind !== 'expression' || !fieldCall(refill.expression, field, 'addAll', 1) ||
        !ref(refill.expression.args[0], kept)) return null;
    return { loop, register, target };
}

function pairingProof(program, cls, field) {
    const methods = (program?.methods || []).filter(method => method.name === 'load' &&
        method.returnType === 'void' && !method.static && !method.parameters.length);
    if (methods.length !== 1 || ![3, 6].includes(methods[0].body.length)) return null;
    const [method] = methods;
    const [parent, invariant, ...rest] = method.body;
    const inherited = parent?.expression;
    if (parent?.kind !== 'expression' || inherited?.kind !== 'call' || inherited.name !== 'load' ||
        !ref(inherited.receiver, 'super') || inherited.args.length) return null;
    const check = invariant?.expression;
    const even = check?.args?.[0];
    if (invariant?.kind !== 'expression' || check?.kind !== 'call' || check.name !== 'checkArgument' ||
        !ref(check.receiver, 'Preconditions') || check.args.length !== 2 ||
        even?.kind !== 'binary' || even.operator !== 'EQUAL_TO' || !int(even.right, 0) ||
        even.left?.kind !== 'binary' || even.left.operator !== 'REMAINDER' ||
        !fieldCall(even.left.left, field, 'size', 0) || !int(even.left.right, 2)) return null;

    const proven = ({ loop, register, target }, versionFiltered) => target !== field && cls.fields?.some(row =>
        row.name === target && row.type === pairedListType && /\bfinal\b/.test(row.modifiers) && !/\bstatic\b/.test(row.modifiers))
        ? { source: method.source, invariant: invariant.source, loop: loop.source,
            enabled: { source: register.source, condition: register.condition }, target, versionFiltered } : null;
    if (rest.length === 4) {
        const filtered = versionFilteredPairing(rest, field);
        return filtered && proven(filtered, true);
    }

    const [loop] = rest;
    const index = pairCounter(loop, field);
    if (!index || loop.body.length !== 6) return null;
    const [first, second, optional, inputItem, outputItem, register] = loop.body;
    const input = first?.name, output = second?.name;
    const entry = (node, offset) => pairEntry(node, field, index, offset);
    if (first?.kind !== 'variable' || first.type !== 'ItemStack' || !identifierName(input) || !entry(first.value, 0) ||
        second?.kind !== 'variable' || second.type !== 'ItemStack' || !identifierName(output) ||
        second.value?.literalType !== 'NULL_LITERAL') return null;
    const assignment = optional?.whenTrue?.[0]?.expression;
    const guard = optional?.condition;
    if (optional?.kind !== 'if' || optional.whenFalse?.length || optional.whenTrue.length !== 1 ||
        guard?.kind !== 'binary' || guard.operator !== 'GREATER_THAN_EQUAL' || !fieldCall(guard.left, field, 'size', 0) ||
        guard.right?.kind !== 'binary' || guard.right.operator !== 'PLUS' || !ref(guard.right.left, index) ||
        !int(guard.right.right, 2) || assignment?.kind !== 'assignment' || assignment.target !== output ||
        !entry(assignment.value, 1)) return null;
    const lookup = (statement, stack) => statement?.kind === 'variable' && statement.type === 'SlimefunItem' &&
        identifierName(statement.name) && statement.value?.kind === 'call' && statement.value.name === 'getByItem' &&
        ref(statement.value.receiver, 'SlimefunItem') && statement.value.args.length === 1 &&
        ref(statement.value.args[0], stack);
    if (!lookup(inputItem, input) || !lookup(outputItem, output) || register?.kind !== 'if' ||
        register.whenFalse?.length || register.whenTrue.length !== 2) return null;
    const target = String(register.whenTrue[0]?.expression?.receiver?.name || '').replace(/^this\./, '');
    const single = (statement, stack) => statement?.kind === 'expression' &&
        fieldCall(statement.expression, target, 'add', 1) && statement.expression.args[0]?.kind === 'array' &&
        statement.expression.args[0].type === 'ItemStack' && Array.isArray(statement.expression.args[0].values) &&
        statement.expression.args[0].values.length === 1 && ref(statement.expression.args[0].values[0], stack);
    if (!single(register.whenTrue[0], input) || !single(register.whenTrue[1], output)) return null;
    return proven({ loop, register, target }, false);
}

function listOwner(classes, programs, start) {
    const chain = [];
    let cls = start;
    while (cls && !chain.includes(cls) && chain.length < 8) {
        chain.push(cls);
        const program = programs.find(value => value.owner === cls.name && value.source?.file === cls.source?.file);
        for (const ctor of cls.constructors || []) {
            const found = listInitializer(cls, ctor);
            const pairing = found && pairingProof(program, cls, found.field);
            if (pairing) return { chain, cls, ctor, field: found.field, seed: found.seed, pairing };
        }
        cls = classes.get(shortType(cls.extends)) || null;
    }
    return null;
}

function seedIsEmpty(classes, owner, start, construction) {
    if (!owner.seed) return true;
    let cls = start, args = construction || null, depth = 0;
    while (cls && depth++ < 8) {
        const candidates = (cls.constructors || []).filter(ctor =>
            (args === null || ctor.params.length === args.length) && !ctor.params.some(param => param.varargs));
        if (candidates.length !== 1) return false;
        const [ctor] = candidates;
        if (args === null) args = ctor.params.map(param => ({ kind: 'ref', name: param.name }));
        const bindings = Object.fromEntries(ctor.params.map((param, index) => [param.name, args[index]]));
        if (cls === owner.cls && ctor === owner.ctor) {
            const value = bindings[owner.seed];
            return value?.kind === 'array' && (Array.isArray(value.values) ? !value.values.length :
                value.dimensions?.length === 1 && int(value.dimensions[0], 0));
        }
        const [delegate] = ctor.body || [];
        if (delegate?.kind !== 'call' || !['super', 'this'].includes(delegate.name) || delegate.receiver) return false;
        args = delegate.args.map(argument => argument?.kind === 'ref' && Object.hasOwn(bindings, argument.name)
            ? bindings[argument.name] : argument);
        cls = delegate.name === 'this' ? cls : classes.get(shortType(cls.extends)) || null;
    }
    return false;
}

function resolveMultiBlockRecipeList(program, cls, { classes, programs, evaluate, versionBranch, resolveTag,
    substitute, constructions }) {
    const declared = (program.methods || []).filter(method => method.name === 'registerDefaultRecipes' &&
        method.returnType === 'void' && !method.static);
    const entries = declared.filter(method => method.parameters.length === 1 && !method.parameters[0].varargs &&
        method.parameters[0].type === listType);
    if (!cls || declared.length !== 1 || entries.length !== 1 || !identifierName(entries[0].parameters[0].name)) return null;
    const owner = listOwner(classes, programs, cls);
    if (!owner || owner.cls === cls) return null;
    const descendants = owner.chain.slice(0, owner.chain.indexOf(owner.cls));
    if (descendants.some(value => value.recipeOverrides?.some(name => ['load', 'registerRecipe'].includes(name)) ||
        (value !== cls && programs.some(declaration => declaration.owner === value.name &&
            declaration.source?.file === value.source?.file &&
            declaration.methods.some(method => method.name === 'registerDefaultRecipes'))) ||
        (value.constructors || []).some(ctor => (ctor.body || []).some(statement => mentions(statement, owner.field)))) ||
        !(constructions?.length ? constructions : [undefined])
            .every(args => seedIsEmpty(classes, owner, cls, args))) return null;

    const [method] = entries;
    const target = method.parameters[0].name;
    const pending = [];
    const result = { entry: method.source, initializer: owner.ctor.source, pairingSource: owner.pairing.source,
        invariantSource: owner.pairing.invariant, enabled: owner.pairing.enabled, list: owner.field,
        paired: owner.pairing.target, routes: [], pending,
        warnings: owner.pairing.versionFiltered
            ? ['上游 load() 會以 VersionItemForms.resolve 丟棄或改寫部分配對；未模擬該篩選，須依目標版本核對。'] : [] };
    const values = [];
    try {
        collectAppends({ block: method.body, target, program, versionBranch, resolveTag, substitute,
            accept: () => true, values, pending, skipUndecidedBranch: true });
        const paired = pairAppends(values, { evaluate, owner: program.owner });
        result.routes = paired.routes;
        pending.push(...paired.pending);
    } catch (error) {
        result.routes = [];
        pending.push({ source: method.source, message: error.message });
    }
    return result;
}

module.exports = { resolveStaticRecipeList, resolveMultiBlockRecipeList, expandTagForeach };
