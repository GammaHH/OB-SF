package obsf.discovery;

import java.io.*;
import java.nio.file.*;
import java.security.*;
import java.util.*;
import com.google.gson.Gson;

// Called exclusively on the writer thread. Hash file bytes, never record config contents.
final class Evidence {
    static final List<String> PLUGINS=List.of("Slimefun","ExoticGarden","Supreme","Networks","InfinityExpansion","DynaTech");
    static final List<String> JARS=List.of("Slimefun-5.0.0-UNOFFICIAL.jar","ExoticGarden-1.7.3.7.jar",
        "Supreme-1.0.5.jar","Networks-1.0.2.9.jar","InfinityExpansion-1.1.3.10.jar","DynaTech-1.0.3.9.jar","PassiveDiscovery.jar");
    static String hex(byte[] data){return HexFormat.of().formatHex(data);}
    static MessageDigest digest() throws NoSuchAlgorithmException {return MessageDigest.getInstance("SHA-256");}
    static Map<String,String> sources(Path root) throws Exception {
        if(root==null) return Map.of("fixture","synthetic");
        var names=new ArrayList<>(JARS);
        for(String name:PLUGINS) names.add(name+"/config.yml");
        names.add("Slimefun/Items.yml");
        var result=new TreeMap<String,String>();
        for(var name:names) {
            Path p=root.resolve(name);
            if(!Files.isRegularFile(p,LinkOption.NOFOLLOW_LINKS)||Files.size(p)>128L*1024*1024) throw new IOException(name);
            var md=digest();
            try(var in=new DigestInputStream(Files.newInputStream(p),md)){in.transferTo(OutputStream.nullOutputStream());}
            result.put(name,hex(md.digest()));
        }
        return result;
    }
    private final MessageDigest md=digest();
    private final List<String> chain=new ArrayList<>();
    private int count;
    Evidence() throws Exception {}
    void update(byte[] line) {
        md.update(line);
        if(++count%128==0) seal();
    }
    private void seal() {
        byte[] sum=md.digest();
        chain.add(hex(sum));
        md.update(sum);
    }
    void finish(Path file,String session,Map<String,String> before,Path root) throws Exception {
        if(count%128!=0) seal();
        if(!before.equals(sources(root))) throw new IOException("Source drift");
        var receipt=Map.of("schema",2,"session",session,"sources",before,"lines",count,"segments",chain);
        Files.writeString(Path.of(file+".seal.json"),new Gson().toJson(receipt),StandardOpenOption.CREATE_NEW);
    }
}
