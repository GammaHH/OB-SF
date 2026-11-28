---
type: bio-recipe-review
source_adapter: normalized
sourceFingerprint: sha256:cb2b6b7fab43a62a243d60194f54a752abe17800c7c66c137335c5db798cabb8
---

# BIO Recipe Review

逐項填入名稱與正式資料夾，並選一條路線。勾選配方表示已閱讀來源、layout 與 warnings；不會把未知配方自動當作 Base。

```dataviewjs
const helper = { exports: {} };
new Function('module', await app.vault.adapter.read('BIO engine/normalized_review_form.js'))(helper);
await helper.exports.renderReviewForm(app, dv, "slimefun5");
```

<!-- obsf:normalized-item c2xpbWVmdW46Q0FSQk9O -->
## slimefun:CARBON
- 中文名稱：碳
- 正式資料夾：SF5-原版科技/SF-資源
- 外部取得說明：
- [ ] 改採人工確認的外部取得 <!-- obsf:normalized-external -->
- [ ] `carbon-compressor-coal` COMPRESSOR → 1 <!-- obsf:normalized-recipe carbon-compressor-coal -->
  - 狀態：REVIEW；layout：unknown
  - 設備：壓縮機（slimefun:COMPRESSOR）
  - 材料：煤炭（minecraft:coal） ×8
  - 來源：core/src/main/java/io/github/thebusybiscuit/slimefun5/implementation/setup/SlimefunItemSetup.java:622
  - 提醒：資料來自固定註冊配方，尚未經遊戲實測。
- [ ] `carbon-compressor-coal-block` COMPRESSOR → 9 <!-- obsf:normalized-recipe carbon-compressor-coal-block -->
  - 狀態：REVIEW；layout：unknown
  - 設備：壓縮機（slimefun:COMPRESSOR）
  - 材料：煤炭方塊（minecraft:coal_block） ×8
  - 來源：core/src/main/java/io/github/thebusybiscuit/slimefun5/implementation/items/multiblocks/Compressor.java:48
  - 提醒：資料來自固定註冊配方，尚未經遊戲實測。
- [ ] `carbon-carbon-press-coal` CARBON_PRESS → 1 <!-- obsf:normalized-recipe carbon-carbon-press-coal -->
  - 狀態：REVIEW；layout：unknown
  - 設備：碳壓縮機（slimefun:CARBON_PRESS）
  - 材料：煤炭（minecraft:coal） ×8
  - 來源：core/src/main/java/io/github/thebusybiscuit/slimefun5/implementation/items/electric/machines/CarbonPress.java:29
  - 提醒：資料來自固定註冊配方，尚未經遊戲實測。
- [ ] `carbon-carbon-press-coal-block` CARBON_PRESS → 9 <!-- obsf:normalized-recipe carbon-carbon-press-coal-block -->
  - 狀態：REVIEW；layout：unknown
  - 設備：碳壓縮機（slimefun:CARBON_PRESS）
  - 材料：煤炭方塊（minecraft:coal_block） ×8
  - 來源：core/src/main/java/io/github/thebusybiscuit/slimefun5/implementation/items/electric/machines/CarbonPress.java:30
  - 提醒：資料來自固定註冊配方，尚未經遊戲實測。
- [ ] `carbon-carbon-press-2-coal` CARBON_PRESS → 1 <!-- obsf:normalized-recipe carbon-carbon-press-2-coal -->
  - 狀態：REVIEW；layout：unknown
  - 設備：碳壓縮機 - II（slimefun:CARBON_PRESS_2）
  - 材料：煤炭（minecraft:coal） ×8
  - 來源：core/src/main/java/io/github/thebusybiscuit/slimefun5/implementation/items/electric/machines/CarbonPress.java:29
  - 提醒：資料來自固定註冊配方，尚未經遊戲實測。
- [ ] `carbon-carbon-press-2-coal-block` CARBON_PRESS → 9 <!-- obsf:normalized-recipe carbon-carbon-press-2-coal-block -->
  - 狀態：REVIEW；layout：unknown
  - 設備：碳壓縮機 - II（slimefun:CARBON_PRESS_2）
  - 材料：煤炭方塊（minecraft:coal_block） ×8
  - 來源：core/src/main/java/io/github/thebusybiscuit/slimefun5/implementation/items/electric/machines/CarbonPress.java:30
  - 提醒：資料來自固定註冊配方，尚未經遊戲實測。
- [ ] `carbon-carbon-press-3-coal` CARBON_PRESS → 1 <!-- obsf:normalized-recipe carbon-carbon-press-3-coal -->
  - 狀態：REVIEW；layout：unknown
  - 設備：碳壓縮機 - III（slimefun:CARBON_PRESS_3）
  - 材料：煤炭（minecraft:coal） ×8
  - 來源：core/src/main/java/io/github/thebusybiscuit/slimefun5/implementation/items/electric/machines/CarbonPress.java:29
  - 提醒：資料來自固定註冊配方，尚未經遊戲實測。
- [ ] `carbon-carbon-press-3-coal-block` CARBON_PRESS → 9 <!-- obsf:normalized-recipe carbon-carbon-press-3-coal-block -->
  - 狀態：REVIEW；layout：unknown
  - 設備：碳壓縮機 - III（slimefun:CARBON_PRESS_3）
  - 材料：煤炭方塊（minecraft:coal_block） ×8
  - 來源：core/src/main/java/io/github/thebusybiscuit/slimefun5/implementation/items/electric/machines/CarbonPress.java:30
  - 提醒：資料來自固定註冊配方，尚未經遊戲實測。
<!-- obsf:normalized-item-end -->

