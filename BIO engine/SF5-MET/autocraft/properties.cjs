const root=process.argv[2];require('node:fs').writeFileSync(require('node:path').join(root,'server.properties'),[
    'server-ip=127.0.0.1','server-port=25753','online-mode=true','white-list=true','enforce-whitelist=true',
    'enable-rcon=false','enable-query=false','level-name=met-fixture','level-seed=530033','level-type=minecraft\\:flat',
    'generator-settings={"layers":[{"block":"minecraft:bedrock","height":1},{"block":"minecraft:dirt","height":2},{"block":"minecraft:grass_block","height":1}],"biome":"minecraft:plains"}',
    'view-distance=3','simulation-distance=3','max-players=1','enable-status=false','generate-structures=false','spawn-protection=0','gamemode=survival','difficulty=peaceful',''
].join('\n'));
