# dynatech 覆蓋率與證據報告

## 分母與結果

| 項目 | 數量 |
| --- | --- |
| 實機註冊物品（獨立分母） | 123 |
| 靜態解析物品 | 123 |
| 靜態解析註冊配方 | 123 |
| 與實機註冊一致 | 123 |
| 與實機註冊不一致 | 0 |
| 實機有、原始碼未解析 | 0 |
| 加工配方／機器流程 | 552 |
| HOLD（含非配方與環境依賴） | 20 |
| 沿用核心執行器的裝置 | 1 |
| 待審中文名稱 | 230 |

## 引用的物品與裝置（依提供者）

| 提供者 | 不同 ID 數 |
| --- | --- |
| dynatech | 123 |
| exoticgarden | 104 |
| infinityexpansion | 3 |
| minecraft | 245 |
| slimefun5 | 79 |

exoticgarden：slimefun:ALUMINUM_ESSENCE、slimefun:ALUMINUM_PLANT、slimefun:BLACKBERRY、slimefun:BLACKBERRY_BUSH、slimefun:BLACK_PEPPER、slimefun:BLACK_PEPPER_BUSH、slimefun:BLUEBERRY、slimefun:BLUEBERRY_BUSH、slimefun:CABBAGE、slimefun:CABBAGE_BUSH、slimefun:CHERRY、slimefun:CHERRY_SAPLING、slimefun:CILANTRO、slimefun:CILANTRO_BUSH、slimefun:COAL_ESSENCE、slimefun:COAL_PLANT、slimefun:COCONUT、slimefun:COCONUT_SAPLING、slimefun:COPPER_ESSENCE、slimefun:COPPER_PLANT、slimefun:CORN、slimefun:CORN_BUSH、slimefun:COWBERRY、slimefun:COWBERRY_BUSH、slimefun:CRANBERRY、slimefun:CRANBERRY_BUSH、slimefun:CURRY_LEAF、slimefun:CURRY_LEAF_BUSH、slimefun:DIAMOND_ESSENCE、slimefun:DIAMOND_PLANT、slimefun:DIRT_ESSENCE、slimefun:DIRT_PLANT、slimefun:DRAGON_FRUIT、slimefun:DRAGON_FRUIT_SAPLING、slimefun:ELDERBERRY、slimefun:ELDERBERRY_BUSH、slimefun:EMERALD_ESSENCE、slimefun:EMERALD_PLANT、slimefun:ENDER_ESSENCE、slimefun:ENDER_PLANT、slimefun:GARLIC、slimefun:GARLIC_BUSH、slimefun:GLOWSTONE_ESSENCE、slimefun:GLOWSTONE_PLANT、slimefun:GOLD_ESSENCE、slimefun:GOLD_PLANT、slimefun:GRAPE、slimefun:GRAPE_BUSH、slimefun:IRON_ESSENCE、slimefun:IRON_PLANT、slimefun:LAPIS_ESSENCE、slimefun:LAPIS_PLANT、slimefun:LEAD_ESSENCE、slimefun:LEAD_PLANT、slimefun:LEMON、slimefun:LEMON_SAPLING、slimefun:LETTUCE、slimefun:LETTUCE_BUSH、slimefun:LIME、slimefun:LIME_SAPLING、slimefun:MUSTARD_SEED、slimefun:MUSTARD_SEED_BUSH、slimefun:NETHERITE_ESSENCE、slimefun:NETHERITE_PLANT、slimefun:OAK_APPLE、slimefun:OAK_APPLE_SAPLING、slimefun:OBSIDIAN_ESSENCE、slimefun:OBSIDIAN_PLANT、slimefun:ONION、slimefun:ONION_BUSH、slimefun:ORANGE、slimefun:ORANGE_SAPLING、slimefun:PEACH、slimefun:PEACH_SAPLING、slimefun:PEAR、slimefun:PEAR_SAPLING、slimefun:PINEAPPLE、slimefun:PINEAPPLE_BUSH、slimefun:PLUM、slimefun:PLUM_SAPLING、slimefun:POMEGRANATE、slimefun:POMEGRANATE_SAPLING、slimefun:QUARTZ_ESSENCE、slimefun:QUARTZ_PLANT、slimefun:RASPBERRY、slimefun:RASPBERRY_BUSH、slimefun:REDSTONE_ESSENCE、slimefun:REDSTONE_PLANT、slimefun:RED_BELL_PEPPER、slimefun:RED_BELL_PEPPER_BUSH、slimefun:SILVER_ESSENCE、slimefun:SILVER_PLANT、slimefun:SLIME_ESSENCE、slimefun:SLIME_PLANT、slimefun:STRAWBERRY、slimefun:STRAWBERRY_BUSH、slimefun:SWEET_POTATO、slimefun:SWEET_POTATO_BUSH、slimefun:TEA_LEAF、slimefun:TEA_LEAF_BUSH、slimefun:TIN_ESSENCE、slimefun:TIN_PLANT、slimefun:TOMATO、slimefun:TOMATO_BUSH

infinityexpansion：slimefun:DATA_INFUSER、slimefun:EMPTY_DATA_CARD、slimefun:MOB_SIMULATION_CHAMBER

RecipeType 鍵（不是物品，不列入中文名稱）：dynatech:block_drop、dynatech:orechid、dynatech:ovening、dynatech:scooping、infinityexpansion:mob_data_infuser、slimefun:ancient_altar、slimefun:enhanced_crafting_table、slimefun:geo_miner、slimefun:grind_stone、slimefun:magic_workbench、slimefun:mob_drop、slimefun:multiblock、slimefun:null、slimefun:smeltery

## 證據層級

| 層級 | 註冊配方 | 加工流程 |
| --- | --- | --- |
| SOURCE_VERIFIED | 123 | 552 |
| JAR_SOURCE_PARITY_VERIFIED | 123 | 552 |
| JAR_SOURCE_PARITY_PARTIAL | 0 | 0 |
| REGISTRATION_VERIFIED | 123 | 0 |
| REGISTRATION_DERIVED | 0 | 137 |
| EXECUTION_VERIFIED | 0 | 0 |

加工流程沒有任何一筆取得 EXECUTION_VERIFIED；實機註冊快照不含機器加工配方。
REGISTRATION_VERIFIED 只限已綁定快照所觀察到的註冊內容。匯出包 manifest 記錄了擷取當時的附屬 JAR 雜湊，且與鎖定值相符；registry 本身不含 sessionId 與設定檔雜湊。

## 加工流程（依裝置）

| 裝置 | 機制 | 筆數 |
| --- | --- | --- |
| slimefun:DATA_INFUSER | PLAYER_CRAFT | 2 |
| slimefun:DYNATECH_ALUMINUMMINERALIZED_APIARY | GENERATION | 3 |
| slimefun:DYNATECH_ALUMINUM_BRASSMINERALIZED_APIARY | GENERATION | 3 |
| slimefun:DYNATECH_ALUMINUM_BRONZEMINERALIZED_APIARY | GENERATION | 3 |
| slimefun:DYNATECH_BILLONMINERALIZED_APIARY | GENERATION | 3 |
| slimefun:DYNATECH_BRASSMINERALIZED_APIARY | GENERATION | 3 |
| slimefun:DYNATECH_CARBONADOMINERALIZED_APIARY | GENERATION | 3 |
| slimefun:DYNATECH_COALMINERALIZED_APIARY | GENERATION | 3 |
| slimefun:DYNATECH_COAL_COKE_OVEN | MULTIBLOCK_PROCESS | 46 |
| slimefun:DYNATECH_COBALTMINERALIZED_APIARY | GENERATION | 3 |
| slimefun:DYNATECH_COPPERMINERALIZED_APIARY | GENERATION | 3 |
| slimefun:DYNATECH_CORINTHIAN_BRONZEMINERALIZED_APIARY | GENERATION | 3 |
| slimefun:DYNATECH_DAMASCUS_STEELMINERALIZED_APIARY | GENERATION | 3 |
| slimefun:DYNATECH_DIAMONDMINERALIZED_APIARY | GENERATION | 3 |
| slimefun:DYNATECH_DURALUMINMINERALIZED_APIARY | GENERATION | 3 |
| slimefun:DYNATECH_EMERALDMINERALIZED_APIARY | GENERATION | 3 |
| slimefun:DYNATECH_END_GROWTH_CHAMBER | ITEM_CONVERSION | 1 |
| slimefun:DYNATECH_END_GROWTH_CHAMBER_MARK_2 | ITEM_CONVERSION | 1 |
| slimefun:DYNATECH_FERROSILICONMINERALIZED_APIARY | GENERATION | 3 |
| slimefun:DYNATECH_FOOD_GENERATOR | FUELED_GENERATION | 30 |
| slimefun:DYNATECH_GILDED_IRONMINERALIZED_APIARY | GENERATION | 3 |
| slimefun:DYNATECH_GOLDMINERALIZED_APIARY | GENERATION | 3 |
| slimefun:DYNATECH_GROWTH_CHAMBER | ITEM_CONVERSION | 95 |
| slimefun:DYNATECH_GROWTH_CHAMBER_MARK_2 | ITEM_CONVERSION | 95 |
| slimefun:DYNATECH_HARDENED_METALMINERALIZED_APIARY | GENERATION | 3 |
| slimefun:DYNATECH_IRONMINERALIZED_APIARY | GENERATION | 3 |
| slimefun:DYNATECH_LAPIS_LAZULIMINERALIZED_APIARY | GENERATION | 3 |
| slimefun:DYNATECH_LEADMINERALIZED_APIARY | GENERATION | 3 |
| slimefun:DYNATECH_MAGNESIUMMINERALIZED_APIARY | GENERATION | 3 |
| slimefun:DYNATECH_MATERIAL_HIVE | CATALYST_GROWTH | 36 |
| slimefun:DYNATECH_NETHERITEMINERALIZED_APIARY | GENERATION | 3 |
| slimefun:DYNATECH_NETHER_GROWTH_CHAMBER | ITEM_CONVERSION | 8 |
| slimefun:DYNATECH_NETHER_GROWTH_CHAMBER_MARK_2 | ITEM_CONVERSION | 8 |
| slimefun:DYNATECH_NICKELMINERALIZED_APIARY | GENERATION | 3 |
| slimefun:DYNATECH_OCEAN_GROWTH_CHAMBER | ITEM_CONVERSION | 34 |
| slimefun:DYNATECH_OCEAN_GROWTH_CHAMBER_MARK_2 | ITEM_CONVERSION | 34 |
| slimefun:DYNATECH_ORECHID | BLOCK_TRANSFORM | 3 |
| slimefun:DYNATECH_PETAL_APOTHECARY | DROPPED_ITEM_CRAFT | 1 |
| slimefun:DYNATECH_QUARTZMINERALIZED_APIARY | GENERATION | 3 |
| slimefun:DYNATECH_REDSTONEMINERALIZED_APIARY | GENERATION | 3 |
| slimefun:DYNATECH_REDSTONE_ALLOYMINERALIZED_APIARY | GENERATION | 3 |
| slimefun:DYNATECH_REINFORCED_ALLOYMINERALIZED_APIARY | GENERATION | 3 |
| slimefun:DYNATECH_SEED_PLUCKER | ITEM_CONVERSION | 38 |
| slimefun:DYNATECH_SILVERMINERALIZED_APIARY | GENERATION | 3 |
| slimefun:DYNATECH_SOLDERMINERALIZED_APIARY | GENERATION | 3 |
| slimefun:DYNATECH_STARDUST_GENERATOR | FUELED_GENERATION | 1 |
| slimefun:DYNATECH_STEELMINERALIZED_APIARY | GENERATION | 3 |
| slimefun:DYNATECH_SYNTHETIC_DIAMONDMINERALIZED_APIARY | GENERATION | 3 |
| slimefun:DYNATECH_SYNTHETIC_EMERALDMINERALIZED_APIARY | GENERATION | 3 |
| slimefun:DYNATECH_SYNTHETIC_SAPPHIREMINERALIZED_APIARY | GENERATION | 3 |
| slimefun:DYNATECH_TINMINERALIZED_APIARY | GENERATION | 3 |
| slimefun:DYNATECH_ZINCMINERALIZED_APIARY | GENERATION | 3 |
| slimefun:MOB_SIMULATION_CHAMBER | RANDOM_GENERATION | 2 |
| slimefun:enhanced_crafting_table | RECIPE_TYPE_REGISTRATION | 6 |
| slimefun:magic_workbench | RECIPE_TYPE_REGISTRATION | 3 |

## HOLD

| 代碼 | 裝置 | 原因 |
| --- | --- | --- |
| RECIPE_WITHOUT_EXECUTOR |  | dynatech:tree_growth_chamber 登錄配方沒有任何執行裝置 |
| INJECTION_FUEL_UNRESOLVED | slimefun:DYNATECH_FOOD_GENERATOR | CustomFood 食物值不在快照內，料理發電機的跨附屬燃料未展開 |
| NOT_A_RECIPE | slimefun:DYNATECH_ANTIGRAVITY_BUBBLE | 區域飛行效果，不處理物品 |
| NOT_A_RECIPE | slimefun:DYNATECH_WEATHER_CONTROLLER | 天氣控制，不產出物品 |
| NOT_A_RECIPE | slimefun:DYNATECH_POTION_SPRINKLER | 藥水效果散布，不產出物品 |
| NOT_A_RECIPE | slimefun:DYNATECH_BARBED_WIRE | 實體推擠，不處理物品 |
| NOT_A_RECIPE | slimefun:DYNATECH_WIRELESS_CHARGER | 無線充能，不產出物品 |
| NOT_A_RECIPE | slimefun:DYNATECH_BANDAID_MANAGER | 裝備飾帶裝卸，屬物品狀態轉換 |
| NOT_A_RECIPE | slimefun:DYNATECH_WIRELESS_ENERGY_POINT | 無線電力傳輸 |
| NOT_A_RECIPE | slimefun:DYNATECH_WIRELESS_ITEM_INPUT | 無線物流，不轉換物品 |
| NOT_A_RECIPE | slimefun:DYNATECH_WIRELESS_ITEM_OUTPUT | 無線物流，不轉換物品 |
| NOT_A_RECIPE | slimefun:DYNATECH_TESSERACT | 跨點傳輸，不轉換物品 |
| NOT_A_RECIPE | slimefun:DYNATECH_EXTERNAL_HEATER | 外部加熱原版熔爐，不定義配方 |
| NOT_A_RECIPE | slimefun:DYNATECH_DURABILITY_GENERATOR | 以任意可損耗工具耐久作燃料，非固定物品配方 |
| ENVIRONMENT_DEPENDENT | slimefun:DYNATECH_WATER_MILL | 依水流環境發電 |
| ENVIRONMENT_DEPENDENT | slimefun:DYNATECH_WATER_MILL_2 | 依水流環境發電 |
| ENVIRONMENT_DEPENDENT | slimefun:DYNATECH_WIND_MILL | 依高度與天候發電 |
| ENVIRONMENT_DEPENDENT | slimefun:DYNATECH_WIND_MILL_2 | 依高度與天候發電 |
| ENVIRONMENT_DEPENDENT | slimefun:DYNATECH_EGG_MILL | 依周圍實體發電 |
| ENVIRONMENT_DEPENDENT | slimefun:DYNATECH_EGG_MILL_2 | 依周圍實體發電 |

## 沿用核心執行器（跨 Provider 對帳）

| 裝置 | 執行器類別 | 覆寫方法 | 設定 | 限制 |
| --- | --- | --- | --- | --- |
| slimefun:DYNATECH_KITCHEN_AUTO_CRAFTER | SlimefunAutoCrafter |  | {"setCapacity":512,"setEnergyConsumption":16} |  |

## 多方塊建造資訊（不是配方，也不是加工消耗）

| 物品 | 用途 | 觸發格 | 方塊（格位：方塊） | 消耗 |
| --- | --- | --- | --- | --- |
| slimefun:DYNATECH_WITHER_SKELETON_GOLEM | WORLD_PLACEMENT | 4 | 1: carved_pumpkin、4: polished_blackstone、7: polished_blackstone | STRUCTURE_CONSUMED_PER_USE |

| 未列入的結構 | 代碼 | 原因 |
| --- | --- | --- |
| slimefun:DYNATECH_COAL_COKE_OVEN | CUSTOM_STRUCTURE_NOT_MODELLED | CokeOvenController 以自己的 3×3×3 條件判斷結構，尚未轉成建造資訊 |

## 核心電動機器衍生路線（依核心分派規則推導，未經實機驗證）

機器欄只含核心與本附屬的機器。核心也會派發給其他附屬中識別碼相同的機器，由 `scripts/lib/addon-core-links.cjs` 依各附屬宣告的機器關聯，不複製配方。

| 產物 | 材料 | 來源設備 | 機器（ticks） |
| --- | --- | --- | --- |
| slimefun:DYNATECH_ADVANCED_MACHINE_SCRAP ×8 | slimefun:PROGRAMMABLE_ANDROID_2 ×1 | slimefun:GRIND_STONE | slimefun:ELECTRIC_ORE_GRINDER (8)、slimefun:ELECTRIC_ORE_GRINDER_2 (2)、slimefun:ELECTRIC_ORE_GRINDER_3 (0) |
| slimefun:DYNATECH_MACHINE_SCRAP ×8 | slimefun:PROGRAMMABLE_ANDROID ×1 | slimefun:GRIND_STONE | slimefun:ELECTRIC_ORE_GRINDER (8)、slimefun:ELECTRIC_ORE_GRINDER_2 (2)、slimefun:ELECTRIC_ORE_GRINDER_3 (0) |
| slimefun:DYNATECH_STAINLESS_STEEL_INGOT ×1 | slimefun:STEEL_INGOT ×1、slimefun:IRON_DUST ×1、slimefun:ZINC_DUST ×1、slimefun:CARBON ×1 | slimefun:SMELTERY | slimefun:ELECTRIC_SMELTERY (24)、slimefun:ELECTRIC_SMELTERY_2 (8) |
| slimefun:DYNATECH_STAR_DUST ×1 | slimefun:STARDUST_METEOR ×1 | slimefun:GRIND_STONE | slimefun:ELECTRIC_ORE_GRINDER (8)、slimefun:ELECTRIC_ORE_GRINDER_2 (2)、slimefun:ELECTRIC_ORE_GRINDER_3 (0) |

| 本附屬提供的核心類機器 | 識別碼 | 速度 | 每 tick 耗電 | 輸入格 |
| --- | --- | --- | --- | --- |

| 未推導的來源 | 代碼 | 原因 |
| --- | --- | --- |

| 通用規則 | 機器 | 適用配方數 | 排除 |
| --- | --- | --- | --- |
| AUTO_CRAFTER | slimefun:ENHANCED_AUTO_CRAFTER | 81 | 0 |
| AUTO_CRAFTER | slimefun:ARMOR_AUTO_CRAFTER | 0 | 0 |
| AUTO_CRAFTER | slimefun:DYNATECH_KITCHEN_AUTO_CRAFTER | 0 | 0 |
| REDSTONE_MULTIBLOCK |  | — | 1 |

## 診斷

| 代碼 | 筆數 |
| --- | --- |
| UNEVALUATED_STATEMENT | 246 |
| UNRESOLVED_CONDITION | 14 |
| UNRESOLVED_LOOP | 1 |

## 待審中文名稱

| ID | Provider | zh-CN 參考 | en 參考 |
| --- | --- | --- | --- |
| slimefun:ALUMINUM_ESSENCE | exoticgarden |  |  |
| slimefun:ALUMINUM_PLANT | exoticgarden |  |  |
| slimefun:BLACKBERRY | exoticgarden |  |  |
| slimefun:BLACKBERRY_BUSH | exoticgarden |  |  |
| slimefun:BLACK_PEPPER | exoticgarden |  |  |
| slimefun:BLACK_PEPPER_BUSH | exoticgarden |  |  |
| slimefun:BLUEBERRY | exoticgarden |  |  |
| slimefun:BLUEBERRY_BUSH | exoticgarden |  |  |
| slimefun:CABBAGE | exoticgarden |  |  |
| slimefun:CABBAGE_BUSH | exoticgarden |  |  |
| slimefun:CHERRY | exoticgarden |  |  |
| slimefun:CHERRY_SAPLING | exoticgarden |  |  |
| slimefun:CILANTRO | exoticgarden |  |  |
| slimefun:CILANTRO_BUSH | exoticgarden |  |  |
| slimefun:COAL_ESSENCE | exoticgarden |  |  |
| slimefun:COAL_PLANT | exoticgarden |  |  |
| slimefun:COCONUT | exoticgarden |  |  |
| slimefun:COCONUT_SAPLING | exoticgarden |  |  |
| slimefun:COPPER_ESSENCE | exoticgarden |  |  |
| slimefun:COPPER_PLANT | exoticgarden |  |  |
| slimefun:CORN | exoticgarden |  |  |
| slimefun:CORN_BUSH | exoticgarden |  |  |
| slimefun:COWBERRY | exoticgarden |  |  |
| slimefun:COWBERRY_BUSH | exoticgarden |  |  |
| slimefun:CRANBERRY | exoticgarden |  |  |
| slimefun:CRANBERRY_BUSH | exoticgarden |  |  |
| slimefun:CURRY_LEAF | exoticgarden |  |  |
| slimefun:CURRY_LEAF_BUSH | exoticgarden |  |  |
| slimefun:DATA_INFUSER | infinityexpansion |  |  |
| slimefun:DIAMOND_ESSENCE | exoticgarden |  |  |
| slimefun:DIAMOND_PLANT | exoticgarden |  |  |
| slimefun:DIRT_ESSENCE | exoticgarden |  |  |
| slimefun:DIRT_PLANT | exoticgarden |  |  |
| slimefun:DRAGON_FRUIT | exoticgarden |  |  |
| slimefun:DRAGON_FRUIT_SAPLING | exoticgarden |  |  |
| slimefun:DYNATECH_ADVANCED_MACHINE_SCRAP | dynatech | 高级机器废料 | Advanced Machine Scrap |
| slimefun:DYNATECH_ADVANCED_ROBOTIC_BEE | dynatech | 高级机械蜜蜂 | Advanced Robotic Bee |
| slimefun:DYNATECH_ALUMINUMMINERALIZED_APIARY | dynatech | 矿化铝蜂箱 | Aluminum Mineralized Apiary |
| slimefun:DYNATECH_ALUMINUM_BRASSMINERALIZED_APIARY | dynatech | 矿化铝黄铜蜂箱 | Aluminum Brass Mineralized Apiary |
| slimefun:DYNATECH_ALUMINUM_BRONZEMINERALIZED_APIARY | dynatech | 矿化铝青铜蜂箱 | Aluminum Bronze Mineralized Apiary |
| slimefun:DYNATECH_ANCIENT_MACHINE_CORE | dynatech | 远古机器核心 | Ancient Machine Core |
| slimefun:DYNATECH_ANGEL_GEM | dynatech | 飞行宝石 | Flight Gem |
| slimefun:DYNATECH_ANTIGRAVITY_BUBBLE | dynatech | 反重力气泡 | Antigravity Bubble |
| slimefun:DYNATECH_AUTO_INPUT_UPGRADE | dynatech | 自动输入升级 | Auto Input Upgrade |
| slimefun:DYNATECH_AUTO_OUTPUT_UPGRADE | dynatech | 自动输出升级 | Auto Output Upgrade |
| slimefun:DYNATECH_BANDAID_MANAGER | dynatech | 物品带管理器 | Item Band Manager |
| slimefun:DYNATECH_BARBED_WIRE | dynatech | 铁丝网 | Barbed Wire |
| slimefun:DYNATECH_BEE | dynatech | 蜜蜂 | Bee |
| slimefun:DYNATECH_BILLONMINERALIZED_APIARY | dynatech | 矿化银铜合金蜂箱 | Billon Mineralized Apiary |
| slimefun:DYNATECH_BRASSMINERALIZED_APIARY | dynatech | 矿化黄铜蜂箱 | Brass Mineralized Apiary |
| slimefun:DYNATECH_CARBONADOMINERALIZED_APIARY | dynatech | 矿化黑金刚石蜂箱 | Carbonado Mineralized Apiary |
| slimefun:DYNATECH_COALMINERALIZED_APIARY | dynatech | 矿化煤炭蜂箱 | Coal Mineralized Apiary |
| slimefun:DYNATECH_COAL_COKE | dynatech | 煤焦炭 | Coal Coke |
| slimefun:DYNATECH_COAL_COKE_OVEN | dynatech | 焦炭炉控制器 | Coke Oven Controller |
| slimefun:DYNATECH_COBALTMINERALIZED_APIARY | dynatech | 矿化钴蜂箱 | Cobalt Mineralized Apiary |
| slimefun:DYNATECH_COPPERMINERALIZED_APIARY | dynatech | 矿化铜蜂箱 | Copper Mineralized Apiary |
| slimefun:DYNATECH_CORINTHIAN_BRONZEMINERALIZED_APIARY | dynatech | 矿化科林斯青铜蜂箱 | Corinthian Bronze Mineralized Apiary |
| slimefun:DYNATECH_DAMASCUS_STEELMINERALIZED_APIARY | dynatech | 矿化大马士革钢蜂箱 | Damascus Steel Mineralized Apiary |
| slimefun:DYNATECH_DEGRADED_EGG_MILL | dynatech | 老化的龙蛋磨坊 | Degraded Dragon Egg Mill |
| slimefun:DYNATECH_DEGRADED_EGG_MILL_2 | dynatech | 老化的龙蛋涡轮机 | Degraded Dragon Egg Turbine |
| slimefun:DYNATECH_DEGRADED_WATER_MILL | dynatech | 老化的水磨坊 | Degraded Water Mill |
| slimefun:DYNATECH_DEGRADED_WATER_MILL_2 | dynatech | 老化的水力涡轮机 | Degraded Hydro Turbine |
| slimefun:DYNATECH_DEGRADED_WIND_MILL | dynatech | 老化的风磨坊 | Degraded Wind Mill |
| slimefun:DYNATECH_DEGRADED_WIND_MILL_2 | dynatech | 老化的风力涡轮机 | Degraded Wind Turbine |
| slimefun:DYNATECH_DIAMONDMINERALIZED_APIARY | dynatech | 矿化钻石蜂箱 | Diamond Mineralized Apiary |
| slimefun:DYNATECH_DIAMOND_MACHINE_CORE | dynatech | 钻石机器核心 | Diamond Machine Core |
| slimefun:DYNATECH_DIMENSIONAL_HOME | dynatech | 次元之家 | Dimensional Home |
| slimefun:DYNATECH_DURABILITY_GENERATOR | dynatech | 削片发电机 | Chipping Generator |
| slimefun:DYNATECH_DURALUMINMINERALIZED_APIARY | dynatech | 矿化硬铝蜂箱 | Duralumin Mineralized Apiary |
| slimefun:DYNATECH_EGG_MILL | dynatech | 龙蛋磨坊 | Dragon Egg Mill |
| slimefun:DYNATECH_EGG_MILL_2 | dynatech | 龙蛋涡轮机 | Dragon Egg Turbine |
| slimefun:DYNATECH_ELECTRICAL_STIMULATOR | dynatech | 电刺激器 | Electrical Stimulator |
| slimefun:DYNATECH_EMERALDMINERALIZED_APIARY | dynatech | 矿化绿宝石蜂箱 | Emerald Mineralized Apiary |
| slimefun:DYNATECH_ENCHANTED_MACHINE_CORE | dynatech | 附魔机器核心 | Enchanted Machine Core |
| slimefun:DYNATECH_END_GROWTH_CHAMBER | dynatech | 末地生长室 | End Growth Chamber |
| slimefun:DYNATECH_END_GROWTH_CHAMBER_MARK_2 | dynatech | 末地生长室 MK2 | End Growth Chamber MK2 |
| slimefun:DYNATECH_ENERGY_INPUT_COMPONENT | dynatech | 能量输入组件 | Energy Input Component |
| slimefun:DYNATECH_ENERGY_OUTPUT_COMPONENT | dynatech | 能量输出组件 | Energy Output Component |
| slimefun:DYNATECH_ENERGY_STORAGE_COMPONENT | dynatech | 储能组件 | Energy Storage Component |
| slimefun:DYNATECH_EXTERNAL_HEATER | dynatech | 外部加热器 | External Heater |
| slimefun:DYNATECH_FERROSILICONMINERALIZED_APIARY | dynatech | 矿化硅铁合金蜂箱 | Ferrosilicon Mineralized Apiary |
| slimefun:DYNATECH_FLUID_TANK | dynatech | 流体储罐 | Fluid Tank |
| slimefun:DYNATECH_FOOD_GENERATOR | dynatech | 烹饪发电机 | Culinary Generator |
| slimefun:DYNATECH_GHOSTLY_ESSENCE | dynatech | 幽灵精华 | Ghostly Essence |
| slimefun:DYNATECH_GILDED_IRONMINERALIZED_APIARY | dynatech | 矿化镀金铁蜂箱 | Gilded Iron Mineralized Apiary |
| slimefun:DYNATECH_GOLDMINERALIZED_APIARY | dynatech | 矿化金蜂箱 | Gold Mineralized Apiary |
| slimefun:DYNATECH_GROWTH_CHAMBER | dynatech | 生长室 | Growth Chamber |
| slimefun:DYNATECH_GROWTH_CHAMBER_MARK_2 | dynatech | 生长室 MK2 | Growth Chamber MK2 |
| slimefun:DYNATECH_HARDENED_METALMINERALIZED_APIARY | dynatech | 矿化硬化金属蜂箱 | Hardened Metal Mineralized Apiary |
| slimefun:DYNATECH_HASTE_ITEM_BAND | dynatech | 急迫物品带 | Hasty Item Band |
| slimefun:DYNATECH_HEALTH_ITEM_BAND | dynatech | 生命物品带 | Healthy Item Band |
| slimefun:DYNATECH_HONEY_BUCKET | dynatech | 蜂蜜桶 | Honey Bucket |
| slimefun:DYNATECH_INVENTORY_FILTER | dynatech | 物品栏过滤器 | Inventory Filter |
| slimefun:DYNATECH_IRONMINERALIZED_APIARY | dynatech | 矿化铁蜂箱 | Iron Mineralized Apiary |
| slimefun:DYNATECH_IRON_MACHINE_CORE | dynatech | 铁质机器核心 | Iron Machine Core |
| slimefun:DYNATECH_KITCHEN_AUTO_CRAFTER | dynatech | 厨房自动合成器 | Kitchen Auto Crafter |
| slimefun:DYNATECH_LAPIS_LAZULIMINERALIZED_APIARY | dynatech | 矿化青金石蜂箱 | Lapis Lazuli Mineralized Apiary |
| slimefun:DYNATECH_LAVA_BOTTLE | dynatech | 熔岩瓶 | Lava Bottle |
| slimefun:DYNATECH_LEADMINERALIZED_APIARY | dynatech | 矿化铅蜂箱 | Lead Mineralized Apiary |
| slimefun:DYNATECH_LIQUID_TANK | dynatech | 便携式液体储罐 | Portable Liquid Tank |
| slimefun:DYNATECH_LIVINGROCK | dynatech | 活石 | Livingrock |
| slimefun:DYNATECH_LIVINGWOOD | dynatech | 活木 | Livingwood |
| slimefun:DYNATECH_MACHINE_SCRAP | dynatech | 机器废料 | Machine Scrap |
| slimefun:DYNATECH_MAGNESIUMMINERALIZED_APIARY | dynatech | 矿化镁蜂箱 | Magnesium Mineralized Apiary |
| slimefun:DYNATECH_MATERIAL_HIVE | dynatech | 材料蜂巢 | Material Hive |
| slimefun:DYNATECH_MILK_BOTTLE | dynatech | 牛奶瓶 | Milk Bottle |
| slimefun:DYNATECH_NETHERITEMINERALIZED_APIARY | dynatech | 矿化下界合金蜂箱 | Netherite Mineralized Apiary |
| slimefun:DYNATECH_NETHER_GROWTH_CHAMBER | dynatech | 下界生长室 | Nether Growth Chamber |
| slimefun:DYNATECH_NETHER_GROWTH_CHAMBER_MARK_2 | dynatech | 下界生长室 MK2 | Nether Growth Chamber MK2 |
| slimefun:DYNATECH_NICKELMINERALIZED_APIARY | dynatech | 矿化镍蜂箱 | Nickel Mineralized Apiary |
| slimefun:DYNATECH_OCEAN_GROWTH_CHAMBER | dynatech | 海洋生长室 | Ocean Growth Chamber |
| slimefun:DYNATECH_OCEAN_GROWTH_CHAMBER_MARK_2 | dynatech | 海洋生长室 MK2 | Ocean Growth Chamber MK2 |
| slimefun:DYNATECH_ORECHID | dynatech | 矿石兰花 | Orechid |
| slimefun:DYNATECH_PETAL_APOTHECARY | dynatech | 花瓣药剂台 | Petal Apothecary |
| slimefun:DYNATECH_PICNIC_BASKET | dynatech | 野餐篮 | Picnic Basket |
| slimefun:DYNATECH_POTION_BUCKET | dynatech | 药水桶 | Potion Bucket |
| slimefun:DYNATECH_POTION_SPRINKLER | dynatech | 药水喷洒器 | Potion Sprinkler |
| slimefun:DYNATECH_QUARTZMINERALIZED_APIARY | dynatech | 矿化石英蜂箱 | Quartz Mineralized Apiary |
| slimefun:DYNATECH_RECIPE_BOOK | dynatech | 配方书 | Recipe Book |
| slimefun:DYNATECH_REDSTONEMINERALIZED_APIARY | dynatech | 矿化红石蜂箱 | Redstone Mineralized Apiary |
| slimefun:DYNATECH_REDSTONE_ALLOYMINERALIZED_APIARY | dynatech | 矿化红石合金蜂箱 | Redstone Alloy Mineralized Apiary |
| slimefun:DYNATECH_REINFORCED_ALLOYMINERALIZED_APIARY | dynatech | 矿化强化合金蜂箱 | Reinforced Alloy Mineralized Apiary |
| slimefun:DYNATECH_ROBOTIC_BEE | dynatech | 机械蜜蜂 | Robotic Bee |
| slimefun:DYNATECH_SCOOP | dynatech | 捕捉勺 | Scoop |
| slimefun:DYNATECH_SEED_PLUCKER | dynatech | 种子采摘机 | Seed Plucker |
| slimefun:DYNATECH_SILVERMINERALIZED_APIARY | dynatech | 矿化银蜂箱 | Silver Mineralized Apiary |
| slimefun:DYNATECH_SOLDERMINERALIZED_APIARY | dynatech | 矿化焊锡蜂箱 | Solder Mineralized Apiary |
| slimefun:DYNATECH_SOUL_BOUND_PICNIC_BASKET | dynatech | 灵魂绑定野餐篮 | Soulbound Picnic Basket |
| slimefun:DYNATECH_STAINLESS_STEEL_INGOT | dynatech | 不锈钢锭 | Stainless Steel Ingot |
| slimefun:DYNATECH_STAINLESS_STEEL_ROTOR | dynatech | 不锈钢转子 | Stainless Steel Rotor |
| slimefun:DYNATECH_STARDUST_GENERATOR | dynatech | 星尘反应堆 | Stardust Reactor |
| slimefun:DYNATECH_STAR_DUST | dynatech | 星尘 | Star Dust |
| slimefun:DYNATECH_STEELMINERALIZED_APIARY | dynatech | 矿化钢蜂箱 | Steel Mineralized Apiary |
| slimefun:DYNATECH_STONE_MACHINE_CORE | dynatech | 石质机器核心 | Stone Machine Core |
| slimefun:DYNATECH_SYNTHETIC_DIAMONDMINERALIZED_APIARY | dynatech | 矿化合成钻石蜂箱 | Synthetic Diamond Mineralized Apiary |
| slimefun:DYNATECH_SYNTHETIC_EMERALDMINERALIZED_APIARY | dynatech | 矿化合成绿宝石蜂箱 | Synthetic Emerald Mineralized Apiary |
| slimefun:DYNATECH_SYNTHETIC_SAPPHIREMINERALIZED_APIARY | dynatech | 矿化合成蓝宝石蜂箱 | Synthetic Sapphire Mineralized Apiary |
| slimefun:DYNATECH_TESSERACT | dynatech | 超立方体 | Tesseract |
| slimefun:DYNATECH_TESSERACTING_OBJECT | dynatech | 超立方体物体 | Tesseracting Object |
| slimefun:DYNATECH_TESSERACT_BINDER | dynatech | 超立方体绑定器 | Tesseract Binder |
| slimefun:DYNATECH_TINMINERALIZED_APIARY | dynatech | 矿化锡蜂箱 | Tin Mineralized Apiary |
| slimefun:DYNATECH_VEX_GEM | dynatech | 恼鬼宝石 | Vex Gem |
| slimefun:DYNATECH_WATER_MILL | dynatech | 水磨坊 | Water Mill |
| slimefun:DYNATECH_WATER_MILL_2 | dynatech | 水力涡轮机 | Hydro Turbine |
| slimefun:DYNATECH_WEATHER_CONTROLLER | dynatech | 天气控制器 | Weather Controller |
| slimefun:DYNATECH_WIND_MILL | dynatech | 风磨坊 | Wind Mill |
| slimefun:DYNATECH_WIND_MILL_2 | dynatech | 风力涡轮机 | Wind Turbine |
| slimefun:DYNATECH_WIRELESS_CHARGER | dynatech | 无线充电器 | Wireless Charger |
| slimefun:DYNATECH_WIRELESS_ENERGY_BANK | dynatech | 无线能量库 | Wireless Energy Bank |
| slimefun:DYNATECH_WIRELESS_ENERGY_POINT | dynatech | 无线能量点 | Wireless Energy Point |
| slimefun:DYNATECH_WIRELESS_ITEM_INPUT | dynatech | 无线物品输入 | Wireless Item Input |
| slimefun:DYNATECH_WIRELESS_ITEM_OUTPUT | dynatech | 无线物品输出 | Wireless Item Output |
| slimefun:DYNATECH_WITHER_SKELETON_GOLEM | dynatech | 凋零傀儡多方块结构 | Wither Golem MultiBlock |
| slimefun:DYNATECH_WOOD_MACHINE_CORE | dynatech | 木质机器核心 | Wood Machine Core |
| slimefun:DYNATECH_ZINCMINERALIZED_APIARY | dynatech | 矿化锌蜂箱 | Zinc Mineralized Apiary |
| slimefun:ELDERBERRY | exoticgarden |  |  |
| slimefun:ELDERBERRY_BUSH | exoticgarden |  |  |
| slimefun:EMERALD_ESSENCE | exoticgarden |  |  |
| slimefun:EMERALD_PLANT | exoticgarden |  |  |
| slimefun:EMPTY_DATA_CARD | infinityexpansion |  |  |
| slimefun:ENDER_ESSENCE | exoticgarden |  |  |
| slimefun:ENDER_PLANT | exoticgarden |  |  |
| slimefun:GARLIC | exoticgarden |  |  |
| slimefun:GARLIC_BUSH | exoticgarden |  |  |
| slimefun:GLOWSTONE_ESSENCE | exoticgarden |  |  |
| slimefun:GLOWSTONE_PLANT | exoticgarden |  |  |
| slimefun:GOLD_ESSENCE | exoticgarden |  |  |
| slimefun:GOLD_PLANT | exoticgarden |  |  |
| slimefun:GRAPE | exoticgarden |  |  |
| slimefun:GRAPE_BUSH | exoticgarden |  |  |
| slimefun:IRON_ESSENCE | exoticgarden |  |  |
| slimefun:IRON_PLANT | exoticgarden |  |  |
| slimefun:LAPIS_ESSENCE | exoticgarden |  |  |
| slimefun:LAPIS_PLANT | exoticgarden |  |  |
| slimefun:LEAD_ESSENCE | exoticgarden |  |  |
| slimefun:LEAD_PLANT | exoticgarden |  |  |
| slimefun:LEMON | exoticgarden |  |  |
| slimefun:LEMON_SAPLING | exoticgarden |  |  |
| slimefun:LETTUCE | exoticgarden |  |  |
| slimefun:LETTUCE_BUSH | exoticgarden |  |  |
| slimefun:LIME | exoticgarden |  |  |
| slimefun:LIME_SAPLING | exoticgarden |  |  |
| slimefun:MOB_SIMULATION_CHAMBER | infinityexpansion |  |  |
| slimefun:MUSTARD_SEED | exoticgarden |  |  |
| slimefun:MUSTARD_SEED_BUSH | exoticgarden |  |  |
| slimefun:NETHERITE_ESSENCE | exoticgarden |  |  |
| slimefun:NETHERITE_PLANT | exoticgarden |  |  |
| slimefun:OAK_APPLE | exoticgarden |  |  |
| slimefun:OAK_APPLE_SAPLING | exoticgarden |  |  |
| slimefun:OBSIDIAN_ESSENCE | exoticgarden |  |  |
| slimefun:OBSIDIAN_PLANT | exoticgarden |  |  |
| slimefun:ONION | exoticgarden |  |  |
| slimefun:ONION_BUSH | exoticgarden |  |  |
| slimefun:ORANGE | exoticgarden |  |  |
| slimefun:ORANGE_SAPLING | exoticgarden |  |  |
| slimefun:PEACH | exoticgarden |  |  |
| slimefun:PEACH_SAPLING | exoticgarden |  |  |
| slimefun:PEAR | exoticgarden |  |  |
| slimefun:PEAR_SAPLING | exoticgarden |  |  |
| slimefun:PHANTOM_DATA_CARD | dynatech |  | Phantom Data Card |
| slimefun:PINEAPPLE | exoticgarden |  |  |
| slimefun:PINEAPPLE_BUSH | exoticgarden |  |  |
| slimefun:PLUM | exoticgarden |  |  |
| slimefun:PLUM_SAPLING | exoticgarden |  |  |
| slimefun:POMEGRANATE | exoticgarden |  |  |
| slimefun:POMEGRANATE_SAPLING | exoticgarden |  |  |
| slimefun:QUARTZ_ESSENCE | exoticgarden |  |  |
| slimefun:QUARTZ_PLANT | exoticgarden |  |  |
| slimefun:RASPBERRY | exoticgarden |  |  |
| slimefun:RASPBERRY_BUSH | exoticgarden |  |  |
| slimefun:REDSTONE_ESSENCE | exoticgarden |  |  |
| slimefun:REDSTONE_PLANT | exoticgarden |  |  |
| slimefun:RED_BELL_PEPPER | exoticgarden |  |  |
| slimefun:RED_BELL_PEPPER_BUSH | exoticgarden |  |  |
| slimefun:SILVER_ESSENCE | exoticgarden |  |  |
| slimefun:SILVER_PLANT | exoticgarden |  |  |
| slimefun:SLIME_ESSENCE | exoticgarden |  |  |
| slimefun:SLIME_PLANT | exoticgarden |  |  |
| slimefun:STARDUST_METEOR | dynatech | 星尘陨石 | Stardust Meteor |
| slimefun:STRAWBERRY | exoticgarden |  |  |
| slimefun:STRAWBERRY_BUSH | exoticgarden |  |  |
| slimefun:SWEET_POTATO | exoticgarden |  |  |
| slimefun:SWEET_POTATO_BUSH | exoticgarden |  |  |
| slimefun:TEA_LEAF | exoticgarden |  |  |
| slimefun:TEA_LEAF_BUSH | exoticgarden |  |  |
| slimefun:TIN_ESSENCE | exoticgarden |  |  |
| slimefun:TIN_PLANT | exoticgarden |  |  |
| slimefun:TOMATO | exoticgarden |  |  |
| slimefun:TOMATO_BUSH | exoticgarden |  |  |
| slimefun:VEX_DATA_CARD | dynatech |  | Vex Data Card |
