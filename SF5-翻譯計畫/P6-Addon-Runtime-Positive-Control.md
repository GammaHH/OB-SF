# P6 · Addon Runtime Positive Control

**待 HH 確認及執行，NOT_RUN。** 只使用 D:\SF5-TestServer。目標是一次冷啟動，兩次唯讀匯出，零次試製。HH 確認後，在同一個互動式 PowerShell 7.4+ 視窗依序貼 A、B。另開視窗只為手動閱讀日誌。伺服器必須已正常停止，測試期間由 HH 獨占。不要並行其他 P5 測試、啟動器或熱重載。

## A　檢查檔案並啟動一次

本段先讀本文件末尾的 SHA-256 清單，核對 24 個現有外掛、Paper 和暫用 Probe。只增加 ObsfAddonProbe.jar。直接使用 start.bat 的 Java 參數和既有 Java 25，略過 BAT 的 pause。保留原有 ObsfSf5Registry.jar，不啟用 javaagent、obsf.probe.active 或自動擷取。其他插件與設定保持原狀。

```powershell
$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSVersion -lt [version]'7.4') { throw '需要 PowerShell 7.4+' }
$repo = 'D:\OB-SF-Codex'
$server = 'D:\SF5-TestServer'
$plugins = Join-Path $server 'plugins'
$doc = Join-Path $repo 'SF5-翻譯計畫\P6-Addon-Runtime-Positive-Control.md'
$source = 'D:\OB-SF-Archive\research\addon-forward-20261223\probe\ObsfAddonProbe.jar'
$dest = Join-Path $plugins 'ObsfAddonProbe.jar'
$java = (Get-Item 'C:\Program Files\Eclipse Adoptium\jdk-25.0.5.10002-hotspot\bin\java.exe').FullName
$git = (Get-Item 'C:\Program Files\Git\cmd\git.exe').FullName
$node = (Get-Item 'C:\Program Files\nodejs\node.exe').FullName
$expected = @{}
foreach ($line in Get-Content -LiteralPath $doc) {
    if ($line -cmatch '^\| ([^|]+\.jar) \| ([^|]+) \| ([a-f0-9]{64}) \|$') {
        $expected.Add($Matches[1],$Matches[3])
    }
}
if ($expected.Count -ne 26 -or (Test-Path -LiteralPath $dest)) { throw '清單或 Probe 狀態不符，停止' }
$files = @(Get-ChildItem -LiteralPath $plugins -File -Filter '*.jar') + @(Get-Item -LiteralPath $source,(Join-Path $server 'paper.jar'))
if ($files.Count -ne 26) { throw 'JAR 清單變動，停止' }
$before = foreach ($file in $files) {
    $hash = Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256
    if ($hash.Hash -ne $expected[$file.Name]) { throw "JAR 差異 $file" }
    $hash
}
$run = Join-Path $repo ('開發資料\logs\p6-addon-' + (Get-Date -Format 'yyyyMMdd-HHmmss-fff'))
New-Item -ItemType Directory -Path $run | Out-Null
$before | Export-Csv "$run\before.csv" -NoTypeInformation -NoClobber
$old = @(Get-ChildItem -LiteralPath "$plugins\ObsfSf5Registry","$plugins\ObsfAddonProbe" -File -Filter '*.json' -ErrorAction Ignore | Select-Object -ExpandProperty FullName)
$old | Set-Content "$run\previous-files.txt"
Write-Host "本輪資料夾 $run"
$javaArgs = @('-Xms2G','-Xmx4G','-Dobsf.sf5.commit=3d284a62778991708f69274e4830c464e4aa8589','-jar','paper.jar','nogui')
$completed = $false
$serverExit = $null
[IO.File]::Copy($source,$dest,$false)
if ((Get-FileHash $dest).Hash -ne $expected['ObsfAddonProbe.jar']) { throw 'Probe 副本不符，勿啟動' }
$start = [datetime]::UtcNow
"$($start.ToString('o')) $java $javaArgs" | Set-Content "$run\invocation.txt"
$proc = Start-Process -FilePath $java -ArgumentList $javaArgs -WorkingDirectory $server `
    -Wait -PassThru -NoNewWindow -RedirectStandardOutput "$run\server.stdout.log" `
    -RedirectStandardError "$run\server.stderr.log"
$completed = $proc.HasExited
if (!$completed) { throw '未確認關服，勿移動 Probe' }
$serverExit = $proc.ExitCode
$end = [datetime]::UtcNow
"$($end.ToString('o')) completed=$completed exit=$serverExit" | Set-Content "$run\completion.txt"
if ((Get-FileHash $dest).Hash -ne $expected['ObsfAddonProbe.jar']) { throw 'Probe 已改變，保留現場' }
[IO.File]::Move($dest,"$run\ObsfAddonProbe.jar")
Write-Host "已結束，exit=$serverExit，請繼續 B 保留證據"
```

### A 執行期間的主控台操作

輸出已分流。另開 PowerShell 視窗，按需要手動讀取下列日誌，不用 -Wait。核對時間屬本輪，看到 Done、Slimefun 完成註冊、三個附屬及兩個匯出器均已啟用且沒有相關初始化失敗，再進行匯出。若啟動失敗，正常輸入 stop（如仍在執行），保留日誌，勿重啟。

```powershell
Get-Content -LiteralPath 'D:\SF5-TestServer\logs\latest.log' -Tail 40
```

回到 **A 的前景 Java 主控台**，逐行輸入，無斜線。每次以 latest.log 或本輪 server.stdout.log 確認回條後才繼續。不要把這三行貼進 PowerShell 提示符。

1. `obsfsf5registry`，預期 `SF5 registry: ...\ObsfSf5Registry\registry-....json`。
2. `obsfaddonprobe`，預期 `OBSF addon probe written: processing-....json`。若任一失敗，記下原文，保留另一份可取得的獨立證據，不重複觸發。
3. `stop`，等 A 回到 PowerShell。若 HH 要另記指南，可在 stop 前使用同一輪登入查看四項頁面，記下語系、頁名、設備、格位和輸出截圖。以 Guide-物品ID 命名，另存本輪資料夾。指南未看就記 NOT_RUN，無需為此再開服。

若中斷導致 A 未歸檔，先人工確認 Java 已停止。只在本輪確曾複製、目的檔雜湊仍吻合且歸檔名不存在時，才重做 A 末尾的單檔 Move。既有 Registry Exporter、Probe 資料夾、歷史 JSON 全部保留。

## B　保存原件，執行既有 Validator

同一 PowerShell 視窗執行，無需重新開服。只讀 PR #38 的 Git 物件，不切換分支。兩份候選分別驗證同一個 processing 檔。若其中一份匯出缺失，先保留能取得的檔案。停止點或錯誤也請回傳本輪資料夾路徑。

```powershell
if (!$completed) { throw '請先確認關服' }
Write-Host $run
if (Test-Path "$server\logs\latest.log") { [IO.File]::Copy("$server\logs\latest.log","$run\latest.log",$false) }
$captures = @{}
foreach ($pair in @('ObsfSf5Registry/registry','ObsfAddonProbe/processing')) {
    $dir,$kind = $pair.Split('/')
    $fresh = @(Get-ChildItem -LiteralPath "$plugins\$dir" -File -Filter "$kind-*.json" -ErrorAction Ignore |
        Where-Object { $_.FullName -notin $old -and $_.LastWriteTimeUtc -ge $start -and $_.LastWriteTimeUtc -le $end })
    foreach ($file in $fresh) { [IO.File]::Copy($file.FullName,"$run\$($file.Name)",$false) }
    if ($fresh.Count -ne 1) { Write-Warning "$kind 新檔數 $($fresh.Count)，不自選"; continue }
    $captures[$kind] = Join-Path $run $fresh[0].Name
}
$rawFiles = @(Get-ChildItem -LiteralPath $run -File)
$rawFiles | Get-FileHash | Export-Csv "$run\raw-hashes.csv" -NoTypeInformation -NoClobber
if ($serverExit -ne 0) { throw "伺服器 exit=$serverExit，先檢查日誌" }
foreach ($entry in $before) {
    if ((Get-FileHash -LiteralPath $entry.Path).Hash -ne $entry.Hash) { throw "本輪 JAR 改變 $($entry.Path)" }
}
$loaded = @{Slimefun='Slimefun-5.0.0-UNOFFICIAL.jar';InfinityExpansion='InfinityExpansion-1.1.3.10.jar';DynaTech='DynaTech-1.0.3.9.jar';ExoticGarden='ExoticGarden-1.7.3.7.jar'}
if ($captures.registry) {
    $reg = Get-Content -Raw -LiteralPath $captures.registry | ConvertFrom-Json -AsHashtable -Depth 100
    if (!$reg.items.Count -or $reg.phase -cne 'after-startup-postsetup-recipe-refresh' -or
        $reg.sf5Commit -cne '3d284a62778991708f69274e4830c464e4aa8589' -or
        $reg.jarSha256 -ne $expected[$loaded.Slimefun] -or $reg.descriptorVersion -cne '5.0.0-UNOFFICIAL' -or
        $reg.sf5Version -cne '5.3.3' -or $reg.paperBuild -cne '26.1.2-74-e4e17fc (MC: 26.1.2)') { throw 'Registry 身分或階段不符，保留原件' }
    $reg.items | Where-Object id -cin 'MAGSTEEL','MAGNONIUM','END_ESSENCE','ENDER_ESSENCE','ENDER_PLANT','MAGNESIUM_SINGULARITY','MAGSTEEL_PLATE' |
        Select-Object id,addon,state,recipeType,@{n='output';e={$_.recipeOutput.slimefunId ?? $_.recipeOutput.material}},@{n='qty';e={$_.recipeOutput.amount}} |
        Format-Table -AutoSize
}
if (!$captures.processing) { throw '缺唯一 processing，停止 Validator' }
$dump = Get-Content -Raw -LiteralPath $captures.processing | ConvertFrom-Json -AsHashtable -Depth 100
if ($dump.schema -cne 'OB-SF Addon Processing Probe 1' -or !$dump.items.Count) { throw 'Probe 結構異常' }
foreach ($name in $loaded.Keys) {
    if ($dump.jarSha256[$name] -ne $expected[$loaded[$name]]) { throw "BINDING_FAIL $name，保留原件" }
}
$pr = '876bdb6dd8c8da92b766cabac5176adfcee39df4'
$inputs = @{
    'scripts/verify-addon-processing-probe.cjs'='343af8fc8b01704a1efad0213647d5f033282cb0ce42cafa28f69b8bc6f969ae'
    'Addon Forward/infinityexpansion.candidates.json'='86d8c5f0372904bd7d71121bcb4fa10606449ce55aa59b100d6f47fd8c0f0b5e'
    'Addon Forward/dynatech.candidates.json'='a20af38d292a510a033c07f9c8efe22ec785d6ad1a82bf8961f9adda6725b574'
}
foreach ($key in $inputs.Keys) {
    $target = Join-Path $run (Split-Path $key -Leaf)
    if (Test-Path $target) { throw "已存在 $target" }
    $rc = $null
    $done = $false
    $LASTEXITCODE = $null
    "start git cat-file $pr $key" | Add-Content "$run\validation.log"
    & $git -C $repo cat-file blob "${pr}:BIO engine/$key" > $target 2> "$target.stderr.log"
    $done = $null -ne $LASTEXITCODE
    if (!$done) { throw 'Git 未完成' }
    $rc = $LASTEXITCODE
    "end git $key exit=$rc" | Add-Content "$run\validation.log"
    if ($rc -ne 0 -or (Get-FileHash $target).Hash -ne $inputs[$key]) { throw "PR 輸入不符 $key" }
}
foreach ($addon in 'infinityexpansion','dynatech') {
    $result = "$run\$addon.result.json"
    if (Test-Path $result) { throw "已存在 $result" }
    $rc = $null
    $done = $false
    "start node $addon" | Add-Content "$run\validation.log"
    $p = Start-Process -FilePath $node -WorkingDirectory $run -NoNewWindow -Wait -PassThru `
        -ArgumentList @('verify-addon-processing-probe.cjs',(Split-Path $captures.processing -Leaf),"$addon.candidates.json","$addon.result.json") `
        -RedirectStandardOutput "$run\$addon.stdout.log" -RedirectStandardError "$run\$addon.stderr.log"
    $done = $p.HasExited
    if (!$done) { throw 'Node 未完成' }
    $rc = $p.ExitCode
    "end node $addon exit=$rc" | Add-Content "$run\validation.log"
    if ($rc -ne 0 -or !(Test-Path $result)) { Write-Warning "$addon 驗證未完成"; continue }
    $v = Get-Content -Raw $result | ConvertFrom-Json -AsHashtable
    if ($v.dumpSha256 -ne (Get-FileHash $captures.processing).Hash -or $v.addon -cne $addon -or
        $v.binding -cne 'BOUND' -or $v.evidenceLevel -cne 'REGISTRATION_ONLY' -or !$v.machines.Count) { throw "結果不可採用 $addon" }
    $v.machines | Where-Object machine -match 'SINGULARITY_CONSTRUCTOR|INFINITY_CONSTRUCTOR|MOB_SIMULATION_CHAMBER|DYNATECH_GROWTH_CHAMBER' |
        ForEach-Object { "$addon $($_.machine) $($_.status)" }
}
Write-Host "請回傳本機資料夾路徑 $run 及異常訊息"
```

B 只負責收件、身分核對與啟動原版 Validator。成功退出仍須逐列審查。回傳路徑後由 Codex 讀取本機原件，不必把完整伺服器日誌貼到聊天。禁止拿歷史匯出或另一輪輸出補缺。若 B 中斷，不重跑 A。

## 本輪對照表與原始證據定位

本輪尚無匯出，四項與直接註冊配方均為 **NOT_RUN**，指南亦為 **NOT_RUN**。以下為預期值。設備名稱採 recipeType 或機器 ID，物品省略 slimefun: 前綴。歷史快照 H 與新 registry 檔 R 都讀 items[]，先以 addon + id 精確取唯一列，再核 enabled、state、item.slimefunId、recipeType、ingredients 每格的 slimefunId 或 material 和 amount、recipeOutput 身分與 amount、issues。不要以顯示名稱或載體材質比對。時間、capturedAt、輸出路徑、日誌回條與 raw-hashes.csv 須同輪相符。

| Provider + Canonical ID | Java / Parser / H 定位 | R 預期值 | 本輪 |
| --- | --- | --- | --- |
| InfinityExpansion · slimefun:MAGSTEEL 鎂鋼 | Materials.java 118、198–207 · IE recipe-f6cfec81989cff04500306f7 · H MAGSTEEL | slimefun:smeltery 第 1–3 格依序 MAGNESIUM_INGOT、STEEL_INGOT、MAGNESIUM_DUST 各 1，其餘空 → MAGSTEEL ×1 | NOT_RUN |
| InfinityExpansion · slimefun:MAGNONIUM 磁振子合金 | Materials.java 122、198–207 · IE recipe-d6d2996780dd6895340b2098 · H MAGNONIUM | slimefun:smeltery 第 1–3 格依序 MAGSTEEL、MAGNESIUM_SINGULARITY、END_ESSENCE 各 1，其餘空 → MAGNONIUM ×1 | NOT_RUN |
| InfinityExpansion · slimefun:END_ESSENCE 終界精華 | Materials.java 77、EnderEssence.java 33–65 · IE recipe-6c5b09dd674accff266b0118 · H END_ESSENCE | slimefun:geo_miner 九格全空 → END_ESSENCE ×1。這是資源註冊，無免費合成含義 | NOT_RUN |
| ExoticGarden · slimefun:ENDER_ESSENCE 魔法精華 (終界) | MagicalEssence.java、ExoticGarden.java 492、644–659 · H ENDER_ESSENCE · PR #38 無 EG 本體物品 Parser 列 | slimefun:enhanced_crafting_table，中央空，其餘八格各 ENDER_ESSENCE ×1 → minecraft:ender_pearl ×4。檢查 recipeOutput.material、amount、無自訂輸出 ID。若輸出精華、反向或替用 END_ESSENCE，判 MISMATCHED | NOT_RUN |
| ExoticGarden · slimefun:ENDER_PLANT | ExoticGarden.java 492–493、653–655 · H ENDER_PLANT | slimefun:enhanced_crafting_table，中央 LAPIS_PLANT ×1，上下左右各 minecraft:ender_pearl ×1，四角空 → ENDER_PLANT ×1 | NOT_RUN |
| InfinityExpansion · slimefun:MAGSTEEL_PLATE | Materials.java 124–128 · IE recipe-926e3923c272c61dad823588 · H 同 ID | slimefun:enhanced_crafting_table，中央 HARDENED_METAL_INGOT ×1，外圈 MAGSTEEL ×8 → MAGSTEEL_PLATE ×1 | NOT_RUN |
| InfinityExpansion · slimefun:MAGNESIUM_SINGULARITY | Materials.java 180 · IE processes · H 同 ID | infinityexpansion:singularity_constructor，MAGNESIUM_INGOT 46 組 ×64 加 56 共 3,000 → MAGNESIUM_SINGULARITY ×1 | NOT_RUN |

對每項分列 Java、Parser、H、R、processing、指南。EG 本體兩列在 PR #38 的 Parser 比對記 NOT_COVERED，可獨立比較 Java、H、R。兩份 IE 合金的設備為 SMELTERY，不能據此推論高級爐實際可加工。Java 常數 Materials.ENDER_ESSENCE 實際註冊為 END_ESSENCE。

### 附屬加工註冊

P 為本輪 processing-*.json，V 為本輪對應的 *.result.json。Probe 只列 IE 及 DynaTech 的物品欄位，另記四個載入 JAR 的 SHA。V 跳過 RECIPE_TYPE_REGISTRATION，不能代替 R。V 是整台設備的結果。若其他配方使整機 MISMATCH，查 onlyInCandidates、onlyInDump 及 P 的原列後才定位到目標，保留整機原判。

| P / V 原件定位 | 受支援的預期值 | 本輪 |
| --- | --- | --- |
| P.statics 的 SingularityConstructor.RECIPE_LIST · IE V 的 SINGULARITY_CONSTRUCTOR、INFINITY_CONSTRUCTOR | 3,000 鎂錠 → 1 鎂奇點，兩機共用累積表。速率及中斷進度不在此判定 | NOT_RUN |
| P.items 的 ENDER_DRAGON_DATA_CARD.fields.drops.weighted · IE V 的 MOB_SIMULATION_CHAMBER | MobData.java 157–161、MobDataCard.java 54–56。卡片對應 VOID_DUST、END_ESSENCE、minecraft:dragon_egg 各 1，權重比 1、0.25、0.000001，按 Validator 正規化。卡片是否實際消耗、發電成本與實際掉率不判定 | NOT_RUN |
| P.items 的 DYNATECH_GROWTH_CHAMBER 及 DYNATECH_GROWTH_CHAMBER_MARK_2 的 fields.recipes · DynaTech V 同 ID | ExoticGardenIntegrationListener.java 29–35、55–87。EG 啟用，食品發電機、採種機與兩代生長室都需在註冊完成事件中可用。候選為 ENDER_PLANT ×1 → ENDER_PLANT ×1 加 ENDER_ESSENCE ×1，預期註冊 ticks 分別 60、20。原始注入建構參數 30 不能直接當作最終欄位 | NOT_RUN |
| GEO 環境供給、GEO_QUARRY 抽選、植株成熟及採收、實際耗材交付、耗電、速度和機率 | EnderEssence.java、GeoQuarry.java、PlantsListener.java 與既有候選保留原判；註冊匯出無法證明執行 | NOT_COVERED |

### 回報規則

- MATCHED 僅用於版本與來源綁定正確、可讀且逐欄相符的受支援項目。記錄檔名、SHA、陣列位置或唯一鍵、實際值及 V 原始狀態 MATCH。
- MISMATCHED 用於具體不符，列預期與實際。完整受支援清單確定缺鍵、重複或錯 Provider 也屬差異。環境不符單列 MISMATCHED，保留 BINDING_FAIL，不向配方傳遞錯誤結論。
- NOT_COVERED 用於工具不支援、未提供的 Parser 層或無法讀取的欄位，附 P.failures、V 的 UNREADABLE、MISSING_IN_DUMP 等原文。先判斷是否真的缺註冊，不把匯出失敗當缺配方。
- NOT_RUN 用於尚未執行、缺本輪有效原件或受身分阻擋的比對。指南單列截圖與狀態，絕不補證註冊。任何錯誤保留現場，無自動重試。

## 固定輸入及本機交接

- [PR #38](https://github.com/GammaHH/OB-SF/pull/38) 固定 876bdb6dd8c8da92b766cabac5176adfcee39df4。來源為 BIO engine/Addon Forward、scripts/java/addon-processing-probe、scripts/java/sf5-registry、scripts/verify-addon-processing-probe.cjs。既有審查 ADDON-FWD-20261223。候選與 Validator 的檔案雜湊見 B。
- H 位於 D:\SF5-TestServer\plugins\ObsfSf5Registry\registry-2026-12-02T14-36-46.458601100Z-a5fac1fa-c4b2-4b0c-a1c5-3e0c95a3b8b6.json，SHA-256 f5d2c16270e97fa689f87cf5c0c037b11fef3d00db264c1393bd00095ea0fb31。來源提交與配方詳見 [[L10N-DELTA-01-配方證據]]、[[PR38-附屬譯名候選]]。
- 磁碟預檢與歷史核心 SHA、IE 和 DynaTech 候選 SHA 相符。核心描述為 5.0.0-UNOFFICIAL，Exporter 的 sf5Version 5.3.3 與 sf5Commit 是固定標記。以載入雜湊核身。根目錄 Slimefun-5.3.3.jar 的 SHA 為 f55657a8f6158957f301ff925c9f2481eef7d871712fbbbaa2687be29371b914，不要替換 plugins 裡的核心。EG 雜湊僅作本輪比對基準，歷史快照沒有附屬 JAR 雜湊，無法反推歷史版本。若 Paper 載入重映射副本造成雜湊不同，原樣保留失敗，不調整基準。
- 本文件為本機手動 SOP，未執行。工作樹 feat/p5-production-readiness，起始 a38c967f21aa5e937e2d5b3f86d3977e901da96d。未修改 P5 工作、正式 BIO、Preferred、Schema 或發布基準。冷啟動會有測試服正常日誌與存檔寫入。
- 下表列出靜態檔案指紋。外掛版本取自 JAR 描述，Paper 版本取自 version_history.json 和上次啟動日誌。ObsfAddonProbe.jar 為封存來源，其他外掛均在 plugins。冷啟動後另核對 latest.log 的實際啟用版本、R 的核心及 P.jarSha256 四鍵。

| JAR | 版本 | SHA-256 |
| --- | --- | --- |
| ChestTerminal-1.1.2.8.jar | 1.1.2.8 | 395d77e5b78ea389e3ed8b0cb7ea6f6b2e88c61dc8c0786de2e73703f65e12ca |
| DynaTech-1.0.3.9.jar | 1.0.3.9 | 6345697813a811945c422156d85234e815683e2aa052d969b2304407843b5764 |
| ExoticGarden-1.7.3.7.jar | 1.7.3.7 | f7df6cb957c547c22bac261d1ec4140adc7ec7f3f66e62f084b77f8345ef21b7 |
| ExtraGear-1.0.2.9.jar | 1.0.2.9 | 26faa04b48bfd8d938fbe09611ff6c12f5ef74915eb27a69c827e2f6400a9cb2 |
| FastMachines-1.0.4.jar | 1.0.4 | 517ba59b4873b10e20c61afdbbbe9ec37172dd721485e67ef44da745570be7f5 |
| FluffyMachines-1.22.2.9.jar | 1.22.2.9 | 2a1061d7a5f0c7c130a6461941c5dc993fbcd02785ee3d5f922cf7ff08d7fd18 |
| FoxyMachines-1.0.7.jar | 1.0.7 | 7ddd329a008f817e9c20a49d7b3f386659caf57cfce305265fd852c018d65247 |
| Galactifun-2.0.2.10.jar | 2.0.2.10 | b70b0cc369d941a686f7d8248c08be443104e1f2cccc557a4d357418727fd84b |
| GeneticChickengineering-1.0.5.jar | 1.0.5 | b7e01f4f13e12927607cdd411ad017a509d547106dc861ca96033f9c7623d272 |
| InfinityExpansion-1.1.3.10.jar | 1.1.3.10 | 52e426a6297aabcc019c23a1e05ae7477edd12cfb112da7c03d2688a9b3c121b |
| LiteXpansion-1.0.3.8.jar | 1.0.3.8 | df2177bf1ec45b42950660fd3e3a7e8d76fd48324e36487536fdbb733d5e0428 |
| LuckyBlocks-1.0.2.8.jar | 1.0.2.8 | 34542b38a31f6d2c8cea4dc094f279d20a0adca0c02e950caab21533b85bbb4d |
| MissileWarfare-2.0.2.8.jar | 2.0.2.8 | 7b67a1c5b1f5137f0d84cb2c302257f224432118322107815bc775604045dad0 |
| Networks-1.0.2.9.jar | 1.0.2.9 | c8aedbfc6df5b80a613532253bf0c4cc81dfa55bba901183b7a6748291cfd26e |
| ObsfFurnaceProof.jar | 1.0 | 40464313d68d4c240f8ffefee8639e21122a75b3ab80e3ef5598db006dd30db4 |
| ObsfSf5Registry.jar | 1.0 | bf70869eebf0ea340b4a66826ea70e91ac718c90c590314a4907e2b6341720d1 |
| SensibleToolbox-1.0.3.9.jar | 1.0.3.9 | 09d190509d87614312dc5432a66dfaf270194276cafc6f5db80de82e8749e9a9 |
| SimpleUtils-1.0.5.jar | 1.0.5 | 310be45751ca4f429cb86113a0990364ea4c9fa0c166d34f822b99dd99e40791 |
| Slimefun-5.0.0-UNOFFICIAL.jar | 5.0.0-UNOFFICIAL | 5dca3ca6f1bc4995ed1518a8caf22da73280e6dd8ff3b4ed0ff345d4b45ff261 |
| SlimefunAdvancements-1.0.1.12.jar | 1.0.1.12 | 9cfe9c5dc7af9d2d7d61c49164cfcc4c7d2d6f3902b7973cf276890c8aa29e01 |
| SlimeTinker-1.1.3.2.14.jar | 1.1.3.2.14 | c3107bf8cfd448dfc168d71dbd71712839ff6f8bd2f8a7dbd1e1cd8fb4b730ea |
| SMG-1.0.3.jar | 1.0.3 | a7654bced661622ade487c6b595d77bb1281044775bd1539ab0ecabe1b675787 |
| SoulJars-1.1.8.jar | 1.1.8 | 431d317f6105de5293e5867993688a62e9dc2117e86afed86aea858703a2fbd9 |
| Supreme-1.0.5.jar | 1.0.5 | b7c4086f8e79e43b3b54e43e29c725aaa7715e22f2b35d28cc9cf771fc97be3c |
| ObsfAddonProbe.jar | 1.0 | 7a49e83bac9fce8df0b71f2b0acab8bf5edcd7b072b1c9c0572866dc6a8dede5 |
| paper.jar | 26.1.2-74-e4e17fc | 1d70b1dab9cf4a6de615209a536f3a45a2186240253c428213ce2188ab95e5f7 |
