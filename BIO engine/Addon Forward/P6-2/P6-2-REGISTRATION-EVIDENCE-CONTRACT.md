# 註冊證據契約

## 預期表
`<附屬>.expected.json` 由原始碼解析輸出，不讀取匯出包中的註冊內容。每筆記錄 ID、配方類型、逐格材料與數量、輸出；解析不出的寫成 `unresolved`。環境、附屬 JAR 與設定檔雜湊取自鎖定的 profile。

## 匯出包
須有 `manifest.json`、`registry.json`、`instrumentation.json`；檔案長度與雜湊相符、同一核心 JAR、時間順序合理、未截斷、無失敗紀錄。

## 判定
| 結果 | 條件 |
| --- | --- |
| PASS | 全部 MATCH |
| INCOMPLETE | 沒有錯誤，但有 MISSING_EVIDENCE 或 NOT_COVERED |
| FAIL | 有任何其他狀態 |

逐項狀態：MATCH、MISSING、DUPLICATE、UNEXPECTED、WRONG_PROVIDER、DISABLED、WRONG_NAMESPACE、WRONG_RECIPE_TYPE、WRONG_INGREDIENT、WRONG_AMOUNT、WRONG_OUTPUT、WRONG_ENVIRONMENT、MISSING_EVIDENCE、NOT_COVERED。命令只在 PASS 時以 0 結束。

## 證據等級
| 等級 | 意義 |
| --- | --- |
| SOURCE_VERIFIED | 固定 commit 的原始碼可解析 |
| JAR_SOURCE_PARITY_VERIFIED | JAR 與原始碼結構比對相符；不是位元組相同證明 |
| REGISTRATION_VERIFIED | 與已綁定匯出包逐項相符 |
| REGISTRATION_DERIVED | 由已驗證註冊推導 |
| EXECUTION_VERIFIED | 有實機執行紀錄；本輪尚無 |
| HOLD、NOT_RUN、NOT_COVERED | 不得視為通過 |

註冊 PASS 不代表加工流程、扣料、產量或耗能正確；驗證器輸出固定標示 processing 為 NOT_COVERED、execution 為 NOT_RUN。

設定檔雜湊取自驗證當下的檔案，匯出包本身沒有記錄擷取時的設定。
