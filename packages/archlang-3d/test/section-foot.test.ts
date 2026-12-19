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
import { bandsOf, type Look, rawEnvelope, type View, viewLooks } from "../src/section/envelope.js";
import { footedLines, linesOf, type ViewLine } from "../src/section/lines.js";
import { footedBands, footedEnvelope, footedLooks } from "../src/section/sloped.js";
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
 * 1600 + 200·d0/(d0 + d1).
 */
const L_STAIR = [
  solid("a", box(0, 0, 2000, 1000), 0, 4000, plane([0, 0], [2000, 0], 0, 1600)),
  solid("w", box(2000, 0, 3000, 1000), 0, 4000, {
    kind: "fan",
    apex: [2000 * MM, 1000 * MM],
    from: [2000 * MM, 0],
    to: [3000 * MM, 1000 * MM],
    z0: 1600 * MM,
    z1: 1800 * MM,
  }),
  solid("b", box(2000, 1000, 3000, 3000), 0, 4000, plane([2000, 1000], [2000, 3000], 1800, 3400)),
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
    expect(edges(pair("s"))).toEqual([["e", -1000, 1000, -2000, 1500]]);
  });
  it("not of one stair: a line where they meet", () => {
    expect(edges(pair())).toEqual([
      ["e", -1000, 0, -1000, 1000],
      ["e", -1000, 1000, -2000, 1500],
    ]);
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
});

describe("the footed path given prisms alone is the prisms' own", () => {
  // The general code for a footed view, run on solids with no foot, gives the bands, lines and count the prism
  // code gives: every example, the stress plans and haus_winders, eight views each.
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
      if (!r.ok) return;
      const { solids } = collectMesh(r.scene);
      const pts = solids.filter((s) => s.kind !== "outdoor" && s.kind !== "fence").flatMap((s) => s.rings.flat());
      const mid = (k: 0 | 1): number => {
        const v = pts.map((p) => p[k]);
        return Math.round((Math.min(...v) + Math.max(...v)) / 2 / MM);
      };
      for (const v of viewsAt(mid(0), mid(1))) {
        const [old, general] = [rawEnvelope(solids, v), footedEnvelope(solids, v)];
        const was = JSON.stringify([bandsOf(old), linesOf(old)]);
        expect(JSON.stringify([footedBands(general), footedLines(general)]) === was, `${v.kind} ${v.look}`).toBe(true);
        expect(footedLooks(solids, v, Number.POSITIVE_INFINITY)).toBe(viewLooks(solids, v));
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
    expect(svg).toContain('d="M0 0H1V1H0ZM1 2L3 2 4 1 1 1Z"');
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
