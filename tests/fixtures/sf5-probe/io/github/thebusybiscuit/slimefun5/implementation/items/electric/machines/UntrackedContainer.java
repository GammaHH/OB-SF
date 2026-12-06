package io.github.thebusybiscuit.slimefun5.implementation.items.electric.machines;
public class UntrackedContainer extends me.mrCookieSlime.Slimefun.Objects.SlimefunItem.abstractItems.AContainer {
    public String getId() { return "UNTRACKED_CONTAINER"; }
    protected me.mrCookieSlime.Slimefun.Objects.SlimefunItem.abstractItems.MachineRecipe findNextRecipe(me.mrCookieSlime.Slimefun.api.inventory.BlockMenu menu) {
        new io.github.thebusybiscuit.slimefun5.implementation.items.multiblocks.OreWasher().getRandomDust();
        return null;
    }
}
