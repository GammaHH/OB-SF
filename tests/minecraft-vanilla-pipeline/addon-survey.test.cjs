const test = require('node:test');
const assert = require('node:assert/strict');
const { parseJavap, summarize } = require('../../BIO engine/scripts/lib/addon-survey.cjs');

const call = (opcode, kind, target) => '       0: ' + opcode + '  #1  // ' + kind + ' ' + target;
const api = 'io/github/thebusybiscuit/slimefun4';
const listing = [
    'Compiled from "BaseMachine.java"',
    'public abstract class demo.BaseMachine extends ' + api.replaceAll('/', '.') + '.AContainer {',
    '}',
    'public class demo.Crusher<T extends java.lang.Object> extends demo.BaseMachine implements java.lang.Runnable {',
    call('invokevirtual', 'Method', 'java/util/concurrent/ThreadLocalRandom.nextInt:()I'),
    call('invokevirtual', 'Method', 'register:(L' + api + '/api/SlimefunAddon;)V'),
    '}',
    'public final class demo.Setup {',
    call('invokespecial', 'Method', api + '/api/items/SlimefunItemStack."<init>":(Ljava/lang/String;)V'),
    call('getstatic', 'Field', api + '/api/recipes/RecipeType.ENHANCED_CRAFTING_TABLE:LRecipeType;'),
    call('invokespecial', 'Method', api + '/api/recipes/RecipeType."<init>":()V'),
    '}'
].join('\n');

test('bytecode listing is summarised through the addon class hierarchy', () => {
    const totals = summarize(parseJavap(listing));
    assert.deepEqual([totals.classes, totals.registrations, totals.itemStacks, totals.customRecipeTypes, totals.randomClasses], [3, 1, 1, 1, 1]);
    assert.deepEqual(totals.machineBases, { AContainer: 2 });
    assert.deepEqual(totals.recipeTypes, { ENHANCED_CRAFTING_TABLE: 1 });
    assert.deepEqual(totals.namespaces, ['slimefun4']);
});
