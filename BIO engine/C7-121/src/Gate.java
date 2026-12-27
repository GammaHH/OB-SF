import java.lang.management.ManagementFactory;
import java.nio.file.*;
import java.util.*;

final class Gate implements AutoCloseable {
    private static final String SLOT="obsf.c7.offline.exclusive";
    private final String token=UUID.randomUUID().toString();
    private final Path directory;
    private boolean claimed;
    private Map<String,byte[]> staged;
    Gate(Path dir){directory=dir;}
    static void requireBootstrap(Class<?> c){
        Pins.require(c.getClassLoader()==null,"boot loader");
    }
    static void verifyBoot(Path bridge,String expected,ClassLoader loader)throws Exception{
        Pins.require(bridge.isAbsolute()&&Pins.hash(Files.readAllBytes(bridge)).equals(expected),"bridge");
        var boot=ManagementFactory.getRuntimeMXBean().getInputArguments().stream()
            .filter(v->v.startsWith("-Xbootclasspath/a:")).toList();
        Pins.require(boot.size()==1&&Path.of(boot.getFirst().substring(18)).toRealPath().equals(bridge.getParent().toRealPath()),"boot source");
        checkFamily(bridge,Class.forName("Bridge",false,loader),Files.readAllLines(Path.of("bridge-pins.txt")));
    }
    static void checkFamily(Path bridge,Class<?> root,List<String> lines)throws Exception{
        var names=new TreeSet<String>();
        var todo=new ArrayDeque<Class<?>>();
        todo.add(root);
        while(!todo.isEmpty()){
            var k=todo.remove();
            requireBootstrap(k);
            Pins.require(Class.forName(k.getName(),false,null)==k,"boot loader");
            names.add(k.getName());
            Collections.addAll(todo,k.getDeclaredClasses());
        }
        Pins.require(lines.size()==names.size(),"bridge family");
        for(String name:names){
            var filename=name+".class";
            var file=bridge.resolveSibling(filename);
            Pins.require(!Files.isSymbolicLink(file)&&lines.contains(filename+" "+Pins.hash(Files.readAllBytes(file))),"bridge bytes "+name);
        }
    }
    void prepare(Set<String> agents,Set<String> loaded,List<String> adapters,ClassLoader loader,
                 Map<String,byte[]> supplied,Path bridge,String expected)throws Exception{
        try{
            var flags=ManagementFactory.getRuntimeMXBean().getInputArguments();
            Pins.require(flags.contains("-XX:+DisableAttachMechanism")&&flags.stream().noneMatch(
                s->s.startsWith("-javaagent")||s.startsWith("-agentlib")||s.startsWith("-agentpath")),"startup");
            Pins.require(agents.equals(Set.of("C7"))&&loaded.isEmpty(),"exclusive");
            synchronized(System.getProperties()){
                Pins.require(!claimed&&System.getProperty(SLOT)==null,"occupied");
                System.setProperty(SLOT,token);claimed=true;
            }
            verifyBoot(bridge,expected,loader);
            Pins.require(Class.forName("Bridge",true,loader)==Bridge.class&&Bridge.class.getClassLoader()==null
                &&loader.getUnnamedModule().canRead(Bridge.class.getModule()),"visibility");
            Pins.require(adapters.size()==1&&adapters.getFirst().equals("MachineBlock"),"adapter");
            staged=Weave.stage(Pins.originals(directory),supplied);
        }catch(Exception|LinkageError ex){close();throw ex;}
    }
    Map<String,byte[]> activateOffline(){
        Pins.require(claimed&&token.equals(System.getProperty(SLOT))&&staged!=null&&!Bridge.faulted,"disabled");
        Bridge.openOffline();
        return staged;
    }
    void conflict(){close();}
    public void close(){
        synchronized(System.getProperties()){
            if(claimed){
                Bridge.disable();
                if(token.equals(System.getProperty(SLOT)))System.clearProperty(SLOT);
            }
            claimed=false;staged=null;
        }
    }
}
