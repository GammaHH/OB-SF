package org.bukkit.inventory;
import org.bukkit.Material;
public class ItemStack {
    private final Material type;
    private int amount=1;
    public ItemStack(Material type) { this.type=type; }
    public Material getType() { return type; }
    public int getAmount() { return amount; }
    public void setAmount(int value) { amount=value; }
    public boolean isSimilar(ItemStack other) { return type==other.type; }
    public byte[] serializeAsBytes() { return new byte[]{(byte)type.ordinal(),(byte)amount}; }
    public ItemStack clone() { var result=new ItemStack(type); result.setAmount(amount); return result; }
}
