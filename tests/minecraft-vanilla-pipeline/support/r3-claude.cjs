'use strict';
const path = require('node:path'), fs = require('node:fs');
const root = path.resolve(process.argv[2]);
const { evaluate, digest } = require(path.join(root, 'review.cjs'));
const targets = require(path.join(root, 'targets.cjs'));
const h = 'b'.repeat(64), plugins = [{ name: 'SF', sha256: h }];
const PROD = 'ELECTRIC_INGOT_FACTORY', WASH = 'ELECTRIC_DUST_WASHER', COLD = 'FREEZER_2';
const pin = { paperBuild: 'MC26', paperSha256: h, jarSha256: h, exporterSha256: h, sessionId: 'S1', captureId: 'C1', context: 'freezer-false', pluginHash: digest(JSON.stringify(plugins)) };
const ids = [PROD, WASH, 'FREEZER', 'FREEZER_2', 'FREEZER_3'];
const cfg = { getSpeed: 1, getEnergyConsumption: 2 };
function bundle(events, reg = true) {
  const all = (reg ? [{ kind: 'processing-registration', phase: 'startup-postsetup' }] : []).concat(events);
  return structuredClone({
    manifest: { ...pin, plugins },
    registry: { ...pin, items: ids.map(id => ({ id, enabled: true, runtimeConfiguration: cfg, settings: { 'use-vanilla-ratios': false } })) },
    probe: { ...pin, truncated: false, failures: 0, events: all.map((e, i) => ({ ...e, sessionId: 'S1', captureId: 'C1', sequence: i + 1 })) },
  });
}
const inv = () => ({ contents: Array(27).fill(null) });
function tick(id, o = {}) {
  const base = { machineId: PROD, thread: 7, executionContextVerified: true, executionId: id, location: 'w:1', deviceScopeId: 'dev1', effectiveConfiguration: { ...cfg }, inventory: inv(), operation: { active: false, available: true }, charge: 10, ...o };
  return [{ ...structuredClone(base), kind: 'execution-before' }, { ...structuredClone(base), kind: 'execution-after' }];
}
const sand = n => ({ material: 'minecraft:sand', plain: true, amount: n });
const salt = { slimefunId: 'SALT', amount: 1 };
function washer({ startThread = 7, midThread = startThread, endThread = startThread, sandBefore = 1, deliver = true } = {}) {
  const w = { machineId: WASH, effectiveConfiguration: { legacyMode: false, speed: 1 } };
  const [b, a] = tick('x-start', { ...w, thread: startThread });
  b.inventory.contents[19] = sand(sandBefore);
  if (sandBefore > 1) a.inventory.contents[19] = sand(sandBefore - 1);
  a.operation = { active: true, available: true, operationId: 'op1' };
  const sel = { ...structuredClone(b), kind: 'dynamic-recipe-selection', selected: true, inputs: [sand(1)], outputs: [salt], ticks: 4 };
  const [m1, m2] = tick('x-mid', { ...w, thread: midThread });
  m1.operation = { active: true, available: true, operationId: 'op1', isFinished: false }; m2.operation = { ...m1.operation };
  const [f, z] = tick('x-end', { ...w, thread: endThread });
  f.operation = { active: true, available: true, operationId: 'op1', isFinished: true, results: [salt] };
  f.charge = 8; z.charge = 6;
  if (deliver) z.inventory.contents[24] = salt;
  return [b, sel, a, m1, m2, f, z];
}
const out = [];
function run(name, x, note) {
  let r; try { r = evaluate(x, pin); } catch (e) { r = { status: 'THROW:' + e.message, rows: [] }; }
  out.push({ name, status: r.status, rows: r.rows.map(t => t.status), stop: r.stop ?? null, note, verified: r.executionVerified === true });
  return r;
}
const gold = () => { const p = tick('p'); p[0].inventory.contents[19] = { slimefunId: 'GOLD_DUST', amount: 1 }; p[1].inventory.contents[24] = { slimefunId: 'GOLD_4K', amount: 1 }; return p; };
run('A0 washer positive baseline (single thread)', bundle(washer()));
run('A1 wrong material in production pair', bundle((() => { const p = gold(); p[0].inventory.contents[19].slimefunId = 'DIRT'; return p; })()), 'manual-only by design');
run('A2 nothing consumed, nothing delivered (production)', bundle(tick('p')), 'manual-only by design');
run('A3 washer consumed 1 of 2 sand', bundle(washer({ sandBefore: 2 })), 'correct processing, rejected by strict single-item rule');
run('A4 washer finished but salt not stored', bundle(washer({ deliver: false })));
run('A5 washer: completion tick on another async thread', bundle(washer({ endThread: 9 })), 'FALSE NEGATIVE: same device, same operationId');
run('A6 washer: progress tick on another async thread', bundle(washer({ midThread: 9 })), 'FALSE NEGATIVE: same device, same operationId');
run('A7 completion from a different device', bundle((() => { const e = washer(); e[5].deviceScopeId = e[6].deviceScopeId = 'dev2'; return e; })()));
run('A8 pair split across devices', bundle((() => { const p = gold(); p[1].location = 'w:2'; return p; })()));
run('A9 cross-session event', (() => { const x = bundle(gold()); x.probe.events[2].sessionId = 'S0'; return x; })());
run('A10 cross-capture registry', (() => { const x = bundle(gold()); x.registry.captureId = 'C0'; return x; })());
run('A11 pin from previous session', (() => { const x = bundle(gold()); for (const o of [x.manifest, x.registry, x.probe]) o.sessionId = 'S0'; x.probe.events.forEach(e => e.sessionId = 'S0'); return x; })());
run('A12 capacity exhausted (50000)', bundle(Array.from({ length: 25000 }, (_, i) => tick('t' + i)).flat()));
run('A13 capacity stop line (>=45000) still structural', bundle(Array.from({ length: 22500 }, (_, i) => tick('t' + i)).flat()), 'stop flag only');
run('A14 truncated flag', (() => { const x = bundle(gold()); x.probe.truncated = true; return x; })());
run('A15 replayed pair, same executionId', bundle([...gold(), ...gold()]));
run('A16 replayed completion, new executionId', bundle((() => { const e = washer(); const d = structuredClone(e.slice(5)); d.forEach(t => t.executionId = 'x-replay'); return [...e, ...d]; })()));
run('A17 sequence replay', (() => { const x = bundle(gold()); x.probe.events[2].sequence = 2; return x; })());
run('A18 abrupt tick', bundle((() => { const p = gold(); p[1].kind = 'execution-abrupt'; return p; })()));
run('A19 incomplete (before only)', bundle(gold().slice(0, 1)));
run('A20 missing registration', bundle(gold(), false));
run('A21 registration only for unrelated machine', (() => { const x = bundle(gold()); x.probe.events[0].machineId = 'UNRELATED'; return x; })(), 'registration is not bound to target');
run('A22 freezer label vs setting mismatch', (() => { const x = bundle(tick('c', { machineId: COLD })); x.registry.items[3].settings['use-vanilla-ratios'] = true; return x; })());
run('A23 observed config differs from registry', bundle(tick('p', { effectiveConfiguration: { getSpeed: 2, getEnergyConsumption: 2 } })));
run('A24 plugin digest not sha256', (() => { const x = bundle(gold()); x.manifest.plugins = [{ name: 'SF', sha256: 'zz' }]; return x; })());
run('A25 jar digest mismatch', (() => { const x = bundle(gold()); x.manifest.jarSha256 = 'c'.repeat(64); return x; })());
const idle = run('A26 only idle ticks on a target', bundle(tick('p')));
const t = targets('freezer-false', idle).find(v => v.machine === PROD);
out.push({ name: 'A27 targets() state for idle-only machine', status: t.state, rows: [], note: 'idle observation is labelled the same as a processed one', verified: t.executionVerified });
const split = evaluate(bundle(washer({ endThread: 9 })), pin);
out.push({ name: 'A28 targets() state after thread split', status: targets('freezer-false', split).find(v => v.machine === WASH).state, rows: [], verified: false });
console.log(out.map(o => [o.name, o.status, [...new Set(o.rows)].slice(0, 4).join(','), o.stop === true ? 'stop=true' : '', o.note || ''].join(' | ')).join('\n'));
console.log('any executionVerified=true:', out.some(o => o.verified));
if (process.argv[3]) fs.writeFileSync(process.argv[3], JSON.stringify(out, null, 2));
