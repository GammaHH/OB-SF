**目前狀態見 [CLOSURE.md](CLOSURE.md)。Claude REQUEST_CHANGES。無座標失配仍有假覆蓋，禁止生存驗收。下方為前版紀錄或待放行程序。**

# R2｜能力與證據範圍

基底 d3a4de51c98dfb122c5a440c0e554e59d829e586。R1 86931092，R2 首輪 B71FE845，凍結版 49EB8BC8B99379ED717E84071E4D5B159A2F38791A4214EDE623DA0332828D7E。算法為直屬 .java、.cjs、.ps1、.yml，PowerShell Sort-Object Name，檔名、空格、大寫 SHA-256，以 LF 連接無末換行後取 UTF8 SHA-256。JAR 9FD3BAB67A2694DEBBD83FE78C90E999FDECCC117D7CE3CD08D4E888B78C7C6F。

|能力|R2 觀測與判定|保留限制|
|---|---|---|
|跨拍加工|只更新物料邊的回滾歷史，跨拍保留投料序號。純電量記入 energy，正負淨變動一律 UNKNOWN|不能分帳待機、外部供應、成本。不得以電量變化證明完成|
|取消與退料|保留取消事件。物料反向邊、全量退回及部分退回分別標記，部分退回仍在運轉時保留餘額。混合新產物繼續投影|無操作令牌時退料仍是推論；延遲出貨不算已驗證|
|無座標介面|每事件以已載入選單的 inventory 同一物件核對，唯一命中才用方塊 key。無解或多解保留事件與 UNATTRIBUTED。換玩家、關閉、重開不沿用舊關聯|若插件包裝出不同物件，需依同期選單差分保守排除，不能保證每種插件都能連結。無座標移動檢查有事件預算|
|手動及搬移|點擊、Shift、快捷鍵、拖曳、搬移只排除受影響範圍。未知手動操作可能使重疊物料變化漏報。只開介面不封鎖加工|同位置右鍵查看仍可能阻斷跨拍，無事件同拍搬移可能與加工完全相同。未識別的物件不能作成功覆蓋證明|
|覆蓋|machineScopesById 是看到的 ID。successfulMachines 僅唯一匹配物料投影。未連結假說不計成功，executionVerified 固定 0|上述兩個分母均非真實配方通過率|
|完整性與效能|沿用 seal、外部雙釘選、既有期限與容量。R2 沒有延長期限。正式 CLI 必須 schema 2|停服、實際 TPS/MSPT、CPU、RAM、磁碟、玩家與真插件行為 NOT RUN|

## 原 R1 最終 16 檔對照

16 為清冊檔案數，包含 8 份 JSONL、4 份程式、4 份紀錄。原清冊 SHA-256 31B8499B16D2C689904749EC0E13349B7958591CD167CEC2B4309F64CBB4D622 已逐檔核對。原始對照只做歷史重現，放行證據另取本輪全新 clean 替身、獨立控制與複審。未執行舊隔離修法。

|檔案|R1|R2|
|---|---|---|
|attack.cjs|原始反例產生器|只換輸入路徑和引擎，重跑兩版|
|attack2.cjs|搬移、檢視、退貨對照|同上，保留右鍵干擾限制|
|replay-probe.cjs|隔離探針|僅核對雜湊，排除|
|seal.cjs|隔離使用|以候選自身 seal 重驗|
|attack.log|連續耗電及手動錯報|新替身 R1-attack、R2-attack 對照|
|attack2.log|N1、N2、N4、G1、D6|新替身兩版對照，N2 仍是單拍歧義|
|misc.log|檢查紀錄|保留索引，未作獨立測例|
|probe.log|隔離修法輸出|不採用|
|d6-extract.jsonl|無成功覆蓋|仍不計成功，真產物與立即移出須分辨|
|gui-swap-match.jsonl|假覆蓋 1|0|
|gui-swap-missing.jsonl|假缺方 1|0|
|op-drain-0.jsonl|佐證 1|1|
|op-drain-1.jsonl|佐證 1|1|
|op-drain-2.jsonl|漏報 0|佐證 1|
|op-drain-3.jsonl|漏報 0|佐證 1|
|op-drain-20.jsonl|漏報 0|佐證 1|

## 證據索引

- 013042-8825 編譯、封裝、writer 與原回歸成功。當時新增 partialContinue 測試失敗，原測例在產物出現時又扣掉已退回物件。分成退回仍在及再次扣用兩個控制，兩者均驗收，未放寬斷言。最後只改 Node 檔，沿用該次 JAR。
- 013129-5765 的 r2 與 delta 通過。首次重用 writer 時因誤複製輸出造成 EEXIST，013139-4883 只複製必要輸入後原回歸通過。涵蓋 1704、246、299、數量增減、刪方、刪副產物、跨段與來源漂移。跨拍共用 ID 刪方 244/246 可見，其餘不作成功主張。
- 013146-7132 以實際候選 JAR 與自建 Java 測試替身檢查 loadedMenu、endpoint、watch、poll，含同名不同物件、切換及重複引用。closed、op、clicks、grow、expire、hoppers、sametick、nomenu 均通過。clicks/grow 直接施加位置追蹤壓力，並未派送真 Bukkit 事件。操作細節用 Node 事件控制另驗。
- 013205-4928 以全新替身資料重跑兩版 attack、attack2。012911-4003 的早期路徑錯誤保留日誌。三次整改預算已用完。
