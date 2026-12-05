package io.github.thebusybiscuit.slimefun5.implementation.items.multiblocks;
import org.bukkit.inventory.ItemStack;
import org.bukkit.entity.Player;
import org.bukkit.block.Block;
import io.github.thebusybiscuit.slimefun5.libraries.dough.scheduling.TaskQueue;
import io.github.thebusybiscuit.slimefun5.implementation.items.tools.*;
import io.github.thebusybiscuit.slimefun5.api.events.MultiBlockCraftEvent;
public class AutomatedPanningMachine {
    public boolean drop;
    public boolean nether;
    public boolean rejectInput;
    public boolean failHandler;
    public String getId() { return "AUTOMATED_PANNING_MACHINE"; }
    public void onInteract(Player player,Block block) {
        if(failHandler) failOutsideHandler();
        if(rejectInput) return;
        GoldPan pan=nether?new NetherGoldPan():new GoldPan();
        ItemStack output=pan.getRandomOutput();
        ItemStack selected=new MultiBlockCraftEvent(output).getOutput();
        var held=player.getInventory().contents[0]; held.setAmount(held.getAmount()-1);
        new TaskQueue().thenRun(20,() -> {
            if(drop) block.getWorld().dropItemNaturally(block.getLocation(),selected.clone());
            else block.getInventory().addItem(selected.clone());
        }).execute();
    }
    private void failOutsideHandler() { throw new IllegalStateException("synthetic handler failure"); }
}
