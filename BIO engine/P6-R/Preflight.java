import java.nio.file.*;
import java.util.*;
public class Preflight {
    static final String IE="52e426a6297aabcc019c23a1e05ae7477edd12cfb112da7c03d2688a9b3c121b";
    static final String ARGS="(Lorg/bukkit/block/Block;Lme/mrCookieSlime/Slimefun/api/inventory/BlockMenu;)";
    static final List<Core.Adapter> RESEARCH=List.of(
        new Core.Adapter(IE,"1.1.3.10","fbbd19ad20253b09c3440cd698e84916d2d3a4c312f574fc3d3415305ae3f415","io/github/mooy1/infinityexpansion/items/mobdata/MobSimulationChamber","tick",ARGS+"V",5,"INSTANCE_EXIT"),
        new Core.Adapter(IE,"1.1.3.10","1f81449914b29cebfddb86541499c37d23ee4a2f098c195547c0b4fe26b3b705","io/github/mooy1/infinityexpansion/infinitylib/machines/MachineBlock","process",ARGS+"Z",4,"INSTANCE_EXIT"),
        new Core.Adapter("b7c4086f8e79e43b3b54e43e29c725aaa7715e22f2b35d28cc9cf771fc97be3c","1.0.5","93367221a7269985829efbc3072d1c1b6d25b9f71f775d5d8009afd0ec2e4397","com/github/relativobr/supreme/generic/machine/GenericMachine","tick","(Lorg/bukkit/block/Block;)V",2,"INSTANCE_EXIT")
    );

    interface Attempt{void run()throws Exception;}
    static void reject(String reason,Attempt action)throws Exception{
        try{action.run();throw new AssertionError(reason);}
        catch(IllegalArgumentException ex){if(!reason.equals(ex.getMessage()))throw ex;}
    }
    public static void main(String[] args)throws Exception{

        for(var a:RESEARCH){
            var jar=Files.readAllBytes(Path.of(args[0],a.jar().equals(IE)?"InfinityExpansion-1.1.3.10.jar":"Supreme-1.0.5.jar"));
            var raw=Core.extract(jar,a);
            var transformed=Core.research(raw,a);
            reject("artifact",()->Core.extract(new byte[1],a));
            reject("version",()->Core.extract(jar,new Core.Adapter(a.jar(),"unknown",a.sha(),a.owner(),a.method(),a.descriptor(),a.returns(),a.extraction())));
            reject("disabled",()->Core.forRuntime(jar,a));
            reject("class",()->Core.research(new byte[1],a));
            for(String reason:List.of("owner","method","sites","mode")){
                var bad=new Core.Adapter(a.jar(),a.version(),a.sha(),reason.equals("owner")?"Unknown":a.owner(),reason.equals("method")?"unknown":a.method(),a.descriptor(),reason.equals("sites")?0:a.returns(),reason.equals("mode")?"?":a.extraction());
                reject(reason,()->Core.research(raw,bad));
            }
            System.out.println(a+" transformed="+Core.hash(transformed)+" verify=PASS controls=8 execution=NOT_VERIFIED");
        }
    }
}

