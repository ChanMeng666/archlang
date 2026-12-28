/** RM9.669. Measurements in mm from the authored centrelines, independent of the mesh. */
import { describe, expect, it } from "vitest";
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

  it("keeps a lower parapet exposed by one millimetre or an opening upstairs", () => {
    expect(tops(plan(parapets(51)))).toEqual([
      ["low", 2800],
      ["high", 6300],
    ]);
    expect(tops(plan(parapets(50)))).toEqual([["high", 6300]]);
    const gap = parapets(0).replace("roof polygon", "opening id=gap on high at 4000 width 1000\nroof polygon");
    expect(tops(plan(gap))).toEqual([
      ["low", 2800],
      ["high", 6300],
    ]);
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

  it("reserves the visibility work before drawing", () => {
    for (const body of [below(8500), stack(0), passage(), parapets(0), sheds(0)]) {
      const scene = sceneOf(body);
      const looks = roofPlanLooks(scene);
      expect(roofPlan(scene, looks - 1)).toMatchObject({ tooLarge: true });
      expect(roofPlan(scene, looks)).toHaveProperty("lines");
    }
  });
});
