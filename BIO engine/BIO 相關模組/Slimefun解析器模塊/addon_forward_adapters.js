'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { forwardProfiles } = require('./addon_forward_profiles.js');

const adapterRoot = path.join(__dirname, 'addon_adapters');
const required = ['providerId', 'pluginName', 'repository', 'commit', 'sourcePrefix', 'core', 'libraries', 'entry', 'config', 'shapeLocks', 'sinks', 'jar'];
const hooks = new Set(['families', 'nonRecipe', 'environmental', 'executorMethods', 'derive', 'dependencies', 'summary']);

function loadAdapters(root = adapterRoot, base = forwardProfiles) {
    const profiles = { ...base }, adapters = {};
    const names = fs.existsSync(root) ? fs.readdirSync(root).filter(name => name.endsWith('.js')).sort() : [];
    for (const name of names) {
        const id = name.slice(0, -3);
        const { profile, adapter = {} } = require(path.join(root, name));
        if (!profile || profile.providerId !== id) throw new Error('附屬設定檔名與 providerId 不符：' + name);
        if (Object.hasOwn(profiles, id)) throw new Error('附屬設定重複：' + id);
        const missing = required.filter(key => profile[key] === undefined);
        if (missing.length) throw new Error(id + ' 設定缺少欄位：' + missing.join('、'));
        const unknown = Object.keys(adapter).filter(key => !hooks.has(key));
        if (unknown.length) throw new Error(id + ' 使用未定義的 adapter 接口：' + unknown.join('、'));
        profiles[id] = Object.freeze(profile);
        adapters[id] = Object.freeze(adapter);
    }
    return { profiles: Object.freeze(profiles), adapters: Object.freeze(adapters) };
}

module.exports = { loadAdapters, adapterRoot };
