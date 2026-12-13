/**
 * The knobs' area readout and typed-value check (card RM9.49): pure, so no DOM. The figures are
 * compared with `impact()`'s own (`ImpactAreaDelta`, `totals`), which is what `arch impact --set`
 * prints, over the card's plan (RM-D195) and over plans with overlap and with storeys.
 */
import { readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import { describe, impact } from "../../src/index.js";
import type { SceneSummary } from "../../src/index.js";
import { areaChange, checkKnobInput, deltaLines, signed } from "../src/knob-delta.js";

const read = (f: string) =>
  readFileSync(new URL(`../../examples/${f}`, import.meta.url), "utf8").replace(/\r\n?/g, "\n");
const flat = read("knob-flat.arch");
const flat5000 = flat.replace("let LIVING = 4500", "let LIVING = 5000");
const compared = (a: SceneSummary, b: SceneSummary) => {
  const d = areaChange(a, b);
  if (d.kind !== "compared") throw new Error(d.reason);
  return d;
};

suite("areaChange: the card's reading (RM-D195, knob-flat LIVING 4500 -> 5000)", () => {
  const d = compared(describe(flat), describe(flat5000));
  it("living and entry grow by 2.70 and 1.05 m2 on the axis; bedroom stays 17.82", () => {
    const axis = Object.fromEntries(d.rooms.map((r) => [r.id, r.axis]));
    expect(axis.r_live).toEqual({ before: 24.3, after: 27, delta: 2.7 });
    expect(axis.r_hall).toEqual({ before: 9.45, after: 10.5, delta: 1.05 });
    expect(axis.r_bed).toBeUndefined();
    expect(d.unchanged).toBe(2);
  });
  it("the totals are describe()'s own: axis 58.50 -> 62.25, net 54.00 -> 57.60", () => {
    expect(d.totals.axis).toEqual({ before: 58.5, after: 62.25, delta: 3.75 });
    expect(d.totals.net).toEqual({ before: 54, after: 57.6, delta: 3.6 });
  });
  it("agrees with impact() row for row and in the totals", () => {
    const r = impact(flat, flat5000);
    for (const row of r.changed.filter((c) => c.area_m2 && c.area_m2.delta !== 0)) {
      const mine = d.rooms.find((x) => x.id === row.id)!;
      expect(mine.axis).toEqual(row.area_m2);
      expect(mine.net).toEqual(row.net_area_m2);
    }
    expect(d.totals.axis).toEqual(r.totals!.area_m2);
    expect(d.totals.net).toEqual(r.totals!.net_area_m2);
  });
  it("names the convention on every figure", () => {
    const lines = deltaLines(d);
    expect(lines[0]).toBe("Living / Kitchen: axis +2.70 m² (24.30 → 27.00); net +2.62 m² (22.84 → 25.46)");
    expect(lines.at(-1)).toBe("Total: axis +3.75 m² (58.50 → 62.25); net +3.60 m² (54.00 → 57.60)");
    expect(lines).toContain("2 rooms unchanged.");
  });
});

suite("areaChange: overlap, storeys, added and removed rooms, unknown net", () => {
  it("overlapping rooms: the total is describe()'s, never the room figures added up", () => {
    const a = read("studio.arch");
    const b = a.replace('size 4000x6000 label "Living / Kitchen"', 'size 4500x6000 label "Living / Kitchen"');
    expect(b).not.toBe(a);
    const d = compared(describe(a), describe(b));
    const r = impact(a, b);
    expect(d.totals.axis).toEqual(r.totals!.area_m2);
    expect(d.totals.axis.delta).toBe(0);
    const rooms = d.rooms.reduce((n, x) => n + x.axis.delta, 0);
    expect(rooms).toBeGreaterThan(0);
    expect(rooms).not.toBe(d.totals.axis.delta);
  });
  it("a change only upstairs reads as zero on the lowest storey, and says the rest was not compared", () => {
    const a = read("two-storey.arch");
    const b = a.replace("room id=bed2 at (2200,3600) size 5800x3400", "room id=bed2 at (2200,3600) size 5800x3000");
    expect(b).not.toBe(a);
    const d = compared(describe(a), describe(b));
    expect(d.rooms).toEqual([]);
    const lines = deltaLines(d);
    expect(lines[0]).toBe("No room's axis or net area changed on the lowest storey.");
    expect(lines.at(-1)).toBe("Lowest storey only: the other 1 storey is not compared.");
  });
  it("keeps the missing side of an added or removed room", () => {
    const a = describe(flat);
    const b = structuredClone(a);
    b.rooms = b.rooms.filter((r) => r.id !== "r_bath");
    b.rooms.push({ ...a.rooms[0]!, id: "r_new", label: "Study", area_m2: 10, net_area_m2: 9 });
    const d = compared(a, b);
    const gone = d.rooms.find((r) => r.id === "r_bath")!;
    expect(gone).toMatchObject({ change: "removed", axis: { before: 6.93, delta: -6.93 } });
    expect(gone.axis.after).toBeUndefined();
    const added = d.rooms.find((r) => r.id === "r_new")!;
    expect(added).toMatchObject({ change: "added", axis: { after: 10, delta: 10 }, net: { after: 9, delta: 9 } });
    expect(added.axis.before).toBeUndefined();
    const lines = deltaLines(d);
    expect(lines).toContain("Bath (removed): axis 6.93 m² (gone); net 6.14 m² (gone)");
    expect(lines).toContain("Study (added): axis 10.00 m² (new); net 9.00 m² (new)");
  });
  it("an unknown net is unknown, never 0", () => {
    const a = describe(flat);
    const b = structuredClone(a);
    delete b.rooms.find((r) => r.id === "r_live")!.net_area_m2;
    b.rooms.find((r) => r.id === "r_live")!.area_m2 = 25;
    delete b.totals!.net_floor_area_m2;
    const d = compared(a, b);
    const live = d.rooms.find((r) => r.id === "r_live")!;
    expect(live.net).toBeUndefined();
    expect(d.totals.net).toBeUndefined();
    const lines = deltaLines(d);
    expect(lines[0]).toBe("Living / Kitchen: axis +0.70 m² (24.30 → 25.00); net unknown");
    expect(lines.at(-1)).toMatch(/; net unknown$/);
  });
  it("cannot compare a plan that did not compile or a missing summary, and says so", () => {
    const ok = describe(flat);
    const bad = describe("plan {");
    expect(bad.ok).toBe(false);
    for (const d of [areaChange(ok, bad), areaChange(undefined, ok), areaChange(ok, undefined)]) {
      expect(d.kind).toBe("incomparable");
      expect(deltaLines(d)[0]).toMatch(/^Areas not compared/);
    }
  });
  it("signs and rounds like describe(): 0.1 + 0.2 is +0.30, no negative zero", () => {
    expect(signed(0.3)).toBe("+0.30");
    expect(signed(-1.05)).toBe("-1.05");
    expect(signed(0)).toBe("0.00");
    const a = describe(flat);
    const b = structuredClone(a);
    b.rooms[0]!.area_m2 = Math.round((a.rooms[0]!.area_m2 + 0.0004) * 100) / 100;
    expect(compared(a, b).rooms).toEqual([]);
  });
});

suite("checkKnobInput: bounds shown, nothing clamped", () => {
  const k = { min: 2700, max: 6300, step: 50, count: false };
  it("accepts a value on the lattice, 4500 included", () => {
    expect(checkKnobInput(k, "4500")).toEqual({ ok: true, value: 4500 });
    expect(checkKnobInput(k, " 2700 ")).toEqual({ ok: true, value: 2700 });
    expect(checkKnobInput(k, "6300")).toEqual({ ok: true, value: 6300 });
  });
  it("refuses out-of-range values with the bounds", () => {
    expect(checkKnobInput(k, "9000")).toEqual({
      ok: false,
      message: "9000 mm is outside 2700–6300 mm, in steps of 50.",
    });
    expect(checkKnobInput(k, "2650").ok).toBe(false);
  });
  it("refuses a value between steps, naming its neighbours", () => {
    expect(checkKnobInput(k, "4525")).toEqual({
      ok: false,
      message: "4525 mm is between steps. Nearest: 4500 or 4550 mm.",
    });
  });
  it("refuses empty and non-numeric text", () => {
    for (const t of ["", "  ", "abc", "Infinity"]) expect(checkKnobInput(k, t).ok).toBe(false);
  });
  it("counts have no unit", () => {
    const c = { min: 2, max: 6, step: 1, count: true };
    expect(checkKnobInput(c, "7")).toEqual({ ok: false, message: "7 is outside 2–6, in steps of 1." });
    expect(checkKnobInput(c, "3")).toEqual({ ok: true, value: 3 });
  });
});
