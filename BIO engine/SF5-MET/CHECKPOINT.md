# SF5-MET 第二輪｜2026-12-26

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
