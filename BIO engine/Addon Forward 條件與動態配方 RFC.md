# RFC：條件、機率與動態配方的表達（隔離 Sidecar）

狀態：**提案**。未變更任何正式資料契約、Schema 或 Publication Guard。目前只存在於 `Addon Forward/*.candidates.json`（`schema: OB-SF Addon Forward Candidate 1`）。

## 現行 Normalized／Review 表達不了的情況

| 情況 | 例子 | Sidecar 表達 |
| --- | --- | --- |
| 機率產物 | IE 礦場、生物模擬室、Strainer | `outputs[].probability`、`weight` |
| 九選一產物 | IE Dust Extractor | `outputs[] = {id: null, choices: [...]}` |
| 多選一輸入 | IE Gear Transformer | `inputs[] = {id: null, choices: [...]}` |
| 不消耗的催化物 | 虛擬農場、材料蜂巢、資料卡 | `inputs[].consumed: false`、`wears` |
| 變體 | 蜂箱蜂數、礦場振盪器 | `variant` |
| 無輸入的產生 | 材料產生器、虛空收集器 | `mechanism: GENERATION`、`inputs: []` |
| 累積式 | 奇點建構器 | `mechanism: ACCUMULATION` |
| 燃料發電 | 反應爐 | `mechanism: FUELED_GENERATION`、`energyProduced` |
| 方塊轉換 | Orechid | `mechanism: BLOCK_TRANSFORM` |
| 環境／世界條件 | 水車、風車、GEO | 不產生流程，列 `holds` |
| 無法由靜態決定 | 附魔合併、料理發電機的食物值 | 列 `holds` |
| 部分入庫即扣整批 | IE／InfinityLib MachineBlock | `outputPolicy: PARTIAL_PUSH_CONSUMES_ALL` |
| 比對鍵與物品 ID 不同 | MachineBlock、奇點建構器以「Slimefun ID，否則材料名」比對 | `keyedBy`、`inputs[].matchKey`、`acceptsAlso` |
| 依賴其他附屬的裝置 | DynaTech 資料卡 → IE 灌注器／模擬室 | `crossProvider`、`deviceProvider`、`cardProvider`、`inputs[].provider` |
| 充能後一次清空的裝置 | IE 資料灌注器 | `requiredCharge`、`chargeAfterCraft` |
| 跨附屬注入 | ExoticGarden → DynaTech 生長艙 | `inputProvider`、`evidence: REGISTRATION_DERIVED` |

## 提案

1. 正式 Schema 暫不變更。需要比較路線時讀 Sidecar。
2. 若日後納入正式契約，最小集合依序為：`consumed`、`probability`、`choices`、`mechanism`、`conditions`。
3. 任何含 `probability`、`choices`、`conditions` 或 `execution: NOT_VERIFIED` 的流程，不得自動進入 Preferred 或 Publication。
4. `id: null` 只在同時帶有 `choices` 時有效；消費端不得把它當成缺值忽略。

## 需要決策

- 機率配方在路線比較中要用期望值，還是一律排除。
- 不消耗的催化物是否計入首次建置成本。
