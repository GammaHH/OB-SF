# Addon Forward Sprint Checkpoint（2026-12-23）

## 身分

| 項目 | 值 |
| --- | --- |
| base | `df6151345d6fe980f60643af9d0bb5cb7455f03a` |
| 共用候選分支 | `claude/addon-infinityexpansion-forward`（`D:\OB-SF-Addon-IE`），含兩個 Addon |
| `claude/addon-dynatech-forward` | 未使用；整合順序以共用分支為準 |
| 送審 commit／tree | `16b2d0665b8f16b708214dd662124392ec3e1e1a`／`950cf367a89512a72afdf079027dd860b1c0760e` |
| Review ID | `ADDON-FWD-20261223`（Bridge 訊息 `8bf80164-11e0-4a9f-b982-d8ab996d2105`） |
| 外部證據 | `D:\OB-SF-Archive\research\addon-forward-20261223\`（sources、parity、probe、review） |
| Push／PR／Merge | 未做 |

## 分項回報

| 項目 | InfinityExpansion 1.1.3.10 | DynaTech 1.0.3.9 |
| --- | ---: | ---: |
| 註冊物品 | 146 | 123 |
| 已解析物品配方且與快照相符 | 146 | 123 |
| 加工流程 | 333 | 552 |
| HOLD | 9 | 20 |
| 執行證據 | 0 | 0 |

## 驗收狀態

| 狀態 | 結果 |
| --- | --- |
| IMPLEMENTED | 是（隔離候選） |
| SOURCE_VERIFIED | 是；`JAR_SOURCE_PARITY_VERIFIED` 為結構比對 |
| REGISTRATION_VERIFIED | 物品配方是（與快照相符）；機器加工流程清單否（待探針） |
| EXECUTION_VERIFIED | 否（NOT_RUN） |
| INDEPENDENTLY_REVIEWED | 是；Codex 核准 `9c1a56cd`（兩附屬），限固定候選的靜態解析與註冊驗證工具 |
| READY_FOR_HH_DECISION | 是（見 SOP 的決策佇列） |
| Publication | BLOCKED：無執行證據、缺核准繁中名稱 |

## 驗證

- 全套 `tests/minecraft-vanilla-pipeline/*.test.cjs`：710/710（含實檔 replay，需設 `OBSF_ADDON_SOURCES`、`OBSF_ADDON_SNAPSHOT`、`OBSF_ADDON_CORE`、`OBSF_ADDON_JARS`）。
- ExoticGarden／Supreme 舊 Parser 輸出與基準相同。
- 負向控制：五項防護移除皆使對應測試失敗。

## Finding Closure Matrix（`ADDON-FWD-20261223`，審查對象 `16b2d066`）

狀態「已修、待複審」不等於結案。審查原文：`C:/Users/Owner/.codex/visualizations/2026/12/23/01a2a1f4-ee0a-7291-8c3e-fcfbbf95b81f/addon-review-16b2d066/Review.md`（SHA-256 `7231301e…`）。

| Finding | 修正 | 永久回歸 | 限制 |
| --- | --- | --- | --- |
| F01 聯裝資料卡漏收 | DynaTech 候選補灌注與模擬流程；IE 候選列 `CROSS_PROVIDER_REGISTRATION` HOLD | 有／無卡、權重、provider | 兩種註冊順序未各自模擬 |
| F02 Orechid 錯量 | 每次一格，權重另存；相同節點只算一次 | 權重 3、重複節點 | — |
| F03 失效快照授證 | 快照綁核心版本與環境；重複、停用、缺輸出不給證據；parity 需實際 JAR 與 parity.json | 逐項負測 | 快照未記錄附屬 JAR 雜湊，候選已註明 |
| F04 部分入庫與比對鍵 | `outputPolicy`、`keyedBy`／`acceptsAlso` | 欄位與原版銅斷言 | 只有靜態語意；未模擬 0／1／8 容量與跨 tick 累積 |
| F05 引用漏列 | 引用遞迴收集裝置與多選一；RecipeType 鍵另列 | replay 檢查每個裝置與物品都在清單 | — |
| F06 驗證器假陽性 | 命名空間、重複、讀取失敗、礦場完整分布與振盪器 | 八項正反向 | — |
| F07 SOP 過時 | B7、B1、未涵蓋表、操作目的 | SOP 與未涵蓋清單一致性 | — |
| F08 語意變異存活 | 候選逐路線 golden 比對＋17 個奇點數量表 | `amount+1` 變異已被攔下 | replay 需四個環境變數，否則跳過 |

另外自行發現並修正：VM 把整數傳進 `float` 參數時做整數除法，IE 9 張資料卡的掉落機率原本是錯的。

### 第二輪（差異複審 `01fdd783`，裁定見 `addon-review-01fdd783/Delta.md`，SHA-256 `01161F4A…`）

Codex 結案：F02、F04（靜態範圍）、F05、F07、F08。

| Finding | 再修 | 永久回歸 | 限制 |
| --- | --- | --- | --- |
| F01 | 灌注器兩個提供者共用語意：`requiredCharge` 20000、成功後清空；模擬室滿槽遺失；`deviceProvider`／`cardProvider`／`inputs[].provider` | 欄位、replay 供應者 | 沒有 19999／20000 的執行模擬 |
| F03 | 快照需符合 postsetup `phase`；登錄者不符記 `WRONG_PROVIDER` | 階段錯誤／缺失、登錄者錯誤／缺失 | 歷史附屬 JAR 無法證明（Codex 裁定可接受，報告已註明） |
| F06 | 權重用相對誤差、礦場 ID 唯一、聯裝與單裝同範圍、跨附屬流程另列比對 | 小權重、重複取代、有無聯裝 | 模擬室耗電與週期不比對 |
| F09 | 回傳值、重新賦值、未初始化宣告、陣列、明示型別 lambda、整數複合指定收窄 | 六種浮點路徑與 `int /= float` | lambda 型別只依原始碼內可解析的介面推導 |

第三次裁定（`addon-review-2a477807/Delta2.md`，SHA-256 `A9C9DBD9…`）：F01、F03 結案（靜態範圍）。F06 再修為整份 dump 任何重複 ID 一律 `DUPLICATE_IN_DUMP`、跨附屬裝置擁有者不符 `WRONG_OWNER`；F09 再修為 lambda 依介面推參數與回傳型別，推不出且有除法時標 `LAMBDA_PARAM_TYPE_UNRESOLVED` 並不採用數值。兩項待複審。

第四次裁定（`addon-review-9c1a56cd/Delta3.md`，SHA-256 `5EC30A50…`）：F06、F09 結案，F01–F09 原範圍全部結案。保留所有 HOLD、翻譯待審與歷史快照限制；Probe NOT_RUN，Runtime Execution Verified 0。此裁定不授權發布或正式產品驗收。上表「已修、待複審」以本段裁定為準。

## 交付物對照

| 交付 | 位置 |
| --- | --- |
| 覆蓋報告、盤點、缺口、繁中待審 | `Addon Forward/*.report.md` |
| Evidence Matrix（逐配方 `evidence`／`execution`）與候選 | `Addon Forward/*.candidates.json` |
| Replay／Structured Diff | `tests/minecraft-vanilla-pipeline/addon-forward.test.cjs`、候選內 `reconciliation` |
| 跨附屬衝突 | `Addon Forward/cross-provider.md` |
| Runtime Probe／驗證器 | `scripts/java/addon-processing-probe/`、`scripts/verify-addon-processing-probe.cjs` |
| HH SOP 與決策佇列 | `Addon Forward HH 執行 SOP.md` |
| RFC | `Addon Forward 條件與動態配方 RFC.md` |
| Finding Closure Matrix | 尚無 finding；收到審查結果後補 |

## 恢復條件

1. 收到 Codex 回覆：逐項驗證 → 修正＋永久測試 → 新 commit／MANIFEST → 只送差異複審。
2. HH 跑批次 A：執行驗證器，結果只升到 `REGISTRATION_ONLY`。
3. 不得自行 push、merge、改 validation 或 P5 UAT、做 migration／promotion／覆寫 Preferred／發布。
