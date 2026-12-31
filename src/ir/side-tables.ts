/**
 * What one resolution keeps beside its {@link ResolvedPlan}, never on it: the frozen datum
 * tables, the `place`d instances' bodies, the evaluation steps spent and the keep state. Each is
 * a `WeakMap` keyed by the IR object (or, for a wall's corners, by the wall's own point list), so no
 * serialisation (Scene, SVG, Plan JSON, `describe()`) can see it, and an IR nobody holds takes its
 * entries with it.
 *
 * Invariant: only `src/ir.ts` writes these tables, while it resolves; everything else reads them
 * through the accessors here. The exceptions are copies that carry an element's prefix ({@link carryPrefix})
 * or a wall's ends ({@link carryWallEnds}),
 * and `toExtentFrame` (`src/analyze/nav-grid.ts`), whose copy is also moved. Step meter: charges nothing.
 * `stepsSpent` records what a resolution's meter counted, and `evaluationSteps` (`./side-table-reads.ts`) reads it back.
 */

import type { Point, ZoneNode } from "../ast.js";
import type { Expectation } from "../expectation-prefixes.js";
import type { Span } from "../diagnostics.js";
import type { Expr } from "../expr.js";
import type { Standing } from "../host-spot.js";
import type { CeilingFacts } from "../datum.js";
import type { WallEnds } from "../geometry/band.js";
import type { DatumTable } from "../room-datums.js";
import type { KeepRecord, KeepResult } from "../keep.js";
import type { WallGround } from "../terrain.js";
import type { PaperOpeningTags } from "../opening-schedule.js";
import type { RClearAllow, ResolvedElement, ResolvedPlan, ROutdoor, RWall } from "./types.js";

/** The playground could draw this storey before the roof junction reader loaded. */
export const uncheckedRoofWindows = new WeakSet<ResolvedPlan>();
/** Final storey coordinates and contributing wall ids, shared with dependency analysis. */
export const wallRoomSource = new WeakMap<ResolvedElement, { point: Point; walls: string[] }>();

/** Zone headers to explain when drawing, by written site and source file. */
export const zoneFillHints = new WeakMap<ResolvedPlan, ReadonlyMap<ZoneNode, string | undefined>>();

/** One row per prefix, in expansion then source order, before demolition. No mutable match state in the resolution memo. */
export interface ExpectedWarning {
  element: ResolvedElement;
  prefix: Expectation;
}
export const expectedWarnings = new WeakMap<ResolvedPlan, readonly ExpectedWarning[]>();
/** A whole-statement deletion would leave this element's prefixes behind, even on a miss. */
export const prefixedElements = new WeakMap<ResolvedElement, readonly Expectation[]>();
/** Reuse the resolver's family index. Only a literal can be quoted as an edit in a hint. */
export type ClearEntry = RClearAllow & { source?: Expr };
export const clearByFamily = new WeakMap<readonly RClearAllow[], ReadonlyMap<string, ClearEntry>>();
/** Root names in use, and the authored names checked after furniture (including derived children). */
export const furnitureNames = new WeakMap<ResolvedPlan, { taken: ReadonlySet<string>; later: readonly string[] }>();

/** Lint checks for an existing `expect` by object identity, even when the prefix did not match. */
export function carryPrefix<T extends ResolvedElement>(from: T, copy: T): T {
  const prefixes = prefixedElements.get(from);
  if (prefixes) prefixedElements.set(copy, prefixes);
  return copy;
}

/**
 * A plugin's element the plugin froze or sealed, so it carries no `_plugin` mark (RM9.287): the
 * mark is listed here instead of written, and the object stays the plugin's own (it may key its own
 * tables by it) unless the core has a field of its own to write on it ({@link thawed}, RM9.311).
 * Read through {@link isPluginElement}.
 */
export const frozenPluginElements = new WeakSet<ResolvedElement>();

/** Is `el` an element a plugin's def resolved, yielded or carried (`_plugin`, or frozen and listed)? */
export function isPluginElement(el: ResolvedElement): boolean {
  return el._plugin === true || frozenPluginElements.has(el);
}

/**
 * A writable copy of an element the plugin froze or sealed (RM9.311): the same prototype and the same
 * own fields. An extensible element is returned as it is. A closed `openings` list stays closed until
 * an opening registers on the wall (`registerOpenings`).
 */
export function thawed<T extends ResolvedElement>(el: T): T {
  if (Object.isExtensible(el)) return el;
  const fields: PropertyDescriptorMap = {};
  for (const k of Reflect.ownKeys(el) as (keyof T & string)[])
    fields[k] = {
      value: el[k],
      writable: true,
      configurable: true,
      enumerable: Object.prototype.propertyIsEnumerable.call(el, k),
    };
  return Object.create(Object.getPrototypeOf(el) as object | null, fields) as T;
}

/**
 * The plan's `grid`, by the wall list a group hands to `ElementDef.rewall`, set just before that call
 * (RM9.138). Beside the list and not a parameter: a third parameter narrows what a published plugin's
 * `rewall` may be. A list the resolver did not hand out has none, and a caller then reads no grid.
 */
export const gridOfWalls = new WeakMap<readonly RWall[], number>();

/** Perpendicular supports of a measured wall, in storey coordinates, for opt-in depends. */
export const wallFaceSupports = new WeakMap<RWall, readonly RWall[]>();

/** Lazily read descendant openings in the frame of the group being settled.
 * An exhausted advice budget returns undefined, never an empty wall. */
export const instanceOpenings = new WeakMap<
  readonly ResolvedElement[],
  (proposed: WeakMap<ResolvedElement, Standing>) => readonly Standing[] | undefined
>();

/** What derives walls: an element's def (`ElementDef.yieldsWalls`). */
type Deriver = { yieldsWalls?(el: ResolvedElement): readonly RWall[] } | undefined;

/** A plugin's checked wall list, replaced by stamped copies if its walls were frozen. */
export const checkedWalls = new WeakMap<ResolvedElement, readonly RWall[]>();

/** The walls `el` derives, as the resolver holds them: the hook's own, or the copies
 *  {@link stampDerived} made, so a wall is the same object each time it is asked for. */
export function yieldedWalls(def: Deriver, el: ResolvedElement): readonly RWall[] {
  return checkedWalls.get(el) ?? def?.yieldsWalls?.(el) ?? [];
}

/** The zone and the file of a statement, on the walls its element `el` derived; a frozen one is
 *  copied for it (RM9.311). */
export function stampDerived(def: Deriver, el: ResolvedElement, e: { zone?: string; file?: string }): void {
  if (e.zone === undefined && e.file === undefined) return;
  let kids = yieldedWalls(def, el);
  if (!kids.every(Object.isExtensible)) {
    kids = kids.map(thawed);
    checkedWalls.set(el, kids);
  }
  for (const w of kids) {
    if (e.zone !== undefined) w._zone = e.zone;
    if (e.file !== undefined) w._file = e.file;
  }
}

/** Each resolved storey's frozen datum tables (ADR 0028 §1), by instance prefix. */
export const datumTablesOfIr = new WeakMap<ResolvedPlan, ReadonlyMap<string, DatumTable>>();

/**
 * The datum tables one storey's resolution froze: `""` is the root plan's, and each `place`d
 * instance's is under its prefix (`west`, `west.inner`), in that instance's own frame. Empty
 * for a plan whose resolution was stopped or that was not resolved here.
 *
 * Internal: the language reads a table through the room-edge datums (`hall.top`,
 * `src/room-datums.ts` `tableReader`, installed in `resolveGroup`); this accessor is for the
 * tests that pin what the table holds. Not part of the public surface.
 */
export function datumTablesOf(ir: ResolvedPlan): ReadonlyMap<string, DatumTable> {
  return datumTablesOfIr.get(ir) ?? new Map();
}

/** Each resolved storey's elements dropped for reading the error value (AF3), by id. */
export const droppedForErrorValueOfIr = new WeakMap<ResolvedPlan, readonly string[]>();

/**
 * The ids of the elements one storey's resolution dropped because they read the error value
 * (`POISON`, AF3, `src/expr.ts`), with the walls derived from them and the openings hosted on
 * those, in the order the sweep met them; empty when none was. Every source of the error value raises an
 * error-severity diagnostic, so only a plan that already fails is ever non-empty
 * (`test/error-value-law.test.ts`). Internal, for that law; not part of the public surface.
 */
export function droppedForErrorValue(ir: ResolvedPlan): readonly string[] {
  return droppedForErrorValueOfIr.get(ir) ?? [];
}

/**
 * What each resolved wall's neighbours make of its two ends (`../geometry/corners.ts`), or the point a
 * free one stops on (`../geometry/free-ends.ts`): `null` for a
 * wall that keeps both square caps. Keyed by the wall's `points` array, which every resolution makes
 * anew: the band readers copy a wall to drop its openings or to carry it into the Scene and share
 * that array, while a copy given other points is another run and must not inherit the corner.
 */
export const wallEndsOfPoints = new WeakMap<readonly Point[], WallEnds | null>();

/** A wall's corners: `null` when its storey was read and it has none, `undefined` when the wall is no
 *  resolved wall (built by hand, or cloned), so nothing is known. */
export function wallEndsOf(w: { points: readonly Point[] }): WallEnds | null | undefined {
  return wallEndsOfPoints.get(w.points);
}

/** `to` is `from` with one end cut back at a joint that makes no corner, so its corners are `from`'s. */
export function carryWallEnds(from: readonly Point[], to: readonly Point[]): void {
  const ends = wallEndsOfPoints.get(from);
  if (ends !== undefined) wallEndsOfPoints.set(to, ends);
}

/** One `place`d instance's body as its own group resolved it, before its frame carried it. */
export interface InstanceBody {
  /** The instance's own elements in its LOCAL frame and LOCAL names (no `<prefix>.`), in
   *  entry order; the ones the frame could not carry are left out, as they are from the plan. */
  local: readonly ResolvedElement[];
  /** True when the component body came in through an `import` (some entry's `file` is set). */
  imported: boolean;
}

/** Each resolved storey's instance bodies, by instance prefix, in commit order. */
export const instanceBodiesOfIr = new WeakMap<ResolvedPlan, ReadonlyMap<string, InstanceBody>>();

/** Each resolved storey's `place` statements, by instance prefix. */
export const instancePlacesOfIr = new WeakMap<ResolvedPlan, ReadonlyMap<string, InstancePlace>>();

/** Where one instance's `place` statement is: its span, in `file` when it was imported. */
export interface InstancePlace {
  span?: Span;
  file?: string;
}

/**
 * What one resolution spent of the evaluation-step budget (`MAX_EVAL_STEPS`, `src/expr.ts`),
 * counted from the steps the storeys below it spent; `exhausted` when it crossed the budget
 * and stopped. Kept beside the IR rather than on it, so no serialisation can see it.
 */
interface StepsSpent {
  used: number;
  exhausted: boolean;
  /** The part of `used` that went on hints and fixes (`tryChargeAdvice`); absent: none. */
  advice?: number;
}
export const stepsSpent = new WeakMap<ResolvedPlan, StepsSpent>();

/**
 * The storeys of a multi-storey plan whose page draws no lot line (card SR7.2): written by
 * `resolveLevelsImpl` from `lotLinePages` (`src/lot-line.ts`) once the whole building has resolved, and
 * read through `drawnLotLine`. A storey's IR is memoised per plan, so it always receives the same
 * answer; a single-storey plan is never in it.
 */
export const lotLineOffIr = new WeakSet<object>();

/**
 * What one storey's resolution knows of its keeps (ADR 0033), beside the IR as `stepsSpent` is,
 * never on it: the keeps the plan has counted so far (this storey's included), whether
 * `E_KEEP_LIMIT` was raised, this storey's measured results, the plan's root `stacked` keeps
 * as the last storey expanded them, and which ids were authored (for the `stacked` pass). Set only
 * for a plan that declares a keep.
 */
export interface KeepState {
  count: number;
  limited: boolean;
  results?: KeepResult[];
  stacked?: KeepRecord[];
  authored?: (id: string) => boolean;
}
export const keepStateOfIr = new WeakMap<ResolvedPlan, KeepState>();
/** The plan's `stacked` results, keyed by its PRIMARY (lowest) storey's IR. */
export const stackedResultsOfIr = new WeakMap<ResolvedPlan, KeepResult[]>();
/** Where a building's last pass (landings, then the root keeps) left the step counter, keyed the same way (read by
 *  `evaluationSteps`, and by a second reading, which counts on from it). */
export const stackedStepsOfIr = new WeakMap<ResolvedPlan, number>();

/**
 * A multi-storey plan's storey clear heights (RM-D17), completed once every storey has resolved
 * (`deriveCeilings`, `src/datum.ts`): each storey's own facts are on its IR (`_ceiling`), and what
 * it derives from the storey above is here. Set only on a plan that writes a `slab` or a `clear`.
 */
export const ceilingOfIr = new WeakMap<ResolvedPlan, CeilingFacts>();

/**
 * A multi-storey plan's storey elevations measured from its `datum level <n>` (BW11): written by
 * `resolveLevelsImpl` once every storey has resolved, read by `describe()` alone. The storey's own
 * `elevation` (the lowest floor's frame, which the 3D preview reads) is left as it is. Set only on a
 * plan that writes a `datum`.
 */
export const datumElevationOfIr = new WeakMap<ResolvedPlan, number>();

/**
 * Each storey's walls' ground facts (BW15.3, `wallGrounds`, `src/terrain.ts`), keyed by the wall as
 * drawn: found once, under the step meter, on the storey's drawn pass of a plan whose site writes a
 * `terrain` the checks passed. `describe()` only prints them.
 */
export const groundOfIr = new WeakMap<ResolvedPlan, ReadonlyMap<RWall, WallGround>>();

/**
 * Each storey's sized opening-tag frames (`schedule openings sizes`) as its issued sheet measured
 * them, at the sheet's denominator and under the resolution's step meter. The drawing places the
 * tags within these reaches (`openingTagNodes`). Set only on a sized plan with a `paper`.
 */
export const openingTagsOfIr = new WeakMap<ResolvedPlan, PaperOpeningTags>();

/** One storey's measured sized tag frames; `undefined` unless the plan writes `schedule openings sizes` and a `paper`.
 *  Internal: the drawing reads it; never on the IR, never in `describe()` or `lint()`. */
export function openingTagsOf(ir: ResolvedPlan): PaperOpeningTags | undefined {
  return openingTagsOfIr.get(ir);
}

/**
 * The ground along the foot of each `outdoor` surface's `steps`, found with {@link groundOfIr} and under the same
 * conditions. Set only on a storey with such steps.
 */
export const stepsGroundOfIr = new WeakMap<ResolvedPlan, ReadonlyMap<ROutdoor, WallGround>>();

/** The surfaces with `steps` on which another flight ends (`lowerLandings`, `../steps-height.ts`): the level their own
 *  steps start from is not known. Set only on a storey that has one. */
export const lowerLandingsOfIr = new WeakMap<ResolvedPlan, ReadonlySet<ROutdoor>>();

/**
 * The storeys of the building a storey of a multi-storey plan stands in, lowest first, itself among them: written by
 * `resolveLevelsImpl` once every storey has resolved. Whether a walled-in region upstairs is the roof of a storey below
 * reads it (`../analyze/walled-courts.ts`). A single-storey plan is never in it.
 */
export const storeysOfIr = new WeakMap<ResolvedPlan, readonly ResolvedPlan[]>();

/** The steps a resolved plan's resolution left the counter at (0 for a plan from elsewhere). */
export function stepsOf(ir: ResolvedPlan): StepsSpent {
  return stepsSpent.get(ir) ?? { used: 0, exhausted: false };
}
