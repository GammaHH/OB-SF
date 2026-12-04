package org.bukkit;
public enum Material {
    STONE, GRAVEL;
    public String getKey() { return "minecraft:"+name().toLowerCase(java.util.Locale.ROOT); }
    public boolean isAir() { return false; }
}
