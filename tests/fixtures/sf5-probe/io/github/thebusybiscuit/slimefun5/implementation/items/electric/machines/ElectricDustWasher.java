package io.github.thebusybiscuit.slimefun5.implementation.items.electric.machines;
import org.bukkit.inventory.ItemStack;
import org.bukkit.Material;
import me.mrCookieSlime.Slimefun.Objects.SlimefunItem.abstractItems.MachineRecipe;
import me.mrCookieSlime.Slimefun.api.inventory.BlockMenu;
public class ElectricDustWasher extends me.mrCookieSlime.Slimefun.Objects.SlimefunItem.abstractItems.AContainer {
    private final boolean legacyMode=false;
    public String getId() { return "ELECTRIC_DUST_WASHER"; }
    public int getSpeed() { return 2; }
    protected MachineRecipe findNextRecipe(BlockMenu menu) {
        if(idle || blocked) return null;
        if(menu.inventory.contents[0]==null||menu.inventory.contents[0].getAmount()==0) return null;
        menu.inventory.contents[0].setAmount(menu.inventory.contents[0].getAmount()-1);
        return new MachineRecipe(2,new ItemStack[]{new ItemStack(Material.STONE)},new ItemStack[]{
            new io.github.thebusybiscuit.slimefun5.implementation.items.multiblocks.OreWasher().getRandomDust()});
    }
}
