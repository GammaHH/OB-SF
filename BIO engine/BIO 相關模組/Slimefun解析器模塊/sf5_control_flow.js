function proveControlFlowDelegation(method, version) {
    if (version !== 1 || !method || typeof method.name !== 'string' || !Array.isArray(method.params) ||
        method.params.some(param => !param || typeof param.name !== 'string') || method.controlFlow?.kind !== 'block')
        return { proven: false, reason: '缺少必要的控制流程結構' };
    let budget = 1000;
    const booleanParameters = new Set((method.params || []).filter(param => param.type === 'boolean').map(param => param.name));
    function visit(node, states) {
        if (!node || --budget < 0) return null;
        if (node.kind === 'block') {
            if (!Array.isArray(node.statements)) return null;
            for (const statement of node.statements) {
                states = visit(statement, states);
                if (!states) return null;
            }
            return states;
        }
        if (node.kind === 'empty') return states;
        if (node.kind === 'if') {
            const condition = node.condition;
            if (condition?.kind === 'literal' && typeof condition.value === 'boolean')
                return visit(condition.value ? node.then : node.else || { kind: 'empty' }, states);
            if (condition?.kind !== 'ref' || !booleanParameters.has(condition.name)) return null;
            const left = visit(node.then, states);
            const right = visit(node.else || { kind: 'empty' }, states);
            return left && right ? [...new Set([...left, ...right])] : null;
        }
        if (node.kind === 'expression') {
            const call = node.expression;
            if (call?.kind !== 'call' || call.receiver?.kind !== 'ref' || call.receiver.name !== 'super' ||
                call.name !== method.name || call.args?.length !== method.params.length ||
                !Array.isArray(call.args) ||
                call.args.some((arg, index) => !arg || arg.kind !== 'ref' || arg.name !== method.params[index].name)) return null;
            return states.map(count => count + 1);
        }
        return null;
    }
    const paths = visit(method.controlFlow, [0]);
    return paths?.length && paths.every(count => count === 1)
        ? { proven: true, basis: 'ALL_BRANCHES_FORWARD_ONCE' }
        : { proven: false, reason: '控制流程存在未證明或非單次父類委派的路徑' };
}

module.exports = { proveControlFlowDelegation };
