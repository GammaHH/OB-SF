package me.mrCookieSlime.Slimefun.Objects.SlimefunItem.abstractItems;
import org.bukkit.inventory.ItemStack;
public class MachineRecipe {
    private int ticks=8;
    public void setTicks(int value) { ticks=value; }
    public int getTicks() { return ticks; }
    public ItemStack[] getInput() { return new ItemStack[]{new ItemStack(org.bukkit.Material.STONE)}; }
    public ItemStack[] getOutput() { return new ItemStack[]{new ItemStack(org.bukkit.Material.STONE),new ItemStack(org.bukkit.Material.GRAVEL)}; }
}
