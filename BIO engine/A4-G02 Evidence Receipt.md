# A4-G02 Evidence Receipt

Receipt `A4-G02-20261218-freezer-false`. Parser status remains REVIEW. The Parser records these pointers without reading the raw bundle. The shared evidence inventory verifies the copied Manifest, Registry and Instrumentation hashes and matches the recorded source and session.

| Field | Value |
| --- | --- |
| Source commit | `3d284a62778991708f69274e4830c464e4aa8589` |
| Minecraft | `26.1.2` |
| Session | `09c3e491-2931-4dc2-8e94-88ad097b61aa` |
| Bundle | `bundle-2026-12-18T15-46-20.358999200Z-4d16f401-daa9-4fdf-b92a-4f69a796aee9` |
| Manifest SHA-256 | `511fd9c5bd9df2bdd8983f709ae11081509df866ef9ea058432e8bf7377d35cd` |
| Registry SHA-256 | `f6300aed9b21a53644505b860c9f4a4c5bfdd5bc42842f96671397989159bfe6` |
| Instrumentation file SHA-256 | `4954e599b1a42e2520334a2d9c7b2e80eb4dd9b2bc57de3b5cdf12a49ff4de8a` |
| Installed SF5 JAR SHA-256 | `ba24c1eb2a5b148c4387457fa4dcfc710e48b0a9281cf5868715a3fa8807c4fc` |

| Tier | Selection | Completion | Output slot | Before → after |
| --- | --- | --- | --- | --- |
| 1 | 4175 | 4194 | 24 | empty → 1 |
| 2 | 2005 | 2026 | 24 | 9 → 10 |
| 3 | 2010 | 2015 | 24 | 23 → 24 |

These observations are scoped to `PULVERIZED_ORE ×1 → PURE_ORE_CLUSTER ×1` and `legacyMode=false`. The fixed source checks whether the output fits before consuming the input. At completion it calls `pushItem` without using the remainder, so loss of capacity during processing can cause undelivered output. The tier-1 selection 4217 and completion 4236 had no observed output increase and are excluded as delivery witnesses. The cause of that individual outcome remains unknown.

Processing ticks count Slimefun ticker units. The source constructs the recipe with integer `4 / speed`, then doubles it to obtain 8, 4 and 0. Completion requires a later powered cycle even at 0 ticks. Sand to salt remains a pending diagnostic. Static registration diagnostics still apply to the three device declarations.
