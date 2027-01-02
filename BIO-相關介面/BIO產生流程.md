---
updated: 2026-12-31 12:36:00
created: 2026-11-16 02:21:06
---
SF5 翻譯工具的工作目錄由本機設定，操作見 [[SF5-翻譯計畫/SlimeFun 5 翻譯計畫]]。

# BIO 指令速查

選方及草稿切換先讀 [[BIO engine/DATA-GOV-01]]。

在 Vault 根目錄開啟 PowerShell。把「參數」換成下方整段指令參數，路徑換成你這批的檔案。

```powershell
node 'BIO engine/scripts/ob-cli.cjs' <參數>
```

- `scan-publication --manifest="<批次的 BIO Publication.json 路徑>"`（**掃描已產生的 Preview**，檢查配方、材料、Preferred、人工修改與發布阻擋，更新材料審核表。改稿或勾選後用同一條指令重掃。）
- `review scan --normalized="參考資料/OB-SF Normalized/approved/p5-1213.json"`（建立或更新選方佇列，保留未完成的審核項目，或開啟下一個待審物品。）
- `review recalculate --normalized="參考資料/OB-SF Normalized/approved/p5-1213.json"`（重新檢查目前的選方草稿與相依項目，更新審核決策。）
- `review next --normalized="參考資料/OB-SF Normalized/approved/p5-1213.json"`（目前物品審核完成後，切到下一個待審物品。）
- `preview --normalized="參考資料/OB-SF Normalized/approved/p5-1213.json"`（預演一般 BIO 草稿。加 `--write` 才會產生 Preview 檔案與批次清單。）
- `audit-preferred --scope=preview`（檢查 Preview 的預設路線並產生報告。）
- `publish --manifest="<批次的 BIO Publication.json 路徑>"`（預演普通批次的正式寫入。僅限已授權的發布流程，BIO-UAT1 不執行。）
- `archive-publication --manifest="<批次的 BIO Publication.json 路徑>"`（預演封存已完成發布的批次。BIO-UAT1 不執行。）

**只輸入 `scan` 會顯示用法。** 已經有 Preview 要核對時，請選第一條。從 Preview 頁首的 `preview_manifest` 取得路徑，或從 [[BIO套用更新]] 複製本批指令。

## BIO-UAT1 的 SCAN 範例

直接操作時，儲存 Preview → Templater 插入 [[BIO 掃描與材料審核]] → 選擇批次 → 等待材料審核表開啟 → 核對、勾選、儲存 → 同一模板重掃。若選單標出「目前批次」，仍要核對路徑。V-02 隔離樣本始終維持 HOLD。日誌在 `開發資料/SCAN/`，詳見 [[OB-CLI 操作手冊#9. Publication SCAN]]。

也可以沿用以下 CLI。

在隔離測試 Vault 根目錄直接貼上這一行。其他批次請替換 `--manifest` 的值。

```powershell
node 'BIO engine/scripts/ob-cli.cjs' scan-publication "--manifest=@自動化BIO Preview/batch/normalized-bio-uat1/BIO Publication.json"
```

1. 儲存編輯中的 Preview，再執行上面的指令。
2. 依輸出的「材料勾選表」開啟 `@自動化BIO Preview/batch/normalized-bio-uat1 - 材料審核.md`。
3. `METRIC_EDIT_REVIEW` 會列出人工修改的舊值與新值。核對設備、材料和數值，勾選後存檔，再執行同一條 SCAN。再次變更內容就要重新確認。
4. `MET_INVALID` 可勾選記錄進度，重掃仍會阻擋，非法數值不生效。修正數值、語法、欄位位置或證據關聯後重掃，已解決項目才會退出。`MET_HOLD` 無法勾選解除。這個隔離批次在確認完成後仍應顯示 **BLOCKED，只有 MET_HOLD**。若出現 READY，停止並回報。

### V5.5 隔離批次的欄位核對

**HH 裁定 MET 選填。** 沒有數值就可留白。來源涵蓋率由 Parser 追蹤，材料審核不列缺欄待辦。已有內容才核對數值、位置及人工修改。隔離批次的 V-02 一律 HOLD。

|核對對象|可補充欄位|判定方式|
|---|---|---|
|指定製作配方|耗時 `tick`、能量 `energy`|耗時為正數，單位 MC tick。能量為非零的 J/s，負耗正產。合併材料的路線保留整組來源配方 ID。|
|物品本身為設備|儲能 `capacity`|在 YAML 後、合成/取得前填正數 J。製作所用機器的儲能不能算在成品上。|

- 手動新增配方仍使用 [[!模板-Mini Parser]] 的「手動建立配方」。另在已存檔的 Preview 編輯頁取消文字選取，執行 Templater 的 Insert template，選 [[補充 Preview MET]]。選欄位、指定配方、只填數字，核對新增或修改及原值再確認。儲能不選配方。取消或內容已變動時不寫入。正式頁禁止使用。
- 支援現行與舊 Preview 根目錄下的 mini、plugin、material-base、batch 物品預覽（`.preview.md`）。只更新目前編輯器的正文。儲存後用既有 SCAN，確認 `METRIC_EDIT_REVIEW`，再重掃。有效人工新增或修改標為 `HH_MANUAL`。若原本有值，移除該行也需核對，確認後不再有有效數值。單純留白不需要勾選。
- 正文能量可寫 `- [energy:: 能量] (qty:: -32)`，縮排在對應 Machine 下。合法狀態寫法將整個數量片段換成 `[state:: UNKNOWN]` 或 `[state:: NOT_APPLICABLE]`。這兩種明寫狀態及零值會顯示 `MET_UNRESOLVED`，請補有效值或移除該行。`(qty:: UNKNOWN)`、數值溢位、重複或層級錯誤會顯示 `MET_INVALID`，需先修正。兩者均不能勾選解除。
- 例如將能量從 −32 改為 −30，儲存後 SCAN，核對差異並勾選，再 SCAN 才會顯示「−30 J/s（人工確認）」。再改值要重新確認。還原來源值後重掃，恢復顯示「來源」。原始證據和正式 BIO 都會保留。
- 在同批的 `BIO Publication.json.review.json` 查 `metFieldReview`。每欄分列 `source`、`submitted`、`effective`、`origin` 與 `reason`。舊隔離清單沒有欄位來源快照時會顯示 `NO_SOURCE_SNAPSHOT`，需用原始資料重新產生隔離批次才能判定。一般 BIO 沿用原流程，缺欄不補零。

# 解析來源

- 依來源選擇解析方式
1. [[!模板-Mini Parser]]，單條手動輸入與解析
2. [[OB-SF Slimefun Parser V1]]：鎖定 Slimefun4 Java 原始碼，產生標準化資料與 Manifest。
3. Minecraft 沿用 [[OB-SF Vanilla Parser V1.3]]，或由既有 MC CLI 直接在記憶體內解析／正規化。

[[BIO 掃描與材料審核]] 可直接執行 Publication SCAN。其餘 CLI 操作沿用 [[OB-CLI]] 模板，複製完整 PowerShell 前景指令，保留每次獨立的 stdout／stderr 日誌。發布、封存和正式寫入授權不變。完整說明見 [[OB-CLI 操作手冊]]，Slimefun 規格見 [[OB-SF Slimefun4 Java Parser MASTER NOTE]]。

# 標準化

- Parser 產生 Normalized Recipe Registry；Generator 讀標準化資料，不重複解析 Java／YAML。
- Slimefun V1 使用 `OB-SF Normalized Recipe V1`，材料沿用 `kind / id / qty`；保留來源 commit、檔案／行號、slots、output 與解析狀態。
- 未解析的註冊與動態配方列於 Manifest，不能自動視為 Base；已解析目標的 Queue READY 不等於完整來源解析完成。

# 審核配方與選擇預設路線

- 透過 OB-CLI
	1. [[BIO Base Material Review]]
	2. [[BIO Collection Mapping Draft]]：Tag／Group 合併設定入口，保留不同身分
	3. [[BIO Recipe Review]]
	4. [[BIO Review Decisions]]，活躍及歷史人工決策目前共用 `BIO Review Decisions.json`
	5. [[BIO Review Queue]]（狀態顯示）
	6. [[Recipe Mapping Draft]]（Provider／Machine／分類／正式目錄）
- 建立該 BATCH 的 METADATA 與 `<!-- preferred -->` 路徑
- 在 Vault 根目錄執行 `review scan` 建立或更新佇列。編輯審核草稿並儲存，再執行 `review recalculate`。目前目標 READY 後可用 `review next`。
- Minecraft 使用 source adapter；標準化 JSON 使用 normalized adapter，共用文件與決策庫，但不把 Vanilla 的自動 Base 判定套用到 Slimefun。

## Slimefun 5 選方

- **直接選方**。在 [[BIO Recipe Review]] 上方選「本次來源審核配方」或「通用預設」，核對中文名稱與資料夾，儲存審核草稿。若選「保留既有預設」，仍須指定本次來源配方，原正式 Preferred 會保留。
- **下方「HH 候選選方」可略過**。想先記下備選路線時才用。它只保存本機候選。`BIO PRESENT` 表示已找到正式頁，`BIO MISSING` 表示未找到。`未保存` 指本機候選尚未儲存。
- 若要使用下方的「Preview · 讀取已存候選」，先儲存候選。要帶入上方表單時按「載入本頁已存候選」，核對後重新計算。只在上方選方時，下方仍可顯示「尚未保存候選」。

### 重新審核既有決策

1. [[BIO Review Decisions]] 僅供查詢、篩選、查閱來源與撤銷紀錄，以及逐階段核對相依影響。點「前往配方審核」只導覽，不改草稿或決策。遇 Minecraft 草稿時，確認視窗會在配方審核頁開啟。
2. [[BIO Recipe Review]] 顯示準備退回的目標與版本。核對後才按「確認退回此項重新審核」。取消不寫入。決策或草稿已變更時返回總覽重新核對。
3. 在 Slimefun 5 審核頁比較路線、保存或撤銷本機候選。無 BIO 也可選方。載入本頁已存候選後核對名稱、目錄、通用與前中後期預設、既有 Preferred 保留方式，再重新計算。
4. 在審核頁使用 BIO Preview 預演。改選後重新核對並計算。撤銷本機候選不會刪除歷史審核紀錄。V4 分析暫選與本流程隔離。
5. 相依狀態逐筆依記錄的來源路徑、提供者及指紋唯讀核對，不用目前草稿版本代替。來源欄分列記錄與實讀版本，未取得來源時顯示待確認，不代替正式 SCAN。確認後依原程序 Preview → SCAN → PUB → ARCHIVE。

# BIO Preview 產生

- 在 [[OB-CLI]] 選擇「Normalized JSON → BIO Preview」，先預演，再寫入 Preview。預設只產生當前來源中已完成 Review 的目標。
- Mini Parser：`@自動化BIO Preview/mini`；Normalized Generator：`@自動化BIO Preview/plugin`，共用根目錄。
- 既有 BIO 的原配方、Preferred、圖文保留，新來源路線附加供人工比較，不直接寫回正式檔。
- 新來源沒有的正式路線保留並列入 SCAN 審核，不自動視為退役。產生 Preview 後改變或撤銷該物品的決策時，須重新產生。
- Normalized Generator 的 `--from-formal`、Vanilla 的 `--update-existing` 與 `refresh-batch` 都採追加方式，保留舊路線與 Preferred。Vanilla 的兩個入口共用同一套比對。候選新增第二條有效路線時，若仍沒有 Preferred，由人工指定。
- **Review Queue READY → Preview Generator。Publication SCAN READY → PUBLISH。** 中間必須完成 Preview、Preferred Audit 與人工審核。
- 記錄本批 `BIO Publication.json`；後續 SCAN／PUBLISH／ARCHIVE 明確選擇同一 manifest。

# Preview 人工審核與集中掃描

- 在 [[OB-CLI]] 選擇集中 SCAN。它會寫審核表，也可能依勾選建立材料 Base Preview／補完獨立 Preview，不是純唯讀。
- 普通批次修正材料、產量、Machine、Preferred、外部取得說明與管理標籤後重掃，處理全部阻擋及待確認項目。隔離 MET 批次在完成核對後停於 MET_HOLD。
- 耗時 `tick`（MC tick）和能量 `energy`（J/s，負耗正產）放在對應配方內，與材料同層。儲能 `capacity`（J）放在設備頁 YAML 之後、合成標題之前的頂層。可新增、修改或刪除，已有欄位請直接改值，勿重複新增。
- 來源未取得的 MET 欄位省略，不補零。每批沿用一份材料審核檔，已採用的核准移到已確認紀錄。掃描上限 2,000 筆診斷，達上限仍 BLOCKED，先處理目前項目再重掃。未重驗的舊勾選留待同一識別碼重新比對。
- 設備與材料一起檢查；循環會列完整依賴路徑及相關 BIO，不能直接發布。

- 可以在審核一定量 BIO 之後使用模板 [[BIO-異常批次篩選]]，或是使用以下量表快速定位異常 BIO
- 外部 BIO 使用本地 AI 或是自行查詢取得方式

```dataviewjs
// ========================================
// OB-SF | Long Metadata Scanner V3
// 唯讀掃描｜實際檔案｜異常 Metadata
// ========================================

const CONFIG = {
    folder: "@自動化BIO Preview",
    maxLength: 20,
    onlyPreview: true
};

// 專門偵測 obsf:choices Metadata
const META_REGEX = /<!--\s*obsf:choices\b[\s\S]*?-->/gi;
let scanReadFailures = 0;


// ========================================
// 1. 從磁碟取得目前存在的 BIO
// ========================================

const files = [];
const folders = [CONFIG.folder];

while (folders.length) {

    const folder = folders.pop();

    let entries;

    try {
        entries = await app.vault.adapter.list(folder);
    } catch (error) {
        scanReadFailures++;
        console.warn("[BIO Scanner] 無法列出資料夾：", folder, error);
        continue;
    }

    folders.push(...entries.folders);

    for (const path of entries.files) {

        if (!path.toLowerCase().endsWith(".md")) {
            continue;
        }

        if (
            CONFIG.onlyPreview &&
            !/\.(?:update-)?preview\.md$/i.test(path)
        ) {
            continue;
        }

        const name = path.split("/").pop();

        files.push({
            path,
            name,
            basename: name.replace(/\.md$/i, "")
        });
    }
}


// ========================================
// 2. 掃描 Metadata
// ========================================

const results = [];
let scannedCount = 0;

for (const file of files) {

    let content;

    try {
        content = await app.vault.adapter.read(file.path);
    } catch (error) {
        scanReadFailures++;
        // 掃描期間檔案可能被外部程式移動
        // 不列入結果，也不影響其他檔案
        console.warn(
            "[BIO Scanner] 略過讀取失敗：",
            file.path,
            error
        );
        continue;
    }

    scannedCount++;

    const abnormal = [...content.matchAll(META_REGEX)]
        .filter(m => m[0].length > CONFIG.maxLength)
        .map(m => ({
            length: m[0].length,
            line: content.slice(0, m.index)
                .split(/\r?\n/).length
        }));

    if (!abnormal.length) {
        continue;
    }

    results.push({
        name: file.basename,
        path: file.path,
        count: abnormal.length,
        max: Math.max(...abnormal.map(x => x.length)),
        lines: abnormal.map(x => x.line)
    });
}


// ========================================
// 3. 按 Metadata 長度排序
// ========================================

results.sort((a, b) => b.max - a.max);


// ========================================
// 4. 建立複製清單
// ========================================

const nameList = results
    .map(x => x.name)
    .join("\n");

const pathList = results
    .map(x =>
        `${x.path} | META ${x.count} 筆` +
        ` | 最長 ${x.max} 字元` +
        ` | 行號 ${x.lines.join(", ")}`
    )
    .join("\n");


// ========================================
// 5. 剪貼簿功能
// ========================================

async function copyText(text, button) {

    try {

        await navigator.clipboard.writeText(text);

        const old = button.textContent;

        button.textContent = "✅ 已複製！";

        setTimeout(() => {
            button.textContent = old;
        }, 2000);

    } catch (error) {

        new Notice("複製失敗，請檢查剪貼簿權限");

        console.error(error);
    }
}


// ========================================
// 6. 顯示掃描結果
// ========================================

dv.header(2, "🔍 BIO 過長 Metadata 清單");

dv.paragraph(
    `掃描 ${scannedCount} 份 BIO ｜` +
    `異常 ${results.length} 份 ｜` +
    `門檻 > ${CONFIG.maxLength} 字元`
);


// ========================================
// 7. 顯示異常 BIO
// ========================================

if (!results.length) {

    dv.paragraph(scanReadFailures
        ? `⚠ 掃描不完整：${scanReadFailures} 次列舉／讀取失敗；目前已讀取的 BIO 沒有命中長 Metadata。`
        : "✅ 目前已讀取的 BIO 沒有命中長 Metadata；配方合法性仍以集中 SCAN 為準。");

} else {

    if (scanReadFailures) dv.paragraph(`⚠ 掃描不完整：${scanReadFailures} 次列舉／讀取失敗。`);

    // 複製 BIO 名稱
    const btn1 = dv.el(
        "button",
        "📋 複製 BIO 名稱"
    );

    btn1.onclick = () => copyText(nameList, btn1);


    // 複製完整路徑
    const btn2 = dv.el(
        "button",
        "📂 複製完整路徑"
    );

    btn2.style.marginLeft = "10px";

    btn2.onclick = () => copyText(pathList, btn2);


    // 異常清單
    dv.table(
        [
            "BIO",
            "META 筆數",
            "最長字元",
            "行號"
        ],
        results.map(x => [
            dv.fileLink(x.path, false, x.name),
            x.count,
            x.max,
            x.lines.join(", ")
        ])
    );
}
```

# 發布與封存

以下僅供已授權的普通批次使用。BIO-UAT1 到 SCAN 為止，不執行發布或封存。

- [[OB-CLI]]：SCAN → PUBLISH 預演 → PUBLISH 正式寫入 → 驗收收據與 V4 → ARCHIVE 預演 → 正式封存。
- `--write` 才會正式寫入／封存；Parser 與 Generator 不寫正式 BIO。來源、Preview 或正式依賴變更後須重掃。
- [[BIO盤點]] 同時輸出正式身分盤點與 Preferred 稽核。OB-CLI 的 `audit-preferred` 可額外掃描 Preview，僅產出報告。[[BIO套用更新]] 從既有候選批次複製 SCAN／發布指令，舊版單筆候選僅可檢視。缺少配方鎖的批次須重新產生。
- RELOAD 與完整循環路徑診斷已由使用者回報驗收。

- Preferred 稽核指令，或是執行模板 BIO盤點
	node 'BIO engine/scripts/ob-cli.cjs' audit-preferred --scope=all

封存依 COMPLETE 收據與 SHA256 校驗。復原入口為 [[一鍵復原 git 歷史紀錄]]，按鈕只複製使用者前景執行的指令。

# 相關指令

全量測試
node 'BIO engine/scripts/ob-cli.cjs' test
