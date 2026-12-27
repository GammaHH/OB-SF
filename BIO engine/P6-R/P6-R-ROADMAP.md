# P6-R PRE-DEVELOPMENT
基底 d3d1c52f7536fd1a2b9ea87f230ed85f1a73492d。#38/40/41 merged。#42 6a38a724967060d0d0eba9ca18542a0823c20aa3 只在 inputs/pr42 讀取。#39、#43 未合併，未使用。
1. A 完成五附屬靜態分母與歷史註冊重播。COVERAGE-MATRIX-R3.json 的 summary 按原始索引去重，coverage 按附屬、機器、機制反查 rows。路線依 machines 展開，不增加原始分母。
2. B/C 原型範圍是五附屬註冊與設定，以及隔離 Toy 的單執行緒加工。實際附屬操作均未驗證。三種真實類別已完成離線轉換，下一步以 MobSimulationChamber、MachineBlock 及 Supreme 電機覆蓋動態成本、部分交付及多階段計時。後續加入核心委派、世界事件、跨執行緒交付。
3. D 離線控制後送 C04，再交 dot / Duet。正式測試與部署均需另行授權。所有適用欄位逐項有來源及執行證據才計入最終覆蓋。


INSTANCE_EXIT 僅觀測出口，沒有入口、回傳值或真機扣款呼叫點，MachineBlock.process 的 true / false 未取得。IE 34 組及 DynaTech 1 組實耗仍未解決。DynaTech、Networks、ExoticGarden 未有釘選研究 Adapter，ExoticGarden 須另取世界事件。真機 execution NOT_VERIFIED、UAT NOT_RUN。
