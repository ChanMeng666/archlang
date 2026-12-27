/**
 * Which pages of a multi-storey plan draw the `site { boundary … }` lot line (card SR7.2): the
 * storeys that draw ground, else the lowest storey. Drawing only: `describe()` reports the lot on
 * every storey whatever this decides.
 *
 * Its own module, beside nothing, so the resolver (`src/ir.ts`, `src/ir/checks.ts`) and the drawing
 * (`src/scene-build.ts`) read one rule without an import cycle (`src/site.ts` reads `analyze.ts`).
 * Pure: the one table it reads, `lotLineOffIr`, is written by `src/ir.ts` alone.
 */

import type { Point } from "./ast.js";
import { lotLineOffIr } from "./ir/side-tables.js";

/** What the lot-line rule reads of a storey: its drawn elements (an `outdoor` one's `surface`) and its lot. */
export interface LotStorey {
  readonly elements: readonly { readonly kind: string; readonly surface?: string }[];
  readonly siteBoundary?: readonly Point[];
}

/**
 * Does this storey's page draw GROUND: an `outdoor` surface other than a `balcony`, or a `fence`?
 *
 * Those stand on the site. An `outdoor balcony` is part of the storey that carries it, not the site,
 * so it is not ground; every other surface is (a `deck` can be at grade, and there is no roof-terrace
 * kind to tell apart). Site furniture (a tree, a car, a pool) is not counted: the IR marks no
 * furniture family as site-only, and reading "outside every room" off its position would make the lot
 * line depend on where a chair stands.
 */
export function drawsGround(storey: LotStorey): boolean {
  return storey.elements.some((e) => (e.kind === "outdoor" && e.surface !== "balcony") || e.kind === "fence");
}

/**
 * Which storeys' pages draw the lot line, for a multi-storey plan's storeys in ascending level
 * order: every storey whose page draws ground ({@link drawsGround}); when none does, the lowest
 * storey alone (where a `section` mark is drawn, `ElementDef.planLevelOnly`).
 *
 * The lot is a plan-level datum, so every storey's IR carries it (`describe()` reports the lot on
 * each one), but on a multi-storey plan every drawn statement sits inside a `level` (one at plan
 * level is `E_LEVEL_MIX`): the garden and the fences are drawn on the storey that writes them. A
 * page with no ground drew the lot line round nothing, and the line set that page's frame, most of
 * the sheet blank. Keyed to ground rather than to the lowest level, so a basement (`level -1`) or a
 * `level 0` below the garden storey leaves the lot where the garden is.
 */
export function lotLinePages(storeys: readonly LotStorey[]): boolean[] {
  const ground = storeys.map(drawsGround);
  const any = ground.includes(true);
  return ground.map((g, i) => (any ? g : i === 0));
}

/**
 * The lot line a storey's PAGE draws: the plan's resolved `site { boundary … }`, unless
 * {@link lotLinePages} decided this storey's page draws none (`resolveLevelsImpl` records that in
 * `lotLineOffIr`, `src/ir/side-tables.ts`, once the building has resolved). A single-storey plan is
 * never in that table, so it draws its lot exactly as before.
 *
 * Read by `toScene()` (the page's bounds and its `C-PROP` polygon) and by the checks that measure
 * a storey's drawing (`checkDrawnSizes` and the `lineWeight` pen, `src/ir/checks.ts`), so a size is
 * refused only on a drawing that draws it. The drawing budget and ordinary sheet fit reserve
 * the lot on every storey. At extreme enlargements, the physical size check in `src/ir/sheet.ts`
 * uses {@link lotLinePages} to measure the lot only on the pages that draw it.
 */
export function drawnLotLine(ir: LotStorey): readonly Point[] | undefined {
  return lotLineOffIr.has(ir) ? undefined : ir.siteBoundary;
}
