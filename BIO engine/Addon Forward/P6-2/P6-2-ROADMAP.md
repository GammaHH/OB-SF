# P6-2 路線圖

目標：把附屬註冊與加工語意由固定 commit 的原始碼正向解析出來，並能與伺服器註冊逐項核對。不含正式發布、Preferred、BASE 與配方升級。

| 階段 | 內容 | 所在 PR |
| --- | --- | --- |
| 1 | 共用 parser、JAR 結構 parity、匯出包與設定綁定、註冊驗證器 | PR-C（#40） |
| 2 | ExoticGarden 1.7.3.7 | PR-A（#41），依賴 PR-C |
| 3 | Supreme 1.0.5 | PR-B（#42），依賴 PR-C |
| 4 | 其他已安裝附屬，逐一加入 | PR-C |
| 5 | 集中實機註冊與執行驗證 | HH 執行，見 SOP |
| 6 | 整合審查與重大獨立驗收 | 三個 PR |
| 7 | P6-3 Integration Gate：P5 穩定後才處理 `P6-2-P5-COMPATIBILITY-BACKLOG.md` | 未開始 |

合併順序：#38、#40，之後 #41 與 #42 可任意先後。合併由 HH 決定。
