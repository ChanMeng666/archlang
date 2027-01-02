/**
 * When a hint may say to make a piece of furniture smaller (RM9.553), and what to write. `W_DOORWAY_BLOCKED` and
 * `W_FURN_CLEARANCE` offered it by the shortfall alone, so a cabinet 300 mm deep was to be 300 mm shallower.
 */

import { opensAlong } from "../drawn-runs.js";
import { backEdgeOfDeg, oppositeSide, type Side } from "../algebra/d4.js";
import { actOnSide } from "../algebra/d4-letters.js";
import { canonicalFixture } from "../elements/fixture-families.js";
import { defaultFootprint } from "../fixtures-catalog.js";
import { backsOntoWall, requiresWall } from "../fixtures-catalog-facts.js";
import type { BBox } from "../geometry/rect.js";
import { VERTEX_EPS } from "../geometry/polygon.js";
import type { RFurniture } from "../ir.js";
import type { LintContext } from "./context.js";
import { fmt3 } from "../num-format.js";
import { pasted } from "./measure.js";

/** The least share of its catalogue size a piece may be cut to, and of its drawn size where the catalogue has none
 *  or the piece is drawn under that share already. */
const CATALOGUE_SHARE = 0.9;
const DRAWN_SHARE = 0.75;

/** Fixtures on a wall that are cut to length on site: one may be shorter, never shallower. */
const CUT_TO_LENGTH: ReadonlySet<string> = new Set(["counter", "worktop"]);
/** A mattress sets a bed's size: one cut to clear a door is `W_BED_UNDERSIZED`'s finding, or no standard bed. */
const BEDS: ReadonlySet<string> = new Set(["bed", "double_bed", "bunk_bed", "crib", "cot"]);

/**
 * Is `f` still a usable piece `by` mm smaller across the page (`x`) or down it (`y`)? Never a bed, nor a fixture the
 * catalogue sizes that is built in on a wall (a WC, a hob): its maker sets the size. A counter may be shorter.
 */
export function canShrink(f: Pick<RFurniture, "category" | "size" | "rotate">, axis: "x" | "y", by: number): boolean {
  const usual = defaultFootprint(f.category);
  const kind = canonicalFixture(f.category) ?? f.category;
  const along = ((f.rotate ?? 0) % 180 === 0) === (axis === "x");
  if (BEDS.has(kind) || (usual && requiresWall(f.category) && !(along && CUT_TO_LENGTH.has(f.category)))) return false;
  const now = axis === "x" ? f.size.w : f.size.h;
  const share = usual ? CATALOGUE_SHARE * (along ? usual.along : usual.depth) : Number.POSITIVE_INFINITY;
  return now - by + VERTEX_EPS >= (now < share ? DRAWN_SHARE * now : share);
}

/**
 * How to write `f` smaller by `by` mm at the edge that faces `toward`, measured on `axis`: the length, rounded up to
 * a whole millimetre or to the plan's `grid`, which would else round the new size back (`more` where it did), then nothing where the `size`
 * alone does it, or the new `at` too where the piece is placed by the corner that must move; and `null` where it is not to be shrunk ({@link canShrink}) or its placement would not move that edge: a piece a
 * room centres, one along its wall, one of several a loop draws, or one that would leave the wall it backs onto.
 */
export function shrinkWords(
  ctx: LintContext,
  f: RFurniture,
  axis: "x" | "y",
  by: number,
  toward: BBox,
): { words: string; more: boolean } | null {
  // An outline or a back line has points and no `size` to write, and a stool an island places has one size, and the stools move with an
  // edge of their island.
  if (f.poly || f._back || f._seat || f._seating) return null;
  const { grid } = ctx.ir;
  const step = grid > 0 ? grid : 1;
  const cut = Math.ceil((by - VERTEX_EPS) / step) * step;
  const rest = placedSmaller(ctx, f, axis, cut, toward);
  return rest === null ? null : { words: `by ${fmt3(cut)} mm${rest}`, more: cut > by + VERTEX_EPS };
}

/** What follows the length in {@link shrinkWords}, or `null`. */
function placedSmaller(ctx: LintContext, f: RFurniture, axis: "x" | "y", cut: number, toward: BBox): string | null {
  if (!canShrink(f, axis, cut)) return null;
  const { at, size } = f;
  const low = axis === "x" ? toward.x + toward.w / 2 < at.x + size.w / 2 : toward.y + toward.h / 2 < at.y + size.h / 2;
  const edge: Side = axis === "x" ? (low ? "left" : "right") : low ? "top" : "bottom";
  // A smaller L-sofa is a shallower one, so the front of a run comes in by less than its box does.
  if (opensAlong(f, edge)) return null;
  const back = backEdgeOfDeg(f.rotate);
  if (backsOntoWall(f.category) && edge === back) return null;
  const how = f._authored;
  if (how?.mode === "against" || how?.mode === "against-edge") return edge === oppositeSide(back) ? "" : null;
  if (how) {
    const fixed = how.mode === "anchor" && f._instance === undefined ? how.anchor.split("-") : [];
    return fixed.includes(oppositeSide(edge)) ? "" : null;
  }
  if (f._instance !== undefined) {
    const g = ctx.frameOf(f);
    return g && (["bottom", "right"] as const).some((s) => actOnSide(g, s) === edge) ? "" : null;
  }
  if (!low) return "";
  // A loop draws several pieces from one statement: one quoted `at` there would put them all in one place.
  if (f.span && ctx.furniture.some((g) => g !== f && g._file === f._file && g.span?.start === f.span?.start))
    return null;
  const to = axis === "x" ? { x: at.x + cut, y: at.y } : { x: at.x, y: at.y + cut };
  const less = axis === "x" ? { w: size.w - cut, h: size.h } : { w: size.w, h: size.h - cut };
  return ` (\`at (${pasted(to.x)},${pasted(to.y)}) size ${pasted(less.w)}x${pasted(less.h)}\`)`;
}
