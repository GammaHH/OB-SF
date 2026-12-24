const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');

const bio = '../../BIO engine';
const modules = bio + '/BIO 相關模組/Slimefun解析器模塊';
const { build } = require(bio + '/scripts/addon-forward.cjs');
const { compare } = require(bio + '/scripts/addon-parity.cjs');
const { parseClass } = require(bio + '/scripts/lib/class-file.cjs');
const { loadSources } = require(bio + '/scripts/lib/addon-forward-load.cjs');
const { bindConfig } = require(modules + '/addon_forward_evidence.js');
const { methodHash } = require(modules + '/addon_forward_processes.js');

const sha = value => createHash('sha256').update(value).digest('hex');
const temporary = [];
const folder = () => { const made = fs.mkdtempSync(path.join(os.tmpdir(), 'obsf-strict-')); temporary.push(made); return made; };
test.after(() => temporary.forEach(target => fs.rmSync(target, { recursive: true, force: true })));

function repository(files) {
    const root = folder();
    const git = (...args) => execFileSync('git', ['-C', root, ...args], { windowsHide: true }).toString().trim();
    for (const [name, content] of files) {
        const file = path.join(root, 'src', name);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, content);
    }
    git('init', '-q');
    git('add', '.');
    git('-c', 'user.name=fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'fixture');
    return { root, commit: git('rev-parse', 'HEAD') };
}

const core = 'io/github/thebusybiscuit/slimefun5/';
const coreSource = repository([
    [core + 'api/items/SlimefunItem.java', 'package io.github.thebusybiscuit.slimefun5.api.items; public class SlimefunItem { public SlimefunItem(ItemGroup g, SlimefunItemStack i, RecipeType t, ItemStack[] r) {} }'],
    [core + 'api/recipes/RecipeType.java', 'package io.github.thebusybiscuit.slimefun5.api.recipes; public class RecipeType { public static final RecipeType ENHANCED_CRAFTING_TABLE = new RecipeType(new NamespacedKey(null, "enhanced_crafting_table"), SlimefunItems.TABLE); }'],
    [core + 'implementation/SlimefunItems.java', 'package io.github.thebusybiscuit.slimefun5.implementation; public class SlimefunItems { public static final SlimefunItemStack TABLE = new SlimefunItemStack("TABLE", null); }']
]);
const demo = ({ label = 'total += 1;', mode = '1', helper = '1', last = '' } = {}) => [
    ['demo/Fault.java', 'package demo; public class Fault extends IllegalStateException { }'],
    ['demo/NamedStack.java', 'package demo; public class NamedStack extends SlimefunItemStack { public NamedStack(String id, Material m) { super(id, m); } }'],
    ['demo/Mode.java', 'package demo; public enum Mode { ON { int value() { return ' + mode + '; } }, OFF { int value() { return 0; } }; abstract int value(); }'],
    ['demo/Preset.java', 'package demo; public class Preset { static final int[] SIZES = { 7, Integer.MAX_VALUE }; public static final int SIZE; public static final String NAME; static int plain; static { SIZE = SIZES[0]; NAME = "PRESET"; plain += 2; } static int plain() { return plain; } }'],
    ['demo/Broken.java', 'package demo; public class Broken { static int value; static { value = 3; if (value == 3) throw new IllegalStateException("no"); } }'],
    ['demo/Helper.java', 'package demo; public class Helper { static int work() { return ' + helper + '; } }'],
    ['demo/Machine.java', 'package demo; public class Machine extends SlimefunItem { public Machine(SlimefunItemStack s, ItemStack[] r) { super(null, s, RecipeType.ENHANCED_CRAFTING_TABLE, r); } void tick() { Helper.work(); } }'],
    ['demo/Demo.java', `package demo; public class Demo {
        private final Set<String> Names = new HashSet<>();
        static void loop() { int total = 0; outer: for (int i = 0; i < 3; i++) { if (i == 1) continue outer; ${label} } }
        static ItemStack[] grid(int qty) { return new ItemStack[] { new ItemStack(Material.STONE, qty), null, null, null, null, null, null, null, null }; }
        void add(String id, int qty) { new SlimefunItem(null, new NamedStack(id, Material.STONE), RecipeType.ENHANCED_CRAFTING_TABLE, grid(qty)).register(this); }
        static String pick(String key) { switch (key) { case "a": return "ALPHA"; case "b": case "c": return "SHARED"; default: return "OTHER"; } }
        static int fall(int key) { int sum = 0; switch (key) { case 1: sum += 1; case 2: sum += 2; break; case 3: sum += 4; } return sum; }
        public void onEnable() {
            Config config = new Config(this);
            add(pick("a"), 1); add(pick("c"), 2); add(pick("z"), 3);
            add("FALL", fall(1)); add("SKIP", fall(3));
            this.Names.add("x"); this.Names.add("y"); this.Names.add("x");
            add(Preset.NAME, Preset.SIZE); add("PLAIN", Preset.plain()); add("BROKEN", Broken.value);
            add("FIELD", this.Names.size());
            this.Names.clear(); this.Names.add("z");
            add("CLEARED", this.Names.size());
            Iterator<Integer> it = Arrays.asList(5, 6).iterator(); int seen = 0;
            while (it.hasNext()) { seen += it.next(); }
            add("ITERATED", seen);
            add("CONFIGURED", config.getInt("options.count", 9));
            add("DEFAULTED", config.getInt("options.absent", 4));
            new Machine(new NamedStack("MACHINE", Material.STONE), grid(1)).register(this);
            ${last}
        }
    }`]
];
const vanilla = folder();
fs.writeFileSync(path.join(vanilla, 'names.json'), JSON.stringify({ 'block.minecraft.stone': 'stone' }));

function project(options = {}, change = {}) {
    const source = repository(demo(options));
    const profile = { providerId: 'demo', pluginName: 'Demo', repository: 'fixture/Demo', commit: source.commit, sourcePrefix: 'src', libraries: [], locales: ['en'], strictBodies: true,
        core: { commit: coreSource.commit, sourcePrefix: 'src' }, entry: { type: 'Demo', method: 'onEnable' }, config: { 'options.count': 5 }, closedConfig: ['options'],
        calls: {}, sinks: [], shapeLocks: {}, minecraftVersion: '26.1.2', jar: { commit: source.commit, sha256: 'x' }, ...change };
    const repositories = { addon: source.root, core: coreSource.root };
    const loaded = loadSources(profile, repositories);
    return { loaded, run: (extra = {}, adapter = {}) => build({ addon: 'demo', loaded, repositories, bundleDirectory: null, materialFile: path.join(vanilla, 'names.json'), tagRoot: vanilla,
        registry: { profiles: { demo: { ...profile, ...extra } }, adapters: { demo: adapter } } }) };
}
const strict = project();
const quantities = result => Object.fromEntries(result.items.filter(item => item.recipes.length).map(item => [item.id.slice(9), item.recipes[0].ingredients[0].qty]));

test('switches, uppercase fields, iterators and stack subclasses evaluate like the source', () => {
    const found = quantities(strict.run());
    assert.deepEqual([found.ALPHA, found.SHARED, found.OTHER], [1, 2, 3]);
    assert.deepEqual([found.FALL, found.SKIP], [3, 4]);
    assert.deepEqual([found.FIELD, found.CLEARED, found.ITERATED], [2, 1, 11]);
});

test('static initialiser blocks run once, and a throwing one leaves its fields unknown', () => {
    const result = strict.run(), found = quantities(result);
    assert.deepEqual([found.PRESET, found.PLAIN, found.BROKEN], [7, 2, undefined]);
    assert.equal(result.diagnostics.filter(entry => entry.code === 'STATIC_INITIALISER_THREW').length, 1);
    const hash = loaded => methodHash({ classOf: wanted => loaded[0].ast.classes.find(cls => cls.name === wanted) }, 'Preset.<clinit>');
    assert.ok(hash(strict.loaded));
});

test('an absent key uses the code default only under a closed config section', () => {
    const closed = quantities(strict.run());
    assert.deepEqual([closed.CONFIGURED, closed.DEFAULTED], [5, 4]);
    const open = quantities(strict.run({ closedConfig: undefined }));
    assert.equal(open.CONFIGURED, 5);
    assert.equal(open.DEFAULTED, undefined);
});

test('a closed config section fails binding when the server file has an unpinned key', () => {
    const root = folder(), text = 'options:\n  count: 5\n  extra: 1\nother: 2\n';
    fs.writeFileSync(path.join(root, 'config.yml'), text);
    const bind = (config, closedConfig) => bindConfig({ configFiles: [{ file: 'config.yml', sha256: sha(text) }], config, closedConfig }, root).bound;
    assert.equal(bind({ 'options.count': 5 }, undefined), true);
    assert.equal(bind({ 'options.count': 5 }, ['options']), false);
    assert.equal(bind({ 'options.count': 5, 'options.extra': 1 }, ['options']), true);
});

test('method locks cover labelled loops and enum constant bodies, and refuse bodies they cannot see', () => {
    const hash = (loaded, name) => methodHash({ classOf: wanted => loaded[0].ast.classes.find(cls => cls.name === wanted) }, name);
    assert.ok(hash(strict.loaded, 'Demo.loop'));
    assert.notEqual(hash(project({ label: 'total += 2;' }).loaded, 'Demo.loop'), hash(strict.loaded, 'Demo.loop'));
    assert.ok(hash(strict.loaded, 'Mode.value'));
    assert.notEqual(hash(project({ mode: '2' }).loaded, 'Mode.value'), hash(strict.loaded, 'Mode.value'));
    const loose = project({}, { strictBodies: false }).loaded;
    assert.equal(hash(loose, 'Demo.loop'), null);
    assert.equal(hash(loose, 'Mode.value'), null);
});

test('a family runs only while its executor and every declared dependency are locked', () => {
    const adapter = { families: { Machine: ({ emit }) => emit({ mechanism: 'DEMO', inputs: [], outputs: [{ id: 'minecraft:stone', qty: 1 }] }) }, dependencies: { Machine: ['Helper.work'] } };
    const held = (result, pattern) => result.holds.map(entry => pattern.exec(entry.reason)?.[1]).find(Boolean);
    const shape = held(strict.run({}, adapter), /Machine 執行方法雜湊 (\w+)/);
    const helper = held(strict.run({ shapeLocks: { Machine: shape } }, adapter), /Helper\.work 方法雜湊 (\w+)/);
    const made = result => result.processes.filter(entry => entry.mechanism === 'DEMO').length;
    const locks = { shapeLocks: { Machine: shape }, methodLocks: { 'Helper.work': helper } };
    assert.equal(made(strict.run({ shapeLocks: { Machine: shape } }, adapter)), 0);
    assert.equal(made(strict.run(locks, adapter)), 1);
    assert.equal(made(project({ helper: '2' }).run(locks, adapter)), 0);
});

function compiled(body) {
    const root = folder(), out = path.join(root, 'out');
    fs.mkdirSync(path.join(root, 'demo'));
    fs.writeFileSync(path.join(root, 'demo', 'Sample.java'), body);
    execFileSync('javac', ['-encoding', 'UTF-8', '-d', out, path.join(root, 'demo', 'Sample.java')], { windowsHide: true });
    return fs.readdirSync(path.join(out, 'demo')).map(name => parseClass(fs.readFileSync(path.join(out, 'demo', name))));
}
const astOf = body => {
    const { root, commit } = repository([['demo/Sample.java', body]]);
    return loadSources({ commit, sourcePrefix: 'src', strictBodies: true, libraries: [], core: { commit, sourcePrefix: 'src' } }, { addon: root, core: root })[0].ast;
};

test('strict parity sees switch labels, labelled loops, thrown messages and enum constant bodies', () => {
    const sample = ({ label = 40, inner = 'trim', message = 'stop', value = 70 } = {}) => `package demo; enum Sample { ON { int value() { return ${value}; } }; abstract int value();
        static String name(int key, String text) { switch (key) { case ${label}: return "x"; case 90: return "y"; default: break; }
        outer: for (int i = 0; i < key; i++) { if (i == 3) continue outer; text.${inner}(); }
        throw new IllegalStateException("${message}"); } }`;
    const ast = astOf(sample());
    const result = compare(ast, compiled(sample()));
    assert.equal(result.verdict, 'STRUCTURAL_MATCH');
    assert.equal(result.files[0].status, 'MATCH');
    for (const change of [{ label: 41 }, { inner: 'strip' }, { message: 'halt' }, { value: 71 }])
        assert.equal(compare(ast, compiled(sample(change))).verdict, 'DIFFERENT', JSON.stringify(change));
});

test('only an annotated utility class may add the generated constructor guard', () => {
    const jar = text => compiled('package demo; class Sample { static int one() { return 1; } private Sample() { throw new UnsupportedOperationException("' + text + '"); } }');
    const source = head => astOf('package demo; import lombok.experimental.*; ' + head + ' class Sample { static int one() { return 1; } }');
    const guard = 'This is a utility class and cannot be instantiated';
    assert.equal(compare(source('@UtilityClass'), jar(guard)).verdict, 'STRUCTURAL_MATCH');
    assert.equal(compare(source(''), jar(guard)).verdict, 'DIFFERENT');
    assert.equal(compare(source('@UtilityClass'), jar('something else')).verdict, 'DIFFERENT');
});

test('an empty try drops its unreachable handlers but a filled one does not', () => {
    const body = work => 'package demo; class Sample { static void run() { try { ' + work + ' } catch (RuntimeException e) { System.out.println("failed"); } } }';
    const calls = 'Thread.yield();';
    assert.equal(compare(astOf(body('')), compiled(body(''))).verdict, 'STRUCTURAL_MATCH');
    assert.equal(compare(astOf(body(calls)), compiled(body(''))).verdict, 'DIFFERENT');
    assert.equal(compare(astOf(body('')), compiled(body(calls))).verdict, 'DIFFERENT');
});

test('a thrown exception reaches the handler Java would choose', () => {
    const run = last => { const result = project({ last }).run(); return { found: quantities(result), codes: result.diagnostics.map(entry => entry.code) }; };
    const { found, codes } = run(`
        try { throw new IllegalStateException(); } catch (IllegalArgumentException e) { add("WRONG_ORDER", 1); } catch (IllegalStateException e) { add("ORDER", 1); }
        try { throw new Fault(); } catch (IllegalArgumentException e) { add("WRONG_OWN", 1); } catch (RuntimeException e) { add("OWN", 1); }
        try { throw new Fault(); } catch (IllegalArgumentException | IllegalStateException e) { add("MULTI", 1); }
        try { int x = 1 / 0; } catch (IllegalStateException e) { add("WRONG_ZERO", 1); } catch (ArithmeticException e) { add("ZERO", 1); }
        try { try { throw new Fault(); } catch (IllegalArgumentException e) { add("WRONG_INNER", 1); } finally { add("FINALLY", 1); } add("WRONG_AFTER", 1); }
        catch (IllegalStateException e) { add("OUTER", 1); }
        try { try { throw new Fault(); } catch (Exception e) { throw e; } finally { add("CLEANUP", 1); } } catch (IllegalStateException e) { add("RETHROWN", 1); }
        int turns = 0; do { turns++; } while (turns < 0); add("ONCE", turns);`);
    for (const id of ['ORDER', 'OWN', 'MULTI', 'ZERO', 'FINALLY', 'OUTER', 'CLEANUP', 'RETHROWN', 'ONCE']) assert.equal(found[id], 1, id);
    assert.deepEqual(Object.keys(found).filter(id => id.startsWith('WRONG')), []);
    assert.equal(codes.includes('UNRESOLVED_CATCH'), false);
});

test('an exception of unknown type never enters a guessed handler', () => {
    for (const thrown of ['new vendor.Strange()', 'vendor.Factory.fault()']) {
        const result = project({ last: 'try { throw ' + thrown + '; } catch (IllegalArgumentException e) { add("WRONG", 1); } catch (IllegalStateException e) { add("WRONG_TOO", 1); } add("AFTER", 1);' }).run();
        const found = quantities(result);
        assert.deepEqual([found.WRONG, found.WRONG_TOO, found.AFTER], [undefined, undefined, undefined]);
        assert.ok(result.diagnostics.some(entry => entry.code === 'UNRESOLVED_CATCH'));
    }
    assert.equal(quantities(project({ last: 'try { throw new vendor.Strange(); } catch (Throwable e) { add("ANY", 1); }' }).run()).ANY, 1);
    const resource = project({ last: 'try (vendor.Stream in = vendor.Stream.open()) { add("INSIDE", 1); }' }).run();
    assert.equal(quantities(resource).INSIDE, undefined);
    assert.ok(resource.diagnostics.some(entry => entry.message.includes('TRY_WITH_RESOURCES')));
});

test('a source file missing from the jar is a difference while other classes still use it', () => {
    const ast = astOf('package demo; class Sample { static int one() { return 1; } }');
    const user = references => [{ access: 0, name: 'demo/User', superName: 'java/lang/Object', interfaces: [], fields: [], methods: [], references }];
    assert.equal(compare(ast, user(['demo/Sample'])).files[0].status, 'DIFFERENT');
    assert.equal(compare(ast, user(['demo/Sample$Inner'])).files[0].status, 'DIFFERENT');
    assert.equal(compare(ast, user(['demo/SampleOther'])).files[0].status, 'NOT_PACKAGED');
});
