/**
 * The flat roof assumed over what a carried `roof polygon` leaves of the top storey (card RM9.420). A polygon acts on
 * that storey inside its own outline alone (`scene3d/polygon-carry.ts`), so what lies beside it keeps the slab it has
 * without the polygon. Area by area settles it, never the share of the storey's outline that `flatRoofPlan` reads:
 * that outline is filled, and a terrace within its parapet has no roof. Laid are
 *
 * - each room that no roof covers, whole where a roof only laps it;
 * - what the outline holds beside the rooms, a landing the plan draws no `room` for: not where something stands
 *   outdoors, nor where lower walls are most of what closes it off;
 * - the walls that reach the storey's height, outside the planes.
 *
 * All of it shares one `SlabCuts` allowance. Past it a piece is left out and ledgered.
 */
import type { Assumption, Level, Polygon, Pt } from "../scene3d/types.js";
import { tidyRings } from "./extrude.js";
import { coversRoom, type Overhead, OVERLAP_MIN_UM2, roofField, thinStrip, type WallPart } from "./roof.js";
import { planArea } from "./slab.js";
import { SlabCuts } from "./slab-cuts.js";

const MM = 1000;
/** Two edges this near (µm) run along one another. */
const ALONG_UM = MM;

/** The ledger's value for the slab laid here: the sheet's note says why it is there. */
export const BESIDE_ROOF = "parts beside a carried roof polygon and exposed wall footprint";

export interface BesideRoof {
  /** The areas to lay, before the roofs over them are cut out. */
  gaps: Polygon[];
  /** What could not be told apart: left out, and ledgered. */
  unresolved: Polygon[];
  cuts: SlabCuts;
}

/** A polygon's edges and the box round them. */
interface Read {
  edges: Array<readonly [Pt, Pt]>;
  box: [number, number, number, number];
}
function read(p: Polygon): Read {
  const box: Read["box"] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of p.outer) {
    box[0] = Math.min(box[0], x);
    box[1] = Math.min(box[1], y);
    box[2] = Math.max(box[2], x);
    box[3] = Math.max(box[3], y);
  }
  const rings = [p.outer, ...(p.holes ?? [])];
  return { edges: rings.flatMap((r) => r.map((a, i) => [a, r[(i + 1) % r.length] as Pt] as const)), box };
}

/** How far (µm) the edges of `p` run along those of `others`, no more than `off` from them; `undefined` past the allowance. */
function contact(p: Read, others: readonly Read[], cuts: SlabCuts, off = ALONG_UM): number | undefined {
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
        if (Math.abs((c[1] - a[1]) * dx - (c[0] - a[0]) * dy) > off) continue;
        if (Math.abs((d[1] - a[1]) * dx - (d[0] - a[0]) * dy) > off) continue;
        const from = (c[0] - a[0]) * dx + (c[1] - a[1]) * dy;
        const to = (d[0] - a[0]) * dx + (d[1] - a[1]) * dy;
        sum += Math.max(0, Math.min(length, Math.max(from, to)) - Math.max(0, Math.min(from, to)));
      }
    }
  }
  return sum;
}

const ringOf = (r: { ring: Pt[] }): Polygon => ({ outer: r.ring });

/** The areas of `lv` that keep a flat roof beside `roofs`, one of them a carried polygon; `undefined` when none does. */
export function besideRoof(lv: Level, roofs: readonly Overhead[]): BesideRoof | undefined {
  const cuts = new SlabCuts();
  const outlines = new Map(roofs.map((r) => [r, ringOf(r)]));
  const gaps: Polygon[] = [];
  const unresolved: Polygon[] = [];
  for (const { polygon } of lv.floors) {
    const cover = roofs.filter((r) => coversRoom(r, polygon)).map((r) => outlines.get(r) as Polygon);
    // One roof alone mostly covers it: the union is asked only after that.
    if (cover.some((c) => cuts.covers(polygon.outer, [c])) || cuts.covers(polygon.outer, cover)) continue;
    // The same 1 cm² a polygon may miss a room by and still act on it: a corner rounded on a turned plan.
    const left = cuts.cut(polygon, cover, "roof");
    if (!left || planArea(left.clear) > OVERLAP_MIN_UM2) gaps.push(polygon);
  }

  const outdoor = lv.outdoor.map((o) => o.polygon);
  const around = outdoor.map(read);
  const walls = lv.walls.flatMap((w) =>
    w.footprint.map((plan) => ({ plan, read: read(plan), low: w.heightAuthored && w.height < lv.storeyHeight })),
  );
  const taken = [...lv.floors.map((f) => f.polygon), ...outlines.values(), ...outdoor];
  for (const outer of lv.footprint) {
    const whole: Polygon = { outer };
    const outline = read(whole);
    const outside: Polygon[] = [];
    const rim = { low: [] as typeof walls, high: [] as typeof walls };
    let told = true;
    for (const w of walls) {
      const at = contact(w.read, [outline], cuts);
      const open = w.low && at === 0 ? contact(w.read, around, cuts) : 0;
      if (at === undefined || open === undefined) told = false;
      else if (at > ALONG_UM) rim[w.low ? "low" : "high"].push(w);
      // A low rail between two terraces has no roof either.
      else if (open > ALONG_UM) outside.push(w.plan);
    }
    const rimPlans = [...rim.low, ...rim.high].map((w) => w.plan);
    const rest = told ? cuts.cut(whole, [...taken, ...outside, ...rimPlans], "roof") : null;
    if (!rest) unresolved.push(whole);
    for (const p of rest?.clear ?? []) {
      if (planArea([p]) <= OVERLAP_MIN_UM2 || thinStrip(p)) continue;
      const [low, high] = [rim.low, rim.high].map((ws) =>
        contact(
          read(p),
          ws.map((w) => w.read),
          cuts,
        ),
      );
      if (low === undefined || high === undefined) unresolved.push(p);
      else if (!(low > high)) gaps.push(p);
    }
  }
  return gaps.length || unresolved.length ? { gaps, unresolved, cuts } : undefined;
}

/** The slab's pieces over {@link besideRoof}'s areas and the walls there. `follows`: the walls whose top the roofs give. */
export function layBeside(
  lv: Level,
  roofs: readonly Overhead[],
  { gaps, unresolved, cuts }: BesideRoof,
  follows: { has: (wall: string) => boolean },
  ledger: Assumption[],
): Polygon[] {
  const omit = (rule: string, p: Polygon): void => {
    ledger.push({
      kind: "roof",
      id: `L${lv.level}`,
      field: "omitted_mm2",
      value: planArea([p]) / (MM * MM),
      provenance: "derived",
      rule,
    });
  };
  const pieces: Polygon[] = [];
  /** Lay `p` but for `region`. */
  const lay = (p: Polygon, region: readonly Polygon[]): void => {
    const split = cuts.cut(p, region, "roof");
    if (!split) {
      omit("roof-default-cut-unresolved", p);
      return;
    }
    for (const q of split.under.length ? split.clear : [p]) {
      if (!tidyRings(q)) omit("roof-default-cut-unresolved", q);
      else if (planArea([q]) > OVERLAP_MIN_UM2 && !thinStrip(q)) pieces.push(q);
      else omit("roof-default-sliver", q);
    }
  };
  for (const p of unresolved) omit("roof-default-cut-unresolved", p);
  const outlines = new Map(roofs.map((r) => [r, ringOf(r)]));
  for (const p of gaps)
    lay(p, [...roofs.filter((r) => coversRoom(r, p)).map((r) => outlines.get(r) as Polygon), ...pieces]);
  if (gaps.length) {
    const known = new Set(gaps);
    const covered = lv.floors.map((f) => f.polygon).filter((p) => !known.has(p));
    const laid = [...pieces, ...roofs.filter((r) => !r.planes).map((r) => outlines.get(r) as Polygon)];
    const areas = gaps.map(read);
    const planes = roofs.flatMap((r) => (r.planes ?? []).map(ringOf));
    const field = roofField(roofs);
    const corners = planes.reduce((n, p) => n + p.outer.length, 0);
    for (const w of lv.walls) {
      if (w.heightAuthored && w.height < lv.storeyHeight) continue;
      for (const p of w.footprint) {
        // A wall along an area laid carries the slab's edge over its whole thickness, a covered room behind it or not.
        const along = contact(read(p), areas, cuts, w.thickness);
        // One the roofs do not shape keeps its slab, though it stands through the planes. One they do keeps the slab
        // over what still ends at the storey's height: past their edge, or beside a room they only lap.
        let past = w.heightAuthored ? planes : [];
        if (field && follows.has(w.id)) {
          if (!cuts.charge(p.outer.length * corners)) {
            omit("roof-default-cut-unresolved", p);
            continue;
          }
          const parts: WallPart[] = [];
          field.solid(p, 0, 0, { thickness: w.thickness, outside: w.height, parts });
          past = parts.flatMap((x) => (x.roof ? [x.poly] : []));
        }
        lay(p, [...past, ...laid, ...(along ? [] : covered)]);
      }
    }
  }
  if (pieces.length)
    ledger.push({
      kind: "roof",
      id: `L${lv.level}`,
      field: "ring",
      value: BESIDE_ROOF,
      provenance: "default",
      rule: "roof-default-footprint",
    });
  return pieces;
}
