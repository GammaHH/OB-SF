import java.nio.file.*;
import java.util.*;

public final class Suite {
    static final Path DIR=Path.of("input"), BRIDGE=Path.of("classes/Bridge.class").toAbsolutePath();
    static final ClassLoader LOADER=ClassLoader.getSystemClassLoader();
    static final List<String> PROFILE=List.of("MachineBlock");
    static String bridgeHash;
    static Map<String,byte[]> raw;
    static Class<?> a,b;
    static int tests;
    static void ok(boolean condition,Object reason){if(!condition)throw new AssertionError(reason);}
    static void pass(int n,String desc){
        ok(!Bridge.faulted&&Bridge.calls.get().isEmpty()&&Bridge.writes.get().isEmpty(),"bridge fault "+n);
        System.out.println("T"+n+" PASS "+desc);tests++;
    }
    interface Trial{void run()throws Exception;}
    static void reject(Trial t)throws Exception{
        try{t.run();throw new AssertionError("allowed");}catch(IllegalArgumentException|ClassNotFoundException expected){}
    }
    static Bridge.Key key(){return new Bridge.Key(UUID.randomUUID(),1,2,3);}
    static Bridge.Device register(Object r,Object block,Object location){
        return Bridge.register((Bridge.Key)block,r,block,block,"COBBLE_PRESS",5,2,50,20);
    }
    static Bridge.Device fixture(int branch)throws Exception{
        Object r=b.getConstructor().newInstance();
        Projection.reset(r,branch);
        return Bridge.register(Projection.position,r,Projection.block,Projection.location,"COBBLE_PRESS",5,2,50,Projection.energy);
    }
    static void remove(Bridge.Device d){Bridge.delete(d,false,true);}
    static void tick()throws Throwable{Projection.refs();Bridge.fixtureDispatch(Projection.position);Projection.invoke("tick",Projection.block,Projection.menu);}
    static List<Integer> state(){return List.of(Projection.energy,Projection.stock,Projection.produced);}
    static void group()throws Exception{
        var alternate=Files.createTempDirectory(Path.of("."),"correct-file-").resolve("Bridge.class");
        Files.copy(BRIDGE,alternate);
        try{Gate.verifyBoot(alternate.toAbsolutePath(),bridgeHash,LOADER);throw new AssertionError("loaded bytes");}
        catch(IllegalArgumentException ex){ok("boot source".equals(ex.getMessage()),ex);}
        Gate.requireBootstrap(Bridge.class);
        try{Gate.requireBootstrap(ClassLoader.getSystemClassLoader().loadClass("java.sql.Driver"));throw new AssertionError("loader");}
        catch(IllegalArgumentException ex){ok("boot loader".equals(ex.getMessage()),ex);}
        try(var gate=new Gate(DIR)){
            reject(()->gate.prepare(Set.of("P5","C7"),Set.of(),PROFILE,LOADER,raw,BRIDGE,bridgeHash));
            reject(()->gate.prepare(Set.of("C7"),Set.of("MachineBlock"),PROFILE,LOADER,raw,BRIDGE,bridgeHash));
            reject(()->gate.prepare(Set.of("C7"),Set.of(),List.of("MachineBlock","MachineBlock"),LOADER,raw,BRIDGE,bridgeHash));
            var missing=new TreeMap<>(raw);missing.remove("AbstractMachineBlock");
            reject(()->gate.prepare(Set.of("C7"),Set.of(),PROFILE,LOADER,missing,BRIDGE,bridgeHash));
            var bad=new TreeMap<>(raw);var bytes=bad.get("MachineBlock").clone();bytes=FixTests.changed(bytes);bad.put("MachineBlock",bytes);
            FixTests.reject("modified",()->gate.prepare(Set.of("C7"),Set.of(),PROFILE,LOADER,bad,BRIDGE,bridgeHash));
            FixTests.sites();
            var invisible=new ClassLoader(null){public Class<?> loadClass(String s)throws ClassNotFoundException{throw new ClassNotFoundException(s);}};
            reject(()->gate.prepare(Set.of("C7"),Set.of(),PROFILE,invisible,raw,BRIDGE,bridgeHash));
            reject(()->gate.prepare(Set.of("C7"),Set.of(),PROFILE,LOADER,raw,BRIDGE,"invalid"));
            gate.prepare(Set.of("C7"),Set.of(),PROFILE,LOADER,raw,BRIDGE,bridgeHash);
            reject(()->new Gate(DIR).prepare(Set.of("C7"),Set.of(),PROFILE,LOADER,raw,BRIDGE,bridgeHash));
            gate.activateOffline();gate.conflict();reject(gate::activateOffline);
            ok(!Bridge.enabled&&Arrays.equals(raw.get("MachineBlock"),Pins.originals(DIR).get("MachineBlock")),"group");
        }
        pass(12,"exclusive, late conflict, loader, adapter, absent class, bytes, single writer");
    }
    static void identity()throws Exception{
        Object r=new Object(),p=key(),q=key(),c=key();
        var x=register(r,p,new Object());var y=register(r,q,new Object());
        var tx=x.start();x.finish(tx);
        Thread other=new Thread(()->{var t=x.start();x.finish(t);});other.start();other.join();
        ok(x.fixtureClean()&&x.step==2,"sequential");pass(1,"sequential DIRECT tickets rotate workers");
        var u=register(r,key(),null);var active=u.start();
        Thread wrong=new Thread(()->u.finish(active));wrong.start();wrong.join();
        ok(!u.fixtureClean()&&u.live==active,"owner");u.finish(active);
        var v=register(r,key(),null);var first=v.start();ok(v.start()==null&&!v.fixtureClean(),"overlap");v.finish(first);
        pass(2,"foreign return and overlap held");
        for(Object pos:List.of(p,q,c,p)){
            ProbeTest.enter("tick",r,pos,0);ProbeTest.leave(0,-1);
        }
        ok(x.step==4&&y.step==1&&Bridge.lookup(c)==null,"split");
        pass(3,"same receiver A B C A, C unregistered");
        remove(x);
        var z=Bridge.register(x.key,r,p,new Bridge.Snapshot(x.key),x.registry,5,2,50,20);
        ok(z.generation!=x.generation&&Bridge.lookup(q)==y&&!y.key.world().equals(z.key.world()),"replacement");
        pass(4,"new generation and world isolation");
        Bridge.delete(z,true,false);ok(!z.pending&&!z.retired&&z.fixtureClean(),"cancel");
        Bridge.delete(z,false,false);var last=z.start();z.finish(last);
        ok(!z.fixtureClean()&&!z.retired&&Bridge.lookup(p)==z,"gap");remove(z);ok(Bridge.lookup(p)==null,"remove");
        pass(5,"queue versus commit");
        for(String id:Bridge.ALLOWED){var k=key();Bridge.register(k,r,k,new Bridge.Snapshot(k),id,5,2,50,20);}
        for(String id:List.of("DUST_EXTRACTOR","INFINITY_DUST_EXTRACTOR","X"))
            {var k=key();FixTests.reject("machine",()->Bridge.register(k,r,k,new Bridge.Snapshot(k),id,5,2,50,20));}
        pass(13,"six deterministic ids only");
    }
    static void branches()throws Throwable{
        for(int i=-2;i<4;i++){
            Projection.reset(a.getConstructor().newInstance(),i);Projection.views=i==-2?1:0;tick();var before=state();
            var d=fixture(i);Projection.views=i==-2?1:0;tick();
            String branch=i<0?"NO_POWER":List.of("EARLY","MADE","NO_SPACE","NO_RECIPE").get(i);
            System.out.println(branch+" "+before+" -> "+state()+" "+d.facts);
            ok(before.equals(state())&&d.fixtureClean()&&d.facts.contains(branch)&&d.balance==Projection.energy,branch);
            if(i==0)ok(d.facts.contains("CHECK COMMIT 1"),"EARLY source");
            if(i==1)ok(d.facts.contains("OUTPUT COMMIT 1"),"MADE source");
            ok(d.sequence==(i==0||i==1?1:0),"debit");remove(d);
        }
        pass(6,"powered and no power both viewer paths");
        pass(7,"four original process exits and Z checks");
        for(Class<?> cls:List.of(a,b)){
            Bridge.Device d=null;
            if(cls==b)d=fixture(1);else Projection.reset(a.getConstructor().newInstance(),1);
            Projection.explode=true;
            try{tick();throw new AssertionError("exception lost");}catch(RuntimeException ex){ok(ex==Projection.failure,"exception identity");}
            ok(state().equals(List.of(20,5,0)),"exception effect");
            if(d!=null){ok(!d.fixtureClean(),"throw hold");remove(d);}
        }
        pass(14,"paired JVM control-flow projections, exception identity, stock and energy");
    }
    static void invalid()throws Exception{
        var d=fixture(0);
        ProbeTest.enter("tick",d.receiver,Projection.block,0);ProbeTest.mark(39);
        ProbeTest.enter("process",d.receiver,Projection.block,0);ProbeTest.clock(11);ProbeTest.leave(1,0);
        Bridge.top().child++;ProbeTest.mark(42);ok(!d.fixtureClean(),"swap");ProbeTest.leave(0,-1);remove(d);
        d=fixture(1);ProbeTest.enter("tick",d.receiver,Projection.block,0);ProbeTest.mark(39);
        ProbeTest.enter("gap",null,key(),0);
        ProbeTest.enter("process",d.receiver,Projection.block,0);ok(!d.fixtureClean(),"gap");
        ProbeTest.leave(0,-1);ProbeTest.leave(0,-1);ProbeTest.leave(0,-1);remove(d);
        pass(8,"foreign child and sentinel");
    }
    static void extensions()throws Throwable{
        var d=fixture(0);tick();
        var errors=new java.util.concurrent.atomic.AtomicReference<Throwable>();
        Thread worker=new Thread(()->{
            try{Projection.time=12;tick();}catch(Throwable ex){errors.set(ex);}
        });
        worker.start();worker.join();
        ok(errors.get()==null&&d.fixtureClean()&&d.step==2&&d.balance==16&&d.clock==12,"T1 transformed");
        Projection.time=12;tick();Projection.time=16;tick();
        ok(d.fixtureClean()&&d.clock==16,"repeated and skipped");
        Projection.time=0;tick();ok(!d.fixtureClean(),"reset");remove(d);
        d=fixture(0);
        ProbeTest.enter("getCharge",d.receiver,Projection.location,0);
        ProbeTest.enter("getCharge",d.receiver,Projection.location,0);
        ProbeTest.leave(20,0);ProbeTest.leave(20,0);
        ok(Collections.frequency(d.facts,"READ 20")==1,"nested read");
        Projection.invoke("addCharge",Projection.location,2);
        ok(!d.fixtureClean()&&d.sequence==1&&d.balance==22&&d.facts.contains("OTHER COMMIT 1"),d.facts);
        remove(d);
        d=fixture(0);
        ProbeTest.enter("tick",d.receiver,Projection.block,0);ProbeTest.power(15,2);
        ok(!d.fixtureClean(),"power mismatch");ProbeTest.leave(0,-1);remove(d);
        System.out.println("Extended PASS paired worker rotation, clocks, nested read, addCharge, power");
    }
    static void regulate(int mode,int value)throws Throwable{
        Projection.amount=value;Projection.iterations=0;Projection.supplyMode=mode;
        Projection.invoke("regulator",Projection.block);
    }
    static void energy()throws Throwable{
        for(int mode:List.of(259,283)){
            var d=fixture(0);regulate(mode,30);
            ok(d.facts.contains("SITE "+mode)&&d.facts.contains("REGULATOR COMMIT 1")&&d.fixtureClean(),d.facts);remove(d);
        }
        var d=fixture(0);Projection.storageError=true;
        try{regulate(259,30);}catch(RuntimeException ex){ok(ex==Projection.failure,"storage error");}
        b.getMethod("getCharge",Object.class).invoke(Projection.machine,Projection.location);
        ok(!d.fixtureClean()&&d.sequence==0&&d.facts.contains("REREAD 20")&&d.facts.contains("REGULATOR UNKNOWN 0"),d.facts);remove(d);
        d=fixture(0);Projection.postError=true;
        try{regulate(259,30);}catch(RuntimeException ex){ok(ex==Projection.failure,"post error");}
        ok(d.facts.contains("HOLD regulator exception")&&d.balance==30&&d.facts.contains("REGULATOR COMMIT 1"),d.facts);remove(d);
        pass(9,"UNKNOWN with reread and COMMIT before exception");
        for(int amount:List.of(50,60)){
            d=fixture(0);d.balance=Projection.energy=50;
            regulate(259,amount);
            ok(!d.fixtureClean()==(amount==60)&&d.facts.contains("REGULATOR "+(amount==60?"FAILED":"UNCHANGED")+" 0"),d.facts);remove(d);
        }
        pass(10,"equal and clipped SET");
        d=fixture(0);
        var store=b.getMethod("addBlockInfo",Object.class,String.class,String.class,boolean.class);
        store.invoke(null,Projection.location,"other","3",true);
        ok(d.fixtureClean()&&d.facts.contains("NON_ENERGY"),d.facts);
        for(String s:List.of("19","20"))store.invoke(null,Projection.location,"energy-charge",s,true);
        ok(Collections.frequency(d.facts,"HOLD bypass")==2,"bypass");remove(d);
        pass(11,"two cancelling bypass writes");
    }
    public static void main(String[] args)throws Throwable{
        bridgeHash=args[1];
        Weave.plan(Path.of("sites.txt"));
        raw=Pins.originals(DIR);
        group();
        try(var gate=new Gate(DIR)){
            gate.prepare(Set.of("C7"),Set.of(),PROFILE,LOADER,raw,BRIDGE,bridgeHash);
            a=Projection.build(raw);b=Projection.build(gate.activateOffline());
            identity();branches();invalid();energy();extensions();Controls.split();Controls.negative();SessionControls.sameWorker();SessionControls.negatives();FixTests.run();Controls.revoke();
            FixTests.reject("disabled",gate::activateOffline);
        }
        ok(tests==14&&!Bridge.enabled,"completion");
        System.out.println("14/14 offline, runtime disabled");
    }
}
