---
updated: 2026-11-29 01:03:41
created: 2026-11-21 16:31:36
---
> **注意：** OB-CLI 模板會產生附有獨立日誌的 PowerShell 指令。以下是方便手動操作的精簡版本，並未實際執行。標示 `<...>` 的部分需要替換為真實路徑或 ID。

# 一、OB-SF CLI 完整指令速查表

首先，在 PowerShell 切換至專案根目錄：

```powershell
Set-Location -LiteralPath '<Vault 根目錄>'
```

之後所有指令都可以使用相對路徑。

## 1. 基本操作與測試

| 功能 | 指令 | 說明 |
|---|---|---|
| 完整回歸測試 | `node 'BIO engine/scripts/ob-cli.cjs' test` | 執行 OB-SF 全套測試 |
| 準備 Slimefun 原始碼 | `node 'BIO engine/scripts/ob-cli.cjs' prepare-source` | 準備鎖定 Commit 的原始碼 |
| 讀取 Collection 設定 | `node 'BIO engine/scripts/ob-cli.cjs' collections` | 檢查 Tag／Group 設定 |
| BIO 盤點 | `node 'BIO engine/scripts/ob-cli.cjs' inventory` | 執行盤點 |
| BIO 盤點並寫報告 | `node 'BIO engine/scripts/ob-cli.cjs' inventory --write` | 將盤點結果寫入報告 |

### 完整回歸測試

```powershell
node 'BIO engine/scripts/ob-cli.cjs' test
```

這是你之前執行的完整測試入口。

### BIO 盤點

```powershell
node 'BIO engine/scripts/ob-cli.cjs' inventory --write
```

用途是掃描正式 BIO 的身分與相關盤點資訊，不會將 Preview 發布成正式 BIO。

---

# 二、Slimefun Java Parser

## 2. 準備原始碼

```powershell
node 'BIO engine/scripts/ob-cli.cjs' prepare-source
```

依照你的操作手冊，這個入口會準備：

```text
參考資料/Slimefun4-source
```

版本固定為：

```text
5374034c8713248909e60e6855c6f745fd7ca676
```

既有來源資料夾不會直接被覆寫。這個指令準備的是 SF4。SF5 可直接指定你已有的 Git 資料夾。

## 3. 執行 Slimefun Parser

**指令格式：**

```powershell
node 'BIO engine/scripts/ob-cli.cjs' parse --source-root="<Slimefun Git 根目錄>"
```

**SF5 範例**

```powershell
node 'BIO engine/scripts/ob-cli.cjs' parse --source-root="C:\Users\Owner\Desktop\遊戲相關\Slimefun5-zhTranslation"
```

CLI 從 Git 讀取固定的 SF5 v5.3.3 commit `3d284a62778991708f69274e4830c464e4aa8589` 的 `core/src/main/java`。需要 Git、JDK 17 以上和 `tar`。可直接使用有翻譯修改的工作區。

如果該工作區有 `core/src/main/resources/languages/zh-TW/items.yml`，CLI 會用同一個 SF5 ID 補物品、材料及設備名稱。也可用 `--locale-file="<items.yml 路徑>"` 指定語言檔。重用 AST 時加上此參數，以當次指定的語言檔補名稱。

以現代 Minecraft 為目標時，可另加 `--minecraft-language="參考資料/Minecraft/zh_tw.json"`，請使用與目標版本相符的原版語系檔。Parser 以原版物品及方塊的同名鍵核對 `MaterialCompat.stack(XMaterial.…)`，並將檔案雜湊記錄在 `materialSource`。無法核對的材料、版本分支及舊版替代材質仍需檢查。

OB-SF 的 SF5 目標為 Minecraft Java `26.1.2`。請同時傳入 `--minecraft-version=26.1.2`，讓 Parser 展開已核對的 Minecraft 版本分支。多產物配方會把完整投入與所有產物記錄在 Manifest 與 JSON 的 `multiOutputMachineEvidence`，供審核。這些配方仍需等 BIO 流程支援同批多產物才能發布。

`參考資料/Minecraft/zh_tw.json` 採用 Mojang 26.1.2 資產索引指定的 [官方繁中語系](https://resources.download.minecraft.net/61/6153a238e49132b7b25e55fd22019fc7f4f7e9ee)。SHA-1 為 `6153a238e49132b7b25e55fd22019fc7f4f7e9ee`，SHA-256 為 `248a6206af6889f0c14c399da170ee9f128a948c206c2d8513e5dc5dda953a35`。現有 758 份 Tags 和 1,515 份 Recipes 與官方 client JAR 的 JSON 內容逐檔一致，保留現有檔案格式。來源 URL 和校驗紀錄見 2026-12-02 開發日誌。

**SF4 範例**

```powershell
node 'BIO engine/scripts/ob-cli.cjs' parse --source-root="參考資料/Slimefun4-source"
```

SF4 使用乾淨的固定版本 checkout。舊指令 `--source=slimefun` 仍指定 SF4，`--source=slimefun5` 可明確指定 SF5。

執行後會建立 Parser Run，包含：

```text
開發資料/review/
└── parser-runs/
    └── slimefun-<timestamp>/ 或 slimefun5-<timestamp>/
        ├── Slimefun Recipe Manifest.md
        ├── Java AST.json
        └── Normalized Recipes.json
```

其中 AST 與 Normalized JSON 的實際檔名，以執行結果為準。

Normalized JSON 收錄能解析的路線。SF5 的設備加工及動態配方呼叫會在 Manifest 列出待確認位置。先檢查 REVIEW、SPECIAL、UNSUPPORTED 等診斷，再指定該次 Run 的 `Normalized Recipes.json` 開始 Review。其他插件資料夾須有對應的 Parser。

只更新標準化規則時，可用既有批次重用 Java AST。CLI 會另建一個批次，適合在修正解析器後比對新舊結果。

```powershell
node 'BIO engine/scripts/ob-cli.cjs' parse --from-run="開發資料/review/parser-runs/<批次資料夾>"
```

SF5 批次會在 `Normalized Recipes.json` 保存固定來源 commit 的 Resource Tags 定義、來源檔案資訊與快照 SHA-256。`--from-run` 會驗證來源版本、Java AST 和 Tag 快照，再以這些資料重新解析。若舊批次沒有 Tag 快照，或快照校驗失敗，請用 `--source-root` 重新執行完整 Parse，取得新的批次後再重用。

若要比較完整 Parse 與 From-run 的配方，兩次請使用同一個 `--minecraft-version`、`--minecraft-language`（含同目錄下的 `tags/block`、`tags/item` 資料）和 `--locale-file`。如果完整 Parse 自動載入來源工作區的繁中 `items.yml`，From-run 要用 `--locale-file` 明確指定同一份檔案。

```powershell
node 'BIO engine/scripts/ob-cli.cjs' parse --from-run="開發資料/review/parser-runs/<SF5 批次資料夾>" --minecraft-version=26.1.2 --minecraft-language="參考資料/Minecraft/zh_tw.json" --locale-file="<同一份 SF5 items.yml>"
```

Git 忽略 `參考資料/Slimefun4-source/`、`參考資料/Slimefun5-source/`、`參考資料/OB-SF Normalized/` 和 `開發資料/`。已追蹤的 Minecraft 配方與 SF5 樣本 JSON 仍留在專案。

**SF5 電爐執行期證據**

有 Paper 26.1.2 與固定 SF5 來源的實際採集檔時，可傳入 `--minecraft-version=26.1.2 --furnace-runtime="<快照 JSON>"`。完整 Parse 與 From-run 使用相同快照可重現結果。原批次若使用過電爐快照，From-run 會要求再次提供。輸出記錄快照 SHA-256 與 Paper build。

採集程式位於 `BIO engine/scripts/java/furnace-proof/`。以目標 Paper 伺服器的 API 與相依 JAR 編譯 `FurnaceProof.java`，將編譯結果與 `plugin.yml` 打包為診斷插件。只在測試伺服器部署，並在已確認 SF5 JAR 來源後用 JVM 設定 `-Dobsf.sf5.commit=3d284a62778991708f69274e4830c464e4aa8589`；該設定是操作者的來源聲明。待 SF5 啟動並刷新配方後，在主控台執行 `obsffurnaceproof`。插件讀取 SF5 的實際 snapshot 與三台已啟用的機器清單，另存時間戳 JSON。

Parser 逐台核對材料、完整數量、處理刻和重複次數。結果相異的同材料路線、未確認的反射 choice 與缺漏會拒絕整份快照。沒有快照時，電爐呼叫維持待確認。原版資料推導的 468 條候選保留為 **Static Derived Candidates**。

**SF5 Runtime Registry V1**

從專案根目錄使用 JDK 25 和已啟動過的 Paper 26.1.2 測試伺服器建置。以下範例使用 PR #13 已核對的繁中重包。建置產物與 javac、jar 日誌位於時間戳資料夾。

```powershell
$server = 'D:\SF5-TestServer'
$javaBin = 'C:\Program Files\Eclipse Adoptium\jdk-25.0.5.10002-hotspot\bin'
$sf5 = Join-Path $server 'plugins\Slimefun-5.0.0-UNOFFICIAL.jar'
& '.\BIO engine\scripts\Build-Sf5FurnaceProof.ps1' -PaperServerDirectory $server -JavaBin $javaBin -RegistrySf5Jar $sf5
```

先從舊的伺服器主控台執行 `stop` 並等它結束。把建置指令印出的 JAR 路徑放入 `$builtJar`。以下命令遇到已存在的採集插件會停止，請先確認現有檔案及備份位置。保留伺服器原有的 SF5 JAR。

```powershell
$builtJar = '<建置輸出的 ObsfSf5Registry.jar 完整路徑>'
$target = Join-Path $server 'plugins\ObsfSf5Registry.jar'
if (Test-Path -LiteralPath $target) { throw "Target exists: $target" }
Copy-Item -LiteralPath $builtJar -Destination $target
Set-Location -LiteralPath $server
$serverExitCode = $null
$serverCompleted = $false
& (Join-Path $javaBin 'java.exe') -Xms2G -Xmx4G '-Dobsf.sf5.commit=3d284a62778991708f69274e4830c464e4aa8589' -jar paper.jar nogui
$serverExitCode = $LASTEXITCODE
$serverCompleted = $true
```

在測試伺服器中央主控台看到 `Done (...)` 後執行 `obsfsf5registry`。留存插件列印的 JSON 路徑與伺服器啟動日誌。插件在啟動事件結束後的伺服器 tick 開放採集，並要求 SF5 recipe service 已產生 refresh snapshot。

快照 Schema V1 的根欄位包含 `schemaVersion`、`phase`、`capturedAt`、`minecraftVersion`、`paperBuild`、`sf5Version`、`descriptorVersion`、`sf5Commit`、`jarSha256` 與 `items`。採集階段為 `after-startup-postsetup-recipe-refresh`。每個 item 保留原始 `id`、類別、addon、啟用狀態、有效設定、Recipe Type、ingredients 和 recipeOutput。陣列中的 `null` 保留空格位置。ItemStack 除 material、amount、Slimefun ID 與 plain 判定外，`bytes` 保存 Paper `ItemStack.serializeAsBytes()` 的 Base64。 `processingRecipes` 的 inputs、outputs 和 ticks 來自 AContainer，另有 `multiblockRegistrations`、`displayRecipes` 和欄位級 `issues`。展示資料只供觀測，複合或機率配方保留原始證據及待確認診斷。

回到專案根目錄，使用原批次與相同的 Minecraft 語系、SF5 語系及電爐快照。 `--registry-sf5-jar` 指定伺服器實際載入的檔案。Parser 驗證快照內容、來源 commit、JAR 雜湊及採集階段。輸出新增原始快照和逐筆對照報告，報告內的 JSON Pointer 指向保存的原始快照。

```powershell
$baseline = '開發資料/review/parser-runs/<原批次>'
$runtime = '開發資料/review/parser-runs/sf5-registry-' + (Get-Date -Format 'yyyyMMdd-HHmmss-fff')
$furnace = '<原批次使用的電爐 JSON>'
$snapshot = '<obsfsf5registry 印出的 JSON>'
node 'BIO engine/scripts/ob-cli.cjs' parse "--from-run=$baseline" '--minecraft-version=26.1.2' '--minecraft-language=參考資料/Minecraft/zh_tw.json' '--locale-file=參考資料/SF5-繁中/items.yml' "--furnace-runtime=$furnace" "--registry-runtime=$snapshot" "--registry-sf5-jar=$sf5" "--output=$runtime"
node 'BIO engine/scripts/compare-sf5-registry-runs.cjs' $baseline $runtime (Join-Path $runtime 'SF5 Runtime Registry Acceptance.json')
```

**通用 JSON 資料比對**

```powershell
$report = Join-Path $runtime 'Recipe Diff.json'
node 'BIO engine/scripts/structured-diff.cjs' (Join-Path $baseline 'Normalized Recipes.json') (Join-Path $runtime 'Normalized Recipes.json') $report '--profile=sf5' '--gate=retain'
```

SF5 Profile 逐筆核對 Recipe ID、輸出 Item ID、配方欄位及來源證據。配方、物品和 ingredients 清單的重排不影響對帳，slots、位置上的空值及未知陣列維持原順序。報告含來源 SHA-256、加入與移除、變更前後的完整紀錄、變更分類、未變更的 ID、重複 ID 的所有出現位置及 gate 結果。退出碼 0 表示通過，1 表示輸入、設定或 I/O 錯誤，2 表示 gate 失敗且已保存詳細報告。 `retain` 允許加入，`semantic` 允許純 metadata 變更，`strict` 要求全部相同，`report` 只報告差異。所有模式都會攔截重複 ID。

一般 JSON 可用 `--config=<檔案>` 提供設定。直接比較根陣列時省略 `recordsField`。 `identity` 接受單一或複合欄位，`schemaVersion` 可核對根層版本。欄位路徑使用 JSON Pointer 的跳脫格式，`*` 可比對單一層級。 `tolerance` 設定絕對數值誤差。

```json
{
  "recordsField": "rows",
  "schemaVersion": 1,
  "identity": ["language", "key"],
  "policy": {
    "metadata": ["/source"],
    "excluded": ["/generatedAt"],
    "unordered": ["/tags"],
    "tolerance": { "/score": 0.01 }
  },
  "gate": { "removed": 0, "semantic": 0 }
}
```

---

# 三、Decision Review

這部分分成 Minecraft Review 與 Normalized JSON Review。

## 4. Minecraft Review

| 功能 | 指令 |
|---|---|
| 建立 Review Queue | `review scan --source=minecraft` |
| 啟用下一筆 | `review next --source=minecraft` |
| 重新計算 | `review recalculate --source=minecraft` |

### SCAN

```powershell
node 'BIO engine/scripts/ob-cli.cjs' review scan
```

### NEXT

```powershell
node 'BIO engine/scripts/ob-cli.cjs' review next
```

### RECALCULATE

```powershell
node 'BIO engine/scripts/ob-cli.cjs' review recalculate
```

一般使用順序：

```text
SCAN
  ↓
NEXT
  ↓
人工編輯 Review
  ↓
RECALCULATE
  ↓
READY
  ↓
NEXT
```

不是每次都必須重新 SCAN。

## 5. Normalized JSON Review

核定 P5 專用。先讀 [[BIO engine/DATA-GOV-01]] 保全決策。第一次執行 review scan --provider=slimefun5，若舊草稿阻擋，先核對並加 --backup-current。舊 @BIO-相關介面 須另行對帳。

**通用格式：**

```powershell
node 'BIO engine/scripts/ob-cli.cjs' review <scan|start|next|recalculate|revoke> --normalized="參考資料/OB-SF Normalized/approved/p5-1213.json"
```

### SCAN

```powershell
node 'BIO engine/scripts/ob-cli.cjs' review scan --normalized="參考資料/OB-SF Normalized/approved/p5-1213.json"
```

### NEXT

```powershell
node 'BIO engine/scripts/ob-cli.cjs' review next --normalized="參考資料/OB-SF Normalized/approved/p5-1213.json"
```

### START

指定一筆目標時可直接 START，先用 `--dry-run` 查看切換結果。

```powershell
node 'BIO engine/scripts/ob-cli.cjs' review start --normalized="參考資料/OB-SF Normalized/approved/p5-1213.json" --target=slimefun:CARBON --dry-run
```

目前審核含待保存內容、已有手動編輯，或來自另一份來源時，START 會擋下切換。請先在 Obsidian 儲存編輯，再明確用 `--backup-current` 備份現有 Review 文件和狀態。CLI 能檢查已儲存在磁碟的內容。備份位置會顯示在輸出，位於 `開發資料/review/normalized-start-backups/`。重開同一來源和目標會沿用目前審核。

```powershell
node 'BIO engine/scripts/ob-cli.cjs' review start --normalized="參考資料/OB-SF Normalized/approved/p5-1213.json" --target=slimefun:CARBON --backup-current
```

START 保留既有 Decision Registry。針對同一份來源，上一筆已 RECALCULATE 為 READY 且頁面與保存的決策一致時，可直接 START 下一筆。

在 Obsidian 的閱讀模式開啟 `BIO Recipe Review.md`，從固定入口進入 `BIO Recipe Draft.md`，即可用 DataviewJS 表單填寫中文名稱、正式資料夾並選擇採用路線。請先在 Dataview 設定啟用 JavaScript queries。按「儲存審核草稿」會更新同頁的 Markdown 欄位，再執行 RECALCULATE 寫入決策。配方來源與警告可在表單下方核對。

### RECALCULATE

```powershell
node 'BIO engine/scripts/ob-cli.cjs' review recalculate --normalized="參考資料/OB-SF Normalized/approved/p5-1213.json"
```

各審核操作應持續指定**同一份 Normalized JSON**。

已儲存的決策有前／中／後期預設，而草稿沒有處理時，RECALCULATE 以退出碼 3 停止，決策不變。草稿會列出「既有前期預設」等欄位。請重選配方，或在表單選「清除既有預設」（Markdown 欄位值為 `:clear`）。表單的「留空」只保留正式 BIO 的階段標記，不代表清除決策。

「清除既有預設」會存進決策。下一次產生的 Update Preview 會移除該階段標記，SCAN 以 `PREFERRED_CHANGE_REVIEW` 列出清除前後的配方。核准並發布後，正式 BIO 才會改變。

草稿會記錄開啟時的決策版本（`sourceDecision`）。決策之後已變更或撤銷，或舊草稿沒有這個欄位時，RECALCULATE 以退出碼 3 停止，決策不變。請用 `review start --target=<物品ID> --backup-current` 備份草稿並重新開啟，再確認一次。決策版本包含這個物品的決策歷程，所以改成別的選擇再改回來，舊草稿和舊 Preview 仍視為過期。

草稿也會記錄當時的正式 BIO（`既有 BIO SHA256`）。發布或手動編輯正式 BIO 之後，請用 `review reopen --target=<物品ID> --backup-current` 重新開啟。草稿會改用目前的正式 BIO，通用預設處理回到 `preserve`，確認後再 RECALCULATE。

用 `preview --from-formal` 更新既有 BIO 時不需要審核決策，產生器會在 `開發資料/review/normalized-formal-updates/` 留下紀錄。SCAN 與 PUBLISH 會核對這份紀錄。紀錄不見或不符時請重新產生 Preview，不要手動補建。

重新計算改變決策或執行 REVOKE 時，原決策會另存於 `開發資料/review/normalized-decision-history/`。此資料夾不在 Git 內，移機時須一併備份。

Review Queue 的 `READY` 代表：

**配方決策完成，可以進入 Preview Generator，但還不能正式發布。**

Parser 的 `REVIEW` 仍記錄材料、設備或產量的來源不確定性。人工決策供 Preview 使用，原始 Normalized JSON 的狀態照原樣保留。

---

# 四、BIO Preview Generator

這是整套系統中最值得區分的部分。

現在主要有兩種情況：

1. 新物品：從 Normalized JSON 產生 Preview。
2. 已存在的正式 BIO：從 Formal BIO 增量產生 Update Preview。

## 6. Normalized JSON → BIO Preview

### A. 預演，不產生 Preview

**格式：**

```powershell
node 'BIO engine/scripts/ob-cli.cjs' preview --normalized="參考資料/OB-SF Normalized/approved/p5-1213.json"
```

**範例：**

```powershell
node 'BIO engine/scripts/ob-cli.cjs' preview --normalized="參考資料/OB-SF Normalized/approved/p5-1213.json"
```

預設處理目前來源中已完成 Review 的目標。

### B. 正式產生 Preview

```powershell
node 'BIO engine/scripts/ob-cli.cjs' preview --normalized="參考資料/OB-SF Normalized/approved/p5-1213.json" --write
```

這裡的 `--write` 是**寫入 Preview**，不是發布正式 BIO。

### C. 指定單一物品

例如 Slimefun 的 Tin Can：

```powershell
node 'BIO engine/scripts/ob-cli.cjs' preview --normalized="參考資料/OB-SF Normalized/approved/p5-1213.json" --target=slimefun:CAN --write
```

適合單筆驗證，避免第一次就生成大量候選。

---

## 7. 更新已存在的正式 BIO

這個功能是後來新增的 `--from-formal`。

**指令格式：**

```powershell
node 'BIO engine/scripts/ob-cli.cjs' preview --normalized="參考資料/OB-SF Normalized/approved/p5-1213.json" --from-formal --target=<物品ID>
```

### A. 預演

```powershell
node 'BIO engine/scripts/ob-cli.cjs' preview --normalized="參考資料/OB-SF Normalized/approved/p5-1213.json" --from-formal --target=slimefun:CAN
```

### B. 產生 Update Preview

```powershell
node 'BIO engine/scripts/ob-cli.cjs' preview --normalized="參考資料/OB-SF Normalized/approved/p5-1213.json" --from-formal --target=slimefun:CAN --write
```

主要行為：

- 保留正式 BIO 原有配方。
- 保留 Preferred。
- 保留人工圖文與備註。
- 依 Provider 與配方語意比對。
- 避免加入相同 Provider 的重複配方。發布收據遺失，或來源 Recipe ID 改名而內容相同時，沿用原路線並重新綁定 ID（`EXISTING_ROUTE_REBOUND`）。擇一材料比對完整選項與數量，不看目前顯示哪一個。
- 階段預設在重新綁定後才比對。內容相同就沿用標記。無法證明相同時，該物品列為 `STAGE_PREFERRED_HOLD`，保留正式標記與決策，同批其他物品照常產生。要改選配方，先清除既有預設並發布，再指定新配方。同一 Recipe ID 只有設備綁定改變、配方文字相同（`RECIPE_CONTENT_HOLD`），或改選不同的擇一材料（`ALTERNATIVE_DEFAULT_HOLD`）時，也只保留該物品。
- 新來源沒有的正式路線會保留，並在 SCAN 列為 `EXISTING_ROUTE_NOT_IN_SOURCE`。來源只有減少、沒有新增時也會產生 Preview。來源缺少不代表已退役：
  - 要保留：在審核報告勾選該項。
  - 要退役：在 Preview 刪除整條路線（含它的標記），重跑 SCAN。確認 `EXISTING_ROUTE_RETIRED` 與被刪除的內容後勾選，再發布。原內容保留在還原點，發布紀錄會寫入 `retiredRoutes`。
- 相同內容但未標示來源插件的舊路線，列為 `EXISTING_ROUTE_PROVIDER_UNCONFIRMED`，由人工確認是否移除重複項。
- 相同 Recipe ID 的內容變更時，舊版留在原位並解除 ID 綁定，新版附加於後。SCAN 列出設備、材料、產量等差異（`EXISTING_ROUTE_CHANGED`）。Preferred 或階段預設仍指向舊版時列為 `PREFERRED_ROUTE_CHANGED`，須改選或確認保留。
- 新的取得方式作為候選加入 Preview。

如果原本只有一條有效配方，新增後變成多條但沒有 Preferred，應交由人工決定。

**不要直接在正式 BIO 上執行未經審核的合併。**

---

# 五、BIO Preferred 全量稽核

這部分目前已經支援三種範圍。

## 8. Audit Preferred

| 掃描範圍 | 指令 |
|---|---|
| 正式 BIO | `audit-preferred --scope=formal` |
| Preview | `audit-preferred --scope=preview` |
| 全部 | `audit-preferred --scope=all` |

### A. 只掃描正式 BIO

```powershell
node 'BIO engine/scripts/ob-cli.cjs' audit-preferred --scope=formal
```

也可以使用預設模式：

```powershell
node 'BIO engine/scripts/ob-cli.cjs' audit-preferred
```

### B. 只掃描 Preview

```powershell
node 'BIO engine/scripts/ob-cli.cjs' audit-preferred --scope=preview
```

### C. 同時掃描正式 BIO 與 Preview

```powershell
node 'BIO engine/scripts/ob-cli.cjs' audit-preferred --scope=all
```

報告輸出格式：

```text
開發資料/review/BIO Preferred Audit-<scope>-<timestamp>.md
```

目前 Markdown 明細只列出**沒有有效 Preferred 的 BIO**，摘要則保留完整統計。

注意：此稽核只讀取 BIO、寫入報告，不修改正式 BIO。

退出碼 `2` 代表掃描時存在讀取不完整的情況。

---

# 六、Publication：掃描、發布、封存

這個階段需要：

```text
BIO Publication.json
```

**非常重要：以下三個作業必須使用同一個 Publication Manifest。**

為避免每次複製很長的路徑，可以先在 PowerShell 設定：

```powershell
$Manifest = '@自動化BIO Preview/plugin/<批次資料夾>/BIO Publication.json'
```

其中 `<批次資料夾>` 要替換成 Generator 實際輸出的路徑。

## Addon 解析（ExoticGarden、Supreme）

```powershell
node 'BIO engine/scripts/ob-cli.cjs' addon-parse --addon=exoticgarden --source-root='<ExoticGarden Git>' --core-root='參考資料/Slimefun5-source' --minecraft-version=26.1.2
```

需要 JDK、固定 commit 的 Addon Git 與 SF5 Git。只讀取來源，輸出 Normalized JSON 與覆蓋率報告到 `開發資料/review/`。profile 在 `BIO engine/BIO 相關模組/Slimefun解析器模塊/addon_source_profiles.js`，限制見 `BIO engine/Addon Integration Checkpoint.md`。
## 8-1. BIO 健康檢查與依賴索引

唯讀掃描：斷鏈、歧義連結、重複身分、循環、Preferred、配方解析、設備分類、圖片、孤立條目。**不修改任何 BIO。**

```powershell
node 'BIO engine/scripts/ob-cli.cjs' health --scope=all
```

| 參數 | 用途 |
|---|---|
| `--scope=formal\|preview\|all` | 掃描範圍，預設 `formal` |
| `--vault=<路徑>` | 改掃另一個 Vault（只讀），例如在 worktree 掃主工作目錄 |
| `--out=<資料夾>` | 報告輸出位置，預設本專案 `開發資料/review/` |

每次輸出三個帶時間戳的檔案：`BIO Health-*.md`（摘要，每類最多列 100 筆）、`BIO Health-*.json`（完整清單）、`BIO Dependency Index-*.json`（配方路線、替代材料、設備與反向引用）。

讀法：**錯誤**需要處理；**警告**需要人工判斷；**資訊**（尚未建立的 ID、沒有被引用、沒有圖片、共用 alias）不代表有問題。只有讀取失敗時結束碼為 2。

## 8-2. 依賴樹與反向查詢

Obsidian 內開啟 `OB-SF 依賴探索.md`：輸入物品名稱，切換「需要什麼／能做什麼」，逐層展開、改路線或替代材料。命令列版本：

```powershell
node 'BIO engine/scripts/ob-cli.cjs' explore --target=進階工作台 --depth=3
node 'BIO engine/scripts/ob-cli.cjs' explore --target=minecraft:iron_ingot --used-by --write
```

`--used-by` 的分級：**必要**＝少了它就沒有任何路線可做；**Preferred 採用**＝預設路線實際會用到；**僅可選**＝只出現在其他路線或替代材料。`--write` 才寫檔，預設只印出。

## 8-3. 上游變更與配方影響（研究用，唯讀）

```powershell
node 'BIO engine/scripts/ob-cli.cjs' upstream --repo=<SF5 Git 資料夾> --base=3d284a62778991708f69274e4830c464e4aa8589 --target=<commit> --replay
node 'BIO engine/scripts/ob-cli.cjs' impact --base=<舊 Normalized Recipes.json> --target=<新 Normalized Recipes.json>
```

`upstream` 以固定 commit 比較 Git 差異；`--replay` 在系統暫存資料夾複製一份 Parser、換掉鎖定 commit 後比較兩邊結果。**重播結果不是可發布的批次**，也不修改正式 Parser。請用 PowerShell 或一般終端機執行。

`impact` 比較兩份 Normalized 的配方語意，再沿依賴索引列出需要重審 Preferred 的 BIO。兩者都不寫回任何 BIO。

## 8-4. Addon 普查

```powershell
node 'BIO engine/scripts/ob-cli.cjs' addon-survey --jars=D:/SF5-TestServer/plugins
```

需要 JDK 的 `jar` 與 `javap`。只讀 bytecode，不執行 JAR。

## 9. Publication SCAN

### Obsidian 內直接掃描

Windows 桌面版安裝 Node.js（`C:\Program Files\nodejs\node.exe`）及 Templater。模板目錄設為 `模板放置處`。這個入口不需要設 User scripts folder 或啟用使用者系統指令。更新工具檔後請重開 Vault。

1. 儲存開啟中的 Preview 和材料審核表。在編輯頁按 Ctrl + P，選 **Templater: Open insert template modal** → [[BIO 掃描與材料審核]]。
2. 核對批次路徑。選單優先標出可辨識的目前批次，也可指定其他批次。單獨手動建立的 Mini Preview 可選 standalone。選定後立即掃描，Esc 在啟動前取消。
3. 等待完成通知。掃描期間不要編輯 Preview、審核表或同時跑 CLI。超過 60 秒會提醒，仍等待原程序結束，沒有強制中斷或自動重跑。
4. 完成後會開啟該批材料審核表，已開啟則切回原分頁。第一次建立若索引尚未完成，依提示開啟檔案。核對後勾選可確認項、儲存，再由同一模板重掃。需人工處理的進度勾選不會解除阻擋。若達掃描上限，先處理已列問題，再重掃。
5. `BLOCKED` 和 `REVIEW` 都可能是有效的掃描結果。V-02 仍須 `BLOCKED`、`MET_HOLD`、READY 0。檔案異動、預檢或執行失敗時請依提示檢查，不要用舊表判定通過。

同一批次的掃描、發布、封存與刷新共用 `BIO Publication.json.publishing.lock`。碰到鎖時暫停操作。若由 SCAN 建立，可讀取鎖內的程序編號、開始時間與批次路徑，對照日誌和工作管理員。空檔也可能由其他操作持有，不能只靠時間推斷鎖已失效。若程序確已異常結束，請保留日誌與原檔，交由工作區負責人核對其他寫入者、發布收據及批次狀態。僅在確認無寫入且取得清理授權後移走殘留鎖，再手動重掃。工具不會強制解鎖。

直接執行只開放 Publication SCAN。使用固定 Node 入口和單一清單路徑，沒有自由命令輸入。掃描可重建審核 Markdown、JSON、建立材料 Base Preview 或補齊預覽欄位。正式 BIO、PUBLISH、ARCHIVE 及權限審查仍依原流程。Review Queue 的 SCAN 另走既有 CLI。

每次啟動在 Vault 的 `開發資料/SCAN/<時間及識別碼>/` 留下 `run.json`、`stdout.log`、`stderr.log`。結束碼 0 表示 READY，2 表示需審核或阻擋，須同時核對本次回件與檔案。模板執行器預檢失敗或其他錯誤會回報失敗，保留診斷。取消選單不啟動程序。原 `OB-CLI` 與 `BIO套用更新` 模板仍只複製前景 PowerShell 指令。

### CLI 操作

**格式：**

```powershell
node 'BIO engine/scripts/ob-cli.cjs' scan-publication --manifest="<BIO Publication.json 路徑>"
```

**範例：**

```powershell
node 'BIO engine/scripts/ob-cli.cjs' scan-publication --manifest="$Manifest"
```

檢查項目包含：

- Preview 配方。
- Preferred。
- 材料引用。
- 正式 BIO 差異。
- Source Fingerprint。
- 依賴關係。
- 設備循環。
- 發布條件。
- 審核決策是否仍與產生 Preview 時相同。已變更、退回或撤銷時顯示 `REVIEW_DECISION_CHANGED`，須重新產生 Preview。Normalized 與 Vanilla 使用同一道檢查。
- 舊 Preview 沒有決策綁定時，只有來源、決策與 Mapping 都和產生時完全相同才能繼續，否則顯示 `REVIEW_BINDING_MISSING`，須重新產生。不需要事先刪除或批次重產舊 Preview。`refresh-batch` 不會更新決策綁定。

此指令沒有 `--write` 模式。

不過它也不是完全唯讀：依你的操作手冊，集中 SCAN 可能建立報告、材料 Base Preview 或補完特定欄位。

### READY 的意義

Publication SCAN `READY` 表示：

**候選已通過發布審核，可以進入 PUBLISH。**

與 Review Queue READY 不同。

---

## 10. PUBLISH 預演

```powershell
node 'BIO engine/scripts/ob-cli.cjs' publish --manifest="$Manifest"
```

不加 `--write`，代表預演。

建議每次正式發布前執行一次。

## 11. 正式 PUBLISH

```powershell
node 'BIO engine/scripts/ob-cli.cjs' publish --manifest="$Manifest" --write
```

這才會正式寫入 BIO 資料庫。

成功後需要確認：

```text
Publication Receipt
Status: COMPLETE
```

並在 V4 RELOAD 後確認配方。

---

## 12. ARCHIVE 預演

```powershell
node 'BIO engine/scripts/ob-cli.cjs' archive-publication --manifest="$Manifest"
```

此階段會檢查封存條件。

包括是否具有完整發布收據，以及已發布檔案是否發生變更。

## 13. 正式 ARCHIVE

```powershell
node 'BIO engine/scripts/ob-cli.cjs' archive-publication --manifest="$Manifest" --write
```

正式封存已完成發布的 Preview Batch。

依目前流程，封存資料會放在：

```text
開發資料/review/bio-published-previews/
```

標準化來源快照仍留在參考資料中。

---

# 七、Vanilla 傳統 CLI

這是仍保留的舊版入口。

與上面的 `BIO engine/scripts/ob-cli.cjs` 不同，以下直接使用：

```text
BIO engine/scripts/minecraft-bio-generator.cjs
```

## 14. Vanilla 單筆 Preview

```powershell
node 'BIO engine/scripts/minecraft-bio-generator.cjs' preview minecraft:piston
```

## 15. Vanilla 單筆 Preview 預演

```powershell
node 'BIO engine/scripts/minecraft-bio-generator.cjs' preview minecraft:piston --dry-run
```

## 16. Vanilla 全量 Preview

```powershell
node 'BIO engine/scripts/minecraft-bio-generator.cjs' preview --all
```

⚠️ `--all` 處理範圍較大，建議先確認輸出目錄、待處理的目標與是否會產生大量候選。

## 17. 更新已存在的 Vanilla BIO

```powershell
node 'BIO engine/scripts/minecraft-bio-generator.cjs' preview minecraft:piston --update-existing
```

也可以一次指定多個：

```powershell
node 'BIO engine/scripts/minecraft-bio-generator.cjs' preview minecraft:piston minecraft:stick --update-existing
```

根據你最新的測試結果，Vanilla 更新已經朝向與 Normalized Generator 一致的追加規則。

但這個指令仍屬於 Vanilla 傳統入口。

## 18. 更新既有 Preview Batch

**格式：**

```powershell
node 'BIO engine/scripts/minecraft-bio-generator.cjs' refresh-batch --manifest="<Manifest 路徑>" <Preview檔名> --write
```

**範例：**

```powershell
node 'BIO engine/scripts/minecraft-bio-generator.cjs' refresh-batch --manifest="$Manifest" "Piston.update-preview.md" --write
```

這裡的檔名只是示意，必須改成 Manifest 中實際存在的 Preview 檔名。

如果要更新 Collection：

```powershell
node 'BIO engine/scripts/minecraft-bio-generator.cjs' refresh-batch --manifest="$Manifest" --collections --write
```

不帶 `--write` 則是預演。

---

# 八、舊版 Minecraft Review 指令

如果需要直接操作傳統 Review CLI，入口為：

```text
BIO engine/scripts/minecraft-review.cjs
```

| 功能 | 指令 |
|---|---|
| 掃描缺少 BIO 的目標 | `node 'BIO engine/scripts/minecraft-review.cjs' scan` |
| 掃描所有目標 | `node 'BIO engine/scripts/minecraft-review.cjs' scan --all` |
| 下一筆審核 | `node 'BIO engine/scripts/minecraft-review.cjs' next` |
| 重新計算 | `node 'BIO engine/scripts/minecraft-review.cjs' recalculate` |
| 指定目標開始審核 | `node 'BIO engine/scripts/minecraft-review.cjs' start minecraft:piston` |
| 撤銷決策 | `node 'BIO engine/scripts/minecraft-review.cjs' revoke <decision-id>` |
| 重新開啟決策 | `node 'BIO engine/scripts/minecraft-review.cjs' reopen <decision-id> --target=minecraft:piston` |

這些是先前 `minecraft-review.cjs` 的既有指令。

目前你已經有通用 OB-CLI，所以**日常操作優先使用 `BIO engine/scripts/ob-cli.cjs`，避免混用不同 Review 工作區與來源設定**。

---

# 九、最常用的完整工作流程

如果要把這些指令串起來，我會建議你記住三套流程。

## A. Slimefun 新物品批量產生

```text
prepare-source
       ↓
parse --source-root=<Slimefun Git 根目錄>
       ↓
review scan --normalized=...
       ↓
review next --normalized=...
       ↓
人工填寫 Review
       ↓
review recalculate --normalized=...
       ↓
Review Queue READY
       ↓
preview --normalized=... --write
       ↓
人工檢查 Preview
       ↓
scan-publication --manifest=...
       ↓
Publication READY
       ↓
publish --manifest=...
       ↓
publish --manifest=... --write
       ↓
archive-publication --manifest=...
       ↓
archive-publication --manifest=... --write
```

## B. 既有 BIO 新增取得方式

```text
New Normalized Recipes
           +
Existing Formal BIO
           ↓
preview --normalized=... --from-formal --target=...
           ↓
preview --normalized=... --from-formal --target=... --write
           ↓
Update Preview
           ↓
人工確認新增路線
           ↓
audit-preferred --scope=preview
           ↓
scan-publication
           ↓
publish
           ↓
archive-publication
```

## C. 定期檢查整個 BIO 資料庫

```powershell
# 盤點正式 BIO
node 'BIO engine/scripts/ob-cli.cjs' inventory --write

# 稽核正式 BIO 的 Preferred
node 'BIO engine/scripts/ob-cli.cjs' audit-preferred --scope=formal

# 稽核所有正式與候選 BIO
node 'BIO engine/scripts/ob-cli.cjs' audit-preferred --scope=all

# 完整回歸測試
node 'BIO engine/scripts/ob-cli.cjs' test
```

---

# 十、`--write` 到底代表什麼？

這是整套系統最容易搞混的參數。

| 指令 | 不加 `--write` | 加上 `--write` |
|---|---|---|
| `inventory` | 盤點 | 寫入盤點報告 |
| `preview --normalized` | 預演 | **建立 Preview** |
| `preview --from-formal` | 預演 | **建立 Update Preview** |
| `refresh-batch` | 預演 | 更新 Preview Batch |
| `publish` | 預演 | **正式發布 BIO** |
| `archive-publication` | 預演 | **正式封存** |
| `audit-preferred` | 掃描並寫報告 | 不使用此參數 |
| `scan-publication` | 掃描並更新必要的審核產物 | 不使用此參數 |

因此不能單純認為 `--write` 都代表正式發布。

**真正會寫入正式 BIO 的是 `publish --write`。**

---

## 我的建議：OB-CLI 可以再簡化成三大區域

你目前功能已經很多了，我認為日後選單可以按照工作階段區分：

| 區域 | 包含功能 |
|---|---|
| **SOURCE & REVIEW** | Prepare、Parse、Review、Collection |
| **PREVIEW & AUDIT** | Preview、From Formal、Inventory、Preferred Audit |
| **PUBLICATION** | Scan、Publish、Archive |

另外保留 Test 作為獨立入口。

這樣操作時不需要記住全部指令，只需要知道自己目前處於哪個階段。

**最重要的是記住兩個 READY：Review READY 才能產生 Preview；Publication READY 才能發布正式 BIO。**
