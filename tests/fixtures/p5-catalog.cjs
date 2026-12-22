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
    const text=JSON.stringify({ version:1,parent:'sha256:2f65bd5ac55334b8c01442c149eabc80d4ba1a57276719df973ec8f0610170d5',items,routes:{},ambiguous:[] });
    write('BIO engine/p5-identity.json',text);
    write('BIO engine/p5-identity.sha256',require('node:crypto').createHash('sha256').update(text).digest('hex'));
};
