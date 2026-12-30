# MET-I1-FINAL-CLOSEOUT-01 ｜ 工程審查矩陣

2026-12-30，提交 CTO 審查。沿用歷史整改次數。BIO-UAT1 驗收對象維持 10cf7f9792eda9616e5233c7407c2570d9f3dde7，HH A1–A6、B1–B6、C1–C3 共 15/15 PASS。無 UI、Reader、Schema、Generator、SCAN、Calculator 或 Publication 變更，毋須另開真人驗收。

|項目|狀態|證據或剩餘工作|
|---|---|---|
|MET-I1-01–06|CLOSED|保留原裁定。01、06 的移除註解、大小寫、新增與更新入口仍有永久回歸。04 同批診斷遮蔽的歷史 Low 備註見 records/01-08.md。|
|07|DEFERRED|附屬流程 JSON 可讀性。|
|08|HH DECISION|是否需要專屬 MET CLI。|
|09|CLOSED|乾淨 Preview，HH A1–A6。|
|10|CLOSED|保留 B、H 突變證據。|
|11|CLOSED|沿用 Checklist，HH B1–B6 確認增改刪、再 SCAN、非法數字及 HOLD。|
|12–14|CLOSED|原因文字、獨立防護與明細顯示，沿用 records/09-14.md 及 15.md。|
|15|OPEN · Low|保留 D4–D6 追蹤。匯入正式服間隔前須補 D6 永久回歸，不在本次開啟匯入。|
|16|工程分類已修正，P5 待裁定|附魔金蘋果缺少正常選方 ID，清冊 EXCEPTION，無滿載參數。保留原 P5 與 MET 原值。|
|17|限制已記錄|4 條多瓶藥水須預留全部成品與退容器空間。未宣稱 Paper 拆疊實測。|
|V-02|防護 PASS，發布 HOLD|2,344 筆仍 HOLD。SCAN、人工確認、偽造 READY、更新及批次入口均不得解除。|
|V-04、V6|NOT RUN|未實作。|

## 欄位與決策

- V5.5 Reader 的 bioFields、parseBioMetric 及 parseBIO 以 MC tick、帶正負號 J/s 和設備層 J 讀取 tick、energy、capacity。材料 qty 是每批投入，output 為每批產量。bio_report_v4.js L16 對確定產出計算 ceil(需求 / output)，未再換算能量或時間。
- normalized-bio-generator.cjs L388–434 透過 contract.cjs 的 bioMetrics 和 checkBioMetrics 檢查欄位。缺值維持 UNKNOWN 並在正文省略。bio-publication.cjs L611、687、936–944 維持隔離。碳的已驗收樣本是 410 MC tick、−20 J/s，僅限該設備模型。
- 強化自動合成機一次成功扣 16 J。標準穩態 10 MC tick 一批，20 TPS 下每秒兩批，帶符號平均 −32 J/s。批產量 q 時每秒 2q 件，主產物名目分攤 16/q J。清冊僅供核算，不為退容器估值。布料每批 8 件，每秒 16 件，每件 2 J。不得把 −32 再乘 20 或把 16 填入 energy。
- HH 既有定案限任務建立至成品輸出，沒有跨排程加工任務的設備尚未定義。請 CTO 裁定是否允許以穩態間隔代填 tick，以及是否允許將條件式扣電的滿載平均填入 energy。建議維持兩欄 UNKNOWN，保留每批扣電與節拍，直到明定例外。若核准新顯示語意，再針對這類設備做 Targeted UAT。
- 附魔金蘋果保留正式配方 ID，請 HH／CTO 決定是否在後續 P5 選方審核標記此路線不可用。未調整任何 Preferred、Baseline、Registry 或正式 Vault。

## 成功條件與邊界

來源固定 Slimefun5/Slimefun5 3d284a62778991708f69274e4830c464e4aa8589。source/ 內檔案對應 core/src/main/java/io/github/thebusybiscuit/slimefun5/ 下的 implementation/setup、implementation/items/autocrafters、api/items 及 core/services。

1. SlimefunItemSetup L2703–2707、EnhancedAutoCrafter L29 註冊 256 J、16 J 及強化工作台類型。SlimefunAutoCrafter L68–104 選方須持有帶 ID 的樣本、可使用、配方類型相符且啟用。AbstractRecipe L161 與 SlimefunItemRecipe L38–54 以非空材料格建立比對並取該物品的實際產出。
2. SlimefunItemSetup L1313 的 VanillaItem 對應 recipe-870b4bd1afa5cc8859db610b。登錄的 item 與 recipeOutput 均無 slimefunId。SlimefunItem L1303–1311 及 CustomItemDataService L107–132 缺少 ID 即無法查到選方物品。直接設定機器資料不能證明正常玩家可選，未進行真人選方測試。
3. AbstractAutoCrafter L167–194、420–464 每次回呼至多合成一次。要求充足供電、下方容器有效、材料匹配且空間足夠。L485–499 依實際材質退桶或玻璃瓶，7 條見 records/210.json 的 returns。CHRISTMAS_APPLE_CIDER、CHRISTMAS_CHOCOLATE_MILK、CHRISTMAS_EGG_NOG 各 2 瓶，CHRISTMAS_MILK 4 瓶。只預查一個空格，若主產物拆疊後放不下，可能已扣材料但回報失敗而不扣電，退容器也可能未全放入。滿箱負控只驗證零空格。等效判定限成功且可完整容納的批次。
4. 三條實測使用 5DCA3C… 重包，靜態交叉比對含 BA24C1… 凍結登錄資料、原始碼及 AST。均追溯同一上游 SHA，未宣稱兩個 JAR 相同或正式服實測。P5 1,213 與 1,237 候選分開比對，210 條均在正式範圍。3 直接、206 靜態、1 例外、0 未解。37 條每批多件。沒有需以新 Probe 才能決定成功節拍的未解路線。
