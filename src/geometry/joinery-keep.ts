/**
 * What `compile()` keeps of a storey's wall joinery for an export (card RM9.589): who owns each side of
 * every edge, so `toDxf` files the walls by layer without splitting and classifying them a second time
 * (`./joinery-recall.ts` reads it). A cache and not a decision: a reader that finds nothing, or finds
 * walls other than its own, does the work again and gets the same answer.
 *
 * Kept as numbers in arrays of its own, never as the joinery's objects: the drawing's nodes hold those
 * very points, `compile().scene` is public, and a caller may move one. Kept with it is every number the
 * classification read ({@link inputsOf}), which is what a reader compares its own walls with.
 *
 * Bounded by weight, whatever the number of compiles: {@link KEPT_BYTES} over the whole process, oldest out
 * first. A join is held for its Scene's sake alone: the list the weight is read off holds it weakly, so a
 * Scene nobody holds lets its joins go, though not before the job that made or last read them ends (a
 * `WeakRef` holds that long), and when that happens changes no result. A host with no `WeakRef` (a Cloudflare
 * Worker of an old compatibility date) keeps nothing, and each export joins again. Kept for `compile()`
 * only, never for a drawing `lint()` makes for itself. `clearCache()` (`src/index.ts`) empties it.
 */

import type { Point } from "../ast.js";
import type { EdgeLoop } from "./band.js";
import type { Classified } from "./joinery-classify.js";
import type { JoineryCut, JoineryWall } from "./joinery.js";

/** What `joinWalls` reads of the classification: all but the offset the sides were probed at. */
export type Owned = Omit<Classified, "d">;

/**
 * Stands round `joinWalls`'s split and classification: `work()` does both. The walls and the cuts come
 * sorted by `index`, and `fuse` is the join's fusing distance.
 */
export type Around = (
  work: () => Owned[],
  walls: readonly JoineryWall[],
  cuts: readonly JoineryCut[],
  fuse: number,
) => Owned[];

/** One join as kept. Every array is empty once the join has been dropped for newer ones. */
export interface KeptJoin {
  inputs: Float64Array;
  /** Four numbers an edge: its start, then its end. */
  ends: Float64Array;
  /** Three numbers an edge: the `index` of the wall on its plus side and on its minus side (−1: air), its doubt. */
  sides: Int32Array;
  /** Six numbers an edge that is an arc: its place among the edges, its radius, sweep and start, its centre. */
  arcs: Float64Array;
}

/** The most bytes kept. The 138 x 138 crossing walls under `MAX_JOINERY_WORK` take 6.7 million. */
export const KEPT_BYTES = 12_000_000;

/** What a join takes beside its numbers, about: the object, its arrays' own, its places in the lists. */
const JOIN_BYTES = 1_500;

const kept: { ref: WeakRef<KeptJoin>; bytes: number }[] = [];
let bytes = 0;

/** Every number the classification depends on: the fusing distance, and each wall's and each cut's loops. */
export function inputsOf(walls: readonly JoineryWall[], cuts: readonly JoineryCut[], fuse: number): Float64Array {
  const out = [fuse, walls.length];
  const point = (p: Point): void => {
    out.push(p.x, p.y);
  };
  const loop = (l: EdgeLoop): void => {
    out.push(l.length);
    for (const e of l) {
      if (e.t === "line") {
        out.push(0);
        point(e.a);
        point(e.b);
      } else {
        out.push(1, e.arc.r, e.arc.sweep, e.arc.start);
        point(e.arc.a);
        point(e.arc.b);
        point(e.arc.center);
      }
    }
  };
  for (const w of walls) {
    out.push(w.index, w.thickness, w.loops.length);
    w.loops.forEach(loop);
  }
  for (const c of cuts) {
    out.push(c.index);
    loop(c.loop);
  }
  return Float64Array.from(out);
}

/** Does the work, and keeps it in `into` for the export of the Scene being drawn. */
export const keeping =
  (into: KeptJoin[]): Around =>
  (work, walls, cuts, fuse) => {
    const owned = work();
    if (typeof WeakRef === "undefined") return owned;
    const n = owned.length;
    const inputs = inputsOf(walls, cuts, fuse);
    const arcEdges = owned.reduce((k, o) => k + (o.edge.t === "arc" ? 1 : 0), 0);
    const weight = JOIN_BYTES + 8 * inputs.length + 44 * n + 48 * arcEdges;
    if (weight > KEPT_BYTES) return owned;
    const ends = new Float64Array(4 * n);
    const sides = new Int32Array(3 * n);
    const arcs = new Float64Array(6 * arcEdges);
    let k = 0;
    owned.forEach(({ edge, plus, minus, doubt }, i) => {
      const { a, b } = edge.t === "arc" ? edge.arc : edge;
      ends[4 * i] = a.x;
      ends[4 * i + 1] = a.y;
      ends[4 * i + 2] = b.x;
      ends[4 * i + 3] = b.y;
      sides[3 * i] = plus ? plus.index : -1;
      sides[3 * i + 1] = minus ? minus.index : -1;
      sides[3 * i + 2] = doubt;
      if (edge.t === "arc") {
        const { r, sweep, start, center } = edge.arc;
        arcs.set([i, r, sweep, start, center.x, center.y], 6 * k++);
      }
    });
    const join = { inputs, ends, sides, arcs };
    into.push(join);
    kept.push({ ref: new WeakRef(join), bytes: weight });
    bytes += weight;
    // The dead first: only then does a live Scene's join go for a newer one.
    if (bytes > KEPT_BYTES) {
      for (const e of kept.splice(0)) {
        if (e.ref.deref()) kept.push(e);
        else bytes -= e.bytes;
      }
    }
    while (bytes > KEPT_BYTES) dropOldest();
    return owned;
  };

function dropOldest(): void {
  const e = kept.shift()!;
  bytes -= e.bytes;
  const j = e.ref.deref();
  if (!j) return;
  j.inputs = j.ends = j.arcs = new Float64Array();
  j.sides = new Int32Array();
}

/** The joins each Scene was drawn from. */
const joins = new WeakMap<object, readonly KeptJoin[]>();

export const keepFor = (scene: object, of: readonly KeptJoin[]): void => {
  joins.set(scene, of);
};

export const keptFor = (scene: object): readonly KeptJoin[] => joins.get(scene) ?? [];

/** Drop every join kept (`clearCache()`). */
export function clearKeptJoins(): void {
  while (kept.length > 0) dropOldest();
}

/** Test seam: the bytes kept now. */
export const keptBytes = (): number => bytes;
