/**
 * Where a piece's drawn seats, hob and symbol lie on the plan, for `lint()`.
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no compile reads this.
 */
import type { RFurniture } from "../ir.js";
import { rectCorners } from "../geometry.js";
import type { BBox } from "../geometry/rect.js";
import { familyHobPlate, familySeats } from "./fixture-families.js";
import { maxOf, minOf } from "../many.js";
import { rotatePoint } from "./furniture.js";
import { symbolCabinet } from "./seating.js";

/**
 * The seats piece `f`'s symbol draws as part of itself (`familySeats`: a dining table's chairs, a
 * bar's stools), each as the plan box of its drawn mark stretched `reach` mm further out on the
 * side its sitter's back is to: where a second seat pulled up to the same place would stand. Built
 * as `render` draws: in the symbol's frame about the footprint centre, reflected about its vertical
 * centre line when mirrored, then quarter-turned, so every box is exact. None when the symbol draws
 * no seat.
 */
export function drawnSeatLanes(f: RFurniture, reach: number): BBox[] {
  if (f.poly) return [];
  const marks = familySeats(f.category, symbolRect(f));
  return marks.map(({ rect: r, back }) => {
    const lane = {
      x: back === "left" ? r.x - reach : r.x,
      y: back === "top" ? r.y - reach : r.y,
      w: back === "left" || back === "right" ? r.w + reach : r.w,
      h: back === "top" || back === "bottom" ? r.h + reach : r.h,
    };
    return frameBoxToPlan(f, lane);
  });
}

/**
 * The hob plate piece `f`'s symbol draws as part of itself (`familyHobPlate`: a long `island`'s),
 * as its plan box, carried as `render` carries the symbol ({@link frameBoxToPlan}), so the kitchen
 * rules measure the plate where it is drawn; `null` when the symbol draws none.
 */
export function drawnHobPlate(
  f: Pick<RFurniture, "category" | "at" | "size" | "rotate" | "_mirror" | "poly" | "_seating">,
): BBox | null {
  if (f.poly) return null;
  const r = symbolRect(f);
  const plate = familyHobPlate(f.category, r, f._seating && symbolCabinet(f._seating, r));
  return plate === null ? null : frameBoxToPlan(f, plate);
}

/** The rectangle `render` draws piece `f`'s symbol in: the footprint about its centre, its two
 *  sides swapped under a quarter-turn, before the turn. */
function symbolRect(f: Pick<RFurniture, "at" | "size" | "rotate">): BBox {
  const deg = f.rotate ?? 0;
  const c = { x: f.at.x + f.size.w / 2, y: f.at.y + f.size.h / 2 };
  const swap = deg === 90 || deg === 270;
  const pw = swap ? f.size.h : f.size.w;
  const ph = swap ? f.size.w : f.size.h;
  return { x: c.x - pw / 2, y: c.y - ph / 2, w: pw, h: ph };
}

/**
 * Box `b` of piece `f`'s symbol frame ({@link symbolRect}) as a plan box, carried as `render` carries
 * the symbol: reflected about the footprint's vertical centre line when mirrored, then quarter-turned
 * about its centre, so the box is exact.
 */
function frameBoxToPlan(f: Pick<RFurniture, "at" | "size" | "rotate" | "_mirror">, b: BBox): BBox {
  const deg = f.rotate ?? 0;
  const c = { x: f.at.x + f.size.w / 2, y: f.at.y + f.size.h / 2 };
  const pts = rectCorners(b.x, b.y, b.w, b.h).map((p) =>
    rotatePoint(f._mirror ? { x: 2 * c.x - p.x, y: p.y } : p, c, deg),
  );
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const x = minOf(xs);
  const y = minOf(ys);
  return { x, y, w: maxOf(xs) - x, h: maxOf(ys) - y };
}
