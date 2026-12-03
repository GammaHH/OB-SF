# OB-SF 專案 Agent 規範

## 目錄責任

| 目錄 | 性質 | Git | dune 註解治理 |
| --- | --- | --- | --- |
| `tests/` | 正式回歸測試與測試 fixture | 追蹤 | 受治理，規則與業務程式碼相同 |
| `開發資料/` | 本地開發資源：日誌、審查狀態、備份、探索性腳本 | 忽略 | 整個目錄排除 |
| `參考資料/`、`@自動化BIO Preview/`、`.obsidian/plugins/`、`node_modules/` | 外部原始碼、生成產物、第三方依賴 | 依 `.gitignore` | 排除 |

`tests/` 內容：

- `tests/minecraft-vanilla-pipeline/`：BIO 管線、V4、審查與發布的 Node 測試
- `tests/templater-characterization/`：Mini Parser 與 checked-in BIO 的特徵測試
- `tests/dune-init/`：註解治理與 Hook 契約的 Python unittest
- `tests/fixtures/`：具有測試語意的原始碼樣本，保留原始格式，不做註解清理

## 依賴邊界

- 正式業務程式碼與 `tests/` 不得 `require`／`import`／執行 `開發資料/` 內的可執行程式碼。
- 業務程式碼可把 `開發資料/logs`、`開發資料/review`、`開發資料/backups` 當成資料位置讀寫；這不是程式碼依賴。
- 測試只從 `tests/` 內的檔案取得程式碼與 fixture。

目前限制：專案只有 `@babel/parser`（供註解檢查使用），沒有安裝 ESLint 或其他 Lint，現有工具**無法自動強制**此依賴邊界。依賴邊界由審查確認；不得為此自製掃描器或新增 Lint，除非使用者另行要求。

## 正式回歸與驗收

PR 由 `.github/workflows/pr-regression.yml` 在 Windows runner 自動執行 Node 與 Python 回歸。結果與日誌可從 PR 的 Checks 檢視。

正式回歸只從受治理且納入 Git 的 `tests/` 執行。本機重現時使用以下指令：

```powershell
node --test (Get-ChildItem -LiteralPath 'tests' -Recurse -File -Filter '*.test.cjs' | Sort-Object FullName).FullName
python -X utf8 -m unittest discover -s "tests/dune-init" -p "test_*.py" -v
```

- 兩者都完成、ExitCode 0、無失敗，才可宣告回歸通過；回報實際測試數、ExitCode 與日誌路徑。
- `開發資料/` 內的探索性測試不得取代正式回歸。允許既有腳本編排正式回歸、產物比對及證據保存。
- 經使用者授權，Agent 可直接執行本機驗收、分析結果及保存證據，不必逐輪要求使用者手動執行。
- 本機驗收不得取代 PR 的 CI 檢查。
- 新增功能與 Bug 修正必須建立永久回歸測試，沿用既有 Node／Python 測試架構與 PR regression 工作流程，並透過 GitHub CLI 查詢或篩選輸出確認新測試實際執行。

### 分級證據保存

- 一般成功 CI 只在開發日誌保存摘要：Commit SHA、執行結果、Node／Python 測試總數、新增測試實際執行情況與 CI Run URL。直接透過 GitHub CLI 核對，必要時串流篩選測試結果，不下載並永久保存完整成功日誌，不重複保存相同證據。
- CI 失敗日誌按診斷需要取得，保留足以定位原因及核對修復的證據。
- 重要負向控制、Runtime Snapshot、Structured Diff 與不可重現的實驗證據完整保存，沿用既有時間戳、雜湊及來源驗證機制。

### 開發與正式驗收的預設工作方式

**Non-blocking Development, Blocking Acceptance（開發非阻塞，驗收具阻塞性）。**

- PR 建立後，CI 執行期間可自主進行不影響當前驗收版本的獨立工作；保存當前驗收 Commit SHA 與工作範圍。
- 避免反覆查詢 CI 或長時間空等，優先推進獨立工作，於正式驗收前核對最終結果。
- 正式驗收必須確認對應 Commit SHA 的 CI 全部通過；新提交必須驗證其對應的 CI，不得沿用舊提交的通過結果。
- CI 失敗時優先自主分析並修正，依既有修復迴圈保存證據及重新驗收，不得降低驗收標準。
- 完成本輪里程碑後，自主更新開發日誌、審查修改、Commit、Push、建立或更新 PR，並驗證對應 Commit SHA 的 CI。
- 未經使用者明確授權不得自行 Merge。
- 採用 Non-blocking Execution Policy：先完成不需人工授權且不依賴阻塞項目的工作。遇到安全審查、實機環境或權限阻塞時，記錄原因、所需動作與受影響項目，繼續其他獨立任務，最後集中回報。
- 不得繞過安全審查、重試已被拒絕的操作或購買額外 Credits。未完成的阻塞項目保持未驗收，不降低標準。
- 啟動週期先確認工作目錄、分支及 Single Writer；已完成項目核對版本與證據後直接跳過。額度不足或無法再自主推進時保存持久化 Checkpoint。

### 自主修復與驗收迴圈

經使用者授權，Agent 可自主執行：

1. 確認工作目錄、Git Worktree、分支及任務範圍。
2. 執行既有驗收程序並保存結果。
3. 根據失敗證據定位原因，進行最小且可驗證的修正。
4. 使用相同驗收標準重新執行。
5. 驗收通過後停止迴圈並回報結果。

執行限制：

- 同一 Worktree 同時間只允許一個 Agent 寫入。
- 優先使用腳本及結構化資料比對，避免大量原始產物進入模型上下文。
- 不得修改驗收標準、弱化測試或加入僅為通過驗收的特例。
- 每輪保存獨立證據，不得覆蓋先前失敗紀錄。
- 預設最多三次修復嘗試，使用者可另行指定上限。
- 遇到權限不足、任務範圍不明或需要架構性變更時停止並回報。
- Commit、Push 與建立或更新 PR 依上述預設工作方式自主執行；Merge 必須另有使用者明確授權。

## 禁止規避

- 不得以移動檔案到排除目錄、改名、改變測試入口或縮小測試清單來避開治理或回歸。
- 不得弱化 assertion、刪除失敗測試或把未完成的程序視為成功。
- 不得為通過檢查而放寬 dune 規則或排除範圍；調整治理範圍須由使用者明確要求。

## 審核表單寫入契約

`BIO engine/normalized_review_form.js` 與 Obsidian 的第三方插件共用同一份審核筆記。下列是不可破壞的**行為**，達成手段不限，行為本身被破壞即視為回歸失敗：

- **不得整檔覆寫**：寫入必須是原子的讀改寫，只替換目標 item 區塊。取不到原子寫入能力時必須拒絕渲染表單且完全不碰筆記，不得退化成覆寫。
- **寫入前確認未被他人改動**：以使用者開啟時的來源 fingerprint 與整個 item 區塊比對磁碟內容，不符即擋下並要求重新開啟頁面。
- **同一時間只有一次寫入**：審核 CLI 執行期間不得再寫入筆記，也不得啟動第二個 CLI；流程結束後必須重新開放寫入，不得以永久停用換取互斥。
- **切換前重新確認**：前往下一筆之前，磁碟上的草稿與審核目標必須仍是剛剛儲存的那一份，不符即停止切換並保留他人的編輯。
- **路線未選定不得寫入**：來源審核路線（配方或人工確認的外部取得）未選定前不得寫出草稿。

`session.busy`、`app.vault.process`、按鈕停用狀態都只是目前的實作手段，可以替換；上述行為不可。對應的回歸測試在 `tests/minecraft-vanilla-pipeline/normalized-pipeline.test.cjs`。

## 註解治理

- 檢查器：`BIO engine/scripts/dune-comments.py`，掛在 Claude Code 與 Codex 的 `Stop`／`SubagentStop`，以及 Git `pre-commit`。
- 不支援的語言（目前為 Java、PowerShell）會列為 `SKIPPED`，不得宣稱已完成檢查。
- 重大修改追加到 `百科全書開發日誌/<YYYY-MM-DD>.md`。
