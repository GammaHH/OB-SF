import java.nio.file.*;
import org.bukkit.*;
import org.bukkit.block.Block;
import org.bukkit.entity.Player;
import org.bukkit.inventory.*;
import obsf.probe.*;
import io.github.thebusybiscuit.slimefun5.libraries.dough.scheduling.TaskQueue;
public class MachineExecutionHarness {
    private static boolean runDelayed(boolean expectFailure) throws Exception {
        var task=TaskQueue.pending.removeFirst();
        var error=new java.util.concurrent.atomic.AtomicReference<Throwable>();
        var thread=new Thread(() -> { try { task.run(); } catch(Throwable e) { error.set(e); } },"fixture-delayed-callback");
        thread.start(); thread.join();
        if(expectFailure && !(error.get() instanceof IllegalStateException)) throw new AssertionError("Original exception lost");
        if(!expectFailure && error.get()!=null) throw new AssertionError(error.get());
        return error.get()!=null;
    }
    public static void main(String[] args) throws Exception {
        var directory=Path.of(args[0]);
        ProbeHooks.start("a".repeat(64),"b".repeat(64),"c".repeat(64));
        class Loader extends ClassLoader {
            protected synchronized Class<?> loadClass(String name,boolean resolve) throws ClassNotFoundException {
                String internal=name.replace('.','/');
                boolean selected=name.startsWith("io.github.thebusybiscuit.slimefun5.implementation.items.") ||
                    name.equals("org.bukkit.plugin.SimplePluginManager") ||
                    name.startsWith("me.mrCookieSlime.Slimefun.Objects.SlimefunItem.abstractItems.AContainer");
                if(!selected) return super.loadClass(name,resolve);
                var loaded=findLoadedClass(name);
                if(loaded==null) try {
                    byte[] original=Files.readAllBytes(directory.resolve(internal+".class"));
                    byte[] bytes=name.contains("$")?original:RuntimeProbeAgent.instrument(internal,original,this);
                    loaded=defineClass(name,bytes,0,bytes.length);
                } catch(Exception error) { throw new ClassNotFoundException(name,error); }
                if(resolve) resolveClass(loaded); return loaded;
            }
        }
        var loader=new Loader();
        if(args.length>1 && args[1].equals("wrong-descriptors")) {
            RuntimeProbeAgent.instrument("io/github/thebusybiscuit/slimefun5/implementation/items/multiblocks/AutomatedPanningMachine",
                Files.readAllBytes(directory.resolve("WrongDeliveryOverloads.class")),loader);
            System.out.println(ProbeHooks.snapshot()); return;
        }
        var washerType=loader.loadClass("io.github.thebusybiscuit.slimefun5.implementation.items.electric.machines.ElectricDustWasher");
        var washer=washerType.getConstructor().newInstance();
        var input=new ItemStack(Material.STONE); input.setAmount(2);
        var electricBlock=new Block(new Inventory(input,null));
        if(args.length>1) {
            if(args[1].equals("context")) {
                washerType.getField("failTick").set(washer,true);
                try { washerType.getMethod("tick",Block.class).invoke(washer,electricBlock); throw new AssertionError("missing failure"); }
                catch(java.lang.reflect.InvocationTargetException error) {
                    if(!(error.getCause() instanceof IllegalStateException)||!error.getCause().getMessage().equals("original tick failure")) throw error;
                }
                var other=loader.loadClass("io.github.thebusybiscuit.slimefun5.implementation.items.electric.machines.UntrackedContainer");
                other.getMethod("tick",Block.class).invoke(other.getConstructor().newInstance(),electricBlock);
                washerType.getField("failTick").set(washer,false); washerType.getField("earlyReturn").set(washer,true);
                washerType.getMethod("tick",Block.class).invoke(washer,electricBlock);
                other.getMethod("tick",Block.class).invoke(other.getConstructor().newInstance(),electricBlock);
            } else {
                washerType.getField("idle").set(washer,true);
                for(int i=0;i<20000;i++) washerType.getMethod("tick",Block.class).invoke(washer,electricBlock);
                var second=washerType.getConstructor().newInstance(); washerType.getField("idle").set(second,true);
                washerType.getMethod("tick",Block.class).invoke(second,electricBlock);
                washerType.getField("charge").set(washer,0); washerType.getMethod("tick",Block.class).invoke(washer,electricBlock);
                washerType.getField("charge").set(washer,20); washerType.getField("idle").set(washer,false);
                washerType.getField("blocked").set(washer,true);
                input.setAmount(3); washerType.getMethod("tick",Block.class).invoke(washer,electricBlock);
                washerType.getField("blocked").set(washer,false);
                washerType.getMethod("tick",Block.class).invoke(washer,electricBlock);
                washerType.getMethod("tick",Block.class).invoke(washer,electricBlock);
            }
            System.out.println(ProbeHooks.snapshot()); return;
        }
        washerType.getMethod("tick",Block.class).invoke(washer,electricBlock);
        washerType.getMethod("tick",Block.class).invoke(washer,electricBlock);
        var panningType=loader.loadClass("io.github.thebusybiscuit.slimefun5.implementation.items.multiblocks.AutomatedPanningMachine");
        var panning=panningType.getConstructor().newInstance();
        var held=new ItemStack(Material.STONE); held.setAmount(8); var player=new Player(new Inventory(held));
        var target=new Block(new Inventory((ItemStack)null));
        var method=panningType.getMethod("onInteract",Player.class,Block.class);
        var dispatcher=loader.loadClass("org.bukkit.plugin.SimplePluginManager");
        var event=new org.bukkit.event.player.PlayerInteractEvent(target,() -> {
            try { method.invoke(panning,player,target); } catch(Exception error) { throw new RuntimeException(error); }
        });
        dispatcher.getMethod("callEvent",org.bukkit.event.Event.class).invoke(dispatcher.getConstructor().newInstance(),event);
        String pending=ProbeHooks.snapshot();
        runDelayed(false);
        panningType.getField("drop").set(panning,true); panningType.getField("nether").set(panning,true);
        method.invoke(panning,player,target); runDelayed(false);
        panningType.getField("drop").set(panning,false); panningType.getField("nether").set(panning,false);
        target.contents.reject=true; method.invoke(panning,player,target); runDelayed(false);
        target.contents.reject=false; target.contents.fail=true; method.invoke(panning,player,target);
        boolean exceptionPreserved=runDelayed(true);
        panningType.getField("rejectInput").set(panning,true); method.invoke(panning,player,target);
        panningType.getField("rejectInput").set(panning,false); panningType.getField("failHandler").set(panning,true);
        try { method.invoke(panning,player,target); throw new AssertionError("Handler exception lost"); }
        catch(java.lang.reflect.InvocationTargetException expected) { if(!(expected.getCause() instanceof IllegalStateException)) throw expected; }
        var gold=loader.loadClass("io.github.thebusybiscuit.slimefun5.implementation.items.tools.GoldPan");
        gold.getMethod("getRandomOutput").invoke(gold.getConstructor().newInstance());
        int selections=loader.loadClass("io.github.thebusybiscuit.slimefun5.implementation.items.tools.GoldPan").getField("selections").getInt(null);
        System.out.println("{\"pending\":"+pending+",\"completed\":"+ProbeHooks.snapshot()+
            ",\"heldAmount\":"+held.getAmount()+",\"selections\":"+selections+",\"exceptionPreserved\":"+exceptionPreserved+"}");
    }
}
