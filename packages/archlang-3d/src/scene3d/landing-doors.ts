/** A door belongs to the storey it is written on. Only its cut continues upstairs (RM9.481). */
import type { RWall } from "@chanmeng666/archlang";
import { RoofCuts, roofField, roofsOver, wallFollows } from "../mesh/roof.js";
import { boxOf, planArea, type Rect, rectPolygon } from "../mesh/slab.js";
import { SlabCuts } from "../mesh/slab-cuts.js";
import { storeySlab } from "../mesh/slab-outdoor.js";
import { slabBottom } from "./slab-height.js";
import { roundUm, um } from "../units.js";
import type { Storey } from "./build.js";
import type { Assumption, Level, Opening, Polygon, Pt, Ring3, StairLanding, Wall } from "./types.js";
import { pushAll } from "../many.js";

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

/** A straight run may cross the first vertex of a closed wall. One pass over
 * the charged segments joins consecutive collinear edges only. Return the
 * upper centreline, which may move when wall faces stay flush. */
function alignedRun(w: RWall, o: Opening, thickness: number): number | undefined {
  const [p, q] = o.jambs;
  const u = p[0] === q[0] ? 1 : 0;
  const v = u === 0 ? 1 : 0;
  const across = v === 0 ? "x" : "y";
  const along = u === 0 ? "x" : "y";
  const n = w.points.length;
  const lo = Math.min(p[u], q[u]);
  const hi = Math.max(p[u], q[u]);
  const shift = Math.abs(um(w.thickness) - thickness);
  let prefix = true;
  let first: number | undefined;
  let start: number | undefined;
  for (let i = 0; i < (w.closed && n > 2 ? n : n - 1); i++) {
    const a = w.points[i]!;
    const b = w.points[(i + 1) % n]!;
    const line = um(a[across]);
    if (w.arcs?.[i] || um(b[across]) !== line || (line !== p[v] && Math.abs(line - p[v]) * 2 !== shift)) {
      prefix = false;
      start = undefined;
      continue;
    }
    start ??= um(a[along]);
    const end = um(b[along]);
    if (prefix) first = end;
    const to = i === n - 1 ? (first ?? end) : end;
    if (Math.min(start, to) <= lo && Math.max(start, to) >= hi) return line;
  }
}

/** The continuation is on the upper wall's own axis, even when its face is what lines up. */
function upperSlot(o: Opening, wall: Wall, line: number): Opening {
  const vertical = o.jambs[0][0] === o.jambs[1][0];
  const project = ([x, y]: Pt): Pt => (vertical ? [line, y] : [x, line]);
  const p = project(o.jambs[0]);
  const q = project(o.jambs[1]);
  const dx = vertical ? wall.thickness / 2 : 0;
  const dy = vertical ? 0 : wall.thickness / 2;
  const slot = rectPolygon([
    roundUm(Math.min(p[0], q[0]) - dx),
    roundUm(Math.min(p[1], q[1]) - dy),
    roundUm(Math.max(p[0], q[0]) + dx),
    roundUm(Math.max(p[1], q[1]) + dy),
  ]);
  return {
    id: `${o.id}#above`,
    kind: "opening",
    source: o.source,
    host: wall.id,
    cut: slot.outer,
    centre: project(o.centre),
    jambs: [p, q],
    width: o.width,
    sill: 0,
    head: 0,
  };
}

/** The door removes the upper wall's own thickness. A window, even with a higher sill,
 * or an existing passage owns its full slot. Do not union openings or leave half a cut. */
function cutWall(upper: Level, wall: Wall, o: Opening, cuts: DoorCuts): string | undefined {
  const slot = cuts.slot(o);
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
    pushAll(body, split.clear);
    removed += planArea(split.under);
  }
  if (!removed || removed !== planArea([slot])) return MISSING;
  wall.body = body;
  wall.cuts.push(o.id);
  upper.openings.push(o);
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

/**
 * Pay for one slab read per level even if two storeys' doors reach it. `carriedOnto`: the planes the core carries onto a
 * storey, whose own list (`Level.carried`) is not written yet. A `roof polygon` that this package carries itself is not
 * among them, and neither is the inside of a chimney, where no landing fits.
 */
function laidSlabs(levels: readonly Level[], cuts: DoorCuts, carriedOnto: (at: number) => Polygon[]) {
  const outdoors = new SlabCuts();
  const slabs = new Map<Level, Polygon[] | null>();
  return (lv: Level) => {
    const cached = slabs.get(lv);
    if (cached !== undefined) return cached;
    if (!cuts.charge(lv.voids.length + lv.footprint.length + lv.floors.length)) return null;
    const at = levels.indexOf(lv);
    const options = { pay: (n: number) => cuts.charge(n), carried: at > 0 ? carriedOnto(at - 1) : [] };
    const pieces = storeySlab(levels, at, [], outdoors, options)?.pieces ?? null;
    slabs.set(lv, pieces);
    return pieces;
  };
}

/** The walker can step this far beyond either face of an open threshold. */
export const WALK_RADIUS_UM = 150_000;

/** The threshold cut must never remove floor beyond the far face. */
function beyond(band: Rect, o: Opening, l: StairLanding): Polygon {
  const v = o.jambs[0][0] === o.jambs[1][0] ? 0 : 1;
  const end = v === 0 ? 2 : 3;
  const outside: Rect = [...band];
  if (o.centre[v] < l.at[v] + (v === 0 ? l.size.w : l.size.h) / 2) {
    outside[end] = band[v];
    outside[v] -= WALK_RADIUS_UM;
  } else {
    outside[v] = band[end];
    outside[end] += WALK_RADIUS_UM;
  }
  return rectPolygon(outside);
}

/** Charge each wall and its actual segments before looking for a host. */
function continuation(
  o: Opening,
  host: Wall,
  upper: Level,
  walls: readonly RWall[],
  projecting: boolean,
  cuts: DoorCuts,
): { wall: Wall; slot: Opening } | string | undefined {
  if (!cuts.charge(walls.length)) return LIMIT;
  let empty: { wall: Wall; slot: Opening } | undefined;
  for (const [k, w] of walls.entries()) {
    if (!cuts.charge(w.points.length)) return LIMIT;
    const line = alignedRun(w, o, host.thickness);
    const wall = upper.walls[k]!;
    if (line === undefined) continue;
    const slot = upperSlot(o, wall, line);
    // An already open lining can be the first aligned run. Prefer the wall
    // still needing a cut. A lone existing opening keeps its conflict check.
    if (!wall.cuts.length) return { wall, slot };
    const solid = covered(cuts.slot(slot), wall.body, cuts);
    if (solid === undefined) return LIMIT;
    if (solid) return { wall, slot };
    empty ??= { wall, slot };
  }
  if (empty) return empty;
  return projecting ? undefined : MISSING;
}

/** Another wall of `level` stands in the doorway's threshold `passage`: nothing may be cut through it. */
function wallAcross(level: Level, match: Wall | undefined, passage: Polygon, cuts: DoorCuts): boolean | undefined {
  if (!cuts.charge(level.walls.length)) return;
  for (const wall of level.walls) {
    if (wall === match) continue;
    const hit = covered(passage, wall.body, cuts);
    if (hit === undefined) return;
    if (hit) return true;
  }
  return false;
}

/**
 * A wall body excludes every cut. Only a clear passage from the floor of `level` up to `need` over it leaves a
 * second wall open across the threshold `passage`.
 */
function openingAcross(
  level: Level,
  match: Wall | undefined,
  passage: Polygon,
  need: number,
  cuts: DoorCuts,
): boolean | undefined {
  if (level.walls.length <= (match ? 1 : 0)) return false;
  if (!cuts.charge(level.openings.length)) return;
  for (const other of level.openings) {
    if (other.host === match?.id) continue;
    if (other.kind === "opening" && !fromBelow(other) && other.sill === 0 && other.head >= need) continue;
    const hit = cuts.shared(passage, cuts.slot(other));
    if (hit === undefined) return;
    if (hit > 0) return true;
  }
  return false;
}

const ACROSS = "another upper wall crosses the landing threshold";

/** One geometry allowance for all the building's landing doors, including the scans,
 * intersections and local splits. Only the freshly assembled levels change here. */
export function openLandingDoors(
  levels: Level[],
  storeys: readonly Storey[],
  ledger: Assumption[],
  carriedOnto: (at: number) => Polygon[] = () => [],
): void {
  const cuts = new DoorCuts();
  const laid = laidSlabs(levels, cuts, carriedOnto);
  for (const [i, lv] of levels.entries()) {
    if (!lv.openings.some((o) => o.on)) continue;
    const hosts = new Map(lv.walls.map((w) => [w.id, w]));
    const stairs = new Map(lv.stairs.map((s) => [s.id, s]));
    // The slots this loop adds to `lv` are another storey's doors: read the storey's own.
    for (const o of [...lv.openings]) {
      const own = hosts.get(o.host);
      if (!o.on || !own) continue;
      const on = o.on;
      const landing = stairs.get(on.stair)?.landings?.[on.landing - 1];
      const refused = (reason: string, wall: number, drawn?: "not built"): void => {
        ledger.push({
          kind: "door",
          id: o.id,
          field: `head_mm(L${lv.level})`,
          value: {
            ...(drawn
              ? { not_built: "on a stair landing over its own storey: the doorway could not be opened there" }
              : { drawn_low: "on a stair landing: its opening and leaf stop under the storey above" }),
            sill_mm: o.sill / 1000,
            head_mm: o.head / 1000,
            wall_mm: wall / 1000,
            reason,
          },
          provenance: "derived",
          rule: "landing-door-stops-at-storey-top",
        });
      };
      let slab: string | undefined;
      /**
       * The doorway from the storey `levels[b]` its sill stands in, through the wall `host` there (`off` over the
       * door's own floor), into the storey over that one: every check a landing door is opened by, and the cut in
       * the wall over it. The top the leaf and frame are built to (over the door's own floor); `undefined` where
       * the doorway ends under the storey above and nothing is to do; or why it cannot be opened.
       */
      const open = (b: number, host: Wall, off: number): number | string | undefined => {
        const base = levels[b] as Level;
        const upper = levels[b + 1];
        const third = levels[b + 2];
        const walls = storeys[b + 1]?.ir.walls;
        const top = off + host.height;
        const rise = upper ? upper.elevation - lv.elevation : top;
        const head = o.head - rise;
        if (head <= 0 && (!upper || o.head <= slabBottom(upper, base) - lv.elevation)) return;
        if (!upper || !walls) return MISSING;
        if (!landing) return LIMIT;
        const pieces = laid(upper);
        if (!pieces) return LIMIT;
        const {
          at: [x, y],
          size: { w, h },
        } = landing;
        const cover = covered(rectPolygon([x, y, x + w, y + h]), pieces, cuts);
        if (cover === undefined) return LIMIT;
        if (cover) slab = "The slab over the landing crosses the doorway. Leave a void over the whole landing.";
        // A projecting host needs no second cut only if there really is
        // no wall standing in the doorway. A void removes slab alone.
        let projecting = false;
        if (head > 0 && o.head <= top) {
          const overDoor = covered(cuts.slot(o), pieces, cuts);
          if (overDoor === undefined) return LIMIT;
          projecting = !overDoor;
        }
        const match = head > 0 ? continuation(o, host, upper, walls, projecting, cuts) : undefined;
        if (typeof match === "string") return match;
        const band = threshold(o, landing, match?.slot.cut);
        const passage = rectPolygon(band);
        // The full band is known only after projecting onto the upper wall.
        // A second leaf or a partition in the gap must stop the entire cut,
        // even when it was written before the wall we matched.
        if (head > 0) {
          const hit = wallAcross(upper, match?.wall, passage, cuts);
          if (hit === undefined) return LIMIT;
          if (hit) return match ? ACROSS : MISSING;
        }
        if (!cover) {
          const far = covered(beyond(band, o, landing), pieces, cuts);
          if (far === undefined) return LIMIT;
          if (far) slab = "The slab beyond the doorway blocks the passage. Extend the void past the far wall face.";
        }
        let limit = match ? rise + match.wall.height : top;
        // The single leaf and frame below must stop where the upper cut
        // meets the next slab. An accepted void there leaves them alone.
        if (third && limit > slabBottom(third, upper) - lv.elevation) {
          const next = laid(third);
          if (!next) return LIMIT;
          const hit = covered(passage, next, cuts);
          if (hit === undefined) return LIMIT;
          if (hit) limit = slabBottom(third, upper) - lv.elevation;
        }
        if (head > 0) {
          const hit = openingAcross(upper, match?.wall, passage, Math.min(o.head, limit) - rise, cuts);
          if (hit === undefined) return LIMIT;
          if (hit) return match ? ACROSS : MISSING;
        }
        if (match) {
          const { wall, slot } = match;
          if (head > wall.height && limit === rise + wall.height) return "the upper wall does not reach the head";
          // Over the floor it is cut from: 0 wherever the landing is under that floor.
          slot.sill = Math.max(0, o.sill - rise);
          slot.head = Math.min(o.head, limit) - rise;
          if (slot.head > 0) {
            const reason = cutWall(upper, wall, slot, cuts);
            if (reason) return reason;
          }
        }
        if (o.head > limit)
          ledger.push({
            kind: "door",
            id: o.id,
            field: `head_mm(L${lv.level})`,
            value: limit / 1000,
            provenance: "derived",
            rule: "head-at-slab-above",
          });
        return limit;
      };
      // The storey the doorway starts in: the door's own, or, on a stair that climbs past storeys (card RM9.576),
      // the one whose floor is the last at or under the landing. Heights stay over the door's own floor.
      let b = i;
      while (levels[b + 1] && (levels[b + 1] as Level).elevation - lv.elevation <= o.sill) b++;
      /** Nothing of it is built, and the storey's slab, the leaf and the walk read that (`on.unbuilt`). */
      const notBuilt = (reason: string, wall: number): void => {
        on.unbuilt = true;
        refused(reason, wall, "not built");
      };
      let result: number | string | undefined;
      let top = own.height;
      if (b === i || own.height > o.sill) {
        // In its own wall, as a landing door always was: also where that wall stands past the storey over it and the
        // landing is in that one. Further up the wall is not followed.
        if (b > i + 1) {
          notBuilt("its own wall passes more than one storey under the landing", own.height);
          continue;
        }
        result = open(i, own, 0);
        if (typeof result === "string" && b > i) {
          notBuilt(result, top);
          continue;
        }
      } else {
        // Its own wall ends under the landing. The doorway is cut in the wall that stands on it in the storey of
        // the landing, by the checks above, with that storey for the door's own. Whatever they refuse is not built.
        const base = levels[b] as Level;
        const off = base.elevation - lv.elevation;
        const over = levels[b + 1];
        const there = (why: string): string => `in the storey of level ${base.level}: ${why}`;
        const walls = storeys[b]?.ir.walls;
        const match = walls ? continuation(o, own, base, walls, false, cuts) : MISSING;
        if (typeof match !== "object") {
          notBuilt(there(match ?? MISSING), own.height);
          continue;
        }
        const { wall, slot } = match;
        top = off + wall.height;
        const [sill, head] = [o.sill - off, o.head - off];
        let why: string | undefined;
        if (!landing) why = LIMIT;
        else {
          // What a landing door is refused for in the storey over its own, asked of this one.
          const passage = rectPolygon(threshold(o, landing, slot.cut));
          let hit = wallAcross(base, wall, passage, cuts);
          if (hit === false) hit = openingAcross(base, wall, passage, Math.min(head, wall.height), cuts);
          if (hit !== false) why = hit ? "another wall crosses the landing threshold" : LIMIT;
          else if (wall.thickness !== own.thickness || slot.centre[0] !== o.centre[0] || slot.centre[1] !== o.centre[1])
            // The one leaf and frame are fitted to the door's own wall.
            why = "the wall there is not of the thickness and on the line of the door's own wall";
          else if (wall.height <= sill || wall.height < Math.min(head, over ? over.elevation - base.elevation : head))
            why = `the wall there is ${wall.height / 1000} mm tall: it reaches neither the head nor the storey above`;
        }
        if (why === undefined) {
          slot.sill = sill;
          slot.head = Math.min(head, wall.height);
          const before = wall.body;
          why = cutWall(base, wall, slot, cuts);
          if (why === undefined) {
            result = open(b, wall, off);
            if (typeof result === "string") {
              // The storey over it refuses: the cut just made is taken back, and nothing is built.
              why = result;
              wall.body = before;
              wall.cuts.pop();
              base.openings.pop();
            }
          }
        }
        if (why !== undefined) {
          notBuilt(there(why), top);
          continue;
        }
        on.from = b - i;
        result ??= top;
      }
      if (result === undefined) continue;
      if (typeof result === "string") {
        refused(result, top);
        continue;
      }
      on.top = result;
      const upper = levels[b === i || own.height > o.sill ? i + 1 : b + 1];
      if (slab && upper) {
        on.slab = true;
        ledger.push({
          kind: "door",
          id: o.id,
          field: `slab(L${upper.level})`,
          value: slab,
          provenance: "derived",
          rule: "landing-door-slab-crosses",
        });
      }
    }
  }
}

/**
 * The door a cut in a wall of `levels[k]` belongs to (`<id>#above`), with its own storey: the nearest one below
 * whose doorway starts in the storey under `levels[k]` or in `levels[k]` itself (`on.from`).
 */
export function landingDoorOf(
  levels: readonly Level[],
  k: number,
  id: string,
): { door: Opening; own: Level } | undefined {
  for (let j = k - 1; j >= 0; j--) {
    const own = levels[j] as Level;
    const base = (o: Opening): number => j + (o.on?.from ?? 0);
    const door = own.openings.find((o) => o.id === id && o.on && !o.on.unbuilt && (base(o) === k || base(o) === k - 1));
    if (door) return { door, own };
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
  const k = levels.indexOf(upper);
  const walls = new Map(upper.walls.map((w) => [w.id, w]));
  const follows = new Map<Wall, boolean>();
  for (const slot of slots) {
    const wall = walls.get(slot.host);
    // The door is the storey below's, or, on a stair that climbs past storeys, one of a storey further down.
    const found = landingDoorOf(levels, k, slot.source.id);
    const on = found?.door.on;
    if (!wall || !found || on?.top === undefined) continue;
    if (!follows.has(wall)) follows.set(wall, wall.followsRoof ?? wallFollows(field, wall, wall.footprint));
    if (!follows.get(wall)) continue;
    const { low } = field.solid({ outer: slot.cut }, 0, 0, { outside: wall.height, thickness: wall.thickness });
    on.top = Math.min(on.top, upper.elevation - found.own.elevation + low);
  }
}
