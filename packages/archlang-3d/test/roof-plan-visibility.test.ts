/** RM9.669. Measurements in mm from the authored centrelines, independent of the mesh. */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { readSheet } from "./drawing-oracle.js";
import { RoofCuts } from "../src/mesh/roof.js";
import { adaptPlan, drawView } from "../src/index.js";
import { type RoofPlan, roofPlan, roofPlanLooks } from "../src/roofplan/plan.js";

const shell = "(0,0) (8000,0) (8000,5000) (0,5000) close";
const gable = `wall id=box exterior thickness 200 { ${shell} }
  roof overhang 300 wall box ridge x pitch 30 eaves 3000`;
const partition = (height: number) =>
  `wall id=screen partition thickness 200 height ${height} { (4000,500) (4000,4500) }`;
const source = (body: string) => `plan "Roof visibility" { units mm
  ${body}
}`;
function sceneOf(body: string) {
  const result = adaptPlan(source(body));
  if (!result.ok) throw new Error(result.refusal.message);
  return result.scene;
}
function plan(body: string): RoofPlan {
  const result = roofPlan(sceneOf(body));
  if ("tooLarge" in result || "invalidJoin" in result) throw new Error(JSON.stringify(result));
  return result;
}
const ridge = (rp: RoofPlan) =>
  rp.lines
    .filter((l) => l.kind === "ridge")
    .map(({ a, b }) => [Math.min(a[0], b[0]) / 1000, Math.max(a[0], b[0]) / 1000])
    .sort(([a], [b]) => Number(a) - Number(b));
const tops = (rp: RoofPlan) => rp.marks.filter((m) => m.wall).map((m) => [m.wall?.id, m.z / 1000]);
const eaves = (rp: RoofPlan) => rp.marks.filter((m) => m.kind === "eaves").map((m) => m.z / 1000);
// Half the outside wall plus overhang = 100 + 300 on each end. Ridge y = 2500.
const whole = [[-400, 8400]];
const below = (height: number) => `level 0 height 3200 { ${partition(height)} }
  level 1 height 3000 slab 250 { ${gable} }`;
const stack = (dy: number, height = 5400) => `${gable}
  wall id=stack partition thickness 100 height ${height} {
    (3600,${2100 + dy}) (4400,${2100 + dy}) (4400,${2900 + dy}) (3600,${2900 + dy}) close
  }`;
const passage = (head = "") => `${gable}
  ${partition(5200)}
  opening id=pass on screen at 2000 width 1200 ${head}`;
const parapets = (dx: number, thickness = 300) => `level 0 height 3200 {
    wall id=low exterior thickness 200 height 2800 { ${shell} }
  }
  level 1 height 3000 {
    wall id=high exterior thickness ${thickness} height 3100 {
      (${dx},0) (${8000 + dx},0) (${8000 + dx},5000) (${dx},5000) close
    }
    roof polygon (150,150) (7850,150) (7850,4850) (150,4850) rise up pitch 5 eaves 2200
  }`;
const sheds = (dy: number, start = -500) => `wall exterior thickness 200 { ${shell} }
  roof polygon (0,0) (8000,0) (8000,5000) (0,5000) rise down pitch 30 eaves 3000
  roof polygon (${start},${dy}) (8500,${dy}) (8500,${1200 + dy}) (${start},${1200 + dy}) rise down pitch 10 eaves 5200`;

describe("visible roof lines and their levels (RM9.669)", () => {
  it.each([8500, 2950, 2949, 1200])("a lower wall at %i ends at or below the slab", (height) => {
    // Slab bottom 3200 - 250 = 2950, ridge 3200 + 3000 + 2600 tan(30°) = 7701.111.
    const rp = plan(below(height));
    expect(ridge(rp)).toEqual(whole);
    expect(rp.wallTops).toEqual([]);
    expect(tops(rp)).toEqual([]);
    expect(rp.marks.find((m) => m.kind === "ridge")?.z).toBe(7_701_111);
  });

  it("keeps the exposed part beside a setback, without drawing sills or lintel seams", () => {
    const rp = plan(
      below(8500)
        .replace("(4000,500)", "(4000,-2000)")
        .replace("(4000,4500) }", "(4000,4500) }\nwindow id=light on screen at 500 width 600 sill 800 head 2200"),
    );
    // The slab reaches the outside of the 200 mm wall at y = -100.
    expect(ridge(rp)).toEqual(whole);
    expect(tops(rp)).toEqual([["screen", 8500]]);
    expect(rp.wallTops).toHaveLength(4);
    expect(rp.wallTops.flatMap((t) => [t.a[1], t.b[1]]).sort((a, b) => a - b)).toEqual([
      ...Array(4).fill(-2_000_000),
      ...Array(4).fill(-100_000),
    ]);
  });

  it("does not label the underside of a slab as an exposed top", () => {
    // Shift the upper wall and lower its floor to 2999. Only the part west of
    // x = 650 - 150 is still exposed at 2800. The slab stops the rest at 2799.
    const rp = plan(parapets(650).replace("level 0 height 3200", "level 0 height 2999"));
    expect(tops(rp)).toEqual([
      ["low", 2800],
      ["high", 6099],
    ]);
    const low = rp.wallTops.filter((line) => line.wall.id === "low");
    expect(low.length).toBeGreaterThan(0);
    expect(low.every((line) => Math.max(line.a[0], line.b[0]) <= 500_000)).toBe(true);
  });

  it("shows a short wall only through the accepted upper slab void", () => {
    const rp = plan(
      below(2800).replace(
        "roof overhang 300 wall box ridge x pitch 30 eaves 3000",
        `void id=v at (3500,1700) size 1000x1600
      roof polygon (0,0) (8000,0) (8000,1000) (0,1000) rise down pitch 5 eaves 3000`,
      ),
    );
    // The short roof ends at y=1000. Only y=1700..3300 is exposed through the slab.
    expect(rp.wallTops.map((l) => [l.a, l.b])).toEqual([
      [
        [3_900_000, 3_300_000],
        [3_900_000, 1_700_000],
      ],
      [
        [4_100_000, 1_700_000],
        [4_100_000, 3_300_000],
      ],
    ]);
    expect(rp.marks.find((m) => m.wall?.id === "screen")?.at).toEqual([3_900_000, 2_500_000]);
  });

  it("shows two 1 mm sides through a slit without inventing cut ends", () => {
    const rp = plan(
      below(2800).replace(
        "roof overhang 300 wall box ridge x pitch 30 eaves 3000",
        `void id=v at (3500,1700) size 1000x1
        roof polygon (0,0) (8000,0) (8000,1000) (0,1000) rise down pitch 5 eaves 3000`,
      ),
    );
    // The slab still covers both ends of the physical wall at y=500 and 4500.
    expect(rp.wallTops.map(({ a, b }) => [a, b])).toEqual([
      [
        [3_900_000, 1_701_000],
        [3_900_000, 1_700_000],
      ],
      [
        [4_100_000, 1_700_000],
        [4_100_000, 1_701_000],
      ],
    ]);
  });

  it("keeps a wall passing through a real void in the upper floor", () => {
    const rp = plan(below(8500).replace("slab 250 {", "slab 250 { void id=v at (3600,400) size 800x4200\n"));
    expect(ridge(rp)).toEqual([
      [-400, 3900],
      [4100, 8400],
    ]);
    expect(tops(rp)).toEqual([["screen", 8500]]);
  });

  it("ends the roof at the stack's outside but still outlines the flue", () => {
    const rp = plan(stack(0));
    // The outside spans 3600 - 50 to 4400 + 50. The 700 mm bore has no roof.
    expect(ridge(rp)).toEqual([
      [-400, 3550],
      [4450, 8400],
    ]);
    expect(rp.wallTops).toHaveLength(8);
    expect(tops(rp)).toEqual([["stack", 5400]]);
    expect(ridge(plan(stack(900)))).toEqual(whole);
    expect(ridge(plan(stack(0, 3000)))).toEqual(whole);
    // The ridge at 4501.111 mm is just above the shorter stack.
    expect(ridge(plan(stack(0, 4501)))).toEqual(whole);
    expect(ridge(plan(stack(0, 4502)))).toEqual([
      [-400, 3550],
      [4450, 8400],
    ]);
  });

  it("exposes the ridge between two jambs, with one level for the wall", () => {
    const rp = plan(passage());
    expect(ridge(rp)).toEqual(whole);
    // 500 + 2000 ± 600. Two 1400 × 200 tops with a return at each jamb.
    expect(rp.wallTops).toHaveLength(8);
    expect(
      rp.wallTops
        .filter((t) => t.a[1] === t.b[1])
        .map((t) => t.a[1] / 1000)
        .sort((a, b) => a - b),
    ).toEqual([500, 1900, 3100, 4500]);
    expect(tops(rp)).toEqual([["screen", 5200]]);
  });

  it("looks through an oblique passage at the host height", () => {
    // A 2400 by 3200 run is 4000 long. Its midpoint is still on the ridge.
    const rp = plan(passage("head 5200").replace("(4000,500) (4000,4500)", "(2800,900) (5200,4100)"));
    expect(ridge(rp)).toEqual(whole);
    expect(rp.wallTops).toHaveLength(8);
  });

  it.each([2200, 5199])("keeps a lintel with head %i", (head) => {
    const rp = plan(passage(`head ${head}`));
    expect(ridge(rp)).toEqual([
      [-400, 3900],
      [4100, 8400],
    ]);
    expect(rp.wallTops).toHaveLength(4);
  });

  it("leaves a lintel intact on the same wall as two through openings", () => {
    const rp = plan(`${passage()}
      opening id=second on screen at 500 width 400
      opening id=third on screen at 3500 width 400 head 2400`);
    expect(ridge(rp)).toEqual(whole);
    expect(rp.wallTops).toHaveLength(12);
    expect(tops(rp)).toEqual([["screen", 5200]]);
  });

  it.each([300, 200])("the %i mm upper parapet covers both edges of the lower", (thickness) => {
    const rp = plan(parapets(0, thickness));
    // 150 (or exactly 100) each side covers 100. Upper top = 3200 + 3100.
    expect(rp.wallTops.map((t) => t.wall.id)).toEqual(Array(8).fill("high"));
    expect(tops(rp)).toEqual([["high", 6300]]);
    expect(tops(plan(parapets(650, thickness)))).toEqual([
      ["low", 2800],
      ["high", 6300],
    ]);
  });

  it("keeps a 1 mm exposure but hides the lower wall under the slab across an opening upstairs", () => {
    expect(tops(plan(parapets(51)))).toEqual([
      ["low", 2800],
      ["high", 6300],
    ]);
    expect(tops(plan(parapets(50)))).toEqual([["high", 6300]]);
    const gap = parapets(0).replace("roof polygon", "opening id=gap on high at 4000 width 1000\nroof polygon");
    // The opening leaves the slab at 3000..3200 over the 2800 top.
    expect(tops(plan(gap))).toEqual([["high", 6300]]);
    expect(plan(gap).wallTops.some((line) => line.wall.id === "low")).toBe(false);
  });

  it("gives a level only to the exposed part of each eave", () => {
    // At y = 1200 the upper edge is still above 5200, the lower below 3700.
    expect(eaves(plan(sheds(0)))).toEqual([5200]);
    expect(eaves(plan(sheds(-200)))).toEqual([5200]);
    expect(eaves(plan(sheds(200)))).toEqual([3000, 5200]);
    const partial = plan(sheds(0, 3000));
    expect(partial.marks.find((m) => m.kind === "eaves" && m.z === 3_000_000)?.at).toEqual([1_500_000, 0]);
    const sheet = drawView(source(sheds(0)), { kind: "roof-plan" });
    if (!sheet.ok) throw new Error(sheet.refusal.message);
    expect(sheet.svg).toContain("+5.200");
    expect(sheet.svg).not.toContain("+3.000");
  });

  it("keeps the original datum positions when coincident eaves are level", () => {
    // Different pitches on a tied edge do not make either datum lower.
    const rp = plan(sheds(0, 3000).replace("eaves 5200", "eaves 3000"));
    expect(rp.marks.filter((m) => m.kind === "eaves").map((m) => m.at)).toEqual([
      [4_000_000, 0],
      [5_750_000, 0],
    ]);
  });

  it("keeps both levels at opposite interiors and reads a reversed datum on the south edge", () => {
    const south = sheds(0)
      .replaceAll("rise down", "rise up")
      .replace("(-500,0) (8500,0) (8500,1200) (-500,1200)", "(-500,3800) (8500,3800) (8500,5000) (-500,5000)");
    expect(eaves(plan(south))).toEqual([5200]);
    const apart = sheds(0).replaceAll(",1200)", ",-1200)").replace("rise down pitch 10", "rise up pitch 10");
    expect(eaves(plan(apart))).toEqual([3000, 5200]);
  });

  it("keeps a high window sill below a cut that has no lintel", () => {
    const screen = (sill: number) =>
      plan(`${gable}
      ${partition(5200)}
      window id=w on screen at 2000 width 1200 sill ${sill} head 5200`);
    // Ridge z = 3000 + 2600 tan(30°) = 4501.111. Sill spans x = 4000 ± 100.
    const high = screen(4700);
    expect(ridge(high)).toEqual([
      [-400, 3900],
      [4100, 8400],
    ]);
    expect(tops(high)).toContainEqual(["screen", 4700]);
    expect(
      high.wallTops
        .filter((l) => l.z === 4_700_000)
        .map((l) => l.a[0])
        .sort(),
    ).toEqual([3_900_000, 4_100_000]);
    // Each 200 mm return belongs to the taller jamb. A second sill seam would double the ink.
    const returns = high.wallTops.filter(({ a, b }) => a[1] === b[1] && (a[1] === 1_900_000 || a[1] === 3_100_000));
    expect(returns.map(({ a, b, z }) => [a[1], Math.abs(b[0] - a[0]), z])).toEqual([
      [1_900_000, 200_000, 5_200_000],
      [3_100_000, 200_000, 5_200_000],
    ]);
    expect(ridge(screen(4501))).toEqual(whole);
    expect(ridge(screen(4502))).toEqual([
      [-400, 3900],
      [4100, 8400],
    ]);
  });

  it("a stopped sill still hides the ridge below, but has no exposed top", () => {
    // Storey 5200 minus slab 200 stops the jambs at 5000. The 4700 sill
    // stands above the 4501.111 ridge even though the slab hides both jambs.
    const rp = plan(`level 0 height 5200 { ${gable}
      ${partition(5200)}
      window id=w on screen at 2000 width 1200 sill 4700 head 5200 }
      level 1 height 3000 { wall exterior thickness 200 { ${shell} } }`);
    expect(ridge(rp)).toEqual([
      [-400, 3900],
      [4100, 8400],
    ]);
    expect(tops(rp)).toEqual([]);
    expect(rp.wallTops).toEqual([]);
  });

  it("a landing door starting upstairs leaves the entire lower wall", () => {
    const scene = sceneOf(passage());
    const door = scene.levels[0]?.openings[0];
    if (!door) throw new Error("missing passage");
    door.kind = "door";
    door.on = { stair: "flight", landing: 1, from: 1 };
    const rp = roofPlan(scene);
    if (!("lines" in rp)) throw new Error("missing roof");
    expect(ridge(rp)).toEqual([
      [-400, 3900],
      [4100, 8400],
    ]);
    expect(rp.wallTops).toHaveLength(4);
  });

  it("clips a house stack against its full outside, including the shared side", () => {
    const ch =
      "wall id=ch partition thickness 120 height 6000 { (8000,2200) (8600,2200) (8600,2800) (8000,2800) close }";
    // Outside x = 8000 - 60 to 8600 + 60. Verge at x = 8400 loses y = 2140..2860.
    for (const body of [`${gable}\n${ch}`, `${ch}\n${gable}`]) {
      const rp = plan(body);
      expect(ridge(rp)).toEqual([[-400, 7940]]);
      const ends = rp.lines
        .filter((l) => l.a[0] === 8_400_000 && l.b[0] === 8_400_000)
        .flatMap((l) => [l.a[1] / 1000, l.b[1] / 1000])
        .sort((a, b) => a - b);
      // Two 120 mm returns at the house face, with no stroke bridging the 480 mm bore.
      const sides = rp.wallTops.filter(({ a, b }) => a[0] === 8_100_000 && b[0] === 8_100_000);
      expect(sides.flatMap(({ a, b }) => [a[1] / 1000, b[1] / 1000]).sort((a, b) => a - b)).toEqual([
        2140, 2260, 2740, 2860,
      ]);
      expect(sides.map(({ a, b }) => Math.abs(b[1] - a[1]))).toEqual([120_000, 120_000]);
      expect(ends).toEqual([-400, 2140, 2860, 5400]);
    }
    const mirror = plan(`${gable}\n${ch}`.replaceAll(/\((\d+),/g, "(-$1,"));
    expect(ridge(mirror)).toEqual([[-7940, 400]]);
    const turn = plan(`${gable}\n${ch}`.replaceAll(/\((\d+),(\d+)\)/g, "(-$2,$1)").replace("ridge x", "ridge y"));
    const line = turn.lines.filter((l) => l.kind === "ridge");
    expect(line.flatMap((l) => [l.a[1], l.b[1]]).sort((a, b) => a - b)).toEqual([-400_000, 7_940_000]);
  });

  it("uses the same roof opening for a window inside the flue", () => {
    // x = 3900..4100, y = 2300 ± 50 cos(30°), entirely in the 700 mm bore.
    const rp = plan(`${stack(0)}
      roof_window id=light at (4000,2300) width 200 length 100 roof roof_1`);
    expect(rp.windows).toEqual([]);
    expect(rp.panes).toEqual([]);
    expect(rp.hiddenWindows.map((w) => w.id)).toEqual(["light"]);
  });

  it("uses the whole roof opening when a slab stops only part of the chimney", () => {
    // The upper slab begins at x = 4100 - 100. Its bottom at 4500 is
    // 1.111 mm below the ridge. Only the exposed west half reaches 8500.
    const rp = plan(`level 0 height 4700 { ${stack(0, 8500)} }
      level 1 height 3000 { wall exterior thickness 200 { ${shell.replaceAll("(0,", "(4100,")} } }`);
    expect(ridge(rp)).toEqual([
      [-400, 3550],
      [4450, 8400],
    ]);
    expect(tops(rp)).toEqual([["stack", 8500]]);
    expect(rp.wallTops.every((l) => l.z === 8_500_000 && Math.max(l.a[0], l.b[0]) <= 4_000_000)).toBe(true);
  });

  it.each([51, 650])("clips the lower parapet to the exposed west strip at a %i mm setback", (dx) => {
    const rp = plan(parapets(dx));
    // The slab starts at dx - 150. At dx=51 only 1 mm of the outer face returns.
    const low = rp.wallTops.filter((l) => l.wall.id === "low");
    const limit = (dx - 150) * 1000;
    expect(low.length).toBe(dx === 51 ? 3 : 6);
    // The corner turns at x=-100. Keep both 1 mm returns, with no new vertical at x=-99.
    if (dx === 51)
      expect(
        low
          .filter(({ a, b }) => a[1] === b[1])
          .map(({ a, b }) => [a[1] / 1000, Math.abs(b[0] - a[0]) / 1000])
          .sort(([a], [b]) => Number(a) - Number(b)),
      ).toEqual([
        [-100, 1],
        [5100, 1],
      ]);
    expect(Math.max(...low.flatMap((l) => [l.a[0], l.b[0]]))).toBe(limit);
    expect(rp.marks.find((m) => m.wall?.id === "low")?.at).toEqual([-100_000, 2_500_000]);
  });

  it("clips a visible top against a wall on its storey and a roof together", () => {
    // The upper wall spans y=2500..3700 and the plane y=3500..5000.
    // Only y=500..2500 of the screen remains. Its long edge midpoint is at y=1500.
    const a = sceneOf(`${partition(5200)}
      roof polygon (0,3500) (8000,3500) (8000,5000) (0,5000) rise down pitch 10 eaves 5600`);
    const other = sceneOf(`${gable}
      wall id=higher partition thickness 1200 height 6000 { (3000,3100) (5000,3100) }`);
    const high = other.levels[0]?.walls.find((w) => w.id === "higher");
    if (!a.levels[0] || !high) throw new Error("missing walls");
    a.levels[0].walls.push(high);
    const rp = roofPlan(a);
    if (!("lines" in rp)) throw new Error("missing roof");
    const low = rp.wallTops.filter((l) => l.wall.id === "screen");
    expect(low).toHaveLength(3);
    expect(Math.max(...low.flatMap((l) => [l.a[1], l.b[1]]))).toBe(2_500_000);
    expect(rp.marks.find((m) => m.wall?.id === "screen")?.at).toEqual([3_900_000, 1_500_000]);
  });

  it("keeps the inside roof coverage of a parapet across an open passage", () => {
    const original = readFileSync(new URL("./fixtures/roofs/parapet.arch", import.meta.url), "utf8");
    const body = original.replace("  roof polygon", "  opening id=gap on shell at 4000 width 1000\n  roof polygon");
    const result = adaptPlan(body);
    if (!result.ok) throw new Error(result.refusal.message);
    const rp = roofPlan(result.scene);
    if (!("lines" in rp)) throw new Error("missing roof");
    expect(rp.noRoofWritten).toBe(false);
    expect(rp.wallFaces).toEqual([{ a: [3_500_000, -100_000], b: [4_500_000, -100_000], under: false }]);
    // Moving the roof 1 mm off the inner face really does leave a strip open.
    const away = adaptPlan(body.replace("(100,100) (7900,100)", "(100,101) (7900,101)"));
    if (!away.ok) throw new Error(away.refusal.message);
    expect(roofPlan(away.scene)).toMatchObject({ noRoofWritten: true });
  });

  it.each([
    ["", 100, false, false],
    ["mirror x", 100, false, false],
    ["rotate 90", 100, false, false],
    ["", 101, false, true],
    ["", -99, false, false],
    ["", -100, true, false],
    ["", -101, true, false],
  ] as const)("draws the parapet gap by outer coverage (%s, y=%i)", (move, y, under, missing) => {
    // The roof meets the inner face at +100, but the 1 m gap is exposed down to y = -100.
    const base = `wall id=w exterior thickness 200 height 3600 { ${shell} }
      opening on w at 4000 width 1000
      roof polygon (100,${y}) (7900,${y}) (7900,4900) (100,4900) rise left pitch 3 eaves 3000`;
    const body =
      move === "mirror x"
        ? base.replaceAll(/\((\d+),/g, "(-$1,").replace("rise left", "rise right")
        : move === "rotate 90"
          ? base.replaceAll(/\((\d+),(\d+)\)/g, "(-$2,$1)").replace("rise left", "rise up")
          : base;
    const rp = plan(body);
    expect(rp.noRoofWritten).toBe(missing);
    const sheet = drawView(source(body), { kind: "roof-plan" });
    if (!sheet.ok) throw new Error(sheet.refusal.message);
    const page = readSheet(sheet.svg);
    const faces = page.lines.filter((l) => l.name.startsWith("wall-face"));
    expect(faces.map((l) => Math.round(page.denom * Math.hypot(l.x1 - l.x0, l.y1 - l.y0)))).toEqual([1000]);
    expect(faces.map((l) => l.dash !== "")).toEqual([under]);
    expect(sheet.notes.some((n) => n.en.includes("writes no roof"))).toBe(missing);
  });

  it.each([-100, -300])("keeps a single dash run across a fully covered passage at y=%i", (y) => {
    // Low wall under a roof reaching both outer corners. No visible jamb restarts the dashes.
    const rp = plan(`wall id=w exterior thickness 200 height 2000 { ${shell} }
      opening on w at 4000 width 1000
      roof polygon (-300,${y}) (8300,${y}) (8300,5400) (-300,5400) rise left pitch 3 eaves 3000`);
    expect(rp.noRoofWritten).toBe(false);
    expect(rp.wallFaces.filter(({ a, b }) => a[1] === -100_000 && b[1] === -100_000)).toEqual([
      { a: [-100_000, -100_000], b: [8_100_000, -100_000], under: true },
    ]);
  });

  it.each([3501, 4499])("splits the parapet line where a canopy ends at x=%i", (x) => {
    // Gap x=3500..4500 on the outside face. The main roof stops at the inside face.
    // One 1 mm fragment is dashed or solid according to which side the canopy covers.
    const rp = plan(`wall id=w exterior thickness 200 height 3600 { ${shell} }
      opening on w at 4000 width 1000
      roof polygon (100,100) (7900,100) (7900,4900) (100,4900) rise left pitch 3 eaves 3000
      roof polygon (2100,-300) (${x},-300) (${x},100) (2100,100) rise down pitch 5 eaves 2900`);
    expect(rp.noRoofWritten).toBe(false);
    expect(rp.wallFaces).toEqual([
      { a: [3_500_000, -100_000], b: [x * 1000, -100_000], under: true },
      { a: [x * 1000, -100_000], b: [4_500_000, -100_000], under: false },
    ]);
  });

  it("keeps only the high level over an eave made of two collinear edges", () => {
    const body = sheds(0)
      .replace("polygon (0,0) (8000,0)", "polygon (0,0) (4000,0) (8000,0)")
      .replace("rise down pitch 30", "edges eave eave verge verge verge pitch 30");
    expect(eaves(plan(body))).toEqual([5200]);
    expect(eaves(plan(body.replace("(-500,0) (8500,0)", "(-500,200) (8500,200)")))).toEqual([3000, 5200]);
  });

  const mixed = `${passage()}
    opening id=lintel on screen at 500 width 400 head 2400`;

  it("keeps and records an unresolvable wall without losing the sheet", () => {
    const fault = vi.spyOn(RoofCuts.prototype, "split").mockReturnValue(null);
    try {
      const rp = plan(mixed);
      expect(ridge(rp)).toEqual([
        [-400, 3900],
        [4100, 8400],
      ]);
      expect(rp.wallTops).toHaveLength(4);
      const sheet = drawView(source(mixed), { kind: "roof-plan" });
      if (!sheet.ok) throw new Error(sheet.refusal.message);
      expect(sheet.assumptions).toContainEqual(
        expect.objectContaining({ rule: "roof-plan-wall-cut-unresolved", id: "screen" }),
      );
    } finally {
      fault.mockRestore();
    }
  });

  it("refuses an exhausted wall cut budget", () => {
    const fault = vi.spyOn(RoofCuts.prototype, "split").mockImplementation(function (this: RoofCuts) {
      this.charge(this.left + 1);
      return null;
    });
    try {
      const sheet = drawView(source(mixed), { kind: "roof-plan" });
      expect(sheet).toMatchObject({ ok: false, refusal: { code: "E3D_VIEW_TOO_LARGE" } });
    } finally {
      fault.mockRestore();
    }
  });

  it("reserves the visibility work before drawing", () => {
    for (const body of [below(8500), stack(0), passage(), parapets(0), sheds(0)]) {
      const scene = sceneOf(body);
      const looks = roofPlanLooks(scene);
      expect(roofPlan(scene, looks - 1)).toMatchObject({ tooLarge: true });
      expect(roofPlan(scene, looks)).toHaveProperty("lines");
    }
  });
});
