package me.mrCookieSlime.Slimefun.Objects.SlimefunItem.abstractItems;
import org.bukkit.inventory.ItemStack;
public class MachineRecipe {
    private int ticks=8;
    private ItemStack[] inputs={new ItemStack(org.bukkit.Material.STONE)};
    private ItemStack[] outputs={new ItemStack(org.bukkit.Material.STONE),new ItemStack(org.bukkit.Material.GRAVEL)};
    public MachineRecipe() {}
    public MachineRecipe(int time,ItemStack[] in,ItemStack[] out) { ticks=time; inputs=in; outputs=out; }
    public void setTicks(int value) { ticks=value; }
    public int getTicks() { return ticks; }
    public ItemStack[] getInput() { return inputs; }
    public ItemStack[] getOutput() { return outputs; }
}
