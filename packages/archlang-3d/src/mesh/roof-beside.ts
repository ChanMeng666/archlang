/**
 * The flat roof assumed over what a carried `roof polygon` leaves of the top storey (card RM9.420). A polygon acts on
 * that storey inside its own outline alone (`scene3d/polygon-carry.ts`), so what lies beside it keeps the slab it has
 * without the polygon. Area by area settles it, never the share of the storey's outline that `flatRoofPlan` reads:
 * that outline is filled, and a terrace within its parapet has no roof. Laid are
 *
 * - each room that no roof covers, whole where a roof only laps it;
 * - by the same rule the floor the plan draws no `room` for (`Level.undrawn`, `scene3d/undrawn.ts`);
 * - the walls that reach the storey's height, outside the planes.
 *
 * All of it shares one `SlabCuts` allowance. A refused cut omits the piece. A refused width check
 * keeps the already cut piece untrimmed. The ledger distinguishes the two.
 */
import type { Assumption, Level, Polygon, Pt, RoofPlane, Wall } from "../scene3d/types.js";
import { ALONG_UM, type Contact, contact, type Edged, edged, undrawnOf } from "../scene3d/undrawn.js";
import { passes, tidyRings } from "./extrude.js";
import { wideParts } from "./flat-roof.js";
import { planeBands } from "./proud.js";
import {
  coversRoom,
  type Overhead,
  OVERLAP_MIN_UM2,
  ROOF_BUILDUP_MM,
  roofField,
  thinStrip,
  type WallPart,
} from "./roof.js";
import { BoxIndex } from "./plan-index.js";
import { boxOf, isSliver, planArea } from "./slab.js";
import { SlabCuts } from "./slab-cuts.js";
import { pushAll } from "../many.js";

const MM = 1000;

/** The ledger's value for the slab laid here: the sheet's note says why it is there. */
export const BESIDE_ROOF = "parts beside a carried roof polygon and exposed wall footprint";

/** The same for rooms that the planes over part of a storey leave open (card RM9.471). */
export const BESIDE_PARTIAL_ROOF = "rooms mostly outside declared planes and exposed wall footprint";

/** Whether a roof over a storey is one of a storey below (`roofsOver`): it acts on the rooms it is over alone. */
export const carriedUp = (r: Overhead): boolean => r.level !== undefined;

/** The ledger's row for the rooms the slab is laid over and those left to the written roofs (card RM9.574). */
export const BESIDE_ROOMS_RULE = "roof-default-rooms";

/** The ledger's row for a room the roofs cover half of or more and leave a part of open: no slab is laid there. */
export const PART_OPEN_RULE = "roof-room-part-open";

export interface BesideRoof {
  /** The areas to lay, before the roofs over them are cut out. */
  gaps: Polygon[];
  cuts: SlabCuts;
  /** Laid for {@link besidePlanes}: only the walls along these areas carry the slab, as far as they run along them. */
  partial?: true;
}

/** The storey's rooms, and the floor its walls hold that the plan draws no `room` for: one rule for both. */
const areasOf = (lv: Level): Polygon[] => [...lv.floors.map((f) => f.polygon), ...(lv.undrawn ?? [])];
const ringOf = (r: { ring: Pt[] }): Polygon => ({ outer: r.ring });

/** The areas of `lv` that keep a flat roof beside `roofs`, one of them a carried polygon; `undefined` when none does. */
export function besideRoof(lv: Level, roofs: readonly Overhead[]): BesideRoof | undefined {
  const cuts = new SlabCuts();
  const outlines = new Map(roofs.map((r) => [r, ringOf(r)]));
  const gaps: Polygon[] = [];
  for (const polygon of areasOf(lv)) {
    const cover = roofs.filter((r) => coversRoom(r, polygon)).map((r) => outlines.get(r) as Polygon);
    // One roof alone mostly covers it: the union is asked only after that.
    if (cover.some((c) => cuts.covers(polygon.outer, [c])) || cuts.covers(polygon.outer, cover)) continue;
    // The same 1 cm² a polygon may miss a room by and still act on it: a corner rounded on a turned plan.
    const left = cuts.cut(polygon, cover, "roof");
    if (!left || planArea(left.clear) > OVERLAP_MIN_UM2) gaps.push(polygon);
  }

  return gaps.length ? { gaps, cuts } : undefined;
}

/**
 * The rooms of `lv` that keep a flat roof beside planes that no carried polygon is one of: those `screened` from a
 * roof carried up, and each room of which `roofs` cover less than `least`. A share, as for the storey as a whole: a
 * main roof that ends inside a room leaves no strip to roof there, and a neighbour's eaves over a room are no roof
 * for it. `least` 1 asks for the whole room instead, but for 1 cm²: where it is a walled garden alone that makes the
 * roofs' share of the outline small (`flatRoofPlan`). `undefined` when no room is so little covered, or when the
 * allowance does not reach to tell: that, and a room whose cut does not resolve, which counts as covered, is
 * ledgered. So is each room the roofs keep and leave a part of open (`PART_OPEN_RULE`): it has no slab there.
 */
export function besidePlanes(
  lv: Level,
  roofs: readonly Overhead[],
  screened: readonly Polygon[],
  least: number,
  ledger: Assumption[],
): BesideRoof | undefined {
  const told = (value: Record<string, unknown>): undefined => {
    ledger.push({
      kind: "roof",
      id: `L${lv.level}`,
      field: "rooms_beside",
      value,
      provenance: "derived",
      rule: "roof-beside-rooms-unresolved",
    });
  };
  const spent = () => told({ reason: "exceeds the geometry budget" });
  const unresolved: string[] = [];
  const cuts = new SlabCuts();
  const outlines = roofs.map(ringOf);
  const known = new Set(screened);
  const open: Polygon[] = [];
  /** The rooms the roofs keep though they leave a part of each open, and that part (µm²); `undefined`: not told. */
  const part = new Map<string, number | undefined>();
  for (const { id, polygon } of lv.floors) {
    if (known.has(polygon)) continue;
    const whole = planArea([polygon]);
    // All of the room but the 1 cm² a roof may miss it by, where no share is asked.
    const enough = least < 1 ? least * whole : whole - OVERLAP_MIN_UM2;
    let sum = 0;
    let most = 0;
    for (const o of outlines) {
      const area = cuts.shared(polygon, o);
      if (area === undefined) return spent();
      most = Math.max(most, area);
      sum += area;
    }
    // What two of them cover is in the sum twice, so only a sum past the share needs the cut.
    if (most < enough && sum < enough) {
      open.push(polygon);
      continue;
    }
    // One of them over all of it: nothing of it is open, and there is nothing to cut.
    if (most >= whole - OVERLAP_MIN_UM2) continue;
    const split = cuts.cut(polygon, outlines, "roof");
    if (!split && most < enough) {
      if (cuts.refused) return spent();
      unresolved.push(id);
      continue;
    }
    if (split && most < enough && planArea(split.under) < enough) {
      open.push(polygon);
      continue;
    }
    // The roofs keep it. What of it they leave open has no slab either (card RM9.471), and the ledger says how much.
    const bare = split ? planArea(split.clear) : undefined;
    if (bare === undefined || bare > OVERLAP_MIN_UM2) part.set(id, bare);
  }
  if (unresolved.length) told({ rooms: unresolved, reason: "a cut does not resolve" });
  for (const [id, bare] of part)
    ledger.push({
      kind: "room",
      id,
      field: `open(L${lv.level})`,
      value: bare === undefined ? { reason: "could not be told" } : { mm2: Math.round(bare / (MM * MM)) },
      provenance: "derived",
      rule: bare === undefined ? `${PART_OPEN_RULE}-unresolved` : PART_OPEN_RULE,
    });
  if (!open.length) return undefined;
  // Which rooms the slab is for, and which the written roofs keep (card RM9.574); nothing where it is for all.
  const gaps = [...screened, ...open];
  const laid = new Set(gaps);
  const kept = lv.floors.filter((f) => !laid.has(f.polygon)).map((f) => f.id);
  if (kept.length)
    ledger.push({
      kind: "roof",
      id: `L${lv.level}`,
      field: "rooms",
      value: {
        laid: lv.floors.filter((f) => laid.has(f.polygon)).map((f) => f.id),
        under_roof: kept.filter((id) => !part.has(id)),
        ...(part.size ? { part_open: kept.filter((id) => part.has(id)) } : {}),
      },
      provenance: "derived",
      rule: BESIDE_ROOMS_RULE,
    });
  return { gaps, cuts, partial: true };
}

/**
 * What of a plane comes up through the top of the assumed slab (`past`; `z`: the slab's underside), and what of it
 * stays under that top (`beneath`). A wall that keeps its height has no slab under the first: laid there it would
 * stand in the slope and out of it on the other side (card RM9.574). Under the second, a canopy against the wall or
 * the eaves of a roof, it keeps the slab, which so ends where the slope comes out of it. `null` past the allowance.
 */
export function pastSlab(
  plane: RoofPlane,
  z: number,
  slabDepth: number,
  cuts: Pick<SlabCuts, "charge">,
): { past: Polygon[]; beneath: Polygon[] } | null {
  if (!cuts.charge(plane.z.length)) return null;
  const top = z + slabDepth;
  if (!plane.z.some((h) => h >= top)) return { past: [], beneath: [ringOf(plane)] };
  const bands = planeBands(plane, z, top, cuts);
  return bands && { past: bands.over, beneath: [...bands.beneath, ...bands.body] };
}

/** How far (µm) past a wall's faces its slab is cut off, so that no cut runs along a face. */
const CLEAR_UM = 1000;

/** The strips along the edges of `areas`, `reach` wide on either side and past either end. */
const stripsOf = (areas: readonly Edged[], reach: number): Polygon[] =>
  areas.flatMap(({ edges }) =>
    edges.flatMap(([a, b]) => {
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (!(length > 0)) return [];
      const [dx, dy] = [((b[0] - a[0]) / length) * reach, ((b[1] - a[1]) / length) * reach];
      const at = (p: Pt, along: number, off: number): Pt => [
        Math.round(p[0] + along * dx - off * dy),
        Math.round(p[1] + along * dy + off * dx),
      ];
      return [{ outer: [at(a, -1, -1), at(b, 1, -1), at(b, 1, 1), at(a, -1, 1)] }];
    }),
  );

type Footprint = { plan: Polygon; box: Edged["box"]; lining: boolean };

/** Which side of the stretch's line, 1 or -1, the room is on, looked for just past its edge. */
function inward({ dx, dy, origin, from, span, offset, other }: Contact, cuts: SlabCuts): 1 | -1 | undefined {
  if (!cuts.charge(other.edges.length)) return;
  const [t, d] = [from + span / 2, offset + 2 * CLEAR_UM];
  const point: Pt = [Math.round(origin[0] + t * dx - d * dy), Math.round(origin[1] + t * dy + d * dx)];
  let inside = false;
  for (const [a, b] of other.edges) if (passes(point, a, b)) inside = !inside;
  return inside ? 1 : -1;
}

/** Whether the room's edge crosses the line of the wall's face along the stretch. */
const crosses = ({ offsets: [a, b] }: Contact): boolean => Math.min(a, b) < -CLEAR_UM && Math.max(a, b) > CLEAR_UM;

/** How much further along the face the stretch goes at either end than square from the room's corner there: as far as
 * the room's other edge at that corner, run on, comes to the face. Without it an askew edge leaves a wedge open. */
function wedges(run: Contact, dir: 1 | -1): [number, number] {
  const { dx, dy, origin, from, span, offsets, other, length } = run;
  return [0, 1].map((k) => {
    const [t, off, out] = [from + k * span, offsets[k] as number, k ? 1 : -1];
    const deep = dir * off;
    if (deep <= CLEAR_UM) return 0;
    const corner: Pt = [origin[0] + t * dx - off * dy, origin[1] + t * dy + off * dx];
    let most = 0;
    for (const [a, b] of other.edges)
      for (const [end, start] of [
        [a, b],
        [b, a],
      ] as const) {
        if (Math.hypot(end[0] - corner[0], end[1] - corner[1]) > 2) continue;
        const [x, y] = [end[0] - start[0], end[1] - start[1]];
        // Along the face, outward, and towards it.
        const [on, down] = [out * (x * dx + y * dy), -dir * (y * dx - x * dy)];
        if (down > 0 && on > 0 && on <= down) most = Math.max(most, (on / down) * deep);
      }
    return Math.min(most, k ? Math.max(0, length - t) : t);
  }) as [number, number];
}

/**
 * What lies between the wall's face and the room's edge, on side `dir` of the face, no shallower than `least`, `past`
 * further at either end and `deeper` into the room. The edge may be askew to the face, and may cross it.
 */
function gapOf(run: Contact, dir: 1 | -1, least: number, past = 0, deeper = 0): Polygon | undefined {
  const [w0, w1] = past ? [0, 0] : wedges(run, dir);
  const { dx, dy, origin, from, span, offsets } = run;
  const rise = (offsets[1] - offsets[0]) / span;
  const deep = (t: number): number => dir * (offsets[0] + rise * (t - from)) + deeper;
  let [t0, t1] = [from - past, from + span + past];
  const [d0, d1] = [deep(t0), deep(t1)];
  if (least <= 0 && d0 <= 0 && d1 <= 0) return;
  const turn = d0 < least !== d1 < least ? t0 + ((t1 - t0) * (least - d0)) / (d1 - d0) : undefined;
  if (turn !== undefined && least <= 0) {
    if (d0 < least) t0 = turn;
    else t1 = turn;
  }
  const at = (t: number, d: number): Pt => [
    Math.round(origin[0] + t * dx - dir * d * dy),
    Math.round(origin[1] + t * dy + dir * d * dx),
  ];
  const bent = turn !== undefined && least > 0 ? [at(turn, least)] : [];
  const all = [
    at(t0 - w0, 0),
    at(t1 + w1, 0),
    at(t1, Math.max(least, deep(t1))),
    ...bent,
    at(t0, Math.max(least, deep(t0))),
  ];
  const ring = all.filter((p, i) => {
    const q = all[(i + 1) % all.length] as Pt;
    return p[0] !== q[0] || p[1] !== q[1];
  });
  if (ring.length < 3) return;
  return { outer: dir > 0 ? ring : ring.reverse() };
}

/** Can a stretch reach the room across the gap? A wall along the gap bars it.
 * A perpendicular wall merely divides it into stretches that still reach both sides.
 * `lined` when only partitions bar it: a full-height lining stands inside the wall that carries the roof.
 * `clear`: the parts of the gap that reach both sides, partitions in it or not. */
function reachesRoom(
  p: Polygon,
  run: Contact,
  walls: BoxIndex<Footprint>,
  cuts: SlabCuts,
): { clear: Polygon[]; lined: boolean } | undefined {
  // Look towards the room's interior even if its edge is on the wall face or just past it.
  // Otherwise the gap can lie entirely inside a flush garden wall.
  const { dx, dy, origin, from, span, offsets } = run;
  const dir = cuts.charge(2 * run.other.edges.length) ? inward(run, cuts) : undefined;
  const least = 2 * CLEAR_UM;
  const strip = dir && gapOf(run, dir, least);
  if (!dir || !strip) return;
  const near = walls.near(boxOf(strip.outer));
  if (!near) return;
  const past = (others: readonly Polygon[]): Polygon[] | undefined => {
    if (!others.length) return [strip];
    const cut = cuts.cut(strip, others, "roof");
    if (!cut || !cuts.charge(cut.clear.length)) return;
    const both: Polygon[] = [];
    for (const piece of cut.clear) {
      if (!cuts.charge(piece.outer.length)) return;
      let wall = false;
      let room = false;
      for (const [x, y] of piece.outer) {
        const [tx, ty] = [x - origin[0], y - origin[1]];
        const d = dir * (ty * dx - tx * dy);
        const edge = offsets[0] + ((offsets[1] - offsets[0]) * (tx * dx + ty * dy - from)) / span;
        wall ||= Math.abs(d) <= CLEAR_UM;
        room ||= Math.abs(d - Math.max(least, dir * edge)) <= CLEAR_UM;
      }
      if (wall && room) both.push(piece);
    }
    return both;
  };
  const others = near.filter(({ plan }) => plan !== p);
  const all = past(others.map((o) => o.plan));
  if (!all || !others.some((o) => o.lining)) return all && { clear: all, lined: false };
  const clear = past(others.flatMap((o) => (o.lining ? [] : [o.plan])));
  return clear && { clear, lined: all.length === 0 };
}

/** Whether the stretch is on the wall's own near face, with a gap between it and the room: not on its far face, nor with
 * the room's edge on the face or inside the wall. */
function facesRoom(p: Polygon, run: Contact, cuts: SlabCuts): 1 | -1 | false | undefined {
  const { dx, dy, origin, from, span, offset, distance } = run;
  if (distance <= CLEAR_UM) return false;
  // Where the edge crosses the face, the gap is on the room's own side of it.
  const dir = crosses(run) || Math.abs(offset) <= CLEAR_UM ? inward(run, cuts) : offset > 0 ? 1 : -1;
  if (!dir) return;
  const rings = [p.outer, ...(p.holes ?? [])];
  if (!cuts.charge(rings.reduce((n, r) => n + r.length, 0))) return;
  const [t, d] = [from + span / 2, dir * CLEAR_UM];
  const point: Pt = [Math.round(origin[0] + t * dx - d * dy), Math.round(origin[1] + t * dy + d * dx)];
  let within = false;
  for (const r of rings)
    for (const [i, a] of r.entries()) if (passes(point, a, r[(i + 1) % r.length] as Pt)) within = !within;
  return within ? false : dir;
}

/** From the room across a lining or an open gap, over the wall's whole thickness and as far past either end. */
function acrossGap(run: Contact, dir: 1 | -1, thickness: number): Polygon {
  const { dx, dy, origin, from, span, offsets, distance } = run;
  const offset = dir * Math.max(CLEAR_UM, dir * offsets[0], dir * offsets[1]);
  const far = -dir * (thickness + CLEAR_UM);
  const past = distance + thickness + CLEAR_UM;
  const at = (t: number, d: number): Pt => [
    Math.round(origin[0] + t * dx - d * dy),
    Math.round(origin[1] + t * dy + d * dx),
  ];
  const ring = [
    at(from - past, offset),
    at(from + span + past, offset),
    at(from + span + past, far),
    at(from - past, far),
  ];
  return { outer: dir < 0 ? ring : ring.reverse() };
}

/** A stretch of a wall's near face, the side its gap is on and the room across it. */
interface Gap {
  run: Contact;
  dir: 1 | -1;
  room: Polygon;
}
/** A piece of the floor between a wall and the rooms beside it. */
interface Gapped {
  plan: Polygon;
  rooms: Polygon[];
}

/**
 * The corners neither of two gaps reaches: where they cross, each run on past its ends. Two in one line have none but
 * at a corner of the room, for what is between them there is another gap, a shaft say.
 */
function cornersOf(gaps: readonly Gap[], widest: number, cuts: SlabCuts): Gapped[] | undefined {
  const out: Gapped[] = [];
  const past = widest + CLEAR_UM;
  const endsOf = ({ run: { dx, dy, origin, from, span, offsets } }: Gap): Pt[] =>
    [0, 1].map((k): Pt => {
      const [t, d] = [from + k * span, offsets[k] as number];
      return [origin[0] + t * dx - d * dy, origin[1] + t * dy + d * dx];
    });
  const read = gaps.map((g) => {
    const plain = gapOf(g.run, g.dir, 0, past);
    return { g, ends: endsOf(g), plain, box: plain && boxOf(plain.outer) };
  });
  for (const [i, a] of read.entries()) {
    if (!cuts.charge(read.length - i)) return;
    for (const b of read.slice(i + 1)) {
      if (!a.box || !b.box || !a.plain || !b.plain) continue;
      const [p, q] = [a.g.run, b.g.run];
      const cos = Math.abs(p.dx * q.dx + p.dy * q.dy);
      const shared = a.ends.some((e) => b.ends.some((f) => Math.hypot(e[0] - f[0], e[1] - f[1]) <= 2 * CLEAR_UM));
      if (cos > 0.9 && !shared) continue;
      // Askew, the square end of one gap and the other's edge leave a wedge between them: it is as deep as this.
      const more = cos > 1e-6 ? cos * Math.max(p.distance, q.distance) : 0;
      const reach = more + CLEAR_UM;
      if (a.box[0] > b.box[2] + reach || b.box[0] > a.box[2] + reach) continue;
      if (a.box[1] > b.box[3] + reach || b.box[1] > a.box[3] + reach) continue;
      const [one, two] = more ? [a, b].map(({ g }) => gapOf(g.run, g.dir, 0, past, more)) : [a.plain, b.plain];
      const split = one && two && cuts.cut(one, [two], "roof");
      if (!split) return;
      for (const plan of split.under) out.push({ plan, rooms: [a.g.room, b.g.room] });
    }
  }
  return out;
}

/**
 * What of each wall carries the slab over `areas`: its stretch along them. A wall that only ends at one, as a garden
 * wall may, carries it as far as the walls along it are thick, for the corner that the two share may be its own.
 * `between`: the floor left between the rooms and a wall that is reached across a gap, which the slab goes over too.
 */
function besideOpen(
  walls: readonly Wall[],
  areas: readonly Edged[],
  rooms: ReadonlyMap<Edged, Polygon>,
  cuts: SlabCuts,
  unread: (p: Polygon) => void,
): { out: Map<Wall, Polygon[]>; between: Gapped[] } {
  const out = new Map<Wall, Polygon[]>(walls.map((w) => [w, []]));
  const take = (w: Wall, p: Polygon, strips: readonly Polygon[]): void => {
    const split = cuts.cut(p, strips, "roof");
    if (!split) unread(p);
    else pushAll(out.get(w) as Polygon[], split.clear.length ? split.under.filter((q) => !thinStrip(q)) : [p]);
  };
  const strips = new Map<number, Polygon[]>();
  const gaps: Polygon[] = [];
  const between: Gapped[] = [];
  const met: Gap[] = [];
  const ends: Array<[Wall, Polygon]> = [];
  // End strips may be as wide as another wall. Include thinner runs behind it in
  // the same visibility check, regardless of the order of the walls.
  const index = new BoxIndex<Footprint>((n) => cuts.charge(n));
  let widest = 0;
  const file = () => {
    if (!cuts.charge(walls.length)) return false;
    for (const w of walls) {
      widest = Math.max(widest, w.thickness);
      if (!cuts.charge(w.footprint.length)) return false;
      for (const plan of w.footprint) {
        if (!cuts.charge(plan.outer.length)) return false;
        index.add({ plan, box: boxOf(plan.outer), lining: w.category !== "exterior" });
      }
    }
    return true;
  };
  const ready = file();
  let reach = 0;
  for (const w of walls)
    for (const p of w.footprint) {
      const runs: Contact[] = [];
      const near =
        ready &&
        contact(edged(p), areas, cuts, widest + CLEAR_UM, (hit) => {
          if (hit.span > w.thickness + CLEAR_UM) runs.push(hit);
        });
      // A nearer room may be behind a second wall. Try the remaining stretches in distance order.
      const n = runs.length;
      if (near === false || near === undefined || (n > 1 && !cuts.charge(n * Math.ceil(Math.log2(n))))) {
        unread(p);
        continue;
      }
      const limit = w.thickness / 2 + CLEAR_UM;
      const own: Polygon[] = [];
      let plain = false;
      let seen = false;
      let read = true;
      for (const hit of runs.sort((a, b) => a.distance - b.distance)) {
        const facing = facesRoom(p, hit, cuts);
        // One stretch settles the strips as wide as the wall. Only a face with a gap before it can need more.
        if (facing === false && (plain || seen)) continue;
        const clear = facing !== undefined && cuts.charge(1) ? reachesRoom(p, hit, index, cuts) : undefined;
        if (clear === undefined) {
          read = false;
          break;
        }
        // One whose edge crosses the face is reached, whatever stands in the gap.
        if (!clear.clear.length && !(hit.distance > CLEAR_UM && Math.abs(hit.offset) <= CLEAR_UM)) continue;
        seen = true;
        if (facing) {
          const room = rooms.get(hit.other) as Polygon;
          for (const plan of clear.clear) between.push({ plan, rooms: [room] });
          met.push({ run: hit, dir: facing, room });
        }
        if (hit.distance <= limit && !(facing && clear.lined)) {
          // The strip along the room's edge is as wide as the wall: not enough for one that leans away from it.
          if (facing && Math.abs(hit.offsets[0] - hit.offsets[1]) > CLEAR_UM)
            own.push(acrossGap(hit, facing, w.thickness));
          if (plain) continue;
          plain = true;
          reach = Math.max(reach, hit.distance <= CLEAR_UM ? w.thickness : w.thickness / 2);
        } else if (facing) own.push(acrossGap(hit, facing, w.thickness));
      }
      if (!read) {
        unread(p);
        continue;
      }
      if (n && !seen) continue;
      if (plain) {
        const at = strips.get(w.thickness) ?? stripsOf(areas, w.thickness + CLEAR_UM);
        strips.set(w.thickness, at);
        take(w, p, own.length ? [...at, ...own] : at);
      } else if (own.length) take(w, p, own);
      // A blocked near face cannot turn into a corner through the wall's far face.
      else if (!runs[0] || runs[0].distance > limit) ends.push([w, p]);
      pushAll(gaps, own);
    }
  const near = [...(reach > 0 ? stripsOf(areas, reach) : []), ...gaps];
  if (near.length) for (const [w, p] of ends) take(w, p, near);
  const corners = cornersOf(met, widest, cuts);
  if (corners) pushAll(between, corners);
  else for (const { run, dir } of met) unread(gapOf(run, dir, 2 * CLEAR_UM) as Polygon);
  return { out, between };
}

/** Both assumed-roof paths start the width check with a valid piece.
 * If its allowance runs out, the cut already made is still usable. */
export function defaultRoofPieces(lv: Level, cuts: SlabCuts, ledger: Assumption[]) {
  const record = (rule: string, p: Polygon, field: string): void => {
    ledger.push({
      kind: "roof",
      id: `L${lv.level}`,
      field,
      value: planArea([p]) / (MM * MM),
      provenance: "derived",
      rule,
    });
  };
  const omit = (p: Polygon): void => record("roof-default-cut-unresolved", p, "omitted_mm2");
  const uncut = (p: Polygon): void => record("roof-default-cut-unresolved", p, "uncut_mm2");
  const keep = (p: Polygon): Polygon[] => {
    const before = cuts.refused;
    const parts = tidyRings(p) && wideParts(p, cuts, (s) => record("roof-default-sliver", s, "omitted_mm2"));
    if (parts) return parts;
    if (cuts.refused !== before) {
      uncut(p);
      return [p];
    }
    omit(p);
    return [];
  };
  return { omit, uncut, keep };
}

/** An edge this near (µm) a chord lies on it: a cut rounds each corner to a micrometre. */
const CHORD_UM = 2;

/** The chords of `lv`'s curved walls: every edge of a wall with an end in `samples`, which hold one end of each chord. */
function chordsOf(lv: Level, samples: readonly Pt[]): Edged {
  const inside = new Set(samples.map((p) => p.join(",")));
  const edges = lv.walls
    .flatMap((w) => w.body)
    .flatMap((b) => edged(b).edges)
    .filter(([a, b]) => inside.has(a.join(",")) || inside.has(b.join(",")));
  return { edges, box: edged({ outer: edges.flat() }).box };
}

/**
 * Record the floor beside the rooms laid over that the walls hold and the plan draws no `room` for, where neither a
 * roof nor the slab comes over it: a room drawn further from its walls than the thickest of them leaves one all round.
 * No slab is laid there, for a shaft looks the same; the ledger says how much is open. It has an allowance of its own,
 * so that asking takes nothing from the slab.
 *
 * A room drawn to a curved wall has other chords than the wall has, up to `curveTolMm` apart: a piece along such a
 * chord and no wider on the average is that and no floor. Any other is a gap from the default tolerance on.
 */
function openFloor(
  lv: Level,
  rooms: readonly Polygon[],
  over: readonly Polygon[],
  ledger: Assumption[],
  curveTolMm: number,
): void {
  const cuts = new SlabCuts();
  const told = (value: Record<string, unknown>, rule: string): void => {
    ledger.push({ kind: "roof", id: `L${lv.level}`, field: "beside_open", value, provenance: "derived", rule });
  };
  const areas = rooms.map(edged);
  let chords: Edged | undefined;
  /** Whether `p` lies along a chord of a curved wall; `undefined` past the allowance. */
  const curved = (p: Polygon): boolean | undefined => {
    if (!lv.wallArcPoints) return false;
    chords ??= chordsOf(lv, lv.wallArcPoints);
    // Asked of the chord, for a piece's own edge may be too short to give a direction.
    const along = contact(chords, [edged(p)], cuts, CHORD_UM);
    return along === undefined ? undefined : along > ALONG_UM;
  };
  let open: number | undefined = 0;
  let count = 0;
  for (const p of undrawnOf(lv, cuts) ?? [undefined]) {
    const along = p && contact(edged(p), areas, cuts);
    // Along a room by more than `undrawnOf` takes for an edge: one that only meets it at a corner is not beside it.
    if (along !== undefined && along <= ALONG_UM) continue;
    const left = p && along !== undefined && cuts.cut(p, over, "roof");
    if (!left) {
      open = undefined;
      break;
    }
    const wide = left.clear.filter((q) => !thinStrip(q) && !isSliver(q) && planArea([q]) > OVERLAP_MIN_UM2);
    const slivers = wide.map((q) => isSliver(q, curveTolMm) && curved(q));
    if (slivers.includes(undefined)) {
      open = undefined;
      break;
    }
    const bare = wide.filter((_, i) => !slivers[i]);
    count += bare.length;
    open += planArea(bare);
  }
  if (open === undefined) told({ reason: "could not be told" }, "roof-beside-gap-unresolved");
  else if (count) told({ areas: count, mm2: Math.round(open / (MM * MM)) }, "roof-beside-gap-open");
}

/** The slab's pieces over {@link besideRoof}'s areas and the walls there. `follows`: the walls whose top the roofs give; `z`: its underside. */
export function layBeside(
  lv: Level,
  roofs: readonly Overhead[],
  { gaps, cuts, partial }: BesideRoof,
  follows: { has: (wall: string) => boolean },
  ledger: Assumption[],
  slabDepth: number,
  z: number,
  curveTolMm: number,
): Polygon[] {
  const { omit, uncut, keep } = defaultRoofPieces(lv, cuts, ledger);
  // The sloping top must be above the slab's underside and its underside below
  // the slab's top for their volumes to overlap.
  const clear = z + slabDepth + ROOF_BUILDUP_MM * MM;
  const crossing: Polygon[] = [];
  for (const r of roofs) {
    if (!r.polygon || !r.rooms) continue;
    for (const plane of r.planes ?? []) {
      if (!cuts.charge(plane.z.length)) {
        uncut(ringOf(plane));
        continue;
      }
      if (!plane.z.some((h) => h > z) || !plane.z.some((h) => h < clear)) continue;
      const bands = planeBands(plane, z, clear, cuts);
      if (bands) pushAll(crossing, bands.body);
      else uncut(ringOf(plane));
    }
  }
  const pieces: Polygon[] = [];
  /** Lay `p` but for `region` and the parts occupied by the lapping slopes. */
  const lay = (p: Polygon, region: readonly Polygon[]): void => {
    const split =
      cuts.charge(crossing.length) && cuts.cut(p, crossing.length ? [...region, ...crossing] : region, "roof");
    if (!split) {
      omit(p);
      return;
    }
    for (const q of split.under.length ? split.clear : [p]) pushAll(pieces, keep(q));
  };
  const outlines = new Map(roofs.map((r) => [r, ringOf(r)]));
  for (const p of gaps)
    lay(p, [...roofs.filter((r) => coversRoom(r, p)).map((r) => outlines.get(r) as Polygon), ...pieces]);
  if (gaps.length) {
    const known = new Set(gaps);
    const covered = areasOf(lv).filter((p) => !known.has(p));
    const laid = [...pieces, ...roofs.filter((r) => !r.planes).map((r) => outlines.get(r) as Polygon)];
    const areas = gaps.map(edged);
    const planes = roofs.flatMap((r) => (r.planes ?? []).map(ringOf));
    const field = roofField(roofs);
    const corners = planes.reduce((n, p) => n + p.outer.length, 0);
    const standing = lv.walls.filter((w) => !w.heightAuthored || w.height >= lv.storeyHeight);
    const beside = partial
      ? besideOpen(standing, areas, new Map(areas.map((a, i) => [a, gaps[i] as Polygon])), cuts, omit)
      : undefined;
    for (const w of standing) {
      for (const p of beside?.out.get(w) ?? (partial ? [] : w.footprint)) {
        // A wall along an area laid carries the slab's edge over its whole thickness, a covered room behind it or not.
        const along = contact(edged(p), areas, cuts, w.thickness);
        // One the roofs do not shape keeps its slab, though it stands through the planes. One they do keeps the slab
        // over what still ends at the storey's height: past their edge, or beside a room they only lap.
        let past = w.heightAuthored ? planes : [];
        if (field && follows.has(w.id)) {
          if (!cuts.charge(p.outer.length * corners)) {
            omit(p);
            continue;
          }
          const parts: WallPart[] = [];
          field.solid(p, 0, 0, { thickness: w.thickness, outside: w.height, parts });
          past = parts.flatMap((x) => (x.roof ? [x.poly] : []));
        }
        lay(p, [...past, ...laid, ...(along ? [] : covered)]);
      }
    }
    // Cut by the roofs that cut the slab over the rooms it is beside, and by no other.
    for (const { plan, rooms } of beside?.between ?? []) {
      if (!cuts.charge(roofs.length)) {
        omit(plan);
        continue;
      }
      const over = roofs.filter((r) => rooms.some((room) => coversRoom(r, room)));
      lay(plan, [...pieces, ...over.map((r) => outlines.get(r) as Polygon), ...covered]);
    }
  }
  if (partial) openFloor(lv, gaps, [...outlines.values(), ...pieces], ledger, curveTolMm);
  if (pieces.length)
    ledger.push({
      kind: "roof",
      id: `L${lv.level}`,
      field: "ring",
      value: partial ? BESIDE_PARTIAL_ROOF : BESIDE_ROOF,
      provenance: "default",
      rule: "roof-default-footprint",
    });
  return pieces;
}
