/**
 * What a placed piece's surroundings look like measured from its own component's origin, for `repair()`.
 *
 * A coordinate of a `place`d component is the number its statement writes plus the instance's origin,
 * and that sum is rounded to a double: 254 + 76.2 is 330.2, and 330.2 + 508 - 76.2 is not 762. The
 * error depends on where the instance stands, so a test for equality, a tie or a grid line read off the
 * plan can answer one way at one place and another way at the next. Every such test about a placed
 * piece is therefore made on coordinates measured from the origin of the instance that draws it, along
 * the plan's own axes, with the error taken off. They are the same doubles wherever the instance
 * stands, so the answer is too. (The walk measures itself from the plan's own corner in the same way,
 * `toExtentFrame` in `analyze/nav-grid.ts`.)
 *
 * A piece written straight into the plan is read as it always was: its view hands back what it is given.
 */

import type { RDoor, ResolvedPlan, ROpening, RRoom, RWall, RWindow } from "./ir.js";
import type { Point } from "./ast.js";
import type { DoorSwing } from "./geometry.js";
import type { Arc } from "./geometry/arc.js";
import type { BBox } from "./geometry/rect.js";

/**
 * How far (mm) one coordinate may stand from another and still be the same: a millionth. A double under
 * 2^25 mm (`MODEL_RANGE_MM`) is good to 7.5e-9, so the error of the few sums a placed coordinate takes
 * is far inside it, and the three decimals the formatter writes are a thousand times coarser.
 */
export const SAME_MM = 1e-6;

/** `v` (mm) without the error of the sums that made it: the double nearest its millionth. */
export const tidy = (v: number): number => Math.round(v * 1e6) / 1e6;

/** One origin's reading of the plan. `rect` and the others hand back a moved copy, or, on the plan
 *  itself, the very object given. */
export interface OriginView {
  point(p: Point): Point;
  rect(b: BBox): BBox;
  walls(ws: RWall[]): RWall[];
  room(r: RRoom): RRoom;
  hosted<T extends RDoor | ROpening | RWindow>(o: T): T;
  swing(s: DoorSwing): DoorSwing;
  /** The plan point where a corner that stood at `from` stands once moved by (`dx`, `dy`): `was` itself
   *  on an axis that brings it back there. */
  moved(from: Point, dx: number, dy: number, was: Point): Point;
}

const PLAN_VIEW: OriginView = {
  point: (p) => p,
  rect: (b) => b,
  walls: (ws) => ws,
  room: (r) => r,
  hosted: (o) => o,
  swing: (s) => s,
  moved: (from, dx, dy) => ({ x: from.x + dx, y: from.y + dy }),
};

/** The view from `origin`, or the plan's own when there is none. */
export function viewFrom(origin: Point | undefined): OriginView {
  if (!origin) return PLAN_VIEW;
  const { x: ox, y: oy } = origin;
  const pt = (p: Point): Point => ({ x: tidy(p.x - ox), y: tidy(p.y - oy) });
  const rect = (b: BBox): BBox => ({ x: tidy(b.x - ox), y: tidy(b.y - oy), w: tidy(b.w), h: tidy(b.h) });
  const arc = (a: Arc): Arc => ({ ...a, center: pt(a.center), a: pt(a.a), b: pt(a.b) });
  const wall = (w: RWall): RWall => ({
    ...w,
    points: w.points.map(pt),
    openings: w.openings.map((o) => ({ ...o, at: pt(o.at) })),
    ...(w.arcs ? { arcs: w.arcs.map((a) => (a ? arc(a) : undefined)) } : {}),
  });
  // The storey's walls are asked for once per piece and pass: the last list is kept.
  let last: { from: RWall[]; to: RWall[] } | undefined;
  return {
    point: pt,
    rect,
    walls(ws) {
      if (last?.from !== ws) last = { from: ws, to: ws.map(wall) };
      return last.to;
    },
    room: (r) => ({
      ...r,
      at: pt(r.at),
      ...(r.poly ? { poly: r.poly.map(pt) } : {}),
      ...(r.circle ? { circle: { ...r.circle, c: pt(r.circle.c) } } : {}),
    }),
    hosted: (o) => ({
      ...o,
      at: pt(o.at),
      host: o.host && {
        ...o.host,
        a: pt(o.host.a),
        b: pt(o.host.b),
        ...(o.host.arc ? { arc: arc(o.host.arc) } : {}),
      },
    }),
    swing: (s) => ({ ...s, hinge: pt(s.hinge), farJamb: pt(s.farJamb), leafEnd: pt(s.leafEnd) }),
    moved(from, dx, dy, was) {
      const axis = (v: number, d: number, o: number, w: number): number => {
        const to = tidy(tidy(v - o) + d) + o;
        return Math.abs(to - w) <= SAME_MM ? w : to;
      };
      return { x: axis(from.x, dx, ox, was.x), y: axis(from.y, dy, oy, was.y) };
    },
  };
}

/** The view each element of a storey is read from: that of the instance that draws it. The last
 *  instance's is kept, as a storey lists an instance's elements together: one view holds a copy of
 *  the storey's walls, so all of them at once would grow with the square of the instances. */
export function viewsOf(ir: Pick<ResolvedPlan, "instances">): (el: { _instance?: string }) => OriginView {
  const origins = new Map((ir.instances ?? []).map((i) => [i.name, i.at]));
  let last: { path: string; view: OriginView } | undefined;
  return ({ _instance: path }) => {
    const origin = path === undefined ? undefined : origins.get(path);
    if (path === undefined || !origin) return PLAN_VIEW;
    if (last?.path !== path) last = { path, view: viewFrom(origin) };
    return last.view;
  };
}
