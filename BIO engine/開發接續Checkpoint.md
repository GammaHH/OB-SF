## DATA-GOV-01｜2027-01-02

見 [[BIO engine/DATA-GOV-01]]。P5 已核對 474 個目標、1,213 條配方。正式 Vault 保持原狀，既有 @ 路徑須人工對帳。獨立驗收、正式初始化、MASS DEC、MET 採用、合併與發布尚未放行。

# P4 v2 自主週期 Checkpoint — 2026-12-04

## V5.5 整合前最終裁定（2027-01-01）

- 依 HH 轉達，dot 對 PR #50 的 ccfc108ceffee5b57abf9a0cb4386b85e2f14ff6 裁定 ACCEPT WITH CONDITIONS。N01 儲能位置、N02 配方身分、F01 退役路線均 CLOSED。沿用 HH V-02 PASS。下方各階段待審狀態為當時紀錄。
- MET 隔離報表採用及正式發布維持 HOLD。無 binding 的舊值仍按索引顯示，重排後不能據此認定配方歸屬或核准。正式寫入仍未放行，Dune 另案，MASS DEC 未啟動。
- 已納入 [PR #51](https://github.com/GammaHH/OB-SF/pull/51) 的 main 0c267f965a8a0fefc3c8a977a61490a489b7d6c0，僅本交接文件衝突。整合候選及 CI 見 [PR #50](https://github.com/GammaHH/OB-SF/pull/50)，合併由 HH 決定。

## V5.5 合併前交接（2027-01-01）

- [PR #50](https://github.com/GammaHH/OB-SF/pull/50) 已凍結 BIO 搜尋、Preview MET 與 SCAN。HH 通過 V-02 真人功能驗收，MET_INVALID 勾選框例外經定向回歸與 Claude 兩輪靜態複審關閉。功能版 aac0b4a 的三項 CI 通過。
- [詳細 CHECKPOINT](SF5-MET/CHECKPOINT.md) 記錄驗收範圍和限制，文件版 SHA 與 CI 以 PR 證據索引為準。待 Duet 獨立驗收與 HH 放行，正式寫入及發布 HOLD。Dune 另案。下一階段為 MASS DEC，尚未啟動。

## P6-T 翻譯審查（2027-01-01）

- R5 已保全。R6 僅處理 N-16、N-17，待人工轉交複審，未正式遷移或發布。詳見 [Translation Checkpoint](P6-T%20Translation%20Checkpoint.md)。

## P6-R 離線整合正式結案（2026-12-29）

- [#45](https://github.com/GammaHH/OB-SF/pull/45) MERGED。合併提交 e856fe63a2b8c00c246d80288a0b869ca19ca360，第一親為含 #46、#47 的 main 30ced4df0338720f61306057680f458fc131ccf0，第二親為核准 HEAD 74dac6a8c169be28cba6250d04e0d5f776665112。合併與核准 Tree 均為 609613201de1789d0c2a1ae8b0b7cbce73ae3a75。
- 依 HH 於 PR45-FINAL-CLOSEOUT 轉交的 dot APPROVE，MI-1～4、UNI Fix1 沿用獨立裁定，僅限離線整合。dot 原件與最終 Closure Matrix 待補存。原 PR45-CLOSEOUT-HH.zip SHA-256 為 548712F32D7C53B3210714C9813F86B78B419CB77E3054E9B357A9BAD404BD7C。原包記錄合併前狀態，最終裁定以本節為準。
- 原 git diff --check 仍為 FAIL（exit 2），見原包 check.out、diagnostic.out。HH 僅接受上述固定 Tree 在 CR 行尾診斷後的 24 處例外（18 處尾空白、6 處 EOF 空行），不得延伸至其他變更。[候選 CI](https://github.com/GammaHH/OB-SF/actions/runs/52476966504) 三項通過，合併 SHA 無另跑 CI（pull_request 觸發）。
- P-8 NOT RUN，禁止 Stack Walk。J-06 僅文件關閉，事實清單仍無上限。F-04 時間 PARTIAL，K3 OPEN，V-01 OPEN、V-02 PARTIAL、V-03 OPEN、V-05 OPEN、V-08 僅離線關閉。D4/D5、主時鐘、佇列與記憶體上限未驗。C7 四個釘選 JAR 未實測，I8 僅沿用作者私有重播，未重跑。正式 Runtime HOLD、Release HOLD，禁止據此部署。
- [後續清單](../V6～V7%20開發規劃.md) 登記 P6-R-MATRIX-01。CLEANUP_PENDING，原 sim 與 LF 副本因自動審核拒絕保留，待 HH 另行處置，不影響離線驗收。

## P5 NORM-BYP1 與 GPA3 結案依據（2026-12-29）

- HH 裁定 GPA3／TEST-GAP3 為同一事項，隨 #47 合併共同結案。此裁定不表示已找回早期 TEST-GAP3 派工原文。
- #46 驗收 22ff06c2，合併 75cdedae，兩者 tree 均為 b5bf2ae5。#47 驗收 a47cac6a，接回 main 後 6140b2df 的 tree 仍為 731961dd。其後本次只更新規劃與交接文件，合併以最新 HEAD 的 CI 為準。
- SCAN 核對副產物身分與數量。已解析短 ID 在完成收據保留身分，防止保留路線換主。S11 分列數量、S12 跨 Provider 同名配方、S20 短 ID 歧義皆有永久回歸。作者控制組 44/44，定向變異 21 項均由斷言攔截。獨審另有 125 個反例，記錄一項少見誤擋。1,213 筆真實配方均無副產物，僅證明既有路徑一致。
- [後續清單](../V6～V7%20開發規劃.md) 登記 G-01、G-02（LOW）、R1、F-02、F-04。獨審檔案為 OB-SF_P5_PR46_PR47_審查證據包.zip。封存索引為 P5-NORM-GPA3-20261229/INDEX.md。
- #45 保持待整合。Publication Gate 維持 HOLD，不代替正式 Vault、Obsidian 或實機驗收。

## P5 架構契約整改 2026-12-24

分支 `claude/p5-closure`，基準 aff574477b2b92882373ba5f4e9d6cd144a3a9fb。狀態為候選，待 dot 或 Duet 獨立審查，尚未合併或部署。

- 重新計算不再靜默移除既有階段預設，須重選或明確清除。
- 決策變更與撤銷會保存原決策。
- 發布收據遺失或來源 ID 改名時，Update Preview 不再重複附加相同路線。
- 新來源缺少的正式路線會保留並列入 SCAN 審核。
- 審核決策變更或撤銷後，舊 Preview 不能通過 SCAN。

回歸測試為 `tests/minecraft-vanilla-pipeline/p5-closure.test.cjs`。本機須以 JDK 25 執行。

未完成：1,213 條來源使用的 40 種生產設備中，32 種沒有正式 BIO，相關更新會被 SCAN 阻擋。鵝卵石前中後期預設的清除來源待 HH 確認。Obsidian UAT、Probe 實機證據及獨立審查仍未完成。BASE 能否自動切斷通用循環（868d1c0）待 HH 決定，本分支未採用。

## 本輪有效入口

### PR26 Independent Review 修正（2026-12-06，最新）

沿用3d2b45a及原自有L0／L1筆記；僅本工作樹／分支Single Writer，其他Claude review worktree只列出未修改。H1壓縮連續相同無進展tick：按設備實例／位置／operation實例識別，完整inventory／charge／operation／有效設定變化、selected=true或random均留，首個拒絕見證保留，重複量與時間保存tickCompression。不提高50000；failures／truncated拒絕不改。20,000次JVM idle、19999 suppressed、兩設備不合併、無電／阻塞／有效加工及四個隔離負向控制已驗證，不當成Minecraft長時間實測。

M1原SHA最小重現 `開發資料/logs/pr26-review-reproduce-1796543570351/summary.json`：未追蹤設備亂數錯歸ElectricDustWasher、abrupt0；修正所有AContainer tick入口清context及escaping Throwable catch-all，原例外原樣重拋，提前返回／跨設備／既有異步callback皆回歸。Incomplete／abrupt仍不證明完整加工。L1拆宣告與實際保留；L3四callsite鎖descriptor；L4玩家互動須相同dispatch ID／玩家／位置；L5新增expected exporter SHA與manifest／plugin列綁定，舊Bundle仍可分析但不可冒充操作驗收；L6依固定來源修正legacy與Slimefun OutputChest要求。

最終Node445/445、Python29/29：`開發資料/logs/pr26-review-regression-1796543934173/`（前輪有效及失敗日誌皆保留）。四個負向控制Exit1／ERR_ASSERTION：`開發資料/logs/pr26-review-negative-1796543879298/summary.json`。SOP3段PS解析與8組正負閘門：`開發資料/logs/pr26-review-sop-d0b600dc-652e-47d6-9855-b6fe9c7c7760/`，未觸伺服器。原Parser／Normalizer／輸入／配方未改，沿用4105201的1654 unchanged、0 added／removed／modified／duplicate與530／1654／161／15／0。未重跑26／144證據。

三JAR與10類真實classfile／方法ABI／必要callsite預檢成功：`開發資料/probe-builds/pr26-review-c1eae6a0-4774-484c-9d47-0684f6d32ed8/artifacts.json`。Agent e8c1707844fba1a3304e9f1a586d0528183f4ec99f472366606056a5b918aa8b；Hooks 0027bd481af85c14510591208f08c1770ffc32819a6d248293abff1025f95340；Exporter bf7808483a3458b49548bec90e3acb961eab8e702d9907e5b61599a23153ec2f。未部署。初次Sandbox jar rename受限後經正常工具審查執行；snapshot中途tick可見性問題已修、缺bungeecord-chat編譯輸入已補，失敗證據保存，不繞過權限／門檻。

M2 Requires Live Acceptance：固定Paper來源ref e4e17fc查詢404／422、舊Bundle無AIR，無法確證serializeAsBytes對AIR契約；不套用其他版本、不造bytes、不放寬validator。收到自然AIR的操作後Bundle需先確認failures0／完整AIR／callback／無delivery，未覆蓋則記pending；若失敗立即保留Bundle／console並停止該設備。這是未解決採集風險。新的實測事件增長率亦待人工。

MASTER NOTE原SOP已更新三產物／SHA、45000或剩餘<5000停止、載入安排／60秒穩態增長率；true輪縮至三台獨立Registry＋FREEZER 8→9代表案，來源顯示設定只影響註冊且加工／多產物機制共用。M3及指定大架構項目Deferred。本輪只更新PR26 Draft、等待精確新HEAD CI；不得Merge／部署／啟動／遊戲。下一步由使用者按SOP人工兩輪採集，收到新Bundle才驗實機語意。


### 2026-12-06 P4 電動洗礦／淘洗覆蓋修正（最新）

PR25已人工Merge，唯讀核對後本分支fetch／ff-only至dbc20d2410b6ca505a3820d4596d6c68039c8960；原本自有L0／L1筆記保留，併入本輪實質修改。不碰其他工作樹、全域設定、伺服器部署／啟動／遊戲；不重做26筆Conditional或144候選。先前唯讀已確認唯一Bundle早於玩家操作，且ElectricDustWasher被execution ID filter排除、AutomatedPanningMachine handler／延遲回呼沒插樁；本輪直接修覆蓋，不重查歷史。

沿用Agent／Hooks／Exporter／Validator：ELECTRIC_DUST_WASHER家族的AContainer.tick前後、operation／庫存、有效legacyMode／speed、findNextRecipe完整動態inputs／outputs／ticks（含0）都保留；共享亂數明列consumerMachineId與providerId，provider-only不當加工。原handler異常後會檢查原呼叫是否仍在stack，避免消費者context洩漏到獨立亂數呼叫。

淘洗機只在固定來源onInteract的TaskQueue.thenRun包裝原Runnable，建立executionId／callbackId／來源interactionId，回呼以try/finally恢復context，保留原回呼執行次數與例外。GoldPan.getRandomOutput（Nether繼承）只觀察原回傳；event-approved輸出、手持前後、callback enter／return／abrupt、實際Inventory.addItem的before／after／leftovers及World.dropItemNaturally的回傳entity／valid／dead／stack／位置分開。Handler返回、AIR、Pending、leftovers、未確認entity都不當完整配方語意證明；processingSemanticsVerified及recipePromotionAllowed仍false。

實際JAR預檢曾擋下原始Dough namespace匹配（保留失敗p4-machine-coverage初次建置及 `開發資料/probe-builds/p4-machine-abi-2026-12-05T17-05-50-943Z/`）。真實owner是Slimefun shaded libraries/dough/scheduling/TaskQueue、descriptor為(int,Runnable)TaskQueue；已精確支援此ABI，Fixture同樣改為shaded形狀。最終十類Classfile、各設備方法ABI與淘洗四callsite均通過：`開發資料/probe-builds/p4-machine-final-2026-12-05T17-31-50-786Z/`，artifacts.json保存三JAR大小／SHA。Agent cbbe7b9e5f5c34c613d5c65742b18d181de00d2a8101bbc17e1576a2e970065b；Hooks 78e81852ba97c41c62ba088701ccba0c427cb3aa177fbbed6f257bad02ad7578；Exporter 4cc6717685f3ddcae3e1dac69d3c8cc0cdf652f5c4b29fc036d4d845a619b392。未部署。

最終Node442/442（+2）、Python29/29：`開發資料/logs/p4-machine-acceptance-2026-12-05T17-31-56-967Z/`；15/15相關專項，含跨執行緒回呼、實際插樁Fixture、例外不改變、獨立provider、0ticks、AIR、pending／metadata／actor／callback ID錯誤。Fixture皆精簡自建模型／占位bytes，不是Minecraft實機。四個重要負向控制（移除callback包裝、再次漏電動機器、handler當完成、過期consumer context）均Exit1／ERR_ASSERTION：`開發資料/logs/p4-machine-final-negative-2026-12-05T17-33-34-415Z/`。原Normalizer／AST／輸入／正式配方未改，沿用原精確SHA4105201的530／1654／161／15／0與strict Diff1654 unchanged／0 added／removed／modified／duplicates；不為狀態重跑。

Exporter新增captureTrigger=startup-auto／console-command，舊Bundle保留unspecified-legacy不升級。MASTER NOTE既有PS7 SOP已改三JAR備份／更新及四類設備前置閘門；false輪四類、true輪僅Freezer，通常仍兩次冷啟動。操作後必須console-command Bundle且回呼已返回，不能交回操作前auto Bundle；初始覆蓋不足先不操作。電動洗礦sand×1無STONE_CHUNK；淘洗生存模式GRAVEL／SOUL_SAND各1、箱滿／無箱觀察掉落，Creative不驗消耗。PS7.7解析3段、六個startup／operations正負向閘門範例通過：p4-machine-sop-33358cd4-77ec-45fe-9766-73c197f1d4bf。未開發InventoryClick監控、通用搜尋／Planner／行為探索；50000及完整性門檻不變。

下一步：本輪實作Commit／Push／PR與精確SHA CI，然後由使用者按既有SOP人工更新三JAR、確認四類capability後做false／true操作並在延遲回呼後手動匯出。收到新Bundle與console日誌才做實機語意驗收；不以本輪JVM／classfile／SOP Fixture冒充實機PASS。

### 2026-12-06 P4 Live Acceptance 準備（最新）

PR24已人工Merge，遠端main=fbfec084451bde0d2e61514ff321d5420ebb479a；本功能分支已fetch／ff-only至同SHA，原本自有L0／L1筆記完整保留，未Reset／Clean／stash／改其他工作樹。只在本工作樹作Single Writer；本輪實機部署／啟動／設定／遊戲操作仍由使用者執行，不重試舊拒絕方式。沒有重新研究26筆啟動委派或重比144筆跨cohort內容。

容量實測統計 `開發資料/logs/p4-live-preparation-2026-12-05T15-56-57-445Z/capacity.json`：47271事件，guard37369、register-enter／return各4117、super-enter／return各127、processing-registration1391（startup-postsetup516、other875），26目標以外的條件生命週期45288。舊Bundle無操作事件，startup封存後0事件；匯出不清空buffer，只有2729空間不適合長操作。

本輪L2：既有Probe新增明確選用 `--capture-scope=p4-targets`，26個ID直接重用probe-targets.json。只限制非目標條件生命週期，政策／目標／excludedEvents逐kind寫入同Bundle；全部processing-registration、錯誤、Execution與Interaction保留。預估同一舊啟動資料可保留1983、空間48017，非新版實機結果。上限50000／截斷拒絕不變；未增加reset、session窗口重建或平行採集器。

完成13/13專項，審查後最終Node440/440（+1）、Python29/29：`開發資料/logs/p4-scope-release-2026-12-05T16-17-30-937Z/`；先前全回歸p4-scope-final-2026-12-05T16-11-47-528Z保留，末次補上空scope拒絕，不靜默回退all。必需registration事件若被過濾、容量政策若放寬，兩個隔離負向控制皆Exit1／ERR_ASSERTION：`開發資料/logs/p4-scope-negative-2026-12-05T16-11-26-648Z/`。初輪專項12/13的拒絕文字分類不一致已修正（仍拒絕，未放寬斷言），失敗保留p4-scope-focused-20261205-235948-195，後續13/13為p4-scope-focused-20261206-000300-327。未變的Parser／輸入與1654 strict Diff證據沿用前次批次，沒有為狀態重跑。

三個本地JAR建置及七類真實Classfile預檢0 errors：`開發資料/probe-builds/p4-targeted-20261206/artifacts.json`。只需人工更新Agent與Hooks，既有Exporter重用。Agent SHA afcd77fcb4804713c6cd12d9610225fdf1f383daae5460e5bd6e705333c6f256；Hooks SHA 3f694a73d4c3a7b3dd2a9adcd3c37007b9b6b8d552059b8623d05634a9c1c01a。未部署。MASTER NOTE既有隔離服SOP已更新為完整PS7命令及逐項遊戲清單，通常false／true兩次冷啟動；PS7.7解析3段與本機YAML正／負向4例通過，證據p4-sop-check-8293d8ad-20dc-4c3a-a03b-00fc71cec1bf。這不是新版Launcher實機PASS。

Promotion預審沿用既有144結果，新增每筆義務保存同容量目錄 `promotion-obligations.json`（以此為準，initial報告僅初步探索，曾誤用output-only items；正式報告改用itemDefinitions）：60筆通過核心物品定義與嚴格stack身分，這60筆來源seconds／speed／ticks也相符；51筆跨Addon／缺定義，57筆改數量後的metadata等價待證（可重疊）。54筆OreGrinder可獨立推進；既有AST確認其leaf constructor只有super、無初始化效果／register override。完整父類建構中立、AContainer執行來源、Normalized的Trace／設定綁定與新路線下游驗收仍待完成；Factory3筆、Pulverizer1筆及Smeltery2筆另分組。不把60筆當已提升，不因其他26或72的無關診斷全面封鎖此群組。

固定來源節錄與Git blob／SHA在 `開發資料/source-excerpts/sf5-live-preparation-20261206/provenance.json`：Freezer、OreWasher、必要的SlimefunUtils。OreWasher來源九粉末／nextInt(length)與有限樣本分開；SIFTED_ORE的粉末、STONE_CHUNK兩次addItem不檢查leftovers，新增部分空間案，不先聲稱石塊無條件保證。Sand三參數比較器會檢查至少2份，故SAND×1是明確拒絕案。原Christmas兩筆bytes不同仍未證實，未重比、未忽略metadata。正式配方新增0，Parser仍530／1654／161／15／0。

接續：先由使用者按MASTER NOTE人工更新兩JAR、false操作＋Launcher實機驗收，再true獨立採集；交回Bundle路徑與console日誌。可同時自主接續54筆群組的父類來源與Normalized綁定實作，不需等待所有其他診斷；不得以本輪JVM／SOP Fixture冒充實機。

本Session自有延後L0／L1（未併入8c03ba0，保留供下次實質發布）：本輪實作及前輪延後筆記已Commit／Push為8c03ba098a7f2c95a95fdb57d05d38ac95f79132，PR https://github.com/GammaHH/OB-SF/pull/25 。首次CI查詢2026-12-06T00:19:54+08:00，原期限01:19:54；00:24:56核對同一精確HEAD的Node／Python均SUCCESS，440/440及29/29，新增scope與擴充JVM／Launcher案例已核對實際執行。Run https://github.com/GammaHH/OB-SF/actions/runs/47541367228 ，等待已終止；只保存p4-scope-release驗收目錄的ci-summary.json，不Merge、不另開文件提交。等待期間新增獨立門檻 `promotion-effective-order.json`（同容量分析目錄）：60筆在「單槽恰好候選數量」情境未發現更早單堆疊身分／數量重疊列，僅排除一類可能遮蔽，不代替完整metadata／DistinctiveItem／輸出容量與實際選擇證明。不重比144來源對照，不因補充報告新增提交。正常提交Hook自動報告2個Java檔欠標準lexer整合；未繞過，Java另經編譯／classfile／JVM永久測試驗證，通用Hook不在本輪修改範圍。

### 2026-12-05 P4 證據分析接續（優先於下方歷史狀態）

基線4cadad1cb70de6a1f36a7f0099e0ce69fab5c7d1，PR23已人工合併；本工作樹／指定分支乾淨，Single Writer限本工作樹。新版全域與專案AGENTS、process-execution／git-ci SOP已讀。本輪不授權代理啟動測試服、部署、設定或遊戲操作；舊CreateProcessW結果只影響新版Launcher實機驗收，不影響已成功的Probe採集。

Evidence Gap Analysis（沿用首份Bundle與既有報告）：

| 分類 | 可執行工作與界線 |
|---|---|
| 已充分，可實作 | 既有真實Trace及Registry足以核對指定session中的26筆guard／父類委派；先加嚴逐呼叫證明，不能僅計數super事件或由enabled推論。既有Freezer false六筆完整輸出與ticks證明沿用。 |
| 原始證據待分析 | 26筆有效設定與guard操作數、巢狀呼叫及正常返回；PostSetup444次核心來源與舊146候選跨cohort對應仍須分開驗證，72個Addon事件保持明列拒絕；另2筆預設來源已定位，不重查。 |
| 需要新實機證據 | Freezer true獨立設定；Freezer共同產物實際入庫與阻擋；OreWasher消耗／保證及隨機產物／互動；新版Launcher真實stdin→匯出→stop。既有Bundle僅Instrumentation47271，無Execution／Interaction；容量上限不變。 |
| 超出現有契約／本輪 | 單主產物Normalized契約不能直接發布共同產物；本次條件委派觀測不證明所有建構／初始化效果配方中立、全部設定／所有啟動皆成立，不直接消除靜態SUBCLASS_BEHAVIOR診斷。通用Hook與其他基礎設施不處理。 |

有效本機435／29與1654零變動證據沿用；若有L2修改則執行適用永久回歸及新的精確SHA驗收。L0／L1僅本機保存並併入實質里程碑，不為狀態單獨發布。

本輪實質里程碑：既有Bundle的26筆Conditional已全部通過新增逐呼叫驗證，毋須再為這26筆相同啟動委派重採。永久4組回歸涵蓋五種owner、有效邊界、缺證據／舊摘要與錯誤來源／guard／設定／thread／順序／throw／重複拒絕。最終Node439/439（+4）、Python29/29；完整原Bundle含三檔SHA再核對，26/26 proof及重要負向控制（取消有效設定比對／父類返回順序，各Exit1／ERR_ASSERTION）保存在 `開發資料/logs/p4-conditional-final-2026-12-05T14-20-38-693Z/`。PostSetup仍516=444 matched+0 mismatched+72 rejected，另2列未改；Bundle整體INCOMPLETE。

本 Session 自有延後筆記（L0／L1，未納入4105201，不單獨發布）：L2已Commit／Push為4105201ed048dc88a79c6dee9709e79499545a73，PR https://github.com/GammaHH/OB-SF/pull/24 。首次CI查詢22:24:28+08:00，原期限23:24:28；22:29:30核對同一精確HEAD的Node／Python均SUCCESS，439/439及29/29，新增4組測試逐名確認實際執行。Run https://github.com/GammaHH/OB-SF/actions/runs/47530329916 ，等待已終止，僅保存摘要 `ci-summary.json`，未Merge。等待期間完成舊146候選跨cohort完整stacks（包含bytes）／ticks／重複次數對照：144筆在新cohort已驗證核心Trace中有完整內容一致的來源佐證；另2筆為兩階Smeltery的CHRISTMAS_CHOCOLATE_MILK→CHRISTMAS_HOT_CHOCOLATE，現Registry有對應投影，僅inputs／outputs的bytes不同，保留Not Corroborated，不忽略metadata。完整逐筆結果與2筆差異存同一驗收目錄的 `postsetup-cohort-analysis.json`／`postsetup-cohort-remaining.json`。這不是舊session來源的追溯證明，也不是144筆配方驗收或提升；剩餘來源／建構／執行語意仍須分開審核。保留此自有筆記，併下次相關實質發布；不得為乾淨而刪除或另開狀態PR。

Parser同源重播與strict Structured Diff：`開發資料/logs/p4-conditional-parser-2026-12-05T14-19-32-437Z/`，530／1654／161／15／0，1654 unchanged，新增／移除／修改／重複均0，六筆Freezer false仍Runtime Verified。新批次 `開發資料/review/parser-runs/p4-conditional-2026-12-05T14-19-32-437Z/`。本輪沒有改Normalizer／Recipe IDs／配方內容；原Phase D及Review／Generator／V4／Publication證據在其程式、契約與輸入未變下沿用。完整回歸與新SHA CI會驗證整合。

剩餘：建構期配方中立與跨cohort146候選歸因不能由本次委派完成直接推出；Freezer true／實際共同產物入庫、OreWasher互動及精確來源機率分別處理。實機SOP沿用MASTER NOTE現有集中操作；本輪沒有操作伺服器，不重試舊拒絕方式。配方提升仍需充分來源及完整語意契約。準備將本輪L2及相關文件併一個PR，最終精確SHA／CI摘要保存既有驗收日誌並回填PR，避免再以狀態文件產生新HEAD。

### 23:17 恢復核對：已合併成果與實機權限阻塞

- 工作樹 D:/OB-SF-Codex，分支 feat/sf5-runtime-semantics-v2，恢復時乾淨，HEAD 56ecb579c9e6a942a4488ac5db9e66107034bae2；遠端同 SHA。Single Writer 範圍限本工作樹；validation 未操作。已重讀現行全域／專案 AGENTS、MASTER NOTE 與本文件。
- PR #22 已人工合併，不再是 OPEN。精確 SHA 56ecb579 的 PR regression 兩個 job 均 SUCCESS：Node435/435、Python29/29；新增混合目標診斷與主控台回歸已在 gh run view 的實際輸出核對。Run：https://github.com/GammaHH/OB-SF/actions/runs/47351176460 。只保存摘要，未下載完整成功日誌。本機既有435／29、首份Bundle重播與1654配方零變動證據沿用，沒有重跑。
- 本輪最新授權允許隔離測試服的互動啟動器驗收，取代先前「暫不重啟」界線，但不包含新設定／新功能。啟動前提升權限唯讀核對：沒有 java.exe，25565沒有監聽，既有latest.log顯示21:21:43正常關閉。
- BLOCKED：唯一一次 tty 前景啟動呼叫在 CreateProcessW 建立 pwsh.exe 時回報「存取被拒」(os error 5)；Java 尚未啟動，沒有新Bundle／實機驗收結果。未改用其他方式重試或繞過權限。這是執行工具程序建立失敗，不是探針、Minecraft或自動安全審查拒絕的已確認故障。
- 恢復條件：使用者在正常互動PowerShell執行 MASTER NOTE 的既有 launcher 命令（指定新output），輸入 obsfsf5registry，確認新Bundle後輸入 stop；或修復工具的互動程序權限後再授權續驗。開始前仍須檢查既有伺服器，禁止重複啟動。必須核對三流日誌與process.json完成／退出狀態，不能用fake-child CI冒充實機PASS。
- 原始Bundle仍維持INCOMPLETE：516=444 matched+0 mismatched+72 rejected，另2筆非PostSetup來源；本輪未改原始Bundle或放寬驗收。其餘P4證明暫不擴張，優先解除主控台實機驗收阻塞。

### 最新進度：首份真實 Bundle 的離線根因修正

使用者自行取得freezer-false Bundle後，明確要求只做離線根因／修正／重播，暫不重新採集、不重啟伺服器。本輪起點78aa143ea0801efb00841cfdc9f40a678c8c2e25，工作樹D:/OB-SF-Codex、分支feat/sf5-runtime-semantics-v2；初始乾淨，修改均屬本輪。已重新讀取目前全域 C:/Users/Owner/.codex/AGENTS.md，舊AGENTS-global-autonomous.md已不存在；不修改全域設定。

原始Bundle保留於使用者指定路徑 `C:/Users/Owner/Desktop/遊戲相關/SlimeFun5/plugins/ObsfSf5Registry/bundle-2026-12-04T13-05-24.630586900Z-5b2c384d-e392-477d-8821-5bf4ef5c3982`，三檔SHA前後均一致。根因唯一目標ADVANCED_SMELTERY，InfinityExpansion、enabled=true、72筆processingRecipes，class卻與核心ElectricSmeltery相同；核心PostSetup:340→352確實向其註冊72次。原核心限定Fixture漏了混合addon目標。完整全部10台／516次事件及拒絕72次保存於 `開發資料/logs/probe-first-root-cause-20261204-212713-770/data/`。

strict reconcileRegistrationTrace仍拒絕非核心／disabled／缺設備／缺processing；新增共用diagnostic模式明列rejectedTargets與完整rejectedEvents，所有事件包括拒絕設備仍驗證來源、順序、stacks及ticks。CLI有缺漏或拒絕仍Exit1；沒有靜默丟棄或提升配方。最終原Bundle重播：516=444 matched+0 mismatched+72 rejected；另2列為IngotPulverizer預設來源（事件4863/4864、registerDefaultRecipes:59/62），保留為PostSetup切片未歸因，不強行扣除。重播證據probe-first-replay-20261204-214956-986，原始hashes全部核對；整批驗收仍INCOMPLETE。

永久真實反例約20KB，保留兩台真實設備／完整處理列及原始SHA、Pointer、captureSequence，明列裁剪。主控台啟動器已改前景Node三流轉送與日誌，保留ConsoleCommandSender、Ctrl+C正常stop；只用fake-child離線測試，不啟動Minecraft。初次fake-child stdin未關閉造成2個測試逾時，已修復資源收尾與逾時清理，未調整15秒門檻；只有兩個經身分核對的Node測試輔助程序被清理，沒有操作Java。失敗證據probe-first-fix-tests-20261204-213753-947，最終專項17/17：probe-first-fix-tests-20261204-214423-656。

完整本機Node435/435、Python29/29；Parser530／1654／161／15／0，StructuredDiff1654 unchanged，新增／移除／修改0，PhaseD完成。證據p4-acceptance-20261204-214531-416、runtime-proof-final-20261204-214615-985。取消addon門檻與命令紀錄的隔離負向控制皆ERR_ASSERTION／Exit1，證據probe-first-fix-negative-1796391927444。PR22仍OPEN、遠端與本機基準一致，將正常更新既有PR；不Merge。

接續界線：先完成本輪修正CI，再回報離線根因；不部署、不重新採集、不重啟、不切true。本Bundle47,271/50,000事件未截斷但接近上限，後續需另評估，這輪不擅自放寬上限。大Bundle、全量報告與其他來源證據留在既有證據目錄，不提交原始JAR或全量Snapshot。

### 前一輪：統一 Runtime Probe（2026-12-04）

PR #21 已由使用者合併，GitHub／遠端已核對；本輪起點 7ff3999a87e9bcfd8eff49ff8518fc9451e724f6，D:/OB-SF-Codex、feat/sf5-runtime-semantics-v2，初始工作樹乾淨，現有修改均屬本輪。沿用使用者明確自主開發／驗收／Commit／Push／PR 授權，不 Merge。

統一 Probe 已實作於既有 sf5-registry：JDK 25 premain Agent、bootstrap Hooks、原 Exporter 自動／手動 Bundle、可重用 Manifest writer、Node Bundle 驗證與 PR21 Trace 對帳整合。26 筆 conditional target 精簡清單、七個 SF5 目標類別、五個 PostSetup callsite；Freezer context 隔離，OreWasher 原 handler／亂數 bound-index-output 與庫存觀察，Bukkit dispatch 玩家關聯。完整 source caller chain 與 raw frames 保留；直接呼叫不是 Player Interaction，networkOriginVerified=false。50000 事件上限、capture failures 或完整性錯誤不能驗收為完整；不推進正式配方。

使用者提供測試服 `C:/Users/Owner/Desktop/遊戲相關/SlimeFun5`，已唯讀核對 104 libraries、Paper API 26.1.2.build.74、JDK25、三台 Freezer false。未部署、啟動、改 Items.yml 或操作世界。現行 SF5 SHA ba24c1eb2a5b148c4387457fa4dcfc710e48b0a9281cf5868715a3fa8807c4fc 與已還原基線相比僅 languages/zh-TW/messages.yml 不同，class 差異 0，完整證據 probe-jar-source-20261204-182202-333；加入此精確已稽核 hash，不放寬未知 JAR。

最終完整 Node 428/428、Python 29/29；Structured Diff 1654 unchanged、added／removed／modified 皆0，Phase D 完成，證據 p4-acceptance-20261204-185208-472、runtime-proof-final-20261204-185248-876。初始窗口封存與 ServerLoad 階段分開記錄；CI 的無伺服器建置也編譯全部 JDK-only 類別，最後專項 7/7 見 p4-probe-focused-20261204-185436-199。負向控制 super-enter 遺失與玩家層級檢查失效都確實 ExitCode1／ERR_ASSERTION，保留 p4-probe-negative-20261204-184620-739、p4-probe-layer-negative-1796381185597。最初 JVM Fixture classpath 遮蔽 Agent JAR 的失敗已修正，沒有降低斷言，失敗日誌 p4-probe-focused-20261204-181741-309。

三個可部署產物已建置於 `開發資料/probe-builds/runtime-probe-20261204-185202-332/`，真實 API 編譯與七類預檢 0 errors，完整 artifacts.json 在 `開發資料/logs/probe-build-20261204-185202-336/`。Exporter SHA b2084eb979bebffcbafa8eae45cf7d970db36e5149d4940f57d1bff9c559ba8a；Hooks f95b768c9371bf0ed7807c53e0efebfb6e1d5f46103365cd94248a2b8206e828；Agent 3aa36d224c8d3e2b824524403dd552a0e19f3178b1412aced69de1a44a491541。未將產物／第三方 JAR／原始 Snapshot 納入 Git。

部署授權為真正待確認界線：本輪只有讀取實機路徑與本機建置權，沒有授權複製三個 JAR 到測試服、冷啟動或切換三個 Freezer 設定。MASTER NOTE 既有 P4 章節已補集中 SOP；所有程式與可建置產物先完成驗收／PR，最後集中請求部署與最多兩種設定冷啟動的明確授權。其他 Worktree、正式 BIO、翻譯工具鏈、全域 Hook 不修改。

已推送實作 8130a7f226790046a9fc6e935068256aa42697fa，PR #22：https://github.com/GammaHH/OB-SF/pull/22 。此 SHA 的 CI Node／Python 全部 SUCCESS；Node428、Python29，新增7測試逐名確認實際執行，Run https://github.com/GammaHH/OB-SF/actions/runs/47320671600 。只保存摘要，不下載永久完整成功日誌。

文件摘要收尾的新 SHA 仍須另驗收，不能使用8130a7f代替。最近驗證時間2026-12-04T19:03:17+08:00，保守最早下次狀態查詢19:08:18，沿用首次18:57:11的總等待截止19:57:11，不因文件提交延長。最終文件SHA結果記錄於PR22。

已集中請求另外的實機授權：部署三個探針 JAR、最多兩次 false／true 冷啟動、只改三台Freezer設定並備份還原；不修改 SF5 JAR、翻譯、其他插件或start.bat。未收到明確回覆前不執行，授權問題等待使用者回覆；文件／CI收尾可獨立完成。

### 前一輪已驗收增量（歷史）

使用者確認 PR #17、#19、#20 已合併，本輪正式授權 GammaHH/OB-SF、D:/OB-SF-Codex、feat/sf5-runtime-semantics-v2 的 P4 開發與 Git／PR／CI 操作，基準 HEAD 5b65419ca416e13c20aaf43cb42126aac744f182。初始工作樹乾淨。其他 validation Worktree 不修改。

下列舊週期的 PR17 等待合併、工作目錄衝突及 Dune Session 阻塞僅作歷史紀錄，不再作本輪阻塞。全域 Hook、Dune-Agent-Hooks、翻譯工具鏈與正式 BIO 均不在本輪寫入範圍。

P4.1 已新增 controlFlowVersion=1 方法流程樹，保留 if guard、return、throw、表達式及來源；不支援敘述明確標記。證明器只接受可支持的所有路徑恰好一次、原參數順序的父類委派；不完整舊 AST、未知 guard、提前退出、重複委派及不支援流程拒絕。這是保守的第一個可驗收增量，不代表已解出真實 26 筆條件診斷。

本輪本機測試、編譯、語法檢查、Parser 驗證及至多三次必要修復重驗已獲使用者明確授權，Agent 自主執行，不要求逐次人工回傳。全域新版規範實際檔名為 `C:/Users/Owner/.codex/AGENTS-global-autonomous.md`；本輪唯讀核對，未修改全域設定。專案 AGENTS 直接修訂既有條款，其他限制維持。

最終完整 Node 418/418、Python 29/29；重播及 Phase D ExitCode 0，Structured Diff unchanged 1654、added/removed/modified 均 0，證據 `開發資料/logs/p4-acceptance-20261204-133436-864/`、`開發資料/logs/runtime-proof-final-20261204-133517-459/`。包含畸形 AST／遍歷上限測試。隔離負向控制取消單次委派條件後確實 ExitCode 1／ERR_ASSERTION，完整證據 `開發資料/logs/p4-negative-20261204-133330-947/`，正式程式未被突變。

剩餘工作：P4.1 的建構期能量／有效設定與真實 guard 求值；P4.2 最小 Trace 採集與完整 stack／ticks／重複次數對帳（146 筆仍候選）；P4.3 true 獨立設定上下文實機快照；P4.4 實際加工與來源機率規則的版本綁定。既有來源研究與採集表沿用 MASTER NOTE，不重跑 false Snapshot、不新增未證明路線。實機／外部系統未新增操作授權，不部署測試服或更改其設定。

P4.1 已推送提交 352bdc380d07ee1912652a335effbae323d04f07，PR https://github.com/GammaHH/OB-SF/pull/21 。首次 CI 查詢 2026-12-04T13:36:55+08:00，Run 47275132643 當時 Node／Python IN_PROGRESS；同 PR 最早下次查詢 13:41:55，原等待期限 14:36:55。不得把舊 SHA CI 代替後續新提交驗收。

P4.2 新增只讀離線 Trace 對帳模組，沿用 Registry V1 驗證與完整 stack bytes，比對最終 Registry 多重集合；無來源／hash／caller chain／階段或順序不符明確拒絕，不完整覆蓋列出剩餘 Pointer。專項 3/3 通過；負向控制忽略 metadata bytes 時 ExitCode 1／ERR_ASSERTION。這不是實機 Trace，Collector 未實作／部署，146 筆仍未歸因。三個缺失固定版本來源檔的確切預定位置與最小採集程序已補於 MASTER NOTE 既有 P4 章節；不重建來源／快照。第二增量完整 Node 421/421、Python 29/29；重播、Phase D 與 Structured Diff 通過，1654 unchanged／0 added／0 removed／0 modified；證據 p4-acceptance-20261204-133926-036、runtime-proof-final-20261204-134006-448。

第二增量已推送 ffbdf0d3eb1063cba74494a6a66a31a35ffd1056，來源文件收尾為 067a55f99a4414d466d4400bdcfd95a225e9ac76；同一 PR #21。067a55f 的 CI 已驗收成功：https://github.com/GammaHH/OB-SF/actions/runs/47276397079 ，Node 421/421、Python 29，9 項新增 Node 永久回歸均由 gh 串流摘要確認實際執行，未保存完整成功日誌。

最近查詢 2026-12-04T13:52:53+08:00。本文 CI 摘要收尾提交仍須核對自己的新 HEAD；最早下次同 PR 狀態查詢 13:57:53，保守沿用首次查詢 13:36:55 的總等待截止 14:36:55，不因文件提交延長等待上限。最終文件 SHA 的驗收結果記錄於 PR #21；恢復時先查 PR 精確 HEAD，不以本段的 067a55f 結果代替新 SHA。

來源阻塞更新：Parser 已固定官方 Repository，可直接取得來源，不必要求人工搬運。三個最小來源節錄已保存於 `開發資料/source-excerpts/sf5-20261204-134500-966/`（provenance.json 綁定 commit、blob、SHA-256），不再列為缺失；完整 source checkout 仍未建立。新 AST 對三檔成功，AContainer／AGenerator 的真實 guard 結構已保存於 `開發資料/logs/p4-source-flow-20261204-134550-257/`。沒有把片段拼入基線 AST 或解除 26 個拒絕。接續可直接使用這些節錄，不重取同版檔案；Collector 本機實作仍待完成，不誤稱權限阻塞。真實採集／外部測試服設定仍需獨立授權。

## 舊週期工作位置與版本（歷史）

- 工作樹：`D:/OB-SF-Codex`
- 分支：`feat/sf5-runtime-semantics`
- 原始基準：`18ff046c51811c1f41ed578c25141ebd7717c455`
- SF5 Runtime Proof 與規範已由 PR #16 合併，PR 最後驗收提交 `b7eab714a70ac89b0bece38cd63467fd0f94b4ec`。
- Dune Global Core 提交：`16c9c6544047a27004a0eb5f00c9b52d69af9649`；獨立審查為 PR #17，`https://github.com/GammaHH/OB-SF/pull/17`。

## Dune 已完成與待驗收

全域設定 `C:/Users/Owner/.codex/hooks.json` 的 Stop、SubagentStop 指向 `C:/Users/Owner/.codex/dune/core.py`。Core SHA-256 為 `48a205af7737bd5aa7dc3f2e36a385e2d91c6f1a5c3daf83c0e662402ded9edd`，與已提交來源相同。

本機 Node 406/406、Python 27/27 通過。新增 10 項永久回歸，包含不同 Repository、Worktree、新 Core 程序、信任邊界、去重、安裝／移除／回滾。故意取消 project trust 判斷時測試失敗。日誌 `開發資料/logs/dune-global-acceptance-20261203-221519-346/`。

PR #17 首輪 CI 發現 Fixture 的 Windows 短路徑差異，已將暫存根目錄正規化，未放寬斷言。修復後本機 Node 406/406、Python 27/27 再次通過，負向控制維持 ExitCode 1。新日誌 `開發資料/logs/dune-global-acceptance-20261203-232609-772/`，CI 須核對此修復後的提交。

修復提交 `17f5dc8a71ddb60600a77c2715201ac4634d59b1` 已通過 CI：https://github.com/GammaHH/OB-SF/actions/runs/47140800465 。Node 406/406、Python 27/27，10 項新測試皆實際執行並通過。一般成功 CI 依 AGENTS.md 只保存摘要，後續提交仍須核對自己的 CI。

原始使用者狀態備份為 `C:/Users/Owner/.codex/dune/backups/20261203T141228152602Z`。操作與回滾命令見 `BIO engine/Dune-User-Hooks.md`。

2026-12-04 已確認全域兩個 Hook 均有正常信任紀錄。目前 Worktree 的舊 Codex handlers 已移除，原始備份 `C:/Users/Owner/.codex/dune/backups/20261203T182753593292Z`。首次實際事件驗收發現 D:/OB-SF 原始 checkout 的舊來源重複執行，已將乾淨的原始 detached checkout 從 18ff046 對齊 8f2b9ee；main 保持 18ff046，origin/validation 保持 ad9e4f5。原 checkout 可在確認乾淨後用 `git -C D:/OB-SF switch --detach 18ff046` 回復，但這也會恢復舊專案 Hook，須與全域狀態一併評估。

第一階段驗收結果：

1. 正常信任審查、目前 Worktree 與原始 checkout 的舊註冊遷移均完成，未代寫信任狀態。
2. 全新唯讀 Session `01a23d33-5655-7d01-8482-06e01ab82648` 只回報 global `subagent-stop:0` 與 `stop:1`，兩者均攔截刻意違規；未再出現 D:/OB-SF 舊來源。證據 `開發資料/logs/dune-lifecycle-subagent-20261204-023824-096/`。
3. 移除 probe 後，全新唯讀 Session `01a23d34-b5dd-7431-8b82-4dab7f3e3aab` 正常完成，`turn.completed`、ExitCode 0，無阻塞續跑。證據 `開發資料/logs/dune-lifecycle-allow-20261204-023954-076/`。驗收子 Agent 未寫入或手動執行 checker。
4. 遷移提交 `8f2b9ee1594f335dc7660c6f0cd85056052a26f0` 的 PR #17 CI 全通過，Node 406/406、Python 28/28；新增全域真實 checker 整合測試已實際執行。CI Run：https://github.com/GammaHH/OB-SF/actions/runs/47175825702 。一般成功 CI 只保存摘要。
5. 第一階段功能驗收完成；收尾文件推送後仍核對其對應 CI。PR 保持等待審查，不自行 Merge。

## SF5 恢復資料與剩餘工作

- 原始交接證據：`開發資料/evidence-transfer/OB-SF-Evidence-Transfer-V1-20261203-164604-012/`，75 份檔案已驗證。大型快照與第三方 JAR 保持於忽略目錄。
- Parser 基線：`開發資料/review/parser-runs/sf5-registry-live-20261202-225135-479/`。
- 最終 Runtime Proof 重播與 Structured Diff：`開發資料/logs/runtime-proof-final-20261203-213821-178/`；1,654 筆全部保留，零新增／移除／修改／重複。
- Parser 指標：530 items、1,654 recipes、161 unresolved、15 pending machine calls、0 missing names。
- 六筆 Freezer 完整共同產物已由真實 Registry 核對，水桶 ticks 4/2/1、岩漿桶 ticks 16/8/5。這是註冊清單證據，操作層耗能與槽位行為仍待現場驗證。
- Freezer true 設定快照、正式主產物與空桶 byproducts 映射仍待完成。
- OreWasher 需核對來源機率規則、實際投入／完整輸出與展示列表的差異。
- PostSetup 五個呼叫的來源歸因需最小 Registration Trace。Phase D 的 146 runtime-only 投影候選仍未納入正式配方。
- Conditional Subclass 的 26 筆診斷需靜態條件委派證明；全域啟用註冊不足以證明行為。
- 完整來源與證據界線見 `OB-SF Slimefun4 Java Parser MASTER NOTE.md` 的 2026-12-03 接續章節。

## 第二階段邊界

第一階段正式結束後，於獨立目錄與獨立 Session 開發 Private `Dune-Agent-Hooks` Repository。遷移通用 Core、永久回歸與安裝機制，擴充 Claude Code／Codex、Windows／Linux CI 與版本管理；各專案保留 Adapter。不得在目前 SF5 分支開發第二階段通用功能。

2026-12-04 遷移後本機 Node 406/406、Python 28/28 通過，新增一項真實 checker 的全域整合測試。日誌 `開發資料/logs/dune-global-acceptance-20261204-022814-724/`。P4 的獨立 AST 分析見當日日誌；沒有新增未驗證配方。

## 2026-12-04 自主週期狀態

- P0 完成：實際唯一來源 Stop／SubagentStop 阻塞與正常 Stop 放行均通過；`3acc5647bfb8993910ffb4aab498e19e18cad856` 的 Node／Python CI 全通過，Run：https://github.com/GammaHH/OB-SF/actions/runs/47176794500 。PR #17 保持待審，未 Merge。
- P1 初始化完成：獨立目錄 `D:/Dune-Agent-Hooks`，Private Repo `https://github.com/GammaHH/Dune-Agent-Hooks` 已建立，bootstrap main 已推送，功能分支為 `codex/portable-core`。經驗證的種子與來源雜湊位於該目錄 `.migration/seed`、`.migration/source-provenance.json`；這些來源種子不會被當作未測功能提交。
- P1 Session 啟動 BLOCKED：自動安全審查拒絕含 `--approve-for-me` 的啟動腳本，理由為可能繞過逐項安全審查。未重試、未繞道啟動；腳本已加上立即停止防護。證據 `開發資料/dune-independent-session-review-rejection.txt`。
- P2／P3 因獨立 Session 尚未建立而 BLOCKED，沒有在原 SF5 分支開發通用 Claude／Linux 功能。下一步需使用者批准不含遭拒旗標、採正常逐項審查的獨立 Session。
- P4 分析完成：MASTER NOTE 已記錄 PostSetup 146 候選分組、五個呼叫位置、Conditional Subclass 缺少的控制流程結構，以及 Freezer true／OreWasher／Trace 的最小採集與嚴格驗收門檻。Parser 配方與指標未變。

### 收尾時新觀測到的來源變動

P0 的上述實際事件與 CI 證據在驗收當時成立。後續唯讀核對發現 `D:/OB-SF` 已切為 `codex/backup-before-main-20261129-merge`，並有未提交的 SF5 譯文變更；舊 `.codex/hooks.json` 再次出現，`.dune-hook.json` 不存在。來源變動原因未確認。本 Agent 不覆寫、切換或清理這個已有未提交工作的 checkout。

因此目前 P0「穩定唯一來源」狀態重新列為 BLOCKED，不能將歷史驗收通過當作目前狀態仍有效。須先協調原始 checkout 的 Single Writer 與舊 Hook 來源，或由使用者透過正常 `/hooks` 流程停用其兩個舊定義，再做最小重驗。主要工作樹 `D:/OB-SF-Codex` 的遷移與已驗證程式成果不回退。

獨立 Private Repo 的 bootstrap 提交為 `653039d`。新 Session 尚未啟動，沒有功能 PR、跨平台 CI 或 Claude／Linux 實作可宣稱完成。所有未完成項目保持未驗收，下一輪先解決上述兩項阻塞，不得重跑被拒絕的 launcher。

## 最新接續狀態與任務邊界（2026-12-04）

- 使用者已確認工作目錄衝突解決，不再調查原因。已確認主要工作樹獨立，Desktop Agent 的 validation 位於 `C:/Users/Owner/.codex/worktrees/agents-validation-policy/OB-SF-Codex`。未修改該工作目錄或分支，也不在本分支整頓 AGENTS.md。
- PR #17 的遠端手動解衝突 HEAD 為 `2ebce1323e63b9d8409a3e032ab6b74d00a0c062`；本機從 4523da3 安全 fast-forward，同步全部遠端變更，沒有強推或覆蓋使用者修改。
- P0 去重採 Codex 正式 `enabled=false` 設定，僅停用 `D:/OB-SF/.codex/hooks.json` 的 Stop／SubagentStop 兩個舊來源。所有 trusted_hash 與其他使用者設定保留，未寫入翻譯檔。設定備份 `C:/Users/Owner/.codex/dune/backups/disable-legacy-20261203T193540599956Z`，收據 `開發資料/logs/dune-native-disable-20261204-033540-502/receipt.json`。
- 最小真實重驗再次只出現 global `subagent-stop:0` 與 `stop:1`，證據 `開發資料/logs/dune-lifecycle-subagent-20261204-033739-972/`。probe 已移除，正常 Stop 放行、ExitCode 0，證據 `開發資料/logs/dune-lifecycle-allow-20261204-033931-767/`。不重做先前已完成實驗。
- 新增原生 disabled／trusted state 在 install／update／remove 後保持原樣的永久回歸，專項 11/11 通過，日誌 `開發資料/logs/dune-native-state-20261204-034202-534/`。
- 使用者已批准另一個正常逐項審查的 Session；新的 `Start-DuneNormalReviewSession.ps1` 不含 `--approve-for-me` 或 bypass。舊被拒絕腳本保持停止防護，未重跑。
- 獨立 Session `01a23d6c-3092-7063-86cc-0df285f60bad` 已在 `D:/Dune-Agent-Hooks` 開發 P1–P3，分支 `codex/portable-core`，僅此 Session 寫入該 Repo。狀態／事件與最終報告位於該目錄 `.migration/`。父 Session 只在 OB-SF 收尾 P0 與後續整合驗收，不開發通用功能。
- PR #17 只完成 P0 剩餘環境重驗與正式收尾。已納入的 P4 分析、MASTER NOTE 與 Checkpoint 保留，不新增 Parser 實作。
- P4 後續實作須等使用者人工 Merge PR #17 後，從最新 main 建立 `feat/sf5-runtime-semantics-v2` 與獨立 PR，才接續 PostSetup、Conditional Subclass、Freezer、OreWasher。等待期間推進 P1–P3 等無相依工作，不自行 Merge。

#### 本輪發布驗收摘要（自有L0，延後併入下次實質發布）

Commit 3d2b45a0ae6b5438b7325fc714b8d3a281bf15d6 已Push；Draft PR26：https://github.com/GammaHH/OB-SF/pull/26。2026-12-06 01:45:56+08:00核對精確HEAD，Node／Python全部SUCCESS；Node442/442、Python29/29，兩項新增測試及擴充JVM插樁回歸確實執行。Run：https://github.com/GammaHH/OB-SF/actions/runs/47549239284。僅存ci-summary.json，未永久保存一般成功完整日誌。首次查詢01:40:55、次次01:45:56，間隔>=300秒，已終止等待。正常commit hook回報22個Java檔缺詞法器整合，未繞過；JDK／Classfile／JVM另行通過。下一步僅人工依MASTER NOTE原SOP更新三JAR、false四類／true Freezer兩輪，延遲回呼完成後console-command匯出；未部署／啟動／Merge，沒有正式配方提升。發布時工作樹乾淨；本段及日誌收尾為自有未提交L0，勿Reset／Clean。


## 2026-12-19 P4 Recipe Evidence 與條件路線整合

P4 專用工作樹 `C:/Users/Owner/.codex/worktrees/p4-recipe-evidence/OB-SF`，分支 `codex/p4-recipe-evidence`，基準／HEAD `c634c02656666c4638517e22a0183d0e8688a46f`。A4-G02 變更位於原工作樹，無移植或共用 Writer。程式與測試目前為本地工作樹變更，等待 CTO Review。

- M1 完成 17 筆。以原 Recipe ID、設備、投入／產出及 PostSetup dispatch 綁定兩輪已驗證 Registry／Trace，附在 `machineEvidence.runtimeRegistration`。原 recipe 逐筆移除新增欄位後與原件完全相同。
- M2 整合 GOLD_4K 4 筆，狀態為 `REVIEW`。三階 Factory ticks 16／8／2，Pulverizer 6。兩輪對照完整堆疊、上游 Smeltery 註冊與目標設備有效設定，證據範圍為啟動註冊。M1 的 5 筆第三階 Grinder 仍保存 0 ticks。原 GOLD_4K 的一般 Parser `FLUENT_RECEIVER` 診斷保留，P4 採固定批次的註冊證據接入。
- 39 筆 Grinder 為 `BLOCKED_CONDITIONAL_CONTRACT`。既有 Normalized V1、Review 及 Generator 無可強制執行 `ORE_CRUSHER.double-ores=true` 的配方適用條件。設備 setting 觀測只能當 Evidence。徵詢 CTO 契約決策前，這 39 筆留在處置矩陣。84 筆 HOLD 與 2 筆 Christmas 保留前次分類。
- Parser 使用選用 `--p4-reconciliation=<已核對 JSON>`，限定 PR #32 Full 輸出雜湊、核准對帳檔 SHA、兩份原 Bundle manifest／檔案 SHA、固定 SF5 工具雜湊與相符的 Session／Pointer／事件。對帳檔中兩個 Bundle 路徑須可唯讀存取。保留 P4 來源記號的批次重播時須重新供應該參數。一般 Full Replay 仍為 1,209 筆，SHA-256 `5dc69f47741b2855c295d92792b448a26b7c88ad408126066c4e358172312e12`。
- 整合重播 1,213 筆，SHA-256 `2b7be88f5a456950dfd85ee638b7adde731222f8a37f31d062b2f9ebfb10072e`。Structured Diff 4 added、17 metadata changes、1,192 unchanged、0 semantic／removed／duplicate。驗收與 [逐筆處置矩陣](../開發資料/logs/p4-integration-20261219-002748-212/candidate-disposition.csv)、[Structured Diff](../開發資料/logs/p4-integration-20261219-002748-212/structured-diff.json) 同目錄。篡改對帳檔及缺少證據參數兩項 CLI 負控各依預期 Exit 1，未輸出 Normalized。
- Node 全回歸 546/546、Python 29/29，日誌 `開發資料/logs/p4-full-regression-20261219-002812-042/`。Node 包含 4 個永久 P4 測試。正式 BIO、發布閘門及 Decision Registry 未變更；Git 發布待另行授權。


### PR #33 DUET H-1 修正（2026-12-19）

- 獨立審查 HEAD `33ea2bbda2e1b64b63d16096058960fca80914f2`；ZIP SHA-256 `6ac2c5f590ee26e16a0fc9f336289981403500c08d8614ffd8c6ae467341dd20`，69 個內部雜湊核對。原版以 DUET 原始 diff 重現 20 存活、4 捕捉；新版未變異 29/29，24 個原始變異皆由對應測試捕捉，已先通過逐組語法檢查。m04 驗證 distinct-context 必須由原本守門拒絕，m24 的複合變異由 sibling 與 ID collision 兩個獨立測試捕捉。
- 永久案例覆蓋證據欄、設備、ticks 公式、路線來源與去重、REVIEW 計數與範圍、雙 Bundle 驗證、核准筆數與檔案竄改，另驗兩項 CLI 拒絕均未寫 Normalized Recipes。測試用釘選只於隔離合成程式副本改成其 fixture 雜湊，正式常數、參數及驗證器與審查 HEAD 一致。
- 本機 Node 571/571、Python 29/29。Full 1,209 與 P4 1,213 皆重播至原 SHA-256。Structured Diff 4 added、17 metadata、1,192 unchanged、0 semantic／removed／duplicate。39 筆維持阻擋。
- 原始報告、逐項矩陣與本機執行證據在 `開發資料/logs/p4-h1-20261219-010844-464/`，保留未通過的早期測試記錄。H-2／M-1／M-2／M-3 另列而未實作。啟動註冊證據只適用註冊結論；本次修正等待 DUET Delta Review。



## 2026-12-19 Track A｜P4 基準譜系與可攜證據

工作樹 `C:/Users/Owner/.codex/worktrees/p4-baseline-portability/OB-SF`，分支 `codex/p4-baseline-portability`，開發起點 `023aa7b80f83613ec93c6ae19cadadeac39599aa`。PR #33 的審查分支保留。M-3 尚未接入。此 Track 為本機實作及驗證，Git 發布及新增基準仍需 CTO 決策。

### 基準譜系與核准

產品信任根仍是原核准 Full SHA-256 `5dc69f47741b2855c295d92792b448a26b7c88ad408126066c4e358172312e12`。隨程式碼審查的 `BIO engine/scripts/lib/sf5-p4-approved-baselines.json` 目前只有空的 `approvals`；沒有新增核准值。每筆後代核准項包含 `sha256`、`parentSha256`、`structuredDiffSha256`、`approvedBy`、`approvalReference`、`reason`。證據包只能提供被此目錄信任的內容。

1. 保存新 Full 與直接父 Full 的原始 `Normalized Recipes.json` 位元組及 SHA-256。在候選上使用 `structured-diff.cjs BEFORE AFTER REPORT --profile=sf5 --gate=report` 產生完整 Structured Diff，保存報告 SHA-256。CTO 確認來源與理由後才更新核准目錄。
2. 對帳檔相鄰的 `baselines/<parentSha256>.json`、`diffs/<structuredDiffSha256>.json` 存放每一跳所需的原始檔。程式會核對檔案 SHA、重新計算完整 Diff、逐跳走到信任根。缺父基準、重複／循環核准、報告不一致、修改／移除／重複 Recipe、既有物品和路線順序變動、鎖定輸入變更均拒絕。P4 機器上的新增路線、GOLD_4K 產出重疊或 P4 來源診斷變更也拒絕。
3. 後代輸出記錄實際 `baselineSha256`、對帳 SHA 和核准鏈。L-4 要求 `--from-run` 以原 provenance 重播，即使新基準也已核准，仍不能替換舊批次的基準或對帳證據。

### 可攜證據

複製核准的 `reconciliation.json` 原件，維持其位元組與 SHA-256。相鄰的 `bundles/<manifestSha256>/` 內放入該 Session 的原始 `manifest.json`、`registry.json`、`instrumentation.json`。兩個雜湊目錄均需存在。程式用對帳檔綁定的雜湊作為目錄名稱，辨識原紀錄的 Windows／POSIX 路徑格式。可攜目錄存在時缺件即拒絕；既有原路徑模式仍可重播原批次。每列 Session／context 的 Bundle 身分必須一致，並照舊核對 manifest、payload、registry、trace 和對帳 SHA。Bundle Validator 同時核對其實際讀入的 manifest 位元組。

### 換行與跨工程輸入

原 Windows Full 使用 AST `5b2e74db…`、items.yml 的 LF `0617dfc8…` 及 zh_tw.json 的 LF `248a6206…`。其中原版 leaves 和 saplings Tag 是 CRLF，單純改成 LF 便會分別由 `273ea9c0…`／`704588bf…` 變成 `0f8babec…`／`26aae4ff…`。DUET 的 Linux Full `64705f85…` 和 CRLF 模擬 `8e602f3b…` 皆與信任根不同。因此搬移 Bundle 不改變其信任身分；改變 Full 嵌入的 AST、語系或 Tag 雜湊屬另一項基準審查。保持原 `.gitattributes`，未修改跨工程輸入版本。Linux 路徑語意以兩種來源格式的合成檔驗證；此機 WSL 回報存取被拒，未計入原生 Linux 執行證據。

### 本機驗證及接受邊界

- 原 24 條 DUET 語意變異 24/24 KILLED，未變異 P4 對照 33/33。重用原增刪內容，以精確命中變異行取代已變動的 hunk 周邊上下文。每項先經語法檢查再驗預期測試。
- Node 578/578、Python 29/29。合成回歸確認未核准基準、受污染或偽造的譜系、舊批次基準漂移、Bundle 竄改與折半搬移會被拒絕。
- 1,209 條原 Full SHA 一致；原位置、可攜位置、可攜產物再重播三次皆為 1,213 條且 SHA-256 `2b7be88f5a456950dfd85ee638b7adde731222f8a37f31d062b2f9ebfb10072e` 一致。Structured Diff 為 4 added、17 evidence metadata、1,192 unchanged、0 semantic／removed／duplicate。4 條 GOLD_4K 維持 REVIEW、39 條維持阻擋。
- 本機證據：`開發資料/logs/p4-track-a-20261219-112258-127/`，含 Structured Diff、原 24 項測試紀錄、重播 SHA、輸入換行對照與離線回歸。可攜包為本機副本。等待 CTO 對後代基準及發布的獨立授權；未做整合後正式驗收。


### Track A checkpoint 已交付及 M-3 核心交接（2026-12-19）

- Track A checkpoint `b08c7f9426d5cad2e709f93788db0343e0931679`，Draft PR #34 以 `codex/p4-recipe-evidence` 的 `023aa7b80f83613ec93c6ae19cadadeac39599aa` 為 base。[CI](https://github.com/GammaHH/OB-SF/actions/runs/50438242228) 同一測試合併 checkout 確認 Node 578/578、Python 29/29、原生 Ubuntu P4 專項 36/36。Ubuntu 使用合成 Bundle，兩輪真實證據重播仍使用 Windows。CI 收據在 `開發資料/logs/p4-track-a-20261219-112258-127/ci-checkpoint/`。
- 已唯讀核對 Claude `P4 Evidence Visibility Checkpoint.md` 的 M-3 handoff（SHA-256 `f1f0859308f80738bb5d48eeac24d5f4fba1ec9a6cacaadf4ec7e29e05aff0e4`）。M-3 在獨立提交中為 GOLD_4K 四路補 `seconds`、`direction` 與新 GOLD_4K 物品的證據警告。三階製錠以 PostSetup 337 為 forward、8 秒；粉碎以 338 為 reverse、3 秒。保留 16／8／2／6 ticks、Recipe IDs、REVIEW 及 `FLUENT_RECEIVER` 診斷。
- Claude 目前的 `compatibilityLine` 遇到頂層 `machineEvidence.dispatch` 會略過尚缺來源欄位的提示。為保留現有下游提示，dispatch 位置維持在 `runtimeRegistration.source`，由下游讀取；頂層 dispatch 待該契約協調。未加入 `originRecipeId`、`sourceEnabled` 或 `targetMachine`，此提交無 M-1 程式依賴。
- M-3 本機 Node 580/580、Python 29/29、未變異對照 35/35、原 DUET mutation 24/24 捕捉。原 Full SHA 不變；1,213 條產物及其可攜重播 SHA-256 為 `2b677d74c2a0bc6e6b3ec669a52fc00b168360b2a2e47add2a3b46ea7dd28bba`。已逐欄確認相對 Track A 的唯一配方差異為上述四路補兩欄及一個物品警告。Structured Diff 相對原 Full 仍為 4 新增、17 僅證據、1,192 一致、0 既有語意變更／移除／重複。證據在 `開發資料/logs/p4-m3-20261219-113451-935/`。
- A4 整合基準仍未核准，39 條維持阻擋。待獨立審查。

### PR #34 dot Delta Review｜H2-A、M3-A、L4-A（2026-12-19）

受審基準 `21821cc24f69af4224bec1fe32717a31d5da9554`。在未修改的基準以兩個合成對照分別重現：缺統計欄位的已核准後代投影出 `recipes: 22`、`machineRecipes: null`、`REVIEW: null`，而字串 `"8"` 被接收為 16 ticks。

- H2-A：投影前驗證目前 Full 與譜系每一跳的必要資料結構、P4 使用的非負安全整數統計及實際衍生值。四條 GOLD_4K 投影後再以同一契約檢查統計，含所有配方及診斷的 REVIEW 總數。合成後代的核准紀錄無法取代資料契約。正式後代核准清單維持空白。
- M3-A：固定 PostSetup 337 正向 8 秒、338 反向 3 秒。先核對正整數、固定來源秒數及 dispatch 方向，再核對有效設備設定和 ticks。GOLD_4K 四條仍為 REVIEW，維持 16／8／2／6 ticks，並保留 `FLUENT_RECEIVER` 診斷及來源缺口。
- L4-A：`--from-run` 鎖定 baseline 身分、reconciliation 身分及已驗證的 evidence lineage，包含原始 Bundle manifest 與所需 payload 的雜湊。位元組一致性可在同版本、相同有效輸入的重播中以輸出 SHA-256 驗證。新版 Parser 會用相同證據重新投影，其輸出可隨 Parser 版本改變。現行 replay 契約沒有鎖定前次 Parser SHA 或前次輸出位元組。
- 原 DUET 24 項變異與新增 6 項變異都由對應回歸捕捉，未變異對照組通過。真實 Windows Bundle 的 Full、可攜投影及再重播均與對應的受審版輸出雜湊一致。Structured Diff 為 4 新增、17 僅補證據、1,192 一致、0 既有語意變更、0 移除、0 重複。39 條條件路線維持阻擋。
- 重現記錄、測試日誌、mutation 結果、Structured Diff、SHA-256 與精確 HEAD CI 收據保存於 `開發資料/logs/p4-pr34-dot-remediation-20261219-120549-412/`。真實 Bundle 證據限於 Windows 離線重播及啟動註冊，Ubuntu 回歸使用合成 Bundle。交由 dot 進行 Delta Review。

## P5 隔離候選凍結 2026-12-22

基準 df6151345d6fe980f60643af9d0bb5cb7455f03a。P4 維持 CLOSED。P5 身分表仍綁定 1,213 條，只有明確提供 --armor-source 才重播 24 條 ARMOR_FORGE 候選。重播結果 SHA-256 為 2b0cee5432a8b3ab6ceaf461a68cc553c803347cc847794c9c54d29071ac40cc。既有配方無移除或修改。禁止將註冊投影當成加工驗收。

隔離候選 Node 697、Python 29 全數通過。正式驗收仍待同一提交的 PR CI、DUET 配方及身分審查、dot Reader 與 Probe 審查。保留 39 條條件阻塞、洗礦 8/4/0 REVIEW、砂轉鹽及四件鎖鍊甲選方待驗。未變更正式 Preferred 或發布 BIO。下一步依審查逐筆開放 HH 選方，缺少 BIO 本身不構成阻塞。原始證據與本地凍結收據分開保存於開發資料/logs/desktop-p5-1626。
