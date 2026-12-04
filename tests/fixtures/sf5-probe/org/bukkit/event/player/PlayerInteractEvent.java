package org.bukkit.event.player;
import org.bukkit.block.Block;
import org.bukkit.entity.Player;
public class PlayerInteractEvent extends org.bukkit.event.Event {
    private final Block block;
    public final Runnable callback;
    public PlayerInteractEvent(Block block,Runnable callback) { this.block=block; this.callback=callback; }
    public Player getPlayer() { return new Player(); }
    public Block getClickedBlock() { return block; }
    public String getAction() { return "RIGHT_CLICK_BLOCK"; }
}
