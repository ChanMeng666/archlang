/**
 * Where a symbol that draws its own seats puts its top and its seats, for a consumer that builds the same piece
 * (`@chanmeng666/archlang-3d`; card RM9.934). Every box is the drawer's own: each family's layout functions are the
 * ones its `draw…` calls.
 * Apart because the playground's chunks take whole files (`src/compile-path.ts`), and no drawing reads this.
 */
import type { Point } from "../ast.js";
import type { CanonicalFamily } from "./fixtures-glyphs.js";
import { FAMILY_OF } from "./fixtures-glyphs.js";
import type { ChairSpot, Rect, SeatBack } from "./glyph-lib.js";
import { centerOf, seatedTop } from "./glyph-lib.js";
import { vanityStool } from "./glyphs-bedroom.js";
import { barStools, barTop } from "./glyphs-kitchen.js";
import { diningChairs, pianoBench, pianoCase } from "./glyphs-living.js";
import { meetingChairs, receptionChair, receptionCorner, workstationChairs, workstationTop } from "./glyphs-misc.js";
import { patioChairs, patioRound, picnicBoxes } from "./glyphs-outdoor.js";

/** A box of a seated symbol: its centre, from the footprint's centre, and its sides along x and y, mm. */
export interface SeatingBox {
  readonly at: Point;
  readonly w: number;
  readonly h: number;
}

/** One seat a symbol draws: the box it shows. */
export interface SymbolSeat extends SeatingBox {
  /** The side its sitter's back is to. */
  readonly back: SeatBack;
  /** How far the seat runs on under the top, past the box it shows, on the side away from `back`. */
  readonly under: number;
  /** The seat is the circle in its box (a bar stool, a vanity's stool). */
  readonly round?: true;
}

/** What a symbol that draws its own seats draws, in the frame it is drawn in (its back along the top edge). */
export interface SymbolSeating {
  /** The table's, desk's or counter's top, or the piano's case. */
  readonly top: SeatingBox;
  /** The top is round (a patio table whose sides differ by at most a fifth): the circle in a square box, and in
   *  any other the oval of four arcs that touches its four sides, which is not quite an ellipse. */
  readonly round?: true;
  /** The inside corner of an L-shaped top, from the footprint's centre: the L is open to the right and down from it. */
  readonly corner?: Point;
  /** In the order they are drawn. */
  readonly seats: readonly SymbolSeat[];
}

/** To 1e-9 mm, the same either side of 0: a seat and its mirror image get equal and opposite numbers, and 0 is 0. */
const even = (v: number): number => (v < 0 ? -Math.round(-v * 1e9) : Math.round(v * 1e9)) / 1e9 || 0;
const point = (x: number, y: number): Point => ({ x: even(x), y: even(y) });
const box = (r: Rect): SeatingBox => {
  const c = centerOf(r);
  return { at: point(c.x, c.y), w: even(r.w), h: even(r.h) };
};

const chair = (s: ChairSpot): SymbolSeat => {
  const across = s.back === "top" || s.back === "bottom";
  return {
    at: point(s.c.x + s.off.x, s.c.y + s.off.y),
    w: even(across ? s.w : s.vis),
    h: even(across ? s.vis : s.w),
    back: s.back,
    under: even((s.vis * s.tuck) / (1 - s.tuck)),
  };
};
const disc = (st: { c: Point; r: number }): SymbolSeat => ({
  at: point(st.c.x, st.c.y),
  w: even(2 * st.r),
  h: even(2 * st.r),
  back: "bottom",
  under: 0,
  round: true,
});
const bench = (r: Rect, back: SeatBack): SymbolSeat => ({ ...box(r), back, under: 0 });

const SEATING = {
  dining_table: (r) => ({ top: box(seatedTop(r)), seats: diningChairs(r).map(chair) }),
  meeting_table: (r) => ({ top: box(seatedTop(r)), seats: meetingChairs(r).map(chair) }),
  outdoor_table: (r) => ({
    top: box(seatedTop(r)),
    ...(patioRound(r) ? { round: true as const } : {}),
    seats: patioChairs(r).map(chair),
  }),
  workstation: (r) => ({ top: box(workstationTop(r)), seats: workstationChairs(r).map(chair) }),
  reception_desk: (r) => {
    const c = receptionCorner(r);
    return { top: box(r), corner: point(c.x, c.y), seats: [chair(receptionChair(r))] };
  },
  bar_counter: (r) => ({ top: box(barTop(r)), seats: barStools(r).map(disc) }),
  vanity: (r) => ({ top: box(r), seats: [disc(vanityStool(r))] }),
  piano: (r) => {
    const b = pianoBench(r);
    return { top: box(pianoCase(r)), seats: b ? [bench(b, "top")] : [] };
  },
  picnic_table: (r) => {
    const [top, a, b] = picnicBoxes(r);
    const sides = r.w >= r.h ? (["top", "bottom"] as const) : (["left", "right"] as const);
    return { top: box(top), seats: [bench(a, sides[0]), bench(b, sides[1])] };
  },
} satisfies Partial<Record<CanonicalFamily, (r: Rect) => SymbolSeating>>;

/**
 * The top and the seats `category`'s symbol draws at `size` (an alias reads its family), measured from the
 * footprint's centre: `undefined` for a symbol that draws no seat, for a word that is not catalogued, and for a
 * `size` whose sides are not both positive finite numbers. `size` is the piece's own, before `rotate`; a mirrored
 * piece is drawn mirrored.
 */
export function symbolSeating(category: string, size: { w: number; h: number }): SymbolSeating | undefined {
  const family = FAMILY_OF.get(category);
  if (family === undefined || !Object.hasOwn(SEATING, family)) return undefined;
  const { w, h } = size;
  if (!(w > 0 && h > 0 && Number.isFinite(w) && Number.isFinite(h))) return undefined;
  return SEATING[family as keyof typeof SEATING]({ x: -w / 2, y: -h / 2, w, h });
}
