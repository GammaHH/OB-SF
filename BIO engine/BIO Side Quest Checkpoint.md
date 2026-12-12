# BIO Side Quest Checkpoint

分支 `feat/bio-health-inspector`（worktree `D:\OB-SF-SQ02`），起點 `origin/main` 85e01e3。與 P4 主線分開；不 Merge。

## 任務順序與狀態

| 任務 | 狀態 |
| --- | --- |
| SQ02 BIO Health Inspector＋Dependency Index | 完成，離線驗收通過 |
| SQ03 Recipe Dependency Explorer | 完成（Obsidian 畫面待人工驗收） |
| 反向配方查詢 | 完成 |
| SQ01 Upstream Intelligence | 完成（唯讀原型） |
| V6.2 增量影響研究 | 完成（唯讀原型） |
| SQ05 Addon 偵察 | 完成 |

## SQ02

重用：`formalBIOIndex`、V4 `parseBIO`／`resolveRecipeExclusions`／`preferredRecipe`、`bio-preferred-audit`、`checkDependencies`／`inspectPreferredDependencies`、`buildBIOInventory`、`classifyMachineRecipe`。

新增：`scripts/lib/bio-dependency-index.cjs`、`bio-health.cjs`、`bio-documents.cjs`（由 `audit-preferred` 抽出的掃描），OB-CLI `health`。`bio_inventory.js` 抽出 `bioIdentity()`，行為不變。

連結解析順序：完整路徑 → 檔名 → ID → alias，同層多個候選報歧義。這比 V4 搜尋介面嚴格（V4 同名時取後者）。

證據（2026-12-11）：Node 回歸 460/460（39 檔，含新增 15 項）；四個反向控制（Preferred／任意路線混同、正式引用 Preview、缺資料當循環、未建 ID 當斷鏈）皆能讓測試失敗。完整輸出在本機 `開發資料/logs/sq02-regression.log`。

### origin/main 85e01e3 的正式 BIO 結果（1305 筆、1786 條路線）

| 項目 | 數量 | 備註 |
| --- | ---: | --- |
| 找不到的物品連結 | 69 | 其中 46 筆指向「強化工作台」（該 ID 的 BIO 檔名是「進階工作台」） |
| 沒有有效配方路線 | 19 | 多數是海曼科技院「常規」段落寫了取得方式但沒有可解析路線 |
| 設備沒有唯一分類規則 | 16 | |
| provider_id 與資料夾設定不符 | 1 | `SF5-原版/SF-資源/鐵粉.md` |
| 阻塞／Preferred 循環、重複身分、歧義連結 | 0 | |
| 尚未建立的 ID／沒有圖片／沒有被引用（資訊） | 65／43／598 | |

這些都只回報，未修改任何 BIO。

## SQ03 與反向查詢

`scripts/lib/bio-explore.cjs`（展開、路線選擇、反向分級，CLI 與介面共用）、`搜尋介面模塊/bio_explorer_view.js`、Vault 筆記 `OB-SF 依賴探索.md`、OB-CLI `explore`。

評估結果：V4 匯出已有單一目標 Mermaid 樹與總量計算，這裡不重做總量；缺的是逐層展開、切換與反查。採原生 `<details>`／`<select>`，展開時才計算下一層，無新依賴。

最後完整回歸（2026-12-11，含自我審查修正）：477 項全過。Draft PR #27。

## SQ01 上游現況（2026-12-11 查詢）

基線 `3d284a62`＝tag `v5.3.3`。固定比較的目標：

| 目標 | commit | 相對基線 |
| --- | --- | --- |
| `main` | `efee7864` | 只多 README；Parser 重播逐項相同（332 物品／783 配方） |
| release `5.3.3.8`（2026-12-07） | `ca6baeb6` | 211 commits、661 檔 |
| `development` | `26506dd7` | 216 commits、666 檔 |

換版前必須先處理的 Parser 相容性問題（未在本輪修改 Parser）：

1. `RecipeType` 常數後接 `.markObtainedInWorld()`，使 RecipeType 未解析由 2 增到 25。反事實重播（只移除後綴）降回 2。
2. 多方塊清單辨識器歸零（30→0），連帶粉末分派 40→0、整體 783→630 條。**原因未查明**；`OreCrusher.java` 兩版相同，上述反事實也沒有改善，所以這些不是上游刪除配方。
3. 新版 `zh-TW/items.yml` 讓 `readSF5ItemNames` 報 name 欄位重複（`ADVANCED_CIRCUIT_BOARD`）。

另外兩個觀察：Parser 預設讀 `--source-root` 工作目錄的語言檔而非固定 commit（基線 commit 本身沒有 zh-TW）；在 Git Bash 執行 `parse` 會因 msys `tar` 解壓失敗，PowerShell 不受影響。

## V6.2 原型

`recipe-impact.cjs`：配方語意指紋、新增／移除／修改／疑似改名、Tag 成員、Machine Mapping 差異、依賴索引推導的影響閉包與 Preferred 沿用判定。
以兩個本機舊批次（2026-11-29 與 12-01）實測：356 個物品有差異，其中 347 個只改名稱、9 個配方實際改變，下游 294 份 BIO 標為「路線未變但依賴已變」。尚未接入正式發布流程。

## SQ05 Addon 偵察

`ob-cli.cjs addon-survey --jars=D:/SF5-TestServer/plugins`：以 `javap` 讀取已安裝的 24 個 JAR（不執行）。「物品定義」是 `new SlimefunItemStack` 的位置數，用自訂子類別建物品的 Addon（例如 Networks、SlimeTinker）會低估。

| 建議順序 | Addon（安裝版本） | 物品定義 | 機器與配方特徵 | 理由 |
| ---: | --- | ---: | --- | --- |
| 1（試點） | ExoticGarden 1.7.3.7 | 122 | 39 classes、自訂 RecipeType 4、幾乎沒有電動機器 | 規模最小，用來驗證「Addon 來源 profile」這條路，成本最低 |
| 2 | Supreme 1.0.5 | 226 | AContainer 18、MachineRecipe 呼叫點 65、自訂 RecipeType 3、無亂數 | 試點之後涵蓋量最大，配方多為靜態，可沿用 AContainer 處理 |
| 3 | InfinityExpansion 1.1.3.10 | 215 | 自訂 RecipeType 3、機器不繼承 AContainer（自有基底）、軟依賴 LiteXpansion | 量大且已有 Runtime Probe 證據，但機器語意要另做 |

三者 `Slimefun5/<名稱>` 的 release tag 與安裝版本相同（Supreme `v1.0.5`=64e8819c、InfinityExpansion `v1.1.3.10`=e20f4d43、ExoticGarden `v1.7.3.7`=ff8233cd），可固定來源。共同前置工作：現有 Parser 只認 Slimefun4／5 兩個來源 profile，需要 Addon profile 與跨來源物品身分解析。新增覆蓋率在寫出 profile 前無法精確估計。排序是依上表做的判斷，不是量測結果。

## 主工作目錄實況（只讀，含未追蹤檔案）

`health --scope=all --vault=D:\OB-SF`：正式 1305 筆結果同上；Preview 2 筆，斷鏈 8（尚無 BIO 的設備）。主工作目錄 git 狀態前後不變。

## 已知限制

- 圖片檢查以掃描目標的實際檔案為準；worktree 沒有未追蹤的圖片，掃主 Vault 請加 `--vault=D:\OB-SF`。
- Preview 目錄不在版本控制內，上表不含 Preview。
- 長依賴鏈的循環偵測接近平方時間（1500 節點單一長鏈約 2 秒）。

## PR #27 獨立審查修正（2026-12-12，審查基準 ac5c929）

審查者的反例腳本不在本機，反例依報告描述獨立重現，永久測試在 `tests/minecraft-vanilla-pipeline/pr27-review-regressions.test.cjs`（20 項）。其中 18 項在初次寫成時對 ac5c929 的匯出副本全部失敗（之後追加的 2 項是修正過程中發現的誤報控制）；H4、M2、M5 在舊版有一部分是缺少可注入接口而失敗，不算行為反例。

| 項目 | 處置 | 做法 |
| --- | --- | --- |
| H1 | 已修 | 解析器加入 namespaced 身分別名；含斜線的名稱區分路徑與 ID；大小寫混合的 namespaced 未建 ID 列為資訊 |
| H2 | 已修 | 可解性分「只認確認終點」與「暫准未知」兩次判定；新增 `CYCLE_UNDETERMINED`、`STRUCTURAL_CYCLE`、`STAGE_PREFERRED_FALLBACK` |
| H3 | 已修 | 必要性改為「拿掉目標後還有無可行路線」，另標必要性未確認；階段與 Tag 代表的循環回退沿用 V4 規則；手動選擇標為模擬；歧義節點提示 V4 可能已取其中一份 |
| H4 | 已修 | 結束碼非 0＝失敗；辨識器下降或缺口增加＝`DEGRADED`，差異全部標未確認，CLI 回 2 |
| H5 | 已修 | 指紋納入 layout、`machineEvidence`、`semantics`／`receiverSettings` 等（排除檔案行號）；只有一側有證據時列未判定 |
| H6 | 已修 | 狀態改變會觸發重審；通用與 early／mid／late 分別判定；來源對不到唯一 BIO 或舊 registry 時列未判定 |
| H7 | 已修 | Tag、Mapping（`--base-mapping`／`--target-mapping`）、未建 BIO 的輸入與新增物品都成為影響種子；範圍不足時不給「可沿用」；區分依賴已變與可能波及 |
| M1 | 已修 | 候選 key 含名稱、類型、數量，選單顯示數量 |
| M2 | 已修 | 同 SHA 只重播一次；資料夾以側別＋完整 SHA 命名且須為新建；記錄 Parser、Node、JDK、Git、tar、語言檔雜湊 |
| M3 | 已修 | 各列標統計單位與影響 BIO 數、出現次數；回報 Mapping 定義錯誤；註明 provider_id 檢查範圍 |
| M4 | 已修 | Preview 範圍仍以正式 BIO 查找；不跨批次解析；同批次重複身分回報 |
| M5 | 部分 | 部分／全部 JAR 失敗回 2；不像類別名稱的 entry 不交給 `javap`。延後：自訂 stack 子類別的建構點歸類、以完整類名辨識繼承（只影響普查排序的精度） |
| L1 | 部分 | `maxNodes` 在展開每個子節點前檢查。延後：依剩餘深度重用、重設手動選擇 |
| L2 | 延後 | 輸出仍由操作者指定目錄且拒絕覆寫；半套報告與 Markdown 跳脫不影響來源資料 |
| L3 | 部分 | 欄名改為「只有語言檔與建置／文件類檔案變更」。延後：`--name-status -z` 解析 |

一個既有斷言改為更精確：缺資料的替代路線原本斷言 `PREFERRED_CYCLE`，現在斷言 `CYCLE_UNDETERMINED`。

### 修正後的研究結果

完整回歸 497/497。

- Health（主 Vault，唯讀）：正式 1305 筆的錯誤與警告數量不變（斷鏈 69、無有效路線 19、設備未分類 16、provider 不符 1）；新增資訊類「結構循環」49 組。Preview 2 筆結果在 `--scope=preview` 與 `all` 相同。
- Upstream（基線 3d284a62）：`efee7864` 與同 SHA 對照＝`COMPARABLE`、零差異；`ca6baeb6`、`26506dd7`＝`DEGRADED`（辨識器 40→0、30→0，RecipeType 缺口 2→25）。原本的「19 個物品消失、783→630 條」**未確認**，不能當作上游刪除。
- Impact（11-29 對 12-01 兩個舊批次）：語意有差異 30 個物品，其中 9 個新增配方、21 個只有新版帶執行證據（原版本誤報為修改）。下游閉包 828，多數為未判定：木棒等物品在 registry 中是新增、Vault 早已有正式 BIO。這組是 Parser 版本差異，不是上游版本差異。
- Addon 普查：24 JAR 全部完成，數字與上一輪相同。

## 人工驗收（Pending）

- 依賴探索：同名物品與完整路徑、同一材料不同數量的選單、階段回退提示、「能做什麼」的必要／未確認分級。
- 在 Obsidian 開啟 `BIO Health-*.md`，抽查連結可點、分類合理。
- 開啟 `OB-SF 依賴探索.md`：搜尋、展開／折疊、切換路線與替代材料、點連結開啟 BIO、「能做什麼」清單。離線測試用假 DOM，不能代替實際畫面。
- 探索筆記每次開啟都重建索引；若開啟明顯卡頓請回報。
