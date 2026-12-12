import type { Activity, ID } from './schemas';

export interface DependencyCycle {
  cycle: ID[];
}

export function buildDependencyMap(activities: Activity[]): Map<ID, ID[]> {
  const map = new Map<ID, ID[]>();
  for (const a of activities) map.set(a.id, [...a.dependencyIds]);
  return map;
}

/** Depth-first search that returns the first cycle found (including self loops). */
export function findDependencyCycle(activities: Activity[]): DependencyCycle | null {
  const deps = buildDependencyMap(activities);
  const state = new Map<ID, 0 | 1 | 2>(); // 0 unvisited, 1 visiting, 2 done
  const stack: ID[] = [];
  let found: ID[] | null = null;

  const visit = (id: ID): boolean => {
    const s = state.get(id) ?? 0;
    if (s === 2) return false;
    if (s === 1) {
      const idx = stack.indexOf(id);
      found = stack.slice(idx).concat(id);
      return true;
    }
    state.set(id, 1);
    stack.push(id);
    for (const dep of deps.get(id) ?? []) {
      if (!deps.has(dep)) continue;
      if (visit(dep)) return true;
    }
    stack.pop();
    state.set(id, 2);
    return false;
  };

  for (const id of deps.keys()) {
    if (visit(id)) break;
  }
  return found ? { cycle: found } : null;
}

export function hasDependencyCycle(activities: Activity[]): boolean {
  return findDependencyCycle(activities) !== null;
}

/** Deterministic topological order (dependencies first), ties broken by ID. */
export function topologicalOrder(activities: Activity[]): Activity[] {
  const byId = new Map(activities.map((a) => [a.id, a]));
  const indegree = new Map<ID, number>();
  const dependents = new Map<ID, ID[]>();
  for (const a of activities) {
    indegree.set(a.id, 0);
    dependents.set(a.id, []);
  }
  for (const a of activities) {
    for (const dep of a.dependencyIds) {
      if (!byId.has(dep)) continue;
      indegree.set(a.id, (indegree.get(a.id) ?? 0) + 1);
      dependents.get(dep)!.push(a.id);
    }
  }
  const ready = activities.filter((a) => (indegree.get(a.id) ?? 0) === 0).map((a) => a.id).sort();
  const out: Activity[] = [];
  while (ready.length > 0) {
    const id = ready.shift()!;
    out.push(byId.get(id)!);
    for (const child of dependents.get(id) ?? []) {
      const next = (indegree.get(child) ?? 0) - 1;
      indegree.set(child, next);
      if (next === 0) {
        ready.push(child);
        ready.sort();
      }
    }
  }
  if (out.length !== activities.length) {
    throw new Error('Dependency cycle detected; cannot order activities');
  }
  return out;
}

/** All activities that directly or transitively depend on any of the given IDs. */
export function transitiveDependents(activities: Activity[], ids: Iterable<ID>): Set<ID> {
  const dependents = new Map<ID, ID[]>();
  for (const a of activities) {
    for (const dep of a.dependencyIds) {
      if (!dependents.has(dep)) dependents.set(dep, []);
      dependents.get(dep)!.push(a.id);
    }
  }
  const result = new Set<ID>();
  const queue = [...ids];
  while (queue.length > 0) {
    const id = queue.shift()!;
    for (const child of dependents.get(id) ?? []) {
      if (!result.has(child)) {
        result.add(child);
        queue.push(child);
      }
    }
  }
  return result;
}

/** All activities that the given activities depend on, transitively. */
export function transitiveDependencies(activities: Activity[], ids: Iterable<ID>): Set<ID> {
  const byId = new Map(activities.map((a) => [a.id, a]));
  const result = new Set<ID>();
  const queue = [...ids];
  while (queue.length > 0) {
    const id = queue.shift()!;
    for (const dep of byId.get(id)?.dependencyIds ?? []) {
      if (!result.has(dep)) {
        result.add(dep);
        queue.push(dep);
      }
    }
  }
  return result;
}
