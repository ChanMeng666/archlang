/** Curved walls at a doorway, its written head and the fixtures beside it (RM9.789). */
import { expect, it } from "vitest";
import { wallIntrusionDepth } from "../src/geometry/wall-intrusion.js";
import { arcFromChord } from "../src/geometry/arc.js";
import { doorLandingRect, openingBlock } from "../src/geometry/door-rects.js";
import { compile, lintWithCoverage } from "../src/index.js";

const bow = "(1800,-2400) arc (-1800,-2400) radius 3000 cw major";
const reverse = "(-1800,-2400) arc (1800,-2400) radius 3000 ccw major";

function read(body: string) {
  const source = `plan "Arc" { units mm
    grid 1
    ${body}
  }`;
  expect(
    compile(source).diagnostics.filter((d) => d.severity === "error"),
    source,
  ).toEqual([]);
  return lintWithCoverage(source);
}

it("assigns the curved head skip to the room off the door's face", () => {
  // C=(0,0), R=3000. At (±3000,0) the 1.5t probes are at x=±2700 and ±3300.
  // The wall's horizontal chord would send both probes to x=±3000 instead.
  for (const [path, x] of [
    [bow, 3000],
    [reverse, 3000],
    [bow, -3000],
  ] as const) {
    const result = read(`wall exterior thickness 200 { (-6000,-4000) (6000,-4000) (6000,4000) (-6000,4000) close }
      wall id=w partition thickness 200 { ${path} }
      room at (${x > 0 ? 3100 : -5100},-500) size 2000x1000 label "书房"
      door at (${x},0) width 1200 head 2200
      roof overhang 500 ridge y pitch 45 eaves 1200 ceiling 1000`);
    const skips = result.coverage!.families.find((f) => f.family === "openings")!.skipped;
    expect(skips?.find((s) => s.reason === "curved-opening-host")?.rooms).toEqual(["书房"]);
    expect(result.diagnostics.filter((d) => d.code?.startsWith("W_OPENING_ABOVE_"))).toEqual([]);
  }
});

it("turns the landing and the clear stretch with an axial tangent, independent of the end points", () => {
  // (3000,0) is due east of C=(0,0). Jambs at y=±600, reach=100+300 in x.
  const at = { x: 3000, y: 0 };
  for (const path of [bow, reverse, "(1800,-2400) arc (1800,2400) radius 3000 cw"]) {
    const body = `wall partition thickness 200 { ${path} }
      door at (3000,0) width 1200`;
    const blocked = (x: number, y: number) =>
      read(`${body}\nfurniture box at (${x},${y}) size 50x50`).diagnostics.some((d) => d.code === "W_DOORWAY_BLOCKED");
    expect(blocked(3500, 0)).toBe(false);
    expect(blocked(3200, 500)).toBe(true);
    expect(blocked(3400, 0)).toBe(false);
  }
  const arc = arcFromChord({ x: 1800, y: -2400 }, { x: -1800, y: -2400 }, 3000, "cw", true)!;
  const host = { a: arc.a, b: arc.b, arc, thickness: 200 };
  const d = { at, width: 1200, host };
  expect(doorLandingRect(d, 300)).toEqual({ x: 2600, y: -600, w: 800, h: 1200 });
  // No axis-aligned rectangle can describe a landing on a slant.
  expect(doorLandingRect({ ...d, at: { x: 2400, y: 1800 } }, 300)).toBeNull();
  const wide = { ...d, width: 2000 };
  // y=-1000..1000 minus [-500,-200] leaves exactly 1200 on the longer side.
  const box = { x: 3100, y: -500, w: 100, h: 300 };
  expect(openingBlock(wide, 300, [box])).toMatchObject({ stretch: 1200, blocked: false });
  expect(openingBlock(wide, 300, [{ ...box, h: 301 }])).toMatchObject({ stretch: 1199, blocked: true });
});

it("matches a straight landing as the radius grows", () => {
  // A 2 km circle with its apex at (0,0). The tangent points along x.
  const y = 2000000 - Math.sqrt(2000000 ** 2 - 3000 ** 2);
  const arc = arcFromChord({ x: -3000, y }, { x: 3000, y }, 2000000, "cw", false)!;
  const door = { at: { x: 0, y: 0 }, width: 900 };
  const straight = { a: { x: -3000, y: 0 }, b: { x: 3000, y: 0 }, thickness: 180 };
  const bent = { a: arc.a, b: arc.b, thickness: 180, arc };
  const flat = doorLandingRect({ ...door, host: straight }, 300);
  expect(flat).toEqual({ x: -450, y: -390, w: 900, h: 780 });
  expect(doorLandingRect({ ...door, host: bent }, 300)).toEqual(flat);
});

it("measures the deepest single piece of wall left at either jamb", () => {
  // C=(0,0), R=1500. At (900,1200) the parallel jambs are 0.8x-0.6y=±200.
  // Left: r=1200 to |(762.5,1350)|. Right: |(1037.5,1050)| to 1800.
  const left = Math.hypot(762.5, 1350) - 1200;
  const right = 1800 - Math.hypot(1037.5, 1050);
  const expected = Math.max(left, right);
  for (const sign of [1, -1]) {
    const result = read(`wall exterior thickness 600 { (1500,0) arc (-1500,0) radius 1500 cw }
      door at (${sign * 900},1200) width 400
      furniture box at (${sign > 0 ? 500 : -1250},1050) size 750x300`);
    const hit = result.diagnostics.find((d) => d.code === "W_FURNITURE_WALL_COLLISION");
    expect(hit?.message).toContain(`${Math.round(expected)} mm into`);
  }
  for (const reverse of [false, true]) {
    // Translate to a non-integral centre without snapping the fixture or the jambs.
    const x = 357.25;
    const y = -497.875;
    const a = { x: x + 1500, y };
    const b = { x: x - 1500, y };
    const arc = reverse ? arcFromChord(b, a, 1500, "ccw", false)! : arcFromChord(a, b, 1500, "cw", false)!;
    const wall = { a: arc.a, b: arc.b, arc, thickness: 600, wallId: "w", category: "exterior", index: 0 };
    const door = { at: { x: x + 900, y: y + 1200 }, width: 400, jambs: "parallel" as const };
    const box = { x: x + 500, y: y + 1050, w: 750, h: 300 };
    expect(wallIntrusionDepth(box, wall, [door])).toBeCloseTo(expected, 7);
    // A radial cut of 1200 mm removes ±0.4 rad. At y=1300 the nearest solid
    // is on the jamb, r=1300/cos(0.4), and the farthest corner is (800,1450).
    const crown = { x: x - 800, y: y + 1300, w: 1600, h: 150 };
    const radial = { at: { x, y: y + 1500 }, width: 1200, jambs: "radial" as const };
    expect(wallIntrusionDepth(crown, wall, [radial])).toBeCloseTo(Math.hypot(800, 1450) - 1300 / Math.cos(0.4), 7);
  }
});
