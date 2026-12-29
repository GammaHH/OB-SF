import java.util.*;
import java.util.concurrent.*;
import java.nio.file.*;

final class SessionControls {
    static void sameWorker()throws Throwable{
        var worker=Executors.newSingleThreadExecutor();
        try{
            var k=Suite.key();
            var r=Suite.b.getConstructor().newInstance();
            Projection.reset(r,0);Projection.position=k;Projection.refs();
            var ref=Projection.location;
            var old=Bridge.register(k,r,k,ref,"COBBLE_PRESS",5,2,50,20);
            var owner=worker.submit(()->{
                ProbeTest.enter("regulator",null,null,0);
                ProbeTest.mark(259);
                return Thread.currentThread();
            }).get();
            Bridge.disable();
            worker.submit(()->ProbeTest.leave(0,1)).get();
            Bridge.openOffline();
            var d=Bridge.register(k,r,k,ref,"COBBLE_PRESS",5,2,50,20);
            worker.submit(()->{
                Suite.ok(Thread.currentThread()==owner,"same worker");
                r.getClass().getMethod("setCharge",Object.class,int.class).invoke(r,ref,30);
                return true;
            }).get();
            Controls.reason(d,"source");
            Suite.ok(!d.facts.contains("SITE 259")&&old.revoked,"stale attribution");
            worker.submit(()->Bridge.fixtureDispatch(k)).get();
            Bridge.disable();Bridge.openOffline();
            var fresh=Bridge.register(k,r,k,ref,"COBBLE_PRESS",5,2,50,30);
            worker.submit(()->{
                Suite.ok(Thread.currentThread()==owner,"same worker");
                r.getClass().getMethod("tick",Object.class,Object.class).invoke(r,Projection.block,Projection.menu);
                return true;
            }).get();
            Controls.reason(fresh,"unverified dispatch");
            worker.submit(()->{
                ProbeTest.enter("regulator",null,null,0);ProbeTest.mark(283);
                ProbeTest.enter("setCharge",r,ref,40);ProbeTest.mark(57);
            }).get();
            Bridge.openOffline();
            Controls.reason(fresh,"previous session");
            var newest=Bridge.register(k,r,k,ref,"COBBLE_PRESS",5,2,50,28);
            worker.submit(()->{
                Suite.ok(Thread.currentThread()==owner&&Bridge.top()==null&&Bridge.writes.get().isEmpty(),"stale write");
                ProbeTest.mark(-57);
                ProbeTest.enter("getCharge",r,ref,0);ProbeTest.leave(28,0);
                ProbeTest.leave(0,0);ProbeTest.leave(0,1);
                Suite.ok(Bridge.top()==null&&Bridge.writes.get().isEmpty(),"unbalanced");
            }).get();
            Suite.ok(newest.fixtureClean()&&newest.facts.equals(List.of("UNVERIFIED REGISTRATION STARTUP","READ 28"))
                &&newest.sequence==0&&Bridge.enabled&&!Bridge.faulted,newest.facts);
            Suite.remove(newest);
            System.out.println("C7-09 PASS same worker old regulator, dispatch, in-flight write and return");
        }finally{worker.shutdownNow();}
    }
    static Bridge.Device begin()throws Exception{
        var d=Suite.fixture(0);
        Controls.enter(d);ProbeTest.power(20,2);
        return d;
    }
    static void child(Bridge.Device d,int exit){
        ProbeTest.enter("process",d.receiver,Projection.block,0);
        ProbeTest.clock(exit==0?11:15);ProbeTest.leave(exit<2?1:0,exit);
    }
    static void close(Bridge.Device d){
        ProbeTest.leave(0,-1);Suite.remove(d);
    }
    static void negatives()throws Throwable{
        var d=begin();ProbeTest.mark(39);child(d,0);child(d,0);Controls.reason(d,"parent");close(d);
        d=begin();child(d,0);Controls.reason(d,"parent");close(d);
        d=begin();ProbeTest.mark(39);child(d,0);ProbeTest.mark(42);ProbeTest.mark(54);
        ProbeTest.leave(0,0);Controls.reason(d,"missing debit");Suite.remove(d);
        d=begin();ProbeTest.mark(39);child(d,3);ProbeTest.mark(42);ProbeTest.mark(54);Controls.reason(d,"pair");close(d);
        d=Suite.fixture(0);Controls.enter(d);ProbeTest.power(20,1);Controls.reason(d,"power");close(d);
        d=Suite.fixture(0);ProbeTest.enter("regulator",null,null,0);ProbeTest.mark(259);
        ProbeTest.enter("setCharge",d.receiver,Projection.location,20);ProbeTest.mark(46);ProbeTest.leave(0,0);
        Controls.reason(d,"missing read");
        var target=d;
        Thread overlap=new Thread(()->{Controls.enter(target);ProbeTest.leave(0,-1);});
        overlap.start();overlap.join();Controls.reason(d,"overlap");close(d);
        d=Suite.fixture(0);ProbeTest.enter("regulator",null,null,0);ProbeTest.mark(283);
        ProbeTest.enter("setCharge",d.receiver,Projection.location,25);
        ProbeTest.storage(Projection.location,"energy-charge","25");ProbeTest.leave(0,0);
        Controls.reason(d,"bypass");ProbeTest.leave(0,-1);close(d);
        var lines=Files.readAllLines(Path.of("bridge-pins.txt"));
        var altered=new ArrayList<>(lines);
        altered.replaceAll(s->s.startsWith("Bridge$Write.class ")?"Bridge$Write.class "+"0".repeat(64):s);
        try{Gate.checkFamily(Suite.BRIDGE,Bridge.class,altered);throw new AssertionError("nested digest");}
        catch(IllegalArgumentException ex){Suite.ok(ex.getMessage().equals("bridge bytes Bridge$Write"),ex);}
        System.out.println("C7-10 PASS parent, double child, debit, read, storage, false, overlap, threshold, reopen, nested pin");
    }
}
