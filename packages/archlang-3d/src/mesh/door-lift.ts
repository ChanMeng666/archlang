/**
 * The panel of a `garage` door that writes `lift` (card RM9.340, design `sectional-door-lift.md`): the sections it
 * is built in, and where each stands as it opens. The figures are the core's (`Opening.lift`); nothing here works
 * out how far a panel rises or reaches. A door without the clause has no sections.
 *
 * The path is followed by the panel's street face: from the reveal in to the wall's inner face, up the wall to the
 * turn, `rises` over the head, then level into the room. So an open panel begins on the wall's inner face and is
 * never higher than the turn: one that rises 0 stays under the head's height. One joint is at `rises` over the
 * panel's foot, which stops at the turn, so no section of an open panel is tilted.
 *
 * Every joint keeps its distance along the path, so the panel moves evenly and stays in one piece. On the way one
 * section can lie across the turn, its foot on the wall and its top on the level: it takes the straight line between
 * the two, drawn that much shorter (`share`), where a rigid one would push the sections past it ahead in jerks.
 *
 * A leaf with no three.js, no core and no mesh builder behind it: the preview in a page reads it. Lengths are µm.
 */
import type { Opening, Pt } from "../scene3d/types.js";
import { LEAF_MM } from "./door-leaf.js";

const MM = 1000;

/** About how high a section is: a drafting default, ledgered `door-lift-sections`. */
export const LIFT_SECTION_MM = 500;
/**
 * The most sections either side of the turn, so a door has at most twice as many whatever its `head`. A run of more
 * than 12 m has higher ones instead. A count.
 */
export const MAX_LIFT_SECTIONS = 24;

/** One section, closed: its foot and top over the panel's foot. */
export type LiftSection = readonly [foot: number, top: number];

/** The sections of `o`'s panel from the foot up; `null` where the door writes no `lift`. */
export function liftSections(o: Pick<Opening, "lift" | "sill" | "head">): LiftSection[] | null {
  if (!o.lift) return null;
  const { rises } = o.lift;
  const run = (from: number, to: number): LiftSection[] => {
    if (!(to > from)) return [];
    const n = Math.min(MAX_LIFT_SECTIONS, Math.max(1, Math.round((to - from) / (LIFT_SECTION_MM * MM))));
    const at = (i: number): number => Math.round(from + ((to - from) * i) / n);
    return Array.from({ length: n }, (_, i): LiftSection => [at(i), at(i + 1)]);
  };
  return [...run(0, rises), ...run(rises, o.head - o.sill)];
}

/** Where a section stands: the foot of its street face, and how far it has turned level. */
export interface LiftPose {
  /** Into the room, off the wall's centreline. */
  into: number;
  /** Over the panel's closed foot. */
  up: number;
  /** 0 upright, a quarter turn (π/2) level, its top the end further into the room. */
  tilt: number;
  /** How much of its height is drawn: 1, and down to √½ for the section across the turn. */
  share: number;
}

/**
 * Where every section of `sections` stands with the door open by `t` (0 closed, 1 open), in their order.
 * `thickness` is the host wall's, `leaf` the panel's own.
 */
export function liftPoses(
  o: Pick<Opening, "lift" | "sill" | "head">,
  sections: readonly LiftSection[],
  thickness: number,
  t: number,
  leaf: number = LEAF_MM * MM,
): LiftPose[] {
  const height = o.head - o.sill;
  const turn = height + (o.lift?.rises ?? 0);
  const closed = -leaf / 2;
  const face = thickness / 2;
  // Clear of the wall over the opening first, then along it.
  const gone = Math.min(1, Math.max(0, t)) * (face - closed + height);
  const into = Math.min(face, closed + gone);
  const travel = Math.max(0, gone - (face - closed));
  return sections.map(([foot, top]) => {
    const low = foot + travel;
    const high = top + travel;
    if (high <= turn) return { into, up: low, tilt: 0, share: 1 };
    if (low >= turn) return { into: into + low - turn, up: turn, tilt: Math.PI / 2, share: 1 };
    const under = turn - low;
    const past = high - turn;
    return { into, up: low, tilt: Math.atan2(past, under), share: Math.sqrt(past ** 2 + under ** 2) / (top - foot) };
  });
}

/** The way into the room, a unit vector in the plan: the face the core puts the open panel on (`swing`). */
export function intoRoom(o: Pick<Opening, "jambs" | "swing">): Pt {
  const [[ax, ay], [bx, by]] = o.jambs;
  const w = Math.hypot(bx - ax, by - ay) || 1;
  const way = o.swing === "out" ? -1 : 1;
  return [(way * -(by - ay)) / w, (way * (bx - ax)) / w];
}
