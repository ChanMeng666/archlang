/**
 * `arch diff <a.arch> <b.arch>` (card RM2.2): what differs between two plans, grouped by what a
 * reader looks for (rooms; doors, windows and openings; furniture; walls; everything else), with how
 * many of each group did not change.
 *
 * It is a view of {@link impactOf}'s comparison, never a second one: every row here is a row of
 * `impact`'s `changed[]` with the same `name`, `kind`, `change` and `detail`, so the two commands
 * cannot disagree on an edit and share one vocabulary. What `impact` adds stays there: why a row
 * changed, what was held, the lets, the diagnostics that broke or healed, the keeps and the locks.
 *
 * `unchanged` counts the after side's elements of a group with no row; it is absent where the
 * elements were not compared. It is bounded by `coverage`: a field `coverage.elements.not_read`
 * lists (a wall's material) has no row when it alone changes.
 *
 * Pure, synchronous, deterministic; never throws on a source. One pass over the report's rows and one
 * over the after side's elements and walls, on top of the comparison itself.
 */

import type { Diagnostic } from "./diagnostics.js";
import {
  type ImpactChange,
  type ImpactDiagnostic,
  type ImpactOptions,
  impactOf,
  type ImpactReport,
  type ImpactSeen,
  type ImpactTotals,
} from "./impact.js";
import type { ImpactCoverage } from "./impact-coverage.js";
import type { ResolvedPlan } from "./ir.js";

/** One changed element: `impact`'s row without its dependency chain. */
export type DiffRow = Pick<
  ImpactChange,
  "name" | "id" | "kind" | "derived" | "change" | "detail" | "detail_omitted" | "area_m2" | "net_area_m2" | "by_number"
>;

/** The groups, in the order they print. `other` holds every other kind (a stair, a column, a roof). */
export const DIFF_GROUPS = ["rooms", "openings", "furniture", "walls", "other"] as const;
export type DiffGroupName = (typeof DIFF_GROUPS)[number];

export interface DiffGroup {
  changed: DiffRow[];
  /** The after side's elements of this group with no row; absent on `other` and where nothing was compared. */
  unchanged?: number;
}

export type DiffGroups = Record<DiffGroupName, DiffGroup>;

export interface DiffReport extends DiffGroups {
  /** Both sides resolved. When false nothing was compared, and `errors` has what each side raised. */
  ok: boolean;
  /** Present when `ok` is false: the errors only one side has (those both have are not listed by
   *  `impact`, which counts them). */
  errors?: ImpactDiagnostic[];
  /** `impact`'s own keys, unchanged: the lowest storey's floor areas, the automatic ids that
   *  shifted, the roofs of every storey. */
  totals?: ImpactTotals;
  id_deltas?: ImpactReport["id_deltas"];
  roofs?: ImpactReport["roofs"];
  roof_windows?: ImpactReport["roof_windows"];
  roofs_omitted?: "budget";
  /** The storeys above the lowest with a changed row, level with level, grouped the same way. */
  other_storeys?: Array<{ level: number } & DiffGroups>;
  /** Which storeys were compared and what the comparison does not read, as `impact` states it. */
  coverage: Pick<ImpactCoverage, "storeys" | "elements" | "roofs" | "totals" | "id_deltas" | "other_storeys">;
  /** The report as lines. */
  summary: string[];
}

const GROUP_OF: Record<string, DiffGroupName> = {
  room: "rooms",
  door: "openings",
  window: "openings",
  opening: "openings",
  furniture: "furniture",
  wall: "walls",
};
const groupOf = (kind: string): DiffGroupName => GROUP_OF[kind] ?? "other";

const TITLE: Record<DiffGroupName, string> = {
  rooms: "Rooms",
  openings: "Doors, windows and openings",
  furniture: "Furniture",
  walls: "Walls",
  other: "Other elements",
};

/** How many elements of each counted group one storey holds, read as `impact` indexes them: the first
 *  of a repeated id, the walls off the resolved wall list. Linear. */
function countsOf(ir: ResolvedPlan): Record<DiffGroupName, number> {
  const n: Record<DiffGroupName, number> = { rooms: 0, openings: 0, furniture: 0, walls: 0, other: 0 };
  const seen = new Set<string>();
  for (const e of ir.elements) {
    if (e.kind === "walls" || e.kind === "wall" || seen.has(e.id)) continue;
    seen.add(e.id);
    n[groupOf(e.kind)]++;
  }
  for (const w of ir.walls) {
    if (seen.has(w.id)) continue;
    seen.add(w.id);
    n.walls++;
  }
  return n;
}

function rowOf(c: ImpactChange): DiffRow {
  return {
    name: c.name,
    ...(c.id !== undefined ? { id: c.id } : {}),
    kind: c.kind,
    ...(c.derived ? { derived: true as const } : {}),
    change: c.change,
    detail: c.detail,
    ...(c.detail_omitted ? { detail_omitted: c.detail_omitted } : {}),
    ...(c.area_m2 ? { area_m2: c.area_m2 } : {}),
    ...(c.net_area_m2 ? { net_area_m2: c.net_area_m2 } : {}),
    ...(c.by_number ? { by_number: true as const } : {}),
  };
}

/** `changed` in groups; with `ir` (the after side's storey), each counted group's `unchanged`. */
function groupsOf(changed: readonly ImpactChange[], ir: ResolvedPlan | null | undefined): DiffGroups {
  const out: DiffGroups = {
    rooms: { changed: [] },
    openings: { changed: [] },
    furniture: { changed: [] },
    walls: { changed: [] },
    other: { changed: [] },
  };
  const standing: Record<DiffGroupName, number> = { rooms: 0, openings: 0, furniture: 0, walls: 0, other: 0 };
  for (const c of changed) {
    const g = groupOf(c.kind);
    out[g].changed.push(rowOf(c));
    if (c.change !== "removed") standing[g]++;
  }
  if (ir) {
    const n = countsOf(ir);
    for (const g of DIFF_GROUPS) if (g !== "other") out[g].unchanged = Math.max(0, n[g] - standing[g]);
  }
  return out;
}

/** `room a`, or a derived element's phrase alone: as `impact` prints a row. */
const who = (r: DiffRow): string => (r.derived ? r.name : `${r.kind} ${r.name}`);

function groupLines(groups: DiffGroups, indent: string): string[] {
  const out: string[] = [];
  for (const g of DIFF_GROUPS) {
    const { changed, unchanged } = groups[g];
    if (g === "other" && changed.length === 0) continue;
    const rest = unchanged === undefined ? "" : `, ${unchanged} unchanged`;
    out.push(`${indent}${TITLE[g]} (${changed.length} changed${rest})${changed.length > 0 ? ":" : ""}`);
    for (const r of changed) out.push(`${indent}  ${who(r)} ${r.detail}`);
  }
  return out;
}

/** The lines of one section of `impact`'s summary (its head and the indented lines under it). */
function sectionOf(summary: readonly string[], starts: (line: string) => boolean): string[] {
  const k = summary.findIndex(starts);
  if (k < 0) return [];
  let end = k + 1;
  while (end < summary.length && summary[end]!.startsWith("  ")) end++;
  return summary.slice(k, end);
}

/**
 * Compare `before` with `after` and group what changed. `opts` and `compiled` are {@link impactOf}'s.
 *
 * @example
 * const d = diffReport(oldSrc, newSrc);
 * if (d.ok) for (const r of d.rooms.changed) console.log(r.name, r.detail);
 */
export function diffReport(
  before: string,
  after: string,
  opts: Omit<ImpactOptions, "lock"> = {},
  compiled?: { before: readonly Diagnostic[]; after: readonly Diagnostic[] },
): DiffReport {
  const seen: ImpactSeen = {};
  const r = impactOf(before, after, opts, compiled, seen);
  const c = r.coverage;
  const compared = r.ok && c.elements.status === "compared";
  const levelIr = (level: number): ResolvedPlan | undefined => seen.after?.find((l) => l.level === level)?.ir;
  const storeys = (r.other_storeys ?? [])
    .filter((s) => s.changed.length > 0)
    .map((s) => ({ level: s.level, ...groupsOf(s.changed, levelIr(s.level)) }));
  const out: DiffReport = {
    ok: r.ok,
    ...(r.ok
      ? {}
      : { errors: [...r.diagnostics.broke, ...r.diagnostics.healed].filter((d) => d.severity === "error") }),
    ...groupsOf(r.changed, compared ? seen.lowest : undefined),
    ...(r.totals ? { totals: r.totals } : {}),
    ...(r.id_deltas ? { id_deltas: r.id_deltas } : {}),
    ...(r.roofs ? { roofs: r.roofs } : {}),
    ...(r.roof_windows ? { roof_windows: r.roof_windows } : {}),
    ...(r.roofs_omitted ? { roofs_omitted: r.roofs_omitted } : {}),
    ...(storeys.length > 0 ? { other_storeys: storeys } : {}),
    coverage: {
      storeys: c.storeys,
      elements: c.elements,
      roofs: c.roofs,
      totals: c.totals,
      id_deltas: c.id_deltas,
      ...(c.other_storeys ? { other_storeys: c.other_storeys } : {}),
    },
    summary: [],
  };
  const lines = out.summary;
  if (!r.ok) lines.push("Not compared: a side does not resolve");
  else if (!compared) lines.push("Elements not compared (plugin value exceeds comparison budget)");
  else {
    const rows =
      r.changed.length +
      storeys.reduce((n, s) => n + DIFF_GROUPS.reduce((m, g) => m + s[g].changed.length, 0), 0) +
      (r.roofs?.length ?? 0) +
      (r.roof_windows?.length ?? 0);
    if (rows === 0) lines.push("No differences");
    lines.push(...groupLines(out, ""));
    for (const s of storeys) {
      lines.push(`Level ${s.level}:`);
      lines.push(...groupLines(s, "  "));
    }
  }
  // The sections `impact` words, in its words: the roofs of every storey, the storeys read, the ids.
  for (const head of ["Roofs", "Roof windows", "Storeys compared:", "Automatic ids"])
    lines.push(...sectionOf(r.summary, (l) => l.startsWith(head)));
  return out;
}
