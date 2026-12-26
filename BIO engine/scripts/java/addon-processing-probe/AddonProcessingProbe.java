import com.google.gson.GsonBuilder;
import io.github.thebusybiscuit.slimefun5.api.items.SlimefunItem;
import io.github.thebusybiscuit.slimefun5.implementation.Slimefun;
import java.io.File;
import java.io.IOException;
import java.lang.reflect.Array;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.IdentityHashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.bukkit.Bukkit;
import org.bukkit.Material;
import org.bukkit.command.Command;
import org.bukkit.command.CommandSender;
import org.bukkit.inventory.ItemStack;
import org.bukkit.plugin.Plugin;
import org.bukkit.plugin.java.JavaPlugin;

public final class AddonProcessingProbe extends JavaPlugin {

    private static final List<String> ADDONS = List.of("InfinityExpansion", "DynaTech");
    private static final String[][] STATICS = {
        {"InfinityExpansion", "io.github.mooy1.infinityexpansion.items.machines.SingularityConstructor", "RECIPE_LIST"},
        {"DynaTech", "me.profelements.dynatech.items.electric.machines.Orechid", "oreMap"},
        {"DynaTech", "me.profelements.dynatech.items.electric.Orechid", "oreMap"},
        {"DynaTech", "me.profelements.dynatech.registries.Registries", "RECIPES"}
    };
    private static final int MAX_DEPTH = 8;

    @Override
    public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
        if (!Bukkit.isPrimaryThread()) {
            return true;
        }
        try {
            File file = export();
            sender.sendMessage("OBSF addon probe written: " + file.getName());
        } catch (IOException | NoSuchAlgorithmException | ReflectiveOperationException e) {
            getLogger().severe("probe failed: " + e);
            sender.sendMessage("OBSF addon probe FAILED, see log");
        }
        return true;
    }

    private File export() throws IOException, NoSuchAlgorithmException, ReflectiveOperationException {
        Map<String, Object> root = new LinkedHashMap<>();
        root.put("schema", "OB-SF Addon Processing Probe 1");
        root.put("capturedAt", Instant.now().toString());
        root.put("server", Bukkit.getVersion());
        Map<String, Object> jars = new LinkedHashMap<>();
        for (String name : List.of("Slimefun", "InfinityExpansion", "DynaTech", "ExoticGarden")) {
            Plugin plugin = Bukkit.getPluginManager().getPlugin(name);
            jars.put(name, plugin == null ? null : sha256(plugin));
        }
        root.put("jarSha256", jars);
        List<Object> items = new ArrayList<>();
        List<Object> failures = new ArrayList<>();
        for (SlimefunItem item : Slimefun.getRegistry().getAllSlimefunItems()) {
            String addon = item.getAddon() == null ? null : item.getAddon().getName();
            if (addon == null || !ADDONS.contains(addon)) {
                continue;
            }
            Map<String, Object> entry = new LinkedHashMap<>();
            entry.put("id", item.getId());
            entry.put("addon", addon);
            entry.put("className", item.getClass().getName());
            Map<String, Object> fields = new LinkedHashMap<>();
            for (Class<?> type = item.getClass(); type != null && type != SlimefunItem.class; type = type.getSuperclass()) {
                for (Field field : type.getDeclaredFields()) {
                    if (Modifier.isStatic(field.getModifiers()) || field.isSynthetic() || fields.containsKey(field.getName())) {
                        continue;
                    }
                    try {
                        field.setAccessible(true);
                        fields.put(field.getName(), describe(field.get(item), 0, new IdentityHashMap<>()));
                    } catch (ReflectiveOperationException | RuntimeException e) {
                        failures.add(item.getId() + "." + field.getName() + ": " + e.getClass().getSimpleName());
                    }
                }
            }
            entry.put("fields", fields);
            items.add(entry);
        }
        root.put("items", items);
        Map<String, Object> statics = new LinkedHashMap<>();
        for (String[] target : STATICS) {
            Plugin plugin = Bukkit.getPluginManager().getPlugin(target[0]);
            if (plugin == null) {
                continue;
            }
            try {
                Class<?> type = Class.forName(target[1], true, plugin.getClass().getClassLoader());
                Field field = type.getDeclaredField(target[2]);
                field.setAccessible(true);
                Object value = field.get(null);
                if (target[2].equals("RECIPES")) {
                    Method entries = value.getClass().getMethod("getEntries");
                    entries.setAccessible(true);
                    value = entries.invoke(value);
                }
                statics.put(type.getSimpleName() + "." + target[2], describe(value, 0, new IdentityHashMap<>()));
            } catch (ClassNotFoundException e) {
                continue;
            }
        }
        root.put("statics", statics);
        root.put("failures", failures);
        File folder = getDataFolder();
        Files.createDirectories(folder.toPath());
        File target = new File(folder, "processing-" + System.currentTimeMillis() + ".json");
        File temporary = new File(folder, target.getName() + ".tmp");
        Files.writeString(temporary.toPath(), new GsonBuilder().serializeNulls().setPrettyPrinting().create().toJson(root), StandardCharsets.UTF_8);
        Files.move(temporary.toPath(), target.toPath(), StandardCopyOption.ATOMIC_MOVE);
        return target;
    }

    private static Object describe(Object value, int depth, Map<Object, Boolean> seen) throws ReflectiveOperationException {
        if (value == null || value instanceof Number || value instanceof Boolean || value instanceof String) {
            return value;
        }
        if (value instanceof Material material) {
            return "minecraft:" + material.name().toLowerCase(java.util.Locale.ROOT);
        }
        if (value instanceof Enum<?> constant) {
            return constant.name();
        }
        if (value instanceof ItemStack stack) {
            return stack(stack);
        }
        if (depth >= MAX_DEPTH) {
            return Map.of("truncated", value.getClass().getName());
        }
        String type = value.getClass().getName();
        if (type.endsWith(".SlimefunItemStack")) {
            return stack((ItemStack) value.getClass().getMethod("item").invoke(value));
        }
        if (type.endsWith(".RecipeType")) {
            return String.valueOf(value.getClass().getMethod("getKey").invoke(value));
        }
        if (value instanceof SlimefunItem item) {
            return Map.of("item", item.getId());
        }
        if (seen.put(value, true) != null) {
            return Map.of("cycle", type);
        }
        try {
            if (value.getClass().isArray()) {
                List<Object> list = new ArrayList<>();
                for (int i = 0; i < Array.getLength(value); i++) {
                    list.add(describe(Array.get(value, i), depth + 1, seen));
                }
                return list;
            }
            if (value instanceof Iterable<?> iterable) {
                List<Object> list = new ArrayList<>();
                for (Object element : iterable) {
                    list.add(describe(element, depth + 1, seen));
                }
                return list;
            }
            if (value instanceof Map<?, ?> map) {
                List<Object> list = new ArrayList<>();
                for (Map.Entry<?, ?> entry : map.entrySet()) {
                    Map<String, Object> pair = new LinkedHashMap<>();
                    pair.put("key", describe(entry.getKey(), depth + 1, seen));
                    pair.put("value", describe(entry.getValue(), depth + 1, seen));
                    list.add(pair);
                }
                return Map.of("map", list);
            }
            if (type.endsWith(".RandomizedSet")) {
                return Map.of("weighted", describe(value.getClass().getMethod("toMap").invoke(value), depth + 1, seen));
            }
            if (type.endsWith(".MachineRecipe") || type.endsWith(".MachineFuel")) {
                Map<String, Object> recipe = new LinkedHashMap<>();
                recipe.put("ticks", value.getClass().getMethod("getTicks").invoke(value));
                recipe.put("input", describe(value.getClass().getMethod("getInput").invoke(value), depth + 1, seen));
                recipe.put("output", describe(value.getClass().getMethod("getOutput").invoke(value), depth + 1, seen));
                return recipe;
            }
            if (type.startsWith("io.github.mooy1.") || type.startsWith("me.profelements.")) {
                Map<String, Object> object = new LinkedHashMap<>();
                object.put("class", type);
                for (Class<?> current = value.getClass(); current != null && current != Object.class; current = current.getSuperclass()) {
                    if (current.getName().startsWith("io.github.thebusybiscuit.")) {
                        break;
                    }
                    for (Field field : current.getDeclaredFields()) {
                        if (!Modifier.isStatic(field.getModifiers()) && !field.isSynthetic()) {
                            field.setAccessible(true);
                            object.putIfAbsent(field.getName(), describe(field.get(value), depth + 1, seen));
                        }
                    }
                }
                return object;
            }
            return Map.of("opaque", type);
        } finally {
            seen.remove(value);
        }
    }

    private static Map<String, Object> stack(ItemStack stack) {
        Map<String, Object> result = new LinkedHashMap<>();
        SlimefunItem item = SlimefunItem.getByItem(stack);
        result.put("id", item != null ? "slimefun:" + item.getId() : "minecraft:" + stack.getType().name().toLowerCase(java.util.Locale.ROOT));
        result.put("qty", stack.getAmount());
        return result;
    }

    private static String sha256(Plugin plugin) throws IOException, NoSuchAlgorithmException {
        String path = plugin.getClass().getProtectionDomain().getCodeSource().getLocation().getPath();
        File file = new File(java.net.URLDecoder.decode(path, StandardCharsets.UTF_8));
        if (!file.isFile()) {
            return null;
        }
        return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(Files.readAllBytes(file.toPath())));
    }
}
