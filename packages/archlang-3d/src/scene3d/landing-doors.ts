/** A door belongs to the storey it is written on. Only its cut continues upstairs (RM9.481). */
import type { RWall } from "@chanmeng666/archlang";
import { RoofCuts } from "../mesh/roof.js";
import { planArea, rectPolygon, SLAB_MM } from "../mesh/slab.js";
import { um } from "../units.js";
import type { Storey } from "./build.js";
import type { Assumption, Level, Opening, Polygon, StairLanding, Wall } from "./types.js";

/** A cut without a second set of trim, leaf or floor-level passage. */
export const fromBelow = (o: Opening): boolean => o.kind === "opening" && o.source.kind === "door";

const LIMIT = "exceeds the geometry budget";
const MISSING = "no wall above spans both jambs";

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
function cutWall(upper: Level, wall: Wall, o: Opening, head: number, cuts: RoofCuts): string | undefined {
  const [p, q] = o.jambs;
  const dx = p[0] === q[0] ? wall.thickness / 2 : 0;
  const dy = p[1] === q[1] ? wall.thickness / 2 : 0;
  const slot = rectPolygon([
    Math.round(Math.min(p[0], q[0]) - dx),
    Math.round(Math.min(p[1], q[1]) - dy),
    Math.round(Math.max(p[0], q[0]) + dx),
    Math.round(Math.max(p[1], q[1]) + dy),
  ]);
  if (!cuts.charge(upper.openings.length + wall.body.length)) return LIMIT;
  for (const other of upper.openings) {
    const overlap = cuts.shared(slot, { outer: other.cut });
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

/** Test the whole landing against the union of the void cells. A point on its edge, or a
 * room elsewhere on this storey, says nothing about the slab over the landing. */
function covered(l: StairLanding, upper: Level, cuts: RoofCuts): boolean | undefined {
  if (!cuts.charge(upper.voids.length + upper.footprint.length + upper.floors.length)) return;
  const box = ({ at: [x, y], size: { w, h } }: StairLanding) => rectPolygon([x, y, x + w, y + h]);
  const rest = cuts.split(box(l), upper.voids.map(box));
  if (!rest) return;
  if (!rest.length) return false;
  const slab = [...upper.footprint.map((outer) => ({ outer })), ...upper.floors.map((f) => f.polygon)];
  for (const piece of rest)
    for (const p of slab) {
      const area = cuts.shared(piece, p);
      if (area === undefined) return;
      if (area > 0) return true;
    }
  return false;
}

/** Charge each wall and its actual segments before looking for a host. */
function continueAbove(
  o: Opening,
  upper: Level,
  walls: readonly RWall[],
  head: number,
  cuts: RoofCuts,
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
  const cuts = new RoofCuts();
  for (const [i, lv] of levels.entries()) {
    if (!lv.openings.some((o) => o.on)) continue;
    const upper = levels[i + 1];
    const walls = storeys[i + 1]?.ir.walls;
    const tops = new Map(lv.walls.map((w) => [w.id, w.height]));
    const stairs = new Map(lv.stairs.map((s) => [s.id, s]));
    for (const o of lv.openings) {
      const top = tops.get(o.host);
      if (!o.on || top === undefined) continue;
      const rise = upper ? upper.elevation - lv.elevation : top;
      const head = o.head - rise;
      if (head <= 0 && (!upper || head <= -(upper.slab ?? SLAB_MM * 1000))) continue;
      const landing = stairs.get(o.on.stair)?.landings?.[o.on.landing - 1];
      const slab = upper && landing && covered(landing, upper, cuts);
      function continuation(): number | string {
        if (!upper || !walls) return MISSING;
        if (slab === undefined) return LIMIT;
        // Only the slab edge, no opening in the wall above.
        if (head <= 0) return 0;
        return continueAbove(o, upper, walls, head, cuts);
      }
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
