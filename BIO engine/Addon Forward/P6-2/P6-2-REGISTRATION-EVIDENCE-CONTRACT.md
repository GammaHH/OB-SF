# 註冊證據契約

## 預期表
`<附屬>.expected.json` 由原始碼解析輸出，不讀取匯出包中的註冊內容。每筆記錄 ID、配方類型、逐格材料與數量、輸出；解析不出的寫成 `unresolved`。環境、附屬 JAR 與設定檔雜湊取自鎖定的 profile。

驗證器不採信預期表自述的身分：commit、JAR 清單、設定檔清單、環境與註冊內容雜湊都要和受版控的 profile（`expectedSha256`）相同，否則列為 UNTRUSTED_EXPECTATION。重複、空白或跨附屬同名的 ID 直接拒絕。

## 三種驗證各證明什麼
| 驗證 | 執行位置 | 需要的輸入 | 能證明 | 不能證明 |
| --- | --- | --- | --- | --- |
| 候選完整性（`lib/addon-candidate-integrity.cjs`） | GitHub CI 與本機 | 只有 repo 內的檔案 | 候選逐筆等於鎖定的預期表，內容與鎖定雜湊相同；空配方與 HOLD 有預期表或設定檔依據 | 來源可信、實機註冊、加工執行；流程、流程 HOLD 與 `generalRules` 只有雜湊鎖定；原始碼指紋與機器來源位置的真實性仍須以固定來源重播證明 |
| 固定來源重播（`addon-parity.cjs`、`addon-forward.cjs`） | 有固定原始碼與 JAR 的本機 | 固定 commit、JAR | 候選與預期表確實由該版原始碼產生，且與 JAR 結構相符 | 實機註冊、加工執行 |
| 註冊證據驗證（`addon-registration-verify.cjs`） | 有匯出包的本機 | 匯出包與外部指紋 | 伺服器註冊內容相同 | 加工執行 |

候選、預期表與設定檔都在同一個 repo。三者若一起被改成一致，候選完整性仍會通過；只有重新執行固定來源重播，或以外部指紋驗證匯出包，才能發現。

候選的 `items`、`processes`、`holds`、`delegated`、`constructions`、`coreDerived` 由設定檔的 `candidateSha256` 鎖定。

## 隔離欄位
下列欄位只存在於 `OB-SF Addon Forward Candidate 1`，不屬於正式 Normalized Schema，各自有版本。
| 欄位 | 版本 | 內容 | 不可當成 |
| --- | --- | --- | --- |
| `constructions` | OB-SF Addon Construction 1 | 多方塊的方塊、格位與方向；`role` 區分設備建造（EQUIPMENT_CONSTRUCTION）與一次性世界擺放（WORLD_PLACEMENT） | 配方材料或每次加工消耗 |
| `coreDerived.routes` | OB-SF Addon Core Derived 1 | 核心把磨石、碎礦機、冶煉爐配方轉發到電動機器的路線；配方提供者與機器提供者分開 | 新的物品配方、已註冊或已實測 |
| `coreDerived.providedMachines` | 同上 | 本附屬提供、核心也會派發配方的機器；跨附屬關聯由 `addon-core-links.cjs` 計算，結構為 OB-SF Addon Core Machine Links 1 | 其他附屬的機器清單，或已實測的加工 |
| `coreDerived.generalRules` | 同上 | 自動合成機與紅石多方塊的共用規則及適用、排除配方 | 逐筆複製的配方 |

衍生路線只標 SOURCE_VERIFIED；推導所依據的核心方法都以雜湊鎖定，任一改變就整組停用並列 HOLD。

## 原始碼指紋
`astSha256` 只隨原始碼內容改變。檔案依相對路徑的字元順序排列，換行固定為 LF，`finalLocals` 只記錄基本型別的區域常數。以 JDK 17 與 25 執行結果相同；其他 JDK 版本未驗證。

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
