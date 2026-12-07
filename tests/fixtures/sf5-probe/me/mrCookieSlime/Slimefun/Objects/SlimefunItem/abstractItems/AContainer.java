package me.mrCookieSlime.Slimefun.Objects.SlimefunItem.abstractItems;
public class AContainer extends Parent {
    public static class Processor {
        public Processor() {}
        public MachineRecipe recipe;
        public Processor getOperation(org.bukkit.block.Block block) { return recipe==null?null:this; }
        public int getProgress() { return 0; }
        public int getTotalTicks() { return recipe.getTicks(); }
        public boolean isFinished() { return false; }
        public org.bukkit.inventory.ItemStack[] getResults() { return recipe.getOutput(); }
    }
    public final Processor processor=new Processor();
    public boolean failTick, earlyReturn, idle, blocked;
    public int charge=20;
    public int getCharge(org.bukkit.Location location) { return charge; }
    public Processor getMachineProcessor() { return processor; }
    public void tick(org.bukkit.block.Block block) {
        if(failTick) throw new IllegalStateException("original tick failure");
        if(earlyReturn || charge==0) return;
        if(idle || blocked) { findNextRecipe(new me.mrCookieSlime.Slimefun.api.inventory.BlockMenu(block.contents)); return; }
        if(processor.recipe==null) processor.recipe=findNextRecipe(new me.mrCookieSlime.Slimefun.api.inventory.BlockMenu(block.contents));
        else { block.contents.addItem(processor.recipe.getOutput()); processor.recipe=null; }
    }
    protected MachineRecipe findNextRecipe(me.mrCookieSlime.Slimefun.api.inventory.BlockMenu menu) { return null; }
    public void registerRecipe(MachineRecipe recipe) { recipe.setTicks(recipe.getTicks()/2); }
    @Override public void register(Object value) {
        if(value==null) return;
        if(value==this) return;
        if(value==Boolean.FALSE) throw new IllegalArgumentException("synthetic failure");
        super.register(value);
    }
    @Override public void register(int value) {
        if(value<=0) return;
        super.register(value);
    }
}
