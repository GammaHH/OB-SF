# BIO Side Quest Checkpoint

分支 `feat/bio-health-inspector`（worktree `D:\OB-SF-SQ02`），起點 `origin/main` 85e01e3。與 P4 主線分開；不 Merge。

## 任務順序與狀態

| 任務 | 狀態 |
| --- | --- |
| SQ02 BIO Health Inspector＋Dependency Index | 完成，離線驗收通過 |
| SQ03 Recipe Dependency Explorer | 完成（Obsidian 畫面待人工驗收） |
| 反向配方查詢 | 完成 |
| SQ01 Upstream Intelligence | 下一步 |
| V6.2 增量影響研究 | 待做 |
| SQ05 Addon 偵察 | 待做 |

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

SQ03 後完整回歸：466 項全過（40 檔）。

## 已知限制

- 圖片檢查以掃描目標的實際檔案為準；worktree 沒有未追蹤的圖片，掃主 Vault 請加 `--vault=D:\OB-SF`。
- Preview 目錄不在版本控制內，上表不含 Preview。
- 長依賴鏈的循環偵測接近平方時間（1500 節點單一長鏈約 2 秒）。

## 人工驗收（Pending）

- 在 Obsidian 開啟 `BIO Health-*.md`，抽查連結可點、分類合理。
- 開啟 `OB-SF 依賴探索.md`：搜尋、展開／折疊、切換路線與替代材料、點連結開啟 BIO、「能做什麼」清單。離線測試用假 DOM，不能代替實際畫面。
- 探索筆記每次開啟都重建索引；若開啟明顯卡頓請回報。
