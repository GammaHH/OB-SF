package io.github.thebusybiscuit.slimefun5.implementation.items.tools;
public class GoldPan {
    public static int selections;
    public String getId() { return "GOLD_PAN"; }
    public org.bukkit.inventory.ItemStack getRandomOutput() {
        selections++; return new org.bukkit.inventory.ItemStack(org.bukkit.Material.GRAVEL);
    }
}
