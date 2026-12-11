---
type: obsf-tool
---

# OB-SF 依賴探索

查「這個物品需要什麼」與「這個物品能做什麼」。唯讀，只讀正式 BIO；開啟筆記時建立索引，修改 BIO 後重新開啟即更新。

```dataviewjs
const file = app.vault.adapter.getBasePath() + "/BIO engine/BIO 相關模組/搜尋介面模塊/bio_explorer_view.js";
const { createRequire } = require("node:module");
const loader = createRequire(file);
for (const key of Object.keys(loader.cache)) {
    if (/[\\/](BIO engine)[\\/].*(bio-|bio_)/.test(key)) delete loader.cache[key];
}
try {
    await loader(file).openExplorer(dv.container, app);
} catch (error) {
    dv.paragraph("依賴探索載入失敗：" + error.message);
}
```
