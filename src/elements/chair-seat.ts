/**
 * The box a drawn chair occupies, for the check that a seat is drawn twice.
 * Apart because the playground takes whole files (`src/compile-path.ts`, `src/describe-path.ts`), and no first render reads this.
 */
import type { ChairSpot, SeatMark } from "./glyph-lib.js";

/** The box a chair of {@link chairAt} occupies: `w` across and `vis` deep about `c + off`, its depth
 *  along the side its back is to. */
export function chairSeat(s: ChairSpot): SeatMark {
  const across = s.back === "top" || s.back === "bottom";
  const bw = across ? s.w : s.vis;
  const bh = across ? s.vis : s.w;
  return { rect: { x: s.c.x + s.off.x - bw / 2, y: s.c.y + s.off.y - bh / 2, w: bw, h: bh }, back: s.back };
}
