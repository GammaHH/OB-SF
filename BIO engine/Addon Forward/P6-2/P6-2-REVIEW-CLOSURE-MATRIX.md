# 審查與 finding

| Review ID | PR | 候選 commit | 結果 | 整改次數 |
| --- | --- | --- | --- | --- |
| P6-2-C-R1 | #40 | 65b9925269bd3285365a529343f8c78a888943f1 | REQUEST_CHANGES | 0/3 |
| P6-2-A-R1 | #41 | 907590aa7f6f33c1734ea00b991577c766a1d8e5 | REQUEST_CHANGES | 0/3 |
| P6-2-B-R1 | #42 | f355856aa7643ee3a87a519ea50c9b0f3b3241fc | REQUEST_CHANGES | 0/3 |
| P6-2-C-R2 | #40 | 見送審 manifest（程式碼 5e7377975bcf0624248d12663b4ac99f8142a9eb） | 待審 | 1/3 |
| P6-2-A-R2 | #41 | 5a819adb49748a66c4b09b0b2a98b585ff86382e | 待審 | 1/3 |
| P6-2-B-R2 | #42 | 91f1091362d2e47521eecdd8849c90f75f8deecc | 待審 | 1/3 |
| P6-2-INTEGRATION-R1 | 三者 | — | 未開始 | — |

| Finding | 等級 | 修正 | 永久測試 | 狀態 |
| --- | --- | --- | --- | --- |
| C01 | HIGH | 預期表身分、JAR、設定檔清單與內容雜湊由受版控 profile 鎖定，不採信自述 | registration-verify：空清單、錯 JAR、缺設定、改 commit、改內容 | FIXED_PENDING_REVIEW |
| C02 | MEDIUM | 重複、空白、跨附屬同名 ID 直接拒絕 | registration-verify：相同與矛盾副本、相反順序 | FIXED_PENDING_REVIEW |
| C03 | HIGH | 未釘選 manifest 或匯出器者最多 CONTENT_MATCH | registration-verify：替換 session、缺 exporter、未釘選 | FIXED_PENDING_REVIEW |
| C04 | HIGH | 例外依型別鏈分派；型別不明則不進任何 catch 並留下 UNRESOLVED_CATCH | strict：順序、多型、多重捕捉、finally、重拋、未知型別 | FIXED_PENDING_REVIEW |
| C05 | HIGH | 任一檔部分相符即降為 JAR_SOURCE_PARITY_PARTIAL；補齊比對能力後五個附屬皆無部分相符 | shared、strict：完全、部分、缺檔三組 | FIXED_PENDING_REVIEW |
| C06 | MEDIUM | 外部取得另比來源，缺資料列 ACQUISITION_NOT_COMPARED | matrices：展示改動、來源變更、不可比較 | FIXED_PENDING_REVIEW |
| A01 | MEDIUM | 果樹拆成生長與採收，每株產量列 HOLD | exoticgarden：一樹多果只扣一株 | FIXED_PENDING_REVIEW |
| B01 | MEDIUM | 補 stages：30 次重試、補料、耗電、斷電、不退回 | supreme：立即、第 2 次、第 30 次、超限、斷電 | FIXED_PENDING_REVIEW |

只有 Reviewer 可以關閉 finding。
