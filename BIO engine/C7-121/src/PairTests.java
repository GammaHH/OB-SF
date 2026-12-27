import java.util.*;
import java.lang.classfile.*;
import java.lang.constant.*;
import java.lang.invoke.*;

public final class PairTests {
    static final Object receiver=new Object();
    static final Bridge.Key key=new Bridge.Key(UUID.randomUUID(),1,2,3);
    public static final RuntimeException original=new RuntimeException("original");
    static MethodHandle body;
    static int calls;
    static void nestedRoot(String m){Bridge.enter(m,receiver,key,0);}
    static void otherCaller(){nestedRoot("other");}
    static void nested(){Bridge.enter("other",receiver,Suite.key(),0);}
    static MethodHandle guarded(boolean throwing,boolean stress)throws Throwable{
        var name=ClassDesc.of("Boundary");
        byte[] bytes=ClassFile.of().build(name,b->b.withMethodBody("body",
            MethodTypeDesc.ofDescriptor("(Ljava/lang/Object;Ljava/lang/Object;)I"),9,c->{
                c.ldc("getCharge").aload(0).aload(1).iconst_0();
                Weave.call(c,"enter","(Ljava/lang/String;Ljava/lang/Object;Ljava/lang/Object;I)J");
                c.lstore(2);
                if(!stress)Weave.call(c,"absentForTest","()V");
                c.lload(2).iconst_0().ldc(20);Weave.call(c,"leave","(JII)V");
                if(throwing)c.getstatic(ClassDesc.of("PairTests"),"original",ClassDesc.of("java.lang.RuntimeException")).athrow();
                else c.ldc(20).ireturn();
            }));
        var lookup=MethodHandles.lookup().defineHiddenClass(bytes,true);
        return lookup.findStatic(lookup.lookupClass(),"body",MethodType.methodType(int.class,Object.class,Object.class));
    }
    static void descend()throws Throwable{
        int result=(int)body.invokeExact(receiver,(Object)key);
        if(result!=20)throw new AssertionError("changed result");
        calls++;descend();
    }
    public static void main(String[] args)throws Throwable{
        String rule=args[0];
        Bridge.openOffline();
        var d=Bridge.register(key,receiver,key,key,"COBBLE_PRESS",5,2,50,20);
        switch(rule){
            case "setCharge","addCharge","removeCharge" -> {
                Weave.plan(java.nio.file.Path.of("sites.txt"));
                var raw=Pins.originals(java.nio.file.Path.of("input"));
                int amount=rule.equals("setCharge")?30:2;
                Projection.injected=rule.equals("setCharge")?57:rule.equals("addCharge")?65:64;
                int expected=rule.equals("setCharge")?30:rule.equals("addCharge")?22:18;
                for(var originalOrWoven:List.of(raw,Weave.stage(raw,raw))){
                    var c=Projection.build(originalOrWoven);
                    Projection.reset(c.getConstructor().newInstance(),0);
                    Bridge.register(Projection.position,Projection.machine,Projection.block,Projection.location,"COBBLE_PRESS",5,2,50,20);
                    Projection.amount=amount;Projection.invoke(rule,Projection.location,amount);
                    Suite.ok(Projection.energy==expected,"protected "+rule);
                }
            }
            case "rootReg","nextSet","nextGet","nextStorage" -> {
                long h=Bridge.enter("regulator",null,null,0);Bridge.mark(h,259);
                switch(rule){
                    case "rootReg" -> nestedRoot("regulator");
                    case "nextSet" -> Bridge.enter("setCharge",receiver,key,30);
                    case "nextGet" -> Bridge.enter("getCharge",receiver,key,0);
                    default -> Bridge.storage(key,"other","test");
                }
            }
            case "missingParent" -> { nested(); otherCaller(); }
            case "lost" -> {
                long outer=Bridge.enter("tick",receiver,key,0);
                nested();
                Bridge.leave(outer,0,0);
            }
            case "root" -> {
                Bridge.enter("regulator",null,null,0);
                nestedRoot("tick");
            }
            case "mark" -> Bridge.mark(0,39);
            case "power" -> Bridge.power(0,20,2);
            case "clock" -> Bridge.check(0,11);
            case "wrong" -> {
                long h=Bridge.enter("process",receiver,key,0);
                Bridge.check(h+1,11);
            }
            case "stale" -> {
                long old=Bridge.enter("tick",receiver,key,0);
                Bridge.openOffline();
                var fresh=Bridge.register(key,receiver,key,key,"COBBLE_PRESS",5,2,50,20);
                long current=Bridge.enter("getCharge",receiver,key,0);
                Bridge.mark(old,39);Bridge.power(old,1,2);Bridge.check(old,0);Bridge.leave(old,0,0);
                Suite.ok(Bridge.top()!=null&&Bridge.top().id==current&&fresh.fixtureClean()&&!Bridge.faulted,"stale");
                Bridge.leave(current,0,20);
                System.out.println("PASS stale");return;
            }
            case "return","throw" -> {
                boolean throwing=rule.equals("throw");
                body=guarded(throwing,false);
                try{
                    int result=(int)body.invokeExact(receiver,(Object)key);
                    Suite.ok(!throwing&&result==20,"return preserved");
                }catch(RuntimeException ex){Suite.ok(throwing&&ex==original,"throw preserved");}
            }
            case "stack" -> {
                body=guarded(false,true);
                try{descend();throw new AssertionError("no exhaustion");}
                catch(StackOverflowError limit){
                    Suite.ok(calls>0,"depth");
                    Suite.ok(Bridge.top()==null||!d.fixtureClean(),"clean residual");
                    System.out.println("PASS stack depth="+calls+" faulted="+Bridge.faulted+" residual="+(Bridge.top()!=null));
                    return;
                }
            }
            case "cleanup" -> {
                Bridge.calls=new ThreadLocal<>(){
                    public java.util.Deque<Bridge.Frame> get(){throw new StackOverflowError();}
                    public void remove(){throw new StackOverflowError();}
                };
                Bridge.enter("getCharge",receiver,key,0);
                Bridge.broken();
            }
            case "fault" -> {
                Bridge.faulted=true;
                Suite.ok(!d.fixtureClean(),"global fault");
                try{Bridge.openOffline();throw new AssertionError("fault reopen");}
                catch(IllegalStateException ex){Suite.ok("faulted".equals(ex.getMessage()),ex);}
                System.out.println("PASS fault");return;
            }
            default -> throw new AssertionError(rule);
        }
        Suite.ok(Bridge.faulted&&!Bridge.enabled&&!d.fixtureClean(),"FAULT "+rule);
        System.out.println("PASS "+rule);
    }
}
