import java.util.*;

final class ProbeTest {
    private static final ThreadLocal<Deque<Long>> handles=ThreadLocal.withInitial(ArrayDeque::new);
    static void enter(String m,Object r,Object ref,int amount){handles.get().push(Bridge.enter(m,r,ref,amount));if(Bridge.top()!=null)Bridge.top().origin=null;}
    static void storage(Object r,String key,String v){handles.get().push(Bridge.storage(r,key,v));if(Bridge.top()!=null)Bridge.top().origin=null;}
    static long handle(){return handles.get().isEmpty()?0:handles.get().peek();}
    static void mark(int n){Bridge.mark(handle(),n);}
    static void power(int a,int b){Bridge.power(handle(),a,b);}
    static void clock(int v){Bridge.check(handle(),v);}
    static void leave(int v,int e){long h=handle();if(!handles.get().isEmpty())handles.get().pop();Bridge.leave(h,e,v);}
}
