# MET-I1-AUTOCRAFT-TIMING-01 ｜ 2026-12-30

**PASS，限三條配方及指定隔離環境**。單一寫入工作樹 D:\OB-SF-AutoTiming，codex/met-i1-autocraft-timing-01，基底 0c3f15830da9fb47c067500dc72cd01d7b57a1ca。原始紀錄目錄為工作樹下的 開發資料/MET-I1-AUTOCRAFT-TIMING-01。這是取證工具，不會回寫 BIO 或更新 P5。

## 版本及機制

- 測試服 D:\SF5-TestServer。Slimefun v5.3.3 在地化重包，部署檔 plugins/Slimefun-5.0.0-UNOFFICIAL.jar，SHA-256 5DCA3CA6F1BC4995ED1518A8CAF22DA73280E6DD8FF3B4ED0FF345D4B45FF261。來源對照依 Build-Sf5FurnaceProof.ps1、啟動參數及版本鎖，未宣稱重包與上游逐位相同。Paper 26.1.2 build 74，manifest 僅列 e4e17fc，完整 Paper 啟動與執行 JAR 雜湊見 versions.json。
- [EnhancedAutoCrafter L29](https://github.com/Slimefun5/Slimefun5/blob/3d284a62778991708f69274e4830c464e4aa8589/core/src/main/java/io/github/thebusybiscuit/slimefun5/implementation/items/autocrafters/EnhancedAutoCrafter.java#L29) 限定強化工作台類型。[AbstractAutoCrafter L167–190](https://github.com/Slimefun5/Slimefun5/blob/3d284a62778991708f69274e4830c464e4aa8589/core/src/main/java/io/github/thebusybiscuit/slimefun5/implementation/items/autocrafters/AbstractAutoCrafter.java#L167-L190) 同步排程每次最多嘗試一批，啟用且電量充足才查下方容器。L420–454 先查空槽再比對全部材料，成功才扣電。滿箱即使已有同類可堆疊也會被空槽檢查擋下。此為源碼預期。製作電動熔爐時，熔爐只是輸入，不會啟動熔煉計時。
- 本機 config.yml L185–191 啟用 ticker，間隔 10 MC tick。實驗副本明設相同間隔，其餘以全新設定為主，要求停用更新、統計與備份。啟動日誌顯示 Slimefun 遷移把 metrics-service 改回 true，bStats 全域 enabled 仍為 false，未核實網路流量。理想 20 TPS 下 1 SF 週期為 0.5 秒。首次產出取決於投料到下一次有效排程的等待。穩態若每次成功則間隔一個 SF 週期。延遲、停機或資源不足會改變牆鐘結果。16 J/成功批次不能當作固定 J/s。維持 BIO tick、energy 未定。

## 證據界線

R4-secondary.json 源自 live.json，session 647bdce0-262d-4ea8-9d1f-a658f5a41269，舊 R4 鎖定 JAR ba24c1eb2a5b148c4387457fa4dcfc710e48b0a9281cf5868715a3fa8807c4fc。MC 101、110、120 的布料為 0、8、16，羊毛為 2、1、0，電量為 64、48、32 J。兩次成功各 16 J，一個間隔 10 MC tick。第一張快照到首批相差 9 MC tick，未記投料瞬間或單調時鐘，無法認定首批實際延遲。原始檔與雜湊保存在原位置及 versions.json。

routes.json 固定 P5 稽核中 210 條強化自動合成路線。samples-p5.json 保留三種產物的人工及自動路線，僅測 ENHANCED_AUTO_CRAFTER。現版已完成 3/210，只有三條實測，其餘 207 條只可引用同一設備排程機制，仍須考慮選方、配方有效性、材料匹配、容器餘量、剩餘物及負載。

|樣本|投料相位（MC tick）|批產量|實測|
|---|---|---|---|
|ELECTRIC_FURNACE|0 至 9|1|PASS|
|CLOTH|0、3、6、9|8|PASS|
|ELECTRIC_MOTOR|0、3、6、9|1|PASS|
|電動熔爐負控|缺熔爐、僅 15 J、填滿全部箱格，各等 55 MC tick 再解除|1|PASS|

## 重現

Java 25、Node 24、PowerShell 7，在上述工作樹根目錄執行。不要把插件放到原伺服器。維持 R4 資源檢查，可用記憶體至少 8192 MiB、磁碟至少 10 GiB、無其他 Java、25753 未使用、至少 4 個邏輯處理器。使用既有已接受的 EULA，僅複製執行依賴，不複製世界或玩家資料。每次建新目錄，綁定 127.0.0.1 並開白名單，完成後自動停止。

```powershell
Set-Location D:\OB-SF-AutoTiming
$node = 'D:\MET-I1-0101-evidence\node_modules\node-win-x64\bin\node.exe'
& '.\BIO engine\SF5-MET\autocraft\Run.ps1' -Node $node -JavaHome 'C:\Program Files\Eclipse Adoptium\jdk-25.0.5.10002-hotspot'
```

以布料成功扣電的觀察 tick 為相位零點，不直接呼叫 craft。每條線投 8 批用料，每 MC tick 取一次容器、電量與 System.nanoTime。起始 64 J，歸零後另記補電事件。首批從投料或解除負控到首次觀測產出，穩態取相鄰產出差。採樣解析度為一個 MC tick，沒有量到回呼內部耗時。fixture.json 留在新 lab，另存分析輸出、啟動參數、雜湊與分流日誌。驗收須檢查正常 144 批及負控恢復 24 批、所有扣電與材料、相位及間隔分布、伺服器日誌與乾淨關機。偏離預期的時間仍保留供分析。

## 前次準備紀錄（已解除阻塞）

首次準備 properties 腳本有多餘右括號，修正後編譯、打包、設定產生成功。lab-20261230210919712-guard.json 記錄可用 5592 MiB，未啟動 Java 伺服器。未產生現版 fixture.json。analyze.test.cjs 11/11 合成回歸通過，含 10 項異常突變，不能取代實機。V-02 HOLD、BIO-UAT1 15/15 原紀錄、正式 Vault、Registry、Preferred 及 Baseline 均未變動。

## 2026-12-30 實機結果

lab-20261230212249345 資源檢查可用 9270 MiB。Paper 26.1.2-74-e4e17fc，Slimefun 執行時自報 5.0.0-UNOFFICIAL，與前述測試服重包 SHA-256 一致。監聽 127.0.0.1:25753。執行時讀到 10 MC tick，無玩家，採樣後正常存檔退出，退出碼 0。起動日誌有版本與停用更新提示及 Java API 警告，未見 ERROR 或 Exception。

|正常組|成功批數|首批 MC tick|首批毫秒範圍|穩態間隔數|穩態毫秒中位數（範圍）|
|---|---:|---:|---:|---:|---:|
|電動熔爐|80|1–10|48.53–482.03|70|499.76（496.75–521.95）|
|布料|32|1、4、7、10|48.50–482.57|28|499.78（496.75–522.01）|
|電動馬達|32|1、4、7、10|48.47–482.51|28|499.82（496.74–522.06）|

相位零點為 MC 110。電動熔爐相位 0 至 9 依序等待 10 至 1 MC tick，同在 MC 120 首次見產出。首批中位數 273.22 ms 僅描述本次等距投料。這是暖機後已選方設備的投料等待，未測首次放置設備、接線、物流或冷啟動延遲。

電動熔爐三組負控由 MC 110 至 165，跨過 5 次排程，材料與電量不變，沒有產出。補回熔爐、將 15 J 補到 64 J、移除填箱石頭後，各在 MC 170 恢復，依序等待 248.40、248.32、248.16 ms，各完成 8 批。

排除校時用布料，21 組共 168 批每批扣 16 J，合計 2688 J。正常組 126 個及恢復組 21 個相鄰間隔全為 10 MC tick。多條線共享排程，非 147 次獨立伺服器實驗。結果支持設備提供共通的成功操作節拍，批產量不同不改變三樣本的節拍。不可將穩態間隔當每批固定加工延遲，也不可將每次扣電改寫成無條件連續功率。未變更正式數值。

原始 fixture.json 共 3147 筆，SHA-256 966D92EC03598001414F2C9BDB1C1103120C59AE5C439A5974E7B62E0DA36BF6。分析輸出 SHA-256 A34277C6CAE51F3463757C9C019B5034B3F048E943C682752CE46EB21397C605。verify-capture.cjs 固定本次雜湊和時間觀測，重播與原分析一致。解壓後由包根目錄可離線核對。

~~~powershell
node SF5-MET/autocraft/verify-capture.cjs evidence/fixture.json evidence/lab-20261230212249345-analyze.out
node --test SF5-MET/autocraft/analyze.test.cjs
~~~

## FINAL-CLOSEOUT-01 補充

[工程審查矩陣、欄位裁定與適用條件](FINDING-CLOSURE-MATRIX.md)。closeout.cjs 只讀取證據，按 ID、來源、材料、產出、手持選方及回呼路徑逐條核對。3 直接、206 靜態、1 例外（附魔金蘋果）、0 未解。未寫入 BIO，未假設全部可選。以 Node 24 執行，參數依序為解壓後的 tested-10cf7f97、Probe 的 evidence 及結案包 source 目錄。輸出須與 records/210.json 相同。verify-capture.cjs 固定驗證本次原始結果，analyze.test.cjs 為合成回歸。
