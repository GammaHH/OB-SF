# P6-2 總 Checkpoint（2026-12-25）

## 完成
- 五個附屬靜態解析，共 1107 個註冊。已釘選的匯出包為 PASS，其餘 15 份為 CONTENT_MATCH。
- 五個附屬的 JAR 與原始碼結構比對都沒有部分相符，欄位與陣列寫入、成員清單及所有數值都已逐一解釋；DynaTech 另有 7 個檔案未打包，且沒有類別引用它們。
- R4：Codex 關閉 C10–C12，A、B 兩軌通過靜態工程審查；CI 另發現 C13（＝Duet F-01）。
- R5：Codex 關閉 C13、F-03、F-05、F-07；F-02、F-04 退回。
- R6：Codex 關閉 F-02；F-04 退回。
- R7：F-04 第 3 次整改，改為整條重新推導，等待複審。核心類機器跨附屬關聯共 9 筆（Supreme 8、DynaTech 1），都接到 InfinityExpansion 的 ADVANCED_SMELTERY。
- 三軌整合預演在暫存複本通過集中驗收，五個附屬全數相符；尚未建立正式整合候選。
- 修正初始化順序後，DynaTech 焦炭爐「先符合先執行」的配方順序改為木炭、焦煤、各式原木；其他註冊與流程內容不變。
- 匯出包提供執行期耗電與速度的裝置，候選值沒有不符：DynaTech 耗電 47、Supreme 耗電與速度各 43。InfinityExpansion 34 台與 DynaTech 1 台沒有匯出耗電值。
- Supreme 歷史 284 筆已逐 ID 對帳。

## 未驗收
- 所有加工流程都沒有實機執行證據。
- PR #38 原快照與原 parity.json 不在本機，原 replay 未重現。
- 建造資訊、核心衍生路線與果樹取得流程都只有來源證據。
- 證據契約與共用契約尚待 dot 或 Duet 獨立驗收。

## 阻塞
- 目前沒有阻塞開發的項目。

## 下一步
1. 取得 R7 複審結果，再交 Duet 或 dot 做重大獨立驗收。與 P5 的整合缺口見 `P6-2-P5-COMPATIBILITY-BACKLOG.md`。
2. 15 個附屬的原始碼已取得並核對 commit，試跑 14 個註冊全數相符，SensibleToolbox 為 83/88；仍在本機分支開發，不含在本輪候選內。
3. 有註冊卻沒有任何流程與 HOLD 的附屬已逐一查明。ChestTerminal、FastMachines、SlimefunLuckyBlocks、MissileWarfare、SensibleToolbox 有自訂行為但尚無模型，先前被略過而沒有列出，補上模型或 HOLD 前不得視為完成；SoulJars 已在本機分支建模，尚未送審；ExtraGear 只有一般裝備，確實沒有流程；Galactifun 在測試服啟用失敗，只載入 10 個物品，其餘機器沒有註冊證據。
