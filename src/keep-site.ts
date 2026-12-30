/**
 * The keeps that read the lot (ADR 0038; RM-D5, RM9.9): `keep site setback`, `keep site coverage`
 * and `keep site far`. Each compares a number its author wrote with a fact of the lot and the
 * buildings on it (`src/analyze/site-metrics.ts`), measured once for the plan, after its last
 * storey. As every keep, it is checked and never solved: nothing is moved, and no number is
 * proposed. It reads no jurisdiction, zone or code: a `hard` one reports `W_KEEP_VIOLATED`, the
 * default grade is `advisory`, and no message says a plan meets anything.
 *
 * What is measured:
 *
 * - **the lot**: `site { boundary … }`, its edges by side against `site { street … }` and the
 *   plan's `north`, read as written (an exact page axis for a word or whole quarter turns, the
 *   real direction for any other bearing; never snapped);
 * - **the buildings**: on each storey, the joined outline of the standing `exterior` walls that
 *   close (their outer faces), arcs kept as arcs. A ring standing inside a building is the
 *   building's floor when a room under a roof stands in it, a court (taken out, and listed) when
 *   only open-air rooms do, and unknown when none does. A storey with no outline is left out and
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
 * edge on a side written, a storey left out, an exterior wall that ends on no exterior wall (an
 * open shell would add its ground once closed; a garden wall written `exterior` reads the same, and
 * is named in `open`), a ring inside a building with no room in it, or work past a cap, the keep does not `hold` and lists why in `unknown`. It is reported
 * broken only when what could be measured already breaks it. A building partly outside the lot is
 * said (`outsideLot`) and the keep does not hold. A plan with no `boundary` has no lot to read:
 * `E_KEEP_TARGET`; one whose `boundary` was refused has that error and no second one.
 *
 * Only walls are read: eaves, balconies, porches without exterior walls and columns add nothing.
 *
 * **Budget (step meter, `MAX_EVAL_STEPS`).** One step per keep at expansion (`expandKeep`). Here,
 * `chargeSteps` before each pass, with the pass's own count: a storey's walls, its free ends'
 * stations × segments, the pairs of its exterior segments and the joinery's contacts, the
 * outline's nesting tests (`TreeMeter`, `src/analyze/exterior-tree.ts`); then once for the plan
 * the outside-lot pieces, the union's two passes and one step per lot vertex for the first
 * measured ratio, and per setback its lot edges × outline edges. A storey past {@link MAX_SITE_SHELL_SEGMENTS}, or a pass past
 * {@link MAX_KEEP_SITE_TESTS}, is not read (`too-much-work`). The storeys' outlines, the
 * outside-lot reading, lot area and union are made once, however many site keeps the plan writes.
 * The integer comparison adds one step per outline edge for a single footprint or per
 * storey for FAR. Union pieces use their prepaid pass above.
 */

import { checkRoofWindows } from "./analyze/roof-valleys.js";
import { wallSurvey } from "./ir/wall-survey.js";
import { wallRooms } from "./ir/wall-rooms.js";
import { readTerrain, terrainMissesPlan } from "./terrain.js";
import { COMPASS_DIRECTIONS, type CompassWord, type NorthDir, type Point } from "./ast.js";
import { northQuarterTurns } from "./algebra/d4.js";
import { type ExteriorBuilding, exteriorBuildings } from "./analyze/exterior-tree.js";
import { isOpenAir } from "./analyze/room-kinds.js";
import { type DrawnEnds, END_STATIONS, endsOfWall, isFreeWallEnd } from "./analyze/wall-ends.js";
import {
  classifyLot,
  LOT_SIDE_TOLERANCE,
  edgeCount,
  edgeToLoops,
  type LotEdge,
  lotArea,
  SiteArea,
  outlineArea,
  outsideLot,
  unionArea,
} from "./analyze/site-metrics.js";
import { chargeSteps, standingWalls } from "./expr.js";
import { hasClosingSegment, segmentsOfWall } from "./geometry.js";
import { type EdgeLoop, loopArea, loopWinding } from "./geometry/band.js";
import { LABEL_GRID, polygonLabelPoint } from "./geometry/polygon.js";
import { roomRing } from "./geometry/room-ring.js";
import type { RRoom, RWall } from "./ir.js";
import {
  keepFormWord,
  keepGradeOf,
  halfOf as keepHalfOf,
  KEEP_LAYOUT_NOTE,
  type KeepResult,
  type MeasureSiteKeeps,
  type SiteKeepReader,
} from "./keep.js";
import { decimalPair, fmt3, fmt6, fmtHalfLattice as mmText } from "./num-format.js";
import { twiceGridArea } from "./measurement-grid.js";
import { diffH, figures } from "./keep-figures.js";
import { fmtMillionths, fmtMillionthsPercent } from "./num-format-ratio.js";

/** Most exterior wall segments one storey may have for a site keep to read its outline. */
export const MAX_SITE_SHELL_SEGMENTS = 500;
/** Most tests one site keep's own pass may cost (lot edges × outline edges, or a union pass). */
export const MAX_KEEP_SITE_TESTS = 400_000;
/** Most free wall ends a message names. */
const MAX_OPEN_NAMED = 6;
/** No corner table: every end is read as drawn square. */
const NO_DRAWN_ENDS: DrawnEnds = new Map();

/** A count of 0.000001 as a percentage, exact. */
const pctText = (q: bigint): string => `${fmtMillionthsPercent(q)}%`;
const ratioText = (q: bigint): string => fmtMillionths(q);
/** Put both decimal areas (or a limit and its unit) on the same integer
 * scale before dividing. An exact half millionth goes up (ADR 0038). */
function ratioQ([n, d]: [bigint, bigint]): bigint {
  return (2_000_000n * n + d) / (2n * d);
}

/**
 * The page direction the street lies in, a unit vector with +y down. `north` is the page bearing
 * compass north is drawn at, clockwise from the top of the page (the north arrow's own bearing):
 * a word or a whole number of quarter turns gives an exact page axis, any other bearing its real
 * direction. The bearing is not snapped to a quarter here: which lot edge faces the street is a
 * question of the real direction, and at `north 40` the snapped one answers for another edge.
 */
export function streetDirection(street: CompassWord, north: NorthDir): Point {
  const PAGE: Point[] = [
    { x: 0, y: -1 },
    { x: 1, y: 0 },
    { x: 0, y: 1 },
    { x: -1, y: 0 },
  ];
  // N, E, S, W clockwise.
  const c = [0, 2, 1, 3][COMPASS_DIRECTIONS.indexOf(street)]!;
  if (typeof north === "string" || north.deg % 90 === 0) return PAGE[(c + northQuarterTurns(north)) % 4]!;
  const bearing = ((c * 90 + north.deg) * Math.PI) / 180;
  return { x: Math.sin(bearing), y: -Math.cos(bearing) };
}

/** Whether a street direction is one of the four page axes, where the side test is exact. */
const isPageAxis = (d: Point): boolean => Number.isInteger(d.x) && Number.isInteger(d.y);

const PAGE_WORD = (d: Point): string => (d.y < 0 ? "top" : d.y > 0 ? "bottom" : d.x > 0 ? "right" : "left");
/** Where the street lies on the page, as a hint says it. */
const pageText = (d: Point): string =>
  isPageAxis(d)
    ? `the ${PAGE_WORD(d)} of the page`
    : `${fmt3(((((Math.atan2(d.x, -d.y) * 180) / Math.PI) % 360) + 360) % 360)}° clockwise from the top of the page`;

/** What one storey gives every site keep of the plan. */
interface Footprint {
  /** The outlines to measure: outer faces, and the courts taken out. Absent when none was read. */
  loops?: EdgeLoop[];
  edges: number;
  /** Why the storey has no outline (`omitted`). */
  reason?: string;
  open: OpenWall[];
  /** Outermost runs of exterior wall that enclose nothing. */
  hollow: number;
  courts: Court[];
  unread: Unread[];
}

/** An exterior wall with an end that meets no exterior wall. */
type OpenWall = NonNullable<KeepResult["open"]>[number];
/** A court taken out of the buildings: open-air rooms stand in it. */
type Court = NonNullable<KeepResult["courts"]>[number];
/** A ring inside a building with nothing standing in it. */
type Unread = NonNullable<KeepResult["unread"]>[number];

/** Why a keep could not be checked, as a clause of its message. */
const UNKNOWN_TEXT: Record<string, string> = {
  "no-street": "the `site` block writes no `street`, so the lot has no front, side or rear",
  "lot-edge-between-sides": "a lot edge faces exactly halfway between the street and a side, so it is on neither",
  "no-lot-edge-on-side": "no lot edge is on a side this keep names",
  "storey-omitted": "a storey's exterior walls do not close into a building, so it was left out",
  "open-exterior-wall":
    "an exterior wall ends on no exterior wall, so what it would enclose once closed is not read (a wall of another category does not close a building here, and a garden wall written `exterior` reads the same)",
  "exterior-walls-enclose-nothing": "a run of exterior walls encloses nothing, so it is no building that can be read",
  "ring-inside-building-unread":
    "an exterior ring stands inside a building with no room in it, so whether it is a court or floor is not known",
  "zero-lot-area": "the lot has no area at the precision of this check",
  "no-building": "no storey has exterior walls that close into a building",
  "too-much-work": "the outlines are past the size this check reads",
};

/**
 * The reader of a plan's site keeps (see the module header), handed to `evaluateSiteKeeps`
 * (`src/keep.ts`), which owns the loop, each keep's first step and the refusal for a plan with no
 * lot. `storeys` are every storey of the plan, lowest first; `ring` is the lot. What it returns
 * measures one keep. Under the caller's step meter.
 */
const measureSiteKeeps: MeasureSiteKeeps = (storeys, frame, ring) => {
  const many = storeys.length > 1;
  const meter = { charge: chargeSteps, cap: MAX_KEEP_SITE_TESTS };

  let footprints: Footprint[] | undefined;
  const footprintsOf = (): Footprint[] =>
    (footprints ??= storeys.map((s): Footprint => {
      const walls = standingWalls(s.ir.walls);
      const level = s.level !== undefined ? { level: s.level } : {};
      const none: Footprint = { edges: 0, open: [], hollow: 0, courts: [], unread: [] };
      chargeSteps(1 + walls.length);
      const shell = walls.filter((w) => w.category === "exterior" && w.thickness > 0);
      const segments = shell.reduce(
        (n, w) => n + (hasClosingSegment(w) ? w.points.length : Math.max(0, w.points.length - 1)),
        0,
      );
      if (segments > MAX_SITE_SHELL_SEGMENTS) return { ...none, reason: "too-much-work" };
      // The exterior walls' free ends: each end's stations against every exterior segment.
      const ends = shell.flatMap((w) => endsOfWall(w).map((end) => ({ w, end })));
      const open: OpenWall[] = [];
      if (ends.length > 0) {
        if (ends.length * END_STATIONS * segments > MAX_KEEP_SITE_TESTS) return { ...none, reason: "too-much-work" };
        chargeSteps(segments + ends.length * END_STATIONS * segments);
        // Copies on points of their own carry no corner table (it is kept by the points array):
        // an end is read as drawn square, against the exterior walls alone. A wall of another
        // category that happens to stand at the end closes no building here.
        const bare = new Map(shell.map((w) => [w, { ...w, points: [...w.points], openings: [] } as RWall]));
        const segs = [...bare.values()].flatMap((w) => segmentsOfWall(w));
        for (const { w: drawn, end } of ends) {
          const w = bare.get(drawn)!;
          if (isFreeWallEnd(segs, w, end, NO_DRAWN_ENDS)) open.push({ ...level, wall: w.id, at: [end.e.x, end.e.y] });
        }
      }
      // The joinery and the nesting pass charge their own counts before each runs (`TreeMeter`).
      const tree = exteriorBuildings(shell, meter);
      if (tree === "too-much-work") return { ...none, open, reason: "too-much-work" };
      const fp: Footprint = { ...none, open, hollow: tree.hollow };
      const loops: EdgeLoop[] = [];
      // The rooms of the storey, each by a point of its own floor: read only when a ring stands
      // inside a building, to say what that ring is.
      let points: { id: string; openAir: boolean; p: Point }[] | "too-much-work" | undefined;
      const pointsOf = (): typeof points => {
        if (points !== undefined) return points;
        const rooms = s.ir.elements.filter((e): e is RRoom => e.kind === "room");
        const rings = rooms.map((r) => roomRing(r));
        // The label point tests a fixed grid of candidates against the ring, twice each at most.
        const cost = rings.reduce((n, r) => n + 2 * (LABEL_GRID + 1) * (LABEL_GRID + 1) * r.length, rooms.length);
        if (cost > MAX_KEEP_SITE_TESTS) {
          points = "too-much-work";
          return points;
        }
        chargeSteps(cost);
        points = rooms.map((r, i) => ({ id: r.id, openAir: isOpenAir(r), p: polygonLabelPoint(rings[i]!) }));
        return points;
      };
      let refused = false;
      const read = (b: ExteriorBuilding): void => {
        loops.push(b.outer);
        for (const inner of b.enclosed) {
          const pts = pointsOf();
          if (pts === "too-much-work" || pts === undefined) {
            refused = true;
            return;
          }
          const nested = inner.buildings.map((x) => x.outer);
          chargeSteps(1 + pts.length * (inner.loop.length + nested.reduce((n, l) => n + l.length, 0)));
          // The rooms standing in the ring itself, not in a building that stands inside it.
          const inside = pts.filter(
            (r) => loopWinding(inner.loop, r.p) !== 0 && !nested.some((l) => loopWinding(l, r.p) !== 0),
          );
          // A room under a roof stands in it: the ring is an inner leaf or a shaft, and its floor
          // is the building's. What stands inside that is under the same roof.
          if (inside.some((r) => !r.openAir)) continue;
          const area = fmt6(Math.abs(loopArea(inner.loop)) / 1e6);
          if (inside.length > 0) fp.courts.push({ ...level, rooms: inside.map((r) => r.id), area_m2: Number(area) });
          else fp.unread.push({ ...level, area_m2: Number(area) });
          // Taken out: a court is open ground, and an unread ring is left out so that what is
          // measured stays the least the buildings can be.
          loops.push(inner.loop);
          fp.hollow += inner.hollow;
          for (const x of inner.buildings) read(x);
        }
      };
      for (const b of tree.buildings) read(b);
      if (refused) return { ...none, open, reason: "too-much-work" };
      if (loops.length === 0) return { ...fp, reason: "no-closed-exterior-ring" };
      return { ...fp, loops, edges: edgeCount(loops) };
    }));

  /** The three lists every site keep of the plan shares, made once. */
  let shared:
    | {
        known: { loops: EdgeLoop[]; edges: number }[];
        omitted: NonNullable<KeepResult["omitted"]>;
        open: OpenWall[];
        courts: Court[];
        unread: Unread[];
        unknown: string[];
        cost: number;
      }
    | undefined;
  const sharedOf = (): NonNullable<typeof shared> => {
    if (shared) return shared;
    const fps = footprintsOf();
    chargeSteps(fps.length);
    const known = fps.flatMap((f) => (f.loops ? [{ loops: f.loops, edges: f.edges }] : []));
    const omitted = fps.flatMap((f, i) =>
      f.reason !== undefined
        ? [{ ...(storeys[i]!.level !== undefined ? { level: storeys[i]!.level! } : {}), reason: f.reason }]
        : [],
    );
    const open = fps.flatMap((f) => f.open);
    const courts = fps.flatMap((f) => f.courts);
    const unread = fps.flatMap((f) => f.unread);
    const unknown: string[] = [];
    if (known.length === 0)
      unknown.push(fps.some((f) => f.reason === "too-much-work") ? "too-much-work" : "no-building");
    else if (omitted.length > 0)
      unknown.push(omitted.some((o) => o.reason === "too-much-work") ? "too-much-work" : "storey-omitted");
    if (open.length > 0) unknown.push("open-exterior-wall");
    if (fps.some((f) => f.hollow > 0)) unknown.push("exterior-walls-enclose-nothing");
    if (unread.length > 0) unknown.push("ring-inside-building-unread");
    // What every keep of the plan pays again: its own row reads these lists.
    const cost = 1 + fps.length + omitted.length + open.length + courts.length + unread.length;
    shared = { known, omitted, open, courts, unread, unknown, cost };
    return shared;
  };

  /** Coverage and FAR share one denominator. Setbacks and unknown ratios need none. */
  let lotReading: { mm2: number; twice: bigint } | undefined;

  /** Whether any building stands partly outside the lot: one reading for every keep. */
  let outside: boolean | "too-much-work" | undefined;
  const outsideOf = (known: readonly { loops: EdgeLoop[] }[]): boolean | "too-much-work" => {
    if (outside !== undefined) return outside;
    outside = false;
    for (const f of known) {
      const o = outsideLot(ring!, f.loops, chargeSteps, MAX_KEEP_SITE_TESTS);
      if (o === "too-much-work") outside = o;
      else if (o) {
        outside = true;
        break;
      }
    }
    return outside;
  };

  const coverageGrid = new SiteArea();

  /** The ground the storeys cover together: one union for every `site coverage` of the plan. */
  let covered: number | "too-much-work" | undefined;
  const coveredOf = (known: readonly { loops: EdgeLoop[]; edges: number }[]): number | "too-much-work" => {
    if (covered !== undefined) return covered;
    // Storeys with the same outline need just one reading.
    const distinct: EdgeLoop[][] = [];
    const seen = new Set<string>();
    for (const f of known) {
      chargeSteps(f.edges);
      const key = JSON.stringify(f.loops);
      if (seen.has(key)) continue;
      seen.add(key);
      distinct.push(f.loops);
    }
    covered = unionArea(distinct, chargeSteps, MAX_KEEP_SITE_TESTS, coverageGrid);
    return covered;
  };

  return (rec, seq, text) => {
    const node = rec.node;
    // Charged before the row is made: the storeys it reads and every entry of the lists it carries.
    const { known, omitted, open, courts, unread, cost } = sharedOf();
    chargeSteps(cost);
    const unknown = [...sharedOf().unknown];
    const note = (why: string): void => {
      if (!unknown.includes(why)) unknown.push(why);
    };

    const res: KeepResult = {
      node,
      keep: text,
      form: keepFormWord(node),
      grade: keepGradeOf(node),
      targets: ["site"],
      holds: false,
      h: 0,
      seq,
    };
    const hints: string[] = [];
    let broken: string | undefined;
    const off = known.length > 0 ? outsideOf(known) : false;
    if (off === "too-much-work") note("too-much-work");
    else if (off) res.outsideLot = true;

    if (node.form === "site-setback") {
      const written = rec.site!.sides!;
      const street = frame.street ? streetDirection(frame.street, frame.north) : undefined;
      let lot: LotEdge[] = [];
      if (!street) note("no-street");
      else {
        chargeSteps(ring.length);
        // An exact page axis is decided exactly; a real bearing leaves an edge within the tolerance
        // of 45° on no side.
        lot = classifyLot(ring, street, isPageAxis(street) ? 0 : LOT_SIDE_TOLERANCE);
        if (lot.some((e) => e.side === null)) note("lot-edge-between-sides");
      }
      const edgesAll = known.reduce((n, f) => n + f.edges, 0);
      const tests = lot.length * edgesAll;
      const measure = street !== undefined && known.length > 0;
      const fits = tests <= MAX_KEEP_SITE_TESTS;
      if (measure && !fits) note("too-much-work");
      if (measure && fits) chargeSteps(tests);
      // The printed statement rounds a literal to three places too. In that
      // case name the form and quote the evaluated request beside each side.
      const displays = new Map<string, ReturnType<typeof figures>>();
      res.sides = written.map((w) => {
        const requiredH = keepHalfOf(w.mm);
        const on = lot.filter((e) => e.side === w.side);
        if (!measure || !fits) return { side: w.side, requiredH, edges: on.length };
        if (on.length === 0) {
          note("no-lot-edge-on-side");
          return { side: w.side, requiredH, edges: 0 };
        }
        const decision = { mm: Infinity };
        let d = Infinity;
        for (const e of on) for (const f of known) d = Math.min(d, edgeToLoops(e.a, e.b, f.loops, decision));
        // The difference on the lattice once, as every residual is.
        const measuredH = keepHalfOf(d);
        const h = diffH({ raw: decision.mm, centre: false }, { raw: w.mm, centre: false });
        if (measuredH - requiredH !== h) {
          chargeSteps(1);
          // Keep the original face unless its printed distance contradicts the rounded margin.
          const raw = diffH({ raw: d, centre: false }, { raw: w.mm, centre: false }) === h ? d : decision.mm;
          displays.set(w.side, figures({ raw, h: measuredH }, { raw: w.mm, h: requiredH }, h));
        }
        return { side: w.side, requiredH, measuredH, h, edges: on.length };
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
      } else res.unmeasured = true;
      if (worst && worst.h! < 0) {
        const shown = displays.get(worst.side);
        const actual = shown?.actual ?? mmText(worst.measuredH!);
        const reference = shown?.reference ?? mmText(worst.requiredH);
        broken = `This keep holds the buildings at least ${reference} mm from the lot's ${worst.side} boundary; they stand ${actual} mm from it, ${mmText(-worst.h!)} mm short${shown?.rounded ?? ""}.`;
      }
      if (street) {
        hints.push(
          `\`keep ${displays.size ? "site setback" : text}\`: ${res.sides
            .map((s) => {
              if (s.measuredH === undefined) return `${s.side} not measured`;
              const shown = displays.get(s.side);
              const against = displays.size ? ` against ${shown?.reference ?? mmText(s.requiredH)} mm` : "";
              return `${s.side} ${shown?.actual ?? mmText(s.measuredH)} mm${against} (${shown?.residual ?? "residual"} ${mmText(s.h!)} mm, + is margin)`;
            })
            .join(
              "; ",
            )}. Measured from the outer wall faces${many ? " of every storey" : ""} to the lot edges on each side; the street is to the ${frame.street}, ${pageText(street)}.`,
        );
      }
    } else {
      const coverage = node.form === "site-coverage";
      const limit = ratioQ(decimalPair(rec.site!.max!, coverage ? 100 : 1));
      res.ratio = { limit: Number(limit) };
      const grid = coverage ? coverageGrid : new SiteArea();
      let area: number | "too-much-work" | undefined;
      if (known.length > 0) {
        if (coverage) area = coveredOf(known);
        else {
          // One pass for the displayed area and one for the integer comparison.
          chargeSteps(2 * known.reduce((n, f) => n + f.edges, 0));
          area = known.reduce((s, f) => s + outlineArea(f.loops, grid), 0);
        }
      }
      if (area === "too-much-work") note("too-much-work");
      if (typeof area === "number" && !lotReading) {
        chargeSteps(ring.length);
        // Keep the lot area for the hint and the integer denominator for both decisions.
        lotReading = { mm2: lotArea(ring), twice: twiceGridArea(ring) };
      }
      if (typeof area !== "number" || !lotReading?.twice) {
        if (typeof area === "number") note("zero-lot-area");
        res.unmeasured = true;
      } else {
        const { mm2: lotMm2, twice } = lotReading;
        const measured = ratioQ(grid.curved ? decimalPair(area, Number(twice) / 2e12) : [grid.twice, twice]);
        res.h = Number(limit - measured);
        res.ratio = { measured: Number(measured), limit: Number(limit), residual: res.h };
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
    if (open.length > 0) res.open = open;
    if (courts.length > 0) res.courts = courts;
    if (unread.length > 0) res.unread = unread;
    if (unknown.length > 0) res.unknown = unknown;
    res.holds = broken === undefined && unknown.length === 0 && !res.outsideLot;
    if (!res.holds) {
      const why = unknown.map((u) => UNKNOWN_TEXT[u]!).join("; ");
      const outsideText =
        "Part of a building stands outside the lot boundary, so the figures of this keep are not those of a building on its lot.";
      res.message = `${
        broken !== undefined
          ? `${broken}${res.outsideLot ? ` ${outsideText}` : ""}`
          : res.outsideLot
            ? outsideText
            : `This keep could not be checked: ${why}.`
      }${KEEP_LAYOUT_NOTE}`;
      if ((broken !== undefined || res.outsideLot) && unknown.length > 0)
        hints.push(`Not everything could be measured: ${why}.`);
      if (open.length > 0)
        hints.push(
          `Exterior walls ending free: ${open
            .slice(0, MAX_OPEN_NAMED)
            .map(
              (o) =>
                `\`${o.wall}\`${o.level !== undefined ? ` on level ${o.level}` : ""} at (${fmt3(o.at[0])}, ${fmt3(o.at[1])})`,
            )
            .join(", ")}${open.length > MAX_OPEN_NAMED ? `, and ${open.length - MAX_OPEN_NAMED} more` : ""}.`,
        );
      if (unread.length > 0)
        hints.push(
          `Rings inside a building with no room in them (left out of the figure): ${unread
            .slice(0, MAX_OPEN_NAMED)
            .map((u) => `${fmt6(u.area_m2)} m²${u.level !== undefined ? ` on level ${u.level}` : ""}`)
            .join(
              ", ",
            )}${unread.length > MAX_OPEN_NAMED ? `, and ${unread.length - MAX_OPEN_NAMED} more` : ""}. A room in one says what it is: an open-air one a court, any other floor.`,
        );
      if (courts.length > 0)
        hints.push(
          `Courts taken out: ${courts
            .slice(0, MAX_OPEN_NAMED)
            .map((c) => `${fmt6(c.area_m2)} m² (${c.rooms.slice(0, 3).join(", ")}${c.rooms.length > 3 ? ", …" : ""})`)
            .join(", ")}${courts.length > MAX_OPEN_NAMED ? `, and ${courts.length - MAX_OPEN_NAMED} more` : ""}.`,
        );
      if (hints.length === 0) hints.push(`\`keep ${text}\` was not measured.`);
      hints.push("Nothing was moved. The number is the one this plan declares; no code or zone is read.");
      res.hints = hints;
    }
    return res;
  };
};

/** One site reader for the package and the playground's on-demand site chunk. */
export const siteKeepReader: SiteKeepReader = Object.assign(measureSiteKeeps, {
  readTerrain,
  terrainMissesPlan,
  checkRoofWindows,
  wallSurvey,
  wallRooms,
});
