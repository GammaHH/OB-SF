import java.nio.file.*;
import java.util.*;
import java.lang.reflect.*;

public class Probe extends ClassLoader{
    static final String PIN="9aa8cbfb3763c3d2543b8b4001419b887becb365e01ac00d61c043d212e82d75";
    static Core.Adapter toy(String method,String descriptor,int exits){
        return new Core.Adapter("FIXTURE","2",PIN,"Toy",method,descriptor,exits,"INSTANCE_EXIT");
    }
    static class ToySink implements Collector.Sink{
        final String identity;
        final List<String> events=new ArrayList<>(),debits=new ArrayList<>();
        ToySink(String id){identity=id;}
        public void exit(Object m,String site,boolean abrupt)throws Exception{
            if(abrupt){events.add("[\"abrupt\"]");return;}
            int charge=get(m,"charge");
            if(site.equals("Toy.debit(I)Z")){
                int before=get(m,"before");
                debits.add("["+get(m,"requested")+","+before+","+charge+","+(before!=charge)+"]");
                return;
            }
            if(!site.equals("Toy.step(I)V"))throw new IllegalArgumentException();
            events.add("["+identity+","+Thread.currentThread().threadId()+","+events.size()+","+get(m,"phase")+","+get(m,"mcTick")+","+get(m,"machineTick")+","+get(m,"elapsed")+","+charge+","+get(m,"input")+","+get(m,"output")+","+get(m,"inflow")+","+debits+"]");
            debits.clear();
        }
    }
    static int get(Object m,String name)throws Exception{return m.getClass().getField(name).getInt(m);}
    static void set(Object m,String name,int v)throws Exception{m.getClass().getField(name).setInt(m,v);}
    Class<?> load(byte[] b){return defineClass("Toy",b,0,b.length);}
    static void check(boolean ok){if(!ok)throw new AssertionError();}
    static String uuid(){return "\""+UUID.randomUUID()+"\"";}
    static void step(Object m,int action)throws Exception{
        try{m.getClass().getMethod("step",int.class).invoke(m,action);check(action>=0);}
        catch(InvocationTargetException ex){check(action==-1&&ex.getCause() instanceof IllegalArgumentException);}
    }
    public static void main(String[] args)throws Exception{
        var raw=Files.readAllBytes(Path.of(args[0]));
        var plain=new Probe().load(raw);
        var instrumented=new Probe().load(Core.research(raw,toy("step","(I)V",1),toy("debit","(I)Z",2)));
        var session=uuid();
        var capture=uuid();
        var rejectedCapture=uuid();
        int[] totals=new int[6];
        var operations=new ArrayList<String>();
        var rejected=new ArrayList<String>();
        int retained=0;
        for(String scenario:List.of("exception","thread","overflow","fault","success","power","material","full","cancel","charged","unknown")){
            var x=plain.getConstructor().newInstance();
            var y=instrumented.getConstructor().newInstance();
            boolean quarantine=List.of("thread","exception","overflow","fault","unknown").contains(scenario);
            var id=session+","+(quarantine?rejectedCapture:capture)+","+uuid()+","+uuid();
            var sink=new ToySink(id);
            var c=new Collector(scenario.equals("fault")?(m,s,a)->{throw new IllegalStateException();}:sink);
            c.start(y);
            int charge=scenario.equals("power")?6:20,input=scenario.equals("material")?0:2,output=scenario.equals("full")?2:0;
            for(Object m:List.of(x,y)){set(m,"charge",charge);set(m,"input",input);set(m,"output",output);}
            try{
                int[] steps=switch(scenario){
                    case "power","material","fault" -> new int[]{0,1};
                    case "cancel" -> new int[]{0,5};
                    case "exception" -> new int[]{0,-1};
                    case "overflow" -> new int[20];
                    default -> new int[]{0,1,2,3,4};
                };
                for(int action:steps){
                    for(Object m:List.of(x,y)){
                        int flow=action==1&&(scenario.equals("charged")||scenario.equals("unknown"))?30:0;
                        set(m,"inflow",scenario.equals("unknown")?0:flow);
                        set(m,"charge",get(m,"charge")+flow);
                        if(m==y&&scenario.equals("thread")&&action==2){
                            var worker=new java.util.concurrent.FutureTask<Void>(()->{step(m,action);return null;});
                            new Thread(worker).start();
                            worker.get();
                        }else step(m,action);
                    }
                    for(var field:x.getClass().getFields())check(get(x,field.getName())==get(y,field.getName()));
                }
            }finally{c.stop(y);}
            boolean invalid=switch(scenario){
                case "thread" -> c.dropped==1;
                case "exception" -> c.abrupt==1;
                case "overflow" -> c.dropped==4&&c.truncated;
                case "fault" -> c.failures==4;
                case "unknown" -> true;
                default -> false;
            };
            check(invalid==quarantine);
            if(invalid){
                totals[0]+=c.failures;
                totals[1]+=c.dropped;
                totals[2]+=c.abrupt;
                totals[3]+=c.incomplete;
                totals[4]+=c.truncated?1:0;
                totals[5]+=sink.events.size();
            }
            if(!invalid){retained+=sink.events.size();c.incomplete=0;check(c.status().equals("[0,0,0,0,false]"));}
            var record="[\""+scenario+"\","+id+","+c.status()+",["+charge+","+input+","+output+"],"+sink.events+"]";
            (invalid?rejected:operations).add(record);
        }
        var header="[\"P6R/FIXTURE/2\",\""+PIN+"\","+session+","+capture+",[64,7,7,0,1,1,1,1],";
        Files.writeString(Path.of(args[1]),header+operations+",[0,0,0,0,0,"+retained+","+operations.size()+"]]",StandardOpenOption.CREATE_NEW);
        Files.writeString(Path.of(args[2]),header.replace(capture,rejectedCapture)+rejected+",["+totals[0]+","+totals[1]+","+totals[2]+","+totals[3]+","+totals[4]+","+totals[5]+","+rejected.size()+"]]",StandardOpenOption.CREATE_NEW);
        System.out.println("11 differential scenarios, 6 clean and 5 quarantined");
    }
}


