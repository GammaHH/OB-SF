package org.bukkit.entity;
import org.bukkit.inventory.Inventory;
public class Player {
    public java.util.UUID getUniqueId() { return java.util.UUID.fromString("00000000-0000-0000-0000-000000000001"); }
    public Inventory getInventory() { return new Inventory(); }
}
