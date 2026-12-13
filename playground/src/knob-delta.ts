/**
 * What a knob changed, in areas (card RM9.49): the readout under the knobs, and the check on a
 * value typed beside a slider.
 *
 * Pure. The page already holds `describe()` of every plan it compiles (`CompileResult.whole`), so
 * the area change is taken from two of those summaries, the one the gesture started from and the
 * one it ended on, with no second compile and none of `impact()`'s code in the page. The
 * conventions are `arch impact --json`'s (`ImpactAreaDelta`, `ImpactReport.totals` in
 * `src/impact.ts`; `test/impact.test.ts`), so the figures agree with `impact --set`:
 * - every figure is `describe()`'s own, in m² rounded to 0.01; a delta is `after − before`
 *   rounded the same way (`areaDelta` in `src/diff.ts`);
 * - rooms are read off the LOWEST storey's summary (what the top level of `describe()` is), by id,
 *   the first of a repeated id; the totals are that storey's `totals`;
 * - an added room has no before and a removed one no after; the side it lacks stays missing;
 * - a net figure is given only when every side the room is on has one: it is never filled with 0;
 * - the room figures are never added up here (rooms may overlap, and a label is a rounded name):
 *   the total is `describe()`'s own, which counts overlapping floor once.
 *
 * The readout is a superset of `impact`'s room rows: `impact` lists a room when `diffPlans` calls
 * it changed (an axis-area or edge threshold), this lists it whenever its axis or net area differs
 * at the 0.01 m² the summary carries, so a net-only change that `impact` omits shows here. Every
 * `impact` row with a changed area is here; every row here that `impact` lacks has an unchanged
 * axis area (`playground/test/knob-delta.test.ts` pins both directions).
 */
import type { RoomSummary, SceneSummary } from "archlang";
import type { Knob } from "./knobs.js";

/** A figure on each side it exists on, and the rounded difference. */
export interface Figure {
  before?: number;
  after?: number;
  delta: number;
}

/** A room whose area changed, or that one side lacks. `net` is absent when a side has no net. */
export interface RoomDelta {
  id: string;
  label: string;
  change: "added" | "removed" | "resized";
  axis: Figure;
  net?: Figure;
}

export type KnobDelta =
  | {
      kind: "compared";
      rooms: RoomDelta[];
      /** Rooms on both sides whose axis and net area did not change (a net absent on both sides is no change), with their axis area. */
      unchanged: { label: string; area: number }[];
      totals: { axis: Figure; net?: Figure };
      /** What the comparison does not cover (storeys beyond the lowest, repeated ids). */
      notes: string[];
    }
  | { kind: "incomparable"; reason: string };

/** `after − before`, rounded as `describe()` rounds an area (so `0.1 + 0.2` is `0.3`), never `-0`. */
const r2 = (n: number): number => Math.round(n * 100) / 100 || 0;

function figure(before: number | undefined, after: number | undefined): Figure {
  return {
    ...(before !== undefined ? { before } : {}),
    ...(after !== undefined ? { after } : {}),
    delta: r2((after ?? 0) - (before ?? 0)),
  };
}

/** The first room of each id, as `impact` reads rooms; whether an id repeats. */
function byId(rooms: readonly RoomSummary[]): { map: Map<string, RoomSummary>; repeated: boolean } {
  const map = new Map<string, RoomSummary>();
  let repeated = false;
  for (const r of rooms) {
    if (map.has(r.id)) repeated = true;
    else map.set(r.id, r);
  }
  return { map, repeated };
}

const storeysOf = (s: SceneSummary): number => s.levels?.length ?? 1;

/**
 * The area change from `before` to `after` (`describe()` of the whole plan on each side). Either
 * missing, or not compiled, cannot be compared and says so.
 */
export function areaChange(before: SceneSummary | undefined, after: SceneSummary | undefined): KnobDelta {
  if (!before || !after)
    return { kind: "incomparable", reason: "Areas not compared: the earlier plan's figures are not available." };
  if (!before.ok || !after.ok) return { kind: "incomparable", reason: "Areas not compared: a plan did not compile." };
  const A = byId(before.rooms);
  const B = byId(after.rooms);
  const rooms: RoomDelta[] = [];
  const unchanged: { label: string; area: number }[] = [];
  const netOf = (a: RoomSummary | undefined, b: RoomSummary | undefined): Figure | undefined => {
    const sides = [a, b].filter((r): r is RoomSummary => r !== undefined);
    return sides.every((r) => r.net_area_m2 !== undefined) ? figure(a?.net_area_m2, b?.net_area_m2) : undefined;
  };
  for (const [id, a] of A.map) {
    const b = B.map.get(id);
    const net = netOf(a, b);
    if (!b) {
      rooms.push({
        id,
        label: a.label ?? id,
        change: "removed",
        axis: figure(a.area_m2, undefined),
        ...(net ? { net } : {}),
      });
      continue;
    }
    const axis = figure(a.area_m2, b.area_m2);
    // A net known on one side only is unknown, never "unchanged".
    const oneSided = (a.net_area_m2 === undefined) !== (b.net_area_m2 === undefined);
    if (axis.delta === 0 && (net?.delta ?? 0) === 0 && !oneSided)
      unchanged.push({ label: b.label ?? id, area: b.area_m2 });
    else rooms.push({ id, label: b.label ?? id, change: "resized", axis, ...(net ? { net } : {}) });
  }
  for (const [id, b] of B.map)
    if (!A.map.has(id)) {
      const net = netOf(undefined, b);
      rooms.push({
        id,
        label: b.label ?? id,
        change: "added",
        axis: figure(undefined, b.area_m2),
        ...(net ? { net } : {}),
      });
    }
  const tb = before.totals;
  const ta = after.totals;
  const netTotal =
    tb?.net_floor_area_m2 !== undefined && ta?.net_floor_area_m2 !== undefined
      ? figure(tb.net_floor_area_m2, ta.net_floor_area_m2)
      : undefined;
  const notes: string[] = [];
  const sb = storeysOf(before);
  const sa = storeysOf(after);
  if (sb > 1 || sa > 1)
    notes.push(
      sb === sa
        ? `Lowest storey only: the other ${sa - 1} ${sa - 1 === 1 ? "storey is" : "storeys are"} not compared.`
        : `Lowest storey only: the plan went from ${sb} to ${sa} storeys and the upper ones are not compared.`,
    );
  if (A.repeated || B.repeated) notes.push("A room id repeats: the first room of each id is compared.");
  if (rooms.some((r) => r.change !== "resized"))
    notes.push("Rooms are compared by id; if rooms were renumbered, they may pair differently.");
  return {
    kind: "compared",
    rooms,
    unchanged,
    totals: { axis: figure(tb?.floor_area_m2, ta?.floor_area_m2), ...(netTotal ? { net: netTotal } : {}) },
    notes,
  };
}

/** `+2.70`, `-1.05`, `0.00`: a signed delta in m². */
export const signed = (n: number): string => (n > 0 ? `+${n.toFixed(2)}` : n.toFixed(2));
const m2 = (n: number | undefined): string => (n === undefined ? "none" : n.toFixed(2));

/** `axis +2.70 m² (24.30 → 27.00)`, or `axis unchanged (24.30)`, with the tag naming the convention. */
function describeFigure(tag: "axis" | "net", f: Figure): string {
  if (f.before === undefined) return `${tag} ${m2(f.after)} m² (new)`;
  if (f.after === undefined) return `${tag} ${m2(f.before)} m² (gone)`;
  if (f.delta === 0) return `${tag} unchanged (${m2(f.after)} m²)`;
  return `${tag} ${signed(f.delta)} m² (${m2(f.before)} → ${m2(f.after)})`;
}

/** What the readout says first about the figures' meaning, once. */
export const AREA_CAPTION = "Axis area: on the axis lines; net: inside the walls. Lowest storey, m².";

/** How many unchanged rooms the readout names; the rest are counted, so a big plan keeps a short line. */
export const UNCHANGED_SHOWN = 8;

/** The readout's lines for `delta`: a heading-less list, each line standing alone. */
export function deltaLines(delta: KnobDelta): string[] {
  if (delta.kind === "incomparable") return [delta.reason];
  const out: string[] = [];
  for (const r of delta.rooms) {
    const parts = [describeFigure("axis", r.axis), r.net ? describeFigure("net", r.net) : "net unknown"];
    const tag = r.change === "added" ? " (added)" : r.change === "removed" ? " (removed)" : "";
    out.push(`${r.label}${tag}: ${parts.join("; ")}`);
  }
  if (delta.rooms.length === 0) out.push("No room's axis or net area changed on the lowest storey.");
  if (delta.unchanged.length > 0) {
    const shown = delta.unchanged.slice(0, UNCHANGED_SHOWN).map((u) => `${u.label} ${u.area.toFixed(2)}`);
    const more = delta.unchanged.length - UNCHANGED_SHOWN;
    out.push(`Unchanged (axis m²): ${shown.join(", ")}${more > 0 ? `, +${more} more` : ""}.`);
  }
  const { axis, net } = delta.totals;
  out.push(
    `Total: ${describeFigure("axis", axis)}; ${net ? describeFigure("net", net) : "net unknown"}`,
    ...delta.notes,
  );
  return out;
}

/** The unit a knob's typed value is in: millimetres for a length, none for a count. */
export const knobInputUnit = (k: Pick<Knob, "count">): string => (k.count ? "" : "mm");

const plain = (n: number): string => String(Number(n.toFixed(6)));

/** What a rejected value says: the bounds, never a clamped value. */
export function boundsNote(k: Pick<Knob, "min" | "max" | "step" | "count">): string {
  const u = k.count ? "" : " mm";
  return `${plain(k.min)}–${plain(k.max)}${u}, in steps of ${plain(k.step)}`;
}

export type KnobInput = { ok: true; value: number } | { ok: false; message: string };

/**
 * Check the text typed beside a slider against that slider's `min`, `max` and `step` (a value
 * is on the slider's lattice, which starts at `min`). A value outside is refused with the bounds in
 * the message; it is never clamped or rounded to the nearest stop.
 */
export function checkKnobInput(k: Pick<Knob, "min" | "max" | "step" | "count">, text: string): KnobInput {
  const t = text.trim();
  const value = t === "" ? Number.NaN : Number(t);
  const u = k.count ? "" : " mm";
  if (!Number.isFinite(value)) return { ok: false, message: `Not a number. Allowed: ${boundsNote(k)}.` };
  if (value < k.min || value > k.max) return { ok: false, message: `${plain(value)}${u} is outside ${boundsNote(k)}.` };
  const stops = (value - k.min) / k.step;
  // Exactly on a step; only binary-float noise (far below a billionth of a step) is forgiven.
  if (Math.abs(stops - Math.round(stops)) > 1e-9) {
    const lo = k.min + Math.floor(stops) * k.step;
    const hi = Math.min(k.max, lo + k.step);
    return { ok: false, message: `${plain(value)}${u} is between steps. Nearest: ${plain(lo)} or ${plain(hi)}${u}.` };
  }
  return { ok: true, value: k.min + Math.round(stops) * k.step };
}
