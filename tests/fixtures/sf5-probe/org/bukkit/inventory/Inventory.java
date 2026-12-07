package org.bukkit.inventory;
public class Inventory {
    public final ItemStack[] contents;
    public Inventory(ItemStack... items) { contents=items; }
    public ItemStack[] getContents() { return contents; }
    public boolean reject;
    public boolean fail;
    public java.util.HashMap<Integer,ItemStack> addItem(ItemStack input, boolean unused) { return new java.util.HashMap<>(); }
    public java.util.HashMap<Integer,ItemStack> addItem(ItemStack... inputs) {
        if(fail) throw new IllegalStateException("synthetic delivery failure");
        var leftovers=new java.util.HashMap<Integer,ItemStack>();
        for(int i=0;i<inputs.length;i++) {
            boolean added=false;
            if(!reject) for(int slot=0;slot<contents.length;slot++) {
                if(contents[slot]==null) { contents[slot]=inputs[i].clone(); added=true; break; }
                if(contents[slot].isSimilar(inputs[i])) { contents[slot].setAmount(contents[slot].getAmount()+inputs[i].getAmount()); added=true; break; }
            }
            if(!added) leftovers.put(i,inputs[i].clone());
        }
        return leftovers;
    }
}
