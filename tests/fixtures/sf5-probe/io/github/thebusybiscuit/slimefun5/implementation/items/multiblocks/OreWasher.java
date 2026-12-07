package io.github.thebusybiscuit.slimefun5.implementation.items.multiblocks;
public class OreWasher {
    public String getId() { return "ORE_WASHER"; }
    public org.bukkit.inventory.ItemStack getRandomDust() {
        java.util.concurrent.ThreadLocalRandom.current().nextInt(1);
        return new org.bukkit.inventory.ItemStack(org.bukkit.Material.GRAVEL);
    }
}
