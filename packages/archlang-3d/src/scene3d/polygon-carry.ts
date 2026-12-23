/**
 * A `roof polygon` with planes over a storey above its own (card RM9.420). The core carries a `roof overhang` up
 * (`carriedRoofs`) and leaves a polygon out, because one may be a canopy and names no wall ring. Here, for the
 * preview alone, a polygon acts on a storey above when
 *
 * 1. it has planes: a flat outline never acts;
 * 2. its underside rises above that storey's floor, over the room of 3;
 * 3. its outline covers at least one whole room there that no nearer roof covers: a canopy, a porch or a skirt lies
 *    beside the rooms, or over a strip of one. A nearer roof is one of the storey itself or of a storey between;
 * 4. every storey from its own up to the one below the room has a written `height`, as the core asks for a `roof
 *    overhang`: a default would be a guess about how far the roof lies below.
 *
 * It writes the record a roof carried by the core has (`Level.carried`), so the mesh, the joints between walls and the
 * sections read both alike. The rooms a nearer roof covers are its `outlinedRooms`. All the comparisons of one
 * building share one `RoofCuts` allowance; past it a polygon stays unread, and the ledger says so as before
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

/** Whether the underside of `roof` is higher than `drop` somewhere over `room`; `undefined` past the allowance. */
function risesOver(roof: Roof, room: Polygon, drop: number, cuts: RoofCuts): boolean | undefined {
  if (!cuts.charge((cornersOf(roof) + room.outer.length) ** 2)) return undefined;
  const under = roofField([roof])?.underside([room]);
  return under !== undefined && under.high > drop;
}

/** The polygons that act on `levels[onto]`, nearest storey's first. */
function actingOn(
  levels: readonly Level[],
  onto: number,
  standing: readonly (readonly Standing[])[],
  polygons: readonly (readonly Standing[])[],
  written: WrittenRoofs,
  cuts: RoofCuts,
): Array<{ from: number; record: CarriedRoof }> {
  const lv = levels[onto] as Level;
  const out: Array<{ from: number; record: CarriedRoof }> = [];
  /** The rooms no roof nearer than the storey read covers, and those one does. */
  let open: Floor[] = [...lv.floors];
  const settled: Floor[] = [];
  /** Take the rooms the roofs of storey `j` cover out of `open`; `false` when that cannot be told. */
  const settle = (j: number): boolean => {
    const outlines = (standing[j] as readonly Standing[]).map((s) => s.outline);
    if (!outlines.length) return true;
    const rest: Floor[] = [];
    for (const f of open) {
      const covered = covers(f.polygon, outlines, cuts);
      if (covered === undefined) return false;
      (covered ? settled : rest).push(f);
    }
    open = rest;
    return true;
  };
  // Nothing below can act: no storey under this one, across written heights, has a polygon that reaches it.
  let lowest = onto;
  for (let j = onto - 1; j >= 0 && written.heights[j]; j--) if (polygons[j]?.length) lowest = j;
  if (lowest === onto || !settle(onto)) return out;
  for (let j = onto - 1; j >= lowest && open.length > 0; j--) {
    const from = levels[j] as Level;
    const drop = lv.elevation - from.elevation;
    for (const { roof, index, outline } of polygons[j] as readonly Standing[]) {
      if (Math.max(...(roof.planes ?? []).flatMap((p) => p.z)) - ROOF_BUILDUP_MM * MM <= drop) continue;
      let acts = false;
      for (const f of open) {
        const over = covers(f.polygon, [outline], cuts);
        const rises = over && risesOver(roof, f.polygon, drop, cuts);
        if (over === undefined || rises === undefined) return out;
        if (rises) {
          acts = true;
          break;
        }
      }
      if (!acts) continue;
      const outlinedRooms: string[] = [];
      for (const f of settled) {
        const area = cuts.shared(f.polygon, outline);
        if (area === undefined) return out;
        if (area > FLOOR_OVERLAP_MIN_UM2) outlinedRooms.push(f.id);
      }
      const xs = outline.outer.map((p) => p[0]);
      const ys = outline.outer.map((p) => p[1]);
      out.push({
        from: j,
        record: {
          level: from.level,
          roof: index,
          drop,
          box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
          polygon: true,
          ...(outlinedRooms.length ? { outlinedRooms } : {}),
        },
      });
    }
    if (!settle(j)) return out;
  }
  return out;
}

/**
 * Add to `levels` the polygons that act on a storey above their own, in the order of `Level.carried`: the nearest
 * storey's first, then as written, whichever form a roof has. `each` is told of every record added, with the indices
 * of the storey that writes the roof and of the one it acts on. `standing` has each storey's roofs, as `Level.roofs`.
 */
export function carryPolygons(
  levels: readonly Level[],
  standing: readonly (readonly RRoof[])[],
  written: WrittenRoofs,
  each: (record: CarriedRoof, roof: RRoof, from: number, onto: number) => void,
): void {
  const roofs = levels.map((lv) =>
    lv.roofs.map((roof, index): Standing => ({ roof, index, outline: { outer: roof.ring } })),
  );
  const polygons = roofs.map((rs, i) =>
    rs.filter((s) => s.roof.planes && written.isPolygon((standing[i] as readonly RRoof[])[s.index] as RRoof)),
  );
  if (!polygons.some((ps) => ps.length > 0)) return;
  const cuts = new RoofCuts();
  levels.forEach((lv, onto) => {
    const acting = actingOn(levels, onto, roofs, polygons, written, cuts);
    if (!acting.length) return;
    lv.carried = [...(lv.carried ?? []), ...acting.map((a) => a.record)].sort(
      (a, b) => b.level - a.level || a.roof - b.roof,
    );
    for (const { from, record } of acting)
      each(record, (standing[from] as readonly RRoof[])[record.roof] as RRoof, from, onto);
  });
}
