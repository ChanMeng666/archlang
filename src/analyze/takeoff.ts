/**
 * Takeoff adds each room’s drawn outline area to its storey’s quantity facts for JSON and both tables.
 * The CLI and the Playground's Takeoff tab share the same long-form CSV, one row per figure.
 */

import type { SceneSummary } from "../describe.js";
import { fmt2 } from "../num-format.js";
import { WALL_STATUSES, type WallStatus } from "../grammar/tokens.js";
import type { ResolvedPlan, RWall } from "../ir.js";
import { type QuantityFacts, quantityFacts, wallQuantities, type WallQuantity } from "./quantities.js";

/** A remodel's standing walls still share one exposed outline, including at new/existing joints.
 * Demolition is a count and centreline only. It never joins that solid or any room measurement. */
export function takeoffQuantities(ir: ResolvedPlan, wastePct?: number): QuantityFacts {
  return quantityFacts(ir, wastePct, (standing, heights, faces) => {
    const rows: WallQuantity[] = [];
    for (const status of WALL_STATUSES) {
      const matches = (w: RWall) => (w.status ?? "existing") === status;
      const removed = status === "demolish";
      const runs = (removed ? (ir.drawn?.walls ?? []) : standing).filter(matches);
      const credits = removed ? undefined : faces?.filter((_, i) => matches(standing[i]!));
      for (const { category, ...figures } of wallQuantities(runs, heights, credits))
        rows.push({ category, status, ...figures });
    }
    return rows.sort((a, b) => (a.category < b.category ? -1 : a.category > b.category ? 1 : 0));
  });
}

/** One figure of a takeoff: the long form both formats are written from. */
interface TakeoffRow {
  level: number | undefined;
  section: "walls" | "rooms" | "floor" | "doors" | "windows";
  item: string;
  status?: WallStatus;
  width_mm?: number;
  field: string;
  value: number | string;
}

/** Every figure of one storey's block, in the block's own order and with its own field names. */
function takeoffRows(q: QuantityFacts, level: number | undefined): TakeoffRow[] {
  const rows: TakeoffRow[] = [];
  const add = (
    section: TakeoffRow["section"],
    item: string,
    obj: object,
    skip: readonly string[],
    width?: number,
    status?: WallStatus,
  ) => {
    for (const [field, value] of Object.entries(obj)) {
      if (skip.includes(field) || (typeof value !== "number" && typeof value !== "string")) continue;
      rows.push({ level, section, item, status, ...(width !== undefined ? { width_mm: width } : {}), field, value });
    }
  };
  for (const w of q.walls) add("walls", w.category, w, ["category", "status"], undefined, w.status);
  if (q.faces_omitted) add("walls", "*", { faces_omitted: q.faces_omitted }, []);
  for (const r of q.rooms) add("rooms", r.id, r, ["id"]);
  const { floor_area_net_m2, waste_pct, floor_area_with_waste_m2 } = q;
  add("floor", "storey", { floor_area_net_m2, waste_pct, floor_area_with_waste_m2 }, []);
  for (const d of q.doors) add("doors", d.kind, { count: d.count }, [], d.width_mm);
  for (const w of q.windows) add("windows", "window", { count: w.count }, [], w.width_mm);
  return rows;
}

/** A figure as text, through the one number formatter; an absent figure is an empty cell. */
export const cell = (v: number | string | undefined): string =>
  v === undefined ? "" : typeof v === "number" ? fmt2(v) : v;

/** RFC 4180: quote a field holding a comma, a quote or a line break. */
const csvField = (s: string): string => (/[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/** Join the drawing's already-rounded areas to the quantities on the same storey. */
function tableQuantities(
  storey: Pick<SceneSummary, "quantities"> & Partial<Pick<SceneSummary, "rooms">>,
): QuantityFacts {
  const q = storey.quantities!;
  const areas = new Map(storey.rooms?.map((r) => [r.id, r.area_m2]));
  const rooms = q.rooms.map((r) => {
    const area = areas.get(r.id);
    return area === undefined && "area_centreline_m2" in r ? r : { ...r, area_centreline_m2: area ?? "" };
  });
  return { ...q, rooms };
}

/** The storeys of a summary read with the `quantities` fact, lowest first; one with no `level`. */
export function takeoffStoreys(
  s: Pick<SceneSummary, "quantities" | "levels"> & Partial<Pick<SceneSummary, "rooms">>,
): Array<{ level: number | undefined; name: string | undefined; q: QuantityFacts }> {
  return s.levels
    ? s.levels.map((l) => ({ level: l.level, name: l.name, q: tableQuantities(l) }))
    : [{ level: undefined, name: undefined, q: tableQuantities(s) }];
}

/** CSV from a summary with `quantities`. A quantities-only projection from older callers
 * keeps its room rows, with an empty centreline field where the outline area is unavailable. */
export function takeoffCsv(
  s: Pick<SceneSummary, "quantities" | "levels"> | Pick<SceneSummary, "rooms" | "quantities" | "levels">,
): string {
  const rows = takeoffStoreys(s).flatMap((st) => takeoffRows(st.q, st.level));
  const split = rows.some((r) => r.status !== undefined);
  const lines = [`level,section,item,${split ? "status," : ""}width_mm,field,value`];
  for (const r of rows)
    lines.push(
      [cell(r.level), r.section, r.item, ...(split ? [cell(r.status)] : []), cell(r.width_mm), r.field, cell(r.value)]
        .map((s) => csvField(s))
        .join(","),
    );
  return `${lines.join("\n")}\n`;
}
