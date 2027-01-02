/**
 * The `furnish` stage of `finish()` — furniture by room use, in rooms that hold none
 * (`docs/adr/0025-furnish-as-explicit-transform.md`).
 *
 * A source-to-source stage outside `compile()`. For each room it reads the use from
 * {@link roomUses}, looks the use up in {@link FURNISH_TABLE}, and writes the pieces as
 * ordinary relative `furniture` statements. A services fixture names its wall, or, without
 * a writable wall id, its room edge for a kitchen run and an anchor otherwise. A free-standing
 * piece has an anchor, explicit `size` and `rotate`. It never writes `at (x,y)`.
 *
 * **Fill only.** A room that holds any furniture is not touched; when it lacks a piece its
 * use requires, the missing words are named in `unresolved`. Whether a piece is in a room is
 * read off the room's shape, never its bounding box. A room whose use is unknown, or has no
 * row in the table, gets no piece and is named in `unresolved` ({@link roomsByFill}). A circle, or a
 * polygon with a slanted edge, is reported there too and left as it is: a position is never derived
 * from a bounding box. A rectilinear polygon is furnished through the same forms, so only where
 * they can say: on the ring's extreme runs and its corners, the positions `anchor` resolves
 * (the design: the G10 addendum of 2026-11-02). A notch edge has no word, and takes no piece.
 *
 * **Every storey.** A plan of `level` blocks is furnished storey by storey, each as a single-storey
 * plan would be, with its statements inside its own block ({@link blockOf}). Each storey is read
 * with the building it stands in, as `lint()` reads it ({@link storeysOf}), so a shaft's arriving
 * head counts; the flights of the storeys either side ({@link flightsThrough}), its own voids and
 * its lifts and escalators ({@link floorGaps}) are floor no piece stands on.
 *
 * **Never worse, per room.** A room's pieces are kept only when the plan with them compiles
 * and raises no diagnostic code (compile + lint under the default ruleset and under every
 * named profile, as multisets, over the plan and on each storey) and no hard furniture conflict
 * it did not have before that room. Otherwise the next candidate is tried; when a required piece
 * cannot be placed its use is left out whole, and a room with no use left is left empty. Both are
 * reported. The gate does not count `W_ROOM_MISSING_DEFINING`, which every partial state of a
 * room raises; a use is judged on its finished pieces instead. Nor `W_HOB_NO_LANDING`
 * ({@link NAMED_NOT_GATED}): a kitchen whose hob no layout lands both sides keeps its layout, and
 * its note in `unresolved` names the code. A bed against a window likewise stays in the room,
 * with `W_BED_HEAD_AT_WINDOW` in its note. A defining piece the stage's own
 * candidates cannot place is tried once more with the lint's placement search (the statement the
 * rule's hint quotes); a use whose defining piece neither places is left out whole, and reported.
 *
 * **Bounded.** The candidate order is fixed, and the number of compile checks is at most
 * {@link furnishCheckBound} — linear in the rooms. There is no randomness. The one search is a
 * wet room's set search ({@link wetSet}): a bounded depth-first search over the candidates that
 * backs up when a piece has no position, with no compile check inside it; each set it completes
 * costs one check, and at most {@link MAX_SET_CHECKS_PER_ROOM} are checked.
 *
 * **Settled.** A room left empty on a plan that a room furnished after it has changed is judged
 * again on the plan as it now stands, while the bound still pays for it (RM9.234), so a second run
 * finds nothing to add.
 *
 * It imports nothing from `intent-concepts.ts` or `eval/`.
 */

import { bodiesOf } from "./drawn-runs.js";
import { resolvePlan } from "./resolve-full.js";
import { gapOfResolved } from "./written-faces.js";
import type { FurnitureAnchor, LevelNode, PlanNode, Point, Statement, UseKind, VerticalDir } from "./ast.js";
import { type AnalyzeOptions, EXTERIOR_NODE, ROOM_CONTAINMENT_SLACK_MM, roomAreaMm2 } from "./analyze.js";
import { computeCirculation, walkedFromShafts, type NavCache } from "./analyze/circulation.js";
import { openingOnEdge } from "./analyze/connector-checks.js";
import { roomUses } from "./analyze/room-uses.js";
import { sourceLineAt, type Span } from "./diagnostics.js";
import { Data } from "./fix-apply.js";
import type { FinishChange, FinishNote, FinishResult } from "./finish.js";
import {
  anchoredAt,
  anchorRuns,
  backingWallForRoomEdge,
  FIXTURE_WALL_TOL_MM,
  innerFaceOfRoomEdge,
  type RectEdge,
  rotateForBackEdge,
} from "./fixture-orientation.js";
import { ownAllowance, type TakeSteps, walkSolids } from "./analyze/column-parts.js";
import { intoColumn } from "./analyze/column-inside.js";
import { defaultFootprint } from "./fixtures-catalog.js";
import { frontClearanceMm } from "./fixtures-catalog-facts.js";
import { FURNISH_TABLE, type FurnishItem, familyOf, servedBy, servedByPiece } from "./furnish-table.js";
import { doorLeaves, normal, segBox, segmentsOfWall, sub, unit, type WallSegment } from "./geometry.js";
import { sectorIntersectsRect } from "./geometry/swing-overlap.js";
import { costedOverlapIndex } from "./geometry/grid-index.js";
import {
  distToPolygonEdge,
  pointInPolygon,
  polygonsOverlap,
  rectRing,
  RING_READS_PER_STEP,
} from "./geometry/polygon.js";
import { roomRing } from "./geometry/room-ring.js";
import { wallIntrusionDepth } from "./geometry/wall-intrusion.js";
import { type BBox, rectOverlapAmounts, rectsOverlap } from "./geometry/rect.js";
import {
  approachAt,
  DOORWAY_WIDTH_MM,
  doorLandingRect,
  narrowsExit,
  openingBlock,
  withBow,
} from "./geometry/door-rects.js";
import type { RColumn, RDoor, RFurniture, ROpening, ResolvedLevel, ResolvedPlan, RRoom, RWall, RWindow } from "./ir.js";
import { lex } from "./lexer.js";
import { ADVISORY_CODE_PROFILES, DEFAULT_RULESET, LINT_CODE_LAYERS, LINT_PROFILES, LINT_RULES } from "./lint.js";
import {
  aboveAt,
  isCookingSurface,
  isShort,
  isWc,
  measureWcSides,
  type WcWorldSource,
  wcWorld,
} from "./lint/clearance-measure.js";
import { type BuildingContext, buildLintContext, type LintContext } from "./lint/context.js";
import { frontBlockers } from "./lint/fixture-paste.js";
import { pairReads } from "./lint/pair-steps.js";
import { withRise } from "./lint/climb-rise.js";
import { floorColumns } from "./lint/standing-columns.js";
import { pasteFailureWhy } from "./lint/rules/per-room.js";
import { pairAllowance } from "./lint/storey-allowance.js";
import { wcZoneClear } from "./lint/wc-front-zone.js";
import type { ClearWorld } from "./furniture-relation.js";
import { definingItems, itemWords, pasteSet, useNoun } from "./lint/defining.js";
import { definingLacks } from "./lint/rules/room-contents.js";
import { type ExitApproachStrip, exitApproachStrips } from "./lint/rules/doors.js";
import { floorGapsOf } from "./lint/rules/floor-gaps.js";
import { stairZones } from "./lint/rules/stairs.js";
import { storeyStairs } from "./lint/stair-facts.js";
import { lintStoreys } from "./lint/storeys.js";
import { fmtSource } from "./num-format.js";
import { parse } from "./parser.js";
import { BUILTIN_REGISTRY, createRegistry } from "./registry.js";
import { CONFLICT_CODE, outlinePurse, sourceConflicts } from "./repair.js";
import { type EdgeLine, extremeRuns, rectilinear, rectInRing, ringParts, runRect } from "./room-tiling.js";
import { piecesOf, verticalsOf } from "./vertical.js";
import { kindsWith } from "./elements/facets.js";
import { maxOf, minOf, pushAll } from "./many.js";
import { echoName, nameOrId } from "./element-name.js";

// ---------------------------------------------------------------------------
// the table
// ---------------------------------------------------------------------------

export { FURNISH_TABLE, type FurnishItem, type FurnishPlacement } from "./furnish-table.js";

/** Placement detail that is not part of the public table. */
interface Detail {
  /** Clear floor kept in front of the piece, beyond the catalogue's `clearanceMm`. */
  front?: number;
  /** Gap between a `front` piece and the piece it stands in front of. */
  gap?: number;
  /** Never stands in front of a window. */
  tall?: true;
  /** Tried in the middle of a wall before its corners. */
  middle?: true;
  /** Tried next to the previous `wall` piece before anywhere else. */
  run?: true;
  /** A `front` piece that faces the piece behind it, so its own back is to the room. */
  faces?: true;
  /**
   * A `run` piece that, when no place next to the run is clear, may stand against any wall
   * instead (a worktop on the opposite wall of a galley, or the other leg of an L). It never
   * constrains where the pieces before it stand, so the run is placed exactly as it would be
   * without it. Only a required piece spills ({@link spills}): the hob's second landing, which is
   * optional ({@link landingItems}), stands against the hob or not at all.
   */
  spill?: true;
  /** A worktop a cook lands a pan on beside a cooking surface ({@link landingItems}, CV-F1). */
  landing?: true;
}
const DETAIL: Readonly<Record<string, Detail>> = {
  wardrobe: { front: 600, tall: true },
  sofa: { middle: true },
  coffee_table: { gap: 400 },
  desk: { middle: true },
  office_chair: { gap: 100, faces: true },
  counter: { run: true, spill: true, landing: true },
  worktop: { run: true, spill: true, landing: true },
  stove: { run: true },
  fridge: { run: true, tall: true },
  shower: { tall: true },
};

function pendingWallCheck(body: boolean | undefined, front: boolean | undefined): Placed["unchecked"] {
  if (body === undefined) return front === undefined ? "its footprint and the space in front" : "its footprint";
  return front === undefined ? "the space in front" : undefined;
}

const frontDepth = (category: string): number => Math.max(frontClearanceMm(category), DETAIL[category]?.front ?? 0);

const hasRun = (use: UseKind): boolean => (FURNISH_TABLE[use] ?? []).some((i) => DETAIL[i.category]?.run);

/** Does `item`, tried as `category`, spill ({@link Detail.spill})? Only a required piece does. */
const spills = (item: FurnishItem, category: string = item.category): boolean =>
  item.required && DETAIL[category]?.spill === true;

// ---------------------------------------------------------------------------
// bounds
// ---------------------------------------------------------------------------

/** The most pieces one room is given, whatever the union of its uses asks for; one more only when
 *  the upgrade of a room that would otherwise raise `W_HOB_NO_LANDING` adds the hob's second
 *  worktop (CV11, `upgradeOf` in {@link furnishStage}). */
export const MAX_PIECES_PER_ROOM = 8;
/** Compile checks spent on one piece once a room's first proposal has been refused. */
export const MAX_CHECKS_PER_PIECE = 3;
/** Compile checks spent on one room's pieces: the first proposal, then piece by piece. */
export const MAX_PIECE_CHECKS_PER_ROOM = 13;
/**
 * Compile checks spent on whole sets in a wet room the piece-by-piece run left empty
 * ({@link wetSet}, PS2.45): one per layout, in the layouts' fixed order.
 */
export const MAX_SET_CHECKS_PER_ROOM = 4;
/**
 * Compile checks spent on one room's upgrade ({@link upgradeOf}, CV-F1): the first proposal laid
 * out again so that a hob has a worktop either side and no piece stands in a WC's access zone,
 * kept only when it holds every piece the first proposal holds. The upgrade has its own slot within
 * the room allowance. Further layouts draw from the remaining piece checks.
 */
export const MAX_UPGRADE_CHECKS_PER_ROOM = 1;
/** ADR 0025 §6. Sets can use only what the pieces and upgrade left in the room allowance. */
export const MAX_CHECKS_PER_ROOM = MAX_PIECE_CHECKS_PER_ROOM + MAX_SET_CHECKS_PER_ROOM;

/** The most compile checks one run of the stage makes on a plan with `rooms` rooms. */
export const furnishCheckBound = (rooms: number): number => 1 + rooms * MAX_CHECKS_PER_ROOM;

/** The largest floor a room may have and still be furnished from the table, in m². */
export const MAX_ROOM_AREA_M2 = 100;

/**
 * The one code the never-worse gate does not count. `W_ROOM_MISSING_DEFINING` reports a
 * furnished room that lacks the piece its use is defined by, so it fires on every partial
 * state the stage passes through: a kitchen holding its sink before its stove is placed, a
 * bath holding its WC before its bathtub. Counted as a gained code it refused each piece of
 * the piece-by-piece fallback in turn and emptied rooms the stage used to furnish. It is
 * judged on the finished set instead, use by use, from the same reading the lint uses
 * (`settle` in {@link furnishStage}): a use whose defining piece found no position is left
 * out whole, and reported.
 */
export const JUDGED_BY_PIECES = "W_ROOM_MISSING_DEFINING";

/**
 * The hob code the gate does not count, and names instead (product roadmap RM9.6, coverage class
 * CV11): `W_HOB_NO_LANDING`, a hob without a worktop either side (NKBA guideline 17). The stage
 * lays a kitchen out as it always has and then tries the hob between two worktops (the CV-F1
 * upgrade, {@link landingItems}); in a kitchen whose layout would raise the code it also tries that
 * run trimmed of the optional pieces the layout left out and the hob's run laid first
 * ({@link runFirstOrder}), the first proposal or the pieces placed one at a time alike. Where no
 * layout it tries lands both sides, it keeps the one it placed before the rule existed rather
 * than leave the kitchen empty, and the room's note in `unresolved` names the code. A refused hob
 * would empty a kitchen the stage furnished before.
 */
export const NAMED_NOT_GATED = "W_HOB_NO_LANDING";

/** The search tries every position for the 1500 mm bed, including those by
 * windows, before the 900 mm bed. Keep the selected bed and name the advice
 * in its room's note (RM9.347). Only the hob has an upgrade. */
const BED_HEAD_ADVICE = "W_BED_HEAD_AT_WINDOW";

/** The default ruleset and the universal advisory profiles: a position is pruned by the strictest
 *  of them. The rule: the never-worse law holds under these, never under a jurisdiction's
 *  profile ({@link ADVISORY_CODE_PROFILES}; ADR 0025 §7, amended 2026-10-25). */
const RULESETS = [
  DEFAULT_RULESET,
  ...Object.entries(LINT_PROFILES)
    .filter(([name]) => !ADVISORY_CODE_PROFILES.includes(name))
    .map(([, p]) => ({ ...DEFAULT_RULESET, ...p })),
];
/** How deep a door's clear approach is kept, each side of its wall. */
const LANDING_MM = maxOf(RULESETS.map((r) => r.doorwayLandingMm));
/** How deep the clear floor inside an exterior exit is kept, push side and pull side
 *  (`W_EXIT_APPROACH_BLOCKED`, PS2.69); null when no gated ruleset reads it. */
const EXIT_PUSH = RULESETS.map((r) => r.exitApproachMm).filter((n): n is number => n !== null);
const EXIT_MM: { push: number; pull: number } | null = EXIT_PUSH.length
  ? {
      push: maxOf(EXIT_PUSH),
      pull: maxOf(
        RULESETS.flatMap((r) => (r.exitApproachMm === null ? [] : [r.exitApproachPullMm ?? r.exitApproachMm])),
      ),
    }
  : null;
/** How far off a door's swing a piece is kept. */
const SWING_MM = maxOf(RULESETS.map((r) => r.swingClearanceMm));
/** How far a WC's centreline stands off a side face when it is placed at a corner. */
const WC_SIDE_MM = maxOf(RULESETS.map((r) => r.wcSideClearanceMm ?? 0));
/** How far off a wall a `centre` piece stands when the middle of the room is not free. */
const OFF_WALL_MM = 600;
const EPS = 0.5;

// ---------------------------------------------------------------------------
// the stage
// ---------------------------------------------------------------------------

/** The diagnostic codes of a source, as `finish` measures them. */
export interface FurnishCodes {
  errors: boolean;
  /** compile's codes, and lint's under the default ruleset. */
  codes: ReadonlyMap<string, number>;
  /** lint's codes under each named profile that differs from the default. */
  profiles?: ReadonlyMap<string, ReadonlyMap<string, number>>;
  /**
   * The same codes again per storey, keyed `<ruleset>|<level>`: every diagnostic that names a
   * level. A plan of several is judged storey by storey, so one storey's improvement never pays
   * for another's new warning. A single-storey plan has no such diagnostic, and no entry.
   */
  storeys?: ReadonlyMap<string, ReadonlyMap<string, number>>;
  /** Where lint's {@link JUDGED_BY_PIECES} stands under the default ruleset and is not expected: the {@link siteKey} of each room. */
  lacking?: ReadonlySet<string>;
}

/** A statement's place, as a diagnostic and the element it is about both carry it. */
export const siteKey = ({ span, file, _file }: { span?: Span; file?: string; _file?: string }): string =>
  `${file ?? _file ?? ""}|${span?.start}`;

/**
 * The codes the never-worse law does not count, in either stage: every DRAFTING-layer lint code
 * (ADR 0032; read from {@link LINT_CODE_LAYERS}, so a new drafting rule joins by declaring its
 * layer). A drafting code reports the annotation, not the plan: where a label or a number landed
 * on the sheet (`W_ANNOTATION_OVERLAP`, `W_TITLE_OVERFLOW`, PS2.12), how a dimension is drawn
 * (`W_DIM_INSIDE`, `W_DIM_OVERLAP`) and what it says (`W_DIM_TEXT_MISMATCH`, PS2.10), or what the `dims auto` chains leave out
 * (`W_OPENING_NOT_DIMENSIONED`). The law protects the plan's soundness. Counted, a drafting code
 * refused a kitchen's fridge because the room's name would sit on it, and degraded `dims auto all`
 * for an opening no chain can reach — trading a real piece or a dimension set for an annotation.
 * The finished plan is then measured by the lint like any other, and says so (ADR 0024 §6 and ADR
 * 0025 §7, amended 2026-10-24).
 */
export const NOT_GATED_DRAFTING: ReadonlySet<string> = new Set(
  Object.entries(LINT_CODE_LAYERS)
    .filter(([, layer]) => layer === "drafting")
    .map(([code]) => code),
);

/** The codes `after` has more of than `before`, under the default ruleset or any profile, over the
 *  whole plan or on any one storey — {@link NOT_GATED_DRAFTING} aside. */
export function gainedCodes(before: FurnishCodes, after: FurnishCodes): string[] {
  const out = new Set<string>();
  const more = (was: ReadonlyMap<string, number> | undefined, now: ReadonlyMap<string, number>): void => {
    for (const [code, n] of now) if (!NOT_GATED_DRAFTING.has(code) && n > (was?.get(code) ?? 0)) out.add(code);
  };
  more(before.codes, after.codes);
  for (const [profile, now] of after.profiles ?? []) more(before.profiles?.get(profile), now);
  for (const [storey, now] of after.storeys ?? []) more(before.storeys?.get(storey), now);
  return [...out].sort();
}

const NARROW = "W_PATH_TOO_NARROW";
const hasNarrowWalk = (reading: FurnishCodes): boolean =>
  reading.codes.has(NARROW) || [...(reading.profiles?.values() ?? [])].some((p) => p.has(NARROW));

interface Walk {
  blocked: boolean;
  width: number;
}
const pathMinimum = maxOf(RULESETS.map((r) => r.minPathClearWidthMm));

/**
 * Record widths up to the strictest gated minimum. A walk that stops is
 * always worse than one that reaches the room, even at the same width.
 * Keep ids independent of names and of source spans shifted by insertion.
 */
function walkGrades(source: string, env: AnalyzeOptions): Map<string, Walk> | null {
  const { ir, levels } = resolvePlan(source, env);
  if (!ir) return null;
  const take = ownAllowance();
  const grades = new Map<string, Walk>();
  const open = (mm: number): Walk => ({ blocked: false, width: Math.min(mm, pathMinimum) });
  for (const st of storeysOf(ir, levels)) {
    const ctx = buildLintContext(st.ir, DEFAULT_RULESET, LINT_RULES, st.building);
    const arrivals = ctx.building.arrivalShafts;
    // As in lint's walkOf, read standing columns once for both views.
    const allowance = pairAllowance(ctx.building.planSteps);
    const { solids } = walkSolids(ctx.furniture, ctx.columns, { ...ctx, walls: st.ir.walls }, (n) => allowance.take(n));
    const navCache: NavCache = {};
    const walk = ctx.walkAccess();
    const all = ctx.arrivalAccess();
    // Match pathTooNarrow's own-door view. The arrival graph already
    // excludes balcony and roof doors that do not serve as entrances.
    const own = new Set<string>();
    const kept = ctx.walkWays();
    if (kept) {
      if (!take(all.entrances.length + all.edges.length)) return null;
      const arrivals = new Set(all.entrances);
      for (const e of all.edges)
        if (arrivals.has(e.doorId) && !kept.has(e.doorId))
          own.add(e.between[0] === EXTERIOR_NODE ? e.between[1] : e.between[0]);
    }
    for (const access of own.size ? [walk, all] : [walk]) {
      const main = access === walk;
      const model = computeCirculation(
        ctx.rooms,
        st.ir.walls,
        ctx.doors,
        ctx.openings,
        solids,
        walkedFromShafts(access, arrivals, ctx.rooms, st.ir),
        ctx.rules.tolMm,
        undefined,
        withRise(st.ir, ctx.verticals),
        ctx.voids,
        arrivals,
        { navCache, routes: main },
        ctx.openRuns,
      );
      if (!model) continue;
      if (!take(model.rooms.length + (model.blocked?.length ?? 0) + model.routes.length)) return null;
      const key = `${st.level ?? ""}|${main}|`;
      // For a room with its own entrance, only losing the main walk
      // matters in this view. Measure its usable width from all arrivals.
      for (const r of model.rooms) {
        const back = own.has(r.roomId);
        if (main || back) grades.set(key + r.roomId, open(main && back ? pathMinimum : r.bottleneckClearWidthMm));
      }
      for (const b of model.blocked ?? [])
        if (main || own.has(b.roomId)) grades.set(key + b.roomId, { blocked: true, width: b.widestWayInMm });
      if (!model.routes.length) continue;
      // A bedroom needs a route to its nearest bathroom. Which bathroom
      // that is can change as furniture moves the start of the walk.
      if (!take(ctx.rooms.length)) return null;
      const bedrooms = new Set<string>();
      const baths = new Set<string>();
      for (const room of ctx.rooms) {
        const uses = roomUses(room);
        if (uses.has("bedroom")) bedrooms.add(room.id);
        if (uses.has("bath") || uses.has("wc")) baths.add(room.id);
      }
      for (const r of model.routes) {
        const { fromRoomId: from, toRoomId: to } = r;
        const dest = bedrooms.has(from) && baths.has(to) ? "" : to;
        grades.set(`${key}${from}|${dest}`, open(r.bottleneckClearWidthMm));
      }
    }
  }
  return grades;
}

export interface FurnishStageResult extends FinishResult {
  /** Candidate checks only. {@link furnishCheckBound} also includes the opening measurement. */
  checks: number;
  /** The rooms looked at, for the bound. */
  rooms: number;
  /** Where the furniture was inserted in `source`: one run per storey that gained any. */
  inserts: Array<{ at: number; text: string }>;
}

const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;

/**
 * Furnish the empty rooms of `source`. `codesOf` is `finish`'s own measure (compile + lint
 * codes as a multiset), passed in so both stages count a diagnostic the same way.
 */
export function furnishStage(
  source: string,
  env: AnalyzeOptions,
  codesOf: (source: string) => FurnishCodes,
  /** `upgrade: false` furnishes without the CV-F1 upgrade ({@link MAX_UPGRADE_CHECKS_PER_ROOM}): the stage as it stood before it, which the superset law compares with. */
  opts: { upgrade?: boolean } = {},
): FurnishStageResult {
  const none = (unresolved: FinishNote[], checks = 0, rooms = 0): FurnishStageResult => ({
    source,
    changes: [],
    unresolved,
    changed: false,
    checks,
    rooms,
    inserts: [],
  });
  const registry = env.plugins?.length ? createRegistry(env.plugins) : BUILTIN_REGISTRY;
  let before = codesOf(source);
  const { plan } = parse(source, registry);
  const resolved = resolvePlan(source, env);
  if (before.errors || !plan || !resolved.ir || plan.bodyStart === undefined)
    return none([
      { stage: "furnish", reason: "the plan does not compile — fix its errors first; nothing was changed" },
    ]);

  const storeys = storeysOf(resolved.ir, resolved.levels);
  /** The storey of a room on a plan of several: ids repeat between levels, so an id alone is not a room. */
  const levelOf = new Map<RRoom, number>();
  for (const st of storeys)
    if (st.level !== undefined)
      for (const e of st.ir.elements) if (e.kind === "room") levelOf.set(e as RRoom, st.level);
  /** A room's id as a note quotes it, with its storey on a plan of several. */
  const said = (room: RRoom): string => {
    const level = levelOf.get(room);
    return level === undefined ? `"${room.id}"` : `"${room.id}" (level ${level})`;
  };
  /** Where a statement that names a room can be written: its storey's block on a plan of several. */
  const bodyOf = (room: RRoom): string => (levelOf.has(room) ? "its `level` block" : "the plan body");

  const unresolved: FinishNote[] = [];
  /** The notes of each room the stage judges, from its last judgement only (a room may be judged again, below). */
  const notesOf = new Map<RRoom, FinishNote[]>();
  const note = (room: RRoom, reason: string, codes?: string[], scope?: FinishNote["scope"]): void => {
    const level = levelOf.get(room);
    (notesOf.get(room) ?? unresolved).push({
      stage: "furnish",
      room: room.id,
      ...(level !== undefined ? { level } : {}),
      reason,
      ...(codes && codes.length > 0 ? { codes } : {}),
      ...(scope ? { scope } : {}),
      // A span is read in this source: a room of an imported file has none here.
      ...(room.span && room._file === undefined ? { span: room.span } : {}),
    });
  };

  const code = (words: readonly string[]): string => words.map((c) => `\`${c}\``).join(", ");
  /** How a note names a room: its authored id, or its label when it has none. */
  const nameOf = (room: RRoom): string => {
    const level = levelOf.get(room);
    const name = room._idAuthored === true ? `"${room.id}"` : `the room "${nameOrId(room)}"`;
    return level === undefined ? name : `${name} (level ${level})`;
  };

  /**
   * A room that holds some furniture is never topped up (ADR 0025, decision 2): what it
   * lacks is reported. These notes follow the stage's own, in room order.
   */
  const partly = (r: Reported): void => {
    const { room } = r;
    const list = (ms: readonly Lacks[]): string =>
      `${ms.map((m) => `${m.use}: ${m.words.map((ws) => code(ws).replace(/, /g, " or ")).join(", ")}`).join("; ")} missing`;
    const where = nameOf(room);
    const what =
      "strayed" in r
        ? `holds no piece on its floor — ${code(r.strayed)} ${r.strayed.length === 1 ? "is" : "are"} declared \`in ${room.id}\` but ${r.strayed.length === 1 ? "stands" : "stand"} outside it (\`W_FIXTURE_WRONG_ROOM\`)`
        : [
            ...(r.missing.length > 0
              ? [`holds furniture but not every piece its use requires — ${list(r.missing)}`]
              : ["holds every piece finish asks of its use"]),
            ...(r.linted.length > 0 ? [`\`lint\` also warns (\`${JUDGED_BY_PIECES}\`) — ${list(r.linted)}`] : []),
          ].join("; ");
    // A room of a placed component gets the advice for a placed room, whatever its size: the
    // stage writes nothing for one, so that is the advice that applies first.
    const reason =
      room._instance !== undefined
        ? `${where} ${what}; ${instanceAdvice(room, bodyOf(room))}`
        : roomAreaMm2(room) / 1e6 > MAX_ROOM_AREA_M2
          ? `${where} ${what}; it is larger than ${MAX_ROOM_AREA_M2} m², which the furnish table does not cover; finish fills only empty dwelling rooms`
          : `${where} ${what}; finish fills only empty rooms`;
    note(room, reason, "linted" in r && r.linted.length > 0 ? [JUDGED_BY_PIECES] : undefined);
  };

  /**
   * A room the table has no pieces for, with nothing on its floor and none declared `in` it: left
   * empty by scope, not refused, and named so that `unresolved` holds every room the run left
   * empty (ADR 0025 §3, amended 2026-10-31). `scope` marks the note as asking nothing of the
   * author. The last of the furnish stage's notes, in room order.
   */
  const unlisted = (room: RRoom): void => {
    const uses = [...roomUses(room)];
    const why =
      uses.length === 0
        ? `neither \`uses\` nor its label or id names a use; give it \`uses\` with one of ${code(Object.keys(FURNISH_TABLE))} if finish should furnish it`
        : `${uses.length === 1 ? `its use ${code(uses)} has` : `its uses ${code(uses)} have`} no row there; add furniture yourself only if it should hold some`;
    const reason = `${nameOf(room)} is outside the furnish table and was left empty — ${why}`;
    note(room, reason, undefined, "outside-table");
  };

  const fills = storeys.map((st) => {
    let ctx: LintContext | undefined;
    return roomsByFill(st.ir, (room) => {
      if (!before.lacking?.has(siteKey(room))) return [];
      ctx ??= buildLintContext(st.ir, DEFAULT_RULESET, LINT_RULES, st.building);
      return definingLacks(ctx, room);
    });
  });
  const rooms = fills.reduce((n, f) => n + f.empty.length, 0);
  /**
   * Every note of the stage: its own, the partly furnished rooms, then the rooms outside the
   * table, each in storey and room order. Called once, at the return.
   */
  const reported = (inserts: FurnishStageResult["inserts"] = []): FinishNote[] => {
    // The run may have stood the basin in the next room: ask the lint of the plan it returns, whose codes
    // are `before` by now (RM9.933). A room of this file moved by what was written before it.
    const warned = ({ span, _file }: RRoom): boolean => {
      if (!span) return false;
      const by = _file ? 0 : inserts.reduce((n, { at, text }) => (at <= span.start ? n + text.length : n), 0);
      return before.lacking?.has(siteKey({ span: { start: span.start + by, end: span.end }, _file })) === true;
    };
    for (const f of fills)
      for (const p of f.reported) {
        if ("strayed" in p || p.linted.length === 0 || warned(p.room)) partly(p);
        else if (p.missing.length > 0) partly({ ...p, linted: [] });
      }
    for (const f of fills) for (const room of f.unlisted) unlisted(room);
    return unresolved;
  };
  if (rooms === 0) return none(reported());

  /** One block's statements: one run per storey, each inside that storey's own block. */
  type Run = Insertion & { lines: string[] };
  const runs: Run[] = [];
  let run!: Run;
  const changes: FinishChange[] = [];
  /** The plan with every run written so far; `extra` joins the run of the storey in hand. */
  const render = (extra: readonly string[]): string => {
    const data = new Data(source);
    for (const r of runs) {
      const lines = r === run ? [...r.lines, ...extra] : r.lines;
      if (lines.length > 0) data.replaceRange(r.at, r.at, r.wrap(lines));
    }
    return data.render();
  };
  const purse = outlinePurse();
  let conflicts = new Set(sourceConflicts(source, env, purse)?.conflicts.keys());
  let checks = 0;
  /** The codes the last {@link refusal} measured, for an upgrade to compare with ({@link upgradeOf}). */
  let measured: FurnishCodes = before;
  let walks: Map<string, Walk> | null = null;
  /** null when `candidate` is no worse than the plan so far; otherwise what it would add. */
  const refusal = (candidate: string): string[] | null => {
    checks++;
    const after = codesOf(candidate);
    measured = after;
    const gained = gainedCodes(before, after).filter(
      (c) => c !== JUDGED_BY_PIECES && c !== NAMED_NOT_GATED && c !== BED_HEAD_ADVICE,
    );
    if (gained.length > 0) return gained;
    if (after.errors) return ["E_PARSE"];
    if (hasNarrowWalk(before) && hasNarrowWalk(after)) {
      walks ??= walkGrades(render([]), env);
      const now = walkGrades(candidate, env);
      if (!walks || !now) return [NARROW];
      for (const [route, grade] of now) {
        const prior = walks.get(route);
        if (!prior) continue;
        if (prior.blocked !== grade.blocked ? grade.blocked : grade.width < prior.width) return [NARROW];
      }
    }
    const now = sourceConflicts(candidate, env, purse);
    // Not every outline was compared, so the layout is not known to be clear.
    if (!now) return ["E_STEP_LIMIT"];
    for (const k of now.conflicts.keys())
      if (!conflicts.has(k)) return [CONFLICT_CODE[k.split("|")[1] ?? ""] ?? "W_FURNITURE_OVERLAP"];
    return null;
  };
  /** How many rooms the stage has furnished so far: the version of the plan a room is judged on. */
  let accepted = 0;
  const accept = (room: RRoom, uses: UseKind[], placed: Placed[]): void => {
    accepted++;
    const texts = placed.map((p) => p.text);
    const out = render(texts);
    const was = before;
    before = codesOf(out);
    walks = null;
    const gained = gainedCodes(was, before);
    if (gained.includes(BED_HEAD_ADVICE))
      note(
        room,
        `the bed in ${said(room)} has its head against a window. The room keeps the bed. Move its headboard to a solid stretch of wall if possible (\`${BED_HEAD_ADVICE}\`).`,
        [BED_HEAD_ADVICE],
      );
    if (gained.includes(NAMED_NOT_GATED))
      note(
        room,
        `the hob in ${said(room)} lacks the landing worktop NKBA guideline 17 asks on one side or both — no layout furnish tries stands enough counter against each side, so the room keeps its first layout, and \`${NAMED_NOT_GATED}\` says what to add`,
        [NAMED_NOT_GATED],
      );
    conflicts = new Set(sourceConflicts(out, env, purse)?.conflicts.keys());
    pushAll(run.lines, texts);
    const level = levelOf.get(room);
    for (const [index, p] of placed.entries()) {
      const text = p.text;
      if (p.unchecked) {
        const where = level === undefined ? "" : ` on level ${level}`;
        note(
          room,
          `The extra wall check was incomplete for piece ${index + 1} (\`${wordOf(p)}\`) in "${echoName(room.id)}"${where}. Check ${p.unchecked} against the walls before using this layout.`,
        );
      }
      changes.push({
        stage: "furnish",
        kind: "added",
        statement: "furniture",
        text,
        span: { start: run.at, end: run.at },
        room: room.id,
        ...(level !== undefined ? { level } : {}),
        reason: `"${room.id}" (${uses.join(", ")}${level !== undefined ? `, level ${level}` : ""}) held no furniture`,
      });
    }
  };

  /**
   * One room to judge: its storey's run and judgement, the {@link accepted} count of the plan it was
   * last judged on (-1 before its first judgement), and whether that judgement furnished it.
   */
  type Turn = { room: RRoom; block: Run; judge: (room: RRoom) => void; on: number; furnished: boolean };
  const turns: Turn[] = [];
  for (const [i, st] of storeys.entries()) {
    const todo = fills[i]!.empty;
    if (todo.length === 0) continue;
    const block: Run = { ...blockOf(source, plan, st.level), lines: [] };
    runs.push(block);
    const ir = st.ir;
    const walls = ir.walls;
    // A wall id that also names another wall's category is ambiguous for `against wall`.
    const takeBacking = ownAllowance();
    const names = takeBacking(2 * walls.length) ? new Map<string, RWall | null>() : null;
    const segs = walls.flatMap((w) => {
      if (names) {
        names.set(w.id, names.has(w.id) ? null : w);
        if (w.category !== w.id) names.set(w.category, null);
      }
      return segmentsOfWall(w);
    });
    const named: WallLookup = names
      ? (id) => names.get(id)
      : (id) => {
          const matches = walls.filter((w) => w.id === id || w.category === id);
          return matches.length === 1 && matches[0]!.id === id ? matches[0] : null;
        };
    const doors = ir.elements.filter((e): e is RDoor => e.kind === "door");
    const openings = ir.elements.filter((e): e is ROpening => e.kind === "opening");
    /** The walls and doorways a WC's sides are measured against, as `W_WC_SIDE_CLEARANCE` reads them. */
    const columns = ir.elements.filter((e): e is RColumn => e.kind === "column");
    const wcSrc: WcWorldSource = { wallSegs: segs, doors, openings, columns };
    const windows = ir.elements.filter((e): e is RWindow => e.kind === "window");
    const lintCtx = buildLintContext(ir, DEFAULT_RULESET, LINT_RULES, st.building);
    /** The exterior exits' clear floor, as `W_EXIT_APPROACH_BLOCKED` measures it (PS2.69). */
    const exits = EXIT_MM ? exitApproachStrips(lintCtx, EXIT_MM.push, EXIT_MM.pull) : [];
    /**
     * The flights and landings no piece stands on, as `W_FURNITURE_ON_STAIR` measures them (#364):
     * a shaft's stop is read with its neighbours (`st.building`), so the head of a flight arriving
     * from below is here. Then the flights of the storeys either side, which pass through this floor.
     */
    const stairFloor = storeyStairs(lintCtx);
    // Past its work limit the stair check says nothing of the floor a stair needs: that is not a storey with none.
    const stairsUnread = stairFloor === null && lintCtx.verticals.some((v) => v.kind === "stair");
    const stairs = [
      ...stairZones(stairFloor ?? { stairs: [], left: 0 }).map((z) => z.rect),
      ...flightsThrough(storeys, i),
    ];
    const gaps = floorGaps(st);
    /** Is `r` on the floor under the stair landing the door stands on (RM9.491)? */
    const above = (d: RDoor | ROpening, r: BBox): boolean => aboveAt(d, r, lintCtx.verticals);
    const passages = [...doors, ...openings];
    const wallsFor = clearOfWalls(segs, passages);
    const { parts } = floorColumns(lintCtx);
    const take = ownAllowance();
    /** Is the piece off every column, and its front not closed by one, as `W_FURNITURE_OVERLAP` and
     *  `W_FURN_CLEARANCE` read them (RM9.491)? Past the storey's allowance the compile check alone judges it. */
    const offColumns = (p: Placed): boolean => {
      if (parts.length === 0 || !take(1 + pairReads(parts.length))) return true;
      if (parts.some((c) => intoColumn(p.rect, c))) return false;
      const f = pieceOf(p);
      const depth = frontClearanceMm(f.category);
      return depth <= 0 || frontBlockers(lintCtx, f, depth, []).length === 0;
    };
    const ids = new Map<string, number>();
    for (const e of ir.elements) if (e.kind === "room") ids.set(e.id, (ids.get(e.id) ?? 0) + 1);

    const judge = (room: RRoom): void => {
      if (stairsUnread) {
        note(
          room,
          `${said(room)} was not furnished — the stair check ran out of its work limit on this storey (\`lint\` skips it as \`stair-budget\`), so the floor the stairs need kept clear is not known`,
        );
        return;
      }
      const uses = usesOf(room);
      if (room.circle || (room.poly && !rectilinear(room.poly))) {
        note(
          room,
          `${said(room)} is a ${room.circle ? "circular" : "polygon"} room — the furnish stage places furniture in rectangular and rectilinear rooms only, and never derives a position from a bounding box`,
        );
        return;
      }
      if (room._idAuthored !== true || room._instance !== undefined || !IDENT.test(room.id) || ids.get(room.id) !== 1) {
        note(
          room,
          room._instance !== undefined
            ? `${said(room)} was not furnished — ${instanceAdvice(room, bodyOf(room))}`
            : `the room "${nameOrId(room)}"${levelOf.has(room) ? ` (level ${levelOf.get(room)})` : ""} has no \`id=\` of its own to place furniture \`in\` — give it one`,
        );
        return;
      }
      if (roomAreaMm2(room) / 1e6 > MAX_ROOM_AREA_M2) {
        note(
          room,
          `${said(room)} is larger than ${MAX_ROOM_AREA_M2} m² — the furnish table describes dwelling rooms, so the room was left as it is`,
        );
        return;
      }
      // A relational room (`right-of a …`) is furnished as an absolute one is: rooms are placed
      // before any furniture resolves (ADR 0028 §1), so `in <room> anchor` reads its final box.
      const offWalls = wallsFor(room);
      const clearPiece = (p: Placed): boolean => {
        const body = offWalls(p.rect);
        if (body === false) return false;
        const front = p.strip ? offWalls(p.strip) : true;
        if (front === false) return false;
        const unchecked = pendingWallCheck(body, front);
        if (unchecked) p.unchecked = unchecked;
        return true;
      };
      const reportedUses = new Set<UseKind>();
      const groups = groupsFor(uses, (use, missing) => {
        reportedUses.add(use);
        note(
          room,
          `the ${use} pieces were left out of ${said(room)} — ${code(missing)} did not reach the search because earlier uses took the ${MAX_PIECES_PER_ROOM} slots in the initial proposal`,
        );
      });
      /** Read the room for a proposal. An upgrade also keeps every WC's access zone clear. */
      const siteOf = (zone: ClearWorld | null, original = false): Site =>
        new Site(
          room,
          walls,
          named,
          segs,
          passages,
          doors,
          above,
          offColumns,
          clearPiece,
          exits.filter((x) => x.room === room.id),
          stairs,
          gaps,
          windows,
          uses.some(hasRun) ? takeBacking : null,
          original,
          zone,
        );
      const site = siteOf(null);
      let budget = MAX_PIECE_CHECKS_PER_ROOM;
      const start = checks;
      let setReport = "";
      /**
       * A wet room the piece-by-piece run is about to leave empty: try its pieces as whole sets
       * ({@link wetSet}) before saying so, and keep the first set the gate accepts. Only a room
       * that would otherwise stay empty reaches this, so every room the stage furnished before
       * keeps exactly the pieces it had (PS2.45).
       */
      const together = (): boolean => {
        if (!uses.every((u) => u === "bath" || u === "wc")) return false;
        const end = Math.min(start + perRoom, checks + MAX_SET_CHECKS_PER_ROOM);
        const failures = new Set<string>();
        let tried = 0;
        const set = wetSet(
          site,
          groups,
          wcSrc,
          () => checks < end,
          (texts) => {
            tried++;
            const codes = refusal(render(texts));
            if (!codes) return true;
            for (const code of codes) failures.add(code);
            return false;
          },
        );
        if (!set) {
          if (tried)
            setReport = `. The checks also rejected ${counted(tried, "complete wet-room set")} (${[...failures].join(", ")})`;
          return false;
        }
        accept(room, uses, set);
        return true;
      };

      const nowhere = ({ item, use, blocked }: Dropped): string => {
        const backing =
          site.hasUnnamed && item.place === "wall" && hasRun(use)
            ? ". Each piece needs solid wall of one thickness across its full width, clear of any `open between`"
            : "";
        if (blocked.run) {
          const { count, followers, short } = blocked.run;
          const prefix = `furnish found ${positions(count)} for the \`${item.category}\` in ${said(room)}`;
          const run = `the full run with ${code(followers)}`;
          return short
            ? `${prefix}, but ${run} would not fit side by side on the selected walls${backing}`
            : `${prefix}, but could not place ${run} at those positions${obstacles(blocked)}${backing}`;
        }
        const details = obstacles(blocked);
        if (details) return `furnish could not place the required \`${item.category}\` in ${said(room)}${details}`;
        return site.walled === 0 && item.place !== "centre"
          ? `${said(room)} has no wall selected for the required \`${item.category}\`. Furnish looks for straight walls covering at least half of a usable room edge`
          : `no position for the ${item.category === "counter" ? `worktop (\`counter\`, ${(item.sizes ?? []).map(([a]) => a).join(", ")} mm along)` : `required \`${item.category}\``} in ${said(room)} clears its walls, its doors${site.nearStair ? ", its stair" : ""}${site.nearGap ? ", the voids and shafts on its floor" : ""} and the pieces before it${
              backing ? `. The ${use} run needs space for the pieces side by side${backing}` : ""
            }`;
      };
      /** Keep the failed item's own geometry or checks, even when the room is empty. */
      const leftOut = (dropped: readonly Dropped[], kept: readonly Placed[]): void => {
        const empty = kept.length === 0;
        for (const d of dropped) {
          reportedUses.add(d.use);
          const why = d.codes || d.exhausted ? trials(d) : nowhere(d);
          const where =
            empty && uses.length === 1 && !d.codes && !d.exhausted
              ? ""
              : `the ${d.use} pieces were left out of ${said(room)} — `;
          note(room, where + why + setReport + (empty ? " — the room was left empty" : ""), d.codes ?? undefined);
        }
        // A shared requirement (bath and WC) enters the union just once. Its
        // other use may have no separate group or candidate failure to report.
        for (const use of uses) {
          if (reportedUses.has(use)) continue;
          const missing = (FURNISH_TABLE[use] ?? []).filter(
            (i) => i.required && !kept.some((p) => p.item.category === i.category),
          );
          if (missing.length)
            note(
              room,
              `the ${use} use of ${said(room)} still needs ${code(missing.map((i) => i.category))} shared with another use`,
            );
        }
      };

      /**
       * One defining piece placed by the lint's own search (`pasteSet`, the statement the
       * `W_ROOM_MISSING_DEFINING` hint quotes), measured on the plan with `placed` written, and
       * kept only when the gate accepts it. A statement in the `at (x,y)` form (a polygon room's)
       * is not taken: the stage never writes one. Charge the compile check to
       * the room's budget and verify the resolved footprint before accepting it.
       * An empty reason means the search itself had no position to offer.
       */
      const hinted = (placed: Placed[], use: UseKind, item: FurnishItem): Placed | string => {
        if (budget === 0) return "the room's check budget ran out before checking a hint";
        const src = render(placed.map((p) => p.text));
        const now = resolvePlan(src, env);
        const ir = st.level === undefined ? now.ir : now.levels.find((l) => l.level === st.level)?.ir;
        const here = ir?.elements.find((e): e is RRoom => e.kind === "room" && e.id === room.id);
        if (!ir || !here) return "the hint could not be checked on this floor";
        const ctx = buildLintContext(ir, DEFAULT_RULESET, LINT_RULES, st.building);
        const paste = pasteSet(ctx, here, [item]);
        if ("failure" in paste) {
          if (paste.failure === "no-room" || paste.failure === "no-wall") return "";
          if (paste.failure === "unverified") return "the search reached its limit before it could verify the hint";
          return pasteFailureWhy(ctx, paste.failure, item.category);
        }
        const text = paste.stmts[0];
        if (!text) return "the hint supplied no placement";
        if (text.includes(" at (")) return "the hint used absolute coordinates, which furnish does not write";
        budget--;
        const candidate = render([...placed.map((p) => p.text), text]);
        const codes = refusal(candidate);
        if (codes) return `the hint failed its checks (${codes.join(", ")})`;
        // The hint comes from lint's search, outside Site.fits. Read the actual
        // footprint on this floor before accepting its more permissive placement.
        const result = resolvePlan(candidate, env);
        const floor = st.level === undefined ? result.ir : result.levels.find((l) => l.level === st.level)?.ir;
        if (!floor) return "the hint did not pass the floor and wall checks";
        // The room had no declarations. The hint is the last one inserted here.
        let wall: boolean | undefined;
        let front = false;
        for (const e of floor.elements) {
          if (e.kind !== "furniture" || e.room !== room.id) continue;
          wall = offWalls(footOf(e));
          front = segs.length > 0 && frontDepth(e.category) > 0;
          if (wall === false) return "the hint did not pass the floor and wall checks";
        }
        // The hint bypasses Site.fits. Its footprint check says nothing about the front strip.
        const unchecked = pendingWallCheck(wall, front ? undefined : true);
        return {
          item,
          use,
          text,
          ...(unchecked ? { unchecked } : {}),
          rect: { x: 0, y: 0, w: 0, h: 0 },
          strip: null,
          edge: null,
          middle: false,
          against: false,
          lo: 0,
          hi: 0,
          depth: 0,
        };
      };

      /**
       * Accept `placed`, judging each use it furnishes by the pieces that define it
       * (`definingItems`, the reading `W_ROOM_MISSING_DEFINING` lints). The gate does not count
       * that code (see {@link JUDGED_BY_PIECES}); it is judged here, per use, on the finished
       * set. A defining piece the stage's candidates have no position for is tried with the lint's
       * own placement search ({@link hinted}); a use whose defining piece neither search places is
       * left out whole, and what remains is checked once more before it is kept.
       */
      const settle = ({ pieces: placed, dropped, optional }: Proposal): void => {
        const families = new Set(placed.flatMap((p) => servedBy(p.text.split(" ")[1] ?? "")));
        const holds = (i: FurnishItem): boolean => [i.category, ...(i.or ?? [])].some((w) => families.has(familyOf(w)));
        type Missing = { use: UseKind; item: FurnishItem; hint: string };
        const lacking: Missing[] = [];
        // A defining piece the stage did not place: its own candidates (corners and wall middles,
        // beside the run it already placed) had no position the gate accepts, or its bounded tries
        // never reached one. Ask the lint's placement search, the one the rule's hint quotes,
        // before giving the use up: a use is never written without the piece that defines it,
        // so `finish` raises no W_ROOM_MISSING_DEFINING on a use it furnished.
        for (const use of [...new Set(placed.map((p) => p.use))])
          for (const item of definingItems(use))
            if (!holds(item)) {
              const extra = hinted(placed, use, item);
              if (typeof extra === "string") lacking.push({ use, item, hint: extra });
              else placed = [...placed, extra];
            }
        if (lacking.length === 0) {
          accept(room, uses, placed);
          leftOut(dropped, placed);
          return;
        }
        const out = new Set(lacking.map((l) => l.use));
        const remaining = placed.filter((p) => !out.has(p.use));
        const words = (i: FurnishItem): string => [i.category, ...(i.or ?? [])].map((w) => `\`${w}\``).join(" or ");
        const why = (l: Missing): string => {
          const attempt = optional.find((d) => d.use === l.use && d.item === l.item);
          const name = words(l.item);
          const definition = `the piece that defines a ${useNoun(l.use)} (\`${JUDGED_BY_PIECES}\`)`;
          const details = attempt ? obstacles(attempt.blocked) : "";
          if (!attempt?.tried && !l.hint && !setReport && !details)
            return `furnish found no position for its ${name}, ${definition}`;
          const rejected = attempt?.codes ? `. The checks found problems (${attempt.codes.join(", ")})` : "";
          const hint = l.hint ? ` — ${l.hint}` : "";
          const action = attempt?.tried ? `tried ${positions(attempt.tried)} separately for` : "could not place";
          return `furnish ${action} ${name}, ${definition}${rejected}${hint}${details}${setReport}`;
        };
        const check = remaining.length > 0 && budget > 0;
        if (check) budget--;
        const keep = check && refusal(render(remaining.map((p) => p.text))) === null;
        if (!keep && together()) return;
        if (keep) accept(room, uses, remaining);
        for (const l of lacking) {
          reportedUses.add(l.use);
          note(
            room,
            uses.length === 1
              ? `${said(room)} was left empty — ${why(l)}`
              : `the ${l.use} pieces were left out of ${said(room)} — ${why(l)}`,
            [JUDGED_BY_PIECES],
          );
        }
        if (!keep) {
          for (const use of new Set(remaining.map((p) => p.use))) {
            reportedUses.add(use);
            const why = check ? "the remaining layout failed its checks" : "the room's check budget ran out";
            note(room, `the ${use} pieces were left out of ${said(room)} — ${why}`);
          }
        }
        leftOut(dropped, keep ? remaining : []);
      };

      /**
       * The upgrade of a room's first proposal (CV-F1): the same uses laid out again, a kitchen's in
       * {@link landingItems} order (the hob between two worktops: NKBA guideline 17, 305 mm of landing
       * one side and 381 mm the other; either module is wider than both), on a reading of the room
       * that keeps every WC's access zone clear (Approved Document M vol 1, Diagram 2.5: `wcZoneClear`).
       * It is tried only when it can improve the room (a kitchen use, or a WC of `first` with a piece
       * in its zone), and kept only when it lands the hob both sides or clears the zone, holds every
       * piece `first` holds (a multiset, by word) and every piece that defines its uses, and raises no
       * code (drafting ones included) more often than the plan with `first` (`accepted`, its codes:
       * only a first proposal the gate took is upgraded). Otherwise `first` stands, as before.
       * In a kitchen with both named and unnamed walls, the original layout and the room-edge
       * layout share one upgrade allowance ({@link MAX_UPGRADE_CHECKS_PER_ROOM}). Each further
       * check spends one of the room's remaining piece checks, even on the second search.
       */
      let upgrades = MAX_UPGRADE_CHECKS_PER_ROOM;
      const upgradeOf = (
        site: Site,
        first: readonly Placed[],
        accepted: FurnishCodes,
        landless = false,
      ): Placed[] | null => {
        const uses = new Set(first.map((p) => p.use));
        const families = new Set(first.flatMap((p) => servedBy(wordOf(p))));
        const held = (i: FurnishItem): boolean => [i.category, ...(i.or ?? [])].some((w) => families.has(familyOf(w)));
        if (
          opts.upgrade === false ||
          (upgrades === 0 && budget === 0) ||
          ![...uses].every((u) => definingItems(u).every(held))
        )
          return null;
        const zone = wcWorld([], wcSrc);
        const kitchens = groups.filter((g) => uses.has(g.use) && landingItems(g.items) !== null);
        if (kitchens.length === 0 && !intruded(first, zone)) return null;
        const up = siteOf(zone, site.original);
        const count = (set: readonly Placed[]): Map<string, number> => {
          const m = new Map<string, number>();
          for (const p of set) m.set(wordOf(p), (m.get(wordOf(p)) ?? 0) + 1);
          return m;
        };
        const held1 = count(first);
        /** A layout, or null when it lacks a piece of `first` or holds more than {@link MAX_PIECES_PER_ROOM}
         *  (one more in a `landless` room whose hob it lands: the second worktop, CV11). */
        const complete = (got: Placed[], landed: boolean): { got: Placed[]; landed: boolean } | null => {
          const now = count(got);
          const most = MAX_PIECES_PER_ROOM + (landless && landed ? 1 : 0);
          if (got.length > most || [...held1].some(([w, n]) => (now.get(w) ?? 0) < n)) return null;
          // Reject the whole upgrade before checking it. Moving one piece
          // around a wall here would let a different layout jump ahead of
          // the hob-first fallback even when the latter is already clear.
          return got.every(clearPiece) ? { got, landed } : null;
        };
        // With `trim`, a layout offers no optional piece `first` lacks (the gate left it out), the
        // hob's second worktop excepted.
        const wanted = (items: readonly FurnishItem[], trim: boolean, second?: FurnishItem): FurnishItem[] =>
          trim ? items.filter((i) => i.required || i === second || held(i)) : [...items];
        // The layout in {@link landingItems} order: each piece at its first position. Geometry only.
        const lay = (trim: boolean): { got: Placed[]; landed: boolean } | null => {
          const got: Placed[] = [];
          const seconds: FurnishItem[] = [];
          for (const g of groups) {
            if (!uses.has(g.use)) continue;
            const land = landingItems(g.items);
            if (land) seconds.push(land.second);
            const items = wanted(land?.items ?? g.items, trim, land?.second);
            for (const [i, item] of items.entries()) {
              const [c] = up.candidates(item, g.use, got, runAfter(items, i), land ? items.slice(i + 1) : []);
              if (c) got.push(c);
              else if (item.required) return null;
            }
          }
          return complete(
            got,
            seconds.some((s) => got.some((p) => p.item === s)),
          );
        };
        // CV11: the layout with each kitchen's hob run laid first ({@link runFirstOrder}), trimmed.
        // Its first worktop is tried at every position the stage's candidates give it where the hob
        // and the second worktop can then join it, in their fixed order, and the first position at
        // which the second worktop and every required piece then stand is kept; the other pieces
        // stand round the run at their first position, and a piece against a wall with no corner
        // or middle left takes one abutting a placed piece, its front strip or a door's approach
        // (`Site.abutting`, as a wet room's set does). Geometry only; null when no position lands.
        const layRunFirst = (): { got: Placed[]; landed: boolean } | null => {
          const got: Placed[] = [];
          for (const g of groups) {
            if (!uses.has(g.use)) continue;
            const land = landingItems(g.items);
            if (!land) {
              const items = wanted(g.items, true);
              for (const [i, item] of items.entries()) {
                const [c] = up.candidates(item, g.use, got, runAfter(items, i));
                if (c) got.push(c);
                else if (item.required) return null;
              }
              continue;
            }
            const items = wanted(runFirstOrder(land.items), true, land.second);
            const needed = (item: FurnishItem): boolean => item.required || item === land.second;
            let done: Placed[] | null = null;
            for (const start of up.candidates(items[0]!, g.use, got, items.slice(1, HOB_RUN))) {
              const mine = [start];
              for (const [i, item] of items.entries()) {
                if (i === 0) continue;
                const row = [...got, ...mine];
                const after = i < HOB_RUN - 1 ? items.slice(i + 1, HOB_RUN) : runAfter(items, i);
                const [c] = up.candidates(item, g.use, row, after);
                const p = c ?? (DETAIL[item.category]?.run ? undefined : up.abutting(item, g.use, row)[0]);
                if (p) mine.push(p);
                else if (needed(item)) break;
              }
              if (items.every((item) => !needed(item) || mine.some((p) => p.item === item))) {
                done = mine;
                break;
              }
            }
            if (done === null) return null;
            pushAll(got, done);
          }
          return complete(got, true);
        };
        // The layouts tried, in order. CV-F1's own first: kept when it lands the hob or clears a WC's
        // zone, as before. In a `landless` room (`first` raises `W_HOB_NO_LANDING`, CV11) also the
        // same order trimmed, then the hob's run first; each that lands is checked in turn until one
        // is taken, the first check charged to the upgrade's budget and each further one to the
        // room's piece budget.
        const ways: Placed[][] = [];
        const own = lay(false);
        if (own !== null && (own.landed || intruded(first, zone))) ways.push(own.got);
        if (landless && kitchens.length > 0) {
          const same = (a: readonly Placed[], b: readonly Placed[]): boolean =>
            a.length === b.length && a.every((p, i) => p.text === b[i]!.text);
          for (const way of [lay(true), layRunFirst()])
            if (way?.landed && !ways.some((w) => same(w, way.got))) ways.push(way.got);
        }
        for (const got of ways) {
          if (upgrades > 0) upgrades--;
          else if (budget > 0) budget--;
          else break;
          if (refusal(render(got.map((p) => p.text))) === null && !exceeds(measured, accepted)) return got;
        }
        return null;
      };

      // Keep proposals local until we know which one to settle. Both searches draw from
      // the same room budget and measure against the same previously accepted rooms.
      const landless = (codes: FurnishCodes): boolean => gainedCodes(before, codes).includes(NAMED_NOT_GATED);
      const propose = (site: Site): Proposal => {
        // First proposal: use by use, the first candidate of every piece that clears the room's
        // geometry. A use whose required piece has no position is left out whole.
        const first: Placed[] = [];
        const absent: Dropped[] = [];
        const optional: Dropped[] = [];
        for (const g of groups) {
          const mine: Placed[] = [];
          let missing: Dropped | null = null;
          for (const [i, item] of g.items.entries()) {
            const blocked: Blockers = {};
            const [c] = site.candidates(item, g.use, [...first, ...mine], followers(g.items, i), [], blocked);
            if (c) {
              mine.push(c);
              continue;
            }
            const failure = { use: g.use, item, blocked, codes: null };
            if (item.required) {
              missing = failure;
              break;
            }
            optional.push(failure);
          }
          if (missing) absent.push(missing);
          else pushAll(first, mine);
        }
        if (first.length === 0) return { pieces: first, dropped: absent, optional };
        budget--;
        const blocking = refusal(render(first.map((p) => p.text)));
        if (blocking === null) {
          // A refused upgrade changes measured. Compare the proposal we actually keep.
          const accepted = measured;
          const upgraded = upgradeOf(site, first, accepted, landless(accepted));
          return {
            pieces: upgraded ?? first,
            dropped: absent,
            optional,
            landless: landless(upgraded ? measured : accepted),
          };
        }

        // Refused: place the pieces one at a time, each kept only when the plan stays no worse.
        // A use whose required piece is refused is left out whole.
        const kept: Placed[] = [];
        const dropped: Dropped[] = [];
        optional.length = 0;
        // The codes of the last set the gate took, and how many pieces it held (CV11, below).
        let took: { codes: FurnishCodes; pieces: number } | null = null;
        for (const g of groups) {
          const mine: Placed[] = [];
          let failed: Dropped | null = null;
          for (const [i, item] of g.items.entries()) {
            let ok = false;
            let tried = 0;
            const rejected = new Set<string>();
            const blocked: Blockers = {};
            const candidates = site.candidates(item, g.use, [...kept, ...mine], followers(g.items, i), [], blocked);
            for (const c of candidates) {
              if (tried === MAX_CHECKS_PER_PIECE || budget === 0) break;
              tried++;
              budget--;
              const refused = refusal(render([...kept, ...mine, c].map((p) => p.text)));
              if (refused === null) {
                mine.push(c);
                took = { codes: measured, pieces: kept.length + mine.length };
                ok = true;
                break;
              }
              for (const code of refused) rejected.add(code);
            }
            if (!ok) {
              const attempt = {
                use: g.use,
                item,
                tried,
                blocked,
                codes: rejected.size ? [...rejected] : null,
                exhausted: budget === 0 && candidates.length > 0,
              };
              if (item.required) {
                failed = attempt;
                break;
              }
              optional.push(attempt);
            }
          }
          if (failed) dropped.push(failed);
          else pushAll(kept, mine);
        }
        if (kept.length === 0) return { pieces: kept, dropped, optional };
        // CV11: the pieces the gate took one at a time leave a hob with no landing (they raise
        // `W_HOB_NO_LANDING`): the room is laid out again as a first proposal the gate took is
        // ({@link upgradeOf}, the hob's run first included), against the codes of the set kept. Those
        // are the last set the gate took when it holds every piece kept; otherwise one piece check
        // measures them.
        let codes = took !== null && took.pieces === kept.length ? took.codes : null;
        if (codes === null && budget > 0 && groups.some((g) => landingItems(g.items) !== null)) {
          budget--;
          if (refusal(render(kept.map((p) => p.text))) === null) codes = measured;
        }
        const upgraded = codes && landless(codes) ? upgradeOf(site, kept, codes, true) : null;
        return {
          pieces: upgraded ?? kept,
          dropped,
          optional,
          landless: codes ? landless(upgraded ? measured : codes) : undefined,
        };
      };
      // On a mixed wall the edge search can spend the whole budget on rejected
      // placements. Secure the previous layout first, then use only the checks left.
      const mixed = site.hasNamed && site.hasUnnamed && uses.some(hasRun);
      const previous = mixed ? propose(siteOf(null, true)) : null;
      let result = previous && budget === 0 ? previous : propose(site);
      if (previous && previous !== result) {
        const count = (pieces: Placed[]): number => pieces.reduce((n, p) => n + Number(hasRun(p.use)), 0);
        const was = count(previous.pieces);
        const now = count(result.pieces);
        // A larger kitchen can take space from the other uses. At equal capacity
        // preserve each shared use's defining piece, even if another piece was added.
        const loses = (word: string): boolean =>
          previous.pieces.some((p) => wordOf(p) === word) && !result.pieces.some((p) => wordOf(p) === word);
        const lostSeatOrTable = now === was && (loses("sofa") || loses("dining_table"));
        const lostLanding = was > 0 && previous.landless === false && result.landless !== false;
        if (now < was || lostLanding || lostSeatOrTable) result = previous;
      }
      if (result.pieces.length > 0) settle(result);
      else if (!together()) leftOut(result.dropped, []);
    };
    for (const room of todo) turns.push({ room, block, judge, on: -1, furnished: false });
  }

  /**
   * The rooms are judged in storey and room order, each on the plan with every room furnished
   * before it. A room left empty was judged on a plan without the rooms furnished after it, and the
   * lint is not monotone in furniture: a later room's pieces can move a walk's measured end in that
   * room (`roomRep`, `src/analyze/circulation.ts`) and so let the earlier room's pieces pass (RM9.234).
   * So a room left empty on a plan a later room has since changed is judged again, in room order,
   * until no room was. Each round that furnishes a room furnishes one fewer empty room, so this
   * ends; and when it does, every room left empty was judged on the plan returned, with the run's
   * lines inserted exactly where a second run inserts its own ({@link insertionPoint}: after the last
   * `furniture` statement), so a second run judges each the same way and changes nothing.
   *
   * Reserve a whole judgement for every room a round would revisit.
   * The initial measure is outside checks.
   */
  const perRoom = MAX_CHECKS_PER_ROOM;
  const paid = rooms * perRoom;
  for (
    let stale = turns;
    stale.length > 0 && checks + stale.length * perRoom <= paid;
    stale = turns.filter((t) => !t.furnished && t.on < accepted)
  ) {
    for (const t of stale) {
      run = t.block;
      notesOf.set(t.room, []);
      const was = accepted;
      t.judge(t.room);
      t.furnished = accepted !== was;
      t.on = accepted;
    }
  }
  // The stage's own notes, in storey and room order (a room keeps its place from its first judgement).
  for (const n of notesOf.values()) pushAll(unresolved, n);

  const written = runs.filter((r) => r.lines.length > 0);
  if (written.length === 0) return none(reported(), checks, rooms);
  const inserts = written.map((r) => ({ at: r.at, text: r.wrap(r.lines) }));
  return {
    source: render([]),
    changes,
    unresolved: reported(inserts),
    changed: true,
    checks,
    rooms,
    inserts,
  };
}

/**
 * Why a room of a placed component stays empty, and what the author can do. Its statement lives in
 * the component, so it is one room in every instance; a piece for this instance alone is written
 * where the instance is placed, naming the room by its dotted id, which a plan body resolves as it
 * resolves any room (`test/finish-furnish.test.ts` pastes this advice). The stage writes neither:
 * which of the two the author means is the author's decision.
 */
const instanceAdvice = (room: RRoom, body: string): string =>
  `it belongs to a placed component instance, which finish leaves to you: furnish the component, or write \`furniture … in ${room.id}\` in ${body}`;

/** One storey the stage furnishes: on a plan of several, with the building it stands in. */
interface Storey {
  ir: ResolvedPlan;
  /** Its level number; absent on a single-storey plan. */
  level?: number;
  /** What `lint()` reads this storey with; absent on a single-storey plan, which reads none. */
  building?: BuildingContext;
}

/** The storeys of a resolved plan, as `lint()` reads them; a single-storey plan is its own one. */
function storeysOf(ir: ResolvedPlan, levels: readonly ResolvedLevel[]): Storey[] {
  if (levels.length === 0) return [{ ir }];
  return lintStoreys(ir, levels, DEFAULT_RULESET.tolMm).map((st) => ({
    ir: st.ir,
    level: st.level!,
    ...(st.building ? { building: st.building } : {}),
  }));
}

/**
 * The flights of the storeys either side that pass through storey `i`'s floor, each by the pieces
 * it stands on: one rising from below arrives through this floor, one coming down from above lands
 * on it. A shaft whose stop here matches is already in this storey's stair zones; these hold the
 * rest, an id with no stop here (`W_STAIR_UNMATCHED`) and a stop that stands elsewhere.
 */
function flightsThrough(storeys: readonly Storey[], i: number): BBox[] {
  const going = (st: Storey | undefined, dir: VerticalDir): BBox[] =>
    (st ? verticalsOf(st.ir) : []).flatMap((v) => (v.kind !== "elevator" && v.dir === dir ? piecesOf(v) : []));
  return [...going(storeys[i - 1], "up"), ...going(storeys[i + 1], "down")];
}

/**
 * Floor a storey has no use of: its own `void`s, each a hole in THIS storey's plate (one on the
 * storey above is headroom here, one below is that storey's floor), and its lifts and escalators,
 * as `W_FURNITURE_ON_VOID` reads them ({@link floorGapsOf}): a position on them is refused here.
 * Read on every storey, a single-storey plan's included (CR2 group D): that plan's `void` used to be
 * skipped, so `finish` stood a sofa over a stairwell.
 */
function floorGaps(st: Storey): BBox[] {
  return floorGapsOf(st.ir.elements).map((g) => g.rect);
}

const counted = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;
const positions = (n: number) => counted(n, "position");

/** Evidence from just one candidate list, before the compile checks. */
interface Blockers {
  columns?: number;
  walls?: number;
  windows?: number;
  curves?: number;
  run?: { count: number; followers: string[]; short: boolean };
}

const obstacles = (blocked: Blockers): string => {
  const hits: string[] = [];
  if (blocked.columns) hits.push(`${positions(blocked.columns)} blocked by a column`);
  if (blocked.walls) hits.push(`${positions(blocked.walls)} too close to a wall`);
  if (blocked.windows) hits.push(`${positions(blocked.windows)} at a window`);
  if (blocked.curves)
    hits.push(`${positions(blocked.curves)} near a doorway in a curved wall whose clear floor is not measured`);
  return hits.length ? `. The search ruled out candidates including ${hits.join(" and ")}` : "";
};

/** Evidence stays with the proposal actually selected on a mixed wall. */
interface Proposal {
  pieces: Placed[];
  dropped: Dropped[];
  optional: Dropped[];
  landless?: boolean;
}

/** The search for one piece that was left out. An optional piece can still define its use. */
interface Dropped {
  blocked: Blockers;
  use: UseKind;
  item: FurnishItem;
  codes: string[] | null;
  /** Individual position checks, excluding the joint proposal and wet sets. */
  tried?: number;
  exhausted?: boolean;
}

const trials = (d: Dropped): string => {
  const n = d.tried ?? 0;
  const piece = `the required \`${d.item.category}\``;
  if (!n && d.exhausted) return `the room's check budget ran out before testing ${piece} separately`;
  const problem = d.codes?.includes(NARROW) ? "new or worse problems" : "additional problems";
  const why = `furnish tried ${positions(n)} for ${piece} separately. The checks found ${problem} (${d.codes?.join(", ")})`;
  return d.exhausted ? `${why}. The room's check budget ran out` : why;
};

/**
 * A room's uses that have a row in the table: the uses with a wall run first, so the run
 * gets a whole wall before a free-standing piece claims it, then the larger required
 * footprint first.
 */
function usesOf(room: RRoom): UseKind[] {
  const weight = (u: UseKind): number =>
    (FURNISH_TABLE[u] ?? [])
      .filter((i) => i.required)
      .reduce((sum, i) => {
        const [along, depth] = footprints(i.category, i)[0] ?? [0, 0];
        return sum + along * depth;
      }, 0);
  return [...roomUses(room)]
    .filter((u) => (FURNISH_TABLE[u]?.length ?? 0) > 0)
    .map((u, i) => ({
      u,
      i,
      w: weight(u),
      free: (FURNISH_TABLE[u] ?? []).some((x) => x.place === "wall") ? 0 : 1,
    }))
    .sort((a, b) => a.free - b.free || b.w - a.w || a.i - b.i)
    .map((x) => x.u);
}

/** The pieces a set of uses asks for, use by use: the union, each catalogue word once, capped. */
function groupsFor(
  uses: readonly UseKind[],
  capped: (use: UseKind, missing: string[]) => void,
): Array<{ use: UseKind; items: FurnishItem[] }> {
  const seen = new Set<string>();
  const out: Array<{ use: UseKind; items: FurnishItem[] }> = [];
  for (const use of uses) {
    const items: FurnishItem[] = [];
    const missing: string[] = [];
    for (const item of FURNISH_TABLE[use] ?? []) {
      if (seen.has(item.category)) continue;
      if (seen.size >= MAX_PIECES_PER_ROOM) {
        if (item.required) missing.push(item.category);
        continue;
      }
      seen.add(item.category);
      items.push(item);
    }
    if (missing.length) capped(use, missing);
    else if (items.length > 0) out.push({ use, items });
  }
  return out;
}

/** The required pieces after `items[i]` that must stand in its run: it is placed where they fit. */
const followers = (items: readonly FurnishItem[], i: number): FurnishItem[] =>
  items.slice(i + 1).filter((f) => f.required && DETAIL[f.category]?.run === true && !DETAIL[f.category]?.spill);

/**
 * {@link followers} in {@link landingItems} order, where a `spill` worktop comes before the hob: a
 * spilled piece re-anchors the run, so nothing past it constrains `items[i]`.
 */
const runAfter = (items: readonly FurnishItem[], i: number): FurnishItem[] => {
  const rest = items.slice(i + 1);
  const cut = rest.findIndex((f) => spills(f));
  return (cut < 0 ? rest : rest.slice(0, cut)).filter((f) => f.required && DETAIL[f.category]?.run === true);
};

/**
 * A use's pieces in the order an upgrade places them (CV-F1), when the use has a cooking surface and
 * a landing worktop after it: the worktop moves to just before the hob, and a copy of it, optional,
 * goes just after it, so the run reads sink | counter | hob | counter, each `run` piece next to the
 * last. `second` is that copy; `null` for any other use.
 */
function landingItems(items: readonly FurnishItem[]): { items: FurnishItem[]; second: FurnishItem } | null {
  const hob = items.findIndex((i) => isCookingSurface(i.category));
  const land = items.findIndex((i, k) => k > hob && i.required && DETAIL[i.category]?.landing === true);
  if (hob < 0 || land < 0) return null;
  const second: FurnishItem = { ...items[land]!, required: false };
  const out = items.filter((_, k) => k !== land);
  out.splice(hob, 0, items[land]!);
  out.splice(hob + 2, 0, second);
  return { items: out, second };
}

/** The hob's run in {@link landingItems} order: worktop, hob, worktop. */
const HOB_RUN = 3;

/**
 * A kitchen's pieces in {@link landingItems} order with the hob's run moved to the front (CV11): the
 * worktop, the hob and the second worktop are placed first, each where the ones after it in the run
 * can still join it, and the sink and every other piece then stand round them. The upgrade tries it
 * only when the {@link landingItems} order lands no hob.
 */
function runFirstOrder(items: readonly FurnishItem[]): FurnishItem[] {
  const at = items.findIndex((i) => isCookingSurface(i.category)) - 1;
  return [...items.slice(at, at + HOB_RUN), ...items.slice(0, at), ...items.slice(at + HOB_RUN)];
}

/** The word a proposed piece is written with. */
const wordOf = (p: Placed): string => p.text.split(" ")[1] ?? p.item.category;

/** A proposed piece as the clearance measures read furniture: its word, footprint and turn. */
const pieceOf = (p: Placed): RFurniture =>
  ({
    category: wordOf(p),
    at: { x: p.rect.x, y: p.rect.y },
    size: { w: p.rect.w, h: p.rect.h },
    rotate: p.edge === null ? 0 : rotateForBackEdge(p.edge),
  }) as RFurniture;

/** Does a WC of `set` have another piece of `set` in its access zone ({@link wcZoneClear})? */
function intruded(set: readonly Placed[], walls: ClearWorld): boolean {
  const pieces = set.map(pieceOf);
  return pieces.some(
    (f, i) =>
      isWc(f.category) &&
      !wcZoneClear(
        f,
        pieces.filter((_, j) => j !== i),
        walls,
      ),
  );
}

/** Does `after` hold any code more often than `ref`, drafting ones included, on any ruleset or storey? */
function exceeds(after: FurnishCodes, ref: FurnishCodes): boolean {
  const more = (now: ReadonlyMap<string, number>, was: ReadonlyMap<string, number> | undefined): boolean =>
    [...now].some(([c, n]) => n > (was?.get(c) ?? 0));
  return (
    after.errors ||
    more(after.codes, ref.codes) ||
    [...(after.profiles ?? [])].some(([k, m]) => more(m, ref.profiles?.get(k))) ||
    [...(after.storeys ?? [])].some(([k, m]) => more(m, ref.storeys?.get(k)))
  );
}

/**
 * A wet room's pieces placed together (PS2.45). The piece-by-piece run stands the pan at its
 * first clear position and then looks for the basin and the bath or shower around it; when the
 * pan's first position leaves no room for them, the room was left empty although another pan
 * position fitted the whole set. Here every piece of the room's row (`wc`, `basin`, and in a
 * bathroom the `bathtub` or `shower` that defines it: each is required in the set) is placed
 * together, from an ordered list of layouts:
 *
 * - one layout per position the stage's own candidates give the pan (`Site.candidates`, its
 *   fixed order: the walls with no door first, then corners before the middle);
 * - the layout is the first completion of that pan in the same candidate order, depth first
 *   (basin, then bath or shower), in which every piece clears the room's geometry
 *   (`Site.fits`: the clear floor, each door's approach and swing, the pieces before it and
 *   their front strips) and every pan's two sides keep the strictest ruleset's
 *   `wcSideClearanceMm` to the walls and the other pieces, measured with `W_WC_SIDE_CLEARANCE`'s
 *   own strips and obstacles (`measureWcSides`, `wcWorld`);
 * - each layout is offered to `accepts` (one compile check under the never-worse gate) and the
 *   first it accepts is the set. At most {@link MAX_SET_CHECKS_PER_ROOM} layouts are checked.
 *
 * Positions: the stage's own candidates, then the abutting ones (`Site.abutting`: one end of the
 * piece against the end of a placed piece, of its front strip, or of a door's approach on the
 * room's floor), each statement once.
 *
 * Bounded: on each of at most four walls a piece has three slots plus `2 × (a + 2p)` abutting
 * positions, per word and footprint (`a` door approaches on the room's floor, `p` pieces before
 * it, at most two), so one room visits a fixed polynomial in `a` of partial sets, with no compile
 * check among them, and checks at most {@link MAX_SET_CHECKS_PER_ROOM}. No layout, or none
 * accepted: null, and the room stays empty.
 */
function wetSet(
  site: Site,
  groups: ReadonlyArray<{ use: UseKind; items: FurnishItem[] }>,
  wcSrc: WcWorldSource,
  canCheck: () => boolean,
  accepts: (texts: string[]) => boolean,
): Placed[] | null {
  const items = groups.flatMap((g) => g.items.map((item) => ({ item, use: g.use })));
  const head = items[0];
  if (head === undefined || !isWc(head.item.category)) return null;
  /** A piece's positions: the stage's own candidates, then the abutting ones, each text once. */
  const positions = (item: FurnishItem, use: UseKind, set: readonly Placed[]): Placed[] => {
    const out = new Map<string, Placed>();
    for (const p of [...site.candidates(item, use, set), ...site.abutting(item, use, set)])
      if (!out.has(p.text)) out.set(p.text, p);
    return [...out.values()];
  };
  /** The first completion of `set` with `items[i..]`, depth first in candidate order. */
  const complete = (i: number, set: Placed[]): Placed[] | null => {
    const next = items[i];
    if (next === undefined) return set;
    for (const c of positions(next.item, next.use, set)) {
      const row = [...set, c];
      if (!wcSidesClear(row, wcSrc)) continue;
      const done = complete(i + 1, row);
      if (done) return done;
    }
    return null;
  };
  for (const pan of positions(head.item, head.use, [])) {
    if (!canCheck()) break;
    if (!wcSidesClear([pan], wcSrc)) continue;
    const set = complete(1, [pan]);
    if (set === null) continue;
    if (accepts(set.map((p) => p.text))) return set;
  }
  return null;
}

/**
 * Does every pan in `set` keep the strictest ruleset's side clearance ({@link WC_SIDE_MM}) to
 * the walls and to the other pieces of the set? The pieces are read as `W_WC_SIDE_CLEARANCE`
 * reads furniture, with the rule's own strips and obstacles, so a set this passes raises the
 * code only through a piece outside the room, which the compile check then refuses.
 */
function wcSidesClear(set: readonly Placed[], src: WcWorldSource): boolean {
  const pieces = set.map(pieceOf);
  const world = wcWorld(pieces, src);
  return pieces.every((f, i) => {
    if (!isWc(f.category)) return true;
    const m = measureWcSides(set[i]!.rect, f.rotate, WC_SIDE_MM, world, f);
    return m === null || !m.sides.some((s) => isShort(s, m.depth));
  });
}

function footprints(category: string, item: FurnishItem): ReadonlyArray<readonly [number, number]> {
  if (item.sizes && category === item.category) return item.sizes;
  const fp = defaultFootprint(category);
  return fp ? [[fp.along, fp.depth]] : (item.sizes ?? []);
}

/**
 * Does the piece stand on the room's floor? Its footprint is tested against the room's
 * SHAPE — the polygon (a circle's tessellation), else the rectangle — never the room's
 * bounding box, so a piece in the notch of an L is not the L's. "On" is interiors
 * overlapping by more than 1 mm, the measure {@link rectsOverlap} uses: a piece against a
 * partition shares the wall band with the room on its far side, and is not in it.
 *
 * `eps` is that 1 mm. {@link beyondBand}'s footprint passes 0: the band is already taken
 * off, so any reach past it counts, exactly where `W_FIXTURE_WRONG_ROOM` starts to fire.
 */
function standsIn(foot: BBox, floor: readonly Point[], eps = 1): boolean {
  if (polygonsOverlap(rectRing(foot), floor, eps)) return true;
  // A footprint whose every edge lies on the floor's boundary (a piece the size of the
  // room) has no vertex or edge midpoint strictly inside the floor; its centre is. So does a
  // footprint {@link beyondBand} shrank to a line or a point.
  const c = { x: foot.x + foot.w / 2, y: foot.y + foot.h / 2 };
  return distToPolygonEdge(c, floor) > eps && pointInPolygon(c.x, c.y, floor);
}

const footOf = (f: RFurniture): BBox => ({ x: f.at.x, y: f.at.y, w: f.size.w, h: f.size.h });
/**
 * The footprint less the band a piece may hang into a neighbouring room before its `in`
 * reads as wrong: {@link ROOM_CONTAINMENT_SLACK_MM} on every side, the band of
 * `W_FIXTURE_WRONG_ROOM` (`rectInRoomBox`, which shrinks the same way — a piece smaller
 * than twice the band shrinks to its centre).
 */
function beyondBand({ x, y, w, h }: BBox): BBox {
  const m = Math.min(ROOM_CONTAINMENT_SLACK_MM, w / 2, h / 2);
  return { x: x + m, y: y + m, w: w - 2 * m, h: h - 2 * m };
}

/** {@link footOf} by what the piece's symbol covers of it: the two runs of an L-sofa, not the floor between them. */
const feetOf = (f: RFurniture): BBox[] => bodiesOf(f).map((b) => b.rect);

/** The pieces a room lacks for one use: for each, the words that would do. */
interface Lacks {
  use: UseKind;
  words: string[][];
}

/** A room that is not empty, and why it is reported. */
type Reported =
  /** It holds furniture, but not every piece its uses require, or one more that `lint` warns of (`linted`). */
  | { room: RRoom; missing: Lacks[]; linted: Lacks[] }
  /** Nothing stands on its floor; the pieces declared `in` it stand outside it. */
  | { room: RRoom; strayed: string[] };

/**
 * The rooms of one storey, by what they hold: `empty` (a use with a row in the table, no piece;
 * the stage furnishes it), `reported` (never topped up, and said why: a partly furnished room, or
 * a room of ANY use whose only pieces are declared in it but stand elsewhere, a defect the author
 * must fix) and `unlisted` (no row in the table, nothing on its floor and nothing declared in it:
 * the stage has no pieces for it and only says so). A room holding every required piece is in none
 * of them, and neither is a room with no row that holds a piece.
 *
 * Which pieces a room holds is read off the room's shape. A piece stands in the room it is
 * declared `in` when its footprint reaches that room's floor, and in any other room when it
 * reaches that floor beyond the band {@link beyondBand} allows. A piece with no `in` (or one
 * naming no room of this storey) stands in every room its footprint reaches. A room a piece
 * is declared `in` is never empty, wherever the piece stands, as before this test existed.
 *
 * `lacks` gives the items `lint` warns a held room lacks ({@link definingLacks}). The stage's own list and the
 * lint's are two readings of {@link FURNISH_TABLE}; an item both name is listed once, as the stage's (RM9.933).
 */
function roomsByFill(
  ir: ResolvedPlan,
  lacks: (room: RRoom) => { use: UseKind; item: FurnishItem }[],
): { empty: RRoom[]; reported: Reported[]; unlisted: RRoom[] } {
  const furniture = ir.elements.filter((e): e is RFurniture => e.kind === "furniture");
  const rooms = new Set(ir.elements.filter((e) => e.kind === "room").map((e) => (e as RRoom).id));
  const empty: RRoom[] = [];
  const reported: Reported[] = [];
  const unlisted: RRoom[] = [];
  for (const e of ir.elements) {
    if (e.kind !== "room" || e._unplaced) continue;
    const uses = usesOf(e);
    const floor = roomRing(e);
    const declaredHere = (f: RFurniture): boolean => f.room === e.id;
    const held = furniture.filter((f) =>
      f.room === undefined || !rooms.has(f.room)
        ? feetOf(f).some((r) => standsIn(r, floor))
        : declaredHere(f)
          ? feetOf(f).some((r) => standsIn(r, floor))
          : feetOf(f).some((r) => standsIn(beyondBand(r), floor, 0)),
    );
    if (held.length === 0) {
      const strayed = furniture.filter(declaredHere);
      if (strayed.length > 0) reported.push({ room: e, strayed: [...new Set(strayed.map((f) => f.category))] });
      else (uses.length === 0 ? unlisted : empty).push(e);
      continue;
    }
    if (uses.length === 0) continue;
    const families = new Set(held.flatMap(servedByPiece));
    const holds = (i: FurnishItem): boolean => [i.category, ...(i.or ?? [])].some((w) => families.has(familyOf(w)));
    const missing: Lacks[] = [];
    const own = new Set<FurnishItem>();
    for (const use of uses) {
      const items = (FURNISH_TABLE[use] ?? []).filter((i) => i.required && !holds(i));
      for (const i of items) own.add(i);
      if (items.length > 0) missing.push({ use, words: items.map((i) => [i.category]) });
    }
    const linted = lacks(e)
      .filter(({ item }) => !own.has(item))
      .map(({ use, item }) => ({ use, words: [itemWords(item)] }));
    if (missing.length + linted.length > 0) reported.push({ room: e, missing, linted });
  }
  return { empty, reported, unlisted };
}

// ---------------------------------------------------------------------------
// one room's geometry
// ---------------------------------------------------------------------------

/** A piece before `candidates` gives it the use that asked for it. */
type Unowned = Omit<Placed, "use">;

/** One proposed piece. */
interface Placed {
  item: FurnishItem;
  /** The use whose row asked for it. */
  use: UseKind;
  text: string;
  rect: BBox;
  /** Which part of this candidate still needs a wall check, if it is kept. */
  unchecked?: "its footprint" | "the space in front" | "its footprint and the space in front";
  /** The floor kept clear in front of it, or null. */
  strip: BBox | null;
  /** The room edge its back is on, or null for a centred piece. */
  edge: RectEdge | null;
  /** Anchored to the middle of `edge`, so a `front` piece can share the anchor. */
  middle: boolean;
  /** Written with an offset from a wall or a room edge. */
  against: boolean;
  /** A detached worktop cannot take another piece after it. */
  endsRun?: boolean;
  /** Backed by the wall across this span, whose face may differ from the rest of the edge. */
  onRoomEdge?: boolean;
  /** Its run along `edge`, and its depth off the wall face. */
  lo: number;
  hi: number;
  depth: number;
}

const EDGES: readonly RectEdge[] = ["top", "right", "bottom", "left"];
const OPPOSITE: Readonly<Record<RectEdge, RectEdge>> = { top: "bottom", bottom: "top", left: "right", right: "left" };
const ANCHORS: Readonly<Record<RectEdge, readonly [FurnitureAnchor, FurnitureAnchor, FurnitureAnchor]>> = {
  top: ["top-left", "top", "top-right"],
  bottom: ["bottom-left", "bottom", "bottom-right"],
  left: ["top-left", "left", "bottom-left"],
  right: ["top-right", "right", "bottom-right"],
};

interface Edge {
  edge: RectEdge;
  horizontal: boolean;
  /** The wall segment behind the edge, or null. */
  seg: WallSegment | null;
  /** How `against wall` names that segment, or null when the source cannot. */
  ref: {
    id: string;
    segment: number | null;
    side: "left" | "right";
    from: number;
    sign: 1 | -1;
  } | null;
  /** A kitchen can name the edge when a wall on it has no writable id. */
  backing: RunBacking | null;
  /** The clear run along the edge, between the faces of the two walls it meets. */
  lo: number;
  hi: number;
  /** The same run cut down to the backing segment's own extent. */
  segLo: number;
  segHi: number;
  /** The middle of the ROOM rectangle on this axis — where an edge anchor centres a piece. */
  mid: number;
  windows: Array<[number, number]>;
  doors: number;
}

/**
 * A room, read once: its clear rectangle, its four edges and what is on them. Of a rectilinear
 * polygon its four edges are its extreme runs, the sides the language can name, and a side of several
 * runs carries no piece. Its clear floor is the ring less the wall bands that touch it, and a piece
 * stands where `anchoredAt`, the compiler's own arithmetic, says.
 */
class Site {
  private readonly clear: { x0: number; y0: number; x1: number; y1: number };
  private readonly edges: Edge[];
  private readonly all: Edge[];
  /** The room's floor as rectangles: its one clear rectangle, or a ring's parts. */
  private readonly floors: readonly BBox[];
  /** A polygon's ring; absent on a rectangle, whose path reads none of the members below. */
  private readonly ring: readonly Point[] | undefined;
  /** The inner face of the wall behind a polygon's run, as `flush` resolves it. */
  private readonly faceOf: (run: EdgeLine, edge: RectEdge) => number | null;
  /** How many of the four edges have a wall behind them. */
  readonly walled: number;
  readonly hasUnnamed: boolean;
  readonly hasNamed: boolean;
  /** Does a flight or a landing claim some of this room's floor? */
  readonly nearStair: boolean;
  /** Does a void or a shaft take some of this room's floor? */
  readonly nearGap: boolean;

  constructor(
    private readonly room: RRoom,
    walls: RWall[],
    named: WallLookup,
    segs: WallSegment[],
    private readonly passages: ReadonlyArray<RDoor | ROpening>,
    private readonly doors: readonly RDoor[],
    /** Is a rectangle on the floor under the landing a door stands on? */
    private readonly above: (d: RDoor | ROpening, r: BBox) => boolean,
    /** Is a piece off the storey's columns, and its front open past them? */
    private readonly offColumns: (p: Placed) => boolean,
    private readonly clearPiece: (p: Placed) => boolean,
    /** The clear floor inside this room's exterior exits. */
    private readonly exits: readonly ExitApproachStrip[],
    /** The flights and landings on this storey. */
    private readonly stairs: readonly BBox[],
    /** The rest of this storey's floor no piece stands on ({@link floorGaps}). */
    private readonly gaps: readonly BBox[],
    windows: readonly RWindow[],
    takeBacking: TakeSteps | null,
    /** Retry the original single-wall positions, using the same gate and remaining check budget. */
    readonly original: boolean,
    /** When set, a piece also keeps every WC's access zone clear (`wcZoneClear`), these the walls
     *  that end a zone; `null` reads the room as the stage always has (CV-F1). */
    private readonly zone: ClearWorld | null = null,
  ) {
    const rect: BBox = { x: room.at.x, y: room.at.y, w: room.size.w, h: room.size.h };
    const x1 = rect.x + rect.w;
    const y1 = rect.y + rect.h;
    const ring = room.poly;
    this.ring = ring;
    // A polygon reads what the compiler reads: the walls that stand, along each run of its own.
    const scanned = ring ? walls.filter((w) => w.status !== "demolish") : walls;
    const scannedSegs = ring ? scanned.flatMap((w) => segmentsOfWall(w)) : segs;
    // An edge drawn off a wall's face that it meets by its written lengths is backed by that wall, as `flush` reads it.
    const gap = gapOfResolved(room);
    this.faceOf = (run, edge) =>
      innerFaceOfRoomEdge(runRect(run), edge, scanned, FIXTURE_WALL_TOL_MM, scannedSegs, gap);
    const sides: Readonly<Record<RectEdge, EdgeLine[]>> | null = ring
      ? {
          top: extremeRuns(ring, "top"),
          bottom: extremeRuns(ring, "bottom"),
          left: extremeRuns(ring, "left"),
          right: extremeRuns(ring, "right"),
        }
      : null;
    /** What an edge is scanned as: the rectangle, a polygon's one run, or nothing for several. */
    const scanOf = (edge: RectEdge): BBox | null => {
      const runs = sides?.[edge];
      if (!runs) return rect;
      return runs.length === 1 ? runRect(runs[0]!) : null;
    };
    // The floor starts at the innermost face of the walls on an edge — the plane `flush`
    // measures from — and a piece is backed by the wall that covers most of the edge.
    const backing = (edge: RectEdge): { seg: WallSegment; face: number } | null => {
      const scan = scanOf(edge);
      if (scan === null) return null;
      const seg = backingWallForRoomEdge(scan, edge, scanned, FIXTURE_WALL_TOL_MM, scannedSegs, gap);
      const face = innerFaceOfRoomEdge(scan, edge, scanned, FIXTURE_WALL_TOL_MM, scannedSegs, gap);
      return seg && face !== null ? { seg, face } : null;
    };
    const back = { top: backing("top"), right: backing("right"), bottom: backing("bottom"), left: backing("left") };
    this.clear = {
      x0: back.left?.face ?? rect.x,
      y0: back.top?.face ?? rect.y,
      x1: back.right?.face ?? x1,
      y1: back.bottom?.face ?? y1,
    };
    const floor: BBox = {
      x: this.clear.x0,
      y: this.clear.y0,
      w: this.clear.x1 - this.clear.x0,
      h: this.clear.y1 - this.clear.y0,
    };
    this.floors = ring
      ? (ringParts(ring) ?? []).map((p) => ({ x: p.x0, y: p.y0, w: p.x1 - p.x0, h: p.y1 - p.y0 }))
      : [floor];
    this.nearStair = stairs.some((z) => this.floors.some((f) => rectsOverlap(z, f)));
    this.nearGap = gaps.some((z) => this.floors.some((f) => rectsOverlap(z, f)));
    const onEdge = (el: RDoor | ROpening | RWindow, edge: RectEdge): number | null => {
      const horizontal = edge === "top" || edge === "bottom";
      const fixed = edge === "top" ? rect.y : edge === "bottom" ? y1 : edge === "left" ? rect.x : x1;
      const runs = sides?.[edge];
      if (!openingOnEdge(el, horizontal, fixed, DEFAULT_RULESET.tolMm)) return null;
      const along = horizontal ? el.at.x : el.at.y;
      const [lo, hi] = runs ? [runs[0]!.lo, runs[runs.length - 1]!.hi] : horizontal ? [rect.x, x1] : [rect.y, y1];
      return along >= lo - EPS && along <= hi + EPS ? along : null;
    };
    const all = EDGES.map((edge): Edge => {
      const horizontal = edge === "top" || edge === "bottom";
      const seg = back[edge]?.seg ?? null;
      const run = sides?.[edge].length === 1 ? sides[edge][0] : undefined;
      const [lo, hi] = run
        ? clearRun(run, ring!, this.faceOf)
        : horizontal
          ? [this.clear.x0, this.clear.x1]
          : [this.clear.y0, this.clear.y1];
      const [a, b] = seg ? (horizontal ? [seg.a.x, seg.b.x] : [seg.a.y, seg.b.y]) : [lo, hi];
      const spans = (els: ReadonlyArray<RDoor | ROpening | RWindow>): Array<[number, number]> =>
        els.flatMap((el): Array<[number, number]> => {
          const at = onEdge(el, edge);
          return at === null ? [] : [[at - el.width / 2, at + el.width / 2]];
        });
      return {
        edge,
        horizontal,
        seg,
        ref: seg ? wallRef(seg, named, edge) : null,
        backing:
          seg && takeBacking
            ? runBacking(
                run ?? {
                  vertical: !horizontal,
                  c: edge === "top" ? rect.y : edge === "bottom" ? y1 : edge === "left" ? rect.x : x1,
                  lo: horizontal ? rect.x : rect.y,
                  hi: horizontal ? x1 : y1,
                },
                edge,
                walls,
                named,
                takeBacking,
              )
            : null,
        lo,
        hi,
        segLo: Math.max(lo, Math.min(a, b)),
        segHi: Math.min(hi, Math.max(a, b)),
        mid: run ? (run.lo + run.hi) / 2 : horizontal ? rect.x + rect.w / 2 : rect.y + rect.h / 2,
        windows: spans(windows),
        doors: spans(passages).length,
      };
    });
    // Walls with no door first, then with no window, then the longer; the fixed order breaks a tie.
    this.all = all;
    this.walled = all.filter((e) => e.seg !== null).length;
    this.hasNamed = all.some((e) => e.ref !== null);
    this.hasUnnamed = all.some((e) => e.seg && (!e.ref || e.backing));
    this.edges = all
      .filter((e) => e.seg !== null)
      .map((e, i) => ({ e, i }))
      .sort(
        (p, q) =>
          Math.min(p.e.doors, 1) - Math.min(q.e.doors, 1) ||
          Math.min(p.e.windows.length, 1) - Math.min(q.e.windows.length, 1) ||
          q.e.hi - q.e.lo - (p.e.hi - p.e.lo) ||
          p.i - q.i,
      )
      .map((p) => p.e);
  }

  /**
   * Every position for `item` that clears the room's geometry and `placed`, in the fixed
   * order. A `run` piece stands next to the last wall piece of its OWN use and nowhere else,
   * so a use's run is one unbroken row; a piece with `after` is offered only where each of
   * those can then join the run.
   */
  candidates(
    item: FurnishItem,
    use: UseKind,
    placed: readonly Placed[],
    after: readonly FurnishItem[] = [],
    /** Pieces a position is preferred for: those where each of them can then join come first. */
    prefer: readonly FurnishItem[] = [],
    blocked?: Blockers,
  ): Placed[] {
    const out: Placed[] = [];
    const run = !this.original && hasRun(use);
    for (const category of [item.category, ...(item.or ?? [])]) {
      const detail = DETAIL[category] ?? {};
      for (const [along, depth] of footprints(category, item)) {
        const here: Placed[] = [];
        const late: Placed[] = [];
        const offer = (made: Unowned | null, windowOn: boolean): void => {
          if (!made) return;
          const p: Placed = { ...made, use };
          if (!this.fits(p, placed, blocked)) return;
          if (!(windowOn && this.glazed(p))) here.push(p);
          else if (!detail.tall && !isCookingSurface(category)) late.push(p);
          else if (blocked) blocked.windows = (blocked.windows ?? 0) + 1;
        };
        if (item.place === "centre") {
          const wide = this.clear.x1 - this.clear.x0 >= this.clear.y1 - this.clear.y0;
          for (const turned of wide ? [false, true] : [true, false])
            offer(this.centred(item, category, along, depth, turned), false);
          // The middle is some door's swing: stand it off the middle of a wall instead.
          for (const e of this.edges) offer(this.anchored(item, category, e, 1, along, depth, OFF_WALL_MM), false);
        } else if (item.place === "front") {
          const behind = placed[placed.length - 1];
          const e = behind?.middle ? this.edges.find((x) => x.edge === behind.edge) : undefined;
          if (behind && e)
            offer(this.anchored(item, category, e, 1, along, depth, behind.depth + (detail.gap ?? 0)), true);
        } else {
          const mate = detail.run
            ? [...placed].reverse().find((q) => q.item.place === "wall" && q.use === use)
            : undefined;
          const next = mate?.against && !mate.endsRun ? this.edges.find((x) => x.edge === mate.edge) : undefined;
          if (mate) {
            // Either offset form can place a neighbour in the same run.
            if (next) {
              offer(this.against(item, category, next, run, mate.hi + along / 2, along, depth), true);
              offer(this.against(item, category, next, run, mate.lo - along / 2, along, depth), true);
            }
          }
          if (mate && spills(item, category)) {
            // Every place beside the run first (under a window included), then any wall.
            pushAll(out, [...here.splice(0), ...late.splice(0)]);
          }
          if (!mate || spills(item, category)) {
            const at = (e: Edge, slot: 0 | 1 | 2): void => {
              // A fixture outside a run keeps its anchor when the wall has no writable id.
              if (item.place !== "wall" || (!e.ref && !run)) {
                const anchor = this.anchored(item, category, e, slot, along, depth, 0);
                if (anchor && this.original && item.place === "wall" && hasRun(use)) {
                  // Prefer an edge offset for the old anchor. Without continuous backing
                  // only the anchor is legal, and neither form may extend the old row.
                  const piece = this.against(item, category, e, true, anchor.lo + along / 2, along, depth);
                  // Changing the spelling must preserve the old footprint and fit test.
                  const same = piece && piece.rect.x === anchor.rect.x && piece.rect.y === anchor.rect.y;
                  offer(same ? { ...anchor, text: piece.text } : anchor, true);
                } else offer(anchor, true);
                return;
              }
              // A WC's corner stands its centreline the strictest ruleset's side clearance off the
              // side face (`W_WC_SIDE_CLEARANCE`, PS2.11a), so the stage never proposes a pan the
              // never-worse law would refuse for that alone.
              const off = isWc(category) ? Math.max(along / 2, WC_SIDE_MM) : along / 2;
              const lo = run && e.backing ? Math.max(e.lo, e.backing.lo) : e.segLo;
              const hi = run && e.backing ? Math.min(e.hi, e.backing.hi) : e.segHi;
              const c = slot === 0 ? lo + off : slot === 2 ? hi - off : (lo + hi) / 2;
              const piece = this.against(item, category, e, run, c, along, depth);
              // A required worktop can spill off the hob's run (ADR 0025 §5). Writing
              // that worktop with an edge offset must not give it a run of its own.
              if (
                piece &&
                mate &&
                DETAIL[mate.item.category]?.run &&
                (piece.onRoomEdge || mate.onRoomEdge) &&
                (piece.edge !== mate.edge || (piece.lo !== mate.hi && piece.hi !== mate.lo))
              )
                piece.endsRun = true;
              offer(piece, true);
            };
            // A `middle` piece tries the middle of every wall before any corner.
            if (detail.middle) for (const e of this.edges) at(e, 1);
            for (const e of this.edges)
              for (const slot of detail.middle ? ([0, 2] as const) : ([0, 2, 1] as const)) at(e, slot);
          }
        }
        pushAll(out, [...here, ...late]);
      }
    }
    if (after.length === 0 && prefer.length === 0) return out;
    const follows = (c: Placed, list: readonly FurnishItem[]): boolean => {
      const row = [...placed, c];
      for (const f of list) {
        const [n] = this.candidates(f, use, row, [], [], list === after ? blocked : undefined);
        if (!n) return false;
        row.push(n);
      }
      return true;
    };
    const kept = out.filter((c) => follows(c, after));
    if (blocked && out.length && !kept.length) {
      // A failed continuation can be a door, window or obstruction. Only
      // blame length if even the smallest footprints exceed every edge.
      const along = (i: FurnishItem) =>
        minOf([i.category, ...(i.or ?? [])].flatMap((w) => footprints(w, i).map(([width]) => width)));
      const needed = after.reduce((n, i) => n + along(i), along(item));
      const short = this.edges.every((e) => e.hi - e.lo + EPS < needed);
      blocked.run = { count: out.length, followers: after.map((i) => i.category), short };
    }
    const yes = prefer.length === 0 ? kept : kept.filter((c) => follows(c, prefer));
    return yes.length === kept.length ? kept : [...yes, ...kept.filter((c) => !yes.includes(c))];
  }

  /**
   * The positions of a services fixture along each wall a statement can name where it abuts
   * something already decided: one end against the end of a placed piece or of its front
   * strip, or against the end of a door's approach on this room's floor (PS2.45). The stage's
   * corners and wall middles never stand a basin in the gap between a door's approach and the
   * floor kept in front of a pan, which is often the one place a small WC room has for it.
   * Filtered by {@link fits} and, for a tall piece, by {@link glazed} as {@link candidates}
   * filters; a piece under a window is offered after every other. At most
   * `2 × (approaches + 2 × placed)` positions per wall, per word and footprint. Only the
   * set search ({@link wetSet}) and the hob-first layout ask for these.
   */
  abutting(item: FurnishItem, use: UseKind, placed: readonly Placed[]): Placed[] {
    if (item.place !== "wall") return [];
    const run = !this.original && hasRun(use);
    const ends: BBox[] = [
      ...placed.flatMap((q) => (q.strip ? [q.rect, q.strip] : [q.rect])),
      ...this.passages.flatMap((d) => {
        const r = doorLandingRect(d, LANDING_MM);
        return r && this.floors.some((f) => rectsOverlap(r, f) && !this.above(d, f)) ? [r] : [];
      }),
      ...this.exits.map((x) => x.strip),
    ];
    const here: Placed[] = [];
    const late: Placed[] = [];
    for (const category of [item.category, ...(item.or ?? [])])
      for (const [along, depth] of footprints(category, item))
        for (const e of this.edges) {
          if (!e.ref && !(run && e.backing)) continue;
          const at = ends.flatMap((o) => {
            const [lo, hi] = e.horizontal ? [o.x, o.x + o.w] : [o.y, o.y + o.h];
            return [lo - along / 2, hi + along / 2];
          });
          for (const centre of [...new Set(at)].sort((a, b) => a - b)) {
            const made = this.against(item, category, e, run, centre, along, depth);
            if (!made) continue;
            const p: Placed = { ...made, use };
            if (!this.fits(p, placed)) continue;
            if (!this.glazed(p)) here.push(p);
            else if (!DETAIL[category]?.tall && !isCookingSurface(category)) late.push(p);
          }
        }
    return [...here, ...late];
  }

  /** Is the piece against a wall under a window — the wall behind it, or the one beside a corner? */
  private glazed(p: Placed): boolean {
    const r = p.rect;
    const c = this.clear;
    return this.all.some((e) => {
      const off =
        e.edge === "top"
          ? r.y - c.y0
          : e.edge === "bottom"
            ? c.y1 - (r.y + r.h)
            : e.edge === "left"
              ? r.x - c.x0
              : c.x1 - (r.x + r.w);
      if (p.edge !== e.edge && Math.abs(off) > 1) return false;
      const [lo, hi] = e.horizontal ? [r.x, r.x + r.w] : [r.y, r.y + r.h];
      return e.windows.some(([a, b]) => Math.min(b, hi) - Math.max(a, lo) > 1);
    });
  }

  /** A services fixture centred at `c` along the edge, preferring a writable wall id. */
  private against(
    item: FurnishItem,
    category: string,
    e: Edge,
    run: boolean,
    c: number,
    along: number,
    depth: number,
  ): Unowned | null {
    const backing = run ? e.backing : null;
    const support = backing ? backing.at(c, along) : e;
    if (!support?.seg) return null;
    const { seg, ref } = support;
    const from = ref?.from ?? backing?.from;
    if (from === undefined) return null;
    const sign = ref?.sign ?? 1;
    const offset = Math.round((c - from) * sign);
    const centre = from + offset * sign;
    const lo = backing ? e.lo : e.segLo;
    const hi = backing ? e.hi : e.segHi;
    if (centre - along / 2 < lo - EPS || centre + along / 2 > hi + EPS) return null;
    const line = e.horizontal ? seg.a.y : seg.a.x;
    const inward = e.edge === "top" || e.edge === "left" ? 1 : -1;
    const near = line + (inward * seg.thickness) / 2;
    const rect = this.rectAt(e, centre - along / 2, inward > 0 ? near : near - depth, along, depth);
    // A footprint other than the catalogue's is written out (a 400 mm worktop module); the
    // catalogue's own is not, so every statement that used it reads as it always did.
    const fp = defaultFootprint(category);
    const sized =
      fp && (fp.along !== along || fp.depth !== depth) ? ` size ${fmtSource(along)}x${fmtSource(depth)}` : "";
    const target = ref
      ? `wall ${ref.id}${ref.segment === null ? "" : ` segment ${ref.segment}`}`
      : `${this.room.id}.${e.edge}`;
    const side = ref ? ` side ${ref.side}` : "";
    const text = `furniture ${category} against ${target} offset ${fmtSource(offset)}${side}${sized} in ${this.room.id}`;
    const piece = this.piece(item, category, text, rect, e.edge, false, true, centre - along / 2, along, depth);
    if (backing) piece.onRoomEdge = true;
    return piece;
  }

  /** `in <room> anchor <corner or edge> flush [inset]`: slot 0/2 are the corners, 1 the middle. */
  private anchored(
    item: FurnishItem,
    category: string,
    e: Edge,
    slot: 0 | 1 | 2,
    along: number,
    depth: number,
    inset: number,
  ): Unowned | null {
    const rect = this.ring ? this.onRing(e, slot, along, depth, inset) : this.onClear(e, slot, along, depth, inset);
    if (rect === null) return null;
    const start = e.horizontal ? rect.x : rect.y;
    const faces = DETAIL[category]?.faces === true;
    const text = [
      `furniture ${category} in ${this.room.id} anchor ${ANCHORS[e.edge][slot]} flush`,
      ...(inset > 0 ? [`inset ${fmtSource(inset)}`] : []),
      `size ${fmtSource(rect.w)}x${fmtSource(rect.h)}`,
      `rotate ${rotateForBackEdge(faces ? OPPOSITE[e.edge] : e.edge)}`,
    ].join(" ");
    return this.piece(item, category, text, rect, e.edge, slot === 1, false, start, along, inset + depth);
  }

  /** Where `anchor <that slot of e> flush` puts a piece in a rectangular room. */
  private onClear(e: Edge, slot: 0 | 1 | 2, along: number, depth: number, inset: number): BBox {
    const start = slot === 0 ? e.lo : slot === 2 ? e.hi - along : e.mid - along / 2;
    const face =
      e.edge === "top"
        ? this.clear.y0
        : e.edge === "bottom"
          ? this.clear.y1
          : e.edge === "left"
            ? this.clear.x0
            : this.clear.x1;
    const inward = e.edge === "top" || e.edge === "left" ? 1 : -1;
    const near = inward > 0 ? face + inset : face - inset - depth;
    return this.rectAt(e, start, near, along, depth);
  }

  /**
   * Where `anchor <that slot of e> flush` puts a piece on a polygon: the footprint the compiler
   * resolves, by its own arithmetic, or null when no such anchor stands on the ring (a corner in
   * the notch of an L). The inset is the anchor's, on both its edges.
   */
  private onRing(e: Edge, slot: 0 | 1 | 2, along: number, depth: number, inset: number): BBox | null {
    const runs = anchorRuns(this.ring!, ANCHORS[e.edge][slot] as Exclude<FurnitureAnchor, "center">);
    if (typeof runs === "string") return null;
    const [w, h] = e.horizontal ? [along, depth] : [depth, along];
    return { ...anchoredAt(runs, w, h, inset, (edge) => this.faceOf(runs[edge]!, edge)), w, h };
  }

  /** `in <room> anchor center`: the long side along the room's long side unless `turned`. Null on
   *  a polygon, where the middle of the outline may not be floor and no anchor reads it. */
  private centred(item: FurnishItem, category: string, along: number, depth: number, turned: boolean): Unowned | null {
    if (this.ring) return null;
    const [w, h] = turned ? [depth, along] : [along, depth];
    const r = this.room;
    const rect: BBox = { x: r.at.x + r.size.w / 2 - w / 2, y: r.at.y + r.size.h / 2 - h / 2, w, h };
    const text = `furniture ${category} in ${r.id} anchor center size ${fmtSource(w)}x${fmtSource(h)} rotate ${turned ? 90 : 0}`;
    return { item, text, rect, strip: null, edge: null, middle: false, against: false, lo: 0, hi: 0, depth: 0 };
  }

  private rectAt(e: Edge, start: number, near: number, along: number, depth: number): BBox {
    return e.horizontal ? { x: start, y: near, w: along, h: depth } : { x: near, y: start, w: depth, h: along };
  }

  private piece(
    item: FurnishItem,
    category: string,
    text: string,
    rect: BBox,
    edge: RectEdge,
    middle: boolean,
    against: boolean,
    lo: number,
    along: number,
    depth: number,
  ): Unowned {
    const clear = frontDepth(category);
    const strip: BBox | null =
      clear <= 0
        ? null
        : edge === "top"
          ? { x: rect.x, y: rect.y + rect.h, w: rect.w, h: clear }
          : edge === "bottom"
            ? { x: rect.x, y: rect.y - clear, w: rect.w, h: clear }
            : edge === "left"
              ? { x: rect.x + rect.w, y: rect.y, w: clear, h: rect.h }
              : { x: rect.x - clear, y: rect.y, w: clear, h: rect.h };
    return { item, text, rect, strip, edge, middle, against, lo, hi: lo + along, depth };
  }

  /** Is the piece on the room's clear floor, off every column, off every door's approach and swing, off every flight
   *  and landing (its front strip as well: that is floor it is used from), and clear of `placed`?
   *  Inside an exterior exit it may stand only where the clear stretch `W_EXIT_APPROACH_BLOCKED`
   *  asks is left with every piece placed (counting a rug, which the rule does not: stricter). */
  private fits(p: Placed, placed: readonly Placed[], blocked?: Blockers): boolean {
    const c = this.clear;
    const { ring } = this;
    // The run scan checked the actual face over this piece. A thicker wall farther along the
    // same edge must not push the piece off that face.
    const back = p.onRoomEdge ? p.edge : null;
    const inside = (r: BBox): boolean =>
      ring
        ? rectInRing(r, ring)
        : (back === "left" || r.x >= c.x0 - EPS) &&
          (back === "top" || r.y >= c.y0 - EPS) &&
          (back === "right" || r.x + r.w <= c.x1 + EPS) &&
          (back === "bottom" || r.y + r.h <= c.y1 + EPS);
    if (p.rect.w <= 0 || p.rect.h <= 0 || !inside(p.rect) || (p.strip && !inside(p.strip))) return false;
    // Upgrades compare whole layouts in their established order (see complete).
    if (this.zone === null && !this.clearPiece(p)) {
      if (blocked) blocked.walls = (blocked.walls ?? 0) + 1;
      return false;
    }
    const taken = (z: BBox): boolean => rectsOverlap(z, p.rect) || (p.strip !== null && rectsOverlap(z, p.strip));
    if (this.stairs.some(taken) || this.gaps.some(taken)) return false;
    if (!this.offColumns(p)) {
      if (blocked) blocked.columns = (blocked.columns ?? 0) + 1;
      return false;
    }
    const behind = p.item.place === "front" ? placed[placed.length - 1] : undefined;
    for (const q of placed) {
      // The general 1 mm collision tolerance cannot make a short run fit.
      if (
        (p.onRoomEdge || q.onRoomEdge) &&
        p.edge === q.edge &&
        p.against &&
        q.against &&
        Math.min(p.hi, q.hi) > Math.max(p.lo, q.lo)
      )
        return false;
      if (rectsOverlap(p.rect, q.rect)) return false;
      if (q !== behind && q.strip && rectsOverlap(p.rect, q.strip)) return false;
      if (p.strip && rectsOverlap(p.strip, q.rect)) return false;
    }
    let unsure = false;
    for (const d of this.passages) {
      const at = approachAt(d, p.rect, LANDING_MM);
      if (at === "clear" || this.above(d, p.rect)) continue;
      if (at === "blocked") return false;
      unsure = true;
    }
    for (const d of this.doors)
      for (const swing of doorLeaves(d))
        if (sectorIntersectsRect(swing, p.rect, SWING_MM) && !this.above(d, p.rect)) return false;
    for (const x of this.exits) {
      if (!rectsOverlap(x.strip, p.rect)) continue;
      const hit = [p.rect, ...placed.map((q) => q.rect)].filter((r) => rectsOverlap(x.strip, r));
      const block = openingBlock(x.door, x.depth, hit);
      if (block && block.stretch < Math.min(x.door.width, DOORWAY_WIDTH_MM)) return false;
    }
    if (this.zone !== null && !wcZoneClear(pieceOf(p), placed.map(pieceOf), this.zone)) return false;
    // A position where the clear floor before a doorway is not measured is not known to be clear of it.
    unsure ||= this.exits.some((x) => {
      if (!x.past || !rectsOverlap(x.past, p.rect)) return false;
      const rects = [p.rect, ...placed.map((q) => q.rect)];
      return narrowsExit(x.door, x.horiz ? "x" : "y", withBow(x.strip, x.past), rects);
    });
    if (unsure && blocked) blocked.curves = (blocked.curves ?? 0) + 1;
    return !unsure;
  }
}

/**
 * The clear floor excludes the whole wall thickness, even below the collision
 * rule's reporting tolerance. Cut only floor-level doors and cased openings
 * on their host segment. Even floor-length glazing is not a passage.
 * Share the index and allowance across all the storey's proposals and retries.
 */
function clearOfWalls(
  segs: readonly WallSegment[],
  openings: readonly (RDoor | ROpening)[],
): (room: RRoom) => (r: BBox) => boolean | undefined {
  // Undefined defers to the ordinary compile and lint checks. Keep that distinction
  // until the room accepts a layout, since most proposed pieces are never written.
  const defer = () => undefined;
  if (!segs.length) return () => () => true;
  const take = ownAllowance();
  const short = new Error("wall allowance");
  const pay = (n: number): void => {
    if (!take(n)) throw short;
  };
  if (!take(segs.length + openings.length)) return () => defer;
  const key = (s: WallSegment) => `${s.wallId}|${s.index}`;
  const cuts = new Map<string, (RDoor | ROpening)[]>();
  for (const o of openings) {
    if (!o.host || (o.kind === "door" && o.sill)) continue;
    const k = key(o.host);
    const list = cuts.get(k) ?? [];
    list.push(o);
    cuts.set(k, list);
  }
  // Sort each straight run once so even a very short solid interval beside
  // a passage counts. The lint helper allows 1 mm along a segment.
  for (const holes of cuts.values()) {
    if (holes.length < 2) continue;
    if (!take(holes.length * (1 + Math.ceil(Math.log2(holes.length))))) return () => defer;
    const host = holes[0]!.host!;
    const axis = host.a.x === host.b.x ? "y" : "x";
    holes.sort((a, b) => a.at[axis] - a.width / 2 - (b.at[axis] - b.width / 2));
  }
  // Most segments have no cut. Share their empty list across all candidates.
  const uncut: (RDoor | ROpening)[] = [];
  const bodies = segs.map((s) => ({ s, band: wallBand(s), holes: cuts.get(key(s)) ?? uncut }));
  const index = () =>
    costedOverlapIndex(
      segs.map((s) => {
        const b = segBox(s);
        const h = s.thickness / 2;
        return { minX: b.minX - h, minY: b.minY - h, maxX: b.maxX + h, maxY: b.maxY + h };
      }),
      (reads) => pay(Math.ceil(reads / RING_READS_PER_STEP)),
    );
  let near: ReturnType<typeof index>;
  try {
    pay(segs.length);
    near = index();
  } catch (e) {
    if (e !== short) throw e;
    return () => defer;
  }
  return (room) => {
    let local: number[];
    try {
      const { at, size } = room;
      local = near({ minX: at.x, minY: at.y, maxX: at.x + size.w, maxY: at.y + size.h });
    } catch (e) {
      if (e !== short) throw e;
      return defer;
    }
    return (r) => {
      if (!take(local.length)) return defer();
      try {
        for (const i of local) {
          const { s, band, holes } = bodies[i]!;
          if (!band) {
            if (wallIntrusionDepth(r, s, holes, pay) > EPS) return false;
            continue;
          }
          const { ox, oy } = rectOverlapAmounts(band, r);
          // against() rounds its offset to the nearest millimetre. The
          // same half-millimetre contact allowance applies to pasted hints.
          if (ox <= EPS || oy <= EPS) continue;
          if (!holes.length) return false;
          if (!take(holes.length)) return defer();
          const axis = s.a.x === s.b.x ? "y" : "x";
          let lo = Math.max(band[axis], r[axis]);
          const hi = lo + (axis === "x" ? ox : oy);
          for (const o of holes) {
            if (o.at[axis] - o.width / 2 > lo + EPS) break;
            lo = Math.max(lo, o.at[axis] + o.width / 2);
          }
          if (hi - lo > EPS) return false;
        }
      } catch (e) {
        if (e !== short) throw e;
        return defer();
      }
      return true;
    };
  };
}

/** The band of a straight axis-aligned wall segment, as a rectangle; none for any other. */
function wallBand(s: WallSegment): BBox | null {
  if (s.arc) return null;
  const { a, b, thickness } = s;
  if (a.y === b.y) return { x: Math.min(a.x, b.x), y: a.y - thickness / 2, w: Math.abs(b.x - a.x), h: thickness };
  if (a.x === b.x) return { x: a.x - thickness / 2, y: Math.min(a.y, b.y), w: thickness, h: Math.abs(b.y - a.y) };
  return null;
}

/**
 * An extreme run of a ring, cut back to the faces of the walls at its ends. The ring turns inward
 * at each end ({@link extremeRuns}), so the wall on that turn is what a piece along the run stops at.
 */
function clearRun(
  run: EdgeLine,
  ring: readonly Point[],
  faceOf: (r: EdgeLine, edge: RectEdge) => number | null,
): [number, number] {
  const cut = (v: number, edge: RectEdge): number => {
    const [x, y] = run.vertical ? [run.c, v] : [v, run.c];
    const i = ring.findIndex((p) => p.x === x && p.y === y);
    const near = [ring[(i + ring.length - 1) % ring.length]!, ring[(i + 1) % ring.length]!];
    const turn = near.find((q) => (run.vertical ? q.y === y && q.x !== x : q.x === x && q.y !== y));
    if (!turn) return v;
    const [p0, p1] = run.vertical ? [x, turn.x] : [y, turn.y];
    return faceOf({ vertical: !run.vertical, c: v, lo: Math.min(p0, p1), hi: Math.max(p0, p1) }, edge) ?? v;
  };
  return run.vertical ? [cut(run.lo, "top"), cut(run.hi, "bottom")] : [cut(run.lo, "left"), cut(run.hi, "right")];
}

interface RunBacking {
  from: number;
  lo: number;
  hi: number;
  at(centre: number, along: number): Pick<Edge, "seg" | "ref"> | null;
}

/**
 * Project the walls once per edge, in increasing station order. As in placeAgainstEdge, even
 * a short overlap with a nearby parallel wall, another thickness or an open partition rules
 * the position out. Unlike the language, finish also requires continuous wall coverage.
 * A wholly named edge keeps the original single-segment search.
 */
function runBacking(
  line: EdgeLine,
  edge: RectEdge,
  walls: RWall[],
  named: WallLookup,
  take: TakeSteps,
): RunBacking | null {
  const near: Array<{ lo: number; hi: number; seg: WallSegment; solid: boolean; ref: Edge["ref"] }> = [];
  let lo = line.hi;
  let hi = line.lo;
  let unnamed = false;
  if (!take(walls.length)) return null;
  for (const w of walls) {
    if (w.status === "demolish") continue;
    if (!take(w.points.length)) return null;
    for (const seg of segmentsOfWall(w)) {
      if (seg.arc) continue;
      const { a, b } = seg;
      const c = line.vertical ? a.x : a.y;
      if (c !== (line.vertical ? b.x : b.y) || Math.abs(c - line.c) > FIXTURE_WALL_TOL_MM) continue;
      const x = line.vertical ? a.y : a.x;
      const y = line.vertical ? b.y : b.x;
      const start = Math.min(x, y);
      const end = Math.max(x, y);
      if (Math.min(end, line.hi) <= Math.max(start, line.lo)) continue;
      const solid = c === line.c && w._derived?.open === undefined;
      if (solid) {
        lo = Math.min(lo, start);
        hi = Math.max(hi, end);
      }
      const ref = w._idAuthored ? wallRef(seg, named, edge) : null;
      if (!ref) unnamed = true;
      near.push({ lo: start, hi: end, seg, solid, ref });
    }
  }
  if (!unnamed || lo >= hi || !take(near.length * Math.ceil(Math.log2(near.length + 1)))) return null;
  near.sort((a, b) => a.lo - b.lo);
  return {
    from: line.lo,
    lo,
    hi,
    at(c, along) {
      const mid = line.lo + Math.round(c - line.lo);
      const start = mid - along / 2;
      const end = mid + along / 2;
      if (start < line.lo || end > line.hi || !take(1 + near.length)) return null;
      let reach = start;
      let first: WallSegment | undefined;
      let host: (typeof near)[number] | undefined;
      let needsEdge = false;
      for (const part of near) {
        if (part.lo >= end) break;
        if (part.hi <= start) continue;
        first ??= part.seg;
        if (!part.solid || part.lo > reach || part.seg.thickness !== first.thickness) return null;
        if (!part.ref) needsEdge = true;
        else if (part.lo <= start && part.hi >= end) host ??= part;
        reach = Math.max(reach, part.hi);
      }
      if (!first || reach < end) return null;
      return host ?? (needsEdge ? { seg: first, ref: null } : null);
    },
  };
}

type WallLookup = (id: string) => RWall | null | undefined;

/** How a statement in the plan body can name the wall behind `seg`, or null when it cannot. */
function wallRef(seg: WallSegment, named: WallLookup, edge: RectEdge): Edge["ref"] {
  const wall = named(seg.wallId);
  if (wall?._idAuthored !== true || wall._instance !== undefined || !IDENT.test(wall.id)) return null;
  const d = unit(sub(seg.b, seg.a));
  const left = normal(d);
  const inward =
    edge === "top"
      ? { x: 0, y: 1 }
      : edge === "bottom"
        ? { x: 0, y: -1 }
        : edge === "left"
          ? { x: 1, y: 0 }
          : { x: -1, y: 0 };
  const horizontal = edge === "top" || edge === "bottom";
  return {
    id: wall.id,
    segment: wall.points.length > 2 ? seg.index : null,
    side: left.x * inward.x + left.y * inward.y > 0 ? "left" : "right",
    from: horizontal ? seg.a.x : seg.a.y,
    sign: (horizontal ? d.x : d.y) > 0 ? 1 : -1,
  };
}

// ---------------------------------------------------------------------------
// where the statements go
// ---------------------------------------------------------------------------

const BLANK = /^[ \t]*$/;
const BLANK_OR_COMMENT = /^[ \t]*(#.*)?$/;
/** The statements furniture is written after, when the plan body has no furniture of its own
 *  (`KIND_FACETS.shell`). */
const SHELL_KINDS: ReadonlySet<string> = new Set(kindsWith("shell"));

/** Where a storey's statements go, and how they are laid out there. */
interface Insertion {
  at: number;
  wrap: (lines: readonly string[]) => string;
}

/**
 * The block a storey's statements go in: the plan body, or on a plan of several the storey's own
 * `level` block, whatever order the file writes them in. Written there, `in <room>` and
 * `against wall <id>` mean this storey's room and wall: ids are unique within a level, and the same
 * id on another level is another room.
 */
function blockOf(source: string, plan: PlanNode, level: number | undefined): Insertion {
  if (level === undefined) return insertionPoint(source, plan.body, plan.bodyStart!);
  const node = plan.body.find((s): s is LevelNode => s.kind === "level" && s.level === level)!;
  const header = node.span!.start;
  // The block opens at the first brace of the statement: its header holds a name and a number.
  const open = lex(source).tokens.find((t) => t.type === "lcurly" && t.start >= header)!;
  return insertionPoint(source, node.body, open.end, true);
}

/**
 * Where the new statements go in the block `body` of a brace ending at `bodyStart`, and how they are
 * laid out there: after the last `furniture` statement of the block itself, else after its last
 * room, wall, door, window or opening — never inside a `for`, an `if`, a `zone` or a component
 * body. When that statement does not end its line, they go before the block's closing brace
 * instead. A wrong guess does not compile, and the never-worse check then refuses the room.
 */
function insertionPoint(source: string, body: readonly Statement[], bodyStart: number, storey = false): Insertion {
  const last = (kinds: (kind: string) => boolean): Span | null => {
    let best: Span | null = null;
    for (const s of body) {
      const span = (s as { span?: Span }).span;
      if (span && kinds(s.kind) && (!best || span.end > best.end)) best = span;
    }
    return best;
  };
  const after = last((k) => k === "furniture") ?? last((k) => SHELL_KINDS.has(k));
  const line = after && sourceLineAt(source, after.end);
  if (after && line && BLANK_OR_COMMENT.test(source.slice(after.end, line.end))) {
    const lead = source.slice(sourceLineAt(source, after.start).start, after.start);
    const indent = BLANK.test(lead) ? lead : "  ";
    return { at: line.end, wrap: (lines) => lines.map((l) => `${line.after}${indent}${l}`).join("") };
  }
  // Before the closing brace of the block: the last `}` the lexer reads at depth 0 of the body.
  const toks = lex(source).tokens;
  const open = toks.findIndex((t) => t.type === "lcurly" && t.end === bodyStart);
  let depth = 0;
  let close = source.length;
  for (const t of toks.slice(open + 1)) {
    if (t.type === "lcurly") depth++;
    else if (t.type === "rcurly" && depth-- === 0) {
      close = t.start;
      break;
    }
  }
  const outer = /^[ \t]*/.exec(source.slice(sourceLineAt(source, bodyStart).start, bodyStart))![0];
  const indent = `${outer}  `;
  const { start: at, before: eol } = sourceLineAt(source, close);
  const lead = source.slice(at, close);
  if (BLANK.test(lead) && at > 0) {
    return { at, wrap: (lines) => lines.map((l) => `${indent}${l}${eol}`).join("") };
  }
  // The brace shares its line: the statements go in before the blanks in front of it, which
  // then lead the brace's own new line — nothing authored is removed. A `level` block's brace is
  // padded up to its block's indentation; a plan's stays as it always was.
  const blanks = lead.length - lead.trimEnd().length;
  const pad = blanks === 0 || storey ? outer.slice(blanks) : "";
  return {
    at: close - blanks,
    wrap: (lines) => `${lines.map((l) => `${eol}${indent}${l}`).join("")}${eol}${pad}`,
  };
}
