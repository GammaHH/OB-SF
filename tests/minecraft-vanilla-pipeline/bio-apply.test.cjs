const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const legacy = require("../../BIO engine/scripts/lib/bio-apply.cjs");
const { BIO_UPDATE_MERGE_VERSION } = legacy;

test("retired single-page writer is absent and line preservation remains available", () => {
    assert.equal(Object.hasOwn(legacy, "applyReviewedBIO"), false);
    assert.equal(legacy.addsOnlyLines("A\nB", "A\nnew\nB"), true);
    assert.equal(legacy.addsOnlyLines("A\nB", "A"), false);
    assert.equal(legacy.preservesBIOContent("原始內容", "已刪除"), false);
});

test("Templater ignores a forged legacy apply action without asking for confirmation", async () => {
    const vm = require("node:vm");
    const root = path.resolve(__dirname, "..", "..");
    const source = await fs.readFile(path.join(root, "BIO engine/apply_bio_update.js"), "utf8");
    const manifestFile = { name: "BIO Update Review.json", path: "MC-自動化BIO/preview/test/BIO Update Review.json" };
    const plan = { status: "REVIEW", itemId: "minecraft:iron_ingot", sourcePath: "MC-物品資料庫/鐵錠.md", candidateFilename: "formal-candidates/candidate.formal-candidate.md" };
    let writes = 0;
    const app = { vault: { adapter: { basePath: root }, getFiles: () => [manifestFile],
        read: async () => JSON.stringify({ schemaVersion: 1, mergeVersion: BIO_UPDATE_MERGE_VERSION, plans: [plan] }), process: async () => { writes++; } } };
    const answers = [manifestFile, plan, "apply", false];
    const tp = { app, obsidian: { Notice: function () {} }, system: { suggester: async () => answers.shift() } };
    const module = { exports: {} };
    vm.runInNewContext(source, { module, require: name => {
        if (name === "obsidian") throw new Error("Cannot find module 'obsidian'");
        return require(name);
    } });
    assert.equal(await module.exports(tp), "");
    assert.equal(writes, 0);
    assert.deepEqual(answers, [false]);
});

async function templaterPreviewHarness(plan, action) {
    const vm = require("node:vm");
    const root = path.resolve(__dirname, "..", "..");
    const source = await fs.readFile(path.join(root, "BIO engine/apply_bio_update.js"), "utf8");
    const manifestFile = { name: "BIO Update Review.json", path: "MC-自動化BIO/preview/ui-test/BIO Update Review.json" };
    const answers = [manifestFile, plan, action];
    const opened = [], lookedUp = [], prompts = [];
    let writes = 0, applyCalls = 0;
    const app = {
        vault: {
            adapter: { basePath: root }, getFiles: () => [manifestFile],
            read: async () => JSON.stringify({ schemaVersion: 1, mergeVersion: BIO_UPDATE_MERGE_VERSION, plans: [plan] }),
            process: async () => { writes++; },
            getAbstractFileByPath: relative => { lookedUp.push(relative); return { path: relative, extension: "md" }; }
        },
        workspace: { getLeaf: () => ({ openFile: async file => { opened.push(file.path); } }) }
    };
    const tp = { app, obsidian: { Notice: function () {} }, system: { suggester: async (_labels, values) => {
        prompts.push([...values]);
        assert.ok(answers.length, "Preview or inspection must not request apply confirmation");
        return answers.shift();
    } } };
    const module = { exports: {} };
    vm.runInNewContext(source, { module, require: name => {
        if (name === "obsidian") throw new Error("Cannot find module 'obsidian'");
        if (name === "node:module") {
            const nativeModule = require(name);
            return { ...nativeModule, createRequire: filename => {
                const actualRequire = nativeModule.createRequire(filename);
                const trackedRequire = request => {
                    const loaded = actualRequire(request);
                    if (request !== filename) return loaded;
                    return { ...loaded, applyReviewedBIO: async () => {
                        applyCalls++;
                        throw new Error("Preview and inspection must never reach Git checkpoint or apply");
                    } };
                };
                trackedRequire.cache = actualRequire.cache;
                trackedRequire.resolve = actualRequire.resolve;
                return trackedRequire;
            } };
        }
        return require(name);
    } });
    return { run: () => module.exports(tp), opened, lookedUp, prompts, answers,
        writes: () => writes, applyCalls: () => applyCalls };
}

test("Templater opens an UNCHANGED preview-only plan without confirmation, Git or writes", async () => {
    const plan = { status: "UNCHANGED", itemId: "minecraft:iron_ingot", sourcePath: "MC-物品資料庫/鐵錠.md",
        previewFilename: "updates/鐵錠.update-preview.md", candidateFilename: null };
    const ui = await templaterPreviewHarness(plan, "preview");
    assert.equal(await ui.run(), "");
    assert.deepEqual(ui.opened, ["MC-自動化BIO/preview/ui-test/updates/鐵錠.update-preview.md"]);
    assert.deepEqual(ui.prompts[2], ["preview"]);
    assert.equal(ui.prompts.length, 3);
    assert.equal(ui.answers.length, 0);
    assert.equal(ui.applyCalls(), 0);
    assert.equal(ui.writes(), 0);
});

test("Templater preview and inspection open distinct preview and formal-candidate paths", async () => {
    const plan = { status: "REVIEW", itemId: "minecraft:iron_ingot", sourcePath: "MC-物品資料庫/鐵錠.md",
        previewFilename: "updates/鐵錠.update-preview.md",
        candidateFilename: "formal-candidates/鐵錠.formal-candidate.md" };
    for (const [action, expected] of [["preview", plan.previewFilename], ["inspect", plan.candidateFilename]]) {
        const ui = await templaterPreviewHarness(plan, action);
        assert.equal(await ui.run(), "");
        assert.deepEqual(ui.opened, ["MC-自動化BIO/preview/ui-test/" + expected]);
        assert.deepEqual(ui.prompts[2], ["preview", "inspect"]);
        assert.equal(ui.prompts.length, 3);
        assert.equal(ui.answers.length, 0);
        assert.equal(ui.applyCalls(), 0);
        assert.equal(ui.writes(), 0);
    }
});

test("Templater rejects a preview outside its batch before opening a file or writing", async () => {
    const plan = { status: "UNCHANGED", itemId: "minecraft:iron_ingot", sourcePath: "MC-物品資料庫/鐵錠.md",
        previewFilename: "../outside.md", candidateFilename: null };
    const ui = await templaterPreviewHarness(plan, "preview");
    await assert.rejects(ui.run(), /預覽／候選路徑不在本批次內/);
    assert.deepEqual(ui.opened, []);
    assert.deepEqual(ui.lookedUp, []);
    assert.equal(ui.prompts.length, 3);
    assert.equal(ui.answers.length, 0);
    assert.equal(ui.applyCalls(), 0);
    assert.equal(ui.writes(), 0);
});
