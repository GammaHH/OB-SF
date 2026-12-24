# R3 最小操作手冊（待原審查者複審，禁止啟動）

僅使用已按版本清冊組裝的 r3 目錄。先核對外部 ZIP 與清冊 SHA-256，在 r3 開 PowerShell 7。核准前不執行下列命令。兩輪目標 A freezer-false、B freezer-true，各自建立新清冊，不擴項。

1. 依獨立核准的安裝記錄逐一核對 Paper、所有 plugin JAR、Slimefun-5.0.0-UNOFFICIAL.jar、SF5 的 plugins/Slimefun 直屬 YAML 和版本。開服前另存預期摘要，停服後保留同一份唯讀伺服器檔案供比對。檔案漂移、重映射雜湊不同或額外插件均停止，勿以新觀測回填。缺獨立清冊標 NOT VERIFIED。PRESTART_FILES_MATCH 僅確認檔案與插件摘要集合，仍需人工核對插件名稱、版本、啟用狀態及實際生效設定。
2. 載入區不得預放全部受監控機器。一次只運作一台受監控 production 機器，測完立即拆除或確認所在區塊卸載。空轉也會記錄。20 TPS、ticker delay 10、每次兩事件時，每台約 240 events/min，僅容量估算，非實測。
3. 每組前後匯出，逐測項填 Sequence.csv。必填實際首尾 sequence、session、capture、前後 used / remaining。達 45,000 或剩餘 ≤5,000 立刻匯出並 stop。50,000 或 truncated 拒收。不得拼接累積包。
4. 洗礦先充滿電並保持供電穩定。單次 execution 內 thread 必須一致，跨 tick 可變。缺電且已 isFinished 只有同 operation、低電量不變、庫存和狀態不變才可等待。最後須有唯一 active → inactive、正確耗電和交付。供電恢復原因、耗時與真實加工仍待人工核對。三階 8/4/0 ticks 留 REVIEW，砂轉鹽 NOT RUN。
5. STRUCTURAL_ONLY 僅結構。REGISTRATION_VERIFIED 只適用已獨立核實的註冊。RUNTIME_VERIFIED 須另驗完整實機證據。SALT_REVIEW_CANDIDATE 不代表以上任一正式放行。

## HH SOP 草案 ｜ 只在 dot 放行及 HH 授權後

使用單獨受控的 Paper MC 26.1.2、JDK 25、鎖定 SF5，禁止正式服。解壓至新短路徑。停服備份世界、設定及所有 plugins，把舊 exporter 移至備份區。只安裝 build-r/ObsfSf5Registry.jar，agent 與 hooks 留在 build-r。保存部署前伺服器、設定、插件 SHA 和版本。確認三階設定與批次一致。以下命令為放行後用，不能在複審階段啟動。

~~~powershell
$ErrorActionPreference='Stop'
$lock=Get-Content release.json -Raw|ConvertFrom-Json -AsHashtable
foreach($file in $lock.sources.Keys){
 $text=[IO.File]::ReadAllText((Resolve-Path -LiteralPath $file).Path).Replace("`r`n","`n")
 $actual=[Convert]::ToHexString([Security.Cryptography.SHA256]::HashData([Text.Encoding]::UTF8.GetBytes($text)))
 if($actual -ne $lock.sources[$file]){throw $file}
}
foreach($file in $lock.artifacts.Keys){
 if((Get-FileHash -LiteralPath $file).Hash -ne $lock.artifacts[$file]){throw $file}
}
$node=(Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
$java=(Resolve-Path (Read-Host 'JDK 25 java.exe')).Path
$server=(Resolve-Path (Read-Host 'HH 已授權隔離伺服器路徑')).Path
$pins=Get-Content pins.json -Raw | ConvertFrom-Json
if((Get-FileHash "$server/plugins/ObsfSf5Registry.jar").Hash -ne $pins.exporterSha256){throw 'exporter'}
$batch=Read-Host 'freezer-false 或 freezer-true'
if($batch -notin 'freezer-false','freezer-true'){throw 'context'}
$sessionDir=Join-Path $PWD ([guid]::NewGuid().ToString())
$expected="$sessionDir.prestart.json"
$global:LASTEXITCODE=$null
$approvedHash=& $node environment.cjs $server $batch $expected
if($LASTEXITCODE -ne 0 -or $approvedHash -cnotmatch '^[0-9a-f]{64}$'){throw 'inventory'}
Get-Content -LiteralPath $expected
Write-Output $approvedHash
if((Read-Host '核對核准插件、Paper、SF5 設定並另存開服前摘要，輸入 APPROVED') -cne 'APPROVED'){throw 'pending'}
$inventory="$sessionDir.inventory.csv"
Get-ChildItem "$server/paper.jar","$server/plugins/*.jar","$server/plugins/Slimefun/*.yml" -File | Get-FileHash | Export-Csv $inventory -NoTypeInformation
$code=$null
$global:LASTEXITCODE=$null
& $node '../run-sf5-runtime-probe.cjs' "--java=$java" "--server-root=$server" "--agent-dir=$((Resolve-Path build-r).Path)" "--sf5-sha256=$($pins.jarSha256)" "--context=$batch" '--capture-scope=p4-targets' "--output=$sessionDir"
$done=$?
if($done){$code=$LASTEXITCODE}
if(!$done -or $code -ne 0){throw $sessionDir}
Get-Content "$sessionDir/process.json"
~~~

Done 後先輸入 obsfsf5registry，記錄 session、capture、manifestSha256、used、remaining。各組前後同樣匯出，切斷物流，記 world/座標、epoch、投入前後與完成事件、有效配置。一次只測一台，隔離其他載入中設備。使用量達 45000、餘量 ≤5000 立刻匯出後 stop。切勿把截斷資料當完整樣本。保留有效包，只補缺失或失敗項。

- A，freezer-false。S 三階洗礦各先空轉再砂 1，19 槽扣一、24/25 鹽 +1，同 operation、耗電與 floor(4/speed)。礦粉 8/4/0 保持 REVIEW。F 一階岩漿桶，核黑曜石與空桶各 +1。G 金粉 → 4K 三階，無電負例後供電，反向碎錠 4K → 金粉，設定 16/8/2 與 6。B 兩階電動冶煉機銅粉、銅錠各一，先缺錫再補一錫粉，核青銅。O 三階各分開測 SIFTED_ORE → CRUSHED_ORE 和 CRUSHED_ORE → PULVERIZED_ORE，空轉控制。R6 只檢查純鎖鍊甲 lookup，實際操作另依 R6 放行。最後匯出再 stop。
- B，停服確認設定後 freezer-true。冷凍 II/III 各 8 冰無消耗無產出，補至 9，核 −9 和 packed ice +1。不要重跑已見證的水桶或其他高階岩漿。兩次為操作目標。
- 故障時保留所有原檔，核摘要、設定、容量、JDK、transform 與 process.json，停服復原並核對備份。不得跨 capture 湊資料。

每包停服後在同一 PowerShell 操作。先按控制台值驗摘要，核對生成的 inventory 和 settings 與原始設定、版本及核准配置，不能僅信自報。

~~~powershell
$bundle=(Resolve-Path (Read-Host '本輪 bundle 絕對目錄')).Path
$digest=(Read-Host '控制台 manifestSha256').Trim().ToLower()
$dest=Join-Path $sessionDir ([guid]::NewGuid().ToString())
$exit=$null
$approvedHash=(Read-Host '輸入開服前獨立保存的 SHA-256').Trim().ToLowerInvariant()
if($approvedHash -notmatch '^[a-f0-9]{64}$'){throw 'missing independent pin'}
$global:LASTEXITCODE=$null
& $node pin.cjs $bundle $digest "$server/paper.jar" $batch "$dest.pin.json" $expected $approvedHash
$complete=$?
if($complete){$exit=$LASTEXITCODE}
if(!$complete -or $exit -ne 0){throw 'pin failure'}
$pin=Get-Content "$dest.pin.json" -Raw | ConvertFrom-Json
if($pin.environment.status -ne 'PRESTART_FILES_MATCH'){throw 'NOT VERIFIED'}
$pin
if((Read-Host '已逐項核對 inventory 與有效設定，輸入 REVIEW') -cne 'REVIEW'){throw 'inventory pending'}
$exit=$null
$p=Start-Process -FilePath $node -ArgumentList @('review.cjs',('"{0}"' -f $bundle),('"{0}.pin.json"' -f $dest),('"{0}.json"' -f $dest),('"{0}"' -f $expected),$approvedHash,('"{0}/paper.jar"' -f $server)) -Wait -PassThru -NoNewWindow -RedirectStandardOutput "$dest.out" -RedirectStandardError "$dest.err"
if($p.HasExited){$exit=$p.ExitCode}
"completed=$($p.HasExited) exit=$exit" | Set-Content "$dest.receipt"
Get-Content "$dest.out","$dest.err"
if($exit -ne 2){throw 'review failed'}
(Get-Content "$dest.json" -Raw | ConvertFrom-Json -Depth 100).targets | Format-Table id,machine,state
~~~

review 退出 1 為失敗，2 僅供複核，沒有自動加工 PASS。逐列補 selection、用料、入庫、operation、耗電、設定與 elapsed、負例及原始證據引用。未見直接選方標推定，任何缺漏維持 NOT VERIFIED。
