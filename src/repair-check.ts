/** Check repair trials through resolve and the drawing estimate before accepting a furniture edit. */
import type { TakeSteps } from "./analyze/column-parts.js";
import { rectOf } from "./analyze/size-rect.js";
import { drawnRuns, footprintOutline } from "./drawn-runs.js";
import { echoName } from "./element-name.js";
import { collidesInPlan } from "./fixtures-catalog-facts.js";
import { setTogether } from "./piece-faces.js";
import { sameIsland, stoolsOf } from "./seating-stools.js";
import { segmentsOfWall } from "./geometry.js";
import { polygonsOverlap, rectRing, VERTEX_EPS } from "./geometry/polygon.js";
import { polygonsOverlapCost } from "./geometry/polygon-extra.js";
import { type BBox, rectsOverlap } from "./geometry/rect.js";
import { runsWallIntrusionDepth, wallIntrusionDepth } from "./geometry/wall-intrusion.js";
import type { ResolvedPlan, RFurniture, RWall } from "./ir.js";
import { WALL_COLLISION_SLACK_MM } from "./lint/measure.js";
import { isLoungeSeat, seatFrontWall, wallCutsOf } from "./lint/rules/furniture-relations.js";
import { wallPhraseOf } from "./wall-ref.js";
import { canonicalFixture } from "./elements/fixture-families.js";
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

/** Quote bounded names without cutting the punctuation or the relation of a derived wall. */
export function repairWall(w: Pick<RWall, "id" | "_derived">): string {
  const d = w._derived;
  if (!d?.between) return wallPhraseOf({ id: echoName(w.id), _derived: d });
  const [a, b] = d.between;
  return wallPhraseOf({ id: w.id, _derived: { ...d, between: [echoName(a), echoName(b)] } });
}

/** What a piece that is no outline covers: its box, or the two runs of a drawn L. */
const bodies = (f: RFurniture): readonly BBox[] => drawnRuns(f) ?? [rectOf(f)];

/** The same resolved pair question for a proposed arrangement and the returned one.
 * A trial measures rectangles in the instance frame and can reuse a fixed pair of outlines. A drawn L
 * is its two runs: a piece in its open corner overlaps neither. */
export function repairOverlap(
  a: RFurniture,
  b: RFurniture,
  pay: (steps: number) => void,
  trial?: {
    name: (f: RFurniture) => string;
    overlapSeen: (f: RFurniture, box: BBox) => boolean;
    once: (key: string, ask: () => boolean) => boolean;
  },
): boolean {
  const inView = trial && !a.poly && !b.poly;
  const br = rectOf(b);
  if (!inView && !rectsOverlap(rectOf(a), br)) return false;
  if (!collidesInPlan(a.category, b.category) || sameIsland(a, b) || setTogether(a, b)) return false;
  if (inView) return trial.overlapSeen(a, br) && bodies(b).some((r) => trial.overlapSeen(a, r));
  if (!a.poly && !b.poly) return bodies(a).some((p) => bodies(b).some((q) => rectsOverlap(p, q)));
  const meet = () => {
    const p = footprintOutline(a) ?? rectRing(rectOf(a));
    const q = footprintOutline(b) ?? rectRing(br);
    pay(p.length + q.length);
    pay(polygonsOverlapCost(p, q, VERTEX_EPS));
    return polygonsOverlap(p, q, VERTEX_EPS);
  };
  return trial && a.poly && b.poly ? trial.once(`overlap|${trial.name(a)}|${trial.name(b)}`, meet) : meet();
}

/** Reserve the worktop outline and stool footprints before expanding a seated piece. */
export const stoolCost = (f: RFurniture): number => (f.poly?.length ?? 4) + (f._seating?.stools ?? 0);

export const FINAL_CHECK_LIMIT = "the final placement check reached its work limit";

/** A refusal can outlive the arrangement it describes. Read the solids and both sides of a pair
 * on the returned floor, without proposing a push or spending any of the mover's outline allowance. */
export function finalBlockers(ir: ResolvedPlan, pieces: RFurniture[], take: TakeSteps) {
  const short = new Error("final placement");
  const pay = (n: number) => {
    if (!take(n)) throw short;
  };
  // seatFrontWall asks for cuts only where a solid reaches a drawn front. Pay for
  // splitting that run before returning its cuts, and for sorting the coverage so far.
  class FrontCuts extends Map<string, readonly (readonly [number, number])[]> {
    fragments = 0;
    override get(key: string) {
      const spans = super.get(key);
      const n = spans?.length ?? 0;
      this.fragments += n + 1;
      pay((n + 1) * (n + 2 + 2 * Math.ceil(Math.log2(this.fragments + 1))));
      return spans;
    }
  }
  const prepare = () => {
    pay(ir.walls.length);
    const walls = new Map<string, RWall>();
    for (const w of ir.walls) {
      pay(w.points.length + w.openings.length);
      walls.set(w.id, w);
    }
    const segs = ir.walls.flatMap(segmentsOfWall);
    const openings = ir.walls.flatMap((w) => w.openings);
    const name = (s: { wallId: string }) => repairWall(walls.get(s.wallId) ?? { id: s.wallId });
    return { segs, openings, name };
  };
  let floor: ReturnType<typeof prepare> | undefined;
  let cuts: FrontCuts | undefined;
  const stools = new Map<RFurniture, RFurniture[]>();
  return (f: RFurniture): string | null => {
    const faults: string[] = [];
    let overlaps = 0;
    const measured = (partial = false) => {
      const more = overlaps > 1 ? ` and ${partial ? "at least " : ""}${overlaps - 1} more` : "";
      return faults.length ? `at its final position it ${faults.join(" and ")}${more}` : null;
    };
    try {
      pay(1);
      floor ??= prepare();
      const { segs, openings, name } = floor;
      const box = rectOf(f);
      const runs = drawnRuns(f);
      const depth = (s: (typeof segs)[number]): number =>
        runs ? runsWallIntrusionDepth(runs, s, openings, pay) : wallIntrusionDepth(box, s, openings, pay);
      const hit = segs.find((s) => depth(s) > WALL_COLLISION_SLACK_MM);
      if (hit) faults.push(`penetrates ${name(hit)}`);
      if (isLoungeSeat(f.category) && segs.length) {
        if (!cuts) {
          pay(ir.elements.length);
          const byLine = wallCutsOf(ir.elements);
          pay(byLine.size);
          cuts = new FrontCuts(byLine);
        }
        pay(segs.length * (canonicalFixture(f.category) === "sofa_l" ? 2 : 1));
        cuts.fragments = 0;
        const front = seatFrontWall(f, segs, cuts);
        if (front) faults.push(`has its front against ${name(front)}`);
      }
      for (const other of pieces) {
        pay(1);
        if (other === f) continue;
        if (repairOverlap(f, other, pay)) {
          overlaps++;
          if (overlaps === 1) faults.push(`overlaps "${echoName(other.id)}"`);
          continue;
        }
        if (!other._seating) continue;
        let seats = stools.get(other);
        if (!seats) {
          pay(stoolCost(other));
          seats = stoolsOf(other);
          stools.set(other, seats);
        }
        pay(seats.length);
        if (seats.some((seat) => repairOverlap(f, seat, pay))) {
          overlaps++;
          if (overlaps === 1) faults.push(`overlaps a stool of "${echoName(other.id)}"`);
        }
      }
      return measured();
    } catch (e) {
      if (e !== short) throw e;
      const known = measured(true);
      return `${known ? `${known} — ` : ""}${FINAL_CHECK_LIMIT}`;
    }
  };
}
