# infinityexpansion 覆蓋率與證據報告

## 分母與結果

| 項目 | 數量 |
| --- | --- |
| 實機註冊物品（獨立分母） | 146 |
| 靜態解析物品 | 146 |
| 靜態解析註冊配方 | 146 |
| 與實機註冊一致 | 146 |
| 與實機註冊不一致 | 0 |
| 實機有、原始碼未解析 | 0 |
| 加工配方／機器流程 | 333 |
| HOLD（含非配方與環境依賴） | 9 |
| 沿用核心執行器的裝置 | 11 |
| 待審中文名稱 | 146 |

## 引用的物品與裝置（依提供者）

| 提供者 | 不同 ID 數 |
| --- | --- |
| infinityexpansion | 146 |
| minecraft | 199 |
| slimefun5 | 76 |

RecipeType 鍵（不是物品，不列入中文名稱）：infinityexpansion:infinity_forge、infinityexpansion:mob_data_infuser、infinityexpansion:singularity_constructor、infinityexpansion:storage_forge、infinityexpansion:void_harvester、slimefun:enhanced_crafting_table、slimefun:geo_miner、slimefun:magic_workbench、slimefun:smeltery

## 證據層級

| 層級 | 註冊配方 | 加工流程 |
| --- | --- | --- |
| SOURCE_VERIFIED | 146 | 333 |
| JAR_SOURCE_PARITY_VERIFIED | 146 | 333 |
| JAR_SOURCE_PARITY_PARTIAL | 0 | 0 |
| REGISTRATION_VERIFIED | 146 | 0 |
| REGISTRATION_DERIVED | 0 | 0 |
| EXECUTION_VERIFIED | 0 | 0 |

加工流程沒有任何一筆取得 EXECUTION_VERIFIED；實機註冊快照不含機器加工配方。
REGISTRATION_VERIFIED 只限已綁定快照所觀察到的註冊內容。匯出包 manifest 記錄了擷取當時的附屬 JAR 雜湊，且與鎖定值相符；registry 本身不含 sessionId 與設定檔雜湊。

## 加工流程（依裝置）

| 裝置 | 機制 | 筆數 |
| --- | --- | --- |
| slimefun:ADVANCED_COBBLE_GEN | GENERATION | 1 |
| slimefun:ADVANCED_PANEL | ENVIRONMENT_ENERGY | 1 |
| slimefun:ADVANCED_QUARRY | RANDOM_GENERATION | 6 |
| slimefun:ADVANCED_TREE_GROWER | CATALYST_GROWTH | 8 |
| slimefun:ADVANCED_VIRTUAL_FARM | CATALYST_GROWTH | 12 |
| slimefun:BASIC_COBBLE_GEN | GENERATION | 1 |
| slimefun:BASIC_OBSIDIAN_GEN | GENERATION | 1 |
| slimefun:BASIC_PANEL | ENVIRONMENT_ENERGY | 1 |
| slimefun:BASIC_QUARRY | RANDOM_GENERATION | 6 |
| slimefun:BASIC_TREE_GROWER | CATALYST_GROWTH | 8 |
| slimefun:BASIC_VIRTUAL_FARM | CATALYST_GROWTH | 12 |
| slimefun:CELESTIAL_PANEL | ENVIRONMENT_ENERGY | 1 |
| slimefun:COBBLE_PRESS | ITEM_CONVERSION | 5 |
| slimefun:DATA_INFUSER | PLAYER_CRAFT | 19 |
| slimefun:DECOMPRESSOR | ITEM_CONVERSION | 14 |
| slimefun:DUST_EXTRACTOR | ITEM_CONVERSION | 5 |
| slimefun:EXTREME_FREEZER | ITEM_CONVERSION | 2 |
| slimefun:GEAR_TRANSFORMER | ITEM_CONVERSION | 50 |
| slimefun:GEOTHERMAL_GENERATOR | ENVIRONMENT_ENERGY | 1 |
| slimefun:HYDRO_GENERATOR | ENVIRONMENT_ENERGY | 1 |
| slimefun:INFINITE_PANEL | ENVIRONMENT_ENERGY | 1 |
| slimefun:INFINITE_VOID_HARVESTER | GENERATION | 1 |
| slimefun:INFINITY_COBBLE_GEN | GENERATION | 1 |
| slimefun:INFINITY_CONSTRUCTOR | ACCUMULATION | 17 |
| slimefun:INFINITY_DUST_EXTRACTOR | ITEM_CONVERSION | 5 |
| slimefun:INFINITY_FORGE | PLAYER_CRAFT | 28 |
| slimefun:INFINITY_INGOT_FORMER | ITEM_CONVERSION | 9 |
| slimefun:INFINITY_QUARRY | RANDOM_GENERATION | 6 |
| slimefun:INFINITY_REACTOR | FUELED_GENERATION | 1 |
| slimefun:INFINITY_TREE_GROWER | CATALYST_GROWTH | 8 |
| slimefun:INFINITY_VIRTUAL_FARM | CATALYST_GROWTH | 12 |
| slimefun:INGOT_FORMER | ITEM_CONVERSION | 9 |
| slimefun:MOB_SIMULATION_CHAMBER | RANDOM_GENERATION | 19 |
| slimefun:REINFORCED_GEOTHERMAL_GENERATOR | ENVIRONMENT_ENERGY | 1 |
| slimefun:REINFORCED_HYDRO_GENERATOR | ENVIRONMENT_ENERGY | 1 |
| slimefun:RESOURCE_SYNTHESIZER | ITEM_CONVERSION | 6 |
| slimefun:SINGULARITY_CONSTRUCTOR | ACCUMULATION | 17 |
| slimefun:STONEWORKS_FACTORY | GENERATION, ITEM_CONVERSION | 15 |
| slimefun:STORAGE_FORGE | PLAYER_CRAFT | 5 |
| slimefun:STRAINER_BASE | RANDOM_GENERATION | 3 |
| slimefun:URANIUM_EXTRACTOR | ITEM_CONVERSION | 5 |
| slimefun:VOID_HARVESTER | GENERATION | 1 |
| slimefun:VOID_PANEL | ENVIRONMENT_ENERGY | 1 |
| slimefun:VOID_QUARRY | RANDOM_GENERATION | 6 |

## HOLD

| 代碼 | 裝置 | 原因 |
| --- | --- | --- |
| CROSS_PROVIDER_REGISTRATION |  | DynaTech 的 PHANTOM_DATA_CARD 登錄到 infinityexpansion:mob_data_infuser，流程由該提供者的候選處理或尚未展開 |
| CROSS_PROVIDER_REGISTRATION |  | DynaTech 的 VEX_DATA_CARD 登錄到 infinityexpansion:mob_data_infuser，流程由該提供者的候選處理或尚未展開 |
| ENVIRONMENT_DEPENDENT | slimefun:END_ESSENCE | GEO 資源，供給量依環境決定 |
| MATERIAL_UNAVAILABLE | slimefun:GEAR_TRANSFORMER | minecraft:chainmail_helmet 的材料 XMaterial.CHAIN 在 26.1.2 沒有同名 Material，MaterialCompat.safe 的實際回傳需執行驗證 |
| MATERIAL_UNAVAILABLE | slimefun:GEAR_TRANSFORMER | minecraft:chainmail_chestplate 的材料 XMaterial.CHAIN 在 26.1.2 沒有同名 Material，MaterialCompat.safe 的實際回傳需執行驗證 |
| MATERIAL_UNAVAILABLE | slimefun:GEAR_TRANSFORMER | minecraft:chainmail_leggings 的材料 XMaterial.CHAIN 在 26.1.2 沒有同名 Material，MaterialCompat.safe 的實際回傳需執行驗證 |
| MATERIAL_UNAVAILABLE | slimefun:GEAR_TRANSFORMER | minecraft:chainmail_boots 的材料 XMaterial.CHAIN 在 26.1.2 沒有同名 Material，MaterialCompat.safe 的實際回傳需執行驗證 |
| ENVIRONMENT_DEPENDENT | slimefun:GEO_QUARRY | 依生物域與世界維度的 GEO 資源隨機抽取 |
| NOT_A_RECIPE | slimefun:ADVANCED_ANVIL | 附魔合併的輸出由兩個輸入的附魔動態決定，無法列舉 |

## 沿用核心執行器（跨 Provider 對帳）

| 裝置 | 執行器類別 | 覆寫方法 | 設定 | 限制 |
| --- | --- | --- | --- | --- |
| slimefun:INFINITY_CAPACITOR | Capacitor |  | {} |  |
| slimefun:VOID_CAPACITOR | Capacitor |  | {} |  |
| slimefun:ADVANCED_ENCHANTER | AutoEnchanter | getProgressBar | {"setCapacity":180,"setEnergyConsumption":180,"setProcessingSpeed":5} |  |
| slimefun:ADVANCED_DISENCHANTER | AutoDisenchanter | getProgressBar | {"setCapacity":180,"setEnergyConsumption":180,"setProcessingSpeed":5} |  |
| slimefun:INFINITY_ENCHANTER | AutoEnchanter | getProgressBar | {"setCapacity":12000,"setEnergyConsumption":12000,"setProcessingSpeed":75} |  |
| slimefun:INFINITY_DISENCHANTER | AutoDisenchanter | getProgressBar | {"setCapacity":12000,"setEnergyConsumption":12000,"setProcessingSpeed":90} |  |
| slimefun:ADVANCED_CHARGER | ChargingBench |  | {"setCapacity":180,"setEnergyConsumption":180,"setProcessingSpeed":30} |  |
| slimefun:INFINITY_CHARGER | ChargingBench |  | {"setCapacity":60000,"setEnergyConsumption":60000,"setProcessingSpeed":6000} |  |
| slimefun:ADVANCED_GEO_MINER | GEOMiner |  | {"setCapacity":120,"setProcessingSpeed":4,"setEnergyConsumption":120} |  |
| slimefun:ADVANCED_NETHER_STAR_REACTOR | NetherStarReactor | getCapacity, getEnergyProduction, registerDefaultFuelTypes, extraTick | {} |  |
| slimefun:ADVANCED_SMELTERY | ElectricSmeltery |  | {"setCapacity":240,"setProcessingSpeed":24,"setEnergyConsumption":240} |  |

## 多方塊建造資訊（不是配方，也不是加工消耗）

| 物品 | 用途 | 觸發格 | 方塊（格位：方塊） | 消耗 |
| --- | --- | --- | --- | --- |

| 未列入的結構 | 代碼 | 原因 |
| --- | --- | --- |

## 核心電動機器衍生路線（依核心分派規則推導，未經實機驗證）

機器欄只含核心與本附屬的機器。核心也會派發給其他附屬中識別碼相同的機器，由 `scripts/lib/addon-core-links.cjs` 依各附屬宣告的機器關聯，不複製配方。

| 產物 | 材料 | 來源設備 | 機器（ticks） |
| --- | --- | --- | --- |
| slimefun:ADAMANTITE ×1 | slimefun:REDSTONE_ALLOY ×1、slimefun:DIAMOND_SINGULARITY ×1、slimefun:MAGSTEEL ×1 | slimefun:SMELTERY | slimefun:ADVANCED_SMELTERY (1)、slimefun:ELECTRIC_SMELTERY (24)、slimefun:ELECTRIC_SMELTERY_2 (8) |
| slimefun:EARTH_SINGULARITY ×1 | slimefun:COMPRESSED_COBBLESTONE_4 ×1、slimefun:COAL_SINGULARITY ×1、slimefun:IRON_SINGULARITY ×1、slimefun:COPPER_SINGULARITY ×1、slimefun:LEAD_SINGULARITY ×1 | slimefun:SMELTERY | slimefun:ADVANCED_SMELTERY (1)、slimefun:ELECTRIC_SMELTERY (24)、slimefun:ELECTRIC_SMELTERY_2 (8) |
| slimefun:FORTUNE_SINGULARITY ×1 | slimefun:GOLD_SINGULARITY ×1、slimefun:DIAMOND_SINGULARITY ×1、slimefun:EMERALD_SINGULARITY ×1、slimefun:NETHERITE_SINGULARITY ×1、slimefun:ADAMANTITE ×1 | slimefun:SMELTERY | slimefun:ADVANCED_SMELTERY (1)、slimefun:ELECTRIC_SMELTERY (24)、slimefun:ELECTRIC_SMELTERY_2 (8) |
| slimefun:INFINITE_INGOT ×1 | slimefun:EARTH_SINGULARITY ×1、slimefun:MYTHRIL ×1、slimefun:FORTUNE_SINGULARITY ×1、slimefun:MAGIC_SINGULARITY ×1、slimefun:VOID_INGOT ×1、slimefun:METAL_SINGULARITY ×1 | slimefun:SMELTERY | slimefun:ADVANCED_SMELTERY (1)、slimefun:ELECTRIC_SMELTERY (24)、slimefun:ELECTRIC_SMELTERY_2 (8) |
| slimefun:MAGIC_SINGULARITY ×1 | slimefun:REDSTONE_SINGULARITY ×1、slimefun:LAPIS_SINGULARITY ×1、slimefun:QUARTZ_SINGULARITY ×1、slimefun:MAGNESIUM_SINGULARITY ×1、slimefun:MAGNONIUM ×1 | slimefun:SMELTERY | slimefun:ADVANCED_SMELTERY (1)、slimefun:ELECTRIC_SMELTERY (24)、slimefun:ELECTRIC_SMELTERY_2 (8) |
| slimefun:MAGNONIUM ×1 | slimefun:MAGSTEEL ×1、slimefun:MAGNESIUM_SINGULARITY ×1、slimefun:END_ESSENCE ×1 | slimefun:SMELTERY | slimefun:ADVANCED_SMELTERY (1)、slimefun:ELECTRIC_SMELTERY (24)、slimefun:ELECTRIC_SMELTERY_2 (8) |
| slimefun:MAGSTEEL ×1 | slimefun:MAGNESIUM_INGOT ×1、slimefun:STEEL_INGOT ×1、slimefun:MAGNESIUM_DUST ×1 | slimefun:SMELTERY | slimefun:ADVANCED_SMELTERY (1)、slimefun:ELECTRIC_SMELTERY (24)、slimefun:ELECTRIC_SMELTERY_2 (8) |
| slimefun:METAL_SINGULARITY ×1 | slimefun:SILVER_SINGULARITY ×1、slimefun:ALUMINUM_SINGULARITY ×1、slimefun:TIN_SINGULARITY ×1、slimefun:ZINC_SINGULARITY ×1、slimefun:TITANIUM ×1 | slimefun:SMELTERY | slimefun:ADVANCED_SMELTERY (1)、slimefun:ELECTRIC_SMELTERY (24)、slimefun:ELECTRIC_SMELTERY_2 (8) |
| slimefun:MYTHRIL ×1 | slimefun:REINFORCED_ALLOY_INGOT ×1、slimefun:IRON_SINGULARITY ×1、slimefun:HARDENED_METAL_INGOT ×1 | slimefun:SMELTERY | slimefun:ADVANCED_SMELTERY (1)、slimefun:ELECTRIC_SMELTERY (24)、slimefun:ELECTRIC_SMELTERY_2 (8) |
| slimefun:TITANIUM ×1 | slimefun:REINFORCED_ALLOY_INGOT ×1、slimefun:DAMASCUS_STEEL_INGOT ×1、slimefun:HARDENED_METAL_INGOT ×1 | slimefun:SMELTERY | slimefun:ADVANCED_SMELTERY (1)、slimefun:ELECTRIC_SMELTERY (24)、slimefun:ELECTRIC_SMELTERY_2 (8) |

| 本附屬提供的核心類機器 | 識別碼 | 速度 | 每 tick 耗電 | 輸入格 |
| --- | --- | --- | --- | --- |
| slimefun:ADVANCED_SMELTERY | ELECTRIC_SMELTERY | 24 | 240 | 6 |

| 未推導的來源 | 代碼 | 原因 |
| --- | --- | --- |

| 通用規則 | 機器 | 適用配方數 | 排除 |
| --- | --- | --- | --- |
| AUTO_CRAFTER | slimefun:ENHANCED_AUTO_CRAFTER | 63 | 0 |
| AUTO_CRAFTER | slimefun:ARMOR_AUTO_CRAFTER | 0 | 0 |

## 診斷

| 代碼 | 筆數 |
| --- | --- |
| UNRESOLVED_CONDITION | 55 |
| UNEVALUATED_STATEMENT | 185 |
| REGISTRATION_UNRESOLVED | 1 |
| UNRESOLVED_LOOP | 12 |

## 待審中文名稱

| ID | Provider | zh-CN 參考 | en 參考 |
| --- | --- | --- | --- |
| slimefun:ADAMANTITE | infinityexpansion | 精金 | Adamantite |
| slimefun:ADVANCED_ANVIL | infinityexpansion | 高级铁砧 | Advanced Anvil |
| slimefun:ADVANCED_CHARGER | infinityexpansion | 高级充电器 | Advanced Charger |
| slimefun:ADVANCED_COBBLE_GEN | infinityexpansion | 高级圆石发电机 | Advanced Cobble Generator |
| slimefun:ADVANCED_DISENCHANTER | infinityexpansion | 高级祛魔器 | Advanced Disenchanter |
| slimefun:ADVANCED_ENCHANTER | infinityexpansion | 高级附魔器 | Advanced Enchanter |
| slimefun:ADVANCED_GEO_MINER | infinityexpansion | 高级地质采矿机 | Advanced GeoMiner |
| slimefun:ADVANCED_NETHER_STAR_REACTOR | infinityexpansion | 高级下界之星反应堆 | Advanced Nether Star Reactor |
| slimefun:ADVANCED_PANEL | infinityexpansion | 高级太阳能板 | Advanced Solar Panel |
| slimefun:ADVANCED_QUARRY | infinityexpansion | 高级采石场 | Advanced Quarry |
| slimefun:ADVANCED_SMELTERY | infinityexpansion | 高级冶炼炉 | Advanced Smeltery |
| slimefun:ADVANCED_STORAGE | infinityexpansion | 高级存储单元 | Advanced Storage Unit |
| slimefun:ADVANCED_STRAINER | infinityexpansion | 高级过滤器 | Advanced Strainer |
| slimefun:ADVANCED_TREE_GROWER | infinityexpansion | 高级树木培育机 | Advanced Tree Grower |
| slimefun:ADVANCED_VIRTUAL_FARM | infinityexpansion | 高级虚拟农场 | Advanced Virtual Farm |
| slimefun:ALUMINUM_SINGULARITY | infinityexpansion | 铝奇点 | Aluminum Singularity |
| slimefun:BASIC_COBBLE_GEN | infinityexpansion | 基础圆石发电机 | Basic Cobble Generator |
| slimefun:BASIC_OBSIDIAN_GEN | infinityexpansion | 黑曜石发电机 | Obsidian Generator |
| slimefun:BASIC_PANEL | infinityexpansion | 基础太阳能板 | Basic Solar Panel |
| slimefun:BASIC_QUARRY | infinityexpansion | 基础采石场 | Basic Quarry |
| slimefun:BASIC_STORAGE | infinityexpansion | 基础存储单元 | Basic Storage Unit |
| slimefun:BASIC_STRAINER | infinityexpansion | 基础过滤器 | Basic Strainer |
| slimefun:BASIC_TREE_GROWER | infinityexpansion | 基础树木培育机 | Basic Tree Grower |
| slimefun:BASIC_VIRTUAL_FARM | infinityexpansion | 基础虚拟农场 | Basic Virtual Farm |
| slimefun:BEE_DATA_CARD | infinityexpansion |  | Bee Data Card |
| slimefun:BLAZE_DATA_CARD | infinityexpansion |  | Blaze Data Card |
| slimefun:CELESTIAL_PANEL | infinityexpansion | 天界面板 | Celestial Panel |
| slimefun:CHICKEN_DATA_CARD | infinityexpansion |  | Chicken Data Card |
| slimefun:COAL_SINGULARITY | infinityexpansion | 煤炭奇点 | Coal Singularity |
| slimefun:COBBLE_PRESS | infinityexpansion | 圆石压机 | Cobble Press |
| slimefun:COMPRESSED_COBBLESTONE_1 | infinityexpansion | 单重压缩圆石 | Single Compressed Cobblestone |
| slimefun:COMPRESSED_COBBLESTONE_2 | infinityexpansion | 双重压缩圆石 | Double Compressed Cobblestone |
| slimefun:COMPRESSED_COBBLESTONE_3 | infinityexpansion | 三重压缩圆石 | Triple Compressed Cobblestone |
| slimefun:COMPRESSED_COBBLESTONE_4 | infinityexpansion | 四重压缩圆石 | Quadruple Compressed Cobblestone |
| slimefun:COMPRESSED_COBBLESTONE_5 | infinityexpansion | 五重压缩圆石 | Quintuple Compressed Cobblestone |
| slimefun:COPPER_SINGULARITY | infinityexpansion | 铜奇点 | Copper Singularity |
| slimefun:COW_DATA_CARD | infinityexpansion |  | Cow Data Card |
| slimefun:CREEPER_DATA_CARD | infinityexpansion |  | Creeper Data Card |
| slimefun:DATA_INFUSER | infinityexpansion | 生物数据注入器 | Mob Data Infuser |
| slimefun:DECOMPRESSOR | infinityexpansion | 解压机 | Decompressor |
| slimefun:DIAMOND_SINGULARITY | infinityexpansion | 钻石奇点 | Diamond Singularity |
| slimefun:DUST_EXTRACTOR | infinityexpansion | 粉尘提取机 | Dust Extractor |
| slimefun:EARTH_SINGULARITY | infinityexpansion | 大地奇点 | Earth Singularity |
| slimefun:EMERALD_SINGULARITY | infinityexpansion | 绿宝石奇点 | Emerald Singularity |
| slimefun:EMPTY_DATA_CARD | infinityexpansion | 空白数据卡 | Empty Data Card |
| slimefun:ENDERMEN_DATA_CARD | infinityexpansion |  | Endermen Data Card |
| slimefun:ENDER_DRAGON_DATA_CARD | infinityexpansion |  | Ender Dragon Data Card |
| slimefun:ENDER_FLAME | infinityexpansion | 末影火焰 | Ender Flame |
| slimefun:END_ESSENCE | infinityexpansion | 末影精华 | Ender Essence |
| slimefun:EXTREME_FREEZER | infinityexpansion | 极冷冷冻机 | Extreme Freezer |
| slimefun:FORTUNE_SINGULARITY | infinityexpansion | 幸运奇点 | Fortune Singularity |
| slimefun:GEAR_TRANSFORMER | infinityexpansion | 装备转化机 | Gear Transformer |
| slimefun:GEOTHERMAL_GENERATOR | infinityexpansion | 地热发电机 | Geothermal Generator |
| slimefun:GEO_QUARRY | infinityexpansion | 地质采石场 | Geo Quarry |
| slimefun:GOLD_SINGULARITY | infinityexpansion | 金奇点 | Gold Singularity |
| slimefun:GUARDIAN_DATA_CARD | infinityexpansion |  | Guardian Data Card |
| slimefun:HYDRO_GENERATOR | infinityexpansion | 水力发电机 | Hydro Generator |
| slimefun:INFINITE_INGOT | infinityexpansion | 无尽锭 | Infinity Ingot |
| slimefun:INFINITE_MACHINE_CIRCUIT | infinityexpansion | 无尽机器电路 | Infinite Machine Circuit |
| slimefun:INFINITE_MACHINE_CORE | infinityexpansion | 无尽机器核心 | Infinite Machine Core |
| slimefun:INFINITE_PANEL | infinityexpansion | 无尽面板 | Infinity Panel |
| slimefun:INFINITE_VOID_HARVESTER | infinityexpansion | 无尽虚空收割机 | Infinite Void Harvester |
| slimefun:INFINITY_AXE | infinityexpansion | 自然之毁 | Nature's Ruin |
| slimefun:INFINITY_BLADE | infinityexpansion | 宇宙之刃 | Blade of the Cosmos |
| slimefun:INFINITY_BOOTS | infinityexpansion | 无尽靴子 | Infinity Boots |
| slimefun:INFINITY_BOW | infinityexpansion | 穿天者 | Sky Piercer |
| slimefun:INFINITY_CAPACITOR | infinityexpansion | 无尽电容器 | Infinite Capacitor |
| slimefun:INFINITY_CHARGER | infinityexpansion | 无尽充电器 | Infinity Charger |
| slimefun:INFINITY_CHESTPLATE | infinityexpansion | 无尽胸甲 | Infinity Chestplate |
| slimefun:INFINITY_COBBLE_GEN | infinityexpansion | 无尽圆石发电机 | Infinity Cobble Generator |
| slimefun:INFINITY_CONSTRUCTOR | infinityexpansion | 无尽构造机 | Infinity Constructor |
| slimefun:INFINITY_CROWN | infinityexpansion | 无尽王冠 | Infinity Crown |
| slimefun:INFINITY_DISENCHANTER | infinityexpansion | 无尽祛魔器 | Infinity Disenchanter |
| slimefun:INFINITY_DUST_EXTRACTOR | infinityexpansion | 无尽粉尘提取机 | Infinity Dust Extractor |
| slimefun:INFINITY_ENCHANTER | infinityexpansion | 无尽附魔器 | Infinity Enchanter |
| slimefun:INFINITY_FORGE | infinityexpansion | 无尽工作台 | Infinity Workbench |
| slimefun:INFINITY_INGOT_FORMER | infinityexpansion | 无尽锭成型机 | Infinity Ingot Former |
| slimefun:INFINITY_LEGGINGS | infinityexpansion | 无尽护腿 | Infinity Leggings |
| slimefun:INFINITY_MATRIX | infinityexpansion | 无尽矩阵 | Infinity Matrix |
| slimefun:INFINITY_PICKAXE | infinityexpansion | 世界破坏者 | World Breaker |
| slimefun:INFINITY_QUARRY | infinityexpansion | 无尽采石场 | Infinity Quarry |
| slimefun:INFINITY_REACTOR | infinityexpansion | 无尽反应堆 | Infinity Reactor |
| slimefun:INFINITY_SHIELD | infinityexpansion | 宇宙神盾 | Cosmic Aegis |
| slimefun:INFINITY_SHOVEL | infinityexpansion | 噬山者 | Mountain Eater |
| slimefun:INFINITY_SINGULARITY | infinityexpansion | 无尽奇点 | Infinity Singularity |
| slimefun:INFINITY_STORAGE | infinityexpansion | 无尽存储单元 | Infinity Storage Unit |
| slimefun:INFINITY_TREE_GROWER | infinityexpansion | 无尽树木培育机 | Infinity Tree Grower |
| slimefun:INFINITY_VIRTUAL_FARM | infinityexpansion | 无尽虚拟农场 | Infinity Virtual Farm |
| slimefun:INGOT_FORMER | infinityexpansion | 锭成型机 | Ingot Former |
| slimefun:IRON_GOLEM_DATA_CARD | infinityexpansion |  | Iron Golem Data Card |
| slimefun:IRON_SINGULARITY | infinityexpansion | 铁奇点 | Iron Singularity |
| slimefun:LAPIS_SINGULARITY | infinityexpansion | 青金石奇点 | Lapis Singularity |
| slimefun:LEAD_SINGULARITY | infinityexpansion | 铅奇点 | Lead Singularity |
| slimefun:MACHINE_CIRCUIT | infinityexpansion | 机器电路 | Machine Circuit |
| slimefun:MACHINE_CORE | infinityexpansion | 机器核心 | Machine Core |
| slimefun:MACHINE_PLATE | infinityexpansion | 机器板 | Machine Plate |
| slimefun:MAGIC_SINGULARITY | infinityexpansion | 魔法奇点 | Magic Singularity |
| slimefun:MAGMA_CUBE_DATA_CARD | infinityexpansion |  | Magma Cube Data Card |
| slimefun:MAGNESIUM_SINGULARITY | infinityexpansion | 镁奇点 | Magnesium Singularity |
| slimefun:MAGNONIUM | infinityexpansion | 磁诺姆 | Magnonium |
| slimefun:MAGSTEEL | infinityexpansion | 磁钢 | MagSteel |
| slimefun:MAGSTEEL_PLATE | infinityexpansion | 磁钢板 | MagSteel Plate |
| slimefun:METAL_SINGULARITY | infinityexpansion | 金属奇点 | Metal Singularity |
| slimefun:MOB_SIMULATION_CHAMBER | infinityexpansion | 生物模拟舱 | Mob Simulation Chamber |
| slimefun:MYTHRIL | infinityexpansion | 秘银 | Mythril |
| slimefun:NETHERITE_SINGULARITY | infinityexpansion | 下界合金奇点 | Netherite Singularity |
| slimefun:POWERED_BEDROCK | infinityexpansion | 充能基岩 | Powered Bedrock |
| slimefun:QUARRY_OSCILLATOR_DIAMOND | infinityexpansion |  | Diamond Oscillator |
| slimefun:QUARRY_OSCILLATOR_EMERALD | infinityexpansion |  | Emerald Oscillator |
| slimefun:QUARRY_OSCILLATOR_LAPIS_LAZULI | infinityexpansion |  | Lapis Lazuli Oscillator |
| slimefun:QUARRY_OSCILLATOR_QUARTZ | infinityexpansion |  | Quartz Oscillator |
| slimefun:QUARRY_OSCILLATOR_REDSTONE | infinityexpansion |  | Redstone Oscillator |
| slimefun:QUARTZ_SINGULARITY | infinityexpansion | 石英奇点 | Quartz Singularity |
| slimefun:REDSTONE_SINGULARITY | infinityexpansion | 红石奇点 | Redstone Singularity |
| slimefun:REINFORCED_GEOTHERMAL_GENERATOR | infinityexpansion | 强化地热发电机 | Reinforced Geothermal Gen |
| slimefun:REINFORCED_HYDRO_GENERATOR | infinityexpansion | 强化水力发电机 | Reinforced Hydro Gen |
| slimefun:REINFORCED_STORAGE | infinityexpansion | 强化存储单元 | Reinforced Storage Unit |
| slimefun:REINFORCED_STRAINER | infinityexpansion | 强化过滤器 | Reinforced Strainer |
| slimefun:RESOURCE_SYNTHESIZER | infinityexpansion | 资源合成器 | Resource Synthesizer |
| slimefun:SHEEP_DATA_CARD | infinityexpansion |  | Sheep Data Card |
| slimefun:SILVER_SINGULARITY | infinityexpansion | 银奇点 | Silver Singularity |
| slimefun:SINGULARITY_CONSTRUCTOR | infinityexpansion | 奇点构造机 | Singularity Constructor |
| slimefun:SKELETON_DATA_CARD | infinityexpansion |  | Skeleton Data Card |
| slimefun:SLIME_DATA_CARD | infinityexpansion |  | Slime Data Card |
| slimefun:SPIDER_DATA_CARD | infinityexpansion |  | Spider Data Card |
| slimefun:STONEWORKS_FACTORY | infinityexpansion | 石材工厂 | Stoneworks Factory |
| slimefun:STORAGE_FORGE | infinityexpansion | 存储锻造台 | Storage Forge |
| slimefun:STRAINER_BASE | infinityexpansion | 过滤器底座 | Strainer Base |
| slimefun:TIN_SINGULARITY | infinityexpansion | 锡奇点 | Tin Singularity |
| slimefun:TITANIUM | infinityexpansion | 钛 | Titanium |
| slimefun:URANIUM_EXTRACTOR | infinityexpansion | 铀提取机 | Uranium Extractor |
| slimefun:VEIN_MINER_RUNE | infinityexpansion | 连锁挖矿符文 | Vein Miner Rune |
| slimefun:VILLAGER_DATA_CARD | infinityexpansion |  | Villager Data Card |
| slimefun:VOID_BIT | infinityexpansion | 虚空碎屑 | Void Bit |
| slimefun:VOID_CAPACITOR | infinityexpansion | 虚空电容器 | Void Capacitor |
| slimefun:VOID_DUST | infinityexpansion | 虚空粉尘 | Void Dust |
| slimefun:VOID_HARVESTER | infinityexpansion | 虚空收割机 | Void Harvester |
| slimefun:VOID_INGOT | infinityexpansion | 虚空锭 | Void Ingot |
| slimefun:VOID_PANEL | infinityexpansion | 虚空面板 | Void Panel |
| slimefun:VOID_QUARRY | infinityexpansion | 虚空采石场 | Void Quarry |
| slimefun:VOID_STORAGE | infinityexpansion | 虚空存储单元 | Void Storage Unit |
| slimefun:WITCH_DATA_CARD | infinityexpansion |  | Witch Data Card |
| slimefun:WITHER_DATA_CARD | infinityexpansion |  | Wither Data Card |
| slimefun:WITHER_SKELETON_DATA_CARD | infinityexpansion |  | Wither Skeleton Data Card |
| slimefun:ZINC_SINGULARITY | infinityexpansion | 锌奇点 | Zinc Singularity |
| slimefun:ZOMBIE_DATA_CARD | infinityexpansion |  | Zombie Data Card |
