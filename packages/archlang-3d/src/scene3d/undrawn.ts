/**
 * The floor a storey's walls hold that the plan draws no `room` for: a landing, a loft left unnamed (card RM9.420).
 * Found once, where a `roof polygon` of a storey below acts (`polygon-carry.ts`), and kept as `Level.undrawn`: such an
 * area keeps its walls and its flat roof by the rules a room does, so that the two always agree.
 */
import { outdoorReach } from "./steps.js";
import { OVERLAP_MIN_UM2, thinStrip } from "../mesh/roof.js";
import { planArea } from "../mesh/slab.js";
import type { SlabCuts } from "../mesh/slab-cuts.js";
import type { Level, Polygon, Pt, Wall } from "./types.js";

/** Two edges this near (µm) run along one another. */
export const ALONG_UM = 1000;

/**
 * A parapet turns where its next length leaves the direction of the first by more than this: the sine of 15°. Two knee
 * walls drawn a few millimetres out of parallel do not (card RM9.493).
 */
const TURN_SINE = 0.2588;

/** A polygon's edges and the box round them. */
export interface Edged {
  edges: Array<readonly [Pt, Pt]>;
  box: [number, number, number, number];
}
export function edged(p: Polygon): Edged {
  const box: Edged["box"] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of p.outer) {
    box[0] = Math.min(box[0], x);
    box[1] = Math.min(box[1], y);
    box[2] = Math.max(box[2], x);
    box[3] = Math.max(box[3], y);
  }
  const rings = [p.outer, ...(p.holes ?? [])];
  return { edges: rings.flatMap((r) => r.map((a, i) => [a, r[(i + 1) % r.length] as Pt] as const)), box };
}

/** A common stretch along the first edge, and the signed distances to the other edge. */
export interface Contact {
  dx: number;
  dy: number;
  span: number;
  start?: Pt;
  end?: Pt;
  origin: Pt;
  other: Edged;
  from: number;
  offset: number;
  /** The offset at either end of the stretch: an edge askew to the other's has two. */
  offsets: readonly [number, number];
  distance: number;
  /** How long the edge is that the stretch is along. */
  length: number;
}

/** How far (µm) the edges of `p` run along those of `others`, no more than `off` from them; `undefined` past the allowance. */
export function contact(
  p: Edged,
  others: readonly Edged[],
  cuts: Pick<SlabCuts, "charge">,
  off = ALONG_UM,
  along?: (run: Contact) => void,
): number | undefined {
  let sum = 0;
  if (!cuts.charge(1 + (others.length >> 3))) return undefined;
  for (const o of others) {
    if (o.box[0] > p.box[2] + off || p.box[0] > o.box[2] + off) continue;
    if (o.box[1] > p.box[3] + off || p.box[1] > o.box[3] + off) continue;
    if (!cuts.charge(p.edges.length * o.edges.length)) return undefined;
    for (const [a, b] of p.edges) {
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (!(length > 0)) continue;
      const [dx, dy] = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
      for (const [c, d] of o.edges) {
        const u = (c[1] - a[1]) * dx - (c[0] - a[0]) * dy;
        if (Math.abs(u) > off) continue;
        const v = (d[1] - a[1]) * dx - (d[0] - a[0]) * dy;
        if (Math.abs(v) > off) continue;
        const from = (c[0] - a[0]) * dx + (c[1] - a[1]) * dy;
        const to = (d[0] - a[0]) * dx + (d[1] - a[1]) * dy;
        const span = Math.max(0, Math.min(length, Math.max(from, to)) - Math.max(0, Math.min(from, to)));
        sum += span;
        if (span > ALONG_UM) {
          const at = (t: number): number => u + ((v - u) * (t - from)) / (to - from);
          const start = Math.max(0, Math.min(from, to));
          along?.({
            dx,
            dy,
            span,
            start: Math.min(from, to) <= off ? a : undefined,
            end: Math.max(from, to) >= length - off ? b : undefined,
            origin: a,
            other: o,
            from: start,
            offset: (u + v) / 2,
            offsets: [at(start), at(start + span)],
            distance: Math.max(Math.abs(u), Math.abs(v)),
            length,
          });
        }
      }
    }
  }
  return sum;
}

/**
 * What the storey's outline holds beside its rooms, area by area between the walls that reach the storey's height. Not
 * where something stands outdoors, nor where lower walls are most of what closes an area off: a terrace within its
 * parapet. Opposite knee walls alone do not make a terrace, however long. A low rail inside an area does not
 * divide it. `undefined` when it cannot be told.
 */
export function undrawnOf(lv: Level, cuts: SlabCuts): Polygon[] | undefined {
  const all = areasBeside(lv, cuts, (w) => w.heightAuthored === true && w.height < lv.storeyHeight);
  return all?.areas.filter((p) => all.held.has(p));
}

/** Those areas (`held`) among all that lie beside the rooms and what stands outdoors. `low`: which walls are lower. */
export function areasBeside(
  lv: Level,
  cuts: SlabCuts,
  low: (w: Wall) => boolean,
): { areas: Polygon[]; held: Set<Polygon> } | undefined {
  const outdoor = lv.outdoor.map(outdoorReach);
  const around = outdoor.map(edged);
  const walls = lv.walls.flatMap((w) => w.footprint.map((plan) => ({ plan, read: edged(plan), low: low(w) })));
  const drawn = [...lv.floors.map((f) => f.polygon), ...outdoor];
  const areas: Polygon[] = [];
  const held = new Set<Polygon>();
  for (const outer of lv.footprint) {
    const whole: Polygon = { outer };
    const outline = edged(whole);
    const taken: Polygon[] = [];
    const rim = { low: [] as Edged[], high: [] as Edged[] };
    for (const w of walls) {
      const at = contact(w.read, [outline], cuts);
      const open = w.low && at === 0 ? contact(w.read, around, cuts) : 0;
      if (at === undefined || open === undefined) return undefined;
      if (at > ALONG_UM) rim[w.low ? "low" : "high"].push(w.read);
      // A low rail between two terraces has no roof either.
      if (!w.low || at > ALONG_UM || open > ALONG_UM) taken.push(w.plan);
    }
    const rest = cuts.cut(whole, [...drawn, ...taken], "roof");
    if (!rest) return undefined;
    for (const p of rest.clear) {
      if (planArea([p]) <= OVERLAP_MIN_UM2 || thinStrip(p)) continue;
      areas.push(p);
      const read = edged(p);
      // Follow the area's winding, independent of each wall's written direction. A parapet turns
      // around the end, whereas the two knee walls at the eaves run parallel in opposite directions.
      let first: Pt | undefined;
      let opposite = false;
      let turns = false;
      // A pair of low runs that actually meet at a vertex close even a very acute terrace.
      // Opposing knee walls have a gable between them. The charged edge walk pays for the two lookups.
      const starts = new Map<Pt, Pt>();
      const ends = new Map<Pt, Pt>();
      const lower = contact(read, rim.low, cuts, ALONG_UM, ({ dx, dy, span, start, end }) => {
        const meets = (v?: Pt) => v && dx * v[0] + dy * v[1] < 0;
        if (start) {
          if (meets(ends.get(start))) turns = true;
          starts.set(start, [dx, dy]);
        }
        if (end) {
          if (meets(starts.get(end))) turns = true;
          ends.set(end, [dx, dy]);
        }
        first ??= [dx, dy];
        const sine = Math.abs(first[0] * dy - first[1] * dx);
        if (sine > TURN_SINE && sine * span > ALONG_UM) turns = true;
        else if (first[0] * dx + first[1] * dy < 0) opposite = true;
      });
      const high = contact(read, rim.high, cuts);
      if (lower === undefined || high === undefined) return undefined;
      if (lower <= high || (opposite && !turns)) held.add(p);
    }
  }
  return { areas, held };
}
