<%*
// ====================================
// 1. 基本資料輸入
// ====================================
let rawInput = await tp.system.prompt(
    "請輸入新物品名稱 (若有別名請用空格隔開)："
);

let itemId = await tp.system.prompt(
    "請輸入物品 ID (例如: HAIMAN_STAR_DUST / NETHER_ICE)："
);

// 防呆
if (!rawInput || !itemId) return;

itemId = itemId.trim();

let nameParts = rawInput.trim().split(/\s+/);
let itemName = nameParts[0];
let itemAliases = nameParts.slice(1);


// ====================================
// 2. 基本變數
// ====================================
let itemSource = "";
let sourceType = "";
let levelCost = "";

let machine = "";
let maxDeviation = "";

// YAML GEO
let supplies = {};

// Java + JSON GEO
let biomeSupplies = [];
let javaEnvironment = "";
let geoJsonFile = "";

const referenceFolder = "參考資料";
const dv = "::";


// ====================================
// 3. 搜尋原始資料 + 解鎖等級
//    支援 YAML 與 Java GEO
// ====================================
try {

    const list = await app.vault.adapter.list(referenceFolder);


    // ------------------------------------
    // A. 找解鎖等級
    // ------------------------------------
    for (let filePath of list.files) {

        if (
            filePath.endsWith(".yml") ||
            filePath.endsWith(".yaml") ||
            filePath.endsWith(".java") ||
            filePath.endsWith(".txt") ||
            filePath.endsWith(".md")
        ) {

            let sourceContent =
                await app.vault.adapter.read(filePath);


            // ------------------------------
            // A-1. 舊 YAML levelCost
            // ------------------------------
            if (!levelCost) {

                let blocks =
                    sourceContent.split(/\n(?=[a-zA-Z0-9_]+:)/);

                for (let block of blocks) {

                    let idRegex =
                        new RegExp(
                            "-\\s*" + itemId + "\\b"
                        );

                    if (idRegex.test(block)) {

                        let levelMatch =
                            block.match(
                                /levelCost:\s*(\d+)/
                            );

                        if (levelMatch) {
                            levelCost =
                                levelMatch[1];
                            break;
                        }
                    }
                }
            }


            // ------------------------------
            // A-2. Slimefun Java research
            //
            // register(
            //   "...", 13, "...", 5,
            //   SlimefunItems.ITEM_ID
            // );
            //
            // 第四個參數 = levelCost
            // ------------------------------
            if (!levelCost) {

                let researchBlocks =
                    sourceContent.match(
                        /register\([\s\S]*?\);/g
                    ) || [];

                let targetResearchRegex =
                    new RegExp(
                        "SlimefunItems\\." +
                        itemId +
                        "\\b"
                    );

                for (let block of researchBlocks) {

                    if (
                        !targetResearchRegex.test(block)
                    ) {
                        continue;
                    }

                    let levelMatch =
                        block.match(
                            /register\(\s*"[^"]*"\s*,\s*\d+\s*,\s*"[^"]*"\s*,\s*(\d+)/
                        );

                    if (levelMatch) {
                        levelCost =
                            levelMatch[1];
                        break;
                    }
                }
            }
        }
    }


    // ------------------------------------
    // B. 先找 YAML GEO 區塊
    // ------------------------------------
    for (let filePath of list.files) {

        if (itemSource) break;

        if (
            filePath.endsWith(".yml") ||
            filePath.endsWith(".yaml") ||
            filePath.endsWith(".txt") ||
            filePath.endsWith(".md")
        ) {

            let sourceContent =
                await app.vault.adapter.read(filePath);

            let blockRegex =
                new RegExp(
                    "^" +
                    itemId +
                    ":[\\s\\S]*?(?=^\\S[^:\\r\\n]|$(?![\\s\\S]))",
                    "gm"
                );

            let blockMatch =
                sourceContent.match(blockRegex);

            if (blockMatch) {

                let block =
                    blockMatch[0];

                // 確認是 GEO 類型資料
                if (
                    /recipe_type:\s*GEO_MINER/.test(block) ||
                    /obtain_from_geo_miner:\s*true/.test(block) ||
                    /^[ \t]*supply:\s*$/m.test(block)
                ) {
                    itemSource = block;
                    sourceType = "yml";
                    break;
                }
            }
        }
    }


    // ------------------------------------
    // C. YAML 沒找到才找 Java GEO Resource
    // ------------------------------------
    if (!itemSource) {

        for (let filePath of list.files) {

            if (
                filePath.endsWith(".java") ||
                filePath.endsWith(".txt") ||
                filePath.endsWith(".md")
            ) {

                let sourceContent =
                    await app.vault.adapter.read(filePath);

                let idRegex =
                    new RegExp(
                        "SlimefunItems\\." +
                        itemId +
                        "\\.item\\(\\)"
                    );

                if (
                    idRegex.test(sourceContent) &&
                    (
                        /getBiomeMap\s*\(/.test(sourceContent) ||
                        /extends\s+AbstractResource/.test(sourceContent)
                    )
                ) {
                    itemSource =
                        sourceContent;

                    sourceType =
                        "java";

                    break;
                }
            }
        }
    }

} catch (error) {

    new Notice(
        `⚠️ 搜尋參考資料時發生錯誤：${error.message}`
    );

    return;
}


// 完全找不到原始碼
if (!itemSource) {

    new Notice(
        `❌ 找不到 ${itemId} 的 GEO 原始資料`
    );

    return;
}


// ====================================
// 4. YAML GEO 解析
// ====================================
if (
    itemSource &&
    sourceType === "yml"
) {

    // ------------------------------------
    // A. YAML 名稱 → aliases
    // ------------------------------------
    let nameMatch =
        itemSource.match(
            /name:\s*['"]?([^'"\n]+)['"]?/
        );

    if (nameMatch) {

        let yamlName =
            nameMatch[1]
                .replace(
                    /&[0-9a-fk-orlmn]/ig,
                    ""
                )
                .trim();

        if (
            yamlName !== itemName &&
            !itemAliases.includes(yamlName)
        ) {
            itemAliases.push(yamlName);
        }
    }


    // ------------------------------------
    // B. 生產設備
    // ------------------------------------
    const machineDict = {
        "ENHANCED_CRAFTING_TABLE": "強化工作台",
        "MAGIC_WORKBENCH": "魔法工作台",
        "ARMOR_FORGE": "護甲鍛造台",
        "SMELTERY": "冶煉爐",
        "ORE_CRUSHER": "碎礦機",
        "COMPRESSOR": "壓縮機",
        "JUICER": "榨汁機",
        "ANCIENT_ALTAR": "遠古祭壇",
        "HEATED_PRESSURE_CHAMBER": "加熱壓力艙",

        // GEO
        "GEO_MINER": "地理資源礦機"
    };

    let machineMatch =
        itemSource.match(
            /recipe_type:\s*([A-Za-z0-9_]+)/
        );

    let machineRaw =
        machineMatch
            ? machineMatch[1]
            : "";

    machine =
        machineDict[machineRaw] ||
        machineRaw;


    // ------------------------------------
    // C. 最大偏差 max_deviation
    // ------------------------------------
    let deviationMatch =
        itemSource.match(
            /^[ \t]*max_deviation:\s*([\d.]+)/m
        );

    if (deviationMatch) {
        maxDeviation =
            deviationMatch[1];
    }


    // ------------------------------------
    // D. supply 各世界供應量
    // ------------------------------------
    let supplyBlockMatch =
        itemSource.match(
            /^[ \t]*supply:\s*\r?\n((?:^[ \t]+[A-Za-z0-9_-]+:\s*[\d.]+\s*(?:\r?\n|$))+)/m
        );

    if (supplyBlockMatch) {

        let supplyBlock =
            supplyBlockMatch[1];

        const supplyRegex =
            /^[ \t]+([A-Za-z0-9_-]+):\s*([\d.]+)/gm;

        let match;

        while (
            (match = supplyRegex.exec(supplyBlock)) !== null
        ) {

            let environment =
                match[1];

            let amount =
                Number(match[2]);

            supplies[environment] =
                amount;
        }
    }
}


// ====================================
// 5. Java GEO + biome JSON 解析
// ====================================
if (
    itemSource &&
    sourceType === "java"
) {

    // Java 原版 GEO Resource
    machine =
        "地理資源礦機";


    // ------------------------------------
    // A. Java 顯示名稱 → aliases
    //
    // super(
    //   "nether_ice",
    //   "Nether Ice",
    //   SlimefunItems.NETHER_ICE.item(),
    //   ...
    // );
    // ------------------------------------
    let javaNameRegex =
        new RegExp(
            'super\\(\\s*"[^"]*"\\s*,\\s*"([^"]+)"\\s*,\\s*SlimefunItems\\.' +
            itemId +
            '\\.item\\(\\)'
        );

    let javaNameMatch =
        itemSource.match(javaNameRegex);

    if (javaNameMatch) {

        let javaName =
            javaNameMatch[1].trim();

        if (
            javaName !== itemName &&
            !itemAliases.includes(javaName)
        ) {
            itemAliases.push(javaName);
        }
    }


    // ------------------------------------
    // B. 嘗試抓 Java 世界限制
    //
    // environment != Environment.NETHER
    // ------------------------------------
    let environmentMatch =
        itemSource.match(
            /environment\s*!=\s*Environment\.([A-Z_]+)/
        );

    if (environmentMatch) {

        javaEnvironment =
            environmentMatch[1]
                .toLowerCase();
    }


    // ------------------------------------
    // C. 找 biome JSON 檔名
    //
    // getBiomeMap(
    //     this,
    //     "/biome-maps/nether_ice_v1.16.json"
    // )
    // ------------------------------------
    let jsonMatch =
        itemSource.match(
            /getBiomeMap\(\s*this\s*,\s*"\/biome-maps\/([^"]+\.json)"\s*\)/
        );

    if (jsonMatch) {

        geoJsonFile =
            jsonMatch[1];


        // 支援：
        // 參考資料/nether_ice_v1.16.json
        // 參考資料/biome-maps/nether_ice_v1.16.json
        let jsonPath1 =
            referenceFolder +
            "/" +
            geoJsonFile;

        let jsonPath2 =
            referenceFolder +
            "/biome-maps/" +
            geoJsonFile;

        let jsonPath = "";


        if (
            await app.vault.adapter.exists(
                jsonPath1
            )
        ) {
            jsonPath =
                jsonPath1;
        }

        else if (
            await app.vault.adapter.exists(
                jsonPath2
            )
        ) {
            jsonPath =
                jsonPath2;
        }


        if (jsonPath) {

            try {

                let jsonText =
                    await app.vault.adapter.read(
                        jsonPath
                    );

                let jsonData =
                    JSON.parse(jsonText);


                for (let group of jsonData) {

                    let amount =
                        Number(group.value);

                    if (
                        !Array.isArray(group.biomes)
                    ) {
                        continue;
                    }

                    for (
                        let biome of group.biomes
                    ) {

                        biomeSupplies.push({
                            biome: biome,
                            amount: amount
                        });
                    }
                }

            } catch (error) {

                new Notice(
                    `⚠️ JSON 解析失敗：${geoJsonFile}`
                );
            }

        } else {

            new Notice(
                `⚠️ 找到 Java GEO，但找不到 ${geoJsonFile}`
            );
        }

    } else {

        new Notice(
            `⚠️ ${itemId} 沒有找到 getBiomeMap JSON`
        );
    }
}


// ====================================
// 6. 世界翻譯
// ====================================
const environmentDict = {
    "normal": "主世界",
    "nether": "地獄",
    "the_end": "終界",
    "end": "終界"
};


// ====================================
// 7. 從 Obsidian MD 載入 Biome Dictionary
// ====================================

async function loadBiomeDict() {

    const dictPath =
        "列表整理/biome ID-中文.md";

    const file =
        app.vault.getAbstractFileByPath(
            dictPath
        );

    if (!file) {

        new Notice(
            `⚠️ 找不到 Biome Dictionary：${dictPath}`
        );

        return {};
    }


    const text =
        await app.vault.read(file);


    // Markdown 標題 → Minecraft Environment
    const sectionEnvironmentDict = {
        "主世界": "normal",
        "地獄": "nether",
        "終界": "the_end"
    };


    const biomeDict = {};

    let currentEnvironment =
        "";

    const lines =
        text.split(/\r?\n/);


    for (let line of lines) {

        // --------------------------------
        // 讀取 ### 主世界 / 地獄 / 終界
        // --------------------------------
        const headingMatch =
            line.match(
                /^###\s+(.+?)\s*$/
            );

        if (headingMatch) {

            const sectionName =
                headingMatch[1].trim();

            currentEnvironment =
                sectionEnvironmentDict[
                    sectionName
                ] || "";

            continue;
        }


        // --------------------------------
        // 只解析 Markdown Table
        //
        // | `minecraft:plains` | 平原 |
        // --------------------------------
        const rowMatch =
            line.match(
                /^\|\s*`?(minecraft:[^|`\s]+)`?\s*\|\s*([^|]+?)\s*\|/
            );

        if (!rowMatch) {
            continue;
        }


        const biomeId =
            rowMatch[1].trim();

        let biomeName =
            rowMatch[2]
                .replace(
                    /<br\s*\/?>/gi,
                    ""
                )
                .trim();


        if (
            !biomeId ||
            !biomeName
        ) {
            continue;
        }


        biomeDict[biomeId] = {

            name:
                biomeName,

            environment:
                currentEnvironment
        };
    }


    return biomeDict;
}


// 真正載入 Dictionary
const biomeDict =
    await loadBiomeDict();


// ====================================
// 8. 建立取得方式輸出
// ====================================
let recipeOutput = "";

if (machine) {

    recipeOutput +=
        `- **生產設備**：(Machine${dv} [[${machine}]])\n`;
}


// ------------------------------------
// A. Java + JSON GEO
// biome > supply > deviation
// ------------------------------------
if (
    sourceType === "java" &&
    biomeSupplies.length > 0
) {

    recipeOutput +=
        `\t**每區塊產出**：\n`;

    for (let data of biomeSupplies) {

        let biomeInfo =
            biomeDict[data.biome];

        let biomeName =
            biomeInfo
                ? biomeInfo.name
                : data.biome.replace(
                    "minecraft:",
                    ""
                );

        let environment =
            biomeInfo
                ? biomeInfo.environment
                : javaEnvironment;

        let environmentName =
            environmentDict[environment] ||
            environment ||
            "未知世界";


        recipeOutput +=
            `\t- **${environmentName}**：` +
            `[biome${dv} ${biomeName}] ` +
            `[supply${dv} ${data.amount}]`;


        // 沒有 deviation 就完全不輸出
        if (maxDeviation !== "") {

            recipeOutput +=
                ` ± [deviation${dv} ${maxDeviation}]`;
        }


        recipeOutput += "\n";
    }
}


// ------------------------------------
// B. 舊 YAML GEO
//
// 沒有 biome 資料，所以不輸出 biome。
// supply > deviation
// ------------------------------------
else if (
    sourceType === "yml" &&
    Object.keys(supplies).length > 0
) {

    recipeOutput +=
        `\t**每區塊基礎儲量**：\n`;

    for (let environment in supplies) {

        let amount =
            supplies[environment];

        let environmentName =
            environmentDict[
                environment.toLowerCase()
            ] ||
            environment;


        recipeOutput +=
            `\t- **${environmentName}**：` +
            `[supply${dv} ${amount}]`;


        // 沒有 deviation 就完全不輸出
        if (maxDeviation !== "") {

            recipeOutput +=
                ` ± [deviation${dv} ${maxDeviation}]`;
        }


        recipeOutput += "\n";
    }
}


// ------------------------------------
// C. 都沒解析到
// ------------------------------------
else {

    recipeOutput +=
        `\t- **每區塊基礎儲量**：擷取失敗\n`;
}


// ====================================
// 9. ID / 來源 → 預設資料夾
// ====================================
const folderDict = {
    "HM": "SF-海曼科技院",
    "SF": "SF5-原版/SF-資源",
    "SC": "SF-科技院",
    "GN": "SF-基因科技"
};


// ====================================
// 10. 決定建立資料夾
// ====================================
let folders =
    app.vault
        .getAllLoadedFiles()
        .filter(
            f =>
                f instanceof tp.obsidian.TFolder &&
                f.path !== "/"
        );

let folderPaths =
    folders.map(
        f => f.path
    );

let selectedPath = "";


// Slimefun 原版 Java GEO 預設放在原版資源資料夾。
if (sourceType === "java") {

    selectedPath =
        folderDict.SF;
}


// Addon YAML
// → 依 ID 前綴判定
else {

    let idPrefix =
        itemId.split("_")[0];

    selectedPath =
        folderDict[idPrefix];
}


// 沒命中，或目標資料夾不存在
// → 手動選
let targetFolder =
    selectedPath
        ? folders.find(
            f => f.path === selectedPath
        )
        : null;


if (!targetFolder) {

    selectedPath =
        await tp.system.suggester(
            folderPaths,
            folderPaths,
            false,
            "請選擇要將此物品創建在哪個資料夾..."
        );

    if (!selectedPath) return;

    targetFolder =
        folders.find(
            f => f.path === selectedPath
        );
}


if (!targetFolder) {

    new Notice(
        `❌ 找不到資料夾：${selectedPath}`
    );

    return;
}


// ====================================
// 11. 建立 GEO BIO
// ====================================
let content = `---
type: sf-GEO
id: ${itemId}
level: ${levelCost}
aliases: ${JSON.stringify([...itemAliases, itemId])}
---

#待補充

# 合成/取得

### 常規
- [[列表整理/biome ID-中文|生態域對應表]]
${recipeOutput}

> [!note] GEO 供應量
> supply 為每個區塊的基礎供應值；deviation 為相對該值的最大偏差。最大偏差僅供參考

# 用途

- \u200B

# 評價

> [!tip] 使用心得
> **重要度**：
> **是否值得大量開採**：
>
> **簡評**：

# 備註

- \u200B
`;


// ====================================
// 12. 建立檔案
// ====================================
await tp.file.create_new(
    content,
    itemName,
    true,
    targetFolder
);

_%>
