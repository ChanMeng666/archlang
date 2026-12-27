/**
 * What `diffPlans` reads beside a summary, from the same resolve: which room ids were assigned, and the
 * fabric it compares. No `describe()` reports either, so neither stands on the playground's describe path
 * (`test/compile-path-off.test.ts`). The room index charges one step per entry under an active meter.
 */
import { resolvePlan } from "../resolve-full.js";
import { chargeSteps } from "../expr.js";
import type { RRoom } from "../ir.js";
import type { SceneSummary } from "./types.js";
import { type DiffFabric, diffFabricOf } from "./fabric.js";
import { type DescribeOptions, type OptInFacts, summarizeResolved } from "../describe.js";

/** @internal One index for authored ids and the original shapes used in area phrases. */
export function diffRoomsOf(ir: ReturnType<typeof resolvePlan>["ir"]): ReadonlyMap<string, RRoom> {
  const rooms = new Map<string, RRoom>();
  for (const e of ir?.elements ?? []) {
    if (e.kind !== "room") continue;
    chargeSteps(1);
    rooms.set(e.id, e as RRoom);
  }
  return rooms;
}

/**
 * @internal `describe()`, plus the ids of the summary's top-level `rooms[]` whose id was
 * an assigned positional auto-id (`room_<n>`) rather than author-declared — read from the
 * SAME resolve, so `diffPlans` needs no second resolve and no guess from the id's spelling.
 * Not public API: `describe()`'s own output is exactly what it was (the flag never reaches
 * a `RoomSummary`), and the index is a side channel for the diff alone.
 *
 * Without `optInFacts` the summary has none of the {@link HANDED_IN_FACTS}, asked for or not:
 * `diffPlans` reads none of them.
 */
export function describeWithAutoIds(
  source: string,
  opts: DescribeOptions = {},
  optInFacts?: OptInFacts,
): {
  summary: SceneSummary;
  rooms: ReadonlyMap<string, RRoom>;
  fabric: DiffFabric;
  /** The resolve itself, for the roofs `diffPlans` compares on every storey (`src/diff-roofs.ts`). */
  resolved: ReturnType<typeof resolvePlan>;
} {
  const resolved = resolvePlan(source, opts);
  const { ir, diagnostics, levels, plan } = resolved;
  return {
    // Each storey summarised under its own net-area total (U.22, `summarize`).
    summary: summarizeResolved(ir, diagnostics, levels, opts, plan, optInFacts, source),
    rooms: diffRoomsOf(ir),
    fabric: diffFabricOf(ir),
    resolved,
  };
}
