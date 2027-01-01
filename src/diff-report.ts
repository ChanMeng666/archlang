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
 * lists (a wall's material) has no row when it alone changes, so the text says "No differences" only
 * of two equal sources that read the same imported files, every storey compared; of any other pair with no row it says "No differences
 * in what is compared" and lists what is not read. A storey only one plan has is named first
 * (`storeys_only`): no part of the comparison reads it.
 *
 * Pure, synchronous, deterministic; never throws on a source. One pass over the report's rows and one
 * over the after side's elements and walls, on top of the comparison itself.
 */

import type { Diagnostic } from "./diagnostics.js";
import {
  derivedWallKey,
  type ImpactChange,
  type ImpactNetArea,
  type ImpactOptions,
  impactOf,
  type ImpactReport,
  type ImpactSeen,
  type ImpactTotals,
  netAreaLines,
} from "./impact.js";
import type { ImpactCoverage, ImpactCoveragePart, ImpactStorey } from "./impact-coverage.js";
import type { ResolvedPlan } from "./ir.js";
import { pushAll } from "./many.js";
import type { World } from "./world.js";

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
  /** Both sides resolved. When false nothing was compared: `impact` lists the errors only one side
   *  has, and a caller that wants each side's reads them off that side (`arch diff` does). */
  ok: boolean;
  /** `impact`'s own keys, unchanged: the lowest storey's floor areas, the automatic ids that
   *  shifted, the roofs of every storey. */
  totals?: ImpactTotals;
  id_deltas?: ImpactReport["id_deltas"];
  roofs?: ImpactReport["roofs"];
  roof_windows?: ImpactReport["roof_windows"];
  roofs_omitted?: "budget";
  /** The storeys only one plan has, lowest first: nothing on them is compared, so no group counts them. */
  storeys_only?: Array<{ level: number; side: "before" | "after" }>;
  /** The storeys above the lowest with a changed row, level with level, grouped the same way. */
  other_storeys?: Array<{ level: number; net_areas?: ImpactNetArea[] } & DiffGroups>;
  /** The lowest storey's rooms with no row whose net area changed, as `impact` lists them (RM9.712). */
  net_areas?: ImpactNetArea[];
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
    // A room named "exterior" and the derived shell both count.
    const key = w._derived ? derivedWallKey(w.id) : w.id;
    if (seen.has(key)) continue;
    seen.add(key);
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

/** What the text says last: a storey's own figures (`coverage`'s `not_read` has them too), and what no row
 *  shows beside that: the plan's settings, but for its `axes`, which have rows
 *  (an edit of one that moves an element shows as that element's row), the zone an element is in (not in
 *  its fingerprint) and the `keep` statements (`impact` reports those under `keeps`). */
const ALSO_NOT_READ = ["level.height", "level.clear", "level.slab", "plan.settings", "element.zone", "keep"];

/** `world` with every file it is asked for kept, by path; a missing file as `null`. */
function recording(world: World | undefined): { world: World | undefined; read: Map<string, string | null> } {
  const read = new Map<string, string | null>();
  if (!world) return { world, read };
  return {
    read,
    world: {
      read: (path) => {
        const text = world.read(path);
        read.set(path, text);
        return text;
      },
      ...(world.entry === undefined ? {} : { entry: world.entry }),
      ...(world.isEntry ? { isEntry: (path: string) => world.isEntry!(path) } : {}),
      ...(world.refusal ? { refusal: (path: string) => world.refusal!(path) } : {}),
      ...(world.now ? { now: () => world.now!() } : {}),
    },
  };
}

const storeyName = (l: ImpactStorey, side: string): string =>
  l === null ? `the ${side} plan's one storey` : `level ${l} of the ${side} plan`;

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
  // What each side read through its world: equal sources are one plan only when their imports are too.
  const [was, now] = [recording(opts.beforeWorld ?? opts.world), recording(opts.world)];
  const r = impactOf(before, after, { ...opts, world: now.world, beforeWorld: was.world }, compiled, seen);
  const same =
    before === after &&
    was.read.size === now.read.size &&
    [...was.read].every(([path, text]) => now.read.has(path) && now.read.get(path) === text);
  const c = r.coverage;
  const compared = r.ok && c.elements.status === "compared";
  const levelIr = (level: number): ResolvedPlan | undefined => seen.after?.find((l) => l.level === level)?.ir;
  const storeys = (r.other_storeys ?? [])
    .filter((s) => s.changed.length > 0 || s.net_areas)
    .map((s) => ({
      level: s.level,
      ...groupsOf(s.changed, levelIr(s.level)),
      ...(s.net_areas ? { net_areas: s.net_areas } : {}),
    }));
  // A storey only one side has, by its number: whatever the comparison read, nothing pairs with it
  // (the lowest storeys are compared with each other, and that is said apart).
  const numbers = (side: "before" | "after"): number[] =>
    (c.storeys[side] ?? []).filter((l): l is number => l !== null);
  const has = { before: new Set(numbers("before")), after: new Set(numbers("after")) };
  const only = r.ok
    ? [
        ...numbers("before")
          .filter((l) => !has.after.has(l))
          .map((level) => ({ level, side: "before" as const })),
        ...numbers("after")
          .filter((l) => !has.before.has(l))
          .map((level) => ({ level, side: "after" as const })),
      ].sort((p, q) => p.level - q.level)
    : [];
  // On both sides by its number and read by no part on one of them: the budget ran out, or the other
  // side's storey of that number was the lowest and is compared with another.
  const readOn = (side: "before" | "after") =>
    new Set<ImpactStorey>([...c.elements[side], ...(c.other_storeys?.[side] ?? [])]);
  const skippedOn = (side: "before" | "after", other: "before" | "after"): string[] => {
    const read = readOn(side);
    return numbers(side)
      .filter((l) => has[other].has(l) && !read.has(l))
      .map((l) => `Level ${l} of the ${side} plan: not compared`);
  };
  const skipped = r.ok ? [...skippedOn("before", "after"), ...skippedOn("after", "before")] : [];
  const [low, high] = [c.elements.before[0], c.elements.after[0]];
  const parts: Array<[string, ImpactCoveragePart]> = [
    ["Elements", c.elements],
    ["Roofs", c.roofs],
    ...(c.other_storeys ? [["Other storeys", c.other_storeys] as [string, ImpactCoveragePart]] : []),
  ];
  const whole =
    r.ok &&
    only.length === 0 &&
    skipped.length === 0 &&
    !r.roofs_omitted &&
    parts.every(([, p]) => p.status === "compared");
  const out: DiffReport = {
    ok: r.ok,
    ...groupsOf(r.changed, compared ? seen.lowest : undefined),
    ...(r.totals ? { totals: r.totals } : {}),
    ...(r.id_deltas ? { id_deltas: r.id_deltas } : {}),
    ...(r.roofs ? { roofs: r.roofs } : {}),
    ...(r.roof_windows ? { roof_windows: r.roof_windows } : {}),
    ...(r.roofs_omitted ? { roofs_omitted: r.roofs_omitted } : {}),
    ...(only.length > 0 ? { storeys_only: only } : {}),
    ...(storeys.length > 0 ? { other_storeys: storeys } : {}),
    ...(r.net_areas ? { net_areas: r.net_areas } : {}),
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
  // The lowest storeys are compared with each other whatever number each has: said on the line of one
  // that only one plan has, and on a line of its own for a plan with no `level` blocks.
  const renumbered = compared && low !== high && low !== undefined && high !== undefined;
  for (const s of only) {
    const [mine, other, side] = s.side === "before" ? [low, high, "after"] : [high, low, "before"];
    const paired = renumbered && mine === s.level && other !== undefined;
    lines.push(
      `Level ${s.level} only in the ${s.side} plan: ${paired ? `compared with ${storeyName(other, side)}, the lowest of each` : "not compared"}`,
    );
  }
  pushAll(lines, skipped);
  if (renumbered && (low === null || high === null))
    lines.push(`Compared: ${storeyName(low, "before")} with ${storeyName(high, "after")}`);
  if (!r.ok) lines.push("Not compared: a side does not resolve");
  else if (!compared) lines.push("Elements not compared (plugin value exceeds comparison budget)");
  else {
    const rows =
      r.changed.length +
      (r.net_areas?.length ?? 0) +
      storeys.reduce((n, s) => n + DIFF_GROUPS.reduce((m, g) => m + s[g].changed.length, s.net_areas?.length ?? 0), 0) +
      (r.roofs?.length ?? 0) +
      (r.roof_windows?.length ?? 0);
    // "No differences" is a claim about the two plans: only for the same text, all of it compared.
    if (rows === 0) lines.push(same && whole ? "No differences" : "No differences in what is compared");
    pushAll(lines, groupLines(out, ""));
    pushAll(lines, netAreaLines(r.net_areas));
    for (const s of storeys) {
      lines.push(`Level ${s.level}:`);
      pushAll(lines, groupLines(s, "  "));
      for (const line of netAreaLines(s.net_areas)) lines.push(`  ${line}`);
    }
  }
  if (r.ok) {
    for (const [name, part] of parts)
      if (part.status !== "compared") lines.push(`${name} not compared${part.reason ? ` (${part.reason})` : ""}`);
    if (r.roofs_omitted && c.roofs.status === "compared") lines.push("Roofs not compared (budget)");
    const fields = [
      ...new Set([
        ...parts
          .flatMap(([, part]) => (part.status === "compared" ? (part.not_read ?? []) : []))
          .filter((f) => !ALSO_NOT_READ.includes(f)),
        ...ALSO_NOT_READ,
      ]),
    ];
    if (!same && fields.length > 0) lines.push(`Not read, so an edit of only these has no row: ${fields.join(", ")}`);
  }
  // The sections `impact` words, in its words: the roofs of every storey, the storeys read, the ids.
  for (const head of ["Roofs", "Roof windows", "Storeys compared:", "Automatic ids"])
    pushAll(
      lines,
      sectionOf(r.summary, (l) => l.startsWith(head)),
    );
  return out;
}
