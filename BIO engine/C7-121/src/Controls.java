import java.util.*;

final class Controls {
    static void reason(Bridge.Device d,String r){
        Suite.ok(d.held&&d.facts.contains("HOLD "+r),r+" "+d.facts);
        System.out.println("NEGATIVE "+r);
    }
    static void enter(Bridge.Device d){
        Bridge.fixtureDispatch(d.key);
        ProbeTest.enter("tick",d.receiver,new Bridge.Snapshot(d.key),0);
    }
    static void negative()throws Throwable{
        var d=Suite.fixture(0);
        Projection.invoke("tick",Projection.block,Projection.menu);
        reason(d,"unverified dispatch");
        Suite.remove(d);
        d=Suite.fixture(0);ProbeTest.enter("tick",new Object(),Projection.block,0);
        ProbeTest.leave(0,0);reason(d,"receiver");Suite.remove(d);
        d=Suite.fixture(0);Bridge.lookup(new Object());reason(d,"unsafe position");Suite.remove(d);
        d=Suite.fixture(0);enter(d);Suite.remove(d);ProbeTest.leave(0,0);reason(d,"old return");
        d=Suite.fixture(0);enter(d);ProbeTest.power(20,2);ProbeTest.leave(0,0);
        reason(d,"no power evidence");Suite.remove(d);
        d=Suite.fixture(0);Suite.tick();Projection.time=9;Suite.tick();reason(d,"clock");Suite.remove(d);
        d=Suite.fixture(0);Projection.badActual=true;Suite.tick();reason(d,"commit value");Suite.remove(d);
        d=Suite.fixture(0);Projection.energy=19;Suite.tick();reason(d,"read discontinuity");reason(d,"write before");Suite.remove(d);
        for(int i=0;i<2;i++){
            d=Suite.fixture(0);enter(d);ProbeTest.mark(39);
            ProbeTest.enter("process",d.receiver,Projection.block,0);ProbeTest.clock(i==0?11:15);
            ProbeTest.leave(i,0);reason(d,i==0?"result":"cadence");ProbeTest.leave(0,-1);Suite.remove(d);
        }
        d=Suite.fixture(0);enter(d);ProbeTest.mark(39);ProbeTest.enter("process",d.receiver,Projection.block,0);
        ProbeTest.clock(11);ProbeTest.leave(1,0);ProbeTest.mark(42);ProbeTest.mark(54);
        Projection.invoke("removeCharge",Projection.location,3);
        reason(d,"wrong cost");ProbeTest.leave(0,-1);Suite.remove(d);
        d=Suite.fixture(0);Suite.regulate(259,5);reason(d,"decreasing supply");Suite.remove(d);
        d=Suite.fixture(0);ProbeTest.enter("regulator",null,null,0);ProbeTest.mark(259);
        ProbeTest.enter("setCharge",new Object(),Suite.key(),10);ProbeTest.leave(0,0);
        Projection.invoke("setCharge",Projection.location,30);ProbeTest.leave(0,1);
        reason(d,"source");Suite.remove(d);
        d=Suite.fixture(0);enter(d);
        var errors=new java.util.concurrent.atomic.AtomicReference<Throwable>();
        Thread t=new Thread(()->{try{Suite.regulate(259,30);}catch(Throwable ex){errors.set(ex);}});
        t.start();t.join();Suite.ok(errors.get()==null,"worker");reason(d,"overlap");ProbeTest.leave(0,-1);Suite.remove(d);
    }
    static void split()throws Throwable{
        var a=Suite.fixture(0);
        var other=Suite.key();
        var b=Bridge.register(other,a.receiver,other,new Bridge.Snapshot(other),a.registry,5,2,50,20);
        for(var key:List.of(a.key,b.key,Suite.key(),a.key)){
            Projection.position=key;Projection.energy=key.equals(a.key)?a.balance:20;Suite.tick();
        }
        Suite.ok(a.step==2&&a.balance==16&&b.step==1&&b.balance==18&&a.fixtureClean()&&b.fixtureClean(),"positions");
        Suite.ok(a.clockId.equals(b.clockId),"plugin clock");
        enter(a);ProbeTest.mark(39);
        var result=Suite.b.getMethod("process",Object.class,Object.class)
            .invoke(a.receiver,new Bridge.Snapshot(b.key),Projection.menu);
        Suite.ok(Boolean.TRUE.equals(result),"child return");
        ProbeTest.mark(42);reason(a,"pair");reason(b,"parent");ProbeTest.leave(0,-1);
        Suite.remove(a);Suite.remove(b);
    }
    static void revoke()throws Throwable{
        var d=Suite.fixture(0);Suite.tick();Bridge.disable();reason(d,"disabled");
        Suite.tick();Bridge.openOffline();
        Suite.ok(!d.sessionId.equals(Bridge.session)&&!d.captureId.equals(Bridge.capture)&&Bridge.lookup(Projection.block)==null,"session");
        var e=Suite.fixture(0);Suite.tick();ProbeTest.leave(0,0);
        Suite.ok(Bridge.faulted&&!Bridge.enabled&&e.revoked,"fault");reason(e,"disabled");
    }
}
