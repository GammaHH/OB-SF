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
            "io/github/thebusybiscuit/slimefun5/implementation/items/multiblocks/OreWasher");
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
                results.add(Map.of("className",owner,"originalSha256",ProbeHooks.hash(original),
                    "transformedSha256",ProbeHooks.hash(transformed),"verificationErrors",failures.size()));
            }
        }
        System.out.println(ProbeHooks.json(results));
    }
}
