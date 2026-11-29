---
type: bio-recipe-review
source_adapter: normalized
sourceFingerprint: sha256:31e8dd32b3285ba8f367f55dcba03efdaa05020c431de8b466ab4aa99ffb3adf
---

# BIO Recipe Review

逐項填入名稱與正式資料夾，並選一條路線。勾選配方表示已閱讀來源、layout 與 warnings；不會把未知配方自動當作 Base。

重新計算後，到 [[BIO Base Material Review]] 查看材料、設備與循環診斷。

來源：`開發資料/review/parser-runs/slimefun5-2026-11-29T09-56-24-081Z/Normalized Recipes.json`

```dataviewjs
const helper = { exports: {} };
new Function('module', await app.vault.adapter.read('BIO engine/normalized_review_form.js'))(helper);
await helper.exports.renderReviewForm(app, dv, "slimefun5", typeof require === "function" ? require : undefined);
```

<!-- obsf:normalized-item bWluZWNyYWZ0OmJvbmVfbWVhbA -->
## minecraft:bone_meal
- 中文名稱：骨粉
- 正式資料夾：MC-物品資料庫
- 外部取得說明：
- [ ] 改採人工確認的外部取得 <!-- obsf:normalized-external -->
- [ ] `recipe-9fd2208f87bf8c506447bb45` GRIND_STONE → 4 <!-- obsf:normalized-recipe recipe-9fd2208f87bf8c506447bb45 -->
  - 狀態：REVIEW；layout：unknown
  - 設備：磨石（slimefun:GRIND_STONE）
  - 材料：minecraft:bone ×1
  - 來源：io/github/thebusybiscuit/slimefun5/implementation/items/multiblocks/GrindStone.java:46
  - 提醒：
- [ ] `recipe-cd564b1666dd00e82412e6dc` ELECTRIC_ORE_GRINDER → 4 <!-- obsf:normalized-recipe recipe-cd564b1666dd00e82412e6dc -->
  - 狀態：REVIEW；layout：unknown
  - 設備：電動粉碎機（slimefun:ELECTRIC_ORE_GRINDER）
  - 材料：minecraft:bone ×1
  - 來源：io/github/thebusybiscuit/slimefun5/implementation/items/multiblocks/GrindStone.java:46
  - 提醒：
- [ ] `recipe-5ee24cfd99a8e4fddf419211` ELECTRIC_ORE_GRINDER → 4 <!-- obsf:normalized-recipe recipe-5ee24cfd99a8e4fddf419211 -->
  - 狀態：REVIEW；layout：unknown
  - 設備：電動粉碎機 (II)（slimefun:ELECTRIC_ORE_GRINDER_2）
  - 材料：minecraft:bone ×1
  - 來源：io/github/thebusybiscuit/slimefun5/implementation/items/multiblocks/GrindStone.java:46
  - 提醒：
- [ ] `recipe-3ea689f7415433b3bb0ac98f` ELECTRIC_ORE_GRINDER → 4 <!-- obsf:normalized-recipe recipe-3ea689f7415433b3bb0ac98f -->
  - 狀態：REVIEW；layout：unknown
  - 設備：電動粉碎機 (III)（slimefun:ELECTRIC_ORE_GRINDER_3）
  - 材料：minecraft:bone ×1
  - 來源：io/github/thebusybiscuit/slimefun5/implementation/items/multiblocks/GrindStone.java:46
  - 提醒：
- [ ] `recipe-019f47dba49ed05c73cefd1e` GRIND_STONE → 9 <!-- obsf:normalized-recipe recipe-019f47dba49ed05c73cefd1e -->
  - 狀態：REVIEW；layout：unknown
  - 設備：磨石（slimefun:GRIND_STONE）
  - 材料：minecraft:bone_block ×1
  - 來源：io/github/thebusybiscuit/slimefun5/implementation/items/multiblocks/GrindStone.java:49
  - 提醒：
- [ ] `recipe-8933eae651ff7cf46d2a98ae` ELECTRIC_ORE_GRINDER → 9 <!-- obsf:normalized-recipe recipe-8933eae651ff7cf46d2a98ae -->
  - 狀態：REVIEW；layout：unknown
  - 設備：電動粉碎機（slimefun:ELECTRIC_ORE_GRINDER）
  - 材料：minecraft:bone_block ×1
  - 來源：io/github/thebusybiscuit/slimefun5/implementation/items/multiblocks/GrindStone.java:49
  - 提醒：
- [ ] `recipe-9a319f46331f6e7d88aef032` ELECTRIC_ORE_GRINDER → 9 <!-- obsf:normalized-recipe recipe-9a319f46331f6e7d88aef032 -->
  - 狀態：REVIEW；layout：unknown
  - 設備：電動粉碎機 (II)（slimefun:ELECTRIC_ORE_GRINDER_2）
  - 材料：minecraft:bone_block ×1
  - 來源：io/github/thebusybiscuit/slimefun5/implementation/items/multiblocks/GrindStone.java:49
  - 提醒：
- [ ] `recipe-165c426956b39caca6d80020` ELECTRIC_ORE_GRINDER → 9 <!-- obsf:normalized-recipe recipe-165c426956b39caca6d80020 -->
  - 狀態：REVIEW；layout：unknown
  - 設備：電動粉碎機 (III)（slimefun:ELECTRIC_ORE_GRINDER_3）
  - 材料：minecraft:bone_block ×1
  - 來源：io/github/thebusybiscuit/slimefun5/implementation/items/multiblocks/GrindStone.java:49
  - 提醒：
<!-- obsf:normalized-item-end -->

