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
 * On the way one section can lie across the turn, its foot on the wall and its top on the level. The sections past
 * it begin at its top, so the panel stays in one piece.
 *
 * A leaf with no three.js and no core import. Lengths are µm.
 */
import type { Opening, Pt } from "../scene3d/types.js";
import { OPENING_DETAIL } from "./openings.js";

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
  leaf: number = OPENING_DETAIL.slot * MM,
): LiftPose[] {
  const height = o.head - o.sill;
  const turn = height + (o.lift?.rises ?? 0);
  const closed = -leaf / 2;
  const face = thickness / 2;
  // Clear of the wall over the opening first, then along it.
  const gone = Math.min(1, Math.max(0, t)) * (face - closed + height);
  const into = Math.min(face, closed + gone);
  const travel = Math.max(0, gone - (face - closed));
  /** How much further in the sections past the turn are than the length along the path. */
  let ahead = 0;
  return sections.map(([foot, top]) => {
    const low = foot + travel;
    const high = top + travel;
    if (high <= turn) return { into, up: low, tilt: 0 };
    if (low >= turn) return { into: into + low - turn + ahead, up: turn, tilt: Math.PI / 2 };
    const under = turn - low;
    const reach = Math.sqrt((top - foot) ** 2 - under ** 2);
    ahead = reach - (high - turn);
    return { into, up: low, tilt: Math.atan2(reach, under) };
  });
}

/** The way into the room, a unit vector in the plan: the face the core puts the open panel on (`swing`). */
export function intoRoom(o: Pick<Opening, "jambs" | "swing">): Pt {
  const [[ax, ay], [bx, by]] = o.jambs;
  const w = Math.hypot(bx - ax, by - ay) || 1;
  const way = o.swing === "out" ? -1 : 1;
  return [(way * -(by - ay)) / w, (way * (bx - ax)) / w];
}
