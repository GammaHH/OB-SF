# exoticgarden 覆蓋率與證據報告

## 分母與結果

| 項目 | 數量 |
| --- | --- |
| 實機註冊物品（獨立分母） | 264 |
| 靜態解析物品 | 264 |
| 靜態解析註冊配方 | 264 |
| 與實機註冊一致 | 264 |
| 與實機註冊不一致 | 0 |
| 實機有、原始碼未解析 | 0 |
| 加工配方／機器流程 | 225 |
| HOLD（含非配方與環境依賴） | 5 |
| 沿用核心執行器的裝置 | 0 |
| 待審中文名稱 | 264 |

## 引用的物品與裝置（依提供者）

| 提供者 | 不同 ID 數 |
| --- | --- |
| exoticgarden | 264 |
| minecraft | 74 |
| slimefun5 | 18 |

RecipeType 鍵（不是物品，不列入中文名稱）：exoticgarden:breaking_grass、exoticgarden:chunk_populate、exoticgarden:grass_seeds_use、exoticgarden:grow_tree、exoticgarden:harvest_bush、exoticgarden:harvest_plant、exoticgarden:harvest_tree、exoticgarden:kitchen、exoticgarden:tree_leaves、slimefun:enhanced_crafting_table、slimefun:grind_stone、slimefun:juicer、slimefun:multiblock

## 證據層級

| 層級 | 註冊配方 | 加工流程 |
| --- | --- | --- |
| SOURCE_VERIFIED | 264 | 225 |
| JAR_SOURCE_PARITY_VERIFIED | 264 | 225 |
| JAR_SOURCE_PARITY_PARTIAL | 0 | 0 |
| REGISTRATION_VERIFIED | 264 | 0 |
| REGISTRATION_DERIVED | 0 | 0 |
| EXECUTION_VERIFIED | 0 | 0 |

加工流程沒有任何一筆取得 EXECUTION_VERIFIED；實機註冊快照不含機器加工配方。
REGISTRATION_VERIFIED 只限已綁定快照所觀察到的註冊內容。匯出包 manifest 記錄了擷取當時的附屬 JAR 雜湊，且與鎖定值相符；registry 本身不含 sessionId 與設定檔雜湊。

## 加工流程（依裝置）

| 裝置 | 機制 | 筆數 |
| --- | --- | --- |
| exoticgarden:breaking_grass | WORLD_DROP | 1 |
| exoticgarden:chunk_populate | WORLD_GENERATION | 33 |
| exoticgarden:grass_seeds_use | BLOCK_TRANSFORM | 1 |
| exoticgarden:grow_tree | WORLD_GROWTH | 11 |
| exoticgarden:harvest_plant | WORLD_HARVEST | 41 |
| exoticgarden:harvest_tree | WORLD_HARVEST | 11 |
| exoticgarden:tree_leaves | WORLD_DROP | 11 |
| slimefun:CROOK | TOOL_COLLECTION | 8 |
| slimefun:KITCHEN | MULTIBLOCK_CRAFT | 108 |

## HOLD

| 代碼 | 裝置 | 原因 |
| --- | --- | --- |
| YIELD_PER_SAPLING_UNKNOWN |  | 每株樹苗的果實數取決於伺服器上的 schematic 與周圍方塊，未推定 |
| DROP_KEY_OVERWRITTEN |  | slimefun:CHERRY_SAPLING 標示由破壞草地取得，但同名掉落鍵已被另一項物品取代，實際掉落表不含它 |
| MATERIAL_UNAVAILABLE | slimefun:CROOK | azalea_leaves 沒有同名樹苗；原始碼會以空材質建立物品，實際結果需執行驗證 |
| MATERIAL_UNAVAILABLE | slimefun:CROOK | flowering_azalea_leaves 沒有同名樹苗；原始碼會以空材質建立物品，實際結果需執行驗證 |
| MATERIAL_UNAVAILABLE | slimefun:CROOK | mangrove_leaves 沒有同名樹苗；原始碼會以空材質建立物品，實際結果需執行驗證 |

## 沿用核心執行器（跨 Provider 對帳）

| 裝置 | 執行器類別 | 覆寫方法 | 設定 | 限制 |
| --- | --- | --- | --- | --- |

## 多方塊建造資訊（不是配方，也不是加工消耗）

| 物品 | 用途 | 觸發格 | 方塊（格位：方塊） | 消耗 |
| --- | --- | --- | --- | --- |
| slimefun:KITCHEN | EQUIPMENT_CONSTRUCTION | 4 | 0: brick_stairs、1: brick_stairs、2: bricks、3: stone_pressure_plate、4: iron_trapdoor、5: bookshelf、6: furnace、7: dispenser、8: crafting_table | NOT_CONSUMED_BY_CRAFTING |

| 未列入的結構 | 代碼 | 原因 |
| --- | --- | --- |

## 核心電動機器衍生路線（依核心分派規則推導，未經實機驗證）

機器欄只含核心與本附屬的機器。核心也會派發給其他附屬中識別碼相同的機器，由 `scripts/lib/addon-core-links.cjs` 依各附屬宣告的機器關聯，不複製配方。

| 產物 | 材料 | 來源設備 | 機器（ticks） |
| --- | --- | --- | --- |
| slimefun:CORNMEAL ×1 | slimefun:CORN ×1 | slimefun:GRIND_STONE | slimefun:ELECTRIC_ORE_GRINDER (8)、slimefun:ELECTRIC_ORE_GRINDER_2 (2)、slimefun:ELECTRIC_ORE_GRINDER_3 (0) |
| slimefun:ICE_CUBE ×4 | minecraft:ice ×1 | slimefun:GRIND_STONE | slimefun:ELECTRIC_ORE_GRINDER (8)、slimefun:ELECTRIC_ORE_GRINDER_2 (2)、slimefun:ELECTRIC_ORE_GRINDER_3 (0) |
| slimefun:MAYO ×1 | minecraft:egg ×1 | slimefun:GRIND_STONE | slimefun:ELECTRIC_ORE_GRINDER (8)、slimefun:ELECTRIC_ORE_GRINDER_2 (2)、slimefun:ELECTRIC_ORE_GRINDER_3 (0) |
| slimefun:MUSTARD ×1 | slimefun:MUSTARD_SEED ×1 | slimefun:GRIND_STONE | slimefun:ELECTRIC_ORE_GRINDER (8)、slimefun:ELECTRIC_ORE_GRINDER_2 (2)、slimefun:ELECTRIC_ORE_GRINDER_3 (0) |

| 本附屬提供的核心類機器 | 識別碼 | 速度 | 每 tick 耗電 | 輸入格 |
| --- | --- | --- | --- | --- |

| 未推導的來源 | 代碼 | 原因 |
| --- | --- | --- |

| 通用規則 | 機器 | 適用配方數 | 排除 |
| --- | --- | --- | --- |
| AUTO_CRAFTER | slimefun:ENHANCED_AUTO_CRAFTER | 63 | 0 |
| AUTO_CRAFTER | slimefun:ARMOR_AUTO_CRAFTER | 0 | 0 |
| REDSTONE_MULTIBLOCK | slimefun:KITCHEN | — | 0 |

## 診斷

| 代碼 | 筆數 |
| --- | --- |
| UNRESOLVED_CONDITION | 64 |
| UNEVALUATED_STATEMENT | 118 |
| UNRESOLVED_LOOP | 1 |

## 待審中文名稱

| ID | Provider | zh-CN 參考 | en 參考 |
| --- | --- | --- | --- |
| slimefun:ALUMINUM_ESSENCE | exoticgarden | 魔法精华 | Magical Essence |
| slimefun:ALUMINUM_PLANT | exoticgarden | 铝植株 | Aluminum Plant |
| slimefun:APPLE_PEAR_CAKE | exoticgarden | 苹果梨蛋糕 | Apple Pear Cake |
| slimefun:BACON | exoticgarden | 培根 | Bacon |
| slimefun:BACON_BURGER | exoticgarden | 培根汉堡 | Bacon Burger |
| slimefun:BACON_CHEESEBURGER | exoticgarden | 培根芝士汉堡 | Bacon Cheeseburger |
| slimefun:BACON_SANDWICH | exoticgarden | 培根三明治 | Bacon Sandwich |
| slimefun:BACON_WRAPPED_CHEESE_FILLED_HOT_DOG | exoticgarden | 培根芝士夹心热狗 | Bacon wrapped Cheese filled Hot Dog |
| slimefun:BAGEL | exoticgarden | 贝果 | Bagel |
| slimefun:BBQ_BACON_WRAPPED_HOT_DOG | exoticgarden | 烧烤培根卷热狗 | BBQ Bacon wrapped Hot Dog |
| slimefun:BBQ_DOUBLE_BACON_WRAPPED_HOT_DOG_IN_A_TORTILLA_WITH_CHEESE | exoticgarden | 芝士玉米饼双层培根烧烤热狗 | BBQ Double Bacon wrapped Hot Dog in a Tortilla with Cheese |
| slimefun:BBQ_SAUCE | exoticgarden | 烧烤酱 | BBQ Sauce |
| slimefun:BISCUIT | exoticgarden | 饼干 | Biscuit |
| slimefun:BISCUITS_GRAVY | exoticgarden | 饼干配乡村肉汁 | Biscuits and Country Gravy |
| slimefun:BLACKBERRY | exoticgarden | 黑莓 | Blackberry |
| slimefun:BLACKBERRY_BUSH | exoticgarden | 黑莓灌木 | Blackberry Bush |
| slimefun:BLACKBERRY_COBBLER | exoticgarden | 黑莓酥派 | Blackberry Cobbler |
| slimefun:BLACKBERRY_JELLY_SANDWICH | exoticgarden | 黑莓果酱三明治 | Blackberry Jelly Sandwich |
| slimefun:BLACKBERRY_JUICE | exoticgarden | 黑莓果汁 | Blackberry Juice |
| slimefun:BLACKBERRY_PIE | exoticgarden | 黑莓派 | Blackberry Pie |
| slimefun:BLACKBERRY_SMOOTHIE | exoticgarden | 黑莓冰沙 | Blackberry Smoothie |
| slimefun:BLACK_PEPPER | exoticgarden | 黑胡椒 | Black Pepper |
| slimefun:BLACK_PEPPER_BUSH | exoticgarden | 黑胡椒植株 | Black Pepper Plant |
| slimefun:BLT | exoticgarden | BLT三明治 | BLT |
| slimefun:BLUEBERRY | exoticgarden | 蓝莓 | Blueberry |
| slimefun:BLUEBERRY_BUSH | exoticgarden | 蓝莓灌木 | Blueberry Bush |
| slimefun:BLUEBERRY_CHEESECAKE | exoticgarden | 蓝莓芝士蛋糕 | Blueberry Cheesecake |
| slimefun:BLUEBERRY_JELLY_SANDWICH | exoticgarden | 蓝莓果酱三明治 | Blueberry Jelly Sandwich |
| slimefun:BLUEBERRY_JUICE | exoticgarden | 蓝莓果汁 | Blueberry Juice |
| slimefun:BLUEBERRY_MUFFIN | exoticgarden | 蓝莓松饼 | Blueberry Muffin |
| slimefun:BLUEBERRY_PANCAKES | exoticgarden | 蓝莓煎饼 | Blueberry Pancakes |
| slimefun:BLUEBERRY_PIE | exoticgarden | 蓝莓派 | Blueberry Pie |
| slimefun:BLUEBERRY_SMOOTHIE | exoticgarden | 蓝莓冰沙 | Blueberry Smoothie |
| slimefun:BOSTON_CREAM_PIE | exoticgarden | 波士顿奶油派 | Boston Cream Pie |
| slimefun:BROWN_SUGAR | exoticgarden | 红糖 | Brown Sugar |
| slimefun:BURRITO | exoticgarden | 墨西哥卷饼 | Burrito |
| slimefun:CABBAGE | exoticgarden | 卷心菜 | Cabbage |
| slimefun:CABBAGE_BUSH | exoticgarden | 卷心菜植株 | Cabbage Plant |
| slimefun:CARROT_CAKE | exoticgarden | 胡萝卜蛋糕 | Carrot Cake |
| slimefun:CHEESEBURGER | exoticgarden | 芝士汉堡 | Cheeseburger |
| slimefun:CHEESECAKE | exoticgarden | 芝士蛋糕 | Cheesecake |
| slimefun:CHERRY | exoticgarden | 樱桃 | Cherry |
| slimefun:CHERRY_CHEESECAKE | exoticgarden | 樱桃芝士蛋糕 | Cherry Cheesecake |
| slimefun:CHERRY_ICED_TEA | exoticgarden | 樱桃冰茶 | Cherry Iced Tea |
| slimefun:CHERRY_JUICE | exoticgarden | 樱桃果汁 | Cherry Juice |
| slimefun:CHERRY_PIE | exoticgarden | 樱桃派 | Cherry Pie |
| slimefun:CHERRY_SAPLING | exoticgarden | 樱桃树苗 | Cherry Sapling |
| slimefun:CHICKEN_BURGER | exoticgarden | 鸡肉汉堡 | Chickenburger |
| slimefun:CHICKEN_BURRITO | exoticgarden | 鸡肉卷饼 | Chicken Burrito |
| slimefun:CHICKEN_CHEESEBURGER | exoticgarden | 鸡肉芝士汉堡 | Chicken Cheeseburger |
| slimefun:CHICKEN_CURRY | exoticgarden | 咖喱鸡 | Chicken Curry |
| slimefun:CHICKEN_POT_PIE | exoticgarden | 鸡肉派 | Chicken Pot Pie |
| slimefun:CHICKEN_SANDWICH | exoticgarden | 鸡肉三明治 | Chicken Sandwich |
| slimefun:CHOCOLATE_BAR | exoticgarden | 巧克力棒 | Chocolate Bar |
| slimefun:CHOCOLATE_CAKE | exoticgarden | 巧克力蛋糕 | Chocolate Cake |
| slimefun:CHOCOLATE_CHIP_MUFFIN | exoticgarden | 巧克力豆松饼 | Chocolate Chip Muffin |
| slimefun:CHOCOLATE_PEAR_CAKE | exoticgarden | 巧克力梨蛋糕 | Chocolate Pear Cake |
| slimefun:CHOCOLATE_STRAWBERRY | exoticgarden | 巧克力草莓 | Chocolate Strawberry |
| slimefun:CILANTRO | exoticgarden | 香菜 | Cilantro |
| slimefun:CILANTRO_BUSH | exoticgarden | 香菜植株 | Cilantro Plant |
| slimefun:CLUB_SANDWICH | exoticgarden | 总汇三明治 | Club Sandwich |
| slimefun:COAL_ESSENCE | exoticgarden | 魔法精华 | Magical Essence |
| slimefun:COAL_PLANT | exoticgarden | 煤炭植株 | Coal Plant |
| slimefun:COCONUT | exoticgarden | 椰子 | Coconut |
| slimefun:COCONUT_CHICKEN_CURRY | exoticgarden | 椰香咖喱鸡 | Coconut Chicken Curry |
| slimefun:COCONUT_MILK | exoticgarden | 椰子奶 | Coconut Milk |
| slimefun:COCONUT_SAPLING | exoticgarden | 椰子树苗 | Coconut Sapling |
| slimefun:COPPER_ESSENCE | exoticgarden | 魔法精华 | Magical Essence |
| slimefun:COPPER_PLANT | exoticgarden | 铜植株 | Copper Plant |
| slimefun:CORN | exoticgarden | 玉米 | Corn |
| slimefun:CORNMEAL | exoticgarden | 玉米粉 | Cornmeal |
| slimefun:CORN_BUSH | exoticgarden | 玉米植株 | Corn Plant |
| slimefun:CORN_ON_THE_COB | exoticgarden | 玉米棒 | Corn on the Cob |
| slimefun:COUNTRY_GRAVY | exoticgarden | 乡村肉汁 | Country Gravy |
| slimefun:COWBERRY | exoticgarden | 越橘 | Cowberry |
| slimefun:COWBERRY_BUSH | exoticgarden | 越橘灌木 | Cowberry Bush |
| slimefun:COWBERRY_JELLY_SANDWICH | exoticgarden | 越橘果酱三明治 | Cowberry Jelly Sandwich |
| slimefun:COWBERRY_JUICE | exoticgarden | 越橘果汁 | Cowberry Juice |
| slimefun:COWBERRY_PIE | exoticgarden | 越橘派 | Cowberry Pie |
| slimefun:COWBERRY_SMOOTHIE | exoticgarden | 越橘冰沙 | Cowberry Smoothie |
| slimefun:CRANBERRY | exoticgarden | 蔓越莓 | Cranberry |
| slimefun:CRANBERRY_BUSH | exoticgarden | 蔓越莓灌木 | Cranberry Bush |
| slimefun:CRANBERRY_JELLY_SANDWICH | exoticgarden | 蔓越莓果酱三明治 | Cranberry Jelly Sandwich |
| slimefun:CRANBERRY_JUICE | exoticgarden | 蔓越莓果汁 | Cranberry Juice |
| slimefun:CRANBERRY_PIE | exoticgarden | 蔓越莓派 | Cranberry Pie |
| slimefun:CRANBERRY_SMOOTHIE | exoticgarden | 蔓越莓冰沙 | Cranberry Smoothie |
| slimefun:CREAMED_CORN | exoticgarden | 奶油玉米 | Creamed Corn |
| slimefun:CREAM_COOKIE | exoticgarden | 奶油饼干 | Cream Cookie |
| slimefun:CROOK | exoticgarden | 采集钩 | Crook |
| slimefun:CURRY_LEAF | exoticgarden | 咖喱叶 | Curry Leaf |
| slimefun:CURRY_LEAF_BUSH | exoticgarden | 咖喱叶植株 | Curry Leaf Plant |
| slimefun:DELUXE_CHEESEBURGER | exoticgarden | 豪华芝士汉堡 | Deluxe Cheeseburger |
| slimefun:DIAMOND_ESSENCE | exoticgarden | 魔法精华 | Magical Essence |
| slimefun:DIAMOND_PLANT | exoticgarden | 钻石植株 | Diamond Plant |
| slimefun:DIRT_ESSENCE | exoticgarden | 魔法精华 | Magical Essence |
| slimefun:DIRT_PLANT | exoticgarden | 泥土植株 | Dirt Plant |
| slimefun:DRAGON_FRUIT | exoticgarden | 火龙果 | Dragon Fruit |
| slimefun:DRAGON_FRUIT_JUICE | exoticgarden | 火龙果果汁 | Dragon Fruit Juice |
| slimefun:DRAGON_FRUIT_PIE | exoticgarden | 火龙果派 | Dragon Fruit Pie |
| slimefun:DRAGON_FRUIT_SAPLING | exoticgarden | 火龙果树苗 | Dragon Fruit Sapling |
| slimefun:EGG_SALAD | exoticgarden | 鸡蛋沙拉 | Egg Salad |
| slimefun:ELDERBERRY | exoticgarden | 接骨木莓 | Elderberry |
| slimefun:ELDERBERRY_BUSH | exoticgarden | 接骨木莓灌木 | Elderberry Bush |
| slimefun:ELDERBERRY_JELLY_SANDWICH | exoticgarden | 接骨木莓果酱三明治 | Elderberry Jelly Sandwich |
| slimefun:ELDERBERRY_JUICE | exoticgarden | 接骨木莓果汁 | Elderberry Juice |
| slimefun:ELDERBERRY_PIE | exoticgarden | 接骨木莓派 | Elderberry Pie |
| slimefun:ELDERBERRY_SMOOTHIE | exoticgarden | 接骨木莓冰沙 | Elderberry Smoothie |
| slimefun:EMERALD_ESSENCE | exoticgarden | 魔法精华 | Magical Essence |
| slimefun:EMERALD_PLANT | exoticgarden | 绿宝石植株 | Emerald Plant |
| slimefun:ENDER_ESSENCE | exoticgarden | 魔法精华 | Magical Essence |
| slimefun:ENDER_PLANT | exoticgarden | 末影植株 | Ender Plant |
| slimefun:FISH_SANDWICH | exoticgarden | 鱼肉三明治 | Fish Sandwich |
| slimefun:FISH_TACO | exoticgarden | 鱼肉塔可 | Fish Taco |
| slimefun:FRIES | exoticgarden | 薯条 | Fries |
| slimefun:GARLIC | exoticgarden | 大蒜 | Garlic |
| slimefun:GARLIC_BREAD | exoticgarden | 蒜香面包 | Garlic Bread |
| slimefun:GARLIC_BUSH | exoticgarden | 大蒜植株 | Garlic Plant |
| slimefun:GARLIC_CHEESE_BREAD | exoticgarden | 蒜香芝士面包 | Garlic Cheese Bread |
| slimefun:GLOWSTONE_ESSENCE | exoticgarden | 魔法精华 | Magical Essence |
| slimefun:GLOWSTONE_PLANT | exoticgarden | 荧石植株 | Glowstone Plant |
| slimefun:GOLD_ESSENCE | exoticgarden | 魔法精华 | Magical Essence |
| slimefun:GOLD_PLANT | exoticgarden | 金植株 | Gold Plant |
| slimefun:GRAPE | exoticgarden | 葡萄 | Grape |
| slimefun:GRAPE_BUSH | exoticgarden | 葡萄灌木 | Grape Bush |
| slimefun:GRAPE_JELLY_SANDWICH | exoticgarden | 葡萄果酱三明治 | Grape Jelly Sandwich |
| slimefun:GRAPE_JUICE | exoticgarden | 葡萄果汁 | Grape Juice |
| slimefun:GRAPE_PIE | exoticgarden | 葡萄派 | Grape Pie |
| slimefun:GRAPE_SALAD | exoticgarden | 葡萄沙拉 | Grape Salad |
| slimefun:GRAPE_SMOOTHIE | exoticgarden | 葡萄冰沙 | Grape Smoothie |
| slimefun:GRASS_SEEDS | exoticgarden | 草种子 | Grass Seeds |
| slimefun:GRILLED_SANDWICH | exoticgarden | 烤三明治 | Grilled Sandwich |
| slimefun:HAMBURGER | exoticgarden | 汉堡 | Hamburger |
| slimefun:HOT_CHOCOLATE | exoticgarden | 热巧克力 | Hot Chocolate |
| slimefun:HOT_DOG | exoticgarden | 热狗 | Hot Dog |
| slimefun:ICE_CREAM | exoticgarden | 冰淇淋 | Ice Cream |
| slimefun:ICE_CUBE | exoticgarden | 冰块 | Ice Cube |
| slimefun:IRON_ESSENCE | exoticgarden | 魔法精华 | Magical Essence |
| slimefun:IRON_PLANT | exoticgarden | 铁植株 | Iron Plant |
| slimefun:JAMMY_DODGER | exoticgarden | 果酱夹心饼干 | Jammy Dodger |
| slimefun:KITCHEN | exoticgarden | 厨房 | Kitchen |
| slimefun:LAMINGTON | exoticgarden | 拉明顿蛋糕 | Lamington |
| slimefun:LAPIS_ESSENCE | exoticgarden | 魔法精华 | Magical Essence |
| slimefun:LAPIS_PLANT | exoticgarden | 青金石植株 | Lapis Plant |
| slimefun:LASAGNA | exoticgarden | 千层面 | Lasagna |
| slimefun:LEAD_ESSENCE | exoticgarden | 魔法精华 | Magical Essence |
| slimefun:LEAD_PLANT | exoticgarden | 铅植株 | Lead Plant |
| slimefun:LEAFY_CHICKEN_SANDWICH | exoticgarden | 生菜鸡肉三明治 | Leafy Chicken Sandwich |
| slimefun:LEAFY_FISH_SANDWICH | exoticgarden | 生菜鱼肉三明治 | Leafy Fish Sandwich |
| slimefun:LEMON | exoticgarden | 柠檬 | Lemon |
| slimefun:LEMONADE | exoticgarden | 柠檬水 | Lemonade |
| slimefun:LEMON_ICED_TEA | exoticgarden | 柠檬冰茶 | Lemon Iced Tea |
| slimefun:LEMON_JUICE | exoticgarden | 柠檬果汁 | Lemon Juice |
| slimefun:LEMON_PIE | exoticgarden | 柠檬派 | Lemon Pie |
| slimefun:LEMON_SAPLING | exoticgarden | 柠檬树苗 | Lemon Sapling |
| slimefun:LETTUCE | exoticgarden | 生菜 | Lettuce |
| slimefun:LETTUCE_BUSH | exoticgarden | 生菜植株 | Lettuce Plant |
| slimefun:LIME | exoticgarden | 青柠 | Lime |
| slimefun:LIME_JUICE | exoticgarden | 青柠果汁 | Lime Juice |
| slimefun:LIME_PIE | exoticgarden | 青柠派 | Lime Pie |
| slimefun:LIME_SAPLING | exoticgarden | 青柠树苗 | Lime Sapling |
| slimefun:LIME_SMOOTHIE | exoticgarden | 青柠冰沙 | Lime Smoothie |
| slimefun:MAYO | exoticgarden | 蛋黄酱 | Mayo |
| slimefun:MOLASSES | exoticgarden | 糖蜜 | Molasses |
| slimefun:MUSTARD | exoticgarden | 芥末酱 | Mustard |
| slimefun:MUSTARD_SEED | exoticgarden | 芥菜籽 | Mustard Seed |
| slimefun:MUSTARD_SEED_BUSH | exoticgarden | 芥菜籽植株 | Mustard Seed Plant |
| slimefun:NETHERITE_ESSENCE | exoticgarden | 魔法精华 | Magical Essence |
| slimefun:NETHERITE_PLANT | exoticgarden | 下界合金植株 | Netherite Plant |
| slimefun:OAK_APPLE | exoticgarden | 橡果苹果 | Oak Apple |
| slimefun:OAK_APPLE_JUICE | exoticgarden | 橡果苹果果汁 | Oak Apple Juice |
| slimefun:OAK_APPLE_PIE | exoticgarden | 橡果苹果派 | Oak Apple Pie |
| slimefun:OAK_APPLE_SAPLING | exoticgarden | 橡果苹果树苗 | Oak Apple Sapling |
| slimefun:OBSIDIAN_ESSENCE | exoticgarden | 魔法精华 | Magical Essence |
| slimefun:OBSIDIAN_PLANT | exoticgarden | 黑曜石植株 | Obsidian Plant |
| slimefun:ONION | exoticgarden | 洋葱 | Onion |
| slimefun:ONION_BUSH | exoticgarden | 洋葱植株 | Onion Plant |
| slimefun:ORANGE | exoticgarden | 橙子 | Orange |
| slimefun:ORANGE_JUICE | exoticgarden | 橙子果汁 | Orange Juice |
| slimefun:ORANGE_PIE | exoticgarden | 橙子派 | Orange Pie |
| slimefun:ORANGE_SAPLING | exoticgarden | 橙子树苗 | Orange Sapling |
| slimefun:PANCAKES | exoticgarden | 煎饼 | Pancakes |
| slimefun:PAVLOVA | exoticgarden | 帕芙洛娃 | Pavlova |
| slimefun:PEACH | exoticgarden | 桃子 | Peach |
| slimefun:PEACH_ICED_TEA | exoticgarden | 桃子冰茶 | Peach Iced Tea |
| slimefun:PEACH_JUICE | exoticgarden | 桃子果汁 | Peach Juice |
| slimefun:PEACH_PIE | exoticgarden | 桃子派 | Peach Pie |
| slimefun:PEACH_SAPLING | exoticgarden | 桃子树苗 | Peach Sapling |
| slimefun:PEAR | exoticgarden | 梨 | Pear |
| slimefun:PEAR_JUICE | exoticgarden | 梨果汁 | Pear Juice |
| slimefun:PEAR_PIE | exoticgarden | 梨派 | Pear Pie |
| slimefun:PEAR_SAPLING | exoticgarden | 梨树苗 | Pear Sapling |
| slimefun:PINACOLADA | exoticgarden | 椰林飘香 | Pinacolada |
| slimefun:PINEAPPLE | exoticgarden | 菠萝 | Pineapple |
| slimefun:PINEAPPLE_BUSH | exoticgarden | 菠萝植株 | Pineapple Plant |
| slimefun:PINEAPPLE_JUICE | exoticgarden | 菠萝果汁 | Pineapple Juice |
| slimefun:PINEAPPLE_SMOOTHIE | exoticgarden | 菠萝冰沙 | Pineapple Smoothie |
| slimefun:PLUM | exoticgarden | 李子 | Plum |
| slimefun:PLUM_JUICE | exoticgarden | 李子果汁 | Plum Juice |
| slimefun:PLUM_PIE | exoticgarden | 李子派 | Plum Pie |
| slimefun:PLUM_SAPLING | exoticgarden | 李子树苗 | Plum Sapling |
| slimefun:POMEGRANATE | exoticgarden | 石榴 | Pomegranate |
| slimefun:POMEGRANATE_JUICE | exoticgarden | 石榴果汁 | Pomegranate Juice |
| slimefun:POMEGRANATE_PIE | exoticgarden | 石榴派 | Pomegranate Pie |
| slimefun:POMEGRANATE_SAPLING | exoticgarden | 石榴树苗 | Pomegranate Sapling |
| slimefun:POPCORN | exoticgarden | 爆米花 | Popcorn |
| slimefun:POTATO_SALAD | exoticgarden | 土豆沙拉 | Potato Salad |
| slimefun:PUMPKIN_BREAD | exoticgarden | 南瓜面包 | Pumpkin Bread |
| slimefun:PUMPKIN_CHEESECAKE | exoticgarden | 南瓜芝士蛋糕 | Pumpkin Cheesecake |
| slimefun:PUMPKIN_MUFFIN | exoticgarden | 南瓜松饼 | Pumpkin Muffin |
| slimefun:QUARTZ_ESSENCE | exoticgarden | 魔法精华 | Magical Essence |
| slimefun:QUARTZ_PLANT | exoticgarden | 石英植株 | Quartz Plant |
| slimefun:RASPBERRY | exoticgarden | 覆盆子 | Raspberry |
| slimefun:RASPBERRY_BUSH | exoticgarden | 覆盆子灌木 | Raspberry Bush |
| slimefun:RASPBERRY_ICED_TEA | exoticgarden | 覆盆子冰茶 | Raspberry Iced Tea |
| slimefun:RASPBERRY_JELLY_SANDWICH | exoticgarden | 覆盆子果酱三明治 | Raspberry Jelly Sandwich |
| slimefun:RASPBERRY_JUICE | exoticgarden | 覆盆子果汁 | Raspberry Juice |
| slimefun:RASPBERRY_PIE | exoticgarden | 覆盆子派 | Raspberry Pie |
| slimefun:RASPBERRY_SMOOTHIE | exoticgarden | 覆盆子冰沙 | Raspberry Smoothie |
| slimefun:REDSTONE_ESSENCE | exoticgarden | 魔法精华 | Magical Essence |
| slimefun:REDSTONE_PLANT | exoticgarden | 红石植株 | Redstone Plant |
| slimefun:RED_BELL_PEPPER | exoticgarden | 红甜椒 | Red Bell Pepper |
| slimefun:RED_BELL_PEPPER_BUSH | exoticgarden | 红甜椒植株 | Red Bell Pepper Plant |
| slimefun:SALTY_POPCORN | exoticgarden | 爆米花 (咸) | Popcorn (Salty) |
| slimefun:SANDWICH | exoticgarden | 三明治 | Sandwich |
| slimefun:SHEPARDS_PIE | exoticgarden | 牧羊人派 | Shepard's Pie |
| slimefun:SILVER_ESSENCE | exoticgarden | 魔法精华 | Magical Essence |
| slimefun:SILVER_PLANT | exoticgarden | 银植株 | Silver Plant |
| slimefun:SLIME_ESSENCE | exoticgarden | 魔法精华 | Magical Essence |
| slimefun:SLIME_PLANT | exoticgarden | 黏液植株 | Slime Plant |
| slimefun:STRAWBERRY | exoticgarden | 草莓 | Strawberry |
| slimefun:STRAWBERRY_BUSH | exoticgarden | 草莓灌木 | Strawberry Bush |
| slimefun:STRAWBERRY_ICED_TEA | exoticgarden | 草莓冰茶 | Strawberry Iced Tea |
| slimefun:STRAWBERRY_JELLY_SANDWICH | exoticgarden | 草莓果酱三明治 | Strawberry Jelly Sandwich |
| slimefun:STRAWBERRY_JUICE | exoticgarden | 草莓果汁 | Strawberry Juice |
| slimefun:STRAWBERRY_PIE | exoticgarden | 草莓派 | Strawberry Pie |
| slimefun:STRAWBERRY_SALAD | exoticgarden | 草莓沙拉 | Strawberry Salad |
| slimefun:STRAWBERRY_SMOOTHIE | exoticgarden | 草莓冰沙 | Strawberry Smoothie |
| slimefun:STREET_TACO | exoticgarden | 街头塔可 | Street Taco |
| slimefun:STUFFED_RED_BELL_PEPPER | exoticgarden | 酿红甜椒 | Stuffed Red Bell Pepper |
| slimefun:SWEETENED_PEAR_CHEESECAKE | exoticgarden | 甜梨芝士蛋糕 | Sweetened Pear Cheesecake |
| slimefun:SWEETENED_TEA | exoticgarden | 甜茶 | Sweetened Tea |
| slimefun:SWEET_BERRY_PANCAKES | exoticgarden | 甜浆果煎饼 | Sweet Berry Pancakes |
| slimefun:SWEET_POPCORN | exoticgarden | 爆米花 (甜) | Popcorn (Sweet) |
| slimefun:SWEET_POTATO | exoticgarden | 红薯 | Sweet Potato |
| slimefun:SWEET_POTATO_BUSH | exoticgarden | 红薯植株 | Sweet Potato Plant |
| slimefun:SWEET_POTATO_PIE | exoticgarden | 红薯派 | Sweet Potato Pie |
| slimefun:TACO | exoticgarden | 塔可 | Taco |
| slimefun:TEA_LEAF | exoticgarden | 茶叶 | Tea Leaf |
| slimefun:TEA_LEAF_BUSH | exoticgarden | 茶叶植株 | Tea Leaf Plant |
| slimefun:THAI_TEA | exoticgarden | 泰式奶茶 | Thai Tea |
| slimefun:TIN_ESSENCE | exoticgarden | 魔法精华 | Magical Essence |
| slimefun:TIN_PLANT | exoticgarden | 锡植株 | Tin Plant |
| slimefun:TIRAMISU | exoticgarden | 提拉米苏 | Tiramisu |
| slimefun:TIRAMISU_WITH_BLACKBERRIES | exoticgarden | 黑莓提拉米苏 | Tiramisu with Blackberries |
| slimefun:TIRAMISU_WITH_RASPBERRIES | exoticgarden | 覆盆子提拉米苏 | Tiramisu with Raspberries |
| slimefun:TIRAMISU_WITH_STRAWBERRIES | exoticgarden | 草莓提拉米苏 | Tiramisu with Strawberries |
| slimefun:TOMATO | exoticgarden | 番茄 | Tomato |
| slimefun:TOMATO_BUSH | exoticgarden | 番茄植株 | Tomato Plant |
| slimefun:TOMATO_JUICE | exoticgarden | 番茄果汁 | Tomato Juice |
| slimefun:TOMATO_SOUP | exoticgarden | 番茄汤 | Tomato Soup |
| slimefun:VEGETABLE_OIL | exoticgarden | 植物油 | Vegetable Oil |
| slimefun:WAFFLES | exoticgarden | 华夫饼 | Waffles |
| slimefun:WINE | exoticgarden | 葡萄酒 | Wine |
| slimefun:YEAST | exoticgarden | 酵母 | Yeast |
