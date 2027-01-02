/** Check repair trials through resolve and the drawing estimate before accepting a furniture edit. */
import type { TakeSteps } from "./analyze/column-parts.js";
import { rectOf } from "./analyze/size-rect.js";
import { echoName } from "./element-name.js";
import { collidesInPlan } from "./fixtures-catalog-facts.js";
import { segmentsOfWall } from "./geometry.js";
import { polygonsOverlap, rectRing, VERTEX_EPS } from "./geometry/polygon.js";
import { polygonsOverlapCost } from "./geometry/polygon-extra.js";
import { rectsOverlap } from "./geometry/rect.js";
import { wallIntrusionDepth } from "./geometry/wall-intrusion.js";
import type { ResolvedPlan, RFurniture } from "./ir.js";
import { WALL_COLLISION_SLACK_MM } from "./lint/measure.js";
import { isLoungeSeat, seatFrontWall, wallCutsOf } from "./lint/rules/furniture-relations.js";
import { wallRef } from "./wall-ref.js";
import { resolveAllUnmemoised } from "./resolve-full.js";
import { resolveParsed } from "./resolve-plan.js";
import { capDiagnostics, type Diagnostic } from "./diagnostics.js";
import { drawBudgetDiagnostic } from "./draw-budget.js";
import { parseUnmemoised } from "./parser.js";
import { NULL_WORLD } from "./world.js";
import { BUILTIN_REGISTRY } from "./registry.js";

/** Default compilation up to the drawing boundary. Trials never render or enter the compile result memo.
 * `resolved`: the candidate resolved, so its errors are the drawing estimate's alone. */
export function repairErrors(source: string, world = NULL_WORLD) {
  const parsed = parseUnmemoised(source);
  const resolved = resolveParsed(source, parsed, BUILTIN_REGISTRY, world, resolveAllUnmemoised, parseUnmemoised);
  return { errors: resolvedRepairErrors(source, resolved), plan: parsed.plan, resolved: !!resolved.ir };
}

/** The input to a repair pass has already been resolved. Only the drawing estimate remains. */
export function resolvedRepairErrors(
  source: string,
  { ir, levels, diagnostics, plan }: ReturnType<typeof resolveParsed>,
): Diagnostic[] {
  if (!ir) return diagnostics.filter((d) => d.severity === "error");
  const limit = drawBudgetDiagnostic(levels.length ? levels : [{ ir }], BUILTIN_REGISTRY, plan?.headerSpan);
  return limit ? capDiagnostics([...diagnostics, limit], source.length).filter((d) => d.severity === "error") : [];
}

/**
 * The errors of a trial reprint that the input did not already have (RM9.94). `baseline` is the
 * input's own errors. The input resolved, so they can only be the drawing estimate's
 * (`E_DRAWING_LIMIT`, and the cap's marker beside it), each at most once.
 *
 * - A trial that does not resolve has only new errors: its cap marker may stand for one it dropped.
 * - A trial that resolves has only those two codes too. Each baseline error masks ONE trial error
 *   of its code. Not its span: the reprint moves both (a respaced statement moves the marker), and
 *   the drawing limit names whichever element crosses the budget.
 */
export function newRepairErrors(baseline: readonly Diagnostic[], trial: ReturnType<typeof repairErrors>): Diagnostic[] {
  if (!trial.resolved) return trial.errors;
  const left = baseline.map((d) => d.code);
  return trial.errors.filter((d) => {
    const i = left.indexOf(d.code);
    if (i >= 0) left.splice(i, 1);
    return i < 0;
  });
}

/** A refusal can outlive the arrangement it describes. Read the solids and both sides of a pair
 * on the returned floor, without proposing a push or spending any of the mover's outline allowance. */
export function finalBlockers(ir: ResolvedPlan, pieces: RFurniture[], take: TakeSteps) {
  const short = new Error("final placement");
  const pay = (n: number) => {
    if (!take(n)) throw short;
  };
  const prepare = () => {
    pay(ir.elements.length + ir.walls.length);
    for (const w of ir.walls) pay(w.points.length + w.openings.length);
    const segs = ir.walls.flatMap(segmentsOfWall);
    const openings = ir.walls.flatMap((w) => w.openings);
    const cuts = wallCutsOf(ir.elements);
    let most = 0;
    for (const spans of cuts.values()) most = Math.max(most, spans.length);
    return { segs, openings, cuts, most };
  };
  let floor: ReturnType<typeof prepare> | undefined;
  return (f: RFurniture): string | null => {
    try {
      pay(1);
      floor ??= prepare();
      const { segs, openings, cuts, most } = floor;
      const name = (s: { wallId: string }) => {
        pay(ir.walls.length);
        return echoName(wallRef(ir.walls, s));
      };
      const box = rectOf(f);
      const faults: string[] = [];
      const hit = segs.find((s) => wallIntrusionDepth(box, s, openings, pay) > WALL_COLLISION_SLACK_MM);
      if (hit) faults.push(`penetrates ${name(hit)}`);
      if (isLoungeSeat(f.category)) {
        // Reserve both fronts, including the fragments walked after successive cuts and their sort.
        const fragments = segs.length * (most + 1);
        pay(2 * fragments * (2 + most + Math.ceil(Math.log2(fragments + 1))));
        const front = seatFrontWall(f, segs, cuts);
        if (front) faults.push(`has its front against ${name(front)}`);
      }
      pay(pieces.length);
      for (const other of pieces) {
        if (other === f || !rectsOverlap(box, rectOf(other)) || !collidesInPlan(f.category, other.category)) continue;
        if (other.poly) {
          pay(other.poly.length + 4);
          const ring = rectRing(box);
          pay(polygonsOverlapCost(ring, other.poly, VERTEX_EPS));
          if (!polygonsOverlap(ring, other.poly, VERTEX_EPS)) continue;
        }
        faults.push(`overlaps "${echoName(other.id)}"`);
        break;
      }
      return faults.length ? `at its final position it ${faults.join(" and ")}` : null;
    } catch (e) {
      if (e !== short) throw e;
      return "the final placement check reached its work limit";
    }
  };
}
