---
updated: 2026-12-01 17:40:00
created: 2026-11-21 16:31:36
---

# OB-CLI 操作手冊

OB-CLI 是 OB-SF 的命令列入口,負責把 Slimefun／Minecraft 的原始資料解析成 BIO、送進人工審核,最後發布成正式 BIO。

這份手冊以「你想做什麼」為單位編排。每個指令都寫明:**做什麼、怎麼執行、有哪些參數、輸出到哪裡、什麼情況會失敗**。

## 怎麼使用這份手冊

- 第一次使用,先讀〈開始之前〉和〈指令總表〉。
- 想完成一件具體的事,直接跳到〈常見工作流程〉。
- 想查某個指令的細節,看〈指令詳解〉。
- 不確定某個指令會不會動到正式 BIO,看〈`--write` 的意義〉。

手冊裡 `<...>` 的部分要換成真實路徑或 ID。所有指令都沒有互動式提問,可以安心複製執行。

---

# 一、開始之前

## 執行環境

| 項目 | 需求 | 用在哪裡 |
| --- | --- | --- |
| Node.js | 任何現行 LTS | 所有指令 |
| JDK | 17 以上 | 只有 `parse` 需要(解析 Java 原始碼) |
| Git | 任何版本 | `prepare-source`、`parse` |
| `tar` | Windows 10 以後內建 | 只有 SF5 的 `parse` 需要 |

確認環境:

```powershell
node --version
```

```powershell
java -version
```

## 在哪裡執行

先切到 Vault 根目錄,之後所有指令都用相對路徑:

```powershell
Set-Location -LiteralPath '<Vault 根目錄>'
```

指令本體一律是:

```text
node 'BIO engine/scripts/ob-cli.cjs' <指令> [參數]
```

路徑含空白,`BIO engine/scripts/ob-cli.cjs` 的單引號不能省。

## 為什麼要手動執行

Obsidian 裡的 `模板放置處/OB-CLI.md` 模板**不會自己執行指令**,它只是幫你組好一條附帶日誌的 PowerShell 指令並複製到剪貼簿。你貼到終端機自己跑,才能看到完整的 stdout／stderr。

這是刻意的設計:解析與發布都會改動 BIO,需要你看到完整輸出再決定下一步。

## 怎麼看結果

- **ExitCode 0**:成功。
- **ExitCode 2**:完成了,但有東西要你看(例如盤點有衝突、解析有 ERROR 診斷、稽核未通過)。
- **ExitCode 3**:流程被擋下,等你處理(例如 Review 還有未填欄位、偵測到依賴循環)。
- **ExitCode 1**:失敗。錯誤訊息開頭是 `ERROR:`。

在 PowerShell 查看:

```powershell
"ExitCode=$LASTEXITCODE"
```

---

# 二、指令總表

## 日常檢查

| 想做什麼 | 指令 |
| --- | --- |
| 跑完整回歸測試 | `test` |
| 盤點正式 BIO 的身分與衝突 | `inventory` |
| 盤點並留下報告檔 | `inventory --write` |
| 檢查 Tag／Group 設定讀得到 | `collections` |
| 稽核 Preferred 標記 | `audit-preferred` |

## 解析原始碼

| 想做什麼 | 指令 |
| --- | --- |
| 下載鎖定版本的 Slimefun4 原始碼 | `prepare-source` |
| 把 Slimefun 原始碼解析成 Normalized JSON | `parse --source-root=<Git 資料夾>` |

## 人工審核

| 想做什麼 | 指令 |
| --- | --- |
| 列出待審目標並啟用第一個 | `review scan` |
| 指定審某一個目標 | `review start --target=<ID>` |
| 存檔目前審核結果 | `review recalculate` |
| 換下一個目標 | `review next` |
| 撤銷某個決策 | `review revoke <ID>` |
| 重開已完成的決策 | `review reopen <ID>` |

## 產生與發布

| 想做什麼 | 指令 |
| --- | --- |
| 產生 Preview(候選 BIO) | `preview --normalized=<json>` |
| 檢查一批 Preview 能不能發布 | `scan-publication` |
| 發布成正式 BIO | `publish` |
| 封存已發布的批次 | `archive-publication` |
| 重新整理既有批次 | `refresh-batch` |
| 更新已存在的正式 BIO | `apply-update` |

---

# 三、指令詳解

## 1. `test` — 完整回歸測試

跑 `tests/minecraft-vanilla-pipeline/` 底下所有 `*.test.cjs`,單執行緒循序執行。

```powershell
node 'BIO engine/scripts/ob-cli.cjs' test
```

- **需要**:無額外參數。但其中的 JDK AST 測試需要 `java`,沒裝會失敗。
- **輸出**:測試結果直接印在畫面上,不產生檔案。
- **失敗時**:找不到 `tests/minecraft-vanilla-pipeline` 會報「缺少測試目錄」。

> 這個指令只跑 Node 測試。專案的正式回歸還包含 DUNE 治理的 Python 測試,見〈六、專案治理指令〉。

## 2. `inventory` — BIO 盤點

掃描正式 BIO 的身分資訊(ID、名稱、資料夾),找出重複與衝突。**不會**動到任何 BIO,也不會把 Preview 發布成正式 BIO。

```powershell
node 'BIO engine/scripts/ob-cli.cjs' inventory
```

畫面上印出統計摘要。想留下完整報告:

```powershell
node 'BIO engine/scripts/ob-cli.cjs' inventory --write
```

- **讀取**:`Recipe Mapping Draft.md` 和所有正式 BIO。
- **輸出**:`BIO-相關介面/BIO-輸出報告/BIO Inventory-<時間戳>.json`
- **ExitCode 2**:有衝突或診斷,摘要裡會列出來。
- **失敗時**:報告檔已存在會拒絕覆寫(檔名含時間戳,正常不會撞)。

## 3. `collections` — 檢查 Collection 設定

確認 Tag 與 Group 的對應表讀得到、能解析,印出各自的筆數。

```powershell
node 'BIO engine/scripts/ob-cli.cjs' collections
```

- **讀取**:`BIO-相關介面/BIO Collection Mapping Draft.md`
- **輸出**:只印數字,不寫檔。
- **用途**:改完對應表後確認格式沒寫壞。

## 4. `audit-preferred` — Preferred 稽核

全量檢查 Preferred 標記是否完整、一致。

```powershell
node 'BIO engine/scripts/ob-cli.cjs' audit-preferred --scope=formal
```

| `--scope` | 檢查範圍 |
| --- | --- |
| `formal`(預設) | 只檢查正式 BIO |
| `preview` | 只檢查 Preview 候選 |
| `all` | 兩者都檢查 |

- **輸出**:`開發資料/review/BIO Preferred Audit-<scope>-<時間戳>.md`,摘要印在畫面上。
- **ExitCode 2**:稽核未通過,細節看報告。
- **失敗時**:`--scope` 填其他值會被拒絕。

## 5. `prepare-source` — 下載鎖定版本的 Slimefun4

從 GitHub 取 `Slimefun/Slimefun4` 的 `experimental` 分支,checkout 到鎖定 commit。

```powershell
node 'BIO engine/scripts/ob-cli.cjs' prepare-source
```

- **預設位置**:`參考資料/Slimefun4-source`
- **換位置**:`--destination=<Vault 相對路徑>`
- **鎖定 commit**:`5374034c8713248909e60e6855c6f745fd7ca676`
- **失敗時**:目的地**已存在就直接拒絕**,不會覆寫。要重下載請先自行改名或刪除。中途失敗會保留已下載的內容,不自動重試。

> 這個指令只準備 SF4。**SF5 不需要它**:直接把你現有的 Slimefun5 Git 資料夾路徑交給 `parse` 就好。

## 6. `parse` — 解析 Slimefun 原始碼

把 Java 原始碼解析成 AST,再轉成 Normalized JSON。這是整條管線的起點。

```powershell
node 'BIO engine/scripts/ob-cli.cjs' parse --source-root=<Slimefun Git 資料夾>
```

### 支援的來源

| 來源          | Repository            | 鎖定版本                 | 原始碼位置                |
| ----------- | --------------------- | -------------------- | -------------------- |
| `slimefun4` | `Slimefun/Slimefun4`  | `5374034c...`        | `src/main/java`      |
| `slimefun5` | `Slimefun5/Slimefun5` | v5.3.3 `3d284a62...` | `core/src/main/java` |

不指定 `--source` 時會自動判斷。也可以明確指定 `--source=slimefun4` 或 `--source=slimefun5`(`slimefun` 等同 `slimefun4`)。

### 兩種來源的檢查方式不同

- **SF4**:要求 `--source-root` 的 HEAD **就是**鎖定 commit,而且工作樹**完全乾淨**(沒有修改、沒有未追蹤檔案)。所以要用 `prepare-source` 準備的乾淨來源。
- **SF5**:只要求那個 commit 存在於 Git 歷史中。解析時用 `git archive` 從 commit 取出快照到暫存目錄,**不看你的工作樹**。所以**有翻譯修改的工作區可以直接用**。

### 參數

| 參數                              | 說明                             |
| ------------------------------- | ------------------------------ |
| `--source-root=<路徑>`            | **必填**。Slimefun 的 Git **根目錄**  |
| `--source=slimefun4\|slimefun5` | 指定來源,預設自動判斷                    |
| `--output=<路徑>`                 | 換輸出資料夾,必須是專案內**全新**的資料夾        |
| `--java=<路徑>`                   | 指定 java 執行檔,預設用 PATH 上的 `java` |
| `--from-run=<批次資料夾>`            | 重用既有批次的 Java AST,跳過 Java 解析    |
| `--locale-file=<路徑>`            | SF5 專用。指定 `items.yml` 中文名稱來源   |
| `--minecraft-language=<路徑>`     | SF5 專用。原版物品的語系檔,順便讀同層的 `tags/` |
| `--minecraft-version=<版本>`      | 寫進輸出的版本標記                      |

### 輸出

預設產生一個新資料夾:

```text
開發資料/review/parser-runs/slimefun5-<時間戳>/
├── Java AST.json
├── Normalized Recipes.json          ← 下一步 review / preview 要用這個
└── Slimefun Recipe Manifest.md      ← 解析診斷,請務必看過
```

SF4 的資料夾前綴是 `slimefun-`,SF5 是 `slimefun5-`。

- **ExitCode 2**:沒解析到配方,或診斷裡有 ERROR。Manifest 會列出細節。
- **失敗時**:輸出資料夾已存在會拒絕覆寫;AST 與 Normalized 的雜湊不符會報「Parser artifact 校驗失敗」。
- **`--from-run` 限制**:只能指向 `開發資料/review/parser-runs` **正下方**的實際資料夾,而且不能同時給 `--source-root`、`--source` 或 `--java`。舊批次的來源版本與現在的 Parser 不符也會被擋下。

## 7. `review` — 人工審核

審核分成兩套來源,**參數不同,流程一樣**:

| 來源 | 怎麼指定 | 用在什麼時候 |
| --- | --- | --- |
| **Normalized** | `--normalized=<Normalized Recipes.json>` | 審 Slimefun parser 的產出 |
| **Minecraft** | `--source=minecraft` | 審原版物品 |

### 審核用到的檔案

| 檔案 | 作用 |
| --- | --- |
| `BIO-相關介面/BIO Review Queue.md` | 待審清單與狀態 |
| `BIO-相關介面/BIO Recipe Review.md` | **你要填的表單** |
| `BIO-相關介面/BIO Base Material Review.md` | 基礎材料與依賴分析 |
| `BIO-相關介面/BIO Review Decisions.json` | 已確認的決策(程式讀寫) |
| `開發資料/review/bio-normalized-review.json` | 目前審到哪裡(Normalized 專用) |

> **兩套來源共用前三個檔案。** 切換來源前請先存好目前的審核內容,否則會被要求加 `--backup-current`。

### `review scan` — 列出待審並啟用第一個

```powershell
node 'BIO engine/scripts/ob-cli.cjs' review scan --normalized=<json>
```

印出 `{targets, ready, provider}`。如果目前已有未完成的審核,會保留不動。

指定過 `--normalized` 之後會記在狀態檔裡,後續指令可以省略。

### `review start` — 指定審某一個目標

```powershell
node 'BIO engine/scripts/ob-cli.cjs' review start --normalized=<json> --target=<ID>
```

| 參數 | 說明 |
| --- | --- |
| `--target=<ID>` | **必填**。要審的目標 ID |
| `--dry-run` | 只說會發生什麼,不動檔案 |
| `--backup-current` | 先備份目前的審核再切換 |

- **目前的審核有未保存內容時會被擋下**,訊息會要你先存檔,再加 `--backup-current`。
- 備份位置:`開發資料/review/normalized-start-backups/draft-<隨機後綴>/`
- **已經在審同一個目標**時不會重置,會保留你填的內容。
- `--dry-run` 遇到該擋的情況回 ExitCode 3,訊息開頭是 `DRY-RUN BLOCKED:`。

### `review recalculate` — 存檔目前的審核

填完 `BIO Recipe Review.md` 後執行,把表單解析成決策並存進 Decisions。

```powershell
node 'BIO engine/scripts/ob-cli.cjs' review recalculate --normalized=<json>
```

- **成功**:印出 `READY: <ID>`。
- **ExitCode 3 + 一串 JSON**:表單還有欄位沒填完,JSON 列出缺什麼。
- **ExitCode 3 + 「Preferred 依賴循環」**:偵測到循環,看 `BIO Base Material Review.md` 的分析。
- **依賴有缺口**時會印出「有 N 項依賴待確認」,但不擋下。
- **來源配方數變少**時會擋下,提示你原本的決策用的是哪個來源檔。

### `review next` — 換下一個目標

```powershell
node 'BIO engine/scripts/ob-cli.cjs' review next --normalized=<json>
```

- 目前目標還沒 READY 會被擋下,要先 `recalculate`。
- 全部審完會印出完成訊息,並提醒 Manifest 裡還有幾項 Parser 診斷。

### `review revoke` — 撤銷決策

```powershell
node 'BIO engine/scripts/ob-cli.cjs' review revoke <ID> --normalized=<json>
```

把該筆決策從 Decisions 刪掉,目標回到待審。

### `review reopen` — 重開已完成的決策

```powershell
node 'BIO engine/scripts/ob-cli.cjs' review reopen <ID>
```

會自動找出這筆決策當初用的 Normalized JSON。找不到時用 `--normalized=` 指定原檔。

| 參數 | 說明 |
| --- | --- |
| `--normalized=<json>` | 指定原始來源檔 |
| `--decision-fingerprint=<值>` | 確認決策來源沒變過,不符就擋下 |
| `--backup-current` | 從另一套來源切換過來時需要 |

### Minecraft 來源

把 `--normalized=` 換成 `--source=minecraft`:

```powershell
node 'BIO engine/scripts/ob-cli.cjs' review scan --source=minecraft
```

支援 `scan`、`next`、`recalculate`、`start <ID>`、`revoke <ID>`、`reopen <ID>`。`scan` 可加 `--all`。

Tag 要用引號包起來:

```powershell
node 'BIO engine/scripts/ob-cli.cjs' review revoke '#minecraft:tag_id' --source=minecraft
```

## 8. `preview` — 產生候選 BIO

把**已經 READY** 的決策產生成 Preview 檔案。Preview 是候選 BIO,**不是正式 BIO**。

預演,只列出會產生哪些檔案:

```powershell
node 'BIO engine/scripts/ob-cli.cjs' preview --normalized=<json>
```

正式寫入 Preview:

```powershell
node 'BIO engine/scripts/ob-cli.cjs' preview --normalized=<json> --write
```

| 參數 | 說明 |
| --- | --- |
| `--normalized=<json>` | 來源 Normalized JSON |
| `--write` | 真的寫檔。不加只是預演 |
| `--target=<ID1,ID2>` | 只處理指定目標,逗號分隔 |
| `--from-formal` | 從正式 BIO 產生 Update Preview(更新既有 BIO 用) |

- **輸出**:`@自動化BIO Preview/` 底下,結果 JSON 印在畫面上。
- **只處理 READY 的目標**。還在 PENDING 的不會產生。
- 不給 `--normalized` 時會轉給原版 Minecraft 的產生器。

## 9. 發布流程:`scan-publication` → `publish` → `archive-publication`

這三個指令都靠 `--manifest=` 指定批次:

```text
@自動化BIO Preview/batch/<時間戳>/BIO Publication.json
```

### 檢查能不能發布

```powershell
node 'BIO engine/scripts/ob-cli.cjs' scan-publication --manifest=<BIO Publication.json>
```

列出每個 Preview 的狀態。**READY 代表檢查都過了、可以發布**,不代表已經發布。

### 發布

```powershell
node 'BIO engine/scripts/ob-cli.cjs' publish --manifest=<BIO Publication.json>
```

這樣是**預演**。真的寫入正式 BIO:

```powershell
node 'BIO engine/scripts/ob-cli.cjs' publish --manifest=<BIO Publication.json> --write
```

### 封存

發布完把批次封存起來:

```powershell
node 'BIO engine/scripts/ob-cli.cjs' archive-publication --manifest=<BIO Publication.json> --write
```

同樣不加 `--write` 就是預演。

### `refresh-batch` — 重新整理既有批次

```powershell
node 'BIO engine/scripts/ob-cli.cjs' refresh-batch --manifest=<BIO Publication.json> --write
```

| 參數 | 說明 |
| --- | --- |
| `--manifest=<路徑>` | 指定批次 |
| `--collections` | 同時更新 Collection 對應 |
| `--rename-smithing-templates` | 處理鍛造模板改名 |
| `--write` | 真的寫入 |

也可以在參數後面直接列 Preview 檔名,只處理那幾個。**未知參數會直接被拒絕**,不會默默忽略。

### `apply-update` — 更新已存在的正式 BIO

```powershell
node 'BIO engine/scripts/ob-cli.cjs' apply-update --manifest=<BIO Publication.json> --write
```

> **這是 `publish` 的別名**,內部完全走同一條路。名稱不同只是為了對應 Obsidian 的「BIO 套用更新」模板。參數與行為跟 `publish` 一致。

---

# 四、`--write` 的意義

OB-CLI 的預設是**安全的**:大部分會改動檔案的指令,不加 `--write` 就只是預演。

| 指令 | 不加 `--write` | 加了 `--write` |
| --- | --- | --- |
| `preview` | 列出會產生哪些 Preview | 真的寫入 Preview |
| `publish` / `apply-update` | 列出會發布什麼 | **寫入正式 BIO** |
| `archive-publication` | 列出會封存什麼 | 真的封存 |
| `refresh-batch` | 列出會更新什麼 | 真的更新 |
| `inventory` | 只印摘要 | 多寫一份報告檔 |

**例外** —— 這些指令沒有 `--write`,但會直接寫檔:

| 指令 | 會寫什麼 |
| --- | --- |
| `parse` | 新的 parser-runs 批次資料夾 |
| `review`(除了 `--dry-run`) | Review 表單、Queue、Decisions |
| `audit-preferred` | 稽核報告 |
| `prepare-source` | 下載原始碼 |

`review` 想先看會發生什麼,用 `--dry-run`(目前只有 `review start` 支援)。

---

# 五、常見工作流程

## A. Slimefun 新物品批量產生

```powershell
node 'BIO engine/scripts/ob-cli.cjs' parse --source-root=<Slimefun5 Git 資料夾>
```

記下輸出的 `normalized` 路徑,先看過 Manifest 的診斷。

```powershell
node 'BIO engine/scripts/ob-cli.cjs' review scan --normalized=<上一步的 normalized 路徑>
```

接著重複這個循環,直到 Queue 全部 READY:

1. 在 Obsidian 填 `BIO-相關介面/BIO Recipe Review.md`
2. `review recalculate`
3. `review next`

全部 READY 之後:

```powershell
node 'BIO engine/scripts/ob-cli.cjs' preview --normalized=<json>
```

確認預演結果沒問題再寫入:

```powershell
node 'BIO engine/scripts/ob-cli.cjs' preview --normalized=<json> --write
```

```powershell
node 'BIO engine/scripts/ob-cli.cjs' scan-publication --manifest=<BIO Publication.json>
```

全部 READY 才發布:

```powershell
node 'BIO engine/scripts/ob-cli.cjs' publish --manifest=<BIO Publication.json> --write
```

```powershell
node 'BIO engine/scripts/ob-cli.cjs' archive-publication --manifest=<BIO Publication.json> --write
```

## B. 既有 BIO 新增取得方式

原版物品走 Minecraft 來源:

```powershell
node 'BIO engine/scripts/ob-cli.cjs' review start minecraft:<物品ID> --source=minecraft
```

在 `BIO Base Material Review.md` 把它設為 BASE,在 Update Preview 填寫取得方式並搬動 Preferred。

```powershell
node 'BIO engine/scripts/ob-cli.cjs' review recalculate --source=minecraft
```

```powershell
node 'BIO engine/scripts/ob-cli.cjs' preview --normalized=<json> --from-formal --write
```

之後照 A 的發布流程。修改 Preferred 必須經過 PUB-REVIEW 確認。

## C. 定期檢查整個 BIO 資料庫

```powershell
node 'BIO engine/scripts/ob-cli.cjs' inventory --write
```

```powershell
node 'BIO engine/scripts/ob-cli.cjs' audit-preferred --scope=all
```

```powershell
node 'BIO engine/scripts/ob-cli.cjs' test
```

---

# 六、專案治理指令

這些不屬於 OB-CLI,是 DUNE 註解治理用的 npm script。

| 指令 | 作用 |
| --- | --- |
| `npm run dune:check` | 檢查變更中的檔案有沒有違規註解 |
| `npm run dune:inventory` | 全專案存量盤點 |
| `npm run dune:test-hooks` | 治理的 Python 單元測試 |
| `npm run dune:install-hooks` | 安裝 Claude／Codex／Git hook |

**專案的正式回歸要兩條都跑完、ExitCode 都是 0**:

```powershell
node --test (Get-ChildItem -LiteralPath 'tests' -Recurse -File -Filter '*.test.cjs' | Sort-Object FullName).FullName
```

```powershell
python -X utf8 -m unittest discover -s "tests/dune-init" -p "test_*.py" -v
```

`ob-cli.cjs test` 只涵蓋上面第一條的一部分(`tests/minecraft-vanilla-pipeline/`),不等於正式回歸。

---

# 七、進階:只能直接呼叫子腳本的指令

以下指令 OB-CLI 沒有包裝,要直接呼叫子腳本。平常用不到。

## 解除 Preferred／等級的編輯限制

```powershell
node 'BIO engine/scripts/minecraft-bio-generator.cjs' allow-preferred --manifest=<BIO Publication.json>
```

把 `allow-preferred` 換成 `allow-level` 則是解除等級限制。兩者都必須給 `--manifest=`,而且不能同時指定目標。

## 單筆 / 全量原版 Preview

```powershell
node 'BIO engine/scripts/minecraft-bio-generator.cjs' preview minecraft:piston
```

可加 `--dry-run`、`--update-existing`、`--prepare-publish`,或用 `--all` 跑全量。

## 決策登錄檔遷移

```powershell
node 'BIO engine/scripts/minecraft-review.cjs' migrate-registry
```

```powershell
node 'BIO engine/scripts/minecraft-review.cjs' migrate-legacy
```

`migrate-registry` 遷移決策登錄檔的儲存格式。`migrate-legacy` 把舊版 `Minecraft Reviews/<目標>/` 目錄裡的審核快照匯入決策登錄檔;沒有那個目錄時會印出 `no legacy directory` 並結束。

---

# 八、輸出位置總表

| 產出 | 位置 |
| --- | --- |
| Parser 批次 | `開發資料/review/parser-runs/<來源>-<時間戳>/` |
| 原版 Parser 輸出 | `參考資料/OB-SF Normalized/` |
| 審核表單與佇列 | `BIO-相關介面/` |
| 審核狀態(Normalized) | `開發資料/review/bio-normalized-review.json` |
| 審核切換備份 | `開發資料/review/normalized-start-backups/` |
| 盤點與各類報告 | `BIO-相關介面/BIO-輸出報告/` |
| Preferred 稽核報告 | `開發資料/review/` |
| Preview 候選 BIO | `@自動化BIO Preview/` |
| Slimefun4 原始碼 | `參考資料/Slimefun4-source/` |

> `開發資料/` 不納入 Git(見 `AGENTS.md`),裡面的日誌與批次只存在本機。

---

# 九、常見錯誤訊息

| 訊息 | 原因與處理 |
| --- | --- |
| `請提供 --source-root=<Slimefun Git 資料夾>` | `parse` 少了必填參數 |
| `--source-root 必須是 Git 根目錄` | 指到子目錄了,要指 Git 根目錄 |
| `來源不是鎖定 commit` | SF4 來源版本不對,用 `prepare-source` 重新準備 |
| `來源 checkout 有修改／未追蹤檔案` | SF4 要求乾淨工作樹。SF5 沒有這個限制 |
| `此 Git 資料夾缺少 SF5 v5.3.3 固定來源` | 這個 Git 資料夾沒有該 commit,請先 fetch |
| `spawnSync java ENOENT` | 沒裝 JDK 或 PATH 沒設定,裝 JDK 17 以上並重開終端機 |
| `輸出已存在，拒絕覆寫` | 改用別的 `--output=`,或先處理既有資料夾 |
| `請使用 Vault 相對路徑` | 路徑不能用絕對路徑 |
| `路徑超出 Vault 或位於隱藏目錄` | 路徑跑出專案外,或指到 `.` 開頭的目錄 |
| `目前 Review 可能含未保存決策或屬於其他來源` | 先在 Obsidian 存檔,再加 `--backup-current` |
| `Review 已變更，請確認最新內容後重試` | 執行期間檔案被改動,重新確認後再跑 |
| `目前目標尚未 READY，請先修改 Review 後 recalculate` | `review next` 之前要先 `recalculate` |
| `找不到這筆決策使用的原始 Normalized JSON` | 用 `--normalized=` 明確指定原檔 |
| `決策已變更，請重新載入 Decisions` | Decisions 被其他流程改過,重新載入 |
| `Parser artifact 校驗失敗` | 輸出的雜湊不符,該批次不可信,請重跑 |
| `refresh-batch 未知參數` | 參數拼錯,對照上面的參數表 |
