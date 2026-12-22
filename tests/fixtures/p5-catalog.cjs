module.exports = function writeIdentity(write, names, machines = []) {
    const items = {};
    for (const [id, localization] of Object.entries(names)) {
        items[id] = { id, localization, display: localization };
    }
    for (const key of machines) {
        const id = 'slimefun:' + key;
        items[id] = { id, localization: names[id] || key,
            machine: { mapped: true, classified: true, original: names[id] || key } };
    }
    write('BIO engine/p5-identity.json', JSON.stringify({ version: 1, items, routes: {}, ambiguous: [] }));
};
