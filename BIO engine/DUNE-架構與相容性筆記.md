# Dune 治理與原始註解紀錄

本文件保留從 OB-SF 自行維護的 JavaScript 移出的原始註解與說明字串。每筆位置對應該批清理前的檔案。授權聲明、編譯指令與執行語意由解析器辨識並保留。

共用範圍由 dune-comments.py 的 in_scope 管理。參考資料及其所有子目錄、依賴套件、第三方插件與生成輸出均排除。Java 與 PowerShell 的專案原始碼暫未接入原生解析器，後續另行評估。

## 治理基線與維護

2026-11-29 的有效 JS 基線為 468 處、51 個檔案，當時 Git 差異命中 30 處、8 個檔案。清理依序分為 Git 差異、Slimefun、Minecraft、V4 與 CLI 五批，各移出 30、6、378、18、36 處。每批均通過 Babel AST 語意比對及 357 項完整回歸。

共用檢查入口為 `BIO engine/scripts/dune-comments.py`。`--inventory` 列出存量，預設檢查 Git 新增行與未追蹤原始碼，`--staged` 檢查暫存內容。JS／TS 缺少解析器時，日常檢查與 Agent 鉤子會阻擋並要求恢復解析器。授權聲明、必要編譯指令與執行語意內容持續保留。

`參考資料/` 及所有子目錄對所有語言排除。`node_modules`、第三方 Obsidian 插件及生成輸出使用同一份範圍判定。參考資料 3,390 份檔案於驗收前後的數量與 SHA-256 全部一致。

目前另行記錄的專案原始碼為 `BIO engine/scripts/java/SlimefunAst.java`、`BIO engine/scripts/Add-MinecraftItemImages.ps1` 與 `BIO engine/scripts/lib/bio-preview-zip.ps1`。後續分別評估 Java 原生語法器及 PowerShell 原生 AST。這三份檔案尚未列入註解清零的驗收數字。

Codex 與 Claude Code 的 `Stop`、`SubagentStop` 設定分別位於 `.codex/hooks.json`、`.claude/settings.json`，共同呼叫同一檢查器。Git `pre-commit` 安裝在原有 Git hooks 目錄，使用同一檢查器的 `--staged` 模式。安裝入口為 `BIO engine/scripts/dune-hooks.py --install`，會先核對存量與差異均無違規，再合併 Agent 設定。

已對安裝後的四個 Agent 設定命令進行阻擋與放行驗證，也用隔離 Git 儲存庫測試實際 pre-commit 拒絕違規提交、接受乾淨提交，以及放行排除的參考資料。使用者已確認完成 Codex `/hooks` 信任。Claude Code 的原生會話事件仍需在其執行環境載入設定後確認，本機驗收涵蓋實際設定命令與回應協定。

Windows 相容性修正採用 Claude Code 正式支援的 exec form。`command` 為 `python`，`args` 傳入 UTF-8 選項、`${CLAUDE_PROJECT_DIR}` 下的共用檢查器路徑及 Claude 專屬協定參數，並設定 `onFailure` 為 `block`。Codex 使用官方命令字串格式，以原生 PowerShell 實測。安裝器會將既有 Dune shell-form 設定遷移到此格式，保留其他設定。

Windows 驗證共 15 項通過，包含直接執行四個已安裝設定的命令、Git 提交攔截與放行，以及移除可用 shell 後執行 Claude 的真實檢查程序。日誌位於 `開發資料/logs/dune-windows-hooks-20261129-214624-628/`。Claude 原生會話的警告消除狀態需由該執行環境再次觸發確認。

批次備份、AST 摘要、測試輸出及完整性結果位於 `開發資料/logs/dune-governance-20261129-212247-548/`。備份取自每批執行前的工作樹，保留使用者當時已有的修改。

## 批次 diff

### BIO engine/BIO 相關模組/Slimefun解析器模塊/sf5_machine_recipes.js

原行號 4

````text
// Rules for the pinned SF5 v5.3.3 consumers. The alternating-list bounds
````

原行號 5

````text
// exclude Minecraft-version branches and display-only, configurable ore yields.
````

原行號 11

````text
// Unconditional portions of registerDefaultRecipes in the pinned source.
````

原行號 12

````text
// Runtime tags, version branches, and multi-output recipes remain pending.
````

原行號 23

````text
// These source ranges are guarded by isAtLeast(MINECRAFT_1_17) in v5.3.3.
````

原行號 51

````text
// Compatibility for snapshots captured before receiverOrigin was emitted.
````

原行號 95

````text
// A partial list cannot be paired safely. Each output follows its input on the next source line.
````

### BIO engine/BIO 相關模組/Slimefun解析器模塊/sf5_recipe_helpers.js

原行號 17

````text
// A helper can call another helper. Class-local, private methods are the only
````

原行號 18

````text
// dispatch targets whose implementation is fixed by this syntax-only AST.
````

### BIO engine/BIO 相關模組/Slimefun解析器模塊/sf5_recipe_lists.js

原行號 13

````text
/**
 * Expands a `for (Material x : Tag.Y.getValues())` or `SlimefunTag.Y.getValues()` loop
 * when version-proven tag members are available from `resolveTag`.
 */
````

原行號 97

````text
// A runtime Tag may append any number of pairs. Its body must
````

原行號 98

````text
// append full pairs and must never mutate the proven entries.
````

### BIO engine/BIO 相關模組/Slimefun解析器模塊/slimefun_parser.js

原行號 230

````text
// Used as a Slimefun stack skin only. Its metadata cannot be
````

原行號 231

````text
// represented as an ordinary vanilla firework-star ingredient.
````

原行號 351

````text
// SF5 uses XMaterial to obtain a Bukkit Material for Slimefun stack skins.
````

原行號 352

````text
// Only its return type is known here, not the version-specific vanilla identity.
````

原行號 458

````text
// Settings attached to the item are separate from its construction
````

原行號 459

````text
// recipe. Accept only the audited primitive setting constructors.
````

原行號 668

````text
// The pinned Rainbow getter returns its stored ticker. The pinned
````

原行號 669

````text
// furnace getter constructs a callback whose work is inside tick().
````

原行號 689

````text
// Pinned AContainer delegates construction to SlimefunItem, installs
````

原行號 690

````text
// the menu and ticker, then registers processing recipes separately.
````

原行號 861

````text
// Item setup may repeat the core machine rule for the guide. Reconcile
````

原行號 862

````text
// only complete matches using independently parsed executable recipes.
````

原行號 882

````text
/* Incomplete or conflicting registrations remain in diagnostics. */
````

### BIO engine/scripts/lib/bio-dependency-check.cjs

原行號 36

````text
// Resolve an individual strategy in isolation so edges from different stages never form a synthetic cycle.
````

### BIO engine/scripts/lib/sf5-items-locale.cjs

原行號 1

````text
// Read the SF5 items.yml format used by the translation export: top-level IDs
````

原行號 2

````text
// with a JSON-compatible, double-quoted name scalar. Other fields are ignored.
````

### BIO engine/scripts/lib/tag-recipe-convergence.cjs

原行號 23

````text
/* Incomplete snapshots leave the concrete recipes in place. */
````

### BIO engine/scripts/slimefun-parser.cjs

原行號 22

````text
// Read the pinned tree, including when the local translation worktree has edits.
````

## 批次 slimefun

### BIO engine/BIO 相關模組/Slimefun解析器模塊/slimefun_parser.js

原行號 17

````text
// Verified in the pinned consumer implementations. Keep layout unknown in the
````

原行號 18

````text
// shared schema until the complete recipe, including special handling, is validated.
````

原行號 391

````text
// Only rule out provably incompatible types. Unknown library inheritance or
````

原行號 392

````text
// implemented interfaces must never break a tie in favor of another overload.
````

原行號 644

````text
// Verified in the pinned API: addItemHandler installs callbacks. The callback
````

原行號 645

````text
// factory must itself be deferred before the hook can be treated this way.
````

## 批次 mc

### BIO engine/BIO 相關模組/MC解析器模塊/bio/bio_generator.js

原行號 1

````text
// ============================================================
````

原行號 2

````text
// Minecraft Vanilla BIO Generator V1 preview model + renderer
````

原行號 3

````text
// Pure module: no filesystem access and no Obsidian API dependency.
````

原行號 4

````text
// ============================================================
````

原行號 309

````text
// A mapping is a generation plan, not proof that its BIO already exists.
````

原行號 310

````text
// Resolve formal Tag links by explicit identity, including renamed files.
````

原行號 436

````text
// Display supplemental normalized metadata without changing dependency fields.
````

原行號 437

````text
// Unknown metadata stays visible under its original key instead of being discarded.
````

### BIO engine/BIO 相關模組/MC解析器模塊/bio/bio_group_mapping.js

原行號 1

````text
// ============================================================
````

原行號 2

````text
// Derived ingredient-group BIO mapping
````

原行號 3

````text
// Keeps OB-SF synthetic groups separate from Minecraft item tags.
````

原行號 4

````text
// ============================================================
````

原行號 41

````text
// A preview may only contain one recoloring route, whose input excludes its
````

原行號 42

````text
// output color. Global group membership must not be defined by that subset.
````

### BIO engine/BIO 相關模組/MC解析器模塊/bio/bio_inventory.js

原行號 1

````text
// Pure inventory index shared by Node and Obsidian adapters. No BIO body reads.
````

原行號 44

````text
// Legacy Tag BIOs such as PLANKS need an explicit tag identity.
````

### BIO engine/BIO 相關模組/MC解析器模塊/bio/bio_output.js

原行號 1

````text
// Route output belongs in the recipe body. Remove only the legacy root YAML
````

原行號 2

````text
// field; never infer or migrate its value into any recipe.
````

### BIO engine/BIO 相關模組/MC解析器模塊/bio/bio_preview.js

原行號 1

````text
// Rebind a review view to its own preview batch. Formal candidates must never
````

原行號 2

````text
// pass through this helper. No filesystem access or source BIO writes.
````

### BIO engine/BIO 相關模組/MC解析器模塊/bio/bio_scanner.js

原行號 1

````text
// ============================================================
````

原行號 2

````text
// Minecraft BIO Frontmatter Scanner
````

原行號 3

````text
// Reads only a bounded file prefix; never loads BIO body content.
````

原行號 4

````text
// ============================================================
````

原行號 138

````text
// Keep raw YAML when it is not JSON-compatible.
````

原行號 317

````text
// Collections are navigable BIOs but never ordinary Minecraft item IDs.
````

原行號 318

````text
// A Tag with legacy id PLANKS must not claim minecraft:planks.
````

### BIO engine/BIO 相關模組/MC解析器模塊/bio/bio_tags.js

原行號 28

````text
// Only the four exact management tags may be removed. Preserve aliases,
````

原行號 29

````text
// custom tags, code examples, HTML metadata and every other original line.
````

### BIO engine/BIO 相關模組/MC解析器模塊/bio/bio_update.js

原行號 1

````text
// Additive update proposals only. No filesystem writes or Obsidian dependencies.
````

原行號 35

````text
// Prove that an old concrete route is a legal instantiation of the incoming
````

原行號 36

````text
// Tag/alternative route. A display name such as 任意木材 is never evidence by
````

原行號 37

````text
// itself; callers must supply a verified member list for linked collections.
````

原行號 46

````text
// requires owner-scoped proof, not a global set
````

原行號 73

````text
// Split generated machine routes without copying its frontmatter or unrelated sections.
````

原行號 132

````text
// The metadata stores the exact original range. Publication guards must verify
````

原行號 133

````text
// source === original.slice(start,end), not merely trust a fenced code block.
````

原行號 297

````text
// Only stand-alone top-level link rows identify another source BIO.
````

原行號 298

````text
// Ingredient/NOTE rows, embeds, prose and indented links are not routes.
````

### BIO engine/BIO 相關模組/MC解析器模塊/bio/machine_recipe_mapping.js

原行號 1

````text
// Pure, editable Machine -> recipe section mapping. Never reads or writes files.
````

原行號 62

````text
// Dictionary and recipe classification are separate tables. This dictionary is
````

原行號 63

````text
// read by Mini Parser and must not decide which Markdown section owns a recipe.
````

原行號 210

````text
// Preserve blanks before a pre-existing heading; only replace its
````

原行號 211

````text
// own section/provider run. Never cross prose, notes or metadata.
````

原行號 215

````text
// Consecutive routes share a tight list; heading spacing stays intact.
````

原行號 225

````text
// Only tighten excessive blank lines between recognized machine
````

原行號 226

````text
// recipe rows. Manual prose and unrelated headings are untouched.
````

### BIO engine/BIO 相關模組/MC解析器模塊/bio/tag_bio_mapping.js

原行號 1

````text
// ============================================================
````

原行號 2

````text
// Minecraft Item Tag → Tag BIO Mapping Draft
````

原行號 3

````text
// Tag identities are deliberately separate from Minecraft item IDs.
````

原行號 4

````text
// ============================================================
````

### BIO engine/BIO 相關模組/MC解析器模塊/dependencies/base_dependency_planner.js

原行號 1

````text
// ============================================================
````

原行號 2

````text
// Minecraft Route-aware Base Dependency Planner
````

原行號 3

````text
// Pure Node.js. Does not alter the Normalized Recipe V1 schema.
````

原行號 4

````text
//
````

原行號 5

````text
// Route safety is solved as a monotone fixed point instead of caching every
````

原行號 6

````text
// active DFS path. This keeps densely connected alternative families (for
````

原行號 7

````text
// example the 16 recolorable wool variants) bounded.
````

原行號 8

````text
// ============================================================
````

原行號 40

````text
// --------------------------------------------------------
````

原行號 41

````text
// Least fixed point: rank 0 is a terminal/base. Every later
````

原行號 42

````text
// rank has at least one recipe whose dependencies already have ranks.
````

原行號 43

````text
// --------------------------------------------------------
````

原行號 102

````text
// --------------------------------------------------------
````

原行號 103

````text
// Bounded representative cycles for unsafe SCCs.
````

原行號 104

````text
// --------------------------------------------------------
````

原行號 353

````text
// --------------------------------------------------------
````

原行號 354

````text
// Deterministic preview. Rank always decreases, so preview
````

原行號 355

````text
// cannot re-enter a recoloring/conversion SCC.
````

原行號 356

````text
// --------------------------------------------------------
````

### BIO engine/BIO 相關模組/MC解析器模塊/dependencies/base_material_review.js

原行號 1

````text
// ============================================================
````

原行號 2

````text
// Minecraft Base Material Review Markdown
````

原行號 3

````text
// Pure Node.js. Only the managed review section is parsed/updated.
````

原行號 4

````text
// ============================================================
````

### BIO engine/BIO 相關模組/MC解析器模塊/dependencies/dependency_resolver.js

原行號 1

````text
// ============================================================
````

原行號 2

````text
// Minecraft Branch-preserving Recursive Dependency Resolver
````

原行號 3

````text
// Pure Node.js: no filesystem, Obsidian, or BIO dependencies.
````

原行號 4

````text
// ============================================================
````

原行號 444

````text
// Public name used by pipeline callers. This resolver never chooses a
````

原行號 445

````text
// recipe, tag candidate, or alternative automatically.
````

### BIO engine/BIO 相關模組/MC解析器模塊/dependencies/generation_planner.js

原行號 1

````text
// ============================================================
````

原行號 2

````text
// Minecraft Dependency Generation Planner
````

原行號 3

````text
// All branches are included as a union of reachable BIO nodes.
````

原行號 4

````text
// Quantities and mutually-exclusive branches are never summed.
````

原行號 5

````text
// ============================================================
````

### BIO engine/BIO 相關模組/MC解析器模塊/dependencies/recipe_review.js

原行號 1

````text
// ============================================================
````

原行號 2

````text
// Route-aware Recipe / Tag / Alternative Ambiguity Review
````

原行號 3

````text
// Pure Node.js. Does not alter Normalized Recipe Schema V1.
````

原行號 4

````text
// ============================================================
````

原行號 676

````text
// Capture only dependencies reached through the selected recipe and
````

原行號 677

````text
// ingredient choices. Record shared edges before the generated cache.
````

### BIO engine/BIO 相關模組/MC解析器模塊/dependencies/review_queue.js

原行號 1

````text
// ============================================================
````

原行號 2

````text
// Minecraft BIO Generation Review Queue
````

原行號 3

````text
// Pure state helpers. Does not write BIO or alter recipe data.
````

原行號 4

````text
// ============================================================
````

### BIO engine/BIO 相關模組/MC解析器模塊/dependencies/review_registry.js

原行號 1

````text
// ============================================================
````

原行號 2

````text
// Minecraft Review Decision Registry
````

原行號 3

````text
// Stores complete per-target Review snapshots behind one root Markdown file.
````

原行號 4

````text
// ============================================================
````

### BIO engine/BIO 相關模組/MC解析器模塊/index.js

原行號 1

````text
// ============================================================
````

原行號 2

````text
// OB-SF Minecraft Recipe Parser Registry
````

原行號 3

````text
// ============================================================
````

原行號 67

````text
// ============================================================
````

原行號 68

````text
// Parser Registry
````

原行號 69

````text
// ============================================================
````

原行號 108

````text
// ============================================================
````

原行號 109

````text
// Main Interface
````

原行號 110

````text
// ============================================================
````

原行號 139

````text
// --------------------------------------------------------
````

原行號 140

````text
// 尚未支援
````

原行號 141

````text
// --------------------------------------------------------
````

原行號 170

````text
// --------------------------------------------------------
````

原行號 171

````text
// Parse
````

原行號 172

````text
// --------------------------------------------------------
````

原行號 199

````text
// ============================================================
````

原行號 200

````text
// Registry Utilities
````

原行號 201

````text
// ============================================================
````

原行號 227

````text
// ============================================================
````

原行號 228

````text
// Export
````

原行號 229

````text
// ============================================================
````

### BIO engine/BIO 相關模組/MC解析器模塊/normalized/item_registry.js

原行號 1

````text
// ============================================================
````

原行號 2

````text
// Minecraft Normalized Item Registry (in memory)
````

原行號 3

````text
// ============================================================
````

原行號 110

````text
// 僅供 debug / generated artifact 使用。
````

原行號 111

````text
// 正式 pipeline 不需要先 stringify 再讀回。
````

### BIO engine/BIO 相關模組/MC解析器模塊/pipeline.js

原行號 1

````text
// ============================================================
````

原行號 2

````text
// Minecraft Vanilla in-memory Pipeline
````

原行號 3

````text
// ============================================================
````

### BIO engine/BIO 相關模組/MC解析器模塊/recipes/crafting_shaped.js

原行號 1

````text
// ============================================================
````

原行號 2

````text
// minecraft:crafting_shaped
````

原行號 3

````text
// ============================================================
````

原行號 31

````text
// ====================================================
````

原行號 32

````text
// Result
````

原行號 33

````text
// ====================================================
````

原行號 54

````text
// ====================================================
````

原行號 55

````text
// Pattern
````

原行號 56

````text
// ====================================================
````

原行號 75

````text
// ====================================================
````

原行號 76

````text
// Key
````

原行號 77

````text
// ====================================================
````

原行號 95

````text
// ====================================================
````

原行號 96

````text
// 統計 Pattern 中各符號出現次數
````

原行號 97

````text
//
````

原行號 98

````text
// 例如：
````

原行號 99

````text
//
````

原行號 100

````text
// "# #"
````

原行號 101

````text
// "###"
````

原行號 102

````text
//
````

原行號 103

````text
// → # = 5
````

原行號 104

````text
// ====================================================
````

原行號 123

````text
// 空格不代表材料
````

原行號 138

````text
// ====================================================
````

原行號 139

````text
// Symbol → Ingredient
````

原行號 140

````text
// ====================================================
````

原行號 154

````text
// ------------------------------------------------
````

原行號 155

````text
// Pattern 有使用符號，但 Key 沒定義
````

原行號 156

````text
// ------------------------------------------------
````

原行號 177

````text
// ------------------------------------------------
````

原行號 178

````text
// 正規化 Ingredient
````

原行號 179

````text
// ------------------------------------------------
````

原行號 189

````text
// 保留 symbol 方便 Debug
````

原行號 193

````text
// ------------------------------------------------
````

原行號 194

````text
// Ingredient Warning
````

原行號 195

````text
// ------------------------------------------------
````

原行號 211

````text
// ====================================================
````

原行號 212

````text
// 檢查 Key 中是否有完全沒被 Pattern 使用的符號
````

原行號 213

````text
// ====================================================
````

原行號 231

````text
// ====================================================
````

原行號 232

````text
// Recipe Type Info
````

原行號 233

````text
// ====================================================
````

原行號 254

````text
// ====================================================
````

原行號 255

````text
// Normalized Recipe Object
````

原行號 256

````text
// ====================================================
````

### BIO engine/BIO 相關模組/MC解析器模塊/recipes/crafting_shapeless.js

原行號 1

````text
// ============================================================
````

原行號 2

````text
// minecraft:crafting_shapeless
````

原行號 3

````text
// ============================================================
````

原行號 31

````text
// ====================================================
````

原行號 32

````text
// Result
````

原行號 33

````text
// ====================================================
````

原行號 54

````text
// ====================================================
````

原行號 55

````text
// Ingredients
````

原行號 56

````text
// ====================================================
````

原行號 90

````text
// ====================================================
````

原行號 91

````text
// Normalized Ingredients
````

原行號 92

````text
// ====================================================
````

原行號 130

````text
// ====================================================
````

原行號 131

````text
// 合併完全相同的普通 Item / Tag
````

原行號 132

````text
//
````

原行號 133

````text
// 例如：
````

原行號 134

````text
//
````

原行號 135

````text
// [
````

原行號 136

````text
//   "minecraft:string",
````

原行號 137

````text
//   "minecraft:string"
````

原行號 138

````text
// ]
````

原行號 139

````text
//
````

原行號 140

````text
// →
````

原行號 141

````text
//
````

原行號 142

````text
// minecraft:string ×2
````

原行號 143

````text
//
````

原行號 144

````text
// alternatives 暫時不合併，避免誤判。
````

原行號 145

````text
// ====================================================
````

原行號 190

````text
// alternatives / unknown
````

原行號 203

````text
// ====================================================
````

原行號 204

````text
// Recipe Type Info
````

原行號 205

````text
// ====================================================
````

原行號 226

````text
// ====================================================
````

原行號 227

````text
// Normalized Recipe Object
````

原行號 228

````text
// ====================================================
````

### BIO engine/BIO 相關模組/MC解析器模塊/recipes/crafting_transmute.js

原行號 1

````text
// ============================================================
````

原行號 2

````text
// minecraft:crafting_transmute
````

原行號 3

````text
// A normal dependency recipe whose input components are copied to result.
````

原行號 4

````text
// ============================================================
````

### BIO engine/BIO 相關模組/MC解析器模塊/recipes/smelting.js

原行號 1

````text
// ============================================================
````

原行號 2

````text
// minecraft:smelting
````

原行號 3

````text
// ============================================================
````

原行號 38

````text
// ====================================================
````

原行號 39

````text
// Result
````

原行號 40

````text
// ====================================================
````

原行號 61

````text
// ====================================================
````

原行號 62

````text
// Ingredient
````

原行號 63

````text
// ====================================================
````

原行號 96

````text
// ====================================================
````

原行號 97

````text
// Recipe Info
````

原行號 98

````text
// ====================================================
````

原行號 106

````text
// ====================================================
````

原行號 107

````text
// Output
````

原行號 108

````text
// ====================================================
````

### BIO engine/BIO 相關模組/MC解析器模塊/recipes/smithing_transform.js

原行號 1

````text
// ============================================================
````

原行號 2

````text
// minecraft:smithing_transform
````

原行號 3

````text
// ============================================================
````

### BIO engine/BIO 相關模組/MC解析器模塊/recipes/stonecutting.js

原行號 1

````text
// ============================================================
````

原行號 2

````text
// minecraft:stonecutting
````

原行號 3

````text
// ============================================================
````

原行號 31

````text
// ====================================================
````

原行號 32

````text
// Result
````

原行號 33

````text
// ====================================================
````

原行號 54

````text
// ====================================================
````

原行號 55

````text
// Ingredient
````

原行號 56

````text
// ====================================================
````

原行號 88

````text
// ====================================================
````

原行號 89

````text
// Recipe Type Info
````

原行號 90

````text
// ====================================================
````

原行號 111

````text
// ====================================================
````

原行號 112

````text
// Normalized Recipe Object
````

原行號 113

````text
// ====================================================
````

### BIO engine/BIO 相關模組/MC解析器模塊/shared.js

原行號 1

````text
// ============================================================
````

原行號 2

````text
// OB-SF Minecraft Parser
````

原行號 3

````text
// Shared Utilities
````

原行號 4

````text
// ============================================================
````

原行號 7

````text
// ------------------------------------------------------------
````

原行號 8

````text
// Recipe Type → OB-SF 基本資訊
````

原行號 9

````text
// ------------------------------------------------------------
````

原行號 59

````text
// ============================================================
````

原行號 60

````text
// Ingredient Normalizer
````

原行號 61

````text
// ============================================================
````

原行號 73

````text
// --------------------------------------------------------
````

原行號 74

````text
// String
````

原行號 75

````text
//
````

原行號 76

````text
// minecraft:iron_ingot
````

原行號 77

````text
// #minecraft:planks
````

原行號 78

````text
// --------------------------------------------------------
````

原行號 96

````text
// --------------------------------------------------------
````

原行號 97

````text
// Array = alternatives
````

原行號 98

````text
// --------------------------------------------------------
````

原行號 113

````text
// --------------------------------------------------------
````

原行號 114

````text
// Object
````

原行號 115

````text
// --------------------------------------------------------
````

原行號 135

````text
// 某些格式可能直接使用 id
````

原行號 152

````text
// ============================================================
````

原行號 153

````text
// Result Normalizer
````

原行號 154

````text
// ============================================================
````

原行號 166

````text
// --------------------------------------------------------
````

原行號 167

````text
// 舊式：
````

原行號 168

````text
//
````

原行號 169

````text
// "minecraft:iron_ingot"
````

原行號 170

````text
// --------------------------------------------------------
````

原行號 180

````text
// --------------------------------------------------------
````

原行號 181

````text
// 新式：
````

原行號 182

````text
//
````

原行號 183

````text
// {
````

原行號 184

````text
//     "id": "minecraft:xxx",
````

原行號 185

````text
//     "count": 4
````

原行號 186

````text
// }
````

原行號 187

````text
// --------------------------------------------------------
````

原行號 217

````text
// ============================================================
````

原行號 218

````text
// Ingredient → Debug / Manifest Text
````

原行號 219

````text
// ============================================================
````

原行號 281

````text
// ============================================================
````

原行號 282

````text
// Ingredient Warning Helper
````

原行號 283

````text
// ============================================================
````

原行號 308

````text
// ============================================================
````

原行號 309

````text
// Legal Branch Semantics
````

原行號 310

````text
// ============================================================
````

原行號 348

````text
// ============================================================
````

原行號 349

````text
// Recipe Info
````

原行號 350

````text
// ============================================================
````

原行號 361

````text
// ============================================================
````

原行號 362

````text
// Export
````

原行號 363

````text
// ============================================================
````

### BIO engine/BIO 相關模組/MC解析器模塊/tags/tag_parser.js

原行號 1

````text
// ============================================================
````

原行號 2

````text
// Minecraft Tag Parser
````

原行號 3

````text
// ============================================================
````

原行號 8

````text
// --------------------------------------------------------
````

原行號 9

````text
// String
````

原行號 10

````text
//
````

原行號 11

````text
// minecraft:bamboo_block
````

原行號 12

````text
// #minecraft:some_tag
````

原行號 13

````text
// --------------------------------------------------------
````

原行號 35

````text
// --------------------------------------------------------
````

原行號 36

````text
// Object
````

原行號 37

````text
//
````

原行號 38

````text
// {
````

原行號 39

````text
//     id: "minecraft:xxx",
````

原行號 40

````text
//     required: false
````

原行號 41

````text
// }
````

原行號 42

````text
// --------------------------------------------------------
````

原行號 91

````text
// ============================================================
````

原行號 92

````text
// Parse Tag JSON
````

原行號 93

````text
// ============================================================
````

### BIO engine/BIO 相關模組/MC解析器模塊/tags/tag_registry.js

原行號 1

````text
// ============================================================
````

原行號 2

````text
// Minecraft Tag Registry
````

原行號 3

````text
// ============================================================
````

原行號 160

````text
// ============================================================
````

原行號 161

````text
// Path
````

原行號 162

````text
// ============================================================
````

原行號 172

````text
// ============================================================
````

原行號 173

````text
// File Path → Tag ID
````

原行號 174

````text
//
````

原行號 175

````text
// 參考資料/Minecraft/tags/item/foo/bar.json
````

原行號 176

````text
//
````

原行號 177

````text
// ↓
````

原行號 178

````text
//
````

原行號 179

````text
// minecraft:foo/bar
````

原行號 180

````text
// ============================================================
````

原行號 227

````text
// ============================================================
````

原行號 228

````text
// 建立 Registry
````

原行號 229

````text
// ============================================================
````

原行號 420

````text
// ============================================================
````

原行號 421

````text
// Resolve Tag
````

原行號 422

````text
//
````

原行號 423

````text
// 支援：
````

原行號 424

````text
//
````

原行號 425

````text
// #tag
````

原行號 426

````text
//   ↓
````

原行號 427

````text
// item
````

原行號 428

````text
// nested #tag
````

原行號 429

````text
// nested #tag
````

原行號 430

````text
//   ↓
````

原行號 431

````text
// 最終 item IDs
````

原行號 432

````text
// ============================================================
````

原行號 478

````text
// --------------------------------------------------------
````

原行號 479

````text
// Cycle Detection
````

原行號 480

````text
// --------------------------------------------------------
````

原行號 514

````text
// ----------------------------------------------------
````

原行號 515

````text
// Direct Entry
````

原行號 516

````text
// ----------------------------------------------------
````

原行號 530

````text
// ----------------------------------------------------
````

原行號 531

````text
// Nested Tag
````

原行號 532

````text
// ----------------------------------------------------
````

原行號 549

````text
// required:false
````

原行號 550

````text
// 找不到時允許忽略
````

原行號 587

````text
// --------------------------------------------------------
````

原行號 588

````text
// 去重
````

原行號 589

````text
// --------------------------------------------------------
````

原行號 608

````text
// ============================================================
````

原行號 609

````text
// Resolve Ingredient
````

原行號 610

````text
// ============================================================
````

原行號 630

````text
// --------------------------------------------------------
````

原行號 631

````text
// Tag Ingredient
````

原行號 632

````text
// --------------------------------------------------------
````

原行號 665

````text
// --------------------------------------------------------
````

原行號 666

````text
// Alternatives
````

原行號 667

````text
//
````

原行號 668

````text
// alternatives 裡面也有可能有需要處理的元素
````

原行號 669

````text
// --------------------------------------------------------
````

原行號 726

````text
// ============================================================
````

原行號 727

````text
// Resolve 整條 Recipe Ingredients
````

原行號 728

````text
// ============================================================
````

## 批次 v4

### BIO engine/BIO 相關模組/搜尋介面模塊/bio_reader_v4.js

原行號 1

````text
// Shared by the Obsidian V4 view and Node characterization tests.
````

原行號 2

````text
// All inputs are BIO text/metadata. No vault, filesystem, or DOM access.
````

原行號 59

````text
// Yield belongs to the selected route. Legacy document-level output is ignored.
````

原行號 143

````text
// Ordinary explanatory code blocks are not route metadata.
````

原行號 479

````text
// Missing BIOs remain ordinary unresolved material choices; do
````

原行號 480

````text
// not manufacture an identity from their translated labels.
````

原行號 505

````text
// Legacy BIOs have no provider metadata.
````

原行號 525

````text
// Reusing a virtual collection after a new concrete item is not itself a
````

原行號 526

````text
// recipe cycle. Tag-only loops still make no progress and remain blocked.
````

### BIO engine/BIO 相關模組/搜尋介面模塊/bio_recovery_v4.js

原行號 1

````text
// Generates commands only. The user executes them in foreground PowerShell.
````

### BIO engine/BIO 相關模組/搜尋介面模塊/bio_reload_v4.js

原行號 1

````text
// Explicit refresh reads the vault files, independently of the Dataview index.
````

### BIO engine/BIO 相關模組/搜尋介面模塊/bio_report_v4.js

原行號 1

````text
// Pure report construction and analysis limits, shared by DataviewJS and Templater.
````

原行號 358

````text
// Prevent spreadsheet formula execution from BIO names or notes.
````

原行號 389

````text
// Keep dependency post-order even when technology categories interleave.
````

### BIO engine/BIO 相關模組/搜尋介面模塊/bio_workspace.js

原行號 1

````text
// Shared paths for Obsidian templates. Loaded from vault text, no module cache.
````

### BIO engine/BIO 相關模組/搜尋介面模塊/export_report_v4.js

原行號 63

````text
// A fresh bundle cannot overwrite a previous export.
````

原行號 75

````text
// wx preserves any existing file when repeated exports happen to share a timestamp.
````

### BIO engine/BIO 相關模組/搜尋介面模塊/foreground_command.js

原行號 2

````text
// Start-Process joins arguments on Windows: quote using the native argv rules.
````

## 批次 cli

### BIO engine/scripts/lib/bio-apply.cjs

原行號 54

````text
// Canonicalize only mapped Machine headers, excess recipe gaps, legacy
````

原行號 55

````text
// YAML output and managed tags. Custom tags, images and prose must survive.
````

原行號 96

````text
// Only remove this invocation's uniquely created temporary index directory.
````

### BIO engine/scripts/lib/bio-dependency-check.cjs

原行號 1

````text
// All groups are required; one productive alternative satisfies each group.
````

### BIO engine/scripts/lib/bio-preview-batch.cjs

原行號 1

````text
// Pure merge of already analysed READY targets. Does not load data or write BIOs.
````

原行號 39

````text
// A target's traversal order is a tie-breaker, not a dependency edge.
````

原行號 40

````text
// Only the selected walk's explicit dependencies constrain this batch.
````

### BIO engine/scripts/lib/bio-publication-archive.cjs

原行號 97

````text
// The ZIP helper is a local unsigned .ps1. Scope this setting to
````

原行號 98

````text
// this child only; never modify machine/user execution policy.
````

### BIO engine/scripts/lib/bio-publication.cjs

原行號 1

````text
// Publish an inspected, editable preview batch. Never copy the preview tree.
````

原行號 112

````text
// Frontmatter exposes minecraft_id/id; scanner entries expose
````

原行號 113

````text
// normalizedId/legacyId. Keep canonical identity ahead of legacy aliases.
````

原行號 201

````text
// An old hash cannot prove which recipe fields changed. Establish the
````

原行號 202

````text
// relaxed baseline only while the old strict baseline still matches.
````

原行號 221

````text
// Upgrade only the level editing policy. A finite level substitution must match
````

原行號 222

````text
// a previously signed payload; a new hash of arbitrary current content is never
````

原行號 223

````text
// accepted as proof. Preferred edits are permitted only if already signed so.
````

原行號 257

````text
// Unchanged arbitrary levels remain provable without inventing candidates.
````

原行號 283

````text
// Only rewrite actual wikilink targets and the names in choices metadata.
````

原行號 284

````text
// Pictures, URLs, prose, aliases and code blocks are retained verbatim.
````

原行號 367

````text
// Item/drop is a presentation classification, not a new identity. Permit
````

原行號 368

````text
// this explicit edit and equivalent recipe layout, preserving other data.
````

原行號 374

````text
// Level is an explicitly editable display/research field. Do not rewrite its
````

原行號 375

````text
// literal formatting or relax preservation of any other frontmatter value.
````

原行號 382

````text
// Publication preserves an existing created value, but permits a new one
````

原行號 383

````text
// when the official BIO never had it. Other added YAML stays protected.
````

原行號 429

````text
// Empty legacy categories and repeated recipe/provider headings
````

原行號 430

````text
// are layout. Recipe classification/order is independently locked
````

原行號 431

````text
// by baselineSemantic; prose and nonempty manual headings remain.
````

原行號 452

````text
// Dropping a terminal review tag can leave a blank line after compaction.
````

原行號 1069

````text
// Revalidate the whole snapshot after the checkpoint and before the first write.
````

原行號 1089

````text
// exclusive creation, never clobber a new arrival
````

### BIO engine/scripts/lib/normalized-bio-generator.cjs

原行號 230

````text
// Append a new source block, preserving every original route and Preferred.
````

### BIO engine/scripts/minecraft-bio-generator.cjs

原行號 197

````text
/* Preserve exact inline alternatives when formal membership cannot be proved. */
````

原行號 740

````text
// Update candidates must use formal names, never timestamped preview links.
````

### BIO engine/scripts/ob-cli.cjs

原行號 216

````text
// A rescan of the same source must not erase the current unsaved choices.
````

## 批次 tests-pipeline

### tests/minecraft-vanilla-pipeline/bio-generator.test.cjs

原行號 627

````text
// A configured filename or an ordinary same-name item is not a Tag identity.
````

原行號 634

````text
// Formal links use the stored path, even when filename is blank or the BIO was renamed.
````

### tests/minecraft-vanilla-pipeline/bio-publication.test.cjs

原行號 35

````text
// Central validation now verifies equipment as well as materials.
````

原行號 502

````text
// Changing equipment after a READY scan invalidates the publication snapshot.
````

### tests/minecraft-vanilla-pipeline/bio-reader-v4.test.cjs

原行號 263

````text
// No Tag BIO was supplied: the generator writes visible alternatives,
````

原行號 264

````text
// with the reviewed representative first, rather than obsf:choices metadata.
````

原行號 411

````text
// Minimal DOM/vault adapters exercise the actual DataviewJS entry point in Node.
````

原行號 460

````text
// JSON is a YAML subset; fixtures isolate refresh behavior from YAML parsing.
````

原行號 768

````text
// Trigger the actual leaf route dropdown's event handler.
````

### tests/minecraft-vanilla-pipeline/normalized-pipeline.test.cjs

原行號 608

````text
// 中期路線 recycle 形成 CAN → 回收材料 → CAN 循環；中期只是建議，回退通用預設 recipe-can。
````

原行號 627

````text
// 水桶 → 壓縮機（設備）→ 發射器 → 鵝卵石；鵝卵石的前期路線又需要壓縮機。
````

原行號 687

````text
// 階段路線 recipe-can 需要罐頭自身而形成循環；保留的通用預設（外部取得）可解決，因此回退。
````

原行號 847

````text
// 1. Missing/duplicate tag members must not merge
````

原行號 875

````text
// 3. Different qty, output, or seconds must not merge
````

原行號 893

````text
// 4. Conflicting stage/preferred selections inside the same group must not silently merge
````

原行號 913

````text
// 2, 5, 6, 7, 9. Different machines stay separate; full Preview -> Scan -> Publish -> Archive -> Repeat -> Tag update -> V4 choice
````

原行號 942

````text
// 7. V4 parses 擇一材料 and requires qty 16 of single selected leaf (no mixing)
````

原行號 954

````text
// 5. Scan -> Publish -> Archive
````

原行號 982

````text
// 9. Repeating Generator produces no extra/duplicate routes
````

原行號 989

````text
// 6. Tag member addition triggers change detection instead of silent overwrite
````

原行號 1003

````text
// 8. Legacy single-string sourceRecipeId remains backward-compatible
````

### tests/minecraft-vanilla-pipeline/recipe-review.test.cjs

原行號 221

````text
// shared was already generated through left, but right still owns its edge.
````

### tests/minecraft-vanilla-pipeline/slimefun-parser.test.cjs

原行號 234

````text
// Use a normal Bukkit material so the fixture isolates the copy-and-amount overload.
````

### tests/minecraft-vanilla-pipeline/vanilla-pipeline.test.cjs

原行號 112

````text
// All candidates remain branches; none is auto-selected.
````

## 批次 tests-templater

### tests/templater-characterization/slimefun-parsers.test.cjs

原行號 12

````text
// d23e607 淘汰了 Java／YAML Regex 模板；同一功能（單一 SF 物品從「參考資料」
````

原行號 13

````text
// 頂層 Java／YAML 原始碼解析出 BIO）現由 Mini Parser 提供。刻意的契約變更：
````

原行號 14

````text
// - 只建立 @自動化BIO Preview/mini 下的 Preview，不寫正式 BIO（publish_target 記錄目的地）
````

原行號 15

````text
// - 產量寫在每條路線的 [output:: N]
````

原行號 16

````text
// - 設備名稱來自 Recipe Mapping Draft 的 Machine Dictionary，材料只連結正式 BIO
````

原行號 17

````text
// 預期值取自 參考資料/SlimefunItemSetup.java、ResearchSetup.java、items.yml、researches.yml
````

原行號 18

````text
// 與 checked-in BIO，而不是 Mini Parser 目前的輸出。
````

原行號 43

````text
// b78b5dd（SF5 localization review）把 ENHANCED_CRAFTING_TABLE 改名為「進階工作台」，
````

原行號 44

````text
// checked-in BIO 仍連到已不存在的 [[強化工作台]]。原始碼的 RecipeType 是 ENHANCED_CRAFTING_TABLE。
````

原行號 78

````text
// 舊測試記錄的 BOWL 原始 ID 與 [[碗]] 差異，依 ID 正規化後是同一物品（MC-物品資料庫/碗.md id: BOWL）。
````

### tests/templater-characterization/templater-harness.cjs

原行號 70

````text
// Keep the raw value. Obsidian also tolerates several non-JSON YAML forms.
````

原行號 251

````text
// Mini Parser（取代 d23e607 淘汰的 Java／YAML Regex 模板）。
````

原行號 252

````text
// hiddenPaths：把 checked-in BIO 從 Vault 視圖隱藏，模擬「尚未發布」狀態；
````

原行號 253

````text
// 內容仍保留在 snapshot 作為獨立比對基準。任何未預期的 prompt／suggester
````

原行號 254

````text
// （例如材料候選不唯一）一律拋錯，不替使用者猜選項。
````

原行號 367

````text
// 把 Wikilink 解析成目標 BIO 的 frontmatter id；原始 ID 保持原樣。
````

原行號 368

````text
// 這讓「連到正式 BIO」與「保留原始 ID」兩種寫法以同一個物品身分比對。
````

原行號 402

````text
// Mini Parser 契約：產量改寫在每條路線的 [output:: N]；舊 BIO 只有 frontmatter output。
````
