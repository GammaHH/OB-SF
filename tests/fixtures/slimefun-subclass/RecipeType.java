package io.github.thebusybiscuit.slimefun5.api.recipes;

public class RecipeType {
    public static final RecipeType ENHANCED_CRAFTING_TABLE = new RecipeType(key("enhanced_crafting_table"), SlimefunItems.ENHANCED_CRAFTING_TABLE.item());
    public static final RecipeType NULL = new RecipeType(key("null"), null);

    private final ItemStack machine;

    public RecipeType(NamespacedKey key, ItemStack machine) {
        this.machine = machine;
    }

    public void register(ItemStack[] recipe, ItemStack output) {
        Registry.recipes().add(recipe, output);
    }
}
