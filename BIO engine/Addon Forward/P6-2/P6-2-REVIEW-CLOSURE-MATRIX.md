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
| P6-2-C-R4 | #40 | e1847469c4ff578566f0df3fa6fd4905bf6cacf9 | REQUEST_CHANGES（C13） | 3/3 |
| P6-2-A-R4 | #41 | d3d108ae01cc07bd135bfbdd67ad7a39d0eae9b6 | APPROVE_STATIC_ENGINEERING_ONLY | 1/3 |
| P6-2-B-R4 | #42 | a34837d94327d10f20e9a8a3deab85360c893764 | APPROVE_STATIC_ENGINEERING_ONLY | 2/3 |
| P6-2-C-R5 | #40 | 3e540599e6128ea0e1627c6f71652ee4c8e7b6a2 | REQUEST_CHANGES（F-02、F-04） | 3/3，另有 HH 追加的 C13 一次定向整改 |
| P6-2-A-R5 | #41 | 9b0925b8ae4e7c5725fadd3f2cb83055dfa298e8 | APPROVE_STATIC_ENGINEERING_ONLY（限自有差異） | 1/3；F-02 至 F-05 為新 finding，另計首次整改 |
| P6-2-B-R5 | #42 | 757aa06da65f3c30dfe86b3a62f8d278f59366ea | APPROVE_STATIC_ENGINEERING_ONLY（限自有差異） | 2/3；F-02 至 F-04 為新 finding，另計首次整改 |
| P6-2-R5-INTEGRATION | 三者 | 見送審的整合清單 | REQUEST_CHANGES | — |
| P6-2-C-R6 | #40 | bb65736a307080e596b5567a870d9ef685b0259d | REQUEST_CHANGES（F-04） | F-02、F-04 各第 2 次整改，上限 3 |
| P6-2-A-R6 | #41 | 024e2c0981ba989d8c0723618172af4828ce8d07 | APPROVE_STATIC_ENGINEERING_ONLY（限自有差異） | 只重新產生候選 |
| P6-2-B-R6 | #42 | adbbe847e6265e355b3c775824c80138374c6dff | APPROVE_STATIC_ENGINEERING_ONLY（限自有差異） | 只重新產生候選，另加跨附屬測試 |
| P6-2-R6-INTEGRATION | 三者 | 見送審的整合清單 | REQUEST_CHANGES | — |
| P6-2-C-R7 | #40 | 見送審 manifest（程式碼 9a562fd060d1be656559f00e805642b294cb2ce0） | 待審 | F-04 第 3 次整改，已達上限 |
| P6-2-A-R7 | #41 | 550cae2bf38e8191d550e429005af0810d413476 | 待審 | 只併入共用修正 |
| P6-2-B-R7 | #42 | 44511df43ff9b47a34cce11a1f33cf02bd7341f5 | 待審 | 只併入共用修正，另鎖定 8 條精確路線 |
| P6-2-R7-INTEGRATION | 三者 | 見送審的整合清單 | 待審 | — |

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
| C10 | HIGH | 五附屬、軌別與基底寫死在驗證器；交件清單須附外部指紋；三軌 commit 互異且不得為整合 HEAD；各軌內容與歸屬核對；整合內容必須等於三軌合併 | registration-verify：完整五附屬、整合 HEAD 冒充、提交後縮減範圍、錯配軌別、缺件、錯指紋、合併後修改、未提交與被忽略的檔案 | CLOSED（R4） |
| C11 | HIGH | 比對欄位與陣列寫入次數、類別成員清單；多出的數值不分大小逐一解釋，無法解釋即 PARTIAL；Lombok 產生的方法逐一核對內容 | strict：十種額外欄位寫入、額外陣列寫入、無寫入的小數值、八組合法編譯器內容、常數預先運算、額外成員與 Lombok | CLOSED（R4） |
| C12 | MEDIUM | 有外部指定值時只以該值判定，不符即列原因且不授證 | registration-verify：真 CLI 七組，含已釘選包配錯值、配正確值、未指定、未釘選新包 | CLOSED（R4） |
| C13（＝Duet F-01，同一問題） | HIGH | 以檔案系統回報的實際目錄核對整合工作樹、驗證器與預期表；不同寫法的同一目錄接受，解析失敗、其他工作樹、相似名稱、越界與指向外部的連結一律拒絕；三軌 commit、tree 與清單核對未放寬 | registration-verify：大小寫、8.3 短名、junction 別名各可執行；相似名稱、巢狀目錄、外部連結、缺目錄拒絕；整套測試另以短路徑 TEMP 執行 | CLOSED（R5） |
| F-02 | HIGH | 逐筆核對候選與鎖定的預期表：ID、九格、材料、數量、產物、配方類型與提供者；重算配方 ID 與指紋；候選全部內容另由設定檔的 `candidateSha256` 鎖定。R5 退回後：空配方、未解析狀態與 HOLD 只依鎖定的預期表或設定檔宣告判定，不採信候選自述 | candidate-integrity：每個附屬各 15 種竄改、候選與預期表同改、流程、HOLD、建造資訊、衍生路線；exoticgarden 與 supreme 重現 Duet 的兩個原始竄改；重算雜湊後自報未解析、無效或缺代碼的 HOLD、借用他項理由、清空機器皆拒絕；真正未解析與合法 HOLD 為正控 | CLOSED（R6） |
| F-03 | MEDIUM | 新增 `constructions`：格位、方塊、方向、觸發格與消耗語意分開記錄；KITCHEN、三台 Supreme 裝置與凋零骷髏儀式共 5 筆 | core-routes：觸發方向不明、會改變世界的結構、核心方法變更皆 HOLD；A、B 核對實際方塊 | CLOSED（R5） |
| F-04 | MEDIUM | 新增 `coreDerived`：依核心 PostSetup 推導電動磨粉機、冶煉爐與鑄錠機路線共 29 筆；自動合成以規則表示。R5 退回後：附屬宣告自己提供的核心類機器，由 `addon-core-links.cjs` 關聯到其他附屬的路線，不複製配方。R6 退回後：檢查器由鎖定的註冊重新推導每條路線並逐欄比對；核心機器、附屬提供的機器（含來源位置）與各來源層 commit 都和鎖定值比對；候選未通過完整性檢查就不建立關聯 | core-routes：第一格空、多餘材料、重複材料、格數不足、同材料衝突、單一粉末、核心方法變更；core-links：啟用、停用、沒有提供者、順序與重複、格數不足；supreme：8 條合金路線；candidate-integrity：路線每個欄位的偽造、識別碼與 ID 對調、複製路線、重複或刪除機器、一致改錯核心版本 | FIXED_PENDING_REVIEW |
| F-05 | MEDIUM | 11 種果樹樹苗由樹葉取回（25%，不保證）；33 種野生植株記錄嘗試機率；`CHERRY_SAPLING` 草地掉落維持 HOLD；`ICE_COLA` 不在此版本 | exoticgarden：機率、條件、涵蓋 11 種、野生植株無物品產出 | CLOSED（R5） |
| F-06 | — | 上游既有行為，不代為修正 | — | HOLD |
| F-07 | LOW | 差異來自 JDK 對區域常數的計算及檔案系統排序，與原始碼內容無關；改為固定排序、固定換行，只標記基本型別區域常數。指紋檢查保留 | ast-fingerprint：換行與簽出方式不影響、內容、增類別與搬檔會改變；五個附屬以 JDK 17 與 25 重播，結果逐位元組相同 | CLOSED（R5） |
| F-08 | LOW | 電容維持設定對照表，後續需求見相容性待辦 | — | DEFERRED |
| B02 | MEDIUM | 稽核版本改為完整 SHA，兩版重播並記錄 ID 與配方指紋 | supreme：兩個完整 SHA、284 與 185 個 ID、錯誤 SHA 與缺列負控 | CLOSED（R3） |

只有 Reviewer 可以關閉 finding。
