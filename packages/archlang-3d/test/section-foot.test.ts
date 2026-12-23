/**
 * A solid with a sloping foot in the band envelope (card DS15; `docs/plans/drawing-set/design/section.md` § 9),
 * on solids worked out by hand. No plan builds one yet: these are the envelope's, the lines', the fills' and the
 * ray check's own proof. Lengths in the comments are millimetres; the solids are in micrometres.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { adaptPlan } from "../src/index.js";
import { writeSvg } from "../src/drawing/svg.js";
import { collectMesh } from "../src/mesh/build.js";
import type { Foot, Solid } from "../src/mesh/solids.js";
import type { Pt } from "../src/scene3d/types.js";
import { aboveGround } from "../src/section/draw.js";
import { footFault, footHeight } from "../src/section/foot.js";
import {
  type Band,
  bandsOf,
  type Cell,
  classOf,
  type Face,
  type Look,
  type RawEnvelope,
  rawEnvelope,
  type View,
  viewLooks,
} from "../src/section/envelope.js";
import { footedLines, linesOf, type ViewLine } from "../src/section/lines.js";
import { footedBands, footedEnvelope, footedLooks, type Meter } from "../src/section/sloped.js";
import { EXAMPLES_LIST, REPO, STRESS_PLANS, WORLD } from "./corpus.js";
import { checkSolids, FAULTS, readingsOf, SOLID_FAULTS } from "./section-oracle.js";

const MM = 1000;
const LOOKS: readonly Look[] = ["up", "down", "left", "right"];
const box = (x0: number, y0: number, x1: number, y1: number): Pt[] => [
  [x0 * MM, y0 * MM],
  [x1 * MM, y0 * MM],
  [x1 * MM, y1 * MM],
  [x0 * MM, y1 * MM],
];
const solid = (id: string, ring: Pt[], z0: number, z1: number, foot?: Foot): Solid => ({
  key: `L0/wall:${id}`,
  level: 0,
  kind: "wall",
  id,
  rings: [ring],
  z0: z0 * MM,
  z1: z1 * MM,
  ...(foot ? { foot } : {}),
});
const plane = (from: [number, number], to: [number, number], z0: number, z1: number, stair?: string): Foot => ({
  kind: "plane",
  from: [from[0] * MM, from[1] * MM],
  to: [to[0] * MM, to[1] * MM],
  z0: z0 * MM,
  z1: z1 * MM,
  ...(stair ? { stair } : {}),
});
/** A line as `[kind, u0, z0, u1, z1]` in millimetres, the first letter of its kind. */
const drawn = (l: ViewLine): [string, number, number, number, number] => [
  l.kind[0] as string,
  l.u0 / MM,
  l.z0 / MM,
  l.u1 / MM,
  l.z1 / MM,
];
const linesIn = (solids: readonly Solid[], view: View) => linesOf(rawEnvelope(solids, view)).map(drawn);
const elevation = (look: Look): View => ({ kind: "elevation", look });
const section = (look: Look, at: number): View => ({ kind: "section", look, at: at * MM });
const sloping = (l: readonly [string, number, number, number, number]): boolean => l[1] !== l[3] && l[2] !== l[4];

/**
 * A block 3000 long (x), 1000 wide (y), 0 to 2000 high, whose foot rises along x from -500 at x = 0 to 1500 at
 * x = 3000: foot(x) = -500 + 2x/3. It meets z = 0 at x = 750 and reaches 1500 at x = 3000, where the block's
 * top is still 500 above it. Its underside is that plane from x = 750 on, and flat at 0 before.
 */
const FLIGHT = solid("f", box(0, 0, 3000, 1000), 0, 2000, plane([0, 0], [3000, 0], -500, 1500));
/** The same foot under a ring that is not symmetric along the run: its far side (y = 1000) starts at x = 500. */
const ODD = solid(
  "f",
  [
    [0, 0],
    [3000 * MM, 0],
    [3000 * MM, 1000 * MM],
    [500 * MM, 1000 * MM],
  ],
  0,
  2000,
  plane([0, 0], [3000, 0], -500, 1500),
);
/** A wall in front of the block seen from +y (y 1500 to 1700, x 1000 to 2000, 3000 high) and one behind it. */
const FRONT = solid("front", box(1000, 1500, 2000, 1700), 0, 3000);
const BACK = solid("back", box(-500, -500, 3500, -300), 0, 2500);

describe("a footed prism", () => {
  it("cut along its slope: the soffit is one straight line from (750, 0) to (3000, 1500)", () => {
    // Looking up the sheet at y = 500, u = x. The cut is the block's whole length: its underside is flat at 0 from
    // 0 to 750, then the foot to (3000, 1500); its far end stands from 1500 to the top.
    expect(linesIn([FLIGHT], section("up", 500))).toEqual([
      ["c", 0, 0, 750, 0],
      ["c", 0, 0, 0, 2000],
      ["c", 750, 0, 3000, 1500],
      ["c", 3000, 1500, 3000, 2000],
      ["c", 0, 2000, 3000, 2000],
    ]);
  });

  it("cut across its slope: level at the foot's height there, 700", () => {
    // Looking right at x = 1800: foot(1800) = -500 + 1200 = 700, the same all across (u = y, 0 to 1000).
    expect(linesIn([FLIGHT], section("right", 1800))).toEqual([
      ["c", 0, 700, 1000, 700],
      ["c", 0, 700, 0, 2000],
      ["c", 1000, 700, 1000, 2000],
      ["c", 0, 2000, 1000, 2000],
    ]);
  });

  it("from the four sides, the slope's direction and the ring's odd side each where they are", () => {
    // From +y (`up`, u = x, d = -y): the soffit rises to the right, and the slanted side (0,0)-(500,1000) turns
    // into the far side at u = 500: an edge there, from 0 to the top.
    expect(linesIn([ODD], elevation("up"))).toEqual([
      ["o", 0, 0, 750, 0],
      ["o", 0, 0, 0, 2000],
      ["o", 750, 0, 3000, 1500],
      ["o", 3000, 1500, 3000, 2000],
      ["o", 0, 2000, 3000, 2000],
      ["e", 500, 0, 500, 2000],
    ]);
    // From -y (`down`, u = -x): the same soffit rising to the left; the near side y = 0 is one face, no edge.
    expect(linesIn([ODD], elevation("down"))).toEqual([
      ["o", -750, 0, 0, 0],
      ["o", -750, 0, -3000, 1500],
      ["o", 0, 0, 0, 2000],
      ["o", -3000, 1500, -3000, 2000],
      ["o", -3000, 2000, 0, 2000],
    ]);
    // From +x (`left`, u = -y): the soffit faces this way. It is the nearest face up to 1500, at x = 750 (depth
    // -750) at the foot and x = 3000 (-3000) at 1500: no line crosses it.
    const left = linesOf(rawEnvelope([ODD], elevation("left")));
    expect(left.map(drawn)).toEqual([
      ["o", -1000, 0, 0, 0],
      ["o", -1000, 0, -1000, 2000],
      ["o", 0, 0, 0, 2000],
      ["o", -1000, 2000, 0, 2000],
    ]);
    expect(left.map((l) => [l.d0 / MM, l.d1 / MM])).toEqual([
      [-750, -750],
      [-750, -3000],
      [-750, -3000],
      [-3000, -3000],
    ]);
    // From -x (`right`, u = y): the soffit faces away. What shows is the slanted side, from x = 0 (depth 0) at
    // u = 0 to x = 500 (depth 500) at u = 1000.
    const right = linesOf(rawEnvelope([ODD], elevation("right")));
    expect(right.map(drawn)).toEqual([
      ["o", 0, 0, 1000, 0],
      ["o", 0, 0, 0, 2000],
      ["o", 1000, 0, 1000, 2000],
      ["o", 0, 2000, 1000, 2000],
    ]);
    expect(right.map((l) => [l.d0 / MM, l.d1 / MM])).toEqual([
      [0, 500],
      [0, 0],
      [500, 500],
      [0, 500],
    ]);
    // Cut at y = 500 the slanted side is at x = 250. Looking up, the rest of it (y below 500) lies beyond the cut,
    // seen from 0 to 250; looking down, what is beyond is narrower and hides behind the cut.
    expect(linesIn([ODD], section("up", 500))).toEqual([
      ["c", 250, 0, 750, 0],
      ["c", 250, 0, 250, 2000],
      ["c", 750, 0, 3000, 1500],
      ["c", 3000, 1500, 3000, 2000],
      ["c", 250, 2000, 3000, 2000],
      ["o", 0, 0, 250, 0],
      ["o", 0, 0, 0, 2000],
      ["o", 0, 2000, 250, 2000],
    ]);
    expect(linesIn([ODD], section("down", 500))).toEqual([
      ["c", -750, 0, -250, 0],
      ["c", -750, 0, -3000, 1500],
      ["c", -250, 0, -250, 2000],
      ["c", -3000, 1500, -3000, 2000],
      ["c", -3000, 2000, -250, 2000],
    ]);
    // Cut at x = 1800 from 700 up. Looking left, beyond it the foot comes down to 0 at x = 750 (1050 beyond):
    // the soffit shows under the cut. Looking right it rises beyond the cut and hides behind it.
    expect(linesIn([ODD], section("left", 1800))).toEqual([
      ["c", -1000, 700, 0, 700],
      ["c", -1000, 700, -1000, 2000],
      ["c", 0, 700, 0, 2000],
      ["c", -1000, 2000, 0, 2000],
      ["o", -1000, 0, 0, 0],
      ["o", -1000, 0, -1000, 700],
      ["o", 0, 0, 0, 700],
    ]);
    expect(linesIn([ODD], section("right", 1800))).toEqual([
      ["c", 0, 700, 1000, 700],
      ["c", 0, 700, 0, 2000],
      ["c", 1000, 700, 1000, 2000],
      ["c", 0, 2000, 1000, 2000],
    ]);
  });

  it("between a wall in front and one behind, hides and is hidden as § 1 has it", () => {
    // From +y the front wall (u 1000 to 2000, depth -1700) hides the block there; the back wall (depth +300) shows
    // only where the block does not stand in front of it: under its soffit. The soffit's two seen pieces end where
    // the front wall's sides are: foot = 0 at x = 750, foot(1000) = 166.667, foot(2000) = 833.333, foot(3000) = 1500.
    const lines = linesIn([FLIGHT, FRONT, BACK], elevation("up"));
    expect(lines.filter(sloping)).toEqual([
      ["e", 750, 0, 1000, 166.667],
      ["e", 2000, 833.333, 3000, 1500],
    ]);
    // Nothing of the block between the front wall's sides; the wall's own two sides stand to its top.
    expect(lines.filter((l) => l[1] > 1000 && l[3] < 2000)).toEqual([]);
    expect(lines).toContainEqual(["e", 1000, 0, 1000, 2500]);
    expect(lines).toContainEqual(["e", 2000, 0, 2000, 2500]);
  });
});

/**
 * An L-stair turning by a quarter about a winder (§ 9.3). Flight 1 runs along x over (0..2000, 0..1000), its foot
 * 0 at x = 0 to 1600 at x = 2000 (0.8 a mm). The winder is the square (2000..3000, 0..1000), its fan about its inner
 * corner (2000, 1000) from the side it shares with flight 1 (towards (2000, 0)) at 1600 to the side it shares with
 * flight 2 (towards (3000, 1000)) at 1800. Flight 2 runs along y over (2000..3000, 1000..3000), its foot 1800 at
 * y = 1000 to 3400 at y = 3000. At a point d0 from the first side and d1 from the second the fan is at
 * 1600 + 200·d0/(d0 + d1). All three are one stair, "l": where their soffits meet flush no line is drawn.
 */
const L_STAIR = [
  solid("a", box(0, 0, 2000, 1000), 0, 4000, plane([0, 0], [2000, 0], 0, 1600, "l")),
  solid("w", box(2000, 0, 3000, 1000), 0, 4000, {
    kind: "fan",
    apex: [2000 * MM, 1000 * MM],
    from: [2000 * MM, 0],
    to: [3000 * MM, 1000 * MM],
    z0: 1600 * MM,
    z1: 1800 * MM,
    stair: "l",
  }),
  solid("b", box(2000, 1000, 3000, 3000), 0, 4000, plane([2000, 1000], [2000, 3000], 1800, 3400, "l")),
];

describe("a fan foot", () => {
  it("cut along flight 1: at the hand-worked heights four times a riser, straight between, unbroken at both ends", () => {
    // At y = 500 (d1 = 500): x = 2000 is on the first side, 1600; the quarter at 1650 is d0/(d0 + 500) = 1/4,
    // d0 = 166.667; half, 1700, at d0 = 500; x = 3000 (d0 = 1000) is 2/3, 1733.333. Flight 1's soffit comes in at
    // (2000, 1600); past x = 3000 the winder's far side stands to the top.
    const cut = linesIn(L_STAIR, section("up", 500)).filter((l) => l[0] === "c");
    expect(cut.filter(sloping)).toEqual([
      ["c", 0, 0, 2000, 1600],
      ["c", 2000, 1600, 2166.667, 1650],
      ["c", 2166.667, 1650, 2500, 1700],
      ["c", 2500, 1700, 3000, 1733.333],
    ]);
    expect(cut).toContainEqual(["c", 3000, 1733.333, 3000, 4000]);
  });

  it("cut along flight 2: the same, into flight 2's soffit", () => {
    // At x = 2500 (d0 = 500), looking right (u = y): y = 0 is d1 = 1000, 1/3, 1666.667; half, 1700, at y = 500;
    // three quarters, 1750, at d1 = 166.667 (y = 833.333: the 1 µm is the rounding of the reading's corners);
    // y = 1000 is the second side, 1800, where flight 2's soffit goes on to (3000, 3400).
    const cut = linesIn(L_STAIR, section("right", 2500)).filter((l) => l[0] === "c");
    expect(cut.filter(sloping)).toEqual([
      ["c", 0, 1666.667, 500, 1700],
      ["c", 500, 1700, 833.334, 1750],
      ["c", 833.334, 1750, 1000, 1800],
      ["c", 1000, 1800, 3000, 3400],
    ]);
  });
});

describe("two soffits side by side", () => {
  // Side by side across y, both 1000 square, flush at y = 1000. S1's foot rises along x, foot = x; S2's along
  // (1000, 500), foot = x + (y - 1000)/2: on y = 1000 both are x, and from +x (u = -y) the two soffits meet at
  // u = -1000 at one depth, at 26.6° to each other, from 0 to 1000. Above 1000 S1 is whole: its end x = 1000 and
  // S2's are one plane, no line; S2's soffit folds into that end along (-1000, 1000) to (-2000, 1500).
  const pair = (stair?: string): Solid[] => [
    solid("a", box(0, 0, 1000, 1000), 0, 2000, plane([0, 0], [1000, 0], 0, 1000, stair)),
    solid("b", box(0, 1000, 1000, 2000), 0, 2000, plane([0, 1000], [1000, 1500], 0, 1250, stair)),
  ];
  const edges = (solids: Solid[]) => linesIn(solids, elevation("left")).filter((l) => l[0] === "e");

  it("of one stair: no line between them", () => {
    // Both are soffit of stair "s": one surface however they turn. The fold into S1's end stays a line: a soffit
    // and an upright face of one stair meet at a corner (26.6°), not in one plane.
    expect(edges(pair("s"))).toEqual([["e", -1000, 1000, -2000, 1500]]);
  });
  it("not of one stair: a line where they meet", () => {
    expect(edges(pair())).toEqual([
      ["e", -1000, 0, -1000, 1000],
      ["e", -1000, 1000, -2000, 1500],
    ]);
  });

  // The same two, but both feet = x: from +x the two soffits are one plane, flush and not turning at all.
  const flat = (a?: string, b?: string): Solid[] => [
    solid("a", box(0, 0, 1000, 1000), 0, 2000, plane([0, 0], [1000, 0], 0, 1000, a)),
    solid("b", box(0, 1000, 1000, 2000), 0, 2000, plane([0, 1000], [1000, 1000], 0, 1000, b)),
  ];
  it("in one plane: no line within one stair, a line between two stairs or two solids of none", () => {
    expect(edges(flat("s", "s"))).toEqual([]);
    expect(edges(flat("s", "t"))).toEqual([["e", -1000, 0, -1000, 1000]]);
    expect(edges(flat())).toEqual([["e", -1000, 0, -1000, 1000]]);
  });

  it("at a band's level boundary: a soffit meets what is above it flush, a line unless it is of its stair", () => {
    // A's foot = x, A from 0 to 1000: from +x its soffit comes up to x = 1000 at 1000, its top. Above it, flush at
    // x = 1000 (depth -1000): a block with no foot, a level foot of stair s or t, or B whose foot goes on as x.
    const A = solid("a", box(0, 0, 1000, 1000), 0, 1000, plane([0, 0], [1000, 0], 0, 1000, "s"));
    const at1000 = (above: Solid) =>
      linesIn([A, above], elevation("left")).filter((l) => l[2] === 1000 && l[4] === 1000);
    const line = [["e", -1000, 1000, 0, 1000]];
    expect(at1000(solid("b", box(0, 0, 1000, 1000), 1000, 2000))).toEqual(line);
    const level = (stair: string) =>
      solid("b", box(0, 0, 1000, 1000), 0, 2000, plane([0, 0], [1000, 0], 1000, 1000, stair));
    expect(at1000(level("t"))).toEqual(line);
    expect(at1000(level("s"))).toEqual([]);
    const on = (stair: string) =>
      solid("b", box(0, 0, 2000, 1000), 1000, 3000, plane([1000, 0], [2000, 0], 1000, 2000, stair));
    expect(at1000(on("t"))).toEqual(line);
    expect(at1000(on("s"))).toEqual([]);
  });
});

/** The six views of `solids` plus two more sections: every look, at `x` and `y` (mm). */
const viewsAt = (x: number, y: number): View[] => [
  ...LOOKS.map(elevation),
  section("up", y),
  section("down", y),
  section("left", x),
  section("right", x),
];

describe("the ray check on footed solids: its own closed solids, points aimed beside every sloping edge", () => {
  const SCENE = [ODD, FRONT, BACK];
  const VIEWS = viewsAt(1800, 500);
  const FAN_VIEWS = [...viewsAt(2500, 500), section("up", 200), section("left", 2800)];
  // A fan's drawing is exact at its readings (§ 9.3): it is asked there. The flights' planes are asked everywhere.
  const READINGS = [...new Set(L_STAIR.flatMap(readingsOf))].filter((h) => h >= 1600 * MM && h <= 1800 * MM);
  const total = (solids: readonly Solid[], drawnFrom: readonly Solid[], views: View[], heights?: number[]) =>
    views.reduce(
      (t, v, i) => {
        const r = checkSolids(solids, v, bandsOf(rawEnvelope(drawnFrom, v)), 1000, i + 1, heights);
        return {
          uniform: t.uniform + r.uniform.samples,
          aimed: t.aimed + r.aimed.samples,
          slopes: t.slopes + (r.slopes ?? 0),
          wrong: [...t.wrong, ...r.uniform.wrong, ...r.aimed.wrong],
        };
      },
      { uniform: 0, aimed: 0, slopes: 0, wrong: [] as string[] },
    );

  it("a plane foot between two walls, everywhere", () => {
    const got = total(SCENE, SCENE, VIEWS);
    expect(got.uniform).toBeGreaterThan(4000);
    expect(got.aimed).toBeGreaterThan(0);
    // The block's two moving corners (its foot's line on its near and far sides) slope in the four views along
    // its run; across it (left, right) they stay at one u and are no sloping edge.
    expect(got.slopes).toBe(8);
    expect(got.wrong).toEqual([]);
  });

  it("an L-stair with a fan, at the fan's readings and the flights' everywhere", () => {
    expect(READINGS).toEqual([1600, 1650, 1700, 1750, 1800].map((h) => h * MM));
    const fan = total(L_STAIR, L_STAIR, FAN_VIEWS, READINGS);
    expect(fan.uniform).toBeGreaterThan(5000);
    expect(fan.aimed).toBeGreaterThan(0);
    expect(fan.wrong).toEqual([]);
    const flights = [L_STAIR[0] as Solid, L_STAIR[2] as Solid];
    const planes = total(flights, flights, FAN_VIEWS);
    expect(planes.uniform).toBeGreaterThan(5000);
    expect(planes.wrong).toEqual([]);
  });

  it("finds a soffit sloping the wrong way", () => {
    expect(total(SCENE, SOLID_FAULTS.soffitReversed(SCENE), VIEWS).wrong.length).toBeGreaterThan(0);
    expect(total(L_STAIR, SOLID_FAULTS.soffitReversed(L_STAIR), FAN_VIEWS, READINGS).wrong.length).toBeGreaterThan(0);
  });

  it("finds a solid mirrored along its run", () => {
    expect(total(SCENE, SOLID_FAULTS.mirroredAlongRun(SCENE), VIEWS).wrong.length).toBeGreaterThan(0);
    expect(total(L_STAIR, SOLID_FAULTS.mirroredAlongRun(L_STAIR), FAN_VIEWS, READINGS).wrong.length).toBeGreaterThan(0);
  });

  it("and the old faults on cells a foot leans", () => {
    const faulty = (fault: (b: ReturnType<typeof bandsOf>) => ReturnType<typeof bandsOf>, v: View) =>
      checkSolids(SCENE, v, fault(bandsOf(rawEnvelope(SCENE, v))), 1000).uniform.wrong.length;
    expect(faulty(FAULTS.mirrored, elevation("up"))).toBeGreaterThan(0);
    expect(faulty(FAULTS.pairedOffByOne, section("up", 500))).toBeGreaterThan(0);
  });
});

describe("the count", () => {
  it("charges the split a foot makes, and stops counting past a limit", () => {
    const v = elevation("up");
    const scene = [FLIGHT, FRONT, BACK];
    const still = scene.map(({ foot: _, ...s }) => s);
    const full = viewLooks(scene, v);
    expect(full).toBeGreaterThan(viewLooks(still, v));
    const cut = viewLooks(scene, v, 10);
    expect(cut).toBeGreaterThan(10);
    expect(cut).toBeLessThanOrEqual(full);
  });

  it("charges its own work before it does it, and counts more than the cells it makes", () => {
    const scenes = [[FLIGHT, FRONT, BACK], [ODD, FRONT, BACK], L_STAIR];
    const views = [...viewsAt(1800, 500), section("right", 2500), section("left", 2000), section("up", 1000)];
    for (const scene of scenes)
      for (const v of views) {
        const meter = { work: 0 };
        const counted = footedLooks(scene, v, Number.POSITIVE_INFINITY, meter);
        const cells = bandsOf(rawEnvelope(scene, v)).reduce((n, b) => n + b.cells.length, 0);
        expect(meter.work).toBeGreaterThan(0);
        expect(counted).toBeGreaterThanOrEqual(meter.work);
        expect(counted).toBeGreaterThanOrEqual(cells);
      }
  });

  it("reads a band's own solids, never the view's, and charges every band's work before it is done", () => {
    // A flight of 12 treads, each its own footed solid one riser of its soffit apart, so 12 bands or more move; over
    // it, 2000 blocks one above another (x 0 to 1000, 10 high each, from 5000 up): 2000 bands of their own. Looking
    // through every still for each band that moves would take some 3 x 12 x 2000 steps.
    const treads = Array.from({ length: 12 }, (_, t) =>
      solid(`t${t}`, box(t * 250, 0, t * 250 + 250, 1000), 0, 175 * (t + 1), plane([0, 0], [3000, 0], -150, 1950, "s")),
    );
    const blocks = Array.from({ length: 2000 }, (_, i) =>
      solid(`b${i}`, box(0, 2000, 1000, 2500), 5000 + 10 * i, 5010 + 10 * i),
    );
    const scene = [...treads, ...blocks];
    for (const v of [elevation("up"), elevation("left"), section("up", 500), section("right", 1600)]) {
      const meter: Required<Meter> = { work: 0, bands: [] };
      const counted = footedLooks(scene, v, Number.POSITIVE_INFINITY, meter);
      expect(meter.bands.length, `${v.kind} ${v.look}`).toBeGreaterThanOrEqual(12);
      // Per band: `events` takes no more steps than the pairs charged for it, and the work so far is charged.
      for (const b of meter.bands) {
        expect(b.events).toBeLessThanOrEqual(b.pairs);
        expect(b.work).toBeLessThanOrEqual(b.counted);
      }
      expect(meter.work).toBeLessThanOrEqual(counted);
      // And the work does not grow as the view's stills times its bands that move.
      expect(meter.work).toBeLessThan(blocks.length * meter.bands.length);
    }
  });

  it("refuses 300 footed blocks after a bounded amount of work, counted in steps, not time", () => {
    // Side by side across y, each 3000 along x, each its own slope: every pair of feet splits the bands again.
    const many = Array.from({ length: 300 }, (_, i) =>
      solid(
        `m${i}`,
        box(0, i * 100, 3000, i * 100 + 100),
        0,
        4000,
        plane([0, i * 100], [3000, i * 100], -500 - i, 1500 + 7 * i),
      ),
    );
    const v = elevation("up");
    const meter = { work: 0 };
    expect(footedLooks(many, v, 200_000, meter)).toBeGreaterThan(200_000);
    // The work done before the refusal is what was charged, and the charge stopped at the limit.
    expect(meter.work).toBeGreaterThan(0);
    expect(meter.work).toBeLessThanOrEqual(200_000);
    // Under a lower limit, before any band: all 300 move at once, so the check for overlaps (`Foot`) reads their
    // feet (3,000 steps) and asks each of their 44,850 pairs (their boxes only share sides, so it asks no more),
    // and the phases' charge then passes the limit. No band is worked out.
    const few: Required<Meter> = { work: 0, bands: [] };
    expect(footedLooks(many, v, 50_000, few)).toBeGreaterThan(50_000);
    expect(few.bands).toEqual([]);
    expect(few.work).toBe(47_850);
    // Under one lower still, reading their feet passes it: nothing is done at all.
    const none = { work: 0 };
    expect(footedLooks(many, v, 2_000, none)).toBeGreaterThan(2_000);
    expect(none.work).toBe(0);
  });
});

describe("the footed path given prisms alone is the prisms' own", () => {
  // The general code for a footed view, run on solids with no foot, gives the bands, lines and count the prism
  // code gives, the count with its walk through the bands added (each solid taken in once and let go once, which
  // the prism code does not count): every example, the stress plans and haus_winders, eight views each.
  const plans: Array<readonly [string, string]> = [
    ...EXAMPLES_LIST.map(([n, s]) => [n, s] as const),
    ...Object.entries(STRESS_PLANS),
    ["haus_winders", readFileSync(join(REPO, "test", "stair-facts-fixtures", "haus_winders.arch"), "utf8")],
  ];
  it.each(plans.map(([n]) => n))(
    "%s",
    (name) => {
      const src = (plans.find(([n]) => n === name) as readonly [string, string])[1];
      const r = adaptPlan(src, { world: WORLD });
      // Every plan adapts, so every one is compared.
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      // A stair's solids have feet (card DS15): the prisms are the rest.
      const solids = collectMesh(r.scene).solids.filter((s) => s.foot === undefined);
      const pts = solids.filter((s) => s.kind !== "outdoor" && s.kind !== "fence").flatMap((s) => s.rings.flat());
      const mid = (k: 0 | 1): number => {
        const v = pts.map((p) => p[k]);
        return Math.round((Math.min(...v) + Math.max(...v)) / 2 / MM);
      };
      for (const v of viewsAt(mid(0), mid(1))) {
        const [old, general] = [rawEnvelope(solids, v), footedEnvelope(solids, v)];
        const was = JSON.stringify([bandsOf(old), linesOf(old)]);
        expect(JSON.stringify([footedBands(general), footedLines(general)]) === was, `${v.kind} ${v.look}`).toBe(true);
        const shown = solids.filter((s) => classOf(s.kind) !== null).length;
        expect(footedLooks(solids, v, Number.POSITIVE_INFINITY)).toBe(viewLooks(solids, v) + 2 * shown);
      }
    },
    60_000,
  );
});

describe("drawing a foot", () => {
  it("fills a leaning cut as its trapezoid, in the one poche path", () => {
    const svg = writeSvg({
      w: 10,
      h: 10,
      title: "t",
      data: {},
      layers: [
        { name: "cut", marks: [{ t: "fill", boxes: [[0, 0, 1, 1]], quads: [[1, 2, 3, 2, 4, 1, 1, 1]], fill: "#000" }] },
      ],
    });
    // (1, 2), (3, 2), (4, 1), (1, 1) goes round against the box (y down): it is written backwards, from its first
    // corner, so under the nonzero rule it adds to what it overlaps and cuts no hole.
    expect(svg).toContain('d="M0 0H1V1H0ZM1 2L1 1 4 1 3 2Z"');
    const turning = (quad: [number, number, number, number, number, number, number, number]) =>
      writeSvg({
        w: 10,
        h: 10,
        title: "t",
        data: {},
        layers: [{ name: "cut", marks: [{ t: "fill", boxes: [], quads: [quad], fill: "#000" }] }],
      });
    // The way a box goes round is written as given; a leaning cut as `draw.ts` gives it (foot first) is turned.
    expect(turning([0, 0, 1, 0, 1, 1, 0, 1])).toContain('d="M0 0L1 0 1 1 0 1Z"');
    expect(turning([0, 1, 1, 1, 1, 0, 0, 0])).toContain('d="M0 1L0 0 1 0 1 1Z"');
  });

  it("keeps of a sloping line what is above the ground, and below it what is over a stretch dug out", () => {
    // From (0, -1000) to (4000, 1000): it comes out of the ground (0) at u = 2000. Dug out from 500 to 1000.
    const l: ViewLine = { kind: "cut", cls: "structure", u0: 0, z0: -1000, u1: 4000, z1: 1000, d0: 0, d1: 0, near: 0 };
    expect(aboveGround([l], 0, [[500, 1000]]).map((x) => [x.u0, x.z0, x.u1, x.z1])).toEqual([
      [500, -750, 1000, -500],
      [2000, 0, 4000, 1000],
    ]);
  });
});

/** A band's cells as `id[u0,u1]->[u0,u1]` in millimetres, the second pair where a foot leans the cell. */
const cellsIn = (solids: readonly Solid[], view: View): string[] =>
  bandsOf(rawEnvelope(solids, view)).map(
    (b) =>
      `${b.z0 / MM}-${b.z1 / MM}: ${b.cells
        .map(
          (c) =>
            `${c.key.split(":")[1]}[${c.u0 / MM},${c.u1 / MM}]${c.top ? `->[${c.top.u0 / MM},${c.top.u1 / MM}]` : ""}`,
        )
        .join(" ")}`,
  );
const ringOf = (pts: Array<[number, number]>): Pt[] => pts.map(([x, y]) => [x * MM, y * MM]);
const wrongIn = (solids: readonly Solid[], view: View, bands = bandsOf(rawEnvelope(solids, view))) => {
  const r = checkSolids(solids, view, bands, 1000);
  return { wrong: [...r.uniform.wrong, ...r.aimed.wrong], aimed: r.aimed.samples, meets: r.meets ?? 0 };
};

describe("what moves passes what stands still where it is seen", () => {
  // FLIGHT from +y (u = x): at height z its near side shows from 0 to (z + 500) * 1.5. Behind it G's and H's near
  // faces run (0, -1500)-(3000, -500) and (0, -500)-(3000, -1500), crossing at (1500, -1000): outside FLIGHT's ring.
  const G = solid(
    "g",
    ringOf([
      [0, -1500],
      [3000, -500],
      [3000, -2000],
      [0, -2000],
    ]),
    0,
    3000,
  );
  const H = solid(
    "h",
    ringOf([
      [0, -500],
      [3000, -1500],
      [3000, -2000],
      [0, -2000],
    ]),
    0,
    3000,
  );
  const up = elevation("up");

  it("a moving corner sweeping past a still crossing behind it, outside its ring: the order changes at 500", () => {
    // Below 500 FLIGHT's corner is short of u = 1500, and H (nearer left of the crossing) then G show beside it;
    // at 500 it reaches 1500, and above it only G shows beside it.
    expect(cellsIn([FLIGHT, G, H], up)).toEqual([
      "0-500: f[0,750]->[0,1500] h[750,1500]->[1500,1500] g[1500,3000]->[1500,3000]",
      "500-1500: f[0,1500]->[0,3000] g[1500,3000]->[3000,3000]",
      "1500-2000: f[0,3000]",
      "2000-3000: h[0,1500] g[1500,3000]",
    ]);
    expect(wrongIn([FLIGHT, G, H], up).wrong).toEqual([]);
    // Without the split (as the envelope was before it looked at still crossings): one band to 1500, FLIGHT's corner
    // taken straight across H's and G's faces. G there runs from depth 1250 at u = 750 to 500 at 3000.
    const bands = bandsOf(rawEnvelope([FLIGHT, G, H], up));
    const f = {
      u0: 0,
      u1: 750 * MM,
      cut: false,
      cls: "structure" as const,
      key: "L0/wall:f",
      d0: -1000 * MM,
      d1: -1000 * MM,
    };
    const g = { ...f, u0: 750 * MM, u1: 3000 * MM, key: "L0/wall:g", d0: 1250 * MM, d1: 500 * MM };
    const without = [
      {
        z0: 0,
        z1: 1500 * MM,
        cells: [
          { ...f, top: { u0: 0, u1: 3000 * MM, d0: -1000 * MM, d1: -1000 * MM } },
          { ...g, top: { u0: 3000 * MM, u1: 3000 * MM, d0: 500 * MM, d1: 500 * MM } },
        ],
      },
      ...bands.filter((b) => b.z0 >= 1500 * MM),
    ];
    expect(wrongIn([FLIGHT, G, H], up, without).wrong.length).toBeGreaterThan(0);
  });

  it("finds H's and G's crossing missed in a band that moves", () => {
    expect(
      wrongIn([FLIGHT, G, H], up, FAULTS.leaningCrossingMissed(bandsOf(rawEnvelope([FLIGHT, G, H], up)))).wrong.length,
    ).toBeGreaterThan(0);
  });

  it("a still crossing outside every moving solid's sweep: no split, and right", () => {
    // The same two, 3500 further along x: they cross at (5000, -1000), and FLIGHT sweeps 0 to 3000.
    const far = [
      solid(
        "g",
        ringOf([
          [3500, -1500],
          [6500, -500],
          [6500, -2000],
          [3500, -2000],
        ]),
        0,
        3000,
      ),
      solid(
        "h",
        ringOf([
          [3500, -500],
          [6500, -1500],
          [6500, -2000],
          [3500, -2000],
        ]),
        0,
        3000,
      ),
    ];
    expect(cellsIn([FLIGHT, ...far], up)).toEqual([
      "0-1500: f[0,750]->[0,3000] h[3500,5000]->[3500,5000] g[5000,6500]->[5000,6500]",
      "1500-2000: f[0,3000] h[3500,5000] g[5000,6500]",
      "2000-3000: h[3500,5000] g[5000,6500]",
    ]);
    expect(wrongIn([FLIGHT, ...far], up).wrong).toEqual([]);
  });

  it("a still face crossing the moving solid's own side, on its ring: the corner meets the face's line", () => {
    // G's near face (1000, 500)-(2000, 1500) crosses FLIGHT's near side y = 1000 at x = 1500. In a band that moves
    // that side moves too, so this is no still crossing: FLIGHT's corner reaches G's line there at 500.
    const on = [
      FLIGHT,
      solid(
        "g",
        ringOf([
          [1000, 500],
          [2000, 1500],
          [2500, 1500],
          [2500, 500],
        ]),
        0,
        1000,
      ),
    ];
    expect(cellsIn(on, up)).toEqual([
      "0-166.667: f[0,750]->[0,1000] g[1000,2000]->[1000,2000] g[2000,2500]->[2000,2500]",
      "166.667-500: f[0,1000]->[0,1500] g[1000,2000]->[1500,2000] g[2000,2500]->[2000,2500]",
      "500-833.333: f[0,1500]->[0,1500] g[1500,2000]->[1500,2000] g[2000,2500]->[2000,2500]",
      "833.333-1000: f[0,1500]->[0,1500] g[1500,2000]->[1500,2000] g[2000,2500]->[2000,2500]",
      "1000-1500: f[0,2250]->[0,3000]",
      "1500-2000: f[0,3000]",
    ]);
    expect(wrongIn(on, up).wrong).toEqual([]);
  });

  it("a moving face passing two still faces' crossing under it: split where its foot is at the crossing", () => {
    // F (x 500 to 1500, y 0 to 2000) has a foot = y. G's near face runs (0, 1000)-(2000, 0), H's (0, 0)-(2000,
    // 2000): they cross at (666.667, 666.667), inside F's ring, so F's soffit passes the crossing at 666.667.
    const F = solid("f", box(500, 0, 1500, 2000), 0, 3000, plane([0, 0], [0, 2000], 0, 2000));
    const scene = [
      F,
      solid(
        "g",
        ringOf([
          [0, 0],
          [2000, 0],
          [0, 1000],
        ]),
        0,
        3000,
      ),
      solid(
        "h",
        ringOf([
          [0, 0],
          [2000, 0],
          [2000, 2000],
        ]),
        0,
        3000,
      ),
    ];
    const bands = bandsOf(rawEnvelope(scene, up));
    const heights = bands.map((b) => b.z0 / MM);
    expect(heights).toContain(666.667);
    const got = wrongIn(scene, up);
    expect(got.wrong).toEqual([]);
    // Points were aimed beside the lines where F's sloping soffit meets G's and H's faces.
    expect(got.meets).toBeGreaterThan(0);
    // Without the split: the band below 666.667 (G and H, meeting at their crossing, F behind both) runs on to 750,
    // as one solved under the crossing would. F, which shows above the crossing, is then missing, and it is found.
    const at = bands.findIndex((b) => b.z1 === 666_667);
    const below = bands[at] as Band;
    const upper = bands[at + 1] as Band;
    const without = [...bands.slice(0, at), { ...below, z1: upper.z1 }, ...bands.slice(at + 2)];
    expect(below.cells.map((c) => c.key)).toEqual(["L0/wall:g", "L0/wall:h"]);
    expect(wrongIn(scene, up, without).wrong.length).toBeGreaterThan(0);
  });
});

describe("a foot's conditions", () => {
  const winder = L_STAIR[1] as Solid & { foot: Extract<Foot, { kind: "fan" }> };
  it("the hand-made solids keep them", () => {
    for (const s of [FLIGHT, ODD, ...L_STAIR]) expect(footFault(s)).toBeUndefined();
    expect(footFault(FRONT)).toBeUndefined();
  });

  it("says which one a solid breaks, and never throws", () => {
    const fan = (f: Partial<Extract<Foot, { kind: "fan" }>>): Solid => ({ ...winder, foot: { ...winder.foot, ...f } });
    expect(footFault({ ...FLIGHT, foot: plane([0, 0], [0, 0], 0, 1000) })).toBe("a plane foot whose from is its to");
    expect(footFault(fan({ from: winder.foot.apex }))).toBe("a fan foot whose from or to is its apex");
    expect(footFault(fan({ from: [1000 * MM, 1000 * MM] }))).toBe("a fan of 180° or more, or of none");
    expect(footFault(fan({ apex: [2000 * MM, 1100 * MM] }))).toBe("a fan whose apex is not a corner of its ring");
    expect(footFault(fan({ to: [3000 * MM, 0] }))).toBe("a ring that leaves its fan's wedge");
    expect(footFault(fan({ z0: Number.NaN }))).toBe("a number that is not finite");
    expect(footFault({ ...FLIGHT, rings: [box(0, 0, 3000, 1000), box(100, 100, 200, 200)] })).toBe("a ring with holes");
    const notch = ringOf([
      [0, 0],
      [3000, 0],
      [3000, 1000],
      [1500, 500],
      [0, 1000],
    ]);
    expect(footFault({ ...FLIGHT, rings: [notch] })).toBe("a ring that is not convex");
    // A star turns the same way at every corner, but goes round twice: its edges run right and left along x four
    // times (59, -154, 190, -154, 59), where a ring that goes round once does so twice.
    const star = ringOf([
      [0, 100],
      [59, -81],
      [-95, 31],
      [95, 31],
      [-59, -81],
    ]);
    expect(footFault({ ...FLIGHT, rings: [star] })).toBe("a ring that is not convex");
    // The same five corners taken in order round the ring are convex.
    const pentagon = ringOf([
      [0, 100],
      [95, 31],
      [59, -81],
      [-59, -81],
      [-95, 31],
    ]);
    expect(footFault({ ...FLIGHT, rings: [pentagon] })).toBeUndefined();
    // A corner that turns back on itself (a spike along one line) is not convex either.
    const spike = ringOf([
      [0, 0],
      [3000, 0],
      [1500, 0],
      [1500, 1000],
    ]);
    expect(footFault({ ...FLIGHT, rings: [spike] })).toBe("a ring that is not convex");
  });

  it("a solid that breaks one is not drawn", () => {
    const bad = { ...FLIGHT, foot: plane([0, 0], [0, 0], 0, 1000) };
    for (const v of viewsAt(1800, 500)) {
      expect(JSON.stringify(bandsOf(rawEnvelope([bad, BACK], v)))).toBe(
        JSON.stringify(bandsOf(rawEnvelope([BACK], v))),
      );
      expect(JSON.stringify(linesOf(rawEnvelope([bad, BACK], v)))).toBe(
        JSON.stringify(linesOf(rawEnvelope([BACK], v))),
      );
    }
  });

  it("a stair with one part that breaks one is not drawn at all, and the view says which and why", () => {
    // Two treads of stair "s", one with a foot whose from is its to: neither is drawn, beside BACK, in any view. The
    // stair is named by its first node key (here both are walls, so a's) and the first reason.
    const a = solid("a", box(0, 0, 1500, 1000), 0, 1000, plane([0, 0], [3000, 0], -500, 1500, "s"));
    const b = solid("b", box(1500, 0, 3000, 1000), 0, 2000, plane([0, 0], [0, 0], -500, 1500, "s"));
    for (const v of viewsAt(1800, 500)) {
      const raw = rawEnvelope([a, b, BACK], v);
      expect(JSON.stringify(bandsOf(raw))).toBe(JSON.stringify(bandsOf(rawEnvelope([BACK], v))));
      expect(raw.left).toEqual([
        { stair: "s", key: "L0/wall:a", level: 0, kind: "wall", id: "a", why: "a plane foot whose from is its to" },
      ]);
    }
  });
});

describe("footed solids that overlap (`Foot`)", () => {
  // Of one stair: a box rising 0 to 1500 along x, and one inside it falling 1500 to 0. Their soffits cross in a band
  // both move in, where no split is looked for: the order there would be wrong, so neither is drawn.
  const rising = solid("r", box(0, 0, 3000, 1000), 0, 3000, plane([0, 0], [3000, 0], 0, 1500, "s"));
  const falling = solid("f", box(1000, 0, 2000, 1000), 0, 3000, plane([1000, 0], [2000, 0], 1500, 0, "s"));
  const OVERLAP = "a sloping part that overlaps another";

  it("are left out, both, whatever stair, in any order, and the view says why", () => {
    for (const scene of [
      [rising, falling, BACK],
      [BACK, falling, rising],
    ])
      for (const v of viewsAt(1500, 500)) {
        const raw = rawEnvelope(scene, v);
        expect(JSON.stringify(bandsOf(raw))).toBe(JSON.stringify(bandsOf(rawEnvelope([BACK], v))));
        expect(raw.left?.map((l) => [l.stair, l.why])).toEqual([["s", OVERLAP]]);
      }
    // Of two stairs, or of none: both are left out, each its own, in the order of their first node keys.
    const other = { ...falling, foot: { ...(falling.foot as Foot), stair: "t" } };
    expect(rawEnvelope([rising, other], elevation("up")).left?.map((l) => [l.stair, l.id, l.why])).toEqual([
      ["t", "f", OVERLAP],
      ["s", "r", OVERLAP],
    ]);
    const none = [rising, falling].map((s) => ({ ...s, foot: { ...(s.foot as Foot), stair: undefined } }));
    expect(rawEnvelope(none, elevation("up")).left?.map((l) => [l.stair, l.id, l.why])).toEqual([
      [undefined, "f", OVERLAP],
      [undefined, "r", OVERLAP],
    ]);
  });

  it("but not where they only share a side, or move at different heights", () => {
    // FLIGHT's two halves share the side x = 1500; the falling box raised above where the rising one moves.
    const halves = [
      solid("a", box(0, 0, 1500, 1000), 0, 2000, plane([0, 0], [3000, 0], -500, 1500, "s")),
      solid("b", box(1500, 0, 3000, 1000), 0, 2000, plane([0, 0], [3000, 0], -500, 1500, "s")),
    ];
    expect(rawEnvelope(halves, elevation("up")).left).toEqual([]);
    const high = solid("f", box(1000, 0, 2000, 1000), 0, 6000, plane([1000, 0], [2000, 0], 4500, 3000, "s"));
    expect(rawEnvelope([rising, high], elevation("up")).left).toEqual([]);
  });

  it("§ 9.4's fold is none: the lower soffit runs one going on under the landing, as a solid of its own below it", () => {
    // A flight of 4 treads of 250 mm rising 200 mm each (soffit one 150 mm waist under the steps' inner corners), a
    // landing 1000 deep on top of the fifth riser (1000), as thick as the waist, and under it the fold: the flight's
    // soffit going on one going, 1000 to 1250 along x, up to the landing's underside (850) and no higher. The fold
    // shares only its side x = 1000 with the last tread, and only its top with the landing, which does not move.
    const soffit = plane([0, 0], [1000, 0], -150, 650, "s");
    const treads = [0, 1, 2, 3].map((t) =>
      solid(`t${t}`, box(t * 250, 0, t * 250 + 250, 1000), 0, 200 * (t + 1), soffit),
    );
    const landing = solid("l", box(1000, 0, 2000, 1000), 850, 1000, plane([1000, 0], [2000, 0], 850, 850, "s"));
    const fold = solid("d", box(1000, 0, 1250, 1000), 0, 850, soffit);
    expect(footHeight(soffit, [1250 * MM, 0])).toBe(850 * MM);
    const stair = [...treads, landing, fold];
    for (const v of viewsAt(1125, 500)) expect(rawEnvelope(stair, v).left).toEqual([]);
    // Were the landing to slope too, a fold run on further, up through it, would overlap it where both move: left out.
    const tall = solid("d", box(1000, 0, 1500, 1000), 0, 1000, soffit);
    const movingLanding = { ...landing, foot: plane([1000, 0], [2000, 0], 850, 900, "s") };
    expect(rawEnvelope([...treads, movingLanding, tall], elevation("up")).left?.map((l) => l.why)).toEqual([OVERLAP]);
  });

  it("is checked before anything else, and charged step by step before it is taken", () => {
    // 200 footed boxes over one another in plan, all moving at once: the check reads their feet (2 x 5 steps each)
    // and asks every pair, 1 step, and as their boxes overlap, (4 + 4)² more: 2,000 + 19,900 x 65 in all.
    const many = Array.from({ length: 200 }, (_, i) =>
      solid(`m${i}`, box(0, 0, 3000, 1000), 0, 4000, plane([0, 0], [3000, 0], i, 2000 + i)),
    );
    const up = elevation("up");
    const all = { work: 0 };
    expect(footedLooks(many, up, Number.POSITIVE_INFINITY, all)).toBe(2_000 + 19_900 * 65);
    expect(all.work).toBe(2_000 + 19_900 * 65);
    // Under a limit it stops before the step that would pass it.
    const some = { work: 0 };
    expect(footedLooks(many, up, 100_000, some)).toBeGreaterThan(100_000);
    expect(some.work).toBeLessThanOrEqual(100_000);
    const none = { work: 0 };
    expect(footedLooks(many, up, 1_500, none)).toBeGreaterThan(1_500);
    expect(none.work).toBe(0);
    expect(rawEnvelope(many, up).left).toHaveLength(200);
  });
});

describe("a fan between its readings (§ 9.3)", () => {
  const winder: Solid = { ...(L_STAIR[1] as Solid), kind: "stair", id: "l", key: "L0/stair:l" };
  const fan = winder.foot as Extract<Foot, { kind: "fan" }>;
  const reflect = ([x, y]: Pt): Pt => [5000 * MM - x, y];
  const reflected: Solid = {
    ...winder,
    rings: winder.rings.map((r) => r.map(reflect)),
    foot: { ...fan, apex: reflect(fan.apex), from: reflect(fan.from), to: reflect(fan.to) },
  };
  const hands = [
    { look: "left", tread: winder },
    { look: "right", tread: reflected },
  ] as const;

  it.each(hands)("looking up, flight from the $look: finds a raised or filled soffit", ({ tread }) => {
    // At y = 500 the entire width is cut from z = 1733 1/3 up. Lose just that strip
    // up to the next reading. The 8 by 8 scatter includes z = 1740 (top 1920):
    // at x = 2062.5 the true soffit is at 1622 2/9, well outside the allowance.
    const solids = [{ ...tread, z1: 1920 * MM }];
    const v = section("up", 500);
    const bands = bandsOf(rawEnvelope(solids, v));
    const rays = (bs: Band[]) => checkSolids(solids, v, bs, 0).aimed;
    const clean = rays(bands);
    expect(clean.wrong).toEqual([]);
    expect(rays(bands.filter((b) => b.z0 !== 1_733_333)).wrong.length).toBeGreaterThan(0);
    // Giving the whole bottom band to the stair must buy it no extra forgiveness.
    const full = (bands[bands.length - 1] as Band).cells;
    const filled = bands.map((b) => (b.z0 === 1600 * MM ? { ...b, cells: full } : b));
    expect(rays(filled).between).toBe(clean.between);
    expect(rays(filled).wrong.length).toBeGreaterThan(0);
  });

  it.each(hands)("looking $look under the fan: sees this stair at the height of its soffit", ({ look, tread }) => {
    // At z = 1675, y = 937.5 the soffit is at 1777 7/9 on the plane and 1600 at the back.
    // Neither end is within 35 mm. The ray meets the underside in between, in both hands.
    const solids = [{ ...tread, z1: 2000 * MM }];
    const v = section(look, 2500);
    const bands = bandsOf(rawEnvelope(solids, v));
    const rays = (bs: Band[]) => checkSolids(solids, v, bs, 0).aimed;
    const clean = rays(bands);
    expect(clean.wrong).toEqual([]);
    const strip = (b: Band) => b.z0 === 1_666_667 && b.z1 === 1_700_000;
    const full = (bands[bands.length - 1] as Band).cells;
    const change = (f: (c: Cell) => Cell) =>
      bands.map((b) => (strip(b) ? { ...b, cells: b.cells.map((c) => (c.cut ? c : f(c))) } : b));
    const shallow = { d0: MM, d1: MM };
    const faults = {
      dropped: bands.filter((b) => !strip(b)),
      filled: bands.map((b) => (strip(b) ? { ...b, cells: full } : b)),
      other: change((c) => ({ ...c, key: "L0/stair:other" })),
      depth: change((c) => ({ ...c, ...shallow, ...(c.top ? { top: { ...c.top, ...shallow } } : {}) })),
    };
    for (const [name, bad] of Object.entries(faults)) {
      const got = rays(bad);
      expect(got.between, name).toBe(clean.between);
      expect(got.wrong.length, name).toBeGreaterThan(0);
    }
  });

  it("still checks the cut where a wall crosses the fan on the plane", () => {
    // At x = 2312.5, z = 1675 the true fan is at 1676.923. The chord cuts the stair
    // here, so its key can win over the wall. A third key cannot.
    const solids = [{ ...winder, z1: 2000 * MM }, solid("w", box(1900, 400, 3100, 600), 0, 3000)];
    const v = section("up", 500);
    const bands = bandsOf(rawEnvelope(solids, v));
    const rays = (bs: Band[]) => checkSolids(solids, v, bs, 0).aimed;
    const clean = rays(bands);
    expect(clean.wrong).toEqual([]);
    expect(clean.between).toBe(0);
    const wrong = bands.map((b) =>
      b.z0 === 1650 * MM
        ? { ...b, cells: b.cells.map((c) => (c.key === winder.key ? { ...c, key: "L0/stair:other" } : c)) }
        : b,
    );
    expect(rays(wrong).wrong.length).toBeGreaterThan(0);
  });

  it.each(hands)(
    "looking $look near the visible back end: refuses a cut, and a soffit drawn at a wrong depth",
    ({ look, tread }) => {
      // At z = 1625 the ray passes 25 mm over the soffit's back end (1600), so the check cannot tell it from what is
      // behind. On the plane, where the faults draw it, the soffit is up to 173 mm higher (y = 937.5).
      const solids = [{ ...tread, z1: 2000 * MM }];
      const v = section(look, 2500);
      const bands = bandsOf(rawEnvelope(solids, v));
      const rays = (bs: Band[]) => checkSolids(solids, v, bs, 0).aimed;
      const clean = rays(bands);
      expect(clean.wrong).toEqual([]);
      expect(clean.between).toBeGreaterThan(0);
      const full = (bands[bands.length - 1] as Band).cells;
      const change = (cells: (b: Band) => readonly Cell[]) =>
        bands.map((b) => (b.z0 === 1600 * MM ? { ...b, cells: [...cells(b)] } : b));
      const at = (d: number) => (c: Cell) => ({
        ...c,
        d0: d,
        d1: d,
        ...(c.top ? { top: { ...c.top, d0: d, d1: d } } : {}),
      });
      for (const [name, bad] of Object.entries({
        filled: change(() => full),
        "on the plane": change((b) => b.cells.map(at(MM))),
        "20 mm behind it": change((b) => b.cells.map(at(20 * MM))),
      })) {
        const got = rays(bad);
        expect(got.between, name).toBe(clean.between);
        // The scatter's row between the readings 1600 and 1650, not the points on a reading, which any fault turns red.
        expect(got.wrong.filter((w) => w.includes(", 1625000.75)")).length, name).toBeGreaterThan(0);
      }
    },
  );

  it("a door, a window or a fence cut just under the fan is cut as itself, and as nothing else", () => {
    // At x = 2187.5, y = 500 the soffit is at 1654.5: z = 1625 is in the open under it, inside the other solid.
    for (const kind of ["door", "window", "fence"] as const) {
      const key = `L0/${kind}:d`;
      const under: Solid = { ...solid("d", box(1900, 400, 3100, 600), 0, 3000), kind, key };
      const solids = [{ ...winder, z1: 2000 * MM }, under];
      const v = section("up", 500);
      const bands = bandsOf(rawEnvelope(solids, v));
      const rays = (bs: Band[]) => checkSolids(solids, v, bs, 0).aimed;
      expect(rays(bands).wrong, kind).toEqual([]);
      const other = bands.map((b) => ({
        ...b,
        cells: b.cells.map((c) => (c.key === key ? { ...c, key: `L0/${kind}:other` } : c)),
      }));
      expect(rays(other).wrong.filter((w) => w.includes("(2187500.5, 1625000.75)")).length, kind).toBeGreaterThan(0);
    }
  });

  it("two fans on one sight line: the nearer one decides, in either order of the list", () => {
    const near: Solid = { ...winder, z1: 2000 * MM };
    // One metre further along the view and 50 mm lower.
    const back = ([x, y]: Pt): Pt => [x, y - 1000 * MM];
    const far: Solid = {
      ...near,
      id: "f",
      key: "L0/stair:f",
      rings: near.rings.map((r) => r.map(back)),
      foot: {
        ...fan,
        apex: back(fan.apex),
        from: back(fan.from),
        to: back(fan.to),
        z0: 1550 * MM,
        z1: 1750 * MM,
        stair: "f",
      },
    };
    const v = section("up", 500);
    const bands = bandsOf(rawEnvelope([near, far], v));
    const ask = (solids: Solid[]) => {
      const { uniform, aimed } = checkSolids(solids, v, bands, 300);
      return { wrong: [...uniform.wrong, ...aimed.wrong], between: uniform.between + aimed.between };
    };
    const got = ask([near, far]);
    expect(got.wrong).toEqual([]);
    expect(got.between).toBeGreaterThan(0);
    expect(ask([far, near])).toEqual(got);
  });

  /** Every sloping cut line over the winder in sections every 20 mm across it, both ways. */
  const cuts = () => {
    const out: Array<{ p: (u: number) => Pt; l: ViewLine }> = [];
    for (let k = 10; k < 1000; k += 20)
      for (const [v, p] of [
        [section("up", k), (u: number): Pt => [u, k * MM]],
        [section("right", 2000 + k), (u: number): Pt => [(2000 + k) * MM, u]],
      ] as const)
        for (const l of linesOf(rawEnvelope(L_STAIR, v)))
          if (l.kind === "cut" && l.z0 !== l.z1 && l.u0 !== l.u1 && l.z0 >= 1600 * MM && l.z1 <= 1800 * MM)
            out.push({ p, l });
    return out.filter(({ p, l }) => {
      const [x, y] = p((l.u0 + l.u1) / 2);
      return x > 2000 * MM && y < 1000 * MM;
    });
  };

  it("at a reading the cut is on the fan, within its corners' rounding", () => {
    let worst = 0;
    for (const { p, l } of cuts())
      for (const [u, z] of [
        [l.u0, l.z0],
        [l.u1, l.z1],
      ] as const)
        if ([1600, 1650, 1700, 1750, 1800].some((h) => h * MM === z))
          worst = Math.max(worst, Math.abs(footHeight(fan, p(u)) - z));
    expect(worst).toBeLessThanOrEqual(4);
  });

  it("halfway between readings it is straight, and as far off the fan as this measures, by region", () => {
    // Readings evenly spaced in height bunch where a cut's height along it levels off, so the chord between two is
    // furthest off where a cut runs close along one of the fan's two sides (x = 2000, y = 1000). Measured here:
    // within 100 mm of a side 30.9 mm (10 mm off the first side, 273 mm from the corner); 100 mm or more from both
    // sides (and so from the corner) 8.3 mm (170 mm off it, 380 mm from the corner); 500 mm or more, 5.0 mm. One
    // upper bound a region, a little above it, so it cannot grow unnoticed; none below, since a drawing that comes
    // nearer the fan is no fault.
    const worst = { near: 0, mid: 0, far: 0 };
    for (const { p, l } of cuts())
      for (const s of [0.25, 0.5, 0.75]) {
        const [u, z] = [l.u0 + (l.u1 - l.u0) * s, l.z0 + (l.z1 - l.z0) * s];
        const [x, y] = p(u);
        const off = Math.abs(footHeight(fan, [x, y]) - z) / MM;
        const side = Math.min(Math.abs(x - 2000 * MM), Math.abs(y - 1000 * MM)) / MM;
        if (side < 100) worst.near = Math.max(worst.near, off);
        else worst.mid = Math.max(worst.mid, off);
        if (side >= 500) worst.far = Math.max(worst.far, off);
      }
    expect(worst.near).toBeLessThan(31);
    expect(worst.mid).toBeLessThan(9);
    expect(worst.far).toBeLessThan(5.5);
  });
});

describe("feet at their edge cases", () => {
  const READINGS = [1600, 1650, 1700, 1750, 1800].map((h) => h * MM);
  const atReadings = (solids: readonly Solid[], v: View, heights = READINGS) => {
    const r = checkSolids(solids, v, bandsOf(rawEnvelope(solids, v)), 1000, 1, heights);
    return [...r.uniform.wrong, ...r.aimed.wrong];
  };

  it("a section through the fan's apex along a side of its ring", () => {
    // x = 2000 is the winder's first side, y = 1000 its second. Looking left at x = 2000 at the reading 1600 the
    // winder's section is that side itself, on the plane, of no thickness: cut or seen there is the check's guess.
    expect(atReadings(L_STAIR, section("left", 2000), READINGS.slice(1))).toEqual([]);
    expect(atReadings(L_STAIR, section("right", 2000))).toEqual([]);
    expect(atReadings(L_STAIR, section("up", 1000))).toEqual([]);
    expect(atReadings(L_STAIR, section("down", 1000))).toEqual([]);
    // Looking down at y = 1000, flight 1's side y = 1000 is on the plane: its soffit is cut there, from 0 at x = 0
    // to 1600 at x = 2000 (u = -x).
    expect(linesIn(L_STAIR, section("down", 1000)).filter((l) => l[0] === "c" && sloping(l))).toEqual([
      ["c", 0, 0, -2000, 1600],
    ]);
  });

  it("a fan that falls", () => {
    const fall = [
      { ...(L_STAIR[1] as Solid), foot: { ...((L_STAIR[1] as Solid).foot as Foot), z0: 1800 * MM, z1: 1600 * MM } },
    ];
    for (const v of [elevation("up"), elevation("left"), section("up", 500), section("right", 2500)])
      expect(atReadings(fall, v)).toEqual([]);
    // Cut at y = 500 it comes down from 1800 at x = 2000 to 1666.667 at x = 3000, the rising fan's cut turned over
    // (each line from its lower end).
    expect(linesIn(fall, section("up", 500)).filter((l) => l[0] === "c" && sloping(l))).toEqual([
      ["c", 3000, 1666.667, 2500, 1700],
      ["c", 2500, 1700, 2166.667, 1750],
      ["c", 2166.667, 1750, 2000, 1800],
    ]);
  });

  it("a level foot is the prism above it; a foot above the top leaves nothing", () => {
    const level = solid("f", box(0, 0, 3000, 1000), 0, 2000, plane([0, 0], [3000, 0], 700, 700));
    const prism = solid("f", box(0, 0, 3000, 1000), 700, 2000);
    const above = solid("f", box(0, 0, 3000, 1000), 0, 2000, plane([0, 0], [3000, 0], 2500, 3500));
    for (const v of viewsAt(1800, 500)) {
      expect(JSON.stringify(linesOf(rawEnvelope([level, BACK], v)))).toBe(
        JSON.stringify(linesOf(rawEnvelope([prism, BACK], v))),
      );
      expect(JSON.stringify(linesOf(rawEnvelope([above, BACK], v)))).toBe(
        JSON.stringify(linesOf(rawEnvelope([BACK], v))),
      );
      expect(wrongIn([level, BACK], v).wrong).toEqual([]);
    }
  });
});

describe("the two faults of a foot are two", () => {
  it("on a ring that is not symmetric along the run they draw differently; on FLIGHT they are one", () => {
    // Mirrored along its run, FLIGHT's box is itself and its foot is the same foot reversed: the two faults draw
    // alike there, so the ray check finding both on FLIGHT alone would not show it tells them apart. ODD's slanted
    // side mirrors to the other end, so on ODD they draw differently in every view.
    const draw = (solids: readonly Solid[], v: View) => JSON.stringify(bandsOf(rawEnvelope(solids, v)));
    for (const v of viewsAt(1800, 500)) {
      expect(draw(SOLID_FAULTS.soffitReversed([FLIGHT]), v)).toBe(draw(SOLID_FAULTS.mirroredAlongRun([FLIGHT]), v));
      expect(draw(SOLID_FAULTS.soffitReversed([ODD]), v)).not.toBe(draw(SOLID_FAULTS.mirroredAlongRun([ODD]), v));
    }
  });
});

describe("where a band that moves meets another, a boundary rounded apart draws no jog", () => {
  it("a fan's cut, nearly level, over a door's lining (from haus_winders)", () => {
    // At the split height 1812.940 the fan's cut, which runs 9.4 µm along the view a micrometre up, is read 4 µm
    // past the lining's side: that 4 µm was a level line of its own. Lengths in micrometres.
    const lining: Solid = {
      key: "L-1/door:door_8:lining",
      level: -1,
      kind: "door",
      id: "door_8",
      rings: [
        [
          [4680000, 2360000],
          [4695000, 2360000],
          [4695000, 2415000],
          [4680000, 2415000],
        ],
      ],
      z0: 0,
      z1: 2100000,
    };
    const tread: Solid = {
      key: "L-1/stair:tr",
      level: -1,
      kind: "wall",
      id: "s13",
      rings: [
        [
          [3895000, 1140000],
          [4895000, 725786],
          [4895000, 1140000],
        ],
      ],
      z0: 0,
      z1: 2067059,
      foot: {
        kind: "fan",
        apex: [3895000, 1140000],
        from: [4895000, 725786],
        to: [4895000, 1140000],
        z0: 1769412,
        z1: 1917059,
        stair: "L-1/stair:tr",
      },
    };
    const lines = linesOf(rawEnvelope([lining, tread], { kind: "section", look: "down", at: 920037 }));
    expect(lines.filter((l) => Math.hypot(l.u1 - l.u0, l.z1 - l.z0) <= 10)).toEqual([]);
    expect(lines.map(drawn)).toContainEqual(["o", -4680, 0, -4680, 1812.94]);
  });
  it("a stretch that short in a longer line of its kind is a piece of that line, not a jog", () => {
    // A band that moves (it has a top) whose one solid shows three faces in one plane, 0 to 1000, 1000 to 1005 and
    // 1005 to 2000 µm: along its foot and its top the outline runs over all three. The 5 µm in the middle stands
    // between two pieces of its own line, so it is kept and the three are one; taken out, it cut a 5 µm gap.
    const a: Solid = { key: "L0/wall:a", level: 0, kind: "wall", id: "a", rings: [box(0, 0, 2, 1)], z0: 0, z1: 1000 };
    const face = (u0: number, u1: number): Face => ({ a: [u0, 500], b: [u1, 500], i0: 0, i1: 0, u0, u1, solid: 0 });
    const pieces = [face(0, 1000), face(1000, 1005), face(1005, 2000)].map((f) => ({
      u0: f.u0,
      u1: f.u1,
      solid: 0,
      face: f,
    }));
    const raw: RawEnvelope = {
      solids: [{ s: a, cls: "structure" }],
      bands: [{ z0: 0, z1: 1000, pieces, top: pieces }],
    };
    expect(footedLines(raw).map((l) => [l.kind, l.u0, l.z0, l.u1, l.z1])).toEqual([
      ["outline", 0, 0, 2000, 0],
      ["outline", 0, 0, 0, 1000],
      ["outline", 2000, 0, 2000, 1000],
      ["outline", 0, 1000, 2000, 1000],
    ]);
  });
});
