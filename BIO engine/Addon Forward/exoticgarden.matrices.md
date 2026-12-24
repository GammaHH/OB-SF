# exoticgarden 對帳與待證矩陣

由 `addon-matrices.cjs` 從候選檔產生；數字不含實機執行證據。

## 註冊對帳

| 狀態 | 筆數 |
| --- | --- |
| MATCH | 264 |

## 歷史差異（以產物 ID 對照舊 Parser）

| 分類 | 產物數 |
| --- | --- |
| NEW_COVERAGE | 1 |
| PRODUCT_IS_ANOTHER_ITEM | 19 |
| UNCHANGED | 263 |

### 更正

無。

### 新增涵蓋（依舊狀態）

| 舊 Parser 狀態 | 產物數 | ID |
| --- | --- | --- |
| UNRESOLVED | 1 | KITCHEN |

### 退步

無。

## 加工涵蓋

| 裝置 | 機制 | 比對方式 | 筆數 | 時間（tick） | 每 tick 耗能 | 狀態 |
| --- | --- | --- | --- | --- | --- | --- |
| exoticgarden:breaking_grass | WORLD_DROP | BLOCK_MATERIAL | 1 | — | — | NOT_VERIFIED |
| exoticgarden:grass_seeds_use | BLOCK_TRANSFORM | BLOCK_MATERIAL | 1 | — | — | NOT_VERIFIED |
| exoticgarden:harvest_plant | WORLD_HARVEST | PLACED_BLOCK_ID | 41 | — | — | NOT_VERIFIED |
| exoticgarden:harvest_tree | WORLD_HARVEST | PLACED_BLOCK_ID | 11 | — | — | NOT_VERIFIED |
| slimefun:CROOK | TOOL_COLLECTION | BLOCK_MATERIAL | 8 | — | — | NOT_VERIFIED |
| slimefun:KITCHEN | MULTIBLOCK_CRAFT | SLOTWISE_EXACT | 108 | — | — | NOT_VERIFIED |

## 他身分產物

| 註冊物品 | 實際產物 | 數量 | 物品提供者 | 配方提供者 |
| --- | --- | --- | --- | --- |
| slimefun:ALUMINUM_ESSENCE | slimefun:ALUMINUM_DUST | 8 | slimefun5 | exoticgarden |
| slimefun:COAL_ESSENCE | minecraft:coal | 2 | minecraft | exoticgarden |
| slimefun:COPPER_ESSENCE | slimefun:COPPER_DUST | 8 | slimefun5 | exoticgarden |
| slimefun:DIAMOND_ESSENCE | minecraft:diamond | 1 | minecraft | exoticgarden |
| slimefun:DIRT_ESSENCE | minecraft:dirt | 2 | minecraft | exoticgarden |
| slimefun:EMERALD_ESSENCE | minecraft:emerald | 1 | minecraft | exoticgarden |
| slimefun:ENDER_ESSENCE | minecraft:ender_pearl | 4 | minecraft | exoticgarden |
| slimefun:GLOWSTONE_ESSENCE | minecraft:glowstone_dust | 8 | minecraft | exoticgarden |
| slimefun:GOLD_ESSENCE | slimefun:GOLD_4K | 1 | slimefun5 | exoticgarden |
| slimefun:IRON_ESSENCE | minecraft:iron_ingot | 1 | minecraft | exoticgarden |
| slimefun:LAPIS_ESSENCE | minecraft:lapis_lazuli | 16 | minecraft | exoticgarden |
| slimefun:LEAD_ESSENCE | slimefun:LEAD_DUST | 8 | slimefun5 | exoticgarden |
| slimefun:NETHERITE_ESSENCE | minecraft:netherite_ingot | 1 | minecraft | exoticgarden |
| slimefun:OBSIDIAN_ESSENCE | minecraft:obsidian | 2 | minecraft | exoticgarden |
| slimefun:QUARTZ_ESSENCE | minecraft:quartz | 8 | minecraft | exoticgarden |
| slimefun:REDSTONE_ESSENCE | minecraft:redstone | 8 | minecraft | exoticgarden |
| slimefun:SILVER_ESSENCE | slimefun:SILVER_DUST | 8 | slimefun5 | exoticgarden |
| slimefun:SLIME_ESSENCE | minecraft:slime_ball | 8 | minecraft | exoticgarden |
| slimefun:TIN_ESSENCE | slimefun:TIN_DUST | 8 | slimefun5 | exoticgarden |

## HOLD

| 代碼 | 裝置 | 原因 |
| --- | --- | --- |
| MATERIAL_UNAVAILABLE | slimefun:CROOK | azalea_leaves 沒有同名樹苗；原始碼會以空材質建立物品，實際結果需執行驗證 |
| MATERIAL_UNAVAILABLE | slimefun:CROOK | flowering_azalea_leaves 沒有同名樹苗；原始碼會以空材質建立物品，實際結果需執行驗證 |
| MATERIAL_UNAVAILABLE | slimefun:CROOK | mangrove_leaves 沒有同名樹苗；原始碼會以空材質建立物品，實際結果需執行驗證 |

## 實機待證事項

以下是讀原始碼得到的行為，尚未在伺服器上執行驗證。

| 行為 | 裝置數 | 流程數 | 代表裝置 |
| --- | --- | --- | --- |
| 收割後還原為 slimefun:GRAPE_BUSH 並可再次成長，植株不消耗 | 1 | 1 | exoticgarden:harvest_plant |
| 成長時間由原版樹苗隨機刻與骨粉決定，無固定週期 | 1 | 41 | exoticgarden:harvest_plant |
| 收割後還原為 slimefun:BLUEBERRY_BUSH 並可再次成長，植株不消耗 | 1 | 1 | exoticgarden:harvest_plant |
| 收割後還原為 slimefun:ELDERBERRY_BUSH 並可再次成長，植株不消耗 | 1 | 1 | exoticgarden:harvest_plant |
| 收割後還原為 slimefun:RASPBERRY_BUSH 並可再次成長，植株不消耗 | 1 | 1 | exoticgarden:harvest_plant |
| 收割後還原為 slimefun:BLACKBERRY_BUSH 並可再次成長，植株不消耗 | 1 | 1 | exoticgarden:harvest_plant |
| 收割後還原為 slimefun:CRANBERRY_BUSH 並可再次成長，植株不消耗 | 1 | 1 | exoticgarden:harvest_plant |
| 收割後還原為 slimefun:COWBERRY_BUSH 並可再次成長，植株不消耗 | 1 | 1 | exoticgarden:harvest_plant |
| 收割後還原為 slimefun:STRAWBERRY_BUSH 並可再次成長，植株不消耗 | 1 | 1 | exoticgarden:harvest_plant |
| 收割後還原為 slimefun:TOMATO_BUSH 並可再次成長，植株不消耗 | 1 | 1 | exoticgarden:harvest_plant |
| 收割後還原為 slimefun:LETTUCE_BUSH 並可再次成長，植株不消耗 | 1 | 1 | exoticgarden:harvest_plant |
| 收割後還原為 slimefun:TEA_LEAF_BUSH 並可再次成長，植株不消耗 | 1 | 1 | exoticgarden:harvest_plant |
| 收割後還原為 slimefun:CABBAGE_BUSH 並可再次成長，植株不消耗 | 1 | 1 | exoticgarden:harvest_plant |
| 收割後還原為 slimefun:SWEET_POTATO_BUSH 並可再次成長，植株不消耗 | 1 | 1 | exoticgarden:harvest_plant |
| 收割後還原為 slimefun:MUSTARD_SEED_BUSH 並可再次成長，植株不消耗 | 1 | 1 | exoticgarden:harvest_plant |
| 收割後還原為 slimefun:CURRY_LEAF_BUSH 並可再次成長，植株不消耗 | 1 | 1 | exoticgarden:harvest_plant |
| 收割後還原為 slimefun:ONION_BUSH 並可再次成長，植株不消耗 | 1 | 1 | exoticgarden:harvest_plant |
| 收割後還原為 slimefun:GARLIC_BUSH 並可再次成長，植株不消耗 | 1 | 1 | exoticgarden:harvest_plant |
| 收割後還原為 slimefun:CILANTRO_BUSH 並可再次成長，植株不消耗 | 1 | 1 | exoticgarden:harvest_plant |
| 收割後還原為 slimefun:BLACK_PEPPER_BUSH 並可再次成長，植株不消耗 | 1 | 1 | exoticgarden:harvest_plant |
| 收割後還原為 slimefun:CORN_BUSH 並可再次成長，植株不消耗 | 1 | 1 | exoticgarden:harvest_plant |
| 收割後還原為 slimefun:PINEAPPLE_BUSH 並可再次成長，植株不消耗 | 1 | 1 | exoticgarden:harvest_plant |
| 收割後還原為 slimefun:RED_BELL_PEPPER_BUSH 並可再次成長，植株不消耗 | 1 | 1 | exoticgarden:harvest_plant |
| 收割後還原為 slimefun:DIRT_PLANT 並可再次成長，植株不消耗 | 1 | 1 | exoticgarden:harvest_plant |
| 收割後還原為 slimefun:COAL_PLANT 並可再次成長，植株不消耗 | 1 | 1 | exoticgarden:harvest_plant |
| 收割後還原為 slimefun:IRON_PLANT 並可再次成長，植株不消耗 | 1 | 1 | exoticgarden:harvest_plant |
| 收割後還原為 slimefun:GOLD_PLANT 並可再次成長，植株不消耗 | 1 | 1 | exoticgarden:harvest_plant |
| 收割後還原為 slimefun:COPPER_PLANT 並可再次成長，植株不消耗 | 1 | 1 | exoticgarden:harvest_plant |
| 收割後還原為 slimefun:ALUMINUM_PLANT 並可再次成長，植株不消耗 | 1 | 1 | exoticgarden:harvest_plant |
| 收割後還原為 slimefun:TIN_PLANT 並可再次成長，植株不消耗 | 1 | 1 | exoticgarden:harvest_plant |
| 收割後還原為 slimefun:SILVER_PLANT 並可再次成長，植株不消耗 | 1 | 1 | exoticgarden:harvest_plant |
| 收割後還原為 slimefun:LEAD_PLANT 並可再次成長，植株不消耗 | 1 | 1 | exoticgarden:harvest_plant |
| 收割後還原為 slimefun:REDSTONE_PLANT 並可再次成長，植株不消耗 | 1 | 1 | exoticgarden:harvest_plant |
| 收割後還原為 slimefun:LAPIS_PLANT 並可再次成長，植株不消耗 | 1 | 1 | exoticgarden:harvest_plant |
| 收割後還原為 slimefun:ENDER_PLANT 並可再次成長，植株不消耗 | 1 | 1 | exoticgarden:harvest_plant |
| 收割後還原為 slimefun:QUARTZ_PLANT 並可再次成長，植株不消耗 | 1 | 1 | exoticgarden:harvest_plant |
| 收割後還原為 slimefun:DIAMOND_PLANT 並可再次成長，植株不消耗 | 1 | 1 | exoticgarden:harvest_plant |
| 收割後還原為 slimefun:EMERALD_PLANT 並可再次成長，植株不消耗 | 1 | 1 | exoticgarden:harvest_plant |
| 收割後還原為 slimefun:NETHERITE_PLANT 並可再次成長，植株不消耗 | 1 | 1 | exoticgarden:harvest_plant |
| 收割後還原為 slimefun:GLOWSTONE_PLANT 並可再次成長，植株不消耗 | 1 | 1 | exoticgarden:harvest_plant |
| 收割後還原為 slimefun:OBSIDIAN_PLANT 並可再次成長，植株不消耗 | 1 | 1 | exoticgarden:harvest_plant |
| 收割後還原為 slimefun:SLIME_PLANT 並可再次成長，植株不消耗 | 1 | 1 | exoticgarden:harvest_plant |
| 樹苗長成後消耗，產量 1 為每個果實方塊；每棵樹的果實數由 schematic 決定，未換算成每株樹苗產量 | 1 | 11 | exoticgarden:harvest_tree |
| 果實採收後不會再生 | 1 | 11 | exoticgarden:harvest_tree |
| 機率依 grass-drops 設定的啟用項目計算 | 1 | 1 | exoticgarden:breaking_grass |
| 僅為額外掉落，不含樹葉原本的掉落物 | 1 | 8 | slimefun:CROOK |
| 產物是世界方塊，上方為空氣時另長出矮草，兩者皆非物品輸出 | 1 | 1 | exoticgarden:grass_seeds_use |
| 牛奶桶在發射器原格位還原為空桶 | 1 | 18 | slimefun:KITCHEN |
