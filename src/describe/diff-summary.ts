/**
 * What `diffPlans` reads beside a summary, from the same resolve: which room ids were assigned, and the
 * fabric it compares. No `describe()` reports either, so neither stands on the playground's describe path
 * (`test/compile-path-off.test.ts`). Pure; charges nothing of its own.
 */
import { resolvePlan } from "../resolve-full.js";
import type { RRoom } from "../ir.js";
import type { SceneSummary } from "./types.js";
import { type DiffFabric, diffFabricOf } from "./fabric.js";
import { type DescribeOptions, type OptInFacts, summarizeResolved } from "../describe.js";

/** @internal The rooms of one storey whose id was assigned, not written. */
export function autoRoomIdsOf(ir: ReturnType<typeof resolvePlan>["ir"]): Set<string> {
  const ids = new Set<string>();
  for (const e of ir?.elements ?? []) if (e.kind === "room" && (e as RRoom)._idAuthored !== true) ids.add(e.id);
  return ids;
}

/**
 * @internal `describe()`, plus the ids of the summary's top-level `rooms[]` whose id was
 * an assigned positional auto-id (`room_<n>`) rather than author-declared — read from the
 * SAME resolve, so `diffPlans` needs no second resolve and no guess from the id's spelling.
 * Not public API: `describe()`'s own output is exactly what it was (the flag never reaches
 * a `RoomSummary`), and the set is a side channel for the diff alone.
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
  autoRoomIds: ReadonlySet<string>;
  fabric: DiffFabric;
  /** The resolve itself, for the roofs `diffPlans` compares on every storey (`src/diff-roofs.ts`). */
  resolved: ReturnType<typeof resolvePlan>;
} {
  const resolved = resolvePlan(source, opts);
  const { ir, diagnostics, levels, plan } = resolved;
  const autoRoomIds = autoRoomIdsOf(ir);
  return {
    // Each storey summarised under its own net-area total (U.22, `summarize`).
    summary: summarizeResolved(ir, diagnostics, levels, opts, plan, optInFacts, source),
    autoRoomIds,
    fabric: diffFabricOf(ir),
    resolved,
  };
}
