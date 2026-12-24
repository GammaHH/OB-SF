'use strict';

function parseOptions(argv, allowed) {
    const options = {};
    for (const argument of argv) {
        const match = /^--([a-z0-9-]+)=(.*)$/s.exec(argument);
        if (!match) throw new Error('參數格式應為 --名稱=值：' + argument);
        const [, name, value] = match;
        if (!allowed.includes(name)) throw new Error('未知的參數 --' + name + '，可用：' + allowed.map(entry => '--' + entry).join('、'));
        if (Object.hasOwn(options, name)) throw new Error('參數重複：--' + name);
        if (!value) throw new Error('參數沒有值：--' + name);
        options[name] = value;
    }
    return options;
}

module.exports = { parseOptions };