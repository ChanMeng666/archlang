/**
 * Only a keep or a brief needs joined wall bodies. The drawing reads raw faces
 * from the same scan, without loading the join index (RM9.662). The step meter
 * pays for sorting the runs, searching the index and visiting each join.
 */
import { fromSpelling, toMatrix } from "./algebra/d4.js";
import type { Point } from "./ast.js";
import { chargeSteps } from "./expr.js";
import type { RRoom, ResolvedPlan } from "./ir.js";
import { instanceBodiesOfIr, isPluginElement } from "./ir/side-tables.js";
import { type Body, type WallScan, bitsOf, halfOf, roomWallCuts, wallBodies } from "./keep.js";
import { decimalDifference, diffH, halfOfCentre } from "./keep-figures.js";

/** Merge the runs that share a line (orientation, centreline and half-thickness) and touch or
 *  overlap into one run each, in a deterministic order (by line, then by start). */
function mergeCollinear(bodies: readonly Body[]): Body[] {
  const sorted = [...bodies].sort(
    (p, q) => Number(p.vertical) - Number(q.vertical) || p.c - q.c || p.half - q.half || p.lo - q.lo || p.hi - q.hi,
  );
  const out: Body[] = [];
  for (const b of sorted) {
    // Compute the band once per original face, before joining or visiting rooms.
    const f = b.faces[0]!;
    f.band = [decimalDifference(f.c, f.half), decimalDifference(f.c, -f.half)];
    const last = out[out.length - 1];
    if (last && last.vertical === b.vertical && last.c === b.c && last.half === b.half && b.lo <= last.hi) {
      last.hi = Math.max(last.hi, b.hi);
      last.lo0 = Math.min(last.lo0, b.lo0);
      last.hi0 = Math.max(last.hi0, b.hi0);
      chargeSteps(1);
      last.faces.push(f);
    } else out.push(b);
  }
  return out;
}

/**
 * The runs of one orientation, indexed for the two join queries (R13): grouped by LINE (one
 * centreline and half-thickness, whose merged runs are disjoint and sorted along it, so a position
 * is found by binary search), and the lines sorted by where their band starts across, with the
 * furthest band end of every subtree beside them, so the lines whose band meets a cross interval are
 * reached in `O((k + 1) log n)` for `k` lines reported. Every node visited is one step.
 */
class RunIndex {
  /** The lines, sorted by band start (`c − half`); each holds its runs sorted along. */
  private readonly lines: { c: number; half: number; runs: Body[] }[];
  /** `maxEnd[node]` over the implicit segment tree of `lines` (1-based, size 2^k). */
  private readonly maxEnd: number[];
  private readonly size: number;

  constructor(runs: readonly Body[]) {
    // mergeCollinear already orders each orientation by c, half, then lo.
    this.lines = [];
    for (const r of runs) {
      const last = this.lines[this.lines.length - 1];
      if (last && last.c === r.c && last.half === r.half) last.runs.push(r);
      else this.lines.push({ c: r.c, half: r.half, runs: [r] });
    }
    this.lines.sort((p, q) => p.c - p.half - (q.c - q.half) || p.c - q.c || p.half - q.half);
    let size = 1;
    while (size < this.lines.length) size *= 2;
    this.size = size;
    this.maxEnd = new Array<number>(2 * size).fill(Number.NEGATIVE_INFINITY);
    this.lines.forEach((l, i) => {
      this.maxEnd[size + i] = l.c + l.half;
    });
    for (let i = size - 1; i >= 1; i--) this.maxEnd[i] = Math.max(this.maxEnd[2 * i]!, this.maxEnd[2 * i + 1]!);
  }

  /** Every line whose band `[c − half, c + half]` meets `[lo, hi]` (closed), charged per node. */
  linesMeeting(lo: number, hi: number, visit: (l: { c: number; half: number; runs: Body[] }) => void): void {
    // The first band starts earliest in a subtree. Check it while walking
    // the index instead of searching for the same right boundary twice.
    // Prepay the boundary path and charge the other visits as before.
    chargeSteps(bitsOf(this.lines.length));
    const walk = (node: number, from: number, to: number): void => {
      const first = this.lines[from];
      if (!first || first.c - first.half > hi) return;
      chargeSteps(1);
      if (this.maxEnd[node]! < lo) return;
      if (to - from === 1) {
        visit(first);
        return;
      }
      const mid = (from + to) >> 1;
      walk(2 * node, from, mid);
      walk(2 * node + 1, mid, to);
    };
    if (this.lines.length > 0) walk(1, 0, this.size);
  }

  /** The runs of a line whose own extent meets `[lo, hi]` (closed), found by binary search. */
  static runsMeeting(runs: readonly Body[], lo: number, hi: number, visit: (r: Body) => void): void {
    // Runs on one line are disjoint and sorted, so the first that can reach `lo` is found by search.
    let a = 0;
    let b = runs.length;
    while (a < b) {
      const mid = (a + b) >> 1;
      if (runs[mid]!.hi0 < lo) a = mid + 1;
      else b = mid;
    }
    chargeSteps(bitsOf(runs.length));
    for (let i = a; i < runs.length && runs[i]!.lo0 <= hi; i++) {
      chargeSteps(1);
      visit(runs[i]!);
    }
  }
}

const farCorner = (r: RRoom) => ({
  x: decimalDifference(r.at.x, -r.size.w),
  y: decimalDifference(r.at.y, -r.size.h),
});

/** A turn or reflection can put a floating-point sum at the room's near edge.
 * Carry the local corners and wall points in decimal once per storey. Only
 * the clear scan sees these coordinates. */
function placedGeometry(ir: ResolvedPlan) {
  const corners = new Map<string, [Point, Point]>();
  const points = new Map<string, Point[]>();
  const bodies = instanceBodiesOfIr.get(ir);
  if (bodies && ir.instances) {
    chargeSteps(ir.instances.length);
    for (const { name, rotate, mirror, at } of ir.instances) {
      const local = bodies.get(name)?.local;
      if (!local) continue;
      chargeSteps(local.length);
      const [a, b, c, d] = toMatrix(fromSpelling(rotate, mirror));
      const place = (p: Point): Point => ({
        x: decimalDifference(at.x, -a * p.x, -b * p.y),
        y: decimalDifference(at.y, -c * p.x, -d * p.y),
      });
      for (const e of local) {
        if (isPluginElement(e)) continue;
        const id = `${name}.${e.id}`;
        if (e.kind === "room") {
          const p = place(e.at);
          const q = place(farCorner(e));
          corners.set(id, [
            { x: Math.min(p.x, q.x), y: Math.min(p.y, q.y) },
            { x: Math.max(p.x, q.x), y: Math.max(p.y, q.y) },
          ]);
        } else if (e.kind === "wall") {
          chargeSteps(e.points.length);
          points.set(id, e.points.map(place));
        }
      }
    }
  }
  return { corners, points };
}

/**
 * Build the storey's scan once (R13), charged before it allocates: one step per wall, two per
 * segment and `segments × ⌈log₂ segments⌉` for the sorts, then `O(log n)` per join query and one
 * step per join found. The straight runs on one line are merged; then each run is carried through
 * the walls it is joined to, read on the joined outline without building the joinery (design §2.1,
 * R18):
 *
 * - **along** a parallel straight wall whose band (± t/2) meets its own band and whose extent meets
 *   its own (two thicknesses end to end, a lining against a wall): the two are one body, and
 *   every run joined this way, however many hops, takes the extent of all of them (a union-find
 *   over these joins, so the carry is closed, never one hop);
 * - **across** a perpendicular straight wall when its end lies inside that wall's body (± t/2: a
 *   ring's corner, a T-junction, a partition stopped at the shell's inner face or short of its
 *   centreline): the end reaches the far face of the body that wall belongs to (so a lining on
 *   the shell counts with the shell).
 *
 * Only straight horizontal and vertical walls carry a run: a run ending in an oblique or a curved
 * wall is not carried, and is counted as skipped when it meets a room. Heights are never read.
 */
export function wallScan(ir: ResolvedPlan): WallScan {
  const { corners, points } = placedGeometry(ir);
  const { straight: raw, curved, oblique } = wallBodies(ir, "joined", points);
  const runs = mergeCollinear(raw);
  const index = [new RunIndex(runs.filter((r) => !r.vertical)), new RunIndex(runs.filter((r) => r.vertical))];
  const indexOfRun = new Map(runs.map((r, i) => [r, i] as const));
  // Along: parallel runs whose bands and extents meet are one body (union-find, closed).
  const parent = runs.map((_, i) => i);
  const find = (i: number): number => {
    let x = i;
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]!]!;
      x = parent[x]!;
    }
    return x;
  };
  for (const r of runs) {
    const self = indexOfRun.get(r)!;
    index[r.vertical ? 1 : 0]!.linesMeeting(r.c - r.half, r.c + r.half, (line) =>
      RunIndex.runsMeeting(line.runs, r.lo0, r.hi0, (h) => {
        if (h === r) return;
        const a = find(self);
        const b = find(indexOfRun.get(h)!);
        if (a !== b) parent[a < b ? b : a] = a < b ? a : b;
      }),
    );
  }
  // Union the intervals in each parallel body, first across the line
  // (the band), then along it after the perpendicular joins (the extent).
  const bounds = (axis: "across" | "along") => {
    const byRoot = new Map<number, { lo: number; hi: number }>();
    runs.forEach((r, i) => {
      const root = find(i);
      const lo = axis === "across" ? r.c - r.half : r.lo;
      const hi = axis === "across" ? r.c + r.half : r.hi;
      const e = byRoot.get(root);
      if (e) {
        e.lo = Math.min(e.lo, lo);
        e.hi = Math.max(e.hi, hi);
      } else byRoot.set(root, { lo, hi });
    });
    return byRoot;
  };
  const band = bounds("across");
  // Across: each end inside a perpendicular wall's body reaches the far face of the body that
  // wall belongs to.
  for (const r of runs) {
    const across = index[r.vertical ? 0 : 1]!;
    for (const [end, isLo] of [
      [r.lo0, true],
      [r.hi0, false],
    ] as const) {
      across.linesMeeting(end, end, (line) =>
        RunIndex.runsMeeting(line.runs, r.c, r.c, (h) => {
          const e = band.get(find(indexOfRun.get(h)!))!;
          if (isLo) r.lo = Math.min(r.lo, e.lo);
          else r.hi = Math.max(r.hi, e.hi);
        }),
      );
    }
  }
  // Every run of a body takes the extent of all of them.
  const extent = bounds("along");
  runs.forEach((r, i) => {
    const e = extent.get(find(i))!;
    r.lo = e.lo;
    r.hi = e.hi;
  });
  return { corners, straight: runs, curved, oblique };
}

/** Each cut already intersects the open room. A cut starting before lo
 * leaves no gap there, and one running past hi leaves no final gap. */
function widestFree(lo: number, hi: number, cuts: [number, number][]): number {
  cuts.sort((a, b) => a[0] - b[0]);
  let start = lo;
  let end = lo;
  let at = lo;
  for (const [a, b] of cuts) {
    if (a - at > end - start) {
      start = at;
      end = a;
    }
    at = Math.max(at, b);
  }
  // Only the winning interval on each axis needs decimal subtraction.
  return hi - at > end - start ? decimalDifference(hi, at) : decimalDifference(end, start);
}

/** Whether an oblique body holds the point `p` (half-lattice), closed, decided exactly. */
function obliqueHolds(o: WallScan["oblique"][number], p: { x: number; y: number }): boolean {
  const px = BigInt(p.x) - o.a.x;
  const py = BigInt(p.y) - o.a.y;
  const dx = o.b.x - o.a.x;
  const dy = o.b.y - o.a.y;
  const L2 = dx * dx + dy * dy;
  const n = -dy * px + dx * py;
  const t = dx * px + dy * py;
  return n * n <= o.half * o.half * L2 && t >= 0n && t <= L2;
}

/** A keep and a brief compare the same unrounded interval to the stated bound. */
export function clearSpan(r: RRoom, sc: WallScan) {
  const [at, far] = sc.corners?.get(r.id) ?? [r.at, farCorner(r)];
  const { x: X0, y: Y0 } = at;
  const { x: X1, y: Y1 } = far;
  const xCuts: [number, number][] = [];
  const yCuts: [number, number][] = [];
  /** A straight run's end that lies in a curved or oblique wall, which carries no run. */
  const endsInUnread = (b: Body): boolean => {
    chargeSteps(2 * (sc.curved.length + sc.oblique.length));
    for (const e of [b.lo0, b.hi0]) {
      const p = b.vertical ? { x: b.c, y: e } : { x: e, y: b.c };
      if (sc.curved.some((o) => p.x >= o.x0 && p.x <= o.x1 && p.y >= o.y0 && p.y <= o.y1)) return true;
      if (sc.oblique.some((o) => obliqueHolds(o, p))) return true;
    }
    return false;
  };
  const { skipped, reasons, why } = roomWallCuts(
    r,
    sc,
    (run, spans, counts) => {
      // A joined run can span the room. Only its segments inside the open
      // rectangle contribute a face. The scan already paid for one per run.
      const [start, end, low, high] = run.vertical ? [Y0, Y1, X0, X1] : [X0, X1, Y0, Y1];
      let lo = Infinity;
      let hi = -Infinity;
      if (run.faces.length > 1) chargeSteps(run.faces.length - 1);
      for (const f of run.faces) {
        const [left, right] = f.band!;
        if (f.end <= start || f.start >= end || right <= low || left >= high) continue;
        lo = Math.min(lo, left);
        hi = Math.max(hi, right);
      }
      if (hi <= lo) return;
      if (spans) (run.vertical ? xCuts : yCuts).push([lo, hi]);
      else if (endsInUnread(run)) counts.ends_in_curved_or_oblique++;
      else counts.not_spanning++;
    },
    at,
    far,
  );
  // A bare edge is an ordinary length, even far from zero. A wall face
  // includes half a thickness and needs the centre line's half-tick.
  const across = xCuts.length ? widestFree(X0, X1, xCuts) : r.size.w;
  const down = yCuts.length ? widestFree(Y0, Y1, yCuts) : r.size.h;
  const clear = Math.min(across, down);
  const face = (clear === across && xCuts.length > 0) || (clear === down && yCuts.length > 0);
  const measuredH = face ? halfOfCentre(clear) : halfOf(clear);
  const marginH = (mm: number) => diffH({ raw: clear, centre: face }, { raw: mm, centre: false });
  return { across, down, clear, measuredH, marginH, skipped, reasons, why, xCuts, yCuts, X0, X1, Y0, Y1 };
}
