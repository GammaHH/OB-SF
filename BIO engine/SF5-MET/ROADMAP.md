# SF5-MET｜加工、能源與解鎖

## V5.5 功能凍結 ｜ 2027-01-01

HH 已通過 V-02 真人功能驗收。MET_INVALID 進度勾選例外已由定向回歸及 Claude 複審關閉。詳見 [CHECKPOINT](CHECKPOINT.md) 與 [PR #50](https://github.com/GammaHH/OB-SF/pull/50)。待 Duet 獨立驗收及 HH 放行，維持隔離、正式寫入及發布 HOLD。下一階段 MASS DEC 尚未啟動。

## 隔離契約 v1

1. inventory.cjs 讀取既有 Registry、Core Normalized、同目錄 Java AST 與 P6 candidates。來源版本、檔案雜湊和 JSON pointer 一起解讀。Registry SHA 是快照身分，不能代替有效 ticker 設定。machines 以 canonical ID 索引，defaults 以來源、設備和設定雜湊去重。provenance.receiverSettings 屬於成品設備，machineEvidence 屬於加工路線。
2. normalized 保留 recipeId 和 machineId，links 只對照登錄。processing 和 processes 中沒有 ID 的紀錄保留來源位置，不造 ID。batch、每次扣電、加工進度、週期各自保存。measure 的 PROVEN_ZERO 必須附證據，NOT_APPLICABLE 要有不適用的依據。UNKNOWN 與 UNSUPPORTED 不計完成。HOLD 只管 MET 候選，不撤銷既有決策。
3. research.cjs 只接受鎖定的 SF5 AST。ResearchSetup.setupResearches 的 key、id、defaultCost 和 SlimefunItems 參照依 itemDefinitions 對照。有效解鎖等級未知。按研究 key 計一次，物品的研究關聯不等同該物品每一條取得路線的必要條件。禁止將同名 SF4 Java 或未綁定的 researches.yml 當作 SF5 證據。
4. 將 registry.json 解析為 met，傳給 renderNormalizedReview 和 generateNormalizedBatch 的選項。metPreviews 包含 body、sourceRecipeRefs 和 publication。V4 用 parseBIO(body,{sourceRecipeRefs}) 還原，配方上的 machineMetrics 是結構化資料。scan 需要可信生成基準、獨立 Normalized item、設定和 decision，僅忽略頂層 updated。publishCandidate 只回傳已核對的字串。這是記憶體內契約，尚未連入正式 Publication Gate，禁止 met 寫入。原有 BIO 無標記仍走原流程。

## 靜態推導

SF5 3d284a62778991708f69274e4830c464e4aa8589。Java AST 5b2e74dbefc8a3d883c2c2607ae98c7e8d9baf1c8aaea09ce784ba422ca13fac。
ElectricFurnace extends AContainer，registerDefaultRecipes 第 37 行 lambda 對 MaterialChoice 呼叫 registerRecipe(4,...)。MachineRecipe 建構子第 13 行乘 2，AContainer 第 309–315 行除以速度。第 354–383 行先啟動，後續每次先 takeCharge，再判斷完成，完成時交付。無阻塞時 N=floor(4×2/speed)，扣 N+1 次，下一批啟動間隔 N+2 次 SF ticker。沒有牆鐘換算。

|熔爐|容量 J|每扣 J|速度|N|每批 J|連續週期 SF ticks|預設研究|
|---|---:|---:|---:|---:|---:|---:|---|
|I|64|2|1|8|18|10|170，15 級|
|II|128|3|2|4|15|6|220，20 級|
|III|128|5|4|2|15|4|220，共用|

每階 156 登錄。原始 4 秒參數只歸熔爐。其他鎖定 AContainer 子類需逐項確認類別及登錄 ticks。實機 NOT RUN。

## Probe 與後續順序

- prepare-probe.cjs <全新目錄> 在來源雜湊相符時輸出額外 ProbeHooks.java。既有鎖定 Hook 保持原樣。獨立建置及審核測試包後，測試服才可用 JVM 旗標 -Dobsf.met.furnace=true。未建立可部署 JAR。probe.cjs <instrumentation.json> 讀單一完整 capture 或同裝置事件陣列，輸出觀察值。混合資料先按 session、machine、deviceScopeId 分組，缺識別碼的組保持 HOLD。
- 在獲授權的隔離環境預充電後物理斷開發電與網路。記錄版本、配置、ticker interval、位置、輸入和輸出槽。三階熔爐各以相同配方連做兩批，按 executionId 配對，對照 operationId、開始扣料、每次進度、完成扣電與入庫、下一次啟動 MC tick。電量跨事件不連續、漏事件、壓縮缺口均不授予 RUNTIME_VERIFIED。
- 分別做無電、中途斷電、缺料、滿輸出槽。保留前後槽位、電量、操作狀態與恢復結果。核對零進度和卡住時是否扣電，禁止預設行為。
- P6 優先逐家族核對。DynaTech 煤焦爐多方塊，InfinityExpansion Data Infuser 玩家點擊與電量重置、Singularity Constructor 逐次投入，Networks Quantum Workbench 玩家觸發，Supreme Electric Core 搜尋與加工分段，ExoticGarden 世界採集與多方塊另判適用性。機率、多產物、動態倍率、完成扣電及冷卻要對應條件與實際實作。禁止把 requiredCharge 當實扣。
- 待新 main 整合各 PR 後重新對齊來源、補適用性和缺失 recipeId、驗證設定及 Adapter、接正式 SCAN 和 PUBLISH。再交由未參與者互審及 dot 或 Duet 驗收。V7 才比較產線。

## 第二輪資料契約與來源定位

固定來源根目錄為 [SF5 3d284a6](https://github.com/Slimefun5/Slimefun5/tree/3d284a62778991708f69274e4830c464e4aa8589/core/src/main/java/io/github/thebusybiscuit/slimefun5)。源檔副本及 SHA-256 收錄於本機證據包。

- ResearchSetup.java 106、135、192、204、299–331。八個字串項目為 CHAIN_HELMET、CHAIN_CHESTPLATE、CHAIN_LEGGINGS、CHAIN_BOOTS、ELYTRA_SCALE、ELYTRA、TOTEM_OF_UNDYING、TRIDENT。Registry 都有對應的啟用中 Core 項目。Talisman.java 133–152 及 EnderTalisman.loadEnderTalisman 說明動態綁定。研究若未啟用，不能假定實際仍有這些關聯。
- 主鍵是插件 namespace 加 key。numericId 僅供查閱。Research.addItems 162–165 呼叫 SlimefunItem.setResearch 751–760，會移除原先群組的物品，接著設定唯一指標。Research.register 301–322 按設定覆寫 cost 或清除停用關聯。因此兩組都啟用時 PROGRAMMABLE_ANDROID_BUTCHER 只需 slimefun:butcher_androids 的預設 32 級。191 停用不會回復 179。PlayerProfile.hasUnlocked 172–179 對無研究或停用研究放行。另有物品群組及權限門檻。
- SurvivalSlimefunGuide 999–1006 讀取物品的當前研究，SlimefunGuideImplementation 67–77 在一般生存模式扣 XP_LEVEL。免費創造模式例外。PlayerResearchTask 57–81、106–108 在事件未被取消後設定研究完成。須同時量扣款和完成，不能只看等級變化。XP_POINTS 及具 namespace 的其他單位不換算。registered、effective、observed 各有獨立證據，沒有量測時後兩者為 null。
- 靜態 AContainer 白名單來自同版 AST 直接繼承、無 tick、takeCharge、getSpeed 等執行覆寫的 14 個具登錄子類。EnergyNetComponent 61–63 要求容量大於 0，AContainer 394–408 扣電。EnhancedCraftingTable、GrindStone、MagicWorkbench 分別是同步交付、同步交付、60 MC ticks 排程，電力 N/A。時長 0 僅指同次呼叫內沒有排程延遲，並未量測牆鐘。
- Decision 讀取獨立 registry，Preview 同時保留 sourceRecipeRefs 和研究／設備證據摘要。隔離 scan 必須提供獨立基準、原始 item、machines、選擇、Reader、db、provider。candidateBIO(ticket) 取得可序列化的 body、索引、去重參照及 rowHash。readBIO(bio,reader) 檢查 V4 讀回結果和參照摘要。publishCandidate 只供純文字檢視，完整交接要用 candidateBIO。現有 Publication Gate 不接受此隔離結果直接發布。

## 採樣入口

prepare-probe.cjs 輸出獨立 Hook 和 Exporter。TickerTask.java 72–75、315–316 顯示 URID.custom-ticker-delay 為排程週期，100L 是啟動延遲。Exporter 使用 getTickerTask().getTickRate()、getResearches()、getAffectedItems() 與反向物品指標，產生 met.intervalMC 與 met.groups。確認兩個輸出來自相同配置與版本再比較。

probe.cjs 接受事件檔及可選的第二個 JSON 檔。第二檔使用 intervalMC、isolated、samples、met、unlock。samples 以 NO_POWER、NO_INPUT、OUTPUT_BLOCKED 為鍵，值為同一裝置的 extract 結果列。UNCHANGED 僅描述該段沒有變化，不自動通過負控。unlock 需包含研究鍵 id、item、other、levelsBefore、levelsAfter、survival、noOtherXpChanges、unlockedBefore、unlockedAfter、secondUnlocked、evidence。測試帳號以同一研究的兩件不同物品驗證共用；屠夫機器人另用 179-only 及 191-only 帳號對照。關閉其他經驗來源。輸出一律待覆核，原始槽位差異不能單獨證明實際扣料及入庫。

## R3｜2026-12-26
- 設備與 recipe、process、runtime registry、衍生路徑各自計數。用 rates.json 的 batchEnergy 與 processingTime 驗收，summary.json 的 raw 和 energy 只表示欄位存在。來源與重播見 [R3](R3.md)。
- 後續依 queue.json 採樣。先補 176 筆無唯一機器的取得路徑，再核對 Orechid 的兩筆機率產物。Supreme NULL 不能以同產物直接推定機器。研究需有效設定、停用與共享帳號對照。正式 Gate 與 V7 保留。

## R3 擴充驗收｜分層矩陣與研究
- 依 [分層契約](R3-layers.md) 分開追蹤登錄、加工、衍生、變體及委派。先處理缺失的實際工作站、世界轉換、隨機或共享狀態，再評估正式匯入。與 Vanilla Cycle 3 及 NORM-BYP1 協調前不改共用 SCAN。
- 解鎖費、加工 XP 支出、加工 XP 產出獨立。研究 ID 173 要驗登入前後，禁止用數字 ID 取代命名空間鍵。優先補玩家 XP、動態研究掛載與無綁定觀測。正式驗收與發布 HOLD。

## R4 後續
- [隔離驗證](R4.md) 後續依序核實 8 項取得入口、50 條缺充電時間、14 條非固定時間、135 條直接 XP 待查與真人扣款。先釐清 173 碰撞的產品處置，再決定正式解鎖顯示。維持獨立審查及 Publication Gate。
- BIO 語意比對只忽略符合格式的頂層 updated、created、last-modified 時間欄位。重複鍵拒收，level、Preferred、設備與配方內容仍須比對。
