/** Curved walls at a doorway, its written head and the fixtures beside it (RM9.789). */
import { expect, it } from "vitest";
import { wallIntrusionDepth } from "../src/geometry/wall-intrusion.js";
import { arcFromChord } from "../src/geometry/arc.js";
import { doorLandingRect, openingBlock } from "../src/geometry/door-rects.js";
import { compile, describe, finish, lintWithCoverage, repair, resolvePlan } from "../src/index.js";

const bow = "(1800,-2400) arc (-1800,-2400) radius 3000 cw major";
const reverse = "(-1800,-2400) arc (1800,-2400) radius 3000 ccw major";

function sourceOf(body: string) {
  return `plan "Arc" { units mm
    grid 1
    ${body}
  }`;
}

function read(body: string) {
  const source = sourceOf(body);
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

const frontArc = "wall id=w exterior thickness 200 { (1800,-2400) arc (-2400,-1800) radius 3000 ccw }";

function pairedDoors(x: number, front: "inward" | "outward", side: "a" | "b") {
  return `${frontArc}
    door id=front at (0,-3000) width 900 wall w hinge near start swing ${front}
    wall id=p partition thickness 100 { (${x},-2900) (${x},0) }
    door id=side at (${x},-2250) width 900 wall p hinge near start swing into ${side}
    room id=a at (-2500,-3000) size ${2500 + x}x3000 label "Hall"
    room id=b at (${x},-3000) size 2000x3000 label "Study"`;
}

it("measures the side leaf across a curved entrance and clears it on the far jamb", () => {
  // The leaf at y=-2700 is 200 past the inside face. From x=500 to -400 it leaves -450..-400.
  const body = pairedDoors(500, "outward", "a");
  const result = read(body);
  const hit = result.diagnostics.find((d) => d.code === "W_LEAF_ACROSS_DOORWAY");
  expect(hit?.message).toContain("parks 200 mm in front");
  expect(hit?.message).toContain("leaves 50 mm of its 900 mm doorway clear");
  expect(result.coverage!.families.find((f) => f.family === "doors")?.status).toBe("ran");
  const moved = body.replace("hinge near start swing into a", "hinge near end swing into a");
  expect(read(moved).diagnostics.some((d) => d.code === "W_LEAF_ACROSS_DOORWAY")).toBe(false);
});

it("checks the leaf hinged on the curve as well", () => {
  // At x=450 the hinge is at -sqrt(3000²-450²). The open tip reaches y=-2066, leaving 266 to -1800.
  const result = read(pairedDoors(600, "inward", "b"));
  const hit = result.diagnostics.find((d) => d.code === "W_LEAF_ACROSS_DOORWAY");
  expect(hit?.message).toContain("parks 100 mm in front");
  expect(hit?.message).toContain("leaves 266 mm of its 900 mm doorway clear");
});

it("clips a tilted leaf to the actual part in front of the other doorway", () => {
  // The hinge is (390.581,-2974.466). At x=401 the leaf reaches y=-2453.68
  // (slope 2999/60), leaving 654 to -1800. At x=399 the remaining 754 is enough.
  const leaf = (x: number) =>
    read(pairedDoors(x, "inward", "b").replace("(0,-3000)", "(-60,-2999)")).diagnostics.find(
      (d) => d.code === "W_LEAF_ACROSS_DOORWAY",
    );
  expect(leaf(451)?.message).toContain("leaves 654 mm of its 900 mm doorway clear");
  expect(leaf(449)).toBeUndefined();
});

it("declines an overlap repair into an unmeasured approach but allows the same move away from it", () => {
  // The second box would step up 400 to y=850, just 223 from the opening at y=627.
  // The face plus landing reaches 350. At x=3900 the box is over 2 m to the side.
  const boxes = (x: number) =>
    sourceOf(`wall id=w partition thickness 100 { (100,1200) arc (3700,1200) radius 3000 cw }
      opening at (1500,627) width 900
      furniture box at (${x},1350) size 600x500
      furniture box at (${x},1250) size 600x500`);
  const near = repair(boxes(1200));
  expect(near.source).toBe(boxes(1200));
  expect(near.unresolved.some((u) => u.reason.includes("unmeasured approach"))).toBe(true);
  const away = repair(boxes(3900));
  expect(away.source).toContain("(3900,850)");
  expect(compile(away.source).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
});

it("finds the inside face of a curved room at and between the polygon samples", () => {
  // C=(0,0), R=2900 on the inside. At x=80 the face is at y≈-2899, beyond the chord.
  // The box ends at x=-50, leaving 500 or 580 mm to the right jamb.
  for (const [x, y, gap, clear] of [
    [0, -3000, 350, 500],
    [80, -2999, 349, 580],
  ] as const) {
    const result = read(`${frontArc}
      door at (${x},${y}) width 900 wall w
      room id=r polygon (1740,-2320) arc (-2320,-1740) radius 2900 ccw (0,0) label "Hall"
      furniture box at (-450,-2550) size 400x300`);
    const hit = result.diagnostics.find((d) => d.code === "W_EXIT_APPROACH_BLOCKED");
    expect(hit?.message).toContain(`${gap} mm inside`);
    expect(hit?.message).toContain(`leaves ${clear} mm of its 900 mm width clear`);
  }
});

it("records a missing inside face on a curved exit", () => {
  // The room begins 40 mm to the right of the normal x=0. Neither probe reaches it.
  const result = read(`${frontArc}
    door at (0,-3000) width 900 wall w
    room id=r at (40,-3000) size 2000x3000 label "Hall"
    furniture box at (100,-2550) size 200x300`);
  const doors = result.coverage!.families.find((f) => f.family === "doors");
  expect(doors?.status).toBe("partial");
  expect(doors?.skipped?.map((s) => s.reason)).toContain("unsupported-host-geometry");
});

it("keeps furnished pieces away from an unmeasured opening on a horizontal chord", () => {
  // C=(1900,3600). At x=1810 the tangent drifts 1300 × 0.03 = 39 mm at the jamb.
  // The opening and its approaches fit in x=400..3220, y=200..1000.
  const src = sourceOf(`wall exterior thickness 200 { (0,0) (4800,0) (4800,4000) (0,4000) close }
    room id=r at (0,0) size 4800x4000 uses office
    wall id=w partition thickness 100 { (100,1200) arc (3700,1200) radius 3000 cw }
    opening at (1810,601) width 2600`);
  const { source } = finish(src, { only: "furnish" });
  expect(compile(source).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  const placed = resolvePlan(source).ir!.elements.filter((e) => e.kind === "furniture");
  expect(placed.some((f) => f.category === "desk")).toBe(true);
  for (const { at, size } of placed)
    expect(at.x + size.w <= 400 || at.x >= 3220 || at.y + size.h <= 200 || at.y >= 1000).toBe(true);
});

const exitWall = `${frontArc}
  door at (0,-3000) width 900
  room id=r at (-2000,-3000) size 4000x3000 label "Room"`;

it("measures both wall faces at a horizontal tangent on a sloping chord", () => {
  // C=(0,0). The outside face at −3100 is 50 from −3150. Inside, −2900 to −2800 leaves 100.
  for (const [y, gap] of [
    [-3200, 50],
    [-2800, 100],
  ] as const) {
    const body = `${exitWall}\nfurniture box at (400,${y}) size 50x50`;
    const door = read(body).diagnostics.find((d) => d.code === "W_DOORWAY_BLOCKED");
    expect(door?.message).toContain(`leaves ${gap} mm (${300 - gap} mm short)`);
    const facts = describe(sourceOf(body), { facts: ["clearances"] }).clearances!;
    expect(facts.doorways[0]!.approach?.blocked_by?.clear_mm).toBe(gap);
  }
});

it("reads the inside exit strip from that same face", () => {
  // −2550 − (−2900) = 350 inside. Covering x=−450..−50 leaves 500 of the 900 mm door.
  const body = `${exitWall}
    furniture box at (400,-3200) size 50x50
    furniture box at (-450,-2550) size 400x300`;
  const exit = (s: string) => read(s).diagnostics.find((d) => d.code === "W_EXIT_APPROACH_BLOCKED");
  const warning = exit(body);
  expect(warning?.message).toContain("350 mm inside");
  expect(warning?.message).toContain("leaves 500 mm of its 900 mm width clear");
  expect(warning?.hints?.[0]).toContain("564 mm further");
  expect(exit(body.replace("-2550", "-1986"))).toBeUndefined();
});

it("pastes the smaller box across the door instead of along its chord", () => {
  // East face at x=3100. Keep the far edge fixed and bring the left edge to 3400.
  const wall = `wall partition thickness 200 { ${bow} }\ndoor at (3000,0) width 1200`;
  for (const x of [3200, 3250]) {
    const box = (spec: string) =>
      read(`${wall}\nfurniture box ${spec}`).diagnostics.find((d) => d.code === "W_DOORWAY_BLOCKED");
    const hit = box(`at (${x},500) size 1000x50`);
    expect(hit?.message).toContain(`leaves ${x - 3100} mm (${3400 - x} mm short)`);
    const change = hit!.hints!.find((h) => h.includes("shrink"))!.split("`")[1]!;
    expect(change).toBe(`at (3400,500) size ${x + 1000 - 3400}x50`);
    expect(box(change)).toBeUndefined();
  }
});

it("measures near the crown on shallow and large-radius arcs", () => {
  // The centre is at (3000,3000+sqrt(R²−3000²)). Subtract R cos(angle) for the opening y.
  // At R=6000 the angle from the crown is π/6−0.5. At R=2 km, 100 mm along it barely changes y.
  for (const [kind, r, station, y] of [
    ["opening", 6000, 3000, 1850],
    ["door", 2_000_000, 3100, 3200],
  ] as const) {
    const body = `wall id=w partition thickness 200 { (0,3000) arc (6000,3000) radius ${r} cw }
      ${kind} on w at ${station} width 900
      furniture box at (2600,${y}) size 500x150`;
    const centre = 3000 + Math.sqrt(r ** 2 - 3000 ** 2);
    const at = centre - r * Math.cos(Math.asin(3000 / r) - station / r);
    const gap = Math.round(Math.max(at - y - 150, y - at) - 100);
    const hit = read(body).diagnostics.find((d) => d.code === "W_DOORWAY_BLOCKED");
    expect(hit?.message).toContain(`leaves ${gap} mm (${300 - gap} mm short)`);
  }
});

it("allows 30 mm of transverse drift on the arc only", () => {
  // A tangent with sine 0.06 drifts 30 mm over a 500 mm half-span, and more at 501.
  const arc = arcFromChord({ x: -1000, y: 0 }, { x: 1000, y: 0 }, 1000, "cw", false)!;
  const host = { a: arc.a, b: arc.b, arc, thickness: 200 };
  const at = { x: 60, y: -Math.sqrt(1000 ** 2 - 60 ** 2) };
  const door = { host, at, width: 1000 };
  expect(doorLandingRect(door, 300)?.w).toBe(1000);
  expect(doorLandingRect({ ...door, width: 1002 }, 300)).toBeNull();
  expect(doorLandingRect(door, 401)).toBeNull();
  // At 30 degrees, the jamb is 250 mm off the horizontal axis.
  const tilted = { x: 500, y: -500 * Math.sqrt(3) };
  expect(doorLandingRect({ ...door, at: tilted }, 300)).toBeNull();
  const slant = { a: arc.a, b: { x: 1000, y: 0.001 } };
  expect(doorLandingRect({ ...door, host: slant }, 300)).toBeNull();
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

it("pastes a kitchen clear of an unmeasured opening on two arcs of the same circle", () => {
  // The opening at x=1810 reaches roughly x=3110 or 3160. A centred sink at x=2000..2800
  // would stand across it. The opening and both 350 mm approaches fit inside x=400..3220,
  // y=200..1000 (local sine 0.03), so test the pasted footprint against those bounds.
  for (const width of [2600, 2700]) {
    const body = `wall exterior thickness 200 { (0,0) (4800,0) (4800,4000) (0,4000) close }
      room id=r at (0,0) size 4800x4000 uses kitchen
      wall id=w partition thickness 100 { (100,1200) arc (1900,600) radius 3000 cw arc (3700,1200) radius 3000 cw }
      opening at (1810,601) width ${width}`;
    const before = read(body);
    const doors = before.coverage!.families.find((f) => f.family === "doors");
    expect(doors?.skipped?.some((s) => s.reason === "unsupported-host-geometry")).toBe(true);
    const need = before.diagnostics.find((d) => d.code === "W_ROOM_NO_FIXTURE");
    const statements = need!.hints![0]!.split("`").filter((s) => s.startsWith("furniture "));
    expect(statements).toHaveLength(4);
    const pasted = [body, ...statements].join("\n");
    const after = read(pasted);
    const sink = resolvePlan(sourceOf(pasted)).ir!.elements.find(
      (e) => e.kind === "furniture" && e.category === "kitchen_sink",
    );
    if (sink?.kind !== "furniture") throw new Error("The pasted kitchen needs a sink");
    const { at, size } = sink;
    expect(at.x + size.w <= 400 || at.x >= 3220 || at.y + size.h <= 200 || at.y >= 1000).toBe(true);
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
