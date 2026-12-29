import java.lang.classfile.*;
import java.lang.classfile.instruction.*;
import java.lang.constant.*;
import java.lang.reflect.*;
import java.util.*;

public final class Projection extends ClassLoader {
    static final ClassDesc SELF=ClassDesc.of("Projection");
    static final String TWO="(Ljava/lang/Object;Ljava/lang/Object;)";
    static final String CHARGE="(Ljava/lang/Object;I)V";
    static final Map<String,String> descriptors=Map.of("process",TWO+"Z","tick",TWO+"V","setCharge",CHARGE,"removeCharge",CHARGE,"addCharge",CHARGE,"getCharge","(Ljava/lang/Object;)I","regulator","(Ljava/lang/Object;)V","addBlockInfo","(Ljava/lang/Object;Ljava/lang/String;Ljava/lang/String;Z)V");
    static final Map<String,String> extra=Map.of("setBlockInfo","(Ljava/lang/Object;Ljava/lang/Object;Z)V",
        "moveLocationInfoUnsafely",TWO+"V","deleteLocationInfoUnsafely","(Ljava/lang/Object;Z)V");
    static void discard(CodeBuilder c,ClassDesc t){
        if(t.descriptorString().matches("[JD]"))c.pop2();else c.pop();
    }
    static void substitute(CodeBuilder c,String method,String name,ClassDesc ret){
        String kind=ret.descriptorString();
        if(kind.equals("Ljava/lang/String;"))c.ldc(name).invokestatic(SELF,"str",MethodTypeDesc.ofDescriptor("(Ljava/lang/String;)Ljava/lang/String;"));
        else if(kind.equals("[I"))c.iconst_1().newarray(TypeKind.INT);
        else if(kind.equals("V")){
            c.ldc(method).ldc(name).invokestatic(SELF,"effect",MethodTypeDesc.ofDescriptor("(Ljava/lang/String;Ljava/lang/String;)V"));
        }else if(kind.matches("[IZBCS]")){
            c.ldc(name).invokestatic(SELF,"number",MethodTypeDesc.ofDescriptor("(Ljava/lang/String;)I"));
        }else if(kind.equals("J"))c.lconst_0();
        else if(kind.equals("D"))c.dconst_0();
        else if(kind.equals("F"))c.fconst_0();
        else c.ldc(name).invokestatic(SELF,"ref",MethodTypeDesc.ofDescriptor("(Ljava/lang/String;)Ljava/lang/Object;"));
    }
    static int injected;
    public static void markFault(long h,int pc){
        if(pc==injected)throw new LinkageError("test fault");
        Bridge.mark(h,pc);
    }
    static Class<?> build(Map<String,byte[]> classes){
        var cf=Pins.CF;
        var name=ClassDesc.of("OfflineBody");
        byte[] bytes=cf.build(name,b->{
            b.withFlags(ClassFile.ACC_PUBLIC);
            b.withMethodBody("<init>",MethodTypeDesc.ofDescriptor("()V"),ClassFile.ACC_PUBLIC,c->
                c.aload(0).invokespecial(ConstantDescs.CD_Object,"<init>",MethodTypeDesc.ofDescriptor("()V")).return_());
            for(String owner:List.of("AbstractMachineBlock","MachineBlock","EnergyNetComponent","EnergyNet","BlockStorage")){
                for(var m:cf.parse(classes.get(owner)).methods()){
                    String method=owner.equals("EnergyNet")?"regulator":m.methodName().stringValue();
                    if(!descriptors.containsKey(method)&&!extra.containsKey(method)||!Weave.plan.containsKey(Weave.key(owner,m)))continue;
                    boolean inner=method.equals("getCharge")&&m.methodTypeSymbol().parameterCount()==2;
                    b.withMethodBody(method,MethodTypeDesc.ofDescriptor(inner?TWO+"I":descriptors.getOrDefault(method,extra.get(method))),ClassFile.ACC_PUBLIC|(owner.equals("BlockStorage")?ClassFile.ACC_STATIC:0),c->{
                        boolean[] entered={false};
                        CodeTransform tr=(cb,el)->{
                            if(method.equals("addBlockInfo")&&!entered[0]&&el instanceof InvokeInstruction test&&!test.owner().asInternalName().equals("Bridge")){
                                entered[0]=true;
                                cb.aload(1).aload(2).invokestatic(SELF,"save",MethodTypeDesc.ofDescriptor("(Ljava/lang/String;Ljava/lang/String;)V"));
                            }
                            if(injected!=0&&el instanceof InvokeInstruction hook&&hook.owner().asInternalName().equals("Bridge")&&hook.name().equalsString("mark")){
                                cb.invokestatic(SELF,"markFault",hook.typeSymbol());return;
                            }
                            if(el instanceof InvokeInstruction v&&!v.owner().asInternalName().equals("Bridge")){
                                String target=v.name().stringValue();
                                if(method.equals("regulator")&&target.equals("setCharge")){cb.invokestatic(SELF,"supply",MethodTypeDesc.ofDescriptor("(Ljava/lang/Object;Ljava/lang/Object;I)V"));return;}
                                if(!method.equals("regulator")&&target.equals("getCharge")&&v.typeSymbol().returnType().equals(ConstantDescs.CD_int)&&v.typeSymbol().parameterCount()>0){
                                    cb.invokevirtual(name,target,MethodTypeDesc.ofDescriptor(v.typeSymbol().parameterCount()==1?"(Ljava/lang/Object;)I":TWO+"I"));return;
                                }
                                if(target.equals("setBlockInfo")&&v.typeSymbol().parameterCount()==3){
                                    cb.invokestatic(name,target,MethodTypeDesc.ofDescriptor(extra.get(target)));return;
                                }
                                if(target.equals("addBlockInfo")&&v.typeSymbol().parameterCount()==4){
                                    cb.invokestatic(SELF,"inject",MethodTypeDesc.ofDescriptor("(Ljava/lang/String;Z)Ljava/lang/String;")).iconst_1();
                                    cb.invokestatic(name,target,MethodTypeDesc.ofDescriptor(descriptors.get(target)));return;
                                }
                                if(v.owner().asInternalName().equals("java/lang/Math")||target.equals("toString")&&v.typeSymbol().descriptorString().equals("(I)Ljava/lang/String;")||target.equals("valueOf")&&v.typeSymbol().descriptorString().equals("(I)Ljava/lang/String;")){cb.with(el);return;}
                                if(target.equals("process")||!method.equals("regulator")&&target.equals("removeCharge")){
                                    cb.invokevirtual(name,target,MethodTypeDesc.ofDescriptor(descriptors.get(target)));
                                    return;
                                }
                                var args=v.typeSymbol().parameterList();
                                for(var arg:args.reversed())discard(cb,arg);
                                if(v.opcode()!=Opcode.INVOKESTATIC)cb.pop();
                                substitute(cb,method,target,v.typeSymbol().returnType());
                            }else if(el instanceof InvokeDynamicInstruction dyn){
                                for(var arg:dyn.typeSymbol().parameterList().reversed())discard(cb,arg);
                                cb.aconst_null();
                            }else if(el instanceof FieldInstruction field&&field.owner().asInternalName().equals("Bridge")){cb.with(el);
                            }else if(el instanceof FieldInstruction f){
                                if(f.opcode()==Opcode.GETFIELD)cb.pop();
                                substitute(cb,method,f.name().stringValue(),f.typeSymbol());
                            }else if(el instanceof NewObjectInstruction){cb.aconst_null();
                            }else if(el instanceof NewReferenceArrayInstruction){cb.anewarray(ConstantDescs.CD_Object);
                            }else if(el instanceof TypeCheckInstruction t&&t.opcode()==Opcode.CHECKCAST){
                                cb.checkcast(ConstantDescs.CD_Object);
                            }else if(el instanceof Instruction||el instanceof LabelTarget||el instanceof ExceptionCatch)cb.with(el);
                        };
                        m.code().get().forEach(el->tr.accept(c,el));
                    });
                }
            }
        });
        return new Projection().defineClass("OfflineBody",bytes,0,bytes.length);
    }
    static final Object menu=new Object();
    static Object block,location;
    static Bridge.Key position;
    static void refs(){
        block=new Bridge.Snapshot(position);location=new Bridge.Snapshot(position);
    }
    static final RuntimeException failure=new RuntimeException("fixture");
    static int supplyMode,iterations;
    static int time,energy,stock,produced,remaining,amount,views;
    static boolean caughtAfter;
    static boolean badActual,match,full,explode,storageError,postError;
    static Object machine;
    static void reset(Object r,int route){
        position=new Bridge.Key(UUID.randomUUID(),1,2,3);refs();
        machine=r;energy=route<0?1:20;time=route==0?11:15;
        stock=5;produced=0;remaining=0;amount=2;views=0;
        supplyMode=0;badActual=false;match=route!=3;full=route==2;explode=storageError=postError=false;
    }
    public static int number(String name){
        return switch(name){
            case "flowSafeAddition","tickAllGenerators" -> supplyMode==259?100:10;
            case "tickAllCapacitors","intValue" -> 0;
            case "equals" -> 1;
            case "hasNext" -> iterations++==0?1:0;
            case "size" -> 1;
            case "slimefunTickCount" -> time;
            case "clamp" -> Math.min(50,Math.max(0,amount));
            case "getStatusSlot" -> 0;
            case "getCharge" -> 20;
            case "getInt","parseInt" -> energy;
            case "getCapacity","getMaxCharge" -> 50;
            case "getEnergyConsumption","getEnergyPerTick","energyConsumption","energyPerTick" -> 2;
            case "ticks","getTicks","ticksPerOutput" -> 5;
            case "getAmount" -> remaining;
            case "isChargeable" -> 1;
            case "isUniversalInventory" -> 0;
            case "hasInventory" -> 0;
            case "hasBlockInfo" -> 1;
            case "containsKey" -> 0;
            case "add","remove" -> 0;
            case "hasViewer" -> views;
            case "isEmpty" -> supplyMode!=0?0:views==0?1:0;
            default -> throw new AssertionError("missing numeric fixture "+name);
        };
    }
    public static String str(String name){return String.valueOf(energy);}
    public static Object ref(String name){
        if(caughtAfter&&name.equals("getEnergyComponentType"))throw failure;
        return switch(name){
            case "getLocation" -> new Bridge.Snapshot(position);
            case "valueOf","toString" -> Integer.toString(energy-amount);
            case "getOutput" -> {if(explode)throw failure;yield match?menu:null;}
            case "pushItem" -> {remaining=full?2:0;produced=2-remaining;yield full?menu:null;}
            default -> menu;
        };
    }
    public static void effect(String method,String name){
        switch(name){
            case "consume" -> stock-=3;
            default -> {}
        }
    }
    public static String inject(String stored,boolean ignored){return badActual?"7":stored;}
    public static void save(String key,String value){
        if(storageError)throw failure;
        if(key.equals("energy-charge"))energy=Integer.parseInt(value);
    }
    public static void supply(Object r,Object loc,int value)throws Throwable{
        invoke("setCharge",new Bridge.Snapshot(position),amount);
        if(postError)throw failure;
    }
    static void invoke(String name,Object...args)throws Throwable{
        var types=name.equals("regulator")?new Class<?>[]{Object.class}:name.equals("tick")?new Class<?>[]{Object.class,Object.class}:new Class<?>[]{Object.class,int.class};
        try{machine.getClass().getMethod(name,types).invoke(machine,args);}
        catch(InvocationTargetException e){throw e.getCause();}
    }
    public static void main(String[] args)throws Throwable{
        Weave.plan(java.nio.file.Path.of("sites.txt"));
        var raw=Pins.originals(java.nio.file.Path.of(args[0]));
        var cls=build(Weave.stage(raw,raw));
        for(int i=-1;i<=3;i++){
            reset(cls.getConstructor().newInstance(),i);
            invoke("tick",block,menu);
            System.out.println(i+" "+energy+" "+stock+" "+produced);
        }
    }
}
