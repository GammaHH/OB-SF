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

<!-- obsf:normalized-item bWluZWNyYWZ0OmNvYmJsZXN0b25l -->
## minecraft:cobblestone
- 中文名稱：鵝卵石
- 正式資料夾：MC-物品資料庫
- 外部取得說明：
- 通用預設處理：preserve
- 既有正式 BIO：MC-物品資料庫/鵝卵石.md
- 既有 BIO SHA256：cf02ca4098ffff3ee403dfa7ce368af5e1c0054d2913f3fcaf87eb0e4f9fd5dd
- 前期預設：recipe-f1c1ffce656256f9c3d7c3ad
- 中期預設：recipe-f30c059a37326ec57541b0c8
- 後期預設：recipe-7e3fd7f7f8e81f2758aaf2a3
- [ ] 改採人工確認的外部取得 <!-- obsf:normalized-external -->
- [ ] `recipe-f1c1ffce656256f9c3d7c3ad` COMPRESSOR → 1 <!-- obsf:normalized-recipe recipe-f1c1ffce656256f9c3d7c3ad -->
  - 狀態：REVIEW；layout：unknown
  - 設備：壓縮機（slimefun:COMPRESSOR）
  - 材料：石塊（slimefun:STONE_CHUNK） ×4
  - 來源：io/github/thebusybiscuit/slimefun5/implementation/items/multiblocks/Compressor.java:42
  - 提醒：
- [ ] `recipe-f30c059a37326ec57541b0c8` COMPRESSOR → 1 <!-- obsf:normalized-recipe recipe-f30c059a37326ec57541b0c8 -->
  - 狀態：REVIEW；layout：unknown
  - 設備：壓縮機（slimefun:COMPRESSOR）
  - 材料：minecraft:flint ×8
  - 來源：io/github/thebusybiscuit/slimefun5/implementation/items/multiblocks/Compressor.java:45
  - 提醒：
- [ ] `recipe-8398e08f41f81ab4eaff4268` ELECTRIC_PRESS → 1 <!-- obsf:normalized-recipe recipe-8398e08f41f81ab4eaff4268 -->
  - 狀態：REVIEW；layout：unknown
  - 設備：電動壓縮機（slimefun:ELECTRIC_PRESS）
  - 材料：石塊（slimefun:STONE_CHUNK） ×3
  - 來源：io/github/thebusybiscuit/slimefun5/implementation/items/electric/machines/ElectricPress.java:37
  - 提醒：僅適用於已啟用的原始碼設備實例。
- [ ] `recipe-f118eb9d0b36c56b37a232b7` ELECTRIC_PRESS → 1 <!-- obsf:normalized-recipe recipe-f118eb9d0b36c56b37a232b7 -->
  - 狀態：REVIEW；layout：unknown
  - 設備：電動壓縮機 - II（slimefun:ELECTRIC_PRESS_2）
  - 材料：石塊（slimefun:STONE_CHUNK） ×3
  - 來源：io/github/thebusybiscuit/slimefun5/implementation/items/electric/machines/ElectricPress.java:37
  - 提醒：僅適用於已啟用的原始碼設備實例。
- [ ] `recipe-6190f1797f083a2ea672b81e` ELECTRIC_PRESS → 1 <!-- obsf:normalized-recipe recipe-6190f1797f083a2ea672b81e -->
  - 狀態：REVIEW；layout：unknown
  - 設備：電動壓縮機（slimefun:ELECTRIC_PRESS）
  - 材料：minecraft:flint ×6
  - 來源：io/github/thebusybiscuit/slimefun5/implementation/items/electric/machines/ElectricPress.java:38
  - 提醒：僅適用於已啟用的原始碼設備實例。
- [ ] `recipe-7e3fd7f7f8e81f2758aaf2a3` ELECTRIC_PRESS → 1 <!-- obsf:normalized-recipe recipe-7e3fd7f7f8e81f2758aaf2a3 -->
  - 狀態：REVIEW；layout：unknown
  - 設備：電動壓縮機 - II（slimefun:ELECTRIC_PRESS_2）
  - 材料：minecraft:flint ×6
  - 來源：io/github/thebusybiscuit/slimefun5/implementation/items/electric/machines/ElectricPress.java:38
  - 提醒：僅適用於已啟用的原始碼設備實例。
<!-- obsf:normalized-item-end -->

