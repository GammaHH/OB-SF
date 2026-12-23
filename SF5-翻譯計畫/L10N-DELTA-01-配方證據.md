# L10N-DELTA-01 配方證據

[[PR38-附屬譯名候選]] 保存 HH 核准來源、完整 Provider 與 Canonical ID、附屬版本及翻譯差異。下文物品大寫鍵省略 slimefun: 前綴。名稱核准不變更配方狀態。

**目前需要 HH 授權的 Probe 為 0 項。** 四項都可辨識來源與材料。尚未指定要以自動化設備取代基本路線，或按實際產率選機。以下區分可以回答的問題與仍缺的證據，不替 HH 選方。

## 依據

- [PR #38 固定提交](https://github.com/GammaHH/OB-SF/tree/876bdb6dd8c8da92b766cabac5176adfcee39df4/BIO%20engine/Addon%20Forward) 的兩份 candidates.json、報告及 cross-provider 資料。沿用 addon-forward.cjs 產物與 ADDON-FWD-20261223 審查結論（9c1a56cd，後續為交接文件）。未重跑 Parser 或測試。既有 710/710 屬原審查紀錄，未用來證明機器行為。
- 本機 D:\OB-SF-Archive\research\addon-forward-20261223 下的 sources、parity/README.md、review/MANIFEST-delta3.txt。IE 與 DynaTech 的 JAR 結構比對僅涵蓋受審版本。ExoticGarden 依固定提交及快照另查，沒有套用其他附屬的 JAR 證據。
- 唯讀快照 `D:\SF5-TestServer\plugins\ObsfSf5Registry\registry-2026-12-02T14-36-46.458601100Z-a5fac1fa-c4b2-4b0c-a1c5-3e0c95a3b8b6.json`，SHA-256 `f5d2c16270e97fa689f87cf5c0c037b11fef3d00db264c1393bd00095ea0fb31` 與候選一致。核心 `3d284a62778991708f69274e4830c464e4aa8589`，階段 after-startup-postsetup-recipe-refresh。373 鍵均有對應啟用項。四項均缺 processingRecipes（no-supported-registry），歷史快照也沒有附屬 JAR 雜湊。配方格位可供比對，無法證明實際加工、產率或現在的伺服器設定。

## A · STATIC_SUFFICIENT

本級僅回答固定版本的材料、註冊方向與可用機制。IE 三鍵的 reconciliation 均為 MATCH。保留兩條冶煉配方的 REVIEW 與 GEO 的 SPECIAL、ENVIRONMENT_DEPENDENT。

| 提供者與物品 | 來源、設備及材料 | 證據與選路影響 |
| --- | --- | --- |
| InfinityExpansion · MAGSTEEL 鎂鋼 | SMELTERY 冶煉爐，鎂錠 MAGNESIUM_INGOT、鋼錠 STEEL_INGOT、鎂粉 MAGNESIUM_DUST 各 1，產 1 | Materials.java 118、198–207，recipe-f6cfec81989cff04500306f7。快照前三格依序相符，鎂粉不可省略。 |
| InfinityExpansion · MAGNONIUM 磁振子合金 | SMELTERY，鎂鋼、鎂奇點 MAGNESIUM_SINGULARITY、終界精華 END_ESSENCE 各 1，產 1 | Materials.java 122、198–207，recipe-d6d2996780dd6895340b2098。ExoticGarden 的精華不能代用。 |
| InfinityExpansion · END_ESSENCE 終界精華 | GEO_MINER 資源；無消耗材料格。另有 GEO_QUARRY 與生物模擬艙的條件路線 | Materials.java 77、EnderEssence.java 33–65，recipe-6c5b09dd674accff266b0118。九格空白不代表免費合成。 |
| ExoticGarden · ENDER_ESSENCE 魔法精華 (終界) | 進階工作臺中央放 LAPIS_PLANT，上下左右各放終界珍珠 1，得 ENDER_PLANT 1。種下植株，成熟後採收精華 | ExoticGarden.java 492–493、644–659、664–696，PlantsListener.java 363–374。右鍵採收檢查權限，返還作物並重置植株。快照確認植株配方，採收依 Java。 |

### 材料與替代機制

- 鎂奇點的固定來源為 Materials.java 180。SINGULARITY_CONSTRUCTOR 與 INFINITY_CONSTRUCTOR 的候選均要求累積 3,000 鎂錠產 1。若從鎂錠製作奇點與鎂鋼，單份磁振子合金合計需要 3,001 鎂錠，另加鋼錠、鎂粉、終界精華各 1。設備成本另計。鎂鋼板則是進階工作臺用 8 鎂鋼圍住 1 硬化金屬（124–128），不必先製板才能冶煉合金。
- EnderEssence.getDefaultSupply 依序判定終界 12、THE_VOID 生態域 8、地獄 4、其餘 0，最大偏差參數 4。這些是供給設定，不能換算為單次保證產量。GeoQuarry.java 86–96 只納入可採且預設供給為正的資源，按供給加權。ADVANCED_GEO_MINER 委派核心 GEOMiner。
- MOB_SIMULATION_CHAMBER 使用 ENDER_DRAGON_DATA_CARD 1，卡片不消耗。MobData.java 157–161 與 MobDataCard.java 54–56 的權重為虛空粉塵 1、終界精華 1/4、龍蛋 1/1,000,000。正規化後精華約 20%，命中產 1。候選為 20 tick、每 tick 9,150 能量，輸出無空間會損失該次結果。此為靜態期望值。資料卡需生物資料注入器、終界水晶 64、虛空錠 64（兩格各 32）、歌萊花 64、INFUSED_ELYTRA 1、空白資料卡 1、龍首 1、ENDER_LUMP_3 64、龍之吐息 64。已有卡片與電力才適合進一步比較。
- ENDER_ESSENCE 的註冊配方是兌換。MagicalEssence.java 建立八格外圈，ExoticGarden.java 492、657–659 指定輸出，快照 recipeOutput 為 minecraft:ender_pearl ×4。投入 8 份精華不會取得新精華。

## B · WIKI_CROSSCHECK_REQUIRED（已交叉核對，無待辦）

- Beyond Horizons 的 [MagSteel](https://wiki.beyondhorizonsmc.com/items/magsteel)、[Magnonium](https://wiki.beyondhorizonsmc.com/items/magnonium) 與 [Ender Essence](https://wiki.beyondhorizonsmc.com/items/end_essence) 支持冶煉爐與 GEO 來源。鎂粉的身分以 Java 和快照為準。Wiki 未列出的替代機制仍保留。
- [Ender Plant](https://wiki.beyondhorizonsmc.com/items/ender_plant) 與植株配方一致。[Magical Essence](https://wiki.beyondhorizonsmc.com/items/ender_essence) 顯示產出 4 份同名精華，與固定版明確的珍珠輸出衝突。[AddstarMC 的魔法植物說明](https://www.addstarmc.com/wiki/player/slimefun/) 支持採收後兌換原料。依 Java 與快照排除自我生產路線。未以 Wiki 提升任何證據等級。

## 尚缺的證據與啟動條件

| 分級 | 缺口 | 何時影響 HH |
| --- | --- | --- |
| C · REGISTRATION_PROBE_REQUIRED | DynaTech 的 ExoticGardenIntegrationListener.java 29–35、55–87 在註冊完成事件依插件、四項設備類別和啟用清單動態加入配方。快照中設備均啟用，缺實際加工清單。兩代 GROWTH_CHAMBER 均僅 REGISTRATION_DERIVED。 | 只有要把生長室當作自動取得魔法精華的必要路線，且無其他相同版本證據時，才需要查該機器是否登錄 ENDER_PLANT。直接採收不受影響。 |
| D · EXECUTION_PROBE_REQUIRED | 生長室候選為投入植株 1、輸出植株 1 加精華 1，兩代分別 60、20 tick。未驗證實際返還與耗時。高級冶煉爐委派核心 ElectricSmeltery，未驗證兩種合金的實作相容性。奇點累積與模擬艙掉落也無執行收據。 | 只有選路依賴植株循環、以高級爐取代基本爐、按吞吐量或實測產率比較時才需補驗。既有 HH SOP 的 B6、B8、B3 可分別對應前三類問題。 |
| E · DEFERRED | 跨維度 GEO 實際庫存、不同生態域長期抽樣、所有設備全面效能比對、歷史 JAR 身分追溯。 | 未指定目標世界、設備存量或產率門檻。全量測試不會補回歷史 JAR 身分。 |

目前沒有觸發 C 或 D 的 HH 選路條件，無新增 Probe SOP。若日後出現具體二選一，先重用同版本既有證據，僅對仍會改變決策的單一路線提案，等 HH 授權。未啟動伺服器、重建工具鏈、發布、合併或修改 Preferred。

本機交接位於 feat/p5-production-readiness，審查時 HEAD a38c967f21aa5e937e2d5b3f86d3977e901da96d。此稿與譯名審查稿均由本次翻譯工作保留，未提交。其他 P5 工作檔由原工作階段管理。
