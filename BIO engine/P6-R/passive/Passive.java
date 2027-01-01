package obsf.discovery;

import io.github.thebusybiscuit.slimefun5.api.items.SlimefunItem;
import me.mrCookieSlime.Slimefun.api.BlockStorage;
import org.bukkit.*;
import org.bukkit.block.Block;
import org.bukkit.entity.*;
import org.bukkit.event.*;
import org.bukkit.event.block.*;
import org.bukkit.event.entity.*;
import org.bukkit.event.inventory.*;
import org.bukkit.event.player.*;
import org.bukkit.inventory.*;
import org.bukkit.inventory.meta.Damageable;
import org.bukkit.plugin.java.JavaPlugin;
import java.util.*;
import java.lang.management.ManagementFactory;

public final class Passive extends JavaPlugin implements Listener {
    private Trace log;
    private long tick, serial;
    private int budget, reads;
    private long omitted,parentAction,filtered;
    private boolean warned;
    private java.lang.reflect.Field cachedMenus;
    // Pinned SF5 3d284a62 BlockStorage:65,819-832. Never call its loading getter.
    private Inventory loadedMenu(Block block) throws ReflectiveOperationException {
        if(cachedMenus==null) {
            var f=BlockStorage.class.getDeclaredField("inventories");
            if(!f.trySetAccessible()) throw new IllegalAccessException("menu access");
            cachedMenus=f;
        }
        Object storage=BlockStorage.getStorage(block.getWorld());
        if(storage==null) return null;
        Object menu=((Map<?,?>)cachedMenus.get(storage)).get(block.getLocation());
        return menu==null?null:(Inventory)menu.getClass().getMethod("toInventory").invoke(menu);
    }
    private final Map<String,Long> areas=new HashMap<>();
    private String area(Location l) {return alias(l.getWorld().getUID())+"/"+(l.getBlockX()>>4)+"/"+(l.getBlockZ()>>4);}
    private final Map<UUID,Integer> aliases = new HashMap<>();
    private final LinkedHashMap<String,Watch> watches = new LinkedHashMap<>(16,0.75f,true);
    private static final class Watch {
        Location loc;
        Inventory inventory;
        Map<String,Object> previous;
        long until, generation, at;
        boolean menuGap;
        boolean active() {
            return previous!=null && previous.get("operation") instanceof String op && !op.equals("idle");
        }
        int pool() {
            if(loc==null) return 0;
            return previous!=null && previous.containsKey("machine")?1:2;
        }
    }
    @Override public void onEnable() {
        var versions = new TreeMap<String,String>();
        for (var p:Bukkit.getPluginManager().getPlugins())
            if (Set.of("Slimefun","InfinityExpansion","DynaTech","Networks","ExoticGarden","Supreme","PassiveDiscovery").contains(p.getName()))
                versions.put(p.getName(),p.getPluginMeta().getVersion());
        log=new Trace(getDataFolder().toPath(),Map.of("schema",2,"paper",Bukkit.getBukkitVersion(),
            "versions",versions,"started",System.currentTimeMillis(),"originTick",Bukkit.getCurrentTick()),Trace.LIMIT,Trace.MAX_BYTES,getDataFolder().toPath().getParent());
        Bukkit.getPluginManager().registerEvent(org.bukkit.event.world.ChunkUnloadEvent.class,this,EventPriority.MONITOR,
            (listener,event)->{
                if(log.closing) return;
                try {
                    var chunk=((org.bukkit.event.world.ChunkUnloadEvent)event).getChunk();
                    watches.entrySet().removeIf(entry->{
                        Location l=entry.getValue().loc;
                        if(l==null||l.getWorld()!=chunk.getWorld()||(l.getBlockX()>>4)!=chunk.getX()||(l.getBlockZ()>>4)!=chunk.getZ()) return false;
                        log.emit(tick,"UNLOAD",Map.of("scope",entry.getKey()));
                        return true;
                    });
                } catch(RuntimeException|LinkageError ex){log.gap(tick,"UNLOAD_ERROR","*");}
            },this,false);
        for(var event:List.of(PlayerInteractEvent.class,PlayerInteractEntityEvent.class,BlockPlaceEvent.class,
            BlockBreakEvent.class,BlockGrowEvent.class,BlockFormEvent.class,BlockFadeEvent.class,
            InventoryClickEvent.class,InventoryDragEvent.class,InventoryOpenEvent.class,InventoryCloseEvent.class,
            InventoryMoveItemEvent.class,ItemSpawnEvent.class,PlayerDropItemEvent.class,EntityPickupItemEvent.class))
            Bukkit.getPluginManager().registerEvent(event,this,EventPriority.MONITOR,
                (listener,e)->{if(event.isInstance(e)) capture(e);},this,false);
        Bukkit.getScheduler().runTaskTimer(this,this::poll,1,1);
    }
    @Override public void onDisable() {
        if(log!=null && !log.closing) {
            if(filtered>0) {log.emit(tick,"FILTERED",Map.of("count",filtered));filtered=0;}
        if(omitted>0) log.emit(tick,"OMITTED",Map.of("count",omitted));
            log.close(tick,"DISABLE");
        }
        watches.clear();
        aliases.clear();
    }
    private int alias(UUID id) {
        if(aliases.size()>=256 && !aliases.containsKey(id)) {log.drop("ALIAS");return -1;}
        return aliases.computeIfAbsent(id,k->aliases.size()+1);
    }
    private String pos(Location l) {
        return alias(l.getWorld().getUID())+"/"+l.getBlockX()+"/"+l.getBlockY()+"/"+l.getBlockZ();
    }
    private Map<String,Object> item(ItemStack s) {
        if(s==null || s.getType().isAir()) return Map.of();
        var sf=SlimefunItem.getByItem(s.clone());
        String mat=s.getType().getKey().toString();
        return Map.of("id",sf==null?mat:"slimefun:"+sf.getId(),"material",mat,"qty",s.getAmount(),
            "damage",s.getItemMeta() instanceof Damageable d ? d.getDamage():0);
    }
    private Map<String,Object> slots(Inventory inv) {
        if(inv.getSize()>90) throw new IllegalArgumentException("oversize");
        if((reads+=inv.getSize())>3060) throw new IllegalStateException("read budget");
        var result=new TreeMap<String,Object>();
        for(int i=0;i<inv.getSize();i++) {
            var s=item(inv.getItem(i));
            if(!s.isEmpty()) result.put(""+i,s);
        }
        return result;
    }
    private void watch(String key, Location l, Inventory inv,boolean replace) {
        var w=watches.get(key);
        boolean fresh=w==null;
        if(fresh) w=new Watch();
        if(replace || w.generation==0 || (inv!=null && w.inventory==null && w.previous!=null)) {
            w.previous=null;
            w.at=tick;
            w.generation=++serial;
        }
        w.loc=l;
        if(inv!=null) w.inventory=inv;
        w.until=tick+(key.startsWith("player/")?40:1200);
        if(w.previous==null) {
            try { sample(key,w); }
            catch(RuntimeException|LinkageError failure) { watches.remove(key);log.gap(tick,"BASELINE_"+failure.getClass().getSimpleName(),key);return; }
        }
        if(fresh && w.until>=tick) {
            int pool=w.pool(),limit=pool==0?2:16;
            if(watches.values().stream().filter(v->v.pool()==pool).count()>=limit || watches.size()>=34) {
                String victim=watches.entrySet().stream().filter(e->e.getValue().pool()==pool&&!e.getValue().active())
                    .map(Map.Entry::getKey).findFirst().orElse(null);
                if(victim==null) {log.gap(tick,"POOL_FULL",key);return;}
                watches.remove(victim);
                log.gap(tick,"EVICT",victim);
            }
            watches.put(key,w);
        }
    }
    private void sample(String key,Watch w) {
        var state=new TreeMap<String,Object>();
        if(w.loc!=null) {
            var l=w.loc;
            if(!l.getWorld().isChunkLoaded(l.getBlockX()>>4,l.getBlockZ()>>4)) {
                w.until=-1;
                log.emit(tick,"UNLOAD",Map.of("scope",key));
                return;
            }
            Block b=l.getBlock();
            state.put("block",b.getBlockData().getAsString());
            var machine=BlockStorage.check(b);
            if(machine!=null) {
                state.put("machine","slimefun:"+machine.getId());
                Inventory active=null;
                String why="NO_LOADED_MENU";
                try {active=loadedMenu(b);}
                catch(ReflectiveOperationException|RuntimeException|LinkageError ex){why="MENU_"+ex.getClass().getSimpleName();}
                if(active==null) {
                    if(!w.menuGap) log.gap(tick,why,key);
                    w.menuGap=true;
                    state.put("menuGap",true);
                } else {
                    w.menuGap=false;
                    state.put("slots",slots(active));
                }
                try {state.put("charge",machine.getClass().getMethod("getCharge",Location.class).invoke(machine,l.clone()) instanceof Number n?n.longValue():"unknown");}
                catch(ReflectiveOperationException ignored) {state.put("charge","unknown");}
                try {
                    var processor=machine.getClass().getMethod("getMachineProcessor").invoke(machine);
                    if(processor!=null) {
                        var op=processor.getClass().getMethod("getOperation",Block.class).invoke(processor,b);
                        state.put("operation",op==null?"idle":op.getClass().getName());
                        if(op!=null) state.put("progress",((Number)op.getClass().getMethod("getProgress").invoke(op)).longValue());
                    }
                } catch(ReflectiveOperationException ignored) {state.put("processorGap",true);}
            } else if(w.inventory!=null) state.put("slots",slots(w.inventory));
        } else if(w.inventory!=null) state.put("slots",slots(w.inventory));
        if(!state.equals(w.previous)) {
            log.emit(tick,"STATE",Map.of("scope",key,"generation",w.generation,"from",w.at,
                "before",w.previous==null?Map.of():w.previous,"after",state));
            w.previous=state;
        }
        w.at=tick;
    }
    private void poll() {
        tick++;
        if(filtered>0) {log.emit(tick,"FILTERED",Map.of("count",filtered));filtered=0;}
        if(omitted>0) log.emit(tick,"OMITTED",Map.of("count",omitted));
        omitted=0;
        budget=0;
        reads=0;
        areas.values().removeIf(until->until<tick);
        if(log.closing) {
            watches.clear();
            if(!warned) {warned=true;getLogger().warning("Trace stopped. Verify END and seal before replay.");}
            return;
        }
        if(log.failure!=null || log.sequence>=Trace.LIMIT || tick>=72000) {
            if(!log.closing) {getLogger().warning("Capture stopped. Check END and loss counters.");log.close(tick,log.failure!=null?"IO_ERROR":tick>=72000?"TICK_LIMIT":"ROW_LIMIT");watches.clear();}
            return;
        }
        for(var it=watches.entrySet().iterator();it.hasNext();) {
            var e=it.next();
            var watch=e.getValue();
            if(watch.active()) watch.until=tick+1200;
            if(watch.until<tick) {
                if(watch.until>=0) log.gap(tick,"EXPIRE",e.getKey());
                it.remove();
                continue;
            }
            try {sample(e.getKey(),e.getValue());}
            catch(RuntimeException|LinkageError failure) {it.remove();log.gap(tick,"SAMPLE_"+failure.getClass().getSimpleName(),e.getKey());}
        }
        if(tick%200==0) {
            var rt=Runtime.getRuntime();
            var os=ManagementFactory.getOperatingSystemMXBean();
            log.emit(tick,"METRIC",Map.of("tps",Bukkit.getTPS()[0],"mspt",Bukkit.getAverageTickTime(),
                "heap",rt.totalMemory()-rt.freeMemory(),"bytes",log.bytes,
                "cpuNs",os instanceof com.sun.management.OperatingSystemMXBean x?x.getProcessCpuTime():-1L));
        }
    }
    // Recheck the live inventory identity on every event. Never infer a machine
    // from the viewer, title, prior window or elapsed time.
    private String ownerOf(Inventory inv) {
        String match=null;
        for(var entry:watches.entrySet()) {
            Watch w=entry.getValue();
            if(w.pool()!=1 || w.until<tick) continue;
            var l=w.loc;
            if(!l.getWorld().isChunkLoaded(l.getBlockX()>>4,l.getBlockZ()>>4)) continue;
            try {
                if(loadedMenu(l.getBlock())!=inv) continue;
                if(match!=null) return null;
                match=entry.getKey();
            } catch(ReflectiveOperationException|RuntimeException|LinkageError ex) {
                log.gap(tick,"IDENTITY_"+ex.getClass().getSimpleName(),entry.getKey());
                return null;
            }
        }
        return match==null?"":match;
    }
    private void endpoint(Map<String,Object> data,String field,Inventory inv) {
        var l=inv.getLocation();
        if(l==null) {
            String owner=ownerOf(inv);
            if(owner!=null&&!owner.isEmpty()) {
                data.put(field,owner);
                data.put(field+"Identity","INVENTORY_REFERENCE");
            } else {
                data.put("identity","UNATTRIBUTED");
                data.put(field+"Identity",owner==null?"UNRESOLVED":"NO_TRACKED_REFERENCE");
            }
            return;
        }
        if(inv instanceof PlayerInventory || inv.getHolder(false) instanceof Entity) return;
        var key=pos(l);
        data.put(field,key);
        // Move endpoints are evidence, never let a hopper farm evict player-selected scopes.
        if(field.equals("top")) watch(key,l,inv,false);
    }
    private void capture(Event e) {
        if(log.closing) return;
        if(e.isAsynchronous() || !Bukkit.isPrimaryThread()) {log.drop("ASYNC");return;}
        long previousAction=parentAction;
        try { observe(e,previousAction); }
        finally { parentAction=previousAction; }
    }
    private void observe(Event e,long previousAction) {
        if(log.closing) return;
        try {
            var data=new TreeMap<String,Object>();
            data.put("parent",previousAction);
            data.put("event",e.getEventName());
            data.put("cancelled",e instanceof Cancellable c && c.isCancelled());
            data.put("action",parentAction=++serial);
            data.put("serverTick",Bukkit.getCurrentTick());
            data.put("nano",System.nanoTime());
            HumanEntity actor=e instanceof PlayerEvent p?p.getPlayer():
                e instanceof InventoryInteractEvent i?i.getWhoClicked():
                e instanceof InventoryOpenEvent i?i.getPlayer():
                e instanceof InventoryCloseEvent i?i.getPlayer():
                e instanceof BlockPlaceEvent p?p.getPlayer():e instanceof BlockBreakEvent p?p.getPlayer():
                e instanceof EntityPickupItemEvent p && p.getEntity() instanceof Player a?a:null;
            Block block=e instanceof BlockEvent b?b.getBlock():e instanceof PlayerInteractEvent p?p.getClickedBlock():null;
            if(actor==null) {
                boolean local=block!=null && areas.containsKey(area(block.getLocation()));
                if(e instanceof InventoryMoveItemEvent m) {
                    var src=m.getSource().getLocation();
                    var dst=m.getDestination().getLocation();
                    if((src==null||dst==null)&&budget>=32) {
                    if(++omitted==1) log.gap(tick,"EVENT_BUDGET","*");
                    return;
                }
                local=(src!=null && areas.containsKey(area(src))) || (dst!=null && areas.containsKey(area(dst)))
                        || src==null || dst==null;
                }
                if(e instanceof ItemSpawnEvent spawn) local=areas.containsKey(area(spawn.getLocation()));
                if(!local) {filtered++;return;}
            }
            if(++budget>32) {if(++omitted==1) log.gap(tick,"EVENT_BUDGET","*");return;}
            if(actor!=null) {
                String region=area(actor.getLocation());
                if(areas.size()<32 || areas.containsKey(region)) areas.put(region,tick+1200);
                else log.drop("AREA");
                String key="player/"+alias(actor.getUniqueId());
                data.put("actor",key);
                data.put("hand",item(actor.getInventory().getItemInMainHand()));
                data.put("position",pos(actor.getLocation()));
                watch(key,null,actor.getInventory(),false);
            }
            if(block!=null) {
                var l=block.getLocation();
                data.put("block",pos(l));
                if(e instanceof BlockBreakEvent || e instanceof BlockPlaceEvent) watches.remove(pos(l));
                watch(pos(l),l,null,false);
            }
            if(e instanceof InventoryEvent i && i.getInventory() instanceof CraftingInventory)
                data.put("topIdentity","CRAFTING");
            if(e instanceof InventoryEvent i && !(i.getInventory() instanceof CraftingInventory)) {
                endpoint(data,"top",i.getInventory());
                if(!data.containsKey("top") && actor!=null && i.getInventory().getType()==InventoryType.CHEST) {
                    String menu="menu/"+alias(actor.getUniqueId());
                    data.put("top",menu);
                    watch(menu,null,i.getInventory(),e instanceof InventoryOpenEvent);
                    if(e instanceof InventoryCloseEvent) watches.remove(menu);
                }
            }
            if(e instanceof InventoryMoveItemEvent m) {
                endpoint(data,"source",m.getSource());
                endpoint(data,"destination",m.getDestination());
                data.put("item",item(m.getItem()));
            }
            if(e instanceof InventoryDragEvent) data.put("manual",true);
            if(e instanceof InventoryClickEvent i) {
                data.put("manual",true);
                data.put("slot",i.getRawSlot());
                data.put("click",i.getClick().name());
                data.put("hotbar",i.getHotbarButton());
                data.put("item",item(i.getCurrentItem()));
                data.put("cursor",item(i.getCursor()));
            }
            if(e instanceof CraftItemEvent c) data.put("matrix",slots(c.getInventory()));
            if(e instanceof PlayerInteractEvent i) {data.put("item",item(i.getItem()));data.put("gesture",i.getAction().name());}
            if(e instanceof PlayerInteractEntityEvent i) data.put("target",i.getRightClicked().getType().name());
            if(e instanceof ItemSpawnEvent i) {data.put("item",item(i.getEntity().getItemStack()));data.put("position",pos(i.getLocation()));}
            if(e instanceof PlayerDropItemEvent i) data.put("item",item(i.getItemDrop().getItemStack()));
            if(e instanceof EntityPickupItemEvent i) data.put("item",item(i.getItem().getItemStack()));
            if(e instanceof BlockGrowEvent g) data.put("proposed",g.getNewState().getBlockData().getAsString());
            if(e instanceof BlockFormEvent form) data.put("proposed",form.getNewState().getBlockData().getAsString());
            if(e instanceof BlockFadeEvent fade) data.put("proposed",fade.getNewState().getBlockData().getAsString());
            if(e instanceof BlockPlaceEvent p) data.put("replaced",p.getBlockReplacedState().getBlockData().getAsString());
            log.emit(tick,"EVENT",data);
        } catch(RuntimeException|LinkageError failure) {log.gap(tick,"EVENT_"+failure.getClass().getSimpleName(),"*");}
    }
}
