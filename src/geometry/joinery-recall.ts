/**
 * Reads back what `compile()` kept of a storey's wall joinery (`./joinery-keep.ts`; card RM9.589), for an
 * export that files the walls by class. Apart from it because only an export reads this.
 */

import type { Point } from "../ast.js";
import type { Edge } from "./band.js";
import { edgeMid } from "./band.js";
import type { Classified } from "./joinery-classify.js";
import { classify, edgeBBox, pointCell, reachOf } from "./joinery-classify.js";
import { type GridBox, GridIndex } from "./grid-index.js";
import type { Doubt } from "./joinery-settle.js";
import { type Around, type KeptJoin, type Owned, inputsOf } from "./joinery-keep.js";
import type { JoineryWall } from "./joinery.js";

const sameNumbers = (a: Float64Array, b: Float64Array): boolean =>
  a.length === b.length && a.every((v, i) => v === b[i]);

/**
 * Whether a point is within the classification's reach of a band edge of one of `walls`, by the edges' boxes:
 * yes wherever the classification would ask one of them about an edge whose midpoint it is, and a little further.
 * The index is the classification's own over fewer edges, so it holds no more.
 */
function nearAny(walls: readonly JoineryWall[]): (p: Point) => boolean {
  const boxes = walls.flatMap((w) => {
    const g = reachOf(w) + 1;
    return w.loops.flat().map((e): GridBox => {
      const b = edgeBBox(e);
      return { minX: b.minX - g, minY: b.minY - g, maxX: b.maxX + g, maxY: b.maxY + g };
    });
  });
  const index = new GridIndex<GridBox>(pointCell(boxes));
  for (const b of boxes) index.insert(b, b);
  return (p) => {
    let found = false;
    index.forEach({ minX: p.x, minY: p.y, maxX: p.x, maxY: p.y }, (b) => {
      // Not "outside", so a box that is not finite counts as near.
      found ||= !(p.x < b.minX || p.x > b.maxX || p.y < b.minY || p.y > b.maxY);
    });
    return found;
  };
}

/**
 * Answers a join from `kept` when one was made of these very walls and cuts, number for number, and does
 * the work otherwise (a Scene whose `walls` a caller changed, or a join since dropped).
 *
 * Who owns a side does not depend on the walls' groups or faces, so one kept join answers every split of
 * it. A side's FACE does, but it is its owner's own face unless another wall as thick, of the same group
 * and of a face listed earlier covers it too. Only the edges of an owner that has such a wall, within
 * reach of one, are classified again, by the classification itself; none of them is split again.
 */
export const recalling =
  (kept: readonly KeptJoin[], faces: readonly string[]): Around =>
  (work, walls, cuts, fuse) => {
    const inputs = inputsOf(walls, cuts, fuse);
    const join = kept.find((k) => sameNumbers(k.inputs, inputs));
    if (!join) return work();
    const byIndex = new Map(walls.map((w) => [w.index, w]));
    const rankOf = (w: JoineryWall): number => faces.indexOf(w.face ?? "");
    const first = new Map<string, number>();
    const peers = (w: JoineryWall): string => `${w.thickness}|${w.group}`;
    for (const w of walls) first.set(peers(w), Math.min(first.get(peers(w)) ?? Number.POSITIVE_INFINITY, rankOf(w)));
    const contested = new Set(walls.filter((w) => rankOf(w) > first.get(peers(w))!));
    const last = new Map<string, number>();
    for (const w of contested) last.set(peers(w), Math.max(last.get(peers(w)) ?? 0, rankOf(w)));
    const near = nearAny(walls.filter((w) => rankOf(w) < (last.get(peers(w)) ?? 0)));

    // One object a position, as the join had: its vertices are fused, so equal numbers are one vertex.
    const columns = new Map<number, Map<number, Point>>();
    const point = (at: number): Point => {
      const x = join.ends[at]!;
      const y = join.ends[at + 1]!;
      let column = columns.get(x);
      if (!column) {
        column = new Map();
        columns.set(x, column);
      }
      let p = column.get(y);
      if (!p) {
        p = { x, y };
        column.set(y, p);
      }
      return p;
    };
    const out: Owned[] = [];
    const again: number[] = [];
    for (let i = 0; 3 * i < join.sides.length; i++) {
      const a = point(4 * i);
      const b = point(4 * i + 2);
      const arc = join.arcs.get(i);
      const edge: Edge = arc ? { t: "arc", arc: { ...arc, a, b } } : { t: "line", a, b };
      const plus = byIndex.get(join.sides[3 * i]!) ?? null;
      const minus = byIndex.get(join.sides[3 * i + 1]!) ?? null;
      out.push({
        edge,
        plus,
        minus,
        plusFace: plus?.face,
        minusFace: minus?.face,
        doubt: join.sides[3 * i + 2] as Doubt,
      });
      if (((plus && contested.has(plus)) || (minus && contested.has(minus))) && near(edgeMid(edge))) again.push(i);
    }
    if (again.length > 0) {
      const groups = again.map((i) => ({ rep: out[i]!.edge, mid: edgeMid(out[i]!.edge) }));
      classify(groups, walls, cuts, faces, undefined, fuse).forEach((c: Classified, k) => {
        out[again[k]!] = c;
      });
    }
    return out;
  };
