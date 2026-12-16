# Addon Wave 2 Checkpoint（2026-12-12）

分支 `research/wave2-addon-readiness`（`D:\OB-SF-Wave2`）與 `fix/sf5-multiblock-load-compat`（`D:\OB-SF-Wave2-compat`），皆自 `origin/main` `fda913e` 分出。

**本輪沒有執行任何解析器、測試或健康檢查。** 依 `AGENTS.md` 與工具權限，執行留給使用者：

```powershell
pwsh -File 'D:\OB-SF-Wave2\BIO engine\scripts\wave2-verify.ps1'
```

以下結論來自固定來源的閱讀與文字搜尋。固定 Addon／上游 checkout 在上一輪的暫存目錄（`%LOCALAPPDATA%\Temp\claude\s\493634835532\scratchpad`），重開機或清理後需重新取得。

## 完成度

| Phase | 狀態 |
| --- | --- |
| A ExoticGarden 發布準備 | A1、A2 完成；A3 盤點完成但隔離 Preview 未驗證；A4 數量對帳完成、逐項清單待解析輸出 |
| B Supreme 機器語意 | 原始碼研究完成；未建原型 |
| C SF5 上游相容性 | 根因找到、修正與測試已寫；**未執行** |
| D BIO 健康診斷 | 只完成 46 筆工作台參照；其餘待 `health` 輸出 |
| E InfinityLib | 語意契約研究完成 |

**ExoticGarden 尚未達到 Publication Ready。**

## A1 Mapping 提案（未套用）

| 表 | 新增列 | 依據／影響 |
| --- | --- | --- |
| formal-bio-roots | `SF-ExoticGarden \| true \| true` | 新正式根目錄 |
| provider-headings | `SF-ExoticGarden \| exoticgarden \| Exotic Garden \| true` | BIO 內的 `##### Exotic Garden` 標題 |
| machine-dictionary | `KITCHEN \| 廚房 \| true` | `ExoticGardenRecipeTypes.java:14`。`JUICER`、`GRIND_STONE` 已存在 |
| Machine 分類 | `Exotic Garden` × `ENHANCED_CRAFTING_TABLE`（進階工作台）、`GRIND_STONE`（磨石）、`JUICER`（榨汁機）、`KITCHEN`（廚房），皆 `常規` | 只影響此 Provider 的 Preview |

`BREAKING_GRASS`、`HARVEST_TREE`、`HARVEST_BUSH` 是取得方式，不是設備，不加入設備字典。語言檔只有簡中與英文，正式繁中名稱須人工決定。

## A2 跨來源依賴

參照的 11 個核心材料中，只有 `SALT` 有 BIO（`SF5-原版/SF-資源/鹽.md`）。其餘 10 個沒有 BIO，依 `id` 與常見中文名搜尋也沒有找到別名。核心來源 `SlimefunItemSetup.java` @ `3d284a62`：

| 缺少 | 取得方式（行號） | 直接前置 |
| --- | --- | --- |
| `COPPER_DUST`、`TIN_DUST`、`SILVER_DUST`、`LEAD_DUST`、`ALUMINUM_DUST` | `ORE_WASHER`（562–580），`OreWasher` 隨機產出 | `SIFTED_ORE`（已有 `篩礦.md`；`GOLD_PAN` ← 礫石） |
| `HEAVY_CREAM` | 進階工作台（961），產量 2 | 牛奶桶 |
| `BUTTER` | 進階工作台（970） | `HEAVY_CREAM`、`SALT` |
| `CHEESE` | 進階工作台（966） | 牛奶桶、`SALT` |
| `WHEAT_FLOUR` | `GRIND_STONE`（626） | 小麥 |
| `GOLD_16K` | `SMELTERY`（785） | `GOLD_DUST`（已有）、`GOLD_14K` |

遞迴後另缺 `GOLD_4K`、`6K`、`8K`、`10K`、`12K`、`14K`（`SMELTERY`，789–810，逐級相依）。

**最小補建清單 16 個 BIO**：5 種粉、`HEAVY_CREAM`、`BUTTER`、`CHEESE`、`WHEAT_FLOUR`、`GOLD_4K`～`GOLD_16K` 共 7 個。5 種粉是隨機取得，不是固定配方，也不應標為 Base Material。

## A3 會增加路線的 13 個原版 BIO

新路線一律是：進階工作台，外圈 8 個同一種精華（中心空），`MagicalEssence.java:21`。產量取自 `ExoticGarden.registerMagicalPlant` 呼叫端。

| BIO（`MC-物品資料庫/`） | 產量 | 現有 `Machine::` 路線 |
| --- | ---: | --- |
| 泥土 | 2 | 0 |
| 煤炭 | 2 | 工作台 1、熔爐 2、高爐 2 |
| 鐵錠 | 1 | 工作台 2、熔爐 3、高爐 3、冶煉爐 1 |
| 紅石 | 8 | 工作台 1、熔爐 2、高爐 2 |
| 青金石 | 16 | 工作台 1、熔爐 2、高爐 2 |
| 終界珍珠 | 4 | 0 |
| 地獄石英 | 8 | 熔爐 1、高爐 1 |
| 鑽石 | 1 | 工作台 1、熔爐 2、高爐 2 |
| 綠寶石 | 1 | 工作台 1、熔爐 2、高爐 2 |
| 獄髓錠 | 1 | 工作台 2 |
| 螢石粉 | 8 | 0 |
| 黑曜石 | 2 | 0 |
| 史萊姆球 | 8 | 工作台 1 |

13 份都已有 `<!-- preferred -->`，所以新路線不應取得 Preferred。**「`--from-formal` 不覆寫既有內容」尚未在隔離副本驗證**，不能視為可安全更新。`綠寶石` 另有 `SF-Fluffy機器/蓬鬆雜項/綠寶石.md` 同名筆記，更新時須指定路徑。

## A4 數量對帳

- 283 Normalized Items = 264 個註冊物品 + 19 個屬於其他身分的精華產物。
- 19 = 13 個原版 + 6 個核心（`GOLD_4K`、銅／鋁／錫／銀／鉛粉）。
- 283 = 196 靜態配方 + 34 世界掉落 + 52 收割 + 1 多方塊結構。
- 177 份 Preview = 196 − 19。
- 263 條配方 ≥ 196，是因為部分物品有多條。
- 264 個中有 2 個 Netherite 物品只在指定 `--minecraft-version` 時不屬條件註冊。

世界掉落、收割與條件註冊的逐項清單要從解析輸出 JSON 產生。Review 決策沒有任何人工核准。

## B Supreme 機器語意

### 繼承與註冊

`AContainer` → `GenericMachine` → `SimpleItemContainerMachine`／`SimpleItemWithLargeContainerMachine` → `MobCollector`、`MobTechCollector`、`VirtualGarden`、`VirtualAquarium`、`Tech*`、`Forge*`；`ElectricCrafter`、`Foundry`、`MagicAltar`、三個 `Electric*Fabricator` 直接繼承 `GenericMachine`。多方塊版本繼承 `MultiBlockMachine`。配方以 `addProduce(...)` 進入各機器自己的清單。

### `GenericMachine` 契約（不可直接重用現有 AContainer 語意）

- 比對：`matchingRecipe` 只檢查每種材料「存在」，不看數量；依註冊順序取第一個，可能遮蔽後面的配方。
- 扣料：`consumptionRecipe` 跨多個 tick 累積扣料；超過 `machine-max-attempt-consumed`（預設 30）就退回。
- 時間：`MachineRecipe(seconds)` 的 ticks = seconds × 2（核心 `MachineRecipe.java:13`），每次減 `getSpeed()`。
- `timeProcess` 預設 15，多數由 `SetupMachines` 依 `config.yml` 覆寫。

### 特殊機器

| 機器 | 輸入 | 輸出 |
| --- | --- | --- |
| `VirtualGarden` | 只比 Material；沒有扣料或耐久 → 催化物 | 每個輸出 `setAmount(1)` |
| `VirtualAquarium` | 工具耗耐久 | 擲 1–100，依各堆疊 `amount` 累積選一個 → **amount 是百分比權重，不是數量** |
| `MobCollector` | 附近要有對應生物；玻璃瓶扣 `speed` 個，工具耗 2 耐久 | 每個輸出 `setAmount(1)` |
| `MobTechCollector` | 扣 1 個 `EMPTY_MOBTECH`，移除附近生物 | 依 `MachineRecipe` |

`MobCollector` 的配方宣告 `HONEY_BOTTLE × speed`，但實際推出 1 個，玻璃瓶卻扣 `speed` 個。這可能是上游缺陷，需實機確認；靜態解析若照宣告數量會高估。

### 54 條 `getMaxStackSize()`

全部是 `org.bukkit.Material#getMaxStackSize()`（`CustomCoreRecipe.java:51-72`），是版本固定的原版資料，不是伺服器狀態，也不需要 Runtime Probe。每條 9 格：三種材料各 3 格滿堆疊；只給一或兩種材料的建構子會重複使用 `mainItem`。9 條使用 `HONEY_BOTTLE`，預期堆疊 16 而不是 64，**但 repo 內沒有堆疊量資料可佐證**。建議：用固定版本伺服器 JAR 的資料產生器（`--reports`）取得 `max_stack_size`，存成帶版本與雜湊的快照。

### 重用判斷

| 類別 | 做法 |
| --- | --- |
| Core Fabricator 54 條 | 現有 Parser 加堆疊量快照即可 |
| 一般 `GenericMachine` 子類 | 需要新適配器（存在比對、分批扣料、順序遮蔽） |
| Garden／Aquarium／Collector | 需要獨立模型（催化物、權重、生物條件） |
| `MobTech`（迴圈 + `MobTechType` 分支） | 需要對列舉清單展開 |
| `MobCollector` 產量、扣料時序 | 需要實機證據 |

## C SF5 上游相容性

**根因**：`ca6baeb6` 改寫了 `MultiBlockMachine.load()`，每對材料先經 `VersionItemForms.resolve`（丟棄或改寫成物品形態），結尾再重建 `displayRecipes`。`pairingProof` 只接受 3 個敘述的舊形狀，所以整份清單回傳 `null`，沒有任何診斷。粉末分派吃的是多方塊路線，因此 40→0 是同一原因。`OreCrusher.java` 沒變也因此說得通。`development` `26506dd7` 與 release 在此只差一個 `InvUtils` → `InventoryCompat`。

已排除：上游刪除配方；`MultiBlockMachine` 建構子改變；`.markObtainedInWorld()`（反事實未改善，與此獨立）。

**候選修正**（`85bd01e`）：另外接受新形狀的完整比對，舊形狀邏輯不變，新形狀路線附 REVIEW 警告；9 個反例。`VersionItemForms` 的篩選沒有模擬：替身材質整對丟棄、方塊形態改成物品形態。

**F-1（DUET 審查 `8ee212b`，2026-12-16，已修正）**：電動磨礦機衍生配方原本沒有繼承清單警告；`sf5_machine_recipes.js` 改傳 `warnings: list.warnings`。永久回歸涵蓋新版直接與衍生配方有警告、舊版沒有；修正前該測試在第一條衍生配方失敗。本機 Node 509/509（skipped 0）、Python 29/29。DUET 審查結論為 READY WITH DOCUMENTED LIMITATIONS。

**DUET 獨立 Replay**（隔離環境；本分支未重跑）：

| 項目 | 結果 |
| --- | --- |
| 舊版固定來源 | 332 items／783 recipes，修正前後輸出完全相同 |
| 新版 items | 313 → 323 |
| 新版 recipes | 630 → 738 |
| 恢復的直接多方塊配方 | 30 |
| 恢復的磨礦機衍生配方 | 78（F-1 後全部帶警告，總數仍 738） |
| 仍缺 | 45 條；Coverage Status 仍為 `DEGRADED` |

證據層級：**原始碼確認**＝上述根因與上游 `load()` 形狀；**結構恢復**＝Replay 數量；**Runtime Verification**＝尚無，沒有任何配方經實機核對。

**後續項目（不在 PR #29 修正）**：

- 粉末分派辨識依賴 `PostSetup.java` 固定行號。
- 粉末分派路線以固定警告取代清單警告（`sf5_machine_recipes.js` 的 `multiBlockDust`）；分派在新版恢復後同樣需要繼承版本篩選警告。
- `.markObtainedInWorld()` 造成 RecipeType 解析退化。
- 新版 zh-TW 語言檔重複欄位。
- 5 條其他機器配方缺失。
- 電動磨礦機優先順序變更。
- `VersionItemForms` 尚未模擬。
- `sf5_recipe_lists.js` 對未知形狀靜默回傳 `null`（建議加診斷）。
- DUET F-2、F-3、F-5（非阻擋；內容未收錄於本儲存庫）。

## D 健康診斷（部分）

- 46 筆 `Machine:: [[強化工作台]]`（`SF5-原版` 26、`SF-海曼科技院` 20）沒有同名筆記；實際筆記與 Mapping 名稱是 `進階工作台`。**根因是改名後連結未更新**。候選修正：改成 `[[進階工作台|強化工作台]]` 或直接 `[[進階工作台]]`。只加 alias 不會讓 `[[強化工作台]]` 自動解析。
- 其餘（19 無有效路線、16 未分類、1 Provider 不符、49 循環）待 `health` 輸出分類。

## E InfinityLib（`dfcdfd12`）語意契約

| 類別 | 比對 | 扣料／產出 | 時間與能量 |
| --- | --- | --- | --- |
| `MachineBlock`（`AbstractMachineBlock` → `TickingMenuBlock` → `MenuBlock`） | **無序**：依 ID／Material 合計數量 ≥ 需求；依加入順序第一個 | 推得出去（含部分）才扣料 | 每 `ticksPerOutput` 次觸發一次；`process` 回 true 才扣 `energyPerTick` |
| `CraftingBlock` | **逐格**比對 ID 與數量 | 放得下才扣並產出；玩家點擊觸發 | 無能量、無時間 |
| `AbstractEnergyCrafter`（在 InfinityExpansion，不在函式庫） | 由子類決定 | 由子類決定 | 有人開介面且電量 ≥ `energy` 才更新 |
| `MachineRecipeType` | — | `sendRecipesTo` 會重播既有配方並訂閱之後的註冊 | — |

設計：Source Profile 增加 `libraries: [{repository, commit, sourcePrefix}]`，AST 併入；語意依「函式庫基底類別」分派。`addRecipe(output, inputs...)` 可重用現有 Normalized 契約，但要能表達無序比對。`MachineRecipeType` 必須模擬訂閱，不能依呼叫順序取快照。`MachineBlockRecipeType` 在此版本不存在。InfinityExpansion 的生成器、模擬艙、採石場仍各自需要模型。

## 待人工決策

1. A1 Mapping 列與繁中名稱。
2. 是否補建 A2 的 16 個核心 BIO；5 種粉的取得方式寫法。
3. 46 筆工作台連結的改法。
4. `fix/sf5-multiblock-load-compat` 在驗證後是否開 PR。

## 建議順序

1. 執行 `wave2-verify.ps1`，回傳輸出資料夾。
2. 依結果修 Phase C；分類 Phase D；產生 A4 逐項清單。
3. 在隔離副本驗證 A3 的 `--from-formal`。
4. 補核心 BIO，再發布 ExoticGarden。
5. Supreme Core Fabricator（堆疊量快照），之後才是機器適配器。
