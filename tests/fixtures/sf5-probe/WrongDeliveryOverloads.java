// Synthetic ABI counterexample; these overloads must never satisfy the pinned callsite preflight.
public class WrongDeliveryOverloads {
    public void lambda$onInteract$fixture(org.bukkit.inventory.Inventory inventory, org.bukkit.World world,
        org.bukkit.Location location, org.bukkit.inventory.ItemStack item) {
        inventory.addItem(item,true);
        world.dropItemNaturally(location,item,0);
    }
}
