/**
 * The floor a symbol covers where its drawing leaves part of its `size` open: today the L-sofa
 * (`sofa_l`, `corner_sofa`), whose empty quadrant is floor. The checks that read a furniture outline
 * (`furniture <kind> polygon …`) read this one the same way, so they all see one shape. The box stays
 * the piece's `size`: what `describe()` prints, what it is placed by and where its label stands.
 */

import { FAMILY_OF } from "./elements/fixtures-glyphs.js";
import { sofaLRunDepth } from "./elements/glyphs-living.js";
import type { Point } from "./ast.js";
import { type BBox, rectsOverlap } from "./geometry/rect.js";
import type { RFurniture } from "./ir.js";

/** What the shape is read from. `_mirror` counts: it says which hand the L is drawn in. */
export type SymbolPiece = Pick<RFurniture, "category" | "at" | "size" | "rotate" | "_mirror" | "poly">;

/** An L's box, the depth of its two runs, and the sides of the box its back and its return stand on. */
interface DrawnL {
  d: number;
  /** The run along the back is at the far side of its axis; likewise the return. */
  backFar: boolean;
  returnFar: boolean;
  /** The back stands on the box's top or bottom, so the return stands on its left or right. */
  upright: boolean;
}

/** Can a piece of `category` leave part of its box open? */
export const drawsRuns = (category: string): boolean => FAMILY_OF.get(category) === "sofa_l";

/** The L is drawn back on top with the return on the left, or on the right when mirrored, then turned clockwise. */
function drawnL(f: SymbolPiece): DrawnL | undefined {
  if (f.poly || !(f.size.w > 0 && f.size.h > 0) || !drawsRuns(f.category)) return undefined;
  const turn = (((f.rotate ?? 0) % 360) + 360) % 360;
  const upright = turn % 180 === 0;
  const d = upright ? sofaLRunDepth(f.size.w, f.size.h) : sofaLRunDepth(f.size.h, f.size.w);
  // Each quarter-turn takes the back top → right → bottom → left, and the left side the same way round.
  return {
    d,
    upright,
    backFar: turn === 90 || turn === 180,
    returnFar: (turn === 180 || turn === 270) !== !!f._mirror,
  };
}

/** A piece's drawn L as its two runs, each whole, so that both cover the corner seat; `undefined` for any other. */
export function drawnRuns(f: SymbolPiece): readonly [back: BBox, side: BBox] | undefined {
  const l = drawnL(f);
  if (!l) return undefined;
  const { x, y } = f.at;
  const { w, h } = f.size;
  const across = (far: boolean): BBox => ({ x, y: far ? y + h - l.d : y, w, h: l.d });
  const down = (far: boolean): BBox => ({ x: far ? x + w - l.d : x, y, w: l.d, h });
  return l.upright ? [across(l.backFar), down(l.returnFar)] : [down(l.backFar), across(l.returnFar)];
}

/** What of a drawn L stands in `r`: the bounds of the runs that do, each asked by itself as a rectangle is, so
 *  two that only touch `r` within the allowance never add up to one that stands in it. `null` when neither does. */
export function runsIn(runs: readonly BBox[], r: BBox): BBox | null {
  let out: BBox | null = null;
  for (const run of runs) {
    if (!rectsOverlap(run, r)) continue;
    let [x0, y0] = [Math.max(run.x, r.x), Math.max(run.y, r.y)];
    let [x1, y1] = [Math.min(run.x + run.w, r.x + r.w), Math.min(run.y + run.h, r.y + r.h)];
    if (out) {
      [x0, y0] = [Math.min(out.x, x0), Math.min(out.y, y0)];
      [x1, y1] = [Math.max(out.x + out.w, x1), Math.max(out.y + out.h, y1)];
    }
    out = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  return out;
}

/** What a piece covers of the floor as an outline: the one it is written with, or its drawn L's. `undefined`
 *  where it covers its box. */
export function footprintOutline(f: SymbolPiece): Point[] | undefined {
  if (f.poly) return f.poly;
  const l = drawnL(f);
  if (!l) return undefined;
  const { x, y } = f.at;
  const [x1, y1] = [x + f.size.w, y + f.size.h];
  const [farX, farY] = l.upright ? [l.returnFar, l.backFar] : [l.backFar, l.returnFar];
  // The corner both runs share, the open corner across from it, and the inner corner between the two.
  const [cx, ox, ix] = farX ? [x1, x, x1 - l.d] : [x, x1, x + l.d];
  const [cy, oy, iy] = farY ? [y1, y, y1 - l.d] : [y, y1, y + l.d];
  const ring = [
    { x: cx, y: cy },
    { x: ox, y: cy },
    { x: ox, y: iy },
    { x: ix, y: iy },
    { x: ix, y: oy },
    { x: cx, y: oy },
  ];
  return farX === farY ? ring : ring.reverse();
}

/** The same piece as the shapes a walk goes round: an outline, each run of a drawn L, or the box. */
export function bodiesOf(f: SymbolPiece): { rect: BBox; poly?: Point[] }[] {
  const runs = drawnRuns(f);
  if (runs) return runs.map((rect) => ({ rect }));
  return [{ rect: { x: f.at.x, y: f.at.y, w: f.size.w, h: f.size.h }, ...(f.poly ? { poly: f.poly } : {}) }];
}

/** Does the open quadrant of a drawn L lie along this side of its box? */
export function opensAlong(f: SymbolPiece, side: "top" | "bottom" | "left" | "right"): boolean {
  const l = drawnL(f);
  if (!l) return false;
  const [farX, farY] = l.upright ? [l.returnFar, l.backFar] : [l.backFar, l.returnFar];
  return side === (farX ? "left" : "right") || side === (farY ? "top" : "bottom");
}
