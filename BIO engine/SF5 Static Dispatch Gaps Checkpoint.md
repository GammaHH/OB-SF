# SF5 Static Dispatch Gaps Checkpoint（F01／F02）

- 分支：`fix/sf5-static-dispatch-gaps`；BASE：`c3e2a9026dfe771686644ddb955cd5042fc61882`
- 固定來源：Slimefun5/Slimefun5 `3d284a62778991708f69274e4830c464e4aa8589`（v5.3.3，`core/src/main/java`）
- 證據性質：DUET 研究屬候選證據；本輪以上列固定 commit 的 Java 原始碼獨立核對。DUET 附件（Handoff／Backlog／Assessment CSV）未隨工作樹提供，未引用其內容。

## 原因分析

### F01 電動礦物粉碎機
`PostSetup.loadOreGrinderRecipes`（PostSetup.java:246-291）逐一取 `GrindStone.getRecipes()`、`OreCrusher.getRecipes()` 的 (輸入, 輸出) 成對項目，
只取 `input[0]` 與 `output[0]`，再 `registerMachineRecipe("ELECTRIC_ORE_GRINDER", 4, …)`。
`getRecipes()` 由兩條路徑填入：

1. `MultiBlockMachine.load()` 將展示清單配對加入（既有 Parser 已處理，`sf5_machine_recipes.js` 多方塊清單迴圈）。
2. 以 `RecipeType.GRIND_STONE` / `ORE_CRUSHER` 註冊的物品：`SlimefunItem.load():876` → `RecipeType.register():144` → `MultiBlockMachine.addRecipe():100-105`。

Parser 只實作第 1 條，第 2 條的已解析註冊配方（`registered`）沒有轉發。

### F02 電動冶煉爐
`PostSetup.addSmelteryRecipe`（PostSetup.java:323-342）：過濾 null 後，**僅當「單一材料且 `isDust`」**（334）才改派到鑄錠機／模擬冶煉爐；
其餘（含單一非粉末）一律進 `ELECTRIC_SMELTERY`（340）。`isDust` = `SlimefunItem.getByItem(stack) != null && id.endsWith("_DUST")`（344-347）。
Parser 的 `inputs.length > 1` 漏掉單一非粉末材料。

## 修正（`sf5_machine_recipes.js`、`slimefun_parser.js` 一行）
- F01：對 `registered` 中 `GRIND_STONE`／`ORE_CRUSHER` 配方，在「PostSetup:290 轉發呼叫存在、來源設備已註冊且身分相符、第一格為完整物品、其餘格為空、產量為正整數」時，
  轉發為 `ELECTRIC_ORE_GRINDER`（`machine-inherited`，`deduplicate: true`），保留註冊來源、轉發點、配對行、載入來源及「比對順序未推算」警告。
  不符條件者不轉發，並以 `MACHINE_HELPER_CALL_PENDING` 診斷保留（`kind` 改為帶實際方法名）。
- F02：以語意分類取代 `inputs.length > 1`：
  - 多材料 → 與原行為相同。
  - 單一 `minecraft:` 材料 → 非粉末（原版堆疊沒有 SlimefunItem；不依名稱猜，例如 `minecraft:glowstone_dust` 仍為非粉末）。
  - 單一 `slimefun:` 材料且已證明為已註冊物品 → 依 ID 是否以 `_DUST` 結尾分為粉末（維持原核心分派，不進電動冶煉爐）或非粉末。
  - 其餘（含未註冊的 `*_DUST`、第一格為空）→ 未確認，不轉發，保留診斷。

## 回歸與 Negative Control
- 新增 `tests/minecraft-vanilla-pipeline/sf5-static-dispatch-gaps.test.cjs`（6 項）。修正前 5 項失敗、1 項（多材料不退化）通過；修正後 6/6 通過。
- 變異驗證（已還原）：「未知視為非粉末」、「以名稱 `_dust` 猜測」、「關閉去重」三種植入缺陷都使測試失敗。
- 完整 Node 回歸（與 CI 相同指令，JDK 25.0.5）：515/515 通過。本機預設 JDK 17 因 `AddonAst.java` 需 JDK 22+ 多檔案啟動而有 11 項環境性失敗，與本修改無關。

## 真實固定來源 Replay（同一份 Java AST，`--from-run` 重用）
BASE 與 HEAD 使用相同 AST SHA256、來源 commit；無語系檔（固定 commit 無 `languages/zh-TW/items.yml`）、無 Registry／電爐 Runtime 快照。
本輪 BASE 為 783 條（非 DUET 的 1184 基準，輸入條件不同，不直接比較）。

| 項目 | BASE | HEAD |
|---|---|---|
| Recipes | 783 | 802（+19，0 移除，0 既有變更） |
| Items | 332 | 332 |
| Diagnostics | 359 | 359（逐筆相同） |
| itemDefinitions／recipeTypes／registrationKinds／machineDuplicateCandidates | — | 相同 |

新增路線（皆 `machine-inherited`，來源為 SlimefunItemSetup 註冊行）：

| 來源行 | 輸入 → 輸出 | 設備 |
|---|---|---|
| 1000 | SIFTED_ORE ×1 → CRUSHED_ORE ×1 | ELECTRIC_ORE_GRINDER／_2／_3 |
| 1004 | CRUSHED_ORE ×1 → PULVERIZED_ORE ×1 | 同上 |
| 618 | minecraft:netherrack ×16 → SULFATE ×1 | 同上 |
| 1012 | PURE_ORE_CLUSTER ×1 → TINY_URANIUM ×1 | 同上 |
| 626 | minecraft:wheat ×1 → WHEAT_FLOUR ×1 | 同上 |
| 818 | minecraft:quartz_block ×1 → SILICON ×1 | ELECTRIC_SMELTERY／_2 |
| 1466 | CHRISTMAS_CHOCOLATE_MILK ×1 → CHRISTMAS_HOT_CHOCOLATE ×1 | ELECTRIC_SMELTERY／_2 |

合計 15（粉碎機 5 配方 × 3 階）+ 4（冶煉爐 2 配方 × 2 階）= 19。DUET 候選為 25（粉碎機 7×3 + 冶煉爐 4）。

### 未恢復路線（粉碎機 2 配方 × 3 階 = 6，非強制達標數字）
Parser 在「註冊」階段就未解析，與本輪轉發缺陷無關，診斷保持不變：
- `GRIND_STONE` MAGIC_LUMP_1（SlimefunItemSetup:313）、ENDER_LUMP_1（:326）：材料使用 `stack(...)` 動態呼叫。
- `ORE_CRUSHER` IRON_DUST（:552）、GOLD_DUST（:557）：產量取決於 `isOreDoublingEnabled()` 設定。

DUET 的 7 與本輪可解析的 5 之差，須待這 4 條中的哪 2 條被 DUET 視為已解析才能對齊；本輪不為對齊數字而放寬判斷。

## 尚未確認的語意
- 設備實際比對順序：`getRecipes()` 順序取決於各物品 `load()` 的註冊順序，並受 `options.legacy-ore-grinder` 時依輸入數量遞減排序（PostSetup:284-288）；冶煉爐則在 316 依輸入數量遞減排序。Parser 以警告標示，未推算。
- 來源設備、配方物品啟用狀態（設定檔）未驗證；警告已註明「適用於啟用時」。
- `PostSetup.java:290` 的整體呼叫仍列為 pending（尚有上述 4 條未解析來源），故未宣稱粉碎機已完整支援。
- 多材料冶煉爐路線沿用原行為，未檢查 PostSetup:304 要求的 `input[0] != null`（既有行為，列入 Backlog）。

## Backlog（不屬本 PR）
1. MAGIC_LUMP_1／ENDER_LUMP_1 的 `stack(...)` 材料解析、IRON_DUST／GOLD_DUST 的 `isOreDoublingEnabled()` 產量分支。
2. 多材料冶煉爐路線補檢 `input[0] != null`。
3. OreCrusher.postRegister 候選、TableSaw、Subclass Getter、Receiver 資料流、Constructor Overload、Freezer Runtime、新版相容性、Performance Contract、正式 BIO 發布（依任務範圍排除）。
