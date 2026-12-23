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
| 加工流程 | 333 | 548 |
| HOLD | 7 | 20 |
| 執行證據 | 0 | 0 |

## 驗收狀態

| 狀態 | 結果 |
| --- | --- |
| IMPLEMENTED | 是（隔離候選） |
| SOURCE_VERIFIED | 是；`JAR_SOURCE_PARITY_VERIFIED` 為結構比對 |
| REGISTRATION_VERIFIED | 物品配方是（與快照相符）；機器加工流程清單否（待探針） |
| EXECUTION_VERIFIED | 否（NOT_RUN） |
| INDEPENDENTLY_REVIEWED | 否（已送審，待回覆） |
| READY_FOR_HH_DECISION | 是（見 SOP 的決策佇列） |
| Publication | BLOCKED：無執行證據、缺核准繁中名稱、未獨立審查 |

## 驗證

- 全套 `tests/minecraft-vanilla-pipeline/*.test.cjs`：701/701（含實檔 replay，需設 `OBSF_ADDON_SOURCES`、`OBSF_ADDON_SNAPSHOT`、`OBSF_ADDON_CORE`）。
- ExoticGarden／Supreme 舊 Parser 輸出與基準相同。
- 負向控制：五項防護移除皆使對應測試失敗。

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
