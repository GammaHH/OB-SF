# 第一階段驗收完成 Checkpoint — 2026-12-04

## 工作位置與版本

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
