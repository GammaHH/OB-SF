package obsf.probe;

import java.lang.reflect.*;
import java.nio.file.*;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.*;

public final class ProbeHooks {
    private static final List<Map<String,Object>> events = new ArrayList<>();
    private static final ThreadLocal<String> interaction = new ThreadLocal<>();
    private record Execution(Object machine,Object block,Object player,String id,String interactionId,String callbackId) {}
    private static final ThreadLocal<Execution> executionContext = new ThreadLocal<>();
    private static final ThreadLocal<Map<String,Object>> deliveryContext = new ThreadLocal<>();
    private static final ThreadLocal<List<Map<String,Object>>> tickEvents = new ThreadLocal<>();
    private static final Map<Object,Map<String,Map<String,Object>>> tickStates = new IdentityHashMap<>();
    private static final Map<Object,String> operationIds = new IdentityHashMap<>();
    private static final ThreadLocal<Integer> dispatchDepth = ThreadLocal.withInitial(() -> 0);
    private static final Map<String,Object> metadata = new LinkedHashMap<>();
    private static Set<String> lifecycleTargets;
    private static final Map<String,Integer> excludedEvents = new LinkedHashMap<>();
    private static final Set<String> LIFECYCLE = Set.of("register-enter","register-return","register-throw",
        "super-enter","super-return","guard-branch");
    private static long sequence;
    private static boolean truncated;
    private static int failures;
    private static volatile ClassLoader sfLoader;
    private static volatile boolean serverReady;
    private static volatile boolean startupSealed;

    public static void sourceLoader(ClassLoader loader) { sfLoader=loader; }
    public static void serverReady() { serverReady=true; }
    public static synchronized void sealStartup() {
        if(!startupSealed) { startupSealed=true; emit("startup-window-sealed","Instrumentation",Map.of()); }
    }

    public static synchronized void start(String agentHash, String sf5Hash, String hooksHash) {
        String configured=System.getProperty("obsf.probe.lifecycle-targets","");
        if(!configured.isEmpty()) {
            if(!configured.matches("[A-Z0-9_]+(,[A-Z0-9_]+)*")) throw new IllegalArgumentException("Invalid lifecycle targets");
            var ids=List.of(configured.split(","));
            lifecycleTargets=Set.copyOf(ids);
            if(lifecycleTargets.size()!=ids.size()) throw new IllegalArgumentException("Duplicate lifecycle targets");
            metadata.put("collectionPolicy",Map.of("name","conditional-targets-v1","lifecycleTargets",ids,"eventLimit",50000));
        }
        metadata.put("schemaVersion",1); metadata.put("sessionId",UUID.randomUUID().toString());
        metadata.put("startedAt",Instant.now().toString()); metadata.put("instrumentationSha256",agentHash);
        metadata.put("jarSha256",sf5Hash); metadata.put("javaVersion",System.getProperty("java.version"));
        metadata.put("hooksSha256",hooksHash);
        metadata.put("sourceCommit","3d284a62778991708f69274e4830c464e4aa8589");
        metadata.put("executionCoverageVersion",1);
        metadata.put("tickCompressionPolicy","consecutive-identical-no-progress-v1");
        emit("agent-start","Instrumentation",Map.of());
    }
    public static synchronized void emit(String kind, String layer, Map<String,Object> values) {
        var pending=tickEvents.get();
        if(pending!=null && layer.equals("Machine Execution")) {
            var row=new LinkedHashMap<String,Object>(values); row.put("kind",kind); row.put("layer",layer);
            row.put("capturedAt",Instant.now().toString()); row.put("thread",Thread.currentThread().threadId());
            pending.add(row); return;
        }
        if(lifecycleTargets!=null && LIFECYCLE.contains(kind) && !lifecycleTargets.contains(values.get("machineId"))) {
            excludedEvents.merge(kind,1,Integer::sum); return;
        }
        if (events.size() >= 50000) { truncated=true; return; }
        var row = new LinkedHashMap<String,Object>();
        row.put("sequence",++sequence); row.put("capturedAt",Instant.now().toString());
        row.put("kind",kind); row.put("layer",layer); row.put("thread",Thread.currentThread().threadId());
        row.put("startupPhase",serverReady?"after-server-startup":"before-server-load");
        row.put("interactionId",interaction.get()); row.putAll(values); events.add(row);
    }
    public static void transformed(String type, String before, String after) {
        emit("class-transformed","Instrumentation",Map.of("className",type,"originalSha256",before,"transformedSha256",after));
    }
    static synchronized boolean observedCallsite(String type,String target) {
        return events.stream().anyMatch(event -> "callsite-instrumented".equals(event.get("kind")) &&
            type.equals(event.get("className")) && target.equals(event.get("target")));
    }
    static synchronized boolean observedMethod(String type,String method,String descriptor) {
        return events.stream().anyMatch(event -> "method-instrumented".equals(event.get("kind")) &&
            type.equals(event.get("className")) && method.equals(event.get("method")) && descriptor.equals(event.get("descriptor")));
    }
    public static synchronized void failure(String operation, Throwable error) {
        failures++; emit("capture-error","Instrumentation",Map.of("operation",operation,"error",error.toString()));
    }
    public static String hash(byte[] bytes) throws Exception {
        return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
    }
    public static Object call(Object target, String name, Object... args) throws Exception {
        Class<?> type = target instanceof Class<?> cls ? cls : target.getClass();
        for (var method : type.getMethods()) {
            if (!method.getName().equals(name) || method.getParameterCount()!=args.length) continue;
            boolean match=true;
            for (int i=0;i<args.length;i++) if(args[i]!=null && !method.getParameterTypes()[i].isInstance(args[i]) &&
                !(method.getParameterTypes()[i]==int.class && args[i] instanceof Integer)) match=false;
            if(match) return method.invoke(target instanceof Class<?> ? null : target,args);
        }
        throw new NoSuchMethodException(type.getName()+"."+name);
    }
    private static Class<?> sfClass(Object owner, String name) throws Exception {
        try { return Class.forName(name,true,owner.getClass().getClassLoader()); }
        catch(ClassNotFoundException error) {
            if(sfLoader==null) throw error;
            return Class.forName(name,true,sfLoader);
        }
    }
    public static Map<String,Object> stack(Object item, Object owner) throws Exception {
        if(item==null) return null;
        var material=call(item,"getType");
        var result=new LinkedHashMap<String,Object>();
        result.put("material",call(material,"getKey").toString()); result.put("amount",call(item,"getAmount"));
        var stackType=Class.forName("org.bukkit.inventory.ItemStack",true,item.getClass().getClassLoader());
        var basic=stackType.getConstructor(material.getClass()).newInstance(material);
        result.put("plain",!(boolean)call(material,"isAir") && (boolean)call(item,"isSimilar",basic));
        var sf=call(sfClass(owner,"io.github.thebusybiscuit.slimefun5.api.items.SlimefunItem"),"getByItem",item);
        result.put("slimefunId",sf==null?null:call(sf,"getId"));
        result.put("bytes",Base64.getEncoder().encodeToString((byte[])call(item,"serializeAsBytes")));
        return result;
    }
    public static List<Object> stacks(Object values, Object owner) throws Exception {
        var result=new ArrayList<Object>();
        for(int i=0;i<Array.getLength(values);i++) result.add(stack(Array.get(values,i),owner));
        return result;
    }
    public static List<Map<String,Object>> chain() {
        return StackWalker.getInstance(Set.of(StackWalker.Option.SHOW_REFLECT_FRAMES,StackWalker.Option.SHOW_HIDDEN_FRAMES))
            .walk(stream -> stream.filter(f -> !f.getClassName().startsWith("obsf.probe."))
            .filter(f -> f.getLineNumber()>0).map(f -> {
                var row=new LinkedHashMap<String,Object>();
                String cls=f.getClassName();
                row.put("file",cls.substring(0,cls.lastIndexOf('.')+1).replace('.','/')+f.getFileName());
                row.put("method",f.getMethodName()); row.put("line",f.getLineNumber()); return (Map<String,Object>)row;
            }).toList());
    }
    public static List<Map<String,Object>> rawChain() {
        return StackWalker.getInstance(Set.of(StackWalker.Option.SHOW_REFLECT_FRAMES,StackWalker.Option.SHOW_HIDDEN_FRAMES))
            .walk(stream -> stream.filter(f -> !f.getClassName().startsWith("obsf.probe.")).map(f -> {
                var row=new LinkedHashMap<String,Object>(); row.put("className",f.getClassName());
                row.put("method",f.getMethodName()); row.put("fileName",f.getFileName());
                row.put("line",f.getLineNumber()); row.put("native",f.isNativeMethod());
                return (Map<String,Object>)row;
            }).toList());
    }
    public static void lifecycle(Object owner, String point, String method) {
        try { emit(point,"Instrumentation",Map.of("machineId",call(owner,"getId"),"method",method,"callerChain",chain())); }
        catch(Throwable e) { failure(point,e); }
    }
    public static void compare(int left, int right, Object owner, String opcode, int line) {
        boolean taken=switch(opcode) {
            case "IFEQ","IF_ICMPEQ" -> left==right; case "IFNE","IF_ICMPNE" -> left!=right;
            case "IFLT","IF_ICMPLT" -> left<right; case "IFGE","IF_ICMPGE" -> left>=right;
            case "IFGT","IF_ICMPGT" -> left>right; case "IFLE","IF_ICMPLE" -> left<=right;
            default -> throw new IllegalArgumentException(opcode);
        };
        try { emit("guard-branch","Instrumentation",Map.of("machineId",call(owner,"getId"),"opcode",opcode,
            "left",left,"right",right,"branchTaken",taken,"line",line,"callerChain",chain())); }
        catch(Throwable e) { failure("guard-branch",e); }
    }
    public static void referenceCompare(Object left,Object right,Object owner,String opcode,int line) {
        try {
            boolean equal=left==right;
            boolean taken=switch(opcode) {
                case "IFNULL","IF_ACMPEQ" -> equal;
                case "IFNONNULL","IF_ACMPNE" -> !equal;
                default -> throw new IllegalArgumentException(opcode);
            };
            emit("guard-branch","Instrumentation",Map.of("machineId",call(owner,"getId"),"opcode",opcode,
                "leftNull",left==null,"rightNull",right==null,"branchTaken",taken,"line",line,"callerChain",chain()));
        } catch(Throwable e) { failure("reference-guard",e); }
    }
    public static void registered(Object machine, Object recipe) {
        try {
            var callers=chain();
            var sources=callers.stream().filter(f -> f.get("file").toString().endsWith("/PostSetup.java")).toList();
            var row=new LinkedHashMap<String,Object>();
            row.put("machineId",call(machine,"getId")); row.put("inputs",stacks(call(recipe,"getInput"),machine));
            row.put("outputs",stacks(call(recipe,"getOutput"),machine)); row.put("ticks",call(recipe,"getTicks"));
            row.put("callerChain",callers); row.put("postSetupSources",sources);
            row.put("rawCallerChain",rawChain());
            row.put("phase",!startupSealed&&!sources.isEmpty()?"startup-postsetup":"other-registration");
            emit("processing-registration","Instrumentation",row);
        } catch(Throwable e) { failure("processing-registration",e); }
    }
    private static Object inventory(Object block, Object owner) throws Exception {
        Object inventory=null;
        try {
            var storage=sfClass(owner,"me.mrCookieSlime.Slimefun.api.BlockStorage");
            var menu=call(storage,"getInventory",block);
            if(menu!=null) inventory=call(menu,"toInventory");
        } catch(ClassNotFoundException ignored) { }
        if(inventory==null) {
            var state=call(block,"getState");
            try { inventory=call(state,"getInventory"); } catch(NoSuchMethodException ignored) { }
        }
        if(inventory==null) return Map.of("available",false);
        return Map.of("available",true,"contents",stacks(call(inventory,"getContents"),owner));
    }
    private static final Map<Object,Map<String,String>> productionScopes = new IdentityHashMap<>();
    private static synchronized String productionScope(Object machine,String location) {
        return productionScopes.computeIfAbsent(machine,key -> new HashMap<>())
                .computeIfAbsent(location,key -> UUID.randomUUID().toString());
    }
    private static final ThreadLocal<Map<String,Object>> tickAnchor=new ThreadLocal<>();
    public static void execution(Object machine, Object block, String point) {
        try {
            if(point.equals("execution-before")) {
                // Every AContainer instance enters here, including non-target devices.
                flushTick(false); tickAnchor.remove(); executionContext.remove();
            }
            String id=call(machine,"getId").toString();
            // P5 compares only the selected electric production machines. Keep their
            // full ticks outside the V1 compressor, whose scope is freezer/washer.
            boolean production = switch (id) {
                case "ELECTRIC_INGOT_FACTORY", "ELECTRIC_INGOT_FACTORY_2", "ELECTRIC_INGOT_FACTORY_3",
                     "ELECTRIC_INGOT_PULVERIZER", "ELECTRIC_ORE_GRINDER", "ELECTRIC_ORE_GRINDER_2",
                     "ELECTRIC_ORE_GRINDER_3", "ELECTRIC_SMELTERY", "ELECTRIC_SMELTERY_2" -> true;
                default -> false;
            };
            if(!production && !id.startsWith("FREEZER") && !id.startsWith("ELECTRIC_DUST_WASHER") && !id.equals("ORE_WASHER")) return;
            if(point.equals("execution-before")) {
                beginExecution(machine,block,null);
                if(!production && !id.equals("ORE_WASHER")) tickEvents.set(new ArrayList<>());
            }
            var row=contextFields(machine); row.put("machineId",id);
            row.put("location",call(block,"getLocation").toString()); row.put("inventory",inventory(block,machine));
            if(production) row.put("deviceScopeId",productionScope(machine,row.get("location").toString()));
            row.put("callerChain",chain()); row.put("trigger","instrumented-original-method");
            if(!id.equals("ORE_WASHER")) {
                try { row.put("charge",call(machine,"getCharge",call(block,"getLocation"))); }
                catch(NoSuchMethodException ignored) { row.put("charge","unavailable"); }
            }
            if(id.startsWith("ELECTRIC_DUST_WASHER")) {
                var legacy=sfClass(machine,"io.github.thebusybiscuit.slimefun5.implementation.items.electric.machines.ElectricDustWasher").getDeclaredField("legacyMode");
                if(!legacy.trySetAccessible()) throw new IllegalAccessException("legacyMode");
                row.put("effectiveConfiguration",Map.of("legacyMode",legacy.get(machine),"speed",call(machine,"getSpeed")));
            }
            var operationState=new LinkedHashMap<String,Object>();
            try {
                Object operation=call(call(machine,"getMachineProcessor"),"getOperation",block);
                operationState.put("available",true); operationState.put("active",operation!=null);
                if(operation!=null) {
                    synchronized(operationIds) { operationState.put("operationId",operationIds.computeIfAbsent(operation,ignored -> UUID.randomUUID().toString())); }
                    for(String getter:List.of("getProgress","getTotalTicks","isFinished")) {
                        try { operationState.put(getter,call(operation,getter)); } catch(NoSuchMethodException ignored) { }
                    }
                    operationState.put("results",stacks(call(operation,"getResults"),machine));
                }
            } catch(NoSuchMethodException ignored) { operationState.put("available",false); }
            row.put("operation",operationState);
            if(production || id.startsWith("FREEZER")) {
                var cfg=new LinkedHashMap<String,Object>();
                for(String method:List.of("getSpeed","getEnergyConsumption","getCapacity")) {
                    try { cfg.put(method,call(machine,method)); } catch(NoSuchMethodException ignored) {}
                }
                row.put("effectiveConfiguration",cfg);
            }
            if(point.equals("execution-before")) {
                var anchor=new LinkedHashMap<String,Object>();
                for(String k:List.of("location","deviceScopeId","effectiveConfiguration","operation","machineId","executionId","executionContextVerified"))
                    if(row.containsKey(k)) anchor.put(k,row.get(k));
                tickAnchor.set(anchor);
            }
            if(id.equals("ORE_WASHER")) {
                var faceType=Class.forName("org.bukkit.block.BlockFace",true,block.getClass().getClassLoader());
                Object up=Arrays.stream(faceType.getEnumConstants()).filter(v -> v.toString().equals("UP")).findFirst().orElseThrow();
                Object dispenser=call(block,"getRelative",up);
                var nearby=new ArrayList<Object>();
                nearby.add(Map.of("location",call(dispenser,"getLocation").toString(),"inventory",inventory(dispenser,machine)));
                for(Object face:faceType.getEnumConstants()) if(Set.of("UP","DOWN","NORTH","SOUTH","EAST","WEST").contains(face.toString())) {
                    var neighbor=call(dispenser,"getRelative",face);
                    nearby.add(Map.of("location",call(neighbor,"getLocation").toString(),"inventory",inventory(neighbor,machine)));
                }
                row.put("dispenserAndAdjacentInventories",nearby);
            }
            emit(point,"Machine Execution",row);
        } catch(Throwable e) { failure(point,e); }
        finally { if(point.equals("execution-after")) { flushTick(true); tickAnchor.remove(); executionContext.remove(); } }
    }
    public static void executionAbrupt(Object machine,Object block) {
        try {
            var context=executionContext.get();
            if(context!=null && context.machine()==machine && context.block()==block)
                {
                    var row=contextFields(machine);
                    if(tickAnchor.get()!=null) row.putAll(tickAnchor.get());
                    row.put("failureStatus","ABRUPT");
                    emit("execution-abrupt","Machine Execution",row);
                }
        } finally { flushTick(false); tickAnchor.remove(); executionContext.remove(); }
    }
    private static synchronized void flushTick(boolean returned) {
        var rows=tickEvents.get(); tickEvents.remove();
        if(rows==null||rows.isEmpty()) return;
        var context=executionContext.get();
        var before=rows.getFirst(); var after=rows.getLast();
        boolean unchanged=returned && before.get("kind").equals("execution-before") && after.get("kind").equals("execution-after") &&
            Objects.equals(before.get("inventory"),after.get("inventory")) && Objects.equals(before.get("operation"),after.get("operation")) &&
            Objects.equals(before.get("charge"),after.get("charge")) &&
            rows.stream().noneMatch(row -> row.get("kind").toString().startsWith("random-") || Boolean.TRUE.equals(row.get("selected")));
        if(context!=null) {
            var devices=tickStates.computeIfAbsent(context.machine(),ignored -> new LinkedHashMap<>());
            String location=String.valueOf(before.get("location"));
            var state=devices.computeIfAbsent(location,ignored -> new LinkedHashMap<>());
            state.computeIfAbsent("deviceScopeId",ignored -> UUID.randomUUID().toString());
            for(var row:rows) row.put("deviceScopeId",state.get("deviceScopeId"));
            var signature=new LinkedHashMap<String,Object>();
            for(String key:List.of("inventory","operation","charge","effectiveConfiguration")) signature.put(key,before.get(key));
            if(unchanged && signature.equals(state.get("signature"))) {
                state.put("suppressedTicks",((Number)state.getOrDefault("suppressedTicks",0L)).longValue()+1);
                state.put("suppressedEvents",((Number)state.getOrDefault("suppressedEvents",0L)).longValue()+rows.size());
                state.putIfAbsent("firstSuppressedAt",Instant.now().toString());
                state.put("lastSuppressedAt",Instant.now().toString()); return;
            }
            state.put("signature",unchanged?signature:null);
            state.put("machineId",identity(context.machine())); state.put("location",location);
            state.put("lastWitnessExecutionId",context.id());
        }
        for(var row:rows) {
            String kind=row.remove("kind").toString(), layer=row.remove("layer").toString(); emit(kind,layer,row);
        }
    }
    private static void beginExecution(Object machine,Object block,Object player) {
        var previous=executionContext.get();
        if(previous!=null) {
            var row=new LinkedHashMap<String,Object>(); row.put("machineId",identity(previous.machine()));
            row.put("executionId",previous.id()); row.put("interactionId",previous.interactionId());
            emit("execution-incomplete","Machine Execution",row);
        }
        executionContext.set(new Execution(machine,block,player,UUID.randomUUID().toString(),interaction.get(),null));
    }
    private static LinkedHashMap<String,Object> contextFields(Object provider) {
        var row=new LinkedHashMap<String,Object>(); var context=executionContext.get();
        if(context!=null && context.callbackId()==null) {
            String id=identity(context.machine());
            String owner=id.equals("AUTOMATED_PANNING_MACHINE")?"io.github.thebusybiscuit.slimefun5.implementation.items.multiblocks.AutomatedPanningMachine":
                id.equals("ORE_WASHER")?"io.github.thebusybiscuit.slimefun5.implementation.items.multiblocks.OreWasher":
                    "me.mrCookieSlime.Slimefun.Objects.SlimefunItem.abstractItems.AContainer";
            String method=id.equals("AUTOMATED_PANNING_MACHINE")||id.equals("ORE_WASHER")?"onInteract":"tick";
            if(!StackWalker.getInstance().walk(frames -> frames.anyMatch(frame -> frame.getClassName().equals(owner)&&frame.getMethodName().equals(method)))) {
                executionContext.remove(); context=null;
            }
        }
        try { row.put("providerId",call(provider,"getId")); }
        catch(Throwable error) { failure("provider-identity",error); }
        row.put("machineId",context==null?row.get("providerId"):identity(context.machine()));
        row.put("consumerMachineId",context==null?null:identity(context.machine()));
        row.put("executionContextVerified",context!=null);
        row.put("executionId",context==null?null:context.id());
        row.put("callbackId",context==null?null:context.callbackId());
        row.put("interactionId",context==null?interaction.get():context.interactionId());
        return row;
    }
    private static String identity(Object machine) {
        try { return call(machine,"getId").toString(); }
        catch(Throwable error) { failure("execution-identity",error); return "unavailable"; }
    }
    public static void dynamicRecipe(Object recipe,Object machine) {
        try {
            var row=contextFields(machine);
            if(tickAnchor.get()!=null && java.util.Objects.equals(row.get("executionId"),tickAnchor.get().get("executionId")))
                for(String key:List.of("location","effectiveConfiguration")) row.put(key,tickAnchor.get().get(key));
            row.put("selected",recipe!=null);
            if(recipe!=null) {
                row.put("inputs",stacks(call(recipe,"getInput"),machine));
                row.put("outputs",stacks(call(recipe,"getOutput"),machine)); row.put("ticks",call(recipe,"getTicks"));
            }
            row.put("evidenceRole","dynamic-selection-not-completed-processing");
            emit("dynamic-recipe-selection","Machine Execution",row);
        } catch(Throwable error) { failure("dynamic-recipe",error); }
    }
    private static void panningState(String point) {
        var context=executionContext.get();
        if(context==null) { failure(point,new IllegalStateException("Missing panning execution context")); return; }
        try {
            var row=contextFields(context.machine()); row.put("location",call(context.block(),"getLocation").toString());
            row.put("playerId",call(context.player(),"getUniqueId").toString());
            row.put("playerInventory",stacks(call(call(context.player(),"getInventory"),"getContents"),context.machine()));
            row.put("processingCompleted",false); emit(point,"Machine Execution",row);
        } catch(Throwable error) { failure(point,error); }
    }
    public static void panning(Object machine,Object player,Object block,String point) {
        if(point.equals("panning-handler-enter")) beginExecution(machine,block,player);
        try { panningState(point); }
        finally { if(point.equals("panning-handler-return")) executionContext.remove(); }
    }
    public static Runnable panningCallback(Runnable original,Object machine) {
        var parent=executionContext.get();
        if(parent==null||parent.machine()!=machine) {
            failure("panning-callback-link",new IllegalStateException("Missing handler context")); return original;
        }
        var context=new Execution(machine,parent.block(),parent.player(),parent.id(),parent.interactionId(),UUID.randomUUID().toString());
        var linked=contextFields(machine); linked.put("callbackId",context.callbackId());
        emit("panning-callback-linked","Machine Execution",linked);
        return () -> {
            var previous=executionContext.get(); executionContext.set(context); boolean completed=false;
            try { panningState("panning-callback-enter"); original.run(); completed=true; }
            finally {
                panningState(completed?"panning-callback-return":"panning-callback-abrupt"); deliveryContext.remove();
                if(previous==null) executionContext.remove(); else executionContext.set(previous);
            }
        };
    }
    public static void panningSelected(Object output) {
        var context=executionContext.get();
        if(context==null) { failure("panning-selection",new IllegalStateException("Missing context")); return; }
        try {
            var row=contextFields(context.machine()); row.put("output",stack(output,context.machine()));
            row.put("evidenceRole","event-approved-selection-only"); emit("panning-output-selected","Machine Execution",row);
        } catch(Throwable error) { failure("panning-selection",error); }
    }
    public static void inventoryDeliveryBefore(Object target,Object inputs) {
        var context=executionContext.get();
        if(context==null) { failure("inventory-delivery",new IllegalStateException("Missing callback context")); return; }
        try {
            var row=contextFields(context.machine()); row.put("requested",stacks(inputs,context.machine()));
            row.put("inventoryBefore",stacks(call(target,"getContents"),context.machine()));
            row.put("target",target); deliveryContext.set(row);
        } catch(Throwable error) { failure("inventory-delivery-before",error); }
    }
    public static void inventoryDeliveryAfter(Object leftovers) {
        var row=deliveryContext.get(); var context=executionContext.get();
        try {
            if(row==null||context==null) throw new IllegalStateException("Missing inventory delivery context");
            Object target=row.remove("target"); row.put("inventoryAfter",stacks(call(target,"getContents"),context.machine()));
            var remaining=new LinkedHashMap<String,Object>();
            for(var entry:((Map<?,?>)leftovers).entrySet()) remaining.put(entry.getKey().toString(),stack(entry.getValue(),context.machine()));
            row.put("leftovers",remaining); row.put("evidenceRole","inventory-add-call-result");
            emit("panning-inventory-delivery","Machine Execution",row);
        } catch(Throwable error) { failure("inventory-delivery-after",error); }
        finally { deliveryContext.remove(); }
    }
    public static void worldDeliveryBefore(Object location,Object input) {
        var context=executionContext.get();
        if(context==null) { failure("world-delivery",new IllegalStateException("Missing callback context")); return; }
        try {
            var row=contextFields(context.machine()); row.put("requested",stack(input,context.machine()));
            row.put("requestedLocation",location.toString()); deliveryContext.set(row);
        } catch(Throwable error) { failure("world-delivery-before",error); }
    }
    public static void worldDeliveryAfter(Object entity) {
        var row=deliveryContext.get(); var context=executionContext.get();
        try {
            if(row==null||context==null) throw new IllegalStateException("Missing world delivery context");
            row.put("entityId",call(entity,"getUniqueId").toString()); row.put("output",stack(call(entity,"getItemStack"),context.machine()));
            row.put("entityValid",call(entity,"isValid")); row.put("entityDead",call(entity,"isDead"));
            row.put("actualLocation",call(entity,"getLocation").toString()); row.put("evidenceRole","world-drop-call-result");
            emit("panning-world-delivery","Machine Execution",row);
        } catch(Throwable error) { failure("world-delivery-after",error); }
        finally { deliveryContext.remove(); }
    }
    public static void randomResult(Object output,Object machine) {
        try {
            var row=contextFields(machine); row.put("output",stack(output,machine)); row.put("exactProbabilityProven",false);
            row.put("evidenceRole","random-selection-only"); row.put("callerChain",chain());
            emit("random-output-observation","Machine Execution",row);
        }
        catch(Throwable e) { failure("random-output-observation",e); }
    }
    public static void randomInt(int value,Object machine,String point) {
        try {
            var row=contextFields(machine); row.put("value",value); row.put("sourceRule","ThreadLocalRandom.nextInt(bound)");
            row.put("evidenceRole","random-selection-only");
            row.put("exactProbabilityProven",false); row.put("callerChain",chain()); emit(point,"Machine Execution",row);
        }
        catch(Throwable e) { failure(point,e); }
    }
    public static void dispatch(Object event, String point) {
        if(!event.getClass().getName().equals("org.bukkit.event.player.PlayerInteractEvent")) return;
        try {
            int depth=dispatchDepth.get();
            if(point.equals("interaction-before")) {
                dispatchDepth.set(depth+1); if(depth!=0) return;
                interaction.set(UUID.randomUUID().toString());
            } else { dispatchDepth.set(Math.max(0,depth-1)); if(depth!=1) return; }
            var block=call(event,"getClickedBlock");
            var player=call(event,"getPlayer");
            var row=new LinkedHashMap<String,Object>();
            row.put("playerId",call(player,"getUniqueId").toString()); row.put("action",call(event,"getAction").toString());
            row.put("trigger","observed-bukkit-event-dispatch"); row.put("networkOriginVerified",false);
            if(block!=null) {
                row.put("location",call(block,"getLocation").toString()); row.put("blockType",call(block,"getType").toString());
                row.put("inventory",inventory(block,event));
            }
            row.put("playerInventory",stacks(call(call(player,"getInventory"),"getContents"),event));
            emit(point,"Player Interaction",row);
        } catch(Throwable e) { failure(point,e); }
        finally { if(point.equals("interaction-after") && dispatchDepth.get()==0) interaction.remove(); }
    }
    public static synchronized String snapshot() {
        flushTick(false); // A snapshot during a tick must expose its incomplete entry, never hide it.
        var result=new LinkedHashMap<>(metadata); result.put("capturedAt",Instant.now().toString());
        result.put("truncated",truncated); result.put("failures",failures); result.put("events",new ArrayList<>(events));
        var compression=new ArrayList<Object>();
        for(var locations:tickStates.values()) for(var state:locations.values()) {
            var summary=new LinkedHashMap<>(state); summary.remove("signature"); compression.add(summary);
        }
        result.put("tickCompression",compression);
        if(lifecycleTargets!=null) result.put("excludedEvents",new LinkedHashMap<>(excludedEvents));
        return json(result);
    }
    public static String json(Object value) {
        if(value==null) return "null";
        if(value instanceof Boolean || value instanceof Number) return value.toString();
        if(value instanceof Map<?,?> map) return "{"+String.join(",",map.entrySet().stream()
            .map(e -> json(e.getKey().toString())+":"+json(e.getValue())).toList())+"}";
        if(value instanceof Collection<?> list) return "["+String.join(",",list.stream().map(ProbeHooks::json).toList())+"]";
        var out=new StringBuilder("\"");
        for(char c:value.toString().toCharArray()) {
            if(c=='"' || c=='\\') out.append('\\').append(c);
            else if(c<32) out.append(String.format("\\u%04x",(int)c)); else out.append(c);
        }
        return out.append('"').toString();
    }
}
