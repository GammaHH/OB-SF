const shortType = value => String(value).replace(/<.*$/, value => value.endsWith('[]') ? '[]' : '').split('.').at(-1);

const literalTypes = Object.freeze({ STRING_LITERAL: 'String', INT_LITERAL: 'int', LONG_LITERAL: 'long', FLOAT_LITERAL: 'float',
    DOUBLE_LITERAL: 'double', BOOLEAN_LITERAL: 'boolean', CHAR_LITERAL: 'char', NULL_LITERAL: 'null' });
const boxes = Object.freeze({ byte: 'Byte', short: 'Short', char: 'Character', int: 'Integer', long: 'Long', float: 'Float',
    double: 'Double', boolean: 'Boolean' });
const unboxed = Object.freeze(Object.fromEntries(Object.entries(boxes).map(([primitive, box]) => [box, primitive])));
const widening = Object.freeze({ byte: ['short', 'int', 'long', 'float', 'double'], short: ['int', 'long', 'float', 'double'],
    char: ['int', 'long', 'float', 'double'], int: ['long', 'float', 'double'], long: ['float', 'double'], float: ['double'] });
const finalClasses = new Set(['String', 'Material', 'XMaterial', 'ItemStack', 'RecipeType', 'ItemGroup', 'SlimefunItemStack',
    'NamespacedKey', ...Object.values(boxes)]);

function createTypeRules(classOf) {
    function conversion(source, target, boxing) {
        if (!source || !target) return 'maybe';
        const from = shortType(source), to = shortType(target);
        if (from === 'null') return boxes[to] ? 'no' : 'yes';
        if (from === to) return 'yes';
        if (from.endsWith('[]')) {
            if (to === 'Object') return 'yes';
            const element = from.slice(0, -2), wanted = to.slice(0, -2);
            return !to.endsWith('[]') || boxes[element] || boxes[wanted] ? 'no' : conversion(element, wanted, false);
        }
        if (to.endsWith('[]')) return from === 'Object' || finalClasses.has(from) || classOf(from) ? 'no' : 'maybe';
        if (boxes[from]) {
            if (boxes[to]) return widening[from]?.includes(to) ? 'yes' : 'no';
            return boxing ? conversion(boxes[from], to, false) : 'no';
        }
        if (boxes[to]) return boxing && unboxed[from] && (unboxed[from] === to || widening[unboxed[from]]?.includes(to)) ? 'yes' : 'no';
        if (to === 'Object') return 'yes';
        if (from === 'Object') return 'no';
        const seen = new Set();
        for (let cls = classOf(from); cls && !seen.has(cls); cls = classOf(shortType(cls.extends))) {
            seen.add(cls);
            if (cls.extends && shortType(cls.extends) === to) return 'yes';
        }
        return finalClasses.has(to) && (finalClasses.has(from) || classOf(from)) ? 'no' : 'maybe';
    }

    const parameterType = (params, index, expand) => expand && index >= params.length - 1
        ? params.at(-1).type.replace(/(\[\]|\.\.\.)$/, '') : params[index].type;

    function applicable({ params }, args, boxing, expand) {
        const variadic = Boolean(params.at(-1)?.varargs);
        if (expand ? !variadic || args.length < params.length - 1 : args.length !== params.length) return 'no';
        const results = args.map((type, index) => conversion(type, parameterType(params, index, expand), boxing));
        return results.includes('no') ? 'no' : results.includes('maybe') ? 'maybe' : 'yes';
    }

    function resolve(candidates, args) {
        const fitting = candidates.filter(({ params }) => params.at(-1)?.varargs
            ? args.length >= params.length - 1 : args.length === params.length);
        if (fitting.length === 1) {
            const [method] = fitting;
            const direct = applicable(method, args, true, false), expanded = applicable(method, args, true, true);
            if (direct === 'yes') return { method, expand: false };
            if (expanded === 'yes') return { method, expand: true };
            if (!method.params.at(-1)?.varargs) return direct === 'no' ? null : { method, expand: false };
            return expanded !== 'no' && (args.length !== method.params.length || direct === 'no') ? { method, expand: true }
                : expanded === 'no' && direct !== 'no' && args.length === method.params.length ? { method, expand: false } : null;
        }
        for (const [boxing, expand] of [[false, false], [true, false], [true, true]]) {
            const results = fitting.map(method => applicable(method, args, boxing, expand));
            if (results.includes('maybe')) return null;
            const matching = fitting.filter((method, index) => results[index] === 'yes');
            if (!matching.length) continue;
            const specific = matching.filter(method => matching.every(other => other === method || args.every((_, index) =>
                conversion(parameterType(method.params, index, expand), parameterType(other.params, index, expand), false) === 'yes')));
            return specific.length === 1 ? { method: specific[0], expand } : null;
        }
        return null;
    }

    return { resolve, conversion, literal: name => literalTypes[name] || null };
}

module.exports = { createTypeRules, shortType };
