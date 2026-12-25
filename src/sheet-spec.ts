/**
 * The sheet a `paper` and `scale` give, for a library caller.
 * Apart because the playground takes whole files (`src/compile-path.ts`, `src/describe-path.ts`), and no first render reads this.
 */

import {
  type PaperSpec,
  type SheetFitInput,
  type ResolvedSheet,
  resolveSheetDrawn,
  resolveSheetScale,
  NOTHING_BEYOND,
} from "./sheet.js";

/**
 * Resolve a declared `paper` (+ optional `scale`) against a plan's extent: pick the
 * operative denominator and record whether it fits.
 *
 * An authored `scale` is **never overridden** — a drawing is issued at the scale the
 * author put in the title block. If it does not fit, the caller raises the advisory
 * `W_SCALE_OVERFLOW` and the page grows to contain the drawing.
 *
 * `drawn` is the extent of everything the plan DRAWS — the building, plus the ground,
 * fences, lot line and eaves the building extent does not contain. It decides
 * {@link ResolvedSheet.drawingFits} and **nothing else**: the denominator, `fits` and
 * `W_SCALE_OVERFLOW` are all measured on `input.extent` exactly as before, so widening
 * what a page reports cannot move what a page IS. It is a positional parameter rather
 * than a field on {@link SheetFitInput} for that reason — the fit test must not be able
 * to reach it — and it is required rather than optional for the reason `tableRows` is
 * (see there): a caller that can forget it is how the gap opened.
 *
 * This public form knows only the drawn SIZE, not how far it reaches past the building,
 * so it gives no `dims auto` band back ({@link NOTHING_BEYOND}). `resolve()` calls
 * {@link resolveSheetDrawn} with each storey's measured reach.
 */
export function resolveSheetSpec(
  paper: PaperSpec,
  scale: string | undefined,
  input: SheetFitInput,
  drawn: { w: number; h: number },
): ResolvedSheet {
  return resolveSheetDrawn(resolveSheetScale(paper, scale, input), input, () => [
    { w: drawn.w, h: drawn.h, beyond: NOTHING_BEYOND, ink: NOTHING_BEYOND, across: NOTHING_BEYOND },
  ]);
}
