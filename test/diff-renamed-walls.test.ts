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
    // The whole row: no host field. The room it joins has another id and no label to pair by.
    expect(diffPlans(plan("b", { more: door }), plan("c", { more: door })).openings).toEqual([
      {
        id: "d",
        kind: "door",
        change: "rehosted",
        widthBeforeMm: 900,
        widthAfterMm: 900,
        between: ["a", "c"],
        betweenBefore: ["a", "b"],
      },
    ]);
  });
  it("still reports the host of a door whose placement as written names the renamed room", () => {
    const door = (b: string) => plan(b, { more: `door id=d between a and ${b} at center width 900` });
    expect(diffPlans(door("b"), door("c")).openings).toMatchObject([
      {
        id: "d",
        hostBefore: 'the partition between "a" and "b"',
        relationBefore: "between a and b",
        relationAfter: "between a and c",
      },
    ]);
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
  it("pairs whatever the last bit of a sum of the rooms' sizes", () => {
    // In renamed instances, so the ring has another name and only its centreline can pair it.
    const unit = (rooms: string, as: string) => `plan "W" { units mm
      component unit() { ${rooms}
        walls from rooms exterior 200 partition 100 }
      place unit() as ${as} at (0,0) }`;
    const split = unit("room id=p at (0,0) size 1000.1x3000\nroom id=q at (1000.1,0) size 1000.2x3000", "west");
    const whole = unit("room id=r at (0,0) size 2000.3x3000", "w2");
    expect(1000.1 + 1000.2).not.toBe(2000.3);
    expect(rows(split, whole)).toEqual([['the partition between "west.p" and "west.q"', "removed"]]);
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

suite("a derived wall in a renamed instance of a component", () => {
  const unit = (places: string) => `plan "U" { units mm
    component unit(t) {
      room id=a at (0,0) size 4000x3000
      room id=b at (4000,0) size 2000x3000
      walls from rooms exterior t partition 100
    }
    ${places} }`;
  const ring = "the exterior wall derived from the rooms";

  it("has one `impact` row, as it has one in `diffPlans`", () => {
    const [p, q] = [unit("place unit(200) as west at (0,0)"), unit("place unit(300) as w2 at (0,0)")];
    expect(rows(p, q)).toEqual([[ring, "rethickened"]]);
    expect(wallRows(p, q).map((c) => [c.name, c.change])).toEqual([[ring, "rethickened"]]);
  });
  it("takes no row from another instance, whose own wall changed", () => {
    const east = (t: number) => `place unit(${t}) as east at (9000,0)`;
    const [p, q] = [
      unit(`place unit(200) as west at (0,0) ${east(200)}`),
      unit(`place unit(200) as w2 at (0,0) ${east(300)}`),
    ];
    expect(rows(p, q)).toEqual([[`${ring} in east`, "rethickened"]]);
    const shown = wallRows(p, q);
    expect(shown.map((c) => [c.name, c.change])).toEqual([[`${ring} in east`, "rethickened"]]);
    expect(JSON.stringify(shown)).not.toMatch(/w2|west/);
  });
  it.each(["(6000,0) mirror x", "(0,3000) mirror y", "(6000,3000) rotate 180"])(
    "pairs when it is placed `at %s`",
    (at) => {
      // Two equal rooms, so the turned instance draws the same centrelines from other vertices.
      const even = (place: string) =>
        unit(place)
          .replace("size 4000x3000", "size 3000x3000")
          .replace("at (4000,0) size 2000x3000", "at (3000,0) size 3000x3000");
      const [p, q] = [even("place unit(200) as west at (0,0)"), even(`place unit(200) as w2 at ${at}`)];
      expect(rows(p, q)).toEqual([]);
    },
  );
});
