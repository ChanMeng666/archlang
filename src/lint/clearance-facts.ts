/**
 * `describe --facts clearances` (plan-soundness PS2.72): what each clearance rule measured, per
 * storey, so a reviewer can check a warning, or its absence, from the CLI instead of re-measuring
 * the resolved geometry in a script.
 *
 * Every figure is read through the measure the rule itself calls, on a context built as `lint()`
 * builds it ({@link lintStoreys}, {@link buildLintContext}, the default ruleset): a WC's sides
 * ({@link measureWcSides}, `W_WC_SIDE_CLEARANCE`), a tall unit's, a low unit's and a hob's cover of
 * a window ({@link windowCover}, {@link lowUnitCover}, {@link pieceHobCover},
 * `W_FURNITURE_OVER_WINDOW`, `W_HOB_UNDER_WINDOW`),
 * a hob's nearest tall unit ({@link hobSideGap}, `W_HOB_FRIDGE_GAP`), a doorway's approach
 * ({@link blockedApproach}, {@link openingBlock}, `W_DOORWAY_BLOCKED`) and clear width (the connector
 * estimate capped by the uninterrupted span past columns at a pedestrian door, as on the walk
 * for `W_PATH_TOO_NARROW`), and a stair's landings and run ({@link storeyStairs},
 * {@link minimumRun}, `W_STAIR_NO_LANDING`, `W_STAIR_TOO_STEEP`). Nothing is re-derived: a figure
 * here and the one a message quotes come from one function. Lengths are whole millimetres, rounded
 * as the messages round them ({@link mm}). Reads only; `lint()` never sees it.
 */

import { leafClearOpening } from "../door-sizes.js";
import { outlinesUnread, takeOutline, partsAlong } from "./outline-steps.js";
import { estimatedClear } from "../analyze/access-graph.js";
import { clearOf } from "../analyze/clear-width.js";
import { openPart } from "../analyze/door-pair-spans.js";
import { rectOf } from "../analyze/size-rect.js";
import { fixtureSits, type FixtureSits } from "../fixture-sits.js";
import { frontClearanceMm, isTallUnit } from "../fixtures-catalog-facts.js";
import type { DeclaredObstacle } from "../furniture-relation.js";
import {
  blockIn,
  DOORWAY_WIDTH_MM,
  doorLandingRect,
  openingBlock,
  pastBow,
  spanAxis,
  withBow,
} from "../geometry/door-rects.js";
import type { ResolvedLevel, ResolvedPlan, RDoor, RFurniture, ROpening } from "../ir.js";
import {
  columnsInApproach,
  approachUnsure,
  blockedApproach,
  cooksOn,
  footprintOf,
  curvedNear,
  hobNearHost,
  hobRect,
  hobSideGap,
  bandsByFloor,
  floorLengthFor,
  isFloorLength,
  isLowUnit,
  isServiceCounter,
  isWc,
  lowUnitCover,
  measureWcSides,
  pieceHobCover,
  roomOf,
  wcWorld,
  windowCover,
} from "./clearance-measure.js";
import { buildLintContext, type LintContext, type LintRule } from "./context.js";
import { deficitMm, mm } from "./measure.js";
import { climbRise } from "./shaft-neighbours.js";
import { endsHere } from "./shaft-climbs.js";
import { storedBehind } from "./reach-in-closet.js";
import { landingGoings, leastRun, minimumRun, runLength, storeyStairs } from "./stair-facts.js";
import { approachColumns } from "./standing-columns.js";
import { resolveRuleset } from "./ruleset.js";
import { lintStoreys } from "./storeys.js";

/** What a measure met: a piece, a wall or a column (its id), or a door's swing (the door's id). */
export type ClearanceObstacle =
  | { kind: "furniture"; id: string }
  | { kind: "wall"; id: string }
  | { kind: "swing"; id: string }
  | { kind: "column"; id: string };

/** One side of a WC: its centreline to what stands beside it, measured up to the figure. */
export interface WcSideFact {
  /** Centreline to the obstacle (the figure when nothing stands within it). */
  centreline_mm: number;
  /** What stands there, or `null` when the side is clear to the figure. */
  by: ClearanceObstacle | null;
}

/** A WC as `W_WC_SIDE_CLEARANCE` measured it. */
export interface WcFact {
  id: string;
  room?: string;
  need_mm: number;
  /** Both sides, or `null` when the pan is not measured: wide enough to clear the figure by
   *  itself (`"wide"`) or with a curved wall near a side (`"curved-wall"`). */
  sides: [WcSideFact, WcSideFact] | null;
  unmeasured?: "wide" | "curved-wall";
}

/** A window a piece's footprint stands in front of: the band the window's span makes within
 *  `fixtureWallTolMm` of its host's centreline, and the part of it the footprint covers. */
export interface WindowCoverFact {
  window: string;
  window_width_mm: number;
  /** The length of the window's span the footprint covers. */
  covered_mm: number;
  /** How deep across the host the covered part reaches into the band. */
  across_mm: number;
}

/** A tall unit as `W_FURNITURE_OVER_WINDOW` measured it: one row per window it covers. */
export interface TallUnitFact {
  id: string;
  category: string;
  room?: string;
  windows: WindowCoverFact[];
}

/** A low unit against a floor-length window, as `W_FURNITURE_OVER_WINDOW` measured it. */
export type LowUnitFact = TallUnitFact;

/** A window a cooking surface covers, and whether it stands against that window's host. */
export interface HobWindowFact extends WindowCoverFact {
  /** Distance past the host face (0 on or into it). For an outline, measure the nearest
   *  solid part in this window's band. For an inset plate, measure its supporting island. */
  off_face_mm: number;
  /** Covered and against the host: `W_HOB_UNDER_WINDOW` reads it as under the window. */
  under: boolean;
}

/** A cooking surface as `W_HOB_UNDER_WINDOW` and `W_HOB_FRIDGE_GAP` measured it: a `stove`'s footprint, or
 *  the hob plate a long `island` draws, where it draws it (`category` is then `island`). */
export interface HobFact {
  id: string;
  category: string;
  room?: string;
  windows: HobWindowFact[];
  /** The nearest tall unit inside either side's landing strip (`hobLandingMm` deep), or `null`. */
  tall_unit_gap: { id: string; gap_mm: number; need_mm: number } | null;
}

/** A doorway's approach as `W_DOORWAY_BLOCKED` measured it, on each side of the wall. */
export interface ApproachFact {
  need_mm: number;
  /** The first piece standing in the landing and the clear depth it leaves from the wall's
   *  face, or the column that leaves the least of it (`kind: "column"`), or `null` when nothing stands in it. A cased opening wider than a doorway is read by
   *  its clear stretch instead ({@link DoorwayFact.stretch}). */
  blocked_by: { id: string; clear_mm: number; kind?: "column" } | null;
  /** Which columns stand in the landing is not known: the storey has too many columns and walls to read, or a
   *  plugin's column gives no size. */
  columns_unread?: true;
}

/** A door or cased opening: its widths and its approach. */
export interface DoorwayFact {
  id: string;
  kind: "door" | "opening";
  door_kind?: string;
  width_mm: number;
  /** The connector's estimated clearance, per leaf for a separately drawn pair. A cased opening or
   *  pedestrian door in an axis-aligned straight wall is also limited by the longest gap past columns
   *  in the reveal or within 1 mm of either face. Absent for a connector with no edge. */
  clear_width_mm?: number;
  /** `null` when the approach is not measured: a vehicle door (`"garage"`), a door on a stair landing,
   *  above the furniture and with no column in it (`"landing"`), or no usable wall axis (`"host"`).
   *  A straight wall must be horizontal or vertical. An arc's tangent may drift up to 30 mm
   *  from either axis over the half-width and the approach from the centreline. `"host"` too where a piece or a
   *  column stands just past the approach of a wide doorway in a tight curve, whose jambs it may be nearer. */
  approach: ApproachFact | null;
  unmeasured?: "garage" | "landing" | "host";
  /** A cased opening wider than a doorway ({@link DOORWAY_WIDTH_MM}): the longest stretch of its
   *  span the pieces in its approach leave clear, against the doorway width it needs. */
  stretch?: { clear_mm: number; need_mm: number; pieces: string[]; columns?: string[] };
}

/**
 * One end of a flight this storey owes a landing, or a landing between a block stair's flights
 * (`turn`), as `W_STAIR_NO_LANDING` measured it. Ends come first, then one `turn` per landing in
 * climbing order, for its shorter leg, on the stop the climb is read on: not on a stop coming down
 * to which the same block rises from below.
 */
export interface LandingFact {
  end: "foot" | "head" | "turn";
  need_mm: number;
  /** How deep the floor stands clear past the step, up to the figure (`null`: not measured,
   *  a curved wall near it). */
  clear_mm: number | null;
  /** What cuts it short: a wall, a void, no floor, another piece of the same block stair, or the
   *  landing's own far edge; `null` when clear to the figure. */
  by:
    | { kind: "wall"; id: string }
    | { kind: "void"; id: string }
    | { kind: "no-floor" }
    | { kind: "own-piece" }
    | { kind: "landing-end" }
    | null;
}

/** A stair: its run against the storey it climbs, and its landings. */
export interface StairFact {
  id: string;
  dir: "up" | "down";
  width_mm: number;
  /** The run along its flight; on a block stair, the sum of its flights. */
  run_mm: number;
  /** The shortest run the storey height needs (`W_STAIR_TOO_STEEP`), one going less per landing
   *  of a block stair, on a `dir up` flight of a plan that authors its heights; absent otherwise. */
  min_run_mm?: number;
  landings: LandingFact[];
}

/** A piece of furniture and the front clearance the catalogue lists for its category
 *  (`frontClearanceMm`). `W_FURN_CLEARANCE` asks that figure unless the caller's ruleset sets another
 *  (`frontClearanceByCategoryMm`), which this never shows. It is what the catalogue lists: not a
 *  building standard, and not a finding that the piece fits. A declared `clear front` at least as
 *  deep, with no `allow`, takes its place (`W_FURN_CLEAR_FRONT` judges that piece); it is in
 *  `describe().furniture[].clear`. */
export interface FurnitureFact {
  id: string;
  category: string;
  room?: string;
  /** The catalogue's front clearance for the category; absent when it lists none. */
  catalogue_front_mm?: number;
  /** Where the piece sits when the catalogue marks it as under others or off the floor: an `underlay` other pieces
   *  stand on, `hung` on the wall at the height the plan is cut at, or `overhead`, above it. Absent for every other
   *  piece, which the overlap check takes as standing on the floor though some hang on a wall (a `urinal`), and for a
   *  word the catalogue does not have. `fixtureSizes()` gives it for every word, `floor` included. */
  sits?: Exclude<FixtureSits, "floor">;
}

/** One storey's clearance measures. `stairs` is `null` past the stair rules' work budget. */
export interface ClearanceFacts {
  wcs: WcFact[];
  tall_units: TallUnitFact[];
  /** The pieces standing against a floor-length window. Present only when there is one, so a plan
   *  with no such window reads as it always did. */
  low_units?: LowUnitFact[];
  hobs: HobFact[];
  doorways: DoorwayFact[];
  stairs: StairFact[] | null;
  /** Every piece of furniture, with its catalogue front clearance. Present only when there is
   *  one, so a plan with no furniture reads as it always did. */
  furniture?: FurnitureFact[];
  /** Present when the work limit left a piece drawn by its outline out of some measure above, which then
   *  says nothing of that piece. */
  outlines_unread?: true;
}

/** A length as the messages print it: whole millimetres, rounded ({@link mm}). */
const len = (x: number): number => Number(mm(x));
/** A clear depth and a figure as a shortfall message prints them ({@link deficitMm}): what is
 *  available rounded down, what is required rounded up, so the facet never reads clear where the
 *  message reads short. */
const have = (x: number): number => Number(deficitMm(0, x).available);
const want = (x: number): number => Number(deficitMm(x, 0).required);

const obstacle = (o: DeclaredObstacle): ClearanceObstacle =>
  o.kind === "furniture"
    ? { kind: "furniture", id: o.piece.id }
    : o.kind === "wall"
      ? { kind: "wall", id: o.seg.wallId }
      : o.kind === "column"
        ? { kind: "column", id: o.column.id }
        : { kind: "swing", id: o.door.id };

const roomKey = (f: RFurniture, ctx: LintContext): { room?: string } => {
  const r = roomOf(f, ctx);
  return r ? { room: r.id } : {};
};

function wcFacts(ctx: LintContext): WcFact[] {
  const need = ctx.rules.wcSideClearanceMm;
  if (need === null) return [];
  const wcs = ctx.furniture.filter((f) => !f.poly && isWc(f.category));
  if (wcs.length === 0) return [];
  const world = wcWorld(ctx.furniture, ctx);
  return wcs.map((f): WcFact => {
    const base = { id: f.id, ...roomKey(f, ctx), need_mm: want(need) };
    const m = measureWcSides(rectOf(f), f.rotate, need, world, f);
    if (m === null) return { ...base, sides: null, unmeasured: "wide" };
    if (curvedNear(ctx.wallSegs, [m.sides[0].strip, m.sides[1].strip]))
      return { ...base, sides: null, unmeasured: "curved-wall" };
    const side = (i: 0 | 1): WcSideFact => ({
      centreline_mm: have(m.half + m.sides[i].m.measured),
      by: m.sides[i].m.by === null ? null : obstacle(m.sides[i].m.by!),
    });
    return { ...base, sides: [side(0), side(1)] };
  });
}

function furnitureFacts(ctx: LintContext): FurnitureFact[] {
  return ctx.furniture.map((f) => {
    const front = f.poly && !f._back ? 0 : frontClearanceMm(f.category);
    const sits = fixtureSits(f.category);
    return {
      id: f.id,
      category: f.category,
      ...roomKey(f, ctx),
      ...(front > 0 ? { catalogue_front_mm: len(front) } : {}),
      ...(sits !== undefined && sits !== "floor" ? { sits } : {}),
    };
  });
}

function coverFact(w: { id: string; width: number }, c: { covered: number; across: number }): WindowCoverFact {
  return { window: w.id, window_width_mm: len(w.width), covered_mm: len(c.covered), across_mm: len(c.across) };
}

function tallUnitFacts(ctx: LintContext): TallUnitFact[] {
  const tall = ctx.furniture.filter((f) => isTallUnit(f.category));
  if (tall.length === 0) return [];
  const bandsFor = bandsByFloor(ctx);
  const tol = ctx.rules.fixtureWallTolMm;
  return tall.map((f) => ({
    id: f.id,
    category: f.category,
    ...roomKey(f, ctx),
    windows: bandsFor(f).flatMap((b) => {
      const c = windowCover(b, footprintOf(f), tol, takeOutline(ctx));
      return c === null ? [] : [coverFact(b.w, c)];
    }),
  }));
}

function lowUnitFacts(ctx: LintContext): LowUnitFact[] {
  const reached = floorLengthFor(ctx);
  const bandsFor = bandsByFloor(ctx);
  const tol = ctx.rules.fixtureWallTolMm;
  return ctx.furniture.flatMap((f) => {
    if (!isLowUnit(f.category) || !reached(f)) return [];
    const windows = bandsFor(f).flatMap((b) => {
      if (!isFloorLength(b)) return [];
      const c = lowUnitCover(b, footprintOf(f), tol, takeOutline(ctx));
      return c === null ? [] : [coverFact(b.w, c)];
    });
    return windows.length === 0 ? [] : [{ id: f.id, category: f.category, ...roomKey(f, ctx), windows }];
  });
}

function hobFacts(ctx: LintContext): HobFact[] {
  const hobs = ctx.furniture.filter(cooksOn);
  if (hobs.length === 0) return [];
  const bandsFor = bandsByFloor(ctx);
  const tol = ctx.rules.fixtureWallTolMm;
  const landing = ctx.rules.hobLandingMm;
  const tall = ctx.furniture.filter((f) => isTallUnit(f.category));
  return hobs.map((f) => {
    const body = footprintOf(f);
    const r = f.poly ?? hobRect(f)!;
    const near = landing === null || tall.length === 0 ? null : hobSideGap(ctx, f, tall, landing);
    return {
      id: f.id,
      category: f.category,
      ...roomKey(f, ctx),
      windows: bandsFor(f).flatMap((b) => {
        const c = windowCover(b, r, tol, takeOutline(ctx), "hob");
        if (c === null) return [];
        const near = "w" in body ? hobNearHost(b, body) : c.nearest!;
        const under = pieceHobCover(b, f, tol, takeOutline(ctx));
        // A refused second read leaves contact unknown. Do not publish it as under: false.
        if (f.poly && outlinesUnread(ctx)) return [];
        return [
          {
            ...coverFact(b.w, under ?? c),
            off_face_mm: len(Math.max(0, near - b.w.host!.thickness / 2)),
            under: under !== null,
          },
        ];
      }),
      tall_unit_gap: near === null ? null : { id: near.piece.id, gap_mm: have(near.gap), need_mm: want(landing!) },
    };
  });
}

function doorwayFacts(ctx: LintContext): DoorwayFact[] {
  const depth = ctx.rules.doorwayLandingMm;
  const clear = new Map(ctx.access().edges.map((e) => [e.doorId, clearOf(e)] as const));
  // Each leaf of a pair has a row of its own, so its own clear width, not the doorway's.
  const widths = new Map(ctx.doors.map((d) => [d.id, leafClearOpening(d) ?? estimatedClear(d)]));
  for (const e of ctx.access().edges)
    for (const id of e.leaves ?? []) {
      const w = widths.get(id);
      if (w !== undefined) clear.set(id, w);
    }
  const unread = () => (approachColumns(ctx).unread() ? { columns_unread: true as const } : {});
  const one = (c: RDoor | ROpening): DoorwayFact => {
    let cw = clear.get(c.id);
    if (cw !== undefined && c.host && !c.host.arc && (c.kind === "opening" || c.doorKind !== "garage"))
      cw = Math.min(cw, approachColumns(ctx).gap(openPart(c)) ?? cw);
    const base = {
      id: c.id,
      kind: c.kind,
      ...(c.kind === "door" && c.doorKind !== undefined ? { door_kind: c.doorKind } : {}),
      width_mm: len(c.width),
      ...(cw !== undefined ? { clear_width_mm: len(cw) } : {}),
    };
    if (c.kind === "door" && c.doorKind === "garage") return { ...base, approach: null, unmeasured: "garage" };
    const raised = c.kind === "door" && c.on !== undefined;
    const area = doorLandingRect(c, depth);
    const parts = area && columnsInApproach(ctx, c, area);
    if (raised && (area === null || (parts?.length === 0 && !approachColumns(ctx).unread())))
      return { ...base, approach: null, unmeasured: "landing" };
    if (area === null) return { ...base, approach: null, unmeasured: "host" };
    if (c.kind === "opening" && c.width > DOORWAY_WIDTH_MM) {
      const pieces = ctx.furniture.filter((f) => !isServiceCounter(f.category) && !storedBehind(ctx, c, rectOf(f)));
      const bodies = partsAlong(ctx, pieces, area, spanAxis(c, depth)!);
      const block = openingBlock(
        c,
        depth,
        [...bodies, ...(parts ?? [])].map((p) => p.rect),
      )!;
      const past = block.blocked ? null : pastBow(c, depth);
      if (past) {
        const axis = spanAxis(c, depth)!;
        const all = withBow(area, past);
        const near = [...partsAlong(ctx, pieces, all, axis), ...(columnsInApproach(ctx, c, all) ?? [])];
        const rects = near.map((p) => p.rect);
        if (blockIn(c, axis, all, rects).blocked) return { ...base, approach: null, unmeasured: "host" };
      }
      const columns = [...new Set((parts ?? []).map((p) => p.column.id))];
      return {
        ...base,
        approach: { need_mm: len(depth), blocked_by: null, ...unread() },
        stretch: {
          clear_mm: len(block.stretch),
          need_mm: len(DOORWAY_WIDTH_MM),
          pieces: [...new Set(block.inside.flatMap((i) => bodies[i]?.piece.id ?? []))],
          ...(columns.length > 0 ? { columns } : {}),
        },
      };
    }
    const counts = (f: RFurniture): boolean => c.kind === "door" || !isServiceCounter(f.category);
    const hit = blockedApproach(c, ctx, counts);
    if (!hit && approachUnsure(c, ctx, counts)) return { ...base, approach: null, unmeasured: "host" };
    return {
      ...base,
      approach: {
        need_mm: len(depth),
        blocked_by: hit
          ? {
              id: hit.blocker.id,
              clear_mm: len(hit.gap),
              ...(hit.blocker.kind === "column" ? { kind: "column" as const } : {}),
            }
          : null,
        // Asked after the read above, which takes from the same allowance.
        ...unread(),
      },
    };
  };
  return [...ctx.doors.map(one), ...ctx.openings.map(one)];
}

function stairFacts(ctx: LintContext): StairFact[] | null {
  if (!ctx.verticals.some((v) => v.kind === "stair")) return [];
  const f = storeyStairs(ctx);
  if (f === null) return null;
  return f.stairs.map((sf) => {
    const v = sf.v;
    const run = runLength(v);
    const near = ctx.building.shaftNeighbours?.get(v.id);
    const rise = climbRise(v, ctx.ir, near);
    const need =
      ctx.ir._heightsAuthored && !endsHere(v, near)
        ? minimumRun(rise, ctx.rules, landingGoings(v, ctx.rules.stairMinGoingMm))
        : null;
    return {
      id: v.id,
      dir: v.dir,
      width_mm: len(v.width),
      run_mm: len(run),
      ...(v.dir === "up" && need !== null ? { min_run_mm: want(leastRun(v, rise, ctx.rules, need)) } : {}),
      landings: sf.landings.map((l, i): LandingFact => {
        const b = sf.blocks[i]!;
        const need_mm = want(sf.needs[i]!);
        if (b === "curved") return { end: l.end, need_mm, clear_mm: null, by: null };
        if (b === null) return { end: l.end, need_mm, clear_mm: need_mm, by: null };
        const by: LandingFact["by"] =
          "noFloor" in b.what
            ? { kind: "no-floor" }
            : "void" in b.what
              ? { kind: "void", id: b.what.void.id }
              : "ownPiece" in b.what
                ? { kind: "own-piece" }
                : "landingEnds" in b.what
                  ? { kind: "landing-end" }
                  : { kind: "wall", id: b.what.wall.wallId };
        return { end: l.end, need_mm, clear_mm: have(b.depth), by };
      }),
    };
  });
}

/** One storey's clearance measures, on its lint context. */
function storeyClearances(ctx: LintContext): ClearanceFacts {
  const low = lowUnitFacts(ctx);
  const furniture = furnitureFacts(ctx);
  const facts: ClearanceFacts = {
    wcs: wcFacts(ctx),
    tall_units: tallUnitFacts(ctx),
    ...(low.length > 0 ? { low_units: low } : {}),
    hobs: hobFacts(ctx),
    doorways: doorwayFacts(ctx),
    stairs: stairFacts(ctx),
    ...(furniture.length > 0 ? { furniture } : {}),
  };
  return outlinesUnread(ctx) ? { ...facts, outlines_unread: true } : facts;
}

/**
 * The rule list this module's contexts carry: none. Clearance facts only measure; nothing here
 * re-lints a placement (the one reader of `LintContext.lintRules`), and importing `LINT_RULES`
 * would close a cycle through `describe.ts`.
 */
const NO_PLACEMENT_RULES: readonly LintRule[] = [];

/**
 * The clearance measures of a resolved plan, under the default ruleset: the plan's own (its
 * lowest storey's, `levels[0].ir === ir`) and, on a multi-storey plan, each storey's by level.
 */
export function clearanceFacts(
  ir: ResolvedPlan,
  levels: readonly ResolvedLevel[],
): { top: ClearanceFacts; byLevel: Map<number, ClearanceFacts> } {
  const rules = resolveRuleset();
  const byLevel = new Map<number, ClearanceFacts>();
  let top: ClearanceFacts | undefined;
  for (const st of lintStoreys(ir, levels, rules.tolMm)) {
    const facts = storeyClearances(buildLintContext(st.ir, rules, NO_PLACEMENT_RULES, st.building));
    if (st.level !== undefined) byLevel.set(st.level, facts);
    top ??= facts;
  }
  return { top: top!, byLevel };
}
