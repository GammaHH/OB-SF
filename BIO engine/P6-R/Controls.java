import java.nio.file.*;
import java.util.concurrent.*;
public class Controls {
    static void await(CountDownLatch latch)throws Exception{
        if(!latch.await(3,TimeUnit.SECONDS))throw new AssertionError("timeout");
    }
    static FutureTask<Void> run(Callable<Void> action){
        var task=new FutureTask<>(action);
        Thread.ofPlatform().daemon().start(task);
        return task;
    }
    static void locking(boolean invert)throws Exception{
        var device=new Object();
        var lock=new Object();
        var held=new CountDownLatch(1);
        var inside=new CountDownLatch(1);
        var done=new CountDownLatch(1);
        var other=run(()->{
            synchronized(lock){
                held.countDown();
                await(inside);
                Collector.observe(new Object(),"untracked",0);
                done.countDown();
            }
            return null;
        });
        var owner=run(()->{
            await(held);
            var c=new Collector((m,s,a)->{
                inside.countDown();
                if(invert){synchronized(lock){Probe.check(done.getCount()==0);}}
                else await(done);
            });
            c.start(device);
            try{Collector.observe(device,"observed",0);}
            finally{c.stop(device);}
            Probe.check(c.count==1&&c.failures==0);
            return null;
        });
        owner.get(5,TimeUnit.SECONDS);
        other.get(5,TimeUnit.SECONDS);
    }
    public static void main(String[] args)throws Exception{
        locking(false);
        locking(true);
        var device=new Object();
        var c=new Collector((m,s,a)->Collector.observe(m,s,0));
        c.start(device);
        try{
            Collector.observe(device,"recursive",0);
            Probe.check(c.count==1&&c.dropped==1);
            var tasks=new java.util.ArrayList<FutureTask<Void>>();
            for(int i=0;i<8;i++)tasks.add(run(()->{
                for(int j=0;j<100;j++)Collector.observe(device,"other",1);
                return null;
            }));
            for(var t:tasks)t.get(5,TimeUnit.SECONDS);
            Probe.check(c.abrupt==800&&c.dropped==801);
        }finally{c.stop(device);}
        var bytes=Files.readAllBytes(Path.of(args[0]));
        for(var a:Preflight.RESEARCH)Preflight.reject("disabled",()->Core.forRuntime(bytes,a));
        Preflight.reject("disabled",()->Core.forRuntime(bytes,Probe.toy("step","(I)V",1)));
        Preflight.reject("empty",()->Core.research(bytes));
        Preflight.reject("method",()->Core.research(bytes,Probe.toy("step","()V",1)));
        Preflight.reject("sites",()->Core.research(bytes,Probe.toy("step","(I)V",2)));
        Preflight.reject("class",()->Core.research(new byte[0],Probe.toy("step","(I)V",1)));
        System.out.println("L1 L2 reentry concurrency disabled research guards PASS");
    }
}
