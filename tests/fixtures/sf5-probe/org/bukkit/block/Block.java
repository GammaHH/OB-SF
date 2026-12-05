package org.bukkit.block;
import org.bukkit.inventory.Inventory;
public class Block {
    public final Inventory contents;
    public Block(Inventory contents) { this.contents=contents; }
    public Block getState() { return this; }
    public Inventory getInventory() { return contents; }
    public org.bukkit.Location getLocation() { return new org.bukkit.Location(); }
    public org.bukkit.World getWorld() { return new org.bukkit.World(); }
    public String getType() { return "DISPENSER"; }
}
