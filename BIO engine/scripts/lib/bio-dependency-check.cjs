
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

const routeKey = (id, kind) => '\u0000' + kind + '\u0000' + id;
const routeOwner = value => typeof value === 'string' && value.startsWith('\u0000') ? value.split('\u0000')[2] : value;

function resolveWithBases(start, dependencies, equipmentEdges, canEnd) {
    const graph = new Map(dependencies);
    const baseFallbacks = new Set();
    const terminal = Symbol('confirmed acquisition');
    graph.set(terminal, []);
    for (;;) {
        const result = checkDependencies(graph, equipmentEdges);
        const witness = !result.resolved.has(start) && canEnd && result.cycleFrom(start);
        if (!witness) return {...result, baseFallbacks:[...baseFallbacks]};
        const path = witness.cycle;
        let changed = false;
        for (let i=path.length-1; i>0; --i) {
            const from=path[i-1], to=path[i];
            if (routeOwner(to)!==to || equipmentEdges.has(JSON.stringify([from,to])) || !canEnd(to)) continue;
            graph.set(from, graph.get(from).map(group=>group.map(id=>id===to ? terminal : id)));
            baseFallbacks.add(to);
            changed=true;
            break;
        }
        if (!changed) return {...result, baseFallbacks:[...baseFallbacks]};
    }
}

function inspectPreferredDependencies(start, stage, load, { provisional = false, canEnd } = {}) {
    const anyNode = () => true;
    if (!stage || provisional) return inspectStageRoutes(start, stage, load, provisional, anyNode, canEnd);
    const cycleBlockedStageRoutes = new Set(inspectStageRoutes(start, stage, load, true, anyNode).fallbacks.map(value => value.path));
    return inspectStageRoutes(start, stage, load, false, id => cycleBlockedStageRoutes.has(id), canEnd);
}

function inspectStageRoutes(start, stage, load, provisional, mayFallBack, canEnd) {
    const dependencies = new Map(), equipmentEdges = new Set(), routeGaps = new Map(), routeTerminals = new Set();
    const routePairs = new Map(), routeRecipeIds = new Map();
    const pending = [start], parents = new Map([[start, null]]);
    const unknown = Symbol('unresolved dependency');
    dependencies.set(unknown, []);
    let hasOverride = false, recipeId;
    const trail = id => {
        const path = [];
        for (let current = id; current != null; current = parents.get(current)) path.push(current);
        return path.reverse();
    };
    function addRoute(key, id, node) {
        const gaps = [];
        routeGaps.set(key, gaps);
        if (!node) {
            gaps.push({ kind: 'recipe', path: trail(id) });
            dependencies.set(key, provisional ? [[unknown]] : [[]]);
            return;
        }
        routeRecipeIds.set(key, node.recipeId);
        if (!node.groups.length) routeTerminals.add(key);
        const groups = [];
        for (const { kind, references } of node.groups) {
            const choices = [];
            for (const { target, label, accepted } of references) {
                if (target == null) {
                    if (!accepted) gaps.push({ kind, path: [...trail(id), label] });
                    if (provisional || accepted) choices.push(unknown);
                    continue;
                }
                choices.push(target);
                if (kind === 'equipment') equipmentEdges.add(JSON.stringify([key, target]));
                if (!parents.has(target)) { parents.set(target, id); pending.push(target); }
            }
            groups.push(choices);
        }
        dependencies.set(key, groups);
    }
    for (const id of pending) {
        const node = load(id, stage);
        if (id === start) recipeId = node?.recipeId;
        hasOverride ||= Boolean(node?.override);
        if (stage && node?.override && mayFallBack(id)) {
            const pair = [routeKey(id, 'stage'), routeKey(id, 'default')];
            routePairs.set(id, pair);
            dependencies.set(id, [pair]);
            addRoute(pair[0], id, node);
            addRoute(pair[1], id, load(id, ''));
        } else addRoute(id, id, node);
    }
    const { resolved, cycleFrom, baseFallbacks } = resolveWithBases(start,dependencies,equipmentEdges,canEnd);
    const ready = resolved.has(start);
    const resolutionOrder = new Map([...resolved].map((value, index) => [value, index]));
    const stageRouteResolvedNode = (stageKey, id) =>
        resolutionOrder.has(stageKey) && resolutionOrder.get(stageKey) < resolutionOrder.get(id);
    const gaps = [], terminals = [], fallbacks = [], visited = new Set([start]);
    for (const id of visited) {
        const pair = routePairs.get(id);
        const fallback = pair && resolved.has(id) && !stageRouteResolvedNode(pair[0], id);
        const key = pair ? pair[fallback ? 1 : 0] : id;
        if (fallback) fallbacks.push({ path: id, recipeId: routeRecipeIds.get(pair[0]), fallbackRecipeId: routeRecipeIds.get(pair[1]) });
        gaps.push(...(routeGaps.get(key) || []));
        if (routeTerminals.has(key)) terminals.push(id);
        for (const target of (dependencies.get(key) || []).flat()) if (target !== unknown) visited.add(target);
    }
    let witness = null;
    if (!ready) {
        const raw = cycleFrom(start);
        if (raw) witness = { equipment: raw.equipment, cycle: raw.cycle
            .filter((value, index) => !(index > 0 && value !== routeOwner(value) && routeOwner(value) === raw.cycle[index - 1]))
            .map(routeOwner) };
    }
    return { ...(canEnd ? {baseFallbacks} : {}), hasOverride, recipeId, gaps, terminals, fallbacks, ready, witness };
}

module.exports = { resolveWithBases, checkDependencies, inspectPreferredDependencies };
