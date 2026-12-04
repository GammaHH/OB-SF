import java.nio.file.*;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.*;
import java.util.function.Function;

public final class ProbeBundle {
    public static Path write(Path directory,String suffix,String registry,String instrumentation,
        Map<String,Object> metadata,Function<Object,String> encode) throws Exception {
        if(!suffix.matches("[A-Za-z0-9_.-]+")) throw new IllegalArgumentException("Unsafe bundle suffix");
        Path bundle=directory.resolve("bundle-"+suffix); Files.createDirectory(bundle);
        Files.writeString(bundle.resolve("registry.json"),registry,StandardOpenOption.CREATE_NEW);
        Files.writeString(bundle.resolve("instrumentation.json"),instrumentation+"\n",StandardOpenOption.CREATE_NEW);
        var files=new ArrayList<Object>();
        for(String name:List.of("registry.json","instrumentation.json")) {
            byte[] bytes=Files.readAllBytes(bundle.resolve(name));
            files.add(Map.of("path",name,"bytes",bytes.length,"sha256",
                HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes))));
        }
        var manifest=new LinkedHashMap<String,Object>(metadata);
        manifest.put("schemaVersion",1); manifest.put("bundle","SF5 Runtime Probe V1");
        manifest.put("capturedAt",Instant.now().toString()); manifest.put("files",files);
        Files.writeString(bundle.resolve("manifest.json"),encode.apply(manifest)+"\n",StandardOpenOption.CREATE_NEW);
        return bundle;
    }
}
