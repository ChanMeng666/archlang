/**
 * What is under a lawn drawn above the ground, for `W_STAIR_NO_LANDING` (`BuildingContext.lawnInAir`). Two things are
 * read at one point, the landing's middle: whether a lower storey's rooms or closed exterior walls lie there
 * (`onFootprint`), and the written heights of the flat roofs there.
 *
 * A height speaks only where every figure it needs is written (RM9.947): the roof is flat with its `eaves`, and each
 * storey from the roof's own up to the one below the lawn's has a `height`. Then
 *  - over no footprint, a roof level with the lawn holds it up. So does a roof at no known
 *    height (RM9.1001), being pitched, an outline with no height, or under a storey with none: it may be level with
 *    the lawn there, so nothing is claimed. The default storey height is no figure the author gave;
 *  - over one, a lawn whose roofs all stand lower hangs in the air. Those read are the roofs of the highest storey with a
 *    footprint there and of each storey between it and the lawn. A pitched roof among them, an outline with no height
 *    or a storey with none leaves the lawn held up, as no one height is known.
 * Both need the lawn itself to be what is drawn on top at that point. Where paving, water or a room is, the heights
 * say nothing of a lawn beside it, and the footprint alone decides, as it does with no height written.
 * A roof's `eaves` is its top: soil and paving on it have no place in the language, and are not guessed.
 *
 * On the compile path (`./storeys.ts` takes it), so nothing here reads roof planes. A count, never a time: a storey's
 * elements are charged before they are read, and a roof's corners before the point is looked for in them.
 */

import type { Point } from "../ast.js";
import { onFootprint } from "../analyze/storey-walk.js";
import { standingRoof } from "../elements/standing-roof.js";
import { pointInPolygon, polygonBounds } from "../geometry/polygon.js";
import { pointInRect } from "../geometry/rect.js";
import type { ResolvedLevel } from "../ir.js";

/** How near a roof and a lawn must be to be level, mm: figures written in whole millimetres, or rounded from feet. */
const LEVEL_MM = 1;

/** A lawn over flat roofs that all stand lower: both heights over the floor of the highest one's storey, mm. */
export interface LawnDrop {
  level: number;
  /** The roof's written `eaves`. */
  roof: number;
  lawn: number;
}

/** What a landing's measure tells and asks of the heights. */
export interface LawnAsker {
  /** Is the lawn what is drawn on top at the point? Asked only where a height would change the answer. */
  here: () => boolean;
  drop: (d: LawnDrop) => void;
}

/** {@link BuildingContext.lawnInAir} of storey `i` of `levels`, whose footprints cost `costs` to read. */
export function lawnReader(levels: readonly ResolvedLevel[], costs: readonly number[]) {
  const roofs = levels.map(({ ir }) =>
    ir.elements.filter(standingRoof).map(({ ring, eaves }) => ({ ring, eaves, box: polygonBounds(ring) })),
  );
  const firstFlat = roofs.findIndex((on) => on.some((r) => r.eaves !== undefined));
  const firstRoof = roofs.findIndex((on) => on.length > 0);
  return (i: number) =>
    (p: Point, spend: (n: number) => boolean, lawn?: LawnAsker): boolean => {
      // With no height written on a lower roof, the footprints alone decide, and the first one found does.
      const heights = firstFlat >= 0 && firstFlat < i;
      const roofed = firstRoof >= 0 && firstRoof < i;
      let covered = false;
      /** The highest storey so far with no written `height`: what it or a lower one draws is at no known depth. */
      let unwritten = -1;
      /** The roofs over the point from the highest footprint found so far. */
      let over: { j: number; eaves: number | undefined }[] = [];
      for (let j = 0; j < i; j++) {
        if (!spend(costs[j]!)) return false;
        const { ir } = levels[j]!;
        if (onFootprint(p, ir)) {
          if (!heights) return false;
          covered = true;
          over = [];
        }
        if (!ir._heightWritten) unwritten = j;
        for (const { ring, eaves, box } of roofed ? roofs[j]! : []) {
          if (!pointInRect(p.x, p.y, box, LEVEL_MM)) continue;
          if (!spend(ring.length)) return false;
          if (pointInPolygon(p.x, p.y, ring)) over.push({ j, eaves });
        }
      }
      const here = () => !lawn || lawn.here();
      let top: LawnDrop | undefined;
      let unknown = false;
      for (const { j, eaves } of over) {
        const { level, ir } = levels[j]!;
        if (eaves === undefined || j <= unwritten) {
          if (covered) return false;
          unknown = true;
          continue;
        }
        const rise = levels[i]!.ir.elevation - ir.elevation;
        if (!covered && Math.abs(rise - eaves) <= LEVEL_MM) return !here();
        if (!top || rise - eaves < top.lawn - top.roof) top = { level, roof: eaves, lawn: rise };
      }
      if (!covered) return !unknown || !here();
      if (!top || top.lawn - top.roof <= LEVEL_MM || !here()) return false;
      lawn?.drop(top);
      return true;
    };
}
