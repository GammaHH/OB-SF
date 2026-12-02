package io.github.thebusybiscuit.slimefun5.implementation.setup;

public final class SubclassFixtureSetup {
    public static void setup(SlimefunAddon plugin) {
        new VanillaItem(itemGroups.tools, new ItemStack(Material.ELYTRA), "ELYTRA", RecipeType.ENHANCED_CRAFTING_TABLE,
                new ItemStack[] {new ItemStack(Material.DIAMOND)}).register(plugin);
        new VanillaItem(itemGroups.tools, new ItemStack(Material.TRIDENT), "TRIDENT", RecipeType.ENHANCED_CRAFTING_TABLE,
                new ItemStack[] {new ItemStack(Material.ELYTRA)}).register(plugin);

        new NeutralFixtureItem(itemGroups.tools, SlimefunItems.NEUTRAL_FIXTURE, RecipeType.ENHANCED_CRAFTING_TABLE,
                new ItemStack[] {null, new ItemStack(Material.DIAMOND), null, new ItemStack(Material.STICK), new ItemStack(Material.DIAMOND), new ItemStack(Material.STICK), null, new ItemStack(Material.STICK), null})
                .register(plugin);

        new ValueOverrideFixtureItem(itemGroups.tools, SlimefunItems.VALUE_OVERRIDE_FIXTURE, RecipeType.ENHANCED_CRAFTING_TABLE,
                new ItemStack[] {new ItemStack(Material.DIRT)})
                .register(plugin);

        new SurfaceWriteFixtureItem(itemGroups.tools, SlimefunItems.SURFACE_WRITE_FIXTURE, RecipeType.ENHANCED_CRAFTING_TABLE,
                new ItemStack[] {new ItemStack(Material.DIRT)})
                .register(plugin);

        new MutatorCallFixtureItem(itemGroups.tools, SlimefunItems.MUTATOR_CALL_FIXTURE, RecipeType.ENHANCED_CRAFTING_TABLE,
                new ItemStack[] {new ItemStack(Material.DIRT)})
                .register(plugin);

        new ConditionalRegisterFixtureItem(itemGroups.tools, SlimefunItems.CONDITIONAL_REGISTER_FIXTURE, RecipeType.ENHANCED_CRAFTING_TABLE,
                new ItemStack[] {new ItemStack(Material.DIRT)})
                .register(plugin);

        new SkippedLoadFixtureItem(itemGroups.tools, SlimefunItems.SKIPPED_LOAD_FIXTURE, RecipeType.ENHANCED_CRAFTING_TABLE,
                new ItemStack[] {new ItemStack(Material.DIRT)})
                .register(plugin);

        new RewrittenRecipeFixtureItem(itemGroups.tools, SlimefunItems.REWRITTEN_RECIPE_FIXTURE, RecipeType.ENHANCED_CRAFTING_TABLE,
                new ItemStack[] {new ItemStack(Material.DIRT)})
                .register(plugin);

        new UnknownTypeFixtureItem(itemGroups.tools, SlimefunItems.UNKNOWN_TYPE_FIXTURE, RecipeType.MISSING_FIXTURE,
                new ItemStack[] {new ItemStack(Material.DIRT)})
                .register(plugin);

        new MutatedOutputFixtureItem(itemGroups.tools, SlimefunItems.FIXTURE_DUST, RecipeType.ENHANCED_CRAFTING_TABLE,
                new ItemStack[] {new ItemStack(Material.DIRT)})
                .register(plugin);
    }
}
