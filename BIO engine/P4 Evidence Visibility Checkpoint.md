# P4 Evidence Visibility & GOLD_4K Consistency — Track B Checkpoint

- 基準：`023aa7b80f83613ec93c6ae19cadadeac39599aa`；Worktree `p4-evidence-gold-4k-f442fd`，分支 `claude/p4-evidence-gold-4k-f442fd`（任務建議名 `claude/p4-evidence-visibility`，未改名）。
- 狀態：未 Commit、未 Push、未 Merge、未發布正式 BIO。未修改 `sf5-p4-registration-evidence.cjs` 或 Codex 工作樹。

## M-1 變更清單

| 檔案 | 變更 |
| --- | --- |
| `BIO engine/scripts/lib/registration-evidence-scope.cjs`（新） | 唯讀推導：只讀 `machineEvidence.runtimeRegistration` 的 `scope`／`phase`，不新增儲存欄位。`registration-only`（精確形狀）、`unrecognized`（偽造或畸形，視為未驗證）、`none`。永遠 `runtimeVerified:false`。 |
| `normalized-source.cjs` | Review 配方區塊對 P4 路線新增兩行：證據範圍（僅啟動註冊；配方選擇、材料消耗、輸出交付尚未驗證；不等於 Runtime Verified）與路線欄位缺口。其餘配方輸出逐位元不變。 |
| `normalized-bio-generator.cjs` | Preview 路線附 `<!-- obsf:evidence-scope registration-only; unverified=配方選擇,材料消耗,輸出交付 -->`，僅註解；`parseBIO` 診斷維持空、路線數量不變。 |

未動 Publication Gate／`bio-review.cjs`：每筆 Preview 原本即需 `REVIEW_REQUIRED` 人工確認，且新增阻擋碼會改變既有批准契約。

## M-3 調查結論

原生 dust-dispatch 路線（`sf5_machine_recipes.js:595-602`）的 `machineEvidence` 有六欄：`dispatch, originRecipeId, sourceEnabled, targetMachine, direction, seconds`，警告為「適用於來源冶煉爐及目的設備啟用時的核心分派。」。

P4 鑄造的 GOLD_4K 路線只有 `{ runtimeRegistration, effectiveProcessingTicks }`，且警告文字不同、物品 `warnings: []`。

| 欄位 | GOLD_4K 現況 | 本輪處理 |
| --- | --- | --- |
| dispatch | 無；proof.source 為 PostSetup:337／338 | 下游由 proof 推導（僅限 PostSetup 檔） |
| seconds | 無；proof.sourceSeconds | 下游推導 |
| direction | 無 | 僅 337→forward、338→reverse（原生 Parser 同一對應），其他行不猜 |
| effectiveProcessingTicks | 已有 | 不變 |
| originRecipeId／sourceEnabled／targetMachine | 無 | **不補造**。主來源 `SlimefunItemSetup.java:809`（SMELTERY）因 FLUENT_RECEIVER 診斷尚未解析，列為缺口 |

數量註記：離線可得的最新 Parser run（`slimefun5-2026-11-29T09-56-24-081Z`，早於 PR #32）為 7 種粉 × 5 設備 = 35 條原生路線，且不含 GOLD_4K。任務所稱的 34 條來自 PR #32 之後的 Full 基準（SHA `5dc69f47…`），該檔不在本機，**未能核對 34 的組成**。

## 驗證

- 新增永久測試 `tests/minecraft-vanilla-pipeline/registration-evidence-scope.test.cjs`，8 項，8/8 通過。涵蓋：精確形狀、偽造 scope／phase／null／陣列、推導欄位與缺口、不猜方向／非 PostSetup、native 與一般路線輸出不變、無突變、Review 往返（人工勾選前不產生決策，Recipe ID／數量／ticks／REVIEW 不變）、Preview 註解與解析、偽造標記只記為 unrecognized。
- 負向控制：拿掉 `scope !== 'registration-only'` 判斷後 2/8 失敗（Exit 1），還原後 8/8。
- 既有 `normalized-pipeline` 與 `sf5-p4-registration-evidence` 合計 60/60。
- 全測試並行跑 579 項、24 失敗（日誌 `開發資料/logs/p4-evidence-visibility-full-20261219-112148.log`，本機忽略目錄）：`slimefun-parser`＋`sf5-runtime-probe` 單獨重跑僅剩 `JDK probe transforms real branch bytecode…` 1 項失敗（本機 JDK 環境，與本輪檔案無關）；其餘 23 項在整批並行時失敗、單獨通過，判斷為並行資源競爭。**未以乾淨基準逐項重跑比對**，此結論屬推斷。

## Handoff → Codex（`sf5-p4-registration-evidence.cjs`）

1. **物品 warnings**：新鑄造的 GOLD_4K 物品 `warnings: []`（約第 139–140 行）。建議加入與路線一致的「僅啟動註冊證據」警告；Review 目前不顯示物品層 warnings，下游需另行決定。
2. **欄位持久化（可選）**：若要讓 Registry 本身帶原生形狀欄位，可在 `machineEvidence` 加 `dispatch`（= `row.source`）、`seconds`（= `row.sourceSeconds`）、`direction`。這些皆有 proof 佐證。**不得**加 `originRecipeId`／`sourceEnabled`／`targetMachine`，直到 SMELTERY 主來源（SlimefunItemSetup:809）被 Parser 解析。新增 key 前須確認 `sf5-parser-diff-profile.cjs` 的允許清單與 Structured Diff 0 modified。
3. **路線警告文字**：minted 路線的警告與原生 dispatch 警告不同；統一與否由 Codex 決定，下游目前不依賴文字。
4. 若採 2，本輪 `dispatchCompatibility` 會自動把已存在的欄位歸入 `present`，缺口行隨之縮小，無須再改下游。
5. 39 條條件路線阻擋、Recipe ID、數量、ticks 均未動。
