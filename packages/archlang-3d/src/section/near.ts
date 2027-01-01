/**
 * The envelope of `sloped.ts`, cell for cell, for a view whose count there is over the limit (card RM9.668). That count
 * reads every face over every breakpoint of the view, again for each piece of a band. Here a band is worked out only
 * where it can differ from the last one, and over the faces that can show:
 *
 * - What stands still is kept from band to band as stretches between its own breakpoints (`Stretch`). Where solids
 *   start or end, only the stretches they stand over are worked out again (`Stills.go`).
 * - A face that stands wholly farther than another over all of a stretch is left out of it (`stretches`): the envelope
 *   chooses the nearer at both ends, so it can never choose that one. Its ends stay breakpoints. In a band that moves,
 *   what moves hides and is hidden the same way, by the least and most depth it has in the band (`Movers`).
 * - The pairs a split height is looked for in are found through sorted ranges, along the view or away from it,
 *   whichever holds fewer (`splits`). A pair whose ranges do not meet has no height at which one is on the other.
 * - A piece of a band that moves is worked out over the stretches that something moving can show in or end in. The
 *   cells of the rest are the still ones.
 *
 * So the breakpoints, every choice and every rounding are `sloped.ts`'s, whose own code reads the cells at a piece's two
 * ends (`readBand`) and writes the bands (`bandWriter`). A split height is one of `sloped.ts`'s. Not every one of its is
 * looked for: it can also split a band where only the lines of two edges cross, past the end of one, and there the cells
 * on both sides are the same.
 *
 * Every step is charged before it is taken (`Pay`), and the counting is the drawing: what fits is kept and never worked
 * out again.
 */
import { maxOf, minOf, pushAll } from "../many.js";
import type { Solid } from "../mesh/solids.js";
import type { Pt, Um } from "../scene3d/types.js";
import {
  depthAt,
  envelopeOver,
  type Face,
  indexOf,
  NEARER_UM,
  type Piece,
  type PreparedView,
  type RawEnvelope,
  SNAP_UM,
  type View,
} from "./envelope.js";
import { type LeftOut, leftOutOf } from "./foot.js";
import { hideStairs } from "./hidden.js";
import {
  at,
  bandWriter,
  below,
  type Crossing,
  crossingsOf,
  type Cut,
  depthOf,
  type Edge,
  fold,
  type Mid,
  type Moving,
  moves,
  onLine,
  pieceEdges,
  type Plan,
  planOf,
  type Poly,
  polysAt,
  readBand,
  setupWork,
  snapper,
  type Span,
  spread,
  still,
  sweepsOf,
  type Track,
  upTo,
} from "./sloped.js";

/** Charges steps before they are taken; past the limit it throws `OverLimit`, which `nearView` alone catches. */
type Pay = (n: number) => void;
class OverLimit extends Error {}

/** A face or a cut with its ends as places along the view (`i0`, `i1`: the breakpoints themselves, not their indices). */
type Seen = Face & { src: Face };
type Through = Span & { src: Span };

/** One breakpoint of what stands still to the next: what can show there, and what does. */
interface Stretch {
  a: Um;
  b: Um;
  /** The faces that can be the nearest somewhere in it, in the order `solve` has a solid's. */
  over: Seen[];
  /** The cut that decides it, over any face. */
  cut: Through | undefined;
  /** No farther than this (µm) there is always a face; minus infinity where it is cut. */
  near: number;
  cells: Mid[];
}

/**
 * A face is left out of a stretch only where another is nearer by more than this (µm) at both ends. The envelope reads
 * depths in whole micrometres and `NEARER_UM` apart, and a corner that moves is rounded once more.
 */
const behind = (): number => 10 * NEARER_UM;

type Range = readonly [number, number];

/** Items by the ranges they span, for those that meet a range: how many there are, and each of them. */
class Ranges<T> {
  private readonly items: T[];
  private readonly his: number[];
  private readonly starts: number[];
  private readonly ends: number[];
  private readonly most: number[];
  constructor(all: ReadonlyArray<{ x: T; lo: number; hi: number }>) {
    const sorted = [...all].sort((p, q) => p.lo - q.lo);
    this.items = sorted.map((o) => o.x);
    this.starts = sorted.map((o) => o.lo);
    this.his = sorted.map((o) => o.hi);
    this.ends = [...this.his].sort((p, q) => p - q);
    this.most = fold(this.his);
  }
  count([lo, hi]: Range): number {
    return upTo(this.starts, hi) - below(this.ends, lo);
  }
  each([lo, hi]: Range, out: (x: T) => void): void {
    const last = upTo(this.starts, hi);
    const go = (k: number, from: number, to: number): void => {
      if (from >= last || (this.most[k] as number) < lo) return;
      if (to - from === 1) {
        out(this.items[from] as T);
        return;
      }
      const mid = (from + to) >> 1;
      go(2 * k, from, mid);
      go(2 * k + 1, mid, to);
    };
    go(1, 0, this.most.length / 2);
  }
  /** Each two that come within `reach` of each other, once: of those after an item, the ones that start by its end. */
  pairs(reach: number, pay: Pay, out: (p: T, q: T) => void): void {
    this.items.forEach((p, i) => {
      const last = upTo(this.starts, (this.his[i] as number) + reach);
      pay(last - i);
      for (let j = i + 1; j < last; j++) out(p, this.items[j] as T);
    });
  }
}

/** The nearest cover of each of `n` places in a row, given nearest first: each place is taken once (`painter`). */
function painter(n: number, take: (place: number, by: number) => void): (places: Range, by: number) => void {
  const next = Array.from({ length: n + 1 }, (_, i) => i);
  const free = (i: number): number => {
    let k = i;
    while (next[k] !== k) {
      next[k] = next[next[k] as number] as number;
      k = next[k] as number;
    }
    return k;
  };
  return ([from, to], by) => {
    for (let i = free(from); i < to; i = free(i + 1)) {
      take(i, by);
      next[i] = i + 1;
    }
  };
}

/**
 * The places of `[from, to)` whose value is at least `v`, in no order, each once: down from the few nodes of `tree`
 * (`fold`) that make up the range, past a node whose most is less. A step a node looked at.
 */
function placesOver(tree: readonly number[], v: number, [from, to]: Range, pay: Pay, out: (i: number) => void) {
  const leaves = tree.length / 2;
  const go = (k: number): void => {
    pay(1);
    if ((tree[k] as number) < v) return;
    if (k >= leaves) out(k - leaves);
    else {
      go(2 * k);
      go(2 * k + 1);
    }
  };
  for (let [a, b] = [from + leaves, to + leaves]; a < b; a >>= 1, b >>= 1) {
    if (a & 1) go(a++);
    if (b & 1) go(--b);
  }
}

/** The place in the sorted `marks` of `u`, one of them. */
const placeOf = (marks: readonly number[], u: number): number => below(marks, u);

/** `envelopeOver` over `over`: a look a face, as `viewLooks` counts a stretch, and the same for each cell after the first. */
function scan(
  over: readonly Seen[],
  a: Um,
  b: Um,
  snap: (u: number) => number,
  pay: Pay,
  out: (u0: Um, u1: Um, f: Seen) => void,
): void {
  if (over.length === 0) return;
  pay(over.length);
  if (over.length === 1) {
    out(a, b, over[0] as Seen);
    return;
  }
  let first = true;
  envelopeOver(over, a, b, snap, (u0, u1, f) => {
    if (!first) pay(over.length);
    first = false;
    out(u0, u1, f as Seen);
  });
}

/** Cells joined as `solve` joins them: one solid and one face (none, cut); a cut keeps the first of its spans. */
function joiner(): { cells: Mid[]; push: (m: Mid) => void } {
  const cells: Mid[] = [];
  return {
    cells,
    push: (m) => {
      const last = cells[cells.length - 1];
      if (last && last.u1 === m.u0 && last.solid === m.solid && last.face?.src === m.face?.src) last.u1 = m.u1;
      else cells.push({ ...m });
    },
  };
}
const cellOf = (u0: Um, u1: Um, face: Seen): Mid => ({ u0, u1, solid: face.solid, face, span: null });
const cutCell = (u0: Um, u1: Um, span: Through): Mid => ({ u0, u1, solid: span.solid, face: null, span });

/**
 * The stretches between the breakpoints that `faces` and `spans` have in `[from, to]`, those two among them where they
 * are not infinite. `faces` are in the order `solve` has a solid's.
 */
function stretches(
  faces: readonly Seen[],
  spans: readonly Through[],
  from: number,
  to: number,
  snap: (u: number) => number,
  pay: Pay,
): Stretch[] {
  pay(faces.length + spans.length);
  const inside = [from, to].filter(Number.isFinite);
  for (const x of [...faces, ...spans]) for (const u of [x.i0, x.i1]) if (u > from && u < to) inside.push(u);
  const marks = [...new Set(inside)].sort((p, q) => p - q);
  const n = marks.length - 1;
  if (n < 1) return [];
  pay(n);
  const out = Array.from({ length: n }, (_, i): Stretch => {
    const [a, b] = [marks[i] as Um, marks[i + 1] as Um];
    return { a, b, over: [], cut: undefined, near: Number.POSITIVE_INFINITY, cells: [] };
  });
  const placed = (x: Face | Span): Range => [
    x.i0 <= from ? 0 : placeOf(marks, x.i0),
    x.i1 >= to ? n : placeOf(marks, x.i1),
  ];
  const paint = painter(n, (i, by) => {
    (out[i] as Stretch).cut = bySolid[by];
    (out[i] as Stretch).near = Number.NEGATIVE_INFINITY;
  });
  const bySolid = [...spans].sort((p, q) => p.solid - q.solid);
  bySolid.forEach((c, by) => {
    paint(placed(c), by);
  });
  const read = faces.map((f) => {
    const [d0, d1] = [depthAt(f, f.u0), depthAt(f, f.u1)];
    return { f, where: placed(f), least: Math.min(d0, d1), most: Math.max(d0, d1) };
  });
  const nearest = [...read].sort((p, q) => p.most - q.most);
  const cover = painter(n, (i, by) => {
    const s = out[i] as Stretch;
    s.near = Math.min(s.near, (nearest[by] as (typeof read)[number]).most);
  });
  nearest.forEach(({ where }, by) => {
    cover(where, by);
  });
  const tree = fold(out.map((s) => s.near));
  for (const { f, where, least } of read)
    placesOver(tree, least - behind(), where, pay, (i) => {
      (out[i] as Stretch).over.push(f);
    });
  for (const s of out) {
    if (s.cut) {
      s.cells = [cutCell(s.a, s.b, s.cut)];
      s.over = [];
      continue;
    }
    showing(s, pay);
    scan(s.over, s.a, s.b, snap, pay, (u0, u1, f) => s.cells.push(cellOf(u0, u1, f)));
  }
  return out;
}

/** Keeps of a stretch's faces those that can show, by their depths at its two ends. */
function showing(s: Pick<Stretch, "a" | "b" | "over" | "near">, pay: Pay): void {
  if (s.over.length === 0) return;
  pay(s.over.length);
  const readDepth = (f: Seen): number => {
    const a = depthAt(f, s.a);
    const b = depthAt(f, s.b);
    s.near = Math.min(s.near, Math.max(a, b));
    return Math.min(a, b);
  };
  if (s.over.length === 1) {
    const depth = readDepth(s.over[0]!);
    if (!(depth <= s.near + behind())) s.over = [];
    return;
  }
  const depths = s.over.map(readDepth);
  s.over = s.over.filter((_, i) => depths[i]! <= s.near + behind());
}

/** The corners of what stands still that a split height is looked for at (`Context`, `sloped.ts`), sorted both ways. */
class Corners {
  private readonly byU: Pt[];
  private readonly byD: Pt[];
  private readonly us: number[];
  private readonly ds: number[];
  /** The places along the view, each once. */
  readonly marks: number[];
  constructor(points: readonly Pt[]) {
    this.byU = [...points].sort((p, q) => p[0] - q[0]);
    this.byD = [...points].sort((p, q) => p[1] - q[1]);
    this.us = this.byU.map((p) => p[0]);
    this.ds = this.byD.map((p) => p[1]);
    this.marks = [...new Set(this.us)];
  }
  /** Those in `u`, or in `d` where it is given and holds fewer. */
  within(u: Range, d: Range | undefined, pay: Pay, out: (p: Pt) => void): void {
    const [a, b] = [below(this.us, u[0]), upTo(this.us, u[1])];
    const [c, e] = d ? [below(this.ds, d[0]), upTo(this.ds, d[1])] : [0, Number.POSITIVE_INFINITY];
    const [list, from, to] = b - a <= e - c ? [this.byU, a, b] : [this.byD, c, e];
    pay(Math.max(0, to - from));
    for (let i = from; i < to; i++) out(list[i] as Pt);
  }
}

/** What stands still that a split height is looked for at: its corners, and its faces along the view and away from it. */
interface Known {
  corners: Corners;
  along: Ranges<Seen>;
  away: Ranges<Seen>;
}

/** How many windows of one band are worked out apart (`Stills.go`). */
const MOST_WINDOWS = 256;

/** What stands still in the band the walk has come to. */
class Stills {
  /** Left to right, each starting where the last one ends. */
  row: Stretch[] = [];
  /** The cells of the whole row, joined. */
  cells: Mid[] = [];
  /** Changes when the row does. */
  version = 0;
  private readonly snap: (u: number) => number;
  private readonly from: Array<Array<{ faces: Seen[]; spans: Through[] }>> = [];
  private readonly until: Array<Array<{ faces: Seen[]; spans: Through[] }>> = [];
  private readonly faces: Ranges<{ x: Seen; b0: number; b1: number }>;
  private readonly spans: Ranges<{ x: Through; b0: number; b1: number }>;
  private readonly uses = new Map<number, number>();
  private readonly now = new Set<{ faces: Seen[]; spans: Through[] }>();
  /** How many faces and cuts stand in the band. */
  private size = 0;
  private band = -1;
  private known: (Known & { version: number; lo: number; hi: number }) | undefined;

  constructor(
    private readonly plan: Plan,
    private readonly pay: Pay,
  ) {
    this.snap = snapper(plan.grid, plan.ends);
    const faces: Array<{ x: { x: Seen; b0: number; b1: number }; lo: number; hi: number }> = [];
    const spans: Array<{ x: { x: Through; b0: number; b1: number }; lo: number; hi: number }> = [];
    const place = (i: number): Um => plan.grid[i] as Um;
    for (const s of plan.stills) {
      const [b0, b1] = [indexOf(plan.zs, s.z0), indexOf(plan.zs, s.z1)];
      if (b0 >= b1) continue;
      const own = {
        // A solid's own faces in the order `solve` has them: by where they start, then as they are listed.
        faces: s.faces
          .filter((f) => f.i0 < f.i1)
          .sort((f, g) => f.i0 - g.i0)
          .map((src): Seen => ({ ...src, src, i0: place(src.i0), i1: place(src.i1) })),
        spans: s.spans
          .filter((c) => c.i0 < c.i1)
          .map((src): Through => ({ ...src, src, i0: place(src.i0), i1: place(src.i1) })),
      };
      if (own.faces.length + own.spans.length === 0) continue;
      const first = this.from[b0];
      if (first) first.push(own);
      else this.from[b0] = [own];
      const last = this.until[b1];
      if (last) last.push(own);
      else this.until[b1] = [own];
      for (const x of own.faces) faces.push({ x: { x, b0, b1 }, lo: x.i0, hi: x.i1 });
      for (const x of own.spans) spans.push({ x: { x, b0, b1 }, lo: x.i0, hi: x.i1 });
    }
    this.faces = new Ranges(faces);
    this.spans = new Ranges(spans);
  }

  /** The faces and cuts of the band that meet `[lo, hi]`: through all of the view's there, or all of the band's. */
  private over([lo, hi]: Range): { faces: Seen[]; spans: Through[] } {
    const out: { faces: Seen[]; spans: Through[] } = { faces: [], spans: [] };
    const there = this.faces.count([lo, hi]) + this.spans.count([lo, hi]);
    this.pay(Math.min(there, this.size));
    if (there <= this.size) {
      const stands = (o: { b0: number; b1: number }): boolean => o.b0 <= this.band && this.band < o.b1;
      this.faces.each([lo, hi], (o) => stands(o) && out.faces.push(o.x));
      this.spans.each([lo, hi], (o) => stands(o) && out.spans.push(o.x));
      return out;
    }
    for (const s of this.now) {
      for (const x of s.faces) if (x.i0 <= hi && x.i1 >= lo) out.faces.push(x);
      for (const x of s.spans) if (x.i0 <= hi && x.i1 >= lo) out.spans.push(x);
    }
    return out;
  }

  /** On to band `k`, the next one. */
  go(k: number): void {
    const [gone, come] = [this.until[k] ?? [], this.from[k] ?? []];
    this.band = k;
    if (gone.length + come.length === 0) return;
    const changed: Array<[number, number]> = [];
    const use = (list: typeof gone, by: 1 | -1): void => {
      for (const s of list) {
        const mine = [...s.faces, ...s.spans];
        this.pay(mine.length);
        this.size += by * mine.length;
        if (by > 0) this.now.add(s);
        else this.now.delete(s);
        for (const x of mine) {
          changed.push([x.i0, x.i1]);
          for (const u of [x.i0, x.i1]) this.uses.set(u, (this.uses.get(u) ?? 0) + by);
        }
      }
    };
    use(gone, -1);
    use(come, 1);
    // Out to the nearest breakpoints that stay, or past the row's end where there is none.
    const kept = (u: number): boolean => (this.uses.get(u) ?? 0) > 0;
    const windows: Array<{ i: number; j: number }> = [];
    for (const [lo, hi] of merged(changed)) {
      const last = windows[windows.length - 1];
      let i = indexOfStretch(this.row, lo);
      let j = Math.max(last?.j ?? 0, indexOfEnd(this.row, hi) + 1);
      while (i >= (last?.j ?? 0) && !kept((this.row[i] as Stretch).a)) {
        this.pay(1);
        i--;
      }
      while (j < this.row.length && !kept((this.row[j - 1] as Stretch | undefined)?.b ?? Number.NaN)) {
        this.pay(1);
        j++;
      }
      j = Math.min(j, this.row.length);
      if (last && i < last.j) last.j = j;
      else windows.push({ i, j });
    }
    // Each window moves the rest of the row along; past so many the row is worked out from the first to the last at once.
    const [first, last] = [windows[0], windows[windows.length - 1]];
    if (first && last && windows.length > MOST_WINDOWS) windows.splice(0, windows.length, { i: first.i, j: last.j });
    this.pay(windows.length * (this.row.length >> 10));
    for (const { i, j } of windows.reverse()) this.renew(i, j);
    this.version++;
  }

  /** Works out the row again from its stretch `i` (-1: from before the row) up to `j`, and its cells with it. */
  private renew(i: number, j: number): void {
    const { cells } = this;
    const [first, after] = [this.row[i], this.row[j]];
    const lo = first ? first.a : Number.NEGATIVE_INFINITY;
    const hi = after ? after.a : Number.POSITIVE_INFINITY;
    const { faces, spans } = this.over([lo, hi]);
    const ordered = faces.sort((f, g) => f.solid - g.solid);
    const made = stretches(ordered, spans, lo, hi, this.snap, this.pay);
    const row = replaced(this.row, Math.max(0, i), j, made);
    this.row = row;
    // The cell cut off at its start goes on from there; the one cut off at its end is made again from its stretches.
    let from = firstPast(cells, lo);
    const { cells: fresh, push } = joiner();
    const cut = cells[from];
    if (cut && cut.u0 < lo) push({ ...cut, u1: lo });
    else if (from > 0) push(cells[--from] as Mid);
    for (const s of made) for (const m of s.cells) push(m);
    let to = firstPast(cells, hi);
    for (let k = Math.max(0, i) + made.length; k < row.length; k++) {
      const s = row[k] as Stretch;
      while (to < cells.length && (cells[to] as Mid).u0 < s.a) to++;
      const next = cells[to];
      const last = fresh[fresh.length - 1];
      // From here on the cells are as they were, unless the first of them runs on from the last one made.
      if (next?.u0 === s.a && !(last && last.u1 === next.u0 && last.solid === next.solid)) break;
      this.pay(1 + s.cells.length);
      s.cells.forEach(push);
      if (k + 1 === row.length) to = cells.length;
    }
    if (hi === Number.POSITIVE_INFINITY) to = cells.length;
    this.cells = replaced(cells, from, to, fresh);
  }

  /** The cells over `[lo, hi]`, cut off at its ends. */
  between(lo: number, hi: number): Mid[] {
    const out: Mid[] = [];
    for (let i = firstPast(this.cells, lo); i < this.cells.length && (this.cells[i] as Mid).u0 < hi; i++) {
      this.pay(1);
      const m = this.cells[i] as Mid;
      out.push({ ...m, u0: Math.max(lo, m.u0), u1: Math.min(hi, m.u1) });
    }
    return out;
  }

  /** The corners and faces a split height in `[lo, hi]` is looked for at, kept while nothing changes. */
  corners(lo: number, hi: number): Known {
    const had = this.known;
    if (had && had.version === this.version && had.lo <= lo && had.hi >= hi) return had;
    // `over` goes by breakpoints, each the first of the marks read at it: one that ends in here can be read before `lo`.
    const { grid, ends } = this.plan;
    const { faces, spans } = this.over([Math.min(lo, grid[below(ends, lo)] ?? lo), hi]);
    this.pay(faces.length + spans.length);
    const points: Pt[] = [];
    const away = new Ranges(
      faces.map((x) => {
        const d0 = depthOf(x, x.u0);
        const d1 = depthOf(x, x.u1);
        points.push([x.u0, d0], [x.u1, d1]);
        return { x, lo: Math.min(d0, d1), hi: Math.max(d0, d1) };
      }),
    );
    for (const c of spans) points.push([c.u0, 0], [c.u1, 0]);
    const along = new Ranges(faces.map((x) => ({ x, lo: x.u0, hi: x.u1 })));
    this.known = { version: this.version, lo, hi, corners: new Corners(points), along, away };
    return this.known;
  }

  /**
   * `seenIn` (`sloped.ts`): where the row changes from one face to another within the sweeps `sweepsOf` gives. That
   * solves each sweep from a breakpoint of the view before it to one after it, which the row need not have: the
   * stretch either falls in is worked out again up to it.
   */
  seen(plan: Plan, sweeps: ReadonlyArray<readonly [number, number]>): Pt[] {
    const out: Pt[] = [];
    if (plan.grid.length === 0) return out;
    for (const [lo, hi] of sweeps) {
      const from = plan.grid[Math.max(0, indexOf(plan.grid, lo) - 1)] as Um;
      const to = plan.grid[Math.min(plan.grid.length - 1, indexOf(plan.grid, hi) + 2)] as Um;
      const { cells, push } = joiner();
      for (let i = Math.max(0, indexOfStretch(this.row, from)); i < this.row.length; i++) {
        const s = this.row[i] as Stretch;
        if (s.a >= to) break;
        this.pay(1 + s.cells.length);
        const [a, b] = [Math.max(from, s.a), Math.min(to, s.b)];
        if (a === s.a && b === s.b) s.cells.forEach(push);
        else if (a >= b) continue;
        else if (s.cut) push(cutCell(a, b, s.cut));
        else scan(s.over, a, b, this.snap, this.pay, (u0, u1, f) => push(cellOf(u0, u1, f)));
      }
      cells.forEach((m, n) => {
        const q = cells[n + 1];
        if (!q || q.u0 !== m.u1 || m.u1 < lo || m.u1 > hi) return;
        for (const x of [m, q]) if (x.face) out.push([m.u1, depthOf(x.face, m.u1)]);
      });
    }
    return out;
  }
}

/** `list` with `made` in the place of `[from, to)`. */
const replaced = <T>(list: readonly T[], from: number, to: number, made: readonly T[]): T[] =>
  list.slice(0, from).concat(made, list.slice(to));
/** The first of `cells` that ends past `u`. */
function firstPast(cells: readonly Mid[], u: number): number {
  let [a, b] = [0, cells.length];
  while (a < b) {
    const mid = (a + b) >> 1;
    if ((cells[mid] as Mid).u1 <= u) a = mid + 1;
    else b = mid;
  }
  return a;
}
/** The last stretch that starts at `u` or before it, -1 where none does. */
function indexOfStretch(row: readonly Stretch[], u: number): number {
  let [lo, hi] = [0, row.length];
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((row[mid] as Stretch).a <= u) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}
/** The first stretch that ends at `u` or past it, one after the last where none does. */
function indexOfEnd(row: readonly Stretch[], u: number): number {
  let [lo, hi] = [0, row.length];
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((row[mid] as Stretch).b < u) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Ranges sorted, those that meet made one. */
function merged(all: Array<[number, number]>): Array<[number, number]> {
  all.sort((p, q) => p[0] - q[0]);
  const out: Array<[number, number]> = [];
  for (const [lo, hi] of all) {
    const last = out[out.length - 1];
    if (last && lo <= last[1]) last[1] = Math.max(last[1], hi);
    else out.push([lo, hi]);
  }
  return out;
}

/**
 * How far (µm) apart two ranges may be and still be asked about: far more than the rounding of any place in them, so a
 * pair left out has no height at which it meets.
 */
const REACH_UM = 100;

/** The heights `events` (`sloped.ts`) finds, each pair asked about only where its ranges along and away meet. */
function splits(
  z0: Um,
  z1: Um,
  polys: readonly Poly[],
  crossings: readonly Crossing[],
  known: Known,
  seen: Corners,
  section: boolean,
  pay: Pay,
): number[] {
  const out = new Set<number>();
  const put = (t: number): void => {
    const z = Math.round(z0 + (z1 - z0) * t);
    if (z > z0 && z < z1) out.add(z);
  };
  type Corner = { t: Track; k: number; n: number; u: Range; d: Range; of?: Crossing["of"] };
  const span = (p: number, q: number): Range => (p < q ? [p, q] : [q, p]);
  const tracks: Corner[] = [];
  const corner = (t: Track, k: number, of?: Crossing["of"]): Corner => {
    const c = { t, k, n: tracks.length, u: span(t.p0[0], t.p1[0]), d: span(t.p0[1], t.p1[1]), of };
    tracks.push(c);
    return c;
  };
  // Solids that share a side share its corners, and a corner's heights are one solid's as another's: each is asked for
  // once, `k` its solid, or -1 where it is of several.
  const corners = new Map<string, Corner>();
  const edges = new Map<string, { a: Corner; b: Corner; k: number; own: Array<[number, number]> }>();
  pay(2 * polys.reduce((n, p) => n + p.at.length, 0) + crossings.length);
  polys.forEach((p, k) => {
    const mine = p.at.map((t) => {
      const key = `${t.p0} ${t.p1}`;
      const had = corners.get(key);
      if (had) {
        if (had.k !== k) had.k = -1;
        return had;
      }
      const c = corner(t, k);
      corners.set(key, c);
      return c;
    });
    mine.forEach((c, i) => {
      const b = mine[(i + 1) % mine.length] as Corner;
      const had = edges.get(`${c.n} ${b.n}`);
      if (had) {
        had.own.push([k, i]);
        if (had.k !== k) had.k = -1;
      } else edges.set(`${c.n} ${b.n}`, { a: c, b, k, own: [[k, i]] });
    });
  });
  for (const { t, of } of crossings) corner(t, polys.length, of);
  const along = new Ranges(tracks.map((x) => ({ x, lo: x.u[0], hi: x.u[1] })));
  const away = new Ranges(tracks.map((x) => ({ x, lo: x.d[0], hi: x.d[1] })));
  // An edge that stands still is asked about the corners that move alone.
  const going = tracks.filter((x) => moves(x.t));
  const goingAlong = new Ranges(going.map((x) => ({ x, lo: x.u[0], hi: x.u[1] })));
  const goingAway = new Ranges(going.map((x) => ({ x, lo: x.d[0], hi: x.d[1] })));
  const wide = ([lo, hi]: Range): Range => [lo - REACH_UM, hi + REACH_UM];
  /** The items that meet a range along the view, or one away from it where that is given and holds fewer. */
  const meeting = <T>(us: Ranges<T>, ds: Ranges<T>, u: Range, d: Range | undefined, out: (x: T) => void): void => {
    const [near, range] = d && ds.count(d) < us.count(u) ? ([ds, d] as const) : ([us, u] as const);
    pay(near.count(range));
    near.each(range, out);
  };

  for (const p of tracks) {
    if (moves(p.t)) {
      const { p0, p1 } = p.t;
      const du = p1[0] - p0[0];
      if (du !== 0)
        for (const { marks } of [known.corners, seen]) {
          const [a, b] = [below(marks, p.u[0]), upTo(marks, p.u[1])];
          pay(Math.max(0, b - a));
          for (let n = a; n < b; n++) {
            const t = ((marks[n] as number) - p0[0]) / du;
            if (t > 0 && t < 1) put(t);
          }
        }
      if (section && p0[1] !== p1[1]) {
        const t = -p0[1] / (p1[1] - p0[1]);
        if (t > 0 && t < 1) put(t);
      }
      meeting(known.along, known.away, p.u, wide(p.d), (f) => {
        onLine(
          still(f.a),
          still(f.b),
          p.t,
          (t) => {
            const u = at(p.t, t)[0];
            return u >= f.u0 && u <= f.u1;
          },
          put,
        );
      });
    }
  }
  along.pairs(REACH_UM, pay, ({ t: p }, { t: q }) => {
    if (!moves(p) && !moves(q)) return;
    const first = p.p0[0] - q.p0[0];
    const b = p.p1[0] - q.p1[0] - first;
    if (b === 0) return;
    const t = -first / b;
    if (t > 0 && t < 1) put(t);
  });

  for (const { a: from0, b: to0, k, own } of edges.values()) {
    const [a, b] = [from0.t, to0.t];
    const moving = moves(a) || moves(b);
    const u = spread([a, b]);
    const [from, to] = [b.p0[0] - a.p0[0], b.p1[0] - a.p1[0]];
    const ds = [a.p0[1], a.p1[1], b.p0[1], b.p1[1]];
    const d: Range = [minOf(ds) - REACH_UM, maxOf(ds) + REACH_UM];
    // An edge along the view, at some height, is met at any depth on its line (`within` reads places along alone).
    const deep = from * to > 0 ? d : undefined;
    const within = (at0: (t: number) => number) => (t: number) => {
      const [ua, ub, v] = [at(a, t)[0], at(b, t)[0], at0(t)];
      return v >= Math.min(ua, ub) && v <= Math.max(ua, ub);
    };
    const cuts = section && d[0] <= 0 && d[1] >= 0;
    if (moving) {
      for (const set of [known.corners, seen]) {
        set.within(u, deep, pay, (c) => {
          onLine(
            a,
            b,
            still(c),
            within(() => c[0]),
            put,
          );
        });
        if (cuts) {
          const [n0, n1] = [below(set.marks, u[0]), upTo(set.marks, u[1])];
          pay(Math.max(0, n1 - n0));
          for (let n = n0; n < n1; n++) {
            const m = set.marks[n] as number;
            onLine(
              a,
              b,
              still([m, 0]),
              within(() => m),
              put,
            );
          }
        }
      }
    }
    const beside = wide(u);
    // Of one solid alone, an edge and a corner.
    const one = (p: Corner): boolean => k >= 0 && p.k === k;
    const asks = (p: Corner): boolean => {
      if (!moving && !moves(p.t)) return false;
      if (one(p) && (p === from0 || p === to0)) return false;
      return !p.of || !own.every(([ek, ei]) => p.of?.some(([ck, ci]) => ek === ck && ei === ci));
    };
    const [us, vs] = moving ? [along, away] : [goingAlong, goingAway];
    meeting(us, vs, beside, deep, (p) => {
      if (one(p) || !asks(p)) return;
      onLine(
        a,
        b,
        p.t,
        within((t) => at(p.t, t)[0]),
        put,
      );
    });
    // In a section, every corner of the footed solids under the edge's crossing of the plane.
    if (!section || (deep !== undefined && !cuts)) continue;
    meeting(us, vs, beside, undefined, (p) => {
      if (!asks(p)) return;
      onLine(
        a,
        b,
        { p0: [p.t.p0[0], 0], p1: [p.t.p1[0], 0] },
        within((t) => at(p.t, t)[0]),
        put,
      );
    });
  }
  return [...out].sort((x, y) => x - y);
}

/** The breakpoints that a piece's moving marks make, and the place each mark has (`piecesGrid`, `sloped.ts`). */
function placesIn(plan: Plan, marks: readonly number[]) {
  const { grid, ends } = plan;
  const of = new Map<number, number>();
  const fresh: number[] = [];
  const freshEnds: number[] = [];
  for (const m of [...new Set(marks)].sort((x, y) => x - y)) {
    if (grid.length > 0 && m >= (grid[0] as number) - SNAP_UM) {
      const i = m < (grid[0] as number) ? -1 : indexOf(grid, m);
      const next = grid[i + 1];
      if (i >= 0 && m - (ends[i] as number) <= SNAP_UM) {
        of.set(m, grid[i] as number);
        continue;
      }
      if (next !== undefined && next - m <= SNAP_UM) {
        of.set(m, next);
        continue;
      }
    }
    const last = fresh.length - 1;
    if (last < 0 || m - (freshEnds[last] as number) > SNAP_UM) fresh.push(m);
    freshEnds[fresh.length - 1] = m;
    of.set(m, fresh[fresh.length - 1] as number);
  }
  /** `snapper` over the two lists as one. */
  const snap = (u: number): number => {
    let [lo, end, hi] = [Number.NEGATIVE_INFINITY, 0, Number.POSITIVE_INFINITY];
    for (const [list, last] of [
      [grid, ends],
      [fresh, freshEnds],
    ] as const) {
      const n = upTo(list, u);
      if (n > 0 && (list[n - 1] as number) > lo) [lo, end] = [list[n - 1] as number, last[n - 1] as number];
      if (n < list.length) hi = Math.min(hi, list[n] as number);
    }
    if (u - end <= SNAP_UM && lo > Number.NEGATIVE_INFINITY) return lo;
    return hi - u <= SNAP_UM ? hi : u;
  };
  return { of, snap };
}

/** A stretch of a band that moves, or a side of the row beyond it: what of the still there can show, and what moves. */
interface Place {
  a: number;
  b: number;
  over: Seen[];
  cut: Through | undefined;
  /** The moving edges that can show in it (their numbers in the band). */
  edges: number[];
}

/** The parts of the row, left to right: those where something moves, worked out a piece, and the cells of the rest. */
function movingParts(plan: Plan, stills: Stills, polys: readonly Poly[], pay: Pay): Array<Place | Mid[]> {
  const { row } = stills;
  const all = spread(polys.flatMap((p) => p.at));
  const corners = polys.reduce((n, p) => n + p.at.length, 0);
  pay(corners);
  // A run of moving marks is read at its first: that far a mark's place can be from the mark.
  const slack = SNAP_UM * (2 * corners + 2);
  const n = row.length;
  // Places in a row: 0 is before the row, `i + 1` its stretch `i`, `n + 1` after it. Those off the sweep are not made.
  const placeAt = (u: number): number => (n > 0 && u >= (row[n - 1] as Stretch).b ? n + 1 : indexOfStretch(row, u) + 1);
  const [first, last] = [placeAt(all[0] - slack), placeAt(all[1] + slack)];
  const count = last - first + 1;
  pay(3 * count);
  const bounds = (k: number): [number, number] => {
    if (n === 0) return [Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY];
    if (k === 0) return [Number.NEGATIVE_INFINITY, (row[0] as Stretch).a];
    if (k === n + 1) return [(row[n - 1] as Stretch).b, Number.POSITIVE_INFINITY];
    const s = row[k - 1] as Stretch;
    return [s.a, s.b];
  };
  const places = Array.from({ length: count }, (_, i): Place & { near: number; still: number } => {
    const [a, b] = bounds(first + i);
    const s = row[first + i - 1];
    const near = s?.near ?? Number.POSITIVE_INFINITY;
    return { a, b, over: s?.over ?? [], cut: s?.cut, edges: [], near, still: near };
  });
  const placeIn = (u: number): number => Math.min(count - 1, Math.max(0, placeAt(u) - first));

  /** The places a mark can be in: any other's cells are the row's, unless an edge can show there. */
  const marked = new Array<number>(count + 1).fill(0);
  const mark = ([lo, hi]: Range): void => {
    const [i, j] = [placeIn(lo - slack), placeIn(hi + slack) + 1];
    marked[i] = (marked[i] as number) + 1;
    marked[j] = (marked[j] as number) - 1;
  };
  interface Moved {
    n: number;
    lo: number;
    hi: number;
    least: number;
    most: number;
    cover?: Range;
  }
  const edges: Moved[] = [];
  let number = 0;
  for (const { at: ts } of polys) {
    const ds = ts.flatMap((t) => [t.p0[1], t.p1[1]]);
    // Cut, its cut's ends are marks, and it decides every stretch between them.
    if (plan.section && minOf(ds) <= 0 && maxOf(ds) >= 0) mark(spread(ts));
    ts.forEach((a, i) => {
      const b = ts[(i + 1) % ts.length] as Track;
      const mine = number++;
      mark(spread([a]));
      const [from, to] = [b.p0[0] - a.p0[0], b.p1[0] - a.p1[0]];
      if (from === 0 && to === 0) return;
      const depths = [a.p0[1], a.p1[1], b.p0[1], b.p1[1]];
      const [least, most] = [minOf(depths), maxOf(depths)];
      if (plan.section && most < 0) return;
      const [lo, hi] = spread([a, b]);
      const [l, r] = from > 0 ? [a, b] : [b, a];
      const cover: Range = [Math.max(l.p0[0], l.p1[0]) + slack, Math.min(r.p0[0], r.p1[0]) - slack];
      const covers = from * to > 0 && cover[0] < cover[1] && (!plan.section || least > 1);
      edges.push({ n: mine, lo, hi, least, most, ...(covers ? { cover } : {}) });
    });
  }
  const nearest = edges.filter((e) => e.cover).sort((p, q) => p.most - q.most);
  const paint = painter(count, (i, by) => {
    const p = places[i] as (typeof places)[number];
    p.near = Math.min(p.near, (nearest[by] as Moved).most);
  });
  nearest.forEach(({ cover }, by) => {
    const [lo, hi] = cover as Range;
    // The places wholly inside it.
    const i = placeAt(lo) - first;
    const j = placeAt(hi) - first;
    paint([Math.max(0, i < 0 || bounds(first + i)[0] < lo ? i + 1 : i), Math.min(count, Math.max(0, j))], by);
  });
  const tree = fold(places.map((p) => p.near));
  for (const e of edges)
    placesOver(tree, e.least - behind(), [placeIn(e.lo - slack), placeIn(e.hi + slack) + 1], pay, (i) => {
      (places[i] as Place).edges.push(e.n);
    });

  const parts: Array<Place | Mid[]> = [];
  let open = Number.NEGATIVE_INFINITY;
  let depth = 0;
  places.forEach((p, i) => {
    depth += marked[i] as number;
    if (depth === 0 && p.edges.length === 0) return;
    if (open < p.a) parts.push(stills.between(open, p.a));
    open = p.b;
    if (p.near < p.still) showing(p, pay);
    parts.push(p);
  });
  if (open < Number.POSITIVE_INFINITY) parts.push(stills.between(open, Number.POSITIVE_INFINITY));
  return parts;
}

/** The cells of one piece at mid-height, and the faces and cuts that move in it, in `solve`'s order. */
function pieceCells(
  plan: Plan,
  moving: readonly Moving[],
  parts: ReadonlyArray<Place | Mid[]>,
  z0: Um,
  z1: Um,
  pay: Pay,
): { mids: Mid[]; moved: Array<Seen | Through>; kept: number } {
  const made = pieceEdges(plan, moving, z0, z1);
  const marks: number[] = [];
  for (const { faces, spans } of made) for (const x of [...faces, ...spans]) marks.push(x.u0, x.u1);
  pay(marks.length);
  const { of, snap } = placesIn(plan, marks);
  const edges: Array<Seen | undefined> = [];
  const faces: Seen[] = [];
  const cuts: Through[] = [];
  let number = 0;
  made.forEach((m, k) => {
    for (const src of m.faces) {
      const [i0, i1] = [of.get(src.u0) as number, of.get(src.u1) as number];
      if (i0 >= i1) continue;
      const x: Seen = { a: src.a, b: src.b, u0: src.u0, u1: src.u1, solid: src.solid, i0, i1, src: src as Edge };
      edges[number + src.side] = x;
      faces.push(x);
    }
    for (const src of m.spans) {
      const [i0, i1] = [of.get(src.u0) as number, of.get(src.u1) as number];
      if (i0 < i1) cuts.push({ u0: src.u0, u1: src.u1, solid: src.solid, i0, i1, src: src as Cut });
    }
    number += (moving[k] as Moving).phase.lo.length;
  });
  const order = (x: Seen | Through, y: Seen | Through): number => x.i0 - y.i0 || x.solid - y.solid;
  faces.sort(order);
  cuts.sort(order);
  const breaks = [...new Set([...faces, ...cuts].flatMap((x) => [x.i0, x.i1]))].sort((x, y) => x - y);
  const { cells, push } = joiner();
  let [b, c, kept] = [0, 0, 0];
  let inside: Through[] = [];
  for (const part of parts) {
    if (Array.isArray(part)) {
      // Joined as they are, but for the two at its ends: they go in untouched.
      pay(part.length);
      kept += part.length;
      const [head, tail] = [part[0], part[part.length - 1]];
      if (head) push(head);
      if (part.length > 2) pushAll(cells, part.slice(1, -1));
      if (tail && tail !== head) push(tail);
      continue;
    }
    // The faces that move here, in the order of the list: a solid's own by where they start.
    pay(1 + part.edges.length);
    const here = part.edges.flatMap((n) => edges[n] ?? []).sort(order);
    let [next, over]: [number, Seen[]] = [0, []];
    while (b < breaks.length && (breaks[b] as number) <= part.a) b++;
    let from = part.a;
    const upto = (to: number): void => {
      const a = from;
      from = to;
      if (!Number.isFinite(a) || !Number.isFinite(to)) return;
      pay(1 + inside.length);
      if (inside.some((x) => x.i1 <= a)) inside = inside.filter((x) => x.i1 > a);
      while (c < cuts.length && (cuts[c] as Through).i0 <= a) {
        const x = cuts[c++] as Through;
        if (x.i1 > a) inside.push(x);
      }
      const first = inside.reduce<Through | undefined>((m, x) => (!m || x.solid < m.solid ? x : m), part.cut);
      if (first) {
        push(cutCell(a, to, first));
        return;
      }
      pay(over.length);
      over = over.filter((f) => f.i1 > a);
      while (next < here.length && (here[next] as Seen).i0 <= a) {
        const f = here[next++] as Seen;
        if (f.i1 > a) over.push(f);
      }
      scan([...part.over, ...over], a, to, snap, pay, (u0, u1, f) => push(cellOf(u0, u1, f)));
    };
    for (; b < breaks.length && (breaks[b] as number) < part.b; b++) upto(breaks[b] as number);
    upto(part.b);
  }
  return { mids: cells, moved: [...faces, ...cuts], kept };
}

/** Every band of `plan`, worked out as it is charged. */
function draw(plan: Plan, left: LeftOut["left"], pay: Pay): RawEnvelope {
  const { bands, still: stands, moving } = bandWriter(plan);
  const bandCount = Math.max(0, plan.zs.length - 1);
  pay(plan.stills.length + 2 * plan.moving.length + bandCount);
  const from: Moving[][] = [];
  for (const m of plan.moving) {
    const k = indexOf(plan.zs, m.phase.z0);
    const list = from[k];
    if (list) list.push(m);
    else from[k] = [m];
  }
  const stills = new Stills(plan, pay);
  const snapStill = snapper(plan.grid, plan.ends);
  let now: Moving[] = [];
  for (let k = 0; k < bandCount; k++) {
    const [z0, z1] = [plan.zs[k] as Um, plan.zs[k + 1] as Um];
    stills.go(k);
    pay(now.length);
    now = [...now.filter((m) => m.phase.z1 > z0), ...(from[k] ?? [])];
    if (now.length === 0) {
      pay(stills.cells.length);
      stands(
        z0,
        z1,
        stills.cells.map(({ u0, u1, solid, face }): Piece => ({ u0, u1, solid, face: face?.src ?? null })),
      );
      continue;
    }
    pay(plan.tracksIn[k] as number);
    const polys = polysAt(plan, now, z0, z1);
    const sweeps = sweepsOf(polys);
    const charge = (n: number): boolean => {
      pay(n);
      return true;
    };
    const [lo, hi] = [(sweeps[0] as Range)[0], (sweeps[sweeps.length - 1] as Range)[1]];
    const crossings = crossingsOf(plan, polys, charge) as Crossing[];
    const seen = new Corners(stills.seen(plan, sweeps));
    const heights = [z0, ...splits(z0, z1, polys, crossings, stills.corners(lo, hi), seen, plan.section, pay), z1];
    const parts = movingParts(plan, stills, polys, pay);
    for (let n = 0; n + 1 < heights.length; n++) {
      pay(plan.tracksIn[k] as number);
      const [a, b] = [heights[n] as Um, heights[n + 1] as Um];
      const { mids, moved, kept } = pieceCells(plan, now, parts, a, b, pay);
      if (mids.length === 0) continue;
      // Read at both ends, and written beside the last: a look a cell, which what was kept has had.
      pay(Math.max(0, mids.length - kept) + moved.length);
      moving(readBand(plan, a, b, mids, moved, snapStill, (u) => u));
    }
  }
  return { solids: plan.all, bands, left };
}

/**
 * The view of `solids` if it takes at most `limit` looks this way, and how many it took; `undefined` if it takes more.
 * Its cells are those `sloped.ts` draws with the stairs that cannot show left out.
 */
export function nearView(
  solids: readonly Solid[],
  view: View,
  limit: number,
  prepared: PreparedView,
): number | undefined {
  let looks = 0;
  const pay: Pay = (n) => {
    looks += n;
    if (looks > limit) throw new OverLimit();
  };
  const charge = (n: number): boolean => {
    pay(n);
    return true;
  };
  try {
    const left = leftOutOf(solids, charge) as LeftOut;
    const marks = hideStairs(solids, view, left, charge) as number[];
    const kept = left.out.size === 0 ? solids : solids.filter((s) => !left.out.has(s));
    pay(setupWork(kept, view));
    const raw = draw(planOf(kept, view, undefined, left.crossed, marks), left.left, pay);
    prepared.draw = () => raw;
    return looks;
  } catch (e) {
    if (e instanceof OverLimit) return undefined;
    throw e;
  }
}
