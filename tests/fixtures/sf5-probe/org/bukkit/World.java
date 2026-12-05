package org.bukkit;
import org.bukkit.inventory.ItemStack;
public class World {
    public org.bukkit.entity.Item dropItemNaturally(Location location,ItemStack item) {
        return new org.bukkit.entity.Item(item.clone());
    }
}
