/**
 * Contradictory exterior heights over one wall ring or one outline, on a single storey.
 *
 * The storey's step meter charges outline and plane preparation, each roof pair, the
 * containment walks and edge crossings for each face pair, and the warnings emitted.
 * If it runs out, keep completed findings and record the unchecked remainder in coverage.
 *
 * One warning per later roof, on the first earlier roof it contradicts, with how many it contradicts in all:
 * a warning per pair grows with the square of the roofs. The count is written only once every earlier roof has
 * been compared, so a warning the meter cut short gives none.
 */
import { followsWalls } from "../../roof-support.js";
import type { Point } from "../../ast.js";
import type { Diagnostic } from "../../diagnostics.js";
import { chargeSteps } from "../../expr.js";
import { lineLineParams, sub2 } from "../../geometry/intersect.js";
import {
  clipHalfPlane,
  effectiveVertices,
  pointInPolygon,
  polygonSignedArea2,
  VERTEX_EPS,
} from "../../geometry/polygon.js";
import { exteriorPieces } from "../../elements/roof-dormer-exterior.js";
import { planeOf, zAt } from "../../geometry/roof-plane.js";
import type { RRoof } from "../../ir.js";
import type { LintContext, LintRule } from "../context.js";
import { meterStorey } from "../storey-steps.js";

interface Cover {
  roof: RRoof;
  outline: Point[];
  /** The outline's box: least x and y, greatest x and y. */
  box: readonly [number, number, number, number];
  faces: Face[];
  lined: boolean;
}
interface Face {
  ring: Point[];
  plane: NonNullable<ReturnType<typeof planeOf>>;
}

/** Do two faces stand at different heights over `p`? */
function differs(f: Face, g: Face, p: Point): boolean {
  const u = zAt(f.plane, p);
  const v = zAt(g.plane, p);
  // At equality the two plane evaluations can round in opposite directions.
  const roundoff = Number.EPSILON * (Math.abs(f.plane.z0) + Math.abs(g.plane.z0) + Math.abs(u) + Math.abs(v));
  return Math.abs(u - v) > VERTEX_EPS + roundoff;
}

/** The first corner of a simple ring occurs just once. Walk both ways from its match. */
function sameOutline(a: Point[], b: Point[]): boolean {
  const n = a.length;
  if (n !== b.length || n < 3) return false;
  chargeSteps(3 * n);
  const same = (p: Point, q: Point) => Math.abs(p.x - q.x) < VERTEX_EPS && Math.abs(p.y - q.y) < VERTEX_EPS;
  const j = b.findIndex((p) => same(a[0]!, p));
  const walk = (d: number) => a.every((p, i) => same(p, b[(j + n + d * i) % n]!));
  return j >= 0 && (walk(1) || walk(-1));
}

/**
 * On each component of the intersection the difference is affine. Its extrema are at
 * vertices inside the other face (including collinear ends) or crossings of two edges.
 * This also covers concave faces bounded by verges, and unequal overhangs on one wall.
 */
function disagree(a: Cover, b: Cover): boolean {
  if (a.roof.dormers || b.roof.dormers) return disagreeInside(a, b);
  for (const f of a.faces) {
    for (const g of b.faces) {
      const x = f.ring;
      const y = g.ring;
      // Two boundary and containment walks in each direction, then every edge pair.
      chargeSteps(5 * x.length * y.length);
      const inside = (r: Point[], s: Point[]) => r.some((p) => differs(f, g, p) && pointInPolygon(p.x, p.y, s, 0));
      if (inside(x, y) || inside(y, x)) return true;
      for (const [i, p] of x.entries()) {
        const d = sub2(x[(i + 1) % x.length]!, p);
        for (const [j, q] of y.entries()) {
          const t = lineLineParams(p, d, q, sub2(y[(j + 1) % y.length]!, q));
          if (
            t &&
            t.s >= 0 &&
            t.s <= 1 &&
            t.u >= 0 &&
            t.u <= 1 &&
            differs(f, g, { x: p.x + t.s * d.x, y: p.y + t.s * d.y })
          )
            return true;
        }
      }
    }
  }
  return false;
}

/**
 * {@link disagree} where a dormer stands: along its sides a roof has two heights, so faces that only touch say
 * nothing. Two faces are compared at the corners of the floor they share. A dormer's roof is a rectangle in
 * {@link exteriorPieces}, and one over the same ring or outline is over a rectangle too, so every face is convex.
 */
function disagreeInside(a: Cover, b: Cover): boolean {
  for (const f of a.faces) {
    const box = boxOf(f.ring);
    for (const g of b.faces) {
      chargeSteps(1 + g.ring.length);
      const other = boxOf(g.ring);
      if (box[2] <= other[0] || other[2] <= box[0] || box[3] <= other[1] || other[3] <= box[1]) continue;
      chargeSteps(g.ring.length * (f.ring.length + g.ring.length));
      const turn = Math.sign(polygonSignedArea2(g.ring));
      let shared: Point[] = f.ring;
      for (const [i, p] of g.ring.entries()) {
        const d = sub2(g.ring[(i + 1) % g.ring.length]!, p);
        shared = clipHalfPlane(shared, (q) => turn * (d.x * (q.y - p.y) - d.y * (q.x - p.x)));
      }
      // Thinner than two corners that are one point: a touch.
      const reach = box[2] - box[0] + box[3] - box[1];
      if (shared.length < 3 || Math.abs(polygonSignedArea2(shared)) <= 2 * VERTEX_EPS * reach) continue;
      if (shared.some((p) => differs(f, g, p))) return true;
    }
  }
  return false;
}

const boxOf = (ring: readonly Point[]): Cover["box"] =>
  ring.reduce<Cover["box"]>(
    ([x0, y0, x1, y1], p) => [Math.min(x0, p.x), Math.min(y0, p.y), Math.max(x1, p.x), Math.max(y1, p.y)],
    [Infinity, Infinity, -Infinity, -Infinity],
  );

/** Whether box `a` reaches as far as box `b` at both ends of axis `k` (0: x, 1: y), to the tolerance two corners are one point by. */
const spans = (a: Cover["box"], b: Cover["box"], k: 0 | 1): boolean =>
  a[k] <= b[k] + VERTEX_EPS && a[k + 2]! >= b[k + 2]! - VERTEX_EPS;

/**
 * Whether two roofs follow one wall ring: one wall, or two drawn on the same centreline whatever their thickness
 * and the roofs' projections. An outline is its ring moved outward, and the larger projection moves both ends of an
 * axis at least as far. A `verge` moves the two gable edges alone, so the larger one on x need not be the larger one
 * on y: over one ring one box spans the other on x and one does on y. Only then are the walls looked up and
 * compared, and charged.
 */
function sameRing(a: Cover, b: Cover, ringOf: (wall: string) => Point[] | undefined): boolean {
  if (!followsWalls(a.roof) || !followsWalls(b.roof)) return false;
  if (a.roof._wallRing || b.roof._wallRing) {
    const centre = (r: RRoof) => {
      if (!r._wallRing) return ringOf(r._follows!);
      chargeSteps(2 * r._wallRing.points.length);
      return effectiveVertices(r._wallRing.points);
    };
    const p = centre(a.roof),
      q = centre(b.roof);
    return !!p && !!q && sameOutline(p, q);
  }
  const [v, w] = [a.roof._follows, b.roof._follows];
  if (v === w) return true;
  if (!([0, 1] as const).every((k) => spans(a.box, b.box, k) || spans(b.box, a.box, k))) return false;
  const [p, q] = [ringOf(v!), ringOf(w!)];
  return p !== undefined && q !== undefined && sameOutline(p, q);
}

function headroom(a: Cover, b: Cover): string {
  if (a.lined && b.lined) return "Clear heights are omitted for rooms where the two ceiling linings overlap.";
  if (!a.lined && !b.lined) return "Neither roof supplies a ceiling lining for clear heights on this storey.";
  return `In rooms on this storey with no other roof above them, clear heights use the lining of ${a.lined ? "the earlier one" : "this one"}.`;
}

/** The same over a roof and the several it contradicts, `lined` of them declaring a lining, itself included. */
function headroomOf(lined: number, own: boolean): string {
  if (lined > 1) return "Clear heights are omitted for rooms where two of their ceiling linings overlap.";
  if (lined === 0) return "None of them supplies a ceiling lining for clear heights on this storey.";
  return `In rooms on this storey with no other roof above them, clear heights use the lining of ${own ? "this one" : "the only one that declares it"}.`;
}

function compare(ctx: LintContext, out: Diagnostic[]): void {
  chargeSteps(ctx.ir.elements.length);
  const previous: Cover[] = [];
  const rings = new Map<string, Point[]>();
  let read = false;
  const ringOf = (id: string): Point[] | undefined => {
    if (!read) {
      // A roof that comes out may follow a wall that does, which only the drawing keeps.
      const walls = ctx.ir.drawn?.walls ?? ctx.ir.walls;
      chargeSteps(walls.length + walls.reduce((n, w) => n + 2 * w.points.length, 0));
      for (const w of walls) rings.set(w.id, effectiveVertices(w.points));
      read = true;
    }
    return rings.get(id);
  };
  for (const el of ctx.ir.elements) {
    if (el.kind !== "roof") continue;
    const roof = el as RRoof;
    if (!roof.surfaces?.length) continue;
    chargeSteps(1 + roof.surfaces.length + 2 * roof.ring.length);
    const b: Cover = { roof, outline: effectiveVertices(roof.ring), box: boxOf(roof.ring), faces: [], lined: false };
    if (roof.dormers) b.lined = roof.dormers.some((d) => d.surfaces.length > 1);
    for (const s of roof.dormers
      ? [...roof.surfaces.filter((s) => s.kind === "ceiling"), ...exteriorPieces(roof)]
      : roof.surfaces) {
      if (s.kind === "ceiling") b.lined = true;
      else {
        chargeSteps(2 * s.ring.length);
        const plane = planeOf(s);
        if (plane) b.faces.push({ ring: s.ring, plane });
      }
    }
    if (!b.faces.length) continue;
    // The earlier roofs this one contradicts, and which of them, with it, declare a lining.
    let count = 0;
    let first: { a: Cover; shared: boolean } | undefined;
    let lined = b.lined ? 1 : 0;
    const report = (a: Cover, shared: boolean, total?: number): Diagnostic => ({
      severity: "warning",
      code: "W_ROOF_CONFLICT",
      ...ctx.at(roof),
      message:
        `This roof and an earlier one give different heights over the same ${shared ? "wall ring" : "outline"}. ` +
        (total === undefined
          ? headroom(a, b)
          : `It contradicts ${total} earlier roofs in all. ${headroomOf(lined, b.lined)}`),
      // A message quotes no id (`docs/agents/iron-laws.md`); the hint is where an agent finds both.
      hints: [
        `${total === undefined ? "The two are" : "The first two are"} \`${a.roof.id}\` and \`${roof.id}\`: keep the one you intend, or mark the old one \`status demolish\` and its replacement \`status new\`.`,
      ],
    });
    for (const a of previous) {
      chargeSteps(1);
      // A roof without a status is an existing one.
      if ((a.roof.status ?? "existing") !== (roof.status ?? "existing")) continue;
      const shared = sameRing(a, b, ringOf);
      if ((!shared && !sameOutline(a.outline, b.outline)) || !disagree(a, b)) continue;
      count++;
      if (a.lined) lined++;
      if (first) continue;
      first = { a, shared };
      // Count output too: a long instance name can appear in many warnings. Both wordings are paid for here.
      chargeSteps(2 * (200 + 2 * (a.roof.id.length + roof.id.length)));
      // Written now, so that it stands if the meter runs out before the count is known.
      out.push(report(a, shared));
    }
    if (first && count > 1) out[out.length - 1] = report(first.a, first.shared, count);
    previous.push(b);
  }
}

export const roofConflict: LintRule = {
  name: "roof-conflict",
  family: "enclosure",
  layer: "validity",
  category: "correctness",
  stage: "walls",
  codes: ["W_ROOF_CONFLICT"],
  check(ctx) {
    // No pair, no geometry work or analysis steps.
    let count = 0;
    for (const e of ctx.ir.elements) {
      if (e.kind === "roof" && (e as RRoof).surfaces) count++;
      if (count === 2) break;
    }
    if (count < 2) return [];
    const out: Diagnostic[] = [];
    const { stop } = meterStorey(ctx.building.planSteps, 0, () => compare(ctx, out));
    if (stop) ctx.skip(stop === "budget" ? "roof-conflict-budget" : stop);
    return out;
  },
};
