# DATA-GOV-01｜P5 選方與復原

唯一核定入口為 providers.json 的 slimefun5。版本 P5-1213，來源 Slimefun5 v5.3.3 的 3d284a62778991708f69274e4830c464e4aa8589。原始檔以二進位取 SHA-256，Git 對該檔停用換行轉換。身分表以 LF 校驗後，依 1,213 個唯一 recipeId 逐筆對照 474 個目標及設備、投入、產量。registryFingerprint 是身分表 parent。Review fingerprint 由 normalizedSource 對 provider、source 及 items 計算。三者不可互代。新增 Provider 必須經獨立驗收並新增對應驗證器，P6、1,237 ARMOR_FORGE、MET 隔離報表目前 HOLD。選方、Preview 不准用最近一次 Parser Run 替代。

## 初始化與復原

在獨立 Vault 的根目錄操作。正式庫需 HH 另行放行。先關閉編輯器並暫停同步，保全所有未提交及被忽略內容。以目錄副本保存舊入口、Registry、Queue、Preferred、人工 BIO、Mapping、開發資料/review、原始來源及 publication receipts。檔案逐份核對 SHA。Obsidian localStorage 候選另依既有匯出機制保留，不能從 Git 推定。若發現 @BIO-相關介面，先在隔離副本對帳兩套資料夾，人工決定保留版本，禁止直接用 Git 版蓋過。正式庫未解決路徑衝突前不可初始化。

1. 在乾淨副本執行 node "BIO engine/scripts/ob-cli.cjs" review scan --provider=slimefun5 --dry-run。舊草稿存在時先核對來源和備份。
2. 執行 node "BIO engine/scripts/ob-cli.cjs" review scan --provider=slimefun5。若提示舊草稿，核對後另加 --backup-current。草稿和狀態存到開發資料/review/normalized-start-backups 的獨立資料夾。不可將 Scan 當作批次核准。
3. 固定入口 BIO Recipe Review 連到 BIO Recipe Draft。在 DataviewJS 閱讀模式填寫資料、選路線、確認 Preferred，再按儲存並前往下一筆。Base Material Draft 顯示相依診斷。手改草稿後需重新儲存。歷史選方從 review start --target=<ID> --backup-current 重新核對。reopen 只接受目前指紋。Registry 有變更時要連同 normalized-decision-history、normalized-formal-updates 和來源快照封存。即使舊 ID 相同也不批次替換舊指紋。
4. 若要回復，先關閉 Vault 並另存新成果。未提交決策時可在原版本副本還原對應草稿、Base、Queue 和 bio-normalized-review.json。已有決策或版本切換則重新開啟完整的舊副本，保留新副本供人工逐項對帳，不可單獨回寫 JSON 或以舊版 READY 覆蓋新決策。

## 歷史路徑與所有權

- Git 管理核定來源、固定入口、決策 Registry 和摘要。保留既有 21 條試點參考資料及根目錄 Minecraft、BIO 舊檔讀取。有 21、104、1,048 三組來源的歷史選方，原件僅用於對帳。沒有歷史快照的機器須標記缺件。
- 兩份 Draft、Queue、previous、tmp 為工作資料。根目錄 review、logs、開發資料、MC-自動化BIO、預覽和新舊報告目錄沿用忽略規則。Slimefun4/5 原始碼、其他 Normalized 試點、Python 快取及 .obsidian 不加入 Git。保留原 Syncthing 路徑，核定子目錄優先排除，避免重複寫入。同步開發資料與 Queue 不等於同步草稿，換機需完整交接。
- 正式索引限定 Mapping 目錄。validation 的 MC-物品資料庫/紅砂岩.md 為單一正式頁。開發資料/MC圖片還原點 下 20261128-234813-415、20261128-235027-046、20261129-000543-058 均有同身分副本。全庫 Dataview 可讀到這些檔案，故排除開發資料。兩份實際 BIO 同 ID 仍須人工核對，不能以檔案時間挑一份。未刪除舊檔。
