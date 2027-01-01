/**
 * Work counters for one `lint()` run: how many geometric tests the costliest rules made, as
 * COUNTS (engineering-health EH2.10). They are an out-parameter on the per-run
 * {@link import("./context.js").LintContext}, never module state, so `lint()` stays pure and its
 * output never reads them; `lintWork()` (`src/lint.ts`) returns them for the pinned work-count
 * table (`test/tables/work-counts.json`), so a rule that slips back to rescanning every element
 * turns that table red. Budgets are counts, never time.
 */

/**
 * How many re-measures (room readings on a plan variant, `roomBottlenecks`) one `lint()`
 * run may build to verify door attributions — union and exact alike, all storeys together
 * (`BuildingContext.attributionMeasures`); a count, never a time. A room still unverified when it is spent gets the unattributed hints. Small on purpose:
 * the playground lints on every keystroke, and on a tree-shaped door graph the first union
 * settles every room by itself.
 */
export const MAX_ATTRIBUTION_MEASURES = 2;

/**
 * The nav grids one `lint()` run may build, all storeys together, to say which furniture stands where a walk
 * is narrowest (RM9.553): two on a storey, one to find the place and one with those pieces out of it. Past it
 * the hint names none and the rule files `hint-budget`. A verification pass of a quoted set gets none
 * (`BuildingContext.pinchMeasures`). Beside {@link MAX_ATTRIBUTION_MEASURES}, so it never takes a door's measure.
 */
export const MAX_PINCH_MEASURES = 4;

/** The counters, one field per measured kind of work; every field starts at 0. */
export interface LintWork {
  /**
   * `W_LEAF_ACROSS_DOORWAY`: the (leaf, door) pairs the rule measured, each a swing-collision
   * test and, unless the swings collide, a clip of the leaf against the door's approach.
   */
  leafDoorPairs: number;
  /**
   * `W_BOUNDARY_NO_WALL`: the elements measured against a run two rooms share, summed over the
   * runs: straight wall segments, doors, cased openings and open runs, and closing counters.
   */
  boundaryRunTests: number;
  /**
   * Every circulation nav grid the run built (`buildNav`, `src/analyze/nav-grid.ts`), as cells:
   * the walk model `W_PATH_TOO_NARROW` and `W_CIRCUITOUS_PATH` share, its furniture-free control
   * and ladder when a room is sealed, and the door-attribution re-measures.
   */
  navCells: number;
  /**
   * `W_TABLE_NO_SEAT`: the (room, piece) footprint-centre tests the rule made, once per room of a
   * storey that has a table it reads, never once per table (product roadmap RM9.6).
   */
  tableSeatTests: number;
  /**
   * `W_STAIR_NO_VOID`: per flight arriving on a storey, one test per void piece, and one per element
   * and wall per open interval of its head band, plus both sides of each ring edge read for floor. A climb past the storey is
   * counted the same, where it crosses the floor (card RM9.608). An escalator with an unknown crossing
   * also pays for the cuts across the run and the floor sections between them.
   */
  stairVoidTests: number;
  /**
   * `W_SEAT_FACING_WALL` (product roadmap RM9.6), the sum of three counts:
   *  - one per wall segment of the storey (arcs included, which it then skips) for each drawn
   *    front of a lounge seat it tests (an L-sofa's second front only when its first is clear of
   *    every wall);
   *  - one per door or cased-opening cut on a segment's line, for each segment that reaches a
   *    front (the cuts taken out of that wall before the half-coverage test);
   *  - one per room of the storey for each seat it reports (the room its message names is
   *    looked up there).
   * The storey's cuts themselves are read once per run that has a lounge seat, one pass over
   * its elements, which no counter charges.
   */
  seatWallTests: number;
  /**
   * `W_HOB_NO_LANDING` (product roadmap RM9.6, coverage class CV11): per cooking surface it
   * judges, one test per counter on each of its two sides; per fix its hint tries, two placement
   * checks and one test per counter (the tried two included) on each side. Absent until the rule first
   * charges it (read it as 0), so {@link newLintWork}, which the compiler path's modules share,
   * carries no field for it.
   */
  hobLandingTests?: number;
  /**
   * The reads of an opening's whole straight run (product roadmap RM9.95; `src/lint/in-line-run.ts`),
   * as tests, each charged before its work and memoised per storey for the lint run, never charged
   * on a cache hit: the index of segment ends (one per wall segment); each run (one per index entry
   * read while growing it, two per member to straighten it); each run's meeting walls, once per
   * direction and reading (one per wall segment, per junction for the sort, and one per wall
   * segment for each corner test); each opening's reach into them (one per binary-search probe and
   * per junction read); `W_OPENING_OVERLAP`'s pairing
   * (one per opening, the sort, one per pair compared); and `W_OPENING_PAST_WALL_END`'s free-end
   * probe (one per wall segment). Absent until first charged (read it as 0), as `hobLandingTests`.
   */
  inLineRunTests?: number;
  /** Wet-room wall-end indexes built, including the runs left by demolished walls. */
  wetRoomIndexes?: number;
  /** The shapes read at the doors from outside for the walks (`MAX_DOORWAY_READS`), and for the hints
   *  (`MAX_HINT_READS`). */
  doorwayReads?: number;
  doorwayHintReads?: number;
  /** Wet-room segment, indexed endpoint and incident end reads, charged before the work. */
  wetRoomReads?: number;
}

/**
 * What reading the climbs past storeys that do not draw them may cost `W_STAIR_NO_VOID` over a whole plan, in the units
 * of {@link LintWork.stairVoidTests} and one for each climb a storey is asked about (card RM9.608). A storey may be passed
 * by every stair of the plan, so a count per storey would be no bound on the run. Twenty stairs past twenty storeys of
 * 1,000 elements, none with a void, spend a fifth of it.
 */
export const MAX_PASSING_WORK = 2_000_000;

/** A fresh set of counters, all 0 (`hobLandingTests` absent until charged). */
export function newLintWork(): LintWork {
  return { leafDoorPairs: 0, boundaryRunTests: 0, navCells: 0, tableSeatTests: 0, stairVoidTests: 0, seatWallTests: 0 };
}
