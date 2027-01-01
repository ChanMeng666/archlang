/**
 * Readings over the walk grid that only the checks and `describe()` take.
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no compile reads this.
 */
import { neighbours4 } from "./grid.js";
import { leavesDeadEnd, type NavGrid } from "./nav-grid.js";

/**
 * Cells reachable on the walkable grid from ANY of `sources` — one 4-connected
 * multi-source flood, not `sources.length` separate BFSs — the `BOOLEAN` closure of
 * `bfsNearest`. Used for the blocked/unmeasured verdicts: is this room
 * walkable-into from some front door?
 *
 * @internal Exported for `test/path-algebra.test.ts` (the `BOOLEAN` closure).
 */
export function reachableFromAny(g: NavGrid, sources: number[]): Uint8Array {
  const seen = new Uint8Array(g.nx * g.ny);
  const queue: number[] = [];
  for (const s of sources) {
    if (s >= 0 && g.free[s] && !seen[s]) {
      seen[s] = 1;
      queue.push(s);
    }
  }
  const nb4 = new Int32Array(4);
  for (let h = 0; h < queue.length; h++) {
    const u = queue[h]!;
    for (let i = 0, m = neighbours4(u, g.nx, g.ny, nb4); i < m; i++) {
      const nb = nb4[i]!;
      if (g.free[nb] && !seen[nb] && !(g.deadEnd && leavesDeadEnd(g, u, nb))) {
        seen[nb] = 1;
        queue.push(nb);
      }
    }
  }
  return seen;
}

/** The connected parts of the walkable floor that `sources` stand on: a number per cell, 0 where none reaches. */
export function partsFrom(g: NavGrid, sources: readonly number[]): Int32Array {
  const part = new Int32Array(g.nx * g.ny);
  const nb4 = new Int32Array(4);
  let n = 0;
  for (const s of sources) {
    if (!g.free[s] || part[s]) continue;
    part[s] = ++n;
    const queue = [s];
    for (let h = 0; h < queue.length; h++)
      for (let i = 0, m = neighbours4(queue[h]!, g.nx, g.ny, nb4); i < m; i++) {
        const nb = nb4[i]!;
        if (!g.free[nb] || part[nb]) continue;
        part[nb] = n;
        queue.push(nb);
      }
  }
  return part;
}

/** Per-room maximum of a per-cell value over each room's cells — its FLOOR, `roomCells`
 *  (−Infinity when a room has no reached cell). Reads a room's *best* (widest) route in. */
export function perRoomMax(roomCells: readonly (readonly number[])[], vals: Float64Array): Float64Array {
  const out = new Float64Array(roomCells.length).fill(-Infinity);
  roomCells.forEach((cells, ri) => {
    for (const k of cells) if (vals[k]! > out[ri]!) out[ri] = vals[k]!;
  });
  return out;
}
