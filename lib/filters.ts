import { BEAD_STATUSES, BEAD_TYPES, type Bead } from "./schema";
import { beadOrigin } from "./attribution";

/**
 * Shared bead filter model used by both the Board and List views. Every facet is
 * multi-select; an empty array means "no constraint" (show all). `search` matches
 * id / title / assignee.
 */
export interface Filters {
  status: string[];
  type: string[];
  priority: number[];
  origin: string[];
  labels: string[];
  assignee: string[];
  search: string;
}

export const emptyFilters: Filters = {
  status: [],
  type: [],
  priority: [],
  origin: [],
  labels: [],
  assignee: [],
  search: "",
};

const FILTER_PARAMS = [
  "status",
  "type",
  "priority",
  "origin",
  "label",
  "assignee",
  "q",
] as const;

type SearchParamsReader = Pick<URLSearchParams, "get" | "getAll">;

function distinctValues(params: SearchParamsReader, name: string): string[] {
  return [...new Set(params.getAll(name).filter(Boolean))];
}

function boundedValues(
  params: SearchParamsReader,
  name: string,
  allowed: readonly string[],
): string[] {
  return distinctValues(params, name).filter((value) => allowed.includes(value));
}

/** Parse the shared Board/List filters from bookmarkable query parameters. */
export function filtersFromSearchParams(params: SearchParamsReader): Filters {
  return {
    status: boundedValues(params, "status", BEAD_STATUSES),
    type: boundedValues(params, "type", BEAD_TYPES),
    priority: [...new Set(
      distinctValues(params, "priority")
        .filter((value) => /^[0-4]$/.test(value))
        .map(Number)
        .filter(
          (priority) =>
            Number.isInteger(priority) && priority >= 0 && priority <= 4,
        ),
    )],
    origin: boundedValues(params, "origin", ["human", "agent"]),
    labels: distinctValues(params, "label"),
    // Unlike other string facets, empty explicitly means "Unassigned".
    assignee: [...new Set(params.getAll("assignee"))],
    search: params.get("q") ?? "",
  };
}

/** Replace only filter parameters, preserving every unrelated query parameter. */
export function writeFiltersToSearchParams(
  params: URLSearchParams,
  filters: Filters,
): void {
  for (const name of FILTER_PARAMS) params.delete(name);
  for (const status of filters.status) params.append("status", status);
  for (const type of filters.type) params.append("type", type);
  for (const priority of filters.priority) params.append("priority", String(priority));
  for (const origin of filters.origin) params.append("origin", origin);
  for (const label of filters.labels) params.append("label", label);
  for (const assignee of filters.assignee) params.append("assignee", assignee);
  if (filters.search) params.set("q", filters.search);
}

/**
 * Blank facet value for beads with no assignee. A real username must never
 * collide with the Unassigned option.
 */
export const UNASSIGNED = "";

/** A bead's assignee normalized to a facet value (empty/blank → UNASSIGNED). */
export function beadAssignee(b: Bead): string {
  return b.assignee?.trim() || UNASSIGNED;
}

/**
 * The distinct assignees in use across a bead set, sorted, as filter options —
 * with "Unassigned" first when any bead lacks one. Callers pass ALL beads (not
 * the filtered set), same as labelOptionsFrom.
 */
export function assigneeOptionsFrom(beads: Bead[]): { value: string; label: string }[] {
  const s = new Set<string>();
  let hasUnassigned = false;
  for (const b of beads) {
    const a = beadAssignee(b);
    if (a === UNASSIGNED) hasUnassigned = true;
    else s.add(a);
  }
  const opts = [...s].sort().map((a) => ({ value: a, label: a }));
  return hasUnassigned ? [{ value: UNASSIGNED, label: "Unassigned" }, ...opts] : opts;
}

/**
 * `archived` is state, not a tag — it has its own dedicated toggle in the
 * FilterBar and the views hide on it — so it never appears as a label facet
 * option.
 */
export const ARCHIVED_LABEL = "archived";

/**
 * The distinct labels in use across a bead set, sorted, as filter options.
 * Callers pass ALL beads (not the filtered set) so selecting one label doesn't
 * make the other options vanish from the dropdown.
 */
export function labelOptionsFrom(beads: Bead[]): { value: string; label: string }[] {
  const s = new Set<string>();
  for (const b of beads) for (const l of b.labels ?? []) if (l !== ARCHIVED_LABEL) s.add(l);
  return [...s].sort().map((l) => ({ value: l, label: l }));
}

/** Count of active facet selections (excludes free-text search). */
export function activeFilterCount(f: Filters): number {
  return (
    f.status.length +
    f.type.length +
    f.priority.length +
    f.origin.length +
    f.labels.length +
    f.assignee.length
  );
}

export function matchesFilters(b: Bead, f: Filters, humanAllowlist: string[]): boolean {
  if (f.status.length && !f.status.includes(b.status)) return false;
  if (f.type.length && !f.type.includes(b.issue_type)) return false;
  if (f.priority.length && !f.priority.includes(b.priority)) return false;
  if (f.origin.length && !f.origin.includes(beadOrigin(b, humanAllowlist))) return false;
  if (f.assignee.length && !f.assignee.includes(beadAssignee(b))) return false;
  // OR within the facet, like every other facet above; AND across facets.
  if (f.labels.length && !f.labels.some((l) => (b.labels ?? []).includes(l))) return false;
  const q = f.search.trim().toLowerCase();
  if (
    q &&
    !(
      b.title.toLowerCase().includes(q) ||
      b.id.toLowerCase().includes(q) ||
      (b.assignee ?? "").toLowerCase().includes(q) ||
      (b.labels ?? []).some((l) => l.toLowerCase().includes(q))
    )
  )
    return false;
  return true;
}

export type Facet = "status" | "type" | "priority" | "origin" | "labels" | "assignee";
export type FacetCounts = Record<Facet, Map<string, number>>;

/**
 * For each facet option, how many beads would match if that option were the
 * facet's only selection: search and every OTHER facet still apply, the facet
 * itself is ignored. Keys are the options' `value` strings. A bead counts once
 * under each of its labels, so label counts can overlap.
 */
export function facetCounts(beads: Bead[], f: Filters, humanAllowlist: string[]): FacetCounts {
  const counts: FacetCounts = {
    status: new Map(),
    type: new Map(),
    priority: new Map(),
    origin: new Map(),
    labels: new Map(),
    assignee: new Map(),
  };
  const searchOnly: Filters = { ...emptyFilters, search: f.search };
  const bump = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);
  for (const b of beads) {
    if (!matchesFilters(b, searchOnly, humanAllowlist)) continue;
    const values = {
      status: [b.status],
      type: [b.issue_type],
      priority: [String(b.priority)],
      origin: [beadOrigin(b, humanAllowlist)],
      labels: b.labels ?? [],
      assignee: [beadAssignee(b)],
    };
    const pass: Record<Facet, boolean> = {
      status: !f.status.length || f.status.includes(b.status),
      type: !f.type.length || f.type.includes(b.issue_type),
      priority: !f.priority.length || f.priority.includes(b.priority),
      origin: !f.origin.length || f.origin.includes(values.origin[0]),
      labels: !f.labels.length || f.labels.some((l) => values.labels.includes(l)),
      assignee: !f.assignee.length || f.assignee.includes(values.assignee[0]),
    };
    const facets = Object.keys(counts) as Facet[];
    for (const facet of facets) {
      if (facets.every((other) => other === facet || pass[other])) {
        for (const v of values[facet]) bump(counts[facet], v);
      }
    }
  }
  return counts;
}

/** Immutable toggle of a value in a string array. */
export function toggleStr(arr: string[], v: string): string[] {
  return arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v];
}

/** Immutable toggle of a value in a number array. */
export function toggleNum(arr: number[], v: number): number[] {
  return arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v];
}
