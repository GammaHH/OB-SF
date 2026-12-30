package obsf;

import com.google.gson.Gson;
import java.nio.file.*;
import java.util.*;
import org.bukkit.*;
import org.bukkit.inventory.*;
import org.bukkit.plugin.java.JavaPlugin;
import io.github.thebusybiscuit.slimefun5.api.items.SlimefunItem;
import io.github.thebusybiscuit.slimefun5.implementation.Slimefun;
import io.github.thebusybiscuit.slimefun5.core.attributes.EnergyNetComponent;
import me.mrCookieSlime.Slimefun.api.BlockStorage;

public final class TimingProbe extends JavaPlugin {
    static final String PRIMARY="ELECTRIC_FURNACE";
    final List<Lane> lanes=new ArrayList<>();
    final List<Object> samples=new ArrayList<>();
    int epoch=-1, start;
    long origin;
    World world;
    EnergyNetComponent power;

    String id(ItemStack i) {
        var sf=SlimefunItem.getByItem(i);
        return sf==null ? i.getType().name() : sf.getId();
    }

    final class Lane {
        final Inventory chest;
        final Location loc;
        final String recipe, mode;
        final int phase,index;
        ItemStack missing;
        Lane(String recipe,int phase,String mode) {
            this.recipe=recipe; this.phase=phase; this.mode=mode;
            index=lanes.size();
            var b=world.getBlockAt(1+3*(index%5),80,1+3*(index/5));
            loc=b.getLocation();
            var below=b.getRelative(org.bukkit.block.BlockFace.DOWN);
            if(!b.isEmpty() || !below.isEmpty()) throw new IllegalStateException("occupied");
            below.setType(Material.CHEST,false);
            chest=((org.bukkit.block.Chest)below.getState()).getBlockInventory();
            var machine=SlimefunItem.getById("ENHANCED_AUTO_CRAFTER");
            b.setType(machine.getItem().getType(),false);
            BlockStorage.store(b,machine.getId());
            var skull=(org.bukkit.block.Skull)b.getState();
            skull.getPersistentDataContainer().set(new NamespacedKey(Slimefun.instance(),"recipe_key"),
                org.bukkit.persistence.PersistentDataType.STRING,recipe);
            if(!skull.update(true,false)) throw new IllegalStateException("skull");
            lanes.add(this);
        }
        void feed() {
            power.setCharge(loc,mode.equals("low")?15:64);
            for(var i:SlimefunItem.getById(recipe).getRecipe()) {
                if(i==null || i.getType().isAir()) continue;
                var stack=i.clone();
                stack.setAmount(8);
                if(mode.equals("missing") && id(i).equals("FURNACE")) missing=stack;
                else if(!chest.addItem(stack).isEmpty()) throw new IllegalStateException("input");
            }
            if(mode.equals("full")) while(chest.firstEmpty()!=-1)
                chest.setItem(chest.firstEmpty(),new ItemStack(Material.STONE,64));
            recordState("feed");
        }
        void recordState(String action) {
            long ns=System.nanoTime()-origin;
            int j=power.getCharge(loc);
            Map<String,Integer> items=new TreeMap<>();
            for(var i:chest.getContents()) if(i!=null&&!i.getType().isAir())
                items.merge(id(i),i.getAmount(),Integer::sum);
            samples.add(Map.of("lane",index,"recipe",recipe,"phase",phase,"mode",mode,
                "mc",Bukkit.getCurrentTick(),"ns",ns,"j",j,"items",items,"empty",chest.firstEmpty(),"action",action));
        }
        void observe(int elapsed) {
            if(elapsed<phase)return;
            if(elapsed==phase){feed();return;}
            recordState("read");
            if(elapsed==55 && !mode.equals("normal")) {
                switch(mode) {
                    case "low" -> power.setCharge(loc,64);
                    case "missing" -> chest.addItem(missing);
                    case "full" -> chest.remove(Material.STONE);
                }
                recordState("restore");
            }
            if(power.getCharge(loc)==0) {
                power.setCharge(loc,64);
                recordState("refill");
            }
        }
    }
    public void onEnable() {
        if(!Boolean.getBoolean("obsf.timing")||!Files.exists(Path.of("guard.pass"))||
            !Bukkit.getIp().equals("127.0.0.1")||Bukkit.getPort()!=25753) throw new IllegalStateException("isolation");
        Bukkit.getScheduler().runTaskTimer(this,()->{
            try { step(); }
            catch(Throwable e) { e.printStackTrace(); finish("MET_FIXTURE_FAILED"); }
        },100L,1L);
    }
    void finish(String result) {
        Bukkit.getScheduler().cancelTasks(this);
        getLogger().info(result);
    }
    void step() throws Exception {
        if(!Bukkit.getOnlinePlayers().isEmpty())throw new IllegalStateException("players");
        int now=Bukkit.getCurrentTick();
        if(lanes.isEmpty()) {
            world=Objects.requireNonNull(Bukkit.getWorld("met-fixture"));
            world.setChunkForceLoaded(0,0,true);
            origin=System.nanoTime(); start=now;
            power=(EnergyNetComponent)SlimefunItem.getById("ENHANCED_AUTO_CRAFTER");
            new Lane("CLOTH",0,"clock").feed();
            for(int i=0;i<10;i++)new Lane(PRIMARY,i,"normal");
            for(String recipe:List.of("CLOTH","ELECTRIC_MOTOR"))
                for(int i:List.of(0,3,6,9))new Lane(recipe,i,"normal");
            for(String mode:List.of("missing","low","full"))new Lane(PRIMARY,0,mode);
            return;
        }
        if(epoch<0) {
            Lane clock=lanes.getFirst();
            clock.recordState("read");
            if(now-start>80)throw new IllegalStateException("clock");
            if(power.getCharge(clock.loc)==64)return;
            epoch=now;
        }
        for(var lane:lanes)if(lane.index>0)lane.observe(now-epoch);
        if(now-epoch==150) {
            var data=Map.of("version",Bukkit.getVersion(),"sf",Slimefun.instance().getDescription().getVersion(),
                "interval",Slimefun.getTickerTask().getTickRate(),"epoch",epoch,"samples",samples);
            Files.writeString(Path.of("fixture.json"),new Gson().toJson(data),StandardOpenOption.CREATE_NEW);
            finish("MET_CAPTURE_COMPLETE");
        }
    }
}
