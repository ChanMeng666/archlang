/**
 * The knobs' area readout and typed-value check (card RM9.49): pure, so no DOM. The figures are
 * compared with `impact()`'s own (`ImpactAreaDelta`, `totals`), which is what `arch impact --set`
 * prints, over the card's plan (RM-D195) and over plans with overlap and with storeys.
 */
import { readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import { describe, impact } from "../../src/index.js";
import type { SceneSummary } from "../../src/index.js";
import { areaChange, checkKnobInput, deltaLines, signed, UNCHANGED_SHOWN } from "../src/knob-delta.js";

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
    expect(d.unchanged).toEqual([
      { label: "Bedroom", area: 17.82 },
      { label: "Bath", area: 6.93 },
    ]);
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
    expect(lines).toContain("Unchanged (axis m²): Bedroom 17.82, Bath 6.93.");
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
  it("rounds the difference as describe() does, so float noise never reaches the readout", () => {
    expect(signed(0.3)).toBe("+0.30");
    expect(signed(-1.05)).toBe("-1.05");
    expect(signed(0)).toBe("0.00");
    const a = describe(flat);
    const b = structuredClone(a);
    // 0.3 - 0.1 is 0.19999999999999998 in floating point: only the rounding makes it 0.2.
    a.rooms[0]!.area_m2 = 0.1;
    b.rooms[0]!.area_m2 = 0.3;
    expect(b.rooms[0]!.area_m2 - a.rooms[0]!.area_m2).not.toBe(0.2);
    expect(compared(a, b).rooms[0]!.axis.delta).toBe(0.2);
    // A shrink under half a hundredth is no change, and never a negative zero.
    b.rooms[0]!.area_m2 = 0.1;
    a.rooms[0]!.area_m2 = 0.104;
    a.rooms[0]!.net_area_m2 = 0.05;
    b.rooms[0]!.net_area_m2 = 0.5;
    const d = compared(a, b).rooms.find((x) => x.id === a.rooms[0]!.id)!;
    expect(Object.is(d.axis.delta, 0)).toBe(true);
  });
  it("a net known on one side only is net unknown, never unchanged", () => {
    const a = describe(flat);
    const b = structuredClone(a);
    delete b.rooms.find((r) => r.id === "r_bed")!.net_area_m2;
    const d = compared(a, b);
    expect(d.unchanged.map((u) => u.label)).not.toContain("Bedroom");
    expect(deltaLines(d)).toContain("Bedroom: axis unchanged (17.82 m²); net unknown");
  });
  it("says rooms are compared by id when the room set changes, on auto-numbered rooms (renumbering)", () => {
    const plan = (n: number) =>
      `plan "Auto ids" {\n  units mm\n  let N = ${n}\n  for i in 0..N {\n    room at (i * 3000, 0) size 3000 x 3000 label "Unit {i}"\n  }\n  room at (0, 4000) size 5000 x 3000 label "Hall"\n  room at (6000, 4000) size 4000 x 3000 label "Store"\n}\n`;
    const d = compared(describe(plan(2)), describe(plan(3)));
    expect(d.rooms.some((r) => r.change === "added")).toBe(true);
    expect(deltaLines(d)).toContain("Rooms are compared by id; if rooms were renumbered, they may pair differently.");
    // No added or removed room: no such note.
    expect(compared(describe(flat), describe(flat5000)).notes).toEqual([]);
  });
  it("is a superset of impact's room rows: every impact row is here, every extra row has an unchanged axis area", () => {
    const pairs: [string, string][] = [
      [flat, flat5000],
      [
        read("studio.arch"),
        read("studio.arch").replace(
          'size 4000x6000 label "Living / Kitchen"',
          'size 4500x6000 label "Living / Kitchen"',
        ),
      ],
      [
        'plan "O" {\n  units mm\n  let W = 5000\n  room id=a at (0,0) size W x 4000 label "Open plan"\n  room id=b at (2000,0) size 3000 x 4000 label "Kitchen zone"\n}\n',
        'plan "O" {\n  units mm\n  let W = 5500\n  room id=a at (0,0) size W x 4000 label "Open plan"\n  room id=b at (2000,0) size 3000 x 4000 label "Kitchen zone"\n}\n',
      ],
    ];
    for (const [a, b] of pairs) {
      const d = compared(describe(a), describe(b));
      const r = impact(a, b);
      const impactRows = r.changed.filter((c) => c.kind === "room" && c.area_m2);
      const mine = new Set(d.rooms.map((x) => x.id));
      for (const row of impactRows.filter((c) => c.area_m2!.delta !== 0 || (c.net_area_m2?.delta ?? 0) !== 0))
        expect(mine.has(row.id!)).toBe(true);
      const theirs = new Set(impactRows.map((c) => c.id));
      for (const x of d.rooms.filter((y) => !theirs.has(y.id))) expect(x.axis.delta).toBe(0);
    }
  });
});

suite("a wall-thickness knob: net area moves, axis area does not", () => {
  const part = (v: number) =>
    flat
      .replace("partition 100", "partition PART")
      .replace("  let LIVING = 4500", `  let PART = ${v}\n  let LIVING = 4500`);
  const a = part(100);
  const b = part(150);
  it("impact lists no rooms, and the readout says the net changed on rooms with unchanged axis areas", () => {
    expect(a).not.toBe(flat);
    const r = impact(a, b);
    expect(r.changed.filter((c) => c.kind === "room" && c.area_m2 && c.area_m2.delta !== 0)).toEqual([]);
    const d = compared(describe(a), describe(b));
    // The second direction of the superset check runs: rows exist, all net-only.
    expect(d.rooms.length).toBeGreaterThan(0);
    for (const x of d.rooms) {
      expect(x.axis.delta).toBe(0);
      expect(x.net?.delta ?? 0).not.toBe(0);
    }
    const theirs = new Set(r.changed.filter((c) => c.kind === "room" && c.area_m2).map((c) => c.id));
    for (const x of d.rooms.filter((y) => !theirs.has(y.id))) expect(x.axis.delta).toBe(0);
    expect(d.totals.axis.delta).toBe(0);
    expect(d.totals.net!.delta).toBeLessThan(0);
  });
});

suite("the Unchanged line is capped", () => {
  it("names the first rooms and counts the rest", () => {
    const n = UNCHANGED_SHOWN + 5;
    const plan = (w: number) =>
      `plan "Many" {\n  units mm\n  let W = ${w}\n  room id=r0 at (0,0) size W x 3000 label "Moving"\n` +
      Array.from(
        { length: n },
        (_, i) => `  room id=u${i} at (0, ${4000 * (i + 1)}) size 3000 x 3000 label "Room ${i}"\n`,
      ).join("") +
      "}\n";
    const d = compared(describe(plan(3000)), describe(plan(3500)));
    expect(d.unchanged).toHaveLength(n);
    const line = deltaLines(d).find((l) => l.startsWith("Unchanged"))!;
    expect(line).toContain(`Room ${UNCHANGED_SHOWN - 1} `);
    expect(line).not.toContain(`Room ${UNCHANGED_SHOWN} `);
    expect(line.endsWith(`, +5 more.`)).toBe(true);
    // At the cap exactly, nothing is hidden.
    const few = { ...d, unchanged: d.unchanged.slice(0, UNCHANGED_SHOWN) };
    expect(deltaLines(few).find((l) => l.startsWith("Unchanged"))).not.toContain("more");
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
  it("is exact about steps: 4500.00004 is refused, float noise is not", () => {
    expect(checkKnobInput(k, "4500.00004").ok).toBe(false);
    const fine = { min: 0.1, max: 1, step: 0.1, count: false };
    expect(checkKnobInput(fine, "0.30000000000000004").ok).toBe(true);
    expect(checkKnobInput(fine, "0.7").ok).toBe(true);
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
