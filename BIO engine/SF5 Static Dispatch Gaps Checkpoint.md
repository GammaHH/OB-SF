# SF5 Static Dispatch Gaps Checkpoint（F01／F02）

- 分支：`fix/sf5-static-dispatch-gaps`；BASE：`c3e2a9026dfe771686644ddb955cd5042fc61882`；第一版 HEAD：`f1546e22772d2503b6d6788b4dfd2e986a296276`
- 固定來源：Slimefun5/Slimefun5 `3d284a62778991708f69274e4830c464e4aa8589`（v5.3.3，`core/src/main/java`）
- 證據性質：DUET 研究屬候選證據；以固定 commit 的 Java 原始碼獨立核對。

## 原因分析

### F01 電動礦物粉碎機
`PostSetup.loadOreGrinderRecipes`（PostSetup.java:246-291）逐一取 `GrindStone.getRecipes()`、`OreCrusher.getRecipes()` 的 (輸入, 輸出) 成對項目，
只取 `input[0]` 與 `output[0]`，再 `registerMachineRecipe("ELECTRIC_ORE_GRINDER", 4, …)`。`getRecipes()` 由兩條路徑填入：

1. `MultiBlockMachine.load()` 將展示清單配對加入（既有 Parser 已處理）。
2. 以 `RecipeType.GRIND_STONE` / `ORE_CRUSHER` 註冊的物品：`SlimefunItem.load():876` → `RecipeType.register():144` → `MultiBlockMachine.addRecipe():100-105`。

Parser 原本只實作第 1 條。

### F02 電動冶煉爐
`PostSetup.addSmelteryRecipe`（PostSetup.java:323-342）：過濾 null 後，**僅當「單一材料且 `isDust`」**（334）才改派；其餘（含單一非粉末）進 `ELECTRIC_SMELTERY`（340）。
`isDust` = `SlimefunItem.getByItem(stack) != null && id.endsWith("_DUST")`（344-347）；`getByItem(ItemStack)` 對沒有 Slimefun 資料的原版堆疊回傳 null。

## 修正內容
- F01：`registered` 中 `GRIND_STONE`／`ORE_CRUSHER` 配方，在轉發點存在、來源設備身分相符、第一格為完整物品且其餘格為空、產量為正整數時，轉發為 `ELECTRIC_ORE_GRINDER`（`machine-inherited`）。
- F02：以語意分類取代 `inputs.length > 1`。多材料同原行為；單一 `minecraft:` 為非粉末；已證明註冊的 `slimefun:` 材料依 `_DUST` 後綴分類；其餘（含未註冊的 `*_DUST`、第一格為空）未確認，不轉發並保留診斷。
- 來源語意繼承（Targeted Remediation，兩條路徑共用 `inheritSourceRecipe`）：
  - 來源配方狀態必須為 `OK`／`OK_BRANCH`／`REVIEW`；`SPECIAL`／`UNSUPPORTED`／`ERROR` 一律不轉發，保留診斷。
  - `provenance.handlerHooks`、`subclassBehavior` 在 `registered` 中本身就是「已證明不影響配方」的證據：僅在證明結構完整（hook＋callback／construction、`RECIPE_NEUTRAL_CONSTRUCTION`、`SUBCLASS_FORWARDING`）時繼承；缺證明結構則 fail closed。欄位存在不構成拒絕理由。
  - `receiverSettings`／`setterOwner`（來源物品自己的能源、速度設定）不複製到目標路線，測試確認不會出現在輸出。
  - 來源 warnings 全數繼承；唯一排除的是「配方 layout 語意待人工確認；保留原始 slots」，因為粉碎機與冶煉爐都只取第一格／整體清單，該提示不適用於衍生路線。原始 warnings、狀態、處理器／子類別證明摘要記錄於 `machineEvidence.inheritedFromRegistration`。
  - 設備本身的比對順序警告與來源證據（轉發點、配對行、載入來源、條件行）保留。
- 去重：新增路徑開啟去重；去重掉的候選會把其 warnings 併入保留的路線（只在本 PR 新增的兩條路徑啟用），並在 `machineDuplicateCandidates.mergedWarnings` 記錄。來源證據仍只保留在候選紀錄，不合併；這是已知限制。其他既有去重（粉末分派、煉油等）行為不變。
- `slimefun_parser.js`：診斷 `kind` 帶實際方法名；去重併入警告由 `sf5_recipe_helpers.js` 的 `absorbDuplicateWarnings` 提供。

## 回歸與 Negative Control
- `tests/minecraft-vanilla-pipeline/sf5-static-dispatch-gaps.test.cjs`：10 項（第一版 6 項＋繼承 3 項＋去重 1 項）。
- 第一版：修正前 5 項失敗。Remediation：以 PR 第一版 HEAD 原始碼執行新測試，4 項失敗；另植入「關閉狀態檢查」「丟棄來源 warnings」「不檢查證明結構」「layout 提示外洩」「未知視為非粉末」「名稱猜測」「關閉去重」等變異，每個都被測試抓到，之後已還原。
- 完整 Node 回歸（與 CI 相同指令，JDK 25.0.5）：519/519 通過。

## DUET Phase J V2 封存與輸入核對
- ZIP `D:\OB-SF-Archive\research\DUET\OB-SF-PhaseJ-ca6baeb6-v2.zip` SHA-256 = `e7dff778…5021af`，與預期一致；內部 `ZIP_SHA256SUMS` 165/165、`SHA256SUMS` 157/157 通過。解壓於被忽略的 `開發資料/research/duet-phasej-v2/`，封存本身未修改。
- BASE Parser 三個關鍵檔雜湊與 SOURCE_LOCK 相符（`slimefun_parser.js` 9820216a…、`sf5_machine_recipes.js` 65e6f850…）。
- 使用 DUET `official-rerun` 的 Java AST（SHA-256 5b2e74db…），經 `--from-run` 重用；本機重新掃描的 AST 只因 CRLF 與檔案走訪順序不同，故不使用。
- 語系 `zh_tw.json`（248a6206…）與 `items.yml`（git blob 0617dfc8…，與 DUET 鎖定值相同；工作樹檔案因 CRLF 雜湊不同，改用 blob 內容）；Minecraft 26.1.2。
- BASE 重現 DUET 的 1184 條／473 物品／164 診斷；與 DUET `Normalized Recipes.json` 逐筆比較，配方內容相同，僅 55 筆 `machineEvidence` 的 Tag 檔 SHA 不同（本機 Tag JSON 為 CRLF，純行尾差異）。
- `C:\Users\Owner\Downloads\build-summary.json` 為與 OB-SF 無關的 agent-governance 資料集摘要，不屬本輪證據，未使用。

## Replay 結果
### Full Replay（DUET 1184 基準，相同輸入）
| 項目 | BASE | HEAD |
|---|---|---|
| Recipes | 1184 | 1209（+25，0 移除，0 既有變更） |
| Items | 473 | 473 |
| Diagnostics | 164 | 164（逐筆相同） |
| itemDefinitions／recipeTypes／registrationKinds／machineDuplicateCandidates／confirmedMachineRegistrations | — | 相同 |

新增 25 條 = 粉碎機 7 配方 × 3 階 + 冶煉爐 2 配方 × 2 階。除下列 Minimal Replay 的 19 條外，新增 MAGIC_LUMP_1（nether_wart → ×2，SlimefunItemSetup:313）與 ENDER_LUMP_1（ender_eye → ×2，:326）各三階。
Full Replay 的 BASE 使用 `--minecraft-language`，`MaterialCompat.stack(XMaterial.*)` 因而可解析，所以這兩個配方在註冊階段即已成功，轉發後恢復；不需任何額外放寬。

### Minimal Replay（783 基準，無語系／版本）
Recipes 783 → 802（+19，0 移除，0 既有變更），Diagnostics 359 → 359 相同。這 19 條不含 LUMP：Minimal 輸入沒有 Minecraft 語言檔，`stack(...)` 材料在註冊階段無法解析（診斷「動態或不支援的方法：stack」）。這是註冊解析缺口，不是分派缺口，本輪不擴充 `MaterialCompat.stack` 解析。
IRON_DUST（:552）與 GOLD_DUST（:557）屬 `isOreDoublingEnabled()` 產量分支（DIAGNOSED_REGISTRATION），不在 25 條分派缺口之內。

## 尚未確認的語意
- 設備實際比對順序（各物品 `load()` 順序、`options.legacy-ore-grinder` 輸入數量遞減排序、冶煉爐 316 排序）：以警告標示，未建模。
- 來源設備與配方物品啟用狀態（設定檔）：未驗證，警告註明「適用於啟用時」。
- `PostSetup.java:290` 整體在 Minimal 輸入仍為 pending（有 diagnostics），故不宣稱粉碎機完整支援。
- 去重只合併警告，不合併來源證據。
- 多材料冶煉爐路線沿用原行為，未套用 `inheritSourceRecipe`（避免改動既有配方）；真實資料中第一格為空的多材料路線為 0 筆。

## Backlog（不屬本 PR）
1. `MaterialCompat.stack` 在無語言檔輸入下的註冊解析；IRON_DUST／GOLD_DUST 的 `isOreDoublingEnabled()` 產量分支。
2. 多材料冶煉爐路線補檢 `input[0] != null` 與來源繼承。
3. 去重時合併來源證據的通用機制。
4. Phase J 的 169 條新版相容性退化、OreCrusher.postRegister、TableSaw、Subclass Getter、Receiver 資料流、Constructor Overload、Freezer Runtime、Performance Contract、正式 BIO 發布（依任務範圍排除）。
