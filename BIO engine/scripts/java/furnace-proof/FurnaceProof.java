import com.google.gson.GsonBuilder;
import org.bukkit.Bukkit;
import org.bukkit.Material;
import org.bukkit.command.Command;
import org.bukkit.command.CommandSender;
import org.bukkit.command.ConsoleCommandSender;
import org.bukkit.inventory.FurnaceRecipe;
import org.bukkit.inventory.ItemStack;
import org.bukkit.inventory.RecipeChoice;
import org.bukkit.plugin.Plugin;
import org.bukkit.plugin.java.JavaPlugin;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

public final class FurnaceProof extends JavaPlugin {
    private static final String ROOT = "io.github.thebusybiscuit.slimefun5.";
    private static final String COMMIT = "3d284a62778991708f69274e4830c464e4aa8589";
    private static final List<String> TIERS = List.of("ELECTRIC_FURNACE", "ELECTRIC_FURNACE_2", "ELECTRIC_FURNACE_3");

    @Override
    public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
        if (!(sender instanceof ConsoleCommandSender)) return false;
        try {
            var evidence = capture();
            Path directory = getDataFolder().toPath();
            Files.createDirectories(directory);
            Path output = directory.resolve("furnace-" + Instant.now().toString().replace(':', '-') + ".json");
            Files.writeString(output, new GsonBuilder().setPrettyPrinting().create().toJson(evidence) + "\n",
                StandardOpenOption.CREATE_NEW, StandardOpenOption.WRITE);
            sender.sendMessage("Furnace proof: " + output.toAbsolutePath());
        } catch (ReflectiveOperationException | IOException | RuntimeException error) {
            getLogger().log(java.util.logging.Level.SEVERE, "Furnace proof capture failed", error);
        }
        return true;
    }

    private Map<String, Object> capture() throws ReflectiveOperationException {
        Plugin sf5 = Bukkit.getPluginManager().getPlugin("Slimefun");
        if (sf5 == null || !sf5.isEnabled() || !Bukkit.getMinecraftVersion().equals("26.1.2") || !Bukkit.getName().equals("Paper"))
            throw new IllegalStateException("Expected an enabled SF5 plugin on Minecraft 26.1.2");
        if (!COMMIT.equals(System.getProperty("obsf.sf5.commit")))
            throw new IllegalStateException("Set obsf.sf5.commit to the verified build's source commit");
        ClassLoader loader = sf5.getClass().getClassLoader();
        Object service = loader.loadClass(ROOT + "implementation.Slimefun")
            .getMethod("getMinecraftRecipeService").invoke(null);
        var field = service.getClass().getDeclaredField("snapshot");
        if (!field.trySetAccessible()) throw new IllegalStateException("Cannot inspect the SF5 service snapshot");
        Object snapshot = field.get(service);
        if (snapshot == null) throw new IllegalStateException("SF5 has not refreshed its recipe service");
        var recipeSet = (Set<?>) snapshot.getClass().getMethod("getRecipes", Class.class).invoke(snapshot, FurnaceRecipe.class);
        var inputChoice = loader.loadClass(ROOT + "utils.compatibility.ReflectionCompat")
            .getMethod("invoke", Object.class, String.class, Object[].class);
        var getById = loader.loadClass(ROOT + "api.items.SlimefunItem").getMethod("getById", String.class);
        List<Object> furnaceRecipes = new ArrayList<>();
        for (Object entry : recipeSet) {
            FurnaceRecipe recipe = (FurnaceRecipe) entry;
            Object choice = inputChoice.invoke(null, recipe, "getInputChoice", new Object[0]);
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("key", recipe.getKey().toString());
            if (choice instanceof RecipeChoice.MaterialChoice material) {
                row.put("choice", "material");
                row.put("inputs", material.getChoices().stream().map(this::id).toList());
                row.put("output", stack(recipe.getResult()));
            } else {
                row.put("choice", choice instanceof RecipeChoice.ExactChoice ? "exact" :
                    choice == RecipeChoice.empty() ? "empty" : "unavailable");
            }
            furnaceRecipes.add(row);
        }
        List<Object> machines = new ArrayList<>();
        for (String tier : TIERS) {
            Object machine = getById.invoke(null, tier);
            if (machine == null || !machine.getClass().getName().equals(ROOT + "implementation.items.electric.machines.ElectricFurnace") ||
                (boolean) machine.getClass().getMethod("isDisabled").invoke(machine))
                throw new IllegalStateException("Missing ElectricFurnace instance: " + tier);
            int speed = (int) machine.getClass().getMethod("getSpeed").invoke(machine);
            List<Object> rows = new ArrayList<>();
            for (Object row : (List<?>) machine.getClass().getMethod("getMachineRecipes").invoke(machine)) {
                var type = row.getClass();
                ItemStack[] in = (ItemStack[]) type.getMethod("getInput").invoke(row);
                ItemStack[] out = (ItemStack[]) type.getMethod("getOutput").invoke(row);
                if (in.length != 1 || out.length != 1) throw new IllegalStateException("Unsupported ElectricFurnace stack count");
                rows.add(Map.of("input", stack(in[0]), "output", stack(out[0]),
                    "ticks", type.getMethod("getTicks").invoke(row)));
            }
            machines.add(Map.of("id", "slimefun:" + tier, "speed", speed, "recipes", rows));
        }
        return Map.of("schemaVersion", 1, "minecraftVersion", Bukkit.getMinecraftVersion(), "sf5Commit", COMMIT,
            "paperBuild", Bukkit.getVersion(), "sf5Version", sf5.getDescription().getVersion(),
            "phase", "after-recipe-refresh", "furnaceRecipes", furnaceRecipes, "machines", machines);
    }

    private String id(Material material) {
        return material.getKey().toString();
    }

    private Map<String, Object> stack(ItemStack item) {
        return Map.of("id", id(item.getType()), "qty", item.getAmount(),
            "plain", !item.getType().isAir() && item.isSimilar(new ItemStack(item.getType())));
    }
}
