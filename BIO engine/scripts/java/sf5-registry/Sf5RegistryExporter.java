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
    private static final String PROBE_TRANSLATED = "ba24c1eb2a5b148c4387457fa4dcfc710e48b0a9281cf5868715a3fa8807c4fc";
    private boolean startupComplete;

    @Override
    public void onEnable() {
        Bukkit.getPluginManager().registerEvents(this, this);
    }

    @EventHandler
    public void onServerLoad(ServerLoadEvent event) {
        if (event.getType() == ServerLoadEvent.LoadType.STARTUP) {
            Bukkit.getScheduler().runTask(this, () -> {
                startupComplete = true;
                if(Boolean.getBoolean("obsf.probe.active")) {
                    try { Class.forName("obsf.probe.ProbeHooks",true,null).getMethod("serverReady").invoke(null); }
                    catch(Exception error) { getLogger().log(Level.SEVERE,"Probe startup phase transition failed",error); }
                }
                if (Boolean.getBoolean("obsf.probe.active")) Bukkit.getScheduler().runTaskLater(this, () -> {
                    try { writeCapture(null); }
                    catch (Exception error) { getLogger().log(Level.SEVERE,"Automatic runtime probe capture failed",error); }
                },40L);
            });
        }
    }

    @Override
    public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
        if (!(sender instanceof ConsoleCommandSender) || args.length != 0) return false;
        try {
            writeCapture(sender);
        } catch (Exception error) {
            getLogger().log(Level.SEVERE, "SF5 registry capture failed", error);
        }
        return true;
    }

    private void writeCapture(CommandSender sender) throws Exception {
        var evidence=new LinkedHashMap<String,Object>(capture());
        var gson=new GsonBuilder().serializeNulls().setPrettyPrinting().create();
        String json=gson.toJson(evidence)+"\n";
        Path directory=getDataFolder().toPath(); Files.createDirectories(directory);
        String suffix=Instant.now().toString().replace(':','-')+"-"+UUID.randomUUID();
        if(!Boolean.getBoolean("obsf.probe.active")) {
            Path output=directory.resolve("registry-"+suffix+".json");
            Files.writeString(output,json,StandardOpenOption.CREATE_NEW);
            if(sender!=null) sender.sendMessage("SF5 registry: "+output.toAbsolutePath()); return;
        }
        var hooks=Class.forName("obsf.probe.ProbeHooks",true,null);
        hooks.getMethod("sealStartup").invoke(null);
        String instrumentation=(String)hooks.getMethod("snapshot").invoke(null);
        var manifest=new LinkedHashMap<String,Object>(); manifest.put("schemaVersion",1);
        manifest.put("bundle","SF5 Runtime Probe V1"); manifest.put("capturedAt",Instant.now().toString());
        manifest.put("captureTrigger",sender==null?"startup-auto":"console-command");
        manifest.put("exporterSha256",HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(
            Files.readAllBytes(Path.of(getClass().getProtectionDomain().getCodeSource().getLocation().toURI())))));
        manifest.put("sf5Commit",COMMIT); manifest.put("jarSha256",evidence.get("jarSha256"));
        manifest.put("context",System.getProperty("obsf.probe.context","observe"));
        var pluginInventory=new ArrayList<Object>();
        for(var loaded:Bukkit.getPluginManager().getPlugins()) {
            var entry=new LinkedHashMap<String,Object>();
            entry.put("name",loaded.getName()); entry.put("version",loaded.getDescription().getVersion());
            entry.put("enabled",loaded.isEnabled());
            try {
                Path jar=Path.of(loaded.getClass().getProtectionDomain().getCodeSource().getLocation().toURI());
                entry.put("sha256",HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(Files.readAllBytes(jar))));
            } catch(Exception error) { entry.put("issue",error.toString()); }
            pluginInventory.add(entry);
        }
        manifest.put("plugins",pluginInventory);
        manifest.put("effectiveSettingsSource","registry.json#/items");
        manifest.put("layers",List.of("Registry","Instrumentation","Machine Execution","Player Interaction"));
        var trace=gson.fromJson(instrumentation,com.google.gson.JsonObject.class);
        String session=trace.get("sessionId").getAsString();
        String captureId=UUID.randomUUID().toString();
        trace.addProperty("captureId",captureId);
        var events=trace.getAsJsonArray("events");
        for(var element:events) {
            var event=element.getAsJsonObject();
            event.addProperty("sessionId",session);
            event.addProperty("captureId",captureId);
        }
        instrumentation=gson.toJson(trace);
        manifest.put("sessionId",session); manifest.put("captureId",captureId);
        manifest.put("paperSha256",HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(Files.readAllBytes(Path.of("paper.jar")))));
        evidence.put("sessionId",session); evidence.put("captureId",captureId);
        var lookup=new LinkedHashMap<String,String>();
        for(String piece:List.of("HELMET","CHESTPLATE","LEGGINGS","BOOTS")) {
            var stack=new ItemStack(org.bukkit.Material.valueOf("CHAINMAIL_"+piece));
            var item=SlimefunItem.getByItem(stack);
            lookup.put(piece,item==null?"NO_MATCH":item.getId());
        }
        evidence.put("plainChainmailLookup",lookup);
        json=gson.toJson(evidence)+"\n";
        getLogger().info("P5-R session="+session+" capture="+captureId+" used="+events.size()+" remaining="+(50000-events.size()));
        Path bundle=ProbeBundle.write(directory,suffix,json,instrumentation,manifest,gson::toJson);
        getLogger().info("P5-R manifestSha256="+HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(Files.readAllBytes(bundle.resolve("manifest.json")))));
        getLogger().info("SF5 Runtime Probe bundle: "+bundle.toAbsolutePath());
        if(sender!=null) sender.sendMessage("SF5 Runtime Probe bundle: "+bundle.toAbsolutePath());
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
            && !((TRANSLATED.equals(sha)||PROBE_TRANSLATED.equals(sha)) && version.equals("5.0.0-UNOFFICIAL"))) {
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
        Map<String,Object> runtimeConfiguration=new LinkedHashMap<>();
        row.put("runtimeConfiguration",runtimeConfiguration);
        for(String name:List.of("getCapacity","getEnergyConsumption","getEnergyProduction","getSpeed","getMaxUseCount")) {
            try {
                var method=item.getClass().getMethod(name);
                read(runtimeConfiguration,issues,name,() -> {
                    try { return method.invoke(item); }
                    catch(ReflectiveOperationException error) { throw new IllegalStateException(error); }
                });
            } catch(NoSuchMethodException ignored) { }
        }
        if(item.getClass().getName().equals("io.github.thebusybiscuit.slimefun5.implementation.items.multiblocks.OreWasher")) {
            try {
                var legacy=item.getClass().getDeclaredField("legacyMode");
                var candidates=item.getClass().getDeclaredField("dusts");
                if(!legacy.trySetAccessible()||!candidates.trySetAccessible()) throw new IllegalAccessException("OreWasher fields");
                runtimeConfiguration.put("legacyMode",legacy.get(item));
                var dusts=candidates.get(item); var rows=new ArrayList<Object>();
                for(int i=0;i<java.lang.reflect.Array.getLength(dusts);i++) {
                    var candidate=java.lang.reflect.Array.get(dusts,i);
                    rows.add(stack((ItemStack)candidate.getClass().getMethod("item").invoke(candidate)));
                }
                runtimeConfiguration.put("randomCandidates",rows);
                runtimeConfiguration.put("sourceRandomRule","ThreadLocalRandom.nextInt(dusts.length)");
                runtimeConfiguration.put("probabilityProvenBySamples",false);
            } catch(ReflectiveOperationException error) {
                issues.add(Map.of("field","runtimeConfiguration","reason",error.toString()));
            }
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
