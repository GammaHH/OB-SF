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

<!-- obsf:normalized-item bWluZWNyYWZ0OnJlZF9zYW5kc3RvbmU -->
## minecraft:red_sandstone
- 中文名稱：紅砂岩
- 正式資料夾：MC-物品資料庫
- 外部取得說明：
- 通用預設處理：preserve
- 既有正式 BIO：MC-物品資料庫/紅砂岩.md
- 既有 BIO SHA256：10b028035a182fb2b5259f07362e72b2d07be5723f6a13c790d6d8171702b407
- [ ] 改採人工確認的外部取得 <!-- obsf:normalized-external -->
- [ ] `recipe-e9ab793896e5b2aed91fd86c` ELECTRIC_PRESS → 1 <!-- obsf:normalized-recipe recipe-e9ab793896e5b2aed91fd86c -->
  - 狀態：REVIEW；layout：unknown
  - 設備：電動壓縮機（slimefun:ELECTRIC_PRESS）
  - 材料：minecraft:red_sand ×4
  - 來源：io/github/thebusybiscuit/slimefun5/implementation/items/electric/machines/ElectricPress.java:69
  - 提醒：僅適用於已啟用的原始碼設備實例。
- [ ] `recipe-d761b642389ffe030d7f1460` ELECTRIC_PRESS → 1 <!-- obsf:normalized-recipe recipe-d761b642389ffe030d7f1460 -->
  - 狀態：REVIEW；layout：unknown
  - 設備：電動壓縮機 - II（slimefun:ELECTRIC_PRESS_2）
  - 材料：minecraft:red_sand ×4
  - 來源：io/github/thebusybiscuit/slimefun5/implementation/items/electric/machines/ElectricPress.java:69
  - 提醒：僅適用於已啟用的原始碼設備實例。
<!-- obsf:normalized-item-end -->

