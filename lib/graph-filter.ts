import { emptyFilters, facetCounts, matchesFilters } from "./filters";
import type { Bead } from "./schema";

/**
 * Narrow the graph to the selected types and search text.
 *
 * Epics are the structure other beads hang from, so the type filter never
 * hides them. A search does, except for epics that contain a match at any
 * depth and the epic the graph is scoped to. `index` holds every bead, so the
 * walk up to an epic passes through parents that are not in `beads`.
 */
export function filterGraphBeads(
  beads: Bead[],
  { types, search }: { types: string[]; search: string },
  index: ReadonlyMap<string, Bead>,
  scopeEpicId?: string,
): Bead[] {
  const kept = new Set<string>(scopeEpicId ? [scopeEpicId] : []);
  const matches = beads.filter((bead) =>
    matchesFilters(
      bead,
      { ...emptyFilters, type: bead.issue_type === "epic" ? [] : types, search },
      [],
    ),
  );
  const seen = new Set<string>();
  const pending = [...matches];
  while (pending.length) {
    const bead = pending.pop()!;
    if (seen.has(bead.id)) continue;
    seen.add(bead.id);
    for (const dependency of bead.dependencies ?? []) {
      if (dependency.type !== "parent-child") continue;
      const parent = index.get(dependency.depends_on_id);
      if (!parent) continue;
      if (parent.issue_type === "epic") kept.add(parent.id);
      pending.push(parent);
    }
  }
  for (const bead of matches) kept.add(bead.id);
  return beads.filter((bead) => kept.has(bead.id));
}

/**
 * How many beads each type would show, given the search. Epics are left out:
 * they stay whatever type is picked. The other Board/List facets are not
 * passed on, since the graph doesn't apply them.
 */
export function graphTypeCounts(beads: Bead[], search: string): Map<string, number> {
  const typed = beads.filter((bead) => bead.issue_type !== "epic");
  return facetCounts(typed, { ...emptyFilters, search }, []).type;
}
