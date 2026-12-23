# BIO 循環解析與審核

以 aff574477b2b92882373ba5f4e9d6cd144a3a9fb 為基準。沒有匯入 PR #38 的來源或配方。

## 審核契約

Normalize 可保留同物品的多條配方。Reader 原本就能在同一份 BIO 讀取加工與外部取得。互斥來自審核草稿的一個通用選項、解析時的唯一選擇，以及 Generator 的選方分支。JSON 序列化保留 normalizedTargets 的內容。

保留 external 表示所選通用路線是否為純外部取得。配方的 recipeId、stageRecipeIds 與 preferredUpdate 仍依原契約驗證。選用外部取得作為額外終點時，對指定 normalizedTargets 項目新增可選的 baseAcquisition，例如 `{"confirmed":true,"obtainment":"世界採集"}`。沿用該筆 Canonical ID、provider_id、來源路徑與 fingerprint，沒有任一跨來源自動轉移。舊已審核純外部取得可沿用。external=false 的文字不代表確認。未重審、缺檔、失效與身分衝突仍各自受限。

| 消費端 | 行為 |
| --- | --- |
| bio_review_decisions_view.js | 唯讀總覽、來源與相依核對、導覽及詳細資訊 |
| normalized_review_form.js | 比對原決策和草稿，分別確認退回或 BASE，顯示執行結果 |
| ob-cli.cjs | 來源核對、單一目標寫入、重算保留 BASE、讀回核對，既有明確刪除命令仍為整筆操作 |
| review_registry.js | 解析、合併、序列化與摘要保留 normalizedTargets |
| minecraft-review.cjs | 既有 Minecraft 流程與清冊數量，沿用 Registry 並保留 Normalized 區 |
| review-decision-store.cjs | 寫入前檢查 JSON 往返，沿用 atomic JSON 與 previous 備份 |
| normalized-source、normalized-review-dependencies、normalized-bio-generator | 分別驗證、展開及納入 Preview。新確認取得方式以「已確認 BASE」呈現，既有外部取得與加工來源保留 |

Minecraft 鎖定群組的 candidate/external、Tag 代表材料、條件側錄與特殊配方，以及機率和副產物限制維持原有用途。沒有改寫這些資料模型。

## 操作

1. 在 BIO Review Decisions 找物品，點詳細資訊核對身分、階段與相依路徑。到審核頁前不寫入。
2. 從 Normalized 的「前往審核（Base）」進入 Recipe Review 的外部取得確認區。填寫已確認方式並明確保存。保留原有審核狀態，無法以確認 BASE 解除其他問題。
3. 「前往配方審核」可取消。確認退回後才備份、切換草稿與設定待重審。儲存草稿只寫審核文件，確認決策並重新計算才提交。取消未儲存編輯會重新載入既有草稿，不復原先前已提交的操作。
4. 重新開啟總覽核對。Preview、SCAN、PUB、ARCHIVE 維持分開。

## 解析

各階段獨立。審核與 SCAN 只對已發現循環的材料邊使用已確認終點，保留設備及其他材料。V4 沿目前路徑展開，重訪時可由已確認且在範圍內的取得路線結算需求。機器建造時，若材料反向需要正在建造的設備，改以該材料已確認的取得方式結算。維持既有批量換算、數量與資源限制。共享材料不是循環。缺來源、循環無解及超限不得視為完整計算。分析不回寫 Preferred。
