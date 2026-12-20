/** Mesh measurements in mm. Project triangles onto the plan and interpolate on the
 * triangle itself. The upward faces tile the plan once, even above a sloping soffit. */
import type { Mesh3D } from "../src/index.js";

type Point = [number, number, number];
const twice = ([x, y]: Point, b: Point, c: Point): number => (b[0] - x) * (c[1] - y) - (b[1] - y) * (c[0] - x);

export function measureRoof(mesh: Mesh3D) {
  const triangles: [Point, Point, Point][] = [];
  for (const n of mesh.nodes) {
    if (n.kind !== "roof") continue;
    for (const s of n.shells) {
      const point = (i: number): Point => {
        const at = 3 * (s.indices[i] as number);
        return [0, 2, 1].map((k) => (s.positions[at + k] as number) / 1000) as Point;
      };
      for (let i = 0; i < s.indices.length; i += 3) triangles.push([point(i), point(i + 1), point(i + 2)]);
    }
  }
  const area = triangles.reduce((sum, t) => sum + Math.max(0, -twice(...t)) / 2, 0);
  /** Highest hit of a vertical ray, undefined if neither skin is present. */
  const hit = (x: number, y: number): number | undefined => {
    let top: number | undefined;
    const p: Point = [x, y, 0];
    for (const [a, b, c] of triangles) {
      const d = twice(a, b, c);
      if (!d) continue;
      const u = twice(p, b, c) / d;
      const v = twice(a, p, c) / d;
      const w = twice(a, b, p) / d;
      if (Math.min(u, v, w) >= 0) top = Math.max(top ?? -Infinity, u * a[2] + v * b[2] + w * c[2]);
    }
    return top;
  };
  return { area, hit };
}
