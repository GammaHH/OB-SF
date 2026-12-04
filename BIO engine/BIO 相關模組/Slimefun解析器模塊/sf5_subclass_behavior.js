'use strict';
const { proveControlFlowDelegation } = require('./sf5_control_flow');

const BUDGET = 40000;
const shortType = value => String(value).split('.').at(-1).replace(/<.*>/, '');
const bareType = value => shortType(String(value).replace(/^(?:@\w+\s+)+/, '').replace(/\s+/g, ''));
const parameterTypes = member => (member.params || []).map(param => shortType(param.type));
const hasModifier = (member, flag) => new RegExp('\\b' + flag + '\\b').test(String(member?.modifiers ?? ''));
const isRef = (node, name) => node?.kind === 'ref' && node.name === name;
const simpleTarget = target => /^(?:this\.)?([A-Za-z_$][\w$]*)$/.exec(String(target ?? ''));
const instanceFields = cls => (cls?.fields || []).filter(field => !hasModifier(field, 'static'));

function referencesParameter(node, params, depth = 0) {
    if (node == null || typeof node !== 'object' || depth > 24) return false;
    if (node.kind === 'ref') return params.has(String(node.name).split('.')[0]);
    return Object.values(node).some(value => Array.isArray(value)
        ? value.some(entry => referencesParameter(entry, params, depth + 1))
        : referencesParameter(value, params, depth + 1));
}

function memberList(cls) {
    const members = [];
    for (const method of cls.methods || []) members.push({ name: method.name, effects: method.effects || [] });
    for (const ctor of cls.constructors || []) members.push({ name: '<init>', effects: ctor.effects || [] });
    if ((cls.initializerEffects || []).length) members.push({ name: '<initializer>', effects: cls.initializerEffects });
    return members;
}

const REGISTRATION_ENTRY = 'register';
const neutralReferences = new Set(['DyeColor::getColor', 'Color[]::new', 'PlayerRightClickEvent::cancel']);

function deriveRecipeSurface(classes, basePackage) {
    const base = classes.get('SlimefunItem');
    if (!base || base.package !== basePackage || !Array.isArray(base.methods) || !base.methods.length) return null;
    const sink = (base.constructors || []).find(ctor =>
        parameterTypes(ctor).join(',') === 'ItemGroup,SlimefunItemStack,RecipeType,ItemStack[],ItemStack');
    if (!sink) return null;
    const params = new Set(sink.params.map(param => param.name));
    const fields = new Map(instanceFields(base).map(field => [field.name, field]));
    const recipeFields = new Map();
    for (const statement of sink.body || []) {
        if (statement.kind !== 'assignment') continue;
        const match = simpleTarget(statement.target);
        if (!match || !fields.has(match[1]) || !referencesParameter(statement.value, params)) continue;
        recipeFields.set(match[1], fields.get(match[1]));
    }
    if (recipeFields.size < 5) return null;
    const fieldTypes = new Set([...recipeFields.values()].map(field => bareType(field.type)));

    const mutators = new Map();
    const valueProducers = new Map();
    const byName = new Map();
    for (const method of base.methods) {
        if (!byName.has(method.name)) byName.set(method.name, []);
        byName.get(method.name).push(method);
        const writes = (method.effects || []).some(effect => {
            if (effect.kind !== 'assignment') return false;
            const match = simpleTarget(effect.target);
            return Boolean(match) && recipeFields.has(match[1]);
        });
        if (writes && method.name !== REGISTRATION_ENTRY) {
            if (!mutators.has(method.name)) mutators.set(method.name, new Set());
            mutators.get(method.name).add((method.params || []).length);
        }
        if (!hasModifier(method, 'static') && !(method.params || []).length && fieldTypes.has(bareType(method.returnType))) {
            if (!valueProducers.has(method.name)) valueProducers.set(method.name, new Set());
            valueProducers.get(method.name).add(0);
        }
    }
    if (!mutators.size || !valueProducers.size || !byName.has(REGISTRATION_ENTRY)) return null;
    for (const method of base.methods) {
        if (mutators.has(method.name)) continue;
        for (const effect of method.effects || []) {
            if (effect.kind !== 'call' || !mutators.get(effect.name)?.has(effect.argc)) continue;
            if (effect.receiver == null || isRef(effect.receiver, 'this') || isRef(effect.receiver, 'super')) return null;
        }
    }

    const pipeline = new Set();
    const queue = [REGISTRATION_ENTRY];
    while (queue.length) {
        const name = queue.shift();
        if (pipeline.has(name)) continue;
        pipeline.add(name);
        for (const method of byName.get(name) || []) {
            for (const effect of method.effects || []) {
                if (effect.kind !== 'call') continue;
                if (effect.receiver != null && !isRef(effect.receiver, 'this') && !isRef(effect.receiver, 'super')) continue;
                if (byName.has(effect.name)) queue.push(effect.name);
            }
        }
    }

    const lookup = base.methods.find(method => hasModifier(method, 'static') &&
        parameterTypes(method).join(',') === 'String' && /\bSlimefunItem\b/.test(String(method.returnType)) &&
        !/\bOptional\b/.test(String(method.returnType)));
    if (!lookup) return null;

    return { base, recipeFields, mutators, valueProducers, pipeline, lookup: lookup.name, byName };
}

function resolveMutationTarget(effect, member, surface) {
    const receiver = effect.receiver;
    if (receiver?.kind !== 'ref' || /\./.test(receiver.name)) return null;
    const declarations = member.effects.filter(entry => entry.kind === 'variable' && entry.name === receiver.name);
    const rebinds = member.effects.filter(entry => entry.kind === 'assignment' &&
        simpleTarget(entry.target)?.[1] === receiver.name);
    if (declarations.length !== 1 || rebinds.length) return null;
    const value = declarations[0].value;
    if (value?.kind !== 'call' || value.name !== surface.lookup || !isRef(value.receiver, 'SlimefunItem') ||
        value.args?.length !== 1) return null;
    const literal = value.args[0];
    if (literal?.kind !== 'literal' || literal.literalType !== 'STRING_LITERAL' ||
        typeof literal.value !== 'string' || !/^[A-Z0-9_.-]+$/.test(literal.value)) return null;
    return 'slimefun:' + literal.value;
}

function surveyRecipeMutations(ast, surface) {
    const sites = [];
    const targets = new Set();
    const selfOwners = new Map();
    let open = null;
    for (const cls of ast.classes || []) {
        for (const member of memberList(cls)) {
            for (const effect of member.effects) {
                if (effect.kind === 'reference' && surface.mutators.has(effect.name))
                    open ??= effect.raw + ' @ ' + cls.source?.file + ':' + effect.line;
                if (effect.kind !== 'call' || !surface.mutators.get(effect.name)?.has(effect.argc)) continue;
                const location = { file: cls.source?.file, line: effect.line };
                if (effect.receiver == null || isRef(effect.receiver, 'this') || isRef(effect.receiver, 'super')) {
                    if (!selfOwners.has(cls.name)) selfOwners.set(cls.name,
                        { class: cls.name, member: member.name, method: effect.name, source: location });
                    continue;
                }
                const itemId = resolveMutationTarget(effect, member, surface);
                sites.push({ class: cls.name, member: member.name, method: effect.name, source: location, itemId });
                if (itemId) targets.add(itemId);
                else open ??= effect.name + ' @ ' + location.file + ':' + effect.line;
            }
        }
    }
    return { sites, targets, selfOwners, open };
}

function createSubclassBehaviorProver({ ast, classes, basePackage }) {
    const surface = deriveRecipeSurface(classes, basePackage);
    if (!surface) return null;
    const survey = surveyRecipeMutations(ast, surface);
    const { base, recipeFields, mutators, valueProducers, pipeline, byName } = surface;

    const findMethod = (cls, name, argc) => (cls?.methods || []).find(method => method.name === name &&
        ((method.params || []).length === argc ||
            ((method.params || []).at(-1)?.varargs && argc >= (method.params || []).length - 1)));

    function prove(resolved, itemId) {
        if (!Array.isArray(resolved?.chain) || !resolved.chain.length) return { reason: '缺少建構子鏈' };
        if (survey.open) return { reason: '全域配方變更調查未能解析呼叫目標：' + survey.open };
        if (survey.targets.has(itemId)) return { reason: '此物品的配方在註冊後被改寫，不能以建構期證明取代：' + itemId };
        const order = resolved.chain.map(step => String(step.signature).split('(')[0]);
        if (order.at(-1) !== base.name) return { reason: '建構子鏈未抵達 ' + base.name };
        for (const type of order) {
            const cls = classes.get(type);
            if (!Array.isArray(cls?.methods) || !Array.isArray(cls.initializerEffects))
                return { reason: '缺少類別成員結構：' + type };
        }
        for (const type of order) {
            const self = type === base.name ? null : survey.selfOwners.get(type);
            if (self) return { reason: '繼承鏈上的類別會改寫自身配方：' + type + '.' + self.member +
                ' → ' + self.method + ' @ ' + self.source.file + ':' + self.source.line };
        }
        const budget = { steps: BUDGET };
        const memo = new Map();
        const staticImports = new Set();
        for (const type of order) for (const entry of classes.get(type).staticImports || [])
            staticImports.add(String(entry).split('.').at(-1));

        const declaringClass = field => order.find(type => instanceFields(classes.get(type))
            .some(entry => entry.name === field));

        const spend = () => --budget.steps > 0;

        function neutralDispatch(name, argc, from) {
            for (let index = Math.max(0, from); index < order.length; index++) {
                const cls = classes.get(order[index]);
                const method = findMethod(cls, name, argc);
                if (!method || method.statements == null) continue;
                return cls === base || neutralMember(cls, method);
            }
            return staticImports.has(name) || !byName.has(name);
        }

        function neutralEffect(effect, owner) {
            if (!spend()) return false;
            if (effect.deferred) return true;
            if (effect.kind === 'reference') {
                if (neutralReferences.has(effect.raw)) return true;
                if (!effect.presetCallback || effect.raw !== 'this::constructMenu') return false;
                for (const type of order) {
                    const cls = classes.get(type);
                    const callback = findMethod(cls, 'constructMenu', 1);
                    if (callback?.statements != null) return neutralMember(cls, callback);
                }
                return false;
            }
            if (effect.kind === 'variable' || effect.kind === 'new') return true;
            if (effect.kind === 'assignment') {
                const match = simpleTarget(effect.target);
                if (!match) return false;
                return !(recipeFields.has(match[1]) && declaringClass(match[1]) === base.name);
            }
            if (effect.kind !== 'call') return false;
            if (mutators.has(effect.name)) return false;
            const receiver = effect.receiver;
            if (receiver == null || isRef(receiver, 'this')) return neutralDispatch(effect.name, effect.argc, 0);
            if (isRef(receiver, 'super')) return neutralDispatch(effect.name, effect.argc, order.indexOf(owner) + 1);
            const root = receiver.kind === 'ref' ? simpleTarget(receiver.name) : null;
            if (root && recipeFields.has(root[1]) && declaringClass(root[1]) === base.name) return false;
            return true;
        }

        function neutralMember(cls, method) {
            const key = cls.name + '#' + method.name + '/' + (method.params || []).length;
            if (memo.has(key)) return memo.get(key);
            memo.set(key, true);
            const result = (method.effects || []).every(effect => neutralEffect(effect, cls.name));
            memo.set(key, result);
            return result;
        }

        const overrides = [];
        for (const type of [...new Set(order)].filter(entry => entry !== base.name)) {
            const cls = classes.get(type);
            if (!cls.initializerEffects.every(effect => neutralEffect(effect, type)))
                return { reason: '類別初始化無法證明與配方無關：' + type };
            for (const method of cls.methods) {
                const argc = (method.params || []).length;
                const shadowed = (byName.get(method.name) || []).some(entry => (entry.params || []).length === argc);
                if (!shadowed) continue;
                if (valueProducers.get(method.name)?.has(argc))
                    return { reason: '子類別覆寫配方值產生成員：' + type + '.' + method.name };
                if (!pipeline.has(method.name) && !mutators.has(method.name)) continue;
                if (!neutralMember(cls, method))
                    return { reason: '子類別覆寫的註冊流程成員無法證明與配方無關：' + type + '.' + method.name };
                const baseStatements = Math.max(...(byName.get(method.name) || [])
                    .filter(entry => (entry.params || []).length === argc).map(entry => entry.statements ?? 0));
                const flowProof = method.delegatesToSuper === true ? null :
                    proveControlFlowDelegation(method, ast.controlFlowVersion);
                const delegates = method.delegatesToSuper === true || flowProof?.proven === true;
                if (baseStatements > 0 && !delegates)
                    return { reason: '子類別覆寫的註冊流程成員未無條件委派父類別：' + type + '.' + method.name };
                overrides.push({ type, member: method.name, source: method.source, delegates,
                    ...(flowProof?.proven ? { controlFlow: flowProof.basis } : {}) });
            }
        }

        const levels = [];
        for (const blocker of resolved.blockers || []) {
            const cls = classes.get(blocker.type);
            const ctor = cls?.constructors?.[blocker.ctorIndex];
            if (!ctor || !Array.isArray(ctor.effects)) return { reason: '缺少建構子效果結構：' + blocker.signature };
            for (const effect of ctor.effects) {
                if (effect.kind === 'call' && effect.receiver == null && ['super', 'this'].includes(effect.name)) continue;
                if (!neutralEffect(effect, blocker.type)) return { reason: '建構子敘述無法證明與配方無關：' +
                    blocker.signature + ' · ' + effect.kind + ' ' + (effect.name || effect.target || effect.type || '') +
                    ' @ ' + (blocker.source?.file || '') + ':' + effect.line };
            }
            levels.push({ basis: 'RECIPE_NEUTRAL_CONSTRUCTION', construction: blocker.source,
                signature: blocker.signature, overrides: blocker.overrides || [] });
        }
        if (budget.steps <= 0) return { reason: '建構期語意證明超過工作量限制' };
        return { levels, evidence: { basis: 'SUBCLASS_FORWARDING', sink: base.source,
            recipeFields: [...recipeFields.keys()], mutators: [...mutators.keys()],
            valueProducers: [...valueProducers.keys()], mutationSites: survey.sites.length,
            mutatedItems: [...survey.targets],
            chain: resolved.chain.map(step => step.signature), overrides } };
    }

    return { surface, survey, prove };
}

module.exports = { createSubclassBehaviorProver, deriveRecipeSurface, surveyRecipeMutations, REGISTRATION_ENTRY };
