package me.mrCookieSlime.Slimefun.Objects.SlimefunItem.abstractItems;
public class AContainer extends Parent {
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
