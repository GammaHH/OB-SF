package me.mrCookieSlime.Slimefun.Objects.SlimefunItem.abstractItems;
public class Parent {
    public String getId() { return "FIXTURE"; }
    public void register(int value) { if(value<0) throw new IllegalArgumentException(); }
    public void register(Object value) { }
}
