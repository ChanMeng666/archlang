/**
 * The metrics strip's numbers (card G4), read from the core's public `describe()` and `lint()` for
 * the same source the replay was built from: nothing is measured here and nothing is guessed. The
 * strip itself (`strip.ts`) is browser-safe and core-free; this module is the one that asks the core.
 */
import { describe, lint, type World } from "@chanmeng666/archlang";
import { OTHER_SPACE_KINDS, type OtherSpaceKind, type OtherSpaces, type ReplayFacts } from "./strip.js";
import type { ReplayView } from "./timeline.js";

export interface FactsOptions {
  world?: World;
  /**
   * The level numbers the replay shows, lowest first: `storeysOf(mesh)` of the mesh before `viewMesh`.
   * A level with nothing to raise (a `dim` only) is not among them, so a view's index is NOT an index
   * into the core's levels; the numbers are what both are matched on.
   */
  storeys: readonly number[];
  /** The replay's view: the storeys combined (default), or storey `n` (1-based, of `storeys`). */
  view?: ReplayView;
}

/** The other-space kind of one of the core's uses, or `undefined` for a use that makes a room. */
const kindOf = (use: string): OtherSpaceKind | undefined =>
  use === "circulation" ? "hall" : OTHER_SPACE_KINDS.find((k) => k === use);

/**
 * The spaces among `rooms` a reader does not call rooms: every use of theirs is such a kind (a
 * `kitchen storage` is a room, and so is one with no use). `undefined` when there are none.
 */
function otherSpacesOf(rooms: readonly { uses: readonly string[] }[]): OtherSpaces | undefined {
  const out: OtherSpaces = { count: 0, kinds: {} };
  for (const { uses } of rooms) {
    const kinds = uses.map(kindOf);
    if (kinds.length === 0 || kinds.includes(undefined)) continue;
    out.count++;
    for (const k of new Set(kinds as OtherSpaceKind[])) out.kinds[k] = (out.kinds[k] ?? 0) + 1;
  }
  return out.count > 0 ? out : undefined;
}

const round2 = (x: number): number => Math.round(x * 100) / 100;

/**
 * The facts for the replay of `source`, or `undefined` when the core gives none (the plan does not
 * resolve, or a shown level has no summary). The combined view sums the shown storeys (the core's
 * top-level totals are the lowest storey's alone); a storey view reads that level's own totals.
 * Warnings are `lint()`'s, restricted to the shown levels.
 */
export function replayFacts(source: string, opts: FactsOptions): ReplayFacts | undefined {
  const view = opts.view ?? "all";
  const shown = view === "all" ? [...opts.storeys] : opts.storeys.slice(view - 1, view);
  if (shown.length === 0) return undefined;
  const d = describe(source, opts.world ? { world: opts.world } : {});
  if (!d.ok) return undefined;
  // A plan without `level` blocks has one storey, numbered by the mesh; its totals are the top level's.
  const byLevel = d.levels ? d.levels.map((l) => [l.level, l] as const) : shown.map((n) => [n, d] as const);
  const pick = shown.map((n) => byLevel.find(([l]) => l === n)?.[1]);
  if (pick.some((s) => s === undefined)) return undefined;
  const storeys = pick as NonNullable<(typeof pick)[number]>[];
  const totals = storeys.map((s) => s.totals);
  const otherSpaces = otherSpacesOf(storeys.flatMap((s) => s.rooms));
  const sum = (f: (t: (typeof totals)[number]) => number): number => totals.reduce((a, t) => a + f(t), 0);
  const nets = totals.map((t) => t.net_floor_area_m2);
  const warnings = lint(source, opts.world ? { world: opts.world } : {}).filter(
    (x) => x.severity === "warning" && (x.level === undefined || shown.includes(x.level)),
  ).length;
  return {
    ...(view === "all" && shown.length > 1 ? { storeys: shown.length } : {}),
    rooms: sum((t) => t.rooms),
    ...(otherSpaces ? { otherSpaces } : {}),
    doors: sum((t) => t.doors),
    windows: sum((t) => t.windows),
    areaCentre: round2(sum((t) => t.floor_area_m2)),
    ...(nets.every((n) => n !== undefined) ? { areaNet: round2(nets.reduce((a, n) => a + (n as number), 0)) } : {}),
    warnings,
  };
}
