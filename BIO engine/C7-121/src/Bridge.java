import java.util.*;
import java.util.concurrent.atomic.*;

public final class Bridge {
    static final Set<String> ALLOWED=Set.of("EXTREME_FREEZER","COBBLE_PRESS","INGOT_FORMER",
        "INFINITY_INGOT_FORMER","URANIUM_EXTRACTOR","DECOMPRESSOR");
    record Key(UUID world,int x,int y,int z){}
    record Snapshot(Key key){}
    record Clock(ClassLoader loader,UUID plugin,String field){}
    static UUID session=UUID.randomUUID(),capture=UUID.randomUUID();
    static final String FIELD="InfinityExpansion:e20f4d43/AbstractAddon.slimefunTickCount()I";
    static final AtomicLong ids=new AtomicLong();
    static long next(){return ids.incrementAndGet();}
    static final class Device {
        final Clock clockId;
        final UUID sessionId=session,captureId=capture;
        final long generation=next();
        final Key key;
        final String registry;
        final Object receiver;
        final ClassLoader loader;
        final int period,cost,capacity;
        final List<String> facts=new ArrayList<>();
        volatile boolean held=true,retired,pending,revoked;
        boolean inRegulator;
        synchronized boolean fixtureClean(){return !faulted&&!revoked&&facts.stream().noneMatch(v->v.startsWith("HOLD "));}
        long clock=-1,sequence,step;
        int balance;
        boolean reread;
        Ticket live;
        Device(Key k,Object r,String id,int p,int c,int cap,int initial){
            key=k;receiver=r;loader=r.getClass().getClassLoader();registry=id;
            period=p;cost=c;capacity=cap;balance=initial;
            clockId=new Clock(loader,session,FIELD);
            facts.add("UNVERIFIED REGISTRATION STARTUP");
        }
        synchronized void note(String fact){facts.add(fact);}
        synchronized void fail(String reason){held=true;facts.add("HOLD "+reason);}
        synchronized Ticket start(){
            if(inRegulator)fail("overlap");
            if(retired||pending)fail("generation");
            if(live!=null){fail("overlap");return null;}
            return live=new Ticket(next(),Thread.currentThread(),++step);
        }
        synchronized void finish(Ticket t){
            if(t==null||t!=live||t.owner()!=Thread.currentThread()||retired){fail("ticket");return;}
            live=null;
        }
        synchronized void read(long value){
            if(value<=0||value<clock)fail("clock");
            clock=value;
        }
    }
    record Ticket(long id,Thread owner,long step){}
    static final Map<Key,Device> positions=new HashMap<>();
    static Key position(Object ref){
        if(ref instanceof Snapshot s)return s.key();
        if(ref instanceof Key k)return k;
        return null;
    }
    static synchronized void revoke(String reason){
        for(Device d:positions.values()){
            d.revoked=true;d.retired=true;d.fail(reason);
        }
        positions.clear();
    }
    static synchronized void openOffline(){
        if(faulted)throw new IllegalStateException("faulted");
        floor=next();
        revoke("previous session");
        session=UUID.randomUUID();capture=UUID.randomUUID();
        calls=ThreadLocal.withInitial(ArrayDeque::new);
        writes=ThreadLocal.withInitial(ArrayDeque::new);
        direct=new ThreadLocal<>();
        enabled=true;
    }
    static volatile ThreadLocal<Key> direct=new ThreadLocal<>();
    static synchronized void fixtureDispatch(Key k){if(enabled)direct.set(k);}
    static synchronized Device register(Key key,Object receiver,Object block,Object location,String id,int period,int cost,int capacity,int initial){
        if(!ALLOWED.contains(id))throw new IllegalArgumentException("machine");
        if(positions.containsKey(key))throw new IllegalArgumentException("duplicate position");
        if(period<=0||cost<=0||capacity<cost||initial<0||initial>capacity
            ||key.world()==null||block==null||location==null)throw new IllegalArgumentException("registration");
        if(!key.equals(position(block))||!key.equals(position(location)))throw new IllegalArgumentException("position");
        var d=new Device(key,receiver,id,period,cost,capacity,initial);
        positions.put(key,d);
        return d;
    }
    static synchronized void delete(Device d,boolean cancelled,boolean commit){
        if(positions.get(d.key)!=d){d.fail("stale delete");return;}
        if(cancelled){d.pending=false;return;}
        if(!commit)d.fail("REMOVED");
        d.pending=true;
        if(commit){
            d.retired=true;d.fail("removed");positions.remove(d.key);

        }
    }
    static synchronized Device lookup(Object ref){Key key=position(ref);
        if(key==null){for(Device d:positions.values())d.fail("unsafe position");return null;}
        return positions.get(key);}
    static final class Frame {
        final long id=next();
        final String method;
        final Device d;
        final Frame parent;
        Ticket ticket;
        final Set<Device> supplied=new HashSet<>();
        int mark,branch=-1;
        long child,expected,clock=-1;
        boolean authorized,charged,forwarded;
        Origin origin;
        int seen=-1;
        Frame(String m,Device dev,Frame p){method=m;d=dev;parent=p;}
    }
    static final class Write {
        final long id=next();
        final Device d;
        final String api,source;
        final int request,before;
        boolean armed,inside,stored;
        int observed=-1;
        boolean read;
        Write(Device dev,String method,String attribution,int amount){
            d=dev;api=method;source=attribution;request=amount;before=d.balance;
        }
    }
    static volatile ThreadLocal<Deque<Frame>> calls=ThreadLocal.withInitial(ArrayDeque::new);
    static volatile ThreadLocal<Deque<Write>> writes=ThreadLocal.withInitial(ArrayDeque::new);
    public static volatile boolean enabled;
    private static long floor;
    static boolean match(long h){
        if(!enabled||h==-1||h>0&&h<floor)return false;
        if(top()!=null&&top().id==h)return true;
        broken();return false;
    }
    static synchronized void disable(){
        enabled=false;revoke("disabled");direct.remove();
        calls.remove();
        writes.remove();
    }
    public static volatile boolean faulted;
    static void broken(){
        faulted=true;enabled=false;
        try{disable();}catch(Throwable ignored){}
    }
    record Origin(Class<?> owner,String method,String signature,int depth){}
    private static final StackWalker WALK=StackWalker.getInstance(StackWalker.Option.RETAIN_CLASS_REFERENCE);
    private static Origin origin(){
        return WALK.walk(stream->{
            var frames=stream.dropWhile(f->f.getDeclaringClass()==Bridge.class).toList();
            Frame parent=top();
            if(parent!=null&&parent.origin!=null){
                Origin o=parent.origin;
                int offset=frames.size()-o.depth;
                if(offset<=0)throw new IllegalStateException("missing leave");
                var caller=frames.get(offset);
                if(caller.getDeclaringClass()!=o.owner||!caller.getMethodName().equals(o.method)
                    ||!caller.getDescriptor().equals(o.signature))throw new IllegalStateException("missing parent");
            }
            var first=frames.getFirst();
            return new Origin(first.getDeclaringClass(),first.getMethodName(),first.getDescriptor(),frames.size());
        });
    }
    static Frame top(){return calls.get().peek();}
    public static synchronized long enter(String method,Object receiver,Object ref,int amount){
        try{
            if(!enabled)return -1;
            if((method.equals("tick")||method.equals("regulator"))&&top()!=null){broken();return -1;}
            var trace=origin();
            push(method,receiver,ref,amount);
            top().origin=trace;
            return top().id;
        }catch(Throwable t){faulted=true;enabled=false;try{broken();}catch(Throwable ignored){}return -1;}
    }
    private static void push(String method,Object receiver,Object ref,int amount){
        try{
            var p=top();
            int sourceSite=p!=null&&p.method.equals("regulator")?p.mark:0;
            if(sourceSite!=0)p.mark=0;
            Key dispatch=direct.get();
            if(method.equals("tick"))direct.remove();
            Device d=method.equals("regulator")?null:lookup(ref);
            boolean receiverBound=Set.of("tick","process","removeCharge","setCharge","addCharge","getCharge").contains(method);
            if(d!=null&&receiverBound&&receiver!=d.receiver){d.fail("receiver");d=null;}
            var f=new Frame(method,d,p);
            calls.get().push(f);
            if(method.equals("regulator"))return;
            if(d==null){
                if(p!=null&&p.d!=null&&p.authorized)p.d.fail("target");
                return;
            }
            if(method.equals("tick")){
                if(!d.key.equals(dispatch))d.fail("unverified dispatch");
                f.ticket=d.start();
            }else if(method.equals("process")){
                if(p==null||p.d!=d||p.mark!=39||p.expected!=0)d.fail("parent");
                else p.expected=f.id;
            }else if(method.endsWith("Charge")&&!method.equals("getCharge")){
                String source="OTHER";
                if(p!=null&&p.authorized&&amount!=d.cost)d.fail("wrong cost");
                if(p!=null&&p.d==d&&p.method.equals("tick")&&p.authorized&&method.equals("removeCharge")&&amount==d.cost){
                    source=p.branch==0?"CHECK":"OUTPUT";p.authorized=false;p.charged=true;
                }else if(p!=null&&p.method.equals("regulator")&&(sourceSite==259||sourceSite==283)&&method.equals("setCharge")){
                    source="REGULATOR";
                    synchronized(d){if(d.live!=null||d.inRegulator&&!p.supplied.contains(d))d.fail("overlap");d.inRegulator=true;p.supplied.add(d);}
                    d.note("SITE "+sourceSite);
                }else d.fail("source");
                writes.get().push(new Write(d,method,source,amount));
            }else if(method.equals("storage")){
                var w=writes.get().peek();
                if(w==null||w.d!=d||!w.armed||w.inside||p==null||!p.method.equals(w.api))d.fail("bypass");
                else {w.inside=true;w.armed=false;}
            }
        }catch(Throwable t){faulted=true;enabled=false;try{broken();}catch(Throwable ignored){}}
    }
    public static synchronized void power(long h,int balance,int threshold){
        try{if(!match(h))return;

            var f=top();
            if(f.d==null)return;
            if(f.seen!=-1||f.d.cost!=threshold||f.d.balance!=balance)f.d.fail("power");
            f.seen=balance;
        }catch(Throwable t){faulted=true;enabled=false;try{broken();}catch(Throwable ignored){}}
    }
    public static synchronized long storage(Object ref,String key,String value){
        try{
            if(!enabled)return -1;
            var trace=origin();
            var d=lookup(ref);
            if(d!=null&&"id".equals(key)&&!d.registry.equals(value)){
                d.fail("id");delete(d,false,true);
            }
            if(!"energy-charge".equals(key)){
                if(d!=null)d.note("NON_ENERGY");
                var f=new Frame("other",d,top());f.origin=trace;calls.get().push(f);return f.id;
            }
            long h=enter("storage",null,ref,0);actual(h,value);return h;
        }catch(Throwable t){faulted=true;enabled=false;try{broken();}catch(Throwable ignored){}return -1;}
    }
    public static synchronized long bulk(String method,Object ref,Object dest){
        try{
            if(!enabled)return -1;
            var trace=origin();var d=lookup(ref);var parent=top();
            if(method.equals("setBlockInfo")){
                if(d!=null){
                    if(parent==null||parent.d!=d||!parent.forwarded){d.fail("bulk bypass");delete(d,false,true);}
                    else parent.forwarded=false;
                }
            }else{
                if(d!=null)delete(d,false,true);
                if(method.equals("moveLocationInfoUnsafely")){
                    var target=lookup(dest);if(target!=null)delete(target,false,true);
                }
            }
            var f=new Frame(method,null,parent);f.origin=trace;calls.get().push(f);return f.id;
        }catch(Throwable t){faulted=true;enabled=false;try{broken();}catch(Throwable ignored){}return -1;}
    }
    private static void actual(long h,String value){
        try{if(!match(h))return;

            var w=writes.get().peek();
            if(w!=null&&w.inside&&top().d==w.d){
                try{w.observed=Integer.parseInt(value);}catch(NumberFormatException bad){w.d.fail("storage value");}
            }
        }catch(Throwable t){faulted=true;enabled=false;try{broken();}catch(Throwable ignored){}}
    }
    public static synchronized void mark(long h,int pc){
        try{if(!match(h))return;

            var f=top();
            if(pc==34&&(f.method.equals("storage")||f.method.equals("other"))){f.forwarded=true;return;}
            if(f.method.equals("regulator")){f.mark=pc;return;}
            var d=f.d;if(d==null)return;
            if(f.method.equals("tick")){
                if(pc==39&&f.mark==0)f.mark=39;
                else if(pc==42&&f.mark==39&&f.child!=0&&f.child==f.expected)f.mark=42;
                else if(pc==54&&f.mark==42&&(f.branch==0||f.branch==1)){
                    f.mark=54;f.authorized=true;
                }else d.fail("pair");
            }else if(f.method.endsWith("Charge")){
                var w=writes.get().element();
                if(pc==46)f.mark=pc;
                else if(pc<0){
                    if(!w.inside||w.stored)d.fail("storage");
                    else w.stored=true;
                }else w.armed=true;
            }
        }catch(Throwable t){faulted=true;enabled=false;try{broken();}catch(Throwable ignored){}}
    }
    public static synchronized void check(long h,int actual){
        try{if(!match(h))return;
var f=top();if(f.d!=null){f.d.read(actual);f.clock=actual;}}catch(Throwable t){faulted=true;enabled=false;try{broken();}catch(Throwable ignored){}}
    }
    public static synchronized void caught(long h){
        try{if(match(h)&&top().d!=null)top().d.fail("CAUGHT");}
        catch(Throwable t){faulted=true;enabled=false;try{broken();}catch(Throwable ignored){}}
    }
    static void settle(Frame f,boolean thrown){
        var w=writes.get().pop();var d=f.d;
        if(w.d!=d||!w.api.equals(f.method)){d.fail("write stack");return;}
        if(!w.read)d.fail("missing read");
        if(w.source.equals("REGULATOR")){

            if(w.observed>=0&&w.observed<w.before)d.fail("decreasing supply");
        }
        String status;
        if(w.stored){
            status="COMMIT";
            int after=switch(w.api){
                case "setCharge" -> Math.min(w.request,d.capacity);
                case "addCharge" -> Math.min(w.before+w.request,d.capacity);
                default -> Math.max(0,w.before-w.request);
            };
            if(w.before!=d.balance)d.fail("continuity");
            if(w.observed<0||w.observed!=after)d.fail("commit value");
            if(w.observed>=0)d.balance=w.observed;
            d.sequence++;
        }else if(w.inside||w.armed){status="UNKNOWN";d.reread=true;d.fail("storage reread required");}
        else if(f.mark==46&&w.request==w.before&&w.request<=d.capacity&&!thrown)status="UNCHANGED";
        else {status="FAILED";d.fail("write");}
        d.note(w.source+" "+status+" "+d.sequence);
    }
    public static synchronized void leave(long h,int exit,int value){
        try{
            if(!match(h))return;
            var f=calls.get().pop();var d=f.d;
            for(var target:f.supplied)synchronized(target){target.inRegulator=false;if(exit<0)target.fail("regulator exception");}
            if(d==null)return;
            boolean thrown=exit<0;
            if(thrown)d.fail("exception");
            if(d.retired)d.fail("old return");
            switch(f.method){
                case "tick" -> {
                    if(!thrown){
                        if(f.mark==54&&!f.charged)d.fail("missing debit");
                        else if(f.mark==0&&f.seen>=0&&f.seen<d.cost)d.note("NO_POWER");
                        else if(f.mark==0)d.fail("no power evidence");
                        else if(f.seen>=d.cost&&(f.mark==54&&f.charged&&!f.authorized||f.mark==42&&f.branch>=2))d.note("END");
                        else d.fail("tick");
                    }
                    d.finish(f.ticket);
                }
                case "process" -> {
                    if(!thrown){
                        if(exit>3||value!=(exit<2?1:0))d.fail("result");
                        else if(f.clock<0||(f.clock%d.period==0)!=(exit!=0))d.fail("cadence");
                        else d.note(List.of("EARLY","MADE","NO_SPACE","NO_RECIPE").get(exit));
                        Frame p=f.parent;
                        if(p==null||p.d!=d||p.expected!=f.id||p.child!=0)d.fail("child");
                        else {p.child=f.id;p.branch=exit;}
                    }
                }
                case "getCharge" -> {
                    if(!thrown&&(f.parent==null||!f.parent.method.equals("getCharge"))){
                        if(!writes.get().isEmpty()&&writes.get().peek().d==d){
                            var w=writes.get().peek();w.read=true;if(value!=w.before)d.fail("write before");
                        }
                        if(d.reread){d.note("REREAD "+value);d.reread=false;}
                        if(value!=d.balance)d.fail("read discontinuity");
                        d.note("READ "+value);
                    }
                }
                case "setCharge","removeCharge","addCharge" -> settle(f,thrown);
            }
        }catch(Throwable t){faulted=true;enabled=false;try{broken();}catch(Throwable ignored){}}
    }
}
