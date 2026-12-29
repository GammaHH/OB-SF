# SF5-MET R3 擴充驗收｜隔離候選

R2 96e4edb 與第一份 R3 eff5173 保留。最新候選從 eff5173 延伸，不寫 #40、#41、#42、共用 SCAN 或正式資料。本頁補充 [原始 Runbook](R3.md)。版本明細見 heads.txt、layers-summary.json 的 audit 及 addon-pins.json。Core 固定 3d284a6，沿用同一份 Java AST、NORMAL 和 Registry；Addon 由原候選固定來源重建後，重新驗證每個文件摘要及原始欄位。

## 分母

每格依序為 STATIC、UNKNOWN、N/A，VERIFIED 全為 0。每批耗電包含明載條件下的一次嘗試。使用穩態模型時明列首次相位或冷啟動差異。耗電不扣除發電。隨機產出不得把一次嘗試等同保證成功。配方、加工、衍生與委派不能合計。

|層|筆數|每批耗電|加工時間|
|---|---:|---:|---:|
|P5 登錄|1237|778 / 0 / 459|778 / 0 / 459|
|P6 登錄|1107|69 / 173 / 865|18 / 175 / 914|
|DynaTech 加工|552|465 / 9 / 78|537 / 13 / 2|
|ExoticGarden 加工|225|0 / 1 / 224|0 / 1 / 224|
|InfinityExpansion 加工|333|315 / 0 / 18|269 / 3 / 61|
|Networks 加工|8|0 / 0 / 8|0 / 0 / 8|
|Supreme 加工|1686|1516 / 0 / 170|1500 / 7 / 179|
|P6 加工合計|2804|2296 / 10 / 498|2306 / 24 / 474|
|核心衍生|29|29 / 0 / 0|29 / 0 / 0|
|上述衍生設備變體|78|78 / 0 / 0|78 / 0 / 0|
|委派|21|2 / 12 / 7|2 / 12 / 7|

- P6 加工分母含尚待確認適用性的流程。10 筆耗電未知包括九筆純 RecipeType 登錄與一筆世界轉換。加工時間另含花藥台、三筆 Orechid、三筆 Strainer、七筆共用計數器 Quarry、其餘依 coverage.csv 的 processingTime 欄查核。條件不齊就取 queue.json 的來源指標回查。
- 159 筆 Supreme 登錄具 477 個可追溯的可能來源，保留 NULL 和原 Recipe ID。這些對應不授予唯一機器、Preferred 或正式寫入資格。技術加工、機率加工與分階段收集分開，stages 原樣保存。MobTechCollector 的 6200 J 限首輪就有第二張卡、全程供電且輸出暢通。TechGenerator 只涵蓋四個加成槽空白的基準。DynaTech 時間取已換算 ticks，不再除速度。Networks 網路電力保留獨立單位。委派附魔的動態公式、充電台成功轉移、網路成功費用不充當已知整批值。
- layers.json 為準備匯入的逐筆參照，依 provider、layer、ref、machineId、version 回查 registry.json。layers-summary.json 列每個 Addon 的各層，含零筆。源資料保存 timing、speed、stages、energyPerTick、energyPerUse、energyProduced 和 delegated.settings。每個流程均比對完整 sourceRecord。沒有改動共用 Publication Gate。未提供 BIO 正式寫入授權。

## 解鎖與生產經驗

- Core 260 組與 508 目標，加 ExoticGarden Kitchen 一組一項 30 級、InfinityExpansion 24 組 146 項。合計 285 個命名空間鍵，655 個最終關聯。InfinityExpansion 設定檔 enable-researches=false，僅為檔案證據，禁止據此宣稱實機成本 0。DynaTech 無研究字串、Networks 只有配色、Supreme 只有本地化，詳 addon-research.json 的 Java 樹與搜尋位置。缺少直接或外掛註冊證據的項目仍為 UNKNOWN。
- ResearchSetup.java 185–186 的煤炭發電機與生物反應爐同用數字 173，註冊費分別為 14、18 XP_LEVEL。PlayerProfile 未重載前依研究物件識別；JdbcStorage 127–137、298 與 LegacyStorage 49–55、120–134 會按數字還原所有已註冊同號研究。兩項不在本輪 NORMAL 產物列中。保留兩個鍵與 storageAliases，禁止自動加總或選一價。實測需兩個乾淨帳號分別只買一項，比較付款前、付款後和重新登入後兩項權限。
- productionXP.input 和 output 分開。模擬艙 21 筆按卡片等級與 xp-multiplier 交叉驗證，入帳為 XP_POINTS，存入設備與玩家提領分開。其餘 2783 筆加工 XP 尚無完整雙向證據，保留未知。actionXP 另列知識瓶使用扣 1 級、屠夫機器人及礦脈符文經驗球，未攤入製造配方或解鎖。
- 重建研究證據使用 Node 24 執行 extract-research.cjs <git.exe絕對路徑> <含五個原始碼倉庫及InfinityLib的目錄> <InfinityExpansion設定檔> <不存在的輸出json>。固定 commit 不依工作樹內容，僅讀取，核對檔案 SHA 與 JSON 結構。不同設定或版本需重新審查。Replay.ps1 使用證據包 inputs，驗證 11 檔，routes.cjs 另需 R2 輸入。

## Probe

build-probe.cjs 已加入限 console 的排程命令。隔離模板只綁 127.0.0.1。未提供 EULA 或既存授權的可啟動世界，不啟動。啟動條件依 R3.md。實驗室中僅在 met-fixture 世界已載入、plan.json 存在、furnace 開關及 agent 啟用時使用。輸入 obsfsf5registry sample BASELINE 600，最後一欄為 MC ticks，範圍 1–6000。自動等待並保存一次 bundle，禁止重疊。另支援 NO_POWER、RESTORE、NO_INPUT、OUTPUT_BLOCKED、UNBLOCK、SHARED_UNLOCK，各情境由操作員先建立。自動採集不會替玩家解鎖或調整電網。

sample.cjs <建置目錄> <新輸出json> <bundle目錄...> 核對兩檔雜湊、版本、Exporter、session、時間窗與設備範圍。未排除外部補電時僅記錄淨變化，整批實扣維持 null。SHARED_UNLOCK 檢查逐項 getResearch()、數字 ID、啟用、成本和反向關聯。NONE 僅代表當次啟用物品明確無綁定。實付與權限變化仍須獨立觀測。命令、模板、合成測試均不代表實機已運行。

P6 隔離模板使用 prepare-lab.cjs 的末尾選項 p6，未指定則採 Core。P6 選項核對 addon-pins.json 五份 JAR，每家僅允許一份。全新預設設定與原始 Registry 快照不同，實驗前須比對。只有電爐及既有 Hook 支援實際設備事件，不將 Addon 註冊匯出視為五家完整動態覆蓋。
