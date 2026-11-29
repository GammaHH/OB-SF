









const RECIPE_TYPE_INFO = {
    "minecraft:crafting_shaped": {
        section: "常規",
        machine: "工作台"
    },

    "minecraft:crafting_shapeless": {
        section: "常規",
        machine: "工作台"
    },

    "minecraft:smelting": {
        section: "熔煉",
        machine: "熔爐"
    },

    "minecraft:blasting": {
        section: "高爐",
        machine: "高爐"
    },

    "minecraft:smoking": {
        section: "煙燻",
        machine: "煙燻爐"
    },

    "minecraft:campfire_cooking": {
        section: "營火",
        machine: "營火"
    },

    "minecraft:stonecutting": {
        section: "切石",
        machine: "切石機"
    },

    "minecraft:smithing_transform": {
        section: "鍛造",
        machine: "鍛造台"
    },

    "minecraft:crafting_transmute": {
        section: "常規",
        machine: "工作台"
    }
};






function normalizeSingleIngredient(raw) {

    if (raw == null) {
        return {
            kind: "unknown",
            id: null
        };
    }


    
    
    
    
    
    

    if (typeof raw === "string") {

        if (raw.startsWith("#")) {
            return {
                kind: "tag",
                id: raw.slice(1)
            };
        }

        return {
            kind: "item",
            id: raw
        };
    }


    
    
    

    if (Array.isArray(raw)) {

        return {
            kind: "alternatives",

            alternatives:
                raw.map(
                    normalizeSingleIngredient
                )
        };
    }


    
    
    

    if (typeof raw === "object") {

        if (raw.item) {
            return {
                kind: "item",
                id: raw.item
            };
        }


        if (raw.tag) {
            return {
                kind: "tag",
                id: raw.tag
            };
        }


        
        if (raw.id) {
            return normalizeSingleIngredient(
                raw.id
            );
        }
    }


    return {
        kind: "unknown",
        id: null,
        raw
    };
}






function normalizeResult(rawResult) {

    if (!rawResult) {
        return {
            id: null,
            count: 1
        };
    }


    
    
    
    
    

    if (typeof rawResult === "string") {
        return {
            id: rawResult,
            count: 1
        };
    }


    
    
    
    
    
    
    
    

    if (typeof rawResult === "object") {

        return {
            id:
                rawResult.id ??
                rawResult.item ??
                null,

            count:
                Number(
                    rawResult.count ?? 1
                ),

            components:
                rawResult.components == null
                    ? null
                    : JSON.parse(JSON.stringify(rawResult.components))
        };
    }


    return {
        id: null,
        count: 1
    };
}






function ingredientToText(ingredient) {

    if (!ingredient) {
        return "?";
    }


    if (ingredient.kind === "item") {

        return (
            `${ingredient.id}` +
            ` ×${ingredient.qty ?? 1}`
        );
    }


    if (ingredient.kind === "tag") {

        return (
            `#${ingredient.id}` +
            ` ×${ingredient.qty ?? 1}`
        );
    }


    if (
        ingredient.kind ===
        "alternatives"
    ) {

        const names =
            ingredient.alternatives
                .map(item => {

                    if (item.kind === "tag") {
                        return `#${item.id}`;
                    }

                    if (item.kind === "item") {
                        return item.id;
                    }

                    return "?";
                })
                .join(" / ");


        return (
            `[${names}]` +
            ` ×${ingredient.qty ?? 1}`
        );
    }


    return (
        `? ×${ingredient.qty ?? 1}`
    );
}






function collectIngredientWarnings(
    ingredient,
    label = "ingredient"
) {

    const warnings = [];


    if (
        ingredient.kind ===
        "unknown"
    ) {

        warnings.push(
            `${label} 無法解析`
        );
    }


    return warnings;
}






function ingredientHasChoices(ingredient) {

    if (!ingredient) {
        return false;
    }

    if (
        ingredient.kind === "tag" ||
        ingredient.kind === "alternatives"
    ) {
        return true;
    }


    return false;
}


function getNormalizedStatus(
    ingredients,
    warnings = []
) {

    if (warnings.length > 0) {
        return "REVIEW";
    }


    return (ingredients ?? []).some(
        ingredientHasChoices
    )
        ? "OK_BRANCH"
        : "OK";
}






function getRecipeTypeInfo(type) {

    return (
        RECIPE_TYPE_INFO[type] ??
        null
    );
}






module.exports = {
    RECIPE_TYPE_INFO,

    normalizeSingleIngredient,
    normalizeResult,

    ingredientToText,
    collectIngredientWarnings,
    ingredientHasChoices,
    getNormalizedStatus,

    getRecipeTypeInfo
};
