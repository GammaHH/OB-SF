# OB-SF 專案 Agent 規範

## 執行模式與協作

- **Workflow First / Quota Efficiency**：先確認相關 SOP、Source of Truth、既有腳本與成功證據，以最小變更處理任務。例行操作交由確定性工具；優先批次讀取、結構化比對及摘要，不反覆載入大量原始產物。輸入、版本、環境與驗收條件未變時，不重跑已驗證步驟；不得以節省額度降低安全或驗收標準。
- **一般人工操作**：例行翻譯、內容更新、Import、Build、驗證及部署，預設提供完整可執行的 PowerShell 指令，由使用者操作；例行 Git 可由 GitHub Desktop 完成，不預設啟動自主開發週期。
- **授權自主開發**：工具鏈異常、功能開發、複雜修改或使用者明確要求時，依任務授權接管相關流程。自主授權不會解除全域安全規則、人工執行限制、工具權限或安全審查；仍須人工操作的部分提供指令並等待證據。
- **Single Writer**：開始寫入及提交前，確認 Git Root、Worktree、Branch、HEAD、未提交變更歸屬與唯一寫入者。不得切換其他 Session 使用中的工作樹、覆寫他人修改或清除不屬於本輪的成果；不同工作樹共用外部工具或設定時，也須協調唯一寫入者。
- 任務明確指定檔案、分支或只 Commit 時，依該範圍執行；一般 SF5 翻譯維護使用 `validation`，獨立開發依指定工作樹進行。驗收通過不會自動擴張授權。

## BIO 階段與權限邊界

| 階段 | 允許範圍與必要條件 |
| --- | --- |
| 正式 BIO | 可依任務讀取、盤點及稽核；寫入必須另有明確範圍授權並走既有正式寫入流程。修 Parser、審查或產生 Preview 不等於允許改正式 BIO。保留人工正文、圖片、既有路線與有效 Preferred，不因來源缺項而刪除。 |
| Preview | 僅產生或更新任務指定的候選／批次；Review READY 只代表可進入 Preview。Preview 的 `--write` 不授權寫入正式 BIO，也不代表 Publication READY。 |
| PUB-REVIEW | 人工核對候選、差異、Preferred 變更與發布缺口；不得代替未完成的人工決策、自行勾完或偽造 READY。SCAN 可寫審核報告或材料 Preview，不代表純唯讀。來源 fingerprint、決策、Mapping 或依賴改變後，重新核對受影響的審查與 SCAN。 |
| Publish | 須有正式發布授權，使用同一 Publication Manifest，確認當前輸入的 Publication SCAN READY、預演與寫入前一致性；透過正式 Publish 流程寫入，核對 COMPLETE 收據及正式檔雜湊。不能將 Review READY 或 Preview 完成當成發布許可。 |
| Archive | 須有封存授權，核對同批次 COMPLETE 收據、已發布檔案雜湊及封存預演後，才封存指定 Preview 批次；不得順便清除 Decision Registry、來源快照或未發布草稿。 |

操作、還原點與收據細節見 `OB-CLI 操作手冊.md`、`Vanilla Parser README.md`；各階段的 `--write` 不可混為同一種權限。

## SF5 翻譯

- 工具位於 `D:\SF5-Translation`；SOP：`SF5-翻譯計畫/SlimeFun 5 翻譯計畫.md`。OB 審查文件是人工譯文的維護來源；依 SOP 核對作用中清單與批次，不把路徑或歷史輸出當成現況。
- 正式流程：**OB → `Review-SF5.ps1 -Action Import` → 使用該次新批次執行 `Build-SF5.ps1 -Bundle` → 驗證 → 部署**。完整命令、JDK、程序日誌及部署操作留在 SOP。
- 不得直接修改生成 YAML 當作正式維護、跳過 OB／Import、使用過期批次，或以替換 JAR 內資源掩蓋 Build 失敗。失敗時保留證據、修復根因，不改基準或繞過檢查強制放行。
- 部署須有對應授權及有效產物證據；建置成功、插件檔更新、伺服器已載入與遊戲畫面確認是不同狀態，分別回報。同步翻譯倉庫／PR 也須符合本輪授權。

## PowerShell 程序規範

- 優先沿用已驗證的前景腳本。非互動式程序須事先處理 stdin／提示、明確參數、逾時、取消與安全清理策略，不得讓提示無限等待；PowerShell 子程序適用時使用非互動模式。簡單讀檔、Git 查詢等不必一律套用複雜程序包裝。
- BAT／CMD 必須透過明確的 `cmd.exe` 子程序隔離原生 stderr，不用 PowerShell call operator 直接呼叫。長時間建置、分析與測試只跑一個前景程序，使用獨立 stdout／stderr 日誌與新時間戳產物，不開重複程序、背景監測迴圈或自動重試。
- 每次原生程序先清空本次退出碼、分別記錄是否完成，再取退出碼；stderr 不等於失敗，ExitCode 0 也不足以單獨證明成功，仍須核對完成標記、新產物、結構及雜湊。不得以改 ExecutionPolicy 處理原生 stderr。
- 中文路徑及內容保留 Unicode；檔案讀寫與子程序編碼須明確且相容，Java 建置核對原始碼與 JVM 編碼。使用 LiteralPath／正確引號及參數傳遞，不靠有損編碼的 CMD 管線拼接中文路徑；先以相關 SOP 診斷，避免同時改多個執行機制。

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
- 測試輔助程式碼與 fixture 只從 `tests/` 取得；受測業務程式碼依正式專案結構引用。

目前限制：專案只有 `@babel/parser`（供註解檢查使用），沒有安裝 ESLint 或其他 Lint，現有工具**無法自動強制**此依賴邊界。依賴邊界由審查確認；不得為此自製掃描器或新增 Lint，除非使用者另行要求。

## 正式回歸與驗收

PR 由 `.github/workflows/pr-regression.yml` 在 Windows runner 自動執行 Node 與 Python 回歸。結果與日誌可從 PR 的 Checks 檢視。

正式回歸只從受治理且納入 Git 的 `tests/` 執行；Node／Python 完整入口以該 workflow 為準，本機操作見 `OB-CLI 操作手冊.md`。開發可先做精準檢查，但不得取代既定完整回歸或 CI。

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
- **Non-blocking Execution**：局部阻塞時記錄原因、所需動作、恢復條件及受影響項目，繼續不受影響且已授權的工作，最後集中回報。權限不足、範圍不明或需要架構性變更時，停止受影響部分；不得重試已遭安全審查拒絕的操作、換工具或透過其他 Agent 規避，也不得購買額外 Credits。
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

- 優先使用腳本及結構化資料比對，避免大量原始產物進入模型上下文。
- 不得修改驗收標準、弱化測試或加入僅為通過驗收的特例。
- 每輪保存獨立證據，不得覆蓋先前失敗紀錄。
- 預設最多三次修復嘗試，使用者可另行指定上限。
- Commit、Push 與建立或更新 PR 依上述預設工作方式自主執行；Merge 必須另有使用者明確授權。

## Normalized／MC 共用審查文件切換

- Normalized 與 MC 共用 `BIO-相關介面/` 下的 `BIO Recipe Review.md`、`BIO Base Material Review.md`、`BIO Review Queue.md` 及 Decision Registry；不得因切換來源而重建、清空或覆蓋對方草稿與狀態。
- 切換前要求 Obsidian 先儲存，核對目前來源類型、目標、fingerprint、磁碟內容與未保存審查，先用既有入口預演。CLI 不能保證讀到編輯器尚未落盤的內容。
- 有人工草稿、自由文字或不同來源時必須阻擋不安全覆寫；依該入口已支援且明確授權的備份／接續機制處理。Normalized START 的 `--backup-current` 不代表所有 MC 指令都支援；不支援安全切換就停止，不以 SCAN／NEXT、手動刪檔或改狀態繞過。
- 同來源及目標的重開須保留當前草稿；跨來源保留各自 Registry 決策與來源綁定，不沿用舊 READY。切換後重新核對審查文件、Queue 與實際來源，Normalized → MC 與 MC → Normalized 都受此契約約束。

## 禁止規避

- 不得以移動檔案到排除目錄、改名、改變測試入口或縮小測試清單來避開治理或回歸。
- 不得弱化 assertion、刪除失敗測試或把未完成的程序視為成功。
- 不得為通過檢查而放寬 dune 規則或排除範圍；調整治理範圍須由使用者明確要求。
- 正式驗收規則、資料契約或治理範圍的調整須有使用者明確授權，並補上相應正向與負向回歸；不得藉此強制放行失敗產物。

## 審核表單寫入契約

`BIO engine/normalized_review_form.js` 與 Obsidian 的第三方插件共用同一份審核筆記。下列是不可破壞的**行為**，達成手段不限，行為本身被破壞即視為回歸失敗：

- **不得整檔覆寫**：寫入必須是原子的讀改寫，只替換目標 item 區塊。取不到原子寫入能力時必須拒絕渲染表單且完全不碰筆記，不得退化成覆寫。
- **寫入前確認未被他人改動**：以使用者開啟時的來源 fingerprint 與整個 item 區塊比對磁碟內容，不符即擋下並要求重新開啟頁面。
- **同一時間只有一次寫入**：審核 CLI 執行期間不得再寫入筆記，也不得啟動第二個 CLI；流程結束後必須重新開放寫入，不得以永久停用換取互斥。
- **切換前重新確認**：前往下一筆之前，磁碟上的草稿與審核目標必須仍是剛剛儲存的那一份，不符即停止切換並保留他人的編輯。
- **路線未選定不得寫入**：來源審核路線（配方或人工確認的外部取得）未選定前不得寫出草稿。

`session.busy`、`app.vault.process`、按鈕停用狀態都只是目前的實作手段，可以替換；上述行為不可。對應的回歸測試在 `tests/minecraft-vanilla-pipeline/normalized-pipeline.test.cjs`。

測試覆蓋與契約分別記錄：該檔靜態可見缺少原子寫入時拒絕操作、CLI 期間防重入且完成後恢復、下一筆前保留外部修改等案例；不代表五項行為及雙向來源切換都已完整驗證。各契約仍須核對具體 assertion、實際執行結果與版本；真實 Obsidian／第三方插件並行、未落盤內容等未核實情境不得宣稱已覆蓋。

## 正式文件與接續入口

- CLI／BIO 管線：`OB-CLI 操作手冊.md`、`Vanilla Parser README.md`；BIO 內容與 Preferred 原則：`百科筆記原則.md`。
- SF5 翻譯：`SF5-翻譯計畫/SlimeFun 5 翻譯計畫.md`，工具 `D:\SF5-Translation`。
- Parser 任務：`OB-SF Slimefun4 Java Parser MASTER NOTE.md` 與固定 `BIO engine/開發接續Checkpoint.md`。Checkpoint 目前位於 `feat/sf5-runtime-semantics`，待 PR #17 合入 main、再經正常分支同步進 validation；未同步前不提前建立、Cherry-pick 或合併其他分支來補檔。
- 只在 Parser 任務讀取 Parser 主檔與 Checkpoint；其他子系統沿用各自正式文件及接續位置，不要求所有任務載入 Parser 文件，也不建立平行主檔。
- 重大修改追加 `百科全書開發日誌/<YYYY-MM-DD>.md`，區分實作、測試、實機驗證與待辦；主檔保存長期知識、Checkpoint 保存接續狀態、日誌保存歷史，不重複堆放相同內容。完整指令與技術細節留在既有 SOP，本檔只保留規範、權限、禁止事項及入口。

## 註解治理

- 檢查器：`BIO engine/scripts/dune-comments.py`，掛在 Claude Code 與 Codex 的 `Stop`／`SubagentStop`，以及 Git `pre-commit`；實際生效以已安裝、信任及驗證狀態為準。全域與專案 Hook 避免重複執行；安裝、更新及信任審查依正常授權，不自行修改信任紀錄。
- 不支援的語言（目前為 Java、PowerShell）會列為 `SKIPPED`，不得宣稱已完成檢查。
