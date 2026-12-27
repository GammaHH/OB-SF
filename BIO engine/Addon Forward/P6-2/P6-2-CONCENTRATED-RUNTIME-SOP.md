# 集中實機 SOP

## 一、註冊驗證：目前不需開服
舊機測試服已有 16 份匯出包，來自三次獨立啟動。五個附屬（InfinityExpansion、DynaTech、ExoticGarden、Supreme、Networks）的內容對每一份都相符；其中 manifest 已釘選的一份為 PASS，其餘 15 份為 CONTENT_MATCH。環境、JAR 與設定未變時可直接沿用。

需要重新採集的情況：核心或附屬 JAR、Paper 版本、設定檔任一改變，或審查方不接受既有匯出包。

重新採集時：
1. HH 用原本的探針啟動方式開服，等啟動完成後自動匯出；也可在主控台執行匯出命令。
2. 確認 `plugins/ObsfSf5Registry` 出現新的 bundle 資料夾後正常關服，隨即另外記下該資料夾 `manifest.json` 的 SHA-256：

```powershell
(Get-FileHash "<新的 bundle 資料夾>\manifest.json" -Algorithm SHA256).Hash.ToLower()
```

3. 把記下的值交給驗證者，由驗證者在**整合工作樹**執行集中驗收。沒有這個值，結果最多是 CONTENT_MATCH。

### 集中驗收與單軌檢查
| 模式 | 執行位置 | 必要輸入 | 能證明什麼 |
| --- | --- | --- | --- |
| 集中驗收 INTEGRATED | 三軌合併後、沒有未提交變更的整合工作樹 | `--integration` 輸入檔 | 五個附屬全部完成註冊驗證 |
| 單軌檢查 TRACK_ONLY | 任一軌的工作樹 | 無 | 只代表輸出列出的附屬，不可當成五個都完成 |

交件清單放在 repo 外，例如 `D:/OB-SF-Archive/research/p6-2-20261224/integration/P6-2-INTEGRATION-R1.json`，commit 與 tree 照送審清單填寫：

```json
{
  "schema": "OB-SF Integration Input 2",
  "base": "a50ffc9327964343fb2a14aa1d793a43a8b9971f",
  "tracks": {
    "A": { "commit": "<A 軌 commit>", "tree": "<A 軌 tree>" },
    "B": { "commit": "<B 軌 commit>", "tree": "<B 軌 tree>" },
    "C": { "commit": "<C 軌 commit>", "tree": "<C 軌 tree>" }
  }
}
```

清單的 SHA-256 以送審訊息中記錄的值為準，不要在執行前自行重算。在整合工作樹根目錄執行，結果檔每次用新檔名，已存在會拒絕：

```powershell
node "BIO engine/scripts/addon-registration-verify.cjs" --expected="BIO engine/Addon Forward" --integration="<交件清單>" --integration-sha256="<送審訊息中的清單 SHA-256>" --bundle="<新的 bundle 資料夾>" --plugins-root="<伺服器>/plugins" --manifest-sha256="<剛才記下的值>" --out="<repo 外的新檔名>.json"
```

最後一行必須是 `PASS INTEGRATED` 且列出五個附屬。範圍與基底固定在驗證器內；清單指紋不符、少一個附屬、重複、基底不符、用整合 HEAD 充當軌、軌別填錯、任一軌未合併、合併後另有修改或工作樹不乾淨，命令都會拒絕並以 1 結束，不產生結果檔。

不需安裝新外掛；既有匯出器已足夠。

## 二、執行驗證：NOT_RUN
這些是原始碼推得、會影響玩家判斷的行為，一次開服集中測：

| 項目 | 操作 | 預期 |
| --- | --- | --- |
| MobTech 收集器空卡 | 放 2 張空卡並讓一隻符合的生物在範圍內 | 消耗 2 張 |
| MobTech 收集器單張空卡 | 只放 1 張，不補 | 重試到第 30 次後取消；空卡與生物不退回、無產物，期間持續耗電 |
| MobTech 收集器中途補卡 | 先放 1 張，30 次重試內補第 2 張 | 繼續加工並完成，共消耗 2 張 |
| 生物收集器 II | 放玻璃瓶以外的工具，等一次產出 | 只得 1 個，不是 5 個 |
| Virtual Aquarium | 連續產出 20 次以上 | 每次 1 個，種類依權重 |
| Core Fabricator 蜂蜜瓶配方 | 每格放滿一組 | 蜂蜜瓶 16 個即可合成 |
| 廚房牛奶配方 | 合成一次 | 原格還原空桶 |
| Networks 合成格 | 用每格需多個材料的強化合成台配方，每格只放 1 個 | 仍可合成（數量未檢查） |
| 量子儲存升級 | 用已存物品的儲存單元升級 | 內容保留 |

每項記錄時間、操作前後物品數與截圖。未測的項目維持 NOT_RUN。
