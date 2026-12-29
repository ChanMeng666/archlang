/**
 * Only a keep or a brief needs joined wall bodies. The drawing reads raw faces
 * from the same scan, without loading the join index (RM9.662). The step meter
 * pays for sorting the runs, searching the index and visiting each join.
 */
import { chargeSteps } from "./expr.js";
import type { RRoom, ResolvedPlan } from "./ir.js";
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
    const last = out[out.length - 1];
    if (last && last.vertical === b.vertical && last.c === b.c && last.half === b.half && b.lo <= last.hi) {
      last.hi = Math.max(last.hi, b.hi);
      last.lo0 = Math.min(last.lo0, b.lo0);
      last.hi0 = Math.max(last.hi0, b.hi0);
      chargeSteps(1);
      last.faces.push(b.faces[0]!);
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
    const byLine = new Map<string, { c: number; half: number; runs: Body[] }>();
    for (const r of runs) {
      const k = `${r.c}|${r.half}`;
      let l = byLine.get(k);
      if (!l) {
        l = { c: r.c, half: r.half, runs: [] };
        byLine.set(k, l);
      }
      l.runs.push(r);
    }
    this.lines = [...byLine.values()].sort((p, q) => p.c - p.half - (q.c - q.half) || p.c - q.c || p.half - q.half);
    for (const l of this.lines) l.runs.sort((p, q) => p.lo0 - q.lo0);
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
    // The lines whose band starts at or before `hi`: a prefix of the sort.
    let n = 0;
    let top = this.lines.length;
    while (n < top) {
      const mid = (n + top) >> 1;
      if (this.lines[mid]!.c - this.lines[mid]!.half <= hi) n = mid + 1;
      else top = mid;
    }
    chargeSteps(bitsOf(this.lines.length));
    const walk = (node: number, from: number, to: number): void => {
      if (from >= n) return;
      chargeSteps(1);
      if (this.maxEnd[node]! < lo) return;
      if (to - from === 1) {
        visit(this.lines[from]!);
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
export function wallScan(ir: Pick<ResolvedPlan, "walls">): WallScan {
  const { straight: raw, curved, oblique } = wallBodies(ir, "joined");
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
  // Each body's band across its line: the union of its runs' bands.
  const band = new Map<number, { lo: number; hi: number }>();
  runs.forEach((r, i) => {
    const root = find(i);
    const e = band.get(root);
    if (e) {
      e.lo = Math.min(e.lo, r.c - r.half);
      e.hi = Math.max(e.hi, r.c + r.half);
    } else band.set(root, { lo: r.c - r.half, hi: r.c + r.half });
  });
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
  const extent = new Map<number, { lo: number; hi: number }>();
  runs.forEach((r, i) => {
    const root = find(i);
    const e = extent.get(root);
    if (e) {
      e.lo = Math.min(e.lo, r.lo);
      e.hi = Math.max(e.hi, r.hi);
    } else extent.set(root, { lo: r.lo, hi: r.hi });
  });
  runs.forEach((r, i) => {
    const e = extent.get(find(i))!;
    r.lo = e.lo;
    r.hi = e.hi;
  });
  return { straight: runs, curved, oblique };
}

/** The widest interval of `[lo, hi]` left free by the `cuts` (each clipped to it). */
function widestFree(lo: number, hi: number, cuts: readonly [number, number][]): number {
  const cs = cuts
    .map(([a, b]) => [Math.max(a, lo), Math.min(b, hi)] as [number, number])
    .filter(([a, b]) => b > a)
    .sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  let start = lo;
  let end = lo;
  let at = lo;
  const consider = (to: number) => {
    if (to - at > end - start) {
      start = at;
      end = to;
    }
  };
  for (const [a, b] of cs) {
    consider(a);
    at = Math.max(at, b);
  }
  consider(hi);
  // Only the winning interval on each axis needs decimal subtraction.
  return decimalDifference(end, start);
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
  const { x: X0, y: Y0 } = r.at;
  const X1 = X0 + r.size.w;
  const Y1 = Y0 + r.size.h;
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
  const { skipped, reasons, why } = roomWallCuts(r, sc, (run, spans, counts) => {
    // A joined run can span the room. Only its segments inside the open
    // rectangle contribute a face. The scan already paid for one per run.
    const [start, end, low, high] = run.vertical ? [Y0, Y1, X0, X1] : [X0, X1, Y0, Y1];
    let lo = Infinity;
    let hi = -Infinity;
    if (run.faces.length > 1) chargeSteps(run.faces.length - 1);
    for (const f of run.faces) {
      if (f.end <= start || f.start >= end || f.c + f.half <= low || f.c - f.half >= high) continue;
      lo = Math.min(lo, f.c - f.half);
      hi = Math.max(hi, f.c + f.half);
    }
    if (hi <= lo) return;
    if (spans) (run.vertical ? xCuts : yCuts).push([lo, hi]);
    else if (endsInUnread(run)) counts.ends_in_curved_or_oblique++;
    else counts.not_spanning++;
  });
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
