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
  const radius = 2_000_000;
  const y = radius - Math.sqrt(radius ** 2 - 3000 ** 2);
  const arc = arcFromChord({ x: -3000, y }, { x: 3000, y }, radius, "cw", false)!;
  const door = { at: { x: 0, y: 0 }, width: 900 };
  const straight = { a: { x: -3000, y: 0 }, b: { x: 3000, y: 0 }, thickness: 180 };
  const bent = { a: arc.a, b: arc.b, thickness: 180, arc };
  const flat = doorLandingRect({ ...door, host: straight }, 300);
  expect(flat).toEqual({ x: -450, y: -390, w: 900, h: 780 });
  expect(doorLandingRect({ ...door, host: bent }, 300)).toEqual(flat);

  // The frame is y=−90..90. At x=±600 the inner face sags by under 0.1 mm.
  const box = { x: -600, y: 50, w: 1200, h: 80 };
  const wall = { wallId: "w", category: "partition", index: 0 };
  const cut = { ...door, jambs: "parallel" as const };
  const depth = wallIntrusionDepth(box, { ...wall, ...straight }, [cut]);
  expect(depth).toBe(40);
  expect(Math.abs(wallIntrusionDepth(box, { ...wall, ...bent }, [cut]) - depth)).toBeLessThan(0.1);
});

it("checks the 30 mm allowance on each piece, even when the two depths nearly tie", () => {
  // At the lower edge y the two radial ranges are
  // |((0.6y−230)/0.8,y)|−|(600,1190)| and |(1200,y)|−|(1180,1190)|.
  // y=1212 gives 29.36 and 29.70 mm. At y=1213 they reach 30.59 and 30.42.
  const hit = (h: number) =>
    read(`wall exterior thickness 600 { (1500,0) arc (-1500,0) radius 1500 cw }
      door at (900,1200) width 460
      furniture box at (600,1190) size 600x${h}`).diagnostics.find((d) => d.code === "W_FURNITURE_WALL_COLLISION");
  expect(hit(22)).toBeUndefined();
  expect(hit(23)?.message).toContain("31 mm into");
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

const split = "(100,1450) arc (1900,850) radius 3000 cw arc (3700,1450) radius 3000 cw";
const back = "(3700,1450) arc (1900,850) radius 3000 ccw arc (100,1450) radius 3000 ccw";
const whole = "(100,1450) arc (3700,1450) radius 3000 cw";

it("subtracts both halves of a doorway across a joint, in either direction", () => {
  // C=(1900,3850), R=3000. The door is 90 mm before the crown.
  // At y=850..900 the right jamb is at x≈2310, on the second arc.
  for (const path of [split, back, whole]) {
    for (const x of [2060, 2400]) {
      const result = read(`wall id=w partition thickness 100 { ${path} }
        door at (1810,851) width 1000
        furniture box at (${x},850) size 50x80`);
      const hit = result.diagnostics.find((d) => d.code === "W_FURNITURE_WALL_COLLISION");
      expect(!!hit, path).toBe(x === 2400);
    }
  }
});

it("sees a fridge through the part of a door beyond the joint", () => {
  // Only x=2000..2250 is shared. It is all one side of the joint at 1900
  // and clear of the jamb at 2310. The fridge starts 1050−700=350 mm ahead.
  for (const path of [split, back, whole, "(100,850) (3700,850)"]) {
    const result = read(`wall id=w partition thickness 100 { ${path} }
      door at (1810,851) width 1000
      furniture kitchen_sink at (2000,100) size 800x600
      furniture fridge at (1550,1050) size 700x700 rotate 180`);
    const hit = result.diagnostics.find((d) => d.code === "W_FURN_CLEARANCE");
    expect(hit?.message, path).toContain("350 mm");
  }
});

it("pastes the suggested kitchen through a cased opening spanning two arcs", () => {
  // The first anchor puts the sink at x=2000..2800, y=100..700.
  // The partition peaks at y=600 and its opening extends past x=3000.
  for (const width of [2600, 2700]) {
    const body = `wall exterior thickness 200 { (0,0) (4800,0) (4800,4000) (0,4000) close }
      room id=r at (0,0) size 4800x4000 uses kitchen
      wall id=w partition thickness 100 { (100,1200) arc (1900,600) radius 3000 cw arc (3700,1200) radius 3000 cw }
      opening at (1810,601) width ${width}`;
    const need = read(body).diagnostics.find((d) => d.code === "W_ROOM_NO_FIXTURE");
    const statements = need!.hints![0]!.split("`").filter((s) => s.startsWith("furniture "));
    expect(statements[0]).toBe("furniture kitchen_sink in r anchor top flush size 800x600");
    expect(statements).toHaveLength(4);
    const after = read([body, ...statements].join("\n"));
    const codes = after.diagnostics.map((d) => d.code);
    for (const code of ["W_ROOM_NO_FIXTURE", "W_FURNITURE_WALL_COLLISION", "W_FURN_CLEARANCE", "W_DOORWAY_BLOCKED"])
      expect(codes).not.toContain(code);
  }
});

it("keeps a parallel jamb at the same lateral position through the full thickness", () => {
  // C=(0,2400), R=1500. The right jamb stays at x=600 all the way to R=1650.
  // At y=940 a radial approximation based on the centreline would end at
  // (2400-940) * 600/sqrt(1500²-600²) ≈ 637, missing the wall at x=605..635.
  for (const x of [605, 580]) {
    const result = read(`wall partition thickness 300 { (-1500,2400) arc (1500,2400) radius 1500 cw }
      door at (0,900) width 1200
      furniture kitchen_sink at (${x},100) size 800x600
      furniture fridge at (-65,940) size 700x700 rotate 180`);
    const hits = result.diagnostics.filter((d) => d.code === "W_FURN_CLEARANCE");
    if (x === 580) expect(hits[0]?.message).toContain("240 mm");
    else {
      expect(hits).toEqual([]);
      expect(result.coverage!.families.some((f) => f.skipped?.some((s) => s.reason === "curved-front-wall"))).toBe(
        true,
      );
    }
  }
});

it("leaves the door open across a change of radius and in a reflected upper storey", () => {
  // The 2900 and 6000 radii share their top at (0,-2900). The jambs are
  // x=±450. At x=250 the second centreline is only 6000−sqrt(6000²−250²)
  // ≈5.2 mm lower, so the entire 50 mm box would be inside the uncut wall.
  const body = `wall exterior thickness 300 { (-2900,0) arc (0,-2900) radius 2900 cw arc (6000,3100) radius 6000 cw }
    door at (0,-2900) width 900
    furniture box at (200,-2910) size 50x50`;
  const layers = `component bend() {
    ${body}
  }
  level 1 {
    place bend() as first at (0,0)
  }
  level 2 {
    place bend() as second at (0,0) rotate 90 mirror x
  }`;
  const hits = (s: string) => read(s).diagnostics.filter((d) => d.code === "W_FURNITURE_WALL_COLLISION");
  expect(hits(layers)).toHaveLength(0);
  expect(hits(layers.replace("width 900", "width 300"))).toHaveLength(2);
});
