package org.bukkit.inventory;
public class Inventory {
    public final ItemStack[] contents;
    public Inventory(ItemStack... items) { contents=items; }
    public ItemStack[] getContents() { return contents; }
}
