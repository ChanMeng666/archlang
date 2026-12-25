/**
 * Sealed wall rings in the headroom bands, contour lines and WoFlV table (RM9.312).
 * The figures come from the inner faces of a 9 m by 7 m house and the outside faces of its flue.
 */
import { describe as suite, expect, it } from "vitest";
import { compile, describe, makeVirtualWorld, resolvePlan } from "../src/index.js";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import { RING_READS_PER_STEP } from "../src/geometry/polygon.js";
import { woflvFacts } from "../src/analyze/woflv.js";
import { measureHeadroom } from "../src/analyze/headroom.js";
import { WOFLV_TABLE_LAYER } from "../src/overlays/woflv-table.js";
import { HEADROOM_LAYER } from "../src/overlays/headroom.js";

const living = "room id=living at (0,0) size 9000x7000 uses living";
const flue = "wall id=ch partition thickness 120 height 3900 { (4200,4300) (4800,4300) (4800,4800) (4200,4800) close }";
const plan = (walls = flue, rooms = living, roof = "pitch 37 eaves 1250 ceiling 1150 flat 2240") => `plan "Chimney" {
  units mm
  wall id=main exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }
  ${rooms}
  ${walls}
  roof overhang 400 wall main ridge x ${roof}
}
`;

function read(src: string) {
  const d = describe(src, { facts: ["headroom", "woflv"] });
  expect(d.diagnostics.filter((x) => x.severity === "error")).toEqual([]);
  const h = d.headroom!.rooms[0]!;
  const w = d.woflv!.rooms[0]!;
  expect(w.bands).toEqual(h.bands);
  return { h, w, d };
}

function floor(src: string) {
  const ir = resolvePlan(src).ir!;
  return measureHeadroom([ir])[0]![0]!.bandsMm2!.reduce((a, b) => a + b, 0);
}

function drawn(src: string) {
  const c = compile(src, { overlays: ["headroom", "woflv"] });
  expect(c.errors).toEqual([]);
  return c.scene!.nodes;
}

suite("a sealed wall ring inside a room", () => {
  it("removes the flue itself from the high band and the counted area, leaving the room schedule alone", () => {
    // Inner faces 8600 × 6600 = 56.76 m². Outside 720 × 620 = 446400 mm², inside 480 × 380 = 182400.
    // Net loses the 264000 of brick. Headroom loses all 446400, beyond both low strips of depth
    // 850 / tan(37°) ≈ 1127.99 mm. WoFlV counts 56.3136 − 8.6 × 1.12799 ≈ 46.61 m².
    const { h, w, d } = read(plan());
    expect(floor(plan(""))).toBeCloseTo(56_760_000, 5);
    expect(floor(plan())).toBeCloseTo(56_313_600, 5);
    expect(describe(plan()).rooms[0]!.net_area_m2).toBe(56.5);
    expect(h.floor_m2).toBe(56.31);
    expect(h.bands).toEqual({ from_2_m2: 36.91, from_1_to_2_m2: 19.4, under_1_m2: 0 });
    expect(w.counted_m2).toBe(46.61);
    expect(d.woflv!.totals.counted_m2).toBe(46.61);
    expect(
      drawn(plan()).some((n) => n.layerName === WOFLV_TABLE_LAYER && n.prim.t === "text" && n.prim.value === "46.61"),
    ).toBe(true);
  });

  it.each([
    ["height 1499", undefined],
    ["height 1500", undefined],
    ["height 1501", 46.61],
    ["", 46.61],
  ] as const)("reads the resolved height (%s) without changing the bands", (height, counted) => {
    const { h, w, d } = read(plan(flue.replace("height 3900", height)));
    expect(h.floor_m2).toBe(56.31);
    expect(w.counted_m2).toBe(counted);
    expect(d.woflv!.totals.counted_m2).toBe(counted);
    if (counted === undefined) expect(w).toMatchObject({ withheld: "deduction", withheld_by: ["ch"] });
  });

  it.each([
    [349, 56_660_250, true],
    [350, 56_660_000, true],
    [351, 56_659_750, false],
  ] as const)("uses the unrounded outer area at centreline width %i", (width, remaining, withheld) => {
    // 399, 400, 401 × 250 mm outside. Even the largest has just 55,100 mm² of wall
    // (100250 − 301 × 150), so a test of the brick alone would withhold all three.
    const x = 4200 + width;
    const src = plan(`wall id=small partition thickness 50 { (4200,4300) (${x},4300) (${x},4500) (4200,4500) close }`);
    const { h, w } = read(src);
    expect(floor(src)).toBeCloseTo(remaining, 5);
    expect(h.floor_m2).toBe(56.66);
    if (withheld) {
      expect(w).toMatchObject({ withheld: "deduction", withheld_by: ["small"] });
      expect(w.counted_m2).toBeUndefined();
    } else expect(w.counted_m2).toBe(46.96);
  });

  it("counts a stepped flue's footprint once where its outline passes through a corner", () => {
    // Outside faces 300 × 100 and, past the step, 340 × 205: 30000 + 69700 = 99700 mm², under the 100000 limit.
    // The 40 mm step is shorter than the wall is thick, so the outline laps over itself by 2500 mm² there.
    // 5 mm deeper it is 99700 + 340 × 5 = 101400 mm².
    const stepped = (deep: number, back = false) => {
      const ring = [
        [0, 0],
        [200, 0],
        [200, 100],
        [240, 100],
        [240, deep],
        [0, deep],
      ];
      const pts = (back ? ring.reverse() : ring).map(([x, y]) => `(${4200 + x!},${4300 + y!})`);
      return plan(`wall id=step partition thickness 100 height 3900 { ${pts.join(" ")} close }`);
    };
    for (const back of [false, true]) {
      expect(floor(stepped(205, back))).toBeCloseTo(56_760_000 - 99_700, 5);
      expect(read(stepped(205, back)).w).toMatchObject({ withheld: "deduction", withheld_by: ["step"] });
      expect(floor(stepped(210, back))).toBeCloseTo(56_760_000 - 101_400, 5);
      expect(read(stepped(210, back)).w.counted_m2).toBeGreaterThan(46);
    }
  });

  it("counts that footprint once however many times the wall writes one of its points", () => {
    // The stepped flue above, 99700 mm², with (200,0) three times, or its first point again at the end.
    const rest = "(4400,4400) (4440,4400) (4440,4505) (4200,4505)";
    for (const pts of [
      `(4200,4300) (4400,4300) (4400,4300) (4400,4300) ${rest} close`,
      `(4200,4300) (4200,4300) (4200,4300) (4400,4300) ${rest} (4200,4300)`,
    ]) {
      const { w } = read(plan(`wall id=step partition thickness 100 height 3900 { ${pts} }`));
      expect(w, pts).toMatchObject({ withheld: "deduction", withheld_by: ["step"] });
    }
  });

  it("holds a small stepped ring's footprint to the floor threshold once, lap or no lap", () => {
    // Outside faces 60 × 20 and, past the step, 70 × 56: 1200 + 3920 = 5120 mm². The outline laps by 225 mm².
    const ring = (deep: number, rooms?: string) => {
      const pts = [
        [0, 0],
        [30, 0],
        [30, 20],
        [40, 20],
        [40, deep],
        [0, deep],
      ].map(([x, y]) => `(${4200 + x!},${4300 + y!})`);
      return plan(`wall id=step partition thickness 30 height 3900 { ${pts.join(" ")} close }`, rooms);
    };
    expect(floor(ring(46))).toBeCloseTo(56_760_000 - 5_120, 5);
    // The room as a rectangle, and as a polygon written either way round.
    for (const rooms of [
      living,
      "room id=living polygon (0,0) (9000,0) (9000,7000) (0,7000) uses living",
      "room id=living polygon (0,0) (0,7000) (9000,7000) (9000,0) uses living",
    ])
      expect(read(ring(46, rooms)).w, rooms).toMatchObject({ withheld: "deduction", withheld_by: ["step"] });
    // 2 mm shallower: 4,980 mm², under the 5,000 that is floor.
    expect(floor(ring(44))).toBeCloseTo(56_760_000 - 4_980, 5);
    expect(read(ring(44)).w.withheld).toBeUndefined();
  });

  it("measures the rooms beside many finely drawn rings that stand outside every one of them", {
    timeout: 30_000,
  }, () => {
    // 44 round garden beds of 800 points. Reading each one's area would take the storey's whole step budget.
    const beds = Array.from({ length: 44 }, (_, k) => {
      const pts = Array.from({ length: 800 }, (_, i) => {
        const t = (2 * Math.PI * i) / 800;
        const [x, y] = [k * 6000 + 2000 * Math.cos(t), 14_000 + 2000 * Math.sin(t)];
        return `(${x.toFixed(2)},${y.toFixed(2)})`;
      });
      return `wall id=bed${k} partition thickness 100 height 400 { ${pts.join(" ")} close }`;
    });
    const { h, w } = read(plan(beds.join("\n  ")));
    expect(h.omitted).toBeUndefined();
    expect(w).toEqual(read(plan("")).w);
  });

  it.each(["opening", "window", "door"])("keeps the inside of a ring with a hosted %s", (kind) => {
    const { h, w } = read(plan(`${flue}\n  ${kind} id=access on ch at 300 width 200`));
    expect(h.floor_m2).toBe(56.5);
    expect(w.counted_m2).toBe(46.8);
  });

  it("keeps a room inside the ring even when another room surrounds both", () => {
    const { h, d } = read(plan(flue, living + "\n  room id=store at (4200,4300) size 600x500"));
    expect(h.floor_m2).toBe(56.5);
    expect(d.headroom!.rooms[1]!.floor_m2).toBe(0.18);
  });

  it("does not fill a ring across rooms or one reaching past the room, even through a notch", () => {
    const left = "room id=living at (0,0) size 4500x7000 uses living";
    for (const rooms of [left, left + "\n  room id=b at (4500,0) size 4500x7000"]) {
      const { d } = read(plan(flue, rooms));
      for (const h of d.headroom!.rooms) expect(h.floor_m2).toBe(28.25);
    }
    const notch =
      "room id=living polygon (0,0) (4400,0) (4400,4500) (4600,4500) (4600,0) (9000,0) (9000,7000) (0,7000)";
    // The notch takes 200 × 4300 from floor but includes 200 × 120 already lost to the wall.
    expect(floor(plan(flue, notch))).toBeCloseTo(55_660_000, 5);
  });

  it("allows contact at the finished wall face and counts a second ring once", () => {
    const beside = "wall id=side partition thickness 120 { (260,4300) (860,4300) (860,4800) (260,4800) close }";
    expect(floor(plan(beside))).toBeCloseTo(56_313_600, 5);
    expect(floor(plan(beside + "\n  " + flue))).toBeCloseTo(55_867_200, 5);
  });

  it("splits a sloping band and its drawn contour at the outer faces", () => {
    const src = plan(
      flue.replaceAll("4300", "1450").replaceAll("4800)", "1950)"),
      living,
      "pitch 45 eaves 600 ceiling 500",
    );
    // At y=1700 the 2 m line bisects the flue. Each of the two higher bands loses 720 × 310.
    const { h, w } = read(src);
    expect(h.bands).toEqual({ from_2_m2: 30.74, from_1_to_2_m2: 16.98, under_1_m2: 8.6 });
    expect(w.counted_m2).toBe(39.23);
    const runs = [
      [200, 4140],
      [4860, 8800],
    ];
    expect(h.lines!.filter((l) => l.from.y === 1700).map((l) => [l.from.x, l.to.x])).toEqual(runs);
    expect(
      drawn(src).flatMap((n) =>
        n.layerName === HEADROOM_LAYER && n.prim.t === "line" && Math.abs(n.prim.a.y - 1700) < 1e-6
          ? [[n.prim.a.x, n.prim.b.x]]
          : [],
      ),
    ).toEqual(runs);
  });

  it("reads the mitred polygon after rotation and a mirrored placement", () => {
    // Perpendicular 3-4-5 directions, lengths 600 and 500. The bounding box is much larger.
    const src = plan("wall id=ch partition thickness 120 { (4200,3000) (4560,3480) (4160,3780) (3800,3300) close }");
    expect(floor(src)).toBeCloseTo(56_313_600, 5);
    const world = makeVirtualWorld({ "house.arch": src });
    const placed =
      'plan "Mirror" { units mm\n import "house.arch" as house\n place house() as h at (9000,0) mirror x\n}';
    const d = describe(placed, { world, facts: ["headroom", "woflv"] });
    expect(d.headroom!.rooms[0]!.floor_m2).toBe(56.31);
    expect(d.woflv!.rooms[0]!.counted_m2).toBe(46.61);
  });

  it("does not withhold for a column standing entirely inside the excluded flue", () => {
    expect(read(plan(flue + "\n  column id=c at (4400,4400) size 100x100")).w.counted_m2).toBe(46.61);
  });

  it("uses the storey height even when the band cache was warmed by a taller wall", () => {
    const src = plan(flue.replace("height 3900", ""));
    expect(read(src).w.counted_m2).toBe(46.61);
    const low = src.replace("units mm", "units mm\n  height 1500");
    expect(read(low).w).toMatchObject({ withheld: "deduction", withheld_by: ["ch"] });
    expect(
      drawn(low).some(
        (n) => n.layerName === WOFLV_TABLE_LAYER && n.prim.t === "text" && n.prim.value.includes("closed wall rings"),
      ),
    ).toBe(true);
    expect(read(plan(flue.replace("close", "(4200,4300)"))).h.floor_m2).toBe(56.31);
  });

  it("charges the containment scan before reading even the first vertex of a second room", () => {
    const ir = resolvePlan(plan()).ir!;
    const room = ir.elements.find((e) => e.kind === "room")!;
    const poly = new Array<{ x: number; y: number }>(MAX_EVAL_STEPS * RING_READS_PER_STEP + 1);
    Object.defineProperty(poly, 0, {
      get() {
        throw new Error("unpaid vertex read");
      },
    });
    const second = { ...room, id: "second", poly };
    const storey = { ...ir, elements: [...ir.elements, second] };
    expect(measureHeadroom([storey])[0]).toEqual([
      { id: "living", omitted: "budget" },
      { id: "second", omitted: "budget" },
    ]);
  }, 30_000);
});

const touch =
  "wall id=ch partition thickness 120 height 1200 { (3580,2640) (4180,2640) (4180,3140) (3580,3140) close }";
const adjacent = `room id=living at (0,0) size 6400x3200 uses living
  room id=dining polygon (0,3200) (6400,3200) (6400,0) (9000,0) (9000,7000) (0,7000) uses dining`;
const low = flue.replace("3900", "1500");
const column = "\n  column id=post at (2000,3000) size 200x200";

suite("room boundaries and roof bearings", () => {
  it.each([
    // 6200 × 3000 less 720 × 620. The other room's box reaches behind this edge.
    ["edge", touch, adjacent, 18.15],
    // x = 2025 + 3y/4 along the outer face. Mean clear width 4450 × 6600 less 720 × 620.
    [
      "slope",
      "wall id=ch partition thickness 120 { (4200,3000) (4560,3480) (4160,3780) (3800,3300) close }",
      `room id=living polygon (0,0) (2025,0) (7275,7000) (0,7000) uses living
       room id=dining polygon (2025,0) (9000,0) (9000,7000) (7275,7000) uses dining`,
      28.92,
    ],
    // x + y = 7440 touches (4240,3200). Trapezoid 6600 × (7040 + 440)/2 less 446400.
    [
      "corner",
      touch,
      `room id=living polygon (0,0) (7440,0) (440,7000) (0,7000) uses living
      room id=dining polygon (7440,0) (9000,0) (9000,7000) (440,7000) uses dining`,
      24.24,
    ],
  ] as const)("accepts contact at a %s, also mirrored", (_, wall, rooms, expected) => {
    const src = plan(wall, rooms);
    expect(read(src).h.floor_m2).toBe(expected);
    const world = makeVirtualWorld({ "contact.arch": src });
    const placed =
      'plan "Mirror" { units mm\n import "contact.arch" as house\n place house() as h at (9000,0) mirror x\n}';
    expect(describe(placed, { world, facts: ["headroom"] }).headroom!.rooms[0]!.floor_m2).toBe(expected);
  });

  it("assigns the low ring to its owner alone even when another room's box contains it", () => {
    // Dining keeps 56.76 − 18.60 = 38.16 m². Its L-shaped floor misses all 446400 mm².
    const src = plan(touch, adjacent);
    const { d, w } = read(src);
    expect(w.withheld_by).toEqual(["ch"]);
    expect(d.headroom!.rooms[1]!.floor_m2).toBe(38.16);
    expect(d.woflv!.rooms[1]!.counted_m2).toBeDefined();
    expect(measureHeadroom([resolvePlan(src).ir!])[0]![1]!.enclosures).toBeUndefined();
  });

  it("keeps an unopened exterior shell when the room goes to the outside faces", () => {
    // (9400 − 2 × 400) × (7400 − 2 × 400) = 56.76 m². No roof gives no bands.
    const src = plan("", "room id=living at (-200,-200) size 9400x7400 uses living");
    expect(read(src).h.floor_m2).toBe(56.76);
    expect(read(src).w.counted_m2).toBe(47.06);
    const bare = read(src.replace(/ {2}roof .+/, ""));
    expect(bare.h.omitted).toBe("no-lining");
    expect(bare.w.withheld_by).toEqual(["no-lining"]);
    expect(describe(src.replace(/ {2}roof .+/, "")).rooms[0]!.net_area_m2).toBe(56.76);
  });

  it("preserves a bearing ring even inside a larger room and a second wall around it", () => {
    // Both outside faces enclose the 9000 × 7000 bearing ring. Neither takes the 8600 × 6600 inside.
    const wrap = "wall id=wrap partition thickness 100 { (-300,-300) (9300,-300) (9300,7300) (-300,7300) close }";
    const src = plan(wrap, "room id=living at (-500,-500) size 10000x8000 uses living");
    expect(read(src).h.floor_m2).toBe(56.76);
  });

  it("keeps the whole room inside a non-bearing partition", () => {
    // Outside faces coincide with the room. Only 120 mm of brick on each side is lost.
    const src = plan(low, "room id=living at (4140,4240) size 720x620 uses living");
    expect(floor(src)).toBeCloseTo(480 * 380, 5);
    expect(read(src).w.counted_m2).toBe(0.18);
  });

  it("treats a wall with no space between its inner faces as solid brick", () => {
    // The inside is 480 × 0. The ordinary wall band removes all 720 × 240 mm.
    const src = plan(
      "wall id=solid partition thickness 120 height 1200 { (4200,4300) (4800,4300) (4800,4420) (4200,4420) close }",
    );
    expect(floor(src)).toBeCloseTo(56_587_200, 5);
    expect(read(src).w.counted_m2).toBe(46.89);
  });

  it("reads the right wall after a wall with no band", () => {
    // Zero length adds no brick. The low ring still takes 720 × 620, leaving 56.3136 m².
    const ir = resolvePlan(plan(low)).ir!;
    const empty = { ...ir.walls[0]!, id: "empty", points: [{ x: 0, y: 0 }] };
    const st = { ...ir, walls: [empty, ...ir.walls] };
    const measured = measureHeadroom([st]);
    expect(measured[0]![0]!.bandsMm2!.reduce((a, b) => a + b)).toBeCloseTo(56_313_600, 5);
    expect(woflvFacts([st], measured)[0]!.rooms[0]!.withheld_by).toEqual(["ch"]);
  });
});

suite("unsettled deductions", () => {
  it("cuts only an unwritten height at the lowest lining over the outer face", () => {
    // Lining y + 300, y = 720..1180 gives 1020..1480. Moving 480 reaches exactly
    // 1500 at the low edge even though the rest is above it. 720 × 460 > 0.10 m².
    const under = (dy: number, height = "") =>
      plan(
        `wall id=ch partition thickness 120 ${height} { (4200,${780 + dy}) (4800,${780 + dy}) (4800,${1120 + dy}) (4200,${1120 + dy}) close }`,
        living,
        "pitch 45 eaves 600 ceiling 500",
      );
    for (const dy of [0, 479, 480])
      expect(read(under(dy)).w).toMatchObject({ withheld: "deduction", withheld_by: ["ch"] });
    expect(read(under(481)).w.counted_m2).toBeDefined();
    expect(read(under(0, "height 3900")).w.counted_m2).toBe(39.39);
  });

  it("ignores a liner inside another ring or a void", () => {
    // The 220 × 220 outside fits wholly in the 480 × 380 flue or the 400 × 400 hole.
    const liner = "wall id=liner partition thickness 20 { (4400,4400) (4600,4400) (4600,4600) (4400,4600) close }";
    expect(read(plan(flue + "\n  " + liner)).w.counted_m2).toBe(46.61);
    expect(read(plan("void id=hole at (4300,4300) size 400x400\n  " + liner)).w.counted_m2).toBe(46.9);
  });

  it("uses the slanted faces where a void misses a corner of the bounding box", () => {
    // At y=3100 the left face is at x=3966⅔. The missing 300 × 300 corner
    // stops at x=3900. All the ring is in the 1.44 − 0.09 = 1.35 m² void.
    const ring =
      "wall id=ch partition thickness 120 height 1200 { (4200,3000) (4560,3480) (4160,3780) (3800,3300) close }";
    const hole = "void id=hole polygon (3900,2800) (4800,2800) (4800,4000) (3600,4000) (3600,3100) (3900,3100)";
    expect(read(plan(ring + "\n  " + hole)).w.counted_m2).toBe(45.71);
  });

  it("ignores a low ring past a carried roof's line", () => {
    // Lining at y = 200 is 500. It reaches the upper floor at 200 + 2500 − 500 = 2200.
    // The ring ends at 1060. Full width 0, half weight over 600 mm × 9 m gives 2.70 m².
    const src = `plan "Carried" { units mm
      level 1 height 2500 slab 200 clear 2200 {
        wall id=main exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }
        roof overhang 400 wall main ridge x pitch 45 eaves 600 ceiling 500
      }
      level 2 {
        ${living}
        wall id=ch partition thickness 120 height 1200 { (4200,500) (4800,500) (4800,1000) (4200,1000) close }
      }
    }`;
    const attic = describe(src, { facts: ["woflv"] }).levels![1]!;
    expect(attic.woflv!.rooms[0]!.counted_m2).toBe(2.7);

    // The upper shell has no roof of its own. Between y=2200 and 4800 it keeps
    // 8.6 × 2.6 m of floor, of which 8.6 × 0.6 m counts half.
    const shell = src
      .replace(/wall id=ch .+/, "wall id=ext exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }")
      .replace(living, "room id=living at (-200,-200) size 9400x7400 uses living");
    const upper = describe(shell, { facts: ["headroom", "woflv"] }).levels![1]!;
    expect(upper.headroom!.rooms[0]!.floor_m2).toBe(22.36);
    expect(upper.woflv!.rooms[0]!.counted_m2).toBe(2.58);
  });

  it.each([
    // Ring area 0.4464 m² at exactly 1.50 m or at 3.90 m. The post takes 0.04 m² of clear floor.
    [low, ["ch"], true, false],
    [flue + column, ["post"], false, true],
    [low + column, ["post", "ch"], true, true],
  ] as const)("names only actual deductions for %s", (walls, by, ring, objects) => {
    const src = plan(walls);
    expect(read(src).w.withheld_by).toEqual(by);
    const notes = drawn(src)
      .flatMap((n) =>
        n.layerName === WOFLV_TABLE_LAYER && n.prim.t === "text" && n.prim.value.startsWith("(d) ")
          ? [n.prim.value]
          : [],
      )
      .join(" ");
    expect(notes.includes("closed wall rings")).toBe(ring);
    expect(notes.includes("stair, fireplace, column, lift or escalator")).toBe(objects);
  });

  it("keeps the bands across a room boundary and withholds only where the inside takes floor", () => {
    // At x=4500 each half loses 264000/2 of brick and retains 240 × 380 of flue.
    // At 4800 only brick enters dining. At 4728 the 12 × 380 sliver prints as zero.
    for (const x of [4500, 4800, 4728]) {
      const rooms = `room id=living at (0,0) size ${x}x7000 uses living
        room id=dining at (${x},0) size ${9000 - x}x7000 uses dining`;
      const { d, w } = read(plan(flue, rooms));
      if (x === 4500) expect(d.headroom!.rooms.map((r) => r.floor_m2)).toEqual([28.25, 28.25]);
      expect(w).toMatchObject({ withheld: "deduction", withheld_by: ["ch"] });
      expect(d.woflv!.rooms[1]!.withheld_by).toEqual(x === 4500 ? ["ch"] : undefined);
    }
  });

  it("keeps the floor inside a lining or any ring past half of its room, and names it", () => {
    // Drawn 225 in, 50 thick: the inside is 8500 × 6500 and its outside meets the shell's inner face.
    const lining = "wall id=inner partition thickness 50 { (225,225) (8775,225) (8775,6775) (225,6775) close }";
    expect(floor(plan(lining))).toBeCloseTo(8500 * 6500, 5);
    expect(read(plan(lining)).w).toMatchObject({ withheld: "deduction", withheld_by: ["inner"] });
    // 720 × 620 outside: exactly half of a 1440 × 620 room is still a flue, 1 mm less of room is not.
    for (const [w, by] of [
      [1440, undefined],
      [1439, ["ch"]],
    ] as const) {
      const d = read(plan(flue, `room id=living at (4140,4240) size ${w}x620 uses living`));
      expect(d.h.floor_m2, `${w}`).toBe(by ? 0.63 : 0.45);
      expect(d.w.withheld_by).toEqual(by);
    }
  });

  it("takes a face that meets a neighbour's corner within rounding for contact", () => {
    // 2971.8 + 57.15 is one double above 3028.95, and dining's L runs past both faces.
    // 2828.95 × 3000 less 714.3 × 614.3 = 8.05 m².
    const src = plan(
      "wall id=ch partition thickness 114.3 height 3900 { (2371.8,2000) (2971.8,2000) (2971.8,2500) (2371.8,2500) close }",
      `room id=living at (0,0) size 3028.95x3200 uses living
       room id=dining polygon (0,3200) (3028.95,3200) (3028.95,0) (9000,0) (9000,7000) (0,7000) uses dining`,
    );
    expect(2971.8 + 57.15).toBeGreaterThan(3028.95);
    expect(read(src).h.floor_m2).toBe(8.05);
    expect(read(src).w.withheld_by).toBeUndefined();
  });

  it("withholds for a ring drawn from the shell centreline", () => {
    // Brick on floor = 460 × 620 − 340 × 380 = 156000. The inside still takes 129200.
    const src = plan("wall id=ch partition thickness 120 { (0,3000) (600,3000) (600,3500) (0,3500) close }");
    expect(floor(src)).toBeCloseTo(56_604_000, 5);
    expect(read(src).w).toMatchObject({ withheld: "deduction", withheld_by: ["ch"] });
  });
});

suite("a capped flue, and rings drawn on each other (RM9.321)", () => {
  const cap = "roof overhang 60 wall ch";

  it.each([
    ["flat, on the flue's wall", cap],
    ["pitched, on the flue's wall", `${cap} ridge x pitch 20 eaves 4000`],
    ["drawn on the flue's line", "roof polygon (4200,4300) (4800,4300) (4800,4800) (4200,4800)"],
    ["drawn past the flue", "roof polygon (4100,4200) (4900,4200) (4900,4900) (4100,4900)"],
  ])("leaves the flue's inside out of the area under a cap %s", (_, roof) => {
    // 56.31 and 46.61, as without the cap. The inside, 480 × 380, was 0.18 m² too much.
    const { h, w } = read(plan(`${flue}\n  ${roof}`));
    expect(floor(plan(`${flue}\n  ${roof}`))).toBeCloseTo(56_313_600, 5);
    expect(h).toEqual(read(plan()).h);
    expect(w.counted_m2).toBe(46.61);
  });

  it("holds a low capped flue to the 1.50 m limit too", () => {
    for (const [height, counted] of [
      [1500, undefined],
      [1501, 46.61],
    ] as const) {
      const { w } = read(plan(`${flue.replace("3900", String(height))}\n  ${cap}`));
      expect(w.counted_m2).toBe(counted);
      expect(w.withheld_by).toEqual(counted ? undefined : ["ch"]);
    }
  });

  it("names low rings drawn on each other, and not a liner inside them", () => {
    const ring = (id: string, height: number) => flue.replace("id=ch", `id=${id}`).replace("3900", String(height));
    const liner =
      "wall id=li partition thickness 20 height 900 { (4400,4400) (4600,4400) (4600,4600) (4400,4600) close }";
    for (const [walls, by] of [
      [
        [ring("a", 1200), ring("b", 1200)],
        ["a", "b"],
      ],
      [
        [ring("a", 1200), ring("b", 900), ring("c", 1200)],
        ["a", "b", "c"],
      ],
      [
        [liner, ring("a", 1200), ring("b", 1200)],
        ["a", "b"],
      ],
      // The second drawn the other way round.
      [
        [
          ring("a", 1200),
          ring("b", 1200).replace(/\{ (.*) close/, (_, p) => `{ ${p.split(" ").reverse().join(" ")} close`),
        ],
        ["a", "b"],
      ],
      // A high one deducts that floor, whatever stands on it.
      [[ring("a", 1200), ring("b", 3900)], undefined],
    ] as const) {
      const src = plan(walls.join("\n  "));
      expect(floor(src)).toBeCloseTo(56_313_600, 5);
      expect(read(src).w.withheld_by).toEqual(by);
      expect(read(src).w.counted_m2).toBe(by ? undefined : 46.61);
    }
  });

  it("names both of two oblique rings drawn on each other in opposite directions", () => {
    // Turned by a 3-4-5 angle: the two areas can differ in the last digit.
    const at = [
      [4200, 3000],
      [4680, 3360],
      [4380, 3760],
      [3900, 3400],
    ].map(([x, y]) => `(${x! + 0.1},${y! + 0.3})`);
    const ring = (id: string, points: string[]) =>
      `wall id=${id} partition thickness 120 height 1200 { ${points.join(" ")} close }`;
    for (const turn of [0, 1, 2, 3]) {
      const back = [...at.slice(turn), ...at.slice(0, turn)].reverse();
      expect(read(plan(`${ring("a", at)}\n  ${ring("b", back)}`)).w.withheld_by, String(turn)).toEqual(["a", "b"]);
    }
  });
});
