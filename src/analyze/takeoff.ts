/**
 * Takeoff adds each room’s drawn outline area to its storey’s quantity facts for JSON and both tables.
 * The CLI and the Playground's Takeoff tab share the same long-form CSV, one row per figure.
 */

import { resolvePlan } from "../resolve-full.js";
import { type DescribeOptions, MAX_WASTE_PCT, type SceneSummary, summarizeResolved } from "../describe.js";
import { optInFacts } from "../describe/opt-in-facts.js";
import { fmt2, plainDigits } from "../num-format.js";
import { WALL_STATUSES, type WallStatus } from "../grammar/tokens.js";
import type { ResolvedPlan, RWall } from "../ir.js";
import {
  type DoorQuantity,
  type QuantityFacts,
  quantityFacts,
  wallQuantities,
  type WallQuantity,
} from "./quantities.js";

/** Resolve once for both takeoff clients. A status on any storey opts the whole plan into the
 * extra column. Plain describe keeps measuring only the standing solid, grouped by category. */
export function takeoffSummary(
  source: string,
  opts: Pick<DescribeOptions, "world" | "plugins" | "wastePct"> = {},
): SceneSummary {
  const { wastePct } = opts;
  if (wastePct !== undefined && !(Number.isFinite(wastePct) && wastePct >= 0 && wastePct <= MAX_WASTE_PCT))
    throw new RangeError(`takeoff: wastePct must be a number from 0 to ${MAX_WASTE_PCT}, got ${String(wastePct)}`);
  const { ir, diagnostics, levels, plan } = resolvePlan(source, opts);
  const split = (levels.length ? levels : [{ ir }]).some(
    ({ ir }) => ir?.drawn || ir?.walls.some((w) => w.status !== undefined),
  );
  return summarizeResolved(
    ir,
    diagnostics,
    levels,
    { facts: ["quantities"], wastePct },
    plan,
    optInFacts(split ? { quantities: takeoffQuantities } : {}),
  );
}

/** A remodel's standing walls still share one exposed outline, including at new/existing joints.
 * Demolition is a count and centreline only. It never joins that solid or any room measurement. */
function takeoffQuantities(ir: ResolvedPlan, wastePct?: number): QuantityFacts {
  return quantityFacts(ir, wastePct, (standing, heights, faces) => {
    const rows: WallQuantity[] = [];
    // Stable category sort below preserves the grammar's existing, demolish, new order.
    for (const status of WALL_STATUSES) {
      const matches = (w: RWall) => (w.status ?? "existing") === status;
      const removed = status === "demolish";
      const runs = (removed ? (ir.drawn?.walls ?? []) : standing).filter(matches);
      const credits = removed ? undefined : faces?.filter((_, i) => matches(standing[i]!));
      for (const row of wallQuantities(runs, heights, credits)) rows.push({ ...row, status });
    }
    return rows.sort((a, b) => (a.category < b.category ? -1 : a.category > b.category ? 1 : 0));
  });
}

/** The sizes a door can write of its own, as its rows name them. */
const DOOR_SIZES = ["leaf_mm", "clear_opening_mm"] as const;

/** Those of them that some row has: a table gives each a column only then, as `schedule openings` does. */
export const doorSizeColumns = (rows: readonly Partial<Pick<DoorQuantity, (typeof DOOR_SIZES)[number]>>[]) =>
  DOOR_SIZES.filter((c) => rows.some((r) => r[c] !== undefined));

/** One figure of a takeoff: the long form both formats are written from. */
interface TakeoffRow {
  level: number | undefined;
  section: "walls" | "rooms" | "floor" | "doors" | "windows";
  item: string;
  status?: WallStatus;
  width_mm?: number;
  leaf_mm?: number;
  clear_opening_mm?: number;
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
    size: Pick<TakeoffRow, "width_mm" | (typeof DOOR_SIZES)[number]> = {},
    status?: WallStatus,
  ) => {
    for (const [field, value] of Object.entries(obj)) {
      if (skip.includes(field) || (typeof value !== "number" && typeof value !== "string")) continue;
      rows.push({ level, section, item, status, ...size, field, value });
    }
  };
  for (const w of q.walls) add("walls", w.category, w, ["category", "status"], {}, w.status);
  if (q.faces_omitted) add("walls", "*", { faces_omitted: q.faces_omitted }, []);
  for (const r of q.rooms) add("rooms", r.id, r, ["id"]);
  const { floor_area_net_m2, waste_pct, floor_area_with_waste_m2 } = q;
  add("floor", "storey", { floor_area_net_m2, waste_pct, floor_area_with_waste_m2 }, []);
  for (const { kind, count, ...size } of q.doors) add("doors", kind, { count }, [], size);
  for (const { count, ...size } of q.windows) add("windows", "window", { count }, [], size);
  return rows;
}

/** Keep the numeric waste percentage in full, even when the total rounds at a near tie. */
export function cell(v: number | string | undefined, field?: string): string {
  if (typeof v !== "number") return v ?? "";
  return field === "waste_pct" ? plainDigits(v) : fmt2(v);
}

/** RFC 4180: quote a field holding a comma, a quote or a line break. */
const csvField = (s: string): string => (/[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/** Join the drawing's already-rounded areas to the quantities on the same storey; nothing where the
 * summary has none (a source that cannot be drawn, or a summary read without the fact). */
function tableQuantities(
  storey: Pick<SceneSummary, "quantities"> & Partial<Pick<SceneSummary, "rooms">>,
): QuantityFacts | undefined {
  const q = storey.quantities;
  if (!q) return undefined;
  const areas = new Map(storey.rooms?.map((r) => [r.id, r.area_m2]));
  const rooms = q.rooms.map((r) => {
    const area = areas.get(r.id);
    return area === undefined && "area_centreline_m2" in r ? r : { ...r, area_centreline_m2: area ?? "" };
  });
  return { ...q, rooms };
}

/** The storeys of a summary read with the `quantities` fact, lowest first; one with no `level`, and
 * none for a summary with no quantities. */
export function takeoffStoreys(
  s: Pick<SceneSummary, "quantities" | "levels"> & Partial<Pick<SceneSummary, "rooms">>,
): Array<{ level: number | undefined; name: string | undefined; q: QuantityFacts }> {
  const storeys: ReadonlyArray<Parameters<typeof tableQuantities>[0] & { level?: number; name?: string }> =
    s.levels ?? [s];
  return storeys.flatMap((l) => {
    const q = tableQuantities(l);
    return q ? [{ level: l.level, name: l.name, q }] : [];
  });
}

/** CSV from a summary with `quantities`; the header row alone from one without (`takeoffSummary` of a
 * source that cannot be drawn). A quantities-only projection from older callers
 * keeps its room rows, with an empty centreline field where the outline area is unavailable. */
export function takeoffCsv(
  s: Pick<SceneSummary, "quantities" | "levels"> | Pick<SceneSummary, "rooms" | "quantities" | "levels">,
): string {
  const rows = takeoffStoreys(s).flatMap((st) => takeoffRows(st.q, st.level));
  const split = rows.some((r) => r.status !== undefined);
  const sizes = doorSizeColumns(rows);
  const lines = [["level,section,item,width_mm,field,value", ...sizes, ...(split ? ["status"] : [])].join(",")];
  for (const r of rows)
    lines.push(
      [
        cell(r.level),
        r.section,
        r.item,
        cell(r.width_mm),
        r.field,
        cell(r.value, r.field),
        ...sizes.map((c) => cell(r[c])),
        ...(split ? [cell(r.status)] : []),
      ]
        .map((s) => csvField(s))
        .join(","),
    );
  return `${lines.join("\n")}\n`;
}
