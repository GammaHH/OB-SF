const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { sourceProfiles, normalizeSlimefunAST } = require('../../BIO engine/BIO 相關模組/Slimefun解析器模塊/slimefun_parser');
const { createSubclassBehaviorProver, deriveRecipeSurface, surveyRecipeMutations } =
    require('../../BIO engine/BIO 相關模組/Slimefun解析器模塊/sf5_subclass_behavior');
const root = path.resolve(__dirname, '..', '..');
const basePackage = 'io.github.thebusybiscuit.slimefun5.api.items';
test('SF5 VanillaItem keeps the native item identity, name and recipe references', () => {
    const ast = fixtureAst();
    const modernMaterialNames = new Map([['minecraft:elytra', '鞘翅'], ['minecraft:trident', '三叉戟']]);
    const normalize = () => normalizeSlimefunAST(ast, sourceProfiles.slimefun5, { modernMaterialNames });
    const result = normalize();
    const elytra = result.items.find(item => item.id === 'minecraft:elytra');
    const trident = result.items.find(item => item.id === 'minecraft:trident');
    assert.equal(elytra?.localizedName, '鞘翅');
    assert.equal(trident?.localizedName, '三叉戟');
    assert.equal(elytra.actualId, 'elytra');
    assert.equal(elytra.recipes[0].provenance.identity.registrationId, 'slimefun:ELYTRA');
    assert.equal(trident.recipes[0].ingredients[0].id, elytra.id);
    assert.ok(!result.items.some(item => ['slimefun:ELYTRA', 'slimefun:TRIDENT'].includes(item.id)));
    const registration = ast.registrations.find(row => row.expression?.args?.[2]?.value === 'ELYTRA');
    registration.expression.args[2].value = 'TRIDENT';
    const mismatch = normalize();
    assert.ok(!mismatch.items.some(item => item.id === 'minecraft:elytra'));
    assert.ok(mismatch.diagnostics.some(row => row.stage === 'ITEM_ID' && /原版材料不一致/.test(row.message)));
});

function fixtureAst() {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'obsf-subclass-test-'));
    try {
        const output = path.join(temp, 'ast.json');
        const result = spawnSync(process.env.OBSF_JAVA || 'java', ['-Dfile.encoding=UTF-8',
            path.join(root, 'BIO engine/scripts/java/SlimefunAst.java'),
            path.join(root, 'tests/fixtures/slimefun-subclass'), output], { encoding: 'utf8', windowsHide: true, timeout: 60000 });
        assert.equal(result.status, 0, result.error?.message || result.stderr);
        return JSON.parse(fs.readFileSync(output, 'utf8'));
    } finally { fs.rmSync(temp, { recursive: true, force: true }); }
}

const classIndex = ast => new Map(ast.classes.map(cls => [cls.name, cls]));

test('guarded forwarding uses fresh control flow and rejects the same old AST without it', () => {
    const ast = fixtureAst();
    const classes = classIndex(ast);
    const prove = () => createSubclassBehaviorProver({ ast, classes, basePackage })
        .prove(resolvedChain(classes, 'GuardedForwardingFixtureItem'), 'slimefun:NEUTRAL_FIXTURE');
    const result = prove();
    assert.equal(result.reason, undefined);
    assert.ok(result.evidence.overrides.some(row => row.controlFlow === 'ALL_BRANCHES_FORWARD_ONCE'));
    delete ast.controlFlowVersion;
    assert.match(prove().reason, /未無條件委派父類別/);
});

test('method control flow preserves early return guards and following delegation separately', () => {
    const classes = classIndex(fixtureAst());
    const method = classes.get('EarlyReturnFixtureItem').methods.find(row => row.name === 'register');
    assert.equal(method.delegatesToSuper, false);
    assert.equal(method.controlFlow.kind, 'block');
    const [guard, delegate] = method.controlFlow.statements;
    assert.equal(guard.kind, 'if');
    assert.ok(guard.condition);
    assert.equal(guard.then.kind, 'return');
    assert.equal(guard.else, null);
    assert.equal(delegate.kind, 'expression');
    assert.equal(delegate.expression.name, 'register');
    assert.equal(delegate.expression.receiver.name, 'super');
    assert.ok(guard.source.line < delegate.source.line);
});

function resolvedChain(classes, type) {
    const chain = [];
    const blockers = [];
    const seen = new Set();
    let current = type;
    while (current && !seen.has(current)) {
        seen.add(current);
        const cls = classes.get(current);
        assert.ok(cls, '缺少 fixture 類別：' + current);
        const ctor = cls.constructors.find(entry => entry.params.length >= 4) || cls.constructors[0];
        const signature = current + '(' + ctor.params.map(param => param.type).join(', ') + ')';
        chain.push({ signature, source: ctor.source });
        if (ctor.body.length > 1 || (current !== 'SlimefunItem' && cls.recipeOverrides.length))
            blockers.push({ signature, type: current, ctorIndex: cls.constructors.indexOf(ctor),
                source: ctor.source, overrides: cls.recipeOverrides, statements: ctor.body.slice(1) });
        if (current === 'SlimefunItem') break;
        current = cls.extends === 'null' ? null : String(cls.extends).split('.').at(-1).replace(/<.*>/, '');
    }
    return { chain, blockers };
}

test('SF5 subclass forwarding derives the recipe surface from SlimefunItem itself', () => {
    const ast = fixtureAst();
    const classes = classIndex(ast);
    const surface = deriveRecipeSurface(classes, basePackage);
    assert.ok(surface);
    assert.deepEqual([...surface.recipeFields.keys()].sort(),
        ['id', 'itemGroup', 'itemStackTemplate', 'recipe', 'recipeOutput', 'recipeType']);
    assert.deepEqual([...surface.mutators.keys()].sort(),
        ['setItemGroup', 'setRecipe', 'setRecipeOutput', 'setRecipeType']);
    for (const name of ['getRecipe', 'getRecipeType', 'getRecipeOutput', 'getItemGroup', 'getId'])
        assert.ok(surface.valueProducers.has(name), name);
    for (const name of ['register', 'preRegister', 'postRegister', 'load'])
        assert.ok(surface.pipeline.has(name), name);
    assert.equal(surface.lookup, 'getById');

    const survey = surveyRecipeMutations(ast, surface);
    assert.equal(survey.open, null);
    assert.deepEqual([...survey.targets], ['slimefun:FIXTURE_DUST']);
    assert.deepEqual(survey.sites.map(site => [site.class, site.method]), [['DoubleOutputFixtureSetting', 'setRecipeOutput']]);
    assert.deepEqual([...survey.selfOwners.keys()], ['MutatorCallFixtureItem']);

    const stripped = structuredClone(ast);
    for (const cls of stripped.classes) delete cls.methods;
    assert.equal(deriveRecipeSurface(classIndex(stripped), basePackage), null);
    assert.equal(createSubclassBehaviorProver({ ast: stripped, classes: classIndex(stripped), basePackage }), null);
});

test('SF5 subclass forwarding proves recipe-neutral construction and refuses every counter-example', () => {
    const ast = fixtureAst();
    const classes = classIndex(ast);
    const prover = createSubclassBehaviorProver({ ast, classes, basePackage });
    assert.ok(prover);
    const prove = (type, itemId) => prover.prove(resolvedChain(classes, type), itemId);

    const proven = prove('NeutralFixtureItem', 'slimefun:NEUTRAL_FIXTURE');
    assert.equal(proven.reason, undefined);
    assert.equal(proven.evidence.basis, 'SUBCLASS_FORWARDING');
    assert.deepEqual(proven.evidence.mutatedItems, ['slimefun:FIXTURE_DUST']);
    assert.equal(proven.evidence.mutationSites, 1);
    assert.deepEqual(proven.evidence.overrides.map(row => [row.type, row.member, row.delegates]).sort(),
        [['NeutralFixtureItem', 'postRegister', true], ['SimpleFixtureItem', 'preRegister', false]]);
    assert.ok(proven.levels.length && proven.levels.every(level => level.basis === 'RECIPE_NEUTRAL_CONSTRUCTION'));

    assert.match(prove('MutatedOutputFixtureItem', 'slimefun:FIXTURE_DUST').reason, /註冊後被改寫/);
    assert.equal(prove('MutatedOutputFixtureItem', 'slimefun:NEUTRAL_FIXTURE').reason, undefined);

    assert.match(prove('ValueOverrideFixtureItem', 'slimefun:VALUE_OVERRIDE_FIXTURE').reason,
        /覆寫配方值產生成員：ValueOverrideFixtureItem\.getRecipe/);
    assert.match(prove('SurfaceWriteFixtureItem', 'slimefun:SURFACE_WRITE_FIXTURE').reason,
        /建構子敘述無法證明與配方無關/);
    assert.match(prove('MutatorCallFixtureItem', 'slimefun:MUTATOR_CALL_FIXTURE').reason,
        /會改寫自身配方：MutatorCallFixtureItem/);
    assert.match(prove('ConditionalRegisterFixtureItem', 'slimefun:CONDITIONAL_REGISTER_FIXTURE').reason,
        /未無條件委派父類別：ConditionalRegisterFixtureItem\.register/);
    assert.match(prove('SkippedLoadFixtureItem', 'slimefun:SKIPPED_LOAD_FIXTURE').reason,
        /未無條件委派父類別：SkippedLoadFixtureItem\.load/);

    const broken = resolvedChain(classes, 'NeutralFixtureItem');
    broken.chain = broken.chain.filter(step => !step.signature.startsWith('SlimefunItem('));
    assert.match(prover.prove(broken, 'slimefun:NEUTRAL_FIXTURE').reason, /未抵達 SlimefunItem/);
    assert.match(prover.prove({ chain: [] }, 'slimefun:NEUTRAL_FIXTURE').reason, /缺少建構子鏈/);

    const opened = structuredClone(ast);
    const setting = opened.classes.find(cls => cls.name === 'DoubleOutputFixtureSetting');
    for (const method of setting.methods) for (const effect of method.effects)
        if (effect.kind === 'variable') effect.value = { kind: 'ref', name: 'unknownItem' };
    const openProver = createSubclassBehaviorProver({ ast: opened, classes: classIndex(opened), basePackage });
    assert.match(openProver.survey.open, /setRecipeOutput/);
    assert.match(openProver.prove(resolvedChain(classIndex(opened), 'NeutralFixtureItem'), 'slimefun:NEUTRAL_FIXTURE').reason,
        /全域配方變更調查未能解析呼叫目標/);
});

test('SF5 subclass forwarding rejects hidden effects around super delegation', async t => {
    const ast = fixtureAst();
    const classes = classIndex(ast);
    const prover = createSubclassBehaviorProver({ ast, classes, basePackage });
    for (const [type, reason] of [
        ['EarlyReturnFixtureItem', /未無條件委派父類別：EarlyReturnFixtureItem\.register/],
        ['MethodReferenceFixtureItem', /無法證明與配方無關：MethodReferenceFixtureItem\.postRegister/],
        ['InitializerRewriteFixtureItem', /類別初始化無法證明與配方無關：InitializerRewriteFixtureItem/]
    ]) {
        await t.test(type, () => {
            assert.match(prover.prove(resolvedChain(classes, type), 'slimefun:NEUTRAL_FIXTURE').reason, reason);
        });
    }
});

test('SF5 subclass forwarding resolves the registration end to end and keeps the rest pending', () => {
    const ast = fixtureAst();
    const source = { repository: sourceProfiles.slimefun5.repository, commit: sourceProfiles.slimefun5.commit };
    const registry = normalizeSlimefunAST(ast, source, {});

    const neutral = registry.items.find(item => item.id === 'slimefun:NEUTRAL_FIXTURE');
    assert.ok(neutral);
    const recipe = neutral.recipes.find(entry => entry.recipeKind === 'registration');
    assert.ok(recipe);
    assert.equal(recipe.sourceType, 'ENHANCED_CRAFTING_TABLE');
    assert.equal(recipe.output, 1);
    assert.deepEqual(recipe.slots.map(slot => slot && slot.id), [null, 'minecraft:diamond', null,
        'minecraft:stick', 'minecraft:diamond', 'minecraft:stick', null, 'minecraft:stick', null]);
    assert.deepEqual(recipe.ingredients.map(row => [row.id, row.qty]),
        [['minecraft:diamond', 2], ['minecraft:stick', 3]]);
    assert.equal(recipe.provenance.subclassBehavior.basis, 'SUBCLASS_FORWARDING');
    assert.deepEqual(recipe.provenance.subclassBehavior.chain, [
        'NeutralFixtureItem(ItemGroup, SlimefunItemStack, RecipeType, ItemStack[])',
        'SimpleFixtureItem(ItemGroup, SlimefunItemStack, RecipeType, ItemStack[])',
        'SlimefunItem(ItemGroup, SlimefunItemStack, RecipeType, ItemStack[])',
        'SlimefunItem(ItemGroup, SlimefunItemStack, RecipeType, ItemStack[], ItemStack)'
    ]);

    const pending = new Map(registry.diagnostics.filter(issue => issue.code === 'REGISTRATION_UNRESOLVED')
        .map(issue => [issue.itemId, issue]));
    const expected = [
        ['slimefun:VALUE_OVERRIDE_FIXTURE', 'SUBCLASS_BEHAVIOR', /覆寫配方值產生成員/],
        ['slimefun:SURFACE_WRITE_FIXTURE', 'SUBCLASS_BEHAVIOR', /建構子敘述無法證明與配方無關/],
        ['slimefun:MUTATOR_CALL_FIXTURE', 'SUBCLASS_BEHAVIOR', /會改寫自身配方/],
        ['slimefun:CONDITIONAL_REGISTER_FIXTURE', 'SUBCLASS_BEHAVIOR', /未無條件委派父類別/],
        ['slimefun:SKIPPED_LOAD_FIXTURE', 'SUBCLASS_BEHAVIOR', /未無條件委派父類別/],
        ['slimefun:FIXTURE_DUST', 'SUBCLASS_BEHAVIOR', /註冊後被改寫/],
        ['slimefun:REWRITTEN_RECIPE_FIXTURE', 'INGREDIENTS', /動態或不支援的方法：rewrite/],
        ['slimefun:UNKNOWN_TYPE_FIXTURE', 'RECIPE_TYPE', /缺少 RecipeType 定義/]
    ];
    for (const [itemId, stage, message] of expected) {
        const issue = pending.get(itemId);
        assert.ok(issue, itemId);
        assert.equal(issue.stage, stage, itemId);
        assert.match(issue.message, message, itemId);
        assert.ok(!(registry.items.find(item => item.id === itemId)?.recipes || [])
            .some(entry => entry.recipeKind === 'registration'), itemId);
    }
    assert.equal(registry.stats.unresolvedRegistrationStages.SUBCLASS_BEHAVIOR, 6);
});
