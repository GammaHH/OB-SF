# networks 覆蓋率與證據報告

## 分母與結果

| 項目 | 數量 |
| --- | --- |
| 實機註冊物品（獨立分母） | 64 |
| 靜態解析物品 | 64 |
| 靜態解析註冊配方 | 64 |
| 與實機註冊一致 | 64 |
| 與實機註冊不一致 | 0 |
| 實機有、原始碼未解析 | 0 |
| 加工配方／機器流程 | 8 |
| HOLD（含非配方與環境依賴） | 0 |
| 沿用核心執行器的裝置 | 4 |
| 待審中文名稱 | 64 |

## 引用的物品與裝置（依提供者）

| 提供者 | 不同 ID 數 |
| --- | --- |
| minecraft | 7 |
| networks | 64 |
| slimefun5 | 42 |

RecipeType 鍵（不是物品，不列入中文名稱）：networks:quantum-workbench、slimefun:enhanced_crafting_table、slimefun:null

## 證據層級

| 層級 | 註冊配方 | 加工流程 |
| --- | --- | --- |
| SOURCE_VERIFIED | 64 | 8 |
| JAR_SOURCE_PARITY_VERIFIED | 64 | 8 |
| JAR_SOURCE_PARITY_PARTIAL | 0 | 0 |
| REGISTRATION_VERIFIED | 64 | 0 |
| REGISTRATION_DERIVED | 0 | 0 |
| EXECUTION_VERIFIED | 0 | 0 |

加工流程沒有任何一筆取得 EXECUTION_VERIFIED；實機註冊快照不含機器加工配方。
REGISTRATION_VERIFIED 只限已綁定快照所觀察到的註冊內容。匯出包 manifest 記錄了擷取當時的附屬 JAR 雜湊，且與鎖定值相符；registry 本身不含 sessionId 與設定檔雜湊。

## 加工流程（依裝置）

| 裝置 | 機制 | 筆數 |
| --- | --- | --- |
| slimefun:NTW_QUANTUM_WORKBENCH | PLAYER_CRAFT | 8 |

## HOLD

| 代碼 | 裝置 | 原因 |
| --- | --- | --- |

## 沿用核心執行器（跨 Provider 對帳）

| 裝置 | 執行器類別 | 覆寫方法 | 設定 | 限制 |
| --- | --- | --- | --- | --- |
| slimefun:NTW_AUTO_CRAFTER | NetworkAutoCrafter |  | {"networkPowerPerCraft":64,"withholding":false} | 配方取自所有啟用中的強化合成台物品（背包除外），其次為原版 3x3 合成；比對不看數量且每格只取 1 個；強化合成台配方要求多個時，實際消耗會少於配方標示；需放入已編碼藍圖，且網路電量須大於每次耗電；輸出格已有成品時，合併後的數量必須小於堆疊上限；剛好等於上限也不會合成 |
| slimefun:NTW_AUTO_CRAFTER_WITHHOLDING | NetworkAutoCrafter |  | {"networkPowerPerCraft":128,"withholding":true} | 配方取自所有啟用中的強化合成台物品（背包除外），其次為原版 3x3 合成；比對不看數量且每格只取 1 個；強化合成台配方要求多個時，實際消耗會少於配方標示；需放入已編碼藍圖，且網路電量須大於每次耗電；輸出格已有成品時，合併後的數量必須小於堆疊上限；剛好等於上限也不會合成 |
| slimefun:NTW_CRAFTING_GRID | NetworkCraftingGrid |  | {} | 配方取自所有啟用中的強化合成台物品（背包除外），其次為原版 3x3 合成；比對不看數量且每格只取 1 個；強化合成台配方要求多個時，實際消耗會少於配方標示；玩家點擊合成 |
| slimefun:NTW_RECIPE_ENCODER | NetworkEncoder |  | {"networkPowerPerEncode":20000} | 將配方寫入藍圖，消耗空白藍圖 1 個與每格材料 1 個，不產出配方成品 |

## 多方塊建造資訊（不是配方，也不是加工消耗）

| 物品 | 用途 | 觸發格 | 方塊（格位：方塊） | 消耗 |
| --- | --- | --- | --- | --- |

| 未列入的結構 | 代碼 | 原因 |
| --- | --- | --- |

## 核心電動機器衍生路線（依核心分派規則推導，未經實機驗證）

機器欄只含核心與本附屬的機器。核心也會派發給其他附屬中識別碼相同的機器，由 `scripts/lib/addon-core-links.cjs` 依各附屬宣告的機器關聯，不複製配方。

| 產物 | 材料 | 來源設備 | 機器（ticks） |
| --- | --- | --- | --- |

| 本附屬提供的核心類機器 | 識別碼 | 速度 | 每 tick 耗電 | 輸入格 |
| --- | --- | --- | --- | --- |

| 未推導的來源 | 代碼 | 原因 |
| --- | --- | --- |

| 通用規則 | 機器 | 適用配方數 | 排除 |
| --- | --- | --- | --- |
| AUTO_CRAFTER | slimefun:ENHANCED_AUTO_CRAFTER | 53 | 2 |
| AUTO_CRAFTER | slimefun:ARMOR_AUTO_CRAFTER | 0 | 0 |

## 診斷

| 代碼 | 筆數 |
| --- | --- |
| UNEVALUATED_STATEMENT | 114 |
| UNRESOLVED_CONDITION | 321 |
| UNRESOLVED_LOOP | 2 |

## 待審中文名稱

| ID | Provider | zh-CN 參考 | en 參考 |
| --- | --- | --- | --- |
| slimefun:NTW_ADVANCED_NANOBOTS | networks | 高级纳米机器人 | Advanced Nanobots |
| slimefun:NTW_AI_CORE | networks | 人工智能核心 | A.I. Core |
| slimefun:NTW_AUTO_CRAFTER | networks | 网络自动合成器 | Network Auto Crafter |
| slimefun:NTW_AUTO_CRAFTER_WITHHOLDING | networks | 网络自动合成器 (保留) | Network Auto Crafter (Withholding) |
| slimefun:NTW_BEST_PUSHER | networks |  |  |
| slimefun:NTW_BRIDGE | networks | 网络桥 | Network Bridge |
| slimefun:NTW_CAPACITOR_1 | networks | 网络电容器 (1) | Network Capacitor (1) |
| slimefun:NTW_CAPACITOR_2 | networks | 网络电容器 (2) | Network Capacitor (2) |
| slimefun:NTW_CAPACITOR_3 | networks | 网络电容器 (3) | Network Capacitor (3) |
| slimefun:NTW_CAPACITOR_4 | networks | 网络电容器 (4) | Network Capacitor (4) |
| slimefun:NTW_CELL | networks | 网络单元 | Network Cell |
| slimefun:NTW_CONFIGURATOR | networks | 网络配置器 | Network Configurator |
| slimefun:NTW_CONTROLLER | networks | 网络控制器 | Network Controller |
| slimefun:NTW_CONTROL_V | networks | 网络控制：V | Network Control: V |
| slimefun:NTW_CONTROL_X | networks | 网络控制：X | Network Control: X |
| slimefun:NTW_CRAFTING_BLUEPRINT | networks | 合成蓝图 | Crafting Blueprint |
| slimefun:NTW_CRAFTING_GRID | networks | 网络合成网格 | Network Crafting Grid |
| slimefun:NTW_CRAYON | networks | 网络蜡笔 | Network Crayon |
| slimefun:NTW_DEBUG_STICK | networks | 网络调试棒 | Network Debug Stick |
| slimefun:NTW_EMPOWERED_AI_CORE | networks | 强化人工智能核心 | Empowered A.I. Core |
| slimefun:NTW_EXPORT | networks | 网络导出器 | Network Exporter |
| slimefun:NTW_GRABBER | networks | 网络抓取器 | Network Grabber |
| slimefun:NTW_GREEDY_BLOCK | networks | 网络贪婪方块 | Network Greedy Block |
| slimefun:NTW_GRID | networks | 网络网格 | Network Grid |
| slimefun:NTW_IMPORT | networks | 网络导入器 | Network Importer |
| slimefun:NTW_INTERDIMENSIONAL_PRESENCE | networks | 跨维度存在 | Interdimensional Presence |
| slimefun:NTW_MONITOR | networks | 网络监视器 | Network Monitor |
| slimefun:NTW_NETWORK_WIRELESS_RECEIVER | networks | 网络无线接收器 | Network Wireless Receiver |
| slimefun:NTW_NETWORK_WIRELESS_TRANSMITTER | networks | 网络无线发射器 | Network Wireless Transmitter |
| slimefun:NTW_OPTIC_CABLE | networks | 光缆 | Optic Cable |
| slimefun:NTW_OPTIC_GLASS | networks | 光学玻璃 | Optic Glass |
| slimefun:NTW_OPTIC_STAR | networks | 光学之星 | Optic Star |
| slimefun:NTW_POWER_DISPLAY | networks | 网络电力显示器 | Network Power Display |
| slimefun:NTW_POWER_OUTLET_1 | networks | 网络电源插座 (1) | Network Power Outlet (1) |
| slimefun:NTW_POWER_OUTLET_2 | networks | 网络电源插座 (2) | Network Power Outlet (2) |
| slimefun:NTW_PRISTINE_AI_CORE | networks | 完美人工智能核心 | Pristine A.I. Core |
| slimefun:NTW_PROBE | networks | 网络探测器 | Network Probe |
| slimefun:NTW_PUSHER | networks | 网络推送器 | Network Pusher |
| slimefun:NTW_QUANTUM_STORAGE_1 | networks | 网络量子存储 (4K) | Network Quantum Storage (4K) |
| slimefun:NTW_QUANTUM_STORAGE_2 | networks | 网络量子存储 (32K) | Network Quantum Storage (32K) |
| slimefun:NTW_QUANTUM_STORAGE_3 | networks | 网络量子存储 (262K) | Network Quantum Storage (262K) |
| slimefun:NTW_QUANTUM_STORAGE_4 | networks | 网络量子存储 (2M) | Network Quantum Storage (2M) |
| slimefun:NTW_QUANTUM_STORAGE_5 | networks | 网络量子存储 (16M) | Network Quantum Storage (16M) |
| slimefun:NTW_QUANTUM_STORAGE_6 | networks | 网络量子存储 (134M) | Network Quantum Storage (134M) |
| slimefun:NTW_QUANTUM_STORAGE_7 | networks | 网络量子存储 (1B) | Network Quantum Storage (1B) |
| slimefun:NTW_QUANTUM_STORAGE_8 | networks | 网络量子存储 (∞) | Network Quantum Storage (∞) |
| slimefun:NTW_QUANTUM_WORKBENCH | networks | 网络量子工作台 | Network Quantum Workbench |
| slimefun:NTW_RADIOACTIVE_OPTIC_STAR | networks | 放射性光学之星 | Radioactive Optic Star |
| slimefun:NTW_RAKE_1 | networks | 网络耙 (1) | Network Rake (1) |
| slimefun:NTW_RAKE_2 | networks | 网络耙 (2) | Network Rake (2) |
| slimefun:NTW_RAKE_3 | networks | 网络耙 (3) | Network Rake (3) |
| slimefun:NTW_RECIPE_ENCODER | networks | 网络配方编码器 | Network Recipe Encoder |
| slimefun:NTW_REMOTE | networks | 网络遥控器 | Network Remote |
| slimefun:NTW_REMOTE_EMPOWERED | networks | 强化网络遥控器 | Network Remote Empowered |
| slimefun:NTW_REMOTE_PRISTINE | networks | 完美网络遥控器 | Network Remote Pristine |
| slimefun:NTW_REMOTE_ULTIMATE | networks | 终极网络遥控器 | Network Remote Ultimate |
| slimefun:NTW_SHRINKING_BASE | networks | 缩小基座 | Shrinking Base |
| slimefun:NTW_SIMPLE_NANOBOTS | networks | 简易纳米机器人 | Simple Nanobots |
| slimefun:NTW_SYNTHETIC_EMERALD_SHARD | networks | 合成绿宝石碎片 | Synthetic Emerald Shard |
| slimefun:NTW_TRASH | networks | 网络清除器 | Network Purger |
| slimefun:NTW_VACUUM | networks | 网络吸取器 | Network Vacuum |
| slimefun:NTW_VANILLA_GRABBER | networks | 网络原版抓取器 | Network Vanilla Grabber |
| slimefun:NTW_VANILLA_PUSHER | networks | 网络原版推送器 | Network Vanilla Pusher |
| slimefun:NTW_WIRELESS_CONFIGURATOR | networks | 网络无线配置器 | Network Wireless Configurator |
