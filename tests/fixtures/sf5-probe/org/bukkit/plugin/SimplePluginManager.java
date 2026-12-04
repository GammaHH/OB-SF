package org.bukkit.plugin;
public class SimplePluginManager {
    public void callEvent(org.bukkit.event.Event event) {
        ((org.bukkit.event.player.PlayerInteractEvent)event).callback.run();
    }
}
