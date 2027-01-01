**目前狀態見 [CLOSURE.md](CLOSURE.md)。Claude REQUEST_CHANGES。無座標失配仍有假覆蓋，禁止生存驗收。下方為前版紀錄或待放行程序。**

# R2 暫停放行

未獲授權不得啟服。待修復及 Γ 放行後，先在已追蹤機器比對單擊、Shift、快捷鍵、拖曳、同拍關閉、重開與雙人共用。無座標機器須有 topIdentity=INVENTORY_REFERENCE 且 top 對應唯一方塊，否則整場 HOLD。尤其不可採用 NO_TRACKED_REFERENCE 且缺 menu 快照的覆蓋數。另測加工途中右鍵查看可能中斷關聯。這項人工檢查不能取代離線修復。

# Γ 測試服操作單｜待放行

本包只供隔離測試。尚未部署。核准後才可執行下列安裝、啟動及還原。請在沒有其他玩家的專用副本操作，因為探針會記錄所有互動者的匿名代號、精確方塊座標、手持物品及短時間內的整個背包與容器。不要把原始紀錄上傳到公共服務。

## 最小操作

1. 完整解壓至獨立資料夾。先用下方 PowerShell 核對 SHA-256。確認目標是 SlimeFun5 的已授權測試副本。停服，備份整個測試副本、插件、設定、資料與世界，記下備份位置與雜湊。若已有同名 JAR 或資料目錄，先停止，避免覆寫。確認沒有其他 Java Agent 或舊探針干預，保留原啟動參數。先做無 Probe 基線。
2. 停服後，僅將包根目錄 PassiveDiscovery.jar 複製到該副本 plugins。確認各 JAR 只有一份，且實體檔與插件資料目錄符合 seal.cjs 清單。先依下節封存 profile。正常開服一次，核對 Paper 26.1.2 build 74、Slimefun 與五個附屬啟用版本，確認 PassiveDiscovery 啟用及 plugins/PassiveDiscovery 下產生新 UUID.jsonl。若出現類別錯誤、例外、遊戲異常或明顯延遲，立即正常停服，保留紀錄。不要用 reload。
3. Γ 進生存模式自由操作，不需指令或清單。接觸機器、打開容器有助於取得可定位的槽位。為降低遺失風險，分場收集。每場最多 72,000 排程拍、50,000 列有效負載或 64 MiB。正常 stop，等程序退出，保留原始檔，逐場執行離線重播。若 daemon 來不及寫 END，該場不可用，保留殘檔。
4. 停用時停服，將已核對雜湊的候選 JAR 移出 plugins。移除時將該次產生的資料目錄完整封存到伺服器外。核對原始清單再還原乾淨備份至新位置，保留異常副本。用原參數啟動，確認插件列表、世界、配方、庫存、電量及設定回到基線，確認不再產生新 session。

### 核對解壓包

在解壓根目錄開 PowerShell 7。若任何檔案不符即停止。

~~~powershell
$ErrorActionPreference = 'Stop'
$root = (Get-Location).Path
foreach ($row in (Import-Csv -LiteralPath (Join-Path $root 'SHA256.csv'))) {
    $path = [IO.Path]::GetFullPath((Join-Path $root $row.File))
    if (!$path.StartsWith($root + '\', [StringComparison]::OrdinalIgnoreCase) -or
        (Get-FileHash -LiteralPath $path).Hash -ne $row.Hash) { throw $row.File }
}
~~~

### R1 來源釘選與場次封存

以下僅供 Γ 放行後使用。開服前在解壓根目錄執行。選測試副本的 plugins 資料夾，輸出位置放在伺服器外，另行保管 profile 的 SHA-256。不要在分析時從待驗檔自行產生信任值。

~~~powershell
$ErrorActionPreference = 'Stop'
$node = (Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
$plugins = (Get-Item -LiteralPath (Read-Host '測試副本 plugins 絕對路徑')).FullName
$scriptPath = (Get-Item -LiteralPath '.\BIO engine\P6-R\passive\seal.cjs').FullName
$profile = Join-Path (Get-Location) ('profile-' + (Get-Date -Format yyyyMMdd-HHmmss-ffff) + '.json')
$code = $null
$done = $false
$p = Start-Process -FilePath $node -ArgumentList ('"'+$scriptPath+'" "'+$plugins+'" "'+$profile+'"') -Wait -PassThru -NoNewWindow -RedirectStandardOutput "$profile.stdout.log" -RedirectStandardError "$profile.stderr.log"
$done = $p.HasExited
if (!$done) { throw '未完成' }
$code = $p.ExitCode
if ($code -ne 0 -or (Get-FileHash $profile).Hash -ne (Get-Content "$profile.stdout.log" -First 1)) { throw '基準建立失敗' }
Get-FileHash $profile
~~~

正常停服後立即從可信的原測試副本封存該場 UUID.jsonl 和同名 UUID.jsonl.seal.json。用 Get-FileHash 將兩者的 SHA-256、場次 UUID 和事前 profile 雜湊另存受控清冊。核對清冊才可交付重播。缺收據或未保管外部釘選值時 HOLD。線上重映射類別、記憶體設定、場次中改後復原、封存前同時更改紀錄與收據均非本機雜湊能證明。

### 重播單場

仍在解壓根目錄，輸入已封存的單一 JSONL 絕對路徑。只產生新報告。Node.js 24。若原始紀錄缺尾、位元組不合、跳號、斷鏈或 lost 非零，停在拒收狀態。GAP 會切斷前後推論。partial 代表限制或缺口，不能認定完整覆蓋。

~~~powershell
$ErrorActionPreference = 'Stop'
$node = (Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
$source = (Get-Item -LiteralPath (Read-Host 'JSONL 絕對路徑')).FullName
$profile = (Get-Item -LiteralPath (Read-Host '事前 profile 絕對路徑')).FullName
$sourcePin = (Read-Host '事前 profile SHA-256').Trim().ToLowerInvariant()
$pin = (Read-Host '封存的 seal SHA-256').Trim().ToLowerInvariant()
if ($sourcePin -notmatch '^[a-f0-9]{64}$' -or $pin -notmatch '^[a-f0-9]{64}$') {throw '釘選值格式錯誤'}
$tool = (Get-Item -LiteralPath '.\BIO engine\P6-R\passive\replay.cjs').FullName
$base = Join-Path (Get-Location) ('report-' + (Get-Date -Format yyyyMMdd-HHmmss-ffff))
$report = "$base.json"
if (Test-Path -LiteralPath $report) { throw '已有報告' }
$code = $null
$done = $false
$p = Start-Process -FilePath $node -ArgumentList ('"' + $tool + '" "' + $source + '" "' + $report + '" "' + $profile + '" ' + $sourcePin + ' ' + $pin) -Wait -PassThru -NoNewWindow -RedirectStandardOutput "$base.stdout.log" -RedirectStandardError "$base.stderr.log"
$done = $p.HasExited
if (!$done) { throw '未完成' }
$code = $p.ExitCode
if ($code -ne 0) { throw (Get-Content -LiteralPath "$base.stderr.log" -Raw) }
$result = Get-Content -LiteralPath $report -Raw | ConvertFrom-Json -AsHashtable
if ($result.rawSHA256 -ne (Get-FileHash -LiteralPath $source).Hash) { throw '來源不符' }
$result['session']
$result['partial']
$result['stopReason']
$result['coverage']
$report
~~~

## 驗收情境與證據

- 自由探索與可重現對照分場。每次保留副本識別、Paper 與插件版本、JAR/設定雜湊、時間、session、原始行號、scope、generation、操作順序、前後槽位、環境、已知輸入和預期。記錄取消、中斷、重啟、缺料、缺電、滿載、同座標換機、損耗、部分交付、副產物與催化物。參考同包 RUNTIME-UAT-MATRIX.md。隨機結果需多次獨立觀察。
- 同時啟動兩台相同機器。做空白等待、手動搬物、漏斗及 Networks 無加工移轉。比較相同物品跨容器前後總量。虛擬網路與不可見搬運一律保持 AMBIGUOUS。已知正常轉換另做對照。對照僅可產生候選。不得將投影直接寫入正式庫。
- 無 Probe 與有 Probe 採相同乾淨副本、JVM、玩家、機器數、輸入、暖機和操作順序。每組暖機 5 分鐘，觀察 10 分鐘，至少三對，交替先後。用相同 Paper/spark 指標取得 TPS 與 MSPT，每分鐘同時點取樣，記錄中位與峰值。用 Windows 效能監視器對同一 Java 程序記錄 CPU 使用率、Working Set、IO Write Bytes/sec 與磁碟實際寫入計數，積分速率並單列 JSONL 最終位元組。METRIC 每 200 拍記 JVM 累計 CPU 奈秒、heap 已用量、TPS、MSPT 及已處理位元組，僅供輔助，heap 不等於 RAM。未取得資料填 NOT_RUN。報告兩組原值和差值，門檻由 Γ 決定。
- 檢查事件取消、掉落、庫存、電量、產量及遊戲行為有無差異，任何不可解釋差異停止放行。不得以零退出碼、靜態比對或單次操作認定實服通過。
