/**
 * The keeps that read the lot (ADR 0037; RM-D5, RM9.9): `keep site setback`, `keep site coverage`
 * and `keep site far`. Each compares a number its author wrote with a fact of the lot and the
 * buildings on it (`src/analyze/site-metrics.ts`), measured once for the plan, after its last
 * storey. As every keep, it is checked and never solved: nothing is moved, and no number is
 * proposed. It reads no jurisdiction, zone or code: a `hard` one reports `W_KEEP_VIOLATED`, the
 * default grade is `advisory`, and no message says a plan meets anything.
 *
 * What is measured:
 *
 * - **the lot**: `site { boundary … }`, its edges by side against `site { street … }` and the
 *   plan's `north` (snapped to a quarter turn, as every facing is);
 * - **the buildings**: on each storey, the joined outline of the standing exterior walls that close
 *   (their outer faces, courts taken out), arcs kept as arcs. A storey with none is left out and
 *   named in `omitted`;
 * - **setback**: per side written, the least distance from any storey's outline to any lot edge on
 *   that side, less the declared distance, put on the 0.001 mm lattice once;
 * - **coverage**: the area the storeys' outlines cover together (a storey that projects past the one
 *   below is counted where it projects) over the lot's area;
 * - **far**: the sum of every storey's area inside its outline over the lot's area.
 *
 * A ratio is put on a lattice of 0.000001 once and compared in whole counts; `residual` is
 * `limit − measured`, so `+` is margin, as it is for `min clear`.
 *
 * **Unknown is said, never guessed.** With no `street`, a lot edge exactly between two sides, no lot
 * edge on a side written, a storey left out, or work past a cap, the keep does not `hold` and lists
 * why in `unknown`. It is reported broken only when what could be measured already breaks it (a
 * storey left out can only add cover and floor, and can only stand nearer). A plan with no
 * `boundary` has no lot to read: `E_KEEP_TARGET`.
 *
 * **Budget (step meter, `MAX_EVAL_STEPS`).** One step per keep at expansion (`expandKeep`). Here,
 * `chargeSteps` before the work: each
 * storey's outline once (the pairs of its exterior segments, refused past
 * {@link MAX_SITE_SHELL_SEGMENTS}), then per keep its own pass: lot edges × outline edges for a
 * setback, the union's two passes for a coverage (refused past {@link MAX_KEEP_SITE_TESTS}).
 */

import { COMPASS_DIRECTIONS, type CompassWord, type NorthDir, type Point } from "./ast.js";
import { northQuarterTurns } from "./algebra/d4.js";
import { buildingOutlines } from "./analyze/exterior-tree.js";
import {
  classifyLot,
  edgeCount,
  edgeToLoops,
  type LotEdge,
  lotArea,
  outlineArea,
  outsideLot,
  unionArea,
} from "./analyze/site-metrics.js";
import type { Diagnostic } from "./diagnostics.js";
import { chargeSteps, standingWalls, stepSite } from "./expr.js";
import { hasClosingSegment } from "./geometry.js";
import type { EdgeLoop } from "./geometry/band.js";
import type { ResolvedPlan } from "./ir.js";
import { isSiteKeep, keepFormWord, keepGradeOf, keepHalfOf, type KeepRecord, type KeepResult } from "./keep.js";
import { fmt3, fmtHalfLattice, makeNumFmt } from "./num-format.js";
import { keepFormText } from "./statement-print.js";

/** Most exterior wall segments one storey may have for a site keep to read its outline. */
export const MAX_SITE_SHELL_SEGMENTS = 500;
/** Most tests one site keep's own pass may cost (lot edges × outline edges, or a union pass). */
export const MAX_KEEP_SITE_TESTS = 400_000;

/** One storey a site keep reads. `level` is absent on a single-storey plan. */
export interface SiteStorey {
  level?: number;
  ir: ResolvedPlan;
}

/** What the plan says of its lot's orientation. */
export interface SiteFrame {
  /** `site { street … }`, absent when the block writes none. */
  street?: CompassWord;
  north: NorthDir;
}

const MESSAGE_TAIL = " A keep moves nothing.";
const fmt6 = makeNumFmt(1e6);
const mmText = (h: number): string => fmtHalfLattice(h);
/** A count of 0.000001 as a percentage, exact. */
const pctText = (q: number): string => `${makeNumFmt(1e4)(q / 1e4)}%`;
const ratioText = (q: number): string => fmt6(q / 1e6);
/** A ratio on the 0.000001 lattice, once. */
const ratioQ = (v: number): number => Math.round(v * 1e6);

/** The page direction the street lies in: compass north sits `turns` quarter turns clockwise of the
 *  page's top (`northQuarterTurns`), and +y is down. */
export function streetDirection(street: CompassWord, north: NorthDir): Point {
  const PAGE: Point[] = [
    { x: 0, y: -1 },
    { x: 1, y: 0 },
    { x: 0, y: 1 },
    { x: -1, y: 0 },
  ];
  // N, E, S, W clockwise.
  const c = [0, 2, 1, 3][COMPASS_DIRECTIONS.indexOf(street)]!;
  return PAGE[(c + northQuarterTurns(north)) % 4]!;
}

const PAGE_WORD = (d: Point): string => (d.y < 0 ? "top" : d.y > 0 ? "bottom" : d.x > 0 ? "right" : "left");

/** One storey's outline, or why it has none. */
type Footprint = { loops: EdgeLoop[]; edges: number } | { reason: string };

/** Why a keep could not be checked, as a clause of its message. */
const UNKNOWN_TEXT: Record<string, string> = {
  "no-street": "the `site` block writes no `street`, so the lot has no front, side or rear",
  "lot-edge-between-sides": "a lot edge faces exactly halfway between the street and a side, so it is on neither",
  "no-lot-edge-on-side": "no lot edge is on a side this keep names",
  "storey-omitted": "a storey's exterior walls do not close into a building, so it was left out",
  "no-building": "no storey has exterior walls that close into a building",
  "too-much-work": "the outlines are past the size this check reads",
};

/**
 * Measure the plan's site keeps (see the module header). `records` may hold other keeps, which are
 * skipped. `storeys` are every storey of the plan, lowest first. Under the caller's step meter.
 */
export function evaluateSiteKeeps(
  records: readonly KeepRecord[],
  storeys: readonly SiteStorey[],
  frame: SiteFrame,
  diag: (d: Diagnostic) => void,
): KeepResult[] {
  const out: KeepResult[] = [];
  const ring = storeys[0]?.ir.siteBoundary;
  const many = storeys.length > 1;
  let footprints: Footprint[] | undefined;
  const footprintsOf = (): Footprint[] =>
    (footprints ??= storeys.map((s): Footprint => {
      const walls = standingWalls(s.ir.walls);
      const shell = walls.filter((w) => w.category === "exterior" && w.thickness > 0);
      const segments = shell.reduce(
        (n, w) => n + (hasClosingSegment(w) ? w.points.length : Math.max(0, w.points.length - 1)),
        0,
      );
      if (segments > MAX_SITE_SHELL_SEGMENTS) return { reason: "too-much-work" };
      // Before the joinery: the pairs of segments it tests for contact, and each segment.
      chargeSteps(1 + segments + (segments * (segments - 1)) / 2);
      const loops = buildingOutlines(walls);
      if (loops === "too-much-work") return { reason: "too-much-work" };
      if (loops.length === 0) return { reason: "no-closed-exterior-ring" };
      const edges = edgeCount(loops);
      // The outline's nesting pass (each loop against the outline's edges), bounded by the
      // segment cap above.
      chargeSteps(loops.length * edges);
      return { loops, edges };
    }));

  for (const rec of records) {
    const node = rec.node;
    if (!isSiteKeep(node)) continue;
    stepSite(node.span);
    chargeSteps(1);
    const text = keepFormText(node);
    if (!ring) {
      diag({
        severity: "error",
        code: "E_KEEP_TARGET",
        message: "This keep reads the lot, and the plan declares no site boundary",
        ...(node.span ? { span: node.span } : {}),
        hints: [`\`keep ${text}\` needs \`site { boundary (x,y) (x,y) (x,y) … }\`, the lot line it measures against`],
      });
      continue;
    }
    const fps = footprintsOf();
    const known = fps.flatMap((f, i) => ("loops" in f ? [{ ...f, level: storeys[i]!.level }] : []));
    const omitted = fps.flatMap((f, i) =>
      "reason" in f
        ? [{ ...(storeys[i]!.level !== undefined ? { level: storeys[i]!.level! } : {}), reason: f.reason }]
        : [],
    );
    const unknown: string[] = [];
    const note = (why: string): void => {
      if (!unknown.includes(why)) unknown.push(why);
    };
    if (known.length === 0)
      note(fps.some((f) => "reason" in f && f.reason === "too-much-work") ? "too-much-work" : "no-building");
    else if (omitted.length > 0)
      note(omitted.some((o) => o.reason === "too-much-work") ? "too-much-work" : "storey-omitted");

    const res: KeepResult = {
      node,
      keep: text,
      form: keepFormWord(node),
      grade: keepGradeOf(node),
      targets: ["site"],
      holds: false,
      h: 0,
    };
    const hints: string[] = [];
    let broken: string | undefined;

    if (node.form === "site-setback") {
      const written = rec.site!.sides!;
      const street = frame.street ? streetDirection(frame.street, frame.north) : undefined;
      let lot: LotEdge[] = [];
      if (!street) note("no-street");
      else {
        chargeSteps(ring.length);
        lot = classifyLot(ring, street);
        if (lot.some((e) => e.side === null)) note("lot-edge-between-sides");
      }
      const edgesAll = known.reduce((n, f) => n + f.edges, 0);
      const tests = lot.length * edgesAll + ring.length * edgesAll;
      const measure = street !== undefined && known.length > 0;
      const fits = tests <= MAX_KEEP_SITE_TESTS;
      if (measure && !fits) note("too-much-work");
      if (measure && fits) chargeSteps(tests);
      const outside = measure && fits && known.some((f) => outsideLot(ring, f.loops));
      res.sides = written.map((w) => {
        const requiredH = keepHalfOf(w.mm);
        const on = lot.filter((e) => e.side === w.side);
        if (!measure || !fits) return { side: w.side, requiredH, edges: on.length };
        if (on.length === 0) {
          note("no-lot-edge-on-side");
          return { side: w.side, requiredH, edges: 0 };
        }
        let d = Infinity;
        for (const e of on) for (const f of known) d = Math.min(d, edgeToLoops(e.a, e.b, f.loops));
        // The difference on the lattice once, as every residual is.
        return { side: w.side, requiredH, measuredH: keepHalfOf(d), h: keepHalfOf(d - w.mm), edges: on.length };
      });
      const measured = res.sides.filter((s) => s.h !== undefined);
      const worst = measured.reduce<(typeof measured)[number] | undefined>(
        (a, s) => (!a || s.h! < a.h! ? s : a),
        undefined,
      );
      if (worst) {
        res.h = worst.h!;
        res.measuredH = worst.measuredH!;
        res.at = { target: worst.side };
      }
      if (outside) broken = "Part of a building stands outside the lot boundary this keep measures setbacks from.";
      else if (worst && worst.h! < 0)
        broken = `This keep holds the buildings at least ${mmText(worst.requiredH)} mm from the lot's ${worst.side} boundary; they stand ${mmText(worst.measuredH!)} mm from it, ${mmText(-worst.h!)} mm short.`;
      if (street) {
        hints.push(
          `\`keep ${text}\`: ${res.sides
            .map((s) =>
              s.measuredH === undefined
                ? `${s.side} not measured`
                : `${s.side} ${mmText(s.measuredH)} mm (residual ${mmText(s.h!)} mm, + is margin)`,
            )
            .join(
              "; ",
            )}. Measured from the outer wall faces${many ? " of every storey" : ""} to the lot edges on each side; the street is to the ${frame.street}, the ${PAGE_WORD(street)} of the page.`,
        );
      }
    } else {
      const coverage = node.form === "site-coverage";
      const lotMm2 = lotArea(ring);
      const limit = ratioQ(rec.site!.max!);
      res.ratio = { limit };
      let area: number | "too-much-work" | undefined;
      if (known.length > 0) {
        if (coverage) {
          // Storeys with one outline are one region: the usual case costs no pass at all.
          const distinct: EdgeLoop[][] = [];
          const seen = new Set<string>();
          for (const f of known) {
            chargeSteps(f.edges);
            const key = JSON.stringify(f.loops);
            if (seen.has(key)) continue;
            seen.add(key);
            distinct.push(f.loops);
          }
          area = unionArea(distinct, chargeSteps, MAX_KEEP_SITE_TESTS);
        } else area = known.reduce((s, f) => s + outlineArea(f.loops), 0);
      }
      if (area === "too-much-work") note("too-much-work");
      else if (area !== undefined) {
        const measured = ratioQ(area / lotMm2);
        res.ratio = { measured, limit, residual: limit - measured };
        res.h = limit - measured;
        if (measured > limit)
          broken = coverage
            ? `This keep holds the buildings to at most ${pctText(limit)} of the lot; they cover ${pctText(measured)}, ${pctText(measured - limit)} of the lot over.`
            : `This keep holds the floor area ratio to at most ${ratioText(limit)}; it is ${ratioText(measured)}, ${ratioText(measured - limit)} over.`;
        hints.push(
          `\`keep ${text}\`: ${coverage ? "ground covered" : "floor area"} ${fmt3(area / 1e6)} m² over a lot of ${fmt3(lotMm2 / 1e6)} m². ${
            coverage
              ? `Covered ground is what the outer wall faces${many ? " of every storey together" : ""} stand over, courts left out.`
              : `Floor area is the area inside the outer wall faces${many ? ", summed over every storey" : ""}, courts left out.`
          }`,
        );
      }
    }

    if (omitted.length > 0) res.omitted = omitted;
    if (unknown.length > 0) res.unknown = unknown;
    res.holds = broken === undefined && unknown.length === 0;
    if (!res.holds) {
      const why = unknown.map((u) => UNKNOWN_TEXT[u]!).join("; ");
      res.message =
        broken !== undefined ? `${broken}${MESSAGE_TAIL}` : `This keep could not be checked: ${why}.${MESSAGE_TAIL}`;
      if (broken !== undefined && unknown.length > 0) hints.push(`Not everything could be measured: ${why}.`);
      if (hints.length === 0) hints.push(`\`keep ${text}\` was not measured.`);
      hints.push("Nothing was moved. The number is the one this plan declares; no code or zone is read.");
      res.hints = hints;
    }
    out.push(res);
  }
  return out;
}
