package org.bukkit.block;
import org.bukkit.inventory.Inventory;
public class Block {
    public final Inventory contents;
    public Block(Inventory contents) { this.contents=contents; }
    public Block getState() { return this; }
    public Inventory getInventory() { return contents; }
    public String getLocation() { return "synthetic:0,0,0"; }
    public String getType() { return "DISPENSER"; }
}
