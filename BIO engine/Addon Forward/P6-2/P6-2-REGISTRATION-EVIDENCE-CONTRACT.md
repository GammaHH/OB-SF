# 註冊證據契約

## 預期表
`<附屬>.expected.json` 由原始碼解析輸出，不讀取匯出包中的註冊內容。每筆記錄 ID、配方類型、逐格材料與數量、輸出；解析不出的寫成 `unresolved`。環境、附屬 JAR 與設定檔雜湊取自鎖定的 profile。

驗證器不採信預期表自述的身分：commit、JAR 清單、設定檔清單、環境與註冊內容雜湊都要和受版控的 profile（`expectedSha256`）相同，否則列為 UNTRUSTED_EXPECTATION。重複、空白或跨附屬同名的 ID 直接拒絕。

## 匯出包
須有 `manifest.json`、`registry.json`、`instrumentation.json`；檔案長度與雜湊相符、同一核心 JAR、時間順序合理、未截斷、無失敗紀錄。

## 判定
| 結果 | 條件 |
| --- | --- |
| PASS | 全部 MATCH，且匯出包 manifest 與匯出器雜湊都經外部釘選 |
| CONTENT_MATCH | 全部 MATCH，但匯出包來源未經釘選；只證明內容相符，不是驗收 |
| INCOMPLETE | 沒有錯誤，但有 MISSING_EVIDENCE 或 NOT_COVERED |
| FAIL | 有任何其他狀態 |

釘選來源有二：profile 的 `registryEvidence`，或執行時以 `--manifest-sha256` 提供、由採集者另行記錄的值。registry 本身沒有 sessionId，session 只能經由釘選的 manifest 與 instrumentation 關聯；2026-12-04 的匯出包缺匯出器雜湊，最多 CONTENT_MATCH。

逐項狀態：MATCH、MISSING、DUPLICATE、UNEXPECTED、WRONG_PROVIDER、DISABLED、WRONG_NAMESPACE、WRONG_RECIPE_TYPE、WRONG_INGREDIENT、WRONG_AMOUNT、WRONG_OUTPUT、WRONG_ENVIRONMENT、UNTRUSTED_EXPECTATION、MISSING_EVIDENCE、NOT_COVERED。命令只在 PASS 時以 0 結束。

## 驗收範圍
| 模式 | 條件 | 可宣稱 |
| --- | --- | --- |
| INTEGRATED | 以 `--integration` 提供三軌 commit，且五附屬、固定基底、已整合且乾淨的工作樹全部核對通過 | 集中註冊驗收 |
| TRACK_ONLY | 其他情況 | 只限輸出列出的附屬 |

範圍與基底記在 `P6-2-INTEGRATION-SCOPE.json`；集中模式輸入不完整時直接拒絕，不產生結果。

## 證據等級
| 等級 | 意義 |
| --- | --- |
| SOURCE_VERIFIED | 固定 commit 的原始碼可解析 |
| JAR_SOURCE_PARITY_VERIFIED | 每個打包進 JAR 的原始檔都結構相符；未打包的檔案確認沒有其他類別引用。不是位元組相同證明 |
| JAR_SOURCE_PARITY_PARTIAL | 至少一個檔案只能部分比對，整個附屬都不得標示為 VERIFIED |
| REGISTRATION_VERIFIED | 與已綁定匯出包逐項相符 |
| REGISTRATION_DERIVED | 由已驗證註冊推導 |
| EXECUTION_VERIFIED | 有實機執行紀錄；本輪尚無 |
| HOLD、NOT_RUN、NOT_COVERED | 不得視為通過 |

註冊 PASS 不代表加工流程、扣料、產量或耗能正確；驗證器輸出固定標示 processing 為 NOT_COVERED、execution 為 NOT_RUN。

設定檔雜湊取自驗證當下的檔案，匯出包本身沒有記錄擷取時的設定。
