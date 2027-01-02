/**
 * What the keeps a component's body wrote are measured against (plan-soundness PS4.8): one `place`d
 * instance as its own group resolved it, in its LOCAL frame and names, with what its nested instances
 * drew carried into that frame.
 *
 * Read once the storey has resolved, and only for an instance whose body wrote a keep. Step meter:
 * one step per group looked at and per element of the instance and of each instance nested in it,
 * charged before it is read; the index built from the answer is charged again where it is built
 * (`indexOf`, `src/keep-measure.ts`). A nested instance's element is carried only when a keep names it or it
 * is a room (a message names what stands in one), so no plugin hook runs for the rest.
 *
 * An opening a keep names is read where it STANDS: the plan puts it on its host's line, or on the wall
 * that takes it from a demolished one, once every instance is carried, so its place is read back from
 * the plan's own element and never settled a second time here.
 */
import { chargeSteps } from "../expr.js";
import type { Frame } from "../frame.js";
import { nsId, tp, transformSegment, type TransformRefusal } from "../frame.js";
import { type KeepRecord, refsOf } from "../keep.js";
import type { Entry } from "./expand.js";
import { type PlacedGroup, relativeFrame, type ResolveGroup } from "./groups.js";
import type { ResolvedElement, RWall } from "./types.js";

/** `f` the other way: plan coordinates into the instance's own. */
function inverseOf(f: Frame): Frame {
  const { a, b, c, d, tx, ty } = f;
  // The linear part is a signed permutation, so its inverse is its transpose.
  return { ...f, a, b: c, c: b, d, tx: -(a * tx + c * ty), ty: -(b * tx + d * ty) };
}

/** `el`, an opening in the instance's frame, where `stands` (the plan's own) is; `el` itself when the
 *  plan left it at its written point. */
function standing(el: ResolvedElement, stands: ResolvedElement | undefined, back: Frame): ResolvedElement {
  if (el.kind !== "door" && el.kind !== "window" && el.kind !== "opening") return el;
  if (stands?.kind !== el.kind || !stands.host) return el;
  // A new host has its own direction; the first one's is the local one. It is new where the first was demolished,
  // and where the component had none and the plan's wall took the opening after placement (RM9.1058).
  const moved = !el.host || stands.host.wallId !== `${back.prefix}.${el.host.wallId}`;
  if (stands._written === undefined && !moved) return el;
  const host = moved ? transformSegment({ ...back, prefix: "" }, stands.host) : el.host;
  return { ...el, at: tp(back, stands.at), host } as ResolvedElement;
}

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
  inPlan: (id: string) => ResolvedElement | undefined,
): InstanceKeepPlan {
  const out: InstanceKeepPlan = { elements: [], walls: [], demolished: [], authored: new Set() };
  const named = new Set<string>();
  for (const rec of records)
    for (const r of refsOf(rec.node)) if (r.t !== "axis") named.add(r.t === "room" ? r.room : r.id);
  const back = inverseOf(grp.frame!);
  const add = (el: ResolvedElement): void => {
    if (el.kind !== "wall")
      out.elements.push(named.has(el.id) ? standing(el, inPlan(`${back.prefix}.${el.id}`), back) : el);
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
