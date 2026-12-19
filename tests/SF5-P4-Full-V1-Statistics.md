# SF5 Full V1 統計契約（P4）

適用於 slimefun5 的 OB-SF Normalized Recipe V1。共 43 個必填欄位與 4 個條件欄位。表內「整數」一律指非負 JS 安全整數，包含 0。所有必要欄位都須為 stats 自有屬性。額外 JSON 欄位保留，無法替代已知欄位，不對未知欄位宣稱數值驗證。階段表則是精確的稀疏計數，不能加入額外鍵。

## 驗證入口與證據邊界

- [Full producer](../BIO%20engine/BIO%20相關模組/Slimefun解析器模塊/slimefun_parser.js) 的 normalizeSlimefunAST 組合 [機器解析器](../BIO%20engine/BIO%20相關模組/Slimefun解析器模塊/sf5_machine_recipes.js) 的 coverage。SlimefunAst.java 寫出 AST。[CLI](../BIO%20engine/scripts/slimefun-parser.cjs) 補上來源與 AST 雜湊，from-run 核對原 AST 檔案數、註冊數與雜湊。
- [BIO 產生流程](../BIO-相關介面/BIO產生流程.md) 與 normalized-source.cjs 描述／讀取 Normalized V1。[Structured Diff profile](../BIO%20engine/scripts/lib/sf5-parser-diff-profile.cjs) 檢查項目及配方形狀、已提供的 recipes，按 recipeId 比對。只改 stats 可能沒有配方差異。
- [Full 驗證器](../BIO%20engine/scripts/lib/sf5-p4-full-contract.cjs) 由 verifyLineage 驗目前 Full 和每跳父檔。applyP4Rows 驗輸入，validateP4Projection 重新驗輸出並要求七個來源計數與輸入相同。這些檢查不授予後代核准，亦不改變配方狀態。
- 下表「重算」均為必填，依目前 producer 留在 Full 的紀錄精確比對。來源記號可驗內部一致性，無法獨立證明來源紀錄真實。機器新增數只計已加入的 machine- 路線，按 producer 寫入的 machineEvidence 識別。未新增的重複候選及只有 runtimeRegistration 的 P4 路線不因此計入相應來源類別。

## 必填且由 Full 重算

| 欄位 | 型別 | 計算與驗證依據 |
| --- | --- | --- |
| registrations | 整數 | registrationKinds 的自有值均為非負安全整數，合計為 AST 註冊數 |
| resolvedItemIds | 整數 | registrations 扣除內部呼叫和 REGISTRATION_UNRESOLVED 的 RECEIVER、CONSTRUCTOR、ITEM_ID。producer 在 ITEM_ID 完成後才加一，非唯一物品數 |
| items | 整數 | items 長度 |
| recipes | 整數 | 每項 recipes 長度合計 |
| multipleRecipes | 整數 | recipes 長度大於一的物品數 |
| machineRecipes | 整數 | recipeKind 以 machine- 開頭 |
| missingNames | 整數 | 物品 name 與 localizedName 均無值 |
| minecraftNameBackfills | 整數 | minecraft 命名空間中無 name 且有 localizedName 的物品，現行 producer 只有 modernMaterialNames 能補此名 |
| rgbStackDefinitionsResolved | 整數 | itemDefinitions 中有 stackFactorySource |
| machineDuplicateCandidates | 整數 | 同名頂層陣列長度 |
| confirmedMachineRegistrations | 整數 | 同名頂層陣列長度，已確認的註冊已移出 diagnostics |
| multiOutputMachineEvidence | 整數 | 同名頂層陣列長度 |
| unresolved | 整數 | 全部 diagnostics 長度，含 SPECIAL 等 |
| unresolvedRegistrationStages | 物件 | 只取 code 為 REGISTRATION_UNRESOLVED 的 diagnostics，按 stage 分組。鍵、正整數次數都須完全相符，空時為 {} |
| missingItemIds | 整數 | REGISTRATION_UNRESOLVED 且無 itemId，再加 INTERNAL_REGISTRATION_CALL |
| missingRecipeTypes | 整數 | diagnostics 中 stage 為 RECIPE_TYPE |
| unresolvedConstructors | 整數 | diagnostics 中 stage 為 CONSTRUCTOR |
| unresolvedIngredients | 整數 | diagnostics 中 stage 為 INGREDIENTS |
| internalRegistrationCalls | 整數 | code 為 INTERNAL_REGISTRATION_CALL |
| pendingMachineHelperSites | 整數 | code 為 MACHINE_HELPER_CALL_PENDING |
| pendingMachineCalls | 整數 | AST machineRecipeCalls 長度減 covered.size。每個未覆蓋呼叫一筆 MACHINE_RECIPE_CALL_PENDING |
| syntaxErrors | 整數 | SlimefunAst.java 的 diagnostics 原樣保留為無 code 的 ERROR。另有 code 的 NO_REGISTRATIONS 不算語法錯誤 |
| OK | 整數 | 配方與診斷中 status 為 OK 的總和 |
| OK_BRANCH | 整數 | 配方與診斷中 status 為 OK_BRANCH 的總和 |
| REVIEW | 整數 | 配方與診斷中 status 為 REVIEW 的總和 |
| UNSUPPORTED | 整數 | 配方與診斷中 status 為 UNSUPPORTED 的總和 |
| SPECIAL | 整數 | 配方與診斷中 status 為 SPECIAL 的總和 |
| ERROR | 整數 | 配方與診斷中 status 為 ERROR 的總和 |
| helperRecipesAdded | 整數 | helper 展開的 trail |
| dustDispatchRecipesAdded | 整數 | dispatch、targetMachine 及 sourceEnabled 為 slimefun:SMELTERY |
| staticListRecipesAdded | 整數 | initializer 與 registerSource |
| tagLoopRecipesAdded | 整數 | tag 證據 |
| refineryRecipesAdded | 整數 | REFINERY 直接呼叫有 registerSource 且無 entry |
| multiBlockListRecipesAdded | 整數 | initializer 與 pairingSource |
| grinderRegistrationRecipesAdded | 整數 | registrationRecipeId 與 sourceMachine |
| smelteryNonDustRecipesAdded | 整數 | registrationRecipeId 與 inputClass 為 non-dust |

## 必填且依賴其他來源

七欄均檢查整數及投影保留。相同 astSHA256 的相鄰基準另須保持 parsedJavaFiles、registrations、syntaxErrors 和 resolvedMachineCalls 加 pendingMachineCalls 的總數。單一 Full 沒有 AST 或完整執行過程，不能把通過型別、跨跳或投影檢查視為來源值已證實。

| 欄位 | 型別 | 需要的來源證據 |
| --- | --- | --- |
| parsedJavaFiles | 整數 | AST files，即掃描的 Java 路徑數 |
| resolvedMachineCalls | 整數 | covered.size，須以 AST machineRecipeCalls 總數扣除未覆蓋呼叫或重跑解析器 |
| helperCallsResolved | 整數 | 每個 program 的 successfulSites.size 合計，包括未新增路線的成功位置 |
| helperCallsSkippedByVersion | 整數 | helper 展開的 result.skipped 合計，須相同版本及分支判斷 |
| dustDispatchSources | 整數 | 通過單粉末來源判斷的 smelteryRoutes，計於設備展開及去重之前 |
| staticListPendingSections | 整數 | 靜態清單解析時 list.pending.length 的累加，不能直接數 pendingSources |
| multiBlockListPendingSections | 整數 | 多方塊清單解析時 list.pending.length 的累加，同一清單可關聯多個呼叫 |

## 條件式必填且由 Full 重算

| 欄位 | 型別 | 觸發與重算 |
| --- | --- | --- |
| localizedItems | 整數 | localizedNames 或 modernMaterialNames 啟用。見 localizationSource、materialSource、物品 localizedName 或任一統計鍵即要求兩欄。計有 localizedName 的物品 |
| missingLocalizedNames | 整數 | 同上，計無 localizedName 的物品 |
| furnaceRuntimeRecipesAdded | 整數 | furnaceRuntime 啟用。見 furnaceRuntimeSource、對應路線或欄位即驗 ELECTRIC_FURNACE 且有 recipeKeys 的路線數 |
| freezerRuntimeRecipesAdded | 整數 | registryRuntime 中找到合格 FREEZER 實例才初始化。見欄位或 FREEZER 且有 registryPointer 的路線即驗該路線數。單有 registryRuntimeSource 無法判斷零路線時是否存在合格實例 |

若原始選項、統計及可辨識紀錄全都缺席，單憑 Full 無法恢復條件。應以鎖定輸入重新執行 producer。版本變更時同步核對以上來源記號與回歸 fixture。
