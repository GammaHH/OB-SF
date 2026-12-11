# Addon Integration Checkpoint

分支 `feat/sf-addon-integration`（worktree `D:\OB-SF-Addon`），從 `origin/main` 85e01e3 分出。2026-12-12。

## 狀態

| 階段 | 狀態 |
| --- | --- |
| A 架構盤點 | 完成 |
| B Addon Source Profile | 完成 |
| C ExoticGarden | 完成（靜態解析） |
| D Normalized／隔離 Preview | 完成（暫存 vault 副本） |
| E 回歸與反證 | 完成 |
| F Supreme | 部分完成：註冊配方切片＋Preview；缺口見下 |
| G InfinityExpansion | 研究完成，未建 profile |

## 架構

- 沿用：Normalized Recipe V1 契約、Review／Preview 產生器、正式 BIO 身分索引、Machine Mapping。
- 不能沿用：Slimefun 正規化器不展開 helper 呼叫、也沒有方法本體，Addon 的註冊方式幾乎都需要這兩項。
- 新增（所有 Addon 共用一套，Addon 差異只放在 profile）：
  - `scripts/java/AddonAst.java`：輸出完整方法本體；表示式轉換重用 `SlimefunAst`。
  - `BIO 相關模組/Slimefun解析器模塊/addon_parser.js`：從 Addon 進入點直譯註冊流程。看不懂的結構一律留診斷。
  - `.../addon_source_profiles.js`：固定 commit、JAR 雜湊、進入點、語言來源、自訂 RecipeType、設定預設值。
- 共用 Parser 只改一行（匯出 `requiresMachineRecipe`）。固定來源新舊各解析一次，三個輸出位元組完全相同（332 物品、783 配方）。
- 身分：物品沿用 `slimefun:<ID>`（Slimefun 執行期的 ID 空間是共用的），Provider 另記在 `provider_id`。與核心撞 ID 的 Addon 註冊整筆排除，不合併。

## 固定來源

安裝中的 JAR SHA-256 與上游 release 資產相同。

| Addon | Release | Commit | JAR SHA-256 |
| --- | --- | --- | --- |
| ExoticGarden | v1.7.3.7 | `ff8233cd7f02f56906387c985664fb558d54c5db` | `f7df6cb957c547c22bac261d1ec4140adc7ec7f3f66e62f084b77f8345ef21b7` |
| Supreme | v1.0.5 | `64e8819cc7f5c5e5b47f27d2acf63825427e33bd` | `b7c4086f8e79e43b3b54e43e29c725aaa7715e22f2b35d28cc9cf771fc97be3c` |
| InfinityExpansion | v1.1.3.10 | `e20f4d43c61e43e0eba57b8fcfc0cc4df6ff75f6` | `52e426a6297aabcc019c23a1e05ae7477edd12cfb112da7c03d2688a9b3c121b` |

核心來源沿用正式固定的 SF5 `3d284a62778991708f69274e4830c464e4aa8589`。測試服實際安裝的 Slimefun 是另一份建置，兩者的差異沒有驗證。

## 覆蓋率

| | ExoticGarden（`--minecraft-version=26.1.2`） | Supreme |
| --- | ---: | ---: |
| 註冊物品 | 264 | 345 |
| 物品（含產物屬於其他身分者） | 283 | 345 |
| 靜態配方物品 | 196 | 279 |
| 世界掉落／收割 | 34／52 | 0 |
| 外部取得 | 0 | 5 |
| 多方塊結構本身 | 1 | 3 |
| 未解析／條件註冊 | 0／0 | 54／4 |
| 配方 | 263 | 284 |

- 完整性對照：ExoticGarden 的 264 個註冊 ID 與 zh-CN、en 語言檔的 264 個 ID 完全一致。Supreme 的 345 個中有 344 個在 en 語言檔裡；語言檔另有 `SUPREME_ELECTRIC_ITEM`、`SUPREME_MAIN_ITEM` 沒對到，多一個沒有語言鍵的 `MOB_TECH_COLLECTOR_MACHINE`。
- 名稱語言：ExoticGarden 用簡中；Supreme 的簡中檔沒有名稱，全部用英文。兩者都沒有繁中，正式名稱要在 Review 時決定。
- ExoticGarden 不帶版本參數時，兩個 Netherite 物品為條件註冊。
- Supreme 假設 `config.yml` 預設值（記在輸出的 `configAssumptions`）；伺服器改過設定時結果不適用。

## Preview

在拋棄式的分支副本中執行既有產生器：ExoticGarden 177 份、Supreme 279 份，`formalBIOsWritten` 為 0。複本存在本機 `開發資料/review/addon-preview/`（不進版控）。Review 決策是測試用的合成資料，**不是人工審核**。

正式使用前需要在 `Recipe Mapping Draft.md` 加列（本分支沒有修改它）：

- 正式根目錄：`SF-ExoticGarden`、`SF-Supreme`。
- Provider：`SF-ExoticGarden → exoticgarden`、`SF-Supreme → supreme`。
- 設備字典：`KITCHEN → 廚房`、`SUPREME_MULTIBLOCK_GEAR`、`SUPREME_MULTIBLOCK_MAGICAL`（中文名由人決定）。
- Machine 分類：每個 Provider × 使用到的 sourceType 各一列。

含外部取得配方的物品，產生器會要求人工填寫取得方式，這是原有行為。

## 值得注意的發現

- 正式庫缺核心材料：ExoticGarden 參照的 11 個核心物品只有 SALT 有 BIO。
- ExoticGarden 的精華合成產物是原版資源（8 個精華 → 1 顆鑽石等），會替 13 個既有原版 BIO 增加路線；這些要走 `--from-formal` 更新流程，不能當新物品。
- Addon 的 ID 前面沒有命名空間；兩個 Addon 之間撞 ID 目前沒有跨 profile 檢查。

## 已知限制與 Evidence Obligations

- Supreme：54 條 Core Fabricator 配方的數量是 `getMaxStackSize()`，需要物品最大堆疊量資料。
- Supreme：MobTech 以迴圈註冊（42 處未展開，另有 63 個註冊未解析）。
- Supreme：機器加工配方（`MobCollector`、`GenericMachine` 等 5 類）完全沒有抽取，已列診斷。這也是 AContainer 加工語意尚未驗證的部分。
- 配方的格位與扣料語意沿用既有狀態 `REVIEW`，沒有實機證據。Kitchen 與 Supreme Fabricator 的原始碼顯示逐格比對。
- `recipeId` 沿用內容雜湊慣例，上游改一個材料就會換 ID。
- 直譯器不是 Java 執行器：例外、繼承覆寫分派、靜態初始化順序沒有模擬。

## InfinityExpansion 研究

- 機器基底全部來自打包進 JAR 的 InfinityLib（`AbstractMachineBlock`、`TickingMenuBlock`、`MenuBlock`、`CraftingBlock`、`AbstractEnergyCrafter`），沒有 AContainer。**現有 AContainer 語意不能重用。**
- 以拋棄式 profile 量測（InfinityLib v1.3.13 `dfcdfd12c69bc559486488e9f69f3832be976358` 併入核心 AST）：看到 81 個註冊，其中 55 個可得靜態配方。量測腳本沒有提交，數字僅供排序。
- 主要阻塞：材料類物品的建構子、InfinityLib 的 `MenuBlock`、以列舉／builder 建立的採石場、`MobData` 的環境條件、自訂 `MachineBlockRecipeType`。
- 跨 Addon：只軟依賴 LiteXpansion，影響發電數值，沒有看到物品參照。
- 需要實機證據：CraftingBlock 系列的扣料、採石場與 MobData 的隨機產出、發電機數值。
- 建議：先讓 profile 支援「函式庫來源」（固定 InfinityLib commit），再做一般物品；機器加工另立階段。

## 驗證

- Node 回歸 454 項全過；`addon-parser.test.cjs` 用固定的小型 Java 來源。
- Negative controls（逐一拆掉判定，測試必須失敗）：撞 ID 合併、未走到的註冊、陣列改寫、迴圈改寫、重複註冊、未知 RecipeType、前向參照、版本假設，八項都被抓到。

## 待人工

1. 決定是否採用上述 Mapping 列，並對 Addon 候選做 Review。
2. Obsidian 內檢視 Preview。
3. 決定下一步：Supreme 機器加工、InfinityExpansion 函式庫支援，或先做 ExoticGarden 發布。
