import java.lang.classfile.*;
import java.lang.classfile.instruction.*;
import java.lang.constant.*;
import java.nio.file.*;
import java.util.*;

final class Weave {
    static final ClassDesc BR=ClassDesc.of("Bridge");
    static final ClassFile CF=ClassFile.of(ClassFile.ClassHierarchyResolverOption.of(
        ClassHierarchyResolver.ofResourceParsing(ClassLoader.getSystemClassLoader())));
    static final Map<String,Map<Integer,String>> plan=new LinkedHashMap<>();
    static void plan(Path path)throws Exception{
        String lines=Files.readString(path).replace("\r","").strip();
        Pins.require(Pins.hash(lines.getBytes(java.nio.charset.StandardCharsets.UTF_8)).equals("7e3ef1578ca0a118cf2d1f354274e025a61552ec07ea04474b5994498e30393a"),"plan");
        Map<Integer,String> offsets=null;
        for(String line:lines.split("\n")){
            if(Character.isDigit(line.charAt(0))){
                var parts=line.split(" ",2);
                Pins.require(offsets.put(Integer.valueOf(parts[0]),parts[1])==null,"duplicate pc");
            }else{
                offsets=new TreeMap<>();
                Pins.require(plan.putIfAbsent(line,offsets)==null,"duplicate");
            }
        }
    }
    static String key(String owner,MethodModel m){return owner+"."+m.methodName().stringValue()+m.methodType().stringValue();}
    static void call(CodeBuilder c,String name,String descriptor){
        Label start=c.newBoundLabel(),resume=c.newLabel();
        c.invokestatic(BR,name,MethodTypeDesc.ofDescriptor(descriptor));
        Label end=c.newBoundLabel();
        c.goto_(resume);
        Label fault=c.newBoundLabel();
        c.exceptionCatchAll(start,end,fault);
        c.pop().iconst_1().putstatic(BR,"faulted",ConstantDescs.CD_boolean)
            .iconst_0().putstatic(BR,"enabled",ConstantDescs.CD_boolean);
        if(descriptor.endsWith("J"))c.ldc(-1L);
        c.labelBinding(resume);
    }
    static void verifySites(String key,CodeModel code,Map<Integer,String> expected){
        var attr=(java.lang.classfile.attribute.CodeAttribute)code;
        Map<Integer,Instruction> ins=new HashMap<>();int pc=0;
        for(var e:code)if(e instanceof Instruction i){ins.put(pc,i);pc+=i.sizeInBytes();}
        var todo=new ArrayDeque<Integer>();var seen=new HashSet<Integer>();todo.add(0);
        while(!todo.isEmpty()){
            int at=todo.pop();
            if(!seen.add(at))continue;
            var i=ins.get(at);Pins.require(i!=null,"invalid edge");
            for(var handler:code.exceptionHandlers())
                if(at>=attr.labelToBci(handler.tryStart())&&at<attr.labelToBci(handler.tryEnd()))todo.add(attr.labelToBci(handler.handler()));
            if(i instanceof BranchInstruction b)todo.add(attr.labelToBci(b.target()));
            if(i instanceof ReturnInstruction||i.opcode()==Opcode.ATHROW||i.opcode()==Opcode.GOTO||i.opcode()==Opcode.GOTO_W)continue;
            todo.add(at+i.sizeInBytes());
        }
        for(var e:expected.entrySet()){
            int off=e.getKey();
            if(!ins.containsKey(off))continue;
            Pins.require(Pins.describe(code,ins.get(off)).strip().equals(e.getValue()),"missing site");
            Pins.require(seen.contains(off),"unreachable site");
        }
    }
    static byte[] adapt(String owner,byte[] raw,Set<String> found){
        var model=CF.parse(raw);
        byte[] out=CF.transformClass(model,(b,e)->{
            if(!(e instanceof MethodModel m)||!plan.containsKey(key(owner,m))){b.with(e);return;}
            String key=key(owner,m);
            Pins.require(found.add(key),"duplicate");
            var code=m.code().orElseThrow();
            String method=switch(owner){
                case "BlockStorage" -> m.methodName().equalsString("addBlockInfo")?"storage":m.methodName().stringValue();
                case "EnergyNet" -> "regulator";
                default -> m.methodName().stringValue();
            };
            int handler=switch(method){case "setCharge"->81;case "addCharge"->89;case "removeCharge"->88;default->-1;};
            if(handler>=0)Pins.require(code.exceptionHandlers().stream().allMatch(h->((java.lang.classfile.attribute.CodeAttribute)code).labelToBci(h.handler())==handler)&&!code.exceptionHandlers().isEmpty(),"catch site");
            verifySites(key,code,plan.get(key));
            var remaining=new TreeMap<>(plan.get(key));
            b.transformMethod(m,MethodTransform.transformingCode(new CodeTransform(){
                final List<ExceptionCatch> originalHandlers=new ArrayList<>();
                Label start;
                int pc,exit,h,ret,tmp,err;
                boolean passive=owner.equals("TickerTask");
                public void atStart(CodeBuilder c){
                    if(passive)return;
                    h=c.allocateLocal(TypeKind.LONG);ret=c.allocateLocal(TypeKind.INT);tmp=c.allocateLocal(TypeKind.INT);err=c.allocateLocal(TypeKind.REFERENCE);
                    if(method.equals("storage")){
                        c.aload(0).aload(1).aload(2);
                        call(c,"storage","(Ljava/lang/Object;Ljava/lang/String;Ljava/lang/String;)J");
                    }else if(owner.equals("BlockStorage")){
                        c.ldc(method).aload(0);if(method.startsWith("move"))c.aload(1);else c.aconst_null();
                        call(c,"bulk","(Ljava/lang/String;Ljava/lang/Object;Ljava/lang/Object;)J");
                    }else{
                        c.ldc(method).aload(0).aload(1);
                        if(method.endsWith("Charge")&&!method.equals("getCharge"))c.iload(2);
                        else c.iconst_0();
                        call(c,"enter","(Ljava/lang/String;Ljava/lang/Object;Ljava/lang/Object;I)J");
                    }
                    c.lstore(h);start=c.newBoundLabel();
                }
                void mark(CodeBuilder c,int n){
                    String stack=switch(n){
                        case 34,54,259,283 -> "AAI";
                        case 39 -> "AAA";
                        case 42 -> "I";
                        case 46 -> "II";
                        case 57,64,65 -> "AAAI";
                        default -> "";
                    };
                    int[] slots=new int[stack.length()];
                    for(int j=slots.length-1;j>=0;j--){
                        boolean ref=stack.charAt(j)=='A';
                        slots[j]=c.allocateLocal(ref?TypeKind.REFERENCE:TypeKind.INT);
                        if(ref)c.astore(slots[j]);else c.istore(slots[j]);
                    }
                    c.lload(h).ldc(n);call(c,"mark","(JI)V");
                    for(int j=0;j<slots.length;j++){
                        if(stack.charAt(j)=='A')c.aload(slots[j]);else c.iload(slots[j]);
                    }
                }
                public void accept(CodeBuilder c,CodeElement part){
                    if(part instanceof ExceptionCatch ex){originalHandlers.add(ex);return;}
                    if(!(part instanceof Instruction i)){c.with(part);return;}
                    int n=pc;pc+=i.sizeInBytes();
                    String expected=remaining.remove(n);
                    if(expected!=null)Pins.require(expected.equals(Pins.describe(code,i).strip()),key+"@"+n);
                    if(passive){c.with(part);return;}
                    if(method.equals("tick")&&n==12){c.istore(tmp).istore(ret).lload(h).iload(ret).iload(tmp);call(c,"power","(JII)V");c.iload(ret).iload(tmp);}
                    if(n==handler){c.astore(err).lload(h);call(c,"caught","(J)V");c.aload(err);}
                    if(method.equals("storage")&&n==34)mark(c,34);
                    boolean storage=owner.equals("EnergyNetComponent")&&expected!=null&&i instanceof InvokeInstruction;
                    if(storage||method.equals("tick")&&(n==39||n==54)||method.equals("regulator")&&(n==259||n==283)
                        ||method.equals("setCharge")&&n==46)mark(c,n);
                    if(i instanceof ReturnInstruction){
                        if(i.opcode()==Opcode.IRETURN)c.istore(ret);
                        c.lload(h).ldc(exit++);
                        if(i.opcode()==Opcode.IRETURN)c.iload(ret);else c.iconst_0();
                        call(c,"leave","(JII)V");
                        if(i.opcode()==Opcode.IRETURN)c.iload(ret);
                    }
                    c.with(part);
                    if(method.equals("tick")&&n==39)mark(c,42);
                    if(method.equals("process")&&n==0){c.istore(tmp).lload(h).iload(tmp);call(c,"check","(JI)V");c.iload(tmp);}
                    if(storage)mark(c,-n);
                }
                public void atEnd(CodeBuilder c){
                    Pins.require(remaining.isEmpty(),"missing offset");
                    for(var handler:originalHandlers)c.with(handler);
                    if(passive)return;
                    var end=c.newBoundLabel();
                    c.exceptionCatchAll(start,end,end);
                    c.astore(err).lload(h).iconst_m1().iconst_0();call(c,"leave","(JII)V");c.aload(err);
                    c.athrow();
                }
            }));
        });
        if(!owner.equals("TickerTask")){
            var errors=CF.verify(out);
            if(!errors.isEmpty())throw new IllegalArgumentException(errors.toString());
        }
        return owner.equals("TickerTask")?raw:out;
    }
    static Map<String,byte[]> stage(Map<String,byte[]> trusted,Map<String,byte[]> supplied)throws Exception{
        var result=new TreeMap<String,byte[]>();
        var found=new HashSet<String>();
        Pins.require(supplied.keySet().equals(trusted.keySet()),"missing");
        for(var e:supplied.entrySet()){
            String name=e.getKey();
            Pins.require(Arrays.equals(e.getValue(),trusted.get(name)),"modified");
            var bytes=adapt(name,e.getValue(),found);
            result.put(name,bytes);
            System.out.println(name+" "+Pins.hash(e.getValue())+" -> "+Pins.hash(bytes));
        }
        Pins.require(found.equals(plan.keySet()),"coverage");
        return result;
    }
    public static void main(String[] args)throws Exception{
        plan(Path.of("sites.txt"));
        var raw=Pins.originals(Path.of(args[0]));
        stage(raw,raw);
        System.out.println("preflight "+plan.size()+" methods");
    }
}
