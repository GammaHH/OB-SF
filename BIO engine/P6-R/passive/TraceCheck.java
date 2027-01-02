package obsf.discovery;
import java.nio.file.*;
import java.util.*;
public class TraceCheck {
    public static void main(String[] args) throws Exception {
        Path dir=Path.of(args[0]);
        var trace=new Trace(dir,Map.of("schema",1,"test",true));
        trace.emit(1,"EVENT",Map.of("event","Fixture","cancelled",false));
        trace.close();
        trace.writer.join(5000);
        if(trace.writer.isAlive()||trace.failure!=null||Files.readAllLines(trace.file).size()!=3) throw new AssertionError();
        System.out.println(trace.file);
        var multi=new Trace(dir,Map.of("schema",1,"fixture",true));
        for(int i=1;i<=260;i++) multi.emit(i,"EVENT",Map.of("event","Segment","cancelled",false));
        multi.close();
        multi.writer.join(5000);
        if(multi.failure!=null||multi.lost.get()!=0||multi.writer.isAlive()) throw new AssertionError();
        Files.writeString(dir.resolve("multi.path"),multi.file.getFileName().toString());
        var fault=new Trace(trace.file,Map.of("schema",1));
        fault.writer.join(5000);
        if(fault.failure==null||fault.writer.isAlive()||!fault.closing) throw new AssertionError();
        var flood=new Trace(dir,Map.of("schema",1));
        flood.emit(0,"EVENT",Map.of("event","x".repeat(132000)));
        for(int i=0;i<60000;i++) flood.emit(i,"EVENT",Map.of("event","overload","cancelled",false));
        flood.close();
        flood.writer.join(10000);
        if(flood.writer.isAlive()||flood.failure!=null||flood.lost.get()==0||Files.size(flood.file)>Trace.MAX_BYTES) throw new AssertionError();
        System.out.println(flood.file);
        for(boolean row:new boolean[]{true,false}) {
            var limited=new Trace(dir,Map.of("schema",1),row?3:100,1024);
            limited.emit(1,"EVENT",Map.of("event","A"));
            limited.emit(1,"EVENT",Map.of("event",row?"B":"x".repeat(800)));
            limited.emit(1,"EVENT",Map.of("event","C"));
            limited.close();
            limited.writer.join(5000);
            if(limited.failure!=null||limited.writer.isAlive()||limited.lost.get()!=0||Files.size(limited.file)>1024)
                throw new AssertionError();
            System.out.println(limited.file);
        }
    }
}
