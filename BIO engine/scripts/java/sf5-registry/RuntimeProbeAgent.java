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
    private static final String ITEMS="io/github/thebusybiscuit/slimefun5/implementation/items/";
    private static final String PANNING=ITEMS+"multiblocks/AutomatedPanningMachine";
    private static final String DUST_WASHER=ITEMS+"electric/machines/ElectricDustWasher";
    private static final ClassDesc RUNNABLE=ClassDesc.of("java.lang.Runnable");
    private static final Set<String> TASK_QUEUES=Set.of("io/github/bakedlibs/dough/scheduling/TaskQueue",
        "io/github/thebusybiscuit/slimefun5/libraries/dough/scheduling/TaskQueue");
    private static final Set<String> EXECUTION_OWNERS=Set.of(ITEMS+"multiblocks/OreWasher",PANNING,DUST_WASHER,ITEMS+"tools/GoldPan");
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
            if(REGISTRATION_OWNERS.contains(name)||EXECUTION_OWNERS.contains(name)||name.equals("org/bukkit/plugin/SimplePluginManager")||
                name.equals("io/papermc/paper/plugin/manager/PaperPluginManagerImpl"))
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
                (name.equals(DUST_WASHER)&&m.equals("findNextRecipe")&&d.equals("(Lme/mrCookieSlime/Slimefun/api/inventory/BlockMenu;)Lme/mrCookieSlime/Slimefun/Objects/SlimefunItem/abstractItems/MachineRecipe;")) ||
                (name.equals(PANNING)&&(m.equals("onInteract")&&d.equals("(Lorg/bukkit/entity/Player;Lorg/bukkit/block/Block;)V")||m.startsWith("lambda$onInteract$"))) ||
                (name.equals(ITEMS+"tools/GoldPan")&&m.equals("getRandomOutput")&&d.equals("()Lorg/bukkit/inventory/ItemStack;")) ||
                (name.endsWith("/OreWasher")&&(m.equals("onInteract")&&d.equals("(Lorg/bukkit/entity/Player;Lorg/bukkit/block/Block;)V") ||
                    m.equals("getRandomDust")&&d.equals("()Lorg/bukkit/inventory/ItemStack;"))) ||
                ((name.endsWith("/SimplePluginManager")||name.endsWith("/PaperPluginManagerImpl")) &&
                    m.equals("callEvent")&&d.equals("(Lorg/bukkit/event/Event;)V"));
            if(!selected) { builder.with(element); return; }
            ProbeHooks.emit("method-instrumented","Instrumentation",Map.of("className",name,"method",m,"descriptor",d));
            boolean register=m.equals("register"), recipe=m.equals("registerRecipe"), dispatcher=m.equals("callEvent");
            builder.transformMethod(method,MethodTransform.transformingCode(new CodeTransform() {
                int line=-1;
                Label tickStart, tickEnd, tickHandler;
                public void atStart(CodeBuilder b) {
                    if(m.equals("tick")) { tickStart=b.newLabel(); tickEnd=b.newLabel(); tickHandler=b.newLabel(); b.labelBinding(tickStart); }
                    if(register) lifecycle(b,"register-enter",name+"."+m);
                    else if(dispatcher) dispatch(b,"interaction-before");
                    else if(!recipe && m.equals("tick")) execution(b,"execution-before");
                    else if(name.equals(PANNING)&&m.equals("onInteract")) panning(b,"panning-handler-enter");
                    else if(m.equals("onInteract")) washer(b,"execution-before");
                }
                public void atEnd(CodeBuilder b) {
                    if(tickStart!=null) {
                        b.labelBinding(tickEnd).labelBinding(tickHandler);
                        b.aload(0).aload(1).invokestatic(HOOKS,"executionAbrupt",MethodTypeDesc.of(CD_void,CD_Object,CD_Object));
                        b.athrow(); b.exceptionCatchAll(tickStart,tickEnd,tickHandler);
                    }
                }
                private void dispatch(CodeBuilder b,String point) {
                    b.aload(1).ldc(point).invokestatic(HOOKS,"dispatch",MethodTypeDesc.of(CD_void,CD_Object,CD_String));
                }
                private void panning(CodeBuilder b,String point) {
                    b.aload(0).aload(1).aload(2).ldc(point).invokestatic(HOOKS,"panning",
                        MethodTypeDesc.of(CD_void,CD_Object,CD_Object,CD_Object,CD_String));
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
                    boolean panningBody=name.equals(PANNING)&&m.startsWith("lambda$onInteract$");
                    boolean inventoryDelivery=panningBody && instruction instanceof InvokeInstruction invoke &&
                        invoke.owner().asInternalName().equals("org/bukkit/inventory/Inventory")&&invoke.name().equalsString("addItem")&&
                        invoke.type().equalsString("([Lorg/bukkit/inventory/ItemStack;)Ljava/util/HashMap;");
                    boolean worldDelivery=panningBody && instruction instanceof InvokeInstruction invoke &&
                        invoke.owner().asInternalName().equals("org/bukkit/World")&&invoke.name().equalsString("dropItemNaturally")&&
                        invoke.type().equalsString("(Lorg/bukkit/Location;Lorg/bukkit/inventory/ItemStack;)Lorg/bukkit/entity/Item;");
                    if(name.equals(PANNING)&&m.equals("onInteract")&&instruction instanceof InvokeInstruction invoke && invoke.name().equalsString("thenRun"))
                        ProbeHooks.emit("callsite-seen","Instrumentation",Map.of("className",name,"method",m,
                            "owner",invoke.owner().asInternalName(),"descriptor",invoke.type().stringValue(),"line",line));
                    if(name.equals(PANNING)&&m.equals("onInteract")&&instruction instanceof InvokeInstruction invoke &&
                        TASK_QUEUES.contains(invoke.owner().asInternalName())&&
                        invoke.name().equalsString("thenRun")&&invoke.type().stringValue().equals("(ILjava/lang/Runnable;)L"+invoke.owner().asInternalName()+";")) {
                        b.aload(0).invokestatic(HOOKS,"panningCallback",MethodTypeDesc.of(RUNNABLE,RUNNABLE,CD_Object));
                        ProbeHooks.emit("callsite-instrumented","Instrumentation",Map.of("className",name,"method",m,
                            "target","TaskQueue.thenRun","line",line));
                    }
                    if(inventoryDelivery) {
                        b.dup2().invokestatic(HOOKS,"inventoryDeliveryBefore",MethodTypeDesc.of(CD_void,CD_Object,CD_Object));
                        ProbeHooks.emit("callsite-instrumented","Instrumentation",Map.of("className",name,"method",m,"target","Inventory.addItem","line",line));
                    }
                    if(worldDelivery) {
                        b.dup2().invokestatic(HOOKS,"worldDeliveryBefore",MethodTypeDesc.of(CD_void,CD_Object,CD_Object));
                        ProbeHooks.emit("callsite-instrumented","Instrumentation",Map.of("className",name,"method",m,"target","World.dropItemNaturally","line",line));
                    }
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
                        else if(name.equals(PANNING)&&m.equals("onInteract")) panning(b,"panning-handler-return");
                        else if(m.equals("onInteract")) washer(b,"execution-after");
                        else if(m.equals("getRandomDust")||m.equals("getRandomOutput")) b.dup().aload(0).invokestatic(HOOKS,"randomResult",MethodTypeDesc.of(CD_void,CD_Object,CD_Object));
                        else if(name.equals(DUST_WASHER)&&m.equals("findNextRecipe")) b.dup().aload(0).invokestatic(HOOKS,"dynamicRecipe",MethodTypeDesc.of(CD_void,CD_Object,CD_Object));
                    }
                    b.with(instruction);
                    if(name.equals(PANNING)&&m.equals("onInteract")&&instruction instanceof InvokeInstruction invoke &&
                        invoke.name().equalsString("getOutput")&&invoke.owner().asInternalName().equals("io/github/thebusybiscuit/slimefun5/api/events/MultiBlockCraftEvent")&&
                        invoke.type().equalsString("()Lorg/bukkit/inventory/ItemStack;")) {
                        b.dup().invokestatic(HOOKS,"panningSelected",MethodTypeDesc.of(CD_void,CD_Object));
                        ProbeHooks.emit("callsite-instrumented","Instrumentation",Map.of("className",name,"method",m,"target","MultiBlockCraftEvent.getOutput","line",line));
                    }
                    if(inventoryDelivery) b.dup().invokestatic(HOOKS,"inventoryDeliveryAfter",MethodTypeDesc.of(CD_void,CD_Object));
                    if(worldDelivery) b.dup().invokestatic(HOOKS,"worldDeliveryAfter",MethodTypeDesc.of(CD_void,CD_Object));
                    if(randomCall) b.dup().aload(0).ldc("random-index-observation").invokestatic(HOOKS,"randomInt",
                        MethodTypeDesc.of(CD_void,CD_int,CD_Object,CD_String));
                    if(superCall) lifecycle(b,"super-return",name+"."+m);
                }
            }));
        });
    }
    @Override public byte[] transform(Module module,ClassLoader loader,String name,Class<?> redefined,
        ProtectionDomain domain,byte[] bytes) {
        boolean sf=name!=null && (REGISTRATION_OWNERS.contains(name)||EXECUTION_OWNERS.contains(name));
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
