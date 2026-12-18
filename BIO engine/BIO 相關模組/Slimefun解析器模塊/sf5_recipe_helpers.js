const typeName = type => String(type || '').split('.').at(-1);
const thisCall = call => call?.kind === 'call' && (!call.receiver ||
    (call.receiver.kind === 'ref' && call.receiver.name === 'this'));

function helperCalls(block) {
    return block.flatMap(statement => statement.kind === 'if' ?
        [...helperCalls(statement.whenTrue), ...helperCalls(statement.whenFalse)] :
        thisCall(statement.expression) ? [statement.expression.name] : []);
}

function resolveRecipeHelpers(program, { evaluate, typeOf, substitute, versionBranch }) {
    const entry = program.methods.filter(method => method.name === 'registerDefaultRecipes' &&
        method.returnType === 'void' && !method.static && !method.parameters.length);
    if (entry.length !== 1) return null;
    const methods = program.methods.filter(method => method.private && !method.static && method.returnType === 'void');
    const reachable = new Set(['registerRecipe']);
    
    
    let previous;
    do {
        previous = reachable.size;
        for (const method of methods) if (helperCalls(method.body).some(name => reachable.has(name)))
            reachable.add(method.name);
    } while (previous !== reachable.size);
    if (!helperCalls(entry[0].body).some(name => name !== 'registerRecipe' && reachable.has(name))) return null;

    const routes = [], failures = [];
    let skipped = 0;
    function bind(node, env) {
        return substitute(node, env, program.owner);
    }
    function invoke(statement, env, trail, guards) {
        const call = statement.expression;
        if (!thisCall(call)) throw new Error('設備呼叫接收者未確認');
        const args = call.args.map(arg => bind(arg, env));
        const types = args.map(typeOf);
        if (types.some(type => !type || type === '<null>')) throw new Error('設備 helper 實參型別未確認：' + call.name);
        if (call.name === 'registerRecipe') {
            const [time, input, output] = args.map(evaluate);
            const stackType = types[1];
            if (types.length !== 3 || types[0] !== 'int' || stackType !== types[2] ||
                !['ItemStack', 'SlimefunItemStack', 'ItemStack[]', 'SlimefunItemStack[]'].includes(stackType) ||
                !Number.isSafeInteger(time) || time <= 0) throw new Error('無法核對 registerRecipe overload 或加工時間');
            const inputs = Array.isArray(input) ? input : [input];
            const outputs = Array.isArray(output) ? output : [output];
            if (!inputs.length || outputs.length !== 1 || [...inputs, ...outputs].some(stack =>
                stack?.kind !== 'item' || !Number.isSafeInteger(stack.qty) || stack.qty <= 0))
                throw new Error('設備 helper 的材料或單一產物未確認');
            return [{ inputs, output: outputs[0], seconds: time, registerSource: statement.source, trail, guards }];
        }
        const candidates = methods.filter(method => method.name === call.name && method.parameters.length === args.length &&
            method.parameters.every((param, i) => !param.varargs && typeName(param.type) === types[i]));
        if (candidates.length !== 1) throw new Error('設備 helper overload 無法唯一確認：' + call.name);
        const target = candidates[0];
        if (trail.length >= 16 || trail.some(edge => edge.declaration === target.source))
            throw new Error('設備 helper 遞迴或超過追蹤深度：' + call.name);
        const bindings = Object.fromEntries(target.parameters.map(({ name }, i) => [name, args[i]]));
        return walk(target.body, bindings, [...trail, {
            call: statement.source, declaration: target.source, method: target.name,
            signature: target.parameters.map(param => param.type), arguments: args
        }], guards);
    }
    function walk(block, env, trail, guards) {
        const result = [];
        for (const statement of block) {
            if (statement.kind === 'expression') result.push(...invoke(statement, env, trail, guards));
            else if (statement.kind === 'if') {
                const condition = bind(statement.condition, env);
                const branch = versionBranch(condition);
                if (branch == null) throw new Error('設備 helper 有未確認的執行期條件');
                result.push(...walk(branch ? statement.whenTrue : statement.whenFalse, env, trail,
                    [...guards, { source: statement.source, condition, selected: branch }]));
            } else throw new Error('設備 helper 有未支援的敘述：' + (statement.syntax || statement.kind));
        }
        return result;
    }
    function runEntry(block, guards = []) {
        for (const statement of block) {
            try {
                if (statement.kind === 'if') {
                    const branch = versionBranch(statement.condition);
                    if (branch == null) throw new Error('設備 helper 有未確認的執行期條件');
                    skipped += helperCalls(branch ? statement.whenFalse : statement.whenTrue).length;
                    runEntry(branch ? statement.whenTrue : statement.whenFalse,
                        [...guards, { source: statement.source, condition: statement.condition, selected: branch }]);
                } else {
                    const found = walk([statement], {}, [], guards);
                    for (const route of found) if (route.trail.length)
                        routes.push({ ...route, source: statement.source, entry: entry[0].source });
                }
            } catch (error) {
                failures.push({ source: statement.source, expression: statement.expression ?? statement.condition, message: error.message });
            }
        }
    }
    runEntry(entry[0].body);
    return { routes, failures, skipped };
}

// The retained recipe may hold a warnings array shared with other recipes (for example a
// multiblock list's warnings, passed to every route and machine tier). Never mutate it in place:
// give the retained recipe its own copy, and only when something new is merged.
function absorbDuplicateWarnings(existing, warnings) {
    const current = Array.isArray(existing.warnings) ? existing.warnings : [];
    const merged = [...new Set((Array.isArray(warnings) ? warnings : []).filter(text => !current.includes(text)))];
    if (merged.length || !Array.isArray(existing.warnings)) existing.warnings = [...current, ...merged];
    return merged;
}

module.exports = { resolveRecipeHelpers, absorbDuplicateWarnings };
