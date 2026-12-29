'use strict';
const fs=require('node:fs'), path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../scripts/java/sf5-registry/ProbeHooks.java'),'utf8').replaceAll('\r\n','\n');
if (require('./contract.cjs').digest(source)!=='cadd8159d06ce4df3443fc5bb97829816f613c893804c713ae61821240ee65ad')
    throw Error('review ProbeHooks source before updating the adapter');
const output=process.argv[2];
const exporter=fs.readFileSync(path.join(__dirname,'../scripts/java/sf5-registry/Sf5RegistryExporter.java'),'utf8').replaceAll('\r\n','\n');
if(require('./contract.cjs').digest(exporter)!=='830486d87162d2c91769e2c359b1fad32ab69b8cb9a4dc39a58e033a39987b76')
    throw Error('review registry exporter before updating adapter');
const enriched=exporter.replace('Map.entry("items", items));',`Map.entry("items", items),
            Map.entry("met", Map.of("intervalMC", Slimefun.getTickerTask().getTickRate(),
                "researching",registry.isResearchingEnabled(),
                "creativeFree",registry.isFreeCreativeResearchingEnabled(),
                "groups", registry.getResearches().stream().map(r -> Map.of(
                    "id", r.getKey().getNamespace()+":"+r.getKey().getKey(),
                    "numericId",r.getID(),"enabled",r.isEnabled(),"value",r.getCost(),"unit","XP_LEVEL",
                    "items",r.getAffectedItems().stream().filter(i -> i.getResearch()==r)
                        .map(i -> "slimefun:"+i.getId()).sorted().toList())).toList())));`);
const windowSource=fs.readFileSync(path.join(__dirname,'sample-window.java.txt'),'utf8');
const fixture=fs.readFileSync(path.join(__dirname,'fixture.java.txt'),'utf8');
const scheduled=enriched.replace('startupComplete = true;','$&\n                if(Boolean.getBoolean("obsf.met.fixture"))Bukkit.getScheduler().runTaskLater(this,this::startFixture,100L);')
    .replace('    private void writeCapture',fixture+'\n    private void writeCapture')
    .replace('row.put("id", item.getId());',`$&
        var metResearch=item.getResearch();
        row.put("metResearch",metResearch==null ? Map.of("state","NONE") :
            Map.of("state","BOUND","id",metResearch.getKey().toString(),"numericId",metResearch.getID(),
                "enabled",metResearch.isEnabled(),"value",metResearch.getCost(),"unit","XP_LEVEL"));`).replace('    private void writeCapture',windowSource+'\n    private void writeCapture')
    .replace('if (!(sender instanceof ConsoleCommandSender) || args.length != 0) return false;',
        'if(args.length!=0)return sample(sender,args);\n        if(!(sender instanceof ConsoleCommandSender))return false;')
    .replace('manifest.put("plugins",pluginInventory);','$&\n        if(metWindow!=null)manifest.put("metWindow",metWindow);');
if(!scheduled.includes('return sample(sender,args)')||!scheduled.includes('manifest.put("metWindow"'))throw Error('missing window');
const extended=source.replace('boolean production = switch (id) {', '$&\n'+"                case \"ELECTRIC_FURNACE\", \"ELECTRIC_FURNACE_2\", \"ELECTRIC_FURNACE_3\" ->\n                    Boolean.getBoolean(\"obsf.met.furnace\");")
    .replace('var row=contextFields(machine); row.put("machineId",id);','$&\n'+"            if (production && Boolean.getBoolean(\"obsf.met.furnace\")) {\n                try {\n                    var bukkit=sfClass(machine,\"org.bukkit.Bukkit\");\n                    row.put(\"mcTick\",bukkit.getMethod(\"getCurrentTick\").invoke(null));\n                } catch (ReflectiveOperationException unavailable) {\n                    row.put(\"mcTickStatus\",\"UNKNOWN\");\n                }\n            }");
fs.mkdirSync(output);
fs.writeFileSync(path.join(output,'ProbeHooks.java'),extended,{flag:'wx'});
fs.writeFileSync(path.join(output,'Sf5RegistryExporter.java'),scheduled,{flag:'wx'});
