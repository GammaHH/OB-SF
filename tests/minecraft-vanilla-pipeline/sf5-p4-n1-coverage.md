# P4 N-1 證據守門回歸

## I-1 整合基準

#36 的獨立審查提交為 7c195f5f164c98e4c66f27ffa14386fd9ff1be95。整合採用 #34 的 3129131d0e0921ee1e6573222b21ece98212174b，保留兩個父提交。下方歷史數據只描述原始 Delta。

- S37 在既有物品加入同機器、同材料但不同 ID 的第二條 REVIEW 路線。recipes、machineRecipes、REVIEW、multipleRecipes 各加一。先直接驗證 Full，再要求 applyP4Rows 報 existing route cardinality。移除唯一性檢查時應得到 Missing expected exception。
- m08m 取代原 m08 的定位。只移除 GOLD 守門中的 FLUENT_RECEIVER 檔名及行號存在性檢查，保留三項 definitions、正整數秒數、PostSetup 時間及方向檢查。
- S33p 將 integrateApprovedP4 的 approvedChain 呼叫替換為空鏈，保留 reconciliation 雜湊、verifyLineage 與 Full 檢查。使用已有完整 Bundle 與可解析的 Full 驗證未核准後代仍被拒絕。
- 變異只在隔離副本套用。所有正式證據與核准清單均沿用 #34。

## N-3 與 Evidence Inventory

整合提交 d206dee67df014ee4e014825653303bf6875e370。以下案例依 DUET PR36 獨立複審的 evidence/probes 和 scripts/probes.cjs.txt，在整合版建立永久測試。以原測試檔的 fixture 和兩個 context 為基礎，每例都有可通過對照，並比對預期拒絕原因。只在測試副本重設合成輸入的雜湊。

| 編號 | 如何隔離守門 |
| --- | --- |
| S06 | 改 registry 的 paperBuild，更新檔案長度、manifest 檔案雜湊及對帳中的 manifest pin。單留舊 registry pin 時整合必須報 registry SHA-256，補正後同一 Bundle 必須通過 |
| S16 | 兩個裝置及對帳速度一致，分測 10.5 與 −10。截斷結果都與零 ticks 相等，必須拒絕非正安全整數 |
| S21 | 更新上游粉末 bytes 與金錠 ingredients，維持 S19。見證與對帳維持原輸入，隔離上游完整 stack 比對 |
| S22 | 既有路線另加一個輸出，見證與對帳同步更新，保留第一個輸出與靜態身分 |
| S24 | 兩個 context 及其 report 共用同一 session ID，另測第三筆重複 capture。兩例均保留兩個不同 context |
| S31 | 對帳、裝置見證及上游材料數量均為 2 |
| S39、S40 | 各自更換材料或輸出的內層 slimefunId，同步上游、見證與對帳並加入對應定義。外層登錄 ID 不變 |

### 變異分類

- m01–m24（含 m08m）、S01–S40（含 S33p）依 DUET mergefix 各自變異一份乾淨副本。S36 由四路線警告斷言保護。S30 由 M-3 的拒絕原因攔截。S34、S35 拿掉分類過濾後，合成的 39 筆條件列讓整合正例觸發 21 筆數量守門。
- S01/S07 在正式入口互為備援，S03 由必傳 exporter pin 保證，S05 防兩次讀取期間被替換，S13 的 pointer 由相同機器建立，S23 已有 trace 與 snapshot 的 ticks 驗證，S29 在整合入口先篩選。這七項保留原本的等價、構造或縱深防禦分類，直接呼叫 applyP4Rows 時的限制見下方歷史表。
- #34 前輪六項與 H2-A R2 的 51 項另跑。原始 24 項與 DUET 的 m 系列相同，不重複計分。

Windows 整合對照為 registration 72/72、兩檔 127/127、完整 Node 669/669、Python 29/29。DUET 64 項中 57 項攔截，N-3 的 8 項各由對應測試攔截，共 10 個 Missing expected exception。其餘 7 項列於上方。另 6/6 及 51/51 攔截。真實 Bundle 投影與再重播 SHA-256 同為 2b677d74c2a0bc6e6b3ec669a52fc00b168360b2a2e47add2a3b46ea7dd28bba。

### 審查封包索引

| 路徑 | 內容 |
| --- | --- |
| integration/ | I-1 修正前失敗、修正後對照、S37、m08m、S33p 與獨立 Checkpoint |
| duet/、tools/duet/ | 64 項結果、各案 TAP 與精確變異內容 |
| local/new-mutations-matrix/、local/r2-matrix/ | #34 的 6 與 51 項、語法檢查及兩檔對照 |
| local/、CI/ | Windows 完整回歸、Structured Diff、跨平台 PR HEAD、checkout 與測試執行紀錄 |
| inputs/、outputs/、audit.cjs | 真實 Windows 啟動註冊證據、投影、再重播與 39 筆排除核對。Ubuntu 為合成 Bundle 專項 |

## 原始 N-1 審查（歷史）

以 21821cc24f69af4224bec1fe32717a31d5da9554 的 sf5-p4-registration-evidence.cjs 為準。編號沿用 DUET PR33 R2（023aa7b8）的 SUPP_RESULTS.csv 與 S*.diff。原 m01–m24 沿用第一輪 33ea2bbd 的語意，包含 m24 同時移除新路線衝突與重複 ID 檢查。每個變異從相同原始碼獨立替換唯一目標，在副本執行 sf5-p4-registration-evidence.test.cjs。#34 的 lineage 與 portable bundle 檢查保持啟用。

## Windows Node 24.19.0 結果

未變異 53/53 通過。m01–m24 全部 24/24、下列 A 類 15/15 及 S36 都由 ERR_ASSERTION 攔截。失敗判準包含錯誤訊息，不能用任意例外代替指定拒絕。

| 編號 | 目前位置與隔離方式 |
| --- | --- |
| S02、S04 | readSession 在 validateBundle 之後檢查。分別改為 startup-auto、追加無剩餘 slot 的事件。重算 fixture 檔案長度及雜湊，保留所有原指標。 |
| S08、S09、S11 | registrationEvidence 分別更改 match 序號、同步改 match 與 device 的機器 ID、替換既有輸入 bytes。 |
| S14 | 僅改對帳列的機器類別。 |
| S17、S18、S20 | 上游改 recipeType、分別改粉末 addon 與 enabled、替換 recipeOutput。 |
| S26、S27、S28 | applyP4Rows 既有路線分別改輸出物品、材料數量、同一行的 dispatch 檔名。 |
| S32 | 分別移除機器、材料、輸出定義。變異後前兩例漏拒，第三例發生 TypeError，三者都未提供指定拒絕。 |
| S37、S38 | 增加第二個同機器同材料的 sibling，或只換第 809 行診斷檔名。 |
| S36 | M-3 四條正反向路線逐條比對警告，另驗 REVIEW、registration-only、ticks。物品警告不替代路線警告。 |

## B 類逐項判讀

單獨移除條件時，S30 由 #34 既有 M-3 方向負例攔截。另 15 項存活。以下依目前整合入口的程式碼評估備援，存活本身無法證明等價。所有原檢查均保留。

| 編號 | 備援及限制 |
| --- | --- |
| S01、S07 | locateBundles 以 capture.context 分組，readSession 與 registrationEvidence 分別比對同一 report.context。直接傳入 sessions 時只有後者。 |
| S03 | P4 固定傳 exporterSha256，validateBundle 驗 manifest 與 plugin 後回傳 exporterBound。 |
| S05 | 第二次讀 registry 的位元組可能改變，首次 integrity 無法涵蓋兩次讀取之間的變更。 |
| S06 | manifest 釘選與檔案 integrity 已綁 registry，但不會比對對帳檔獨立列出的 registry digest。 |
| S13 | sf5-registration-trace 的 recipeKey 包含 machineId，pointer 來自該機器的索引。依賴同一份 snapshot。 |
| S16 | 截斷公式不能保證正安全整數。例如 4 秒除以速度 10.5（先乘 2）仍得 0 ticks。 |
| S21 | S11 綁定對帳輸入，無法單獨保證與上游 item 的完整堆疊相同。 |
| S22 | 一般列的材料比對及 GOLD 單項比對有部分備援。既有列只投影第一個輸出，runtime 可有多項。 |
| S23 | validateProcessingRecipe 驗非負安全整數，再由 match.ticks 比對。 |
| S24 | 不同 context 與每組 session 一致性不能保證兩組的 session ID 相異。 |
| S29 | integrateApprovedP4 已篩選分類與 family，直接呼叫 applyP4Rows 仍需原守門。 |
| S30 | M-3 測試要求 factory 拒絕 338，且指定錯誤，避免延後至上游堆疊檢查。 |
| S31 | 上游 item 與 match 相同不保證數量為 1，validateStack 只要求非負安全整數。 |
| S39、S40 | 上游以 item.id 找資料，validateStack 不保證內層 slimefunId 等於外層 id。輸入及輸出均需明確比對。 |

39 筆為合成的 NEW_CANDIDATE grinder 排除測試，結果只留 17 條既有及 4 條 GOLD 家族路線。未重播真實對帳資料，未觀察到未變異版本新增的錯誤放行。
