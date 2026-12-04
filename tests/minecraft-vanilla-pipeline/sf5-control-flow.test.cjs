const test = require('node:test');
const assert = require('node:assert/strict');
const { proveControlFlowDelegation } = require('../../BIO engine/BIO 相關模組/Slimefun解析器模塊/sf5_control_flow');
const empty = { kind: 'empty' };
const delegate = { kind: 'expression', expression: { kind: 'call', name: 'register',
    receiver: { kind: 'ref', name: 'super' }, args: [{ kind: 'ref', name: 'enabled' }] } };
const method = statements => ({ name: 'register', params: [{ name: 'enabled', type: 'boolean' }],
    controlFlow: { kind: 'block', statements } });

test('control flow proves both boolean branches and a selected literal branch', () => {
    for (const condition of [{ kind: 'ref', name: 'enabled' }, { kind: 'literal', value: true }]) {
        assert.equal(proveControlFlowDelegation(method([{ kind: 'if', condition, then: delegate, else: delegate }]), 1).proven, true);
    }
    assert.equal(proveControlFlowDelegation(method([empty, delegate]), 1).proven, true);
});

test('control flow rejects incomplete branches, return, throw, duplicates and opaque guards', () => {
    for (const statements of [[], [delegate, delegate], [{ kind: 'return' }, delegate], [{ kind: 'throw' }, delegate],
        [{ kind: 'if', condition: { kind: 'ref', name: 'enabled' }, then: delegate }],
        [{ kind: 'if', condition: { kind: 'call', name: 'getCapacity' }, then: delegate, else: delegate }]]) {
        assert.equal(proveControlFlowDelegation(method(statements), 1).proven, false);
    }
});

test('control flow rejects old structures, altered forwarding arguments and unsupported loops', () => {
    assert.equal(proveControlFlowDelegation(method([delegate]), undefined).proven, false);
    assert.equal(proveControlFlowDelegation({ name: 'register' }, 1).proven, false);
    assert.equal(proveControlFlowDelegation(method([{ kind: 'unsupported-control-flow', syntax: 'WHILE_LOOP' }]), 1).proven, false);
    const changed = structuredClone(delegate);
    changed.expression.args[0] = { kind: 'literal', value: true };
    assert.equal(proveControlFlowDelegation(method([changed]), 1).proven, false);
});

test('control flow fails closed for malformed AST and exhausted traversal budget', () => {
    for (const value of [null, {}, { name: 'register', params: [null] }])
        assert.equal(proveControlFlowDelegation(value, 1).proven, false);
    for (const node of [{ kind: 'block' }, { kind: 'block', statements: null }, null])
        assert.equal(proveControlFlowDelegation(method([node, delegate]), 1).proven, false);
    const broken = structuredClone(delegate);
    broken.expression.args = [null];
    assert.equal(proveControlFlowDelegation(method([broken]), 1).proven, false);
    assert.equal(proveControlFlowDelegation(method([...Array(1000).fill(empty), delegate]), 1).proven, false);
});
