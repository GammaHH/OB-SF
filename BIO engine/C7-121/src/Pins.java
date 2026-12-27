import java.io.*;
import java.nio.file.*;
import java.util.*;
import java.util.zip.*;
import java.security.*;
import java.lang.classfile.*;
import java.lang.classfile.instruction.*;

final class Pins {
    static final ClassFile CF=ClassFile.of();
    static final String IE="52e426a6297aabcc019c23a1e05ae7477edd12cfb112da7c03d2688a9b3c121b";
    static final String SF="ba24c1eb2a5b148c4387457fa4dcfc710e48b0a9281cf5868715a3fa8807c4fc";
    static String hash(byte[] b) throws Exception {
        return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(b));
    }
    static void require(boolean ok,String reason){if(!ok)throw new IllegalArgumentException(reason);}
    static Map<String,byte[]> originals(Path directory)throws Exception{
        var result=new TreeMap<String,byte[]>();
        for(String name:List.of("InfinityExpansion-1.1.3.10.jar","Slimefun-5.0.0-UNOFFICIAL.jar")){
            byte[] bytes=Files.readAllBytes(directory.resolve(name));
            String pin=name.startsWith("Infinity")?IE:SF;
            require(hash(bytes).equals(pin),"artifact");
            System.out.println(name+" "+pin);
            try(var z=new ZipInputStream(new ByteArrayInputStream(bytes))){
                for(ZipEntry e;(e=z.getNextEntry())!=null;){
                    if(!e.getName().matches(".*/(AbstractMachineBlock|MachineBlock|EnergyNetComponent|TickerTask|BlockStorage|EnergyNet)\\.class"))continue;
                    var b=z.readAllBytes();
                    String key=e.getName().replaceFirst(".*/","").replace(".class","");
                    require(result.putIfAbsent(key,b)==null,"duplicate");
                    require((CF.parse(b).thisClass().asInternalName()+".class").equals(e.getName()),"owner");
                }
            }
        }
        require(result.size()==6,"classes");
        return result;
    }
    static final Map<String,List<Integer>> sites=Map.of(
        "AbstractMachineBlock.tick",List.of(12,19,33,39,42,54,57),
        "MachineBlock.process",List.of(0,12,60,86,114,136,156,176),
        "EnergyNetComponent.setCharge",List.of(46,57),
        "EnergyNetComponent.addCharge",List.of(65),
        "EnergyNetComponent.removeCharge",List.of(64),
        "EnergyNet.tick",List.of(60,259,283,334),
        "TickerTask.tickLocation",List.of(80,132));
    static String sig(InvokeInstruction i){
        return i.owner().asInternalName()+"."+i.name().stringValue()+i.type().stringValue();
    }
    static String describe(CodeModel code,Instruction i){
        return i.opcode()+" "+(i instanceof InvokeInstruction v?sig(v):i instanceof BranchInstruction b?((java.lang.classfile.attribute.CodeAttribute)code).labelToBci(b.target()):"");
    }
    public static void main(String[] args)throws Exception{
        for(var e:originals(Path.of(args[0])).entrySet()){
            for(var m:CF.parse(e.getValue()).methods()){
                String k=e.getKey()+"."+m.methodName().stringValue();
                if(!sites.containsKey(k)&&!k.matches("EnergyNetComponent.getCharge|BlockStorage.(addBlockInfo|setBlockInfo|moveLocationInfoUnsafely|deleteLocationInfoUnsafely)|TickerTask.queueDelete"))continue;
                System.out.println(k+m.methodType().stringValue());
                if(m.code().isEmpty())continue;
                var code=m.code().get();
                if(k.startsWith("EnergyNetComponent."))for(var h:code.exceptionHandlers())System.out.println("catch "+((java.lang.classfile.attribute.CodeAttribute)code).labelToBci(h.handler()));
                int pc=0;
                for(var element:code)if(element instanceof Instruction i){
                    if(k.startsWith("BlockStorage")&&(pc==0||i instanceof InvokeInstruction v&&v.name().equalsString("setBlockInfo"))||sites.getOrDefault(k,List.of()).contains(pc)) System.out.println(pc+" "+describe(code,i));
                    pc+=i.sizeInBytes();
                }
            }
        }
    }
}
