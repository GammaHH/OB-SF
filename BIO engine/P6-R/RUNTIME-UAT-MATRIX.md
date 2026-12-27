# HH 集中 UAT（NOT_RUN）
每組依 coverage 的 ID 分層，先跑一個代表，再覆核所有不同 owner、覆寫與設定。共用相同輸入做無探針/有探針對照。每次封存來源 JAR、設定、外部 manifest 雜湊及完整事件計數。少任一項 HOLD。
|機制|情境與核對|
|---|---|
|ITEM_CONVERSION、ACCUMULATION、MULTIBLOCK_PROCESS|正常、缺電一單位、臨界電量、缺料、滿載、部分收貨、取消。核對各階段 tick、實耗、庫存及剩料|
|RANDOM_CONVERSION、RANDOM_GENERATION、MOB_COLLECTION|逐成本、產量與速度檔位，含 IE / DynaTech chamber。記亂數分支，單次樣本不證成分布|
|ENVIRONMENT_ENERGY、FUELED_GENERATION、GENERATION|切換環境與燃料，容量上限、外部供電及副產物分帳|
|CATALYST_GROWTH、BLOCK_TRANSFORM、DROPPED_ITEM_CRAFT|催化物保留與消耗、取消及跨 tick 退料|
|PLAYER_CRAFT、MULTIBLOCK_CRAFT、TOOL_COLLECTION|配方優先序、工具耐久、背包滿載、錯誤結構及方位|
|WORLD_DROP、WORLD_GENERATION、WORLD_GROWTH、WORLD_HARVEST|區塊重載、成長及採收，區分自然與玩家觸發|
|RECIPE_TYPE_REGISTRATION、delegated、coreDerived、constructions|逐一追到執行者，驗證 ADVANCED_SMELTERY 跨來源 9 條、一般規則與結構。只有註冊不得升級|
所有組別加測重啟、同座標換機、雙機交錯、跨執行緒、截斷與錯版。無可追溯排程令牌時拒絕關聯。只接受原行為一致、無遺失、同身分完成且交付相符的操作。
