/**
 * Contradictory exterior heights over one wall ring or one outline, on a single storey.
 *
 * The storey's step meter charges outline and plane preparation, each roof pair, the
 * containment walks and edge crossings for each face pair, and the warnings emitted.
 * If it runs out, keep completed findings and record the unchecked remainder in coverage.
 */
import { noteAnalysisSteps } from "../../analysis-steps.js";
import type { Point } from "../../ast.js";
import type { Diagnostic } from "../../diagnostics.js";
import { chargeSteps, MAX_EVAL_STEPS, withStepMeter } from "../../expr.js";
import { lineLineParams, sub2 } from "../../geometry/intersect.js";
import { effectiveVertices, pointInPolygon, VERTEX_EPS } from "../../geometry/polygon.js";
import { planeOf, zAt } from "../../geometry/roof-plane.js";
import type { RRoof } from "../../ir.js";
import type { LintContext, LintRule } from "../context.js";

interface Cover {
  roof: RRoof;
  outline: Point[];
  faces: { ring: Point[]; plane: NonNullable<ReturnType<typeof planeOf>> }[];
  lined: boolean;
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
  for (const f of a.faces) {
    for (const g of b.faces) {
      const x = f.ring;
      const y = g.ring;
      // Two boundary and containment walks in each direction, then every edge pair.
      chargeSteps(5 * x.length * y.length);
      const differs = (p: Point) => {
        const u = zAt(f.plane, p);
        const v = zAt(g.plane, p);
        // At equality the two plane evaluations can round in opposite directions.
        const roundoff = Number.EPSILON * (Math.abs(f.plane.z0) + Math.abs(g.plane.z0) + Math.abs(u) + Math.abs(v));
        return Math.abs(u - v) > VERTEX_EPS + roundoff;
      };
      const inside = (r: Point[], s: Point[]) => r.some((p) => differs(p) && pointInPolygon(p.x, p.y, s, 0));
      if (inside(x, y) || inside(y, x)) return true;
      for (const [i, p] of x.entries()) {
        const d = sub2(x[(i + 1) % x.length]!, p);
        for (const [j, q] of y.entries()) {
          const t = lineLineParams(p, d, q, sub2(y[(j + 1) % y.length]!, q));
          if (t && t.s >= 0 && t.s <= 1 && t.u >= 0 && t.u <= 1 && differs({ x: p.x + t.s * d.x, y: p.y + t.s * d.y }))
            return true;
        }
      }
    }
  }
  return false;
}

function headroom(a: Cover, b: Cover): string {
  if (a.lined && b.lined) return "Clear heights are omitted for rooms where the two ceiling linings overlap.";
  if (!a.lined && !b.lined) return "Neither roof supplies a ceiling lining for clear heights on this storey.";
  return `In rooms on this storey with no other roof above them, clear heights use the lining of ${a.lined ? "the earlier one" : "this one"}.`;
}

function compare(ctx: LintContext, out: Diagnostic[]): void {
  chargeSteps(ctx.ir.elements.length);
  const previous: Cover[] = [];
  for (const el of ctx.ir.elements) {
    if (el.kind !== "roof") continue;
    const roof = el as RRoof;
    if (!roof.surfaces?.length) continue;
    chargeSteps(1 + roof.surfaces.length + 2 * roof.ring.length);
    const b: Cover = { roof, outline: effectiveVertices(roof.ring), faces: [], lined: false };
    for (const s of roof.surfaces) {
      if (s.kind === "ceiling") b.lined = true;
      else {
        chargeSteps(2 * s.ring.length);
        const plane = planeOf(s);
        if (plane) b.faces.push({ ring: s.ring, plane });
      }
    }
    if (!b.faces.length) continue;
    for (const a of previous) {
      chargeSteps(1);
      // A roof without a status is an existing one.
      if ((a.roof.status ?? "existing") !== (roof.status ?? "existing")) continue;
      const shared = roof._follows !== undefined && roof._follows === a.roof._follows;
      if ((!shared && !sameOutline(a.outline, b.outline)) || !disagree(a, b)) continue;
      // Count output too: a long instance name can appear in many pairs.
      chargeSteps(200 + 2 * (a.roof.id.length + roof.id.length));
      out.push({
        severity: "warning",
        code: "W_ROOF_CONFLICT",
        ...ctx.at(roof),
        message: `This roof and an earlier one give different heights over the same ${shared ? "wall ring" : "outline"}. ${headroom(a, b)}`,
        // A message quotes no id (`docs/agents/iron-laws.md`); the hint is where an agent finds both.
        hints: [
          `The two are \`${a.roof.id}\` and \`${roof.id}\`: keep the one you intend, or mark the old one \`status demolish\` and its replacement \`status new\`.`,
        ],
      });
    }
    previous.push(b);
  }
}

export const roofConflict: LintRule = {
  name: "roof-conflict",
  family: "enclosure",
  layer: "validity",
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
    const run = withStepMeter(0, () => compare(ctx, out));
    noteAnalysisSteps(Math.min(run.used, MAX_EVAL_STEPS));
    if ("signal" in run) ctx.skip("roof-conflict-budget");
    return out;
  },
};
