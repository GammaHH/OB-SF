// Subclass constructors that forward to SlimefunItem: one provable chain plus the
// counter-examples the proof has to refuse.
package io.github.thebusybiscuit.slimefun5.implementation.items;

public abstract class SimpleFixtureItem extends SlimefunItem {
    protected SimpleFixtureItem(ItemGroup group, SlimefunItemStack item, RecipeType type, ItemStack[] recipe) {
        super(group, item, type, recipe);
    }

    protected SimpleFixtureItem(ItemGroup group, SlimefunItemStack item, RecipeType type, ItemStack[] recipe, ItemStack output) {
        super(group, item, type, recipe, output);
    }

    @Override
    public void preRegister() {
        addItemHandler(getItemHandler());
    }

    public abstract ItemHandler getItemHandler();
}

// Provable: item settings, own fields, an escaping `this`, a deferred handler and
// a postRegister override that delegates and only touches its own state.
class NeutralFixtureItem extends SimpleFixtureItem {
    private final ItemSetting<Integer> chance = new IntRangeSetting(this, "chance", 0, 40, 100);
    private final List<ItemStack> display;
    private int uses;

    NeutralFixtureItem(ItemGroup group, SlimefunItemStack item, RecipeType type, ItemStack[] recipe) {
        super(group, item, type, recipe);
        addItemSetting(chance);
        this.uses = 8;
        display = buildDisplay();
        display.addAll(buildDisplay());
        createPreset(this, "Fixture", 4, this::constructMenu);
        new DisplayPreset(getId(), this) {
            @Override
            public void init() {
                decorate(this);
            }
        };
    }

    private List<ItemStack> buildDisplay() {
        List<ItemStack> items = new LinkedList<>();
        items.add(new ItemStack(Material.DIRT));
        return items;
    }

    private void constructMenu(BlockMenuPreset preset) {
        preset.addItem(4, new ItemStack(Material.STONE));
    }

    @Override
    public void postRegister() {
        super.postRegister();
        display.clear();
    }

    @Override
    public ItemHandler getItemHandler() {
        return event -> event.cancel();
    }
}

// Refused: overrides a member that publishes a recipe fact.
class ValueOverrideFixtureItem extends SimpleFixtureItem {
    ValueOverrideFixtureItem(ItemGroup group, SlimefunItemStack item, RecipeType type, ItemStack[] recipe) {
        super(group, item, type, recipe);
        addItemSetting(new ItemSetting<>(this, "enabled", true));
    }

    @Override
    public ItemStack[] getRecipe() {
        return new ItemStack[9];
    }

    @Override
    public ItemHandler getItemHandler() {
        return event -> event.cancel();
    }
}

// Refused: writes the inherited recipe surface directly.
class SurfaceWriteFixtureItem extends SimpleFixtureItem {
    SurfaceWriteFixtureItem(ItemGroup group, SlimefunItemStack item, RecipeType type, ItemStack[] recipe) {
        super(group, item, type, recipe);
        this.recipeOutput = new ItemStack(Material.STONE);
    }

    @Override
    public ItemHandler getItemHandler() {
        return event -> event.cancel();
    }
}

// Refused: calls a recipe setter on itself.
class MutatorCallFixtureItem extends SimpleFixtureItem {
    MutatorCallFixtureItem(ItemGroup group, SlimefunItemStack item, RecipeType type, ItemStack[] recipe) {
        super(group, item, type, recipe);
        setRecipeType(RecipeType.NULL);
    }

    @Override
    public ItemHandler getItemHandler() {
        return event -> event.cancel();
    }
}

// Refused: registration only happens on one branch, so the recipe may never reach
// the registry at all.
class ConditionalRegisterFixtureItem extends SimpleFixtureItem {
    private int maxUseCount = -1;

    ConditionalRegisterFixtureItem(ItemGroup group, SlimefunItemStack item, RecipeType type, ItemStack[] recipe) {
        super(group, item, type, recipe);
        addItemSetting(new ItemSetting<>(this, "enabled", true));
    }

    @Override
    public void register(SlimefunAddon addon) {
        if (maxUseCount < 1) {
            warn("The use count has not been configured correctly.");
        } else {
            super.register(addon);
        }
    }

    @Override
    public ItemHandler getItemHandler() {
        return event -> event.cancel();
    }
}

// Refused: replaces the pipeline step that publishes the recipe.
class SkippedLoadFixtureItem extends SimpleFixtureItem {
    SkippedLoadFixtureItem(ItemGroup group, SlimefunItemStack item, RecipeType type, ItemStack[] recipe) {
        super(group, item, type, recipe);
        addItemSetting(new ItemSetting<>(this, "enabled", true));
    }

    @Override
    public void load() {
    }

    @Override
    public ItemHandler getItemHandler() {
        return event -> event.cancel();
    }
}

// A recipe output that an item setting rewrites after registration, with the
// target resolved from the lookup the source itself performs.
class DoubleOutputFixtureSetting {
    void apply(boolean value) {
        SlimefunItem dust = SlimefunItem.getById("FIXTURE_DUST");
        if (dust != null) {
            dust.setRecipeOutput(new ItemStack(Material.IRON_INGOT, value ? 2 : 1));
        }
    }
}

class GuardedForwardingFixtureItem extends NeutralFixtureItem {
    GuardedForwardingFixtureItem(ItemGroup group, SlimefunItemStack item, RecipeType type, ItemStack[] recipe) {
        super(group, item, type, recipe);
    }

    @Override
    public void register(SlimefunAddon addon) {
        if (true) super.register(addon);
        else super.register(addon);
    }
}

class EarlyReturnFixtureItem extends NeutralFixtureItem {
    EarlyReturnFixtureItem(ItemGroup group, SlimefunItemStack item, RecipeType type, ItemStack[] recipe) {
        super(group, item, type, recipe);
    }

    @Override
    public void register(SlimefunAddon addon) {
        if (addon == null) return;
        super.register(addon);
    }
}

class MethodReferenceFixtureItem extends NeutralFixtureItem {
    MethodReferenceFixtureItem(ItemGroup group, SlimefunItemStack item, RecipeType type, ItemStack[] recipe) {
        super(group, item, type, recipe);
    }

    @Override
    public void postRegister() {
        Runnable rewrite = this::rewrite;
        rewrite.run();
        super.postRegister();
    }

    private void rewrite() {
        this.recipeOutput = new ItemStack(Material.STONE);
    }
}

class VanillaItem extends SlimefunItem {
    VanillaItem(ItemGroup group, ItemStack item, String id, RecipeType type, ItemStack[] recipe) {
        super(group, item, id, type, recipe);
        useableInWorkbench = true;
    }
}

class InitializerRewriteFixtureItem extends NeutralFixtureItem {
    {
        this.recipeOutput = new ItemStack(Material.STONE);
    }

    InitializerRewriteFixtureItem(ItemGroup group, SlimefunItemStack item, RecipeType type, ItemStack[] recipe) {
        super(group, item, type, recipe);
    }

    @Override
    public void postRegister() {
        super.postRegister();
    }
}

// Pending at the ingredient stage: the recipe argument no longer reaches
// SlimefunItem unchanged.
class RewrittenRecipeFixtureItem extends SimpleFixtureItem {
    RewrittenRecipeFixtureItem(ItemGroup group, SlimefunItemStack item, RecipeType type, ItemStack[] recipe) {
        super(group, item, type, rewrite(recipe));
    }

    private static ItemStack[] rewrite(ItemStack[] recipe) {
        return recipe;
    }

    @Override
    public ItemHandler getItemHandler() {
        return event -> event.cancel();
    }
}

// Pending at the recipe type stage: the constant is not declared by RecipeType.
class UnknownTypeFixtureItem extends SimpleFixtureItem {
    UnknownTypeFixtureItem(ItemGroup group, SlimefunItemStack item, RecipeType type, ItemStack[] recipe) {
        super(group, item, type, recipe);
        addItemSetting(new ItemSetting<>(this, "enabled", true));
    }

    @Override
    public ItemHandler getItemHandler() {
        return event -> event.cancel();
    }
}

// Refused because an item setting rewrites this item's output after registration.
class MutatedOutputFixtureItem extends SimpleFixtureItem {
    MutatedOutputFixtureItem(ItemGroup group, SlimefunItemStack item, RecipeType type, ItemStack[] recipe) {
        super(group, item, type, recipe);
        addItemSetting(new ItemSetting<>(this, "enabled", true));
    }

    @Override
    public ItemHandler getItemHandler() {
        return event -> event.cancel();
    }
}
