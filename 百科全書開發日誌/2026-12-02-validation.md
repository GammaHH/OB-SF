# Validation 分支資料遷移

基線為遠端 main 與 origin/validation 的 `462c3a1`。來源為 multiblock tip `11a3e12`，其核心 Parser 已經由 `e5395d3` 與 `e59ef4b` 的完整 tree 等價證明整合。以下逐項盤點以 `git diff --name-status e59ef4b 11a3e12` 界定範圍，再對照 `origin/main` 做取捨。

| 路徑 | 分類與處置 |
| --- | --- |
| `!抄版.md` | 人工便條。保留現行裝訂機便條。由 `11a3e12` 整理出仍有價值的研究待辦，列於下方。舊 Git 快捷操作留在來源分支。 |
| `.github/workflows/pr-regression.yml` | 歷史 CI，與現行主線內容相同。 |
| `AGENTS.md` | 歷史治理變更，與現行主線相同。 |
| `BIO-相關介面/BIO Base Material Review.md` | 舊鐵錠展開結果，屬產生的 Review 狀態，保留現行紅砂岩目標。 |
| `BIO-相關介面/BIO Recipe Review.md` | 舊鐵錠審核工作區，保留現行紅砂岩工作區。已完成的紅砂岩選擇由 DEC 保存。 |
| `BIO-相關介面/BIO Review Decisions.json` | 新增一筆人工 reviewed 紅砂岩；礫石只更新已驗證的 Preferred 雜湊。 |
| `BIO-相關介面/BIO Review Decisions.md` | 對應計數 54 → 55，其餘維持。 |
| `OB-CLI 操作手冊.md` | 人工重排稿，未遷入。來源稿省略主線現有的 26.1.2 語系來源驗證及 From-run／Tags 校驗細節。 |
| `OB-SF Slimefun4 Java Parser MASTER NOTE.md` | 人工歷史盤點。第 10 節保留在 `11a3e12`。此頁留存當時基線與用途，主線 MASTER NOTE 仍使用現行版本。 |
| `參考資料/SF5-繁中/items.yml` | 人工翻譯資料。只新增主線缺少的該檔，來源 `68ea5b0`。現有 locale loader 成功讀取 553 個名稱。 |
| `模板放置處/OB-SF Vanilla Parser V1.3.md` | 歷史程式路徑差異。舊版本指向參考資料的 Normalized 資料夾。保留主線的開發資料輸出路徑。 |
| `模板放置處/模板-GEO.md` | 歷史程式差異。舊版只查一個路徑，保留主線對 `biome-maps` 的 fallback。 |
| `百科全書開發日誌/2026-12-01.md` | 人工日誌，與現在主線相同。 |
| `百科全書開發日誌/2026-12-02.md` | 人工歷史盤點。舊版的 396 物品、1,054 配方、241 unresolved 與 18 pending 保留在此作歷史定位。保留主線的新版子類別、Resource Tags 及 Mojang 版本校驗紀錄。 |

從人工便條保留的研究待辦為遞迴追蹤函式定義、辨識 overload 與 superclass、補足 constructor 及型別、驗證引用行號，以及標示證據缺口。MASTER NOTE 第 10 節的數據是舊批次，當時「Minecraft 資料版本未確認」已由主線官方檔案校驗補足。電爐估算仍只是歷史數字。

## DEC 校驗

- 使用原 DEC `sourcePath` 讀取既有 Parser 產物，重算應用層來源 fingerprint `sha256:31e8dd32b3285ba8f367f55dcba03efdaa05020c431de8b466ab4aa99ffb3adf`。紅砂岩 `recipe-d761b642389ffe030d7f1460` 可在該批次找到，是電動壓縮機 II 將 4 個紅沙轉成 1 個紅砂岩，來源為 SF5 `3d284a62` 的 `ElectricPress.java:69`。正式 BIO 在目前工作樹的 SHA-256 為 `2ca2a3246cb0023cdb5f946a3ced240debef7de0db8a8fe07520a4d1582e50c2`，與人工 DEC 相符。Git LF blob 與目前 CRLF 文字的雜湊不同，因此在不同換行設定的工作樹要重新核對。
- 礫石在 main 與 multiblock 的正式 Git blob 均為 `9c420baee13ef107e5b800303d5a323eb4fa0b9b`。現行檔案及該 blob 的 SHA-256 均為 `0117c11259fe1d78e273686acca60e8f575828e99c3d900e5a16b711e4d54f7d`。main DEC 的 `d5926112…` 被現行 Preferred 校驗拒絕。其餘 DEC 欄位一致，僅校正此雜湊。舊雜湊的形成原因未確認。
- 逐鍵比較遷移前後的 registry；只有上述兩鍵變更。紅砂岩的 Preview dry-run 到達既有配方分類關卡後停止，exit 1「配方分類待確認」。人工 DEC 已保存，尚未產生可發布的 Preview。沒有寫入正式 BIO。
- 繁中 locale 的來源及驗證 SHA-256 為 `0617dfc816b3d43997848347d2571bd5b622c6414c9817b81ae8d9975cbb2ac8`。

## 例行同步與清理確認

`D:/OB-SF` 的 validation 追蹤 `origin/validation`。推送明確使用 `git push origin HEAD:refs/heads/validation`。例行同步前確認乾淨並執行 `git fetch origin`。在 validation 上用 `git merge origin/main` 把主線更新合入 validation，同一筆人工資料發生衝突時逐鍵核對，完成驗證後推送 validation。

| 項目 | 清理確認 |
| --- | --- |
| 本機 `ci/pr-regression` | main 祖先，無 worktree，首選刪除候選。 |
| 本機／遠端 `feat/sf5-subclass-simple-item` | main 祖先，無 worktree，候選。 |
| 本機 `fix/review-route-required` | Squash 後內容已整合，建議使用明確保留點後清理，Git 一般刪除可能拒絕。 |
| `codex/minecraft-26-1-2-locale` 與 `minecraft-26-1-2-locale/OB-SF-Subclass` worktree | 已整合。確認工作樹和忽略產物無需保留後，再決定工作樹、分支與可選的遠端 ref 是否一起清理。 |
| `feat/sf5-probabilistic-recipes` 與 `sf5-parser-three-gaps/OB-SF` worktree | PR #7 完整 tree 相同。先確認 working tree 和忽略驗證產物，Squash ancestry 仍可能使普通刪除拒絕。 |
| `feat/multiblock-recipe-lists` | 保留來源 ref，供歷史人工文件與所有未選入差異的復查。 |
| 舊備份 refs、現有 stash、`D:/OB-SF-Subclass` | 保留。正式電爐開發工作樹獨立。 |

本輪清單只列待確認項，尚未刪除分支或移除工作樹。
