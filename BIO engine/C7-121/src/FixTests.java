import java.lang.classfile.*;
import java.lang.classfile.instruction.*;
import java.lang.constant.*;
import java.util.*;

final class FixTests {
    static void ok(boolean b,String msg){Suite.ok(b,msg);}
    static void reject(String why,Suite.Trial trial)throws Exception{
        try{trial.run();throw new AssertionError("missed "+why);}
        catch(IllegalArgumentException e){ok(why.equals(e.getMessage()),e.toString());}
        System.out.println("REJECT "+why);
    }
    static byte[] changed(byte[] original){
        var copy=original.clone();
        var m=Pins.CF.parse(original).methods().stream().filter(x->x.methodName().equalsString("process")).findFirst().orElseThrow();
        var bytes=((java.lang.classfile.attribute.CodeAttribute)m.code().get()).codeArray();
        int i=Collections.indexOfSubList(box(copy),box(bytes));
        ok(i>=0&&copy[i+11]==4,"pin EARLY true");
        copy[i+11]=3;
        ok(Weave.CF.verify(copy).isEmpty(),"parseable instruction change");
        return copy;
    }
    static List<Byte> box(byte[] bytes){var b=new ArrayList<Byte>();for(byte x:bytes)b.add(x);return b;}
    static void sites()throws Exception{
        var cf=ClassFile.of(ClassFile.DeadCodeOption.KEEP_DEAD_CODE,ClassFile.StackMapsOption.DROP_STACK_MAPS);
        var bytes=cf.build(ClassDesc.of("SiteCase"),b->b.withVersion(49,0).withMethodBody("probe",MethodTypeDesc.ofDescriptor("()V"),9,c->{
            var end=c.newLabel();c.goto_(end).nop().labelBinding(end).return_();
        }));
        String k="TickerTask.probe()V";
        try{
            Weave.plan.put(k,Map.of(4,"RETURN"));
            Weave.adapt("TickerTask",bytes,new HashSet<>());
            Weave.plan.put(k,Map.of(4,"NOP"));
            reject("missing site",()->Weave.adapt("TickerTask",bytes,new HashSet<>()));
            Weave.plan.put(k,Map.of(6,"NOP"));
            reject("missing offset",()->Weave.adapt("TickerTask",bytes,new HashSet<>()));
            Weave.plan.put(k,Map.of(3,"NOP"));
            reject("unreachable site",()->Weave.adapt("TickerTask",bytes,new HashSet<>()));
            reject("coverage",()->Weave.stage(Suite.raw,Suite.raw));
        }finally{Weave.plan.remove(k);}
        var changed=java.nio.file.Files.createTempFile(java.nio.file.Path.of("."),"bad-plan",".txt");
        java.nio.file.Files.writeString(changed,"Unknown.test()V");
        try{reject("plan",()->Weave.plan(changed));}finally{Weave.plan.remove("Unknown.test()V");}
        var original=Suite.raw.get("EnergyNetComponent");
        var changedHandler=Pins.CF.transformClass(Pins.CF.parse(original),(builder,element)->{
            if(element instanceof MethodModel method&&method.methodName().equalsString("setCharge")){
                builder.transformMethod(method,MethodTransform.transformingCode(new CodeTransform(){
                    public void atStart(CodeBuilder c){c.nop();}
                    public void accept(CodeBuilder c,CodeElement e){c.with(e);}
                }));
            }else builder.with(element);
        });
        reject("catch site",()->Weave.adapt("EnergyNetComponent",changedHandler,new HashSet<>()));
    }
    static void storage()throws Throwable{
        var location=Object.class;
        var set=Suite.b.getMethod("setBlockInfo",location,Object.class,boolean.class);
        var add=Suite.b.getMethod("addBlockInfo",location,String.class,String.class,boolean.class);
        var d=Suite.fixture(0);
        for(Object cfg:List.of(19,20,Map.of("id","DUST_EXTRACTOR"),Map.of())){
            set.invoke(null,Projection.location,cfg,true);
            ok(d.facts.contains("HOLD bulk bypass"),"bulk bypass");
            ok(d.retired&&Bridge.lookup(Projection.location)==null,"bulk retired");
            d=Bridge.register(d.key,d.receiver,d.key,d.key,d.registry,5,2,50,20);
        }
        Suite.remove(d);
        for(int i=0;i<3;i++){
            d=Suite.fixture(0);
            var other=Suite.key();
            var second=Bridge.register(other,d.receiver,other,other,d.registry,5,2,50,20);
            ProbeTest.storage(Projection.location,"other","test");
            if(i!=0)ProbeTest.mark(34);
            set.invoke(null,i==1?other:Projection.location,19,true);
            if(i==2){
                ok(d.fixtureClean(),"one lawful delegation");
                set.invoke(null,Projection.location,20,true);
            }
            ok((i==1?second:d).facts.contains("HOLD bulk bypass"),"delegation "+i);
            ProbeTest.leave(0,0);
            if(!second.retired)Suite.remove(second);if(!d.retired)Suite.remove(d);
        }
        for(String id:new String[]{"DUST_EXTRACTOR",null}){
            d=Suite.fixture(0);add.invoke(null,Projection.location,"id",id,true);
            ok(d.retired&&d.facts.contains("HOLD id")&&Bridge.lookup(Projection.location)==null,"id "+id);
        }
        d=Suite.fixture(0);
        var k=Suite.key();
        var target=Bridge.register(k,d.receiver,k,k,d.registry,5,2,50,20);
        Suite.b.getMethod("moveLocationInfoUnsafely",location,location).invoke(null,Projection.location,k);
        ok(d.retired&&target.retired,"move");
        d=Suite.fixture(0);
        target=Bridge.register(k,d.receiver,k,k,d.registry,5,2,50,20);
        long mh=Bridge.bulk("moveLocationInfoUnsafely",Projection.location,k);
        Bridge.leave(mh,0,0);
        ok(d.retired&&target.retired,"move");
        d=Suite.fixture(0);
        Suite.b.getMethod("deleteLocationInfoUnsafely",location,boolean.class).invoke(null,Projection.location,true);
        ok(d.retired&&d.facts.contains("HOLD removed"),"actual deletion");
        System.out.println("J-01 PASS");
    }
    static void removal()throws Throwable{
        var d=Suite.fixture(0);ok(d.held,"held");var k=d.key;
        reject("duplicate position",()->Bridge.register(k,d.receiver,k,k,d.registry,5,2,50,20));
        Bridge.delete(d,true,false);ok(!d.pending&&d.fixtureClean()&&Bridge.lookup(k)==d,"cancelled");
        Bridge.delete(d,false,false);Controls.reason(d,"REMOVED");ok(!d.retired,"early commit");
        Suite.tick();ok(d.step==1&&d.facts.contains("HOLD generation"),"old step");
        Bridge.delete(d,false,true);
        var other=Bridge.register(k,d.receiver,k,k,d.registry,5,2,50,20);
        Bridge.delete(d,false,true);ok(Bridge.lookup(k)==other&&other.fixtureClean()&&d.facts.contains("HOLD stale delete"),"stale delete");
        Suite.remove(other);
        System.out.println("J-02 PASS");
    }
    static void caught()throws Throwable{
        var d=Suite.fixture(0);
        Projection.caughtAfter=true;
        try{Suite.regulate(259,30);}finally{Projection.caughtAfter=false;}
        ok(d.sequence==1&&d.facts.contains("REGULATOR COMMIT 1")&&d.facts.contains("HOLD CAUGHT"),"CAUGHT "+d.facts);
        Suite.remove(d);System.out.println("J-05 PASS");
    }
    static void run()throws Throwable{
        storage();removal();caught();
        var d=Suite.fixture(0);Suite.tick();Projection.invoke("tick",Projection.block,Projection.menu);
        Controls.reason(d,"unverified dispatch");Suite.remove(d);
        d=Suite.fixture(0);Projection.time=0;Suite.tick();Controls.reason(d,"clock");Suite.remove(d);
        Bridge.disable();long off=Bridge.enter("tick",null,null,0);
        Bridge.openOffline();d=Suite.fixture(0);
        long active=Bridge.enter("getCharge",d.receiver,d.key,0);
        Bridge.leave(off,0,0);ok(Bridge.top()!=null&&Bridge.top().id==active&&!Bridge.faulted,"disabled return");
        Bridge.leave(active,0,20);Suite.remove(d);
        System.out.println("J-04 PASS");
    }
}
