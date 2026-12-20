/** Axis-aligned cuts in scene millimetres. Slice the original closed shells, before
 * rendering removes adjoining faces. Even/odd spans preserve holes and separate islands. */
import type { Shell } from "../mesh/types.js";
import type { Vec3 } from "./camera.js";

export interface Section {
  axis: 0 | 1 | 2;
  at: number;
  reverse: boolean;
}

export function kept(cut: Section | undefined, p: Vec3): boolean {
  return !cut || (p[cut.axis] - cut.at) * (cut.reverse ? 1 : -1) >= -0.001;
}

type Segment = { start: number; end: number; slope: number; intercept: number };
const height = (s: Segment, x: number) => s.slope * x + s.intercept;

export function sectionFaces(shell: Shell, cut: Section, out: number[]) {
  const { positions: p, indices: tri } = shell;
  const k = cut.axis,
    u = (k + 1) % 3,
    v = (k + 2) % 3;
  // Half-open classification at a vertex: coincident edges of tangent faces cancel.
  const plane = cut.at * 1000;
  const spans: Segment[] = [];
  const breaks = new Set<number>();
  for (let i = 0; i < tri.length; i += 3) {
    const a = tri[i]! * 3,
      b = tri[i + 1]! * 3,
      c = tri[i + 2]! * 3;
    if (p[a + k]! < plane === p[b + k]! < plane && p[b + k]! < plane === p[c + k]! < plane) continue;
    let x0: number | undefined,
      y0 = 0;
    for (let j = 0; j < 3; j++) {
      let m = j === 0 ? a : j === 1 ? b : c,
        n = j === 0 ? b : j === 1 ? c : a;
      if (p[m + k]! < plane === p[n + k]! < plane) continue;
      if (p[m + k]! > p[n + k]!) [m, n] = [n, m];
      const t = (plane - p[m + k]!) / (p[n + k]! - p[m + k]!);
      const x = (p[m + u]! + (p[n + u]! - p[m + u]!) * t) / 1000;
      const y = (p[m + v]! + (p[n + v]! - p[m + v]!) * t) / 1000;
      if (x0 === undefined) {
        x0 = x;
        y0 = y;
        continue;
      }
      if (Math.abs(x - x0) < 1e-8) break;
      const slope = (y - y0) / (x - x0);
      spans.push({ start: Math.min(x, x0), end: Math.max(x, x0), slope, intercept: y0 - slope * x0 });
      breaks.add(x);
      breaks.add(x0);
    }
  }
  const xs = [...breaks].sort((a, b) => a - b);
  spans.sort((a, b) => a.start - b.start);
  let active: Segment[] = [],
    next = 0;
  const point = (s: Segment, x: number) => {
    const y = height(s, x);
    if (k === 0) out.push(cut.at, x, y);
    else if (k === 1) out.push(y, cut.at, x);
    else out.push(x, y, cut.at);
  };
  for (let i = 1; i < xs.length; i++) {
    const left = xs[i - 1]!,
      right = xs[i]!,
      mid = (left + right) / 2;
    active = active.filter((s) => s.end > left);
    while (next < spans.length && spans[next]!.start <= left) active.push(spans[next++]!);
    active.sort((a, b) => height(a, mid) - height(b, mid));
    for (let j = 1; j < active.length; j += 2) {
      const a = active[j - 1]!,
        b = active[j]!;
      if (height(b, mid) - height(a, mid) < 1e-7) continue;
      point(a, left);
      point(a, right);
      point(b, right);
      point(a, left);
      point(b, right);
      point(b, left);
    }
  }
}
