# 定向變異對照

合計 54 個。各行對應 changes.json 同名變異的實際失敗。

|變異|測項|斷言或例外|實際位置|結果|
|---|---|---|---|---|
|J01-bulk|Suite|bulk bypass|at FixTests.storage(FixTests.java:62)|KILLED|
|J01-legit|Suite|EARLY|at Suite.branches(Suite.java:95)|KILLED|
|J01-id-change|Suite|id DUST_EXTRACTOR|at FixTests.storage(FixTests.java:84)|KILLED|
|J01-id-remove|Suite|id null|at FixTests.storage(FixTests.java:84)|KILLED|
|J01-move|Suite|move|at FixTests.storage(FixTests.java:95)|KILLED|
|J01-delete|Suite|actual deletion|at FixTests.storage(FixTests.java:98)|KILLED|
|J02-now|Suite|REMOVED|at FixTests.removal(FixTests.java:105)|KILLED|
|J02-late|Suite|old step|at FixTests.removal(FixTests.java:106)|KILLED|
|J02-cancel|Suite|cancel|at Suite.identity(Suite.java:80)|KILLED|
|J03-parent|lost|FAULT lost|at PairTests.main(PairTests.java:125)|KILLED|
|J03-root|root|FAULT root|at PairTests.main(PairTests.java:125)|KILLED|
|J03-mark|mark|FAULT mark|at PairTests.main(PairTests.java:125)|KILLED|
|J03-power|power|FAULT power|at PairTests.main(PairTests.java:125)|KILLED|
|J03-clock|clock|FAULT clock|at PairTests.main(PairTests.java:125)|KILLED|
|J03-wrong|wrong|FAULT wrong|at PairTests.main(PairTests.java:125)|KILLED|
|J03-old|stale|stale|at PairTests.main(PairTests.java:86)|KILLED|
|K2-return|return|NoSuchMethodError|at PairTests.main(PairTests.java:94)|KILLED|
|J03-fault|fault|global fault|at PairTests.main(PairTests.java:118)|KILLED|
|J04-machine|Suite|missed machine|at Suite.identity(Suite.java:86)|KILLED|
|J04-infinity|Suite|missed machine|at Suite.identity(Suite.java:86)|KILLED|
|J04-byte|Suite|missed modified|at Suite.group(Suite.java:48)|KILLED|
|J04-missing|Suite|TickerTask.probe()V@4|at FixTests.sites(FixTests.java:34)|KILLED|
|J04-unreachable|Suite|missed unreachable site|at FixTests.sites(FixTests.java:38)|KILLED|
|J04-held|Suite|held|at FixTests.removal(FixTests.java:102)|KILLED|
|J04-check|Suite|EARLY source|at Suite.branches(Suite.java:96)|KILLED|
|J04-output|Suite|MADE source|at Suite.branches(Suite.java:97)|KILLED|
|J04-dispatch|Suite|unverified dispatch|at FixTests.run(FixTests.java:123)|KILLED|
|J04-duplicate|Suite|missed duplicate position|at FixTests.removal(FixTests.java:103)|KILLED|
|J04-removed|Suite|actual deletion|at FixTests.storage(FixTests.java:98)|KILLED|
|J04-stale|Suite|stale delete|at FixTests.removal(FixTests.java:109)|KILLED|
|J04-zero|Suite|clock|at FixTests.run(FixTests.java:124)|KILLED|
|J04-reopen|fault|fault reopen|at PairTests.main(PairTests.java:119)|KILLED|
|K4-off|Suite|disabled return|at FixTests.run(FixTests.java:128)|KILLED|
|J05-caught|Suite|CAUGHT|at FixTests.caught(FixTests.java:117)|KILLED|
|K2-throw|throw|NoSuchMethodError|at PairTests.main(PairTests.java:94)|KILLED|
|K2-cleanup|cleanup|StackOverflowError|at PairTests.main(PairTests.java:114)|KILLED|
|J04-Gate|Suite|IllegalStateException: faulted|at Suite.main(Suite.java:187)|KILLED|
|F1-02|Suite|bulk retired|at FixTests.storage(FixTests.java:63)|KILLED|
|F1-03-entry|Suite|TickerTask.probe|at FixTests.sites(FixTests.java:34)|KILLED|
|F1-03-plan|Suite|missed plan|at FixTests.sites(FixTests.java:43)|KILLED|
|F1-03-cover|Suite|missed coverage|at FixTests.sites(FixTests.java:39)|KILLED|
|F1-03-remaining|Suite|missed missing offset|at FixTests.sites(FixTests.java:36)|KILLED|
|F1-04-pos|Suite|delegation 1|at FixTests.storage(FixTests.java:78)|KILLED|
|F1-04-permit|Suite|delegation 0|at FixTests.storage(FixTests.java:78)|KILLED|
|F1-04-once|Suite|delegation 2|at FixTests.storage(FixTests.java:78)|KILLED|
|F1-05-pin|Suite|missing site|at FixTests.sites(FixTests.java:53)|KILLED|
|F1-05-root|rootReg|FAULT rootReg|at PairTests.main(PairTests.java:125)|KILLED|
|F1-06-nextSet|nextSet|FAULT nextSet|at PairTests.main(PairTests.java:125)|KILLED|
|F1-06-nextGet|nextGet|FAULT nextGet|at PairTests.main(PairTests.java:125)|KILLED|
|F1-06-nextStorage|nextStorage|FAULT nextStorage|at PairTests.main(PairTests.java:125)|KILLED|
|F1-01-setCharge|setCharge|protected setCharge|at PairTests.main(PairTests.java:51)|KILLED|
|F1-01-addCharge|addCharge|protected addCharge|at PairTests.main(PairTests.java:51)|KILLED|
|F1-01-removeCharge|removeCharge|protected removeCharge|at PairTests.main(PairTests.java:51)|KILLED|
|C2-missing-parent|missingParent|FAULT missingParent|at PairTests.main(PairTests.java:125)|KILLED|
