# Addon 稽核修正 Checkpoint

稽核基準 `fda913e2eaf1172535fae95e23256d476c0d8732`，分支 `fix/addon-interpreter-audit`。

結論：**READY FOR INDEPENDENT DELTA REVIEW**。Addon 發布仍維持 **BLOCK**。

## 12 項 Finding 處置

| Finding | 處置 | 說明 |
| --- | --- | --- |
| A28-H1 多載 | 已修正 | 僅依宣告型別決定，無法證明就拒絕 |
| A28-H2 陣列別名與副作用 | 已修正 | 未確認路徑上的修改使所有別名失效 |
| A28-H3 控制流程 | 已修正 | throw、try、finally、互斥分支 |
| A28-H4 未註冊引用 | 部分 | 單次解析內已修正；跨 Addon 衝突只在指定 `--also` 時檢查 |
| A28-H5 他方身分 | 已修正 | 6 個核心產物仍待核心擁有者 Review |
| A28-H6 材料驗證 | 已修正 | 材料表取自 26.1.2 語言檔的 key，不是遊戲 registry 匯出 |
| A28-H7 下游把關 | 部分 | 見「未完成」 |
| A28-M1 setter | 已修正 | |
| A28-M2 來源證明 | 部分 | 僅原始碼重播；JAR、runtime 為 `NOT_VERIFIED`；Supreme 遠端 gradle 腳本未固定 |
| A28-M3 覆蓋率分母 | 部分 | 有註冊漏斗；沒有獨立 oracle |
| X-H1 身分串接 | 已修正 | 產生器與依賴索引；Publication 自身的解析未另行檢查 |
| X-H2 影響分析 | 部分 | 身分、路線、移除已修正；Mapping 比對仍未讀實際 `sourceType` |

## PR #27 Delta 矩陣

| 項目 | 狀態 |
| --- | --- |
| H1 | 已由 X-H1 修正 |
| H2 | 原已修正 |
| H3 | 原已修正，GUI 未重現 |
| H4 | 原已修正，真實上游重播未重跑 |
| H5 | 已由 X-H2 修正 |
| H6 | 他方物品情境已修正 |
| H7 | 部分：階段路線已納入，`sourceType` 規則診斷未做 |
| M1、M2 | 原已修正 |
| M3 | 彙總仍混合 `sourceType` |
| M4 | 已由 X-H1 修正 |
| M5、L1、L3 | 部分 |
| L2 | 延後 |

## 反例前後

永久測試位於 `addon-interpreter-audit.test.cjs`、`pr27-review-regressions.test.cjs`、`normalized-pipeline.test.cjs`。

- 在舊版執行這三個檔案：14 個 `audit` 測試失敗。
- 「無法證明型別就拒絕」在舊版也通過，屬 Negative Control。
- 修正後：Node 523/523、Python 29/29。
- 稽核者的原始 fixture 不在本機，反例依報告描述重寫。

## 解析差異（26.1.2）

| Addon | 舊配方 | 相同 | 更正 | 撤回 | 新配方總數 |
| --- | --- | --- | --- | --- | --- |
| ExoticGarden | 263 | 263 | 0 | 0 | 263 |
| Supreme | 284 | 117 | 68 | 99 | 185 |

**更正的 68 筆**：舊版漏掉卡片配方中央的第 9 格階級卡，卻仍輸出為完整配方。這是稽核清單以外的靜默錯值。舊的 Supreme 覆蓋率數字（含 Draft PR #30）因此過期。

**撤回的 99 筆**

| 原因 | 筆數 |
| --- | --- |
| `AbstractArmor` 註冊未確認（迴圈內使用物品） | 36 |
| `AbstractTools` 同上 | 27 |
| `AbstractWeapons` 同上 | 21 |
| `RegisterItem` 註冊未確認 | 4 |
| 材料在未確認路徑中被修改 | 10 |
| 材料在未展開迴圈中使用 | 1 |

裝備三組源自附魔工具迴圈對物品呼叫 `setItemMeta`。這可能過度保守，但無法靜態證明不影響身分，因此未放寬。

兩個 Addon 的 `completeness.complete` 都是 `false`（ExoticGarden 有 1 個 `Tag.SAPLINGS` 迴圈註冊未展開），所以版本比較的沿用決定會停在 `UNDETERMINED`。

## 發布 Gate

| 問題 | 判定 |
| --- | --- |
| 共用 interpreter 是否仍有靜默錯值 | 稽核反例已排除；本次又發現一類，不能宣稱沒有其他 |
| ExoticGarden 可否進正式 Review | 可進 Review，不可發布 |
| 13 個原版物品跨來源更新 | 測試涵蓋移除、新增、修改；尚未在實際 vault 演練 |
| 6 個核心額外產物 | 身分為 `slimefun:`／`slimefun5`，只能 `--from-formal` |
| 核心材料 BIO 缺口 | 未變：11 個候選僅 `SALT` 有正式 BIO |
| 合成 Review 隔離 | 靠檔頭標記；先前已產生的合成 Review 沒有此標記 |

## 未完成

- Parser CLI 在有 ERROR 診斷時仍回傳 0。
- 發布端不逐條路線重驗 `proof.fingerprint`，靠 registry 指紋與輸入指紋。
- JAR 雜湊、runtime 行為、獨立 registry oracle。
- Supreme 僅為有限靜態研究，機器配方未抽取。
