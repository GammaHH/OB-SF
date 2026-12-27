import java.lang.classfile.*;
import java.lang.classfile.instruction.*;
import java.lang.constant.*;
import java.util.*;
import java.util.zip.*;
import java.security.*;
import java.io.*;
import static java.lang.constant.ConstantDescs.*;

final class Core {
    record Adapter(String jar,String version,String sha,String owner,String method,String descriptor,int returns,String extraction){}
    static String hash(byte[] b)throws Exception{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(b));}
    static byte[] extract(byte[] jar,Adapter a)throws Exception{
        if(!a.jar.equals(hash(jar)))throw new IllegalArgumentException("artifact");
        byte[] result=null;
        boolean version=false;
        try(var z=new ZipInputStream(new ByteArrayInputStream(jar))){
            for(ZipEntry e;(e=z.getNextEntry())!=null;){
                if(e.getName().equals(a.owner+".class"))result=z.readAllBytes();
                if(e.getName().equals("plugin.yml")){
                    var versions=new String(z.readAllBytes(),java.nio.charset.StandardCharsets.UTF_8).lines().filter(line->line.startsWith("version:")).toList();
                    version=versions.equals(List.of("version: "+a.version));
                }
            }
        }
        if(!version)throw new IllegalArgumentException("version");
        if(result==null)throw new IllegalArgumentException("owner");
        return result;
    }
    private static final Set<Adapter> ENABLED=Set.of();
    static byte[] forRuntime(byte[] jar,Adapter a)throws Exception{
        if(!ENABLED.contains(a))throw new IllegalArgumentException("disabled");
        return research(extract(jar,a),a);
    }
    static byte[] research(byte[] bytes,Adapter... adapters)throws Exception{
        if(adapters.length==0)throw new IllegalArgumentException("empty");
        var result=bytes;
        for(var a:adapters){
            if(!hash(bytes).equals(a.sha))throw new IllegalArgumentException("class");
            result=apply(result,a);
        }
        return result;
    }
    private static byte[] apply(byte[] bytes,Adapter a)throws Exception{
        var cf=ClassFile.of(ClassFile.ClassHierarchyResolverOption.of(ClassHierarchyResolver.ofResourceParsing(ClassLoader.getSystemClassLoader())));
        var model=cf.parse(bytes);
        if(!model.thisClass().asInternalName().equals(a.owner))throw new IllegalArgumentException("owner");
        if(!a.extraction.equals("INSTANCE_EXIT"))throw new IllegalArgumentException("mode");
        int[] hits={0,0};
        var result=cf.transformClass(model,(b,e)->{
            if(e instanceof MethodModel m && m.methodName().equalsString(a.method)&&m.methodType().equalsString(a.descriptor)&&!m.flags().has(java.lang.reflect.AccessFlag.STATIC)){
                hits[0]++;
                b.transformMethod(m,MethodTransform.transformingCode(new CodeTransform(){
                    Label start;
                    public void atStart(CodeBuilder c){start=c.newBoundLabel();}
                    void emit(CodeBuilder c,int mode){
                        c.aload(0).ldc(a.owner+"."+a.method+a.descriptor).ldc(mode)
                         .invokestatic(ClassDesc.of("Collector"),"observe",MethodTypeDesc.ofDescriptor("(Ljava/lang/Object;Ljava/lang/String;I)V"));
                    }
                    public void accept(CodeBuilder c,CodeElement part){
                        if(part instanceof ReturnInstruction){hits[1]++;emit(c,0);}
                        c.with(part);
                    }
                    public void atEnd(CodeBuilder c){
                        var end=c.newBoundLabel();
                        c.exceptionCatchAll(start,end,end);
                        emit(c,1);
                        c.athrow();
                    }
                }));
            }else b.with(e);
        });
        if(hits[0]!=1)throw new IllegalArgumentException("method");
        if(hits[1]!=a.returns)throw new IllegalArgumentException("sites");
        var errors=cf.verify(result);
        if(!errors.isEmpty())throw new IllegalStateException(errors.toString());
        return result;
    }
}



