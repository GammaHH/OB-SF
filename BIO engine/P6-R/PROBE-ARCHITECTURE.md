# P6-R R3 架構
靜態與設定收集使用 matrix.cjs，從 P6-2 釘選 LF 內容、Supreme #42 研究 adapter、addon-registration-verify.verifyAll、addon_forward_evidence.readBundle 得出。profile 與實體設定比對後只從原 PASS 包取設定。registry 本身無 session，不拼接多次擷取。expand.cjs 以 linkCoreMachines 驗完整候選，展開 9 筆跨附屬與 4 個紅石裝置。
Sf5RegistryExporter.java 192–199 只讀公開零參數 getter，沒有方法時略過。缺值不直接證明類別沒有方法。IE 九種完整類名見 rows.className。28 個固定值加 MobSimulationChamber 的 225、300、450、750、4650、9150，合計 34 個組合，29 個 ID。DynaTech 再引用同一 chamber 的 450。不可依機器 ID 回填。
P6-1 AddonProcessingProbe 的 IE、DynaTech 短名及 describe 不能判定完整。verify.legacy 只供診斷，failures、cycle、opaque、truncated 列出，舊格式一律 HOLD。
P5 RuntimeProbeAgent 與 ProbePreflight 採 JDK Class-File API。ProbeHooks 的核心 ID、AContainer.tick 堆疊與 ThreadLocal 無法涵蓋覆寫 tick。probe-targets.json 是歷史目標。沿用原有類別資源解析方式，既有 Hooks 與 ProbeBundle 完全不變。
Core 只處理指定實例方法正常返回及最後順位 catch-all 後原例外重拋。Preflight.RESEARCH 釘選 JAR、版號、類別、描述與返回數，ENABLED 為空。實際 MobSimulationChamber.tick、MachineBlock.process、GenericMachine.tick 三種目標只做離線出口轉換及 ClassFile 驗證。INSTANCE_EXIT 只取 receiver、site 與退出模式，無插件載入、部署、回傳內容或真實物料取值。載入前仍須另證 hook 可見性及 loader 身分。
Collector 以物件 identity 路由到指定 sink，錯執行緒計 dropped，故障隔離於操作，總數寫入擷取。Probe.ToySink 另接 step 與 debit，從已核對的 Toy 提取欄位，無需修改 Core。這是單裝置同步操作原型，不承諾非同步工作已完成。正式排程需要顯式傳遞操作令牌。

R3 的 Core.research 僅離線研究，允許新增 Adapter 做結構驗證；Core.forRuntime 在讀取或轉換前檢查不可變 ENABLED 白名單，目前空集合。真實 JAR 同時核對 SHA 與 plugin.yml 唯一 version 行。Collector 在身分註冊表鎖內只做查找與計數，退出鎖後呼叫 sink。重入與其他執行緒事件計 dropped。owner 使用弱身分鍵及弱 Collector 值，正常以 finally stop 結束；遺漏 stop 時不會強留裝置或閉包，後續查找清理排隊的鍵。呼叫者須在擷取期持有 Collector 並在原執行緒結束擷取。
