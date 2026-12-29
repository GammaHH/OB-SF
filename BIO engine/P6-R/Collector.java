import java.util.*;
import java.lang.ref.*;
public final class Collector {
    interface Sink{void exit(Object device,String site,boolean abrupt)throws Exception;}
    private static final ReferenceQueue<Object> queue=new ReferenceQueue<>();
    private static final class Key extends WeakReference<Object>{
        final int hash;
        Key(Object m,ReferenceQueue<Object> q){super(Objects.requireNonNull(m),q);hash=System.identityHashCode(m);}
        public int hashCode(){return hash;}
        public boolean equals(Object o){
            if(this==o)return true;
            var m=get();
            return m!=null&&o instanceof Key k&&k.refersTo(m);
        }
    }
    private static final Map<Key,WeakReference<Collector>> owners=new HashMap<>();
    final long thread=Thread.currentThread().threadId();
    final Sink sink;
    volatile int failures,dropped,abrupt,incomplete=1,count;
    volatile boolean truncated;
    private boolean recording;
    Collector(Sink sink){this.sink=Objects.requireNonNull(sink);}
    private static Collector lookup(Object device){
        for(Reference<?> ref;(ref=queue.poll())!=null;)owners.remove(ref);
        var key=new Key(device,null);
        var ref=owners.get(key);
        if(ref==null)return null;
        var c=ref.get();
        if(c==null)owners.remove(key);
        return c;
    }
    void start(Object m){
        synchronized(owners){
            if(lookup(m)!=null)throw new IllegalStateException();
            owners.put(new Key(m,queue),new WeakReference<>(this));
        }
    }
    void stop(Object m){
        synchronized(owners){
            if(lookup(m)==this)owners.remove(new Key(m,null));
        }
    }
    public static void observe(Object device,String site,int mode){
        Collector c;
        synchronized(owners){
            c=lookup(device);
            if(c==null)return;
            if(mode!=0)c.abrupt++;
            if(c.thread!=Thread.currentThread().threadId()||c.recording){c.dropped++;return;}
            if(c.count++>=16){c.dropped++;c.truncated=true;return;}
            c.recording=true;
        }
        try{c.sink.exit(device,site,mode!=0);}
        catch(Throwable failure){c.failures++;}
        finally{synchronized(owners){c.recording=false;}}
    }
    String status(){synchronized(owners){return "["+failures+","+dropped+","+abrupt+","+incomplete+","+truncated+"]";}}
}
