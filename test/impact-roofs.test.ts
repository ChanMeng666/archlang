/** Card RM9.308: `impact` reports roofs and roof windows as `diffPlans` pairs them, on every storey. */
import { describe, expect, it } from "vitest";
import { impact } from "../src/impact.js";
import type { ElementDef } from "../src/index.js";
import { withoutCoverage } from "./helpers/impact-coverage.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";

const rect = (x0: number, y0: number, x1: number, y1: number) =>
  `(${x0},${y0}) (${x1},${y0}) (${x1},${y1}) (${x0},${y1})`;
const ROOM = `room id=r at (0,0) size 9000x8000 label "Room"`;
const flat = (...lines: string[]) => `plan "R" {\n  units mm\n  ${[ROOM, ...lines].join("\n  ")}\n}\n`;
const upper = (...lines: string[]) =>
  `plan "R" {\n  units mm\n  level 1 { room id=g at (0,0) size 9000x8000 label "Ground" }\n` +
  `  level 2 {\n    ${[ROOM, ...lines].join("\n    ")}\n  }\n}\n`;
const main = (north: number) => `roof polygon ${rect(0, north, 9000, 8000)} ridge x pitch 30 eaves 2500`;
const porch = `roof polygon ${rect(9000, 0, 11000, 2000)} rise left pitch 5 eaves 2200`;
const shed = `roof polygon ${rect(-4000, 0, -1000, 3000)} rise up pitch 5 eaves 2200`;
const win = `roof_window at (2000,6000) width 780 length 1180`;
const rows = (r: ReturnType<typeof impact>) => r.changed.map((c) => [c.id, c.kind, c.change, c.root]);

describe("impact and roofs", () => {
  it("an upper storey's roofs are listed, and `changed` keeps to the lowest storey", () => {
    const r = impact(upper(main(-1000), porch), upper(main(0), porch, win));
    expect(r.ok).toBe(true);
    expect(r.changed).toEqual([]);
    expect(r.roofs).toMatchObject([{ id: "roof_1", level: 2, change: "resized", edges: { top: 1000 } }]);
    expect(r.roof_windows).toMatchObject([{ id: "roof_window_1", level: 2, change: "added", roof: "roof_1" }]);
    const at = r.summary.indexOf("Roofs on other storeys (2):");
    expect(r.summary.slice(at - 1, at + 3)).toEqual([
      "Changed (0): none",
      "Roofs on other storeys (2):",
      "  roof roof_1 on level 2 resized (81.0 m² → 72.0 m²; top edge +1000 mm); ridge 5098 mm → 4809 mm",
      "  roof window roof_window_1 on level 2 added (780 × 1180 mm, in roof roof_1)",
    ]);
  });

  it("on the lowest storey `changed` says it once, in the same words, with its why", () => {
    const r = impact(flat(main(-1000), porch), flat(main(0), porch));
    expect(rows(r)).toEqual([["roof_1", "roof", "resized", "edited"]]);
    expect(r.changed[0]!.detail).toBe("resized (81.0 m² → 72.0 m²; top edge +1000 mm); ridge 5098 mm → 4809 mm");
    expect(r.roofs).toHaveLength(1);
    expect(r.summary.join("\n")).not.toContain("Roofs on other storeys");
  });

  it("a gable's unlike sides are listed side by side, on the lowest storey and above it", () => {
    const gable = (up: string) => `${main(0)} up ${up}`;
    const says =
      "sides up 25° from 2500 mm and down 30° from 2500 mm → up 25° from 2700 mm and down 30° from 2500 mm, ridge ";
    const r = impact(flat(gable("pitch 25")), flat(gable("pitch 25 eaves 2700")));
    expect(rows(r)).toEqual([["roof_1", "roof", "changed", "edited"]]);
    expect(r.changed[0]!.detail).toContain(says);
    const above = impact(upper(gable("pitch 25")), upper(gable("pitch 25 eaves 2700")));
    expect(above.changed).toEqual([]);
    expect(above.roofs).toMatchObject([{ level: 2, sidesAfter: [{ eavesMm: 2700 }, { eavesMm: 2500 }] }]);
    expect(above.summary.join("\n")).toContain(says);
  });

  it("a roof written ahead of the others is the only change, windows and hosts included", () => {
    const before = flat(main(0), porch, win);
    const after = flat(shed, main(0), porch, win);
    expect(rows(impact(before, after))).toEqual([["roof_1", "roof", "added", "edited"]]);
    const back = impact(after, before);
    expect(rows(back)).toEqual([["roof_1", "roof", "removed", "edited"]]);
    expect(JSON.stringify(back) + back.summary.join("\n")).not.toContain("\u0000");
    expect(JSON.stringify(back)).not.toContain("\\u0000");
  });

  it("names a removed host even if a half of it reuses its number, on either storey", () => {
    const halves = [rect(0, 0, 4500, 8000), rect(4500, 0, 9000, 8000)].map(
      (ring) => `roof polygon ${ring} ridge x pitch 30 eaves 2500`,
    );
    const detail = "re-hosted: roof roof_1 (removed) → roof roof_1";
    for (const plan of [flat, upper]) {
      const r = impact(plan(main(0), win), plan(...halves, win));
      expect(r.roof_windows).toMatchObject([{ change: "rehosted", roofBefore: "roof_1", roof: "roof_1" }]);
      expect(r.summary.filter((s) => s.includes(detail))).toHaveLength(1);
      if (plan === flat) expect(r.changed.find((c) => c.kind === "roof_window")?.detail).toBe(detail);
    }
  });

  it("a window that stays while its host is re-cut is held by it", () => {
    // Only a written host is a recorded dependency; its number shifts with the shed that goes.
    const r = impact(flat(shed, main(-1000), `${win} roof roof_2`), flat(main(0), `${win} roof roof_1`));
    expect(rows(r)).toEqual([
      ["roof_1", "roof", "removed", "edited"],
      ["roof_1", "roof", "resized", "edited"],
    ]);
    expect(r.held.map((h) => [h.id, h.because.map((b) => [b.via, b.name, b.change])])).toEqual([
      ["roof_window_1", [["on", "roof_1", "resized"]]],
    ]);
  });

  it("a roof marked for demolition is removed, with its window; one never there is silent", () => {
    const gone = `${main(0)} status demolish`;
    const r = impact(flat(main(0), win), flat(gone, `${win} status demolish`));
    expect(rows(r)).toEqual([
      ["roof_1", "roof", "removed", "edited"],
      ["roof_window_1", "roof_window", "removed", "edited"],
    ]);
    expect(impact(flat(gone), flat()).changed).toEqual([]);
    expect(impact(flat(), flat(gone)).changed).toEqual([]);
    expect(rows(impact(flat(gone), flat(main(0))))).toEqual([["roof_1", "roof", "added", "edited"]]);
  });

  it("an edit of a roof that is marked for demolition on both sides still shows", () => {
    const gone = (north: number) => `${main(north)} status demolish`;
    expect(rows(impact(flat(gone(0)), flat(gone(-500))))).toEqual([["roof_1", "roof", "changed", "edited"]]);
    const inserted = impact(flat(gone(0), porch), flat(shed, gone(0), porch));
    expect(rows(inserted)).toEqual([["roof_1", "roof", "added", "edited"]]);
  });

  it("a lock sees a window marked for demolition that only one side has", () => {
    const w = "roof_window id=w at (2000,6000) width 780 length 1180 status demolish";
    const [a, b] = [flat(main(0), w), flat(main(0))];
    const lock = (x: string, y: string) => impact(x, y, { lock: ["w"] }).lock!;
    expect(lock(a, b)).toMatchObject({ ok: false, violations: [{ id: "w", kind: "roof_window", change: "vanished" }] });
    expect(lock(b, a)).toMatchObject({ ok: false, violations: [{ id: "w", kind: "roof_window", change: "appeared" }] });
    expect(lock(a, a).ok).toBe(true);
    expect(impact(a, b).changed).toEqual([]);
  });

  it("a shed written ahead of a demolished host does not change the windows in it", () => {
    const gone = `${main(0)} status demolish`;
    const w = "roof_window id=w at (2000,6000) width 780 length 1180 status demolish";
    const r = impact(flat(gone, w), flat(shed, gone, w), { lock: ["w"] });
    expect(rows(r)).toEqual([["roof_1", "roof", "added", "edited"]]);
    expect(r.lock!.ok).toBe(true);
    const moved = impact(flat(gone, w), flat(shed, gone, w.replace("2000,6000", "3000,6000")));
    expect(rows(moved).map((x) => x.slice(0, 3))).toContainEqual(["w", "roof_window", "moved"]);
  });

  it("a plugin's roof is compared as the plugin made it, and no private key is printed", () => {
    const base = BUILTIN_REGISTRY.byKind.get("roof")!;
    const plugins: ElementDef[] = [{ ...base, resolve: (n, ctx) => base.resolve!(n, ctx) }];
    const text = (r: ReturnType<typeof impact>) => JSON.stringify(r) + r.summary.join("\n");
    const same = impact(flat(main(0), porch), flat(main(0), porch), { plugins });
    expect(same.changed).toEqual([]);
    const shifted = impact(flat(main(0), porch), flat(shed, main(0), porch), { plugins });
    expect(rows(shifted).map((x) => x.slice(0, 3))).toEqual([["roof_1", "roof", "added"]]);
    const removed = impact(flat(main(0), porch), flat(main(0)), { plugins });
    expect(removed.unknown!.map((u) => u.id)).toContain("roof_2");
    for (const r of [shifted, removed]) for (const nul of ["\u0000", "\\u0000"]) expect(text(r)).not.toContain(nul);
  });

  it("status new, which the comparison does not read, still shows as `changed`", () => {
    const r = impact(flat(main(0)), flat(`${main(0)} status new`));
    expect(rows(r)).toEqual([["roof_1", "roof", "changed", "edited"]]);
    expect(r.roofs).toBeUndefined();
  });

  it("a plan whose roofs did not change gains no key and no line", () => {
    const src = upper(main(0), porch, win);
    const r = impact(src, `# revision\n${src}`);
    expect(Object.keys(r).filter((k) => k.startsWith("roof"))).toEqual([]);
    // The coverage (RM9.381) names roofs whether or not one changed.
    expect(withoutCoverage(r).summary.filter((l) => /roof/i.test(l))).toEqual([]);
  });

  it("lowest storeys with different numbers: `changed` pairs by id, the lists by level", () => {
    const level = (n: number, roof: string) =>
      `plan "R" {\n  units mm\n  level ${n} {\n    ${ROOM}\n    ${roof}\n  }\n}\n`;
    const r = impact(level(1, main(0)), level(2, main(0)));
    expect(r.changed).toEqual([]);
    expect(r.roofs!.map((x) => [x.level, x.change])).toEqual([
      [1, "removed"],
      [2, "added"],
    ]);
    expect(r.summary).toContain("Roofs on other storeys (2):");
  });
});
