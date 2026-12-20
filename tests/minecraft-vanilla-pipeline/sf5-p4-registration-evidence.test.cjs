const emptyFullEvidence = require('../fixtures/sf5-p4-full.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { applyP4Rows, integrateApprovedP4 } = require('../../BIO engine/scripts/lib/sf5-p4-registration-evidence.cjs');
const { compare } = require('../../BIO engine/scripts/lib/structured-data-diff.cjs');
const profile = require('../../BIO engine/scripts/lib/sf5-parser-diff-profile.cjs');

const sha = value => createHash('sha256').update(value).digest('hex');
const setup = 'io/github/thebusybiscuit/slimefun5/implementation/setup/SlimefunItemSetup.java';
const post = setup.replace('SlimefunItemSetup', 'PostSetup');

function fixture(gold = false) {
    const machineId = gold ? 'ELECTRIC_INGOT_FACTORY' : 'ELECTRIC_ORE_GRINDER_3';
    const machine = 'slimefun:' + machineId;
    const itemClass = gold ? 'ElectricIngotFactory' : 'ElectricOreGrinder';
    const canonical = (slimefunId, material, data) => ({
        slimefunId, material, plain: !slimefunId, amount: 1, bytes: Buffer.from(data).toString('base64')
    });
    const input = gold ? canonical('GOLD_DUST', 'minecraft:glowstone_dust', 'registered dust') :
        canonical(null, 'minecraft:wheat', 'plain wheat');
    const output = gold ? canonical('GOLD_4K', 'minecraft:gold_ingot', 'registered ingot') :
        canonical('WHEAT_FLOUR', 'minecraft:sugar', 'registered flour');
    const describe = stack => ({ id: stack.slimefunId ? 'slimefun:' + stack.slimefunId : stack.material,
        qty: stack.amount, material: stack.material, plain: stack.plain,
        serializedBytesSHA256: sha(Buffer.from(stack.bytes, 'base64')) });
    const source = { file: post, line: gold ? 337 : 290, method: gold ? 'addSmelteryRecipe' : 'loadOreGrinderRecipes' };
    const config = { getSpeed: gold ? 1 : 10, getCapacity: 128, getEnergyConsumption: 2 };
    const ticks = gold ? 16 : 0;
    const definition = { id: describe(output).id, name: null, constant: output.slimefunId };
    const staticRecipe = { recipeId: 'recipe-existing', machineId: machine, ingredients: [{ kind: 'item', id: describe(input).id, qty: 1 }],
        output: 1, status: 'REVIEW', recipeKind: 'machine-inherited', machineEvidence: { dispatch: { file: post, line: source.line } } };
    const base = { ...emptyFullEvidence(), schema: 'OB-SF Normalized Recipe V1', schemaVersion: 1, provider_id: 'slimefun5', source: { commit: '3d284a62778991708f69274e4830c464e4aa8589' },
        items: gold ? [] : [{ id: definition.id, recipes: [staticRecipe] }],
        itemDefinitions: [definition, { id: machine }, { id: describe(input).id }],
        diagnostics: [{ status: 'REVIEW', kind: 'FLUENT_RECEIVER', source: { file: setup, line: 809 } }],
        stats: { ...emptyFullEvidence().stats, unresolved: 1, recipes: gold ? 0 : 1, items: gold ? 0 : 1, machineRecipes: gold ? 0 : 1, REVIEW: gold ? 1 : 2, multipleRecipes: 0, missingNames: gold ? 0 : 1 } };
    const ptr = '/items/0/processingRecipes/0';
    const row = { classification: gold ? 'NEW_CANDIDATE' : 'ALREADY_COVERED', family: gold ? 'gold' : 'grinder',
        machine, inputs: [describe(input)], outputs: [describe(output)], ticks,
        sourceSeconds: gold ? 8 : 4, source, effectiveConfiguration: config, effectiveItemSettings: {},
        runtimeMachineClass: itemClass, static: gold ? {} : { recipeId: 'recipe-existing' },
        runtime: ['freezer-false', 'freezer-true'].map(context => ({ context, session: context + '-test',
            traceSequence: 1, captureSequence: 42, registryPointer: ptr })) };
    const sessions = new Map(row.runtime.map(capture => {
        const device = { id: machineId, addon: 'Slimefun', enabled: true, className: itemClass,
            settings: {}, runtimeConfiguration: { ...config } };
        const upstream = gold ? [
            { id: 'GOLD_4K', addon: 'Slimefun', enabled: true, recipeType: 'slimefun:smeltery',
                ingredients: [input], item: output, recipeOutput: output },
            { id: 'GOLD_DUST', addon: 'Slimefun', enabled: true, item: input }
        ] : [];
        return [capture.context, { manifestSha256: 'a'.repeat(64),
            report: { context: capture.context, sessionId: capture.session,
                trace: { registrySha256: 'b'.repeat(64), events: [{ captureSequence: 42 }] } },
            snapshot: { items: [device, ...upstream] },
            matches: new Map([[ptr, { sequence: 1, machineId, phase: 'startup-postsetup', ticks, source,
                inputs: [structuredClone(input)], outputs: [structuredClone(output)] }]]) }];
    }));
    return { base, row, sessions };
}

test('P4 preserves existing recipe content and ID, adding metadata-only registration evidence with zero ticks', () => {
    const { base, row, sessions } = fixture();
    const result = applyP4Rows(base, [row], sessions);
    const recipe = result.items[0].recipes[0];
    const { runtimeRegistration, ...originalEvidence } = recipe.machineEvidence;
    assert.deepEqual({ ...recipe, machineEvidence: originalEvidence }, base.items[0].recipes[0]);
    assert.equal(runtimeRegistration.ticks, 0);
    assert.equal(runtimeRegistration.scope, 'registration-only');
    assert.equal(runtimeRegistration.captures.length, 2);
    assert.equal(result.stats.recipes, 1);
    const diff = compare(Buffer.from(JSON.stringify(base)), Buffer.from(JSON.stringify(result)), profile, { semantic: 0 });
    assert.equal(diff.violations.length, 0);
    assert.equal(diff.summary.modified, 1);
});

test('P4 integrates only a witnessed GOLD_4K dispatch, retaining its source and effective device configuration', () => {
    const { base, row, sessions } = fixture(true);
    const result = applyP4Rows(base, [row], sessions);
    const recipe = result.items[0].recipes[0];
    assert.equal(result.items[0].id, 'slimefun:GOLD_4K');
    assert.equal(recipe.source.line, 809);
    assert.equal(recipe.additionalSources[0].line, 337);
    assert.equal(recipe.machineEvidence.effectiveProcessingTicks, 16);
    assert.deepEqual(recipe.machineEvidence.runtimeRegistration.effectiveConfiguration, row.effectiveConfiguration);
    assert.equal(recipe.status, 'REVIEW');
    assert.equal(result.stats.recipes, 1);
    assert.throws(() => applyP4Rows(result, [row], sessions), /input conflict/);
    sessions.get('freezer-true').snapshot.items[1].ingredients = [];
    assert.throws(() => applyP4Rows(base, [row], sessions), /upstream registration/);
});

test('P4 rejects drift in metadata, configuration, source time, recipe ID and independent session', () => {
    const { base, row, sessions } = fixture();
    const candidate = change => ({ ...row, ...change });
    assert.throws(() => applyP4Rows(base, [candidate({ static: { recipeId: 'different' } })], sessions), /identity/);
    assert.throws(() => applyP4Rows(base, [candidate({ runtime: [row.runtime[0], row.runtime[0]] })], sessions), /session coverage/);
    assert.throws(() => applyP4Rows(base, [candidate({ effectiveItemSettings: { changed: true } })], sessions), /settings/);
    const match = sessions.get('freezer-false').matches.values().next().value;
    match.source = { ...match.source, line: 340 };
    assert.throws(() => applyP4Rows(base, [row], sessions), /source/);
    match.source = row.source;
    match.outputs[0].bytes = Buffer.from('different metadata').toString('base64');
    assert.throws(() => applyP4Rows(base, [row], sessions), /stacks/);
});

test('P4 rejects publishing a conditional Grinder row as a new fixed route and rejects an unpinned Full baseline', () => {
    const { base, row, sessions } = fixture();
    assert.throws(() => applyP4Rows(base, [{ ...row, classification: 'NEW_CANDIDATE' }], sessions), /approved GOLD_4K/);
    assert.throws(() => integrateApprovedP4(base, 'unused'), /Full baseline SHA-256/);
});

function firstMatch(f) {
    return f.sessions.get('freezer-false').matches.values().next().value;
}

function upstream(f, id = 'GOLD_4K') {
    return f.sessions.get('freezer-false').snapshot.items.find(item => item.id === id);
}

for (const [id, label] of [['S02', 'startup-auto'], ['S04', 'extra unmatched registration']]) {
    test(id + ' rejects ' + label + ' in a hash-consistent bundle', t => {
        const f = integrationFixture(t);
        assert.equal(f.approve()(f.base, f.recon).stats.recipes, 21);
        const file = f.manifests[0];
        const manifest = JSON.parse(fs.readFileSync(file));
        if (id === 'S02') {
            manifest.captureTrigger = 'startup-auto';
        } else {
            const entry = manifest.files.find(record => record.path === 'instrumentation.json');
            const traceFile = path.join(path.dirname(file), entry.path);
            const trace = JSON.parse(fs.readFileSync(traceFile));
            trace.events.push({ ...trace.events.at(-1), sequence: trace.events.length + 1 });
            const bytes = Buffer.from(encode(trace));
            fs.writeFileSync(traceFile, bytes);
            entry.bytes = bytes.length;
            entry.sha256 = sha(bytes);
        }
        fs.writeFileSync(file, encode(manifest));
        f.reconciliation.verifiedInputsSHA256[file] = sha(fs.readFileSync(file));
        const integrate = f.approve();
        assert.throws(() => integrate(f.base, f.recon), /^Error: Invalid P4 registration evidence: session or registration$/);
    });
}

test('S06 rejects a stale independent registry digest despite a valid updated manifest', t => {
    const f = integrationFixture(t);
    const file = f.manifests[0];
    const manifest = JSON.parse(fs.readFileSync(file));
    const entry = manifest.files.find(record => record.path === 'registry.json');
    const registryFile = path.join(path.dirname(file), entry.path);
    const registry = JSON.parse(fs.readFileSync(registryFile));
    const hashes = f.reconciliation.verifiedInputsSHA256;
    assert.equal(hashes[registryFile], entry.sha256);
    registry.paperBuild = 'fixture-updated';
    const bytes = Buffer.from(encode(registry));
    fs.writeFileSync(registryFile, bytes);
    entry.bytes = bytes.length;
    entry.sha256 = sha(bytes);
    fs.writeFileSync(file, encode(manifest));
    hashes[file] = sha(fs.readFileSync(file));
    assert.notEqual(hashes[registryFile], entry.sha256);
    const integrate = f.approve();
    assert.throws(() => integrate(f.base, f.recon), /^Error: Invalid P4 registration evidence: registry SHA-256$/);
    hashes[registryFile] = entry.sha256;
    assert.equal(f.approve()(f.base, f.recon).stats.recipes, 21);
});

function changeGoldStack(f, side, changes) {
    for (const capture of f.row.runtime) {
        const session = f.sessions.get(capture.context);
        const gold = session.snapshot.items.find(item => item.id === 'GOLD_4K');
        const dust = session.snapshot.items.find(item => item.id === 'GOLD_DUST');
        const item = side === 'inputs' ? dust : gold;
        item.item = { ...item.item, ...changes };
        gold.ingredients = [dust.item];
        gold.recipeOutput = gold.item;
        session.matches.get(capture.registryPointer)[side] = [structuredClone(item.item)];
    }
}

const negativeCases = [
    ...[10.5, -10].map(speed => ['S16', 'speed ' + speed + ' despite matching zero ticks', f => {
        f.row.effectiveConfiguration.getSpeed = speed;
        for (const { snapshot } of f.sessions.values()) snapshot.items[0].runtimeConfiguration.getSpeed = speed;
        assert.ok(Math.trunc(f.row.sourceSeconds * 2 / speed) === f.row.ticks);
    }, /effective device settings\/ticks/]),
    ['S21', 'registered dust bytes differing from witnessed input', f => {
        for (const { snapshot } of f.sessions.values()) {
            const dust = snapshot.items.find(item => item.id === 'GOLD_DUST');
            dust.item = { ...dust.item, bytes: Buffer.from('different dust').toString('base64') };
            snapshot.items.find(item => item.id === 'GOLD_4K').ingredients = [dust.item];
        }
    }, /GOLD_4K upstream registration/, true],
    ['S22', 'a second witnessed output on an existing route', f => {
        const material = 'minecraft:bone_meal';
        const bytes = Buffer.from('second output');
        f.row.outputs.push({ id: material, material, qty: 1, plain: true, serializedBytesSHA256: sha(bytes) });
        for (const capture of f.row.runtime) {
            const match = f.sessions.get(capture.context).matches.get(capture.registryPointer);
            match.outputs.push({ material, slimefunId: null, amount: 1, plain: true, bytes: bytes.toString('base64') });
        }
    }, /row multiplicity or session coverage/],
    ['S24', 'one session shared by distinct contexts', f => {
        for (const capture of f.row.runtime) {
            capture.session = 'shared-session';
            f.sessions.get(capture.context).report.sessionId = capture.session;
        }
    }, /row multiplicity or session coverage/],
    ['S24', 'a third capture across two contexts', f => {
        f.row.runtime.push(structuredClone(f.row.runtime[0]));
    }, /row multiplicity or session coverage/],
    ['S31', 'two registered and witnessed dust units', f => {
        changeGoldStack(f, 'inputs', { amount: 2 });
        f.row.inputs[0].qty = 2;
    }, /approved GOLD_4K route or input conflict/, true],
    ...[['S39', 'inputs', 'OTHER_DUST'], ['S40', 'outputs', 'OTHER_INGOT']].map(([id, side, slimefunId]) =>
        [id, 'registered inner ID ' + slimefunId + ' despite consistent ' + side, f => {
            changeGoldStack(f, side, { slimefunId });
            const stack = f.row[side][0];
            stack.id = 'slimefun:' + slimefunId;
            f.base.itemDefinitions.push({ id: stack.id, constant: slimefunId });
        }, /approved GOLD_4K route or input conflict/, true]),
    ['S08', 'pointer bound to another trace sequence', f => { firstMatch(f).sequence++; }, /registration route\/source\/ticks\/stacks/],
    ['S09', 'runtime machine inconsistent with static route', f => {
        firstMatch(f).machineId = f.sessions.get('freezer-false').snapshot.items[0].id = 'OTHER_MACHINE';
    }, /registration route\/source\/ticks\/stacks/],
    ['S11', 'changed existing input bytes', f => { firstMatch(f).inputs[0].bytes = 'AQID'; }, /registration route\/source\/ticks\/stacks/],
    ['S14', 'machine class drift', f => { f.row.runtimeMachineClass = 'OtherClass'; }, /effective device settings\/ticks/],
    ['S17', 'wrong upstream recipe type', f => { upstream(f).recipeType = 'slimefun:other'; }, /GOLD_4K upstream registration/, true],
    ['S18', 'foreign dust', f => { upstream(f, 'GOLD_DUST').addon = 'Other'; }, /GOLD_4K upstream registration/, true],
    ['S18', 'disabled dust', f => { upstream(f, 'GOLD_DUST').enabled = false; }, /GOLD_4K upstream registration/, true],
    ['S20', 'different upstream output', f => { upstream(f).recipeOutput = upstream(f, 'GOLD_DUST').item; }, /GOLD_4K upstream registration/, true],
    ['S26', 'wrong static output item', f => { f.base.items[0].id = 'slimefun:OTHER'; }, /existing route identity/],
    ['S27', 'changed static ingredient amount', f => { f.base.items[0].recipes[0].ingredients[0].qty++; }, /existing route identity/],
    ['S28', 'wrong dispatch file at same line', f => { f.base.items[0].recipes[0].machineEvidence.dispatch.file = setup; }, /existing route identity/],
    ...['machine', 'input', 'output'].map(role => ['S32', 'missing definition for ' + role, f => {
        const id = { machine: f.row.machine, input: f.row.inputs[0].id, output: f.row.outputs[0].id }[role];
        f.base.itemDefinitions = f.base.itemDefinitions.filter(def => def.id !== id);
    }, /approved GOLD_4K route or input conflict/, true]),
    ['S37', 'ambiguous existing route', f => {
        const recipes = f.base.items[0].recipes;
        recipes.push({ ...recipes[0], recipeId: 'recipe-second' });
        const { stats } = f.base;
        stats.recipes++;
        stats.machineRecipes++;
        stats.REVIEW++;
        stats.multipleRecipes++;
        const { validateP4Full } = require('../../BIO engine/scripts/lib/sf5-p4-full-contract.cjs');
        assert.doesNotThrow(() => validateP4Full(f.base));
    }, /existing route cardinality/],
    ['S38', 'wrong diagnostic file at line 809', f => { f.base.diagnostics[0].source.file = post; }, /approved GOLD_4K route or input conflict/, true],
    ['m01', 'registration ticks', f => { firstMatch(f).ticks++; }, /registration route\/source\/ticks\/stacks/],
    ['m02', 'capture sequence', f => { f.row.runtime[0].captureSequence++; }, /registration route\/source\/ticks\/stacks/],
    ['m03', 'registration phase', f => { firstMatch(f).phase = 'other-registration'; }, /registration route\/source\/ticks\/stacks/],
    ['m04', 'distinct capture contexts', f => { f.row.runtime[1].context = f.row.runtime[0].context; }, /row multiplicity or session coverage/],
    ['m05', 'seconds to ticks', f => { f.row.sourceSeconds = 5; }, /effective device settings\/ticks/],
    ['m06', 'enabled device', f => { f.sessions.get('freezer-false').snapshot.items[0].enabled = false; }, /effective device settings\/ticks/],
    ['m07', 'effective configuration', f => { f.row.effectiveConfiguration.getCapacity++; }, /effective device settings\/ticks/],
    ['m08', 'fluent receiver diagnostic', f => { f.base.diagnostics[0].source.line++; }, /approved GOLD_4K/, true],
    ['m09', 'static dispatch line', f => { f.base.items[0].recipes[0].machineEvidence.dispatch.line++; }, /existing route identity/],
    ['m14', 'capture session ID', f => { f.row.runtime[0].session += '-other'; }, /session ID\/context/],
    ['m16', 'GOLD_4K quantity', f => {
        f.row.outputs[0].qty = 2;
        for (const session of f.sessions.values()) {
            session.matches.values().next().value.outputs[0].amount = 2;
            session.snapshot.items[1].item.amount = 2;
        }
    }, /approved GOLD_4K/, true],
    ['m17', 'canonical PostSetup file', f => {
        f.row.source.file = 'fixture/OtherSetup.java';
        f.base.items[0].recipes[0].machineEvidence.dispatch.file = f.row.source.file;
    }, /registration route\/source\/ticks\/stacks/],
    ['m18', 'existing output', f => { f.base.items[0].recipes[0].output++; }, /existing route identity/],
    ['m22', 'core device addon', f => { f.sessions.get('freezer-false').snapshot.items[0].addon = 'FixtureAddon'; }, /effective device settings\/ticks/]
];

for (const [id, name, change, expected, gold] of negativeCases) {
    test(id + ' rejects ' + name, () => {
        const f = fixture(gold);
        assert.doesNotThrow(() => applyP4Rows(f.base, [f.row], f.sessions));
        change(f);
        assert.throws(() => applyP4Rows(f.base, [f.row], f.sessions), expected);
    });
}

test('m10 rejects Recipe ID collision outside the Gold input siblings', () => {
    const f = fixture(true);
    f.base.items.push({ id: 'minecraft:stone', recipes: [{ recipeId: 'fixture-unrelated',
        machineId: 'slimefun:OTHER', ingredients: [], output: 1, recipeKind: 'registration', status: 'OK' }] });
    f.base.stats.recipes++;
    f.base.stats.OK++;
    f.base.stats.items++;
    f.base.stats.missingNames++;
    const valid = applyP4Rows(f.base, [f.row], f.sessions);
    const minted = valid.items.find(item => item.id === 'slimefun:GOLD_4K').recipes[0].recipeId;
    f.base.items[0].recipes[0].recipeId = minted;
    assert.throws(() => applyP4Rows(f.base, [f.row], f.sessions), /duplicate GOLD_4K Recipe ID/);
});

test('m19 rejects the second occurrence of an existing reconciliation route', () => {
    const f = fixture();
    assert.doesNotThrow(() => applyP4Rows(f.base, [f.row], f.sessions));
    assert.throws(() => applyP4Rows(f.base, [f.row, structuredClone(f.row)], f.sessions), /duplicate reconciliation route/);
});

test('m20 increases the REVIEW count by the exact number of new routes', () => {
    const f = fixture(true);
    assert.equal(applyP4Rows(f.base, [f.row], f.sessions).stats.REVIEW, f.base.stats.REVIEW + 1);
});

test('m23/m24 reject a GOLD_4K input sibling even with a different Recipe ID', () => {
    const f = fixture(true);
    const valid = applyP4Rows(f.base, [f.row], f.sessions);
    valid.items[0].recipes[0].recipeId = 'fixture-different-recipe-id';
    assert.throws(() => applyP4Rows(valid, [f.row], f.sessions), /approved GOLD_4K route or input conflict/);
});

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createRequire } = require('node:module');
const { runInThisContext } = require('node:vm');
const { spawnSync } = require('node:child_process');
const evidenceModule = require.resolve('../../BIO engine/scripts/lib/sf5-p4-registration-evidence.cjs');
const parser = require.resolve('../../BIO engine/scripts/slimefun-parser.cjs');
const encode = value => JSON.stringify(value, null, 2) + '\n';

function fixturePins(filename, full, reconciliation) {
    const source = fs.readFileSync(filename, 'utf8');
    return [['FULL_SHA', full], ['RECONCILIATION_SHA', reconciliation]].reduce((code, [name, digest]) => {
        const declaration = new RegExp("const " + name + " = '[a-f0-9]{64}';");
        if (!declaration.test(code) || !/^[a-f0-9]{64}$/.test(digest)) throw new Error('invalid fixture pin');
        return code.replace(declaration, "const " + name + " = '" + digest + "';");
    }, source);
}

function integrationFixture(t) {
    const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'obsf-p4-test-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const lead = fixture();
    const base = { ...lead.base, items: [], itemDefinitions: [], stats: { ...lead.base.stats, items: 17, recipes: 17, machineRecipes: 17, REVIEW: 18, multipleRecipes: 0, missingNames: 17 } };
    const definitions = new Map();
    const entries = Array.from({ length: 17 }, (_, index) => {
        const f = fixture();
        const { row } = f;
        row.inputs[0].id = row.inputs[0].material = 'minecraft:fixture_input_' + index;
        row.outputs[0].id = 'slimefun:FIXTURE_OUTPUT_' + index;
        row.static.recipeId = 'fixture-existing-' + index;
        const item = f.base.items[0];
        item.id = row.outputs[0].id;
        item.recipes[0].recipeId = row.static.recipeId;
        item.recipes[0].ingredients[0].id = row.inputs[0].id;
        base.items.push(item);
        const match = firstMatch(f);
        match.inputs[0].material = row.inputs[0].id;
        match.outputs[0].slimefunId = 'FIXTURE_OUTPUT_' + index;
        return { f, match };
    });
    for (const [suffix, speed, ticks] of [['', 1, 16], ['_2', 2, 8], ['_3', 8, 2], ['reverse', 1, 6]]) {
        const f = fixture(true);
        const match = firstMatch(f);
        const device = f.sessions.get('freezer-false').snapshot.items[0];
        if (suffix === 'reverse') {
            device.id = match.machineId = 'ELECTRIC_INGOT_PULVERIZER';
            device.className = f.row.runtimeMachineClass = 'ElectricIngotPulverizer';
            f.row.source.line = 338;
            f.row.sourceSeconds = 3;
            [f.row.inputs, f.row.outputs] = [f.row.outputs, f.row.inputs];
            [match.inputs, match.outputs] = [match.outputs, match.inputs];
        } else device.id = match.machineId += suffix;
        f.row.machine = 'slimefun:' + device.id;
        device.runtimeConfiguration.getSpeed = f.row.effectiveConfiguration.getSpeed = speed;
        match.ticks = f.row.ticks = ticks;
        for (const id of [f.row.machine, f.row.inputs[0].id, f.row.outputs[0].id]) {
            definitions.set(id, { id, constant: id.split(':')[1] });
        }
        entries.push({ f, match });
    }
    base.itemDefinitions = [...definitions.values()];
    const context = require('../fixtures/sf5-registration-trace.cjs')().context;
    const jar = 'ba24c1eb2a5b148c4387457fa4dcfc710e48b0a9281cf5868715a3fa8807c4fc';
    const agent = 'e8c1707844fba1a3304e9f1a586d0528183f4ec99f472366606056a5b918aa8b';
    const hooks = '0027bd481af85c14510591208f08c1770ffc32819a6d248293abff1025f95340';
    const exporter = 'bf7808483a3458b49548bec90e3acb961eab8e702d9907e5b61599a23153ec2f';
    const now = '2026-12-04T00:00:00Z';
    const stub = { addon: 'Slimefun', enabled: true, state: 'ENABLED', issues: [], className: 'Fixture',
        settings: {}, recipeType: 'slimefun:fixture', ingredients: [], recipeOutput: null,
        item: { material: 'minecraft:stone', amount: 1, plain: true, slimefunId: null, bytes: 'AQID' } };
    const reconciliation = { rows: entries.map(({ f }) => f.row), verifiedInputsSHA256: {} };
    const manifests = [];
    for (const active of ['freezer-false', 'freezer-true']) {
        const directory = path.join(dir, active);
        fs.mkdirSync(directory);
        const items = [];
        const events = [{ sequence: 1, kind: 'agent-start', layer: 'Instrumentation', capturedAt: now }];
        for (const { f, match } of entries) {
            let index = items.findIndex(item => item.id === match.machineId);
            if (index < 0) {
                index = items.length;
                const device = f.sessions.get('freezer-false').snapshot.items[0];
                items.push({ ...stub, ...device, processingRecipes: [] });
            }
            const { inputs, outputs, ticks } = match;
            const processing = items[index].processingRecipes;
            const pointer = '/items/' + index + '/processingRecipes/' + processing.length;
            processing.push({ inputs, outputs, ticks });
            const capture = f.row.runtime.find(c => c.context === active);
            Object.assign(capture, { bundle: directory, registryPointer: pointer, traceSequence: events.length,
                captureSequence: events.length + 1 });
            events.push({ ...match, sequence: capture.captureSequence, kind: 'processing-registration',
                layer: 'Instrumentation', capturedAt: now, postSetupSources: [match.source],
                callerChain: [match.source, { file: 'fixture/Container.java', method: 'registerRecipe', line: 1 }] });
        }
        for (const item of entries.at(-1).f.sessions.get('freezer-false').snapshot.items.slice(1)) {
            items.push({ ...stub, ...item });
        }
        for (const id of ['FREEZER', 'FREEZER_2', 'FREEZER_3']) {
            items.push({ ...stub, id, settings: { 'use-vanilla-ratios': active === 'freezer-true' } });
        }
        const registry = { schemaVersion: 1, phase: 'after-startup-postsetup-recipe-refresh', minecraftVersion: '26.1.2',
            sf5Version: '5.3.3', descriptorVersion: '5.0.0-UNOFFICIAL', sf5Commit: context.sourceCommit,
            jarSha256: jar, paperBuild: 'fixture', capturedAt: now, items };
        const instrumentation = { schemaVersion: 1, sessionId: active + '-test', sourceCommit: context.sourceCommit,
            jarSha256: jar, instrumentationSha256: agent, hooksSha256: hooks, startedAt: now, capturedAt: now,
            truncated: false, failures: 0, events };
        const files = Object.entries({ 'registry.json': registry, 'instrumentation.json': instrumentation }).map(([name, value]) => {
            const bytes = Buffer.from(encode(value));
            fs.writeFileSync(path.join(directory, name), bytes);
            return { path: name, bytes: bytes.length, sha256: sha(bytes) };
        });
        const file = path.join(directory, 'manifest.json');
        fs.writeFileSync(file, encode({ schemaVersion: 1, bundle: 'SF5 Runtime Probe V1', context: active,
            captureTrigger: 'console-command', capturedAt: now, sf5Commit: context.sourceCommit, jarSha256: jar,
            exporterSha256: exporter, plugins: [{ name: 'ObsfSf5Registry', enabled: true, sha256: exporter }], files }));
        manifests.push(file);
        reconciliation.verifiedInputsSHA256[file] = sha(fs.readFileSync(file));
        reconciliation.verifiedInputsSHA256[path.join(directory, 'registry.json')] = files[0].sha256;
    }
    const recon = path.join(dir, 'reconciliation.json');
    function approve(testApprovals) {
        const bytes = encode(reconciliation);
        fs.writeFileSync(recon, bytes);
        const mod = { exports: {} };
        const code = fixturePins(evidenceModule, sha(encode(base)), sha(bytes));
        runInThisContext('(function(require, module) {\n' + code + '\n})', { filename: evidenceModule })(
            name => testApprovals && name === './sf5-p4-approved-baselines.json' ?
                testApprovals : createRequire(evidenceModule)(name), mod);
        return mod.exports.integrateApprovedP4;
    }
    return { dir, base, recon, reconciliation, manifests, approve };
}

test('integrateApprovedP4 and readSession validate both real-format fixture bundles and keep the conditional row excluded', t => {
    const f = integrationFixture(t);
    for (let i = 0; i < 39; i++) f.reconciliation.rows.push({ classification: 'NEW_CANDIDATE', family: 'grinder' });
    const result = f.approve()(f.base, f.recon);
    assert.equal(result.stats.recipes, 21);
    assert.equal(result.stats.REVIEW, 22);
    const merged = result.items.flatMap(item => item.recipes);
    assert.equal(merged.filter(recipe => recipe.recipeId.startsWith('fixture-existing-')).length, 17);
    assert.deepEqual(merged.filter(recipe => recipe.machineEvidence.effectiveProcessingTicks !== undefined)
        .map(recipe => recipe.machineEvidence.effectiveProcessingTicks).sort((a, b) => a - b), [2, 6, 8, 16]);
    for (const recipe of merged) {
        const proof = recipe.machineEvidence.runtimeRegistration;
        assert.equal(proof.captures.length, 2);
        assert.ok(proof.captures.every(c => c.captureSequence === c.traceSequence + 1));
        assert.equal(recipe.status, 'REVIEW');
    }
});

test('S33 rejects an unapproved Full before integrating a valid reconciliation', t => {
    const f = integrationFixture(t);
    const integrate = f.approve();
    assert.equal(integrate(f.base, f.recon).stats.recipes, 21);
    const unapproved = structuredClone(f.base);
    unapproved.stats.extension = { revision: 1 };
    assert.throws(() => integrate(unapproved, f.recon), /PR #32 Full baseline SHA-256/);
});

test('m11 rejects an otherwise approved reconciliation with 20 eligible rows', t => {
    const f = integrationFixture(t);
    assert.doesNotThrow(() => f.approve()(f.base, f.recon));
    f.reconciliation.rows.pop();
    assert.throws(() => f.approve()(f.base, f.recon), /approved M1 and GOLD_4K count/);
});

test('m12 rejects tampered reconciliation bytes despite unchanged JSON content', t => {
    const f = integrationFixture(t);
    const integrate = f.approve();
    assert.doesNotThrow(() => integrate(f.base, f.recon));
    fs.appendFileSync(f.recon, ' ');
    assert.throws(() => integrate(f.base, f.recon), /approved reconciliation SHA-256/);
});

test('m13 readSession rejects changed manifest bytes with intact contained hashes', t => {
    const f = integrationFixture(t);
    const integrate = f.approve();
    assert.doesNotThrow(() => integrate(f.base, f.recon));
    fs.appendFileSync(f.manifests[1], ' ');
    assert.throws(() => integrate(f.base, f.recon), /manifest SHA-256/);
});

test('readSession rejects a changed registry payload before it can provide registration matches', t => {
    const f = integrationFixture(t);
    const integrate = f.approve();
    assert.doesNotThrow(() => integrate(f.base, f.recon));
    fs.appendFileSync(path.join(path.dirname(f.manifests[1]), 'registry.json'), ' ');
    assert.throws(() => integrate(f.base, f.recon), /Invalid SF5 Runtime Probe: integrity/);
});

function cliFixture(t) {
    const f = integrationFixture(t);
    const scripts = path.join(f.dir, 'BIO engine', 'scripts');
    const input = path.join(f.dir, '開發資料', 'review', 'parser-runs', 'source');
    fs.mkdirSync(scripts, { recursive: true });
    fs.mkdirSync(input, { recursive: true });
    const { sourceProfiles } = createRequire(parser)('../BIO 相關模組/Slimefun解析器模塊/slimefun_parser');
    const source = sourceProfiles.slimefun5;
    const ref = name => ({ kind: 'ref', name });
    const material = name => ({ kind: 'new', type: 'ItemStack', args: [ref('Material.' + name)] });
    const array = (...values) => ({ kind: 'array', type: 'ItemStack', values });
    const base = 'io/github/thebusybiscuit/slimefun5/';
    const cls = (name, relative, fields = []) => ({ name, package: (base + relative).replaceAll('/', '.'),
        source: { file: base + relative + '/' + name + '.java', line: 1 }, fields,
        methods: [], initializerEffects: [], constructors: [] });
    const ast = { schema: 'OB-SF Java AST V1', files: 3, subclassEffectsVersion: 1,
        classes: [
            cls('SlimefunItems', 'implementation', [{ name: 'FIXTURE_ITEM', type: 'SlimefunItemStack',
                modifiers: 'public static final', source: { file: base + 'implementation/SlimefunItems.java', line: 3 },
                value: { kind: 'new', type: 'SlimefunItemStack', args: [
                    { kind: 'literal', value: 'FIXTURE_ITEM', literalType: 'STRING_LITERAL' }, material('STONE')
                ] } }]),
            { ...cls('SlimefunItem', 'api/items'), constructors: [{
                params: ['ItemGroup', 'ItemStack', 'String', 'RecipeType', 'ItemStack[]']
                    .map((type, index) => ({ type, name: 'arg' + index })),
                body: [], effects: [], source: { file: base + 'api/items/SlimefunItem.java', line: 10 }
            }] },
            cls('RecipeType', 'api/recipes', [{ name: 'ENHANCED_CRAFTING_TABLE', type: 'RecipeType',
                value: { kind: 'new', type: 'RecipeType', args: [] },
                source: { file: base + 'api/recipes/RecipeType.java', line: 3 } }])
        ],
        registrations: [{ method: 'register', owner: 'SlimefunItemSetup', source: { file: setup, line: 20 },
            expression: { kind: 'new', type: 'SlimefunItem', anonymous: false,
                args: [{ kind: 'literal', value: null, literalType: 'NULL_LITERAL' }, material('STONE'), { kind: 'literal', value: 'FIXTURE_ITEM', literalType: 'STRING_LITERAL' },
                    ref('RecipeType.ENHANCED_CRAFTING_TABLE'), array(material('STONE'))] },
            arguments: [ref('plugin')] }] };
    const astBytes = encode(ast);
    const tags = { FIXTURE: { values: ['minecraft:stone'], file: 'core/src/main/resources/tags/fixture.json',
        commit: source.commit, sha256: sha('fixture') } };
    const seed = { provider_id: 'slimefun5', source, stats: { parsedJavaFiles: 3, registrations: 1 },
        astSHA256: sha(astBytes), sf5ResourceTags: tags, sf5ResourceTagsSHA256: sha(JSON.stringify(tags)) };
    fs.writeFileSync(path.join(input, 'Java AST.json'), astBytes);
    const registryFile = path.join(input, 'Normalized Recipes.json');
    fs.writeFileSync(registryFile, encode(seed));
    const wrapper = path.join(f.dir, 'run-cli.cjs');
    fs.writeFileSync(wrapper, `
const fs = require('node:fs');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const [cli, dirname, pinned, ...args] = process.argv.slice(2);
process.argv = [process.execPath, cli, ...args];
const realRequire = createRequire(cli);
const localRequire = name => pinned !== '-' && name === './lib/sf5-p4-registration-evidence.cjs' ? require(pinned) : realRequire(name);
vm.runInThisContext('(function(require, __dirname) {\\n' + fs.readFileSync(cli, 'utf8').replace(/^#![^\\n]*\\n/, '') + '\\n})', { filename: cli })(localRequire, dirname);
`);
    function run(name, pinned = '-', ...extra) {
        const output = path.join(f.dir, name);
        const result = spawnSync(process.execPath, [wrapper, parser, scripts, pinned,
            '--from-run=' + input, '--output=' + output, '--minecraft-version=26.1.2', ...extra],
        { encoding: 'utf8', windowsHide: true });
        assert.ifError(result.error);
        assert.equal(result.signal, null);
        return { ...result, normalized: path.join(output, 'Normalized Recipes.json') };
    }
    const valid = run('control');
    assert.equal(valid.status, 0, valid.stdout + valid.stderr);
    const baseline = fs.readFileSync(valid.normalized);
    assert.equal(JSON.parse(baseline).stats.recipes, 1);
    return { ...f, run, baseline, seed, registryFile };
}

test('CLI rejects tampered P4 reconciliation without writing Normalized output', t => {
    const f = cliFixture(t);
    f.approve();
    const pinned = path.join(path.dirname(evidenceModule), 'sf5-p4-registration-evidence.cjs');
    const copy = path.join(f.dir, 'pinned-evidence.cjs');
    const code = fixturePins(pinned, sha(f.baseline), sha(fs.readFileSync(f.recon)))
        .replace(/require\('(\.\/[^']+)'\)/g, (_, name) =>
            'require(' + JSON.stringify(createRequire(pinned).resolve(name)) + ')');
    fs.writeFileSync(copy, code);
    fs.appendFileSync(f.recon, ' ');
    const result = f.run('tampered', copy, '--p4-reconciliation=' + f.recon);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /approved reconciliation SHA-256/);
    assert.equal(fs.existsSync(result.normalized), false);
});

test('CLI rejects replay of a P4 batch without its reconciliation flag and writes no Normalized output', t => {
    const f = cliFixture(t);
    f.approve();
    f.seed.p4RegistrationEvidenceSource = { sha256: sha(fs.readFileSync(f.recon)), baselineSha256: sha(f.baseline) };
    fs.writeFileSync(f.registryFile, encode(f.seed));
    const result = f.run('missing-flag');
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /重新提供 --p4-reconciliation/);
    assert.equal(fs.existsSync(result.normalized), false);
});

test('P4 replays an unchanged reconciliation after relocating bundles recorded on Windows or Linux', t => {
    const f = integrationFixture(t);
    const store = path.join(f.dir, 'bundles');
    fs.mkdirSync(store);
    const replacements = new Map();
    for (const [index, file] of f.manifests.entries()) {
        const directory = path.dirname(file);
        const reference = index === 0 ? 'X:\\offline\\freezer-false' : '/offline/freezer-true';
        const foreign = index === 0 ? path.win32 : path.posix;
        replacements.set(directory, reference);
        for (const name of ['manifest.json', 'registry.json']) {
            const key = path.join(directory, name);
            f.reconciliation.verifiedInputsSHA256[foreign.join(reference, name)] =
                f.reconciliation.verifiedInputsSHA256[key];
            delete f.reconciliation.verifiedInputsSHA256[key];
        }
        fs.renameSync(directory, path.join(store, sha(fs.readFileSync(file))));
    }
    for (const row of f.reconciliation.rows) {
        for (const capture of row.runtime) capture.bundle = replacements.get(capture.bundle);
    }
    const integrate = f.approve();
    const before = fs.readFileSync(f.recon);
    const result = integrate(f.base, f.recon);
    assert.equal(result.stats.recipes, 21);
    const relocated = path.join(f.dir, 'relocated');
    fs.mkdirSync(relocated);
    fs.renameSync(store, path.join(relocated, 'bundles'));
    const moved = path.join(relocated, 'reconciliation.json');
    fs.renameSync(f.recon, moved);
    assert.deepEqual(fs.readFileSync(moved), before);
    assert.deepEqual(integrate(f.base, moved, undefined, result.p4RegistrationEvidenceSource), result);
    const hashes = Object.entries(f.reconciliation.verifiedInputsSHA256);
    const manifest = hashes.find(([file]) => file.endsWith('manifest.json'))[1];
    const payload = path.join(relocated, 'bundles', manifest, 'registry.json');
    fs.appendFileSync(payload, ' ');
    assert.throws(() => integrate(f.base, moved), /Invalid SF5 Runtime Probe: integrity/);
});

test('P4 rejects a cross-row bundle identity mismatch and a partial portable store', t => {
    const f = integrationFixture(t);
    const original = f.reconciliation.rows[1].runtime[0];
    original.bundle = f.reconciliation.rows[1].runtime[1].bundle;
    assert.throws(() => f.approve()(f.base, f.recon), /inconsistent bundle identity/);
    original.bundle = f.reconciliation.rows[0].runtime[0].bundle;
    const integrate = f.approve();
    assert.equal(integrate(f.base, f.recon).stats.recipes, 21);
    fs.mkdirSync(path.join(f.dir, 'bundles'));
    assert.throws(() => integrate(f.base, f.recon), /bundle directory not found/);
});

test('P4 replay binds the previous reconciliation and baseline to the exact approved output', t => {
    const f = integrationFixture(t);
    const integrate = f.approve();
    const result = integrate(f.base, f.recon);
    const prior = result.p4RegistrationEvidenceSource;
    assert.deepEqual(integrate(f.base, f.recon, undefined, prior), result);
    for (const key of ['baselineSha256', 'sha256']) {
        assert.throws(() => integrate(f.base, f.recon, undefined, { ...prior, [key]: '0'.repeat(64) }), /previous P4 replay/);
    }
});

test('P4 integrates an approved synthetic descendant and rejects replay against a different baseline', t => {
    const f = integrationFixture(t);
    const next = structuredClone(f.base);
    next.items.push({ id: 'slimefun:OUTSIDE_P4', recipes: [{
        recipeId: 'fixture-unrelated-addition', machineId: 'slimefun:OTHER', ingredients: [], output: 1, status: 'OK', recipeKind: 'manual'
    }] });
    next.stats.recipes++;
    next.stats.OK++;
    next.stats.items++;
    next.stats.missingNames++;
    const before = encode(f.base);
    const after = encode(next);
    const diffBytes = encode(compare(Buffer.from(before), Buffer.from(after), profile));
    const entry = { sha256: sha(after), parentSha256: sha(before), structuredDiffSha256: sha(diffBytes),
        approvedBy: 'synthetic CTO', approvalReference: 'fixture approval', reason: 'unrelated additive route' };
    fs.mkdirSync(path.join(f.dir, 'baselines'));
    fs.mkdirSync(path.join(f.dir, 'diffs'));
    fs.writeFileSync(path.join(f.dir, 'baselines', entry.parentSha256 + '.json'), before);
    fs.writeFileSync(path.join(f.dir, 'diffs', entry.structuredDiffSha256 + '.json'), diffBytes);
    assert.throws(() => f.approve()(next, f.recon), /baseline is not approved/);
    const integrate = f.approve({ schemaVersion: 1, approvals: [entry] });
    const result = integrate(next, f.recon);
    assert.equal(result.stats.recipes, 22);
    assert.equal(result.p4RegistrationEvidenceSource.baselineSha256, entry.sha256);
    assert.deepEqual(result.p4RegistrationEvidenceSource.baselineLineage, [entry]);
    const prior = integrate(f.base, f.recon).p4RegistrationEvidenceSource;
    assert.throws(() => integrate(next, f.recon, undefined, prior), /previous P4 replay/);
});


test('M-3 persists only witnessed GOLD_4K dispatch duration and direction for all four REVIEW routes', t => {
    const f = integrationFixture(t);
    const result = f.approve()(f.base, f.recon);
    const gold = result.items.find(item => item.id === 'slimefun:GOLD_4K');
    assert.deepEqual(gold.warnings, ['主要冶煉爐來源尚未解析；本輪證據僅驗證啟動註冊。']);
    assert.deepEqual(result.diagnostics, f.base.diagnostics);
    const minted = result.items.flatMap(item => item.recipes)
        .filter(route => Object.hasOwn(route.machineEvidence, 'effectiveProcessingTicks'));
    const evidence = minted.map(route => {
        const e = route.machineEvidence;
        assert.equal(route.status, 'REVIEW');
        assert.deepEqual(route.warnings, ['來源與設定綁定為啟動註冊證據，配方執行及交付仍須審查。'], 'S36');
        assert.equal(e.runtimeRegistration.scope, 'registration-only');
        for (const field of ['dispatch', 'originRecipeId', 'sourceEnabled', 'targetMachine']) {
            assert.equal(Object.hasOwn(e, field), false, field);
        }
        return [e.runtimeRegistration.source.line, e.seconds, e.direction, e.effectiveProcessingTicks];
    });
    assert.deepEqual(evidence.sort((a,b) => a[3] - b[3]), [
        [337, 8, 'forward', 2], [338, 3, 'reverse', 6],
        [337, 8, 'forward', 8], [337, 8, 'forward', 16]
    ]);
});

test('M-3 refuses conflicting PostSetup direction or duration evidence before minting GOLD_4K', () => {
    const factory = fixture(true);
    assert.doesNotThrow(() => applyP4Rows(factory.base, [factory.row], factory.sessions));
    factory.row.source.line = 338;
    assert.throws(() => applyP4Rows(factory.base, [factory.row], factory.sessions), /approved GOLD_4K/);
    const wrongDuration = fixture(true);
    wrongDuration.row.sourceSeconds = 3;
    assert.throws(() => applyP4Rows(wrongDuration.base, [wrongDuration.row], wrongDuration.sessions), /source seconds do not match PostSetup/);
});


test('H2-A rejects a byte-approved descendant whose Full statistics are absent before projection', t => {
    const f = integrationFixture(t);
    const next = structuredClone(f.base);
    next.items.push({ id: 'slimefun:UNRELATED', recipes: [{
        recipeId: 'dot-reproduction', machineId: 'slimefun:OTHER', ingredients: [], output: 1,
        recipeKind: 'registration', status: 'REVIEW'
    }] });
    next.stats = { items: 18 };
    const before = encode(f.base);
    const after = encode(next);
    const diffBytes = encode(compare(Buffer.from(before), Buffer.from(after), profile));
    const entry = { sha256: sha(after), parentSha256: sha(before), structuredDiffSha256: sha(diffBytes),
        approvedBy: 'synthetic CTO', approvalReference: 'dot H2-A reproduction', reason: 'unrelated additive route' };
    fs.mkdirSync(path.join(f.dir, 'baselines'));
    fs.mkdirSync(path.join(f.dir, 'diffs'));
    fs.writeFileSync(path.join(f.dir, 'baselines', entry.parentSha256 + '.json'), before);
    fs.writeFileSync(path.join(f.dir, 'diffs', entry.structuredDiffSha256 + '.json'), diffBytes);
    const integrate = f.approve({ schemaVersion: 1, approvals: [entry] });
    assert.throws(() => integrate(next, f.recon), /Invalid P4 Full: stats\.recipes must be a nonnegative safe integer/);
});

test('H2-A derives exact statistics after projecting four GOLD_4K routes without rescaling existing totals', t => {
    const f = integrationFixture(t);
    const result = f.approve()(f.base, f.recon);
    assert.deepEqual(result.stats, { ...f.base.stats, items: 19, recipes: 21, machineRecipes: 21, REVIEW: 22,
        multipleRecipes: 1, missingNames: 19 });
});

test('M3-A rejects string, null, fractional, zero and non-finite GOLD_4K source seconds', () => {
    for (const invalid of ['8', null, 8.1, 0, Infinity, NaN]) {
        const f = fixture(true);
        assert.doesNotThrow(() => applyP4Rows(f.base, [f.row], f.sessions));
        f.row.sourceSeconds = invalid;
        assert.throws(() => applyP4Rows(f.base, [f.row], f.sessions), /source seconds must be a positive integer/);
    }
});

test('M3-A rejects a wrong fixed source time even when effective ticks coincide', () => {
    const f = fixture(true);
    f.row.ticks = 1;
    f.row.effectiveConfiguration.getSpeed = 16;
    for (const session of f.sessions.values()) {
        session.snapshot.items[0].runtimeConfiguration.getSpeed = 16;
        session.matches.values().next().value.ticks = 1;
    }
    assert.doesNotThrow(() => applyP4Rows(f.base, [f.row], f.sessions));
    f.row.sourceSeconds = 9;
    assert.equal(Math.trunc(f.row.sourceSeconds * 2 / 16), f.row.ticks);
    assert.throws(() => applyP4Rows(f.base, [f.row], f.sessions), /source seconds do not match PostSetup/);
});

test('M3-A rejects a contradictory direction even if source and ticks remain valid', () => {
    const f = fixture(true);
    f.row.direction = 'forward';
    assert.doesNotThrow(() => applyP4Rows(f.base, [f.row], f.sessions));
    f.row.direction = 'reverse';
    assert.throws(() => applyP4Rows(f.base, [f.row], f.sessions), /GOLD_4K dispatch direction/);
});

test('M3-A rejects an incorrect fixed reverse time in an approved synthetic replay', t => {
    const f = integrationFixture(t);
    const prior = f.approve()(f.base, f.recon);
    assert.ok(prior.items.flatMap(item => item.recipes).some(route => route.machineEvidence.direction === 'reverse'));
    const reverse = f.reconciliation.rows.find(row => row.source.line === 338);
    reverse.sourceSeconds = 8;
    assert.throws(() => f.approve()(f.base, f.recon), /source seconds do not match PostSetup/);
});

test('L4-A replay evidence identity is independent of previous projection bytes', t => {
    const f = integrationFixture(t);
    const integrate = f.approve();
    const original = integrate(f.base, f.recon);
    const previouslyProjected = structuredClone(original);
    const gold = previouslyProjected.items.find(item => item.id === 'slimefun:GOLD_4K');
    delete gold.recipes[0].machineEvidence.seconds;
    assert.deepEqual(original.p4RegistrationEvidenceSource, previouslyProjected.p4RegistrationEvidenceSource);
    const reprojected = integrate(f.base, f.recon, undefined, previouslyProjected.p4RegistrationEvidenceSource);
    assert.deepEqual(reprojected, original);
    assert.notEqual(encode(reprojected), encode(previouslyProjected));
});

test('H2-A R2 applies the Full contract to projection before returning any registry', () => {
    const contract = require('../../BIO engine/scripts/lib/sf5-p4-full-contract.cjs');
    const load = createRequire(evidenceModule);
    const mod = { exports: {} };
    let drift;
    const hooked = { ...contract, validateP4Projection(projected, baseline) {
        if (drift) projected.stats[drift]++;
        contract.validateP4Projection(projected, baseline);
    } };
    const code = fs.readFileSync(evidenceModule, 'utf8');
    runInThisContext('(function(require, module) {\n' + code + '\n})', { filename: evidenceModule })(
        name => name === './sf5-p4-full-contract.cjs' ? hooked : load(name), mod);
    const f = fixture(true);
    const project = () => mod.exports.applyP4Rows(f.base, [f.row], f.sessions);
    assert.equal(project().stats.REVIEW, 2);
    for (drift of ['unresolvedIngredients', 'helperCallsResolved']) {
        assert.throws(project, new RegExp('Invalid P4 Full: stats\\.' + drift + ' '));
    }
});
