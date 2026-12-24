/** The opening through the upper wall and the stair well in both axonometric views (RM9.482). */
import { describe as suite, expect, it } from "vitest";
import { compile, describe, lint, resolvePlan } from "../src/index.js";
import { MAX_JOINERY_SPLIT_WORK, meterDraw } from "../src/draw-meter.js";
import { facesOf, type Face } from "../src/view/extrude.js";

const WALL = "wall id=n exterior thickness 300 { (4000,150) (11000,150) (11000,8000) (4000,8000) close }";
const DOOR = "door id=front on n at 5430 width 1010 on st6.landing";
const WELL = "void at (8300,300) size 2260x3260";
const LOWER = `${WALL}
    stair id=st6 dir up width 1000 {
      flight at (8300,2000) size 1000x1300
      landing at (8300,300) size 2260x1700
      flight at (9560,2000) size 1000x1560
    }
    ${DOOR}`;
const house = (upper = WALL, how = "") => `plan "Landing" {
  units mm
  datum level 0
  component kg() {
    ${LOWER}
  }
  component eg() {
    ${upper}
  }
  level -1 "KG" height 2350 {
    place kg() as low at (0,0) ${how}
  }
  level 0 "EG" height 2800 {
    place eg() as high at (0,0) ${how}
  }
}`;

function storeys(src: string) {
  const { levels, diagnostics } = resolvePlan(src);
  expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return levels.map(({ ir }, index) => ({ ir, index }));
}
const points = (fs: Face[], id: string) => fs.filter((f) => f.elementId === id).flatMap((f) => f.loops.flat());
const head = (src: string) => Math.min(...points(facesOf(storeys(src)), "L1:high.n#0h").map((p) => p.z));

suite("a stair landing door in --view", () => {
  it.each(["", "mirror x", "rotate 90"])("uses exactly the upper cut drawn by an explicit opening, %s", (how) => {
    const src = house(WALL, how);
    const before = JSON.stringify([describe(src), lint(src)]);
    const plans = storeys(src);
    const fs = facesOf(plans);
    expect(plans[1]!.ir.walls[0]!.openings).toEqual([]);
    expect(facesOf(plans)).toEqual(fs);
    expect(Math.max(...points(fs, "L0:low.n#0s").map((p) => p.z))).toBeCloseTo((6 * 2350) / 13, 8);
    expect(head(src)).toBe(3184.615);
    // The explicit hole owns the same slot and must not get a second one.
    const explicit = house(`${WALL}\n    opening on n at 5430 width 1010 head 834.615`, how);
    expect(facesOf(storeys(explicit))).toEqual(fs);
    for (const view of ["iso", "axon"] as const) {
      const svg = compile(src, { view }).svg;
      expect(svg.length).toBeGreaterThan(0);
      expect(compile(explicit, { view }).svg).toBe(svg);
    }
    expect(JSON.stringify([describe(src), lint(src)])).toBe(before);
  });

  it("keeps a return flush with the jamb, and uses the upper wall's own thickness", () => {
    const src = house(WALL.replaceAll("300", "400")).replaceAll("5430", "6295").replaceAll("2260", "2500");
    const fs = facesOf(storeys(src));
    const ps = points(fs, "L1:high.n#0h");
    expect(new Set(ps.map((p) => p.x))).toEqual(new Set([9790, 10800]));
    expect(new Set(ps.map((p) => p.y))).toEqual(new Set([-50, 350]));
    // The inner jamb meets the return along its unbroken side. Check
    // both the lintel corner and the entire side through that point.
    expect(ps).toContainEqual({ x: 10800, y: 350, z: 3184.615 });
    const sides = fs.filter((f) => f.elementId === "L1:walls@2800" && f.cullable);
    expect(sides.map((f) => f.loops[0])).toContainEqual([
      { x: 10800, y: 7800, z: 2350 },
      { x: 10800, y: -50, z: 2350 },
      { x: 10800, y: -50, z: 5150 },
      { x: 10800, y: 7800, z: 5150 },
    ]);
  });

  it("stops at a missing, short or misaligned wall, and respects an existing window's whole slot", () => {
    for (const upper of [
      "room at (4150,300) size 6700x7550",
      WALL.replaceAll("300 {", "300 height 800 {"),
      WALL.replaceAll(",150)", ",151)"),
      WALL.replaceAll("(4000,150)", "(4000,150) (9430,150)"),
      `${WALL}\n    window on n at 6300 width 900`,
    ]) {
      const src = house(upper);
      const high = (s: string) => facesOf(storeys(s)).filter((f) => f.elementId.startsWith("L1:"));
      expect(high(src)).toEqual(high(src.replaceAll(" on st6.landing", "")));
    }
  });

  it("crosses a reversed open run once, only when the head passes the storey boundary", () => {
    const upper = "wall id=n exterior thickness 300 { (11000,150) (4000,150) }";
    const at = (height: number) => house(upper).replaceAll(DOOR, `${DOOR} head ${height}`);
    expect(head(at(1200))).toBe(Infinity);
    expect(head(at(1265.385))).toBe(Infinity);
    expect(head(at(1265.386))).toBe(2350.001);
    expect(head(at(2010))).toBe(3094.615);
    const three = house(upper).replaceAll("level -1", `level -2 "Cellar" height 3000 { ${WALL} }\n  level -1`);
    const fs = facesOf(storeys(three));
    expect(points(fs, "L2:high.n#0h")).toContainEqual({ x: 8925, y: 0, z: 6184.615 });
    expect(points(fs, "L0:n#0h")).toEqual([]);
  });

  it("joins a clear well to the threshold even when the room reaches the wall centreline", () => {
    const floor = (hole: string) => {
      const src = house(`${WALL}\n    room id=r at (4150,150) size 6700x7550\n    ${hole}`);
      const fs = facesOf(storeys(src));
      return fs.find((f) => f.elementId === "L1:high.r")!.loops;
    };
    const whole = floor(WELL);
    expect(whole).toHaveLength(1);
    expect(whole[0]).toContainEqual({ x: 8925, y: 150, z: 2350 });
    expect(whole[0]).toContainEqual({ x: 9935, y: 150, z: 2350 });
    expect(floor("void at (8300,300) size 1000x3260\n    void at (9300,300) size 1260x3260")).toEqual(whole);
    expect(floor(WELL.replaceAll("2260", "2259"))[0]).toEqual(floor("")[0]);
  });

  it("charges the search before testing the first upper run", () => {
    const plans = storeys(house());
    const lower = meterDraw(() => facesOf(plans.slice(0, 1))).used[2]!;
    const upper = plans[1]!.ir;
    const elements = upper.elements.map((e) =>
      e.kind === "wall"
        ? {
            ...e,
            get points(): never {
              throw new Error("read the wall before charging the search");
            },
          }
        : e,
    );
    const guarded = [plans[0]!, { ir: { ...upper, elements }, index: 1 }];
    const capped = meterDraw(() => facesOf(guarded), [], [0, 0, MAX_JOINERY_SPLIT_WORK - lower]);
    expect(capped.signal).toMatchObject({ count: 2, level: 0 });
  }, 30_000);
});
