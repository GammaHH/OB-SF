package obsf.probe;
import java.lang.classfile.*;
import java.nio.file.*;
import java.util.*;
import java.util.zip.ZipFile;
public final class ProbePreflight {
    public static void main(String[] args) throws Exception {
        var owners=List.of(
            "me/mrCookieSlime/Slimefun/Objects/SlimefunItem/abstractItems/AContainer",
            "me/mrCookieSlime/Slimefun/Objects/SlimefunItem/abstractItems/AGenerator",
            "io/github/thebusybiscuit/slimefun5/implementation/items/LimitedUseItem",
            "io/github/thebusybiscuit/slimefun5/implementation/items/geo/GEOMiner",
            "io/github/thebusybiscuit/slimefun5/implementation/items/autocrafters/AbstractAutoCrafter",
            "io/github/thebusybiscuit/slimefun5/api/items/SlimefunItem",
            "io/github/thebusybiscuit/slimefun5/implementation/items/multiblocks/OreWasher",
            "io/github/thebusybiscuit/slimefun5/implementation/items/electric/machines/ElectricDustWasher",
            "io/github/thebusybiscuit/slimefun5/implementation/items/multiblocks/AutomatedPanningMachine",
            "io/github/thebusybiscuit/slimefun5/implementation/items/tools/GoldPan");
        var resolver=ClassHierarchyResolver.ofResourceParsing(ClassLoader.getSystemClassLoader());
        var cf=ClassFile.of(ClassFile.ClassHierarchyResolverOption.of(resolver));
        var results=new ArrayList<Object>();
        try(var zip=new ZipFile(args[0])) {
            for(var owner:owners) {
                byte[] original;
                try(var stream=zip.getInputStream(zip.getEntry(owner+".class"))) { original=stream.readAllBytes(); }
                var transformed=RuntimeProbeAgent.instrument(owner,original);
                var failures=cf.verify(transformed);
                if(!failures.isEmpty()) throw new IllegalStateException(owner+": "+failures);
                String requiredMethod=owner.endsWith("/ElectricDustWasher")?"findNextRecipe":
                    owner.endsWith("/GoldPan")?"getRandomOutput":owner.endsWith("/AContainer")?"tick":
                        owner.endsWith("/OreWasher")||owner.endsWith("/AutomatedPanningMachine")?"onInteract":null;
                String descriptor=owner.endsWith("/ElectricDustWasher")?
                    "(Lme/mrCookieSlime/Slimefun/api/inventory/BlockMenu;)Lme/mrCookieSlime/Slimefun/Objects/SlimefunItem/abstractItems/MachineRecipe;":
                    owner.endsWith("/GoldPan")?"()Lorg/bukkit/inventory/ItemStack;":owner.endsWith("/AContainer")?
                        "(Lorg/bukkit/block/Block;)V":"(Lorg/bukkit/entity/Player;Lorg/bukkit/block/Block;)V";
                if(requiredMethod!=null&&!ProbeHooks.observedMethod(owner,requiredMethod,descriptor))
                    throw new IllegalStateException("Missing execution method: "+owner+"."+requiredMethod+descriptor);
                if(owner.endsWith("/AutomatedPanningMachine")) for(String target:List.of("TaskQueue.thenRun",
                    "MultiBlockCraftEvent.getOutput","Inventory.addItem","World.dropItemNaturally"))
                    if(!ProbeHooks.observedCallsite(owner,target)) throw new IllegalStateException("Missing panning callsite: "+target+" "+ProbeHooks.snapshot());
                results.add(Map.of("className",owner,"originalSha256",ProbeHooks.hash(original),
                    "transformedSha256",ProbeHooks.hash(transformed),"verificationErrors",failures.size()));
            }
        }
        System.out.println(ProbeHooks.json(results));
    }
}
