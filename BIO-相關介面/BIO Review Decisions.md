---
type: minecraft-review-decision-summary
schemaVersion: 1
---

# BIO Review Decisions

> 決策儲存在 `BIO Review Decisions.json`。

- Saved Targets: 626
- Normalized Source Targets: 54
- Active Revocations: 1

```dataviewjs
const helper = { exports: {} };
new Function('module', await app.vault.adapter.read('BIO engine/bio_review_decisions_view.js'))(helper);
const folder = dv.current()?.file?.folder ?? 'BIO-相關介面';
const registry = (folder ? folder + '/' : '') + "BIO Review Decisions.json";
await helper.exports.renderDecisionSummary(app, dv, registry, typeof require === 'function' ? require : undefined);
```
