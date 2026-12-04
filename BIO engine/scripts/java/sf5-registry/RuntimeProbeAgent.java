package obsf.probe;

import java.lang.classfile.*;
import java.lang.classfile.instruction.*;
import java.lang.constant.*;
import java.lang.instrument.*;
import java.nio.file.*;
import java.security.ProtectionDomain;
import java.util.*;
import static java.lang.constant.ConstantDescs.*;

public final class RuntimeProbeAgent implements ClassFileTransformer {
    private static final ClassDesc HOOKS=ClassDesc.of("obsf.probe.ProbeHooks");
    private static final String CONTAINER="me/mrCookieSlime/Slimefun/Objects/SlimefunItem/abstractItems/AContainer";
    private static final String GENERATOR="me/mrCookieSlime/Slimefun/Objects/SlimefunItem/abstractItems/AGenerator";
    private static final Set<String> REGISTRATION_OWNERS=Set.of(CONTAINER,GENERATOR,
        "io/github/thebusybiscuit/slimefun5/implementation/items/LimitedUseItem",
        "io/github/thebusybiscuit/slimefun5/implementation/items/geo/GEOMiner",
        "io/github/thebusybiscuit/slimefun5/implementation/items/autocrafters/AbstractAutoCrafter",
        "io/github/thebusybiscuit/slimefun5/api/items/SlimefunItem");
    private static final Set<String> HASHES=Set.of("f55657a8f6158957f301ff925c9f2481eef7d871712fbbbaa2687be29371b914",
        "5dca3ca6f1bc4995ed1518a8caf22da73280e6dd8ff3b4ed0ff345d4b45ff261",
        "ba24c1eb2a5b148c4387457fa4dcfc710e48b0a9281cf5868715a3fa8807c4fc");
    public static void premain(String arguments, Instrumentation instrumentation) throws Exception {
        String expected=System.getProperty("obsf.probe.sf5-sha256","");
        if(!HASHES.contains(expected)) throw new IllegalArgumentException("Set obsf.probe.sf5-sha256 to a reviewed SF5 JAR hash");
        for(var loaded:instrumentation.getAllLoadedClasses()) {
            String name=loaded.getName().replace('.','/');
            if(REGISTRATION_OWNERS.contains(name)||name.equals("org/bukkit/plugin/SimplePluginManager"))
                throw new IllegalStateException("Probe must start before target class loading: "+name);
        }
        var own=Path.of(RuntimeProbeAgent.class.getProtectionDomain().getCodeSource().getLocation().toURI());
        ProbeHooks.start(ProbeHooks.hash(Files.readAllBytes(own)),expected,
            ProbeHooks.hash(Files.readAllBytes(own.resolveSibling("probe-hooks.jar"))));
        System.setProperty("obsf.probe.active","true");
        instrumentation.addTransformer(new RuntimeProbeAgent());
    }
    private static void lifecycle(CodeBuilder b,String point,String method) {
        b.aload(0).ldc(point).ldc(method).invokestatic(HOOKS,"lifecycle",MethodTypeDesc.of(CD_void,CD_Object,CD_String,CD_String));
    }
    private static void execution(CodeBuilder b,String point) {
        b.aload(0).aload(1).ldc(point).invokestatic(HOOKS,"execution",MethodTypeDesc.of(CD_void,CD_Object,CD_Object,CD_String));
    }
    private static void washer(CodeBuilder b,String point) {
        b.aload(0).aload(2).ldc(point).invokestatic(HOOKS,"execution",MethodTypeDesc.of(CD_void,CD_Object,CD_Object,CD_String));
    }
    public static byte[] instrument(String name, byte[] bytes) {
        return instrument(name,bytes,Thread.currentThread().getContextClassLoader());
    }
    public static byte[] instrument(String name, byte[] bytes,ClassLoader loader) {
        var resolver=ClassHierarchyResolver.ofResourceParsing(loader==null?ClassLoader.getPlatformClassLoader():loader);
        var cf=ClassFile.of(ClassFile.ClassHierarchyResolverOption.of(resolver)); var model=cf.parse(bytes);
        return cf.transformClass(model,(builder,element) -> {
            if(!(element instanceof MethodModel method)) { builder.with(element); return; }
            String m=method.methodName().stringValue(); String d=method.methodType().stringValue();
            boolean selected=(REGISTRATION_OWNERS.contains(name) && m.equals("register") && d.endsWith(")V")) ||
                (name.equals(CONTAINER)&&m.equals("registerRecipe")&&d.equals("(Lme/mrCookieSlime/Slimefun/Objects/SlimefunItem/abstractItems/MachineRecipe;)V")) ||
                (name.equals(CONTAINER)&&m.equals("tick")&&d.equals("(Lorg/bukkit/block/Block;)V")) ||
                (name.endsWith("/OreWasher")&&(m.equals("onInteract")&&d.equals("(Lorg/bukkit/entity/Player;Lorg/bukkit/block/Block;)V") ||
                    m.equals("getRandomDust")&&d.equals("()Lorg/bukkit/inventory/ItemStack;"))) ||
                ((name.endsWith("/SimplePluginManager")||name.endsWith("/PaperPluginManagerImpl")) &&
                    m.equals("callEvent")&&d.equals("(Lorg/bukkit/event/Event;)V"));
            if(!selected) { builder.with(element); return; }
            ProbeHooks.emit("method-instrumented","Instrumentation",Map.of("className",name,"method",m,"descriptor",d));
            boolean register=m.equals("register"), recipe=m.equals("registerRecipe"), dispatcher=m.equals("callEvent");
            builder.transformMethod(method,MethodTransform.transformingCode(new CodeTransform() {
                int line=-1;
                public void atStart(CodeBuilder b) {
                    if(register) lifecycle(b,"register-enter",name+"."+m);
                    else if(dispatcher) dispatch(b,"interaction-before");
                    else if(!recipe && m.equals("tick")) execution(b,"execution-before");
                    else if(m.equals("onInteract")) washer(b,"execution-before");
                }
                private void dispatch(CodeBuilder b,String point) {
                    b.aload(1).ldc(point).invokestatic(HOOKS,"dispatch",MethodTypeDesc.of(CD_void,CD_Object,CD_String));
                }
                public void accept(CodeBuilder b,CodeElement instruction) {
                    if(instruction instanceof java.lang.classfile.instruction.LineNumber number) line=number.line();
                    if(register && instruction instanceof BranchInstruction branch) {
                        String op=branch.opcode().name();
                        boolean reference=Set.of("IFNULL","IFNONNULL","IF_ACMPEQ","IF_ACMPNE").contains(op);
                        if(Set.of("IFNULL","IFNONNULL").contains(op)) b.dup().aconst_null();
                        else if(op.startsWith("IF_ACMP")) b.dup2();
                        else if(Set.of("IFEQ","IFNE","IFLT","IFGE","IFGT","IFLE").contains(op)) b.dup().iconst_0();
                        else if(op.startsWith("IF_ICMP")) b.dup2(); else { b.with(instruction); return; }
                        b.aload(0).ldc(op).ldc(line).invokestatic(HOOKS,reference?"referenceCompare":"compare",
                            MethodTypeDesc.of(CD_void,reference?CD_Object:CD_int,reference?CD_Object:CD_int,CD_Object,CD_String,CD_int));
                    }
                    boolean superCall=register && instruction instanceof InvokeInstruction invoke &&
                        invoke.opcode()==Opcode.INVOKESPECIAL && invoke.name().equalsString("register");
                    boolean randomCall=m.equals("getRandomDust") && instruction instanceof InvokeInstruction invoke &&
                        invoke.owner().asInternalName().equals("java/util/concurrent/ThreadLocalRandom") &&
                        invoke.name().equalsString("nextInt") && invoke.type().equalsString("(I)I");
                    if(randomCall) b.dup().aload(0).ldc("random-bound-observation").invokestatic(HOOKS,"randomInt",
                        MethodTypeDesc.of(CD_void,CD_int,CD_Object,CD_String));
                    if(superCall) lifecycle(b,"super-enter",name+"."+m);
                    if(register && instruction instanceof Instruction op && op.opcode()==Opcode.ATHROW)
                        lifecycle(b,"register-throw",name+"."+m);
                    if(instruction instanceof ReturnInstruction) {
                        if(register) lifecycle(b,"register-return",name+"."+m);
                        else if(recipe) b.aload(0).aload(1).invokestatic(HOOKS,"registered",MethodTypeDesc.of(CD_void,CD_Object,CD_Object));
                        else if(dispatcher) dispatch(b,"interaction-after");
                        else if(m.equals("tick")) execution(b,"execution-after");
                        else if(m.equals("onInteract")) washer(b,"execution-after");
                        else if(m.equals("getRandomDust")) b.dup().aload(0).invokestatic(HOOKS,"randomResult",MethodTypeDesc.of(CD_void,CD_Object,CD_Object));
                    }
                    b.with(instruction);
                    if(randomCall) b.dup().aload(0).ldc("random-index-observation").invokestatic(HOOKS,"randomInt",
                        MethodTypeDesc.of(CD_void,CD_int,CD_Object,CD_String));
                    if(superCall) lifecycle(b,"super-return",name+"."+m);
                }
            }));
        });
    }
    @Override public byte[] transform(Module module,ClassLoader loader,String name,Class<?> redefined,
        ProtectionDomain domain,byte[] bytes) {
        boolean sf=name!=null && (REGISTRATION_OWNERS.contains(name)||name.equals("io/github/thebusybiscuit/slimefun5/implementation/items/multiblocks/OreWasher"));
        boolean dispatcher=name!=null && (name.equals("org/bukkit/plugin/SimplePluginManager")||
            name.equals("io/papermc/paper/plugin/manager/PaperPluginManagerImpl"));
        if(!sf && !dispatcher) return null;
        try {
            if(sf) {
                var path=Path.of(domain.getCodeSource().getLocation().toURI());
                if(!ProbeHooks.hash(Files.readAllBytes(path)).equals(System.getProperty("obsf.probe.sf5-sha256")))
                    throw new IllegalStateException("Unreviewed SF5 class origin: "+name);
                ProbeHooks.sourceLoader(loader);
            }
            byte[] result=instrument(name,bytes,loader);
            ProbeHooks.transformed(name,ProbeHooks.hash(bytes),ProbeHooks.hash(result)); return result;
        } catch(Throwable error) { ProbeHooks.failure("transform:"+name,error); return null; }
    }
}
