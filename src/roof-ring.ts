/**
 * Support geometry for a roof. Only the roof reads a listed circuit as one closed path.
 * The step meter charges the wall index, references, two possible walks and segment
 * records before allocation. The polygon check charges every pair before the scan.
 */
import type { Point } from "./ast.js";
import type { RWall, RoofWallRing } from "./ir/types.js";
import { echoName } from "./element-name.js";
import { chargeSteps } from "./expr.js";

export type RoofSupport = RWall | RoofWallRing;

/** Half widths at the four extreme faces of an axis rectangle, in box order. */
export function halfWidths(w: RoofSupport): [number, number, number, number] {
  if ("thickness" in w) {
    const t = w.thickness / 2;
    return [t, t, t, t];
  }
  chargeSteps(w.points.length);
  const at = [Infinity, Infinity, -Infinity, -Infinity];
  const half: [number, number, number, number] = [0, 0, 0, 0];
  for (let i = 0; i < w.points.length; i++) {
    const a = w.points[i]!,
      b = w.points[(i + 1) % w.points.length]!;
    const k = a.x === b.x ? 0 : 1;
    const x = k === 0 ? a.x : a.y;
    if (x < at[k]!) {
      at[k] = x;
      half[k] = w.segments[i]!.thickness / 2;
    }
    if (x > at[k + 2]!) {
      at[k + 2] = x;
      half[k + 2] = w.segments[i]!.thickness / 2;
    }
  }
  return half;
}

export const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y;
export const shortWallId = (id: string) => echoName(id, 72, 69);

export const end = (w: RWall, last: boolean) => w.points[last ? w.points.length - 1 : 0]!;

/** The same open paths qualify for a list and for advice about listing walls. `gone`: for a roof that comes out, whose
 *  walls may come out with it. */
export const openExterior = (w: RWall, gone = false) =>
  (gone || w.status !== "demolish") &&
  w.category === "exterior" &&
  !w.closed &&
  w.points.length >= 2 &&
  !same(end(w, false), end(w, true));

export function indexRoofWalls(walls: readonly RWall[]): Map<string, RWall> {
  chargeSteps(walls.length);
  const index = new Map<string, RWall>();
  for (const w of walls) index.set(w.id, w);
  return index;
}
