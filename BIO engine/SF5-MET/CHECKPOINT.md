# SF5-MET 第二輪｜2026-12-26

## 2027-01-01 ｜ PR #50 獨立驗收 R1 整改

- Dot 受審版 60bd3fcfa111036acc73e6daeb813af43e004fb5。原腳本於暫存 Git fixture 重現兩項 READY 且可寫入。沿用 HH V-02 真人功能 PASS，未重跑完整真人 UAT。
- DOT-V55-N01 改為每次解析均驗證儲能層級。原值移位及改值移位皆 BLOCKED，復原後 READY。非法欄位勾選只記錄進度。
- DOT-V55-N02 以配方路線語意識別 MET 所有者，按同一路線比較前後值。NEW 正確隨配方移動可放行，留在原位需人工審核。既有 BIO 保留原有內容保護。無法辨識的舊快照與歧義須從可信來源重建。
- Claude R1-F01 已重現，修復唯一舊路線退役誤擋。核對缺少內容後另審能量移除，核准後讀回其餘配方值不變。Claude R2 靜態 APPROVE，五檔 242/242 通過。隔離報表無 binding 的舊值仍按索引顯示，重排時需另核對，隔離 HOLD 不變。原始回件與整改日誌位於本機 D:\P6T-Recovery-20270101-0110\Duet\N12-60bd3fc-R1。最終版本及 CI 見 [PR #50](https://github.com/GammaHH/OB-SF/pull/50)。待原獨立驗收方定向複審與 HH 放行，正式寫入、發布與 Dune 全域驗收維持 HOLD。MASS DEC 未啟動。

## 2027-01-01 ｜ V5.5 功能凍結與 V-02 真人驗收

- HH 確認 V-02 真人功能驗收通過。原唯一例外 MET_INVALID Checkbox Finding 已由定向回歸與 Claude 複審關閉，未重跑整套真人 UAT。勾選只記進度，仍阻擋非法值，不寫入核准。修正 Preview 並完整重掃後才移除。診斷達上限時舊紀錄可能保留至下次完整重掃。
- Claude R1、R2 靜態 APPROVE（回件 a1a2ffb3-24a6-4ac7-8523-2e8009eea0b6、cedf9ed2-fab0-4e32-b1b5-97d4cf35da39）。首輪 CI 阻擋後只移除六檔共 12 行註解。未變更 Hook 或 CI。最後兩次本機測試遭拒，動態證據來自 CI。
- 功能版 aac0b4a546e5684bae284415ac97bc409f5854da 的 [CI 52999145159](https://github.com/GammaHH/OB-SF/actions/runs/52999145159) 三項通過。Node 1195 通過、0 失敗、3 略過，Python 29、Linux P4 127 通過。已核對 Checkbox、UAT-R1 Mini SCAN、SCAN template 實跑。文件提交後的候選 SHA、獨立 CI 與證據索引見 [PR #50](https://github.com/GammaHH/OB-SF/pull/50)，舊 CI 僅對應功能版。
- Duet 獨立驗收及 HH 最終放行待辦。正式寫入與發布 HOLD，Dune 另案。MASS DEC 留待下一階段。以下為歷次紀錄。

GammaHH/OB-SF，D:\OB-SF-MET，codex/sf5-met，鎖定工作樹。基底 d23a9d0fd865c0d92a8f7dc67d934093391f34dd。寫入者 codex-OB-SF-Codex-2。HH 本輪授權本地 commit；不推送、不建 PR、不合併。候選 SHA 由證據包 HEAD.txt 記錄。原工作區 P6-T 和正式資料未改動。

## 已完成與證據

- 使用固定 SF5 AST 及 19 份同 commit 原始碼／描述檔，另重用 AContainer 節錄。260 個具命名空間的研究、508 個靜態物品關聯，未解析表達式 0。8 筆字串走 getById，空 String 陣列無直接成員，16 個 EnderTalisman 為載入時候選。179 的屠夫機器人關聯被 191 取代，未證明實服啟用狀態。詳見 ROADMAP。
- 結果在 開發資料/met-20261226154256576。rates.json 以每一維的 STATIC + VERIFIED 除以總數扣 N/A。UNKNOWN 留在分母。STATIC 表示具來源的參數或推導，無法替代完整執行模型。VERIFIED 全為 0。2344 筆候選全 HOLD，未寫正式資料。
- P5 的 563 筆對應含 165 筆既有 verifyProcessingRows 核對及 398 筆機器、順序 ID、數量與單一輸出唯一匹配。後者保留原 stack 摘要，尚待完整堆疊與條件核對。P6 五份候選有 316 筆配方與 process 精確按槽位或順序材料及輸出對應，僅其中 17 筆具可列入的耗電與時間參數。未把按鍵觸發當成立即產出。
- recipe、process、registry 三層重疊。P5 1237、P6 1107 皆含待判定適用性的候選。另有 2804 個 process、1391 筆 Registry。coverage.csv 可依 gate、missing、energyStatus、timeStatus 篩選。manual.csv 保留 99 行既有備註索引，含 96 行 level。
- Node 24.19.0，JDK 25.0.5。開發資料/met-test-20261226154311737.log 和 .err。808 項，807 通過，0 失敗，1 跳過。10 項 MET 有實跑。缺 OBSF_ADDON_SOURCES、OBSF_ADDON_SNAPSHOT、OBSF_ADDON_CORE、OBSF_ADDON_JARS，未驗收固定 Addon 重播。前輪失敗記錄保留在原 met-test-20261226134608077 與 met-test-20261226134755295。
- 開發資料/met-java-20261226154305760，Hook 編譯成功，兩份 Java 均經 javac parser 檢查。Exporter 尚待 Paper 與 SF5 類別路徑編譯。實機 NOT RUN。先前兩包舊紀錄在 開發資料/met-20261226135400046/probe-summary.json，無連續、隔離供電的熔爐驗證。
- 證據包 SF5-MET-20261226-1545.zip 位於本工作樹的 開發資料。解壓後於同版本工作樹，以 PowerShell 7 執行下列命令，Package 指向內含 inputs、results 的資料夾。原包封裝前已用獨立輸出重播，7/7 SHA-256 相符。

~~~powershell
Set-Location -LiteralPath 'D:\OB-SF-MET'
& '.\BIO engine\SF5-MET\Replay.ps1' -Package '.\開發資料\SF5-MET-20261226-1545'
~~~

## 待辦

依賴快照 #39 af85031、#43 97e984f、#40 69d5274、#41 550cae2、#42 44511df，不代表當前 PR 狀態。待新 main 和候選負責人協調後再接正式 Gate。先補有效設定、設備行為、實機及 P6 獨立來源，保留未知值與既有 Preferred。獨立互審、dot／Duet、CI、正式驗收均未執行。無 V7 最佳化。

## R3｜2026-12-26｜HOLD
唯一寫入者 codex-OB-SF-Codex-2，D:\OB-SF-MET 鎖定 codex/sf5-met。基底 96e4edb，候選見 開發資料/MET-R3/review/HEAD.txt。無 push、PR、合併或正式寫入。克姐依原對話唯讀複審，dot/Duet 待驗。先前段落為歷史。

- P5 1237 筆，兩軸均 778 STATIC、459 N/A。P6 1107 筆，每批耗電 68/244，加工時間 18/196。全體 VERIFIED 0，HOLD 2344。UNKNOWN 依序為 DynaTech 12/14、ExoticGarden 0/0、InfinityExpansion 2/2、Networks 1/1、Supreme 161/161。另列 2804 process、1391 registry、29 衍生路徑 78 變體，68 有靜態模型。五 Addon 重建後配方 ID 與內容差異 0。Core 使用固定 AST、NORMAL 與 Registry 快照。
- Research 260 組、508 目標、0 未解析。最後綁定、停用、註冊與有效值分離及單位測試通過。實服有效值、觀測與非原生無研究證明仍缺。Exporter、Hook、Agent 已建置，10 個轉換預檢零錯誤。lab-20261226172721 僅隔離模板，伺服器未啟動。詳 R3.md。
- Windows Node 807 pass 1 skip，疊加 981 pass 1 skip，Python 29 pass。跳過的 pinned replay 與另行五組實際重建分列。mutation 8 executed 8 killed，其他 0。Windows 重播及 Ubuntu 24.04 重建各 9 檔相同。Ubuntu Node 39/41，缺 pwsh 的兩項封存失敗。Ubuntu Python 補 Node 後 29 tests，9 failures 1 error，含缺 pwsh、bash 路徑假設、Windows gitdir。原失敗保留。自動核准拒絕 GitHub codeload 批次及 Microsoft 套件索引，使用既有來源，未變更共享環境。
- 開發資料/MET-R3 下 stack 為隔離本機疊加，保留 #43 與 MET 共同模組差異。logs、toolchain、p6-replay、linux-deps、lab、mutations、review 皆留存，無常駐監控。只供重現。正式發布須補實測、解決 UNKNOWN、核對最新候選、獨立審查與 HH 驗收。

本地候選 eff5173。更正模板目錄為上述實際時間戳。提交 Hook 缺詞法器跳過 1 檔。149 件封裝核對，review.zip SHA-256 3D21D84238F4A0C39757038733530CF56C10114DDC3D1A5CA99340C332243957。克姐複審 73f43b46-a2e6-4e4a-b8e8-2577ab218c13 已投遞，未確認開始。這份 L0 更正由 codex-OB-SF-Codex-2 保留，隨下一次授權實質變更納入。

## R3 擴充｜2026-12-26｜正式 HOLD
- GammaHH/OB-SF，D:\OB-SF-MET，codex/sf5-met 仍鎖定。唯一寫入者 codex-OB-SF-Codex-2。基準 96e4edb，前版 eff5173，自本版納入前輪 L0 更正。新 SHA 與雜湊見 開發資料/MET-R3/review-layers/HEAD.txt、manifest.json。未推送、未修改其他 PR、SCAN 或正式庫。
- #40 69d5274、#41 550cae2、#42 44511df 經遠端核對不變。採用已核實同源的五份重建候選，逐筆對帳 1107 登錄、2804 加工、29 衍生、78 變體、21 委派；與 R2 比較五家登錄 ID 和內容差異 0。完整資料見 [R3-layers](R3-layers.md)。P6 加工耗電 2296/2306、時間 2306/2330，尚缺 10/24。登錄層另有 173/175 未知。全部 VERIFIED 0。
- 285 研究鍵、655 目標，數字 173 為兩個名稱共用。新增設定停用與重載測試。模擬艙 21 筆 XP，2783 筆加工 XP 未完整證實。前次斷言誤把後增的三項分階段來源排除、誤認 173 唯一及兩項必有 NORMAL，另有只覆寫進度圖示的委派被阻擋，均依原始證據修正並新增負控，保留失敗紀錄。
- Windows 810 PASS 1 SKIP，Ubuntu MET 11 PASS，11 份重播相同。10 mutation 全 KILLED。Python 前輪 Windows 29 PASS，Linux Hook、封存限制未解除，未重跑。隔離疊加前版測試不替新版背書。Windows 全套後僅另增 p6 模板選項並實際建立及核對。正式 CI 未執行。
- 工具鏈 toolchain-20261226180139712。電爐/研究排程已編譯，10 個轉換目標零驗證錯誤。Core 及 P6 模板 lab-20261226175637（先前建置）、lab-20261226180201，僅 P6 模板含五 Addon，兩者未啟動。實機、負控、實付 NOT RUN。新增 run-20261226175653934、linux-layers、final-mutation、addon-evidence、logs 與舊版均留存，不清理其他人資源。無監控或伺服器程序常駐。
- 前版已投遞的克姐複審不代表本版。最新候選須比對 HEAD 及證據包，待原 session 可接件再交接。dot／Duet 與 HH 驗收前禁止正式整合與發布。

## R4｜隔離重播
- [R4 證據與限制](R4.md)。保留 ccc6f9c。Windows Node 通過 814、跳過來源環境重播 1、失敗 0。Python 29 通過。Ubuntu MET 15 通過，兩端 14 個檔案 SHA-256 一致。突變執行 10，KILLED 10，其餘 0。
- main d3d1c52、#40 88ff22a、#41 0e96c7a、#42 6a38a72。隔離 #42 疊加行為差異，樹 be7be23725cdbffd827d636d0641164efc0a4c9b，20 個測試檔共 213 通過。未合併，未推送。
- 開發資料/MET-R4/review.zip 存放輸入、重播、隔離測量、日誌及差異。原插件雜湊未變。指定 ae2b25cd 離線，舊通知誤投未審。保留覆核與正式發布 HOLD。

## R4 差異複審｜b76aabf 後續
- 原審查 REQUEST_CHANGES。修正 F1 的成功扣電與時間混用，P6 固定時間 2256/2320，64 UNKNOWN。F2 改跑實際測試。初輪 46 KILLED、2 SURVIVED、3 ERROR，補強後最終 51 KILLED、0 SURVIVED、0 SKIPPED、0 ERROR，含審查 41 及既有 10，案例有重疊。
- F3–F5 見 [R4](R4.md)。Windows Node 820 通過、0 失敗、1 來源環境跳過。Ubuntu MET 21 通過，14 檔相同。無開發資料目錄的 Git archive 重播成功。未重跑實機、Python 或整合樹。原始證據保留，差異包位於 開發資料/MET-R4/fix1/review.zip。等待差異裁定，正式 Gate HOLD。

## R5｜交 HH 差異複審
- V-01 核對 Addon 版本後發現七台容量差異，隔離服首次啟動的兩台 Supreme 備用值由 R6 另行處理，2804 條流程能耗與週期差異 0。V-03 新增 8 個指定突變，連同既有 51 案皆由斷言攔下。V-04、V-05 見 R4.md。
- V-02 屬開放中的 #39、#43，正式防護未整合。開發資料/MET-R5/V-02.patch 僅在副本通過無標記、HOLD、偽造 READY 測試。合併樹測試及差異資料另存 MET-R5。未啟服。重大驗收附條件，發布 HOLD。

## R6｜交 HH 差異複審
- 以 9084a09 為基準。Core 沿用伺服器快照，附屬設定均標示隔離服首次啟動。兩台 Supreme 電容依 configReads 和上限各推得 16,000,000，保留首次啟動備用值，正式有效配置留空。其餘五台不變。見 R4.md。
- 比對 2,804 筆四項數值差異 0。既有 59 及新增 8 個突變均執行且 KILLED。交付目錄為開發資料/MET-R6，回歸狀態以該目錄的逐案日誌及 README 為準。
- V-02 仍阻擋合併與發布，等 HH 宣告 P5 主線 SCAN 完成後才另案整合。V-04 等待設計核准。未啟服。

## MET-I1｜BIO-UAT1｜2026-12-30｜HH 真人 UAT 15/15 PASS

HH 已確認候選 10cf7f9792eda9616e5233c7407c2570d9f3dde7 的操作指南全部通過。實測 Tree 為 7f8dd54ae8b7d92c99f8eb3a4970c54be6175688。Claude 的 APPROVE 適用同一候選。

- A1–A6（6/6）通過。核對乾淨 Preview、碳的 16 條路線、官方預設耗時及能量、零值省略與設備儲能。
- B1–B6（6/6）通過。核對人工增改刪、SCAN 勾選與重掃、再改須重勾及非法值阻擋。V-02 已整合，隔離批次確認後仍保留 MET_HOLD。
- C1–C3（3/3）通過。核對 Obsidian 選方表單、重新開啟後的選擇及儲能顯示。

本次後續文件提交更新 [BIO產生流程](../../BIO-相關介面/BIO產生流程.md) 的指令速查與人工操作說明。程式、資料與發布資格不變。既有 Node 1,146 通過、3 項環境缺件跳過，Python 29/29，離線重播 14/14。MET-I1-15 仍為 Low，正式服間隔匯入前須先補 D6 回歸。

真人驗收限上述 15 項。正式發布仍 HOLD，等待 CTO 裁定。未授權推送或合併。

## 2026-12-30 ｜ MET-I1-AUTOCRAFT-TIMING-01 ｜ PARTIAL

[實驗設計、版本、重現及證據](autocraft/EVIDENCE.md)。專屬工作樹 D:\OB-SF-AutoTiming，codex/met-i1-autocraft-timing-01，HEAD 0c3f15830da9fb47c067500dc72cd01d7b57a1ca。Codex 本機未提交。編譯及合成回歸 11/11 PASS。舊 R4 布料兩批各 16 J，間隔 10 MC tick。現版 0/210，實機 BLOCKED，開發資料/MET-I1-AUTOCRAFT-TIMING-01/lab-20261230210919712-guard.json 記錄 5592 MiB，未達 8192 MiB。資源足夠後執行 Run.ps1，核對電動熔爐、布料、電動馬達及三組負控的原始紀錄，再裁定適用範圍。V-02 HOLD，UAT1 既有 15/15 不變。

## 2026-12-30 ｜ MET-I1-AUTOCRAFT-TIMING-01 ｜ PASS（限三樣本）

前次資源阻塞已解除。lab-20261230212249345 可用 9270 MiB，隔離服正常退出。[實測與重播](autocraft/EVIDENCE.md) 覆蓋 3/210。電動熔爐暖機投料至首批 1–10 MC tick，布料與電動馬達交叉驗證，147 個穩態間隔全為 10 MC tick，168 批各 16 J。缺料、15 J、滿箱皆無耗損，解除後 5 MC tick 恢復。原始 fixture.json SHA-256 966D92EC03598001414F2C9BDB1C1103120C59AE5C439A5974E7B62E0DA36BF6，固定重播 PASS。保留原始樣本，未推定其餘 207 條，待 HH 裁定是否另呈現穩態節拍。V-02 HOLD 與既有 UAT 不變，未提交或發布。

## 2026-12-30 ｜ MET-I1-FINAL-CLOSEOUT-01 ｜ 提交 CTO 審查

AutoTiming 分支 codex/met-i1-autocraft-timing-01，工具提交 b54ce2e0456903ad5f37385a59b2df293184b119，繼承 Guide 0c3f15830da9fb47c067500dc72cd01d7b57a1ca。HH 10cf7f97 原驗收 15/15 保留。[問題矩陣與決策](autocraft/FINDING-CLOSURE-MATRIX.md)。首輪 Claude 指出 MET-I1-16、17，修正選方檢查與多瓶空間條件。3 直接、206 靜態、1 例外（附魔金蘋果）、0 未解。278/278 定向回歸、11/11 分析測試、168 批重播通過。每批 16 J、穩態間隔 10 MC tick、滿載平均 −32 J/s 只進候選證據，BIO 仍 UNKNOWN。MET-I1-15 持續追蹤，V-02 HOLD。無正式發布。

交接根目錄 D:\MET-I1-0101-evidence\Final-20261230。最新複審、還原與清理紀錄見交付包。待 CTO 裁定欄位映射與 P5 選方例外，重大驗收另案。未推送、未合併。

## 2026-12-31 ｜ V5.5 MET 隔離欄位核對 ｜ V-02 HOLD

- 接續 `D:\OB-SF-Archive\HH-V55-Recovery-10a071d4\candidate`，`codex/bio-search-v55`，HEAD `10a071d43247a132baa68e6145da31629e216234`，提交樹 `5b8f3091478047e3a89a07989efc022925990c92`。前一節之後的裁定見上層 `SESSION-HANDOFF.md`、`RESUME.md` 和 `handoff/CHECKPOINT.md`。補送 3/3、交接 15/15、搜尋介面覆蓋 7/7 雜湊相符，保留 V4 舊檔移除與 V5.5 新檔。原 R2 和 HH 8/8 限基底，搜尋介面 175/175、還原後 62/62 為過往定向紀錄。
- 本輪 Codex 單一寫入，僅本機未暫存。沿用 210 條強化自動合成滿載參數，附魔金蘋果仍有選方例外。新隔離清單保留欄位原值及路線身分，用現有 Checklist 重掃核對人工值。適用範圍暫定為每條有證據的 MET 路線和有儲能證據的設備頁，詳見 [BIO 產生流程](../../BIO-相關介面/BIO產生流程.md)。只在審核表與 JSON 記錄結果，未改 Preview 顯示、正式寫入或解除條件。清單內的雜湊可核對異動，不能取代獨立可信來源。
- 本機證據 `開發資料/MET-V55-20261231/`。程式與測試四檔清單 `review-20261231-123538-781.sha256`，清單 SHA-256 `2BAAE5AEC8E7BB3ED10B39F9C4A74817D65D7345A0E3FB6BC152E874A9299DDF`。Node 24.19.0 定向回歸 `met-bio-regression-20261231-123458-586`，37 檔 606/606，0 跳過。首輪 `focused-20261231-123240-071` 因暫存路徑過長，ZIP 建立失敗 1 項，改回預設暫存目錄後單項及上述回歸通過。
- 舊六份 Preview 和清單從核對過的內包另複製。第一次重播誤將所有 formal-update 當作人工補值，保留 `legacy-scan-20261231-123751-196`。依原始六份審核報告逐批比對，`legacy-scan-20261231-123807-416` 全部 BLOCKED，4 更新中僅 3 需人工核對。缺少新快照時不判定有效值。這不是新一輪 HH 真人驗收。
- **Dune 治理驗收受阻。** 專案檢查器基線與修改後均 CHECK COMPLETE。`dune-adapter-diagnostic-20261231-123843-344` 保存全域 Core 對 candidate 的 Stop 離線診斷。exit 0 但回覆 `Dune project adapter requires normal project trust review.`。未改信任或 Hook。待 HH 透過正常流程審查此確切根目錄，並驗證真正的生命週期。初始工作目錄 D:\OB-SF-Codex 的信任不適用於此副本。
- 兩次驗證整改均已保留，未授權對外協作、提交或發布。新差異待獨立互審、完整回歸、真人及重大獨立驗收。V-02 解除仍需另案授權和 HH／CTO 裁定。未動正式 Vault，未部署。07、08、15、19 和遊戲內退桶拆疊繼續追蹤。

## 2026-12-31 ｜ V55-Cycle-1817 ｜ R1 送審

- HH 續授權本機開發、離線驗證、Claude 日常互審與整改。沿用上節根目錄、分支與 HEAD，Codex 單一寫入，全數未暫存。證據根目錄 `開發資料/V55-Cycle-20261231-1817/`，`resume` 保留動工前差異，原輪 76 筆證據核對相符。以本目錄 ROADMAP、上層交接與 V5.5 欄位契約為準。
- 搜尋樹切換配方和 RELOAD 連動耗時、能量，本頁設備另列儲能。隔離頁標示 HOLD 與審核入口，數字取自頁面，不作放行判定。附帶產出逐批標示，不推算庫存。SCAN 拒絕重複歸屬、批次與頁首衝突及缺檔。補上 MET-I1-15 的 D4–D6 與 G01 保留路線刪除、額外產出變更負控。未改正式欄位政策、Preview 省略規則或發布路徑。
- `node-all-20261231-182347-622` 跑完 82 檔，1158 通過、0 失敗、3 跳過（外部 Addon 來源、P6R 封存重播與離線 JAR）。`search-guards` 7/7、`met-guards` 35/35。`legacy-20261231-182725-670` 六份都 BLOCKED，四更新、三需核對、有效人工值 0。保留原本的無快照處理。
- `project-dune-20261231-182331-137` 專案檢查完成。`python-all-20261231-181954-858` 29 項中 28 通過，已安裝 Hook 測試找不到 candidate 的 `.git/hooks/pre-commit`。既有全域診斷保留，信任設定文字不能證明生命週期已通過。交 Dune 工程線依正常程序驗證，未變更或繞過。待 Claude 回件後核對候選、依證據整改並複審，另待 HH 真人與重大驗收。V-02 HOLD，禁止正式套用。

### R2 ｜ Claude 首審後整改

- 指定 Claude 工作階段 `a1449992-4f73-4e3e-be63-79f35e9477b3` 經 Bridge 對話 `c187fa1c-fbe2-4fe0-8be1-0c489cc9f8ea` 回覆 REQUEST_CHANGES。`CLAUDE-R1.md`，R1 清單及工作樹 16 筆含刪除已複核。
- F1 將標示改為「隔離預覽目前值」，確認狀態回材料審核看。F2 介面與 SCAN 共用隔離儲能位置檢查。N1–N4 補設備與材料、達上限時的實際阻擋總數與分批說明、缺損清單的局部警示、大小寫和 NFC 重複負控。N5 仍由全面 HOLD 阻擋，正式解除前須獨立處理未解欄位，不先訂正式政策。
- `review-red-20261231-183254-628` 先重現，`review-green-20261231-183337-302` 整改後 7/7。`control-D4` 至 `control-D6` 分別使對應斷言如期失敗，未改工作樹內的契約。`demo-verify-20261231-183349-225` 驗證實際隔離樣本的模擬搜尋、改值、重掃及還原。`legacy-20261231-183358-417` 6/6 保持 HOLD，`project-dune-20261231-183358-559` 專案檢查完成。完整回歸與 Claude 複審另記。

### 最新交接 ｜ READY_FOR_HH_V55_UAT_WITH_DUNE_HOLD

- 只供 HH 隔離操作。分支 `codex/bio-search-v55`，HEAD `10a071d43247a132baa68e6145da31629e216234` 未移動。工作樹保留全部本機成果，不可重設。程式與測試固定在 R2，`R2/FILES.sha256` 雜湊 `4010A43108ED492DAC53AF06DEE951EE0E3535B3AC412D2C3AC1C5B75C50049E`。複審後只追加本節與日誌，交付清單及完整差異見 `final/`。
- 原始證據皆在 `開發資料/V55-Cycle-20261231-1817/`。`CLAUDE-R2.md` 和 `bridge-messages.json` 記錄靜態定向複審 APPROVE，F1、F2、N1–N4 關閉，N5 留在解除 V-02 前。Codex 另核對 `node-all-20261231-183407-527` 完成，82 檔 1165 項中 1162 通過、0 失敗、3 跳過。外部 Addon、P6R 舊封存與 JAR 缺件，不列通過。未宣稱跨平台 CI 或全域治理通過。
- [HH 操作與驗收清單](../../開發資料/V55-Cycle-20261231-1817/HH-UAT.md) 與 `HH-V55-UAT.zip`。72 檔已核對，`zip-test-logs` 保存解開後依說明重掃兩批的結果。樣本首次組裝漏用本機路徑索引、初次模擬誤用 SF-Test 資料夾，已按介面規則修正，診斷及臨時副本一併保存。參見 `DELIVERY.md` 的保留與復原清單。
- HH 待辦為真人畫面與逐項操作、欄位適用層級及例外裁定。07、08、19、附魔金蘋果選方和遊戲內退桶拆疊延續原追蹤。Dune 工程線須驗證正確根目錄的 Hook、信任及實際生命週期。正式解除前另需未解欄位獨立阻擋、dot／Duet 重大驗收、HH／CTO 與發布授權。未修改正式 Vault、Dune 或共享設定，未提交、推送、合併或發布。

### 2026-12-31 ｜ UAT-R1 差異送審

- 接續 1817 最終未提交成果，HEAD `10a071d43247a132baa68e6145da31629e216234`。HH 已通過 A1、A3、B1～B3、C3、D1 及 A2 配方樹與材料計算。這輪只核 A2 複製 Markdown、C1、C2、補值工具與審核生命週期。
- [HH 裁定](../../開發資料/V55-UAT-R1-20261231-2055/HH-DECISION.md) 優先。MET 選填，Parser 留白不生工單。已寫的零值及明示狀態保留 MET_UNRESOLVED，非法值或層級標 MET_INVALID，均無核准捷徑。N5 只阻擋實際未解問題。有效人工補值依原 SCAN 核准，改值須重審。
- 新增「補充 Preview MET」Templater，耗時／能量按配方，儲能按頁面。原 Mini Parser 手動入口沿用。審核報表保留已確認對照和達限未重驗進度，2000 上限不變。2001 條留白及後段浮現測試通過。全套初跑發現 Preferred 已確認對照遺漏，補回後 p5-closure 84/84。完整複跑與新 Claude 裁定見後續交接。
- 證據根 `開發資料/V55-UAT-R1-20261231-2055/`，保留 baseline、失敗及回歸紀錄。未進入真實 Obsidian、Templater 或遊戲。V-02 HOLD，Dune 另案，無 Git 發布權。

### 最新交接 ｜ READY_FOR_HH_V55_UAT_R1_WITH_DUNE_HOLD

- 原 Claude 回件 `ece476db-c663-4b2d-9ac8-66d117618963` 要求修正模板隱式插入。用未修剪的模板與游標替換模擬重現。R2 明確 return，拒絕、成功或取消都不會再插入輸出。另修裸行漏報、MC 連結與異常重複、舊快照缺獨立碼。
- 複審 `3f320558-358a-4046-bfbb-ac4732c2729f` APPROVE 以 R2 全套通過為條件。R2/FILES.sha256 為 `29ADB70EE43610B4CE03592A56BCA5259746BFA4054F8BF480E0B2DD5ACDEAD6`。`node-all-20261231-212304-099` 完成 83 檔，1180 通過、0 失敗、3 外部資料略過。定向 14/14。舊 R1 的 MC 連結負對照另已重現。審後只追加本交接及日誌。分支 codex/bio-search-v55 未暫存、未提交。
- [驗收包與操作](../../開發資料/V55-UAT-R1-20261231-2055/HH-Delta-UAT.md) 只用證據根的 `HH-V55-UAT-R1.zip`，SHA-256 `EE262704D2FFFBEDC7B8659A5C50A5224D8EF4800C7535E376466162F93F8616`。另見 [審核生命週期](../../開發資料/V55-UAT-R1-20261231-2055/REVIEW-LIFECYCLE.md) 與 [工程交接](../../開發資料/V55-UAT-R1-20261231-2055/DELIVERY.md)。還原依 final/FILES.sha256 與 overlay，舊 R1 只供追溯。
- F1、N1～N3、N5 結案。N4 待 HH 裁定明寫 NOT_APPLICABLE 是否可結案，現維持未解。HH 另驗真實編輯器拒寫與游標、補值、C1/C2、A2 複製。V-02 HOLD，Dune 全域驗收沿用阻塞，無重大驗收與正式發布。

### 2026-12-31 最新交接 ｜ READY_FOR_HH_V55_SCAN_UAT_WITH_DUNE_HOLD

- 從 2055/final 未提交差異續作，codex/bio-search-v55 的 HEAD 仍是 `10a071d43247a132baa68e6145da31629e216234`。新增 [[BIO 掃描與材料審核]]。選批次後直接執行 SCAN、開啟審核表、確認後重掃。日誌在 `開發資料/SCAN/`。原 CLI 保留，發布及封存授權不變。README 由 Claude 提供，Codex 核對後原樣收錄。
- [交付與證據](../../開發資料/V55-SCAN-20261231-2253/DELIVERY.md) 收錄 R1～R3、原始失敗及回件。Claude R3 訊息 `cdc9ac6f-f92c-494b-90c0-c688112b7de4` APPROVE，SCAN N1～N5 結案。R3/FILES.sha256 為 `8470803E6CA97CF2212042DE7379D880E57245F811BEAC9409E6A9A5FA36A5D9`。全套 `node-all-20261231-231014-794` 共 84 檔，1194 通過、0 失敗、3 外部資料略過。定向 14/14。回歸後已逐檔核對，最後只追加本交接及日誌。
- HH 開啟 `D:\OB-SF-Archive\HH-V55-Recovery-10a071d4\HH-SCAN-UAT-20261231-2253-R3`，見 [四組差異驗收](../../開發資料/V55-SCAN-20261231-2253/HH-UAT.md)。備份 `HH-V55-SCAN-UAT.zip` 的 SHA-256 是 `D61C414A4809D5821C76CAAC98065375B8F0BD6346B17774CE740B4EA915DC84`。舊 UAT 副本、勾選及設定原地保留。
- 真實 Node、CLI 及解壓後的五次樣本掃描均已驗證。Templater 與 Obsidian 編輯器、索引、分頁及通知使用離線模擬，待 HH 真人確認。上輪 MET 的 NOT_APPLICABLE 裁定仍待 HH。Dune 另案，V-02 HOLD，沒有更改正式 Vault、信任、Hook 或正式寫入流程。未暫存、提交、推送、合併或發布。
