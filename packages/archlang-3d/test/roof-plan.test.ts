/**
 * The roof plan's geometry (card DS23, `docs/plans/drawing-set/design/roof-plan.md` §§ 5, 8, 9): issue #1734's plan
 * against § 5's table worked by hand, every plan that declares roof planes against an oracle that shares no code
 * with `src/roofplan/` (`roof-plan-oracle.ts`), the four faults § 9 plants and one for each check the review added,
 * each found, and what each plan shows.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { resolvePlan } from "@chanmeng666/archlang";
import { beforeAll, describe, expect, it } from "vitest";
import { adaptPlan, type Scene3D } from "../src/index.js";
import { type RoofLine, type RoofPlan, roofPlan, roofPlanLooks } from "../src/roofplan/plan.js";
import type { Pt } from "../src/scene3d/types.js";
import { AS_PRINTED, levelFigure, MAX_VIEW_LOOKS } from "../src/section/draw.js";
import { REPO, WORLD } from "./corpus.js";
import { check, FAULTS, type Read, surfacesOf, visibleDetails } from "./roof-plan-oracle.js";

const ROOFS = join(dirname(fileURLToPath(import.meta.url)), "fixtures", "roofs");
const CORE = join(REPO, "test", "fixtures", "roof-planes");
/** Every plan that declares roof planes: the package's roof fixtures and the core's (no shipped example does). */
const PLANS: Readonly<Record<string, string>> = {
  "main-and-wing": join(ROOFS, "main-and-wing.arch"),
  "gable-cottage": join(ROOFS, "gable-cottage.arch"),
  "mono-canopy": join(ROOFS, "mono-canopy.arch"),
  veranda: join(ROOFS, "veranda.arch"),
  "hip-four": join(ROOFS, "hip-four.arch"),
  "hip-point": join(ROOFS, "hip-point.arch"),
  "hip-rotated": join(ROOFS, "hip-rotated.arch"),
  "hip-covered": join(ROOFS, "hip-covered.arch"),
  "hip-wall": join(ROOFS, "hip-wall.arch"),
  "hip-shared": join(ROOFS, "hip-shared.arch"),
  "hip-25": join(ROOFS, "hip-25.arch"),
  "hip-10": join(ROOFS, "hip-10.arch"),
  "gable-attic": join(ROOFS, "gable-attic.arch"),
  parapet: join(ROOFS, "parapet.arch"),
  courtyard: join(ROOFS, "courtyard.arch"),
  "set-back": join(ROOFS, "set-back.arch"),
  "low-wall": join(ROOFS, "low-wall.arch"),
  "roof-on-wall-face": join(ROOFS, "roof-on-wall-face.arch"),
  "flush-pair": join(ROOFS, "flush-pair.arch"),
  "entry-canopy": join(CORE, "entry-canopy.arch"),
  "gable-room": join(CORE, "gable-room.arch"),
  "measured-living-room": join(CORE, "measured-living-room.arch"),
};
const NAMES = Object.keys(PLANS).map((n) => [n] as const);
const source = (name: string): string => readFileSync(PLANS[name] as string, "utf8");
function sceneOf(src: string): Scene3D {
  const r = adaptPlan(src, { world: WORLD });
  if (!r.ok) throw new Error(r.refusal.code);
  return r.scene;
}
function planOf(scene: Scene3D): RoofPlan {
  const rp = roofPlan(scene);
  if ("invalidJoin" in rp) throw new Error(rp.message);
  if ("tooLarge" in rp) throw new Error(`refused at ${rp.looks} looks`);
  return rp;
}
interface Built {
  src: string;
  scene: Scene3D;
  rp: RoofPlan;
}
const builtOnce = new Map<string, Built>();
/** A plan resolved, adapted and worked out once for the whole file. */
const built = (name: string): Built => {
  const had = builtOnce.get(name);
  if (had) return had;
  const src = source(name);
  const scene = sceneOf(src);
  const b = { src, scene, rp: planOf(scene) };
  builtOnce.set(name, b);
  return b;
};
beforeAll(() => {
  for (const name of Object.keys(PLANS)) built(name);
}, 60_000);
const MM = 1000;
const deg = (d: number): number => (d * Math.PI) / 180;
const span = (l: { a: number[]; b: number[] }, k: 0 | 1): [number, number] =>
  [l.a[k] as number, l.b[k] as number].sort((x, y) => x - y) as [number, number];
const ref = (level: number, roof: number, id: string) => ({ level, roof, id });
/** The plan written with its two `roof` lines (the first two) the other way round. */
function swapRoofs(src: string): string {
  const [one, two] = src.split("\n").filter((l) => l.trim().startsWith("roof "));
  const out = src
    .replace(one as string, "\u0000")
    .replace(two as string, one as string)
    .replace("\u0000", two as string);
  expect(out).not.toBe(src);
  return out;
}
/** #1734's plan with the wing's eaves at 3200: its ridge, 4295.6, passes the main one, so the core joins nothing. */
const higherWing = (): string => {
  const out = source("main-and-wing").replace("eaves 2550", "eaves 3200");
  expect(out).not.toBe(source("main-and-wing"));
  return out;
};
/** Every drawn roof line as where it lies, either way round, and its heights: what it is, not whose. */
const geometry = (p: RoofPlan): string[] =>
  p.lines
    .map((l) => {
      const ends = [`${l.a} ${l.za}`, `${l.b} ${l.zb}`].sort();
      return `${l.kind} ${ends.join(" ")}`;
    })
    .sort();

describe("#1734's main gable with a wing: § 5's table by hand", () => {
  // The wall rings' centrelines and thicknesses are the plan's; the outer wall face is half a wall out.
  const HALF = 420 / 2;
  const main = { x0: 0 - HALF, x1: 11500 + HALF, y0: 4400 - HALF, y1: 11940 + HALF, over: 400 };
  const wing = { x0: 5900 - HALF, x1: 11500 + HALF, y0: 0 - HALF, y1: 4400 + HALF, over: 350 };
  const ridgeY = (main.y0 + main.y1) / 2;
  const ridgeZ = 1250 + Math.tan(deg(37)) * (ridgeY - main.y0);
  const wingX = (wing.x0 + wing.x1) / 2;
  const wingZ = 2550 + Math.tan(deg(20)) * (wingX - wing.x0);
  let rp: RoofPlan;
  beforeAll(() => {
    rp = built("main-and-wing").rp;
  }, 60_000);
  const lines = (id: string, kind: RoofLine["kind"]): RoofLine[] =>
    rp.lines.filter((l) => l.roof.id === id && l.kind === kind);

  it("works the table's numbers out as § 5 does", () => {
    expect([main.y0, main.y1, ridgeY]).toEqual([4190, 12150, 8170]);
    expect(ridgeZ).toBeCloseTo(4249.145, 3);
    expect([wing.x0, wing.x1, wingX]).toEqual([5690, 11710, 8700]);
    expect(wingZ).toBeCloseTo(3645.55, 2);
  });

  it("the main ridge: y 8170 from x −610 to 12110, at +4.249", () => {
    const [r] = lines("roof_1", "ridge");
    expect(lines("roof_1", "ridge")).toHaveLength(1);
    expect(span(r as RoofLine, 0)).toEqual([(main.x0 - main.over) * MM, (main.x1 + main.over) * MM]);
    expect([r?.a[1], r?.b[1]]).toEqual([ridgeY * MM, ridgeY * MM]);
    for (const z of [r?.za, r?.zb]) expect(Math.abs((z as number) - ridgeZ * MM)).toBeLessThanOrEqual(1);
    expect(levelFigure(r?.za as number, AS_PRINTED)).toBe("+4.249");
    expect(rp.marks.find((m) => m.kind === "ridge" && m.roof?.id === "roof_1")?.z).toBe(r?.za);
  });

  // The valleys, by hand: where the main slope reaches the wing's height at its eaves' edge and at its ridge.
  const wingEdge = 2550 - Math.tan(deg(20)) * wing.over;
  const footY = main.y0 + (wingEdge - 1250) / Math.tan(deg(37));
  const headY = main.y0 + (wingZ - 1250) / Math.tan(deg(37));

  // Was y −560 to 4960, the wing's own outline (RM9.314).
  it("the wing's ridge: x 8700 from y −560 to the head of the valleys, 7369.0, at +3.646", () => {
    const [r] = lines("roof_2", "ridge");
    expect(lines("roof_2", "ridge")).toHaveLength(1);
    expect([r?.a[0], r?.b[0]]).toEqual([wingX * MM, wingX * MM]);
    const [from, to] = span(r as RoofLine, 1);
    expect(from).toBe((wing.y0 - wing.over) * MM);
    expect(headY).toBeCloseTo(7369.0, 1);
    expect(Math.abs(to - headY * MM)).toBeLessThanOrEqual(1);
    for (const z of [r?.za, r?.zb]) expect(Math.abs((z as number) - wingZ * MM)).toBeLessThanOrEqual(1);
    expect(levelFigure(r?.za as number, AS_PRINTED)).toBe("+3.646");
  });

  it("four eaves at the outer wall face: +1.250 twice, +2.550 twice", () => {
    const eaves = rp.marks.filter((m) => m.kind === "eaves");
    expect(eaves.map((m) => [m.roof?.id, levelFigure(m.z, AS_PRINTED), m.source])).toEqual([
      ["roof_1", "+1.250", "wall-face"],
      ["roof_1", "+1.250", "wall-face"],
      ["roof_2", "+2.550", "wall-face"],
      ["roof_2", "+2.550", "wall-face"],
    ]);
    // On the outer wall face (the main's north and south, the wing's west and east), not the overhang's edge.
    expect(eaves.map((m) => m.at)).toEqual([
      [2565 * MM, main.y0 * MM],
      [5750 * MM, main.y1 * MM],
      [wing.x0 * MM, 2200 * MM],
      [wing.x1 * MM, 2200 * MM],
    ]);
  });

  it("the main roof's north eaves are seen only outside the wing: x −610 to 5340 and 12060 to 12110", () => {
    const north = lines("roof_1", "eave").filter((l) => l.a[1] === (main.y0 - main.over) * MM);
    expect(north.map((l) => span(l, 0))).toEqual([
      [(main.x0 - main.over) * MM, (wing.x0 - wing.over) * MM],
      [(wing.x1 + wing.over) * MM, (main.x1 + main.over) * MM],
    ]);
    expect([wing.x0 - wing.over, wing.x1 + wing.over]).toEqual([5340, 12060]);
  });

  // Was one meeting, not declared, with the wing ending at its own outline in seven lines (RM9.314).
  it("the two roofs meet in two valleys, each drawn once, and nothing is left undeclared", () => {
    expect(rp.meetings).toEqual([]);
    expect(footY).toBeCloseTo(5746.1, 1);
    const valleys = rp.lines.filter((l) => l.kind === "valley");
    expect(valleys).toHaveLength(2);
    const foot = (x: number): string => `${x * MM},${Math.round(footY * MM)}`;
    const head = `${wingX * MM},${Math.round(headY * MM)}`;
    expect(valleys.map((l) => [String(l.a), String(l.b)].sort().join(" ")).sort()).toEqual(
      [foot(wing.x0 - wing.over), foot(wing.x1 + wing.over)].map((f) => [f, head].sort().join(" ")).sort(),
    );
    for (const l of valleys)
      expect([l.za, l.zb].sort((a, b) => a - b).map((z) => z / MM)).toEqual([
        expect.closeTo(wingEdge, 2),
        expect.closeTo(wingZ, 2),
      ]);
    // The wing's eaves run on to the valleys' feet; its own line, not the main roof's end under it, is drawn there.
    expect(lines("roof_2", "eave").map((l) => span(l, 1))).toEqual([
      [(wing.y0 - wing.over) * MM, Math.round(footY * MM)],
      [(wing.y0 - wing.over) * MM, Math.round(footY * MM)],
    ]);
    // Its two eaves, two verges and ridge.
    expect(rp.lines.filter((l) => l.roof.id === "roof_2")).toHaveLength(5);
  });

  it("a wing as high as the main roof is not joined: the higher is drawn, and the meeting is not declared", () => {
    const apart = planOf(sceneOf(higherWing()));
    expect(apart.lines.filter((l) => l.kind === "valley")).toEqual([]);
    // Over the overlap (y 3790..4960) the main roof rises from its overhang's edge; the wing's lowest is its eaves' edge.
    const mainTop = 1250 + Math.tan(deg(37)) * (wing.y1 + wing.over - main.y0);
    expect(mainTop).toBeLessThan(3200 - Math.tan(deg(20)) * wing.over);
    expect(apart.meetings).toEqual([
      {
        roofs: [ref(2, 0, "roof_1"), ref(2, 1, "roof_2")],
        box: [5340 * MM, 3790 * MM, 12060 * MM, 4960 * MM],
        above: "second",
      },
    ]);
    expect(apart.lines.filter((l) => l.roof.id === "roof_2")).toHaveLength(7);
  });

  it("pitches 37.0° and 20.0°, from the planes", () => {
    expect(rp.faces.map((f) => [f.roof.id, f.pitch])).toEqual([
      ["roof_1", 37],
      ["roof_1", 37],
      ["roof_2", 20],
      ["roof_2", 20],
    ]);
  });

  it("mirrored in x, every output mirrors to the micrometre", () => {
    // Negate every plan x of the Scene3D the roof plan reads; the roof plan's every x comes back negated.
    const flip = (v: unknown): unknown =>
      Array.isArray(v)
        ? v.length === 2 && v.every((n) => typeof n === "number")
          ? [-(v[0] as number), v[1]]
          : v.map(flip)
        : v && typeof v === "object"
          ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, flip(x)]))
          : v;
    const { scene } = built("main-and-wing");
    const mirrored = planOf({ ...scene, levels: flip(scene.levels) as Scene3D["levels"] });
    const back = (v: unknown, key = ""): unknown => {
      if (key === "box") {
        const [x0, y0, x1, y1] = v as number[];
        return [-(x1 as number), y0, -(x0 as number), y1];
      }
      if (["a", "b", "at", "head", "tail", "up"].includes(key))
        return [-((v as number[])[0] as number), (v as number[])[1]];
      if (Array.isArray(v)) return v.map((x) => back(x));
      if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, back(x, k)]));
      return v;
    };
    expect(rp.lines.some((l) => l.a[0] < 0)).toBe(true);
    expect(JSON.stringify(mirrored)).toBe(JSON.stringify(back(rp)));
  });
});

describe("a roof seen from above is never hidden (the review of the first step)", () => {
  it("parapet: every edge is the wall's inner face, drawn once by the wall's top; the roof seen up to it", () => {
    const { rp } = built("parapet");
    // The wall: centreline 0..8000 × 0..6000, 200 thick, its top at 3600; its faces 100 out and 100 in. The roof
    // rises left at 3° from its eaves (x 7900, +3.000) to its high side (x 100).
    const high = 3000 + Math.tan(deg(3)) * (7900 - 100);
    expect(Math.round(high * MM)).toBe(3_408_781);
    expect(rp.hidden).toEqual([]);
    expect(rp.lines).toEqual([]);
    expect(rp.wallTops.map((t) => [t.a, t.b])).toEqual([
      [
        [-100 * MM, -100 * MM],
        [8100 * MM, -100 * MM],
      ],
      [
        [8100 * MM, -100 * MM],
        [8100 * MM, 6100 * MM],
      ],
      [
        [8100 * MM, 6100 * MM],
        [-100 * MM, 6100 * MM],
      ],
      [
        [-100 * MM, 6100 * MM],
        [-100 * MM, -100 * MM],
      ],
      [
        [100 * MM, 100 * MM],
        [100 * MM, 5900 * MM],
      ],
      [
        [100 * MM, 5900 * MM],
        [7900 * MM, 5900 * MM],
      ],
      [
        [7900 * MM, 5900 * MM],
        [7900 * MM, 100 * MM],
      ],
      [
        [7900 * MM, 100 * MM],
        [100 * MM, 100 * MM],
      ],
    ]);
    // The arrow from the middle of the eaves (y 3000), up the whole 7800 of the roof, the tail half way.
    expect(rp.faces).toMatchObject([
      {
        roof: ref(1, 0, "roof_1"),
        pitch: 3,
        arrow: { head: [7900 * MM, 3000 * MM], tail: [4000 * MM, 3000 * MM], reach: 7800 * MM },
      },
    ]);
    expect(rp.marks.map((m) => [m.kind, m.z, m.at])).toEqual([
      ["high", 3_408_781, [100 * MM, 3000 * MM]],
      ["eaves", 3000 * MM, [7900 * MM, 3000 * MM]],
      ["wall-top", 3600 * MM, [4000 * MM, -100 * MM]],
    ]);
    // The outer wall face is the wall's top, seen: no face line of its own.
    expect(rp.wallFaces).toEqual([]);
    expect(rp.noRoofWritten).toBe(false);
  });

  it("courtyard: the low roof's edges all under higher roofs, the roof seen between their eaves", () => {
    const { rp } = built("courtyard");
    // The low roof (x, y 4000..8000) rises north at 5° from +2.500; each higher roof's 400 mm overhang covers one of
    // its edges, and stands higher there: the north roof's eaves +3.000 against the low roof's
    // 2500 + tan 5° × (8000 − 4400) = 2814.96 under it.
    expect(3000).toBeGreaterThan(2500 + Math.tan(deg(5)) * 3600);
    expect(rp.hidden).toEqual([]);
    expect(rp.lines.filter((l) => l.roof.roof === 0)).toEqual([]);
    expect(rp.marks.filter((m) => m.roof?.roof === 0)).toEqual([]);
    // Seen between the four eaves (x and y 4400..7600). No eaves of its own are seen: the arrow's head is the middle
    // of the south roof's eaves (y 7600), the line it rises from; up the slope to the north roof's eaves, 3200.
    expect(rp.faces.filter((f) => f.roof.roof === 0)).toMatchObject([
      { pitch: 5, arrow: { head: [6000 * MM, 7600 * MM], tail: [6000 * MM, 6000 * MM], reach: 3200 * MM } },
    ]);
    // The north roof's eaves (y 4400) seen between the west and east roofs, which rise 10° from their eaves at x 4400
    // and 7600: they stand more than 1 µm higher only past 1 µm / tan 10° = 5.67 µm, so 6 µm more is seen.
    expect(1 / Math.tan(deg(10))).toBeCloseTo(5.671, 3);
    expect(rp.lines.filter((l) => l.roof.roof === 1 && l.kind === "eave").map((l) => span(l, 0))).toEqual([
      [4_399_994, 7_600_006],
    ]);
    // Each higher roof stands above the low one where they overlap.
    expect(rp.meetings.filter((m) => m.roofs[0].roof === 0).map((m) => [m.roofs[1].roof, m.above])).toEqual([
      [1, "second"],
      [2, "second"],
      [3, "second"],
      [4, "second"],
    ]);
  });

  it("a level plane seen only where three higher planes dip under it, along the lines where each passes up through it", () => {
    // The courtyard's storey with its roofs replaced: a level plane at +3.000 over x, y 4..8 m, and three planes over
    // 0..12 m each rising 0.2 per run along a direction at 90°, 210° and 330° from (6, 6) m, 1 µm above the plane
    // 0.5 m out that way. Over every edge of the low plane one of them stands at least 0.1 m higher (0.5 m further
    // out); inside the triangle the three lines bound (0.5 m from the middle) all three are lower.
    const { scene } = built("courtyard");
    const level = scene.levels[0] as Scene3D["levels"][number];
    const base = level.roofs[0] as Scene3D["levels"][number]["roofs"][number];
    const sq = (x0: number, x1: number): Array<[number, number]> => [
      [x0, x0],
      [x1, x0],
      [x1, x1],
      [x0, x1],
    ];
    const roof = (id: string, ring: Array<[number, number]>, z: number[]) => ({
      ...base,
      id,
      ring,
      planes: [{ ring, z, edges: ["eave", "eave", "eave", "eave"] as Array<"eave"> }],
    });
    const over = (lift: number) =>
      [90, 210, 330].map((d, i) => {
        const [nx, ny] = [Math.cos(deg(d)), Math.sin(deg(d))];
        const z = sq(0, 12_000_000).map(([x, y]) =>
          Math.round(3_000_001 + lift + 0.2 * (nx * (x - 6_000_000) + ny * (y - 6_000_000) - 500_000)),
        );
        return roof(`c${i + 1}`, sq(0, 12_000_000), z);
      });
    const low = roof("low", sq(4_000_000, 8_000_000), [3_000_000, 3_000_000, 3_000_000, 3_000_000]);
    const withOver = (lift: number): RoofPlan =>
      planOf({ ...scene, levels: [{ ...level, roofs: [low, ...over(lift)] }] });
    const dipped = withOver(0);
    expect(dipped.hidden).toEqual([]);
    expect(dipped.lines.filter((l) => l.roof.id === "low")).toEqual([]);
    expect(dipped.faces.filter((f) => f.roof.id === "low")).toMatchObject([{ pitch: 0, noArrow: "level" }]);
    // Lifted 0.2 m, the three stand over all of it: hidden, by all three.
    expect(withOver(200_000).hidden).toEqual([
      { roof: ref(1, 0, "low"), by: [1, 2, 3].map((k) => ({ roof: ref(1, k, `c${k}`) })) },
    ]);
  });
});

describe("a line two roofs share is decided once for the pair", () => {
  const shared = (p: RoofPlan): RoofLine[] => p.lines.filter((l) => l.a[0] === 4000 * MM && l.b[0] === 4000 * MM);

  it("level to the micrometre: drawn once, by the roof written first, and the same lines either way round", () => {
    const { src, rp } = built("flush-pair");
    expect(shared(rp)).toHaveLength(1);
    expect(span(shared(rp)[0] as RoofLine, 1)).toEqual([-300 * MM, 3300 * MM]);
    expect(shared(rp)[0]?.roof).toEqual(ref(1, 0, "roof_1"));
    const other = planOf(sceneOf(swapRoofs(src)));
    expect(shared(other)).toHaveLength(1);
    expect(shared(other)[0]?.roof).toEqual(ref(1, 0, "roof_1"));
    expect(geometry(other)).toEqual(geometry(rp));
  });

  it("1 µm apart: drawn by the higher, whichever is written first", () => {
    const { src } = built("flush-pair");
    // The second roof's eaves 1 µm higher: its whole plane stands 1 µm above the first's.
    const lines = src.split("\n");
    const at = lines.map((l) => l.trim().startsWith("roof ")).lastIndexOf(true);
    lines[at] = (lines[at] as string).replace("eaves 2800", "eaves 2800.001");
    const raised = lines.join("\n");
    const one = planOf(sceneOf(raised));
    const two = planOf(sceneOf(swapRoofs(raised)));
    expect(shared(one).map((l) => [l.roof.id, Math.min(l.za, l.zb)])).toEqual([["roof_2", 2_800_001]]);
    expect(shared(two).map((l) => [l.roof.id, Math.min(l.za, l.zb)])).toEqual([["roof_1", 2_800_001]]);
    expect(geometry(two)).toEqual(geometry(one));
  });
});

describe("the review's other plans", () => {
  it("set-back: the upper roof above the lower where they overlap, though no edge of the lower lies under it", () => {
    const { rp } = built("set-back");
    // The lower roof's highest is its high side, 2700 + tan 5° × 8600 = 3452.4; the upper's lowest its eaves,
    // 2700 + 5400 = 8100.
    expect(2700 + Math.tan(deg(5)) * 8600).toBeLessThan(8100);
    expect(rp.meetings).toEqual([
      {
        roofs: [ref(1, 0, "roof_1"), ref(2, 0, "roof_1")],
        box: [2800 * MM, 2800 * MM, 7200 * MM, 5200 * MM],
        above: "second",
      },
    ]);
    expect(rp.lines.filter((l) => l.roof.level === 1)).toHaveLength(4);
  });

  it("low-wall: the wall's top (+2.500) under the roof, so its outer face is drawn, under the roof", () => {
    const { rp } = built("low-wall");
    // The roof's eaves are the storey's +2.600 at the outer face, 150 out of the centreline, and it rises inward.
    expect(rp.wallTops).toEqual([]);
    expect(rp.wallFaces).toEqual([
      { a: [-150 * MM, -150 * MM], b: [8150 * MM, -150 * MM], under: true },
      { a: [8150 * MM, -150 * MM], b: [8150 * MM, 6150 * MM], under: true },
      { a: [8150 * MM, 6150 * MM], b: [-150 * MM, 6150 * MM], under: true },
      { a: [-150 * MM, 6150 * MM], b: [-150 * MM, -150 * MM], under: true },
    ]);
    expect(rp.noRoofWritten).toBe(false);
  });

  it("roof-on-wall-face: the outline is the outer wall face, the roof on the building's side: under the roof", () => {
    const { rp } = built("roof-on-wall-face");
    expect(rp.wallFaces.map((f) => f.under)).toEqual([true, true, true, true]);
    expect(rp.noRoofWritten).toBe(false);
  });
});

describe("the oracle finds nothing wrong on any plan that declares roof planes, and looks at something", () => {
  const nothing = {
    lines: [],
    undrawn: [],
    arrows: [],
    pitches: [],
    eaves: [],
    marks: [],
    hidden: [],
    wallFaces: [],
    meetings: [],
  };
  it.each(NAMES)(
    "%s",
    (name) => {
      const { src, scene, rp } = built(name);
      const v = check(rp, surfacesOf(src, WORLD, scene));
      expect(v.wrong).toEqual(nothing);
      // A check that measured nothing is not a check.
      for (const c of ["lines", "arrows", "pitches", "eaves", "marks", "wallFaces"] as const)
        expect(v.counts[c], c).toBeGreaterThan(0);
    },
    60_000,
  );
  it("checks hidden stretches, hidden roofs and meetings where a plan has any", () => {
    const counts = (name: string) => {
      const { src, scene, rp } = built(name);
      return check(rp, surfacesOf(src, WORLD, scene)).counts;
    };
    for (const name of ["main-and-wing", "measured-living-room", "courtyard"])
      expect(counts(name).undrawn, name).toBeGreaterThan(0);
    expect(counts("measured-living-room").hidden).toBeGreaterThan(0);
    for (const name of ["main-and-wing", "measured-living-room", "courtyard", "set-back"])
      expect(counts(name).meetings, name).toBeGreaterThan(0);
  }, 60_000);
});

describe("a wing joined to its house, turned or mirrored, is drawn as the straight one", () => {
  const HOUSE = `plan "House with a wing" {
  units mm
  height 2600
  wall id=main exterior thickness 400 { (0,4000) (9000,4000) (9000,11000) (0,11000) close }
  wall id=wing exterior thickness 400 { (4000,0) (9000,0) (9000,4000) (4000,4000) close }
  room id=hall polygon (0,4000) (9000,4000) (9000,11000) (0,11000)
  room id=bed polygon (4000,0) (9000,0) (9000,4000) (4000,4000)
  roof overhang 400 wall main edges eave verge eave verge pitch 37 eaves 1250
  roof overhang 350 wall wing edges verge eave verge eave pitch 22 eaves 2600
}`;
  /** (x, y) → ((x·c − y·s)/d, (x·s + y·c)/d), `m` −1 with x reversed first. */
  const turned = (c: number, s: number, d: number, m: 1 | -1): string =>
    HOUSE.replace(/\((\d+),(\d+)\)/g, (_, x, y) => {
      const [a, b] = [m * Number(x), Number(y)];
      return `((${a * c - b * s})/${d},(${a * s + b * c})/${d})`;
    });
  it.each([
    [1, 0, 1, 1],
    [1, 0, 1, -1],
    [5, 12, 13, 1],
    [5, 12, 13, -1],
    [12, 5, 13, 1],
    [-12, 5, 13, 1],
    [-5, -12, 13, 1],
    [3, 4, 5, -1],
    [20, 21, 29, 1],
  ] as const)("direction (%i, %i)/%i, x times %i", (c, s, d, m) => {
    const src = turned(c, s, d, m);
    const scene = sceneOf(src);
    const rp = planOf(scene);
    expect(rp.lines.filter((l) => l.kind === "valley")).toHaveLength(2);
    expect(rp.meetings).toEqual([]);
    const straight = planOf(sceneOf(HOUSE));
    expect(rp.lines.map((l) => l.kind).sort()).toEqual(straight.lines.map((l) => l.kind).sort());
    const { wrong } = check(rp, surfacesOf(src, WORLD, scene));
    expect(Object.values(wrong).flat()).toEqual([]);
  });

  it("the oracle lets an edge go unpaired only where the core joins the two roofs", () => {
    const read = surfacesOf(HOUSE, WORLD, sceneOf(HOUSE));
    expect(() => visibleDetails(read)).not.toThrow();
    const apart = { ...read, surfaces: read.surfaces.map((s) => ({ ...s, joined: new Set<string>() })) };
    expect(() => visibleDetails(apart)).toThrow("unpaired edge");
  });

  it("the oracle demands one height of the two roofs on every line the core calls a valley", () => {
    const read = surfacesOf(HOUSE, WORLD, sceneOf(HOUSE));
    const wing = read.surfaces.find((s) => s.valleys?.length && s.key !== read.surfaces[0]?.key)?.key;
    const raised = read.surfaces.map((s) =>
      s.key === wing ? { ...s, z: (x: number, y: number) => s.z(x, y) + 5000 } : s,
    );
    expect(() => visibleDetails({ ...read, surfaces: raised })).toThrow("a valley between two heights");
  });

  it("the same two roofs on two storeys are joined on both", () => {
    const body = HOUSE.slice(HOUSE.indexOf("\n", HOUSE.indexOf("height")), HOUSE.lastIndexOf("}"));
    const two = `plan "Two" {
  units mm
  level 1 "Low" height 2600 {${body}}
  level 2 "High" height 2600 {${body}}
}`;
    const rp = planOf(sceneOf(two));
    // Roofs of different storeys stand over each other, which is stated; the two of one storey are joined.
    const levels = rp.meetings.map((m) => m.roofs.map((r) => r.level));
    expect(levels).toHaveLength(4);
    for (const [a, b] of levels) expect(a).not.toBe(b);
  });
});

describe("each fault planted is found, and only once it is planted", () => {
  let src: string;
  let scene: Scene3D;
  let rp: RoofPlan;
  let all: Read;
  let green: ReturnType<typeof check>;
  beforeAll(() => {
    ({ src, scene, rp } = built("main-and-wing"));
    all = surfacesOf(src, WORLD, scene);
    green = check(rp, all);
  }, 60_000);

  it("an arrow turned round", () => {
    expect(green.wrong.arrows).toEqual([]);
    expect(check(FAULTS.arrowsReversed(rp), all).wrong.arrows.length).toBeGreaterThan(0);
  });
  it("hiding by the order of writing, not by height", () => {
    // The plan writes the main roof first and the wing over it, so by order the wing hides the main roof as height
    // does. Written the other way round, the order puts the main roof on top: the same roof plan by height, and a
    // wrong one by order. The wing is the higher one, which is not joined: joined roofs hide nothing of each other.
    const src = higherWing();
    const scene = sceneOf(src);
    const rp = planOf(scene);
    const sc = sceneOf(swapRoofs(src));
    const right = planOf(sc);
    expect(geometry(right)).toEqual(geometry(rp));
    const both = surfacesOf(swapRoofs(src), WORLD, sc);
    expect(check(right, both).wrong.lines).toEqual([]);
    const byOrder = planOf(FAULTS.liftedByOrder(sc));
    expect(check({ ...right, lines: byOrder.lines }, both).wrong.lines.length).toBeGreaterThan(0);
    // On the plan as written the fault draws the stretches height draws (only their lifted heights differ): why it
    // is planted on the other order.
    const where = (ls: readonly RoofLine[]): string[] => ls.map((l) => `${l.kind} ${l.a} ${l.b}`).sort();
    expect(where(planOf(FAULTS.liftedByOrder(scene)).lines)).toEqual(where(rp.lines));
  }, 60_000);
  it("the eaves level taken at the overhang's edge", () => {
    expect(green.wrong.eaves).toEqual([]);
    expect(check(FAULTS.eavesAtTheEdge(rp, scene), all).wrong.eaves.length).toBeGreaterThan(0);
  });
  it("the pitch from the slope along x alone (the main roof, `ridge x`, reads 0°)", () => {
    expect(green.wrong.pitches).toEqual([]);
    const bad = FAULTS.pitchAlongXOnly(rp);
    expect(bad.faces.filter((f) => f.roof.id === "roof_1").map((f) => f.pitch)).toEqual([0, 0]);
    expect(check(bad, all).wrong.pitches.length).toBeGreaterThan(0);
  });
  it("a roof seen from above said to be hidden (the courtyard's low roof)", () => {
    const c = built("courtyard");
    const read = surfacesOf(c.src, WORLD, c.scene);
    expect(check(c.rp, read).wrong.hidden).toEqual([]);
    expect(check(FAULTS.seenRoofHidden(c.rp, ref(1, 0, "roof_1")), read).wrong.hidden.length).toBeGreaterThan(0);
  }, 60_000);
  it("the outer wall face under a roof where it is not, and the other way round", () => {
    expect(green.wrong.wallFaces).toEqual([]);
    expect(check(FAULTS.wallFacesFlipped(rp), all).wrong.wallFaces.length).toBeGreaterThan(0);
  });
  it("a meeting's roofs swapped in `above`", () => {
    expect(green.wrong.meetings).toEqual([]);
    const scene = sceneOf(higherWing());
    const [rp, all] = [planOf(scene), surfacesOf(higherWing(), WORLD, scene)];
    expect(check(rp, all).wrong.meetings).toEqual([]);
    expect(check(FAULTS.meetingsSwapped(rp), all).wrong.meetings.length).toBeGreaterThan(0);
  });
  it("a meeting said of two roofs that valleys part", () => {
    const [one, two] = [ref(2, 0, "roof_1"), ref(2, 1, "roof_2")];
    const said = {
      ...rp,
      meetings: [{ roofs: [one, two] as [typeof one, typeof two], box: [0, 0, 1, 1], above: "neither" }],
    };
    expect(check(said as RoofPlan, all).wrong.meetings.length).toBeGreaterThan(0);
  });
  it("a mark written off its plane", () => {
    expect(green.wrong.marks).toEqual([]);
    expect(check(FAULTS.marksMoved(rp), all).wrong.marks.length).toBeGreaterThan(0);
  });
});

describe("what each plan shows", () => {
  it("gable-cottage: the eaves the storey's height, the chimney standing through with its top", () => {
    const { rp } = built("gable-cottage");
    expect(rp.marks.filter((m) => m.kind === "eaves").map((m) => [levelFigure(m.z, AS_PRINTED), m.source])).toEqual([
      ["+2.600", "storey"],
      ["+2.600", "storey"],
    ]);
    expect(rp.marks.filter((m) => m.kind === "ridge").map((m) => levelFigure(m.z, AS_PRINTED))).toEqual(["+4.974"]);
    // `ch`: its outer face and its flue, eight edges, all seen, its top written once.
    expect(rp.wallTops.filter((t) => t.wall.id === "ch")).toHaveLength(8);
    expect(
      rp.marks.filter((m) => m.kind === "wall-top").map((m) => [m.wall?.id, levelFigure(m.z, AS_PRINTED)]),
    ).toEqual([["ch", "+5.600"]]);
    // The chimney's ring stands inside the house: it is no outer wall face.
    expect(rp.wallFaces).toHaveLength(4);
    expect(rp.wallFaces.every((f) => f.under)).toBe(true);
    expect(rp.noRoofWritten).toBe(false);
  });

  it("mono-canopy: one face, its high side written, the house's walls under no roof, the arrow as short as the canopy is deep", () => {
    const { rp } = built("mono-canopy");
    expect(rp.marks.map((m) => [m.kind, levelFigure(m.z, AS_PRINTED)])).toEqual([
      ["high", "+2.664"],
      ["eaves", "+2.400"],
    ]);
    expect(rp.wallFaces.map((f) => f.under)).toEqual([false, false, false, false]);
    expect(rp.noRoofWritten).toBe(true);
    // 1.5 m deep: the arrow's reach is its depth, the arrow half of it.
    expect(rp.faces.map((f) => [f.pitch, f.arrow?.reach])).toEqual([[10, 1500 * MM]]);
    expect(rp.faces[0]?.arrow).toMatchObject({ head: [4000 * MM, 7600 * MM], tail: [4000 * MM, 6850 * MM] });
  });

  it("veranda: an `edges` roof's outline and hips; the house's walls under no roof", () => {
    const { rp } = built("veranda");
    expect(rp.lines.some((l) => l.kind === "ridge")).toBe(false);
    expect(rp.lines.map((l) => l.kind).sort()).toEqual([
      "eave",
      "eave",
      "eave",
      "hip",
      "hip",
      "hip",
      "verge",
      "verge",
      "wall",
      "wall",
    ]);
    // The core's two hips, and the 0.35 mm piece where they meet the wall, each once.
    expect(rp.lines.filter((l) => l.kind === "hip").map((j) => [j.kind, j.plane, j.edge])).toEqual([
      ["hip", 0, 3],
      ["hip", 0, 4],
      ["hip", 1, 2],
    ]);
    expect(rp.faces.map((f) => f.pitch)).toEqual([7, 7, 7]);
    expect(rp.marks.filter((m) => m.kind === "eaves").map((m) => [levelFigure(m.z, AS_PRINTED), m.source])).toEqual([
      ["+2.500", "edge"],
      ["+2.500", "edge"],
      ["+2.500", "edge"],
    ]);
    // The two storeys' rings are one: drawn once, under no roof. The veranda's `wall` edge lies on the house's face
    // with the veranda's inside away from the house: that face is under no roof.
    expect(rp.wallFaces.map((f) => f.under)).toEqual([false, false, false, false]);
    expect(rp.noRoofWritten).toBe(true);
  });

  it("entry-canopy: the outline roof drawn whole, hiding nothing and hidden by nothing", () => {
    const { rp } = built("entry-canopy");
    expect(rp.outlineOnly).toEqual([ref(1, 0, "roof_1")]);
    expect(rp.outlines).toHaveLength(4);
    // The canopy's high side runs inside the outline roof's overhang, and is seen.
    expect(rp.lines.filter((l) => l.roof.id === "roof_2").map((l) => l.kind)).toEqual([
      "high",
      "verge",
      "eave",
      "verge",
    ]);
    expect(rp.meetings).toEqual([]);
    expect(rp.hidden).toEqual([]);
    expect(rp.wallFaces.every((f) => f.under)).toBe(true);
  });

  it("gable-room: 45°, the eaves at the wall face (+0.600), not the overhang's edge (+0.100)", () => {
    const { rp } = built("gable-room");
    expect(rp.faces.map((f) => f.pitch)).toEqual([45, 45]);
    expect(rp.marks.filter((m) => m.kind === "eaves").map((m) => levelFigure(m.z, AS_PRINTED))).toEqual([
      "+0.600",
      "+0.600",
    ]);
    expect(rp.lines.filter((l) => l.kind === "eave").map((l) => levelFigure(l.za, AS_PRINTED))).toEqual([
      "+0.100",
      "+0.100",
    ]);
    expect(rp.marks.filter((m) => m.kind === "ridge").map((m) => levelFigure(m.z, AS_PRINTED))).toEqual(["+3.800"]);
  });

  it("measured-living-room: the lower roof wholly under the upper, two roofs named alike told apart by storey", () => {
    const { rp } = built("measured-living-room");
    expect(rp.hidden).toEqual([{ roof: ref(1, 0, "roof_1"), by: [{ roof: ref(2, 0, "roof_1") }] }]);
    expect(rp.lines.every((l) => l.roof.level === 2)).toBe(true);
    expect(rp.faces.map((f) => f.roof)).toEqual([ref(2, 0, "roof_1")]);
    expect(rp.marks.map((m) => [m.kind, m.roof?.level, levelFigure(m.z, AS_PRINTED)])).toEqual([
      ["high", 2, "+10.300"],
      ["eaves", 2, "+4.000"],
    ]);
    // The two outlines are one: the upper stands higher beside every shared edge, the insides on one side.
    expect(rp.meetings.map((m) => m.above)).toEqual(["second"]);
  });

  it("gable-attic: the roof carried onto the attic drawn once, from its own storey; the attic's gable walls no boxes", () => {
    const { scene, rp } = built("gable-attic");
    expect(scene.levels[1]?.carried).toHaveLength(1);
    expect(new Set(rp.lines.map((l) => `${l.roof.level}#${l.roof.roof}`))).toEqual(new Set(["2#0"]));
    expect(rp.marks.filter((m) => m.kind === "ridge").map((m) => levelFigure(m.z, AS_PRINTED))).toEqual(["+4.038"]);
    // The attic's gable walls lie on and inside the storey below's ring: the outer face is that ring alone.
    expect(rp.wallFaces).toEqual([
      { a: [-200 * MM, -200 * MM], b: [9200 * MM, -200 * MM], under: true },
      { a: [9200 * MM, -200 * MM], b: [9200 * MM, 7200 * MM], under: true },
      { a: [9200 * MM, 7200 * MM], b: [-200 * MM, 7200 * MM], under: true },
      { a: [-200 * MM, 7200 * MM], b: [-200 * MM, -200 * MM], under: true },
    ]);
    // `ch3`, the attic's chimney, stands through the roof: its top 2.570 + 2.100.
    expect(rp.marks.filter((m) => m.kind === "wall-top").map((m) => [m.wall, levelFigure(m.z, AS_PRINTED)])).toEqual([
      [{ level: 3, id: "ch3" }, "+4.670"],
    ]);
  });
});

describe("hips from declared faces", () => {
  // List each hip from low to high, in mm. No orientation or starting vertex is prescribed.
  const hips = (rp: RoofPlan) =>
    rp.lines
      .filter((l) => l.kind === "hip")
      .map((l) => {
        const [a, b] = l.za < l.zb ? [l.a, l.b] : [l.b, l.a];
        return [...a, ...b].map((x) => x / MM);
      })
      .sort();
  it("the veranda's three bisectors meet just short of the house corner", () => {
    // At equal distance d from x=-4140 and y=17140 the point is (-4140+d,17140-d).
    // Distance to x-y+18937=0 is (2d-2343)/sqrt(2). Thus d=2343/(2-sqrt(2))
    // =3999.751188 mm. The last 0.249 mm each way reaches the wall at (-140,13140).
    expect(hips(built("veranda").rp)).toEqual(
      [
        [-1797, 17140, -140.249, 13140.249],
        [-4140, 14797, -140.249, 13140.249],
        [-140.249, 13140.249, -140, 13140],
      ].sort(),
    );
  });

  it("the four slopes share one level ridge with a level mark", () => {
    // Equal pitch: y=8000/2=4000. Inset that far from either end: x=4000 and 12000-4000.
    // At 45 degrees the rise is the run, so the ridge stands at 2500+4000=6500.
    const { rp } = built("hip-four");
    expect(hips(rp)).toEqual(
      [
        [0, 0, 4000, 4000],
        [0, 8000, 4000, 4000],
        [12000, 0, 8000, 4000],
        [12000, 8000, 8000, 4000],
      ].sort(),
    );
    const ridges = rp.lines.filter((l) => l.kind === "ridge");
    expect(ridges).toHaveLength(1);
    expect(ridges[0]).toMatchObject({ za: 6500000, zb: 6500000 });
    expect(rp.marks.filter((m) => m.kind === "ridge").map((m) => [m.at, m.z])).toEqual([[[6000000, 4000000], 6500000]]);
  });

  it("the square has one apex and no ridge", () => {
    // With both sides 8000 the two 4000 insets coincide on both axes.
    const { rp } = built("hip-point");
    expect(hips(rp)).toEqual(
      [
        [0, 0, 4000, 4000],
        [0, 8000, 4000, 4000],
        [8000, 0, 4000, 4000],
        [8000, 8000, 4000, 4000],
      ].sort(),
    );
    expect(rp.lines.filter((l) => l.kind === "ridge")).toEqual([]);
    expect(rp.marks.filter((m) => m.kind === "ridge")).toEqual([]);
  });

  it("rotated faces and their reflection", () => {
    // Rotate (x,y) to ((4x-3y)/5,(3x+4y)/5). (4000,4000) becomes (800,5600),
    // (8000,4000) becomes (4000,8000). Reflecting x reverses the outline's winding.
    const { src, rp } = built("hip-rotated");
    expect(hips(rp)).toEqual(
      [
        [0, 0, 800, 5600],
        [-4800, 6400, 800, 5600],
        [9600, 7200, 4000, 8000],
        [4800, 13600, 4000, 8000],
      ].sort(),
    );
    const mirror = src.replace(/\((-?\d+),/g, (_, x: string) => `(${-Number(x)},`);
    expect(hips(planOf(sceneOf(mirror)))).toEqual(
      hips(rp)
        .map((row) => row.map((n, i) => (i % 2 ? n : 0 - n)))
        .sort(),
    );
  });

  it("a higher roof hides only the first 2 m in each axis", () => {
    // The canopy ends at x=y=2000. There z=2500+2000=4500, below even its 7500 eave.
    const { rp } = built("hip-covered");
    expect(hips(rp)).toEqual(
      [
        [2000, 2000, 4000, 4000],
        [0, 8000, 4000, 4000],
        [12000, 0, 8000, 4000],
        [12000, 8000, 8000, 4000],
      ].sort(),
    );
    expect(rp.lines.find((l) => l.kind === "hip" && Math.min(l.za, l.zb) === 4500000)).toBeDefined();
  });

  // Rotate 12000 × 8000 and 12001 × 8000 before rounding each corner to mm.
  // The 4000 mm inset at 45° puts both ridges at +6.500 to drawing precision.
  it.each(["hip-25", "hip-10"])("%s keeps its ridge and labels the higher end", (name) => {
    const { src, scene, rp } = built(name);
    expect(hips(rp)).toHaveLength(4);
    const ridges = rp.lines.filter((l) => l.kind === "ridge");
    expect(ridges).toHaveLength(1);
    const top = Math.max(...surfacesOf(src, WORLD, scene).surfaces.flatMap((s) => s.at ?? []));
    const [r] = ridges;
    expect(r?.za).not.toBe(r?.zb);
    expect(rp.marks.filter((m) => m.kind === "ridge").map((m) => m.z)).toEqual([Math.round(top)]);
    expect(levelFigure(Math.round(top), AS_PRINTED)).toBe("+6.500");
  });

  it.each([
    [1, "ridge"],
    [2, "hip"],
  ] as const)("a join rising %i mm is a %s", (mm, kind) => {
    // Tip the whole scene along x. The middle join spans x=4000..8000,
    // so a fall of mm/4 per metre puts the higher end second along this edge.
    const scene = structuredClone(built("hip-four").scene);
    for (const p of scene.levels[0]?.roofs[0]?.planes ?? []) {
      p.z = p.z.map((z, i) => z - ((p.ring[i]?.[0] as number) * mm) / 4000);
    }
    const rp = planOf(scene);
    const middle = rp.lines.find((l) => l.a[1] === 4000000 && l.b[1] === 4000000);
    expect(middle?.kind).toBe(kind);
    expect(rp.marks.filter((m) => m.kind === "ridge").map((m) => m.z)).toEqual(kind === "ridge" ? [6499000] : []);
  });

  it("cuts the hip where the wall top passes through it", () => {
    // x = y on the hip. The 200 mm wall at x = 1500 covers x = 1400..1600,
    // where the hip reaches only +4.100, below the wall's +7.000.
    const { rp } = built("hip-wall");
    expect(hips(rp).filter(([x, y]) => x === y)).toEqual([
      [0, 0, 1400, 1400],
      [1600, 1600, 4000, 4000],
    ]);
    expect(rp.wallTops).toHaveLength(4);
  });

  it("the higher roof owns the coincident stretch of the hip", () => {
    // The verge follows x = y from 500 to 3000. Its eave alone is 2 m
    // above the high end of that stretch (2500 + 3000 = 5500).
    const { rp } = built("hip-shared");
    expect(hips(rp).filter(([x, y]) => x === y)).toEqual([
      [0, 0, 500, 500],
      [3000, 3000, 4000, 4000],
    ]);
    const along = rp.lines.filter((l) => l.roof.id === "roof_2" && l.a[0] === l.a[1] && l.b[0] === l.b[1]);
    expect(along).toHaveLength(1);
    expect(along[0]?.kind).toBe("verge");
    expect(along.flatMap((l) => [l.a[0], l.b[0]]).sort((a, b) => a - b)).toEqual([500000, 3000000]);
  });

  it("three micrometres of apparent rise can be rounding, four here cannot", () => {
    // Project either outer corner onto the opposite hip: the foot is exactly the apex, so the rise is
    // the difference written below. The slopes are nearly level, so a vertex leaves its plane by at most
    // ½ µm. Each slope is a right triangle of legs h = 4000√2 mm on a base of 8000 mm. Its depth from a
    // hip is h, so the bound is ½ · h · (8000 + 2h) / (h²/2) = 8000/h + 2 = 3.41 µm.
    const scene = structuredClone(built("hip-point").scene);
    const planes = scene.levels[0]?.roofs[0]?.planes;
    if (!planes) throw new Error("missing slopes");
    for (const p of planes) p.z = p.z.map((z) => (z === 6500000 ? 2500000 : 2500003));
    expect(planOf(scene).faces).toHaveLength(4);
    for (const p of planes) p.z = p.z.map((z) => (z === 2500000 ? z : z + 1));
    expect(roofPlan(scene)).toMatchObject({ invalidJoin: true, message: expect.stringContaining("valley") });
  });

  it("a valley is invalid data, even if only the later incident plane rises away", () => {
    const scene = structuredClone(built("hip-point").scene);
    const planes = scene.levels[0]?.roofs[0]?.planes;
    if (!planes) throw new Error("missing slopes");
    for (const p of [...planes].reverse()) {
      p.z = p.z.map((z) => 9000000 - z);
      expect(roofPlan(scene)).toMatchObject({ invalidJoin: true, message: expect.stringContaining("valley") });
    }
  });
});

/**
 * The looks each plan costs (§ 8), counted before any stretch is worked out: far below the limit. A row moves with
 * the plan or with the count's rule, only with the reason in the commit.
 * Veranda adds 5 + 3 + 5 edge visits to check the inward slope on both sides of each join.
 * main-and-wing was 15749: the main roof's north plane has nine corners round the wing instead of four (RM9.314).
 */
const LOOKS: ReadonlyArray<readonly [plan: string, looks: number]> = [
  ["main-and-wing", 23299],
  ["gable-cottage", 12658],
  ["mono-canopy", 171],
  ["veranda", 2740],
  ["hip-four", 652],
  ["hip-point", 587],
  ["hip-rotated", 652],
  ["hip-covered", 5435],
  ["hip-wall", 5383],
  ["hip-shared", 4430],
  ["hip-25", 652],
  ["hip-10", 652],
  ["gable-attic", 28338],
  ["parapet", 7784],
  ["courtyard", 35561],
  ["set-back", 5645],
  ["low-wall", 16806],
  ["roof-on-wall-face", 399],
  ["flush-pair", 3569],
  ["entry-canopy", 616],
  ["gable-room", 483],
  ["measured-living-room", 7789],
];
describe("the count against the limit", () => {
  it.each(LOOKS)("%s", (name, looks) => {
    const { scene, rp } = built(name);
    expect(rp.looks).toBe(looks);
    expect(roofPlanLooks(scene)).toBe(looks);
    expect(looks).toBeLessThan(MAX_VIEW_LOOKS);
  });
  it("pins every plan that declares roof planes", () => {
    expect(LOOKS.map(([n]) => n)).toEqual(Object.keys(PLANS));
  });
  it("past the limit, refuses with the count and works nothing out", () => {
    const { scene, rp } = built("main-and-wing");
    expect(roofPlan(scene, 1000)).toEqual({ tooLarge: true, looks: rp.looks, limit: 1000 });
    expect(roofPlanLooks(scene, 1000)).toBe(rp.looks);
    // Past it already on the surfaces and the boxes alone, it stops there.
    const r = roofPlan(scene, 10);
    expect(r).toMatchObject({ tooLarge: true, limit: 10 });
    expect((r as { looks: number }).looks).toBeLessThan(rp.looks);
  });
});

describe("a roof plane's declared datum in the Scene3D", () => {
  it.each(NAMES)(
    "%s: each plane's is the core's, in micrometres",
    (name) => {
      const { src, scene } = built(name);
      const res = resolvePlan(src, { world: WORLD });
      const irs = res.levels.length > 0 ? res.levels.map((l) => l.ir) : [res.ir];
      const core = irs.flatMap((ir) =>
        (ir?.elements ?? []).flatMap((e) =>
          e.kind === "roof"
            ? (e.surfaces ?? []).filter((s) => s.kind === "roof").map((s) => [s.datum, s.source] as const)
            : [],
        ),
      );
      const ours = scene.levels.flatMap((l) => l.roofs.flatMap((r) => r.planes ?? []));
      expect(ours.length).toBe(core.length);
      ours.forEach((p, i) => {
        const [d, src0] = core[i] as (typeof core)[number];
        expect(p.datum).toEqual({
          z: Math.round(d.z * MM),
          ...(d.line ? { line: d.line.map((q) => [Math.round(q.x * MM), Math.round(q.y * MM)]) } : {}),
          source: src0,
        });
      });
    },
    60_000,
  );
});

it("the same scene gives the same roof plan, byte for byte", () => {
  const { scene, rp } = built("main-and-wing");
  expect(JSON.stringify(planOf(scene))).toBe(JSON.stringify(rp));
});

type XY = [number, number];
const transforms: Array<[string, (p: XY) => XY]> = [
  ["original", ([x, y]) => [x, y]],
  ["mirror", ([x, y]) => [-x, y]],
  ["turn", ([x, y]) => [-y, x]],
];

function moved(scene: Scene3D, move: (p: XY) => XY): Scene3D {
  const copy = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.length === 2 && v.every((n) => typeof n === "number")
        ? move(v as XY)
        : v.map(copy)
      : v && typeof v === "object"
        ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, copy(x)]))
        : v;
  return { ...scene, levels: copy(scene.levels) as Scene3D["levels"] };
}

describe("a roof plan after a turn or reflection", () => {
  const low = "roof polygon (0,0) (8000,0) (8000,6000) (0,6000) rise down pitch 5.7105931375 eaves 3000";
  const first = "roof polygon (-1000,-1000) (4000,-1000) (4000,2000) (-1000,2000) rise up pitch 10 eaves 5000";
  const second = "roof polygon (4000,-1000) (9000,-1000) (9000,2500) (4000,2500) rise up pitch 10 eaves 5000";
  const over = "roof polygon (-1000,-1000) (9000,-1000) (9000,7000) (-1000,7000) rise ";
  const under = (...roofs: string[]) =>
    sceneOf(`plan "Crossings" { units mm
    wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    ${low}
    ${roofs.join("\n")}
  }`);
  let hipWindow: Scene3D;
  let crossing: Scene3D, duplicate: Scene3D, gap: Scene3D, split: Scene3D, tie: Scene3D[];
  beforeAll(() => {
    hipWindow = sceneOf(readFileSync(join(ROOFS, "window-hip.arch"), "utf8"));
    crossing = under(
      over + "up pitch 11.309932474 eaves 2000.001",
      over + "down pitch 26.565051177 eaves 1300",
      over + "left pitch 26.565051177 eaves 100",
      over + "right pitch 26.565051177 eaves 100",
    );
    duplicate = under(low);
    gap = sceneOf(built("parapet").src.replaceAll("7900", "4900"));
    tie = [under(first, second), under(second, first)];
    split = structuredClone(built("flush-pair").scene);
    // Shared edge x=0. One roof rises 40 µm over 3,000,020 µm, the other is level 23 µm above its foot.
    const roofs = split.levels[0]?.roofs;
    roofs?.forEach((roof, i) => {
      const x = i ? 0 : -3000000;
      const ring: XY[] = [
        [x, 0],
        [x + 3000000, 0],
        [x + 3000000, 3000020],
        [x, 3000020],
      ];
      roof.ring = ring;
      roof.planes = [
        {
          ring,
          z: (i ? [23, 23, 23, 23] : [0, 0, 40, 40]).map((v) => 3000000 + v),
          edges: ["eave", "verge", "high", "verge"],
        },
      ];
    });
  }, 30_000);
  it.each(transforms)("%s: only height crossings expose the lower slope", (_, move) => {
    const rp = planOf(moved(crossing, move));
    // In µm the two heights at the front are 3,000,000 + y/10 and 3,400,001 − y/5.
    // The 1 µm boundary is at y=4,000,000/3, one third past the rounded arrow head.
    expect(rp.lines.filter((l) => l.roof.roof === 0)).toEqual([]);
    const arrow = rp.faces.find((f) => f.roof.roof === 0)?.arrow;
    expect(arrow?.head).toEqual(move([4000000, 1333333]));
    expect(arrow?.reach).toBeGreaterThan(1600000);
  });
  it.each(transforms)("%s: clip from the unrounded oblique crossing", (_, move) => {
    const scene = structuredClone(crossing);
    const roofs = scene.levels[0]?.roofs;
    if (!roofs) throw new Error("missing roofs");
    roofs.splice(4);
    const heights = [
      (x: number) => 4700001 - 0.4 * x,
      (x: number, y: number) => 3000000 + y / 10 + 1.25 * (x - 4000000),
      (_x: number, y: number) => 3000001 + y / 10 + (y - 3000000),
    ];
    heights.forEach((height, i) => {
      const plane = roofs[i + 1]?.planes?.[0];
      if (!plane) throw new Error("missing cover");
      plane.z = plane.ring.map(([x, y]) => height(x, y));
    });
    // 4x+y=17,000,000, from x=4,000,000.8 to y=3,000,000. The midpoint
    // rounds down 0.4 on each axis, two micrometres short along +y.
    const arrow = planOf(moved(scene, move)).faces.find((f) => f.roof.roof === 0)?.arrow;
    expect(arrow?.head).toEqual(move([3750000, 1999998]));
    expect(arrow?.reach).toBeGreaterThan(1000000);
  });
  it.each(transforms)("%s: equal planes share the ink and both remain visible", (_, move) => {
    const rp = planOf(moved(duplicate, move));
    expect(rp.hidden).toEqual([]);
    expect(rp.faces).toHaveLength(2);
    expect(rp.lines).toHaveLength(4);
    expect(rp.meetings[0]?.above).toBe("neither");
  });
  it.each(transforms)("%s: equal-width fronts choose by shape regardless of roof order", (_, move) => {
    const heads = tie.map((scene) => planOf(moved(scene, move)).faces.find((f) => f.roof.roof === 0)?.arrow?.head);
    expect(heads).toEqual([move([2000000, 2000000]), move([2000000, 2000000])]);
  });
  it.each(transforms)("%s: both owners end at the same half-micrometre crossing", (_, move) => {
    const rp = planOf(moved(split, move));
    // 23/40 of the run is 1,725,011.5 µm, rounded away from zero.
    const cut = move([0, 1725012]);
    const segmented = structuredClone(split);
    const plane = segmented.levels[0]?.roofs[0]?.planes?.[0];
    if (!plane) throw new Error("missing plane");
    plane.ring.splice(2, 0, [0, 1500010]);
    plane.z.splice(2, 0, 3000020);
    plane.edges.splice(2, 0, "verge");
    const pieces = planOf(moved(segmented, move));
    expect(pieces.lines.flatMap((l) => [l.a, l.b]).filter((p) => p[0] === cut[0] && p[1] === cut[1])).toHaveLength(2);
    expect(rp.lines.flatMap((l) => [l.a, l.b]).filter((p) => p[0] === cut[0] && p[1] === cut[1])).toHaveLength(2);
  });
  it.each(transforms)("%s: a wall top cannot mask a missing roof", (_, move) => {
    const rp = planOf(moved(gap, move));
    expect(rp.wallFaces).toEqual([]);
    expect(rp.noRoofWritten).toBe(true);
    expect(planOf(moved(built("parapet").scene, move)).noRoofWritten).toBe(false);
  });
  it.each(transforms)("%s: a diagonal pane on a hip leaves the hip intact", (_, move) => {
    const scene = structuredClone(hipWindow);
    const w = scene.levels[0]?.roofWindows?.[0];
    if (!w) throw new Error("missing window");
    // The first side lies on the north-west hip, x=y, from 1 to 2 m.
    w.footprint = [
      [1000000, 1000000],
      [2000000, 2000000],
      [2500000, 1500000],
      [1500000, 500000],
    ];
    const rp = planOf(moved(scene, move));
    expect(rp.windows).toHaveLength(3);
    const origin = move([0, 0]);
    const corner = move([4000000, 4000000]);
    const ends = rp.lines.filter((l) => l.kind === "hip").map((l) => [l.a, l.b]);
    expect(ends).toContainEqual(expect.arrayContaining([origin, corner]));
  });

  it.each(transforms)("%s: every veranda arrow follows its slope to the micrometre", (_, move) => {
    const { scene, rp } = built("veranda");
    const changed = planOf(moved(scene, move));
    const arrows = (r: RoofPlan, map: (p: XY) => XY) =>
      r.faces.map((f) => f.arrow && [map(f.arrow.head), map(f.arrow.tail), f.arrow.reach]);
    expect(JSON.stringify(arrows(changed, (p) => p))).toBe(JSON.stringify(arrows(rp, move)));
  });
});

describe("roofs rising from the same eave", () => {
  const full = (pitch: number) =>
    `roof polygon (0,0) (12000,0) (12000,6000) (0,6000) rise up pitch ${pitch} eaves 3000`;
  const partial = "roof polygon (3000,3000) (9000,3000) (9000,6000) (3000,6000) rise up pitch 40 eaves 3000";
  const pair = (a: string, b: string) => `plan "Shared" { units mm
    wall id=shell exterior thickness 200 { (500,500) (11500,500) (11500,5500) (500,5500) close }
    ${a}
    ${b}
  }`;
  const covered = pair(full(30), full(10));
  const overlap = pair(partial, full(20));
  const wider = pair("roof polygon (-1,0) (12001,0) (12001,6000) (-1,6000) rise up pitch 30 eaves 3000", full(10));
  it.each(transforms)(
    "%s: the flatter arrow uses a clear end in either order",
    (_, move) => {
      for (const src of [overlap, swapRoofs(overlap)]) {
        const rp = planOf(moved(sceneOf(src), move));
        const low = rp.faces.find((f) => f.pitch === 20)?.arrow;
        expect([move([1500000, 6000000]), move([10500000, 6000000])]).toContainEqual(low?.head);
        expect(low?.reach).toBe(6000000);
        expect(rp.faces.find((f) => f.pitch === 40)?.arrow?.head).toEqual(move([6000000, 6000000]));
      }
      for (const src of [covered, swapRoofs(covered)]) {
        const rp = planOf(moved(sceneOf(src), move));
        expect(rp.faces.map((f) => f.pitch)).toEqual([30]);
        expect(rp.hidden.map((h) => h.roof.roof)).toEqual([src === covered ? 1 : 0]);
      }
      // The lower verges now run inside the higher roof instead of sharing its edges.
      for (const src of [wider, swapRoofs(wider)]) {
        const rp = planOf(moved(sceneOf(src), move));
        expect(rp.faces.map((f) => f.pitch)).toEqual([30]);
        expect(rp.hidden.map((h) => h.roof.roof)).toEqual([src === wider ? 1 : 0]);
      }
    },
    30000,
  );
  // One pitch over two depths gives two fitted slopes (heights are whole micrometres): still one plane.
  const shallow = "roof polygon (0,3000) (12000,3000) (12000,6000) (0,6000) rise up pitch 20 eaves 3000";
  const crossing = "roof polygon (4000,0) (7000,0) (7000,6000) (4000,6000) rise up pitch 20 eaves 3000";
  it.each(transforms)(
    "%s: two roofs in one plane over different depths both keep their arrow",
    (_, move) => {
      for (const src of [pair(full(20), shallow), pair(shallow, full(20)), pair(crossing, shallow)]) {
        const rp = planOf(moved(sceneOf(src), move));
        expect(rp.hidden).toEqual([]);
        expect(rp.faces.map((f) => f.pitch)).toEqual([20, 20]);
        for (const f of rp.faces) expect(f.arrow, src).toBeDefined();
        expect(rp.meetings.map((m) => m.above)).toEqual(["neither"]);
      }
    },
    30000,
  );
  // 29 degrees: the fitted plane reads a hair under its own eave there. At 30 it reads exactly level.
  const under29 = [
    "roof polygon (-1,0) (12001,0) (12001,6000) (-1,6000) rise up pitch 29 eaves 3000",
    "roof polygon (0,0) (12000,0) (12000,6000) (0,6000) rise up pitch 10 eaves 3000",
  ];
  // Between the two that cover it, a front of the lowest used to stay open for some micrometres at the eave.
  const underTwo = [
    "roof polygon (0,0) (6000,0) (6000,6000) (0,6000) rise up pitch 20 eaves 3000",
    "roof polygon (5500,0) (12000,0) (12000,6000) (5500,6000) rise up pitch 30 eaves 3000",
    "roof polygon (0,0) (12000,0) (12000,6000) (0,6000) rise up pitch 10 eaves 3000",
  ];
  const orders = <T>(all: T[]): T[][] =>
    all.length < 2 ? [all] : all.flatMap((x, i) => orders(all.filter((_, j) => j !== i)).map((o) => [x, ...o]));
  it.each(transforms)(
    "%s: a roof wholly under one or two steeper ones at its eave is reported, in every order",
    (_, move) => {
      for (const roofs of [...orders(under29), ...orders(underTwo)]) {
        const [first, ...others] = roofs;
        const src = pair(first as string, others.join("\n"));
        const scene = moved(sceneOf(src), move);
        const rp = planOf(scene);
        expect(
          rp.hidden.map((h) => h.roof.roof),
          src,
        ).toEqual([roofs.findIndex((r) => r.includes("pitch 10 "))]);
        expect(rp.faces.map((f) => f.pitch)).not.toContain(10);
      }
      const src = pair(underTwo[2] as string, `${underTwo[0]}\n${underTwo[1]}`);
      const scene = sceneOf(src);
      expect(check(planOf(scene), surfacesOf(src, WORLD, scene)).wrong.hidden).toEqual([]);
    },
    30000,
  );
  /**
   * Two roofs on one oblique eave, 5 up in 12: `[x0, x1]` of it is the steep one's, `deep` mm from eave to ridge.
   * Off the thirds of a millimetre a corner rounds, and the two eaves are no longer on one line. `off` moves it across.
   */
  const oblique = (x0: number, x1: number, deep: number, pitch: number, off = 0): string => {
    const at = (x: number, d: number): string =>
      `(${x - (5 * d) / 13},${((x * 5) / 12 + (12 * d) / 13 + off).toFixed(3)})`;
    return `roof polygon ${at(x0, 0)} ${at(x1, 0)} ${at(x1, deep)} ${at(x0, deep)} edges eave verge verge verge pitch ${pitch} eaves 3000`;
  };
  it.each(transforms)(
    "%s: an oblique eave whose corners round off the line is cut at the steeper roof's two ends",
    (_, move) => {
      const eave = (x: number): XY => [x * MM, Math.round((x * 5 * MM) / 12)];
      // The first pair rounds to two parallel lines a third of a micrometre apart; the others cross or miss.
      // The steep pairs are a micrometre out or in: read off its own edge, each plane is out by that times its slope.
      for (const [x0, x1, flat, steep, off] of [
        [3100, 9100, 20, 40, 0],
        [3101, 9100, 20, 40, 0],
        [3100, 8000, 20, 40, 0],
        [2400, 9500, 20, 40, 0],
        [2400, 9500, 60, 70, -0.001],
        [2400, 9500, 60, 70, 0.001],
        [2400, 9500, 20, 80, -0.001],
        [2400, 9500, 20, 80, 0.001],
        [2400, 9500, 80, 84, -0.001],
        [2400, 9500, 80, 84, 0.001],
      ] as const) {
        const src = pair(oblique(0, 12000, 6500, flat), oblique(x0, x1, 3250, steep, off));
        for (const [order, both] of [
          ["flat first", src],
          ["steep first", swapRoofs(src)],
        ] as const) {
          const rp = planOf(moved(sceneOf(both), move));
          const label = `${x0} to ${x1}, ${flat} and ${steep} degrees, ${off} mm, ${order}`;
          const free = move(eave(x0 > 12000 - x1 ? x0 / 2 : (x1 + 12000) / 2));
          const { head, reach } = rp.faces.find((f) => f.pitch === flat)?.arrow ?? {};
          expect(Math.hypot(free[0] - (head?.[0] ?? 0), free[1] - (head?.[1] ?? 0)), label).toBeLessThanOrEqual(1.5);
          expect(reach, label).toBe(6500000);
          // The whole eave is inked once, whoever inks it.
          const ink = rp.lines
            .filter((l) => l.kind === "eave")
            .map((l) => Math.hypot(l.a[0] - l.b[0], l.a[1] - l.b[1]));
          expect(ink, label).toHaveLength(order === "flat first" ? 1 : 3);
          expect(Math.abs(ink.reduce((s, l) => s + l, 0) - 13000 * MM), label).toBeLessThan(5);
        }
      }
    },
    30000,
  );
  it("two roofs of all but one pitch over each other: neither is hidden where the lower one runs level with the upper (RM9.523)", () => {
    // 0.02 degrees apart, the upper one passes over by a micrometre only some way up the verge.
    const eave = (corners: string, pitch: number): string =>
      `roof polygon ${corners} edges eave verge verge verge pitch ${pitch} eaves 3000`;
    const src = pair(
      eave("(20000,20000) (31951.28,13000.145) (34921.689,18071.706) (22970.409,25071.561)", 49.85),
      eave("(20476.137,19721.126) (30922.082,13602.944) (33337.223,17726.461) (22891.277,23844.643)", 49.83),
    );
    for (const both of [src, swapRoofs(src)]) {
      const scene = sceneOf(both);
      const rp = planOf(scene);
      expect(rp.hidden).toEqual([]);
      expect(check(rp, surfacesOf(both, WORLD, scene)).wrong.hidden).toEqual([]);
    }
  });
  it("a verge that leaves a rounded oblique eave a hair late shows nothing there (RM9.523)", () => {
    // Of a random run of covered roofs: what the plane read a hair out, or the crossing with the eave a hair up the
    // verge, left a strip of 1 to 2 micrometres at its foot, and the roof counted as seen.
    const eave = (corners: string, pitch: number): string =>
      `roof polygon ${corners} edges eave verge verge verge pitch ${pitch} eaves 3000`;
    const pairs = [
      [
        "(20699.621,18350.256) (23924.193,10746.537) (28999.945,12899.054) (25775.373,20502.773)",
        18.43,
        "(20000,20000) (24336.668,9773.901) (30756.942,12496.6) (26420.275,22722.7)",
        80.44,
      ],
      [
        "(20444.551,20132.223) (32293.52,23656.452) (30574.566,29435.822) (18725.598,25911.592)",
        31.71,
        "(20000,20000) (33154.326,23912.482) (31189.895,30517.184) (18035.568,26604.702)",
        40.73,
      ],
      [
        "(18675.573,20115.295) (7320.835,21103.759) (6838.08,15558.231) (18192.819,14569.768)",
        14.28,
        "(20000,20000) (6897.529,21140.608) (6293.895,14206.499) (19396.365,13065.891)",
        29.01,
      ],
    ] as const;
    for (const [low, flat, high, steep] of pairs) {
      const src = pair(eave(low, flat), eave(high, steep));
      expect(
        planOf(sceneOf(src)).hidden.map((h) => h.roof.roof),
        low,
      ).toEqual([0]);
      expect(
        planOf(sceneOf(swapRoofs(src))).hidden.map((h) => h.roof.roof),
        low,
      ).toEqual([1]);
    }
    // 5 mm past the end of the steep roof's eave the low one is seen.
    const [low, flat, high, steep] = pairs[1];
    const shorter = high.replace(
      "(33154.326,23912.482) (31189.895,30517.184)",
      "(32288.727,23655.027) (30324.296,30259.729)",
    );
    expect(planOf(sceneOf(pair(eave(low, flat), eave(shorter, steep)))).hidden).toEqual([]);
  });

  it.each(transforms)(
    "%s: a roof wholly under a steeper one on an oblique eave shows nothing at the eave",
    (_, move) => {
      for (const [flat, steep, off] of [
        [20, 40, 0],
        // A micrometre in: a strip that wide at the eave is written, and is seen.
        [20, 40, 0.001],
        [60, 70, -0.001],
        [60, 70, 0],
        [10, 80, -0.001],
        [10, 80, 0],
      ] as const) {
        const src = pair(oblique(100, 11900, 3250, flat), oblique(-1000, 12700, 3900, steep, off));
        for (const [low, both] of [
          [0, src],
          [1, swapRoofs(src)],
        ] as const) {
          const rp = planOf(moved(sceneOf(both), move));
          const label = `${flat} under ${steep} degrees, ${off} mm`;
          expect(
            rp.hidden.map((h) => h.roof.roof),
            label,
          ).toEqual(off > 0 ? [] : [low]);
          expect(
            rp.faces.map((f) => f.pitch).filter((p) => off <= 0 || p === steep),
            label,
          ).toEqual([steep]);
        }
      }
    },
    30000,
  );
  it.each(transforms)(
    "%s: of two roofs of one steep pitch, eaves a micrometre apart, the outer one is on top",
    (_, move) => {
      const at = (x: number, y: number): string => `(${x},${y.toFixed(3)})`;
      const roof = (corners: string, pitch: number): string =>
        `roof polygon ${corners} edges eave verge verge verge pitch ${pitch} eaves 3000`;
      for (const pitch of [70, 80])
        for (const deep of [2000, 3000])
          for (const off of [0.001, -0.001]) {
            const [u, v] = [0.6 * deep, 0.8 * deep + off];
            const small = [at(4000, 3000 + off), at(8000, 6000 + off), at(8000 - u, 6000 + v), at(4000 - u, 3000 + v)];
            const src = pair(roof("(0,0) (12000,9000) (9000,13000) (-3000,4000)", pitch), roof(small.join(" "), pitch));
            for (const [big, both] of [
              [0, src],
              [1, swapRoofs(src)],
            ] as const) {
              const rp = planOf(moved(sceneOf(both), move));
              const label = `${pitch} degrees, ${deep} deep, ${off} mm, big roof ${big}`;
              const head = (k: number) => rp.faces.find((f) => f.roof.roof === k)?.arrow?.head;
              expect(
                rp.hidden.map((h) => h.roof.roof),
                label,
              ).toEqual(off > 0 ? [1 - big] : []);
              expect(head(1 - big), label).toEqual(off > 0 ? undefined : move([6000000, 4499999]));
              // Both free ends are 5 m long.
              const mine = off > 0 ? [move([6000000, 4500000])] : [move([2000000, 1500000]), move([10000000, 7500000])];
              expect(mine, label).toContainEqual(head(big));
            }
          }
    },
    30000,
  );
  it("catches a short arrow planted back at the covered middle of a partly visible eave", () => {
    const scene = sceneOf(overlap);
    const rp = planOf(scene);
    const read = surfacesOf(overlap, WORLD, scene);
    expect(check(rp, read).wrong.arrows).toEqual([]);
    const planted = rp.faces.map((f) =>
      f.pitch === 20
        ? { ...f, arrow: { head: [6000000, 6000000] as XY, tail: [6000000, 5999999] as XY, reach: 2 } }
        : f,
    );
    expect(check({ ...rp, faces: planted }, read).wrong.arrows).toHaveLength(1);
  }, 30000);
  it("the independent grid catches the lost hidden row even with a spurious face", () => {
    const scene = sceneOf(covered);
    const read = surfacesOf(covered, WORLD, scene);
    const rp = planOf(scene);
    expect(check(rp, read).wrong.hidden).toEqual([]);
    const lost = { ...rp, hidden: [] };
    expect(check(lost, read).wrong.hidden).toHaveLength(1);
    const duplicate = planOf(sceneOf(pair(full(10), full(10))));
    const flat = duplicate.faces[1];
    if (!flat) throw new Error("missing second face");
    const fake = { ...flat, arrow: { head: [6000000, 6000000] as XY, tail: [6000000, 5999999] as XY, reach: 2 } };
    expect(check({ ...lost, faces: [...rp.faces, fake] }, read).wrong.hidden).toHaveLength(1);
  }, 30000);
});

describe("coverage inside the parapet", () => {
  const open = () =>
    built("parapet")
      .src.replace(
        /wall id=shell .*/,
        `wall id=n exterior thickness 200 height 3600 { (0,0) (8000,0) }
    wall id=e exterior thickness 200 height 3600 { (8000,0) (8000,6000) }
    wall id=s exterior thickness 200 height 3600 { (8000,6000) (0,6000) }
    wall id=w exterior thickness 200 height 3600 { (0,6000) (0,0) }`,
      )
      .replace("on shell at", "on n at");
  it.each(transforms)(
    "%s: four separate walls and an oblique cut across a closed wall",
    (_, move) => {
      const sliver = built("parapet").src.replace(
        /}\s*$/,
        `roof polygon (3000,1100) (3000,-1000) (5000,-1000) (5001,1100) edges verge verge verge eave pitch 5 eaves 5000
    }`,
      );
      for (const src of [open(), sliver]) {
        const rp = planOf(moved(sceneOf(src), move));
        expect(rp.noRoofWritten).toBe(false);
        expect(rp.wallFaces.some((f) => !f.under)).toBe(false);
      }
      expect(planOf(moved(sceneOf(open().replaceAll("7900", "4900")), move)).noRoofWritten).toBe(true);
    },
    30000,
  );
  it("charges the separate cuts for the outline that closes the gap", () => {
    const src = built("parapet")
      .src.replaceAll("7900", "4900")
      .replace(
        /}\s*$/,
        `roof polygon (4900,100) (7900,100) (7900,5900) (4900,5900)
    }`,
      );
    const rp = planOf(sceneOf(src));
    expect(rp.outlineOnly).toHaveLength(1);
    expect(rp.noRoofWritten).toBe(false);
    expect(rp.looks).toBe(8101);
  });
});

describe("separate walls with their own height that do not close", () => {
  const wall = (id: string, a: string, b: string): string =>
    `wall id=${id} exterior thickness 200 height 3600 { (${a}) (${b}) }`;
  const [n, e, s, w] = [
    wall("n", "0,0", "8000,0"),
    wall("e", "8000,0", "8000,6000"),
    wall("s", "8000,6000", "0,6000"),
    wall("w", "0,6000", "0,0"),
  ];
  const shed = `wall id=shed exterior thickness 200 { (20000,0) (24000,0) (24000,4000) (20000,4000) close }
    roof overhang 300 wall shed ridge x pitch 30 eaves 2600`;
  const flat = (x: number, y: number): string =>
    `roof polygon (100,100) (${x},100) (${x},${y}) (100,${y}) rise up pitch 5 eaves 3000`;
  const plan = (...parts: string[]): string => `plan "Yard" { units mm
    ${parts.join("\n    ")}
  }`;
  it.each(transforms)(
    "%s: three round a yard with no roof are a part with none, joined or drawn as one",
    (_, move) => {
      for (const parts of [
        [n, e, w, shed],
        ["wall id=u exterior thickness 200 height 3600 { (0,6000) (0,0) (8000,0) (8000,6000) }", shed],
        [wall("n", "0,0", "8000,3000"), wall("e", "8000,3000", "6000,8000"), wall("w", "-2000,5000", "0,0"), shed],
        [n, e, s, w, shed],
        [n, e, s, w, flat(7900, 5900), wall("a", "9000,3000", "12000,3000"), wall("b", "12000,3000", "12000,5000")],
      ])
        expect(planOf(moved(sceneOf(plan(...parts)), move)).noRoofWritten, parts.join("\n")).toBe(true);
    },
    30000,
  );
  it.each(transforms)(
    "%s: a roof between them or on the wall they join answers for all, and a straight wall asks for none",
    (_, move) => {
      for (const parts of [
        [n, e, w, flat(7900, 6000), shed],
        [n, e, w, "roof polygon (100,100) (7900,100) (7900,6000) (100,6000)", shed],
        // One and two more leaves outside the north wall, and a yard wall off the east one: no roof touches them.
        [n, e, s, w, flat(7900, 5900), wall("leaf", "0,-200", "8000,-200")],
        [n, e, s, w, flat(7900, 5900), wall("leaf", "0,-200", "8000,-200"), wall("leaf2", "0,-400", "8000,-400")],
        [n, e, s, w, flat(7900, 5900), wall("yard", "8000,3000", "12000,3000")],
        // A free wall encloses nothing while it runs straight: along an axis, oblique, and in two lengths.
        [n, e, s, w, flat(7900, 5900), wall("free", "9000,3000", "12000,3000")],
        [n, e, s, w, flat(7900, 5900), wall("free", "9000,3000", "12000,4250")],
        [
          n,
          e,
          s,
          w,
          flat(7900, 5900),
          wall("a", "9000,3000", "12100,4291.667"),
          wall("b", "12100,4291.667", "15000,5500"),
        ],
        // Whole millimetres put the joint 0.3 mm off the line, in two walls and in one with a short first length.
        [n, e, s, w, flat(7900, 5900), wall("a", "9000,3000", "12100,4292"), wall("b", "12100,4292", "15000,5500")],
        [
          n,
          e,
          s,
          w,
          flat(7900, 5900),
          "wall id=a exterior thickness 200 height 1800 { (9000,3000) (9310,3129) (15000,5500) }",
        ],
      ])
        expect(planOf(moved(sceneOf(plan(...parts)), move)).noRoofWritten, parts.join("\n")).toBe(false);
    },
    30000,
  );
});

describe("an outside wall that touches nothing (#1734)", () => {
  /** SunboX's house with a shed that stands apart and has no `roof`; `shed` is the shed's outline. */
  const withShed = (shed: string): string => `plan "House with a separate shed" {
  units mm
  level 1 "Ground floor" height 2600 {
    wall id=house exterior thickness 300 { (0,0) (9000,0) (9000,7000) (0,7000) close }
    room id=living at (0,0) size 9000x7000 label "Living" uses living
    wall id=shed exterior thickness 200 { ${shed} }
    roof overhang 300 wall house ridge x pitch 30 eaves 2600
  }
}`;
  /** The stretches drawn solid, each from its lower end, in order. */
  const open = (rp: RoofPlan): string[] =>
    rp.wallFaces
      .filter((f) => !f.under)
      .map((f) => [f.a, f.b].sort((p, q) => p[0] - q[0] || p[1] - q[1]).join(" "))
      .sort();
  const SHED = "(14000,1000) (17000,1000) (17000,4000) (14000,4000) close";
  const rect = (x0: number, y0: number, x1: number, y1: number): string[] =>
    [
      [x0, y0, x1, y0],
      [x1, y0, x1, y1],
      [x0, y1, x1, y1],
      [x0, y0, x0, y1],
    ]
      .map((l) => `${l.slice(0, 2)} ${l.slice(2)}`)
      .sort();

  it("a shed apart from the house is drawn whole, and the plan says a part has no roof", () => {
    const rp = planOf(sceneOf(withShed(SHED)));
    expect(open(rp)).toEqual(rect(13_900_000, 900_000, 17_100_000, 4_100_000));
    expect(rp.noRoofWritten).toBe(true);
    // The house's own lines are those of the plan without a shed.
    const alone = planOf(sceneOf(withShed(SHED).replace(/^ *wall id=shed .*\n/m, "")));
    expect(alone.noRoofWritten).toBe(false);
    expect(rp.wallFaces.filter((f) => f.under)).toEqual(alone.wallFaces);
    expect(rp.lines).toEqual(alone.lines);
  });
  it.each(transforms)("%s: the shed is drawn as it is turned", (_, move) => {
    const rp = planOf(moved(sceneOf(withShed(SHED)), move));
    expect(rp.wallFaces.filter((f) => !f.under)).toHaveLength(4);
    expect(rp.noRoofWritten).toBe(true);
  });
  it("a wall that does not close, and an oblique one, are drawn all round", () => {
    const strip = planOf(sceneOf(withShed("(14000,1000) (17000,1000)")));
    // A free end stops on its last point.
    expect(open(strip)).toEqual(rect(14_000_000, 900_000, 17_000_000, 1_100_000));
    const slant = planOf(sceneOf(withShed("(14000,1000) (16000,4000)")));
    expect(open(slant)).toHaveLength(4);
  });
  it("the same shed on two storeys is drawn once", () => {
    const wall = `wall id=shed exterior thickness 200 { ${SHED} }`;
    const src = withShed(SHED).replace(/}\s*$/, `  level 2 "Loft" height 2400 {\n    ${wall}\n  }\n}`);
    expect(open(planOf(sceneOf(src)))).toEqual(rect(13_900_000, 900_000, 17_100_000, 4_100_000));
  });
});

describe("each edge of the outer wall face against what its own box reaches (RM9.462)", () => {
  /** A storey of its own for each ring, so that the core joins none of them; plan axes, µm. */
  const faces = (...rings: Pt[][]): Scene3D => {
    const level = (l: number) =>
      `level ${l} height 2600 { wall id=a${l} exterior thickness 200 { (0,0) (4000,0) (4000,4000) (0,4000) close } }`;
    const scene = sceneOf(`plan "Rings" {\n  units mm\n  ${rings.map((_, i) => level(i + 1)).join("\n  ")}\n}`);
    scene.levels.forEach((l, i) => {
      l.footprint = [rings[i] as Pt[]];
    });
    return scene;
  };
  const M = 1_000_000;
  const lengths = (rp: RoofPlan): number[] =>
    rp.wallFaces.map((f) => Math.round(Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]))).sort((x, y) => x - y);
  const square = (x: number, y: number, w: number): Pt[] => [
    [x, y],
    [x + w, y],
    [x + w, y + w],
    [x, y + w],
  ];

  it.each(transforms)("%s: a side on the other's side, 1 µm apart and 1 µm over it", (_, move) => {
    const seen = (gap: number): number[] =>
      lengths(planOf(moved(faces(square(0, 0, 4 * M), square(4 * M + gap, M, 2 * M)), move)));
    // Touching: the shared 2 m belong to neither, and leave 1 m of the longer side above and below.
    expect(seen(0)).toEqual([M, M, 2 * M, 2 * M, 2 * M, 4 * M, 4 * M, 4 * M]);
    // Apart: both whole.
    expect(seen(1)).toEqual([2 * M, 2 * M, 2 * M, 2 * M, 4 * M, 4 * M, 4 * M, 4 * M]);
    // Over it: the smaller one's side is inside. The micrometre its two others go in is no nearer the inside than the
    // edge (`ON_EDGE_UM`), so they stay whole.
    expect(seen(-1)).toEqual([M, M, 2 * M, 2 * M, 2 * M, 4 * M, 4 * M, 4 * M]);
  });
  it.each(transforms)("%s: an oblique side shared in part, and apart by less than its box shows", (_, move) => {
    const below: Pt[] = [
      [0, 0],
      [4 * M, 0],
      [0, 4 * M],
    ];
    const above = (d: number): Pt[] => [
      [3 * M + d, M],
      [3 * M + d, 3 * M],
      [M + d, 3 * M],
    ];
    const root = Math.round(Math.SQRT2 * M);
    const seen = (d: number): number[] => lengths(planOf(moved(faces(below, above(d)), move)));
    expect(seen(0)).toEqual([root, root, 2 * M, 2 * M, 4 * M, 4 * M]);
    // The two sides' boxes overlap, but the sides are 0.7 µm apart: both whole.
    expect(seen(1)).toEqual([2 * M, 2 * M, 2_828_427, 4 * M, 4 * M, 5_656_854]);
  });
  it.each(transforms)("%s: a corner that only touches a side cuts nothing off", (_, move) => {
    const corner: Pt[] = [
      [4 * M, 2 * M],
      [5 * M, M],
      [5 * M, 3 * M],
    ];
    expect(lengths(planOf(moved(faces(square(0, 0, 4 * M), corner), move)))).toEqual([
      1_414_214,
      1_414_214,
      2 * M,
      4 * M,
      4 * M,
      4 * M,
      4 * M,
    ]);
  });
  it("curved and oblique walls under and beside roofs: the oracle finds nothing wrong", () => {
    const src = `plan "Curved" {
  units mm
  level 1 height 2600 {
    wall id=main exterior thickness 300 { (0,0) (8000,0) arc (8000,6000) radius 3000 (0,6000) close }
    wall id=turned exterior thickness 200 { (13000,2000) (16000,4000) (14000,7000) (11000,5000) close }
    wall id=round exterior thickness 200 { (3000,9000) arc (6000,9000) radius 1500 arc (3000,9000) radius 1500 }
    roof polygon (-500,-500) (8000,-500) (8000,6500) (-500,6500) rise up pitch 10 eaves 2600
  }
  level 2 height 2600 {
    wall id=up exterior thickness 300 { (2000,1000) (10000,1000) arc (10000,5000) radius 2000 (2000,5000) close }
    roof polygon (1500,500) (9000,500) (9000,5500) (1500,5500) rise left pitch 15 eaves 2600
  }
}`;
    const scene = sceneOf(src);
    const v = check(planOf(scene), surfacesOf(src, WORLD, scene));
    expect(v.wrong.wallFaces).toEqual([]);
    expect(v.counts.wallFaces).toBeGreaterThan(20);
  }, 30_000);
  it("the boxes are held to the limit before the edges are compared", () => {
    // 2000 edges round 1200 small rings: 2,400,000 boxes to look at, on far fewer looks before them.
    const scene = faces(square(0, 0, M));
    const round = Array.from({ length: 2000 }, (_, i): Pt => {
      const t = (2 * Math.PI * i) / 2000;
      return [Math.round(50 * M * Math.cos(t)), Math.round(50 * M * Math.sin(t))];
    });
    const small = Array.from({ length: 1200 }, (_, i) =>
      square(((i % 40) - 20) * 1_500_000, (Math.floor(i / 40) - 15) * 1_500_000, 100_000),
    );
    (scene.levels[0] as Scene3D["levels"][number]).footprint = [round, ...small];
    const G = 1201;
    const before = 2 * (2000 + 4 * 1200) + G * (G - 1);
    const boxes = 2000 * (2 + 1200);
    expect(before).toBeLessThan(MAX_VIEW_LOOKS);
    expect(roofPlan(scene)).toEqual({ tooLarge: true, looks: before + boxes, limit: MAX_VIEW_LOOKS });
  }, 30_000);
});
