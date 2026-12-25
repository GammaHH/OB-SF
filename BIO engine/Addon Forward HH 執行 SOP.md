# Addon Forward：HH 最少遊戲內操作 SOP

狀態：**NOT_RUN**。只在測試伺服器 `D:\SF5-TestServer` 執行，不碰正式伺服器、P5 UAT 或任何設定檔。

## 批次 A：一次開服，唯讀傾印註冊資料（約 5 分鐘）

能證明：安裝中的 JAR 實際註冊出的機器配方清單是否與靜態候選一致（`REGISTRATION_ONLY`）。
不能證明：實際加工、消耗、耗時、機率、輸出滿載行為。

1. 伺服器停止中，放入探針：

```powershell
Copy-Item -LiteralPath 'D:\OB-SF-Archive\research\addon-forward-20261223\probe\ObsfAddonProbe.jar' -Destination 'D:\SF5-TestServer\plugins\'
```

2. 依平常方式啟動測試伺服器，等啟動完成（DynaTech 的 ExoticGarden 注入在啟動事件中執行）。
3. 在伺服器主控台輸入 `obsfaddonprobe`，應看到 `OBSF addon probe written: processing-<數字>.json`。
4. 停止伺服器，移除探針：

```powershell
Remove-Item -LiteralPath 'D:\SF5-TestServer\plugins\ObsfAddonProbe.jar'
```

5. 回報即可；輸出在 `D:\SF5-TestServer\plugins\ObsfAddonProbe\`。出現 `FAILED` 時貼上主控台中 `probe failed:` 那一行。

代理接手後以 `scripts/verify-addon-processing-probe.cjs` 比對；JAR SHA-256 不符時整批判為 `BINDING_FAIL`。

驗證器未涵蓋（結果為 `NOT_COVERED`，維持原證據等級）：VoidHarvester、StoneworksFactory、StrainerBase、InfinityReactor、EnergyGenerator、MineralizedApiary、GearTransformer、PetalApothecary，以及任何含 `choices`（多選一）的裝置。跨附屬流程（`crossProvider`）另列一組，只與該提供者的資料卡比對，並要求 IE 的 JAR 雜湊相符。模擬室的耗電與週期不比對。

探針只是指令觸發時的反射快照，沒有選方、消耗或交付事件。快照中若有欄位讀取失敗、重複 ID 或命名空間不符，該裝置不會判為相符。

目前 **HH 不需要做任何遊戲內操作**：只有當某條路線確實影響你的選擇、且註冊內容仍不明時，才做批次 A。

## 批次 B：實機行為觀察（僅在該項會影響路線決策時做）

每項記錄：裝置 ID、放入物與數量、取出物與數量、大約耗時、是否扣電。畫面前後對照只能當觀察，不能當作消耗／交付的結構證明。

| 序 | 裝置 | 要回答的問題 | 靜態推定 |
| --- | --- | --- | --- |
| B1 | IE 任一 MachineBlock（例如 Cobble Press） | 非產出週期是否扣電；輸出槽只剩少量空間時是否仍扣整批 | 會扣電；收下部分即扣整批 |
| B2 | IE 資源合成器 | 兩個輸入是否都被消耗 | 依候選 `consumed` 欄 |
| B3 | IE 奇點建構器 | 累積量達標才產出、途中換料是否保留進度 | 進度綁定配方 |
| B4 | DynaTech 礦化蜂箱 | 1／2／3 隻蜂的週期 | 60／40／20 tick 單位 |
| B5 | DynaTech 材料蜂巢 | 64 個催化物是否保留 | 不消耗 |
| B6 | DynaTech 生長艙放 ExoticGarden 灌木 | 產物與數量、灌木是否歸還 | 歸還灌木並產出精華／果實 |
| B7 | DynaTech 花藥台（`DROPPED_ITEM_CRAFT`，僅一條實驗配方）與樹木生長艙 | 花藥台是否依掉落物合成；樹木生長艙配方是否確實無人執行 | 花藥台有執行器；樹木生長艙為 `HOLD` |
| B8 | IE 進階冶煉爐 | 能否處理 SF5 冶煉爐配方、速度與耗電 | 委派核心，24 倍速 |

長時間、跨世界或依日夜的發電機另列 `DEFERRED`。

## HH 決策佇列

1. IE／DynaTech（含其引用的 ExoticGarden）物品缺少已核准的繁中名稱：清單見各自報告的 zh-TW 審核段。
2. 批次 A 暫不需要；等某條路線的註冊內容影響決策時再跑。
3. 條件／動態配方是否納入正式 Schema：見 `Addon Forward 條件與動態配方 RFC.md`。
