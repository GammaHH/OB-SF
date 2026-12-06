---
title: OB-SF Slimefun4 Java Parser MASTER NOTE｜整合更新版
project: OB-SF
source_adapter: slimefun-java-v1
source_commit: 5374034c8713248909e60e6855c6f745fd7ca676
updated: 2026-11-21 20:28:58
status: pilot-review-in-progress
created: 2026-11-21 16:26:44
---

> **這是以四份既有技術文件為基礎，結合 2026-11-21 後續實測與對話進度重新整理的工作主檔。**「已測」和「已實作、待測」嚴格分開。本文件不修改 Parser、正式 BIO、Decision Registry 或 Publication；僅整合文件。

## 0. 專案現在在哪裡（2026-11-21）

| 項目 | 可確認狀態 | 補充 |
|---|---|---|
| 固定來源 | Slimefun4 experimental commit `5374034c8713248909e60e6855c6f745fd7ca676` | Parser 拒絕未核對的 checkout |
| JDK AST | 665 個 Java files、547 個 `.register(...)` 語法呼叫、0 syntax errors | `.register` 包含內部 API 呼叫，不等於 547 種可製作物品 |
| V1.1 身分解析 | 修正**前** 412／547 個原始呼叫可辨識物品 ID，V1 為 126／547 | 75.3% 是 **ID 識別率**，不是完整配方成功率 |
| Hook 過度阻擋 | 已定位 35 條真正回歸，程式已修正 | **35 條恢復數尚未在使用者提供的輸出中確認** |
| Hook 修正後測試 | **341／341 pass，0 fail、0 skip、0 cancelled** | 此為 Hook 修正後測試，不等於後續 START 功能的完整測試已通過 |
| Hook 修正後 Parser | 已有 `slimefun-preview-pilot-20261121-190853-110` 的新 Normalized JSON | 已貼出三個樣本；**尚無完整統計與 35 條恢復計數** |
| 樣本解析 | `CARBON`、`STEEL_INGOT`、`BATTERY` 的來源類型、材料總數與產量符合 Java 核對基準 | 三個樣本仍為 Parser `REVIEW`；BATTERY 的九格 `slots` 仍需核對 |
| Normalized Review START | 已新增 `review start --normalized=... --target=...`、`--dry-run`、`--backup-current` | Codex 回報已實作及補測；**尚未提供新 START 測試結果** |
| CARBON Preview | 目前執行時回報「目標尚未完成目前來源的 Review」 | **Review Queue 尚未 READY，不能直接 Preview** |
| 正式發布 | 未見這一輪 Slimefun 的 Publication SCAN／PUBLISH／ARCHIVE 完成證據 | 不可把已解析、Review READY 或 Preview 等同正式發布 |

### 目前最近一次 Preview 錯誤

```powershell
node 'BIO engine/scripts/ob-cli.cjs' preview --normalized="$Json" --target=slimefun:CARBON
# ERROR: 目標尚未完成目前來源的 Review：slimefun:CARBON
```

**診斷：**這是 **Normalized Decision Review／READY gate**，不是找不到物品或 Parser 沒有 `CARBON`。`CARBON` 已存在於新 Normalized JSON 中，但尚未在**同一來源 fingerprint** 下完成 `recalculate` 所需的人工決策。`--dry-run` 僅預演 START，不啟用目標、不使 Queue READY。

## 1. 架構總覽與唯一真實資料來源

```text
Slimefun4 pinned Java sources
      └─ JDK JavacTask.parse() / AST (不 analyze、不執行插件)
           └─ Parser / Constructor & Identity Resolver
                ├─ Java AST.json
                ├─ Normalized Recipes.json (schemaVersion 1)
                └─ Slimefun Recipe Manifest.md (REVIEW / UNSUPPORTED / SPECIAL)
                     ↓ 可靜態證明的候選 + 原始證據
Normalized Review（共用 Decision Registry；各來源 fingerprint）
    └─ START / SCAN / RECALCULATE / NEXT
         └─ Review Queue READY（**只保證此目標決策完成**）
              └─ Preview dry-run → Preview --write
                   └─ 人工核對 / Preferred Audit
                        └─ Publication SCAN READY
                             └─ PUBLISH（預演 → --write）
                                  └─ 收據 COMPLETE → ARCHIVE
                                       └─ 正式 BIO → V4 Reader
```

- `Parser REVIEW`：原始 Java 語意需要核對；**不等於** `Review Queue READY`。人工決策可以使 Queue READY，但不能倒寫 Parser 的不確定性。
- `Review Queue READY`：僅允許進入 Preview；**不等於** `Publication SCAN READY`。
- `Publication SCAN READY`：只對某個驗證批次與其輸入 fingerprint 有效；修改 Review Registry、Mapping 或正式依賴後應重新 SCAN。
- 原始碼、Normalized Recipe、Decision Registry、正式 BIO、Provider Mapping 互相不同；不可從 `ItemGroup` 猜 Provider，或把設備當成物品類別。

## 2. 固定來源、AST 與 Parser V1 → V1.1

### 2.1 來源與程式

- 官方 repo：`Slimefun/Slimefun4`，鎖定 experimental commit `5374034c8713248909e60e6855c6f745fd7ca676`。
- Checkout：`參考資料/Slimefun4-source`。`BIO engine/scripts/slimefun-parser.cjs` 應先檢查 commit 與工作樹乾淨。
- AST helper：`BIO engine/scripts/java/SlimefunAst.java`；透過 `JavacTask.parse()` 只解析語法樹，記錄 class、field、constructor、expression、registration、source file／line、control-flow context。
- Parser：`BIO engine/BIO 相關模組/Slimefun解析器模塊/slimefun_parser.js`（以使用者本機實際路徑／版本為準）。
- 主要 CLI：`BIO engine/scripts/ob-cli.cjs`。

### 2.2 V1 的安全設計

- Canonical Item ID 以原始碼能證明的 ID 為準，不等於 `SlimefunItems` 常數名稱（例：`TIN_CAN` → `CAN`）。
- Ingredients 沿用 `{kind, id, qty}`；recipe 保留 `sourceType`、`output`、`slots`、`status`、`warnings`、`source`、`resolvedFrom`、`itemGroup` 等 provenance。
- `getRecipeOutput()` 可能使用 `recipeOutput`，也可能 fallback 到 `itemStackTemplate`。未知 amount 不得硬填 1。
- 原始 `ItemStack[]` slots 含 null；不可未經執行端證明就當成一般九宮格 shaped、全部消耗或一定產生一個結果。
- `RecipeType`、machine、`ItemGroup`、Provider 是不同概念；特殊取得、隨機結果、副產物不得假裝成單條確定合成配方。
- `recipeId` 按身分、RecipeType、材料、數量與 slots 內容產生；改材料／產量可能改 ID，**不是跨版本永久 route key**。

### 2.3 Phase 0：V1 原有 430 個「Constructor」診斷的真相

| 首個阻擋原因 | 診斷數 | 註冊呼叫數 | 說明 |
|---|---:|---:|---|
| 子類別額外行為 | 201 | 201 | Constructor／preRegister／其他子類別語意 |
| 其他 `.register` 接收者／匿名類別 | 88 | 88 | 可能是 API 內部呼叫，不可全視為物品 |
| 同參數數量 overload | 66 | 66 | 如 `SlimefunItem/5` 第三參數型別不同 |
| `this(...)` 委派 | 47 | 47 | 需匹配簽名並沿委派鏈解析 |
| `SlimefunItemStack` overload／數量 | 27 | 4 | 其餘 23 是物品定義診斷 |
| 自訂 RecipeType | 1 | 1 | 需獨立語意解析 |
| **合計** | **430** | — | **430 是舊訊息關鍵字統計，不是 430 個不同 Constructor** |

V1 共 547 個 `.register` 原始語法呼叫，421 個未能取得 ID；145 REVIEW = 122 已輸出配方 + 23 定義診斷。這些數字屬 V1 統計口徑，不可與 V1.1 改寫後的 `unresolvedConstructors` 直接相減。

### 2.4 V1.1 實作與限制

- 以可靜態辨識的參數型別選擇唯一 overload；追蹤 `this(...)`／`super(...)`；保存 constructor signature、來源證據與循環、深度（16 層）診斷。
- 由已證明的明確 ID 參數或靜態欄位參照解析 Canonical ID；同物品 ID 的不同配方可保留，多來源登記可用 `additionalSources` 記錄。
- 物品 ID 可解但 RecipeType、layout、amount、運行時行為未解者，保留 **REVIEW 診斷**，不得直接輸出可發布的配方。
- `EXPLICIT`／`PROVEN_DEFAULT` 等產量證據不可與不明確 fallback 混用。
- 尚不完整：chain/factory、local variable receiver、匿名覆寫、條件及迴圈、特殊設備加工、隨機 pool／副產物。
- `Normalized schemaVersion` 仍為 1；真正新來源的 fingerprint 改變會使舊審核不再自動適用。

### 2.5 可比較的 V1 與 V1.1 **Hook 修正前**數據

| Metric | V1 | V1.1（Hook 修正前） | 解讀 |
|---|---:|---:|---|
| parsedJavaFiles | 665 | 665 | 相同 |
| registrations | 547 | 547 | 原始 `.register` 呼叫相同 |
| resolvedItemIds | 126 | 412 | +286；75.3% 為識別率，不是配方完成率 |
| missingItemIds | 421 | 135 | −286 |
| items / recipes | 122 / 122 | 92 / 92 | 淨少 30 需看逐筆差異 |
| REVIEW | 145 | 423 | 單位含註冊與 Stack 定義診斷 |
| UNSUPPORTED | 425 | 124 | 分類提升，不等於已可發布 |
| SPECIAL | 0 | 11 | 已確認的一批內部 `.register` 呼叫 |
| ERROR / syntax errors | 0 / 0 | 0 / 0 | 解析正常 |

`missingRecipeTypes`、`unresolvedConstructors`、`unresolvedIngredients` 在 V1.1 改為不同統計口徑，**不能直接用數值差比較改善幅度**。

## 3. 回歸分析：原有 122 條配方去哪裡？

原始比較基準：

- V1：`開發資料/review/parser-runs/slimefun-2026-11-21T10-02-20-889Z/`
- V1.1（Hook 修正前）：`開發資料/review/parser-runs/slimefun-v11-20261121-182933-318/`

| V1 的 122 條 | 數量 | 具體解讀 |
|---|---:|---|
| 原樣保留 | 74 | ID、recipeId、材料順序與數量、slots、output、狀態等一致 |
| 進入設備語意診斷 | 13 | **8 隨機產物、1 副產物、4 可從設備程式確認的確定路線** |
| 受過寬 `preRegister` hook 檢查而遺失 | **35** | 真正 Parser Regression；需驗證修正後恢復數 |
| 無法配對 | 0 | 48 條退出均已追溯原始碼與 diagnostics |
| V1.1 新增配方 | 18 | 如 `CLOTH` 產 8、`HARDENED_GLASS` 產 16 等 |

因此 **122 − (13 + 35) + 18 = 92**。原先的「淨少 30」不代表只遺失 30 條；實際退出 48、新增 18。

### 3.1 Hook 回歸的根因與安全修正

- `SimpleSlimefunItem` 的 `preRegister` 只註冊使用／放置事件 handler；`SlimefunBow` 只掛射擊事件等延後 handler，原本構造配方不應被抹掉。
- Parser 原先把這些 handler 視為立即改變材料／產量的風險，造成 35 條配方退出。
- 已針對能證明延後執行的 handler 收窄判定並補正反例 fixture；**不能寬鬆地放行立即設定產量或改動配方的 handler factory**。
- 修正後 Hook 回歸測試已通過 **341／341**；新固定來源 Parser Run 已建立，但**仍缺明確的「恢復 X／35」輸出**，因此不要宣稱 35 條全恢復。

### 3.2 設備側真實配方（待獨立 Resolver）

| 代號 | 設備行為 | 正確保留方式 |
|---|---|---|
| M1 | Ore Washer 使用 SIFTED_ORE 產生隨機粉末池（7 類） | 隨機取得，不拆成 7 條必得路線 |
| M2 | Gold Pan 的 SIFTED_ORE 具有權重隨機結果 | 保留權重來源、機率證據 |
| M3 | Ore Washer 在同批篩礦中另產 STONE_CHUNK | **副產物**；不應建另一條獨立耗材路線 |
| M4 | Ore Washer 2 沙 → SALT | 確定設備加工路線；勿混淆電動版 |
| M5 | Ore Washer 1 PULVERIZED_ORE → PURE_ORE_CLUSTER | 確定路線 |
| M6 | Refinery 1 BUCKET_OF_OIL → BUCKET_OF_FUEL | 確定路線 |
| M7 | Heated Pressure Chamber 鎂粉＋鹽 → MAGNESIUM_SALT | 確定路線；同設備塑膠片實際產 8，不能以物品模板推測產量 |

### 3.3 423 個 REVIEW 的第一個阻擋原因（**Hook 修正前**）

| 首個原因 | REVIEW | 註冊呼叫 | Canonical ID | 正規化配方 |
|---|---:|---:|---:|---:|
| RecipeType／Slot 待確認 | 92 | 92 | 92 | 92 |
| 子類別／繼承行為待確認 | 269 | 269 | 269 | 0 |
| 設備加工／特殊取得 | 36 | 36 | 36 | 0 |
| Stack 材料失敗 | 10 | 10 | 10 | 0 |
| 產量未確認 | 3 | 3 | 3 | 0 |
| 自訂 RecipeType 未解析 | 2 | 2 | 2 | 0 |
| Stack 定義疑慮 | 11 | 0 | 11 | 0 |
| **合計（ID 去重）** | **423** | **412** | **412** | **92** |

前述屬「第一個」阻擋原因；消除它後可能暴露新的問題。`11` 個 Stack 定義 ID 已包含在其他 Registration，不能重複當成 423 個不同物品。

## 4. 三個 Pilot 樣本與實際狀態

三個樣本使用者已於最新 Normalized JSON 輸出材料清單：

`開發資料/review/parser-runs/slimefun-preview-pilot-20261121-190853-110/Normalized Recipes.json`

| Item | RecipeType | Inputs | Output | Parser 狀態 | 驗收用途 |
|---|---|---|---:|---|---|
| `slimefun:CARBON` | `COMPRESSOR` | `minecraft:coal ×8` | 1 | `REVIEW` | 最簡單的單一路線、消耗量驗證 |
| `slimefun:STEEL_INGOT` | `SMELTERY` | `slimefun:IRON_DUST ×1`、`slimefun:CARBON ×1`、`minecraft:iron_ingot ×1` | 1 | `REVIEW` | Vanilla + Slimefun 混合材料 |
| `slimefun:BATTERY` | `ENHANCED_CRAFTING_TABLE` | `minecraft:redstone ×1`、`slimefun:ZINC_INGOT ×2`、`slimefun:SULFATE ×2`、`slimefun:COPPER_INGOT ×2` | 1 | `REVIEW` | 九宮格 slots + 已有正式 BIO 的增量更新 |

BATTERY 的來源九格基準：

```text
[空白] [紅石] [空白]
[鋅錠] [硫酸鹽] [銅錠]
[鋅錠] [硫酸鹽] [銅錠]
```

**重要：**上述只證明這三個樣本的已展示欄位符合 Java 來源核對，不等於全部設備語意都完成、也不等於 Preview 已成功生成。

## 5. Review／DEC／Preview：實際操作與安全閘門

### 5.1 目前 Vanilla 狀態的釐清

使用者提供的舊 Review Queue 快照記載：Vanilla 掃描 982、`Automatic Ready 982`、`Pending Review 0`、`Current Review 無`；但同批 `BIO Recipe Review.md` 仍保留 `minecraft:cooked_porkchop` 的歷史鎖定決策。**頁面留有最後一個目標，不代表仍有 Vanilla 待審。**

現階段「找不到碳」很可能是因為 `CARBON` **只存在於 Normalized JSON，尚未被 START 啟用到共用 `BIO Recipe Review.md`，也未必已有正式的 `碳.md`**。Obsidian 用中文檔名搜尋不到，不能據此判定 Parser 沒有碳。應先依 Canonical ID 啟用。

### 5.2 START：指定一筆、不必逐筆 NEXT

**以下是 Codex 回報已新增的最新版 Normalized CLI 介面，尚待實際 START 驗收：**

```powershell
Set-Location -LiteralPath '<Vault 根目錄>'
$Json = '開發資料/review/parser-runs/slimefun-preview-pilot-20261121-190853-110/Normalized Recipes.json'

# 只檢查，不啟用；也不會讓 Review READY
node 'BIO engine/scripts/ob-cli.cjs' review start "--normalized=$Json" --target=slimefun:CARBON --dry-run

# 確認 Obsidian 已儲存當前編輯後：實際啟用，先備份共用 Review 文件與狀態
node 'BIO engine/scripts/ob-cli.cjs' review start "--normalized=$Json" --target=slimefun:CARBON --backup-current
```

啟用成功後，在 Obsidian 打開**共用入口** `BIO Recipe Review.md`（不是正式 `碳.md`），檢查 `Target: slimefun:CARBON`、配方與材料、產量、Machine、名稱與目的地並完成勾選。若 `START` 阻擋切換，**先看錯誤與備份策略，不要手動刪除 Review 或 Registry**。

完成人工內容後：

```powershell
node 'BIO engine/scripts/ob-cli.cjs' review recalculate "--normalized=$Json"
# 上述若 READY，先 Preview 預演（不寫正式 BIO）
node 'BIO engine/scripts/ob-cli.cjs' preview "--normalized=$Json" --target=slimefun:CARBON
# 確認計畫安全後，才生成 Preview；仍不發布正式 BIO
node 'BIO engine/scripts/ob-cli.cjs' preview "--normalized=$Json" --target=slimefun:CARBON --write
```

若 `recalculate` 不 READY：檢查它列出的**未完成欄位／Mapping／fingerprint**，不要直接跳過 Review gate。若已人工完成但仍報「來源 Review 未完成」，檢查 `normalizedTargets` 中 CARBON 是否為 **同一來源 fingerprint** 的已核准決策。`review scan` 會從現有狀態或第一筆 PENDING 進入，**不支援直接用 `--target` 指定**，故 pilot 優先使用 START。

### 5.3 誰可進入 Preview？

| 狀況 | 正確操作 |
|---|---|
| 正規化 JSON 存在，但尚無已審核決策 | `review start` → 編輯 `BIO Recipe Review.md` → `recalculate` |
| `review start --dry-run` 成功 | 僅預演切換，仍需實際 START |
| `Review Queue READY` | `preview`（先無 `--write`） |
| Preview 計畫安全且 Mapping 唯一 | `preview --write`，只生成候選 |
| Preview 完成 | 人工審核 → Publication SCAN；**不可直接 PUBLISH** |

### 5.4 BATTERY：Preferred 規則矛盾，需獨立驗收

- 正式電池 BIO 已存在，只有一條路線、沒有 `<!-- preferred -->`。既有 V4 Reader 與 Preferred Audit 容許單一路線無 Preferred。
- 舊 Normalized `--from-formal` Generator 要求正式檔有唯一 Preferred，因而擋住這種 Update Preview。
- **建議修正（尚未實作）**：原一條有效路線、無 Preferred → 單一路線更新可預演；若新增有效路線造成選擇歧義，仍需人工指定 Preferred。任何修正都不能覆寫原有路線、手改文字與已發布狀態。

## 6. Decision Registry 生命周期與發布安全

### 6.1 保留 Registry，而不是刪掉它

- `BIO Review Decisions.json` 現階段保留，因 Vanilla Review、共用 Base／Tag 選擇、尚未發布的 Normalized Review、撤銷與重開均可能使用。`normalizedTargets` 是標準化來源額外使用的欄位。
- 正式 BIO 供 V4 使用，V4 Reader **不需要讀 Decision Registry**；但不代表 Review／Generator／Publisher 可以廢除該庫。
- 舊文件盤點快照：約 **3,036,022 bytes**、626 個 Minecraft target 快照、511 個 locked Base、887 個歧義選擇與 3 個撤銷（其中 1 個仍有效）。這是**歷史盤點，不能假定為目前最新數字**。
- 原先上傳的 Registry JSON 快照只有 `schemaVersion`、`revocations`、`targets`；當時尚無 `normalizedTargets`。START／RECALCULATE 後是否出現該欄，應以最新本機檔案為準。
- Publisher 目前對 `BIO Review Decisions.json` **原始 bytes** 做整批指紋。即使修改無關決策，也可能使 Publication SCAN 失效；Review 作業應盡量安排在發布 SCAN 前完成。

### 6.2 既有 BIO 是更新基準，舊內容不可被靜默覆蓋

- `--from-formal` 讀正式 BIO、保留既有 provider routes／Preferred／手工正文／圖文，將新來源配方作**增量候選**。
- 來源消失／改配方時，不能自動刪除既有路線；須人工判斷退役／替換。相同來源的重跑應避免重複新增等價路線。
- 以 material/qty/output 等內容 hash 產生的 recipeId 不可當穩定上游永久鍵；長期可考慮 `provider_id + upstream route key` 與內容指紋分離。
- 未發布人工決策、跨目標 Locked、撤銷／重開、排除理由與指紋，都不等於正式 BIO 的既有文字，需保存。

### 6.3 長期生命周期

**現階段：完整保留 → 後續：活躍決策精簡 + 按批歷史封存。**

必要條件：先備份來源／Registry／工作頁與 SHA；確保沒有遺失自由文字備註；驗證 round-trip／reopen／revoke；只在有 `COMPLETE` 收據、正式檔 hash 驗證與 ARCHIVE 完成後，依明確批次關係移走歷史。**現在不淘汰 Registry。**

## 7. 設備語意與 V1.2 範圍（此輪先不做大規模擴充）

- Enhanced Crafting Table：九格比對；需保留 slots、特殊背包事件與實際扣料。
- Magic Workbench／Armor Forge：繼承 AbstractCraftingTable，需查明格位／扣料語意。
- Smeltery：在庫存中比對並按 Stack 量扣料；未必是 shaped 3×3。
- Ancient Altar：RecipeType callback 建立祭壇配方並由執行端扣料。
- Compressor、Ore Crusher、Grind Stone、Smeltery、Ore Washer：`registerDefaultRecipes(List<ItemStack>)` 的自帶清單是物品註冊以外的額外路線。2026-12-01 起由 `resolveMultiBlockRecipeList` 解析：配對證明取自父類別 `MultiBlockMachine.load()`，清單種子須證明為空，不再使用硬編行號區間。`load()` 本體需由 `SlimefunAst.java` 收進 AST，舊批次的 AST 沒有，`--from-run` 解不出來。
- Ore Washer／Gold Pan：有機率、權重及副產物，不能一律轉確定配方。
- Heated Pressure Chamber／Refinery：必須讀設備端加工 registry；已知特定確定路線可由後續 Resolver 恢復。

後續可排程：P0 確認 35 條 Hook 修正恢復數；P1 三個 pilot 的 Review START → Preview 驗收；P2 補 BATTERY 九格及 Preferred 規則；P3 設備自帶配方與動態路線 Resolver。若任一門檻失敗，回到該階段修正，不為了增加 OK 而猜測。

## 8. 命令速查與資料隔離

```powershell
# Parser（固定來源，前景執行；新批次另立 output）
node 'BIO engine/scripts/ob-cli.cjs' parse --source=slimefun --source-root='參考資料/Slimefun4-source'

# 指定物品審核：先預演，實際啟用時備份現有 Review
$Json = '開發資料/review/parser-runs/slimefun-preview-pilot-20261121-190853-110/Normalized Recipes.json'
node 'BIO engine/scripts/ob-cli.cjs' review start "--normalized=$Json" --target=slimefun:CARBON --dry-run
node 'BIO engine/scripts/ob-cli.cjs' review start "--normalized=$Json" --target=slimefun:CARBON --backup-current
node 'BIO engine/scripts/ob-cli.cjs' review recalculate "--normalized=$Json"

# READY 後，先預演 → 寫 Preview（不能直接發布）
node 'BIO engine/scripts/ob-cli.cjs' preview "--normalized=$Json" --target=slimefun:CARBON
node 'BIO engine/scripts/ob-cli.cjs' preview "--normalized=$Json" --target=slimefun:CARBON --write

# 下一個 pilot：每次仍先確認 Review／草稿保護
node 'BIO engine/scripts/ob-cli.cjs' review start "--normalized=$Json" --target=slimefun:STEEL_INGOT --dry-run
node 'BIO engine/scripts/ob-cli.cjs' review start "--normalized=$Json" --target=slimefun:BATTERY --dry-run

# 測試
node 'BIO engine/scripts/ob-cli.cjs' test
```

**安全註記：**`--backup-current` 前先在 Obsidian 儲存檔案。`review` 與 `preview` 的 `--normalized` 必須指向同一份 JSON；Registry 決策附來源 fingerprint，不要換來源後沿用舊 READY。正式發布仍使用同一個 Publication Manifest，且須 SCAN READY 和使用者明確執行 PUBLISH。

## 9. 來源文件與版本區別

本頁由以下四份文件整合，原文提供完整逐筆紀錄與歷史上下文：

1. [[OB-SF Slimefun4 Java Parser MASTER NOTE]]：V1 架構、AST、安全邊界與原始設計；其「尚未跑真實來源」敘述已被後續實測取代。
2. [[OB-SF Slimefun Java Parser V1.1]]：Phase 0、Constructor、設備端來源證據與 V1.1 **Hook 修正前**覆蓋率。
3. [[OB-SF Slimefun V1 to V1.1 Recipe Regression]]：48 條退出逐筆來源、35 條 hook 回歸、13 條設備語意、18 條新增與 REVIEW 原因分布。
4. [[OB-SF Decision Registry 生命週期與 BIO 更新架構]]：Registry 保留理由、`--from-formal`、Source fingerprint、PUBLISH／ARCHIVE 與長期精簡方案。

**資訊先後原則：**本輪使用者提供的實際測試與 Parser 輸出 > 2026-11-21 工程報告中尚待測的敘述 > 最初的 V1 設計假設。沒有原始 log 支持的完成狀態均保持待驗證。

---

## 附錄 A｜V1 → V1.1（Hook 修正前）48 條退出配方逐筆表

以下原封保留原始回歸報告的逐筆資料。**注意：這些是修正前的對照，不能代表最新 Parser 還缺少哪些配方。**

每列的 ID 預設 `slimefun:`，來源行號皆位於 [SlimefunItemSetup.java](<參考資料/Slimefun4-source/src/main/java/io/github/thebusybiscuit/slimefun4/implementation/setup/SlimefunItemSetup.java>)。材料欄按 V1 的合計材料顯示，無前綴為 Minecraft 物品，`sf:` 為 Slimefun Canonical ID。這是舊版所記錄的數量，設備實際如何扣料見下方證據。V1 產量欄全為 1，V1.1 對應項目是 REVIEW 診斷且無正規化產量。完整格位和空格位置仍可在兩份 AST 與原始 JSON 查閱。

| ID | V1 Recipe ID | 行 | 設備 | V1 材料 | 判定／證據 |
|---|---|---:|---|---|---|
| `PORTABLE_CRAFTER` | `recipe-fe532a05cd7235372813c7b4` | 250 | ENHANCED_CRAFTING_TABLE | book ×1、crafting_table ×1 | 回歸 H1 / `PortableCrafter` |
| `FORTUNE_COOKIE` | `recipe-4ab1ec621565edbea1ab6e57` | 254 | ENHANCED_CRAFTING_TABLE | cookie ×1、paper ×1 | 回歸 H1 / `FortuneCookie` |
| `DIET_COOKIE` | `recipe-7e89072bfc2acaa5378ed949` | 258 | MAGIC_WORKBENCH | cookie ×1、sf:ELYTRA_SCALE ×1 | 回歸 H1 / `DietCookie` |
| `PORTABLE_DUSTBIN` | `recipe-2903b6f6a76150c7b2e2a37f` | 268 | ENHANCED_CRAFTING_TABLE | iron_ingot ×8 | 回歸 H1 / `PortableDustbin` |
| `ENDER_BACKPACK` | `recipe-bc16a22ca56b51c5fccca4e0` | 335 | MAGIC_WORKBENCH | sf:ENDER_LUMP_2 ×4、leather ×4、chest ×1 | 回歸 H1 / `EnderBackpack` |
| `MAGIC_EYE_OF_ENDER` | `recipe-2aa1892fea3ed96e77d994e4` | 355 | MAGIC_WORKBENCH | sf:ENDER_LUMP_2 ×4、ender_pearl ×4、ender_eye ×1 | 回歸 H1 / `MagicEyeOfEnder` |
| `MAGIC_SUGAR` | `recipe-ae00cf657078d1abe2a2d429` | 359 | ENHANCED_CRAFTING_TABLE | sugar ×1、redstone ×1、glowstone_dust ×1 | 回歸 H1 / `MagicSugar` |
| `MONSTER_JERKY` | `recipe-715756d6eca2a60d299df67c` | 363 | ENHANCED_CRAFTING_TABLE | sf:SALT ×1、rotten_flesh ×1 | 回歸 H1 / `MonsterJerky` |
| `MAGICAL_GLASS` | `recipe-f1c4ce84e5f6af75feb74f00` | 394 | MAGIC_WORKBENCH | sf:MAGIC_LUMP_2 ×4、sf:GOLD_DUST ×1、sf:FILLED_FLASK_OF_KNOWLEDGE ×3、glass_pane ×1 | 回歸 H1 / `UnplaceableBlock` |
| `ADVANCED_CIRCUIT_BOARD` | `recipe-d33e10082a4e95700ee47e54` | 402 | ENHANCED_CRAFTING_TABLE | lapis_block ×6、redstone_block ×2、sf:BASIC_CIRCUIT_BOARD ×1 | 回歸 H1 / `UnplaceableBlock` |
| `SIFTED_ORE` | `recipe-fd3be21e9e72ce1aa496a7ca` | 414 | GOLD_PAN | gravel ×1 | 安全排除 M2 |
| `BATTERY` | `recipe-36320591a894f500a233e8ff` | 427 | ENHANCED_CRAFTING_TABLE | redstone ×1、sf:ZINC_INGOT ×2、sf:SULFATE ×2、sf:COPPER_INGOT ×2 | 回歸 H1 / `UnplaceableBlock` |
| `COPPER_DUST` | `recipe-929443115c722b80ae84a1d6` | 564 | ORE_WASHER | sf:SIFTED_ORE ×1 | 安全排除 M1 |
| `TIN_DUST` | `recipe-190deb57a6828e5dfb72ab03` | 568 | ORE_WASHER | sf:SIFTED_ORE ×1 | 安全排除 M1 |
| `SILVER_DUST` | `recipe-10a548270fac430ea7268fc6` | 572 | ORE_WASHER | sf:SIFTED_ORE ×1 | 安全排除 M1 |
| `LEAD_DUST` | `recipe-a9f0ca8e50773cbf1c3b6744` | 576 | ORE_WASHER | sf:SIFTED_ORE ×1 | 安全排除 M1 |
| `ALUMINUM_DUST` | `recipe-644129141bed7b2904eaee9b` | 580 | ORE_WASHER | sf:SIFTED_ORE ×1 | 安全排除 M1 |
| `ZINC_DUST` | `recipe-bfb95b3930557bfa7fc7e8a0` | 584 | ORE_WASHER | sf:SIFTED_ORE ×1 | 安全排除 M1 |
| `MAGNESIUM_DUST` | `recipe-6bc93115133f1ef3a36f95f4` | 588 | ORE_WASHER | sf:SIFTED_ORE ×1 | 安全排除 M1 |
| `CARBON` | `recipe-5cdca9f50fd45402b0d98688` | 624 | COMPRESSOR | coal ×8 | 回歸 H1 / `UnplaceableBlock` |
| `COMPRESSED_CARBON` | `recipe-6a528aaa37c08ccbb2d4887b` | 636 | COMPRESSOR | sf:CARBON ×4 | 回歸 H1 / `UnplaceableBlock` |
| `CARBON_CHUNK` | `recipe-e36c8938779dc7844817b77e` | 640 | ENHANCED_CRAFTING_TABLE | sf:COMPRESSED_CARBON ×8、flint ×1 | 回歸 H1 / `UnplaceableBlock` |
| `STAFF_ELEMENTAL_WATER` | `recipe-600291449240961f514e29f2` | 724 | MAGIC_WORKBENCH | lily_pad ×2、sf:MAGIC_LUMP_2 ×1、sf:STAFF_ELEMENTAL ×2 | 回歸 H1 / `WaterStaff` |
| `STONE_CHUNK` | `recipe-6dba10058da3b57da3fb4c14` | 816 | ORE_WASHER | sf:SIFTED_ORE ×1 | 安全排除 M3 |
| `SOLAR_PANEL` | `recipe-dc7f23ffcf9cb519bde08928` | 824 | ENHANCED_CRAFTING_TABLE | glass ×3、sf:SILICON ×3、sf:FERROSILICON ×3 | 回歸 H1 / `UnplaceableBlock` |
| `SMELTERS_PICKAXE` | `recipe-4d1878bda0f18ff14d2efddf` | 855 | ENHANCED_CRAFTING_TABLE | sf:LAVA_CRYSTAL ×3、sf:FERROSILICON ×2 | 回歸 H1 / `SmeltersPickaxe` |
| `SALT` | `recipe-c794b0ff9b04d2b2fa9dd150` | 959 | ORE_WASHER | sand ×2 | 安全排除 M4 |
| `PURE_ORE_CLUSTER` | `recipe-043bc10a7337fbb7a9754ebf` | 1010 | ORE_WASHER | sf:PULVERIZED_ORE ×1 | 安全排除 M5 |
| `PICKAXE_OF_CONTAINMENT` | `recipe-fc15940a2b09f62be6a385f2` | 1072 | MAGIC_WORKBENCH | sf:FERROSILICON ×3、sf:GILDED_IRON ×2 | 回歸 H1 / `PickaxeOfContainment` |
| `MAGNET` | `recipe-5c1e65a912244c5aa47e2916` | 1164 | SMELTERY | sf:NICKEL_INGOT ×1、sf:ALUMINUM_DUST ×1、sf:IRON_DUST ×1、sf:COBALT_INGOT ×1 | 回歸 H1 / `UnplaceableBlock` |
| `NECROTIC_SKULL` | `recipe-0350396f41fcaf75ea7a2ea6` | 1176 | MAGIC_WORKBENCH | sf:MAGIC_LUMP_3 ×4、wither_skeleton_skull ×1 | 回歸 H1 / `UnplaceableBlock` |
| `SEISMIC_AXE` | `recipe-9954be1e1b7c507823892cd7` | 1233 | MAGIC_WORKBENCH | sf:HARDENED_METAL_INGOT ×3、sf:STAFF_ELEMENTAL ×2 | 回歸 H1 / `SeismicAxe` |
| `ELECTRO_MAGNET` | `recipe-23f2cbfac55c60a89738c365` | 1379 | ENHANCED_CRAFTING_TABLE | sf:NICKEL_INGOT ×1、sf:MAGNET ×1、sf:COBALT_INGOT ×1、sf:BATTERY ×1 | 回歸 H1 / `UnplaceableBlock` |
| `ELECTRIC_MOTOR` | `recipe-f29152428b752e7c81af975b` | 1383 | ENHANCED_CRAFTING_TABLE | sf:COPPER_WIRE ×6、sf:ELECTRO_MAGNET ×1 | 回歸 H1 / `UnplaceableBlock` |
| `HEATING_COIL` | `recipe-fa7b85793d41f2f71fc00db2` | 1387 | ENHANCED_CRAFTING_TABLE | sf:COPPER_WIRE ×8、sf:ELECTRIC_MOTOR ×1 | 回歸 H1 / `UnplaceableBlock` |
| `ICY_BOW` | `recipe-28edcfedb61175e8be3e6775` | 1408 | MAGIC_WORKBENCH | stick ×2、ice ×2、sf:STAFF_ELEMENTAL_WATER ×1、packed_ice ×1 | 回歸 H2 / `IcyBow` |
| `TOME_OF_KNOWLEDGE_SHARING` | `recipe-6df17bd157f93d8c3dcabc7e` | 1412 | MAGIC_WORKBENCH | feather ×1、ink_sac ×1、sf:MAGICAL_BOOK_COVER ×1、glass_bottle ×1、writable_book ×1 | 回歸 H1 / `KnowledgeTome` |
| `COOLING_UNIT` | `recipe-39b95629f5fafe0f244c88a7` | 1537 | ENHANCED_CRAFTING_TABLE | ice ×6、sf:ALUMINUM_INGOT ×2、sf:ELECTRIC_MOTOR ×1 | 回歸 H1 / `UnplaceableBlock` |
| `MAGNESIUM_SALT` | `recipe-4288c903d2e1f863d56be80a` | 1813 | HEATED_PRESSURE_CHAMBER | sf:MAGNESIUM_DUST ×1、sf:SALT ×1 | 安全排除 M7 |
| `MULTIMETER` | `recipe-a6453378f4eda3057986dca9` | 1872 | ENHANCED_CRAFTING_TABLE | sf:COPPER_INGOT ×2、sf:REDSTONE_ALLOY ×1、sf:GOLD_6K ×1 | 回歸 H1 / `Multimeter` |
| `ANDROID_MEMORY_CORE` | `recipe-e20e37e3c93b83b97c38d71c` | 1881 | ENHANCED_CRAFTING_TABLE | sf:BRASS_INGOT ×4、orange_stained_glass ×2、sf:POWER_CRYSTAL ×2、sf:TIN_DUST ×1 | 回歸 H1 / `UnplaceableBlock` |
| `GPS_CONTROL_PANEL` | `recipe-2554dae4e6d40efacded6213` | 1945 | ENHANCED_CRAFTING_TABLE | sf:ELECTRO_MAGNET ×1、sf:COBALT_INGOT ×2、sf:ADVANCED_CIRCUIT_BOARD ×1、sf:ALUMINUM_BRASS_INGOT ×3 | 回歸 H1 / `GPSControlPanel` |
| `GPS_MARKER_TOOL` | `recipe-0d6da5e4641bf79ea5a9553e` | 1949 | ENHANCED_CRAFTING_TABLE | sf:ELECTRO_MAGNET ×1、lapis_lazuli ×2、sf:BASIC_CIRCUIT_BOARD ×1、redstone ×2、sf:REDSTONE_ALLOY ×1 | 回歸 H1 / `GPSMarkerTool` |
| `GPS_GEO_SCANNER` | `recipe-6a6c8147cc9c289a47b80523` | 2223 | ENHANCED_CRAFTING_TABLE | sf:ELECTRO_MAGNET ×3、sf:STEEL_INGOT ×2、sf:ELECTRIC_MOTOR ×1 | 回歸 H1 / `GEOScanner` |
| `PORTABLE_GEO_SCANNER` | `recipe-8f15f60d2ae961751320a47e` | 2227 | ENHANCED_CRAFTING_TABLE | sf:ELECTRO_MAGNET ×2、compass ×1、sf:STEEL_INGOT ×2、sf:GPS_MARKER_TOOL ×1、sf:SOLDER_INGOT ×2、sf:ELECTRIC_MOTOR ×1 | 回歸 H1 / `PortableGEOScanner` |
| `BUCKET_OF_FUEL` | `recipe-f6b65ed371abd5745159cdbd` | 2249 | REFINERY | sf:BUCKET_OF_OIL ×1 | 安全排除 M6 |
| `GPS_TELEPORTATION_MATRIX` | `recipe-f456bcaab559a51409f402a6` | 2287 | ENHANCED_CRAFTING_TABLE | sf:GPS_TELEPORTER_PYLON ×4、sf:REINFORCED_ALLOY_INGOT ×2、sf:ELECTRO_MAGNET ×2、sf:GPS_CONTROL_PANEL ×1 | 回歸 H1 / `Teleporter` |
| `TAPE_MEASURE` | `recipe-038fedd290f5b682e48d4e50` | 2636 | ENHANCED_CRAFTING_TABLE | sf:SILICON ×3、yellow_dye ×4、string ×1、sf:GILDED_IRON ×1 | 回歸 H1 / `TapeMeasure` |


## 附錄 B｜V1.1（Hook 修正前）18 條新增配方

同樣僅作歷史差異基準；不是最新 batch 的統計。

均為 REVIEW，尚未全面驗證設備扣料與執行時條件。來源檔案同上。

| ID | Recipe ID | 行 | 設備 | 登記產量 |
|---|---|---:|---|---:|
| `KELP_COOKIE` | `recipe-0a48a05ab8491a072851a402` | 296 | ENHANCED_CRAFTING_TABLE | 2 |
| `MAGIC_LUMP_1` | `recipe-b152b13c1843ce98a3ae00f1` | 309 | GRIND_STONE | 2 |
| `ENDER_LUMP_1` | `recipe-2b9a2fb0675f20c9efa3e0b0` | 322 | GRIND_STONE | 2 |
| `REINFORCED_CLOTH` | `recipe-8bacba51b803c91d0dc0d2ab` | 980 | ENHANCED_CRAFTING_TABLE | 2 |
| `CLOTH` | `recipe-3ed309043bdf8b2a82f0112b` | 1034 | ENHANCED_CRAFTING_TABLE | 8 |
| `CHRISTMAS_COOKIE` | `recipe-3c73c09446e3f60b12ee039b` | 1449 | ENHANCED_CRAFTING_TABLE | 16 |
| `CHRISTMAS_FRUIT_CAKE` | `recipe-3fe9569c9b23a9ab6f5256fa` | 1454 | ENHANCED_CRAFTING_TABLE | 4 |
| `CHRISTMAS_APPLE_PIE` | `recipe-7c3da46614ef306db35da5b4` | 1459 | ENHANCED_CRAFTING_TABLE | 2 |
| `CHRISTMAS_CAKE` | `recipe-b29007b4057115f3a216395b` | 1468 | ENHANCED_CRAFTING_TABLE | 4 |
| `CHRISTMAS_CARAMEL` | `recipe-f00f68258885daa796421c9d` | 1473 | SMELTERY | 4 |
| `CHRISTMAS_CARAMEL_APPLE` | `recipe-2986c30fa279c54cf2dd3bfa` | 1478 | ENHANCED_CRAFTING_TABLE | 2 |
| `CHRISTMAS_CHOCOLATE_APPLE` | `recipe-8a8df0b22ed50c9718320520` | 1483 | ENHANCED_CRAFTING_TABLE | 2 |
| `CARROT_PIE` | `recipe-ce341a01ad04e9b1b355bade` | 1504 | ENHANCED_CRAFTING_TABLE | 2 |
| `EASTER_APPLE_PIE` | `recipe-b7650f53f94571f7c14a958a` | 1509 | ENHANCED_CRAFTING_TABLE | 2 |
| `HARDENED_GLASS` | `recipe-0cbaec6fbacee7a1f9fbdf6e` | 1532 | ENHANCED_CRAFTING_TABLE | 16 |
| `WITHER_PROOF_OBSIDIAN` | `recipe-a8e0bb605b0e6afe2c4c1f9f` | 1545 | ENHANCED_CRAFTING_TABLE | 4 |
| `DUCT_TAPE` | `recipe-aef617d207c4aead1ac0b447` | 1568 | ENHANCED_CRAFTING_TABLE | 2 |
| `WITHER_PROOF_GLASS` | `recipe-2eea1ccd03026130c1a92d47` | 2218 | ENHANCED_CRAFTING_TABLE | 4 |
# SF5 Runtime Semantics 接續驗收（2026-12-03）

目前分支 `feat/sf5-runtime-semantics` 沿用 PR #13 電爐 Runtime Proof、Registry V1 來源驗證及 Structured Diff retain gate。

- `verifyProcessingRows` 以同一個批次介面核對設備、來源類別、啟用狀態、唯一投入、完整有序產物與數量、速度及整數處理刻。報告新增 `multiOutputEvidence`，保留來源及 JSON Pointer。
- 現有快照中的水桶及岩漿桶路線，在三台 Freezer 共六筆完整多產物均已核對。這是註冊清單的完整堆疊與時間證明。實際槽位阻擋、耗能及執行結果仍需操作層證據。
- `use-vanilla-ratios=false` 快照中的 true 分支保留 pending，報告另標為 `Not Applicable In Snapshot`。
- 配方保留基準為 530 items、1,654 recipes、161 unresolved、15 pending、0 missing names。

## 多產物下游契約

現行 Normalized 以所屬 item 和 `output` 表示主產物，`byproducts` 表示共同副產物，`chance` 表示有理數機率。`normalized-source.cjs` 校驗此結構；`normalized-bio-generator.cjs` 產生副產物與機率標記並重新讀取驗證；`bio_reader_v4.js` 將產物語義納入 route identity；`bio-publication.cjs` 保存副產物標記。`normalized-pipeline.test.cjs` 與 `bio-reader-v4.test.cjs` 已覆蓋契約及負向案例。

仍須決定 Freezer 主產物與空桶回收的映射，並讓 Runtime Proof 比對同時讀取主產物與副產物。現階段六筆完整輸出保存於證據欄位。尚未將其新增為可發布路線。

## Phase D 批次候選與來源歸因

沿用既有 `audit.json` 的 PostSetup 投影結果：靜態 159、執行期 303、保留 157、runtime-only 146、normalized-only 2、修改 0、重複 0，另排除 134 筆不適用投影的紀錄。146 是限定 PostSetup 設備集合的單堆疊投影差異；Registry 全域的 138 筆 `no-verified-static-match` 採不同集合及身分比較。

Phase D 明確排除 stack metadata、實際執行語義、處理刻與逐呼叫來源。146 筆目前均為候選，不能由此投影提升為正式配方。既有來源只能證明最終註冊清單，逐呼叫歸因仍為 BLOCKED，需最小 Registration Trace。

## Conditional Subclass 與最小實機證據

現有證明器要求覆寫的註冊流程具有無條件父類委派。26 筆子類別已觀測全域啟用；靜態條件委派仍需建構期能量設定、有效設定覆寫與可提前退出分支的完整證明。現階段保留拒絕條件。這部分尚未新增解出的路線。

1. Freezer true：沿用 Registry Exporter V1，僅在隔離測試服將三台設備的有效 `use-vanilla-ratios` 改為 true，啟動刷新後採集，保留三台有效設定、所有輸入／完整輸出及 ticks、SF5 JAR 雜湊和啟動日誌。現有 false 快照保留。
2. OreWasher：固定來源證明三種互動分支、粉末候選與亂數規則，現場記錄實際消耗與完整共同產物，另保存 displayRecipes／multiblockRegistrations。有限次樣本不能獨立證明 1/9 機率。
3. PostSetup Trace：針對剩餘五個來源呼叫，在啟動註冊時記錄來源方法／行、目標設備、完整 inputs／outputs、ticks、呼叫序列及啟動階段。用最終 Registry 核對完整性及重複次數。
4. Conditional Subclass：先補靜態條件求值；只有無法從建構及設定證明的設備追加行為探針，保存入口、有效設定、委派與拒絕結果。

永久 Fixture 測試只驗證比較器契約；真實六筆 Freezer 結果來自已還原 Runtime Snapshot。CI 沿用既有 `tests/**/*.test.cjs` 探索，無需伺服器、JAR 或本機證據。

## 2026-12-04 P4 靜態接續分析

沿用 Phase D 的 146 筆投影候選，按設備批次分組為三台 Electric Ore Grinder 各 44（合計 132）、三台 Ingot Factory 各 1、Ingot Pulverizer 1、兩台 Electric Smeltery 各 5（合計 10）。這些仍是欠缺逐呼叫來源的候選，不新增正式配方。Trace 優先覆蓋研磨轉發及共用 dispatch sink，並逐筆比對完整 stack 與 ticks。

既有 AST 的 PostSetup 呼叫位置為 290、337、338、340、352；340 的 inputs 使用 toArray，352 以 seconds/input/output 動態參數呼叫 registerRecipe。AContainer.register:226 的 super.register:246 與 AGenerator.register:267 的 super.register:282 均標為 conditional，delegatesToSuper=false。方法 AST 未保留完整 guard／return 流程樹，因此條件委派證明必須先擴充 AST 結構與反例，不能只以有效設定值或已啟用註冊推論委派必達。

Freezer true 與 OreWasher 的最小實機採集要求沿用前節，不重建現有 false 快照或既有機率研究。

### 下一輪最小證據與驗收門檻

| 項目 | 既有證據可回答 | 仍需補齊 | 批次驗收方式 |
| --- | --- | --- | --- |
| Freezer true | false 設定、三台完整共同產物及 ticks 已有真實證據 | 同版本測試服三台 true 有效設定與刷新後清單 | 重用 Registry V1；核對 9 ice → 1 packed ice、9 packed ice → 1 blue ice，完整產物及速度換算 ticks，原路線保留 |
| OreWasher | 顯示清單與 multiblock 註冊已保存，既有研究記錄九種粉末與保證石塊 | 實際互動分支、消耗與完整共同產物、有效設定；原始碼機率規則與版本對照 | 每個分支保存輸入／輸出槽前後及結果；有限實測只證明分支行為，不能單獨證明 1/9 機率 |
| PostSetup | 146 筆候選已有穩定投影與 JSON Pointer，五個 callsite 已定位 | 啟動註冊時 caller chain、callsite、機器、完整 stacks、seconds／ticks、順序及啟動階段 | 只針對五個來源與共用 sink，於註冊前啟用 Trace；與最終 Registry 按完整內容和重複次數對帳 |
| Conditional Subclass | 26 個註冊已觀測，conditional super 呼叫位置已定位 | guard／return AST、建構與設定來源、可能提前離開的反例 | 先做靜態控制流程與配置證明，拒絕缺少結構的舊 AST；只對仍不確定的設備追加行為探針 |

若需要完整 Java 來源，預定位置仍為 `參考資料/Slimefun5-source`，版本固定 `3d284a62778991708f69274e4830c464e4aa8589`。原始 Runtime Snapshot 不重建。任何新增 Trace 都須保存原始 JAR／class 來源雜湊及採集條件，且不能只由「執行期存在」推論可發布語義。路線新增前維持既有 Structured Diff retain gate，並驗證 Review、Generator、V4 與 Publication 的完整產物語義。

Freezer true／false 分別保留快照及設定上下文，不混合為同一伺服器的有效設定。既有 false 基線與 Recipe IDs 保留門檻不變；true 採集先作獨立 Proof，待設定上下文契約確認後才評估納入路線。

### 2026-12-04 P4.1 控制流程第一增量

Java AST 新增 `controlFlowVersion=1` 與方法 `controlFlow`，保存 block、if guard、return、throw、expression、empty；其餘語法明確為 unsupported。沿用原有 recipe mutation survey 與 neutral-member 門檻，新增共用 `sf5_control_flow.js`，對布林常數／布林參數 guard 的可達路徑證明恰好一次、原參數順序的 super 委派。未知 guard、提前 return／throw、迴圈、參數改寫、不完整結構與遍歷預算耗盡皆拒絕。舊 AST 不得用缺失的結構推論條件委派；既有無條件證明仍沿用。

永久回歸包含真正 Java AST 產生端到端測試、兩分支委派、缺一分支、重複呼叫、提前返回、未知 guard、舊 AST、畸形節點與預算界線，沿用既有 Node CI 探索命令。隔離負向控制移除單次委派門檻時回歸確實失敗。Fixture 證明的是靜態證明器契約，不能宣稱真實 Minecraft 行為驗收。26 筆真實條件診斷仍保留，未以 Registry 啟用狀態替代行為證明。完整重播沿用已還原 AST／Runtime 證據；不是新來源 AST 或新實機快照。

### P4.2 Trace 離線對帳契約與採集阻塞

`BIO engine/scripts/lib/sf5-registration-trace.cjs` 的 `reconcileRegistrationTrace(trace, registryBytes, context)` 接收 Registry 原始 Buffer，重用 V1 來源與 ItemStack 驗證；以 SHA-256 綁定原始快照、SF5 JAR／source commit 與經審查的 instrumentation hash。context.sourceAnchors 必須來自已審查來源，不能直接採信 Trace 自述。Trace schemaVersion=1，phase=startup-postsetup；每個 event 保存連續 sequence、phase、來源 file/method/line、callerChain、machineId、完整 inputs／outputs 與整數 ticks。machineIds 使用 Registry 原始 ID，不加 slimefun: 前綴。

對帳按設備、完整有序 stacks（material、amount、plain、slimefunId、bytes）及 ticks 消耗 Registry 多重集合中的一筆；重複內容不得共用同一 Pointer。少 Trace、多 Trace、缺共同產物、產物順序、數量、ticks 或 metadata 差異均不完整。範圍內尚未歸因的 Registry rows 明列於 unattributedRegistryRows，不能把五個 PostSetup 來源的部分覆蓋誤稱整台設備完整覆蓋。complete 僅代表所宣告範圍的離線內容與次數對帳，不證明採集器真實性、實際加工或配方可發布性；輸出 changes 永遠空，不接入正式配方提升流程。

`tests/fixtures/sf5-registration-trace.cjs` 明確為精簡合成資料，AQID metadata 為占位資料；來源 anchor 參照既有 PostSetup:352 定位，並非偽裝實機採集。新增正常、重複／缺漏／內容邊界、來源／生命週期拒絕三組永久測試。隔離負向控制故意忽略 bytes 時測試確實失敗，完整保存於 p4-trace-negative-20261204-133905-173。

目前不存在完整 `參考資料/Slimefun5-source` checkout，不能以已還原但欠缺 guard 的 AST 重新推論真實條件。Parser sourceProfiles 明定來源 Slimefun5/Slimefun5、commit 3d284a62778991708f69274e4830c464e4aa8589、prefix `core/src/main/java`。已用 GitHub CLI 從此固定 commit 取回最小三檔：`io/github/thebusybiscuit/slimefun5/implementation/setup/PostSetup.java`、`me/mrCookieSlime/Slimefun/Objects/SlimefunItem/abstractItems/AContainer.java` 與同目錄 `AGenerator.java`。節錄及 Git blob／SHA-256 保存在 `開發資料/source-excerpts/sf5-20261204-134500-966/provenance.json`，未重建 Runtime Snapshot、未建立 Worktree、未將第三方來源加入版本控制。這三檔不再列為缺失／權限阻塞；完整建構與設定來源證明仍待接續。Trace Collector 仍未實作／部署，也尚無真實 Trace 可供 146 筆候選逐筆歸因。

新 AST 對三檔來源節錄驗證成功，證據 `開發資料/logs/p4-source-flow-20261204-134550-257/`：AContainer.register:226 保存四個 if 區塊、AGenerator.register:267 保存三個，兩者 delegatesToSuper=false；不是修改基線 AST 或將片段拼成完整證明。AContainer 委派 guard 為 capacity>0、energyConsumption>0、speed>0；AGenerator 為 capacity>=0、energyProduction>0。PostSetup 會排序研磨來源及最終熔爐配方，因此 Trace 保存呼叫順序，而最終對帳採完整內容多重集合，不要求最終 Registry 順序與註冊序列相同。

採集時沿用 Registry Exporter V1，不重建另一套 Snapshot：經來源審查後僅在五個已定位 callsite 及共用處理註冊 sink 記錄實際動態參數，保留完整 caller chain；在註冊之前啟用，完整保存啟動／refresh 階段，刷新清單或移除操作需另行明確記錄，不能把被覆寫的歷史呼叫直接當作最終有效註冊。最終匯出 Registry 後再綁定原始檔雜湊、批次對帳與列出未歸因列。這需要另外的測試服操作授權及來源／採集器驗證，本輪不修改外部伺服器。

本輪可驗收增量 PR #21：https://github.com/GammaHH/OB-SF/pull/21 。提交 067a55f99a4414d466d4400bdcfd95a225e9ac76 的 CI Node 421/421、Python 29 通過，9 項新增永久回歸已實際執行，Run：https://github.com/GammaHH/OB-SF/actions/runs/47276397079 。Parser 530／1654／161／15／0，配方零變動，六筆既有 Freezer false 完整共同產物仍 Runtime Verified。這些是本輪靜態證明器／離線 Trace 契約的驗收，不宣稱 P4 全部完成。文件收尾的新 SHA 須另核對其 CI，最終結果見 PR。

### 2026-12-04 統一 SF5 Runtime Probe 實作

PR #21 已由使用者合併；本輪基準為 7ff3999a87e9bcfd8eff49ff8518fc9451e724f6，沿用 feat/sf5-runtime-semantics-v2。實作放在既有 `scripts/java/sf5-registry`：Registry Exporter V1 保留原命令與 Snapshot V1，Agent 啟用時同一匯出入口改寫為帶 Manifest 的 Bundle，並於 ServerLoad 後延遲 40 ticks 自動採集一次。失敗會明確記錄，不以無限重試掩蓋啟動未完成。

`RuntimeProbeAgent` 使用 JDK 25 正式 Class-File API，在 premain 登記 transformer；若目標已載入或 SF5 JAR 雜湊未知，拒絕啟用。使用目標 ClassLoader 的 resource-based hierarchy resolver，不提前初始化 SF5 類別。API 依據：[ClassHierarchyResolver](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/lang/classfile/ClassHierarchyResolver.html)。不使用反編譯器、ASM 額外依賴或修改原始 SF5 JAR。Agent／Hooks／Exporter 共三個小型交付 JAR，維持既有 Exporter 架構。

- PostSetup：攔截 `AContainer.registerRecipe(MachineRecipe)` 正常返回，保存速度換算後的實際 ticks、完整有序 inputs／outputs／數量／serialized bytes、呼叫序列與時間。保存有來源位置的 callerChain，以及保留 hidden／reflection／native／未知行號資訊的 rawCallerChain。五個既有 callsite 290／337／338／340／352 由 caller chain 歸因，重用 PR #21 多重集合對帳。ServerLoad 前後階段與初始採集窗口分別記錄；窗口在第一份有效 Registry 採集後封存，晚到的註冊另列，不冒充初始證據。
- Conditional：對 AContainer、AGenerator、LimitedUseItem、GEOMiner、AbstractAutoCrafter 及父類 SlimefunItem 註冊入口採集。記錄真正分支指令消耗的整數／參考值比較、來源行、實際 branchTaken、super 進入／正常返回、register 返回／明確 throw。未完成呼叫維持 Incomplete；未知例外不推論成功。`probe-targets.json` 精簡保存既有 26 筆診斷及所屬父類，報告逐 ID 列出觀測與有效 runtimeConfiguration，不憑 Registry 啟用狀態推論委派。
- Freezer：攔截原始 tick 的前後庫存、可用的 operation progress／ticks／完整 results；不直接執行 tick。true／false 使用不同 VM session 與 context，驗證三台有效 use-vanilla-ratios 均符合指定上下文，不混合路線。
- OreWasher：攔截原始 onInteract、getRandomDust，以及其原本 nextInt 呼叫的 bound／index，不追加亂數呼叫。保存 dispenser 與鄰接庫存前後、保證／隨機結果的原始觀察、legacyMode 及完整隨機候選清單。sample 只標為觀察，不能證明精確機率；來源規則另外綁定固定版本，未直接發布機率路線。
- Player Interaction：在 Bukkit／Paper callEvent 外圍記錄真正經過事件 dispatch 的 before／after、player UUID 與 interactionId，關聯原 handler／machine execution。直接呼叫方法只產生 Machine Execution。Bukkit 事件也可能由插件合成，因此 networkOriginVerified 固定 false；真實玩家操作仍需集中 SOP／玩家確認，不將測試指令或 Fixture 冒充封包來源證明。

Bundle 為 registry.json、instrumentation.json、最後寫出的 manifest.json。自動保存 SF5 commit／JAR SHA-256、Agent 與 Hooks SHA-256、JDK、啟動 session、時間、有效設定及插件版本／JAR inventory；Manifest 核對檔案大小與 SHA-256。拒絕覆寫、路徑跳脫、未知檔案、symlink、缺檔、損毀、截斷、capture-error、不正確層級及混合 Freezer 設定。最多保留 50,000 個事件；達上限標為 truncated，不能驗收為完整。`verify-sf5-runtime-probe.cjs` 重用 Registry V1 與 Registration Trace 對帳器；所有輸出 recipePromotionAllowed=false，剩餘配方證明必須另行審查。

CI 使用精簡 Java API Fixture，不依賴 Minecraft、絕對路徑或未提交的 libraries。Fixture 是合成類別與庫存，不是真實 Bukkit／Minecraft 行為。永久測試實際編譯、封裝、啟動 JVM Agent，驗證分支、提前返回、throw、完整註冊產物與 ticks、事件層級、Bundle 寫出與完整性；原 PR regression 僅新增 Node job 的 JDK 25 安裝，仍用原本遞迴測試指令。

#### 測試服與最少人工操作 SOP

使用者提供的隔離服為 `C:/Users/Owner/Desktop/遊戲相關/SlimeFun5`。初版建置時代理僅唯讀確認 Paper API 26.1.2.build.74、JDK25 與三台 Freezer false；其後使用者自行部署並提供首份真實 Bundle，見下節。本輪實機操作由使用者執行，代理不部署、不啟動、不改設定或遊戲世界。當前 SF5 JAR `ba24c1eb2a5b148c4387457fa4dcfc710e48b0a9281cf5868715a3fa8807c4fc` 已逐 ZIP entry 對照舊來源證明：所有 class 相同，唯一差異 languages/zh-TW/messages.yml；完整稽核 `開發資料/logs/probe-jar-source-20261204-182202-333/audit.json`，精簡摘要納入 Fixture。只增加此精確雜湊，未知 JAR 仍拒絕。

1. 本輪建置 `開發資料/probe-builds/pr26-review-c1eae6a0-4774-484c-9d47-0684f6d32ed8`，三個JAR的SHA在其artifacts.json。十類真實Classfile、各設備方法ABI與淘洗四個必要callsite均已預檢；實際JAR採shaded Dough路徑，已明確匹配。這次沿用並更新既有Agent／Hooks／Exporter三個JAR：Exporter新增captureTrigger，區分啟動自動匯出與console手動匯出。下列命令只供使用者在PowerShell 7執行，代理不得部署／啟動／修改設定。保留既有Bundle、start.bat與SF5 JAR。

```powershell
Set-Location -LiteralPath 'D:\OB-SF-Codex'
$serverRoot = 'C:\Users\Owner\Desktop\遊戲相關\SlimeFun5'
$javaExe = 'C:\Program Files\Eclipse Adoptium\jdk-25.0.5.10002-hotspot\bin\java.exe'
$agentDir = Join-Path $serverRoot 'obsf-runtime-probe'
$probeBuild = Join-Path $PWD '開發資料/probe-builds/pr26-review-c1eae6a0-4774-484c-9d47-0684f6d32ed8'
$artifacts = (Get-Content -LiteralPath (Join-Path $probeBuild 'artifacts.json') -Raw | ConvertFrom-Json).artifacts
if ($PSVersionTable.PSVersion.Major -lt 7) { throw '請使用 PowerShell 7' }
function Assert-TestServerStopped {
    $running = @(Get-CimInstance Win32_Process -Filter "Name='java.exe'" -ErrorAction Stop | Where-Object {
        !$_.CommandLine -or $_.CommandLine -like "*$serverRoot*" -or $_.CommandLine -match 'paper\.jar'
    })
    $portMatch = Select-String -LiteralPath (Join-Path $serverRoot 'server.properties') -Pattern '^server-port=(\d+)$'
    if ($portMatch.Count -ne 1) { throw '無法唯一識別 server-port' }
    $port = [int]$portMatch.Matches[0].Groups[1].Value
    $portErrors = $null
    $listener = @(Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue -ErrorVariable portErrors)
    if (@($portErrors | Where-Object { $_.CategoryInfo.Category -ne 'ObjectNotFound' }).Count) { throw '無法確認監聽狀態；停止' }
    if ($running.Count -or $listener.Count) { throw '已有Java測試服或連接埠監聽；請先正常stop，禁止重複啟動' }
}
Assert-TestServerStopped
$backup = Join-Path $agentDir ('backup-p4-' + [guid]::NewGuid().ToString())
New-Item -ItemType Directory -Path $backup -ErrorAction Stop | Out-Null
$deploymentTargets = @{
    'runtime-probe-agent.jar' = Join-Path $agentDir 'runtime-probe-agent.jar'
    'probe-hooks.jar' = Join-Path $agentDir 'probe-hooks.jar'
    'ObsfSf5Registry.jar' = Join-Path $serverRoot 'plugins/ObsfSf5Registry.jar'
}
foreach ($name in $deploymentTargets.Keys) {
    $source = Join-Path $probeBuild $name
    if ((Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash.ToLowerInvariant() -ne $artifacts.$name.sha256) { throw "建置產物SHA不符：$name" }
    $target = $deploymentTargets[$name]
    Copy-Item -LiteralPath $target -Destination (Join-Path $backup $name) -ErrorAction Stop
    Copy-Item -LiteralPath $source -Destination $target -Force -ErrorAction Stop
    if ((Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash.ToLowerInvariant() -ne $artifacts.$name.sha256) { throw "部署SHA不符：$name" }
}
"JAR備份：$backup"
function Set-FreezerRatios([bool]$Enabled) {
    Assert-TestServerStopped
    $file = Join-Path $serverRoot 'plugins/Slimefun/Items.yml'
    $text = [IO.File]::ReadAllText($file)
    $sections = [regex]::new('(?ms)^FREEZER(?:_[23])?:\r?\n.*?(?=^\S|\z)')
    $setting = [regex]::new('(?m)^(  use-vanilla-ratios: )(true|false)(\r?)$')
    $matches = $sections.Matches($text)
    if ($matches.Count -ne 3 -or @($matches | Where-Object { $setting.Matches($_.Value).Count -ne 1 }).Count) { throw '三台Freezer設定結構不符；未寫入' }
    $ratio = $Enabled.ToString().ToLowerInvariant()
    $replacement = '${1}' + $ratio + '${3}'
    $next = $sections.Replace($text, [System.Text.RegularExpressions.MatchEvaluator]{ param($m) $setting.Replace($m.Value, $replacement) })
    if ($next -ne $text) {
        Copy-Item -LiteralPath $file -Destination ($file + '.p4-' + [guid]::NewGuid().ToString() + '.bak') -ErrorAction Stop
        [IO.File]::WriteAllText($file, $next, [Text.UTF8Encoding]::new($false))
    }
}
function Start-P4Session([ValidateSet('false','true')][string]$Ratio) {
    Assert-TestServerStopped
    $output = Join-Path $PWD ('開發資料/logs/p4-live-' + $Ratio + '-' + [guid]::NewGuid().ToString())
    $exitCode = $null; $completed = $false
    & 'C:\Program Files\nodejs\node.exe' 'BIO engine/scripts/run-sf5-runtime-probe.cjs' "--java=$javaExe" "--server-root=$serverRoot" "--agent-dir=$agentDir" "--context=freezer-$Ratio" '--capture-scope=p4-targets' '--sf5-sha256=ba24c1eb2a5b148c4387457fa4dcfc710e48b0a9281cf5868715a3fa8807c4fc' "--output=$output"
    $completed = $true; $exitCode = $LASTEXITCODE
    "Completed=$completed ExitCode=$exitCode Logs=$output"
    if ($exitCode -ne 0) { throw 'Launcher未正常結束；保留日誌，先處理失敗' }
}
Set-FreezerRatios $false
Start-P4Session 'false'
```

2. false操作完成後在伺服器console正常stop，回到同一PowerShell視窗，再執行第二輪。不能reload或同一VM混設定。true輪stop後只恢復三個設定值，不整份覆蓋其他設定。

```powershell
Set-FreezerRatios $true
Start-P4Session 'true'
# 第二輪輸入stop並正常返回後：
Set-FreezerRatios $false
```

原先 Start-Process 將兩個輸出重導向後隱藏互動主控台，不能作為可用的互動採集 SOP。現在由前景 Node launcher 同時轉送 stdin 與即時 stdout／stderr，另存 server.stdin.log、server.stdout.log、server.stderr.log 及 process.json。保留 ConsoleCommandSender 限制，直接在可見主控台輸入 obsfsf5registry／stop；Ctrl+C 轉送正常 stop，不自動重啟。採 plain input，停用進階 JLine／ANSI，依據 [TerminalConsoleAppender 官方選項](https://github.com/Minecrell/TerminalConsoleAppender#supported-environments)。目前只有 fake-child 離線互動／日誌／中斷測試通過，未重啟 Minecraft 驗證。

3. 自動啟動Bundle成功後，先在console輸入 `obsfsf5registry` 驗收stdin及手動匯出；用下方startup驗證閘門確認四類設備instrumented／retained後才進遊戲，缺一項就先停止，不做無效操作。每輪記錄session、玩家、設備座標、順序、庫存前後及操作時間；單人、停用物流、只載入待驗設備，每次只放該案材料，等自然加工結束並清空產物後換下一案。保持電動機器供電；ticks以Registry／operation核對，不把牆鐘秒數當ticks。false輪集中Freezer、傳統ORE_WASHER、電動ELECTRIC_DUST_WASHER、自動淘洗機四類；true輪只重做Freezer設定相依案例。

| 設備／輪次與有效設定 | 單次投入（每台獨立操作） | 成功觀察 | 拒絕／邊界觀察 |
|---|---|---|---|
| FREEZER、FREEZER_2、FREEZER_3，false | water_bucket×1；另案lava_bucket×1 | 分別消耗1桶，完整得到bucket×1+ice×1／bucket×1+obsidian×1；核對三台各自ticks | 每台用water_bucket×1，輸出槽先塞滿無法合併的物品：未開始加工、投入不被消耗、沒有部分輸出；清空後再成功 |
| 同三台，false | ice×1；另案packed_ice×1 | packed_ice×1／blue_ice×1 | 無電時另用ice×1觀察operation與庫存，不把無電等待當配方不成立 |
| 三台true，各自獨立Registry；僅FREEZER做代表加工 | 三台Registry核對ice×9／packed_ice×9及完整輸出、ticks；FREEZER先放ice×8，再補1 | 8不足時不消耗，補至9後packed_ice×1；true設定上下文獨立 | 不重複三台bucket共同產物／阻塞加工：固定Freezer只有registerDefaultRecipes讀取設定，tick／findNextRecipe／消耗／交付皆繼承同一AContainer；保留此代表案檢驗有效數量門檻，不能把Registry叫實機加工 |
| ORE_WASHER，只在false輪；保持原legacyMode並記錄 | SIFTED_ORE×1，至少預留兩個空槽 | 消耗1、九種粉末池之一×1，以及STONE_CHUNK×1；逐件核對實際入庫 | 封住dispenser與所有可用鄰接輸出庫存再放1份：投入不減、產物不增加；即使有random事件也不能稱加工成功 |
| ORE_WASHER，同設定 | SAND×2 | 只消耗2，SALT×1，無STONE_CHUNK | 清空其他材料後只放SAND×1：不得加工（固定版本比較器明確檢查至少2） |
| ORE_WASHER，同設定 | PULVERIZED_ORE×1 | 消耗1，PURE_ORE_CLUSTER×1，無粉末／STONE_CHUNK | 封住所有有效輸出庫存：不得消耗；有既有可控事件取消機制時才額外測取消，不新裝插件或直接呼叫handler |
| ORE_WASHER，同設定；部分空間案 | SIFTED_ORE×1，只留一個不能合併其他產物的空槽 | 記錄粉末及STONE_CHUNK各自是否入庫／遺失；這是邊界觀察，不預設一定成功 | 來源連續呼叫兩次addItem而未檢查leftovers，不能先宣稱STONE_CHUNK在所有容量條件下必得 |
| ELECTRIC_DUST_WASHER，只在false輪；保持legacy-dust-washer原值 | SIFTED_ORE×1 | 消耗1、隨機粉末×1，沒有STONE_CHUNK；觀察動態recipe、operation與完整庫存前後 | 先確認operation inactive，再塞滿不可合併物後投入。legacyMode=false在hasFreeSlot就退出，不應呼叫getRandomDust；legacyMode=true先抽粉再檢查fits，故可能重複抽樣但不消耗。false即使可合併既有粉末仍要求真正空槽；不要預設相同阻塞行為 |
| ELECTRIC_DUST_WASHER，同設定 | SAND×1；另案PULVERIZED_ORE×1 | 分別SALT×1／PURE_ORE_CLUSTER×1，各消耗1；與傳統洗礦機SAND×2不同 | 清空其他材料，只放STONE×1：不啟動、不消耗；不用傳統洗礦機數量／共同產物假設 |
| 已有的ELECTRIC_DUST_WASHER_2／_3（可同輪，不必另造） | 同上述三種單份投入 | ticks來自動態MachineRecipe，固定來源為整數4/getSpeed，可能為0，不擅自補成1或換成seconds×2 | 設定取每次execution.before.effectiveConfiguration；三階不能互借速度／ticks證據 |
| AUTOMATED_PANNING_MACHINE，false輪；生存模式、有效且啟用的Slimefun OutputChest（不是普通箱子） | 手持GRAVEL×1；另案SOUL_SAND×1，正常右鍵啟動 | 分別觀察GOLD_PAN／NETHER_GOLD_PAN選定結果、扣手持1、event-approved輸出、延遲入箱；正常或AIR結果都記錄，不從有限樣本估權重 | 手持STONE×1：無callback、不扣材料；Creative本來不扣材料，不能用它驗證消耗 |
| AUTOMATED_PANNING_MACHINE，false輪；無箱或箱滿 | 手持GRAVEL×1，右鍵後等完整動畫／回呼 | 非AIR結果應走世界掉落，核對entityId、valid/dead、實際ItemStack與位置；不是滿箱拒絕。若選到AIR則本次無產物，仍保留結果 | 有既有取消機制才額外測取消；不裝新插件／不直接呼叫handler。掉落觀測不證明玩家已撿取 |

OutputChest.findOutputChestFor只檢查基準方塊的UP／NORTH／EAST／SOUTH／WEST，要求Material.CHEST、BlockStorage識別為OutputChest、該世界啟用且fits。淘洗以b.getRelative(DOWN)為基準；傳統ORE_WASHER以dispenser為基準、可回退自身庫存。不要用任意鄰接普通箱子期待入箱。

Freezer各大組後及false輪其他三類操作完成後，在伺服器console輸入 `obsfsf5registry`。淘洗機必須等實際延遲回呼／產物或失敗聲完成再匯出，不能只等handler返回或固定秒數；報告若仍Awaiting／Incomplete callback，保持伺服器執行，等完成後再手動匯出新Bundle，不用重啟。下方operations最低閘門通過、確認新路徑與日誌後才正常 `stop`。false／true通常合計兩次冷啟動；不要重做26筆委派或144筆候選操作。粉末樣本只記實際抽樣；九個候選與nextInt(length)是來源機率規則，淘洗機另依GOLD_PAN／NETHER_GOLD_PAN的有效chance.*權重，不混為同一分布。實際玩家操作仍需人工確認，Probe保留networkOriginVerified=false；GUI的InventoryClickEvent不在本輪範圍，電動機器以自然tick、庫存及人工紀錄核對。

4. 容量仍50000，failures>0／truncated仍拒絕。新policy=consecutive-identical-no-progress-v1，只壓縮同設備實例＋位置的連續相同tick；完整庫存、charge、operation（含實例ID／進度／結果）、有效設定改變，或selected=true／任何random事件均保留。首次材料不足、輸出阻塞、無電／active但無進展都留原始before／after，之後重複量記於tickCompression的deviceScopeId、suppressedTicks／Events、first／lastSuppressedAt及lastWitnessExecutionId。計數是該設備累計，不代表每次重複都有獨立事件；不可用它重建未記錄的逐tick時間線。不同operation實例不合併。

先只載入待驗設備，暫停其他電動機器物流／投入，不同時放六台持續無效重抽。startup手動匯出一次，空機保持同狀態60秒，再手動匯出一次：同session比較capturedEvents及capturedAt，算Δevents／Δseconds；第二個穩態60秒目標設備應只增加壓縮計數，不線性增加重複tick事件。變動庫存／充電／GUI或legacy=true阻塞重抽仍可能增長；若無法解釋先停止。每類負向案與成功案分組後立即匯出。容量>=45000或餘額<5000時停止新增操作、先保存；以實測增長率估剩餘時間，不沿用48017或33分鐘保證。匯出不清空buffer；截斷Bundle原樣保存，失效案才補採。不增加事件上限、不重採26筆Conditional。

5. 每次匯出後可在第二個PowerShell 7視窗執行下列只讀驗證。初始Bundle應有 `collection.policy.name=conditional-targets-v1`、正確26個targets、failures0／truncated=false；新操作Bundle必須增加對應Execution／Interaction事件及庫存證據。PostSetup的既有72個拒絕／2列來源切片問題會維持整體Exit1，不能把它當損毀，也不能改成整體PASS。真正損毀／缺檔時不會產生可解析報告，必須停止。

```powershell
Set-Location -LiteralPath 'D:\OB-SF-Codex'
$bundle = (Read-Host '貼上本輪Bundle完整路徑').Trim().Trim('"')
$phase = Read-Host '輸入 startup（操作前覆蓋檢查）或 operations（操作後）'
if ($phase -notin @('startup','operations')) { throw '驗證階段不明；停止' }
$report = Join-Path $PWD ('開發資料/logs/p4-live-verify-' + [guid]::NewGuid().ToString())
New-Item -ItemType Directory -Path $report -ErrorAction Stop | Out-Null
$exitCode = $null; $completed = $false
& 'C:\Program Files\nodejs\node.exe' 'BIO engine/scripts/verify-sf5-runtime-probe.cjs' "--bundle=$bundle" '--sf5-sha256=ba24c1eb2a5b148c4387457fa4dcfc710e48b0a9281cf5868715a3fa8807c4fc' '--agent-sha256=e8c1707844fba1a3304e9f1a586d0528183f4ec99f472366606056a5b918aa8b' '--hooks-sha256=0027bd481af85c14510591208f08c1770ffc32819a6d248293abff1025f95340' '--exporter-sha256=bf7808483a3458b49548bec90e3acb961eab8e702d9907e5b61599a23153ec2f' 1> (Join-Path $report 'report.json') 2> (Join-Path $report 'stderr.log')
$completed = $true; $exitCode = $LASTEXITCODE
$proof = Get-Content -LiteralPath (Join-Path $report 'report.json') -Raw | ConvertFrom-Json -ErrorAction Stop
if (!$completed -or !$proof.sessionId -or $proof.collection.policy.name -ne 'conditional-targets-v1') { throw '採集或scope不符，停止並保留證據' }
if (!$proof.captureTriggerVerified) { throw 'Exporter SHA與匯出來源未綁定，舊Bundle只能歷史分析' }
if ($proof.captureTrigger -notin @('startup-auto','console-command')) { throw '缺新版Exporter匯出來源；先更新三JAR，不操作' }
foreach ($device in 'freezer','oreWasher','electricDustWasher','automatedPanningMachine') {
    $coverage = $proof.execution.capabilities.$device
    if (!$coverage.instrumented -or !$coverage.retentionDeclared) { throw "插樁或宣告範圍不足（不是已觀測證明）：$device，先停止操作" }
}
if ($phase -eq 'operations') {
    foreach ($device in $(if ($proof.context -eq 'freezer-true') { @('freezer') } else { @('freezer','oreWasher','electricDustWasher','automatedPanningMachine') })) {
        if (!$proof.execution.capabilities.$device.retained) { throw "尚無實際保留事件：$device" }
    }
    if ($proof.captureTrigger -ne 'console-command') { throw '需要操作後手動匯出；啟動自動Bundle不能驗收操作' }
    if (!@($proof.execution.freezer.observations | Where-Object { $_.operation.active -eq $true }).Count) { throw '尚無Freezer實際operation證據' }
    if ($proof.context -eq 'freezer-false') {
        if (!@($proof.execution.oreWasher.observations | Where-Object kind -eq 'execution-after').Count) { throw '尚無傳統ORE_WASHER返回觀測' }
        if (!@($proof.execution.electricDustWasher.selections | Where-Object selected -eq $true).Count) { throw '尚無電動洗礦機動態配方證據' }
        $panning = @($proof.execution.panningOperations)
        if (!@($panning | Where-Object { $_.callbackReturned -eq $true -and $_.playerInteractionObserved -eq $true }).Count) { throw '尚無淘洗延遲回呼正常返回證據' }
        if (@($panning | Where-Object { !$_.handlerReturned -or ($_.callbackId -and !$_.callbackReturned) }).Count) { throw '仍有未完成／異常淘洗呼叫或回呼，先保存分析，不stop冒充完成' }
    }
}
if ($proof.collection.capturedEvents -ge 45000 -or $proof.collection.remainingEvents -lt 5000) { throw '容量停止門檻：保存Bundle、停止新增操作，分析後才決定是否需補採，不提高上限' }
$proof.collection
$proof.eventsByLayer
$proof.execution.panningOperations | Select-Object executionId,state,callbackReturned
$proof.registration.eventAccounting
"Completed=$completed ExitCode=$exitCode Evidence=$report"
if ($exitCode -ne 0 -and !($exitCode -eq 1 -and $proof.registration.complete -eq $false)) { throw '需要分析驗證失敗' }
```

上述是最低取證閘門，不代表表中每條配方及數量已自動驗收。仍須逐案核對完整庫存／metadata／leftovers／entity狀態；Callback Returned也不自動等於加工語意通過。Launcher實機通過還需process.json的spawned／completed=true、exitCode=0、loggingErrors為空，stdin含人工輸入obsfsf5registry／stop，stdout含操作後新Bundle、正常世界保存／關閉，並保留server.stderr.log供判讀。若需回滾三JAR，在Assert-TestServerStopped成功後，核對目前仍為本次SHA，再按 `$deploymentTargets` 對應將上方 `$backup` 三檔複製回原位；不刪Bundle。Items.yml恢復只用Set-FreezerRatios恢復原false，其他設定不覆蓋。

技術上可用測試指令配置庫存，之後讓自然 ticker 加工，屬 Machine Execution；目前未實作庫存配置命令，也沒有直接呼叫 handler／tick 的偽玩家命令。真實右鍵互動需玩家操作與確認，Bukkit dispatch 自身不能證明封包來源。尚未獲准的實機部署／啟動屬正式阻塞；本機程式建置、Fixture／負向控制與離線真實 classfile 預檢不受此阻塞影響。取得真實 Bundle 後再推進 146 候選與剩餘配方證明，維持 1654 保留 Gate。

本輪完整 Node 428/428（較基底+7）、Python 29/29；Parser 基線與 1654 Recipe IDs 不變。真實 API 建置及七類 classfile verify 為0 errors，產物 `開發資料/probe-builds/runtime-probe-20261204-185202-332/`；完整 artifacts.json／預檢在 probe-build-20261204-185202-336。這些尚不是 Minecraft 啟動／機器／玩家實測通過。PR22 https://github.com/GammaHH/OB-SF/pull/22 的8130a7f已通過CI（428／29、新增7均實際執行），Run https://github.com/GammaHH/OB-SF/actions/runs/47320671600 ；文件收尾新SHA另驗收，結果見PR。

#### 首次真實 freezer-false：核心 PostSetup 與附加模組目標的契約差異

原始 Bundle：`C:/Users/Owner/Desktop/遊戲相關/SlimeFun5/plugins/ObsfSf5Registry/bundle-2026-12-04T13-05-24.630586900Z-5b2c384d-e392-477d-8821-5bf4ef5c3982`。三檔大小 93,029,444／29,887,917／4,880 bytes；原始資料只讀，完整性與來源綁定均核對。instrumentation 共47,271 events、failures0、truncated=false，啟動窗口內516次PostSetup註冊、10台目標。

唯一觸發原34–37行 target machine 拒絕的是 ADVANCED_SMELTERY：addon=InfinityExpansion、enabled=true、state=ENABLED、processingRecipes為array／72列，Registry Pointer /items/28，實作類別卻是核心 ElectricSmeltery。72個來源事件都從PostSetup.addSmelteryRecipe:340轉到registerMachineRecipe:352，captureSequence47021至47270（不是連續區間，完整清單已保存）。PostSetup按enabled／AContainer／machineIdentifier轉發，沒有只限核心addon；因此核心來源呼叫不等於核心目標歸屬。舊合成Fixture只涵蓋Slimefun-owned設備，漏掉這個真實交叉情形。

保留reconcileRegistrationTrace的嚴格限制；新增共用引擎的diagnoseRegistrationTrace作批次診斷，對每一個事件仍檢查來源／caller chain／順序／完整stacks／ticks，拒絕設備也不能豁免壞證據。rejectedTargets列出設備狀態、原因與全部trace／capture序號；rejectedEvents保留完整原事件。合格目標獨立對帳，任何拒絕／不一致／剩餘列都使complete=false。CLI寫出結構化結果但仍ExitCode1；沒有事件或部分成功也不能取得PASS，不提升正式配方。

本次516次完整守恆：444 matched、0 mismatched、72 rejected。另有2列 /items/750/processingRecipes/0、/1 屬ELECTRIC_INGOT_PULVERIZER，在同一原始Bundle中各找到一次非PostSetup註冊：事件4863／4864，ElectricIngotPulverizer.registerDefaultRecipes:59／62，phase=other-registration。它們不是採集遺失；目前保留為PostSetup切片未歸因列，不強行扣除以取得完整PASS。原146候選屬舊cohort，不能直接套到本次含附加模組的集合。

完整拒絕與全部10台來源事件：`開發資料/logs/probe-first-root-cause-20261204-212713-770/data/`（summary.json、targets.json、rejected-targets.json、other-origin-rows.json）。原始SHA：instrumentation b0b449cf6a5f27408976863bb8ce1e798d41abefc02fd04ad1b99e4d8da1ba04；registry516c0a8a8db551e18d96de47e41aab50120294966d19111c10d6f7a33a696124；manifest859f72342059473dff096fd3d06172a89fa59466fc9de2d0394c2bd069d1721e。

永久反例 `tests/fixtures/sf5-probe/postsetup-addon-target.json` 約20KB，保留兩台真實設備、一筆完整處理列／事件各一、原始SHA／Pointer／captureSequence與裁剪說明；不是重新採集或在CI啟動伺服器。新增7項Node回歸含混合目標／缺設備／disabled／缺processing／拒絕設備壞證據、完整與不完整CLI，以及即時主控台／三流日誌／中斷。刻意移除addon門檻或命令紀錄的隔離負向控制都確實失敗，證據probe-first-fix-negative-1796391927444。完整本機Node435/435、Python29/29，既有1654配方／Recipe IDs零變動；證據p4-acceptance-20261204-214531-416、runtime-proof-final-20261204-214615-985。

尚餘診斷：初始採集已用47,271／50,000事件容量，不能把後續截斷當通過；本輪不修改限制、不重採、不重啟、不部署新JAR。程式的離線修正驗收與真實Bundle的整批INCOMPLETE是兩個結果，不能混為PASS。

2026-12-04 23:17恢復核對：56ecb579已推送且PR #22已由人工合併；該SHA的CI Node435／Python29均SUCCESS（https://github.com/GammaHH/OB-SF/actions/runs/47351176460），新增診斷及主控台案例已核對實際執行。沿用有效本機與Structured Diff證據。最新授權允許隔離服互動launcher驗收；啟動前無Java／25565監聽，但工具建立pwsh.exe互動程序即遭CreateProcessW存取被拒，Java未啟動，實機驗收BLOCKED。未繞過或重試；恢復條件及範圍以Checkpoint最新條目為準，CI Fixture不能取代實機結果。

### 2026-12-05：Conditional 的單次啟動委派證明

既有 `validateBundle` 在原有完整性／版本／收集窗口驗證後，呼叫 `sf5-conditional-runtime.cjs`，新增 `conditionalProof`，不建立平行採集器或發布途徑。沿用26個既定target，五種owner採固定source commit下的guard transcript profile（來源行、整數分支opcode、設定getter與比較常數，以及super呼叫位置）。這是原始Instrumentation的逐呼叫核對，不是由Registry enabled、super計數或缺少控制流程的舊AST推論。

每筆只接受一次啟動呼叫：prior method-instrumented → entry → 完整有序guard → super-enter → SlimefunItem.register入口及正常返回 → super-return → 本方法正常返回；核對thread、Instrumentation層、before-server-load階段、來源首frame與行、guard操作數／真實branchTaken／有效runtimeConfiguration。缺少、重複、throw、錯誤方法或順序均為Not Verified。AGenerator capacity=0、LimitedUseItem maxUses=1為允許邊界，AContainer等的非正數guard不能冒充有效委派。

首份真實Bundle已逐筆取得26/26 `Runtime Delegation Verified`（AContainer14、AGenerator7、AbstractAutoCrafter3、GEOMiner1、LimitedUseItem1）。此分類只證明該session與設定的父類呼叫完成，`constructionNeutralityProven=false`、`recipePromotionAllowed=false`；不能證明所有建構／初始化效果、所有設定、執行加工或玩家互動，也不直接移除靜態SUBCLASS_BEHAVIOR診斷。舊conditionalInvocations／Coverage保留為原始觀測摘要，嚴格結論以新增conditionalProof為準；CLI原有PostSetup完整性退出門檻不變，不代表P4整體完成。

永久Fixture `tests/fixtures/sf5-probe/conditional-startup.json` 約54KB，只取五種owner各一個真實設備；保留原序號、操作數、設定與第一caller frame，明列原Bundle／三檔SHA、session與裁剪方式，並非完整Bundle或新的實機測試。CI自動探索新增測試，無Minecraft／本機證據依賴。真實26筆完整證明、拒絕條件負向控制與驗收路徑見Checkpoint最新里程碑；不提交全量原始Snapshot或JAR。

### 2026-12-06：候選提升的獨立門檻

既有144筆內容佐證不重比；新增Promotion預審按每筆完整stack核對核心addon、`itemDefinitions`及Registry原型bytes，不能只查output-only的items，也不忽略數量改變時的serialized metadata。60筆通過此身分門檻且來源seconds／設備speed／ticks一致；51筆跨Addon／缺定義、57筆數量調整後metadata等價待證（可重疊），另兩筆Christmas始終Not Corroborated。

| 獨立群組 | 已滿足 | 提升前尚需完成 |
|---|---|---|
| OreGrinder 54筆 | 核心設備／既有來源Trace與完整內容，物品定義／嚴格stack身分，速度與ticks；leaf constructor僅super、無初始化效果／register override | 父類完整建構及AContainer執行來源審查；Normalized的Trace／有效設定綁定；新增路線Review／Generator／V4／Publication驗收 |
| IngotFactory 3筆、Pulverizer 1筆 | 同上述身分與時間；leaf constructor僅super | 同上，Pulverizer的預設兩列與PostSetup切片分開審核，不要求整台切片先全部完成 |
| Smeltery 2筆 | 同上述身分與時間 | 額外的menu／建構期效果與完整父類語意審查，再做契約及下游驗收 |
| 其餘84筆、Christmas 2筆 | 各自已有部分來源／內容證據 | 逐筆解決既有報告列出的具體stack／addon／metadata義務，不靠人工抽樣或省略bytes過關 |

各群組可獨立推進，不等無關26筆靜態診斷或72個Addon事件全清零；本輪新增正式配方0。多產物需主產物／byproducts與所有下游完整契約，隨機路線需來源機率與實際消耗／入庫，設定路線需獨立context。不能把本輪預審通過視為可發布路線。逐筆義務與來源SHA見Checkpoint引用的既有結構化報告。

### 2026-12-06：四類設備的最小加工覆蓋

新Hooks標示executionCoverageVersion=1；既有Validator回報`execution.capabilities`（方法／descriptor與必要callsite實際插樁）、`retentionScope`、電動洗礦每次tick的before／after／動態recipe／operation、淘洗每次executionId的handler／callback／選定／delivery狀態。舊資料不因工具更新而獲得新覆蓋。`consumerMachineId`與`providerId`分離，亂數選定不等於加工；沒有有效原呼叫context時只保留provider觀察，防止原handler例外後錯配下一次亂數。

淘洗只包裝來源中原有thenRun的Runnable，延遲後恢復同executionId／callbackId／interactionId，原run仍恰執行一次、原例外照常傳出。只在該類別lambda的實際Inventory.addItem／World.dropItemNaturally呼叫點觀察，不全域攔截Inventory或World。固定JAR實際採shaded Dough owner；預檢須找到TaskQueue.thenRun、event.getOutput、Inventory.addItem及World.dropItemNaturally四點，不能只憑Classfile驗證無錯就宣稱覆蓋成功。NetherGoldPan繼承GoldPan.getRandomOutput，由providerId區分。

`captureTrigger`區分auto與console，操作後必須手動匯出並包含callback返回；等待callback不是只等handler返回或固定秒數。Callback Returned只代表回呼正常返回，入箱還要審查requested／庫存before-after／leftovers，世界掉落還要entity有效性與stack；AIR可能是來源合法無產物結果，保留而不選擇性重抽。原生handler／callback異常與Probe capture-error分開，缺少事件或錯誤關聯不能提升為成功。所有輸出仍processingSemanticsVerified=false／recipePromotionAllowed=false，留待真實資料逐案審核。PlayerInteractEvent不涵蓋InventoryClickEvent，也不認證封包來源；不擴張為全量監控。

### PR26 targeted review（2026-12-06）

H1成立：原before／after無條件保留，另有dynamic=false；2次tick／秒×6台×2事件已是24事件／秒，48017約33.3分鐘僅為未含其他事件的上界。新壓縮按實例／位置／operation識別，只保留首次相同無進展見證並累計重複數；仍逐tick觀察，不宣稱反射效能優化。M1用3d2b45a原程式＋現有Fixture重現：失敗的電動洗礦tick之後，未追蹤AContainer的亂數錯歸電動機器。新tick入口先清理（含未追蹤實例），catch-all記abrupt且原Throwable原樣重拋；提前return及合法callback皆有回歸。Incomplete／abrupt不提升配方。

L1：retentionDeclared只是宣告，retained依實際事件計算；startup只檢查插樁與宣告，operations另查實際事件。L3：Inventory.addItem、World.dropItemNaturally、TaskQueue.thenRun、MultiBlockCraftEvent.getOutput鎖定owner／name／descriptor，錯誤重載永久反例。L4：直接handler仍可分析，但playerInteractionObserved另要求同interactionId、player、location且dispatch包住handler；不宣稱network認證。L5：操作驗收必須傳入本次Exporter SHA，manifest自有hash與啟用plugins列須吻合且有captureTrigger；不提供預期hash的舊Bundle仍可分析，但captureTriggerVerified=false，不能作新版operations驗收。這是來源綁定，不是抗惡意篡改簽章。

M2尚無充分證明：本機version_history為Paper26.1.2-74-e4e17fc，既有唯一Bundle無AIR stack。以該ref取得PaperMC/Paper API／CraftMagicNumbers來源回404／422，不能用其他版本或記憶替代此build。現有serializeAsBytes與failures拒絕保持不變，未造假AIR bytes／放寬metadata。Requires Live Acceptance：淘洗自然抽到AIR時先完成回呼並立即匯出，確認failures=0、AIR完整stack可驗證、無delivery且手持扣除；若capture-error／AIR序列化失敗即停止該設備後續操作並保留Bundle／console。未抽到AIR只能記未覆蓋，不得聲稱此契約已驗收；這仍是實機採集風險，不是已修正。

Freezer刪減依據：固定commit3d284a6的Freezer僅registerDefaultRecipes讀useVanillaRatios，true／false分別註冊ICE／PACKED_ICE的9或1份；其餘6路相同，沒有設定特有tick／findNextRecipe override。AContainer同一processor／takeCharge／consumeItem／完整results的pushItem機制共用。true輪保留三台獨立Registry及FREEZER的8→9門檻代表案，不重複false共同產物／輸出阻塞案例；這是來源導向減少重複操作，不能把false加工紀錄改標成true。

M3自動證據比對／分層Recipe Promotion延後至真實採集後；Static-guided Exploration、搜尋引擎、Planner、目標表重構、通用反射優化皆不實作。
