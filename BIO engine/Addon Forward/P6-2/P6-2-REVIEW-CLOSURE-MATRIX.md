# 審查與 finding

| Review ID | PR | 候選 commit | 結果 | 整改次數 |
| --- | --- | --- | --- | --- |
| P6-2-C-R1 | #40 | 65b9925269bd3285365a529343f8c78a888943f1 | REQUEST_CHANGES | 0/3 |
| P6-2-A-R1 | #41 | 907590aa7f6f33c1734ea00b991577c766a1d8e5 | REQUEST_CHANGES | 0/3 |
| P6-2-B-R1 | #42 | f355856aa7643ee3a87a519ea50c9b0f3b3241fc | REQUEST_CHANGES | 0/3 |
| P6-2-C-R2 | #40 | 1f04d01ddefd101a866e82bbf021f1dce2295655 | REQUEST_CHANGES | 1/3 |
| P6-2-A-R2 | #41 | 5a819adb49748a66c4b09b0b2a98b585ff86382e | APPROVE_STATIC_ENGINEERING_ONLY | 1/3 |
| P6-2-B-R2 | #42 | 91f1091362d2e47521eecdd8849c90f75f8deecc | REQUEST_CHANGES | 1/3 |
| P6-2-C-R3 | #40 | 88c165d33ae828300acd0d5563239f1f970e143d | REQUEST_CHANGES | 2/3 |
| P6-2-A-R3 | #41 | dade06ebd7e2bdf3f821ac3ee63c4f9273eacb52 | APPROVE_STATIC_ENGINEERING_ONLY | 1/3 |
| P6-2-B-R3 | #42 | 5991d143ae09122891c8e697a0ad662cc9c2e8ad | APPROVE_STATIC_ENGINEERING_ONLY | 2/3 |
| P6-2-C-R4 | #40 | 見送審 manifest（程式碼 99638a0f2b7401582635802962f3c757a428fac4） | 待審 | 3/3 |
| P6-2-A-R4 | #41 | d3d108ae01cc07bd135bfbdd67ad7a39d0eae9b6 | 待審（只隨共用層更新證據） | 1/3 |
| P6-2-B-R4 | #42 | a34837d94327d10f20e9a8a3deab85360c893764 | 待審（只隨共用層更新證據） | 2/3 |
| P6-2-INTEGRATION-R1 | 三者 | — | 未開始 | — |

| Finding | 等級 | 修正 | 永久測試 | 狀態 |
| --- | --- | --- | --- | --- |
| C01 | HIGH | 預期表身分、JAR、設定檔清單與內容雜湊由受版控 profile 鎖定，不採信自述 | registration-verify：空清單、錯 JAR、缺設定、改 commit、改內容 | CLOSED（R2） |
| C02 | MEDIUM | 重複、空白、跨附屬同名 ID 直接拒絕 | registration-verify：相同與矛盾副本、相反順序 | CLOSED（R2） |
| C03 | HIGH | 未釘選 manifest 或匯出器者最多 CONTENT_MATCH | registration-verify：替換 session、缺 exporter、未釘選 | CLOSED（R2） |
| C04 | HIGH | 例外依型別鏈分派；型別不明則不進任何 catch 並留下 UNRESOLVED_CATCH | strict：順序、多型、多重捕捉、finally、重拋、未知型別 | CLOSED（R2） |
| C05 | HIGH | 任一檔部分相符即降為 JAR_SOURCE_PARITY_PARTIAL；補齊比對能力後五個附屬皆無部分相符 | shared、strict：完全、部分、缺檔三組 | CLOSED（R2） |
| C06 | MEDIUM | 外部取得另比來源，缺資料列 ACQUISITION_NOT_COMPARED | matrices：展示改動、來源變更、不可比較 | CLOSED（R2） |
| A01 | MEDIUM | 果樹拆成生長與採收，每株產量列 HOLD | exoticgarden：一樹多果只扣一株 | CLOSED（R2） |
| B01 | MEDIUM | 補 stages：30 次重試、補料、耗電、斷電、不退回 | supreme：立即、第 2 次、第 30 次、超限、斷電 | CLOSED（R2） |
| C07 | HIGH | 類別首次使用時依宣告順序交錯執行欄位與區塊，父類別先行，常數變數除外；`<clinit>` 鎖涵蓋欄位、型別、final 與順序 | strict：前後讀、多區塊、循環預設值、跨類別、父類別、實例欄位、失敗不授證、六種排列各有不同鎖；networks：焦炭爐配方順序 | CLOSED（R3） |
| C08 | HIGH | 移除整檔豁免；finally 依離開路徑計算份數，字串 switch 索引、平台常數與基本型別逐項計入；無運算元的語法不能解釋多出內容 | strict：有無 try／catch／finally 各配四種多餘內容、六種 finally 版面、標籤跳離、switch 與常數 | CLOSED（R3） |
| C09 | HIGH | 共用參數解析器列出允許鍵，拒絕未知、重複、空值；雜湊須為 64 位小寫 | registration-verify：真 CLI 外部釘選新包、錯值、錯鍵、結果檔 | CLOSED（R3） |
| C10 | HIGH | 五附屬、軌別與基底寫死在驗證器；交件清單須附外部指紋；三軌 commit 互異且不得為整合 HEAD；各軌內容與歸屬核對；整合內容必須等於三軌合併 | registration-verify：完整五附屬、整合 HEAD 冒充、提交後縮減範圍、錯配軌別、缺件、錯指紋、合併後修改、未提交與被忽略的檔案 | FIXED_PENDING_REVIEW |
| C11 | HIGH | 比對欄位與陣列寫入次數、類別成員清單；多出的數值不分大小逐一解釋，無法解釋即 PARTIAL；Lombok 產生的方法逐一核對內容 | strict：十種額外欄位寫入、額外陣列寫入、無寫入的小數值、八組合法編譯器內容、常數預先運算、額外成員與 Lombok | FIXED_PENDING_REVIEW |
| C12 | MEDIUM | 有外部指定值時只以該值判定，不符即列原因且不授證 | registration-verify：真 CLI 七組，含已釘選包配錯值、配正確值、未指定、未釘選新包 | FIXED_PENDING_REVIEW |
| B02 | MEDIUM | 稽核版本改為完整 SHA，兩版重播並記錄 ID 與配方指紋 | supreme：兩個完整 SHA、284 與 185 個 ID、錯誤 SHA 與缺列負控 | CLOSED（R3） |

只有 Reviewer 可以關閉 finding。
