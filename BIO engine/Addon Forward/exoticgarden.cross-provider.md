# ExoticGarden 跨提供者報告

配方提供者與產物提供者分開記錄；插件的配方不會變成產物擁有者的配方。沒有設定 BASE 或 Preferred。

## 他身分產物

共 19 筆：原版 13、SF5 核心 6。原版這幾筆是既有原版物品的額外取得路線，不取代原版 BIO。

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

## 引用其他提供者的物品

| 命名空間 | 不同 ID 數 |
| --- | --- |
| SF5 核心 | 12 |
| 原版 | 66 |

## DynaTech 使用本附屬的植物

DynaTech 偵測到 ExoticGarden 後會把植物加進自己的機器，共 137 條流程，由 DynaTech 候選（PR-C）擁有，不重複列入本附屬。其中引用的植物與產物全部在本附屬 264 個註冊內。

| 裝置 | 流程數 |
| --- | --- |
| slimefun:DYNATECH_GROWTH_CHAMBER | 52 |
| slimefun:DYNATECH_GROWTH_CHAMBER_MARK_2 | 52 |
| slimefun:DYNATECH_SEED_PLUCKER | 33 |

## 顯示與實際不同

`slimefun:CHERRY_SAPLING` 標示由破壞草地取得，但掉落表以 `CHERRY_SAPLING` 為鍵，後寫入的原版櫻花樹苗會取代它。破壞草地只會得到 `minecraft:cherry_sapling`。果樹苗仍可由世界生成或長成的果樹樹葉取回。此結論來自原始碼，尚未實測。
