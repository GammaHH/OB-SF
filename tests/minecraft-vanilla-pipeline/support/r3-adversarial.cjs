'use strict';
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const RUN = path.resolve(process.argv[2]), TMP = path.resolve(process.argv[3]);
const { evaluate, digest } = require(path.join(RUN, 'review.cjs'));
const targets = require(path.join(RUN, 'targets.cjs'));
const { validateBundle } = require(path.join(RUN, '../lib/sf5-runtime-probe.cjs'));
const pins = JSON.parse(fs.readFileSync(path.join(RUN, 'pins.json')));
const clone = x => structuredClone(x);
const results = [];
function record(id, area, expectation, observed, verdict, note = '') { results.push({ id, area, expectation, observed, verdict, note }); }

const SF = 'a'.repeat(64);
const WASH = ['ELECTRIC_DUST_WASHER', 'ELECTRIC_DUST_WASHER_2', 'ELECTRIC_DUST_WASHER_3'];
const PROD = ['ELECTRIC_INGOT_FACTORY', 'ELECTRIC_INGOT_FACTORY_2', 'ELECTRIC_INGOT_FACTORY_3', 'ELECTRIC_INGOT_PULVERIZER',
  'ELECTRIC_ORE_GRINDER', 'ELECTRIC_ORE_GRINDER_2', 'ELECTRIC_ORE_GRINDER_3', 'ELECTRIC_SMELTERY', 'ELECTRIC_SMELTERY_2'];
const COLD = ['FREEZER', 'FREEZER_2', 'FREEZER_3'];
const speedOf = id => id.endsWith('_3') ? 10 : id.endsWith('_2') ? 2 : 1;
const plugins = [{ name: 'ObsfSf5Registry', enabled: true, sha256: pins.exporterSha256 }, { name: 'Slimefun', enabled: true, sha256: pins.jarSha256 }];
function basePin(extra = {}) {
  return { paperBuild: 'git-Paper-26.1.2', paperSha256: SF, jarSha256: pins.jarSha256, exporterSha256: pins.exporterSha256,
    sessionId: 'sess-1', captureId: 'cap-1', context: 'freezer-false', pluginHash: digest(JSON.stringify(plugins)), ...extra };
}
function registry(pin) {
  return { ...pin, items: [...WASH, ...PROD, ...COLD].map(id => ({ id, enabled: true,
    runtimeConfiguration: { getCapacity: 128, getEnergyConsumption: WASH.includes(id) ? 3 : 6, getSpeed: speedOf(id) },
    settings: { 'use-vanilla-ratios': false } })) };
}
const inv = () => Array(45).fill(null);
let uid = 0; const nid = p => p + (++uid);
function tick(machineId, loc, thread, { before = {}, after = {} } = {}) {
  const exec = nid('exec-'), scope = 'scope-' + machineId + '@' + loc;
  const cfg = WASH.includes(machineId) ? { legacyMode: false, speed: speedOf(machineId) }
    : { getSpeed: speedOf(machineId), getEnergyConsumption: WASH.includes(machineId) ? 3 : 6, getCapacity: 128 };
  const common = { machineId, providerId: machineId, consumerMachineId: machineId, executionContextVerified: true, executionId: exec,
    location: loc, deviceScopeId: scope, thread, layer: 'Machine Execution', effectiveConfiguration: cfg };
  const b = { ...clone(common), kind: 'execution-before', inventory: { available: true, contents: inv() }, operation: { available: true, active: false }, charge: 100, ...before };
  const a = { ...clone(common), kind: 'execution-after', inventory: { available: true, contents: inv() }, operation: { available: true, active: false }, charge: 100, ...after };
  return [b, a];
}
const sand = { material: 'minecraft:sand', amount: 1, plain: true, slimefunId: null, bytes: 'c2FuZA==' };
const salt = n => ({ material: 'minecraft:sugar', amount: n, plain: false, slimefunId: 'SALT', bytes: 'c2FsdA==' });
function saltChain(machineId, loc, threads, { starvedFinish = false, preSalt = 0, deliverSlot = 24 } = {}) {
  const ticks = Math.floor(4 / speedOf(machineId)), energy = 3, op = nid('op-');
  const ev = [];
  const [b, a] = tick(machineId, loc, threads[0]);
  b.inventory.contents[19] = clone(sand); if (preSalt) { b.inventory.contents[24] = salt(preSalt); a.inventory.contents[24] = salt(preSalt); }
  a.operation = { available: true, active: true, operationId: op, getProgress: 0, getTotalTicks: ticks, isFinished: ticks === 0, results: [salt(1)] };
  const sel = { ...clone(b), kind: 'dynamic-recipe-selection', selected: true, inputs: [clone(sand)], outputs: [salt(1)], ticks, evidenceRole: 'dynamic-selection-not-completed-processing' };
  delete sel.inventory; delete sel.operation; delete sel.charge;
  ev.push(b, sel, a);
  let charge = 100;
  for (let p = 0; p < ticks; p++) {
    const [pb, pa] = tick(machineId, loc, threads[1 + p] ?? threads.at(-1));
    for (const x of [pb, pa]) { x.executionId = pb.executionId; if (preSalt) x.inventory.contents[24] = salt(preSalt); }
    pb.operation = { available: true, active: true, operationId: op, getProgress: p, getTotalTicks: ticks, isFinished: false, results: [salt(1)] };
    pa.operation = { ...clone(pb.operation), getProgress: p + 1, isFinished: p + 1 >= ticks };
    pb.charge = charge; charge -= energy; pa.charge = charge;
    ev.push(pb, pa);
  }
  if (starvedFinish) {
    const [sb, sa] = tick(machineId, loc, threads.at(-1));
    sa.executionId = sb.executionId;
    for (const x of [sb, sa]) { x.operation = { available: true, active: true, operationId: op, getProgress: ticks, getTotalTicks: ticks, isFinished: true, results: [salt(1)] }; x.charge = 1; if (preSalt) x.inventory.contents[24] = salt(preSalt); }
    ev.push(sb, sa); charge = 100;
  }
  const [f, z] = tick(machineId, loc, threads.at(-1));
  z.executionId = f.executionId;
  f.operation = { available: true, active: true, operationId: op, getProgress: ticks, getTotalTicks: ticks, isFinished: true, results: [salt(1)] };
  z.operation = { available: true, active: false };
  f.charge = charge; z.charge = charge - energy;
  if (preSalt) f.inventory.contents[24] = salt(preSalt);
  if (deliverSlot === 25) { f.inventory.contents[24] = { material: 'minecraft:stone', amount: 64, plain: true, slimefunId: null }; z.inventory.contents[24] = clone(f.inventory.contents[24]); z.inventory.contents[25] = salt(1); }
  else z.inventory.contents[24] = salt(preSalt + 1);
  ev.push(f, z);
  return ev;
}
function capture(events, pin = basePin(), mutate) {
  const reg = registry(pin);
  const all = [{ kind: 'agent-start', layer: 'Instrumentation', thread: 1 }, { kind: 'processing-registration', phase: 'startup-postsetup', layer: 'Instrumentation', thread: 1 }, ...events]
    .map((e, i) => ({ ...clone(e), sessionId: pin.sessionId, captureId: pin.captureId, sequence: i + 1 }));
  const x = { manifest: { ...pin, plugins: clone(plugins) }, registry: reg, probe: { ...pin, truncated: false, failures: 0, events: all } };
  mutate?.(x);
  return x;
}
function run(x, pin = basePin()) { try { return evaluate(x, pin); } catch (e) { return { status: 'THROW_' + e.message, rows: [], executionVerified: false }; } }
const statuses = r => r.rows.map(t => t.status);
const saltCount = r => r.rows.filter(t => t.status === 'SALT_REVIEW_CANDIDATE').length;

{ const r = run(capture(saltChain('ELECTRIC_DUST_WASHER_3', 'W3', [1, 1]))); record('A00', 'baseline', 'tier III chain, one thread: SALT_REVIEW_CANDIDATE', r.status + ' salt=' + saltCount(r), saltCount(r) === 1 && r.status === 'STRUCTURAL_ONLY' ? 'OK' : 'UNEXPECTED'); }
{ const r = run(capture(saltChain('ELECTRIC_DUST_WASHER_3', 'W3', [1, 57]))); record('A01', 'thread / cross-tick', 'legit: selection tick on main thread (menu open), finish tick on async scheduler thread -> should stay SALT_REVIEW_CANDIDATE', r.status + ' ' + JSON.stringify(statuses(r)), saltCount(r) === 1 ? 'OK' : 'FALSE_REJECT'); }
{ const r = run(capture(saltChain('ELECTRIC_DUST_WASHER', 'W1', [1, 1, 1, 1, 1, 1]))); record('A02', 'baseline progress ticks', 'tier I: 4 progress ticks, one thread', r.status + ' salt=' + saltCount(r), saltCount(r) === 1 ? 'OK' : 'UNEXPECTED'); }
{ const r = run(capture(saltChain('ELECTRIC_DUST_WASHER', 'W1', [1, 61, 62, 61, 63, 62]))); record('A03', 'thread / cross-tick', 'legit: tier I progress ticks spread over Craft Scheduler threads', r.status + ' ' + JSON.stringify(statuses(r)), saltCount(r) === 1 ? 'OK' : 'FALSE_REJECT'); }
{ const ch = saltChain('ELECTRIC_DUST_WASHER_2', 'W2', [5, 5, 5, 5]); const other = tick('ELECTRIC_INGOT_FACTORY', 'P1', 5);
  const mixed = [ch[0], ch[1], ch[2], { kind: 'interaction-before', layer: 'Player Interaction', thread: 1 }, ...other, { kind: 'processing-registration', phase: 'other-registration', layer: 'Instrumentation', thread: 1 }, ...ch.slice(3)];
  const r = run(capture(mixed)); record('A04', 'interleaving', 'unrelated legal events between selection and completion accepted', r.status + ' salt=' + saltCount(r), saltCount(r) === 1 && r.status === 'STRUCTURAL_ONLY' ? 'OK' : 'UNEXPECTED'); }
{ const r = run(capture(saltChain('ELECTRIC_DUST_WASHER_3', 'W3', [1, 1], { starvedFinish: true }))); record('A05', 'operation / finish', 'legit: one starved finishing tick then real finish -> should stay SALT_REVIEW_CANDIDATE', r.status + ' ' + JSON.stringify(statuses(r)), saltCount(r) === 1 ? 'OK' : 'FALSE_REJECT', 'fail-closed, no false PASS'); }
{ const r = run(capture([...saltChain('ELECTRIC_DUST_WASHER_2', 'W2', [1, 1, 1, 1]), ...saltChain('ELECTRIC_DUST_WASHER_2', 'W2', [1, 1, 1, 1])])); record('A06', 'operation identity', 'two operations on one washer -> 2 candidates', r.status + ' salt=' + saltCount(r), saltCount(r) === 2 ? 'OK' : 'UNEXPECTED'); }
{ const r = run(capture(saltChain('ELECTRIC_DUST_WASHER_3', 'W3', [1, 1], { preSalt: 10 }))); record('A07', 'quantity', '10 salt already in slot 24, +1 delivered -> accepted (delta counted)', r.status + ' salt=' + saltCount(r), saltCount(r) === 1 ? 'OK' : 'UNEXPECTED'); }
{ const r = run(capture(saltChain('ELECTRIC_DUST_WASHER_3', 'W3', [1, 1], { deliverSlot: 25 }))); record('A08', 'delivery', 'slot 24 occupied, salt lands in 25 -> accepted', r.status + ' salt=' + saltCount(r), saltCount(r) === 1 ? 'OK' : 'UNEXPECTED'); }
{ const ev = saltChain('ELECTRIC_DUST_WASHER_3', 'W3', [1, 1]); ev.at(-1).inventory.contents[24] = salt(2);
  const r = run(capture(ev)); record('A09', 'wrong quantity', 'salt +2 at completion -> reject', r.status + ' ' + JSON.stringify(statuses(r)), r.status !== 'STRUCTURAL_ONLY' && !saltCount(r) ? 'OK' : 'MISSED'); }
{ const ev = saltChain('ELECTRIC_DUST_WASHER_3', 'W3', [1, 1]); ev.at(-1).inventory.contents[24] = null;
  const r = run(capture(ev)); record('A10', 'undelivered output', 'operation ends, no salt in 24/25 -> reject', r.status + ' ' + JSON.stringify(statuses(r)), r.status !== 'STRUCTURAL_ONLY' && !saltCount(r) ? 'OK' : 'MISSED'); }
{ const ev = saltChain('ELECTRIC_DUST_WASHER_3', 'W3', [1, 1]); ev[0].inventory.contents[19] = { material: 'minecraft:gravel', amount: 1, plain: true, slimefunId: null };
  const r = run(capture(ev)); record('A11', 'wrong material', 'slot 19 held gravel -> reject', r.status + ' ' + JSON.stringify(statuses(r)), r.status !== 'STRUCTURAL_ONLY' ? 'OK' : 'MISSED'); }
{ const ev = saltChain('ELECTRIC_DUST_WASHER_3', 'W3', [1, 1]); for (const e of ev.slice(-2)) { e.location = 'W3b'; e.deviceScopeId = 'scope-other'; }
  const r = run(capture(ev)); record('A12', 'cross-device', 'completion from different location/scope -> reject', r.status + ' ' + JSON.stringify(statuses(r)), r.status !== 'STRUCTURAL_ONLY' ? 'OK' : 'MISSED'); }
{ const ev = saltChain('ELECTRIC_DUST_WASHER_3', 'W3', [1, 1]); for (const e of ev.slice(-2)) e.effectiveConfiguration.legacyMode = true;
  const r = run(capture(ev)); record('A13', 'cross-config', 'legacyMode differs between selection and finish -> reject', r.status + ' ' + JSON.stringify(statuses(r)), r.status !== 'STRUCTURAL_ONLY' ? 'OK' : 'MISSED'); }
{ const x = capture(saltChain('ELECTRIC_DUST_WASHER_3', 'W3', [1, 1])); x.registry.items.find(i => i.id === 'ELECTRIC_DUST_WASHER_3').runtimeConfiguration.getEnergyConsumption = 5;
  const r = run(x); record('A14', 'cross-config', 'charge delta 3 vs registry 5 -> reject', r.status + ' ' + JSON.stringify(statuses(r)), r.status !== 'STRUCTURAL_ONLY' ? 'OK' : 'MISSED'); }
{ const [b, a] = tick('ELECTRIC_SMELTERY', 'B1', 9); b.inventory.contents[19] = { slimefunId: 'IRON_DUST', amount: 7 }; a.operation = { available: true, active: true, operationId: 'opX' };
  const r = run(capture([b, a])); const row = r.rows[0];
  record('A15', 'B01 structural', 'production pair stays STRUCTURAL_ONLY with MANUAL review fields and executionVerified=false', r.status + ' review=' + JSON.stringify(row?.review), r.status === 'STRUCTURAL_ONLY' && row.review.material === 'MANUAL' && row.executionVerified === false ? 'OK' : 'UNEXPECTED'); }
{ const [b, a] = tick('ELECTRIC_ORE_GRINDER', 'O1', 9); b.operation = { available: true, active: true, operationId: 'opA' }; a.operation = { available: true, active: true, operationId: 'opB' };
  const r = run(capture([b, a])); record('A16', 'operation consistency', 'active op id changes inside one tick -> reject', r.status + ' ' + JSON.stringify(statuses(r)), r.status !== 'STRUCTURAL_ONLY' ? 'OK' : 'MISSED'); }
{ const [b, a] = tick('ELECTRIC_INGOT_FACTORY', 'P1', 9); for (const e of [b, a]) e.effectiveConfiguration.getMaxUseCount = 3;
  const r = run(capture([b, a])); record('A17', 'configuration', 'unknown effective config key -> reject', r.status + ' ' + JSON.stringify(statuses(r)), r.status !== 'STRUCTURAL_ONLY' ? 'OK' : 'MISSED'); }
{ const [b, a] = tick('FREEZER', 'F1', 9); for (const e of [b, a]) e.effectiveConfiguration.getCapacity = 256;
  const r = run(capture([b, a])); record('A18', 'configuration', 'freezer capacity differs from registry -> reject', r.status + ' ' + JSON.stringify(statuses(r)), r.status !== 'STRUCTURAL_ONLY' ? 'OK' : 'MISSED'); }
{ const [b, a] = tick('ELECTRIC_INGOT_FACTORY', 'P1', 9); a.executionContextVerified = false;
  const r = run(capture([b, a])); record('A19', 'context', 'after event outside verified tick context -> reject', r.status + ' ' + JSON.stringify(statuses(r)), r.status !== 'STRUCTURAL_ONLY' ? 'OK' : 'MISSED'); }
{ const [b] = tick('ELECTRIC_INGOT_FACTORY', 'P1', 9); const ab = { kind: 'execution-abrupt', layer: 'Machine Execution', thread: 9, failureStatus: 'ABRUPT', executionId: b.executionId };
  const r = run(capture([b, ab])); record('A20', 'abrupt (legacy, no machineId/scope)', 'old abrupt without machine/scope -> capture fails', r.status + ' ' + JSON.stringify(statuses(r)), r.status !== 'STRUCTURAL_ONLY' ? 'OK' : 'MISSED'); }
{ const [b] = tick('ELECTRIC_INGOT_FACTORY', 'P1', 9); const ab = { kind: 'execution-abrupt', layer: 'Machine Execution', thread: 9, machineId: 'ELECTRIC_INGOT_FACTORY', failureStatus: 'ABRUPT' };
  const r = run(capture([b, ab])); record('A21', 'abrupt (no executionId)', 'abrupt without executionId -> capture fails', r.status, r.status !== 'STRUCTURAL_ONLY' ? 'OK' : 'MISSED'); }
{ const ev = saltChain('ELECTRIC_DUST_WASHER_3', 'W3', [1, 1]); const f = ev.at(-2), z = ev.pop();
  const ab = { ...clone(f), kind: 'execution-abrupt', failureStatus: 'ABRUPT' }; delete ab.inventory; delete ab.charge; ev.push(ab);
  const r = run(capture(ev)); const row = r.rows.find(t => t.status === 'FAIL_ABRUPT');
  const t = targets('freezer-false', r).find(t => t.machine === 'ELECTRIC_DUST_WASHER_3');
  record('A22', 'abrupt localisation (B03)', 'abrupt at finish tick: row FAIL_ABRUPT keeps location/scope; target FAIL_EVENT', r.status + ' row.location=' + row?.location + ' row.scope=' + row?.scope + ' target=' + t.state, row && row.location === 'W3' && row.scope && t.state === 'FAIL_EVENT' ? 'OK' : 'UNEXPECTED'); }
{ const x = capture(tick('ELECTRIC_INGOT_FACTORY', 'P1', 9)); const extra = clone(x.probe.events.slice(2)); extra.forEach((e, i) => e.sequence = i + 1); x.probe.events.push(...extra);
  const r = run(x); record('A23', 'capture binding / splice', 'events from a second cumulative export appended -> reject', r.status, r.status !== 'STRUCTURAL_ONLY' ? 'OK' : 'MISSED'); }
for (const [id, n, expectFail] of [['A24', 49999, false], ['A25', 50000, true]]) {
  const x = capture(tick('ELECTRIC_INGOT_FACTORY', 'P1', 9)); const filler = { kind: 'class-transformed', layer: 'Instrumentation', thread: 1 };
  while (x.probe.events.length < n) x.probe.events.push({ ...filler, sessionId: 'sess-1', captureId: 'cap-1', sequence: x.probe.events.length + 1 });
  const r = run(x); record(id, 'capacity / truncation', n + ' events -> ' + (expectFail ? 'reject' : 'accept, stop flag true'), r.status + ' used=' + r.used + ' remaining=' + r.remaining + ' stop=' + r.stop, (r.status !== 'STRUCTURAL_ONLY') === expectFail && (expectFail || r.stop === true) ? 'OK' : 'UNEXPECTED');
}
{ const x = capture(tick('ELECTRIC_INGOT_FACTORY', 'P1', 9)); x.manifest.plugins.push({ name: 'Other', enabled: true, issue: 'no code source' });
  const r = run(x); record('A26', 'manifest / environment', 'plugin entry without sha256 -> reject', r.status, r.status !== 'STRUCTURAL_ONLY' ? 'OK' : 'MISSED'); }
{ const x = capture(tick('ELECTRIC_INGOT_FACTORY', 'P1', 9)); x.manifest.plugins.push({ name: 'Unapproved', enabled: true, sha256: 'b'.repeat(64) });
  const pin = basePin({ pluginHash: digest(JSON.stringify(x.manifest.plugins)) });
  const r = run(x, pin); record('A27', 'manifest / artifact identity (B04)', 'extra unapproved plugin, pin derived from bundle itself -> automation accepts; only the manual inventory step can catch it', r.status, r.status === 'STRUCTURAL_ONLY' ? 'GAP_CONFIRMED' : 'CAUGHT'); }
{ const [b, a] = tick('ELECTRIC_INGOT_FACTORY', 'P1', 9); const s = { ...clone(b), kind: 'dynamic-recipe-selection', selected: true };
  const r = run(capture([b, s, a])); record('A28', 'pair order', 'production group with a selection event (only washers emit them) -> evaluate accepts; validateBundle layer rejects', r.status, r.status === 'STRUCTURAL_ONLY' ? 'INFO' : 'CAUGHT'); }
{ const r = run(capture(tick('ELECTRIC_ORE_GRINDER_2', 'O2', 9))); const t = targets('freezer-false', r).filter(t => t.machine === 'ELECTRIC_ORE_GRINDER_2');
  record('A29', 'targets', 'O1 and O2 on same machine get the same state (time window left to manual review)', JSON.stringify(t.map(x => x.id + ':' + x.state)), t.length === 2 && t[0].state === t[1].state ? 'INFO' : 'UNEXPECTED'); }
{ const bad = results.filter(r => /RUNTIME VERIFIED|RUNTIME_VERIFIED|EXECUTION_VERIFIED|\bPASS\b/.test(r.observed)); const allT = targets('freezer-false', run(capture(saltChain('ELECTRIC_DUST_WASHER_3', 'W3', [1, 1])))).concat(targets('freezer-true', {}));
  const flags = allT.every(t => t.executionVerified === false && Object.values(t.manualChecks).every(v => v === 'NOT VERIFIED'));
  record('A30', 'STRUCTURAL_ONLY claim', 'no status/row/target claims runtime or PASS; executionVerified=false everywhere', 'observed-claims=' + bad.length + ' targetsFlagsOk=' + flags, !bad.length && flags ? 'OK' : 'UNEXPECTED'); }

function writeBundle(dir, events, { mutateManifest, mutateRegistry, mutateProbe, extraFile } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const session = 'sess-B', cap = 'cap-B';
  const reg = { schemaVersion: 1, minecraftVersion: '26.1.2', paperBuild: 'git-Paper-26.1.2', sf5Version: '5.3.3', descriptorVersion: '5.0.0-UNOFFICIAL',
    sf5Commit: pins.sourceCommit, jarSha256: pins.jarSha256, capturedAt: new Date().toISOString(), phase: 'after-startup-postsetup-recipe-refresh', sessionId: session, captureId: cap,
    plainChainmailLookup: { HELMET: 'NO_MATCH' },
    items: [...WASH, ...PROD, ...COLD].map(id => ({ id, className: 'x.' + id, issues: [], addon: 'Slimefun', state: 'ENABLED', enabled: true, item: { material: 'minecraft:stone', amount: 1, plain: true, slimefunId: null, bytes: 'c3RvbmU=' },
      recipeType: 'slimefun:enhanced_crafting_table', ingredients: [], recipeOutput: null, settings: { 'use-vanilla-ratios': false },
      runtimeConfiguration: { getCapacity: 128, getEnergyConsumption: WASH.includes(id) ? 3 : 6, getSpeed: speedOf(id) } })) };
  mutateRegistry?.(reg);
  const evs = [{ kind: 'agent-start', layer: 'Instrumentation', thread: 1 }, { kind: 'processing-registration', phase: 'startup-postsetup', layer: 'Instrumentation', thread: 1, machineId: 'X', inputs: [], outputs: [], ticks: 0 }, ...events]
    .map((e, i) => ({ ...clone(e), capturedAt: new Date().toISOString(), sessionId: session, captureId: cap, sequence: i + 1 }));
  const probe = { schemaVersion: 1, sessionId: session, captureId: cap, startedAt: new Date().toISOString(), capturedAt: new Date().toISOString(), instrumentationSha256: pins.instrumentationSha256,
    jarSha256: pins.jarSha256, hooksSha256: pins.hooksSha256, sourceCommit: pins.sourceCommit, executionCoverageVersion: 1, tickCompressionPolicy: 'consecutive-identical-no-progress-v1',
    tickCompression: [], truncated: false, failures: 0, events: evs };
  mutateProbe?.(probe);
  const files = {};
  for (const [name, obj] of [['registry.json', reg], ['instrumentation.json', probe]]) { const b = Buffer.from(JSON.stringify(obj, null, 2) + '\n'); fs.writeFileSync(path.join(dir, name), b); files[name] = b; }
  const paper = Buffer.from('synthetic paper jar'); const paperPath = path.join(dir, '..', path.basename(dir) + '-paper.jar'); fs.writeFileSync(paperPath, paper);
  const manifest = { schemaVersion: 1, bundle: 'SF5 Runtime Probe V1', capturedAt: new Date().toISOString(), captureTrigger: 'console-command', exporterSha256: pins.exporterSha256,
    sf5Commit: pins.sourceCommit, jarSha256: pins.jarSha256, context: 'freezer-false', plugins: clone(plugins), effectiveSettingsSource: 'registry.json#/items', sessionId: session, captureId: cap,
    paperSha256: digest(paper), files: Object.entries(files).map(([p, b]) => ({ path: p, bytes: b.length, sha256: digest(b) })) };
  mutateManifest?.(manifest);
  const mb = Buffer.from(JSON.stringify(manifest, null, 2) + '\n'); fs.writeFileSync(path.join(dir, 'manifest.json'), mb);
  if (extraFile) fs.writeFileSync(path.join(dir, 'extra.txt'), 'x');
  return { manifestSha256: digest(mb), paperPath };
}
function vb(id, area, expectation, events, opts, expectError, post) {
  const dir = path.join(TMP, id); const { manifestSha256 } = writeBundle(dir, events, opts); post?.(dir);
  let observed, ok;
  try { const r = validateBundle(dir, { ...pins, includeSnapshot: true, manifestSha256: opts?.wrongDigest ? '0'.repeat(64) : manifestSha256 }); observed = 'accepted events=' + r.snapshotData.probe.events.length; ok = !expectError; }
  catch (e) { observed = e.message; ok = !!expectError && new RegExp(expectError).test(e.message); }
  record(id, area, expectation, observed, ok ? 'OK' : 'UNEXPECTED');
}
const prodPair = () => tick('ELECTRIC_INGOT_FACTORY', 'P1', 9);
vb('B00', 'bundle baseline', 'synthetic bundle with pinned identities validates', prodPair(), {}, null);
vb('B01', 'manifest identity', 'console digest differs from manifest bytes -> reject', prodPair(), { wrongDigest: true }, 'manifest read changed');
vb('B02', 'manifest identity', 'instrumentation.json edited after manifest -> reject', prodPair(), {}, 'integrity', dir => { const f = path.join(dir, 'instrumentation.json'); fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('"thread": 9', '"thread": 8')); });
vb('B03', 'artifact identity', 'exporter not in plugin list -> reject', prodPair(), { mutateManifest: m => { m.plugins = m.plugins.filter(p => p.name !== 'ObsfSf5Registry'); } }, 'exporter capture binding');
vb('B04', 'artifact identity', 'old exporter JAR hash -> reject', prodPair(), { mutateManifest: m => { m.exporterSha256 = 'bf7808483a3458b49548bec90e3acb961eab8e702d9907e5b61599a23153ec2f'; } }, 'exporter capture binding');
vb('B05', 'artifact identity', 'SF5 JAR hash not pinned -> reject', prodPair(), { mutateManifest: m => { m.jarSha256 = 'f55657a8f6158957f301ff925c9f2481eef7d871712fbbbaa2687be29371b914'; } }, 'manifest provenance');
vb('B06', 'artifact identity', 'hooks JAR hash differs -> reject', prodPair(), { mutateProbe: p => { p.hooksSha256 = '8d206b90ea03d17e55542e817511218593deb00d95696c7f4592aefaa1a44473'; } }, 'instrumentation binding');
vb('B07', 'manifest identity', 'extra file in bundle dir -> reject', prodPair(), { extraFile: true }, 'unexpected file');
vb('B08', 'capacity / truncation', 'truncated=true -> reject', prodPair(), { mutateProbe: p => { p.truncated = true; } }, 'incomplete collection');
vb('B09', 'capacity / truncation', 'failures>0 -> reject', prodPair(), { mutateProbe: p => { p.failures = 1; } }, 'incomplete collection');
vb('B10', 'cross-config', 'freezer context label disagrees with registry -> reject', prodPair(), { mutateRegistry: r => { r.items.find(i => i.id === 'FREEZER_2').settings['use-vanilla-ratios'] = true; } }, 'Freezer setting context');

function cli(id, area, expectation, events, expectExit) {
  const dir = path.join(TMP, id), { manifestSha256, paperPath } = writeBundle(dir, events);
  const pinOut = path.join(TMP, id + '.pin.json'), recOut = path.join(TMP, id + '.review.json');
  const p = spawnSync(process.execPath, [path.join(RUN, 'pin.cjs'), dir, manifestSha256, paperPath, 'freezer-false', pinOut], { cwd: TMP, encoding: 'utf8' });
  const r = spawnSync(process.execPath, [path.join(RUN, 'review.cjs'), dir, pinOut, recOut], { cwd: TMP, encoding: 'utf8' });
  const rec = fs.existsSync(recOut) ? JSON.parse(fs.readFileSync(recOut)) : {};
  record(id, area, expectation, `pin exit=${p.status} review exit=${r.status} status=${rec.status} reason=${rec.reason || ''} executionVerified=${rec.executionVerified} rows=${JSON.stringify((rec.rows || []).map(x => x.status))}`,
    r.status === expectExit ? (expectExit === 1 && id === 'C02' ? 'FALSE_REJECT' : 'OK') : 'UNEXPECTED');
}
cli('C01', 'end-to-end', 'pin.cjs + review.cjs, tier III salt chain on one thread -> exit 2 STRUCTURAL_ONLY', saltChain('ELECTRIC_DUST_WASHER_3', 'W3', [1, 1]), 2);
cli('C02', 'end-to-end / thread', 'same chain, finish tick on async thread -> legit, but exit observed', saltChain('ELECTRIC_DUST_WASHER_3', 'W3', [1, 57]), 1);

fs.writeFileSync(path.join(TMP, 'r3-adversarial-results.json'), JSON.stringify(results, null, 2));
for (const r of results) console.log([r.id, r.verdict, r.area, r.observed].join(' | '));

{
 const assert=require('node:assert/strict');
 const rows=[];
 function test(id,fn){fn();rows.push({id,verdict:'OK'})}
 const make=()=>saltChain('ELECTRIC_DUST_WASHER_3','W3',[1,57]);
 const stalled=()=>saltChain('ELECTRIC_DUST_WASHER_3','W3',[1,57],{starvedFinish:true});
 for(const id of ['A01','A03','A05'])test(id,()=>{
  const r=results.find(x=>x.id===id);
  assert.equal(r.verdict,'OK');assert.match(r.observed,/^STRUCTURAL_ONLY .*SALT_REVIEW_CANDIDATE/);
 });
 test('C02',()=>{
  const receipt=JSON.parse(fs.readFileSync(path.join(TMP,'C02.review.json')));
  assert.match(results.find(x=>x.id==='C02').observed,/pin exit=0 review exit=2 status=STRUCTURAL_ONLY/);
  assert.equal(receipt.environment.status,'NOT VERIFIED');
  assert.equal(receipt.executionVerified,false);assert.equal(saltCount(receipt),1);
 });
 for(const [id,mutate] of Object.entries({
  THREAD:e=>e[1].thread++,
  SCOPE:e=>e.slice(-2).forEach(x=>x.deviceScopeId+='other'),
  LOCATION:e=>e.slice(-2).forEach(x=>x.location+='other'),
  MACHINE:e=>e.slice(-2).forEach(x=>x.machineId='ELECTRIC_DUST_WASHER_2'),
  CONFIG:e=>e.slice(-2).forEach(x=>x.effectiveConfiguration.legacyMode=!x.effectiveConfiguration.legacyMode),
  DUPLICATE:e=>{const pair=clone(e.slice(-2));pair.forEach(x=>x.executionId+='duplicate');e.push(...pair)},
  INCOMPLETE:e=>e.splice(-2),UNDELIVERED:e=>e.at(-1).inventory.contents[24]=null,
  FALSE_STARVATION:e=>{e[3].charge=e[4].charge=100},
  EARLY_DELIVERY:e=>e[4].inventory.contents[24]=salt(1),
  REORDER:e=>e.push(...e.splice(3,2))
 }))test(id,()=>{const e=stalled();mutate(e);assert.equal(run(capture(e)).status,'FAIL_TARGET')});
 for(const row of results.filter(x=>x.id.startsWith('B')))assert.equal(row.verdict,'OK',row.id);
 assert.equal(results.length,44);
 const server=path.join(TMP,'prestart'),sf=path.join(server,'plugins','Slimefun');
 fs.mkdirSync(sf,{recursive:true});
 const put=(n,x)=>fs.writeFileSync(path.join(server,n),x);
 put('paper.jar','paper');put('plugins/sf.jar','sf');put('plugins/exporter.jar','exporter');put('plugins/Slimefun/config.yml','freezer: false');
 fs.copyFileSync(path.join(RUN,'environment.cjs'),path.join(server,'environment.cjs'));
 put('pins.json',JSON.stringify({jarSha256:digest('sf'),exporterSha256:digest('exporter')}));
 const env=require(path.join(server,'environment.cjs'));
 const m={context:'freezer-false',paperSha256:digest('paper'),plugins:['sf','exporter'].map(s=>({sha256:digest(s)}))};
 const original=JSON.stringify(env.inventory(server,m.context));put('approved.json',original);
 const compare=(x=m,h=digest(original))=>env.verify(x,path.join(server,'approved.json'),h,path.join(server,'paper.jar'));
 test('INDEPENDENT',()=>assert.equal(compare().status,'PRESTART_FILES_MATCH'));
 test('MISSING',()=>assert.equal(env.verify(m).status,'NOT VERIFIED'));
 test('A27',()=>assert.throws(()=>compare({...m,plugins:[...m.plugins,{sha256:digest('unapproved')}]}),/plugin inventory/));
 test('PIN_DRIFT',()=>assert.throws(()=>compare(m,'0'.repeat(64)),/inventory digest/));
 test('PAPER_DRIFT',()=>assert.throws(()=>compare({...m,paperSha256:digest('other')}),/paper drift/));
 test('CONFIG_DRIFT',()=>{put('plugins/Slimefun/config.yml','freezer: true');assert.throws(()=>compare(),/server file drift/)});
 fs.writeFileSync(path.join(TMP,'closure.json'),JSON.stringify(rows,null,2),{flag:'wx'});
}
