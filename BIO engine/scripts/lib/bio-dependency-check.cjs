
function checkDependencies(dependencies, equipmentEdges = new Set()) {
    const resolved = new Set();
    let previous;
    do {
        previous = resolved.size;
        for (const [file, groups] of dependencies) {
            if (groups.every(group => group.some(target => resolved.has(target)))) resolved.add(file);
        }
    } while (resolved.size !== previous);
    function cycleFrom(start) {
        const edges = file => (dependencies.get(file) || [])
            .filter(group => !group.some(target => resolved.has(target))).flat();
        const active = new Map([[start, 0]]), finished = new Set();
        const frames = [{ file: start, edges: edges(start), next: 0 }];
        while (frames.length) {
            const frame = frames.at(-1);
            if (frame.next === frame.edges.length) {
                active.delete(frame.file); finished.add(frame.file); frames.pop(); continue;
            }
            const target = frame.edges[frame.next++];
            if (active.has(target)) {
                const cycle = frames.slice(active.get(target)).map(value => value.file).concat(target);
                const equipment = cycle.slice(1).some((file, index) =>
                    equipmentEdges.has(JSON.stringify([cycle[index], file])));
                return { cycle, equipment };
            }
            if (finished.has(target)) continue;
            active.set(target, frames.length);
            frames.push({ file: target, edges: edges(target), next: 0 });
        }
        return null;
    }
    return { resolved, cycleFrom };
}

function inspectPreferredDependencies(start, stage, load, { provisional = false } = {}) {
    const dependencies = new Map(), equipmentEdges = new Set(), gaps = [], terminals = [];
    const pending = [start], parents = new Map([[start, null]]);
    const unknown = Symbol('unresolved dependency');
    dependencies.set(unknown, []);
    let hasOverride = false, recipeId;
    for (const id of pending) {
        const node = load(id, stage);
        const trail = () => {
            const path = [];
            for (let current = id; current != null; current = parents.get(current)) path.push(current);
            return path.reverse();
        };
        if (!node) {
            gaps.push({ kind: 'recipe', path: trail() });
            dependencies.set(id, provisional ? [[unknown]] : [[]]);
            continue;
        }
        if (id === start) recipeId = node.recipeId;
        hasOverride ||= Boolean(node.override);
        if (!node.groups.length) terminals.push(id);
        const groups = [];
        for (const { kind, references } of node.groups) {
            const choices = [];
            for (const { target, label, accepted } of references) {
                if (target == null) {
                    if (!accepted) gaps.push({ kind, path: [...trail(), label] });
                    if (provisional || accepted) choices.push(unknown);
                    continue;
                }
                choices.push(target);
                if (kind === 'equipment') equipmentEdges.add(JSON.stringify([id, target]));
                if (!parents.has(target)) { parents.set(target, id); pending.push(target); }
            }
            groups.push(choices);
        }
        dependencies.set(id, groups);
    }
    const { resolved, cycleFrom } = checkDependencies(dependencies, equipmentEdges);
    const ready = resolved.has(start);
    return { hasOverride, recipeId, gaps, terminals, ready, witness: ready ? null : cycleFrom(start) };
}

module.exports = { checkDependencies, inspectPreferredDependencies };
