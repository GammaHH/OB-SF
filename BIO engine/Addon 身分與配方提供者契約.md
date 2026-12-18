# Addon 身分與配方提供者契約

## 名詞

| 名詞 | 意義 | 欄位 |
| --- | --- | --- |
| Canonical Item Identity | 物品本身，永遠帶 namespace | `items[].id` |
| Item Provider | 擁有該物品身分的一方 | `items[].provider`、`foreignIdentity` |
| Runtime Registration Identity | Addon 用哪一個註冊事件產出它 | `recipes[].registeredBy` |
| Recipe Provider | 提供這條路線的來源 | `recipes[].recipeProvider` |
| Source Profile | 固定 repository、commit、進入點與版本材料表 | `source` |
| Preview Batch | 一次產生的預覽集合 | `@自動化BIO Preview/batch/<id>` 或 `preview_manifest` |

Recipe Provider 與 Item Provider 可以不同：ExoticGarden 的精華配方產出 `minecraft:diamond`，物品仍屬 `minecraft`，只有路線屬於 `exoticgarden`。

## 解析順序

1. 完整路徑。
2. 檔名（含 `/` 的名稱不套用）。
3. 帶 namespace 的 ID。`slimefun:SALT` 只能對到 `slimefun:SALT`，不退回短 ID，也不跨到 `minecraft:salt`。
4. Alias。

每一層只要有多個候選就視為歧義，不挑第一個。未建立 BIO 的材料在預覽中保留完整 ID。

## Preview 範圍

- Preview 可以查正式 BIO。
- Preview 只能查同一批次的 Preview，寫完整路徑也不例外。
- 批次依序由 `batch/<id>` 目錄、`preview_manifest`、第一層目錄決定。
- 跨批次取用目前沒有授權機制，因此一律不解析。

## 衝突

| 情況 | 結果 |
| --- | --- |
| 同一 Addon 重複註冊同一 ID（非互斥路徑） | `DUPLICATE_ID`，整個 ID 不產生配方 |
| ID 已屬核心或 `--also` 指定的其他 Addon | `PROVIDER_ID_COLLISION`，排除並記錄對方 Provider |
| 材料引用尚未確認註冊的 ID | `UNRESOLVED_REFERENCE`，該配方不產生 |

`--also` 未指定時不會檢查其他 Addon 的衝突。

## 寫入與發布

- 他方擁有的物品只能以 `--from-formal` 併入既有正式 BIO。
- Parser 產生的 registry（帶 `completeness`）即使使用 `--from-formal`，仍須有指紋相符的 Review。
- Review 檔頭有 `reviewOrigin: synthetic` 時，產生的批次會標記，發布一律拒絕。合成 Review 的產生者必須寫入此欄位。

## 配方差異分類

| 分類 | 報告位置 |
| --- | --- |
| Item Added／Removed | `added`、`removed`（僅限該來源自己擁有的物品） |
| Recipe Added／Removed／Modified | `changed[]` |
| Provider Changed | `changed[].providerChanged` |
| Evidence Changed | `changed[].unverified`、`modified` |
| Unknown | 決策狀態 `UNDETERMINED` 與 `limitations` |

Addon registry 只代表自己的觀測範圍。解析不完整或設定假設不同時，缺少的配方不視為已移除，沿用決定改為 `UNDETERMINED`。
