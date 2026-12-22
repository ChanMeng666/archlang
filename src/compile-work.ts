/**
 * Work counters for one `compile()` drawing: how many geometric tests the costliest drawing
 * loops made, as COUNTS (engineering-health EH2.14). The compile-side sibling of `LintWork`
 * (`src/lint/work.ts`): an out-parameter handed down the one drawing call (`compileUncached` →
 * `drawScene` → `lowerWallSet` → `joinWalls`, and → `relocateLabels`), never module state, so
 * `compile()` stays pure and its output never reads them. `compileWork()` (`src/pipeline.ts`)
 * returns them for the pinned work-count table (`test/tables/work-counts.json`), so a joinery or
 * label-placement loop that slips back to testing every pair turns that table red. Budgets are
 * counts, never time.
 *
 * Neither loop charges the evaluation step meter: it is drawing work, done after the resolution
 * that the meter bounds has finished, and the drawing budget (`src/draw-budget.ts`) bounds it; the
 * joinery's classification, the opening tags and the room-label relocation are also charged to the
 * drawing's own meter as they go (`src/draw-meter.ts`), the relocation capped there too: past its cap
 * `lint()`'s own drawing is refused and `compile()`'s relocation stops (card RM9.178).
 */

/** The counters, one field per measured kind of work; every field starts at 0. */
export interface CompileWork {
  /**
   * The joinery's split phase (`splitAll`, `src/geometry/joinery.ts`): the (edge, edge) candidate
   * pairs the grid index handed it, each a box test and, when the boxes meet, an intersection.
   * A pair is counted once, unordered: after the scan's `j <= i` filter and its stamp dedupe, so
   * the count does not depend on the order the index visits cells in and is deterministic. An
   * edge met again in another shared cell without a new pair is invisible to it. Summed over
   * every wall set the drawing joins (standing walls and demolished walls).
   */
  joinerySplitTests: number;
  /**
   * The joinery's classification (`classify`, `src/geometry/joinery-classify.ts`; card RM9.123): what
   * it reads to find, for each edge group, the walls near its midpoint and the nearest other boundary.
   * A group whose cell is scanned counts every band-edge entry the wall index hands over for that cell,
   * per group. In a crowded cell (one whose scan read at least `CROWDED` entries), the cell's reader
   * counts each of the cell's entries once when it is built, then per group its fine query, each band
   * edge the fine index or a wall's near-test hands over and once more when its box does not rule it out
   * and its distance is measured. Each opening cut asked counts, and each edge of a cut its box does not
   * rule out; so a box test that stops pruning moves the count. Before the readers, every group read
   * every entry of its cell, which is sub-edges x band-edges where walls overlap. Summed over every
   * wall set drawn.
   */
  joineryClassifyReads: number;
  /**
   * The same classification's containment tests (`ownerAt`, `faceAt`): each wall asked whether it
   * holds a probe, and each band or cut edge a winding test walks. Counted apart from the reads
   * because it is the term that remains once they are pruned: a probe walks the bands that could
   * hold it, edge by edge.
   */
  joineryWindingReads: number;
  /**
   * Label relocation (`relocateLabels`, `src/label-placement.ts`): the places scored for a label
   * whose text box collides: the incumbent anchor; every lattice point on the label's floor that
   * passes the off-floor filter; for a ground surface's label that a `dims auto` chain runs
   * through, every place in the gaps the chains leave that passes the same filters; and for one
   * its own edge lines run through, every place tried to keep it off them (card SR7.74k). A place
   * is counted each time it is scored. A plan whose labels are clear scores none.
   */
  labelRelocations: number;
  /**
   * The line reads of the label placer (`chainLines` and `edgeLines`, `src/label-fit.ts`; card
   * SR7.74i): for each text read at a place against the `dims auto` chains or a ground surface's own
   * edge lines, and for each gap search's look at the lines near a ground, the line spans the grid
   * hands the read, each counted before it is read. Only a ground surface's label is read, so a plan
   * with no labelled ground reads none.
   */
  labelChainReads: number;
  /**
   * The leader step (`fitLabels`, `src/label-fit.ts`, card AL3b): the places tried for a label the
   * fit left over something, each a form of the label at a lattice place on a room's floor. A plan
   * whose labels the fit cleared tries none.
   */
  labelLeaders: number;
  /**
   * The soil band's rays (`byRays`, `src/elements/wall-soil-band.ts`; card RM9.113): every distance
   * from a ray's point to a neighbouring edge, over every band of a `retaining` wall the drawing cuts
   * ray by ray. A wall's bands are computed once per compile (the resolver's range check reads them
   * first, under the step meter, which charges each test one step before it is read, once); the
   * drawing counts that one computation's tests, and every other pass reads the memo for free. A band
   * the closed-form corners cut reads none, so a plan without such a corner, or without `retaining`,
   * counts 0.
   */
  soilBandTests: number;
  /**
   * The opening tags the drawing places (`openingTagNodes` → `openingTagFrames`,
   * `src/opening-schedule.ts`; card RM9.123 (c)): each obstacle-grid cell an obstacle or a tag's
   * test spans, and each obstacle a tag's place is tested against, as the grid charges them. The
   * resolver's own placement for the sheet fit is on the step meter, not here. A plan with no door
   * or window tagged counts 0. Charged to the drawing's meter as it goes (`src/draw-meter.ts`).
   */
  openingTagTests: number;
}

/** A fresh set of counters, all 0. */
export function newCompileWork(): CompileWork {
  return {
    joinerySplitTests: 0,
    joineryClassifyReads: 0,
    joineryWindingReads: 0,
    labelRelocations: 0,
    labelChainReads: 0,
    labelLeaders: 0,
    soilBandTests: 0,
    openingTagTests: 0,
  };
}
