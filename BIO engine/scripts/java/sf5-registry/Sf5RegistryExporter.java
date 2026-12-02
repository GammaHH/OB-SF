import com.google.gson.GsonBuilder;
import io.github.thebusybiscuit.slimefun5.api.items.SlimefunItem;
import io.github.thebusybiscuit.slimefun5.core.attributes.RecipeDisplayItem;
import io.github.thebusybiscuit.slimefun5.core.multiblocks.MultiBlockMachine;
import io.github.thebusybiscuit.slimefun5.implementation.Slimefun;
import me.mrCookieSlime.Slimefun.Objects.SlimefunItem.abstractItems.AContainer;
import org.bukkit.Bukkit;
import org.bukkit.command.Command;
import org.bukkit.command.CommandSender;
import org.bukkit.command.ConsoleCommandSender;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.server.ServerLoadEvent;
import org.bukkit.inventory.ItemStack;
import org.bukkit.plugin.java.JavaPlugin;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.Comparator;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Supplier;
import java.util.logging.Level;

public final class Sf5RegistryExporter extends JavaPlugin implements Listener {
    private static final String COMMIT = "3d284a62778991708f69274e4830c464e4aa8589";
    private static final String OFFICIAL = "f55657a8f6158957f301ff925c9f2481eef7d871712fbbbaa2687be29371b914";
    private static final String TRANSLATED = "5dca3ca6f1bc4995ed1518a8caf22da73280e6dd8ff3b4ed0ff345d4b45ff261";
    private boolean startupComplete;

    @Override
    public void onEnable() {
        Bukkit.getPluginManager().registerEvents(this, this);
    }

    @EventHandler
    public void onServerLoad(ServerLoadEvent event) {
        if (event.getType() == ServerLoadEvent.LoadType.STARTUP) {
            Bukkit.getScheduler().runTask(this, () -> startupComplete = true);
        }
    }

    @Override
    public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
        if (!(sender instanceof ConsoleCommandSender) || args.length != 0) return false;
        try {
            var evidence = capture();
            Path directory = getDataFolder().toPath();
            Files.createDirectories(directory);
            Path output = directory.resolve("registry-" + Instant.now().toString().replace(':', '-') + "-" + UUID.randomUUID() + ".json");
            String json = new GsonBuilder().serializeNulls().setPrettyPrinting().create().toJson(evidence);
            Files.writeString(output, json + "\n", StandardOpenOption.CREATE_NEW, StandardOpenOption.WRITE);
            sender.sendMessage("SF5 registry: " + output.toAbsolutePath());
        } catch (Exception error) {
            getLogger().log(Level.SEVERE, "SF5 registry capture failed", error);
        }
        return true;
    }

    private Map<String, Object> capture() throws Exception {
        var plugin = Bukkit.getPluginManager().getPlugin("Slimefun");
        if (!startupComplete || !Bukkit.isPrimaryThread() || plugin == null || !plugin.isEnabled()
            || !Bukkit.getName().equals("Paper") || !Bukkit.getMinecraftVersion().equals("26.1.2")) {
            throw new IllegalStateException("Capture requires completed startup on Paper 26.1.2 with SF5 enabled");
        }
        var service = Slimefun.getMinecraftRecipeService();
        var snapshot = service.getClass().getDeclaredField("snapshot");
        if (!snapshot.trySetAccessible() || snapshot.get(service) == null) {
            throw new IllegalStateException("SF5 recipe refresh snapshot unavailable");
        }
        var jar = Path.of(plugin.getClass().getProtectionDomain().getCodeSource().getLocation().toURI());
        String sha = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(Files.readAllBytes(jar)));
        String version = plugin.getDescription().getVersion();
        if (!(OFFICIAL.equals(sha) && version.equals("5.3.3"))
            && !(TRANSLATED.equals(sha) && version.equals("5.0.0-UNOFFICIAL"))) {
            throw new IllegalStateException("Unexpected loaded SF5 JAR or descriptor: " + sha + " / " + version);
        }
        var registry = Slimefun.getRegistry();
        var items = registry.getAllSlimefunItems().stream()
            .sorted(Comparator.comparing(SlimefunItem::getId)).map(this::captureItem).toList();
        if (items.isEmpty() || registry.getEnabledSlimefunItems().isEmpty()) {
            throw new IllegalStateException("SF5 item registry is empty");
        }
        return Map.ofEntries(
            Map.entry("schemaVersion", 1), Map.entry("minecraftVersion", Bukkit.getMinecraftVersion()),
            Map.entry("paperBuild", Bukkit.getVersion()), Map.entry("sf5Version", "5.3.3"),
            Map.entry("descriptorVersion", version), Map.entry("sf5Commit", COMMIT),
            Map.entry("jarSha256", sha), Map.entry("capturedAt", Instant.now().toString()),
            Map.entry("phase", "after-startup-postsetup-recipe-refresh"),
            Map.entry("items", items));
    }

    private Map<String, Object> captureItem(SlimefunItem item) {
        Map<String, Object> row = new LinkedHashMap<>();
        List<Map<String, String>> issues = new ArrayList<>();
        row.put("id", item.getId());
        row.put("className", item.getClass().getName());
        row.put("issues", issues);
        read(row, issues, "addon", () -> item.getAddon().getName());
        read(row, issues, "state", () -> item.getState().name());
        read(row, issues, "enabled", () -> !item.isDisabled());
        read(row, issues, "item", () -> stack(item.getItem()));
        read(row, issues, "recipeType", () -> item.getRecipeType().getKey().toString());
        read(row, issues, "ingredients", () -> stacks(item.getRecipe()));
        read(row, issues, "recipeOutput", () -> stack(item.getRecipeOutput()));
        Map<String, Object> settings = new LinkedHashMap<>();
        row.put("settings", settings);
        for (var setting : item.getItemSettings()) {
            read(settings, issues, setting.getKey(), () -> settingValue(setting.getValue()));
        }
        if (item instanceof AContainer machine) {
            read(row, issues, "speed", machine::getSpeed);
            read(row, issues, "processingRecipes", () -> machine.getMachineRecipes().stream()
                .map(recipe -> Map.of("inputs", stacks(recipe.getInput()), "outputs", stacks(recipe.getOutput()),
                    "ticks", recipe.getTicks())).toList());
        }
        if (item instanceof MultiBlockMachine machine) {
            read(row, issues, "multiblockRegistrations", () -> multiblock(machine.getRecipes()));
            issues.add(Map.of("field", "multiblockRegistrations", "reason", "interaction-semantics-unverified"));
        }
        if (item instanceof RecipeDisplayItem display) {
            read(row, issues, "displayRecipes", () -> display.getDisplayRecipes().stream().map(this::stack).toList());
        }
        if (!(item instanceof AContainer) && !(item instanceof MultiBlockMachine)) {
            issues.add(Map.of("field", "processingRecipes", "reason", "no-supported-registry"));
        }
        return row;
    }

    private List<Map<String, Object>> multiblock(List<ItemStack[]> recipes) {
        if (recipes.size() % 2 != 0) throw new IllegalStateException("Unpaired multiblock registration");
        List<Map<String, Object>> rows = new ArrayList<>();
        for (int index = 0; index < recipes.size(); index += 2) {
            rows.add(Map.of("inputs", stacks(recipes.get(index)), "outputs", stacks(recipes.get(index + 1))));
        }
        return rows;
    }

    private void read(Map<String, Object> row, List<Map<String, String>> issues, String field, Supplier<?> getter) {
        try {
            row.put(field, getter.get());
        } catch (RuntimeException | LinkageError error) {
            issues.add(Map.of("field", field, "reason", error.toString()));
        }
    }

    private Object settingValue(Object value) {
        if (value == null || value instanceof String || value instanceof Number || value instanceof Boolean) return value;
        if (value instanceof Enum<?> constant) return constant.name();
        if (value instanceof ItemStack item) return stack(item);
        throw new IllegalArgumentException("Unsupported setting value: " + value.getClass().getName());
    }

    private List<Map<String, Object>> stacks(ItemStack[] values) {
        return Arrays.stream(values).map(this::stack).toList();
    }

    private Map<String, Object> stack(ItemStack item) {
        if (item == null) return null;
        var slimefunItem = SlimefunItem.getByItem(item);
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("material", item.getType().getKey().toString());
        result.put("amount", item.getAmount());
        result.put("plain", !item.getType().isAir() && item.isSimilar(new ItemStack(item.getType())));
        result.put("slimefunId", slimefunItem == null ? null : slimefunItem.getId());
        result.put("bytes", Base64.getEncoder().encodeToString(item.serializeAsBytes()));
        return result;
    }
}
