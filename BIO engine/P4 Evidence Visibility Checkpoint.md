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

34 與 35 的差異為不同基準下尚待核對，不推定為 Regression。數量註記：離線可得的最新 Parser run（`slimefun5-2026-11-29T09-56-24-081Z`，早於 PR #32）為 7 種粉 × 5 設備 = 35 條原生路線，且不含 GOLD_4K。任務所稱的 34 條來自 PR #32 之後的 Full 基準（SHA `5dc69f47…`），該檔不在本機，**未能核對 34 的組成**。

## 驗證與 Regression 根因（更正前版推斷）

證據目錄（本機忽略）：`開發資料/logs/p4-regression-20261219-112756/`，含原始日誌與各組失敗名單。

| 組別 | 環境 | tests | pass | fail |
| --- | --- | --- | --- | --- |
| 乾淨基準 `023aa7b`（獨立 detached worktree）並行 | PATH 預設 JDK 17 | 571 | 547 | 24 |
| 乾淨基準 序列 | JDK 17 | 571 | 547 | 24 |
| 本分支 序列 | JDK 17 | 579 | 555 | 24 |
| 乾淨基準 序列 | 子程序 JDK 25 | 571 | 571 | 0 |
| 本分支 最終 序列 | 子程序 JDK 25 | 581 | 581 | 0 |

- 基準與本分支的失敗名單逐項相同（Compare-Object 0 差異）：24 項皆為既有失敗，**非本輪新增 Regression**。
- 前版「並行資源競爭」推斷**不成立**：序列結果相同。真正根因為環境：PATH 的 `javac` 是 JDK 17，而 Parser 編譯 `AddonAst.java`／`SlimefunAst.java`（23 項）與 Runtime Probe（1 項，`JDK 25 required`）需要 JDK 25。機器已有 `C:\Program Files\Eclipse Adoptium\jdk-25.0.5.10002-hotspot`；只在測試子程序設定 `JAVA_HOME`、`OBSF_PROBE_JDK`、`PATH`，未改全域環境，未降低或跳過任何測試。
- 執行時另有 3 個 Codex 的 node 程序在機器上；本輪序列測試未見互相干擾，但不能排除其佔用資源。

## M-1 補充

- Review 筆記：P4 路線有「證據範圍」行；Dataview 單筆審核表單（`normalized_review_form.js`）的路線下拉選項現附「僅啟動註冊證據，配方選擇／材料消耗／輸出交付未驗證」，option value（Recipe ID）不變；偽造 scope 顯示「無法辨識，視為未驗證」。
- Preview `obsf:evidence-scope` 註解：新增測試涵蓋 `parseBIO` 診斷為空、路線／數量一致、未人工檢查標籤時發布被阻擋、人工清除後 scan READY 且可發布，正式 BIO 解析一致。
- 未以真實 Obsidian 視窗目視；以 `renderNormalizedReview`／`readDraft` 輸出與既有巢狀清單格式一致作為替代，**尚待人工目視**。
- 發布後的正式 BIO 是否保留該註解未斷言（註解可能過期，Codex 提升證據後須同步處理）。
- 新增測試共 10 項（本檔），全數通過。
## Handoff → Codex（`sf5-p4-registration-evidence.cjs`）

1. **物品 warnings**：新鑄造的 GOLD_4K 物品 `warnings: []`（約第 139–140 行）。建議加入與路線一致的「僅啟動註冊證據」警告；Review 目前不顯示物品層 warnings，下游需另行決定。
2. **欄位持久化（可選）**：若要讓 Registry 本身帶原生形狀欄位，可在 `machineEvidence` 加 `dispatch`（= `row.source`）、`seconds`（= `row.sourceSeconds`）、`direction`。這些皆有 proof 佐證。**不得**加 `originRecipeId`／`sourceEnabled`／`targetMachine`，直到 SMELTERY 主來源（SlimefunItemSetup:809）被 Parser 解析。新增 key 前須確認 `sf5-parser-diff-profile.cjs` 的允許清單與 Structured Diff 0 modified。
3. **路線警告文字**：minted 路線的警告與原生 dispatch 警告不同；統一與否由 Codex 決定，下游目前不依賴文字。
4. 若採 2，本輪 `dispatchCompatibility` 會自動把已存在的欄位歸入 `present`，缺口行隨之縮小，無須再改下游。
5. 39 條條件路線阻擋、Recipe ID、數量、ticks 均未動。

## M-1 Remediation（獨立審查 REQUEST_CHANGES，Head a638ccc）

基準：已合併 main `184e108`（#33／#34）合併進本分支，無衝突。證據目錄（本機忽略）：`開發資料/logs/p4-m1-remediation-20261219-142109/`。

### Findings Remediation Matrix

| Finding | 修正 | 永久回歸／負控 |
| --- | --- | --- |
| M1-01 Preview 對人不可見 | 保留 `obsf:evidence-scope` 註解，另加非配方語意的 `> [!warning]` 警示框，逐項寫「配方選擇／材料消耗／輸出交付尚未驗證，不等於 Runtime Verified」 | Preview 可見提示、`parseBIO` 診斷為空、路線數量一致、人工閘門仍阻擋；負控「移除可見提示」2 項失敗 |
| M1-02 混合 Tag 漏標 | 合併路線改以全部來源配方（`sourceRecipeIds`）計算：每個受限 Recipe ID 一個機器註解（`recipe=`），警示框逐 ID 列出範圍；混合群組標題明示；一般路線不被標記 | 兩種排序 × 五種組合（一般＋註冊、註冊＋一般、註冊＋無法辨識、註冊＋註冊、一般＋一般）；負控「只取第一筆」失敗、「一般路線誤標」3 項失敗 |
| M1-03 錯型來源使 Review 中止 | 先做型別／形狀檢查（`isLocation`），錯型降級為缺口，不補造；`source.file` 為物件／數字／null／陣列／缺欄／空字串等 12 種形狀皆不丟例外 | 12 種來源形狀＋錯型 scope/phase/captures/sourceSeconds＋getter；負控「直接字串化 source.file」失敗 |
| M1-04 Dataview 子字串推論 | Review 行尾加精確機器值 `<!-- obsf:evidence-scope-level registration-only｜unrecognized -->`，表單只認此值；缺值或其他值一律 unrecognized；可見文案改為「宣告的證據範圍」，無見證資料另標「缺少見證資料」 | 編輯摘要成「並非 registration-only」、移除值、換成未知值皆維持 unrecognized；負控「子字串判斷」失敗 |
| M1-05 無效 dispatch 遮蔽缺口 | 每個欄位以既有 dispatch 契約驗證（位置物件、direction、正整數 seconds…），無效者列為「欄位格式無效」且不算已提供；不新增頂層 dispatch，不改 P4 核心 | null／false／{}／[]／錯型各欄位共 29 種值；真實 #33 形狀（seconds＋direction 已有、dispatch 由 proof 推導、809 缺口保留）；負控「存在即有效」失敗 |

另：未知 scope 不提升（負控 5 項失敗）、Review 證據行移除（負控 3 項失敗）。共 8 組 Mutation 全數被攔截，摘要 `mutation-summary.txt`，測後檔案已還原。

### 驗證
- 本檔專項 16 項；完整序列（JDK 25 子程序）**656/656**，含已合併 #34 的 Full V1 契約測試與 normalized-pipeline、Publication Gate、P4 測試。預設 JDK 17 環境的 24 項 Java 失敗為既有且與本輪無關（見前節）。
- 真實 P4 Full（Codex `p4n1` 唯讀 Registry，SHA-256 `2b677d74c2a0bc6e6b3ec669a52fc00b168360b2a2e47add2a3b46ea7dd28bba`）的 Review 呈現差異（`render-diff.json`）：以 main 版渲染器對照本分支，**0 行移除**；僅新增 25 行 = 21 條 P4 路線的證據範圍行 + 4 條 GOLD_4K 的路線欄位缺口行。17 條有原生 dispatch 者不出現缺口行。Recipe ID、數量、ticks、39 條阻擋均未讀寫（本輪沒有修改任何 Registry 產生程式）。
- **未**由我重播真實 Bundle 或重跑 Registry 層 Structured Diff：本輪沒有改動 Parser／P4 整合／Registry，Registry 層結果以 #34 與審查者的 4／17／1,192／0 為準；本輪提供的是顯示層差異。
- Info：scope/phase 為宣告值，呈現函式不是證據驗證器；文案已改為「宣告的證據範圍」，缺 captures 時標示缺少見證資料，`runtimeVerified` 永遠 false。
- 發布副作用：警示框與註解在人工清除 `#未人工檢查` 後會隨 Preview 進入正式 BIO（既有發布流程原樣，已有測試）；證據提升後須由 Codex／人工同步移除。

### Obsidian UAT 套件
`D:\OB-SF-UAT\p4-m1-20261219-142400\`（獨立暫存 Vault，內附 `UAT-README.md` 逐項清單）：真實 GOLD_4K 三條正向、GOLD_DUST 反向、CRUSHED_ORE（有 dispatch）、鐵錠（普通原生）及一筆標示為合成的混合 Tag 項目；Review 靜態筆記、三份單筆 Dataview 表單、五份 Preview。**人工 UAT 尚未執行：視覺驗收 NOT RUN。**

## M-1 Remediation Round 2（Head 6b69733 的獨立複審；M1-01～04 已通過）

證據目錄（本機忽略）：`開發資料/logs/p4-m1-round2-20261219-174500/`。本輪只改下游 `registration-evidence-scope.cjs` 與其測試；P4 核心、Publication Gate、Registry 產生程式均未修改。我沒有取得 dot 本輪的書面報告，以下依任務敘述的四項重現。

| 項目 | 修正 | 回歸／負控 |
| --- | --- | --- |
| M1-05 欄位完整性 | 逐欄狀態 present／derived／missing／invalid／conflicting（另有 not-applicable）；dispatch 有效仍列出缺少的 originRecipeId、sourceEnabled、targetMachine。必要欄位依證據家族：固定上游契約的冶煉爐／碎錠機路線為六欄，既有粉碎機／冶煉爐路線（真實資料僅有 dispatch 系欄位）只需 dispatch，避免製造假缺口 | 逐欄狀態、有效 dispatch 不遮蔽缺口、家族判斷；負控 R2-1、R2-8 |
| Medium 方向來源綁定 | direction／seconds 只在「機器 ID 在固定契約表＋proof.source 為完整 PostSetup 路徑＋行號相符（＋ seconds 相符）」時推導；其餘為 missing／conflicting，不推導。已有 direction／seconds／dispatch 與契約或註冊來源矛盾時標 conflicting，不修正資料。契約常數另有測試與 P4 原始碼逐字比對，防漂移 | 錯行、錯檔、不同路徑、未知機器、秒數矛盾、儲存值矛盾；負控 R2-2、R2-3、R2-4、R2-7 |
| Low captures 見證形狀 | 依 P4 Producer 契約檢查每筆 capture（sessionId／context／兩個 SHA-256／registryPointer／正整數序號）、恰好兩筆且 session／context 互異；不完整標「見證資料不完整或格式無效（有效 n／2）」，完整也只寫「形狀完整但未於此獨立驗證」 | 15 種壞形狀（null、空物件、重複、三筆、錯型等）；負控 R2-5 |
| Low 混合群組標題 | 以所有成員的範圍集合決定：多於一種（含 registration-only＋unrecognized）即「混合證據範圍」，逐筆 Recipe ID 與範圍保留 | 兩種排序 × reg+unrecognized、reg+一般、unrecognized+一般、同類；負控 R2-6 |

- Mutation：原 8 項（M1-01～M1-05 與 3 項輔助）全部保留並改寫對應新程式碼，另增 8 項 R2-1～R2-8，共 **16/16** 被攔截（`mutation-summary.txt`），測後檔案已還原。
- 專項 23 項；完整序列（JDK 25 子程序）**663/663**。預設 JDK 17 的 24 項 Java 失敗屬既有環境問題（前節）。
- 真實 P4 Full 的 Review 顯示差異（Codex `p4n1` 唯讀 Registry，SHA-256 `2b677d74…8bba`）：相對 main 渲染器 **0 行移除、+25 行**（21 條證據範圍行，21 筆見證形狀皆完整；4 條 GOLD_4K 路線欄位缺口行，內容為「已有 direction、seconds；推導 dispatch；缺少 originRecipeId、sourceEnabled、targetMachine」）。17 條既有路線無缺口行。Recipe ID、ticks、配方語意與 39 條阻擋未動；Registry 層 Structured Diff 未由我重跑（本輪無 Registry 產生程式改動）。
- Obsidian UAT（獨立暫存 Vault，內含逐項清單）：`D:\OB-SF-UAT\p4-m1-round2-20261219-175637\UAT-README.md`；舊 vault 已過時。**人工 UAT 未執行，視覺驗收 NOT RUN。**

## M-1 Remediation Round 3（Head 65ffaad 的獨立複審）

證據目錄（本機忽略）：`開發資料/logs/p4-m1-round3-20261219-182033/`。僅改下游 `registration-evidence-scope.cjs` 與其測試；P4 核心、Registry Producer、Publication Gate、正式 BIO 均未修改，無架構重構。

| 項目 | 修正 | 回歸／負控 |
| --- | --- | --- |
| 1 來源綁定推導 | direction／seconds／dispatch 只在「固定 Machine ID＋完整 PostSetup 路徑＋該機器的固定行號＋sourceSeconds 為相同數值與型別」全部成立時才推導。seconds 矛盾時 direction 不再推導，標 conflicting；缺少（missing）、型別錯誤（invalid）、矛盾（conflicting）分別呈現；不修改儲存資料。已修正原本要求 direction=derived 的錯誤測試 | 型別／數值／缺漏 9 種；負控 R3-1、R3-6 |
| 2 Dispatch 契約 | 格式有效、儲存值彼此一致、符合 Producer 契約三者分開判斷。兩份相同的錯誤來源（錯行、錯檔、setup 檔）判 conflicting，不判 present，也不 derived。既有 Grinder／Smeltery 沿用 Producer 實際契約：proof.source 須為 PostSetup 且 dispatch 與其相同 | 三種相同錯誤來源、不一致、符合契約、格式錯誤；負控 R3-2、R3-7 |
| 3 路線家族 | 以 Producer 機器 ID 辨識（固定表＝dust-dispatch；既有 Grinder／Smeltery＝existing-registration）；不再依欄位存在與否判定。Grinder 注入 originRecipeId／sourceEnabled／targetMachine／direction／seconds＝null 時仍屬原家族，只報「欄位格式無效 X」，無「缺少」、無 809。未知家族不套用任何已知家族，只標示「路線家族未辨識」 | 5 欄位注入、未知機器／畸形 machineId；負控 R3-3、R3-4 |
| 4 見證 Context | capture.context 必須恰為 freezer-false 與 freezer-true 各一，拒絕空白、未知、重複、缺少、大小寫變體、非字串；仍標示「形狀完整但未於此獨立驗證」 | 7 種壞 Context；負控 R3-5 |
| 5 行為層漂移守衛 | 保留常數表與 P4 原始碼的比對測試；新增直接呼叫真實 `applyP4Rows` 的測試：4 條 GOLD_4K 路線（3 台 Factory、Pulverizer）Producer 實際輸出的 direction／seconds／來源行／capture Context 必須與下游契約一致，且 Producer 對錯誤 seconds／行號會拒絕；既有 Grinder 路線經 Producer 輸出後無缺口。未修改 P4 Core | 負控 R2-3 |

- Mutation：保留原 16 項（改寫對應新程式碼），新增 R3-1～R3-7，共 **23/23** 被攔截（`mutation-summary.txt`），測後檔案已還原。
- 專項 29 項；完整序列（JDK 25 子程序）**669/669**，含 #34 Full V1 契約、Publication Gate 與 P4 全部測試（包含 39 條條件路線持續阻擋的既有測試）。預設 JDK 17 的 24 項 Java 失敗為既有環境問題。
- 真實 P4 Full（Codex `p4n1` 唯讀 Registry，SHA-256 `2b677d74…8bba`）Review 顯示差異：相對 main 渲染器 **0 行移除、+25 行**＝21 條證據範圍行（21/21 見證形狀完整，未獨立驗證）＋4 條 GOLD_4K 缺口行；**17/17 既有路線無缺口行**、**4/4 GOLD_4K 保留 SlimefunItemSetup.java:809 缺口**；GOLD_4K 欄位狀態：dispatch=derived、seconds／direction=present、originRecipeId／sourceEnabled／targetMachine=missing。Recipe ID、ticks、REVIEW 狀態、配方語意未動；Registry 層 Structured Diff 未由我重跑（本輪沒有 Registry 產生程式改動）。
- Obsidian UAT：`D:\OB-SF-UAT\p4-m1-round3-20261219-182558\UAT-README.md`（14 項）；前兩版已過時。**人工 UAT 未執行，視覺驗收 NOT RUN。**

## Final UX Adjustment & Closure（Head cdc41d7 之後）

證據目錄（本機忽略）：`開發資料/logs/p4-m1-final-ux-20261219-200935/`。

- **決策來源**：Round 3 Human UAT 14/14 PASS（HH，實機）；驗收後 HH 決定 BIO Preview 與正式 BIO 不再顯示 registration-only 可見警示框，改沿用既有 TAG 與 Publication Gate。此決策取代 M1-01 原本的「可見 Preview 警示框」要求。UAT 暫存 Vault 曾執行草稿儲存。原 UAT 紀錄不覆寫。
- **移除**：`previewNotice` 及 Generator 內的 `> [!warning]` 區塊（含混合 Tag 的合併警示框）。
- **保留**：`obsf:evidence-scope` 機器可讀註解（每個受限來源配方一行，含 Recipe ID）；混合 Tag 時，每個成員配方都有一行（一般來源標 `none`），維持逐筆 Recipe ID／證據範圍可追溯（此為本次為了取代原警示框清單而做的最小補強）；Review 靜態清單與 Dataview 表單提示、路線欄位缺口診斷皆未動。
- **測試替換原因**：「可見警示框」測試改為「Preview 無可見框、僅有機器註解、仍被 #未人工檢查 擋住」；「混合群組標題」測試改為驗證 `groupScope`／`markerLines` 逐筆標記；混合 Tag 測試改驗無警示框且逐筆標記。
- **Mutation**：26 項全數被攔截。M1-01 與 M1-02 改為對應機器註解（M1-01r、M1-02r）；R2-6（標題）因標題已移除，改為 R2-6r（群組判定忽略後續成員）；新增 UX-1（重新引入可見框）、UX-2（混合群組缺逐筆標記）、UX-3（純一般群組誤出標記）。其餘 21 項未動。
- **回歸**：完整序列（JDK 25 子程序）669/669；未改 P4 Core、Registry Producer、Parser、Publication Gate、正式 BIO。Review 輸出路徑未改，先前真實 Registry Review diff 結果（0 移除、+25）不受影響。
- **補充驗收**：`D:\OB-SF-UAT\p4-m1-final-ux-20261219-202006\SUPPLEMENTAL-UAT.md`（7 項，NOT RUN）。
- **未處理**：指示中「回溯時所有相關配方重新 REVIEW」一句語意不完整，且不在修正範圍／驗收清單內，本輪未實作；現行行為仍是 Update Preview 後由 Publication Gate 對更新項目要求 REVIEW。

## Final UX Requirement Adjustment：Preview 不再嵌入 evidence-scope 註解

證據目錄（本機忽略）：`開發資料/logs/p4-m1-no-preview-meta-20261220-174452/`。HH 最終決策：BIO Preview 與正式 BIO 為下游打包產物，不嵌入 P4 evidence-scope Metadata。此決策取代前一輪「保留機器可讀註解」的做法。

- **移除**：Preview 生成器輸出的 `obsf:evidence-scope` HTML 註解（registration-only、unrecognized、none、混合 Tag 逐筆標記）。`normalized-bio-generator.cjs` 與基準 023aa7b 逐字相同（零差異）；`registration-evidence-scope.cjs` 移除已無用途的 `markerLines` 與 `groupScope`。
- **保留**：Registry 內 `machineEvidence.runtimeRegistration`、Evidence Bundle、Review Note 的證據範圍行與 `obsf:evidence-scope-level` 權杖（Dataview 表單依此判讀，與 Preview 無關）、路線欄位缺口診斷、Manifest 的 Recipe ID／來源追溯。既有 `preferred`、`source-recipe` 等標記未動（生成器等同基準）。
- **依賴檢查**：全倉庫（引擎、測試、Python、文件）遞迴搜尋，`obsf:evidence-scope`（不含 `-level`）只出現在被移除的生成器路徑與本專項測試；Parser、Publication Gate、`bio-review.cjs` 無任何引用。
- **測試替換原因**：Preview 標記／混合 Tag 標記／偽造標記三項改為「Preview 無 evidence-scope 與警示框、與一般路線除 Recipe ID 外逐字相同、Manifest 仍含所有 Recipe ID、仍被 #未人工檢查 擋住並可解析」；已無對象的 `markerLines`／`groupScope` 測試刪除。其餘專項測試不變。
- **Mutation**：24 項全數被攔截。移除目標程式碼的 M1-01r、M1-02r、UX-1～3、R2-6r 已由 NM-1～NM-4（生成器重新輸出註解／警示框／僅註冊路線註解／經 source-recipe 行夾帶）取代；「Mislabel ordinary routes」改鎖 `evidenceScope` 的 none 判定；其餘有效負控未動。
- **回歸**：完整序列（JDK 25 子程序）667/667。Recipe ID、ticks、配方語意、REVIEW、Publication Gate、P4 Core、Registry Producer、Parser 均未改。
- **重新產生 Final UX UAT Vault**：見 PR 說明與 Vault 內 `UAT-README.md`；人工驗收仍為 NOT RUN。
