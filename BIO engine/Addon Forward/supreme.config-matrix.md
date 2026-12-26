# Supreme 設定三方對照

四個來源：程式內 fallback（設定缺鍵時使用）、JAR 內附預設檔、測試服實際檔案、伺服器匯出的執行期值。

## 結論

- 測試服檔案與內附預設檔的值全部相同。
- 釷電容檔案寫 100000000、至尊電容檔案寫 1600000000，伺服器實際都是 16000000；原始碼 `ItemUtil.getValueGeneratorsWithLimit` 以 16000000 封頂。
- 程式 fallback 與檔案不同的鍵只在設定檔缺鍵時生效；目前沒有缺鍵。
- 發電量沒有匯出執行期值，維持 NOT_COVERED。

## 電力

| 鍵 | 程式 fallback | 內附預設 | 測試服檔案 | 執行期值 |
| --- | --- | --- | --- | --- |
| capacitor-aurum-capacity | 1000000 | 1000000 | 1000000 | 1000000 |
| capacitor-titanium-capacity | 4000000 | 4000000 | 4000000 | 4000000 |
| capacitor-adamantium-capacity | 16000 | 16000000 | 16000000 | 16000000 |
| capacitor-thornium-capacity | 1000000 | 100000000 | 100000000 | 16000000 |
| capacitor-supreme-capacity | 16000000 | 1600000000 | 1600000000 | 16000000 |
| generator-basic-ignis-energy | 2500 | 2500 | 2500 | 未匯出 |
| generator-basic-ignis-buffer | 5000 | 5000 | 5000 | 5000 |
| generator-basic-ventus-energy | 2500 | 2500 | 2500 | 未匯出 |
| generator-basic-ventus-buffer | 5000 | 5000 | 5000 | 5000 |
| generator-basic-aqua-energy | 2500 | 2500 | 2500 | 未匯出 |
| generator-basic-aqua-buffer | 5000 | 5000 | 5000 | 5000 |
| generator-basic-lux-energy | 2500 | 2500 | 2500 | 未匯出 |
| generator-basic-lux-buffer | 5000 | 5000 | 5000 | 5000 |
| generator-basic-lumium-energy | 5000 | 5000 | 5000 | 未匯出 |
| generator-basic-lumium-buffer | 10000 | 10000 | 10000 | 10000 |
| generator-ignis-energy | 25000 | 25000 | 25000 | 未匯出 |
| generator-ignis-buffer | 50000 | 50000 | 50000 | 50000 |
| generator-ventus-energy | 25000 | 25000 | 25000 | 未匯出 |
| generator-ventus-buffer | 50000 | 50000 | 50000 | 50000 |
| generator-aqua-energy | 25000 | 25000 | 25000 | 未匯出 |
| generator-aqua-buffer | 50000 | 50000 | 50000 | 50000 |
| generator-lux-energy | 25000 | 25000 | 25000 | 未匯出 |
| generator-lux-buffer | 50000 | 50000 | 50000 | 50000 |
| generator-lumium-energy | 75000 | 75000 | 75000 | 未匯出 |
| generator-lumium-buffer | 500000 | 500000 | 500000 | 500000 |
| generator-thornium-energy | 1000000 | 1000000 | 1000000 | 未匯出 |
| generator-thornium-buffer | 6000000 | 6000000 | 6000000 | 6000000 |
| generator-supreme-energy | 2000000 | 2000000 | 2000000 | 未匯出 |
| generator-supreme-buffer | 12000000 | 12000000 | 12000000 | 12000000 |

## 一般選項

| 鍵 | 程式 fallback | 內附預設 | 測試服檔案 | 執行期值 |
| --- | --- | --- | --- | --- |
| auto-update | true | true | true | 未匯出 |
| use-legacy-supremeexpansion-item-id | false | false | false | 未匯出 |
| lang | en-US | en-US | en-US | 未匯出 |
| custom-ticker-delay | 2 | 2 | 2 | 未匯出 |
| enable-generators | true | true | true | 未匯出 |
| limit-production-generators | false | false | false | 未匯出 |
| delay-time-valid-generators | 600 | 600 | 600 | 未匯出 |
| base-time-virtual-garden | 15 | 15 | 15 | 未匯出 |
| base-time-virtual-aquarium | 15 | 15 | 15 | 未匯出 |
| base-time-mob-collector | 15 | 15 | 15 | 未匯出 |
| base-time-tech-generator | 1800 | 1800 | 1800 | 未匯出 |
| tech-generator-max-amount | 64 | 64 | 64 | 未匯出 |
| mob-tech-enable-bee | true | true | true | 未匯出 |
| mob-tech-enable-iron-golem | true | true | true | 未匯出 |
| mob-tech-enable-zombie | true | true | true | 未匯出 |
| enable-quarry | true | true | true | 未匯出 |
| limit-production-quarry | false | false | false | 未匯出 |
| enable-weapons | true | true | true | 未匯出 |
| enable-tools | true | true | true | 未匯出 |
| enable-armor | true | true | true | 未匯出 |
| enable-tech | true | true | true | 未匯出 |
| custom-bc | false | false | false | 未匯出 |
| machine-max-attempt-consumed | 30 | 30 | 30 | 未匯出 |

## 採礦機輸出

共 138 個鍵，測試服與內附預設相異 0 個；機率已綁入候選，匯出包沒有對應的執行期欄位。
