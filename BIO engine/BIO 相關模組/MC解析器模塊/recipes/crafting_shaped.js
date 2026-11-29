



module.exports = {

    type:
        "minecraft:crafting_shaped",


    parse(json, context) {

        const {
            sourceFile,
            shared
        } = context;


        const {
            normalizeResult,
            normalizeSingleIngredient,
            collectIngredientWarnings,
            getNormalizedStatus,
            getRecipeTypeInfo
        } = shared;


        const warnings = [];


        
        
        

        const result =
            normalizeResult(
                json.result
            );


        if (!result.id) {

            return {
                success: false,
                status: "ERROR",

                warnings: [
                    "找不到 result.id"
                ]
            };
        }


        
        
        

        if (
            !Array.isArray(
                json.pattern
            )
        ) {

            return {
                success: false,
                status: "ERROR",

                warnings: [
                    "pattern 不是陣列"
                ]
            };
        }


        
        
        

        if (
            !json.key ||
            typeof json.key !== "object"
        ) {

            return {
                success: false,
                status: "ERROR",

                warnings: [
                    "找不到 key"
                ]
            };
        }


        
        
        
        
        
        
        
        
        
        

        const symbolCount = {};


        for (const row of json.pattern) {

            if (typeof row !== "string") {

                warnings.push(
                    "pattern 中存在非字串資料"
                );

                continue;
            }


            for (const symbol of row) {

                
                if (symbol === " ") {
                    continue;
                }


                symbolCount[symbol] =
                    (
                        symbolCount[symbol] ??
                        0
                    ) + 1;
            }
        }


        
        
        

        const ingredients = [];


        for (
            const [symbol, qty]
            of Object.entries(symbolCount)
        ) {

            const rawIngredient =
                json.key[symbol];


            
            
            

            if (rawIngredient == null) {

                warnings.push(
                    `pattern 使用符號 "${symbol}"，但 key 中不存在`
                );


                ingredients.push({
                    kind: "unknown",
                    id: null,
                    qty,
                    symbol
                });


                continue;
            }


            
            
            

            const ingredient =
                normalizeSingleIngredient(
                    rawIngredient
                );


            ingredient.qty = qty;

            
            ingredient.symbol = symbol;


            
            
            

            warnings.push(
                ...collectIngredientWarnings(
                    ingredient,
                    `符號 "${symbol}"`
                )
            );


            ingredients.push(
                ingredient
            );
        }


        
        
        

        for (
            const symbol
            of Object.keys(json.key)
        ) {

            if (
                symbolCount[symbol] == null
            ) {

                warnings.push(
                    `key 定義符號 "${symbol}"，但 pattern 未使用`
                );
            }
        }


        
        
        

        const info =
            getRecipeTypeInfo(
                module.exports.type
            );


        if (!info) {

            return {
                success: false,
                status: "ERROR",

                warnings: [
                    `shared.js 找不到 Recipe Type 設定：${module.exports.type}`
                ]
            };
        }


        
        
        

        return {

            success: true,

            status:
                getNormalizedStatus(
                    ingredients,
                    warnings
                ),

            resultId:
                result.id,


            recipe: {

                sourceType:
                    module.exports.type,

                section:
                    info.section,

                machine:
                    info.machine,

                output:
                    result.count,

                ingredients,


                meta: {

                    category:
                        json.category ??
                        null,

                    group:
                        json.group ??
                        null,

                    ...(result.components == null ? {} : {
                        resultComponents: result.components
                    }),

                    sourceFile
                }
            },

            warnings
        };
    }
};
