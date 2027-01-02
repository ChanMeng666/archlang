/**
 * Whether a piece of furniture fits the room it is built in (card RM9.982). A piece stands at its family's default height
 * and a hung one at its default mount, never clipped: these say where that takes it through a pitched roof, or over the
 * top of the wall it hangs on. They move nothing; `build.ts` writes what they find into the ledger.
 */
import type { Furniture, Polygon, Pt, Roof, Wall } from "../scene3d/types.js";
import { where } from "./extrude.js";
import { quarter } from "./t0.js";
import type { RoofField, Underside } from "./roof.js";
import type { Shell } from "./types.js";

/** Less than this (µm) is a rounding. */
const SAME_UM = 1000;
/** How far (µm) behind a hung piece its wall is looked for: a piece need not touch it. */
const BEHIND_UM = 10_000;

type Probe = (plan: readonly Polygon[]) => RoofField | null | undefined;

/** The convex outline of `ps`, `undefined` where they enclose nothing. */
function hull(ps: readonly Pt[]): Polygon | undefined {
  const sorted = [...ps].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (points: readonly Pt[]): Pt[] => {
    const out: Pt[] = [];
    for (const p of points) {
      for (let n = out.length; n >= 2; n--) {
        const [a, b] = [out[n - 2] as Pt, out[n - 1] as Pt];
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        out.pop();
      }
      out.push(p);
    }
    return out.slice(0, -1);
  };
  const outer = [...half(sorted), ...half([...sorted].reverse())];
  return outer.length > 2 ? { outer } : undefined;
}

/**
 * The lowest underside (µm over the floor `e`) that a part of the piece built as `shells` stands through, `undefined`
 * where it stands through none, `null` past the allowance. Each part is asked at each of its own levels, so a low seat
 * under the eaves is not taken for the high back beside it.
 */
export function throughRoof(
  shells: ReadonlyArray<Shell | null>,
  footprint: Polygon,
  e: number,
  probe: Probe,
): number | null | undefined {
  /** The lowest of the undersides over `p`, whichever roof a wall there would follow. */
  const over = (p: Polygon): number | null | undefined => {
    const field = probe([p]);
    if (field === undefined) return null;
    const each = new Map<Roof, Underside>();
    field?.underside([p], each);
    let low: number | undefined;
    for (const u of each.values()) low = Math.min(low ?? Infinity, u.low);
    return low;
  };
  const least = over(footprint);
  if (least === undefined || least === null) return least;
  let found: number | undefined;
  for (const s of shells) {
    const levels = new Map<number, Pt[]>();
    for (let i = 0; s && i < s.positions.length; i += 3) {
      const z = (s.positions[i + 1] as number) - e;
      if (z <= least + SAME_UM) continue;
      const at = levels.get(z) ?? [];
      at.push([s.positions[i] as number, s.positions[i + 2] as number]);
      levels.set(z, at);
    }
    for (const [z, points] of levels) {
      const part = hull(points);
      const low = part && over(part);
      if (low === null) return null;
      if (low !== undefined && z > low + SAME_UM) found = Math.min(found ?? Infinity, low);
    }
  }
  return found;
}

/** The walls right behind a piece hung on one, at its middle and near both ends. `charge` pays for the corners read. */
export function wallsBehind(
  f: Furniture,
  walls: readonly Wall[],
  charge: (n: number) => boolean,
): Wall[] | null | undefined {
  const turn = quarter(-f.yawDeg);
  if (!turn) return undefined;
  const [c, s] = turn;
  // The back is the side away from the plan's reader before the turn: (0, -1).
  const [bx, by] = [s, -c];
  const [deep, wide] = bx === 0 ? [f.size.d, f.size.w] : [f.size.w, f.size.d];
  const reach = deep / 2 + BEHIND_UM;
  const points = [-0.45, 0, 0.45].map(
    (k): Pt => [f.centre[0] + bx * reach - by * k * wide, f.centre[1] + by * reach + bx * k * wide],
  );
  const out: Wall[] = [];
  for (const w of walls) {
    if (!charge(w.footprint.reduce((n, p) => n + p.outer.length, 1))) return null;
    const holds = (p: Pt): boolean =>
      w.footprint.some((q) => where(p, q.outer) !== false && !q.holes?.some((h) => where(p, h) === true));
    if (points.some(holds)) out.push(w);
  }
  return out;
}
