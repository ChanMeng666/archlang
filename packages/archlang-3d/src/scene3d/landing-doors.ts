/** A door belongs to the storey it is written on. Only its cut continues upstairs (RM9.481). */
import type { RWall } from "@chanmeng666/archlang";
import { RoofCuts, roofField, roofsOver, wallFollows } from "../mesh/roof.js";
import { boxOf, planArea, type Rect, rectPolygon, SLAB_MM, slabPlan } from "../mesh/slab.js";
import { roundUm, um } from "../units.js";
import type { Storey } from "./build.js";
import type { Assumption, Level, Opening, Polygon, Ring3, StairLanding, Wall } from "./types.js";

/** A cut without a second set of trim, leaf or floor-level passage. */
export const fromBelow = (o: Opening): boolean => o.kind === "opening" && o.source.kind === "door";

/** Reuse the polygon, so the allowance's box table holds one entry per slot,
 * not one for every pair of doors along the wall. */
class DoorCuts extends RoofCuts {
  private readonly slots = new Map<Opening, Polygon>();
  slot(o: Opening): Polygon {
    let p = this.slots.get(o);
    if (!p) {
      p = { outer: o.cut };
      this.slots.set(o, p);
    }
    return p;
  }
}

const LIMIT = "exceeds the geometry budget";
const MISSING = "could not cut both jambs in one aligned upper wall segment";

/** The core admits a landing door on a straight, axis-aligned segment only. Match the actual
 * run, in either direction, including the closing segment. Wall ids need not match across levels. */
function spans(w: RWall, o: Opening): boolean {
  const [p, q] = o.jambs;
  const u = p[0] === q[0] ? 1 : 0;
  const v = u === 0 ? 1 : 0;
  const across = v === 0 ? "x" : "y";
  const along = u === 0 ? "x" : "y";
  const n = w.points.length;
  for (let i = 0; i < (w.closed ? n : n - 1); i++) {
    if (w.arcs?.[i]) continue;
    const a = w.points[i]!;
    const b = w.points[(i + 1) % n]!;
    if (um(a[across]) !== p[v] || um(b[across]) !== p[v]) continue;
    if (
      um(Math.min(a[along], b[along])) <= Math.min(p[u], q[u]) &&
      um(Math.max(a[along], b[along])) >= Math.max(p[u], q[u])
    )
      return true;
  }
  return false;
}

/** The door removes the upper wall's own thickness. A window, even with a higher sill,
 * or an existing passage owns its full slot. Do not union openings or leave half a cut. */
function cutWall(upper: Level, wall: Wall, o: Opening, head: number, cuts: DoorCuts): string | undefined {
  const [p, q] = o.jambs;
  const dx = p[0] === q[0] ? wall.thickness / 2 : 0;
  const dy = p[1] === q[1] ? wall.thickness / 2 : 0;
  const slot = rectPolygon([
    roundUm(Math.min(p[0], q[0]) - dx),
    roundUm(Math.min(p[1], q[1]) - dy),
    roundUm(Math.max(p[0], q[0]) + dx),
    roundUm(Math.max(p[1], q[1]) + dy),
  ]);
  if (!cuts.charge(upper.openings.length + wall.body.length)) return LIMIT;
  for (const other of upper.openings) {
    const overlap = cuts.shared(slot, cuts.slot(other));
    if (overlap === undefined) return LIMIT;
    if (overlap > 0) return `opening above: ${other.kind} ${other.id}`;
  }
  const body: Polygon[] = [];
  let removed = 0;
  for (const part of wall.body) {
    const split = cuts.divide(part, [slot]);
    if (!split) return cuts.refused ? LIMIT : MISSING;
    body.push(...split.clear);
    removed += planArea(split.under);
  }
  if (!removed || removed !== planArea([slot])) return MISSING;
  const id = `${o.id}#above`;
  wall.body = body;
  wall.cuts.push(id);
  upper.openings.push({
    id,
    kind: "opening",
    source: o.source,
    host: wall.id,
    cut: slot.outer,
    centre: o.centre,
    jambs: o.jambs,
    width: o.width,
    sill: 0,
    head,
  });
}

/** The slab and the walker must agree on the whole threshold. Either wall
 * may be thicker. The core also accepts a gap of half a grid to the landing. */
export function threshold(o: Opening, landing: StairLanding | undefined, above?: Ring3): Rect {
  const band = boxOf(above ? [...o.cut, ...above] : o.cut);
  if (!landing) return band;
  const [a, b] = o.jambs;
  const across = a[0] === b[0] ? 0 : 1;
  const far = across === 0 ? 2 : 3;
  const start = landing.at[across];
  const end = start + (across === 0 ? landing.size.w : landing.size.h);
  if (a[across] < (start + end) / 2) band[far] = Math.max(band[far], start);
  else band[across] = Math.min(band[across], end);
  return band;
}

/** Read the slab as laid, including holes the slab builder had to refuse. */
function covered(area: Polygon, pieces: Polygon[], cuts: DoorCuts): boolean | undefined {
  if (!cuts.charge(pieces.length)) return;
  for (const p of pieces) {
    const overlap = cuts.shared(area, p);
    if (overlap === undefined) return;
    if (overlap > 0) return true;
  }
  return false;
}

/** Charge each wall and its actual segments before looking for a host. */
function continueAbove(
  o: Opening,
  upper: Level,
  walls: readonly RWall[],
  head: number,
  cuts: DoorCuts,
): number | string {
  if (!cuts.charge(walls.length)) return LIMIT;
  for (const [k, w] of walls.entries()) {
    if (!cuts.charge(w.points.length)) return LIMIT;
    if (!spans(w, o)) continue;
    const wall = upper.walls[k]!;
    if (head > wall.height) return "the upper wall does not reach the head";
    return cutWall(upper, wall, o, head, cuts) ?? wall.height;
  }
  return MISSING;
}

/** One geometry allowance for all the building's landing doors, including the scans,
 * intersections and local splits. Only the freshly assembled levels change here. */
export function openLandingDoors(levels: Level[], storeys: readonly Storey[], ledger: Assumption[]): void {
  const cuts = new DoorCuts();
  for (const [i, lv] of levels.entries()) {
    if (!lv.openings.some((o) => o.on)) continue;
    const upper = levels[i + 1];
    const walls = storeys[i + 1]?.ir.walls;
    const tops = new Map(lv.walls.map((w) => [w.id, w.height]));
    const stairs = new Map(lv.stairs.map((s) => [s.id, s]));
    let pieces: Polygon[] | null | undefined;
    for (const o of lv.openings) {
      const top = tops.get(o.host);
      if (!o.on || top === undefined) continue;
      const rise = upper ? upper.elevation - lv.elevation : top;
      const head = o.head - rise;
      if (head <= 0 && (!upper || head <= -(upper.slab ?? SLAB_MM * 1000))) continue;
      const landing = stairs.get(o.on.stair)?.landings?.[o.on.landing - 1];
      let slab = false;
      const continuation = (): number | string => {
        if (!upper || !walls) return MISSING;
        if (!landing) return LIMIT;
        if (pieces === undefined) {
          if (!cuts.charge(upper.voids.length + upper.footprint.length + upper.floors.length)) return LIMIT;
          pieces = slabPlan(upper, [], (n) => cuts.charge(n))?.pieces ?? null;
        }
        if (!pieces) return LIMIT;
        const {
          at: [x, y],
          size: { w, h },
        } = landing;
        const cover = covered(rectPolygon([x, y, x + w, y + h]), pieces, cuts);
        if (cover === undefined) return LIMIT;
        slab = cover;
        // A tall projecting host may already contain the whole opening. A
        // second wall standing over the door would still need its own cut.
        if (head <= 0) return Math.max(0, top - rise);
        if (o.head <= top) {
          const overDoor = covered(cuts.slot(o), pieces, cuts);
          if (overDoor === undefined) return LIMIT;
          if (!overDoor) return top - rise;
        }
        return continueAbove(o, upper, walls, head, cuts);
      };
      const result = continuation();
      if (typeof result === "string") {
        ledger.push({
          kind: "door",
          id: o.id,
          field: `head_mm(L${lv.level})`,
          value: {
            drawn_low: "on a stair landing: its opening and leaf stop under the storey above",
            sill_mm: o.sill / 1000,
            head_mm: o.head / 1000,
            wall_mm: top / 1000,
            reason: result,
          },
          provenance: "derived",
          rule: "landing-door-stops-at-storey-top",
        });
        continue;
      }
      o.on.top = rise + result;
      if (slab && upper) {
        o.on.slab = true;
        ledger.push({
          kind: "door",
          id: o.id,
          field: `slab(L${upper.level})`,
          value: "The slab over the landing crosses the doorway. Leave a void over the whole landing.",
          provenance: "derived",
          rule: "landing-door-slab-crosses",
        });
      }
    }
  }
}

/** The adapter has now settled the roof carries and joints. Use the same low point as
 * the upper lintel for the single leaf and its trim below. The upper cut was counted
 * as a whole trimmed opening by the roof allowances, but builds no trim of its own. */
export function fitLandingDoors(upper: Level, lower: Level | undefined, levels: readonly Level[]): void {
  if (!lower || !(upper.roofs.length || upper.carried?.length)) return;
  const slots = upper.openings.filter(fromBelow);
  if (!slots.length) return;
  const field = roofField(roofsOver(upper, levels));
  if (!field) return;
  const doors = new Map(lower.openings.map((o) => [o.id, o.on]));
  const walls = new Map(upper.walls.map((w) => [w.id, w]));
  const follows = new Map<Wall, boolean>();
  for (const slot of slots) {
    const wall = walls.get(slot.host);
    const on = doors.get(slot.source.id);
    if (!wall || on?.top === undefined) continue;
    if (!follows.has(wall)) follows.set(wall, wall.followsRoof ?? wallFollows(field, wall, wall.footprint));
    if (!follows.get(wall)) continue;
    const { low } = field.solid({ outer: slot.cut }, 0, 0, { outside: wall.height, thickness: wall.thickness });
    on.top = Math.min(on.top, upper.elevation - lower.elevation + low);
  }
}
