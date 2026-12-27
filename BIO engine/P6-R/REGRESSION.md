# R3 差異驗證
使用 JDK 25.0.5.10002 與 Node 24.19.0。工作目錄 BIO engine/P6-R。runs 每個資料夾有 invoke、result、out、err。以下執行皆正常結束且退出 0。
- N-01 Collector 移除跨 sink 鎖，Controls.java 有 3 秒 latch、5 秒 Future 上限，覆蓋未註冊呼叫、鎖反轉、同機重入、8×100 跨執行緒事件。
- N-02 研究與可載入入口分開，後者拒絕研究與自建項。compile3 190349912、preflight3 190351194，三個真實類別、各 8 個負控。從 plugin.yml 驗版。原始 JAR 未打包。
- N-03 增加 11 個原因碼負控。刪除 R2 無鑑別力的變異自檢，不據此宣稱變異通過。
- N-04 delta3 190444151 共 60 pass、0 fail、0 skip。clean3 190506806 模擬 CI，只複製未忽略檔與三個基底必要檔，58 pass、0 fail、2 skip（封存重播及真 JAR）。兩者都實際重編 Java、執行 11 情境和並行測試、驗證新輸出。遠端 CI 未跑。R2 的 accepted / quarantine 樣本沿用原 toy2、fullcompile、compileAudit、demoAudit 日誌，原身份見 package-R2.zip，不冒充新 JVM 產出。
- N-05 final3 190358937，註冊 1107、流程 2804、16 份離線重播、機率 293、無機器 118、跨來源及紅石 13。空 inputs 183、outputs 100、conditions 96、limits 604、settings 9 均不升級。generates 33、stages 9、modifiers 69 逐項測試。
- 原有測試未受影響，沿用 legacy 183914238 的 34 passes。Dune 190511188 退出 0，NODE_PATH=D:/OB-SF-Codex/node_modules，略過 6 個 Java 檔（無詞法器），另以 javac 及 JVM 驗證。手動執行時間超過 45 秒，未測自動 hook 時限。
重現以全新基底複本覆蓋清冊，進入 BIO engine/P6-R。OBSF_PROBE_JDK 與 JAVA_HOME 指向 JDK 25。node --test ../../tests/minecraft-vanilla-pipeline/p6-r.test.cjs。要啟用本機選測，設 P6R_ARCHIVE=D:/OB-SF-Archive/P4/runtime，P6R_PLUGINS=D:/OB-SF-MET/開發資料/MET-R4/lab-20261226181757796/plugins，P6R_CLASSPATH 取 preflight3/invoke 的 -cp 去掉首項 r3classes。inputs/config 來自該 plugins 釘選設定，直接讀 main 的五組 expected、candidates 和 profiles。三份釘選檔統一 CRLF 再驗。node matrix.cjs --check-load 不需註冊封存。COVERAGE-MATRIX-R3.json replay 逐份提供路徑與 SHA。
清冊相對工作樹。排除根 writer.lease、可變 CHECKPOINT、其他版次、封裝及暫存。實服 NOT_RUN。
