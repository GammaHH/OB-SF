## 治理基線與維護

### 檢查入口

共用治理檢查器為 `BIO engine/scripts/dune-comments.py`。

- 預設：檢查 Git 新增行及未追蹤原始碼。
- `--inventory`：盤點存量違規。
- `--staged`：檢查暫存內容。

JS／TS 缺少解析器時應阻擋並要求恢復解析器。授權聲明、必要編譯指令及具有執行語意的內容應保留。

### 治理範圍

正式業務程式碼與根目錄 `tests/` 納入治理。

`開發資料/`、`參考資料/`、第三方依賴、第三方 Obsidian 插件及生成產物排除治理。具體範圍以共用檢查器及 AGENTS.md 為準。

### Hook 維護

安裝入口：`BIO engine/scripts/dune-hooks.py --install`。

- Codex：`.codex/hooks.json`
- Claude Code：`.claude/settings.json`
- Git：既有 hooks 目錄中的 `pre-commit`

Agent 的 Stop、SubagentStop 與 Git pre-commit 共用同一檢查器。

Windows 環境下，Claude Code 使用 exec form 直接呼叫 Python，避免依賴 Git Bash；Codex 使用既有 PowerShell 相容設定。

### 已知限制與強制治理方案

目前 Java 與 PowerShell 尚未整合詞法檢查能力，Import Boundary 尚無自動強制能力。

後續經使用者授權後，依下列原則補足：

- PowerShell 優先使用原生 Parser 與 AST，不自行實作詞法器。
- Java 優先評估受支援的成熟解析器，不依賴非公開編譯器介面。
- Import Boundary 優先使用成熟 Lint 的既有規則，不自行建立依賴掃描器。
- 未支援語言採用 Fail-closed 原則：既有未修改檔案可列為 SKIPPED，但新增或修改受治理原始碼時，應阻擋交付，直到具備檢查能力。
- 不得透過變更副檔名、搬移目錄或新增排除規則規避治理。
- 具有測試語意的 fixture、必要編譯指令及外部原始資料應保留。

未完成實裝與驗證的規則不得宣稱已具備自動強制能力。

### 歷史驗收

治理初始化、批次清理、完整性驗證、目錄遷移及 Hook 驗收結果，參見 2026-11-29 與 2026-11-30 開發日誌。