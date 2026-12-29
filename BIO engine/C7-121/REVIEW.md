# C7 1.2.1｜離線實作定向整改 1

供 HH 轉交原獨立 Reviewer 做差異複審。凍結基準 C7-R3 的 SHA256SUMS.txt 為 5CAF12FC2BE5919E070F0D1DE720C25569144F6368D749FD34F9F7D2F8ADDC52。新交付是獨立複本，未改原候選，未改契約或擴充六型名單。

## 差異與驗收入口

|條目|修改與測試|
|---|---|
|J-01|Pins、sites.txt、Weave 釘選三個 BlockStorage 入口 0、搬移內呼叫 24、四參數轉呼叫 34。Bridge.bulk 只認同位置的一次性直接委派，未授權整包覆寫一律讓舊代失效，即使前後電量相同。FixTests.storage 經插樁後方法投影測抵銷、改／清 id、搬移與刪除。|
|J-02|Bridge.delete 收到未取消事件先記 HOLD REMOVED，保留舊代直至提交。FixTests.removal 對照取消、沒有下一步、額外一步及遲來的舊代刪除。|
|J-03、K1、K2|方法有獨立 long 區域變數；入口配號，mark、power、check、caught 和正常及例外 leave 都帶回同一 handle。舊 session 與停用入口分流。移除 returns，橋接自身故障與呼叫點失敗分別保護，fixtureClean 另驗全域故障。ProbeTest 只替手工單元測試保存回傳值。PairTests 各案例使用獨立 JVM。|
|J-04、K4|T12 使用可驗證的 EARLY 常數替換，另以小型 JVM 方法經 Weave.adapt 測站點不符、缺失與無法到達，另經 stage 測整體覆蓋。T13 每個負例使用有效位置與參數，要求 machine 原因。另測 held、兩種歸因、派工重用、重複登記、刪除、零時鐘、故障重開與跨停用返回。|
|J-05|釘選 set/add/remove 內部 handler 81／89／88。FixTests.caught 讓外部相依在提交後拋錯，保留 COMMIT 與序號，另記 HOLD CAUGHT。|

## C04 交付前差異檢查

- F1-01　Weave 先排橋接保護，再放原始例外表，最後才是方法異常出口。PairTests 在三種實際轉換後方法的投影中，將原 try 內指定的 mark 替成拋出 LinkageError 的測試呼叫，比對未插樁值並要求全域故障。
- F1-02、04　不推測 Config 內的 id。未授權整包覆寫保守失效，測新 id、缺 id、同額覆寫、錯位置、沒有委派及重複委派。在同一座標重新登記後才接受新代。
- F1-03、05　缺失／不可達控制走實際 adapt，另測變動的站點表、handler、漏轉方法、開關與根入口。整體類別變更測試保留有效 class 結構。
- F1-06　離線橋接以 StackWalker 核對上一個方法是否仍在外層呼叫鏈，比較類別同一性、方法、描述及深度；錯誤進入即故障。ProbeTest 是手工框的測試驅動，手工框沒有實際巢狀 JVM 方法，故僅用 handle 配對。正式投影不依賴 ProbeTest。額外成本未量測，不能直接啟用於真機。

## 證據

- evidence/suite.out 為 T1～T14 與補充斷言輸出。evidence/pair-*.out 為獨立負控，stack 的深度受 JVM 影響。K2 另以缺失呼叫目標驗證呼叫點保護的返回與原例外同一性，並注入 ThreadLocal 讀取與清理失敗。堆疊壓力測試不代表任何資源耗盡情形都能恢復。
- MUTATIONS.md 列出各變異預期與實際失敗。changes.json 依序為代號、替換前、替換後、預期訊息、測試與目標類別，後兩欄預設為 Suite 與 Bridge。逐次變更一條，重新編譯及更新測試橋接釘選。編譯錯誤、逾時、其他例外不算命中。僅涵蓋本輪定向項目。
- Java 25 離線實作使用原類別轉換與替身控制流投影，真實遊戲沒有執行。未重跑獨立 Reviewer 的全量變異集。事實清單未設上限，物料站點 60、86、114 只有釘選，沒有觀測。K3 鎖策略未修改，停用時仍競爭，鎖內成本已上升，見下節。真實 Bukkit 快照、UI 排程、實際 P5 動態載入、完整封存、調節器歸帳、物料驗證器、實服 UAT、遠端 CI 均未執行。held 固定為 true。


## C04 附條件接受與限制

C04 審查的 SOURCE.sha256 摘要為 D155453C6E8A87726001DA2193F8C0FF45F5974D4486D812AD20497FAAF20673。F1-01～06 在該離線範圍關閉。其後 src 僅修改 FixTests 與 PairTests。重播腳本、變異清單與證據隨測試更新。交叉審查不替代獨立驗收。

- C1　為讓漏 leave 在下一個 Hook 即 FAULT，enter、storage、bulk 在全域鎖內走訪呼叫堆疊。C04 方向性粗測每執行緒每機一步，單執行緒、額外深度 0 從 3.5 增至 36.8 µs，四執行緒、額外深度 150 從 11.4 增至 704.6 µs。機器負載未控制。堆疊壓力複驗 25 秒僅完成解譯 1 輪、混合 10 輪，全數故障且不乾淨，樣本遠少於先前 2065 輪。真機前必測 P-8，通過前禁止啟用。
- C2、C3　missingParent 在輔助方法漏 leave，再由另一呼叫者進入更深的 Hook。root、rootReg 保留有效外框，以更深層入口獨立驗根框限制。C4　ProbeTest 清除 origin，手工案例沒有驗證堆疊比對。
- 前一輪定向變異 49/53 符合預期。搬移目標被後續整包寫入遮住，新增單獨測試。兩個根框限制被等深檢查遮住，改如上述。刪除 missing site 檢查後，T12 因收到後備站點錯誤 TickerTask.probe()V@4 而失敗，變異對照記錄實際訊息，正向套件仍要求原原因。調整後 53/53，再加入 C2。各項首個失敗與呼叫鏈見 evidence/negative。

## 離線重播

Windows x64、PowerShell 7、Temurin 25.0.5.1、Python 3.12。四個 JAR 的檔名與 SHA-256 在 Replay.ps1，不隨包散布。將副本放在同一 Inputs 目錄，JAVA_HOME 指向 JDK 25，兩個輸出目錄必須是新目錄。先核對 ZIP 外部雜湊與 SHA256SUMS.txt，再執行下列命令。

~~~powershell
./Replay.ps1 -Jdk $env:JAVA_HOME -Inputs ./Inputs -Output ./Run
python.exe -I -B -X utf8 ./Mutation.py $env:JAVA_HOME ./Run ./Mutants
~~~

Replay 逐列比較 suite.out，另查各配對測試的 PASS 訊號。Mutation 使用上一步的編譯結果與輸入複本；保留每個變異的 stdout、stderr 和結果，執行前預留約 1 GB。請勿把生成的 JAR 副本另行散布。
