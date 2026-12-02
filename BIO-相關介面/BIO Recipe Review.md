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

<!-- obsf:normalized-item bWluZWNyYWZ0Omlyb25faW5nb3Q -->
## minecraft:iron_ingot
- 中文名稱：鐵錠
- 正式資料夾：MC-物品資料庫
- 外部取得說明：
- 通用預設處理：preserve
- 既有正式 BIO：MC-物品資料庫/鐵錠.md
- 既有 BIO SHA256：783c078761974ee40f7e215b1556f3ee77c396ec05c578185be584a182cfaab8
- [ ] 改採人工確認的外部取得 <!-- obsf:normalized-external -->
- [ ] `recipe-74a3330fda51d841597d1bc3` ELECTRIC_PRESS → 1 <!-- obsf:normalized-recipe recipe-74a3330fda51d841597d1bc3 -->
  - 狀態：REVIEW；layout：unknown
  - 設備：電動壓縮機（slimefun:ELECTRIC_PRESS）
  - 材料：minecraft:iron_nugget ×9
  - 來源：io/github/thebusybiscuit/slimefun5/implementation/items/electric/machines/ElectricPress.java:65
  - 提醒：僅適用於已啟用的原始碼設備實例。
- [x] `recipe-1656680e440a7284f2744ddb` ELECTRIC_PRESS → 1 <!-- obsf:normalized-recipe recipe-1656680e440a7284f2744ddb -->
  - 狀態：REVIEW；layout：unknown
  - 設備：電動壓縮機 - II（slimefun:ELECTRIC_PRESS_2）
  - 材料：minecraft:iron_nugget ×9
  - 來源：io/github/thebusybiscuit/slimefun5/implementation/items/electric/machines/ElectricPress.java:65
  - 提醒：僅適用於已啟用的原始碼設備實例。
<!-- obsf:normalized-item-end -->

