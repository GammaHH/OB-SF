const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { analyzeUpstream, renderUpstream, lostRecognizers } = require('../../BIO engine/scripts/lib/upstream-impact.cjs');

const prefix = 'core/src/main/java/io/github/thebusybiscuit/slimefun5';

function repository(t) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'obsf-upstream-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const git = (...args) => execFileSync('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'core.autocrlf=false', ...args],
        { encoding: 'utf8' }).trim();
    git('init', '-q');
    const write = (file, text) => {
        fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
        fs.writeFileSync(path.join(root, file), text);
    };
    const commit = () => { git('add', '-A'); git('commit', '-q', '-m', 'x'); return git('rev-parse', 'HEAD'); };
    return { root, write, commit, git };
}

test('changes are classified against fixed commits, with machine hierarchy and parser risks', t => {
    const { root, write, commit, git } = repository(t);
    write(prefix + '/AContainer.java', 'class AContainer {}\n');
    write(prefix + '/ElectricFurnace.java', 'public class ElectricFurnace extends AContainer {\n}\n');
    write(prefix + '/FastFurnace.java', 'public class FastFurnace extends ElectricFurnace {\n}\n');
    write(prefix + '/api/recipes/RecipeType.java', 'class RecipeType {}\n');
    write('core/src/main/resources/languages/zh-TW/items.yml', 'a: 1\n');
    const base = commit();
    write(prefix + '/FastFurnace.java', 'public class FastFurnace extends ElectricFurnace {\n void registerDefaultRecipes() {}\n}\n');
    write('core/src/main/resources/languages/zh-TW/items.yml', 'a: 2\n');
    fs.rmSync(path.join(root, prefix + '/api/recipes/RecipeType.java'));
    const target = commit();
    git('branch', 'moving', target);

    const report = analyzeUpstream(root, base, 'moving');
    assert.equal(report.target, target);
    assert.equal(report.commits, 1);
    const kinds = Object.fromEntries(report.files.map(row => [path.posix.basename(row.file), row.categories]));
    assert.deepEqual(kinds['FastFurnace.java'], ['MACHINE_RECIPE', 'ACONTAINER']);
    assert.deepEqual(kinds['items.yml'], ['LOCALE']);
    assert.deepEqual(report.machines, ['FastFurnace']);
    assert.deepEqual(report.risks.map(row => row.code), ['ANCHOR_MOVED']);
    assert.equal(report.sharedMachineBaseChanged, false);
    assert.equal(report.translationOnly, false);
    assert.match(renderUpstream(report, null), /ANCHOR_MOVED/);
});

test('a recognizer that drops to zero is flagged instead of reading as upstream removal', () => {
    const before = { dustDispatchRecipesAdded: 40, helperRecipesAdded: 44, tagLoopRecipesAdded: 0 };
    assert.deepEqual(lostRecognizers(before, { dustDispatchRecipesAdded: 0, helperRecipesAdded: 40, tagLoopRecipesAdded: 0 }),
        ['dustDispatchRecipesAdded']);
});

test('a translation-only range is recognised and option-like refs are rejected', t => {
    const { root, write, commit } = repository(t);
    write('core/src/main/resources/languages/en/items.yml', 'a: 1\n');
    const base = commit();
    write('core/src/main/resources/languages/en/items.yml', 'a: 2\n');
    assert.equal(analyzeUpstream(root, base, commit()).translationOnly, true);
    assert.throws(() => analyzeUpstream(root, base, '--output=x'), /無效的 ref/);
});
