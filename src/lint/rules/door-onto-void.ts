/**
 * `W_DOOR_ONTO_VOID` (product roadmap RM9.534): a door or a cased opening with a hole in the floor right in front of it.
 *
 * **What is read.** On each side of the wall, the strip as wide as the opening and {@link STEP_MM} deep from the wall's
 * face, square to the wall where the opening stands (the tangent on a curved one). Some of it on a `void` of the same
 * storey, by {@link LEAST_MM} or more along the wall and off it, is the finding: one per opening, for the side with more
 * of it.
 * A hole that begins farther out is not read: there is floor to step onto, and a railing's place is the void's to draw.
 *
 * **The stairwell.** A `void` a stair, lift or escalator of this storey stands in is its own opening. There the strip is
 * read only past {@link STEP_MM} from that run (each flight and landing of a turning one): a door beside a flight is `W_STAIR_SIDE_ENTRY`'s and
 * `W_STAIR_NO_LANDING`'s to judge, and the gap beside a flight is no place to step into. A void much larger than the
 * stair in it is still a hole elsewhere.
 *
 * The strip is read as drawn: whether a wall stands in it is not asked. 300 mm is this programme's figure, about one
 * tread: less floor than a person can stand on before the drop.
 */

import type { Diagnostic } from "../../diagnostics.js";
import { wallFaceProbes } from "../../geometry.js";
import { clipHalfPlane } from "../../geometry/polygon.js";
import type { BBox } from "../../geometry/rect.js";
import { clipToBox } from "../../geometry/slab-area.js";
import type { Point } from "../../ast.js";
import type { RDoor, ROpening, RVoid } from "../../ir.js";
import { voidPieces } from "../../elements/void.js";
import { maxOf, minOf } from "../../many.js";
import { capFirst } from "../../naming.js";
import { piecesOf } from "../../vertical.js";
import type { LintContext, LintRule } from "../context.js";
import { openingName, withStorey } from "../element-phrases.js";
import { mm } from "../measure.js";
import { connectorRef } from "./stairs.js";

/** How far out from the wall's face the floor is read, mm. */
export const STEP_MM = 300;

/** The least of a void in the strip that counts, along the wall and off it, mm: less is a drawing's rounding. */
export const LEAST_MM = 50;

/** The most work done on a storey: each rectangle of a void tried on a strip or a run, each piece cut round a run. */
export const MAX_DOOR_VOID_STEPS = 4_000_000;

/** A hole of the storey: its rectangles, and the pieces of the runs that stand in it, each {@link STEP_MM} wider. */
interface Hole {
  v: RVoid;
  pieces: BBox[];
  runs: BBox[];
}

/** Slack at {@link LEAST_MM}, mm. */
const TIE_MM = 1e-6;

const meets = (a: BBox, b: BBox): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

const boxOf = (ring: readonly Point[]): BBox => {
  const [xs, ys] = [ring.map((p) => p.x), ring.map((p) => p.y)];
  const [x, y] = [minOf(xs), minOf(ys)];
  return { x, y, w: maxOf(xs) - x, h: maxOf(ys) - y };
};

/** `ring` without what `b` covers of it: convex pieces. */
function less(ring: Point[], b: BBox): Point[][] {
  if (!meets(boxOf(ring), b)) return [ring];
  const out: Point[][] = [];
  let left = ring;
  for (const past of [
    (p: Point) => b.x - p.x,
    (p: Point) => p.x - b.x - b.w,
    (p: Point) => b.y - p.y,
    (p: Point) => p.y - b.y - b.h,
  ]) {
    out.push(clipHalfPlane(left, past));
    left = clipHalfPlane(left, (p) => -past(p));
  }
  return out.filter((r) => r.length > 2);
}

/** The length the intervals `spans` cover together. */
function covered(spans: [number, number][]): number {
  let [total, end] = [0, Number.NEGATIVE_INFINITY];
  for (const [a, b] of spans.sort((p, q) => p[0] - q[0])) {
    total += Math.max(0, b - Math.max(a, end));
    end = Math.max(end, b);
  }
  return total;
}

export const doorOntoVoid: LintRule = {
  name: "door-onto-void",
  family: "doors",
  layer: "validity",
  category: "suspicious",
  stage: "openings",
  codes: ["W_DOOR_ONTO_VOID"],
  check(ctx: LintContext): Diagnostic[] {
    if (ctx.voids.length === 0 || ctx.connectors.length === 0) return [];
    const out = findings(ctx);
    if (out === null) ctx.skip("door-void-budget");
    return out ?? [];
  },
};

/** The storey's findings; null past {@link MAX_DOOR_VOID_STEPS}, with none given. */
function findings(ctx: LintContext): Diagnostic[] | null {
  let steps = 0;
  const spend = (n: number): boolean => {
    steps += n;
    return steps <= MAX_DOOR_VOID_STEPS;
  };
  const stairs = ctx.verticals.map(piecesOf);
  const stairPieces = stairs.reduce((n, q) => n + q.length, 0);
  const holes: Hole[] = [];
  for (const v of ctx.ir.elements) {
    if (v.kind !== "void") continue;
    const pieces = voidPieces(v).map((p): BBox => ({ x: p.at.x, y: p.at.y, w: p.size.w, h: p.size.h }));
    if (!spend(pieces.length * (1 + stairPieces))) return null;
    const runs = stairs
      .filter((run) => run.some((q) => pieces.some((p) => meets(p, q))))
      .flat()
      .map((r): BBox => ({ x: r.x - STEP_MM, y: r.y - STEP_MM, w: r.w + 2 * STEP_MM, h: r.h + 2 * STEP_MM }));
    holes.push({ v, pieces, runs });
  }
  const hits: { c: RDoor | ROpening; wide: number; v: RVoid }[] = [];
  for (const c of ctx.connectors) {
    if (!c.host) continue;
    const { n } = wallFaceProbes(c.host, c.at, 1);
    const t = { x: -n.y, y: n.x };
    const [near, far, half] = [c.host.thickness / 2, c.host.thickness / 2 + STEP_MM, c.width / 2];
    let worst: { wide: number; v: RVoid } | undefined;
    for (const side of [1, -1] as const) {
      const at = (u: number, d: number): Point => ({
        x: c.at.x + t.x * u + n.x * d * side,
        y: c.at.y + t.y * u + n.y * d * side,
      });
      const strip = [at(-half, near), at(half, near), at(half, far), at(-half, far)];
      const box = boxOf(strip);
      const spans: [number, number][] = [];
      let most: { wide: number; v: RVoid } | undefined;
      for (const { v, pieces, runs } of holes) {
        if (!spend(pieces.length)) return null;
        const over: Point[][] = [];
        for (const p of pieces) {
          if (!meets(box, p)) continue;
          let left = [clipToBox(strip, p.x, p.y, p.x + p.w, p.y + p.h)].filter((r) => r.length > 2);
          for (const r of runs) {
            // Each cut can leave more pieces for the next.
            if (!spend(1 + left.length)) return null;
            left = left.flatMap((ring) => less(ring, r));
          }
          for (const ring of left) over.push(ring);
        }
        if (over.length === 0) continue;
        // Off the wall the void is read whole: a slanted one comes in strips thinner than the least that counts.
        const off = over.flatMap((ring) => ring.map((q) => (q.x - c.at.x) * n.x + (q.y - c.at.y) * n.y));
        if (maxOf(off) - minOf(off) < LEAST_MM - TIE_MM) continue;
        const along = over.map((ring): [number, number] => {
          const u = ring.map((q) => (q.x - c.at.x) * t.x + (q.y - c.at.y) * t.y);
          return [minOf(u), maxOf(u)];
        });
        for (const span of along) spans.push(span);
        const wide = covered(along);
        if (wide > (most?.wide ?? 0)) most = { wide, v };
      }
      const wide = covered(spans);
      if (most && wide >= LEAST_MM - TIE_MM && wide > (worst?.wide ?? 0)) worst = { wide, v: most.v };
    }
    if (worst) hits.push({ c, ...worst });
  }
  return hits.map(({ c, wide, v }): Diagnostic => {
    const all = c.width - wide <= 1;
    return {
      severity: "warning",
      code: "W_DOOR_ONTO_VOID",
      ...ctx.at(c),
      message: `${capFirst(withStorey(openingName(ctx, c), ctx))} opens onto a void: ${all ? "across its whole width" : `across ${mm(wide)} mm of its ${mm(c.width)} mm width`} the floor ends within ${STEP_MM} mm of the wall, so there is no floor to stand on there.`,
      hints: [
        `Move ${connectorRef(ctx, c)} to where there is floor on both sides, or draw \`${v.id}\` so that it leaves a landing in front of it; to look into the space below without walking there, draw a window.`,
      ],
    };
  });
}
