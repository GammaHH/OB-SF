import java.nio.file.*;
import obsf.probe.*;

public class ProbeHarness {
    public static class Machine {
        public String getId() { return "FREEZER"; }
    }
    private static void execution(Path directory) throws Exception {
        var input=new org.bukkit.inventory.ItemStack(org.bukkit.Material.STONE); input.setAmount(2);
        var block=new org.bukkit.block.Block(new org.bukkit.inventory.Inventory(input));
        var machine=new Machine();
        ProbeHooks.execution(machine,block,"execution-before");
        input.setAmount(1);
        ProbeHooks.execution(machine,block,"execution-after");
        ProbeHooks.randomResult(new org.bukkit.inventory.ItemStack(org.bukkit.Material.GRAVEL),machine);
        String name="org.bukkit.plugin.SimplePluginManager";
        var original=Files.readAllBytes(directory.resolve(name.replace('.','/')+".class"));
        var bytes=RuntimeProbeAgent.instrument(name.replace('.','/'),original);
        class Loader extends ClassLoader { Class<?> loadFixture() { return defineClass(name,bytes,0,bytes.length); } }
        var type=new Loader().loadFixture();
        var event=new org.bukkit.event.player.PlayerInteractEvent(block,() -> ProbeHooks.execution(machine,block,"execution-before"));
        type.getMethod("callEvent",org.bukkit.event.Event.class).invoke(type.getConstructor().newInstance(),event);
    }
    public static void main(String[] args) throws Exception {
        if(args[0].equals("scope")) {
            ProbeHooks.start("a".repeat(64),"b".repeat(64),"c".repeat(64));
            ProbeHooks.emit("register-enter","Instrumentation",java.util.Map.of("machineId","OUTSIDE_SCOPE"));
            ProbeHooks.emit("guard-branch","Instrumentation",java.util.Map.of("machineId","OUTSIDE_SCOPE"));
            ProbeHooks.emit("register-enter","Instrumentation",java.util.Map.of("machineId","SELECTED"));
            for(String kind:java.util.List.of("processing-registration","capture-error","execution-before","interaction-before"))
                ProbeHooks.emit(kind,"Instrumentation",java.util.Map.of("machineId","OUTSIDE_SCOPE"));
            if(args.length>1) for(int i=0;i<50000;i++) ProbeHooks.emit("execution-after","Machine Execution",java.util.Map.of());
            System.out.println(ProbeHooks.snapshot()); return;
        }
        if(args[0].equals("bundle")) {
            var directory=Path.of(args[1]);
            var metadata=new java.util.LinkedHashMap<String,Object>();
            metadata.put("sf5Commit","synthetic"); metadata.put("jarSha256","synthetic"); metadata.put("context","observe");
            var result=ProbeBundle.write(directory,"synthetic","{}","{}",metadata,ProbeHooks::json);
            try { ProbeBundle.write(directory,"synthetic","{}","{}",metadata,ProbeHooks::json); throw new AssertionError("Overwrite accepted"); }
            catch(java.nio.file.FileAlreadyExistsException expected) { }
            try { ProbeBundle.write(directory,"../escape","{}","{}",metadata,ProbeHooks::json); throw new AssertionError("Traversal accepted"); }
            catch(IllegalArgumentException expected) { }
            System.out.println(result); return;
        }
        if(args[0].equals("snapshot")) { System.out.println(ProbeHooks.snapshot()); return; }
        if(args[0].equals("late")) {
            var instrumentation=(java.lang.instrument.Instrumentation)java.lang.reflect.Proxy.newProxyInstance(
                ProbeHarness.class.getClassLoader(),new Class<?>[]{java.lang.instrument.Instrumentation.class},(proxy,method,values) -> {
                    if(method.getName().equals("getAllLoadedClasses")) return new Class<?>[]{
                        me.mrCookieSlime.Slimefun.Objects.SlimefunItem.abstractItems.AContainer.class};
                    throw new AssertionError("Late probe attempted "+method.getName());
                });
            try { RuntimeProbeAgent.premain(null,instrumentation); }
            catch(IllegalStateException expected) { System.err.println(expected.getMessage()); System.exit(8); }
            throw new AssertionError("Late activation accepted");
        }
        if(args[0].equals("reject")) {
            try { RuntimeProbeAgent.premain(null,null); }
            catch(IllegalArgumentException error) { System.err.println(error.getMessage()); System.exit(7); }
            throw new AssertionError("Unreviewed hash was accepted");
        }
        ProbeHooks.start("a".repeat(64),"b".repeat(64),"c".repeat(64));
        var directory=Path.of(args[0]);
        String name="me.mrCookieSlime.Slimefun.Objects.SlimefunItem.abstractItems.AContainer";
        var original=Files.readAllBytes(directory.resolve(name.replace('.','/')+".class"));
        byte[] bytes=RuntimeProbeAgent.instrument(name.replace('.','/'),original);
        class Loader extends ClassLoader {
            Class<?> loadFixture() { return defineClass(name,bytes,0,bytes.length); }
        }
        var type=new Loader().loadFixture();
        Object machine=type.getConstructor().newInstance();
        type.getMethod("register",int.class).invoke(machine,0);
        type.getMethod("register",int.class).invoke(machine,2);
        var objectRegister=type.getMethod("register",Object.class);
        objectRegister.invoke(machine,new Object[]{null});
        objectRegister.invoke(machine,new Object());
        objectRegister.invoke(machine,machine);
        try { objectRegister.invoke(machine,Boolean.FALSE); }
        catch(java.lang.reflect.InvocationTargetException expected) {
            if(!(expected.getCause() instanceof IllegalArgumentException)) throw expected;
        }
        var recipe=new me.mrCookieSlime.Slimefun.Objects.SlimefunItem.abstractItems.MachineRecipe();
        type.getMethod("registerRecipe",recipe.getClass()).invoke(machine,recipe);
        execution(directory);
        System.out.println(ProbeHooks.snapshot());
    }
}
