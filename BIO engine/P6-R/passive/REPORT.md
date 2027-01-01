**目前狀態見 [CLOSURE.md](CLOSURE.md)。Claude REQUEST_CHANGES。無座標失配仍有假覆蓋，禁止生存驗收。下方為前版紀錄或待放行程序。**

# P6-1-R-PROBE-01｜離線結果與可觀測矩陣

基底 d3a4de51c98dfb122c5a440c0e554e59d829e586。只讀核對 SlimeFun5。以 plugins/Slimefun-5.0.0-UNOFFICIAL.jar 編譯，根目錄另有 Slimefun-5.3.3.jar，未取用。Paper API 26.1.2 build 74。五附屬與核心檔案雜湊符合 P6-2 expected。實際載入的版本、設定、玩家權限、舊 Agent 是否啟用與線上註冊仍須開服後核對。

## R0｜分母與有效性

P6-R/COVERAGE-MATRIX-R3.json SHA-256 為 52b874869e36ee3888f7b5a145ab74520eb0e841d653aba8e79b114268fd3158。核對每列 addon/kind/index 的 record 與五份 candidates，九種原始索引集合相等。4,069 列含 78 個展開路線，還原為 29 個 route 後得 4,020 筆。另有 13 個 links，未加入分母。items 1,107、processes 2,804、delegated 21、holds 38、generalRules 14、routes 29、providedMachines 1、constructions.entries 5、constructions.holds 1。最後一項另計。expected 與候選註冊 ID 集合相等。歷史註冊對帳沿用 P6-2-MASTER-CHECKPOINT，未重跑歷史 bundle。未證成全部 target、設定、執行語義或實服註冊。

|附屬|ID|流程|可取得的線索|觀測缺口|
|---|---:|---:|---|---|
|ExoticGarden|264|225|成長提案、採收、方塊資料、物品生成與工具損耗|自然生成、未觸發事件的世界改寫、採收掉率|
|Supreme|510|1686|互動位置、機器庫存與電量淨變化|多方塊結構、覆寫 tick、虛擬生產與隨機分支|
|Networks|64|8|工作台點擊、InventoryMoveItemEvent 端點、已觀察容器差分|8 條均為 PLAYER_CRAFT。內部 API、虛擬庫存和跨網路路徑可能完全無事件|
|InfinityExpansion|146|333|資料卡、槽位、處理器進度與電量讀值（若有）|chamber 成本依卡片改變，部分收貨、外部供電及發電分帳不可從淨額推算|
|DynaTech|123|552|丟出物、方塊轉換、催化成長和多格加工|委派、觸發條件、跨 tick 退料及跨附屬配方|

沿用 P6-R 的列索引、P6-2 註冊表、P5 ProbeHooks 的 SlimefunItem、BlockStorage 與公開讀值入口。P5 RuntimeProbeAgent 的特定類別和 ThreadLocal、AddonProcessingProbe 的欄位描述、P6-R Toy 的單機操作，都無法提供自由遊玩的完整因果鏈。保留 Core.forRuntime 空白名單，未開啟 bytecode 改寫。見上層 PROBE-ARCHITECTURE.md、EVIDENCE-CONTRACT.md、RUNTIME-UAT-MATRIX.md。

## R1–R3｜如何讀證據

- BEGIN 記 session、時間、Paper、插件版本。seq 排列入列順序，tick 是插件排程相對拍數，EVENT 附 serverTick、單調時間、action 和匿名操作人。世界與玩家 UUID 只在記憶體映射為本場代號。物品只留材質、SF ID、數量、損耗。附魔、名稱、Lore、完整 NBT、書本、聊天及連線資料不匯出。
- MONITOR 看到的取消與提案僅代表當刻。STATE 初列建立基線，before/after 是兩次觀察，from 是上次採樣拍。scope 和 generation 分隔追蹤段。操作開始、停機或中斷僅作提示。原始行號等於 seq。signals 可回查原始事件。未知方塊、非標準物料變化保留原始證據。
- 逐格快照保留搬移、堆疊與損耗。物料投影依 ID 加總後取淨差，無法辨識同 ID 同量交換。跨拍 possibleStart 只表示同追蹤段可疑前件。伺服器拍數不能當作加工步數。非同步完成只能看到後續狀態，無排程令牌時不做因果歸屬。未建立插件內直接扣款、實際生產、外部供應與催化物身分鏈。
- 所有原生快照歸因維持 AMBIGUOUS。projection 只表示資料欄位的比對。MATCH 不代表配方已驗證，配方格序、優先權、條件、物品特殊屬性、掉率及實際交付仍需核對。多個最佳投影保留 alternatives。只有具備明確 catalysts、rate、debit 或 steps 的離線輸入才比較催化物、速率、單次耗能或步數。不得從庫存未變或電量淨差補推。候選與未知行為不寫回配方庫。
- coverage 分開計匿名操作中的已知物品、曾讀到的已知機器 ID、可唯一指向的流程和機制。UNOBSERVED 是未唯一對應的流程。unknown 是無法辨認機制的觀察數。執行證成固定為 0。禁用這些計數代表實服通過率。

## R4｜結果範圍

JDK 25 編譯與 JAR 結構檢查。Java 寫入器正常收尾與 60,000 次超載。Node 驗證真實寫入格式、超載拒收、截斷、跳號、斷鏈、雙機交錯、取消、未知轉換與跨容器反例。靜態自重播將來源輸入輸出送回同一比對器，2,501 筆唯一、143 筆同分、160 筆未支援固定物料投影。此測試可檢查路由與分類，不能驗證解析器取得的配方正確。未在 Bukkit 中載入插件，沒有實測生存事件、TPS、MSPT、CPU、RAM、磁碟差值或還原成功證據。


## R1 取代舊版擷取及驗證說明

- 每場 16 個 SF 位置、16 個一般位置與 2 個匿名／玩家追蹤，LRU 分池，最多 32 個活躍區塊、256 別名、每拍 32 個事件及 3,060 格取樣。玩家 40 拍，位置 1,200 拍。搬移端點本身不建立追蹤。每場 72,000 拍、50,000 次入列嘗試、64 MiB JSONL、佇列 512。daemon 停服未寫完、收據缺失、佇列丟失均拒收。GAP 及限額只可部分分析。
- SF 機器從釘選版本已載入 inventories 映射直接 read，取不到即 GAP，無座標 menu 仍不作獨立機器身分。此法依賴內部欄位及反射可見性。未接觸機器、無活動區外的事件、私人插件內部改寫、無事件單端搬運及同拍抵銷均可能不可見。未實測 getter 的觀測者效應。
- 有端點的搬移、手動操作、回滾及相鄰拍反向跨容器流量會抑制投影。無令牌跨拍、共用 ID、單次隨機與純產出不能提升為已驗證配方。可見的未知機器列出 UNKNOWN_MECHANISM，未見的靜態 ID 列 unobservedMachineIds。rate、debit、steps、catalysts 僅 OFFLINE_ONLY。能源分帳仍未知。
- 每 128 行和尾段計 SHA-256 鏈。核對 BEGIN 來源、獨立 profile、結尾 seal，詳見 UAT.md。檢查 7 個磁碟 JAR、6 個 config.yml 及 Slimefun/Items.yml。不能證成已載入類別或有效的記憶體設定。正式重播不接受 schema 1。測試資料均為合成，執行證成 0。

- D1～D4 整改版採 Paper API 的 apiVersioning.json 版號 26.1.2.build.74-stable。無活動操作到期記 EXPIRE，故正常遊玩中也可能得到 partial。已觀察 active 續期並避免淘汰。來源變動拒收。未實測停服時 daemon 是否完成最後的收據，明確禁止在主執行緒等待磁碟。
- missingRecipeHypotheses 分列 SINGLE_DELTA、UNLINKED_TICKS 及 OPERATION_CORROBORATED。後者只指同一段的處理器狀態支持該推測。未連結者也可能是搬運，不能當成已發現的配方。未知無事件的同拍換物恰與配方一致時投影可為 MATCH。回滾保護也可能壓掉剛出貨即抽走的物品。自動產線可能低估。
- 真實遊戲行為均 NOT RUN。299 個隨機或帶機率的單樣本、246 個共用 ID 和 1,704 個產量加一控制皆未誤報為原配方 MATCH。260 事件合成 profile 只供驗證格式，不代表實服證據。
