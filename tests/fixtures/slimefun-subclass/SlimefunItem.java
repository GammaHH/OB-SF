// Models the pinned SlimefunItem recipe surface without Bukkit dependencies:
// the constructor that stores the recipe facts, the accessors that publish them,
// the setters that can still change them and the registration pipeline.
package io.github.thebusybiscuit.slimefun5.api.items;

public class SlimefunItem {
    private final String id;
    private final ItemStack itemStackTemplate;
    private ItemGroup itemGroup;
    private ItemStack[] recipe;
    private RecipeType recipeType;
    protected ItemStack recipeOutput;
    protected boolean useableInWorkbench = false;
    private boolean ticking = false;
    private final Set<ItemSetting<?>> itemSettings = new HashSet<>();
    private final Map<Class<?>, ItemHandler> itemHandlers = new HashMap<>();

    public SlimefunItem(ItemGroup itemGroup, SlimefunItemStack item, RecipeType recipeType, ItemStack[] recipe) {
        this(itemGroup, item, recipeType, recipe, null);
    }

    public SlimefunItem(ItemGroup itemGroup, SlimefunItemStack item, RecipeType recipeType, ItemStack[] recipe, ItemStack recipeOutput) {
        this.itemGroup = itemGroup;
        this.itemStackTemplate = item.item();
        this.id = item.getItemId();
        this.recipeType = recipeType;
        this.recipe = recipe;
        this.recipeOutput = recipeOutput;
    }

    public SlimefunItem(ItemGroup itemGroup, ItemStack item, String id, RecipeType recipeType, ItemStack[] recipe) {
        this.itemGroup = itemGroup;
        this.itemStackTemplate = item;
        this.id = id;
        this.recipeType = recipeType;
        this.recipe = recipe;
    }

    public final String getId() {
        return id;
    }

    public ItemStack[] getRecipe() {
        return recipe;
    }

    public RecipeType getRecipeType() {
        return recipeType;
    }

    public ItemStack getRecipeOutput() {
        return recipeOutput != null ? recipeOutput : itemStackTemplate;
    }

    public ItemGroup getItemGroup() {
        return itemGroup;
    }

    public void setRecipe(ItemStack[] recipe) {
        this.recipe = recipe;
    }

    public void setRecipeType(RecipeType type) {
        this.recipeType = type;
    }

    public void setRecipeOutput(ItemStack output) {
        this.recipeOutput = output;
    }

    public void setItemGroup(ItemGroup itemGroup) {
        this.itemGroup = itemGroup;
    }

    public void register(SlimefunAddon addon) {
        preRegister();
        if (recipe == null) {
            recipe = new ItemStack[9];
        }
        Registry.items().put(id, this);
        postRegister();
        load();
    }

    public void load() {
        itemGroup.add(this);
        recipeType.register(recipe, getRecipeOutput());
    }

    public void preRegister() {
    }

    public void postRegister() {
    }

    public final void addItemHandler(ItemHandler... handlers) {
        for (ItemHandler handler : handlers) {
            itemHandlers.put(handler.getClass(), handler);
            ticking = true;
        }
    }

    public final void addItemSetting(ItemSetting<?>... settings) {
        for (ItemSetting<?> setting : settings) {
            itemSettings.add(setting);
        }
    }

    public void warn(String message) {
        Registry.logger().warning(message);
    }

    public static SlimefunItem getById(String id) {
        return Registry.items().get(id);
    }
}
