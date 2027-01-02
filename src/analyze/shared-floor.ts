/**
 * Whether two walled faces are one piece of floor, read off their shapes (RM2.3, PS4.6): `impact` asks it
 * of the floors two plans warn about. A box says nothing here, since the box of an L holds the cell in its
 * notch. The common area is the exact boundary integral of `src/analyze/net-area.ts`, its work offered to
 * `admit` before it is done.
 */
import type { Point } from "../ast.js";
import { type EdgeLoop, loopWinding } from "../geometry/band.js";
import {
  boxesMeet,
  MAX_NET_CURVES,
  type NetAreaAdmit,
  netAreaPairWork,
  netAreaProbeWork,
  pieceCount,
  splitCurves,
} from "./net-area.js";
import { floorBoundary } from "./region-boundary.js";
import type { WallFace } from "./wall-faces.js";

/** A face's shape: enough to know the floor again. */
export type FloorShape = Pick<WallFace, "box" | "area" | "curves">;

/** One text for one shape in one place, whatever curve it starts at (0.001 mm). */
export function floorKey(f: FloorShape): string {
  const at = (p: Point): string => `${Math.round(p.x * 1000)},${Math.round(p.y * 1000)}`;
  return f.curves
    .map((c) => {
      if (c.t === "line") return [at(c.a), at(c.b)].sort().join(" ");
      const { center, r, a, b, start, sweep } = c.arc;
      const mid = start + sweep / 2;
      return `${[at(a), at(b)].sort().join(" ")} ${at({ x: center.x + r * Math.cos(mid), y: center.y + r * Math.sin(mid) })}`;
    })
    .sort()
    .join("|");
}

/** The floor in both `p` and `q` (mm²); undefined when it is not measured. */
export function sharedFloor(p: FloorShape, q: FloorShape, admit: NetAreaAdmit): number | undefined {
  if (!boxesMeet(p.box, q.box, 0)) return 0;
  const n = p.curves.length + q.curves.length;
  if (n > MAX_NET_CURVES || !admit(netAreaPairWork(n))) return undefined;
  const curves = [...p.curves, ...q.curves];
  const splits = splitCurves(curves);
  const pieces = pieceCount(splits);
  if (!admit(netAreaProbeWork(pieces, p.curves.length, q.curves.length))) return undefined;
  // A face's curves are its own loop and those of the walls standing free in it, which run the other way.
  const within = (f: FloorShape, at: Point): boolean => loopWinding(f.curves as unknown as EdgeLoop, at) !== 0;
  const area = floorBoundary(
    curves,
    (at) => within(p, at) && within(q, at),
    { x: p.box.minX, y: p.box.minY },
    undefined,
    splits,
    admit,
    { paid: pieces },
  );
  return Number.isFinite(area) ? Math.max(0, area) : undefined;
}
