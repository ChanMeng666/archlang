/**
 * What the keeps a component's body wrote are measured against (plan-soundness PS4.8): one `place`d
 * instance as its own group resolved it, in its LOCAL frame and names, with what its nested instances
 * drew carried into that frame.
 *
 * Read once the storey has resolved, and only for an instance whose body wrote a keep. Step meter:
 * one step per group looked at and per element of the instance and of each instance nested in it,
 * charged before it is read; the index built from the answer is charged again where it is built
 * (`indexOf`, `src/keep.ts`). A nested instance's element is carried only when a keep names it or it
 * is a room (a message names what stands in one), so no plugin hook runs for the rest.
 */
import { chargeSteps } from "../expr.js";
import type { Frame } from "../frame.js";
import { nsId, type TransformRefusal } from "../frame.js";
import { type KeepRecord, refsOf } from "../keep.js";
import type { Entry } from "./expand.js";
import { type PlacedGroup, relativeFrame, type ResolveGroup } from "./groups.js";
import type { ResolvedElement, RWall } from "./types.js";

/** One instance's plan, as the keeps of its body read it. */
export interface InstanceKeepPlan {
  elements: ResolvedElement[];
  walls: RWall[];
  /** Its `status demolish` walls: drawn, and in no measure. */
  demolished: RWall[];
  /** The ids its author wrote, under their local names. */
  authored: Set<string>;
}

export function instanceKeepPlan(
  grp: ResolveGroup,
  groups: readonly ResolveGroup[],
  placed: ReadonlyMap<ResolveGroup, PlacedGroup>,
  dropped: { has(e: Entry): boolean },
  carry: (f: Frame, el: ResolvedElement, e: Entry) => ResolvedElement | TransformRefusal,
  records: readonly KeepRecord[],
  nests: boolean,
): InstanceKeepPlan {
  const out: InstanceKeepPlan = { elements: [], walls: [], demolished: [], authored: new Set() };
  const named = new Set<string>();
  for (const rec of records)
    for (const r of refsOf(rec.node)) if (r.t !== "axis") named.add(r.t === "room" ? r.room : r.id);
  const add = (el: ResolvedElement): void => {
    if (el.kind !== "wall") out.elements.push(el);
    else (el.status === "demolish" ? out.demolished : out.walls).push(el);
  };
  // Only an instance that places another has the plan's groups gone through for it.
  chargeSteps(nests ? groups.length : 1);
  for (const g of nests ? groups : [grp]) {
    const rel = g === grp || !g.frame ? undefined : relativeFrame(grp.frame!, g.frame);
    if (g !== grp && !rel) continue;
    chargeSteps(g.entries.length);
    const local = placed.get(g)?.local;
    for (const [i, e] of g.entries.entries()) {
      const id = rel ? nsId(rel, e.id) : e.id;
      if (e.idAuthored === true) out.authored.add(id);
      const el = local?.[i];
      if (el === undefined || dropped.has(e)) continue;
      if (!rel) add(el);
      else if (el.kind === "room" || named.has(id)) {
        const t = carry(rel, el, e);
        if (typeof t !== "string") add(t);
      }
    }
  }
  return out;
}
