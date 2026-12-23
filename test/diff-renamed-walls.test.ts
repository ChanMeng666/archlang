/**
 * Follow-up to card RM9.309 (#1909): a wall `walls from rooms` derived is named by its rooms, so a
 * renamed room used to report walls that never moved as removed and added. `diffPlans` and `impact`
 * pair those by their centreline (`renamedWalls`, `src/diff.ts`).
 */
import { describe as suite, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { diffPlans } from "../src/diff.js";
import { impact } from "../src/impact.js";

const plan = (b: string, { x = 4000, t = 100, more = "" } = {}) =>
  `plan "W" {\n  units mm\n  room id=a at (0,0) size ${x}x5000\n  room id=${b} at (${x},0) size ${8000 - x}x5000\n` +
  `  walls from rooms exterior 300 partition ${t}\n  ${more}\n}\n`;
const rows = (a: string, b: string) => diffPlans(a, b).walls.map((w) => [w.name, w.change]);
const wallRows = (a: string, b: string) => impact(a, b).changed.filter((c) => c.kind === "wall");

suite("a derived wall whose rooms were renamed", () => {
  it("is not removed and added, in either direction, in `diffPlans` or `impact`", () => {
    for (const other of ["c", "Z", "A0"])
      for (const [p, q] of [
        [plan("b"), plan(other)],
        [plan(other), plan("b")],
      ] as const) {
        const d = diffPlans(p, q);
        expect([d.ok, d.walls, d.openings]).toEqual([true, [], []]);
        expect(wallRows(p, q)).toEqual([]);
      }
  });
  it("shows its new thickness", () => {
    expect(diffPlans(plan("b"), plan("c", { t: 120 })).walls).toMatchObject([
      { name: 'the partition between "a" and "c"', derived: true, change: "rethickened", thicknessBeforeMm: 100 },
    ]);
  });
  it("keeps the door standing in it, whose host did not change", () => {
    const door = "door id=d at (4000,2500) width 900";
    const d = diffPlans(plan("b", { more: door }), plan("c", { more: door }));
    expect(d.openings.filter((o) => o.hostBefore !== undefined)).toEqual([]);
  });
  it("is removed and added when it also moved: nothing proves which wall it was", () => {
    expect(rows(plan("b"), plan("c", { x: 4500 })).filter(([n]) => n!.includes("partition"))).toEqual([
      ['the partition between "a" and "b"', "removed"],
      ['the partition between "a" and "c"', "added"],
    ]);
  });
  it("a moved wall whose rooms kept their names still pairs by name", () => {
    expect(rows(plan("b"), plan("b", { x: 4500 }))).toEqual([['the partition between "a" and "b"', "moved"]]);
  });
  it("renaming any one room of a shipped plan leaves its walls alone", () => {
    const src = readFileSync(join(__dirname, "../examples/two-bed.arch"), "utf8");
    const ids = [...src.matchAll(/\broom\b[^\n]*?\bid=(\w+)/g)].map((m) => m[1]!);
    expect(ids.length).toBeGreaterThan(3);
    for (const id of ids) {
      const to = src.replace(new RegExp(`(?<![\\w"])${id}(?![\\w"])`, "g"), `${id}_new`);
      const d = diffPlans(src, to);
      expect([id, d.ok, d.walls]).toEqual([id, true, []]);
    }
  });
});
