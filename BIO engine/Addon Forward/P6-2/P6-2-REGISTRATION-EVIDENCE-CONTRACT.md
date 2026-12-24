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

釘選來源有二：profile 的 `registryEvidence`，或執行時以 `--manifest-sha256` 提供、由採集者另行記錄的值。有提供 `--manifest-sha256` 時只看這個值；與匯出包不符就列出原因並最多 CONTENT_MATCH，不會退回使用 profile 的釘選。結果的 `trust.source` 與 `trust.profilePin` 分別記錄採用哪個來源，以及 profile 釘選是否相同。registry 本身沒有 sessionId，session 只能經由釘選的 manifest 與 instrumentation 關聯；2026-12-04 的匯出包缺匯出器雜湊，最多 CONTENT_MATCH。

逐項狀態：MATCH、MISSING、DUPLICATE、UNEXPECTED、WRONG_PROVIDER、DISABLED、WRONG_NAMESPACE、WRONG_RECIPE_TYPE、WRONG_INGREDIENT、WRONG_AMOUNT、WRONG_OUTPUT、WRONG_ENVIRONMENT、UNTRUSTED_EXPECTATION、MISSING_EVIDENCE、NOT_COVERED。命令只在 PASS 時以 0 結束。

## 驗收範圍
| 模式 | 條件 | 可宣稱 |
| --- | --- | --- |
| INTEGRATED | 以 `--integration` 提供交件清單、以 `--integration-sha256` 提供清單指紋，且下列各項全部通過 | 集中註冊驗收 |
| TRACK_ONLY | 其他情況 | 只限輸出列出的附屬 |

五個附屬、所屬軌與基底寫死在驗證器 `lib/addon-integration.cjs`，不讀待驗工作樹自述的範圍。集中模式另外核對：
- 清單指紋由執行者從送審紀錄取得，不從工作樹計算。
- 三軌各有自己的 commit 與 tree；三者互異，且都不是整合 HEAD。
- 每軌只含共用附屬與自己的附屬，不含其他獨立軌。
- 整合工作樹乾淨，且內容等於三軌合併；合併後另外加入的修改會被拒絕。
- 結果的 `sharedForks` 記錄 A、B 所依據的共用程式碼 commit，與 C 軌最後的文件 commit 分開。

任何一項不符就拒絕，不產生結果。

## 證據等級
| 等級 | 意義 |
| --- | --- |
| SOURCE_VERIFIED | 固定 commit 的原始碼可解析 |
| JAR_SOURCE_PARITY_VERIFIED | 每個打包進 JAR 的原始檔都結構相符，包括欄位與陣列寫入次數、類別成員清單，以及每個數值都能由原始碼或編譯器規則解釋；未打包的檔案確認沒有其他類別引用。不是位元組相同證明 |
| JAR_SOURCE_PARITY_PARTIAL | 至少一個檔案有無法解釋的內容或只能部分比對，整個附屬都不得標示為 VERIFIED |
| REGISTRATION_VERIFIED | 與已綁定匯出包逐項相符 |
| REGISTRATION_DERIVED | 由已驗證註冊推導 |
| EXECUTION_VERIFIED | 有實機執行紀錄；本輪尚無 |
| HOLD、NOT_RUN、NOT_COVERED | 不得視為通過 |

結構比對以次數為準，不比對運算子、分支方向、欄位讀取與執行順序；併入 JAR 的第三方函式庫只列出名稱，不在比對範圍。

註冊 PASS 不代表加工流程、扣料、產量或耗能正確；驗證器輸出固定標示 processing 為 NOT_COVERED、execution 為 NOT_RUN。

設定檔雜湊取自驗證當下的檔案，匯出包本身沒有記錄擷取時的設定。
