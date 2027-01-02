**現行判定見 [R3.md](R3.md) 與 CHECKPOINT.md。以下保留 R2 歷史與待放行程序。真人 UAT 仍 HOLD。**
# Overnight R2 Closure｜REQUEST_CHANGES_WITH_REMAINING_FINDINGS

## 裁定

唯一追加整改已用完。缺失、僅初始、過期及完全相同的選單快照不再讓重疊物料邊計入成功。原始事件保留。沒有物料變動的中間 tick 不否決整筆加工。對未定位的手動事件，若選單與機器快照前後不完全一致，仍可能錯計。Claude 複審拒絕放行，主控重現。禁止據此進行生存驗收或採用候選入庫。

在本目錄用 Node 24 跑 node closure.test.cjs。different 在 9a9e062 是行為紀錄，預期值 1 代表仍有缺陷，不得算通過。將該案例的成功機器、配方及刪方候選上限全部設為 0，第一項即失敗。選單取樣晚於機器，before 不同而 after 相同，或帶額外槽位，均不足以排除同一台機器。後續需要獨立身分證據及不同機器正控制，待授權。未直接使用過往違規反編譯結論，本輪未執行反編譯。

## 建置與證據

PowerShell 7 在本目錄執行 ./Build.ps1 -Server <測試副本根目錄> -Jdk <JDK25根目錄>。來源清冊 SHA-256 F3D08928486FDDCB12610B4A349BE70DB699EEC9C74BA64440F32506E36C105C。受測 PassiveDiscovery.jar SHA-256 54E75916B1DDB80A9DDE18CC164287ED26CEB63165297C77D7EE1E850B565FD1。原 16 件對照見 R2-MATRIX.md。以 R1 和本版重播獨立替身生成的 7 條 GUI／耗電軌跡，兩條 GUI 錯計歸零，連續 2、3、20 次耗電均恢復跨拍佐證。保留 0、1 次對照。原回歸含 1704 產量、246 共用 ID、299 隨機、數量增減、刪方、搬運、超載、來源與跨段控制。

|項目|裁定及範圍|
|---|---|
|B1|離線 PASS，跨拍耗電與未追蹤擁有者控制|
|B2|讀碼 PASS，同座標重建實測待驗|
|B3|離線 PASS，正常停服封存重播 PASS，異常停機未測|
|B4|讀碼 PASS，巢狀事件未實測|
|B5|離線 PASS，序號及 Tick|
|B6|PASS，預先封存來源與實測紀錄相符，不證明記憶體設定|
|B7|PARTIAL，僅空服比較|
|B8|離線 PASS，能源歸因 UNKNOWN|
|B9|PASS，模擬與實機分列|
|C01、C05、C06|離線 PASS，沿用原控制並以本版回歸|
|C02、C03|PARTIAL，實際註冊與封存確認，玩家操作未測|
|C04|FAIL，失配快照仍會錯計|
|C07|PARTIAL，隔離安裝、移除、還原與空服量測完成|
|C08|FAIL，新增失配反例未過|

## 實機觀測

Paper 26.1.2 build 74、JDK 25、Slimefun 5.0.0-UNOFFICIAL。隔離新世界、登入驗證、空白名單、只綁 loopback。五插件及主插件以外未載入原服其他插件。原服世界及設定只備份，不複用私人資料。Paper 列出 16 筆 MONITOR 註冊。無玩家，只有 BEGIN、三筆 METRIC、END，lost 和 gaps 均零，實際互動與加工為 NOT RUN。

|附屬|註冊數|待人工核對|
|---|---:|---|
|ExoticGarden|264|成長、掉落與加工|
|Supreme|510|自訂機器與供能|
|Networks|64|跨容器與無事件移動|
|InfinityExpansion|146|長加工與副產物|
|DynaTech|123|非標準加工與實體|

同一初始化世界的兩個副本各量測一次。Done 後等待 6 秒，再取 30 秒程序差值。TPS 和 MSPT 為 Paper 一分鐘欄位，含啟動，RAM 為終點工作集。寫入為 Windows 程序 I/O，含非磁碟寫入。空服數據不足以判定玩家負載或效能提升。

|組別|TPS|平均 MSPT|CPU 秒|RAM bytes|寫入 bytes|
|---|---:|---:|---:|---:|---:|
|無 Probe|20.1|0.6|14.1875|2330697728|382826|
|有 Probe|20.1|0.5|13.21875|2329640960|383401|

首次無 Probe 冷啟動停服有 Slimefun BackupService.addDirectory NPE。保留異常，不依賴該備份。暖啟動對照及移除後停止未重現。停服移出 JAR 和資料夾後成功重啟，復原 JAR 並核對 SHA。保留已驗證部署副本及外部備份，未動原服。生存 UAT 見 UAT.md，仍 HOLD。
