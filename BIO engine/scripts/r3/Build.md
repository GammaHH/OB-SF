# R3 組裝契約

僅使用同一候選的 BIO engine/scripts，從 r3 目錄操作。release.json 固定 LF 正規化的來源、驗證器、SOP、原始 build-r 三個 JAR 的位元摘要。執行前另核對交付清冊中的 release.json 摘要。只從經核准包的 deploy/build-r 取三個 JAR。禁止採用 PR37 原版 Java 或另一版驗證器。候選未放行。

若要重現，使用 JDK 25、鎖定的 Paper API 及 SF5 完整 classpath，執行 ../build-sf5-runtime-probe.cjs 的 --jdk、--output、--api-classpath 選項，輸出至新的隔離目錄。先核對各 class、plugin.yml、transform preflight 和 manifest。重建的 ZIP 時間可能不同。任何位元差異都要另案複審並更新 pins 與清冊，不能直接替換。正式 tests 的 Probe 控制覆蓋原 39、對抗 44、補充 21、Claude 29 與 Java toy。Exporter classpath 不在 CI。
