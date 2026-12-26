/**
 * `clear_depth_mm` of a door that writes `lift`: how far it is from the inner face of its wall to the nearest
 * wall face opposite, the least over the door's width. Read off the walls' own bands ({@link NetAreaBand}: mitred
 * corners, true arcs), so an angled or curved wall is measured where it stands and nothing is sampled. A wall counts
 * whatever its height and whatever opening is cut in it.
 *
 * Each such door reads every band edge of its storey once, and once more for the solid it may start in. The
 * product is counted first and drawn from {@link MAX_CLEAR_DEPTH_READS}, one total for all storeys of a `describe()`;
 * a straight edge is set aside by comparing its two ends before anything is allocated for it.
 */

import type { Point } from "../ast.js";
import type { NetAreaBand } from "../analyze/net-area.js";
import { noteAnalysisSteps } from "../analysis-steps.js";
import { atMicron } from "../datum.js";
import { segmentDirAt, normal } from "../geometry.js";
import { arcPointAt } from "../geometry/arc.js";
import { type Edge, loopsContain, SNAP_MM } from "../geometry/band.js";
import { RING_READS_PER_STEP } from "../geometry/polygon.js";
import type { RDoor } from "../ir.js";

/**
 * The most (door, band edge) pairs one `describe()` reads. A hall of 200 dock doors inside 1,000 straight walls (4
 * edges each) is 800,000. A storey whose pairs are more than the storeys before it left has no `clear_depth_mm`
 * (`clear_depth_omitted`). A count.
 */
export const MAX_CLEAR_DEPTH_READS = 1_000_000;

const TAU = 2 * Math.PI;

/** Where along `e` (0 to 1) `x·a` passes one of `levels`, and, on an arc, where `x·n` is least. */
function cuts(e: Edge, a: Point, levels: readonly number[], n?: Point): number[] {
  if (e.t === "line") {
    const from = e.a.x * a.x + e.a.y * a.y;
    const run = e.b.x * a.x + e.b.y * a.y - from;
    return levels.map((c) => (c - from) / run);
  }
  const { center, r, start, sweep } = e.arc;
  const param = (angle: number): number => {
    const turn = (sweep < 0 ? start - angle : angle - start) % TAU;
    return (turn < 0 ? turn + TAU : turn) / Math.abs(sweep);
  };
  const base = Math.atan2(a.y, a.x);
  const out = n ? [param(Math.atan2(-n.y, -n.x))] : [];
  for (const c of levels) {
    const off = Math.acos((c - center.x * a.x - center.y * a.y) / r);
    out.push(param(base + off), param(base - off));
  }
  return out;
}

/** The point at `t` along `e`. */
const pointAt = (e: Edge, t: number): Point =>
  e.t === "arc" ? arcPointAt(e.arc, t) : { x: e.a.x + (e.b.x - e.a.x) * t, y: e.a.y + (e.b.y - e.a.y) * t };

/** Where an open panel goes from its door: `d` along the wall, `n` from the wall into the building. */
export function panelFrame(door: RDoor): { d: Point; n: Point } {
  const d = segmentDirAt(door.host!, door.at);
  const left = normal(d);
  return { d, n: door.swing === "in" ? left : { x: -left.x, y: -left.y } };
}

/** The clear depth of one door, or `undefined` when no wall stands opposite. */
function clearDepth(door: RDoor, bands: readonly NetAreaBand[]): number | undefined {
  const host = door.host!;
  const { d, n } = panelFrame(door);
  const at = door.at.x * d.x + door.at.y * d.y;
  const half = door.width / 2;
  const face = door.at.x * n.x + door.at.y * n.y + host.thickness / 2;
  let best = Number.POSITIVE_INFINITY;
  let where: Point | undefined;
  for (const { box, loops } of bands) {
    // The box's nearest and farthest corner along `n`, and along the wall.
    const cx = (box.minX + box.maxX) / 2;
    const cy = (box.minY + box.maxY) / 2;
    const hx = box.maxX - cx;
    const hy = box.maxY - cy;
    const mid = cx * n.x + cy * n.y;
    const reach = hx * Math.abs(n.x) + hy * Math.abs(n.y);
    if (mid + reach <= face + SNAP_MM || mid - reach >= best) continue;
    if (Math.abs(cx * d.x + cy * d.y - at) >= half + hx * Math.abs(d.x) + hy * Math.abs(d.y)) continue;
    for (const loop of loops)
      for (const e of loop) {
        if (e.t === "line") {
          const ua = e.a.x * d.x + e.a.y * d.y - at;
          const ub = e.b.x * d.x + e.b.y * d.y - at;
          if ((ua <= -half && ub <= -half) || (ua >= half && ub >= half)) continue;
          const va = e.a.x * n.x + e.a.y * n.y;
          const vb = e.b.x * n.x + e.b.y * n.y;
          if ((va <= face && vb <= face) || (va >= best && vb >= best)) continue;
        }
        // Between two neighbouring cuts the edge is wholly inside the strip or wholly out of it, and `n` along it
        // runs one way, so the least is at one of the two.
        const ts = [0, 1, ...cuts(e, d, [at - half, at + half]), ...cuts(e, n, [face], n)]
          .filter((t) => t >= 0 && t <= 1)
          .sort((p, q) => p - q);
        for (let i = 1; i < ts.length; i++) {
          const m = pointAt(e, (ts[i - 1]! + ts[i]!) / 2);
          // A wall that only touches the edge of the strip, as a side wall flush with the jamb does, is not in it.
          if (Math.abs(m.x * d.x + m.y * d.y - at) > half - SNAP_MM || m.x * n.x + m.y * n.y <= face + SNAP_MM)
            continue;
          for (const t of [ts[i - 1]!, ts[i]!]) {
            const p = pointAt(e, t);
            const v = Math.max(face, p.x * n.x + p.y * n.y);
            if (v < best) {
              best = v;
              where = p;
            }
          }
        }
      }
  }
  if (!where) return undefined;
  // The nearest face may be the far one of a wall that stands against the door's own: the panel starts inside it.
  const back = (best - face) / 2;
  const inward = Math.sign(at - (where.x * d.x + where.y * d.y)) * Math.min(1, half);
  const before = { x: where.x - n.x * back + d.x * inward, y: where.y - n.y * back + d.y * inward };
  if (back > SNAP_MM && bands.some((b) => loopsContain(b.loops, before))) return 0;
  return best - face;
}

/** The keys `lift` may carry past the ones the door itself states. */
type ClearDepth = { clear_depth_mm?: number; clear_depth_omitted?: "budget" };

/** One `describe()`'s depths: what each door measured, so a storey read twice says the same, and the reads left. */
export interface ClearDepthRun {
  done: Map<RDoor, ClearDepth>;
  left: number;
}
export const clearDepthRun = (): ClearDepthRun => ({ done: new Map(), left: MAX_CLEAR_DEPTH_READS });

/** Measure every door that writes `lift` into `run.done`; nothing is read for the others. */
export function clearDepths(doors: readonly RDoor[], bands: readonly NetAreaBand[], run: ClearDepthRun): void {
  const lifting = doors.filter((d) => d.lift && d.host && !run.done.has(d));
  if (lifting.length === 0) return;
  const reads = lifting.length * bands.reduce((sum, b) => sum + b.loops.reduce((k, l) => k + l.length, 0), 0);
  const read = reads <= run.left;
  if (read) {
    run.left -= reads;
    noteAnalysisSteps(Math.ceil(reads / RING_READS_PER_STEP));
  }
  for (const d of lifting) {
    const mm = read ? clearDepth(d, bands) : undefined;
    run.done.set(
      d,
      !read ? { clear_depth_omitted: "budget" } : mm === undefined ? {} : { clear_depth_mm: atMicron(mm) },
    );
  }
}
