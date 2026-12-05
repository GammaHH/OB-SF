package io.github.thebusybiscuit.slimefun5.api.events;
public class MultiBlockCraftEvent {
    private final org.bukkit.inventory.ItemStack output;
    public MultiBlockCraftEvent(org.bukkit.inventory.ItemStack value) { output=value; }
    public org.bukkit.inventory.ItemStack getOutput() { return output; }
}
