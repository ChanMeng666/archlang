/** A physical cut in the live declaration index, shared by placement and editor probes.
 * The caller charges the step meter for each lookup. */
import { tryChargeAdvice } from "./expr.js";
import type { Entry } from "./ir/expand.js";
import type { ResolveGroup } from "./ir/groups.js";
import type { WallSegment } from "./geometry.js";
import type { Run } from "./opening-relation.js";
import { JUNCTION_EPS } from "./opening-junctions.js";

export function placedCut(entry: Entry | null | undefined) {
  const cut = entry?.resolved;
  if (
    !cut ||
    !entry?.idAuthored ||
    entry.poisoned ||
    (cut.kind !== "door" && cut.kind !== "window" && cut.kind !== "opening") ||
    !cut.host ||
    cut.width <= 0 ||
    cut.host.arc ||
    (cut.kind === "window" && (cut._corner || cut._cornerRefused)) ||
    (cut.kind === "opening" && cut._derived)
  )
    return;
  return cut;
}

export function onRun(cut: NonNullable<ReturnType<typeof placedCut>>, run: Run) {
  const c = run.vertical ? cut.at.y : cut.at.x;
  const half = cut.width / 2;
  return c - half >= run.r0 - JUNCTION_EPS && c + half <= run.r1 + JUNCTION_EPS;
}

/** Intersect legal anchors across copies, at the exact pass and
 * statement being completed. Only the editor registers a probe. */
export function collectJambNames(
  probe: { choices?: Set<string> },
  entries: NonNullable<ResolveGroup["jambs"]>,
  run: Run,
  bodies: readonly WallSegment[],
) {
  if (probe.choices?.size === 0) return;
  const previous = probe.choices;
  const choices = new Set<string>();
  probe.choices = choices;
  if (!tryChargeAdvice(bodies.length + entries.size)) return;
  const hosts = new Set<string>();
  for (const body of bodies) {
    if (!tryChargeAdvice(body.wallId.length + 1)) return;
    hosts.add(body.wallId + ":" + body.index);
  }
  for (const [id, entry] of entries) {
    if (id.length > 80 || (previous && !previous.has(id))) continue;
    const cut = placedCut(entry);
    if (!cut?.host || !onRun(cut, run)) continue;
    if (!tryChargeAdvice(cut.host.wallId.length + 2 * (id.length + 16))) return;
    if (hosts.has(cut.host.wallId + ":" + cut.host.index)) choices.add(id);
  }
}
