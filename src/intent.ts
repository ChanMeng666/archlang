/**
 * The intent channel — author-time checking of a brief's INTENT against a plan.
 *
 * This lifts the eval's judge-v2 scoring core into the core package so the same
 * intent contract a brief is measured against is checkable while authoring. A brief's
 * {@link Intent} (what the source text asked for, as data) compiles to a flat list of
 * {@link Predicate}s, each checked against a plan's {@link SceneSummary} — the same
 * `describe()` facts a text-only agent verifies against. {@link validateIntent} runs the
 * whole pipeline (`describe` → compile → check) and returns typed, catalogued
 * {@link IntentViolation}s with Nickel-style blame messages.
 *
 * Clear-span bands share a step meter across storeys. It charges the lookup of resolved
 * rooms and the joined wall scans for the requested spans.
 *
 * Gating mirrors judge v2: room count / existence / area / total-area / windows gate
 * (a real deliverable miss), and so do the brief-bound measures (a room's width, depth, clear span or
 * exact size, the gross internal area: PS4.4); adjacency and reachability score as subscores but never
 * gate — one-shot topology is what the LOOP tools (`archlang fix`/`suggest`/`validate
 * --graph`) address, not one-shot generation. Whether a diagnostic feedback loop beats
 * equal-budget resampling is an open question; nothing here decides it.
 *
 * Pure, synchronous, deterministic; zero-dependency (no `node:` imports). Problems are
 * returned as violations/diagnostics, never thrown.
 */

import { pieceMid } from "./outline-reads.js";
import { closedGroundNote } from "../site-shared/closed-ground-note.js";
import { checkedOptions } from "./plugin-input.js";
import { resolvePlan, resolveAllUnmemoised } from "./resolve-full.js";
import { diag as catalogDiag } from "./diag.js";
import { type Diagnostic, sourceLineAt } from "./diagnostics.js";
import { describe } from "./describe-full.js";
import type { DescribeOptions, RoomSummary, SceneSummary } from "./describe.js";
import { meteredBuildingLight, type StoreyLight } from "./analyze/storey-light.js";
import type { GrossAreaReason } from "./analyze/gross-area.js";
import { fullCircleArc } from "./geometry/arc.js";
import { polygonLabelPoint } from "./geometry/polygon.js";
import { ringWithArcs } from "./geometry/polygon-extra.js";
import { isCirculationLabel, isCirculationRoom, roomsMatchingConcept } from "./intent-concepts.js";
import {
  entryQualifier,
  type InfeasibilityProof,
  intentRequirements,
  minimumRooms,
  proveInfeasible,
} from "./intent-feasibility.js";
import { makeNaming, type NameableRoom, sizeWords } from "./naming.js";
import { areaNeedsPrecision, decMul, floorMeasureMm2, wholeMm2 } from "./area-reading.js";
import {
  type Dec,
  decAdd,
  decOf,
  decSub,
  fmt2,
  MODEL_RANGE_MM,
  plainDigits,
  roundAway,
  roundArea,
  roundHundredths,
} from "./num-format.js";
import { chargeSteps, currentSteps, MAX_EVAL_STEPS, tryChargeSteps, withStepMeter } from "./expr.js";
import { type ClearReading, storeyClearSpans } from "./clear-spans.js";
import {
  claimByConcept,
  type Entry,
  isRoomAsk,
  missBy,
  missRooms,
  type Offer,
  type Offers,
  askOrder,
  readEntries,
  type RoomAsk,
  roomOrder,
  tally,
} from "./intent-rooms.js";
import { type MatchInput, matchRooms } from "./intent-match.js";
import { pure } from "./pure.js";
import { parse, parseUnmemoised } from "./parser.js";
import { resolveParsed } from "./resolve-plan.js";
import { levelBlocks } from "./ir.js";
import { BUILTIN_REGISTRY, createRegistry, type Registry } from "./registry.js";
import { lex } from "./lexer.js";
import { NULL_WORLD, type World } from "./world.js";
import { DEFAULT_TOL, pointInRoomBox, roomBox } from "./analyze/rooms.js";
import { memoRoomNetAreaMm2, roomKey, storeyNetAreaBands, withNetAreaBudget } from "./analyze/net-area-memo.js";
import { outlineRoomTotal, roomUnion } from "./analyze/room-union.js";
import { ringArcVertexCount, ringOfCircle, ringOfEdges, roomAreaMm2, roomExtent } from "./geometry/room-ring.js";
import { checkRoomOverlaps } from "./ir/checks.js";
import { measureRoomUnions } from "./sheet-tables.js";
import { canonicalFixture } from "./elements/fixture-families.js";
import type { ResolvedPlan, RFurniture, RRoom } from "./ir/types.js";
import type { CompassLetter, SiteFacts, SymbolicFacing } from "./site.js";
import { SYMBOLIC_FACINGS } from "./symbolic-facing.js";
import { maxOf, minOf } from "./many.js";
import { writtenLabel } from "./element-name.js";

/** Bump when predicate kinds or their *corpus judgments* change (pinned by a test).
 *  Re-exported by the eval's `assertions.ts`; the byte-equivalence criterion is that
 *  every corpus per-assertion judgment is unchanged — new predicate kinds unused by the
 *  corpus (e.g. `room-windows`) do not bump it. */
export const JUDGE_VERSION = "2";

/** The `∞` upper bound for an open-ended area band. */
const INF = Number.POSITIVE_INFINITY;

/**
 * What a `windows.facing` may name: a plain TRUE-COMPASS letter, or one of the derived
 * direction names a plan's `site` block licenses ({@link SymbolicFacing}), which resolves
 * to a letter through `describe().site` at check time.
 *
 * A symbolic name is the SAME assertion written differently — "a window facing the
 * equator side" is "a window facing S" once the site is known — so it rides the existing
 * `room-windows` predicate rather than a new kind, and does not change its gating tier.
 * Asserting one against a plan with no `site` is `E_INTENT_NO_SITE`: unanswerable, never
 * a silent pass or a silent miss.
 *
 * **The `_side` names are a drafting heuristic, not a measured daylight outcome** — see
 * `src/site.ts`. `equator_side` asserts an aspect, not sunlight.
 */
export type IntentFacing = CompassLetter | SymbolicFacing;

/** Is this facing one of the site-derived names (as opposed to a bare compass letter)? */
function isSymbolicFacing(f: IntentFacing): f is SymbolicFacing {
  return (SYMBOLIC_FACINGS as readonly string[]).includes(f);
}

/** The letter a facing means for a given plan: itself when it is already a letter, else
 *  the site's value for that name — or `null` when the plan declares no `site`, or a `site`
 *  with no `street` (RM-D144: `describe().site` is absent there), the `E_INTENT_NO_SITE`
 *  condition, never a silent miss. */
function facingLetter(f: IntentFacing, site: SiteFacts | undefined): CompassLetter | null {
  if (!isSymbolicFacing(f)) return f;
  return site ? site[f] : null;
}

// ---------------------------------------------------------------------------
// Intent — the brief's checkable expectations (the judge-v2 shape).
// ---------------------------------------------------------------------------

/**
 * A floor-plan brief's semantic expectations, as data. Every field is BRIEF-grounded
 * (derived from the prompt's words, not any golden's labels/geometry): concepts come
 * from the {@link import("./intent-concepts.js")} vocabulary, and quantitative bands
 * (`areaM2`/`totalAreaM2`) carry a `source` quote from the brief so a failure can cite
 * what licensed the number. `adjacency`/`reachable` are advisory (scored, never gating).
 *
 * Band conventions (normative — see `INTENT_JSON_SCHEMA`): "about/around/~N m²" or a
 * bare "N m²" → min/max at ±10% of N; "at least N m²" → `min` only (open top);
 * qualitative size words → no area assertion. Count discipline: assert `rooms` only when
 * the brief ENUMERATES the rooms.
 */
export interface Intent {
  /** Optional schema URI for editor tooling; ignored by the check. */
  $schema?: string;
  /** Optional identifier for the intent file; ignored by the check. */
  $id?: string;
  /** Exact expected room count, over every storey. Assert only when the brief enumerates the
   *  rooms. */
  rooms?: number;
  /** Rooms the brief names, as concepts, with optional count/area/window bands. Rooms on any
   *  storey count. */
  roomsInclude?: {
    concept: string;
    count?: { min?: number; max?: number };
    areaM2?: { min?: number; max?: number; source: string };
    /** Window presence/count the brief requires for this room (gating). `facing`, when
     *  present, restricts the count to windows whose host wall faces that TRUE COMPASS
     *  direction — `describe().windows[].facing`, which reads the page direction against
     *  the plan's `north` setting — so assert it only when the brief states an
     *  orientation. It may be a letter or one of the plan's site-derived names
     *  ({@link IntentFacing}); a symbolic name against a plan with no `site` is
     *  `E_INTENT_NO_SITE`. */
    windows?: { min?: number; max?: number; facing?: IntentFacing };
    /** How many pieces of a furniture or fixture category the brief asks for in this concept's
     *  room(s), summed over the rooms credited to the concept (gating). A category stands for its
     *  family: `wc` counts a `toilet` too. A piece counts in the room it is declared `in`, else in
     *  the room whose floor holds its footprint's centre. Assert only a number the brief states. */
    fixtures?: IntentFixtureCount[];
  }[];
  /** Total floor-area band, summed over every storey — only where the brief states a number.
   *  At least one bound; an open top ("at least N m²") sets `min` alone. */
  totalAreaM2?: { min?: number; max?: number; source: string };
  /** Interior-door adjacency the brief licenses, on any one storey: `{ conceptA: [conceptB, …] }`.
   *  Advisory. */
  adjacency?: { requiredEdges: Record<string, string[]>; source: string };
  /** Every room reachable from a modeled entrance — asserted only on brief license. Advisory. */
  reachable?: boolean;
  /**
   * Gross internal area band (m²): the floor inside the exterior walls' inner faces,
   * `describe().totals.gross_internal_area_m2` — the figure a brief's "about N m²" means. On a
   * plan with `level` blocks, the building's: `totals.gross_internal_area_all_levels_m2`.
   * Same band conventions and `source` rule as {@link totalAreaM2}. Gating.
   */
  grossInternalAreaM2?: { min?: number; max?: number; source: string };
  /**
   * Room sizes the brief STATES, bound to one room each (PS4.4). `room` is the room's id or
   * its exact label. Widths and depths are on wall centrelines (the room's own `size`):
   * `widthMm` is its extent along the page's x axis, `depthMm` along y; `sizeMm` is an exact
   * size, `w × h` in either orientation, within `tolerance` mm (default 0). These also accept
   * four-corner axis-aligned rectangles. `clearSpanMm` reads the shorter free span between
   * wall faces in a rectangular `size` room, independently of any keep. Gating.
   */
  roomDimensions?: RoomDimensionIntent[];
}

/** One `roomsInclude[].fixtures` entry: a category and at least one bound. */
export interface IntentFixtureCount {
  category: string;
  min?: number;
  max?: number;
}

/** One {@link Intent.roomDimensions} entry: at least one of the measures. */
export interface RoomDimensionIntent {
  /** The room's id, or its label exactly as written. */
  room: string;
  widthMm?: { min?: number; max?: number; source: string };
  depthMm?: { min?: number; max?: number; source: string };
  /** Shorter clear span between wall faces, independent of page orientation. */
  clearSpanMm?: { min?: number; max?: number; source: string };
  sizeMm?: { w: number; h: number; tolerance?: number; source: string };
}

/** Why a brief-bound measure has no value on a plan: the room selector found no room or more
 *  than one, the room is not a rectangle, the plan did not resolve, or the plan has no gross
 *  internal area (`describe().totals.gross_internal_area_omitted`). */
export type IntentUnmeasuredReason =
  "room-not-found" | "room-ambiguous" | "room-not-rectangular" | "plan-unresolved" | GrossAreaReason;

/** What a brief-bound measure read off the plan ({@link AssertionResult.measure}). */
export interface IntentMeasureReading {
  /** What was measured, as a person names it: `"Bedroom 1" width`, `gross internal area`. */
  what: string;
  unit: "mm" | "m2";
  /** The value read: one for a band, `[w, h]` for an exact size. Absent when unmeasured. */
  measured?: number[];
  /**
   * Signed residual per value: `0` inside the band, `measured − min` below it (negative),
   * `measured − max` above it; for an exact size, `measured − target` on each axis (in the
   * orientation that fits best). Absent when unmeasured.
   */
  residual?: number[];
  /** Why there is no value. Present only then; a clear span the walls do not give says why in
   *  `clearSpanIssue` instead. */
  reason?: IntentUnmeasuredReason;
  /** Why the wall scan could not certify a clear span, when the room itself was found. */
  clearSpanIssue?: string;
  /** The storey the measure reads (a bound room's, or the first storey with no gross internal
   *  area), present only on a multi-storey plan. */
  level?: number;
  /** An exact size matched with its sides swapped (the room stands turned); present only then. */
  turned?: true;
}

/** A row of {@link IntentCheckResult.measures}: the reading, its intent path and its verdict. */
export interface IntentMeasure extends IntentMeasureReading {
  path: string;
  pass: boolean;
}

/** A single checkable intent claim. `source` carries the brief phrase that licensed
 *  a quantitative band, so a failure message can cite it. `gate` marks whether the
 *  predicate contributes to the conjunctive pass/fail (vs. subscore-only). */
export type Predicate =
  | { kind: "room-count"; exact: number; expectedCirc: number; gate: true }
  | { kind: "room-exists"; concept: string; min: number; max?: number; gate: true }
  | { kind: "room-area"; concept: string; min: number; minM2?: number; maxM2?: number; source: string; gate: true }
  | { kind: "total-area"; minM2: number; maxM2: number; source: string; gate: true }
  | { kind: "adjacent"; a: string; b: string; source: string; gate: false }
  | { kind: "reachable"; gate: false }
  | { kind: "room-windows"; concept: string; min: number; max?: number; facing?: IntentFacing; gate: true }
  | { kind: "room-fixtures"; concept: string; category: string; min: number; max?: number; gate: true }
  | { kind: "gross-area"; minM2: number; maxM2: number; source: string; gate: true }
  | {
      kind: "room-dimension";
      room: string;
      /** `clear-span` is the shorter span between wall faces, whichever way it runs. */
      axis: "width" | "depth" | "clear-span";
      /** A direction was asked of a clear span, which takes none: the assertion is refused. */
      directional?: true;
      minMm?: number;
      maxMm?: number;
      source: string;
      gate: true;
    }
  | { kind: "room-size"; room: string; w: number; h: number; toleranceMm: number; source: string; gate: true };

export interface AssertionResult {
  predicate: Predicate;
  pass: boolean;
  /** Human-readable outcome; on a failing gate predicate this becomes the failure line. */
  detail: string;
  /** Graded contribution for the rooms subscore (room-count only: 1 exact, 0.5 ±1, else 0). */
  score?: number;
  /** What a brief-bound measure (`gross-area`, `room-dimension`, `room-size`) read; absent
   *  on every other kind, so their results are what they always were. */
  measure?: IntentMeasureReading;
  /** A symbolic `windows.facing` the plan's `site` cannot name because the block writes no
   *  `street` (RM-D144). Present only then, so every other result is what it always was. */
  siteWithoutStreet?: true;
  /** On a failing `adjacent` assertion only: what the rooms of the two concepts share, read off
   *  the rooms' real geometry (AF30), so its correction prompt never asks for a door where no
   *  wall is shared. Absent on every other result. NON-ENUMERABLE: `JSON.stringify` and a spread
   *  leave it out, so a serialized result is byte for byte what it was; read it off the object. */
  contact?: AdjacencyContact;
  /** Not judged: the plan did not resolve or the requested facts exceeded a counted limit. */
  unread?: true;
  /** On a `room-windows` assertion that fails for too many windows only, so its correction prompt asks to
   *  remove one, not to add one. NON-ENUMERABLE, as {@link contact}. */
  tooMany?: true;
  /** Rooms to remove to pass the count after allowing for extra circulation rooms. Non-enumerable. */
  excessRooms?: number;
  /** Reachability found a whole storey without an arrival. Non-enumerable. */
  cutOffStorey?: true;
}

/**
 * What the rooms of an unmet `adjacency` edge share (AF30), from `describe()`'s own facts: each
 * room's `adjacent` (an edge shared within the adjacency tolerance), its `floor_polygon`, and the
 * doors of `input_graph`. Never a bounding box. Rooms pair only on one storey.
 */
export type AdjacencyContact =
  /** A pair shares a wall with no door through it (the first such pair). `door` is a statement the
   *  resolver accepted when tried in the plan (no error the plan did not already have); `refused`
   *  the first new error code when it did not; neither when no trial ran (the per-call cap). */
  | { kind: "shared-wall"; a: string; b: string; level?: number; door?: string; refused?: string }
  /** No pair shares a wall: the first pair, how their floors touch (`unmeasured` for a round or
   *  curved floor, or rings too large to compare), and the rooms a door joins to both. */
  | {
      kind: "no-shared-wall";
      a: string;
      b: string;
      level?: number;
      touch: "corner" | "none" | "unmeasured";
      via: string[];
    }
  /** A concept has no room yet, or a storey's adjacency was cut by its step budget. */
  | { kind: "unknown"; reason: "no-room" | "budget" };

/** The four scored dimensions. `rooms`/`labels` are always present (every brief pins a
 *  room count and named rooms); `area`/`adjacency` are `null` when the brief asserts
 *  neither, so an unasserted dimension is not counted as a perfect (or failing) score. */
export interface Subscores {
  rooms: number;
  labels: number;
  area: number | null;
  adjacency: number | null;
}

/** The fourteen catalogued blame codes {@link validateIntent} emits. */
export type IntentCode =
  | "E_INTENT_INFEASIBLE"
  | "E_INTENT_ROOM_MISSING"
  | "E_INTENT_ROOM_COUNT"
  | "E_INTENT_ROOM_AREA"
  | "E_INTENT_TOTAL_AREA"
  | "E_INTENT_NOT_ADJACENT"
  | "E_INTENT_NO_DOOR"
  | "E_INTENT_UNREACHABLE"
  | "E_INTENT_NO_WINDOW"
  | "E_INTENT_FIXTURE_COUNT"
  | "E_INTENT_NO_SITE"
  | "E_INTENT_GROSS_AREA"
  | "E_INTENT_ROOM_DIMENSION"
  | "E_INTENT_UNMEASURED";

/** A failed intent assertion, blamed to a code, message, and originating predicate.
 *  `gate` is false for advisory (adjacency/reachability) violations — they are reported
 *  and scored but never fail {@link IntentCheckResult.ok}. */
export interface IntentViolation {
  code: IntentCode;
  message: string;
  gate: boolean;
  predicate: Predicate;
  /** `E_INTENT_INFEASIBLE` only: the intent paths whose numbers cannot all hold, sorted. Its
   *  `predicate` is the one the conflict is judged against (the total-area ceiling's, for a
   *  capacity conflict). Absent on every other code. */
  conflicts?: string[];
  /** The assumptions behind an additive capacity proof, shared with its feedback. Non-enumerable. */
  floorAssumption?: string;
}

/** The result of checking a brief's {@link Intent} against a plan. `ok` is true when the
 *  plan compiles and every GATING assertion passes (advisory misses do not clear it). */
export interface IntentCheckResult {
  ok: boolean;
  /** Passing assertions (gating and advisory). */
  satisfied: number;
  /** All assertions checked. */
  total: number;
  violations: IntentViolation[];
  subscores: Subscores;
  assertions: AssertionResult[];
  /** The plan's compile diagnostics (empty when it compiles). */
  diagnostics: Diagnostic[];
  /** One row per brief-bound measure (gross internal area, a room's width, depth, clear span or exact
   *  size), in assertion order: the value read and its residual, or why there is none.
   *  Present only when the intent asserts one, so every other result is unchanged. */
  measures?: IntentMeasure[];
}

// ---------------------------------------------------------------------------
// compileIntent — lower an Intent to the flat predicate list.
// ---------------------------------------------------------------------------

/** Lower an {@link Intent} to predicates AND a parallel array of JSON-pointer-ish paths
 *  (paths[i] blames predicates[i] to the originating Intent field). Kept internal so the
 *  exported {@link compileIntent} can return the bare `Predicate[]` (its object shapes are
 *  pinned by a fixture) while {@link validateIntent} still has a path per predicate. */
function compileWithPaths(e: Intent): { predicates: Predicate[]; paths: string[] } {
  const predicates: Predicate[] = [];
  const paths: string[] = [];
  const push = (p: Predicate, path: string): void => {
    predicates.push(p);
    paths.push(path);
  };

  if (e.rooms !== undefined) {
    // Expected circulation = the min counts of any circulation concepts the brief names.
    let expectedCirc = 0;
    for (const inc of e.roomsInclude ?? []) {
      if (isCirculationLabel(inc.concept)) expectedCirc += minimumRooms(inc.count);
    }
    push({ kind: "room-count", exact: e.rooms, expectedCirc, gate: true }, "/rooms");
  }

  (e.roomsInclude ?? []).forEach((inc, i) => {
    const min = minimumRooms(inc.count);
    push(
      {
        kind: "room-exists",
        concept: inc.concept,
        min,
        ...(inc.count?.max !== undefined ? { max: inc.count.max } : {}),
        gate: true,
      },
      `/roomsInclude/${i}`,
    );
    if (inc.areaM2) {
      push(
        {
          kind: "room-area",
          concept: inc.concept,
          min,
          ...(inc.areaM2.min !== undefined ? { minM2: inc.areaM2.min } : {}),
          ...(inc.areaM2.max !== undefined ? { maxM2: inc.areaM2.max } : {}),
          source: inc.areaM2.source,
          gate: true,
        },
        `/roomsInclude/${i}/areaM2`,
      );
    }
    if (inc.windows) {
      push(
        {
          kind: "room-windows",
          concept: inc.concept,
          min: minimumRooms(inc.windows),
          ...(inc.windows.max !== undefined ? { max: inc.windows.max } : {}),
          ...(inc.windows.facing !== undefined ? { facing: inc.windows.facing } : {}),
          gate: true,
        },
        `/roomsInclude/${i}/windows`,
      );
    }
    (inc.fixtures ?? []).forEach((f, j) => {
      push(
        {
          kind: "room-fixtures",
          concept: inc.concept,
          category: f.category,
          min: f.min ?? 0,
          ...(f.max !== undefined ? { max: f.max } : {}),
          gate: true,
        },
        `/roomsInclude/${i}/fixtures/${j}`,
      );
    });
  });

  if (e.totalAreaM2) {
    push(
      {
        kind: "total-area",
        minM2: e.totalAreaM2.min ?? 0,
        maxM2: e.totalAreaM2.max ?? INF,
        source: e.totalAreaM2.source,
        gate: true,
      },
      "/totalAreaM2",
    );
  }

  if (e.grossInternalAreaM2) {
    push(
      {
        kind: "gross-area",
        minM2: e.grossInternalAreaM2.min ?? 0,
        maxM2: e.grossInternalAreaM2.max ?? INF,
        source: e.grossInternalAreaM2.source,
        gate: true,
      },
      "/grossInternalAreaM2",
    );
  }

  (e.roomDimensions ?? []).forEach((d, i) => {
    const path = `/roomDimensions/${i}`;
    for (const [axis, b] of [
      ["width", d.widthMm],
      ["depth", d.depthMm],
      ["clear-span", d.clearSpanMm],
    ] as const) {
      if (!b) continue;
      // A structurally typed caller can still supply extra fields without using intentFromJson.
      const clear = axis === "clear-span";
      const directional = clear && [d, b].some((v) => "axis" in v || "direction" in v || "facing" in v);
      push(
        {
          kind: "room-dimension",
          room: d.room,
          axis,
          ...(directional ? { directional } : {}),
          ...(b.min !== undefined ? { minMm: b.min } : {}),
          ...(b.max !== undefined ? { maxMm: b.max } : {}),
          source: b.source,
          gate: true,
        },
        `${path}/${clear ? "clearSpan" : axis}Mm`,
      );
    }
    if (d.sizeMm) {
      push(
        {
          kind: "room-size",
          room: d.room,
          w: d.sizeMm.w,
          h: d.sizeMm.h,
          toleranceMm: d.sizeMm.tolerance ?? 0,
          source: d.sizeMm.source,
          gate: true,
        },
        `${path}/sizeMm`,
      );
    }
  });

  if (e.adjacency) {
    for (const [a, bs] of Object.entries(e.adjacency.requiredEdges)) {
      for (const b of bs) push({ kind: "adjacent", a, b, source: e.adjacency.source, gate: false }, "/adjacency");
    }
  }

  if (e.reachable) push({ kind: "reachable", gate: false }, "/reachable");

  return { predicates, paths };
}

/** Lower a brief's {@link Intent} into the flat predicate list. */
export function compileIntent(intent: Intent): Predicate[] {
  return compileWithPaths(intent).predicates;
}

// ---------------------------------------------------------------------------
// checkPredicates — evaluate predicates against a plan summary.
// ---------------------------------------------------------------------------

/** Format an area band `[lo, hi]` for a message, rendering `∞` for an open top. */
const band = (lo: number, hi: number): string => `[${lo}, ${hi === INF ? "∞" : hi}]`;

/** The facts of one storey an assertion over rooms reads. */
type StoreyFacts = Pick<SceneSummary, "rooms" | "windows" | "input_graph" | "totals" | "access">;

/** The storeys a brief is checked over, lowest first. `describe()`'s top-level facts are the
 *  LOWEST storey, so a plan with `level` blocks is read from `levels[]`; a plan with none is its
 *  one storey. A room id is unique only within a storey: never match one across two of these. */
const storeysOf = (summary: SceneSummary): readonly StoreyFacts[] =>
  summary.levels?.length ? summary.levels : [summary];

const hasEntrance = (summary: SceneSummary): boolean => storeysOf(summary).some((s) => s.access.hasEntrance);

/** The storeys whose demolished walls were too many to read (`access.open_runs_omitted`): which rooms
 *  they joined is unknown, so nothing is found cut off or unconnected there. */
const unreadStoreys = (summary: SceneSummary): StoreyFacts[] =>
  storeysOf(summary).filter((s) => s.access.open_runs_omitted !== undefined);

const unreadPhrase = (storeys: readonly StoreyFacts[]): string => {
  const at = storeys.flatMap((s) => ("level" in s ? [s.level] : []));
  return `not measured${at.length > 0 ? ` on level${at.length > 1 ? "s" : ""} ${at.join(", ")}` : ""}: too many demolished walls to read which rooms they leave joined`;
};

/** Is an unmet adjacency of `a` and `b` one that a storey could not be read for? */
const adjacencyUnread = (a: string, b: string, summary: SceneSummary): StoreyFacts[] =>
  unreadStoreys(summary).filter(
    (s) => roomsMatchingConcept(a, s.rooms).length > 0 && roomsMatchingConcept(b, s.rooms).length > 0,
  );

/** Every room of the plan, lowest storey first. */
const allRooms = (summary: SceneSummary): RoomSummary[] => storeysOf(summary).flatMap((s) => s.rooms);

/** The plan's PRINTED total floor area: the storeys' figures summed and rounded as each already
 *  is, or the one storey's figure untouched. A detail prints it; a band judges
 *  {@link exactTotalFloorArea}. */
function totalFloorArea(summary: SceneSummary): number {
  const storeys = storeysOf(summary);
  if (storeys.length === 1) return storeys[0]!.totals.floor_area_m2;
  return roundHundredths(storeys.reduce((n, s) => n + s.totals.floor_area_m2, 0));
}

/** Verify the row at display precision directly from the unrounded measurement.
 * Rounding to whole mm² first can carry a value over a hundredth's midpoint.
 * Only a caller-supplied figure inconsistent with the geometry needs the fallback. */
function exactRoomMm2(r: RoomSummary): Dec | undefined {
  const mm2 = floorMeasureMm2(r);
  if (roundArea(Number(decText(mm2))) === r.area_m2) return mm2;

  // The display uses its own coordinate grid. A four-corner summary can
  // come from either a size or a polygon, including after a JSON round trip.
  const room = outlineRoom(r);
  if (roundArea(roomAreaMm2(room)) === r.area_m2) return mm2;
  if (!room.poly) {
    chargeSteps(r.floor_polygon.length);
    if (roundArea(roomAreaMm2({ size: room.size, poly: r.floor_polygon })) === r.area_m2) return mm2;
  }
  return undefined;
}

/** A room's exact floor area in m², to a whole mm², or its printed `area_m2`. */
function exactRoomArea(r: RoomSummary): number {
  const mm2 = exactRoomMm2(r);
  return mm2 === undefined ? r.area_m2 : wholeMm2(mm2) / 1_000_000;
}

/** Recover the resolver's room geometry from a summary, including one read back from JSON.
 * The overlap check needs the canonical chords, the area sweep needs the original arcs. */
function outlineRoom(row: RoomSummary): RRoom {
  const { x, y, w, h } = row.bbox;
  const room: RRoom = { kind: "room", id: row.id, at: { x, y }, size: { w, h } };
  const { floor_circle: circle, floor_polygon: ring, floor_arcs: arcs } = row;
  chargeSteps(2 * ring.length);
  if (circle) {
    room.circle = { c: { x: circle.cx, y: circle.cy }, r: circle.r };
    chargeSteps(ringArcVertexCount(fullCircleArc(room.circle.c, circle.r)));
    room.poly = ringOfCircle(room.circle.c, circle.r);
  } else if (arcs) {
    // Both lists are in ring order. Consume each curved edge once, including a closing arc.
    let next = 0;
    room.edges = ring.map((a, i) => {
      const b = ring[(i + 1) % ring.length]!;
      const edge = arcs[next];
      if (!edge || edge.from.x !== a.x || edge.from.y !== a.y) return { t: "line", a, b };
      next++;
      const { center, r, sweep } = edge;
      const arc = { a, b, center, r, sweep, start: Math.atan2(a.y - center.y, a.x - center.x) };
      chargeSteps(ringArcVertexCount(arc));
      return { t: "arc", arc };
    });
    room.poly = ringOfEdges(room.edges);
  } else if (!rectOfRoom(row)) room.poly = ring;
  return room;
}

/** Replay the schedule's component rule on the summary. With no walls the sweep's unrounded
 * netMm2 is exactly the outline. A union can print the same hundredth as its separate rows.
 * Check the total against the same rounded contributions before trusting the exact ones. */
function overlappingTotalMm2(summary: SceneSummary): Dec | undefined {
  const storeys = storeysOf(summary);
  chargeSteps(storeys.length);
  let mm2 = decOf(0);
  for (const s of storeys) {
    // Rebuild, check overlaps, verify the printed total and accumulate the exact figures.
    chargeSteps(4 * s.rooms.length);
    const rooms = s.rooms.map(outlineRoom);
    const components = checkRoomOverlaps(rooms, []);
    const union = components && measureRoomUnions(rooms, undefined, [], storeys.length, () => components)?.all;
    if (outlineRoomTotal(s.rooms, (r) => r.area_m2, union) !== s.totals.floor_area_m2) return undefined;
    const seen = new Set<object>();
    for (const [i, room] of rooms.entries()) {
      const row = s.rooms[i]!;
      const own = exactRoomMm2(row);
      if (own === undefined) return undefined;
      const area = union?.covered.get(room.id);
      if (!area) {
        mm2 = decAdd(mm2, own);
      } else if (!seen.has(area)) {
        if (area.netMm2 === undefined) return undefined;
        seen.add(area);
        mm2 = decAdd(mm2, decOf(area.netMm2));
      }
    }
  }
  return mm2;
}

/** The plan's exact total floor area in m², rounded once to a whole mm², or
 *  {@link totalFloorArea} when any figure is not reproduced (never a mix). */
function exactTotalFloorArea(summary: SceneSummary): number {
  if (summary.diagnostics.some((d) => d.code === "W_ROOM_OVERLAP")) {
    const read = withStepMeter(0, () => overlappingTotalMm2(summary));
    return "value" in read && read.value !== undefined ? wholeMm2(read.value) / 1_000_000 : totalFloorArea(summary);
  }
  let mm2 = decOf(0);
  for (const s of storeysOf(summary)) {
    chargeSteps(s.rooms.length);
    // `describe()` prints a storey's total as its rooms' printed areas summed, in this order.
    if (roundHundredths(s.rooms.reduce((n, r) => n + r.area_m2, 0)) !== s.totals.floor_area_m2)
      return totalFloorArea(summary);
    for (const r of s.rooms) {
      const x = exactRoomMm2(r);
      if (x === undefined) return totalFloorArea(summary);
      mm2 = decAdd(mm2, x);
    }
  }
  return wholeMm2(mm2) / 1_000_000;
}

/** Whether `a` and `b` (concept ids) are joined by an interior door/opening in the
 *  plan's `input_graph`, on any one storey (a shaft joins storeys, a door never does).
 *  Existential over both concepts' matched rooms; checked in both directions defensively
 *  though `input_graph` is symmetric. */
function conceptsAdjacent(a: string, b: string, summary: SceneSummary): boolean {
  return storeysOf(summary).some((storey) => {
    const as = roomsMatchingConcept(a, storey.rooms);
    const bs = roomsMatchingConcept(b, storey.rooms);
    for (const ra of as) {
      const nbrs = storey.input_graph[ra.id] ?? [];
      for (const rb of bs) {
        if (ra.id === rb.id) continue;
        if (nbrs.includes(rb.id)) return true;
        if ((storey.input_graph[rb.id] ?? []).includes(ra.id)) return true;
      }
    }
    return false;
  });
}

/** The door an unmet adjacency over a shared wall is tried with, between its two rooms' ids. */
const adjacencyDoor = (a: string, b: string): string => `door between ${a} and ${b} at center width 800`;

/** At most this many door trials (a full unmemoised resolve each) per `validateIntent` call. */
export const MAX_ADJACENCY_DOOR_TRIALS = 4;

/** Ring sizes past which a corner test (|a|·|b| vertex-to-edge distances) is not run: `unmeasured`. */
const MAX_CORNER_PAIRS = 4096;

/** How two floors that share no wall touch: a corner of one on the other's boundary within `tol`. */
function touchOf(ra: RoomSummary, rb: RoomSummary, tol: number): "corner" | "none" | "unmeasured" {
  const pa = ra.floor_polygon;
  const pb = rb.floor_polygon;
  if (ra.floor_circle || rb.floor_circle || ra.floor_arcs || rb.floor_arcs) return "unmeasured";
  if (pa.length === 0 || pb.length === 0 || pa.length * pb.length > MAX_CORNER_PAIRS) return "unmeasured";
  const onRing = (q: { x: number; y: number }, ring: readonly { x: number; y: number }[]): boolean =>
    ring.some((u, k) => distToSegment(q, u, ring[(k + 1) % ring.length]!) <= tol);
  return pa.some((q) => onRing(q, pb)) || pb.some((q) => onRing(q, pa)) ? "corner" : "none";
}

function distToSegment(q: { x: number; y: number }, u: { x: number; y: number }, v: { x: number; y: number }): number {
  const dx = v.x - u.x;
  const dy = v.y - u.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((q.x - u.x) * dx + (q.y - u.y) * dy) / len2));
  return Math.hypot(q.x - (u.x + t * dx), q.y - (u.y + t * dy));
}

/**
 * {@link AdjacencyContact} for an unmet edge: the first pair (storeys lowest first, rooms in element
 * order) that shares a wall, else the first pair at all. `tryDoor` runs the resolver on the plan
 * with the door statement added, or returns `undefined` when no trial may run.
 */
function adjacencyContact(
  a: string,
  b: string,
  summary: SceneSummary,
  tol: number,
  tryDoor: (statement: string, level: number | undefined) => { refused?: string } | undefined,
): AdjacencyContact {
  const multi = (summary.levels?.length ?? 0) > 0;
  let first: AdjacencyContact | undefined;
  let budget = false;
  for (const storey of storeysOf(summary)) {
    const levelNo = multi ? (storey as { level?: number }).level : undefined;
    const level = levelNo !== undefined ? { level: levelNo } : {};
    const doors = (x: string, y: string): boolean =>
      (storey.input_graph[x] ?? []).includes(y) || (storey.input_graph[y] ?? []).includes(x);
    for (const ra of roomsMatchingConcept(a, storey.rooms))
      for (const rb of roomsMatchingConcept(b, storey.rooms)) {
        if (ra.id === rb.id) continue;
        if (ra.adjacent_omitted || rb.adjacent_omitted) {
          budget = true;
          continue;
        }
        if (ra.adjacent.includes(rb.id) || rb.adjacent.includes(ra.id)) {
          const door = adjacencyDoor(ra.id, rb.id);
          const tried = tryDoor(door, levelNo);
          const verdict = tried === undefined ? {} : tried.refused ? { refused: tried.refused } : { door };
          return { kind: "shared-wall", a: ra.id, b: rb.id, ...level, ...verdict };
        }
        first ??= {
          kind: "no-shared-wall",
          a: ra.id,
          b: rb.id,
          ...level,
          touch: touchOf(ra, rb, tol),
          via: storey.rooms
            .filter((r) => r.id !== ra.id && r.id !== rb.id && doors(r.id, ra.id) && doors(r.id, rb.id))
            .map((r) => r.id),
        };
      }
  }
  if (budget) return { kind: "unknown", reason: "budget" };
  return first ?? { kind: "unknown", reason: "no-room" };
}

/** What every door trial of one `validateIntent` call shares, built once on the first trial: the
 *  registry, and where a statement goes (before the plan's own closing brace, a token of the
 *  lexer, so a brace in a comment after the plan is never taken for it; before each level block's). */
interface TrialPlan {
  registry: Registry;
  world: World;
  planClose: number;
  levelClose: Map<number, number>;
}

function trialPlanOf(source: string, opts: DescribeOptions): TrialPlan {
  const registry = opts.plugins?.length ? createRegistry(opts.plugins) : BUILTIN_REGISTRY;
  const closes = lex(source).tokens.filter((t) => t.type === "rcurly");
  // Unmemoised: with plugins the registry is new, so a memoised parse would add an entry per call.
  const plan = parseUnmemoised(source, registry).plan;
  const levelClose = new Map<number, number>();
  for (const l of plan ? levelBlocks(plan) : []) {
    const end = l.span?.end;
    if (end !== undefined && source[end - 1] === "}") levelClose.set(l.level, end - 1);
  }
  const single = plan !== null && plan !== undefined && levelBlocks(plan).length === 0;
  return {
    registry,
    world: opts.world ?? NULL_WORLD,
    planClose: single && closes.length > 0 ? closes[closes.length - 1]!.start : -1,
    levelClose,
  };
}

/** `a` with {@link AssertionResult.contact} set NON-ENUMERABLE: read by {@link feedbackForResult}
 *  and any caller holding the result, never serialized, so every result's JSON is byte for byte
 *  what it was (the single-storey law in `test/intent-all-storeys.test.ts`). */
function withContact(a: AssertionResult, contact: AdjacencyContact): AssertionResult {
  const out = { ...a };
  Object.defineProperty(out, "contact", { value: contact, enumerable: false });
  return out;
}

/**
 * The trial behind {@link AdjacencyContact}'s `door`: `source` with `statement` added as the last
 * statement of the plan, or of the `level` block, parsed and resolved UNMEMOISED (a trial never
 * enters the memo). The first error code the trial has beyond the plan's own errors, or none. A
 * source the statement cannot be placed in is refused as `E_PARSE`.
 */
function trialDoor(
  source: string,
  statement: string,
  level: number | undefined,
  tp: TrialPlan,
  baseline: readonly Diagnostic[],
): { refused?: string } {
  const { registry } = tp;
  const at = level === undefined ? tp.planClose : (tp.levelClose.get(level) ?? -1);
  if (at < 0) return { refused: "E_PARSE" };
  const { before } = sourceLineAt(source, at);
  const trial = `${source.slice(0, at)}${before}  ${statement}${before}${source.slice(at)}`;
  const { diagnostics } = resolveParsed(
    trial,
    parseUnmemoised(trial, registry),
    registry,
    tp.world,
    resolveAllUnmemoised,
    parseUnmemoised,
  );
  const left = baseline.filter((d) => d.severity === "error").map((d) => d.code);
  for (const d of diagnostics) {
    if (d.severity !== "error") continue;
    const k = left.indexOf(d.code);
    if (k >= 0) left.splice(k, 1);
    else return { refused: d.code ?? "error" };
  }
  return {};
}

function withRoomExcess(result: AssertionResult, excess: number): AssertionResult {
  if (!result.pass && excess > 0) Object.defineProperty(result, "excessRooms", { value: excess });
  return result;
}

/** Check one predicate that does NOT participate in the room assignment pool.
 *  (`room-exists`/`room-area`/`room-windows`/`room-fixtures` are handled by their own checkers.) */
function checkOne(
  p: Exclude<Predicate, { kind: "room-exists" | "room-area" | "room-windows" | "room-fixtures" | BriefMeasureKind }>,
  summary: SceneSummary,
): AssertionResult {
  switch (p.kind) {
    case "room-count": {
      if (!summary.ok)
        return {
          predicate: p,
          pass: false,
          unread: true,
          detail: "rooms: cannot count rooms: the plan did not resolve",
        };
      // Policy B (approved rubric): exact, OR a surplus of up to one room per storey
      // attributable to circulation — the plan has at least that many more circulation
      // rooms than the brief's named circulation, because each storey needs its own hall or
      // landing and a brief rarely lists them. A surplus BEDROOM in a plan that already has
      // its hall still fails (the extra room is not circulation).
      chargeSteps(storeysOf(summary).length);
      const got = storeysOf(summary).reduce((n, s) => n + s.totals.rooms, 0);
      const exactMatch = got === p.exact;
      let pass = exactMatch;
      let note = "";
      const surplus = got - p.exact;
      let allowance = 0;
      if (surplus >= 1) {
        for (const s of storeysOf(summary)) {
          chargeSteps(2 * s.rooms.length);
          for (const room of s.rooms) chargeSteps(room.label?.length ?? 0);
        }
        const planCirc = allRooms(summary).filter(isCirculationRoom).length;
        allowance = Math.min(storeysOf(summary).length, Math.max(0, planCirc - p.expectedCirc));
        if (surplus <= allowance) {
          pass = true;
          note =
            surplus === 1
              ? " (surplus is a circulation room — policy B)"
              : ` (surplus is ${surplus} circulation rooms — policy B)`;
        } else if (surplus <= storeysOf(summary).length) {
          note = " (surplus is not a circulation room)";
        }
      }
      // Subscore grading is stricter than the gate: only an exact match is a perfect
      // rooms score; a policy-B pass still records its delta as 0.5.
      const score = exactMatch ? 1 : pass || Math.abs(surplus) <= 1 ? 0.5 : 0;
      const detail = `rooms: expected ${p.exact}, got ${got}${note}`;
      return withRoomExcess({ predicate: p, pass, detail, score }, surplus - allowance);
    }
    case "total-area": {
      if (!summary.ok)
        return {
          predicate: p,
          pass: false,
          unread: true,
          detail: "area: cannot measure total floor area: the plan did not resolve",
        };
      const a = totalFloorArea(summary);
      const exact = exactTotalFloorArea(summary);
      const pass = exact >= p.minM2 && exact <= p.maxM2;
      // The exact figure in m² has at most six decimal places (whole mm²).
      const shown = areaNeedsPrecision(a, exact, p.minM2, p.maxM2) ? exact : a;
      const detail = pass
        ? `area: total ${shown} m² within ${band(p.minM2, p.maxM2)}`
        : `area: total ${shown} m² outside ${band(p.minM2, p.maxM2)} (${p.source})`;
      return { predicate: p, pass, detail };
    }
    case "adjacent": {
      const pass = conceptsAdjacent(p.a, p.b, summary);
      const detail = pass
        ? `adjacency: "${p.a}" ↔ "${p.b}" connected`
        : `adjacency: "${p.a}" not connected to "${p.b}" (${p.source})`;
      const unread = pass ? [] : adjacencyUnread(p.a, p.b, summary);
      if (unread.length > 0)
        return { predicate: p, pass, detail: `adjacency: "${p.a}" ↔ "${p.b}" ${unreadPhrase(unread)}`, unread: true };
      return { predicate: p, pass, detail };
    }
    case "reachable": {
      // A level's room facts already include arrivals by live shafts. Only the
      // entrance test and the success count need to be lifted to the building.
      const storeys = storeysOf(summary);
      const omitted = summary.vertical?.transfers_omitted ?? [];
      chargeSteps(6 * storeys.length + (summary.vertical?.reachable_levels.length ?? 0) + omitted.length);
      const unchecked = new Set(omitted);
      const entrance = hasEntrance(summary);
      const reachableLevels = new Set(summary.vertical?.reachable_levels);
      const cutOff: number[] = [];
      const causes: string[] = [];
      let count = 0;
      if (!entrance) causes.push("no modeled entrance");
      else {
        for (const [i, storey] of storeys.entries()) {
          const level = summary.levels?.[i]?.level;
          // Direct arrivals alone cannot disprove reachability. A definite failure
          // elsewhere still takes precedence over an unfinished transfer search.
          if (level !== undefined && unchecked.has(level)) continue;
          if (level !== undefined && !storey.access.hasEntrance && !reachableLevels.has(level)) {
            cutOff.push(level);
            continue;
          }
          const rooms = storey.access.rooms;
          count += rooms.length;
          chargeSteps(rooms.length);
          const ids: string[] = [];
          for (const r of rooms) {
            if (r.reachable) continue;
            chargeSteps(1 + r.id.length);
            ids.push(r.id);
          }
          if (ids.length) {
            const where = i === 0 && storey.access.hasEntrance ? "" : ` on level ${level}`;
            causes.push(`unreachable${where}: ${ids.join(", ")}`);
          }
        }
      }
      const found = causes.length === 0 && cutOff.length === 0;
      // Nothing was found cut off, but not everything was read: neither a pass nor a room to blame.
      // A missing ground check keeps the graph's fallback edges. Unlike unread demolished
      // walls it does not erase the room nodes. Qualify that result, including a pass.
      const note = closedGroundNote(summary);
      const suffix = note ? ` ${note}` : "";
      const unread = found ? unreadStoreys(summary) : [];
      if (unread.length > 0)
        return { predicate: p, pass: false, detail: `reachable: ${unreadPhrase(unread)}${suffix}`, unread: true };
      if (found && omitted.length > 0)
        return {
          predicate: p,
          pass: false,
          unread: true,
          detail: `reachable: not measured on level${omitted.length > 1 ? "s" : ""} ${omitted.join(", ")} because the transfer search was incomplete${suffix}`,
        };
      const pass = found;
      if (cutOff.length > 0) {
        // A shaft can join a cut-off storey and still not count: it is live only from a
        // room you can reach on its other storey (a stair in a sealed store is dead).
        causes.push(
          `no way into storey(s): ${cutOff.join(", ")} (no exterior door and no live shaft — a shaft counts only from a room you can reach)`,
        );
      }
      const detail = pass ? `reachable: all ${count} room(s) reachable` : `reachable: ${causes.join("; ")}`;
      const result = { predicate: p, pass, detail: detail + suffix };
      if (cutOff.length) Object.defineProperty(result, "cutOffStorey", { value: true });
      return result;
    }
  }
}

/** The rooms credited to each predicate that reads some, by its place in the list. Every room is claimed by
 *  at most one entry. */
type Credited = Map<number, RoomSummary[]>;

const creditClaims = (entries: readonly Entry[], rooms: readonly RoomSummary[], owner: readonly number[]): Credited => {
  const credited: Credited = new Map();
  entries.forEach((e, k) => {
    const claim = e.matches.filter((ri) => owner[ri] === k).map((ri) => rooms[ri] as RoomSummary);
    credited.set(e.at, claim);
    for (const { at } of e.asks) credited.set(at, claim);
  });
  return credited;
};

/** The first assignment: by concept alone, in the brief's order ({@link claimByConcept}). It costs little,
 *  and its verdicts stand where the steps left cannot pay for {@link matchedRooms}. */
function assignRooms(
  preds: Predicate[],
  summary: SceneSummary,
): { entries: Entry[]; rooms: RoomSummary[]; credited: Credited } {
  const storeys = storeysOf(summary);
  chargeSteps(2 * preds.length + storeys.length);
  for (const s of storeys) chargeSteps(6 * s.rooms.length);
  const rooms = allRooms(summary);
  const entries = readEntries(preds, rooms);
  return { entries, rooms, credited: creditClaims(entries, rooms, claimByConcept(entries, rooms.length)) };
}

/** How many more halls the room count excuses (policy B) than the plan has standing free of every entry. */
function spareHalls(
  count: AssertionResult | undefined,
  summary: SceneSummary,
  halls: readonly boolean[],
  matched: readonly boolean[],
): number {
  if (count?.predicate.kind !== "room-count" || !count.pass) return 0;
  const surplus = storeysOf(summary).reduce((n, s) => n + s.totals.rooms, 0) - count.predicate.exact;
  return Math.max(0, surplus - halls.filter((hall, r) => hall && !matched[r]).length);
}

/**
 * The assignment by what the rooms offer ({@link matchRooms}), over rooms and entries in the fixed order, so
 * neither the brief's order nor the source's chooses it. Undefined where the first assignment is the only one
 * possible, or where `allowance` cannot pay for this one and its checks. When the steps run out on the way it
 * is the best assignment found by then, and `cut` says so.
 */
function matchedRooms(
  first: { entries: Entry[]; rooms: RoomSummary[] },
  summary: SceneSummary,
  plan: { pieces?: StoreyPieces; light?: readonly StoreyLight[] },
  count: AssertionResult | undefined,
  allowance: number,
): { credited: Credited; used: number; cut: boolean } | undefined {
  const start = MAX_EVAL_STEPS - allowance;
  let reserve = 0;
  const setup = withStepMeter(start, () => {
    const total = first.rooms.length;
    chargeSteps(storeysOf(summary).length + 4 * total + first.entries.reduce((n, e) => n + e.matches.length, 0));
    const claims = new Array<number>(total).fill(0);
    chargeSteps(first.rooms.reduce((n, r) => n + (r.label?.length ?? 0), 0));
    const hall = first.rooms.map(isCirculationRoom);
    // The charge above covers each match. A zero maximum rules out the spare-hall
    // allowance for that room, but another entry can still claim it (rubric §2).
    for (const e of first.entries) {
      for (const r of e.matches) {
        claims[r]!++;
        if (e.need.max === 0) hall[r] = false;
      }
    }
    const spares = spareHalls(
      count,
      summary,
      hall,
      claims.map((n) => n > 0),
    );
    if (spares === 0 && claims.every((n) => n < 2)) return undefined;

    const roomAt = roomOrder(storeysOf(summary).flatMap((s, storey) => s.rooms.map((room) => ({ room, storey }))));
    const { order: entryAt, text } = askOrder(first.entries);
    const place = new Array<number>(total);
    roomAt.forEach((r, i) => {
      place[r] = i;
    });
    const rooms = roomAt.map((r) => first.rooms[r]!);
    // What the checks charge to read these offers again is at most what reading them costs here.
    const before = currentSteps();
    const entries = entryAt.map((at) => {
      const e = first.entries[at]!;
      const every = e.matches.map((r) => first.rooms[r]!);
      const asks = e.asks.flatMap(({ ask }) => {
        const offers = readOffers(ask, every, summary, plan);
        return offers ? [{ ask, offers }] : [];
      });
      return { need: e.need, matches: e.matches, every, asks };
    });
    reserve = currentSteps() - before;
    chargeSteps(entries.reduce((n, e) => n + e.matches.length * (2 + 2 * Math.ceil(Math.log2(total + 1))), 0));
    const input: MatchInput = {
      rooms,
      entries: entries.map(({ need, matches, every, asks }) => ({
        need,
        matches: matches.map((r) => place[r]!).sort((a, b) => a - b),
        every,
        asks,
      })),
      text: entryAt.map((at) => text[at]!),
      halls: roomAt.map((r) => hall[r]! && claims[r]! > 0),
      spares,
    };
    return { input, roomAt, entryAt };
  });
  if (!("value" in setup) || !setup.value) return undefined;
  const { input, roomAt, entryAt } = setup.value;
  let best: readonly number[] | undefined;
  const search = withStepMeter(setup.used + reserve, () =>
    matchRooms(input, (owners) => {
      best = owners;
    }),
  );
  if (!best) return undefined;
  const owner = new Array<number>(roomAt.length).fill(-1);
  best.forEach((k, i) => {
    owner[roomAt[i]!] = k < 0 ? -1 : entryAt[k]!;
  });
  return {
    credited: creditClaims(first.entries, first.rooms, owner),
    used: ("value" in search ? search.used : search.signal.before) - reserve,
    cut: !("value" in search),
  };
}

const roomCountText = (n: number): string => `${n} ${n === 1 ? "room" : "rooms"}`;
const roomExcessText = (n: number): string => `${roomCountText(n)} too many`;

/** A `room-exists` check over the rooms {@link assignRooms} credited to this predicate
 *  (rubric §2 one-room-one-concept — a single "WC" room can't clear both a `bathroom` and
 *  a `wc` expectation). */
function checkRoomExists(
  p: Extract<Predicate, { kind: "room-exists" }>,
  assigned: readonly RoomSummary[],
): AssertionResult {
  const n = assigned.length;
  if (missRooms(p, n) === 0)
    return { predicate: p, pass: true, detail: `label: concept "${p.concept}" ok (found ${n})` };
  const want = p.max !== undefined ? `${p.min}–${p.max}` : `${p.min}`;
  const excess = n - (p.max ?? n);
  const issue =
    excess > 0
      ? `${roomExcessText(excess)} matching`
      : n === 0
        ? "no room matching"
        : `${roomCountText(p.min - n)} short for`;
  const detail = `label: ${issue} concept "${p.concept}" (needed ${want}, found ${n})`;
  return withRoomExcess({ predicate: p, pass: false, detail }, excess);
}

// Keep the exact assignment beside the assertion, like contact. Two entries with
// the same concept (or ids repeated upstairs) must not pool their net evidence.
const creditedRooms = Symbol("creditedRooms");
/** True where fewer of those rooms than the brief asks for meet the band on their net area. */
const netShort = Symbol("netShort");
type AreaOffers = ReadonlyMap<RoomSummary, Offer & { area: number; netReading: NetVerdict }>;
type AreaAssertion = AssertionResult & { [creditedRooms]?: AreaOffers; [netShort]?: boolean };

/** What each room offers a `room-area` band, judged on its exact area (RM9.1). */
function areaOffers(p: Extract<Predicate, { kind: "room-area" }>, rooms: readonly RoomSummary[]): AreaOffers {
  // Reserve one row per room for this check and one for the net evidence.
  chargeSteps(2 * rooms.length);
  const lo = p.minM2 ?? 0;
  const hi = p.maxM2 ?? INF;
  return new Map(
    rooms.map((r) => {
      const a = exactRoomArea(r);
      const netReading = netVerdict(r.net_area_m2, p.minM2, p.maxM2, a);
      return [r, { area: a, n: a >= lo && a <= hi ? 1 : 0, net: netReading === "within", netReading }];
    }),
  );
}

/** A `room-area` check over a concept's ASSIGNED rooms (rubric §2 — the same rooms its
 *  `room-exists` claimed), so an area band is measured against the rooms credited to
 *  this concept. Quote one measurement if a printed row would obscure the verdict. */
function checkRoomArea(
  p: Extract<Predicate, { kind: "room-area" }>,
  assigned: readonly RoomSummary[],
): AssertionResult {
  const lo = p.minM2 ?? 0;
  const hi = p.maxM2 ?? INF;
  const offers = areaOffers(p, assigned);
  const count = tally(assigned, offers);
  const pass = missBy(p, count) === 0;
  const detail = pass
    ? `area: concept "${p.concept}" ok (${count.n} within ${band(lo, hi)} m²)`
    : `area: only ${count.n} room(s) matching "${p.concept}" within ${band(lo, hi)} m² (needed ${p.min}) (${p.source})`;
  let reading = "";
  let net = 0;
  for (const r of assigned) {
    const offer = offers.get(r)!;
    if (offer.net) net++;
    if (
      !reading &&
      Boolean(offer.n) === pass &&
      r.area_m2 !== offer.area &&
      areaNeedsPrecision(r.area_m2, offer.area, lo, hi)
    ) {
      chargeSteps(r.id.length);
      reading = ` (room "${r.id}" measured ${offer.area} m²)`;
    }
  }
  const result = { predicate: p, pass, detail: detail + reading };
  Object.defineProperty(result, creditedRooms, { value: offers });
  const banded = p.minM2 !== undefined || p.maxM2 !== undefined;
  const short = banded && net < p.min;
  Object.defineProperty(result, netShort, { value: short });
  return result;
}

/** The openings each room offers a `room-windows` ask whose facing resolves to `letter`. A window, glazed
 *  door or roof window two rooms share is the same element in both. */
function windowOffers(
  rooms: readonly RoomSummary[],
  summary: SceneSummary,
  letter: CompassLetter | undefined,
  light: readonly StoreyLight[] | undefined,
): Offers {
  chargeSteps(rooms.length + storeysOf(summary).length);
  const assigned = new Set(rooms);
  const looks = (f: CompassLetter): boolean => letter === undefined || f === letter;
  const offers = new Map<RoomSummary, Offer>();
  storeysOf(summary).forEach((storey, k) => {
    chargeSteps(3 * storey.rooms.length + storey.windows.length);
    const lit = new Map<string, { n: number; windows: object[]; doors: object[]; roof: object[] }>();
    for (const r of storey.rooms) {
      if (!assigned.has(r)) continue;
      const o = { n: 0, windows: [], doors: [], roof: [] };
      lit.set(r.id, o);
      offers.set(r, o);
    }
    const l = light?.[k];
    if (!l) {
      // No resolved plan: `describe()`'s windows, each in the first room it touches.
      for (const w of storey.windows) if (w.room !== null && looks(w.facing)) lit.get(w.room)?.windows.push(w);
      return;
    }
    chargeSteps(l.windows.length + lit.size);
    for (const { el, rooms: touched, dark } of l.windows) {
      chargeSteps(touched.length);
      for (const o of touched) if (!dark.has(o.room) && looks(o.facing)) lit.get(o.room)?.windows.push(el);
    }
    for (const [id, o] of lit) {
      const other = l.other.get(id);
      if (!other) continue;
      chargeSteps(other.doors.length + other.roof.length);
      for (const d of other.doors) if (looks(d.facing)) o.doors.push(d.el);
      if (letter === undefined) for (const w of other.roof) o.roof.push(w);
    }
  });
  return offers;
}

/** A `room-windows` check over a concept's ASSIGNED rooms (same claim pool as
 *  `room-area`): count the plan's windows whose host room is one this concept claimed, but for one
 *  that looks from it into another room indoors, which brings no daylight (the daylight rules' answer);
 *  pass when the count is within `[min, max ?? ∞]`. A `facing` on the predicate restricts
 *  the count to windows whose wall faces that compass direction. The `facing` clause of the
 *  detail only appears when a facing is asserted.
 *
 *  A glazed door to the outside and a window in the roof over the room (`light`, the daylight
 *  rules' own answer) each count towards `min`, the roof window only when no `facing` is asked,
 *  since it looks out on no side. Neither is held against a `max` of one or more, which limits the
 *  `window`s; `max: 0` asks for a room with no window at all, so there every one counts.
 *
 *  A SYMBOLIC facing (`equator_side`, `street`, …) is resolved to its letter through the
 *  plan's own `describe().site` first, and the detail names both spellings so a reader can
 *  see the resolution. Against a plan with no `site` the assertion cannot be evaluated at
 *  all: it fails with a detail that says so, and {@link makeViolation} blames it to
 *  `E_INTENT_NO_SITE` rather than pretending the windows were counted and found wanting. */
function checkRoomWindows(
  p: Extract<Predicate, { kind: "room-windows" }>,
  summary: SceneSummary,
  assigned: readonly RoomSummary[],
  siteWithoutStreet: boolean,
  light: readonly StoreyLight[] | undefined,
): AssertionResult {
  const letter = p.facing === undefined ? undefined : facingLetter(p.facing, summary.site);
  // A `site` with no `street` (RM-D144) is declared but names no direction: said so, not "none".
  if (letter === null && siteWithoutStreet) {
    return {
      predicate: p,
      pass: false,
      detail: `windows: facing "${p.facing}" needs a \`street\` in the plan's \`site\` block — the site names none, so the direction has no value`,
      siteWithoutStreet: true,
    };
  }
  if (letter === null) {
    return {
      predicate: p,
      pass: false,
      detail: `windows: facing "${p.facing}" needs a \`site\` block — the plan declares none, so the direction has no value`,
    };
  }
  // Past the step count a storey's windows have no rooms, which is not a count of none.
  // Nothing is charged where every storey was read, so the matching keeps the steps it always had.
  if (light?.some((s) => s.stop)) {
    chargeSteps(assigned.length);
    const wanted = new Set(assigned);
    const unread = storeysOf(summary).some((s, k) => light[k]?.stop && s.rooms.some((r) => wanted.has(r)));
    if (unread) return { predicate: p, pass: false, unread: true, detail: INTENT_BUDGET };
  }
  // By element: one window, glazed door or roof window may light two rooms of the concept.
  const found = tally(assigned, windowOffers(assigned, summary, letter, light));
  const pass = missBy(p, found) === 0;
  // Too few, with a room that looks onto a porch: light comes in there, and how far is not worked out.
  if (!pass && light && found.windows + found.doors + found.roof < p.min) {
    chargeSteps(assigned.length);
    const wanted = new Set(assigned);
    const onto = (r: RoomSummary, k: number) =>
      wanted.has(r) && light[k]?.ontoPorch.get(r.id)?.some((f) => letter === undefined || f === letter);
    if (storeysOf(summary).some((s, k) => light[k]?.ontoPorch.size && s.rooms.some((r) => onto(r, k))))
      return { predicate: p, pass: false, unread: true, detail: ONTO_PORCH };
  }
  const want = p.max !== undefined ? `${p.min}–${p.max}` : `${p.min}`;
  const also = [
    ...(found.doors > 0 ? [`${found.doors} glazed door(s)`] : []),
    ...(found.roof > 0 ? [`${found.roof} roof window(s)`] : []),
  ];
  const others = also.length > 0 ? ` and ${also.join(" and ")}` : "";
  // The letter is spelled out beside a symbolic name, and the bare-letter form is
  // byte-identical to what it has always been.
  const facing =
    p.facing === undefined ? "" : p.facing === letter ? ` facing ${letter}` : ` facing ${p.facing} (${letter})`;
  const detail = pass
    ? `windows: concept "${p.concept}" ok (found ${found.windows}${others && ` window(s)${others}`}${facing})`
    : `windows: only ${found.windows} window(s)${others}${facing} in room(s) matching "${p.concept}" (needed ${want})`;
  const out: AssertionResult = { predicate: p, pass, detail };
  if (!pass && found.windows + found.doors + found.roof >= p.min)
    Object.defineProperty(out, "tooMany", { value: true, enumerable: false });
  return out;
}

/**
 * Each storey's furniture as a fixture count reads it, in {@link storeysOf}'s order: the piece's
 * family (`canonicalFixture`, so `toilet` is `wc`) and the id of the room it counts in, or `null`
 * when it stands in none. Built by {@link validateIntent} from the same resolve `describe()` read.
 */
export type StoreyPieces = readonly (readonly { family: string; room: string | null }[])[];

/** A category's family: its canonical fixture name, or the category itself outside the families. */
const familyOf = (category: string): string => canonicalFixture(category) ?? category;

/** One storey's pieces: a piece declared `in` a room of this storey counts there; any other
 *  counts in the first room, in element order, whose floor holds its footprint's centre, read off
 *  the room's own shape (`roomBox`, the ring lint's `roomOf` reads: an arc edge's curve, not
 *  its chord), never its bounding box. */
function piecesOfStorey(ir: ResolvedPlan): { family: string; room: string | null }[] {
  const rooms = ir.elements.filter((e): e is RRoom => e.kind === "room");
  const boxes = rooms.map((r) => [r.id, roomBox(r)] as const);
  const ids = new Set(rooms.map((r) => r.id));
  return ir.elements
    .filter((e): e is RFurniture => e.kind === "furniture")
    .map((f) => {
      if (f.room !== undefined && ids.has(f.room)) return { family: familyOf(f.category), room: f.room };
      const c = pieceMid(f);
      return { family: familyOf(f.category), room: boxes.find(([, box]) => pointInRoomBox(c, box))?.[0] ?? null };
    });
}

/** The plan's {@link StoreyPieces}. `resolvePlan` hits the resolve cache `describe()` filled,
 *  except for a plan with an `import`, whose link builds a new plan and so resolves once more
 *  (deterministic, and bounded like any resolve). Storey `k` is `levels[k]`, the storey
 *  `describe()`'s `levels[k]` summarises, so {@link storeysOf} lines up with it. */
const storeyPieces = (source: string, opts: DescribeOptions): StoreyPieces =>
  storeyIrs(source, opts).map(piecesOfStorey);

/** The resolved storeys {@link storeyPieces} reads, lowest first; none when the plan does not resolve. */
function storeyIrs(source: string, opts: DescribeOptions): ResolvedPlan[] {
  const { ir, levels } = resolvePlan(source, opts);
  return levels.length > 0 ? levels.map((l) => l.ir) : ir ? [ir] : [];
}

/** How many pieces of the category's family stand in each room, on its own storey. */
function pieceOffers(
  p: Extract<Predicate, { kind: "room-fixtures" }>,
  rooms: readonly RoomSummary[],
  summary: SceneSummary,
  pieces: StoreyPieces,
): Offers {
  chargeSteps(rooms.length + storeysOf(summary).length);
  const assigned = new Set(rooms);
  const family = familyOf(p.category);
  const offers = new Map<RoomSummary, Offer>();
  storeysOf(summary).forEach((storey, k) => {
    chargeSteps(3 * storey.rooms.length + (pieces[k]?.length ?? 0));
    const held = new Map<string, Offer>();
    for (const r of storey.rooms) {
      if (!assigned.has(r)) continue;
      const o = { n: 0 };
      held.set(r.id, o);
      offers.set(r, o);
    }
    for (const x of pieces[k] ?? []) {
      const o = x.family === family && x.room !== null ? held.get(x.room) : undefined;
      if (o) o.n++;
    }
  });
  return offers;
}

/** What each of `rooms` offers one ask, or undefined where no room could answer it: a direction the plan
 *  gives no value, or pieces nobody gave. */
function readOffers(
  p: RoomAsk,
  rooms: readonly RoomSummary[],
  summary: SceneSummary,
  plan: { pieces?: StoreyPieces; light?: readonly StoreyLight[] },
): Offers | undefined {
  if (p.kind === "room-area") return areaOffers(p, rooms);
  if (p.kind === "room-fixtures") return plan.pieces && pieceOffers(p, rooms, summary, plan.pieces);
  const letter = p.facing === undefined ? undefined : facingLetter(p.facing, summary.site);
  return letter === null ? undefined : windowOffers(rooms, summary, letter, plan.light);
}

/** A `room-fixtures` check over a concept's ASSIGNED rooms (same claim pool as `room-windows`):
 *  count the pieces of the category's family that stand in one of them, on each storey; pass
 *  when the count is within `[min, max ?? ∞]`. With no pieces given (a caller of
 *  {@link checkPredicates} that has no source) it fails and says it could not count. */
function checkRoomFixtures(
  p: Extract<Predicate, { kind: "room-fixtures" }>,
  summary: SceneSummary,
  assigned: readonly RoomSummary[],
  pieces: StoreyPieces | undefined,
): AssertionResult {
  if (pieces === undefined)
    return {
      predicate: p,
      pass: false,
      detail: `fixtures: "${p.category}" in room(s) matching "${p.concept}" not counted: no pieces were given`,
    };
  const found = tally(assigned, pieceOffers(p, assigned, summary, pieces));
  const count = found.n;
  const pass = missBy(p, found) === 0;
  const want = p.max === undefined ? `at least ${p.min}` : p.max === p.min ? `${p.min}` : `${p.min}–${p.max}`;
  const detail = pass
    ? `fixtures: concept "${p.concept}" ok (found ${count} "${p.category}")`
    : `fixtures: ${count} "${p.category}" in room(s) matching "${p.concept}" (needed ${want})`;
  return { predicate: p, pass, detail };
}

// ---------------------------------------------------------------------------
// Brief-bound measures (PS4.4): the gross internal area, a room's width/depth/exact size.
// ---------------------------------------------------------------------------

/** The predicate kinds that carry an {@link IntentMeasureReading}. */
type BriefMeasureKind = "gross-area" | "room-dimension" | "room-size";

/** Why each unmeasured reason leaves no value, as a clause of a detail line. */
const UNMEASURED_TEXT: Record<IntentUnmeasuredReason, string> = {
  "room-not-found": "no room on any storey has that id or label",
  "room-ambiguous": "more than one room has that id or label (bind it by an id no other room shares)",
  "room-not-rectangular": "the room is not a rectangle, so it has no single width or depth",
  "plan-unresolved": "the plan did not resolve",
  "no-closed-exterior-ring": "the plan has no closed exterior wall ring",
  "exterior-ring-subdivided": "an exterior wall divides the shell, so which side is the building is not stated",
  "nested-exterior-rings": "something is enclosed inside a courtyard ring",
  "too-much-work": "the measurement is over its counted cap",
  inconsistent: "the shell's joinery gave an inconsistent figure",
};

/** A signed residual against `[lo, hi]`: 0 inside, `v − lo` below, `v − hi` above. */
const bandResidual = (v: number, lo: number, hi: number): number => (v < lo ? v - lo : v > hi ? v - hi : 0);

/** Round to 2 decimals, as every printed figure is (`fmt2`), so a measure row and its message agree. */
const r2 = (n: number): number => roundAway(n * 100) / 100;

/** A residual as a signed number: `+200`, `−100`, `0`. */
const signedText = (n: number): string => (n > 0 ? `+${plainDigits(n)}` : n < 0 ? `−${plainDigits(-n)}` : "0");

/** A room's centreline extent when its floor IS an axis-aligned rectangle (a `size` room, or a
 *  four-vertex polygon whose every edge is axis-parallel); `null` for any other floor. Read off
 *  the floor ring itself, never the bbox of a shape that is not one. */
function rectOfRoom(r: RoomSummary): { w: number; h: number } | null {
  // A curved edge (card ARC2) makes no rectangle, whatever its written vertices are.
  if (r.floor_circle || r.floor_arcs) return null;
  const ring = r.floor_polygon;
  if (ring.length !== 4) return null;
  for (let k = 0; k < 4; k++) {
    const a = ring[k]!;
    const b = ring[(k + 1) % 4]!;
    if (a.x !== b.x && a.y !== b.y) return null;
  }
  const xs = ring.map((p) => p.x);
  const ys = ring.map((p) => p.y);
  // A short side can be the difference of much larger model coordinates.
  // Remove only arithmetic noise near a short decimal, before both checks.
  const extent = (values: number[]) => {
    const hi = maxOf(values);
    const lo = minOf(values);
    const length = decimalDifference(hi, lo);
    const short = roundAway(length * 1e6) / 1e6;
    const noise = 2 * Number.EPSILON * MODEL_RANGE_MM;
    return Math.abs(short - length) <= noise ? short : length;
  };
  const w = extent(xs);
  const h = extent(ys);
  return w > 0 && h > 0 ? { w, h } : null;
}

/** A room of the plan with the storey it stands on (`level` set only on a plan of several). */
interface StoreyRoom {
  room: RoomSummary;
  level?: number;
}

/** Every room of every storey, lowest storey first, each with its storey on a multi-storey plan.
 *  A plan with no `level` blocks is its one storey (`summary.rooms`). */
function storeyRooms(summary: SceneSummary): StoreyRoom[] {
  const levels = summary.levels ?? [];
  if (levels.length === 0) return summary.rooms.map((room) => ({ room }));
  const multi = levels.length > 1;
  return levels.flatMap((l) => l.rooms.map((room) => (multi ? { room, level: l.level } : { room })));
}

/** Each room's name as a person reads it (its quoted label, else the shared naming phrase of
 *  `src/naming.ts`), never its id; on a multi-storey plan, with its storey (`"Master" on level 2`).
 *  Built per storey from the summary, the way `taste()` builds it. */
function roomNames(rooms: readonly StoreyRoom[]): Map<RoomSummary, string> {
  const out = new Map<RoomSummary, string>();
  const byLevel = new Map<number | undefined, StoreyRoom[]>();
  for (const r of rooms) byLevel.set(r.level, [...(byLevel.get(r.level) ?? []), r]);
  for (const [level, group] of byLevel) {
    const list: NameableRoom[] = group.map(({ room: r }) => ({
      id: r.id,
      ...(r.label !== undefined ? { label: r.label } : {}),
      uses: r.uses,
      point: r.floor_circle
        ? { x: r.floor_circle.cx, y: r.floor_circle.cy }
        : r.floor_arcs
          ? polygonLabelPoint(ringWithArcs(r.floor_polygon, r.floor_arcs))
          : r.floor_polygon.length >= 3
            ? polygonLabelPoint(r.floor_polygon)
            : { x: r.bbox.x + r.bbox.w / 2, y: r.bbox.y + r.bbox.h / 2 },
      bounds: { x0: r.bbox.x, y0: r.bbox.y, x1: r.bbox.x + r.bbox.w, y1: r.bbox.y + r.bbox.h },
      size: sizeWords(rectOfRoom(r), r.area_m2 * 1_000_000),
    }));
    const naming = makeNaming(list, level);
    const where = level !== undefined ? ` on level ${level}` : "";
    for (const [i, { room: r }] of group.entries())
      out.set(r, writtenLabel(r) !== undefined ? `"${r.label}"${where}` : naming.phrase(list[i]!));
  }
  return out;
}

/** What a room-bound measure reads: the rooms of every storey and their names, each built once. */
interface RoomIndex {
  rooms: () => StoreyRoom[];
  names: () => Map<RoomSummary, string>;
}

/** The one room a selector binds, on any storey, or why there is none. Every room whose id or
 *  exact label is the selector counts, so an id naming one room and a label naming another is
 *  `room-ambiguous`, never a silent pick. */
function boundRoom(
  sel: string,
  summary: SceneSummary,
  index: RoomIndex,
): { at: StoreyRoom; rect: { w: number; h: number } | null } | { reason: IntentUnmeasuredReason } {
  if (!summary.ok) return { reason: "plan-unresolved" };
  const hits = index.rooms().filter(({ room: r }) => r.id === sel || r.label === sel);
  if (hits.length === 0) return { reason: "room-not-found" };
  if (hits.length > 1) return { reason: "room-ambiguous" };
  const at = hits[0]!;
  return { at, rect: rectOfRoom(at.room) };
}

/** A failing result for a measure that has no value. `level` names the storey when it is one
 *  storey's figure that is missing. */
function unmeasured(
  p: Extract<Predicate, { kind: BriefMeasureKind }>,
  what: string,
  unit: "mm" | "m2",
  reason: IntentUnmeasuredReason,
  level?: number,
): AssertionResult {
  const where = level !== undefined ? `level ${level}: ` : "";
  return {
    predicate: p,
    pass: false,
    detail: `${p.kind === "gross-area" ? "area" : "size"}: cannot measure ${what}: ${where}${UNMEASURED_TEXT[reason]}`,
    measure: { what, unit, reason, ...(level !== undefined ? { level } : {}) },
  };
}

/** `gross-area`: the building's gross internal area against the band. On a plan with `level`
 *  blocks it is the sum over every storey (`totals.gross_internal_area_all_levels_m2`), else the
 *  one storey's figure; the detail says which. */
function checkGrossArea(p: Extract<Predicate, { kind: "gross-area" }>, summary: SceneSummary): AssertionResult {
  const storeys = summary.levels?.length ?? 0;
  const what = storeys > 1 ? `gross internal area over ${storeys} storeys` : "gross internal area";
  if (!summary.ok) return unmeasured(p, what, "m2", "plan-unresolved");
  const t = summary.totals;
  const a = storeys > 0 ? t.gross_internal_area_all_levels_m2 : t.gross_internal_area_m2;
  if (a === undefined) {
    const missing = t.gross_internal_area_all_levels_omitted;
    const reason = (storeys > 0 ? missing?.reason : t.gross_internal_area_omitted) ?? "no-closed-exterior-ring";
    return unmeasured(p, what, "m2", reason, storeys > 1 ? missing?.level : undefined);
  }
  // The figure is printed to 0.01 m², so the residual is too.
  const residual = r2(bandResidual(a, p.minM2, p.maxM2));
  const pass = a >= p.minM2 && a <= p.maxM2;
  const detail = pass
    ? `area: ${what} ${fmt2(a)} m² within ${band(p.minM2, p.maxM2)}`
    : `area: ${what} ${fmt2(a)} m² outside ${band(p.minM2, p.maxM2)}, residual ${signedText(residual)} m² (${p.source})`;
  return { predicate: p, pass, detail, measure: { what, unit: "m2", measured: [a], residual: [residual] } };
}

/** The name a room-bound measure speaks: the bound room's, else a neutral "the room". */
const nameOfBound = (bound: ReturnType<typeof boundRoom>, index: RoomIndex): string =>
  "at" in bound ? (index.names().get(bound.at.room) ?? "the room") : "the room";

/** The storey a bound room stands on, for the measure row (multi-storey plans only). */
const levelOf = (bound: ReturnType<typeof boundRoom>): { level?: number } =>
  "at" in bound && bound.at.level !== undefined ? { level: bound.at.level } : {};

/** Resolve only after a unique rectangle has been requested. Share one budget across
 *  storeys and one reading across repeated bands on the same room. */
function spanReader(source: string, opts: DescribeOptions) {
  let resolved: ReturnType<typeof resolvePlan> | undefined;
  let used = 0;
  const scans = new Map<ResolvedPlan, ReturnType<typeof storeyClearSpans>>();
  const readings = new Map<RoomSummary, ClearReading | string>();
  return ({ room, level }: StoreyRoom): ClearReading | string => {
    const cached = readings.get(room);
    if (cached !== undefined) return cached;
    resolved ??= resolvePlan(source, opts);
    const plan = resolved;
    const result = withStepMeter(used, () => {
      chargeSteps(1 + plan.levels.length);
      const ir = level === undefined ? plan.ir : plan.levels.find((l) => l.level === level)?.ir;
      if (!ir) return "the storey could not be resolved";
      chargeSteps(ir.elements.length);
      const r = ir.elements.find((e): e is RRoom => e.kind === "room" && e.id === room.id);
      if (!r) return "the room could not be resolved";
      let scan = scans.get(ir);
      if (!scan) {
        scan = storeyClearSpans(ir);
        scans.set(ir, scan);
      }
      return scan(r);
    });
    used = result.used;
    const reading = "signal" in result ? UNMEASURED_TEXT["too-much-work"] : result.value;
    readings.set(room, reading);
    return reading;
  };
}

/** A centreline dimension or the shorter clear span against its own band. */
function checkRoomDimension(
  p: Extract<Predicate, { kind: "room-dimension" }>,
  summary: SceneSummary,
  index: RoomIndex,
  readSpan?: ReturnType<typeof spanReader>,
): AssertionResult {
  const bound = boundRoom(p.room, summary, index);
  const clear = p.axis === "clear-span";
  const what = `${nameOfBound(bound, index)} ${clear ? "clear span" : p.axis}`;
  if ("reason" in bound) return unmeasured(p, what, "mm", bound.reason);
  if (!bound.rect) return unmeasured(p, what, "mm", "room-not-rectangular", levelOf(bound).level);
  const value = p.directional
    ? "clearSpanMm measures the shorter span only and takes no direction"
    : clear
      ? (readSpan?.(bound.at) ?? "a summary alone has no resolved wall scan")
      : p.axis === "width"
        ? bound.rect.w
        : bound.rect.h;
  if (typeof value === "string") {
    return {
      predicate: p,
      pass: false,
      detail: `size: cannot measure ${what}: ${value}`,
      measure: { what, unit: "mm", clearSpanIssue: value, ...levelOf(bound) },
    };
  }
  const lo = p.minMm ?? 0;
  const hi = p.maxMm ?? INF;
  const v = typeof value === "number" ? value : value.measured;
  const delta = spanResidual(value, lo, hi);
  const pass = typeof value === "number" ? v >= lo && v <= hi : lo <= hi && delta === 0;
  // Preserve the usual hundredths unless they hide a miss or change the verdict.
  const precise = clear || (r2(v) >= lo && r2(v) <= hi) !== pass || (!pass && r2(delta) === 0);
  const measured = precise ? v : r2(v);
  const residual = precise ? delta : r2(delta);
  // At a tie the separately rounded measurement can equal the missed bound.
  const showRaw =
    typeof value !== "number" && !pass && delta !== 0 && value.raw !== v && spanResidual(v, lo, hi) !== delta;
  const reading = clear
    ? `${plainDigits(showRaw ? value.raw : v)} mm between wall faces`
    : `${plainDigits(measured)} mm on centrelines`;
  const miss = clear
    ? residual === 0
      ? "a bound that is not a number"
      : `${plainDigits(Math.abs(residual))} mm ${residual < 0 ? "short" : "over"}${showRaw ? " after rounding" : ""}`
    : `residual ${signedText(residual)} mm`;
  const detail = pass
    ? `size: ${what} ${reading} within ${band(lo, hi)} mm`
    : `size: ${what} ${reading} outside ${band(lo, hi)} mm, ${miss} (${p.source})`;
  return {
    predicate: p,
    pass,
    detail,
    measure: { what, unit: "mm", measured: [measured], residual: [residual], ...levelOf(bound) },
  };
}

/** `room-size`: one room's centreline `w × h`, in the orientation that fits best, within the
 *  tolerance on both axes. A tie keeps the orientation as written. */
function checkRoomSize(
  p: Extract<Predicate, { kind: "room-size" }>,
  summary: SceneSummary,
  index: RoomIndex,
): AssertionResult {
  const bound = boundRoom(p.room, summary, index);
  const what = `${nameOfBound(bound, index)} size`;
  if ("reason" in bound) return unmeasured(p, what, "mm", bound.reason);
  if (!bound.rect) return unmeasured(p, what, "mm", "room-not-rectangular", levelOf(bound).level);
  const { w, h } = bound.rect;
  const residuals = (x: number, y: number) => [decimalDifference(x, p.w), decimalDifference(y, p.h)];
  const asWritten = residuals(w, h);
  const turned = residuals(h, w);
  const worst = (r: number[]): number => Math.max(Math.abs(r[0]!), Math.abs(r[1]!));
  const isTurned = worst(turned) < worst(asWritten);
  const delta = isTurned ? turned : asWritten;
  const pass = worst(delta) <= p.toleranceMm;
  const precise =
    [p.w, p.h, p.toleranceMm].some((n) => r2(n) !== n) ||
    delta.some((n) => n !== 0 && r2(n) === 0) ||
    worst(delta.map(r2)) <= p.toleranceMm !== pass;
  const show = (v: number) => (precise ? v : r2(v));
  const residual = delta.map(show);
  const measured = (isTurned ? [h, w] : [w, h]).map(show);
  const tol = p.toleranceMm > 0 ? ` ± ${plainDigits(p.toleranceMm)}` : "";
  const turnedNote = isTurned ? " (turned)" : "";
  const got = `${plainDigits(show(w))} × ${plainDigits(show(h))} mm on centrelines`;
  const want = `${plainDigits(p.w)} × ${plainDigits(p.h)}${tol} mm`;
  const detail = pass
    ? `size: ${what} ${got} matches ${want}${turnedNote}`
    : `size: ${what} ${got}, wanted ${want}${turnedNote}, residual ${signedText(residual[0]!)} × ${signedText(residual[1]!)} mm (${p.source})`;
  return {
    predicate: p,
    pass,
    detail,
    measure: {
      what,
      unit: "mm",
      measured,
      residual,
      ...(isTurned ? { turned: true as const } : {}),
      ...levelOf(bound),
    },
  };
}

/**
 * Check every predicate against a plan summary. `room-exists`/`room-area`/`room-windows`
 * are resolved over a one-room-one-concept assignment (rubric §2) computed by
 * {@link assignRooms} and then, by what each room offers, by {@link matchedRooms}. Neither the brief's
 * order nor the source's chooses it. (With a summary alone the room a shared window counts for is the first
 * one it touches in source order.) Without `pieces` no `room-fixtures` check can pass, so none steers it.
 * `adjacent` deliberately matches over ALL rooms (rubric §4 — required-edge subset
 * semantics); `total-area`/`room-count` are plan-wide. On a plan with `level` blocks all of
 * these read every storey ({@link storeysOf}), so a summary's `levels[]` outranks its
 * top-level `rooms`, `windows`, `totals` and `input_graph`.
 *
 * With a summary alone, `room-windows` counts `describe().windows` in the one room each names
 * (`windows[].room`): no glazed door, no roof window, and a window two rooms share only for the first
 * of them. {@link validateIntent} has the source, and counts what lights each room as `lint` does. The
 * eval judge (`eval/run.ts`) scores through this function, so its reading is fixed: changing it is a
 * {@link JUDGE_VERSION} decision.
 */
export function checkPredicates(
  preds: Predicate[],
  summary: SceneSummary,
  plan: { siteWithoutStreet?: boolean; pieces?: StoreyPieces } = {},
): AssertionResult[] {
  return checkWithPlan(preds, summary, plan);
}

const ONTO_PORCH =
  "windows: not measured: a window or glazed door looks onto a room with an open side, and how far daylight reaches there is not worked out";
const INTENT_BUDGET = "not measured: the intent check reached its step budget";
const UNRESOLVED_ACCESS = "not measured: the plan did not resolve";

function checkWithPlan(
  preds: Predicate[],
  summary: SceneSummary,
  plan: {
    siteWithoutStreet?: boolean;
    pieces?: StoreyPieces;
    light?: readonly StoreyLight[];
    readSpan?: ReturnType<typeof spanReader>;
  },
): AssertionResult[] {
  let used = 0;
  const read = <T>(fn: () => T): T | undefined => {
    const check = withStepMeter(used, fn);
    // A refused charge did no work. Keep the remaining steps for other checks.
    used = "value" in check ? check.used : check.signal.before;
    return "value" in check ? check.value : undefined;
  };
  // Built only when a room-bound measure asks for one.
  let rooms: StoreyRoom[] | undefined;
  let names: Map<RoomSummary, string> | undefined;
  const index: RoomIndex = {
    rooms: () => (rooms ??= storeyRooms(summary)),
    names: () => (names ??= roomNames(index.rooms())),
  };
  const unavailable = (p: Predicate): AssertionResult => ({
    predicate: p,
    pass: false,
    unread: true,
    detail: INTENT_BUDGET,
  });
  // Read independent checks, including the policy B count, before matching.
  let needsRooms = false;
  if (!read(() => tryChargeSteps(2 * preds.length))) return preds.map(unavailable);
  const independent = preds.map<AssertionResult | undefined>((p) => {
    if (!summary.ok && (p.kind === "adjacent" || p.kind === "reachable"))
      return { predicate: p, pass: false, unread: true, detail: UNRESOLVED_ACCESS };
    if (p.kind === "room-exists" || isRoomAsk(p)) {
      // An unresolved room list is not a measured zero, even for a maximum-only brief.
      if (!summary.ok)
        return { predicate: p, pass: false, unread: true, detail: "cannot check rooms: the plan did not resolve" };
      if (p.kind === "room-exists") needsRooms = true;
      return undefined;
    }
    return (
      read(() => {
        if (p.kind === "gross-area") return checkGrossArea(p, summary);
        if (p.kind === "room-dimension") return checkRoomDimension(p, summary, index, plan.readSpan);
        if (p.kind === "room-size") return checkRoomSize(p, summary, index);
        return checkOne(p, summary);
      }) ?? unavailable(p)
    );
  });
  /** The checks counted over credited rooms. */
  const counted = (credited: Credited): (AssertionResult | undefined)[] =>
    preds.map((p, i) => {
      if (independent[i]) return undefined;
      return read(() => {
        if (p.kind === "room-exists") return checkRoomExists(p, credited.get(i) ?? []);
        if (!isRoomAsk(p)) return unavailable(p);
        // An ask with no `room-exists` before it reads every room of its concept (defensive:
        // compileIntent always emits one).
        const assigned = credited.get(i) ?? roomsMatchingConcept(p.concept, allRooms(summary));
        if (p.kind === "room-area") return checkRoomArea(p, assigned);
        if (p.kind === "room-windows")
          return checkRoomWindows(p, summary, assigned, plan.siteWithoutStreet === true, plan.light);
        return checkRoomFixtures(p, summary, assigned, plan.pieces);
      });
    });
  const left = MAX_EVAL_STEPS - used;
  const first = needsRooms ? read(() => assignRooms(preds, summary)) : undefined;
  let checked = first || !needsRooms ? counted(first?.credited ?? new Map()) : [];
  // The first assignment's verdicts are in hand. Where they took at most half of the steps left, the other
  // half goes to the better matching: a fixed share, so where that stops does not depend on the brief's order.
  const share = Math.floor(left / 2);
  if (first && MAX_EVAL_STEPS - used >= left - share) {
    const count = independent.find((r) => r?.predicate.kind === "room-count");
    const matched = matchedRooms(first, summary, plan, count, share);
    if (matched) {
      used = matched.used;
      const again = counted(matched.credited);
      const misses = (rs: typeof again): number => rs.filter((r, i) => !independent[i] && !r?.pass).length;
      // A miss, a pass, or a pass with every area band met on the net area too, as `intentScope` reads it.
      const rank = (rs: typeof again): number =>
        misses(rs) > 0 ? 0 : rs.some((r: AreaAssertion | undefined) => r?.[netShort]) ? 1 : 2;
      // No bounded search finds every best assignment, so what the first one shows is never taken back. One
      // cut short may not have come as far as the first either.
      const whole = again.every((r, i) => r || independent[i]);
      if (whole && rank(again) >= rank(checked) && !(matched.cut && misses(again) > misses(checked))) checked = again;
    }
  }
  return preds.map((p, i) => independent[i] ?? checked[i] ?? unavailable(p));
}

/** Fraction of a group of results that passed, or `null` when the group is empty. */
const frac = (rs: AssertionResult[]): number | null =>
  rs.length === 0 ? null : rs.filter((r) => r.pass).length / rs.length;

/** Project the four scored dimensions from a checked predicate list. `rooms`/`labels`
 *  default to a full 1 when the brief pins neither (nothing to penalize). `room-windows`
 *  joins the `labels` fraction — it is an existence/count-family claim, and (like every
 *  new-kind predicate) it is unused by the current corpus, so the projection is unchanged
 *  for the six lifted kinds. */
export function projectSubscores(results: AssertionResult[]): Subscores {
  const of = (k: Predicate["kind"]): AssertionResult[] => results.filter((r) => r.predicate.kind === k);

  const roomCount = of("room-count")[0];
  const labelRs = [...of("room-exists"), ...of("room-windows"), ...of("room-fixtures")];
  const areaRs = [
    ...of("room-area"),
    ...of("total-area"),
    ...of("gross-area"),
    ...of("room-dimension"),
    ...of("room-size"),
  ];
  const adjRs = [...of("adjacent"), ...of("reachable")];

  return {
    rooms: roomCount?.unread ? 0 : (roomCount?.score ?? 1),
    labels: frac(labelRs) ?? 1,
    area: frac(areaRs),
    adjacency: frac(adjRs),
  };
}

// ---------------------------------------------------------------------------
// validateIntent — the author-time entry point (describe → compile → check → blame).
// ---------------------------------------------------------------------------

/** Strip the dimension prefix (`rooms:`/`label:`/`area:`/…) from an assertion detail so
 *  it reads as a bare measured fact inside a blame message. */
const DIMENSION_PREFIX = /^(?:rooms|label|area|adjacency|reachable|windows|fixtures|size): /;
const factOf = (detail: string): string => detail.replace(DIMENSION_PREFIX, "");

// diag returns its first argument as code, but Diagnostic types that field as
// optional string. Narrow both sides here so even a catalogued non-intent code
// is rejected, and project only the two fields an IntentViolation carries.
const diag = catalogDiag as (
  code: IntentCode & Parameters<typeof catalogDiag>[0],
  message: string,
) => Diagnostic & { code: IntentCode };

function makeViolation(a: AssertionResult, path: string, summary: SceneSummary): IntentViolation {
  const { code, message } = blame(a, `intent ${path}: ${factOf(a.detail)}`, summary);
  const { predicate } = a;
  return { code, message, gate: predicate.gate, predicate };
}

/** Blame a failed assertion. With no modeled entrance, reachability fails for
 *  a different reason from a room cut off inside a plan with an entrance. */
function blame(a: AssertionResult, message: string, summary: SceneSummary): ReturnType<typeof diag> {
  const { predicate } = a;
  if (a.unread) return diag("E_INTENT_UNMEASURED", message);
  switch (predicate.kind) {
    case "room-count":
      return diag("E_INTENT_ROOM_COUNT", message);
    case "room-exists":
      return diag("E_INTENT_ROOM_MISSING", message);
    case "room-area":
      return diag("E_INTENT_ROOM_AREA", message);
    case "total-area":
      return diag("E_INTENT_TOTAL_AREA", message);
    case "adjacent":
      return diag("E_INTENT_NOT_ADJACENT", message);
    case "room-windows":
      // Split by cause, like `reachable` below: a SYMBOLIC facing against a plan with no
      // `site` is an unanswerable question (`E_INTENT_NO_SITE`), not a window that was
      // counted and found missing.
      return predicate.facing !== undefined && facingLetter(predicate.facing, summary.site) === null
        ? diag("E_INTENT_NO_SITE", message)
        : diag("E_INTENT_NO_WINDOW", message);
    case "room-fixtures":
      return diag("E_INTENT_FIXTURE_COUNT", message);
    case "reachable":
      return hasEntrance(summary) ? diag("E_INTENT_UNREACHABLE", message) : diag("E_INTENT_NO_DOOR", message);
    case "gross-area":
    case "room-dimension":
    case "room-size":
      // Split by cause, like `room-windows`: a measure with no value is an unanswerable
      // question (`E_INTENT_UNMEASURED`), not a size that was read and found wrong.
      if (a.measure?.reason !== undefined || a.measure?.clearSpanIssue !== undefined)
        return diag("E_INTENT_UNMEASURED", message);
      return predicate.kind === "gross-area"
        ? diag("E_INTENT_GROSS_AREA", message)
        : diag("E_INTENT_ROOM_DIMENSION", message);
  }
}

/*
 * Measurements, residuals and `E_INTENT_INFEASIBLE` arithmetic share the decimal numbers
 * as written: each operand is its shortest round-trip decimal (`plainDigits`, the lossless printer
 * of `src/num-format.ts`), and products and sums are taken on those digits as scaled integers, so
 * `3 × 12.006` prints `36.018` (never `36.02`, never `36.018000000000004`) and the sum a message
 * states is the sum of the operands it shows. No epsilon extends a tolerance or band.
 */

const decAbs = (a: Dec): Dec => (a.units < 0n ? { ...a, units: -a.units } : a);

/** An exact decimal printed in full, trailing zeros dropped: `36.018`, `40`, `0.5`. */
function decText(d: Dec): string {
  if (d.scale === 0) return d.units.toString();
  const digits = d.units.toString().padStart(d.scale + 1, "0");
  const whole = digits.slice(0, digits.length - d.scale);
  const frac = digits.slice(digits.length - d.scale).replace(/0+$/, "");
  return frac === "" ? whole : `${whole}.${frac}`;
}

function decimalDifference(a: number, b: number): number {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return a - b;
  const diff = decSub(decOf(a), decOf(b));
  return (diff.units < 0n ? -1 : 1) * Number(decText(decAbs(diff)));
}

/** Preserve even a half-lattice miss without printing floating-point subtraction noise. */
function spanResidual(reading: number | ClearReading, lo: number, hi: number): number {
  const value = typeof reading === "number" ? reading : reading.raw;
  if (value >= lo && value <= hi) return 0;
  const bound = value < lo ? lo : value > hi ? hi : NaN;
  // A caller that skips `intentFromJson` can pass a bound that is no number.
  if (!Number.isFinite(bound)) return bandResidual(value, lo, hi);
  // A library caller may also supply a finite bound outside the model range.
  if (typeof reading !== "number" && Math.abs(bound) <= MODEL_RANGE_MM) return reading.margin(bound);
  return decimalDifference(value, bound);
}

/** One summand of a capacity proof, as a person reads it: `3 "bedroom" × at least 12 m² = 36 m²`. */
function demandTermText(t: NonNullable<InfeasibilityProof["demand"]>["terms"][number]): string {
  const what = t.concept === undefined ? "rooms" : `"${t.concept}"`;
  return `${decText(decOf(t.rooms))} ${what} × at least ${decText(decOf(t.m2))} m² = ${decText(decMul(decOf(t.rooms), decOf(t.m2)))} m²`;
}

/** A proof's arithmetic, every number printed exactly ({@link decText}). */
function proofArithmetic(proof: InfeasibilityProof): string {
  const d = proof.demand;
  if (d) {
    const sum = d.terms.reduce<Dec>((n, t) => decAdd(n, decMul(decOf(t.rooms), decOf(t.m2))), { units: 0n, scale: 0 });
    const total = d.terms.length > 1 ? ` = ${decText(sum)} m²` : "";
    return `${d.terms.map(demandTermText).join(" + ")}${total} of rooms, above the total floor area of at most ${decText(decOf(d.ceiling.m2))} m² (${d.ceiling.id})`;
  }
  const b = proof.bounds;
  if (b) {
    return `a floor of ${decText(decOf(b.floor.m2))} m² (${b.floor.id}) sits above a ceiling of ${decText(decOf(b.ceiling.m2))} m² (${b.ceiling.id})`;
  }
  return proof.reason;
}

/**
 * The `E_INTENT_INFEASIBLE` violation for the first proof {@link proveInfeasible} derives from the
 * contract, or `undefined` when it derives none. The message states the arithmetic; nothing is
 * solved and no plan is read. Its predicate is the one the conflict is judged against: the
 * ceiling's for a capacity proof, else the first conflicting predicate.
 */
function infeasibleViolation(
  proof: InfeasibilityProof | undefined,
  predicates: readonly Predicate[],
  paths: readonly string[],
): IntentViolation | undefined {
  if (proof === undefined) return undefined;
  const anchor = proof.demand?.ceiling.id;
  let at = anchor === undefined ? -1 : paths.indexOf(anchor);
  if (at < 0) at = paths.findIndex((p) => proof.conflicts.includes(p));
  const predicate = predicates[at];
  if (predicate === undefined) return undefined;
  const terms = proof.demand?.terms;
  const assumption =
    terms && (terms.length > 1 || terms[0]!.rooms > 1) ? `non-overlapping rooms${entryQualifier(terms.length)}` : "";
  const { code, message } = diag(
    "E_INTENT_INFEASIBLE",
    `intent ${proof.conflicts.join(" + ")}: no plan${assumption ? ` with ${assumption}` : ""} can meet these numbers together: ${proofArithmetic(proof)}`,
  );
  const violation = { code, message, gate: true, predicate, conflicts: proof.conflicts };
  if (assumption) Object.defineProperty(violation, "floorAssumption", { value: assumption });
  return violation;
}

/**
 * Check a brief's {@link Intent} against ArchLang `source`. Compiles the intent to
 * predicates, evaluates them over `describe(source)`'s facts, and returns the passes,
 * subscores, and catalogued violations. If the plan does not resolve, its room count,
 * room-based checks, total area, adjacency and reachability are unmeasured.
 * `diagnostics` carries the compile errors.
 *
 * `ok` is true when the plan compiled AND no GATING assertion failed (advisory
 * adjacency/reachability misses are listed and scored but never clear `ok`).
 *
 * The contract itself is checked with the plan's overlap policy ({@link proveInfeasible} over
 * {@link intentRequirements}): when its numbers provably cannot all hold, one
 * `E_INTENT_INFEASIBLE` violation, whose message states the arithmetic, leads `violations`. The
 * band misses it causes are still listed after it, and `satisfied`, `total`, `subscores` and
 * `ok` are what the assertions alone give (a contract no plan can meet already fails `ok`).
 */
export function validateIntent(source: string, intent: Intent, opts: DescribeOptions = {}): IntentCheckResult {
  opts = checkedOptions(opts);
  const { predicates, paths } = compileWithPaths(intent);
  const summary = describe(source, opts);
  // Use the same overlap signal as the total-area gate. A shared floor
  // invalidates additive capacity proofs even when its union cannot be read.
  const proof = withStepMeter(0, () => {
    chargeSteps(summary.diagnostics.length + 3 * (intent.roomsInclude?.length ?? 0) + 2);
    const shared = summary.diagnostics.some((d) => d.code === "W_ROOM_OVERLAP");
    return proveInfeasible(intentRequirements(intent), shared)[0];
  });
  const infeasible = infeasibleViolation("value" in proof ? proof.value : undefined, predicates, paths);
  // A `site` with no `street` (RM-D144) names no direction, which its own wording says; read off the
  // memoised parse `describe()` just used.
  const siteWithoutStreet = parse(source).plan?.siteWithoutStreet !== undefined;
  // Pieces are read only when the intent counts them, from the same memoised resolve.
  const pieces = predicates.some((p) => p.kind === "room-fixtures") ? storeyPieces(source, opts) : undefined;
  // What lights a room besides its windows, likewise, at the tolerance `describe()` gave them rooms by.
  const light = predicates.some((p) => p.kind === "room-windows")
    ? meteredBuildingLight(storeyIrs(source, opts), opts.adjacencyTolMm ?? DEFAULT_TOL)
    : undefined;
  // An unmet adjacency carries what its rooms share (AF30), a door tried in the plan only where they
  // share a wall, at most MAX_ADJACENCY_DOOR_TRIALS trials a call.
  let trials = 0;
  let tp: TrialPlan | undefined;
  const tryDoor = (statement: string, level: number | undefined) => {
    if (trials++ >= MAX_ADJACENCY_DOOR_TRIALS) return undefined;
    tp ??= trialPlanOf(source, opts);
    return trialDoor(source, statement, level, tp, summary.diagnostics);
  };
  const tol = opts.adjacencyTolMm ?? DEFAULT_TOL;
  const assertions = checkWithPlan(predicates, summary, {
    ...(siteWithoutStreet ? { siteWithoutStreet } : {}),
    ...(pieces ? { pieces } : {}),
    ...(light ? { light } : {}),
    ...(predicates.some((p) => p.kind === "room-dimension" && p.axis === "clear-span")
      ? { readSpan: spanReader(source, opts) }
      : {}),
  }).map((a) =>
    !summary.ok || a.pass || a.detail === INTENT_BUDGET || a.predicate.kind !== "adjacent"
      ? a
      : withContact(a, adjacencyContact(a.predicate.a, a.predicate.b, summary, tol, tryDoor)),
  );
  const subscores = projectSubscores(assertions);

  const violations: IntentViolation[] = infeasible ? [infeasible] : [];
  assertions.forEach((a, i) => {
    if (!a.pass) violations.push(makeViolation(a, paths[i] ?? "", summary));
  });

  const ok = summary.ok && assertions.every((a) => !(a.predicate.gate && !a.pass));
  const satisfied = assertions.filter((a) => a.pass).length;
  const measures: IntentMeasure[] = [];
  assertions.forEach((a, i) => {
    if (a.measure) measures.push({ path: paths[i] ?? "", ...a.measure, pass: a.pass });
  });

  return {
    ok,
    satisfied,
    total: assertions.length,
    violations,
    subscores,
    assertions,
    diagnostics: summary.diagnostics,
    ...(measures.length > 0 ? { measures } : {}),
  };
}

// ---------------------------------------------------------------------------
// feedbackForResult — advisory, per-violation correction prompts (ADR 0005).
// ---------------------------------------------------------------------------

/** One correction prompt for a single violation. `result` supplies the measured fact
 *  (matched to its assertion by predicate identity). Pure; exhaustive over the codes. */
function feedbackForViolation(v: IntentViolation, result: IntentCheckResult): string {
  const p = v.predicate;
  const a = result.assertions.find((x) => x.predicate === p);
  const fact = a ? factOf(a.detail) : "";
  switch (v.code) {
    case "E_INTENT_INFEASIBLE":
      return (
        `Relax one of: ${(v.conflicts ?? []).join(", ")}. These numbers cannot all hold` +
        `${v.floorAssumption ? ` for ${v.floorAssumption}` : ""}. Ask the brief's author which limit can change.`
      );
    case "E_INTENT_ROOM_MISSING": {
      if (a?.excessRooms && p.kind === "room-exists") return `${fact}. Reduce the matching count to ${p.max}.`;
      if (p.kind === "room-exists" && p.min > 1)
        return `Add enough rooms matching "${p.concept}" to reach ${p.min} (${fact}).`;
      const concept = p.kind === "room-exists" ? p.concept : "";
      return `Add a room for "${concept}" — a \`room\` whose label, \`uses\`, or type matches the concept (${fact}).`;
    }
    case "E_INTENT_ROOM_COUNT":
      if (a?.excessRooms && p.kind === "room-count") {
        const minimum = result.assertions.reduce(
          (n, { predicate: q }) => n + (q.kind === "room-exists" ? q.min : 0),
          0,
        );
        if (minimum > p.exact)
          return `${roomExcessText(a.excessRooms)} (${fact}). The required rooms exceed the total. Raise "rooms" or lower the required counts in "roomsInclude".`;
        return (
          `${roomExcessText(a.excessRooms)} (${fact}). Reduce the count to ${p.exact} plus any allowed circulation rooms. ` +
          "You can keep up to one extra hall or corridor per storey beyond those requested (policy B)."
        );
      }
      return `Room count is off (${fact}). Add or remove rooms to hit the target; one extra circulation room (a hall/corridor) is allowed (policy B).`;
    case "E_INTENT_ROOM_AREA": {
      const concept = p.kind === "room-area" ? p.concept : "";
      return `Resize the "${concept}" room(s) so their floor area falls in the target band (${fact}).`;
    }
    case "E_INTENT_TOTAL_AREA":
      return `Adjust room sizes so the total floor area lands in the target band (${fact}).`;
    case "E_INTENT_NOT_ADJACENT": {
      const a2 = p.kind === "adjacent" ? p.a : "";
      const b2 = p.kind === "adjacent" ? p.b : "";
      return adjacencyFeedback(a2, b2, a?.contact, fact);
    }
    case "E_INTENT_NO_DOOR":
      return `Add an exterior entrance — a \`door\` on a perimeter wall — so the plan is enterable (${fact}).`;
    case "E_INTENT_UNREACHABLE":
      if (a?.cutOffStorey)
        return `Give each cut-off storey an exterior door or a stair, lift or escalator from a reachable room, then add interior doors as needed (${fact}).`;
      return `Add interior doors to connect the unreachable room(s) to the rest of the plan (${fact}).`;
    case "E_INTENT_NO_WINDOW": {
      const concept = p.kind === "room-windows" ? p.concept : "";
      const facing = p.kind === "room-windows" && p.facing !== undefined ? ` facing ${p.facing}` : "";
      if (a?.tooMany)
        return p.kind === "room-windows" && p.max === 0
          ? `Remove every window${facing} of the "${concept}" room, a \`glazed_sliding\` door to the outside${facing === "" ? " and a `roof_window` over it" : ""} included, or put a solid door in its place (${fact}).`
          : `Remove windows${facing} from the "${concept}" room, or merge two into a wider one, until the count is within the brief's (${fact}).`;
      return `Add a window${facing} to the "${concept}" room — e.g. \`window on <wall> at <pos> width 900\` (${fact}).`;
    }
    case "E_INTENT_FIXTURE_COUNT": {
      const concept = p.kind === "room-fixtures" ? p.concept : "";
      const category = p.kind === "room-fixtures" ? p.category : "";
      return `Add or remove \`furniture ${category}\` pieces in the "${concept}" room(s) to match the brief's count (${fact}).`;
    }
    case "E_INTENT_NO_SITE": {
      const facing = p.kind === "room-windows" && p.facing !== undefined ? p.facing : "";
      if (a?.siteWithoutStreet)
        return (
          `Name the street in the plan's \`site\` block so "${facing}" has a direction — add \`street north|south|east|west\` ` +
          `inside the block it already has, or assert a plain compass letter instead (${fact}).`
        );
      return (
        `Declare the plan's site so "${facing}" has a direction — add \`site { street north|south|east|west }\` ` +
        `(and \`hemisphere south\` below the equator), or assert a plain compass letter instead (${fact}).`
      );
    }
    case "E_INTENT_GROSS_AREA":
      return `Grow or shrink the shell so the floor inside the exterior walls' inner faces lands in the brief's band; the partitions inside it do not change this figure (${fact}).`;
    case "E_INTENT_ROOM_DIMENSION":
      if (p.kind === "room-dimension" && p.axis === "clear-span")
        return `Adjust the wall faces to meet the brief's shorter clear span (${fact}).`;
      return `Resize that room's \`size\` (on centrelines) to the dimension the brief states; every other number may flex around it (${fact}).`;
    case "E_INTENT_UNMEASURED":
      if (a?.detail === INTENT_BUDGET) return fact;
      if (a?.detail === UNRESOLVED_ACCESS)
        return `Resolve the plan errors before checking ${p.kind === "adjacent" ? "adjacency" : "reachability"} (${fact}).`;
      if (p.kind === "room-count") return `Resolve the plan errors before counting rooms (${fact}).`;
      if (p.kind === "room-exists" || isRoomAsk(p)) return `Resolve the plan errors before checking rooms (${fact}).`;
      if (p.kind === "total-area") return `Resolve the plan errors before checking the total floor area (${fact}).`;
      if (p.kind === "reachable" || p.kind === "adjacent")
        return `Draw the walls that come out as fewer, longer segments, or delete those already gone, and check again (${fact}).`;
      if (p.kind === "room-dimension" && p.directional) return fact;
      if (p.kind === "room-dimension" && p.axis === "clear-span")
        return `Bind one rectangular room with spanning walls on all four sides and no skipped segments (${fact}).`;
      return (
        `The plan has no value for this brief-bound measure (${fact}). Bind a room by its id or a unique label, ` +
        `give it a rectangular \`size\`, or close the shell with one \`exterior\` wall ring (\`walls from rooms\` derives one).`
      );
  }
}

/**
 * The correction prompt for an unmet `adjacency` edge (AF30): who is involved, what holds today
 * and the next step, from {@link AdjacencyContact}. A concrete door statement requires
 * a shared wall and a successful trial. Where point contact is unknown, a conditional
 * example leaves the wall and position for the author to check. Advisory only.
 */
function adjacencyFeedback(a: string, b: string, contact: AdjacencyContact | undefined, fact: string): string {
  const on = (c: { level?: number }): string => (c.level !== undefined ? ` on level ${c.level}` : "");
  if (!contact || contact.kind === "unknown")
    return contact?.reason === "budget"
      ? `Whether "${a}" and "${b}" share a wall was not measured (the storey's adjacency reached its step budget); if they do, add a \`door between\` them (${fact}).`
      : `Add a room for each of "${a}" and "${b}" first, placed so the two share a wall, then a \`door between\` them (${fact}).`;
  const who = `"${a}" (${contact.a}) and "${b}" (${contact.b})`;
  if (contact.kind === "shared-wall") {
    if (contact.door) return `${who} share a wall${on(contact)} with no door: add \`${contact.door}\` (${fact}).`;
    if (contact.refused)
      return `${who} share a wall${on(contact)} with no door, but a centred 800 mm \`door between\` them is refused there (${contact.refused}); place one on that wall with \`door on <wall> at <pos> width <mm>\` or \`door at (x,y) width <mm>\` (${fact}).`;
    return `${who} share a wall${on(contact)} with no door: add a \`door between\` them, and compile to check it stands (${fact}).`;
  }
  const touch =
    contact.touch === "corner" ? " (they meet only at a corner" : contact.touch === "none" ? " (they do not touch" : "";
  const via =
    contact.via.length > 0 ? `${touch ? "; " : " ("}today a door joins each to ${contact.via.join(", ")}` : "";
  const paren = touch || via ? `${touch}${via})` : "";
  if (contact.touch === "unmeasured")
    return (
      `${who} have no measured shared wall${on(contact)}${paren}. Contact at a point was not measured. ` +
      `If they meet on a wall, try \`door at (x,y) width <mm>\` there and check the connection (${fact}).`
    );
  return (
    `${who} share no wall${on(contact)}${paren}, so no door can join them directly. ` +
    `Move or resize one so the two share a wall, then add a \`door between\` them; or, if the brief accepts the way${contact.via.length > 0 ? ` through ${contact.via.join(", ")}` : " between them"}, leave the plan as it is (${fact}).`
  );
}

/** A deterministic, actionable correction prompt per violation (advisory data, ADR
 *  0005 — never auto-applied). One string per violation, in violation order. Each names
 *  the measured fact so the author sees current-vs-target without re-running the tool. */
export function feedbackForResult(result: IntentCheckResult): string[] {
  return result.violations.map((v) => feedbackForViolation(v, result));
}

// ---------------------------------------------------------------------------
// intentFromJson — validate an untrusted Intent shape (zero-dep, pathed errors).
// ---------------------------------------------------------------------------

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isInt = (v: unknown): v is number => isNum(v) && Number.isInteger(v);
const isStr = (v: unknown): v is string => typeof v === "string";

/** Accumulates pathed shape errors while walking an untrusted Intent value. */
class IntentErrors {
  readonly errors: string[] = [];
  push(path: string, msg: string): void {
    this.errors.push(`${path || "/"}: ${msg}`);
  }
  ok(): boolean {
    return this.errors.length === 0;
  }
}

/** Validate an optional `{ min?, max? }` band of a given number kind, enforcing min ≤ max
 *  and (when `requireOne`) at least one bound + a `source` string. Unknown keys error. */
function checkBand(
  v: unknown,
  path: string,
  errs: IntentErrors,
  opts: { integer: boolean; requireSource: boolean; requireOne: boolean; extraKeys?: string[] },
): void {
  if (!isObj(v)) {
    errs.push(path, "expected an object");
    return;
  }
  const allowed = new Set(["min", "max", ...(opts.requireSource ? ["source"] : []), ...(opts.extraKeys ?? [])]);
  for (const k of Object.keys(v)) {
    if (allowed.has(k)) continue;
    errs.push(
      `${path}/${k}`,
      path.endsWith("/clearSpanMm")
        ? "unknown key: clearSpanMm measures the shorter span only and takes no direction"
        : "unknown key",
    );
  }
  const okNum = opts.integer ? isInt : isNum;
  const label = opts.integer ? "an integer" : "a number";
  let hasMin = false;
  let hasMax = false;
  if (v.min !== undefined) {
    if (!okNum(v.min) || (v.min as number) < 0) errs.push(`${path}/min`, `expected ${label} ≥ 0`);
    else hasMin = true;
  }
  if (v.max !== undefined) {
    if (!okNum(v.max) || (v.max as number) < 0) errs.push(`${path}/max`, `expected ${label} ≥ 0`);
    else hasMax = true;
  }
  if (hasMin && hasMax && (v.min as number) > (v.max as number)) errs.push(path, "min must be ≤ max");
  if (opts.requireSource) {
    if (!isStr(v.source)) errs.push(`${path}/source`, "expected a string");
  }
  if (opts.requireOne && !hasMin && !hasMax) errs.push(path, "expected at least one of min/max");
}

/** Everything a `windows.facing` may take: the four compass letters, plus the five
 *  site-derived names that resolve to one. Order fixed so the error message reads the
 *  same way every time. */
const FACING_VALUES: readonly string[] = ["N", "S", "E", "W", ...SYMBOLIC_FACINGS];
const FACINGS = new Set(FACING_VALUES);

const ROOMS_INCLUDE_KEYS = new Set(["concept", "count", "areaM2", "windows", "fixtures"]);
/** `$schema`/`$id` are accepted (as strings) so an intent file can point an editor at
 *  `schemas/intent.schema.json`; they carry no meaning for the check. */
const INTENT_KEYS = new Set([
  "$schema",
  "$id",
  "rooms",
  "roomsInclude",
  "totalAreaM2",
  "adjacency",
  "reachable",
  "grossInternalAreaM2",
  "roomDimensions",
]);
const ROOM_DIMENSION_KEYS = new Set(["room", "widthMm", "depthMm", "sizeMm", "clearSpanMm"]);
const SIZE_KEYS = new Set(["w", "h", "tolerance", "source"]);

/**
 * Validate an untrusted value as an {@link Intent} (zero-dep, no throw). Returns the typed
 * intent (or null on any error) plus pathed error strings (e.g.
 * `/roomsInclude/0/concept: expected a string`). Unknown keys are errors
 * (additionalProperties-false discipline); `areaM2`/`totalAreaM2` require a `source` and
 * at least one bound; counts are integers ≥ 0 with min ≤ max.
 */
export function intentFromJson(value: unknown): { intent: Intent | null; errors: string[] } {
  const errs = new IntentErrors();
  if (!isObj(value)) {
    errs.push("", "expected a top-level object");
    return { intent: null, errors: errs.errors };
  }
  for (const k of Object.keys(value)) if (!INTENT_KEYS.has(k)) errs.push(`/${k}`, "unknown key");
  for (const k of ["$schema", "$id"] as const) {
    if (value[k] !== undefined && !isStr(value[k])) errs.push(`/${k}`, "expected a string");
  }

  if (value.rooms !== undefined && (!isInt(value.rooms) || value.rooms < 0)) {
    errs.push("/rooms", "expected an integer ≥ 0");
  }

  if (value.roomsInclude !== undefined) {
    if (!Array.isArray(value.roomsInclude)) {
      errs.push("/roomsInclude", "expected an array");
    } else {
      value.roomsInclude.forEach((inc, i) => {
        const path = `/roomsInclude/${i}`;
        if (!isObj(inc)) {
          errs.push(path, "expected an object");
          return;
        }
        for (const k of Object.keys(inc)) if (!ROOMS_INCLUDE_KEYS.has(k)) errs.push(`${path}/${k}`, "unknown key");
        if (!isStr(inc.concept)) errs.push(`${path}/concept`, "expected a string");
        if (inc.count !== undefined)
          checkBand(inc.count, `${path}/count`, errs, { integer: true, requireSource: false, requireOne: false });
        if (inc.areaM2 !== undefined)
          checkBand(inc.areaM2, `${path}/areaM2`, errs, { integer: false, requireSource: true, requireOne: true });
        if (inc.windows !== undefined) {
          checkBand(inc.windows, `${path}/windows`, errs, {
            integer: true,
            requireSource: false,
            requireOne: false,
            extraKeys: ["facing"],
          });
          if (isObj(inc.windows) && inc.windows.facing !== undefined) {
            if (!isStr(inc.windows.facing) || !FACINGS.has(inc.windows.facing))
              errs.push(`${path}/windows/facing`, `expected one of ${FACING_VALUES.map((v) => `"${v}"`).join(", ")}`);
          }
        }
        if (inc.fixtures !== undefined) {
          if (!Array.isArray(inc.fixtures)) {
            errs.push(`${path}/fixtures`, "expected an array");
          } else {
            inc.fixtures.forEach((f, j) => {
              const fp = `${path}/fixtures/${j}`;
              checkBand(f, fp, errs, {
                integer: true,
                requireSource: false,
                requireOne: true,
                extraKeys: ["category"],
              });
              if (isObj(f) && (!isStr(f.category) || f.category === ""))
                errs.push(`${fp}/category`, 'expected a furniture category (e.g. "wc", "basin", "shower")');
            });
          }
        }
      });
    }
  }

  if (value.totalAreaM2 !== undefined)
    checkBand(value.totalAreaM2, "/totalAreaM2", errs, { integer: false, requireSource: true, requireOne: true });

  if (value.adjacency !== undefined) {
    const adj = value.adjacency;
    if (!isObj(adj)) {
      errs.push("/adjacency", "expected an object");
    } else {
      for (const k of Object.keys(adj))
        if (k !== "requiredEdges" && k !== "source") errs.push(`/adjacency/${k}`, "unknown key");
      if (!isStr(adj.source)) errs.push("/adjacency/source", "expected a string");
      if (!isObj(adj.requiredEdges)) {
        errs.push("/adjacency/requiredEdges", "expected an object of concept → concept[]");
      } else {
        for (const [key, list] of Object.entries(adj.requiredEdges)) {
          if (!Array.isArray(list) || !list.every(isStr))
            errs.push(`/adjacency/requiredEdges/${key}`, "expected an array of strings");
        }
      }
    }
  }

  if (value.reachable !== undefined && typeof value.reachable !== "boolean") {
    errs.push("/reachable", "expected a boolean");
  }

  if (value.grossInternalAreaM2 !== undefined)
    checkBand(value.grossInternalAreaM2, "/grossInternalAreaM2", errs, {
      integer: false,
      requireSource: true,
      requireOne: true,
    });

  if (value.roomDimensions !== undefined) {
    if (!Array.isArray(value.roomDimensions)) {
      errs.push("/roomDimensions", "expected an array");
    } else {
      value.roomDimensions.forEach((d, i) => {
        const path = `/roomDimensions/${i}`;
        if (!isObj(d)) {
          errs.push(path, "expected an object");
          return;
        }
        for (const k of Object.keys(d)) if (!ROOM_DIMENSION_KEYS.has(k)) errs.push(`${path}/${k}`, "unknown key");
        if (!isStr(d.room) || d.room === "") errs.push(`${path}/room`, "expected a room id or label");
        for (const k of ["widthMm", "depthMm", "clearSpanMm"] as const)
          if (d[k] !== undefined)
            checkBand(d[k], `${path}/${k}`, errs, { integer: false, requireSource: true, requireOne: true });
        if (d.sizeMm !== undefined) {
          const sz = d.sizeMm;
          if (!isObj(sz)) {
            errs.push(`${path}/sizeMm`, "expected an object");
          } else {
            for (const k of Object.keys(sz)) if (!SIZE_KEYS.has(k)) errs.push(`${path}/sizeMm/${k}`, "unknown key");
            for (const k of ["w", "h"] as const)
              if (!isNum(sz[k]) || (sz[k] as number) <= 0) errs.push(`${path}/sizeMm/${k}`, "expected a number > 0");
            if (sz.tolerance !== undefined && (!isNum(sz.tolerance) || sz.tolerance < 0))
              errs.push(`${path}/sizeMm/tolerance`, "expected a number ≥ 0");
            if (!isStr(sz.source)) errs.push(`${path}/sizeMm/source`, "expected a string");
          }
        }
        if (d.widthMm === undefined && d.depthMm === undefined && d.sizeMm === undefined && d.clearSpanMm === undefined)
          errs.push(path, "expected at least one of widthMm/depthMm/sizeMm/clearSpanMm");
      });
    }
  }

  if (!errs.ok()) return { intent: null, errors: errs.errors };
  return { intent: value as unknown as Intent, errors: [] };
}

// ---------------------------------------------------------------------------
// INTENT_JSON_SCHEMA — the description-rich contract a generator is prompted with.
// ---------------------------------------------------------------------------

/**
 * The JSON Schema (2020-12) for an {@link Intent}, description-rich for LLM consumption.
 * The single source of truth: `scripts/gen-intent-schema.ts` writes it to
 * `schemas/intent.schema.json` and a drift test regenerates it in-memory to compare.
 *
 * The field descriptions carry Gate G1's two NORMATIVE requirements (stated as rules):
 * the area BAND CONVENTIONS and the room-count DISCIPLINE. `additionalProperties: false`
 * throughout, mirroring `intentFromJson`.
 */
export const INTENT_JSON_SCHEMA = /* @__PURE__ */ pure(() => ({
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "https://archlang.uk/intent.schema.json",
  title: "ArchLang Intent",
  description:
    'A floor-plan brief\'s checkable INTENT as structured data — what the source TEXT asked for, independent of any one drawing. Every field is BRIEF-grounded (derived from the prompt\'s words, not a golden\'s geometry). Area bands follow one convention everywhere: a brief\'s "about/around/~N m²" or a bare "N m²" sets both bounds to ±10% of N; "at least N m²" sets `min` only (open top); qualitative size words (compact, generous, large, spacious) license NO area assertion — omit the band rather than invent bounds. Assertions are checked against `describe()` facts; room count / existence / area / windows / gross internal area / room dimensions GATE (a real deliverable miss), while `adjacency`/`reachable` are ADVISORY (scored, never gating).',
  type: "object",
  additionalProperties: false,
  properties: {
    $schema: {
      type: "string",
      description:
        "Optional. The URI of the schema this file follows (e.g. this schema's `$id`), for editor tooling; ignored by the check.",
    },
    $id: {
      type: "string",
      description: "Optional. An identifier for this intent file; ignored by the check.",
    },
    rooms: {
      type: "integer",
      minimum: 0,
      description:
        'Exact expected room count, over every storey of a plan with `level` blocks. RULE: assert a count ONLY when the brief ENUMERATES the rooms; do not derive a count from under-determined wording ("a few rooms", "some bedrooms"). A single surplus room is tolerated only when it is pure circulation (a hall/corridor) — policy B.',
    },
    roomsInclude: {
      type: "array",
      description:
        "Rooms the brief names, as CONCEPTS (bathroom, master-bedroom, tea-point, …) rather than literal labels, each optionally carrying a count band, area band, and window requirement. Rooms on any storey count.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["concept"],
        properties: {
          concept: {
            type: "string",
            description:
              'A room concept to check in the plan (e.g. "bathroom", "living-room"). Matched against produced rooms by label → room_type → uses.',
          },
          count: {
            type: "object",
            additionalProperties: false,
            description: "How many rooms of this concept the brief calls for.",
            properties: {
              min: {
                type: "integer",
                minimum: 0,
                description: "Minimum rooms of this concept. Defaults to 1, or to 0 when max is 0.",
              },
              max: { type: "integer", minimum: 0, description: "Maximum rooms of this concept." },
            },
          },
          areaM2: {
            type: "object",
            additionalProperties: false,
            required: ["source"],
            anyOf: [{ required: ["min"] }, { required: ["max"] }],
            description:
              'Per-room floor-area band in square metres. RULE — assert ONLY where the brief gives a number for this room: "about/around/~N m²" or a bare "N m²" → min/max at ±10% of N; "at least N m²" → `min` only; qualitative words (compact/generous/large) → assert NOTHING (omit areaM2).',
            properties: {
              min: { type: "number", description: "Lower bound (m²)." },
              max: { type: "number", description: 'Upper bound (m²); omit for an open "at least" band.' },
              source: {
                type: "string",
                description: "The brief phrase that licensed the band, quoted, so a failure can cite it.",
              },
            },
          },
          windows: {
            type: "object",
            additionalProperties: false,
            description:
              'Window presence/count the brief requires for this room (GATING). A `window` counts for every room it touches; a `glazed_sliding` door to the outside or a terrace and a `roof_window` over the room (not `status demolish`) count towards `min` too. Assert only where the brief asks for a window ("give the bedroom a window").',
            properties: {
              min: {
                type: "integer",
                minimum: 0,
                description: "Minimum windows. Defaults to 1, or to 0 when max is 0.",
              },
              max: {
                type: "integer",
                minimum: 0,
                description:
                  "Maximum `window`s in the room. A glazed door or a roof window is not held against a maximum of 1 or more; 0 allows no window of any kind.",
              },
              facing: {
                type: "string",
                enum: [...FACING_VALUES],
                description:
                  "TRUE COMPASS direction the window's wall faces, read against the plan's `north` setting. Under the default `north up` the page's top is north, so a top-edge window faces N, bottom S, left W, right E; under e.g. `north right` a right-edge window faces N instead. Restricts the count to windows and glazed doors facing this way; a roof window faces none. Assert ONLY when the brief states an orientation. The five NAMES (`street`, `back`, `equator_side`, `sunrise_side`, `sunset_side`) are the same assertion written against the plan's `site` block, which resolves each to a letter — asserting one against a plan with no `site` is E_INTENT_NO_SITE, not a silent miss. NOTE: `equator_side`/`sunrise_side`/`sunset_side` are a DRAFTING HEURISTIC for an aspect, NOT a measured daylight outcome — ArchLang has no sun model, latitude or date, so `equator_side` asserts \"a window on the equator-facing facade\" and nothing more. Prefer them only where the brief itself speaks in those terms.",
              },
            },
          },
          fixtures: {
            type: "array",
            description:
              'How many pieces of a furniture or fixture category the brief asks for in this concept\'s room(s) (GATING): "a bathroom with one WC", "a kitchen with two sinks". Summed over the rooms credited to the concept. A category stands for its family, so `wc` also counts a `toilet`. A piece counts in the room it is declared `in`, else in the room whose floor holds its footprint\'s centre. Assert only a number the brief states; a count is the brief\'s, so lint never judges it.',
            items: {
              type: "object",
              additionalProperties: false,
              required: ["category"],
              anyOf: [{ required: ["min"] }, { required: ["max"] }],
              properties: {
                category: {
                  type: "string",
                  minLength: 1,
                  description:
                    'A furniture category, as a `furniture` statement writes it (e.g. "wc", "basin", "shower"). Any word the language accepts; a category no piece of the plan uses counts 0.',
                },
                min: { type: "integer", minimum: 0, description: "Minimum pieces of the category (default 0)." },
                max: { type: "integer", minimum: 0, description: "Maximum pieces of the category." },
              },
            },
          },
        },
      },
    },
    totalAreaM2: {
      type: "object",
      additionalProperties: false,
      required: ["source"],
      anyOf: [{ required: ["min"] }, { required: ["max"] }],
      description:
        'Total floor-area band in square metres, summed over every storey of a plan with `level` blocks. Same band conventions as `areaM2`: "about/~N" or bare N → ±10%; "at least N" → `min` only; qualitative words → omit. At least one of min/max is required. E_INTENT_INFEASIBLE reports a proven conflict with room minima first. For reported overlaps the total counts shared floor once, so only a single room minimum can establish this conflict. An unresolved total is unmeasured.',
      properties: {
        min: { type: "number", description: "Lower bound (m²)." },
        max: { type: "number", description: 'Upper bound (m²); omit for an open "at least" band.' },
        source: { type: "string", description: "The brief phrase that licensed the band, quoted." },
      },
    },
    adjacency: {
      type: "object",
      additionalProperties: false,
      required: ["requiredEdges", "source"],
      description:
        "Interior-door adjacency the brief licenses. ADVISORY tier: each edge scores as a subscore but NEVER gates (a one-shot topology miss is what the loop tools — `archlang fix`/`suggest`/`validate --graph` — address, not a hard fail). Assert only where the brief's words license it.",
      properties: {
        requiredEdges: {
          type: "object",
          description:
            "{ conceptA: [conceptB, …] } — each named pair of concepts must share an interior door or cased opening in the plan, on any one storey.",
          additionalProperties: { type: "array", items: { type: "string" } },
        },
        source: { type: "string", description: "The brief phrase that licensed the adjacency, quoted." },
      },
    },
    reachable: {
      type: "boolean",
      description:
        'Assert that every room is reachable from a modeled entrance. ADVISORY tier: scored, never gating. Assert only where the brief\'s words license it (e.g. "no room reached through another").',
    },
    grossInternalAreaM2: {
      type: "object",
      additionalProperties: false,
      required: ["source"],
      anyOf: [{ required: ["min"] }, { required: ["max"] }],
      description:
        "Gross internal area band in square metres: the floor inside the exterior walls' INNER FACES (`describe().totals.gross_internal_area_m2`), which is what a client's \"about 70 m²\" means — `totalAreaM2` runs to wall centrelines and reads several per cent larger. On a plan with `level` blocks it binds the BUILDING: the sum over every storey (`totals.gross_internal_area_all_levels_m2`). Same band conventions as `areaM2`. GATING. A plan with no closed exterior wall ring has no such figure and fails as E_INTENT_UNMEASURED, never a silent pass.",
      properties: {
        min: { type: "number", description: "Lower bound (m²)." },
        max: { type: "number", description: 'Upper bound (m²); omit for an open "at least" band.' },
        source: { type: "string", description: "The brief phrase that licensed the band, quoted." },
      },
    },
    roomDimensions: {
      type: "array",
      description:
        "Room dimensions stated by the brief (GATING). widthMm, depthMm and sizeMm read wall centrelines on axis-aligned rectangles, including four-corner polygons. clearSpanMm reads between wall faces. An ambiguous or missing room or an unavailable measurement gives E_INTENT_UNMEASURED.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["room"],
        anyOf: [
          { required: ["widthMm"] },
          { required: ["depthMm"] },
          { required: ["sizeMm"] },
          { required: ["clearSpanMm"] },
        ],
        properties: {
          room: {
            type: "string",
            minLength: 1,
            description:
              "The room's id, or its label exactly as written, on any storey. A selector that matches more than one room (a shared label, an id repeated on two storeys, an id of one room that is another's label) is refused: bind by an id no other room shares.",
          },
          widthMm: {
            type: "object",
            additionalProperties: false,
            required: ["source"],
            anyOf: [{ required: ["min"] }, { required: ["max"] }],
            description: "Band on the room's extent along the page's x axis (its `size` W), in mm.",
            properties: {
              min: { type: "number", description: "Lower bound (mm)." },
              max: { type: "number", description: "Upper bound (mm)." },
              source: { type: "string", description: "The brief phrase that licensed the band, quoted." },
            },
          },
          depthMm: {
            type: "object",
            additionalProperties: false,
            required: ["source"],
            anyOf: [{ required: ["min"] }, { required: ["max"] }],
            description: "Band on the room's extent along the page's y axis (its `size` H), in mm.",
            properties: {
              min: { type: "number", description: "Lower bound (mm)." },
              max: { type: "number", description: "Upper bound (mm)." },
              source: { type: "string", description: "The brief phrase that licensed the band, quoted." },
            },
          },
          clearSpanMm: {
            type: "object",
            additionalProperties: false,
            required: ["source"],
            anyOf: [{ required: ["min"] }, { required: ["max"] }],
            description:
              "Shorter clear span in mm between wall faces, measured as keep min clear independently of any keep. Requires a rectangular size room, four spanning sides and no skipped walls. Never use for a specified direction.",
            properties: {
              min: { type: "number", minimum: 0, description: "Lower bound (mm)." },
              max: { type: "number", minimum: 0, description: "Upper bound (mm)." },
              source: { type: "string", description: "The brief phrase that licensed the band, quoted." },
            },
          },
          sizeMm: {
            type: "object",
            additionalProperties: false,
            required: ["w", "h", "source"],
            description:
              "An exact size: the room's rectangle is `w × h` mm in EITHER orientation (a brief's \"3.2 × 3.6 m\" names a rectangle, not which way it faces), each side within `tolerance` mm. Use `widthMm`/`depthMm` to bind an orientation.",
            properties: {
              w: { type: "number", exclusiveMinimum: 0, description: "One side (mm)." },
              h: { type: "number", exclusiveMinimum: 0, description: "The other side (mm)." },
              tolerance: { type: "number", minimum: 0, description: "Allowed difference per side (mm); default 0." },
              source: { type: "string", description: "The brief phrase that licensed the size, quoted." },
            },
          },
        },
      },
    },
  },
}));

// ---------------------------------------------------------------------------
// intentScope — what a check covered, apart from how it scored (AF31).
// ---------------------------------------------------------------------------

/** How a net reading compares with an area band (AF31). `undetermined`: what is known of the figure
 *  allows either side of a bound. For a room, the printed net figure (0.01 m²) is within its own
 *  rounding (0.005 m²) of the minimum; for a plan's total, judged before any rounding, rooms share
 *  floor the work limits left unmeasured, and the bound is between the least and the most it can be. */
export type NetVerdict = "within" | "outside" | "undetermined" | "unmeasured";

/** One checked number and what it reads (AF31): the band is judged on this basis only. */
export interface IntentBasis {
  /** The intent path of the assertion (`/roomsInclude/0/areaM2`). */
  path: string;
  /** What the number measures, in words. */
  reads: string;
  /** A room-area band only: each room credited to this entry on any storey, its net area (inside the wall
   *  faces, as `describe()` prints it) and whether THAT figure is in the band. The verdict above it
   *  stays the centreline one; this says what the band would say read net. */
  net?: { room: string; net_m2?: number; verdict: NetVerdict }[];
  /** A room-area band only: how many rooms the band needs within it (its `count.min`, see {@link minimumRooms}). */
  needs?: number;
  /** A total-area band only: the plan's net floor (`totals.net_floor_area_m2`, summed over the
   *  storeys) and whether the plan's net floor is in the band. The verdict reads the floor BEFORE
   *  rounding: `net_m2` adds figures each rounded to 0.01 m², so near a bound it can stand on the
   *  other side of it from the verdict. When the printed total hides a
   *  measured excess, `measured_m2` gives the reading behind that decision. */
  net_total?: { net_m2?: number; measured_m2?: number; verdict: NetVerdict };
}

/** What a brief's check covered, kept apart from how it scored (AF31). The score's definition and
 *  every field of {@link IntentCheckResult} are unchanged; this is read beside them. */
export interface IntentScope {
  /** The assertions checked: the denominator of `satisfied` (equal to `total`). */
  checked: number;
  /** Of them, how many hold. */
  satisfied: number;
  /** Something was checked, the plan compiles, every checked assertion holds (advisory ones
   *  included), and every room-area and total-area band also holds on its NET basis: as many rooms
   *  as it needs read `within` net (an `undetermined` or `unmeasured` figure proves nothing), and the
   *  plan's net total reads `within`. A centreline pass alone is not "met". The other bands
   *  (gross internal area, room sizes) are not read net; their `reads` says what they read.
   *  Never true on an empty intent. */
  holds: boolean;
  /** Each assertion that does not hold, by intent path, with its own code; `gate: false` ones
   *  leave `ok` true. */
  unmet: { path: string; code: IntentCode; gate: boolean }[];
  /** Intent paths the plan has no value for (`E_INTENT_UNMEASURED`): asked, never measured. */
  unmeasured: string[];
  /** How much of the ORIGINAL brief these assertions cover: always unknown, as the check never
   *  sees the brief, only the assertions written from it. A requirement no assertion states is
   *  not checked, whatever `holds` says. */
  coverage: "unknown";
  /** What each checked number reads (area and size bands only). */
  bases: IntentBasis[];
}

/** The words for what each measured predicate kind reads. */
const BASIS_WORDS: Partial<Record<Predicate["kind"], string>> = {
  "room-area": "the room's floor to its wall centrelines (the exact figure `area_m2` prints rounded), not net_area_m2",
  "total-area": "every room's floor to its wall centrelines (the exact total `totals.floor_area_m2` prints), not net",
  "gross-area": "totals.gross_internal_area_m2: the floor inside the exterior walls' inner faces",
  "room-dimension": "the room's size on wall centrelines, not its clear span",
  "room-size": "the room's size on wall centrelines, not its clear span",
};

/** A printed reading this close to a minimum cannot prove it. A ceiling
 * already met on centrelines holds net, since walls only deduct area. */
const NET_PRINT_HALF_STEP = 0.005;

function netVerdict(
  net: number | undefined,
  min: number | undefined,
  max: number | undefined,
  outline: number,
): NetVerdict {
  if (net === undefined) return "unmeasured";
  if (min !== undefined && Math.abs(decimalDifference(net, min)) <= NET_PRINT_HALF_STEP) return "undetermined";
  if (max !== undefined && max !== INF) {
    const excess = decimalDifference(net, max);
    if (excess > NET_PRINT_HALF_STEP) return "outside";
    // When the outline misses, a rounded net reading alone cannot prove a close pass.
    // At the lower endpoint even the largest possible reading meets the ceiling.
    if (outline > max && excess > -NET_PRINT_HALF_STEP) return "undetermined";
  }
  return min === undefined || net > min ? "within" : "outside";
}

/** The least and the most a floor can be, in mm²: equal when it was measured. */
interface AreaRange {
  lo: number;
  hi: number;
}

/** Floor whose net area is known: one room, or an overlapping component measured as one. */
interface KnownFloor {
  net: number;
  rooms: RRoom[];
}

/** Shared floor under this many mm² is float noise along an edge two rooms only touch at. */
const TOUCH_MM2 = 1e-3;

/** Every pair of `rooms` whose boxes share floor, however little: `W_ROOM_OVERLAP` leaves out an
 *  overlap of 1 mm. Taken along the axis with fewer candidates, which are counted and charged before
 *  any is read. Visit each match immediately so even a dense storey holds only O(rooms)
 *  working space. Return false without any visits if either charge is refused.
 *  @internal */
export function boxPairs(rooms: readonly RRoom[], visit: (a: RRoom, b: RRoom, shared: number) => void): boolean {
  const along = (lo: "minX" | "minY", hi: "maxX" | "maxY") => {
    const items = rooms.map((room) => ({ room, box: roomExtent(room) })).sort((a, b) => a.box[lo] - b.box[lo]);
    let pairs = 0;
    // Sorted by where they start, the ones starting before `end` are a run: find its last.
    const ends = items.map(({ box }, i) => {
      let from = i + 1;
      let to = items.length;
      while (from < to) {
        const mid = (from + to) >>> 1;
        if (items[mid]!.box[lo] < box[hi]) from = mid + 1;
        else to = mid;
      }
      pairs += from - i - 1;
      return from;
    });
    return { items, ends, pairs };
  };
  if (!tryChargeSteps(4 * rooms.length * (1 + Math.ceil(Math.log2(rooms.length + 1))))) return false;
  const x = along("minX", "maxX");
  const y = along("minY", "maxY");
  const { items, ends, pairs } = x.pairs <= y.pairs ? x : y;
  if (!tryChargeSteps(pairs)) return false;
  for (const [i, a] of items.entries())
    for (let j = i + 1; j < ends[i]!; j++) {
      const b = items[j]!;
      const w = Math.min(a.box.maxX, b.box.maxX) - Math.max(a.box.minX, b.box.minX);
      const h = Math.min(a.box.maxY, b.box.maxY) - Math.max(a.box.minY, b.box.minY);
      if (w > 0 && h > 0) visit(a.room, b.room, w * h);
    }
  return true;
}

/** The floor two rooms share, in mm², or the most it can be (`box`, their boxes') when the step
 *  budget refuses to measure it. */
function sharedFloor(a: RRoom, b: RRoom, box: number): number {
  const isBox = (r: RRoom) => !r.poly && !r.circle && !r.edges;
  if (isBox(a) && isBox(b)) return box;
  // With no wall given, the union's net floor is its whole floor.
  const both = roomUnion([a, b], () => [], tryChargeSteps)?.netMm2;
  return both === undefined ? box : Math.min(box, roomAreaMm2(a) + roomAreaMm2(b) - both);
}

/**
 * One storey's net floor before any rounding, each part of it counted once. It starts from what the
 * printed total adds up rounded: each measured overlapping component and each other room, in the
 * order `describe()` charges them, so the same rooms are omitted (`undefined`). The printed total
 * counts floor twice where an overlap is too thin for `W_ROOM_OVERLAP` or its union was refused.
 * Here those that share floor are measured together. Past the step budget their floor is at least
 * the largest one's, and at least the sum less what each two share, and at most the sum.
 * @internal
 */
export function storeyNetRange(ir: ResolvedPlan): AreaRange | undefined {
  const rooms = ir.elements.filter((e): e is RRoom => e.kind === "room");
  const union = ir._roomUnions?.all;
  if (union && union.net === undefined) return undefined;
  const bands = storeyNetAreaBands(ir.walls);
  const nets = withNetAreaBudget(() => rooms.map((r) => memoRoomNetAreaMm2(r, bands)));
  const floorOf = new Map<RRoom, KnownFloor>();
  const byArea = new Map<object, KnownFloor & { seen: Set<string> }>();
  for (const [i, r] of rooms.entries()) {
    const own = nets[i];
    if (own === undefined) return undefined;
    const area = union?.covered.get(r.id);
    if (!area) {
      floorOf.set(r, { net: own, rooms: [r] });
      continue;
    }
    let floor = byArea.get(area);
    if (!floor) {
      floor = { net: area.netMm2!, rooms: [], seen: new Set() };
      byArea.set(area, floor);
    }
    // Coincident rooms of one component are one floor: read it once.
    const key = roomKey(r);
    if (floor.seen.has(key)) continue;
    floor.seen.add(key);
    floor.rooms.push(r);
    floorOf.set(r, floor);
  }

  // Which floors meet: each one's group, and what is shared across a group's floors.
  const groupOf = new Map<KnownFloor, { floors: KnownFloor[]; shared: number }>();
  for (const f of floorOf.values()) if (!groupOf.has(f)) groupOf.set(f, { floors: [f], shared: 0 });
  const range = { lo: 0, hi: 0 };
  const most = (floors: readonly KnownFloor[]) => floors.reduce((n, f) => Math.max(n, f.net), 0);
  const sum = (floors: readonly KnownFloor[]) => floors.reduce((n, f) => n + f.net, 0);
  const admitted = boxPairs([...floorOf.keys()], (a, b, box) => {
    const fa = floorOf.get(a)!;
    const fb = floorOf.get(b)!;
    if (fa === fb) return;
    const shared = sharedFloor(a, b, box);
    if (shared <= TOUCH_MM2) return;
    let [into, from] = [groupOf.get(fa)!, groupOf.get(fb)!];
    if (into !== from) {
      if (into.floors.length < from.floors.length) [into, from] = [from, into];
      for (const f of from.floors) {
        into.floors.push(f);
        groupOf.set(f, into);
      }
      into.shared += from.shared;
    }
    into.shared += shared;
  });
  if (!admitted) {
    // Any of them may share floor with any other.
    const all = [...groupOf.keys()];
    return { lo: most(all), hi: sum(all) };
  }
  for (const { floors, shared } of new Set(groupOf.values())) {
    // A single floor without a wall deduction uses the limit measurement.
    // A polygon on the display grid can hide a fraction even in an integer reading.
    const first = floors[0]!;
    const single = floors.length === 1 && first.rooms.length === 1 ? first.rooms[0] : undefined;
    let whole =
      floors.length === 1
        ? first.net
        : roomUnion(
            floors.flatMap((f) => f.rooms),
            () => bands,
            tryChargeSteps,
          )?.netMm2;
    if (
      single &&
      (single.poly || !Number.isInteger(first.net)) &&
      (!ir.walls.length || first.net === roomAreaMm2(single))
    ) {
      chargeSteps(1);
      whole = Number(decText(floorMeasureMm2(single)));
    }
    const added = sum(floors);
    range.lo += whole ?? Math.max(most(floors), added - shared);
    range.hi += whole ?? added;
  }
  return range;
}

/** The plan's net floor against a band: judged once over every storey's unrounded floor, to the
 *  whole mm² {@link exactTotalFloorArea} is, so no room's or storey's rounding reaches the verdict.
 *  The storeys share one step budget, whatever their number. */
function netTotalVerdict(
  irs: readonly ResolvedPlan[],
  min: number,
  max: number,
  printed: number,
): NonNullable<IntentBasis["net_total"]> {
  let lo = 0;
  let hi = 0;
  let used = 0;
  for (const ir of irs) {
    const read = withStepMeter(used, () => storeyNetRange(ir));
    used = read.used;
    const range = "value" in read ? read.value : undefined;
    if (!range) return { verdict: "unmeasured" };
    lo += range.lo;
    hi += range.hi;
  }
  lo = roundArea(lo, 1_000_000);
  hi = roundArea(hi, 1_000_000);
  if (lo === hi && lo > max && printed <= max) return { measured_m2: lo, verdict: "outside" };
  if (hi < min || lo > max) return { verdict: "outside" };
  return { verdict: lo >= min && hi <= max ? "within" : "undetermined" };
}

/**
 * {@link IntentScope} for `result`, the {@link validateIntent} result of `intent` over `source`
 * (the same `opts`). Pure. A room-area band reads the rooms credited to its own assertion.
 * A total-area band reads the printed summary and the
 * resolved storeys' unrounded net floor. `result` must be this intent's
 * result as `validateIntent` returned it: assertions pair with the intent's paths by position.
 */
export function intentScope(
  source: string,
  intent: Intent,
  result: IntentCheckResult,
  opts: DescribeOptions = {},
): IntentScope {
  const { paths } = compileWithPaths(intent);
  const pathOf = (a: AssertionResult): string => paths[result.assertions.indexOf(a)] ?? "";
  // A violation's own code: never the leading `E_INTENT_INFEASIBLE`, which shares its predicate
  // with the band it is judged against.
  const codeOf = (a: AssertionResult): IntentCode =>
    result.violations.find((x) => x.predicate === a.predicate && x.code !== "E_INTENT_INFEASIBLE")?.code ??
    "E_INTENT_UNMEASURED";
  const unmet = result.assertions
    .filter((a) => !a.pass)
    .map((a) => ({ path: pathOf(a), code: codeOf(a), gate: a.predicate.gate }));
  const unmeasured = unmet.filter((u) => u.code === "E_INTENT_UNMEASURED").map((u) => u.path);
  const summary = result.assertions.some((a) => a.predicate.kind === "total-area") ? describe(source, opts) : undefined;
  const bases: IntentBasis[] = [];
  for (const a of result.assertions) {
    const p = a.predicate;
    const reads =
      p.kind === "room-dimension" && p.axis === "clear-span"
        ? "the shorter clear span between wall faces (keep min clear)"
        : BASIS_WORDS[p.kind];
    if (reads === undefined) continue;
    const base: IntentBasis = { path: pathOf(a), reads };
    if (p.kind === "room-area" && (p.minM2 !== undefined || p.maxM2 !== undefined)) {
      const assigned = (a as AreaAssertion)[creditedRooms] ?? [];
      base.net = Array.from(assigned, ([r, offer]) => ({
        room: r.id,
        ...(r.net_area_m2 !== undefined ? { net_m2: r.net_area_m2 } : {}),
        verdict: offer.netReading,
      }));
      base.needs = p.min;
    }
    if (p.kind === "total-area" && summary) {
      const storeys = storeysOf(summary);
      const nets = storeys.map((st) => st.totals.net_floor_area_m2);
      const net =
        summary.ok && !a.unread && nets.every((n) => n !== undefined)
          ? roundHundredths(nets.reduce((t, n) => t! + n!, 0)!)
          : undefined;
      base.net_total =
        net === undefined
          ? { verdict: "unmeasured" }
          : {
              net_m2: net,
              ...netTotalVerdict(storeyIrs(source, opts), p.minM2, p.maxM2, net),
            };
    }
    bases.push(base);
  }
  const compiles = !result.diagnostics.some((d) => d.severity === "error");
  const netShort = bases.some(
    (b) =>
      (b.net !== undefined && b.net.filter((n) => n.verdict === "within").length < (b.needs ?? 1)) ||
      (b.net_total !== undefined && b.net_total.verdict !== "within"),
  );
  const holds = result.total > 0 && compiles && unmet.length === 0 && !netShort;
  return { checked: result.total, satisfied: result.satisfied, holds, unmet, unmeasured, coverage: "unknown", bases };
}
