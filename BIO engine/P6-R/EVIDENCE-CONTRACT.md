# R3 契約
COVERAGE-MATRIX-R3.json 的 rows 以 addon、kind、index 定位 candidates.json 零起算位置。record、target 保留 null。links 補跨來源及紅石，coverage 按 ID 與機制反查。SUPPORTED 指原始欄位有值或設定相符，DYNAMIC 依結構判斷機率與選項。MISSING 明確缺值，NOT_VERIFIED 未證成，HOLD 限來源保留或衝突。items.execution 僅註冊故 NOT_APPLICABLE。無機器的世界事件、種子使用與單純配方註冊，依 fields 中 reason 排除機器專屬欄位。124 條明列空耗電，578 條無三個常見鍵，仍須查其他耗電語意。adapter MISSING 指無可用實機執行收集器。
P6R/FIXTURE/2 依序為格式、類別 SHA、session、capture、設定、操作清單、總計。設定為容量、最低啟動、每次耗電、每 tick 耗電、searchTicks、baseTicks、speed、outputTicks。總計為 failures、dropped、abrupt、未完成數、截斷次數、事件數、操作數。任一缺損禁止通過。
每操作含情境、session、capture、operation、device、狀態、初始電量與輸入輸出、事件。狀態為 failures、dropped、abrupt、未完成、truncated。事件前四欄重複身分，再列 thread、序號、phase、MC tick、機器 tick、模擬毫秒、電量、輸入、輸出、外部流入、扣款清單。每筆扣款為請求、前值、後值、成功。Toy 以實際餘額是否改變判定正額扣款成功，不能泛用到任意機器。
1 搜方、2 加工、3 等待、4 完成、5 交付、6 缺料、7 缺電、8 滿載、9 取消。只允許 1→2→3→4→5/8 或 1→6/7/9。加工以同 tick 兩次扣 3 和 4，先計流入，失敗請款不扣。固定步距只適用 Toy。完成不等於交付，未知歸因拒絕並標記 NOT_VERIFIED。正式仍需另取單調時鐘、效率、發電、退料、催化物、副產物、亂數與批次，不能由 tick 乘功率推算。
verify(bytes,external) 先核對提供的 SHA，再按不變量驗內容。只有與工程留存 accepted.json 固定 SHA 一致且有外部 SHA 才列出模擬交付，其餘合法變體 CONTENT_ONLY。沒有任何路徑能宣稱實服驗收。拒絕時 code 標明原因。quarantine.json 保留不同 capture 的故障情境。

R3 的 EXPLICIT_EMPTY 表示上游明列空集合，reason 指向來源索引和欄位，coverage 一律 NOT_VERIFIED。generates、stages、modifiers 分欄保留。空輸出不能推論為無產物，須另查發電、世界生成或成長。
