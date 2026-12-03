# User-level Dune Hook

全域 Core 位於 `$CODEX_HOME/dune/core.py`，預設為 `~/.codex/dune/core.py`。Stop 與 SubagentStop 註冊寫入同層 `hooks.json`，保留其他事件與處理器。

專案只需 `.dune-hook.json` 宣告相對 checker 路徑、timeout 與 guidance。Core 從事件 cwd 的 Git 根目錄讀取宣告，使用專案自己的 checker 和驗收說明。未配置專案直接放行；未取得 Codex project trust 的專案不執行 checker。

Core 重用既有 checker 的 `--agent codex` JSON 介面，不內建語言範圍、OB-SF 路徑或測試命令。更新 Core 會改變註冊命令中的 SHA-256，須重新走 Hook 信任審查。內容遭改動而未重新安裝時，Core 回報驗收未完成並停止自動續跑。

## 安裝、更新與移除

以下命令於專案根目錄的 PowerShell 執行。此工具是原生 Python 程式，無 BAT/CMD 包裝。

```powershell
python -X utf8 'BIO engine/scripts/dune_global.py' install
```

相同命令可重複更新，兩個事件各保留一份全域 Dune 註冊。每次變更在 `~/.codex/dune/backups/<UTC timestamp>/` 保存原始 hooks.json、Core 與還原清單。工具不修改 config.toml 的 trust 狀態。

首次安裝後在 Codex CLI `/hooks` 審查兩個全域定義，確認來源、命令與 Core 雜湊。全域定義通過審查前，舊專案註冊繼續保留。兩者存在時，全域派送會讓已識別的舊專案 Dune Hook 單獨執行。

審查完成後，可一次遷移已宣告 adapter 的多個專案。這會備份並只移除已識別的舊 Codex Dune handler，保留 Claude、Git pre-commit 與其他 Hook。

```powershell
python -X utf8 'BIO engine/scripts/dune_global.py' install --project 'D:\OB-SF-Codex'
```

其他 Repository 或 Worktree 只需自己的宣告與正常 project trust，無需再複製 Core。若之後舊安裝器重新寫入舊專案 Hook，全域 Core 會讓舊 Hook 單獨執行；再用上述遷移命令清除重複註冊。

```powershell
python -X utf8 'BIO engine/scripts/dune_global.py' remove
python -X utf8 'BIO engine/scripts/dune_global.py' restore --backup '<安裝輸出中的 backup 路徑>'
```

remove 只取消全域 Dune 註冊及移除 Core，其他 Hook 保留。restore 還原該次備份的原始檔案狀態，也能還原遷移前的專案註冊。還原會覆蓋備份所列檔案，執行前應檢查其後是否另有手動變更。首次安裝的原始狀態可由最早備份復原。

## 阻塞、循環與中斷

checker 回報 `decision: block` 時，首次 Stop／SubagentStop 正常要求修正。若 `stop_hook_active=true` 且再次失敗，回報 `continue:false` 與失敗原因，停止無限自動續跑；驗收保持未完成。工具逾時、輸出無效及 Core 雜湊不符也回報未完成。保留 Codex 人工中斷能力，未註冊會重啟工作或攔截中斷的 Hook。

## 驗證邊界

`tests/dune-init/test_dune_global.py` 由既有 Python CI 指令自動發現。測試建立隔離 Repository、Git Worktree 及全新 Core 子程序，驗證定位、信任邊界、成功／阻塞、重入、拒絕條件、更新去重、移除及回滾。這些子程序驗證不代表 Codex 已信任或自動觸發事件。

真實生命週期驗收須在 `/hooks` 審查後，於新的 Codex Session 核對來源，確認正常 Stop 放行及故意違規的 Stop 阻塞。SubagentStop 自動觸發仍須使用者允許子 Agent 的工作階段，本輪保持禁止委派。不得以寫入 trusted_hash 或 bypass-hook-trust 代替審查。
