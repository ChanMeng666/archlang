/**
 * A `roof polygon` with planes over a storey above its own (card RM9.420). The core carries a `roof overhang` up
 * (`carriedRoofs`) and leaves a polygon out, because one may be a canopy and names no wall ring. Here, for the
 * preview alone, a polygon acts on a storey above when
 *
 * 1. it has planes: a flat outline never acts;
 * 2. its underside rises above that storey's floor over the room of 3, by the roof's own thickness at least: under
 *    less than that no room is left, and its walls would end at its floor;
 * 3. its outline covers at least one whole room there that no nearer roof covers: a canopy, a porch or a skirt lies
 *    beside the rooms, or over a strip of one. A nearer roof is one of the storey itself or of a storey between;
 * 4. every storey from its own up to the one below the room has a written `height`, as the core asks for a `roof
 *    overhang`: a default would be a guess about how far the roof lies below.
 *
 * It writes the record a roof carried by the core has (`Level.carried`), so the mesh, the joints between walls and the
 * sections read both alike. It shapes the rooms of 2 and 3 alone. Every other room it lies over is one of its
 * `outlinedRooms`, which keep their walls and their flat roof: one a nearer roof covers, one it only laps, as a porch
 * does the room behind it, and one it is too low over. Where two roofs side by side each lap the room the other
 * covers, the lower one alone gives way, so that the wall between them follows the higher.
 *
 * All the comparisons of one building share one `RoofCuts` allowance. Past it no polygon acts on any storey: the
 * ledger says so (`roof-polygon-carry-allowance`), beside the rows of the roofs left unread
 * (`roof-over-storey-above-not-read`).
 */
import type { PlanNode, RRoof } from "@chanmeng666/archlang";
import { ROOF_BUILDUP_MM, RoofCuts, roofField } from "../mesh/roof.js";
import { planArea } from "../mesh/slab.js";
import { FLOOR_OVERLAP_MIN_UM2 } from "./overlap.js";
import type { CarriedRoof, Floor, Level, Polygon, Roof } from "./types.js";

/** What the parsed plan says that the resolved one keeps in underscore fields (ADR 0031). */
export interface WrittenRoofs {
  /** Whether the plan writes this roof as a `roof polygon`. */
  isPolygon: (r: RRoof) => boolean;
  /** Per storey, whether its `height` is written, on its `level` or on the plan. */
  heights: readonly boolean[];
}

const MM = 1000;
/** How far (µm) the underside must rise above the floor of a room for the roof to shape it. */
const RISE_MIN_UM = ROOF_BUILDUP_MM * MM;

const spanOf = (n: { span?: { start: number; end: number } }): string | undefined =>
  n.span && `${n.span.start}:${n.span.end}`;

/**
 * Which roofs the plan writes as polygons, by the span of the statement. Where two files of one plan give a `roof
 * polygon` and a `roof overhang` the same span, neither is taken for a polygon.
 */
export function writtenPolygons(plan: PlanNode | undefined): (r: RRoof) => boolean {
  const polygons = new Set<string>();
  const others = new Set<string>();
  const seen = new Set<object>();
  const work: unknown[] = [plan];
  while (work.length > 0) {
    const v = work.pop();
    if (typeof v !== "object" || v === null || seen.has(v)) continue;
    seen.add(v);
    const n = v as { kind?: unknown; polygon?: unknown; span?: { start: number; end: number } };
    const key = n.kind === "roof" ? spanOf(n) : undefined;
    if (key !== undefined) (n.polygon !== undefined ? polygons : others).add(key);
    for (const x of v instanceof Map ? v.values() : Object.values(v)) work.push(x);
  }
  return (r) => {
    const key = spanOf(r);
    return key !== undefined && polygons.has(key) && !others.has(key);
  };
}

/** A storey's roof with its outline, one object for it so that `RoofCuts` measures it once. */
interface Standing {
  roof: Roof;
  index: number;
  outline: Polygon;
}

const cornersOf = (r: Roof): number => (r.planes ?? []).reduce((n, p) => n + p.ring.length, 0);

/** Whether `outlines` together cover the whole of `room`, but for 1 cm²; `undefined` when that cannot be told. */
function covers(room: Polygon, outlines: readonly Polygon[], cuts: RoofCuts): boolean | undefined {
  const whole = planArea([room]);
  const parts: Polygon[] = [];
  for (const o of outlines) {
    const area = cuts.shared(room, o);
    if (area === undefined) return undefined;
    if (whole - area <= FLOOR_OVERLAP_MIN_UM2) return true;
    if (area > FLOOR_OVERLAP_MIN_UM2) parts.push(o);
  }
  if (parts.length < 2) return false;
  const left = cuts.split(room, parts);
  return left ? planArea(left) <= FLOOR_OVERLAP_MIN_UM2 : undefined;
}

/** The highest of `roof`'s underside over `room` (µm), 0 where it lies over none of it; `undefined` past the allowance. */
function highOver({ roof }: Standing, room: readonly Polygon[], cuts: RoofCuts): number | undefined {
  const corners = room.reduce((n, p) => n + p.outer.length, 0);
  if (!cuts.charge((cornersOf(roof) + corners) ** 2)) return undefined;
  return roofField([roof])?.underside(room)?.high ?? 0;
}

/** A polygon that acts on a storey: the rooms it shapes, and those it lies over but does not. */
interface Acting {
  from: number;
  drop: number;
  standing: Standing;
  shapes: ReadonlySet<Floor>;
  laps: Floor[];
}

/**
 * Whether `a` gives way in `room`, which it only laps. It does, but where `room` stands under another acting polygon
 * and `a` is no lower than that one over the strip: no flat roof is there, and the wall between the two is `a`'s.
 */
function givesWay(a: Acting, room: Floor, acting: readonly Acting[], cuts: RoofCuts): boolean | undefined {
  for (const b of acting) {
    if (b === a || !b.shapes.has(room)) continue;
    const strip = cuts.divide(room.polygon, [a.standing.outline])?.under;
    if (!strip) return undefined;
    const [own, other] = [highOver(a.standing, strip, cuts), highOver(b.standing, strip, cuts)];
    if (own === undefined || other === undefined) return undefined;
    const [x, y] = [own - a.drop, other - b.drop];
    // Of two alike the first in the list is the one a wall under both follows.
    if (x > y || (x === y && acting.indexOf(a) < acting.indexOf(b))) return false;
  }
  return true;
}

/** The polygons that act on `levels[onto]`, nearest storey's first; `undefined` past the allowance. */
function actingOn(
  levels: readonly Level[],
  onto: number,
  standing: readonly (readonly Standing[])[],
  polygons: readonly (readonly Standing[])[],
  written: WrittenRoofs,
  cuts: RoofCuts,
): Array<{ from: number; record: CarriedRoof }> | undefined {
  const lv = levels[onto] as Level;
  const acting: Acting[] = [];
  /** The rooms no roof nearer than the storey read covers. */
  let open: Floor[] = [...lv.floors];
  /** Take the rooms the roofs of storey `j` cover out of `open`; `false` when that cannot be told. */
  const settle = (j: number): boolean => {
    const outlines = (standing[j] as readonly Standing[]).map((s) => s.outline);
    if (!outlines.length) return true;
    const rest: Floor[] = [];
    for (const f of open) {
      const covered = covers(f.polygon, outlines, cuts);
      if (covered === undefined) return false;
      if (!covered) rest.push(f);
    }
    open = rest;
    return true;
  };
  // Nothing below can act: no storey under this one, across written heights, has a polygon that reaches it.
  let lowest = onto;
  for (let j = onto - 1; j >= 0 && written.heights[j]; j--) if (polygons[j]?.length) lowest = j;
  if (lowest === onto) return [];
  if (!settle(onto)) return undefined;
  for (let j = onto - 1; j >= lowest && open.length > 0; j--) {
    const drop = lv.elevation - (levels[j] as Level).elevation;
    for (const s of polygons[j] as readonly Standing[]) {
      const least = drop + RISE_MIN_UM;
      if (Math.max(...(s.roof.planes ?? []).flatMap((p) => p.z)) - ROOF_BUILDUP_MM * MM < least) continue;
      const shapes = new Set<Floor>();
      for (const f of open) {
        const over = covers(f.polygon, [s.outline], cuts);
        const high = over && highOver(s, [f.polygon], cuts);
        if (over === undefined || high === undefined) return undefined;
        if (high !== false && high >= least) shapes.add(f);
      }
      if (!shapes.size) continue;
      const laps: Floor[] = [];
      for (const f of lv.floors) {
        if (shapes.has(f)) continue;
        const area = cuts.shared(f.polygon, s.outline);
        if (area === undefined) return undefined;
        if (area > FLOOR_OVERLAP_MIN_UM2) laps.push(f);
      }
      acting.push({ from: j, drop, standing: s, shapes, laps });
    }
    if (!settle(j)) return undefined;
  }
  const out: Array<{ from: number; record: CarriedRoof }> = [];
  for (const a of acting) {
    const outlinedRooms: string[] = [];
    for (const f of a.laps) {
      const way = givesWay(a, f, acting, cuts);
      if (way === undefined) return undefined;
      if (way) outlinedRooms.push(f.id);
    }
    const xs = a.standing.outline.outer.map((p) => p[0]);
    const ys = a.standing.outline.outer.map((p) => p[1]);
    out.push({
      from: a.from,
      record: {
        level: (levels[a.from] as Level).level,
        roof: a.standing.index,
        drop: a.drop,
        box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
        polygon: true,
        ...(outlinedRooms.length ? { outlinedRooms } : {}),
      },
    });
  }
  return out;
}

/**
 * Add to `levels` the polygons that act on a storey above their own, in the order of `Level.carried`: the nearest
 * storey's first, then as written, whichever form a roof has. `each` is told of every record added, with the indices
 * of the storey that writes the roof and of the one it acts on. `standing` has each storey's roofs, as `Level.roofs`.
 * `false` when the comparisons take more than the allowance: `levels` is then as it was given.
 */
export function carryPolygons(
  levels: readonly Level[],
  standing: readonly (readonly RRoof[])[],
  written: WrittenRoofs,
  each: (record: CarriedRoof, roof: RRoof, from: number, onto: number) => void,
): boolean {
  const roofs = levels.map((lv) =>
    lv.roofs.map((roof, index): Standing => ({ roof, index, outline: { outer: roof.ring } })),
  );
  const polygons = roofs.map((rs, i) =>
    rs.filter((s) => s.roof.planes && written.isPolygon((standing[i] as readonly RRoof[])[s.index] as RRoof)),
  );
  if (!polygons.some((ps) => ps.length > 0)) return true;
  const cuts = new RoofCuts();
  const found: Array<Array<{ from: number; record: CarriedRoof }>> = [];
  for (const onto of levels.keys()) {
    const acting = actingOn(levels, onto, roofs, polygons, written, cuts);
    // A part of them would leave the model half cut, by an order the author does not see.
    if (!acting) return false;
    found.push(acting);
  }
  found.forEach((acting, onto) => {
    if (!acting.length) return;
    const lv = levels[onto] as Level;
    lv.carried = [...(lv.carried ?? []), ...acting.map((a) => a.record)].sort(
      (a, b) => b.level - a.level || a.roof - b.roof,
    );
    for (const { from, record } of acting)
      each(record, (standing[from] as readonly RRoof[])[record.roof] as RRoof, from, onto);
  });
  return true;
}
