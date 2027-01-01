package obsf.discovery;

import com.google.gson.Gson;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.*;
import java.io.*;
import static java.nio.file.StandardOpenOption.*;

final class Trace {
    final String session = UUID.randomUUID().toString();
    final ArrayBlockingQueue<Map<String,Object>> queue = new ArrayBlockingQueue<>(512);
    final AtomicLong lost = new AtomicLong();
    final Path file;
    final Path plugins;
    final ConcurrentMap<String,AtomicLong> lossKinds=new ConcurrentHashMap<>();
    void drop(String kind) {
        lost.incrementAndGet();
        lossKinds.computeIfAbsent(kind,k->new AtomicLong()).incrementAndGet();
    }
    final Thread writer;
    volatile boolean closing;
    String reason="DISABLE";
    long stoppedAt;
    final int rowLimit;
    final long byteLimit;
    volatile Throwable failure;
    volatile long bytes;
    long sequence;
    static final int LIMIT = 50000;
    static final long MAX_BYTES = 64L << 20;

    Trace(Path dir, Map<String,Object> header) {this(dir,header,LIMIT,MAX_BYTES);}
    Trace(Path dir, Map<String,Object> header,int rows,long size) {this(dir,header,rows,size,null);}
    Trace(Path dir,Map<String,Object> header,int rows,long size,Path plugins) {
        this.plugins=plugins;
        rowLimit=rows;
        byteLimit=size;
        file = dir.resolve(session + ".jsonl");
        emit(0,"BEGIN",header);
        writer = Thread.ofPlatform().daemon().name("PassiveDiscovery-IO").start(this::drain);
    }

    // Single producer on Paper's main thread. Never enqueue Bukkit objects.
    void emit(long tick,String kind,Map<String,Object> data) {
        if (closing || failure!=null) return;
        if (!queue.offer(
            Map.of("session",session,"seq",++sequence,"tick",tick,"kind",kind,"data",data)))
            drop("QUEUE_"+kind);
        if (sequence>=rowLimit) close(tick,"ROW_LIMIT");
    }

    private void drain() {
        try {
            Files.createDirectories(file.getParent());
            var gson = new Gson();
            var proof=new Evidence();
            var source=Evidence.sources(plugins);
            try (var out = new BufferedOutputStream(Files.newOutputStream(file,CREATE_NEW,WRITE))) {
                long last = 0, written = 0, recordedGaps=0;
                boolean byteStop=false;
                while (!closing || !queue.isEmpty()) {
                    var event = queue.poll(200,TimeUnit.MILLISECONDS);
                    if (event==null) {out.flush(); continue;}
                    byte[] line = (gson.toJson(event)+"\n").getBytes(java.nio.charset.StandardCharsets.UTF_8);
                    if (line.length>131072) {drop("OVERSIZE");continue;}
                    if (bytes+line.length>byteLimit-512) {
                        byteStop=true;
                        closing=true;
                        queue.clear();
                        break;
                    }
                    if("GAP".equals(event.get("kind"))) recordedGaps++;
                    out.write(line);
                    proof.update(line);
                    written++;
                    bytes+=line.length;
                    last=(long)event.get("tick");
                    if (written%128==0) out.flush();
                }
                byte[] end=(gson.toJson(Map.of("session",session,"seq",written+1,"tick",last,
                    "kind","END","data",Map.of("lost",lost.get(),"written",written,"payloadBytes",bytes,"stopReason",byteStop?"BYTE_LIMIT":reason,"stopTick",byteStop?last:Math.max(last,stoppedAt),"gaps",recordedGaps,"drops",lossKinds)))+"\n")
                    .getBytes(java.nio.charset.StandardCharsets.UTF_8);
                out.write(end);
                proof.update(end);
                bytes+=end.length;
            }
            proof.finish(file,session,source,plugins);
        } catch (Throwable t) {failure=t;closing=true;}
    }
    void gap(long tick,String cause,String scope) {

        emit(tick,"GAP",Map.of("cause",cause,"scope",scope));
    }
    void close(long tick,String why) {
        if(!closing) {reason=why; stoppedAt=tick; closing=true;}
    }
    void close() {close(0,"DISABLE");} // No main-thread join. Missing END invalidates replay.
}
