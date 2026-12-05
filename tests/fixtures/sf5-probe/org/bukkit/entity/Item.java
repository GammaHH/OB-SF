package org.bukkit.entity;
import org.bukkit.inventory.ItemStack;
public class Item {
    private final ItemStack item;
    public Item(ItemStack value) { item=value; }
    public java.util.UUID getUniqueId() { return java.util.UUID.fromString("00000000-0000-0000-0000-000000000002"); }
    public ItemStack getItemStack() { return item; }
    public boolean isValid() { return true; }
    public boolean isDead() { return false; }
    public org.bukkit.Location getLocation() { return new org.bukkit.Location(); }
}
