const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");

const {
  compareRecipeSignatures,
  createTemplaterHarness,
  parseFrontmatter,
  recipeSignature,
} = require("./templater-harness.cjs");








const vaultRoot = path.resolve(__dirname, "..", "..");
const harness = createTemplaterHarness(vaultRoot);
const PREVIEW_PREFIX = "@自動化BIO Preview/mini/";

async function characterize(options) {
  const result = await harness.runMiniParser({ type: "sf-item", ...options });
  assert.equal(result.legacyCreates.length, 0, "Mini Parser must not call tp.file.create_new");
  assert.equal(result.creates.length, 1, `Expected one Preview for ${options.itemId}: ${result.notices.join(" | ")}`);
  const [created] = result.creates;
  assert.ok(created.path.startsWith(PREVIEW_PREFIX + options.name + "--"), created.path);
  assert.ok(created.path.endsWith(".preview.md"), created.path);
  const frontmatter = parseFrontmatter(created.content);
  assert.equal(frontmatter.generated_by, "obsf-mini-parser");
  assert.equal(frontmatter.preview_mode, options.mode);
  return { ...result, created, frontmatter, signature: recipeSignature(harness.snapshot, created.content) };
}

function checkedIn(vaultPath, itemId) {
  const content = harness.snapshot.contentByPath.get(vaultPath);
  assert.ok(content, "Expected the checked-in BIO " + vaultPath);
  assert.equal(harness.snapshot.frontmatterByPath.get(vaultPath).id, itemId);
  return recipeSignature(harness.snapshot, content);
}



const STALE_ENHANCED_TABLE = {
  key: "machine", existing: "unresolved:強化工作台", generated: "ENHANCED_CRAFTING_TABLE",
};

test("Mini Parser characterizes BATTERY from Java source against the checked-in BIO", async () => {
  const target = "SF5-原版/SF-科技組件/電池.md";
  const existing = checkedIn(target, "BATTERY");
  const result = await characterize({ mode: "java", name: "電池", itemId: "BATTERY", hiddenPaths: [target] });

  assert.equal(result.frontmatter.publish_target, target);
  assert.equal(result.frontmatter.preview_evidence, "參考資料/SlimefunItemSetup.java");
  assert.ok(!result.creates.some((file) => file.path === target));
  assert.equal(result.signature.level, 10);
  assert.equal(result.signature.output, 1);
  assert.deepEqual(result.outputDefaults, ["1"]);
  assert.ok(result.warnings.some((warning) => warning.includes("預設 1")), result.warnings.join(" | "));
  assert.equal(result.signature.machine, "ENHANCED_CRAFTING_TABLE");
  assert.deepEqual(result.signature.materials, [
    ["item", "ZINC_INGOT", 2], ["item", "SULFATE", 2], ["item", "COPPER_INGOT", 2], ["item", "REDSTONE", 1],
  ]);
  assert.deepEqual(compareRecipeSignatures(existing, result.signature), [STALE_ENHANCED_TABLE]);
});

test("Mini Parser characterizes GOLD_PAN from Java source against the checked-in BIO", async () => {
  const target = "SF5-原版/SF-工具/淘金盤.md";
  const existing = checkedIn(target, "GOLD_PAN");
  const result = await characterize({ mode: "java", name: "淘金盤", itemId: "GOLD_PAN", hiddenPaths: [target] });

  assert.equal(result.frontmatter.publish_target, target);
  assert.equal(result.signature.level, 5);
  assert.equal(result.signature.output, 1);
  assert.equal(result.signature.machine, "ENHANCED_CRAFTING_TABLE");
  assert.deepEqual(result.signature.materials, [["item", "STONE", 5], ["item", "BOWL", 1]]);
  
  assert.deepEqual(compareRecipeSignatures(existing, result.signature), [STALE_ENHANCED_TABLE]);
});

test("Mini Parser preserves an explicit SlimefunItemStack output quantity", async () => {
  const result = await characterize({ mode: "java", name: "銅線", itemId: "COPPER_WIRE" });

  assert.equal(result.frontmatter.publish_target, "SF5-原版/SF-科技組件/銅線.md");
  assert.equal(result.signature.level, 15);
  assert.equal(result.signature.output, 8);
  assert.deepEqual(result.outputDefaults, ["8"]);
  assert.ok(!result.warnings.some((warning) => warning.includes("預設 1")), result.warnings.join(" | "));
  assert.equal(result.signature.machine, "ENHANCED_CRAFTING_TABLE");
  assert.deepEqual(result.signature.materials, [["item", "COPPER_INGOT", 3]]);
});

test("Mini Parser characterizes HAIMAN_AMETHYST_DUST from YAML source against the checked-in BIO", async () => {
  const target = "SF-海曼科技院/科技材料/紫水晶粉.md";
  const existing = checkedIn(target, "HAIMAN_AMETHYST_DUST");
  const result = await characterize({
    mode: "yaml", name: "紫水晶粉", itemId: "HAIMAN_AMETHYST_DUST",
    folder: path.posix.dirname(target), hiddenPaths: [target],
  });

  assert.equal(result.frontmatter.publish_target, target);
  assert.equal(result.frontmatter.preview_evidence, "參考資料/items.yml");
  assert.ok(!result.warnings.some((warning) => warning.includes("找不到 recipe")), result.warnings.join(" | "));
  assert.equal(result.signature.level, 16);
  assert.equal(result.signature.output, 1);
  assert.deepEqual(result.outputDefaults, ["1"]);
  assert.equal(result.signature.machine, "SMELTERY");
  assert.deepEqual(result.signature.materials, [["item", "AMETHYST_SHARD", 1]]);
  assert.deepEqual(compareRecipeSignatures(existing, result.signature), []);
});
