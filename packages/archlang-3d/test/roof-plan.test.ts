/**
 * The roof plan's geometry (card DS23, `docs/plans/drawing-set/design/roof-plan.md` §§ 5, 8, 9): issue #1734's plan
 * against § 5's table worked by hand, every plan that declares roof planes against an oracle that shares no code
 * with `src/roofplan/` (`roof-plan-oracle.ts`), the four faults § 9 plants, each found, and what each plan shows.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { resolvePlan } from "@chanmeng666/archlang";
import { describe, expect, it } from "vitest";
import { adaptPlan, type Scene3D } from "../src/index.js";
import { type RoofLine, type RoofPlan, roofPlan, roofPlanLooks } from "../src/roofplan/plan.js";
import { levelFigure, MAX_VIEW_LOOKS } from "../src/section/draw.js";
import { REPO, WORLD } from "./corpus.js";
import { check, FAULTS, surfacesOf } from "./roof-plan-oracle.js";

const ROOFS = join(dirname(fileURLToPath(import.meta.url)), "fixtures", "roofs");
const CORE = join(REPO, "test", "fixtures", "roof-planes");
/** Every plan that declares roof planes: the package's roof fixtures and the core's (no shipped example does). */
const PLANS: Readonly<Record<string, string>> = {
  "main-and-wing": join(ROOFS, "main-and-wing.arch"),
  "gable-cottage": join(ROOFS, "gable-cottage.arch"),
  "mono-canopy": join(ROOFS, "mono-canopy.arch"),
  veranda: join(ROOFS, "veranda.arch"),
  "gable-attic": join(ROOFS, "gable-attic.arch"),
  "entry-canopy": join(CORE, "entry-canopy.arch"),
  "gable-room": join(CORE, "gable-room.arch"),
  "measured-living-room": join(CORE, "measured-living-room.arch"),
};
const source = (name: string): string => readFileSync(PLANS[name] as string, "utf8");
function sceneOf(src: string): Scene3D {
  const r = adaptPlan(src, { world: WORLD });
  if (!r.ok) throw new Error(r.refusal.code);
  return r.scene;
}
function planOf(scene: Scene3D): RoofPlan {
  const rp = roofPlan(scene);
  if ("tooLarge" in rp) throw new Error(`refused at ${rp.looks} looks`);
  return rp;
}
const built = (name: string): { src: string; scene: Scene3D; rp: RoofPlan } => {
  const src = source(name);
  const scene = sceneOf(src);
  return { src, scene, rp: planOf(scene) };
};
const MM = 1000;
const deg = (d: number): number => (d * Math.PI) / 180;
const span = (l: { a: number[]; b: number[] }, k: 0 | 1): [number, number] =>
  [l.a[k] as number, l.b[k] as number].sort((x, y) => x - y) as [number, number];

describe("#1734's main gable with a wing: § 5's table by hand", () => {
  // The wall rings' centrelines and thicknesses are the plan's; the outer wall face is half a wall out.
  const HALF = 420 / 2;
  const main = { x0: 0 - HALF, x1: 11500 + HALF, y0: 4400 - HALF, y1: 11940 + HALF, over: 400 };
  const wing = { x0: 5900 - HALF, x1: 11500 + HALF, y0: 0 - HALF, y1: 4400 + HALF, over: 350 };
  const ridgeY = (main.y0 + main.y1) / 2;
  const ridgeZ = 1250 + Math.tan(deg(37)) * (ridgeY - main.y0);
  const wingX = (wing.x0 + wing.x1) / 2;
  const wingZ = 2550 + Math.tan(deg(20)) * (wingX - wing.x0);
  const { rp } = built("main-and-wing");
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
    expect(levelFigure(r?.za as number)).toBe("+4.249");
    expect(rp.marks.find((m) => m.kind === "ridge" && m.roof?.id === "roof_1")?.z).toBe(r?.za);
  });

  it("the wing's ridge: x 8700 from y −560 to 4960, at +3.646", () => {
    const [r] = lines("roof_2", "ridge");
    expect(lines("roof_2", "ridge")).toHaveLength(1);
    expect([r?.a[0], r?.b[0]]).toEqual([wingX * MM, wingX * MM]);
    expect(span(r as RoofLine, 1)).toEqual([(wing.y0 - wing.over) * MM, (wing.y1 + wing.over) * MM]);
    for (const z of [r?.za, r?.zb]) expect(Math.abs((z as number) - wingZ * MM)).toBeLessThanOrEqual(1);
    expect(levelFigure(r?.za as number)).toBe("+3.646");
  });

  it("four eaves at the outer wall face: +1.250 twice, +2.550 twice", () => {
    const eaves = rp.marks.filter((m) => m.kind === "eaves");
    expect(eaves.map((m) => [m.roof?.id, levelFigure(m.z), m.source])).toEqual([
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

  it("the wing stands above the main roof wherever they overlap, and its outline is whole", () => {
    // Over the overlap (y 3790..4960) the main roof rises from its overhang's edge; the wing's lowest is its eaves' edge.
    const mainTop = 1250 + Math.tan(deg(37)) * (wing.y1 + wing.over - main.y0);
    const wingLow = 2550 - Math.tan(deg(20)) * wing.over;
    expect(mainTop).toBeLessThan(wingLow);
    expect(rp.meetings).toEqual([
      {
        roofs: [
          { level: 2, roof: 0, id: "roof_1" },
          { level: 2, roof: 1, id: "roof_2" },
        ],
        box: [5340 * MM, 3790 * MM, 12060 * MM, 4960 * MM],
        above: "second",
      },
    ]);
    expect(rp.lines.filter((l) => l.roof.id === "roof_2")).toHaveLength(7);
  });

  it("pitches 37.0° and 20.0°, from the planes", () => {
    expect(rp.faces.map((f) => [f.roof.id, f.pitch])).toEqual([
      ["roof_1", 37],
      ["roof_1", 37],
      ["roof_2", 20],
      ["roof_2", 20],
    ]);
  });
});

describe("the oracle finds nothing wrong on any plan that declares roof planes, and looks at something", () => {
  it.each(Object.keys(PLANS).map((n) => [n] as const))(
    "%s",
    (name) => {
      const { src, scene, rp } = built(name);
      const v = check(rp, surfacesOf(src, WORLD, scene));
      expect(v.wrong).toEqual({ lines: [], undrawn: [], arrows: [], pitches: [], eaves: [] });
      // A check that measured nothing is not a check.
      expect(v.counts.lines).toBeGreaterThan(0);
      expect(v.counts.arrows).toBeGreaterThan(0);
      expect(v.counts.pitches).toBeGreaterThan(0);
      expect(v.counts.eaves).toBeGreaterThan(0);
    },
    60_000,
  );
  it("checks hidden stretches where a plan hides any", () => {
    for (const name of ["main-and-wing", "measured-living-room"]) {
      const { src, scene, rp } = built(name);
      expect(check(rp, surfacesOf(src, WORLD, scene)).counts.undrawn, name).toBeGreaterThan(0);
    }
  }, 60_000);
});

describe("each fault § 9 plants is found, and only once it is planted", () => {
  const { src, scene, rp } = built("main-and-wing");
  const all = surfacesOf(src, WORLD, scene);
  const green = check(rp, all);

  it("an arrow turned round", () => {
    expect(green.wrong.arrows).toEqual([]);
    expect(check(FAULTS.arrowsReversed(rp), all).wrong.arrows.length).toBeGreaterThan(0);
  });
  it("hiding by the order of writing, not by height", () => {
    // The plan writes the main roof first and the wing over it, so by order the wing hides the main roof as height
    // does. Written the other way round, the order puts the main roof on top: the same roof plan by height, and a
    // wrong one by order.
    const [mainRoof, wingRoof] = src.split("\n").filter((l) => l.trim().startsWith("roof "));
    const swapped = src
      .replace(mainRoof as string, "\u0000")
      .replace(wingRoof as string, mainRoof as string)
      .replace("\u0000", wingRoof as string);
    expect(swapped).not.toBe(src);
    const sc = sceneOf(swapped);
    const right = planOf(sc);
    const geometry = (p: RoofPlan): string[] => p.lines.map((l) => `${l.kind} ${l.a} ${l.b} ${l.za} ${l.zb}`).sort();
    expect(geometry(right)).toEqual(geometry(rp));
    const both = surfacesOf(swapped, WORLD, sc);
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
});

describe("what each plan shows", () => {
  const ref = (level: number, roof: number, id: string) => ({ level, roof, id });

  it("gable-cottage: the eaves the storey's height, the chimney standing through with its top", () => {
    const { rp } = built("gable-cottage");
    expect(rp.marks.filter((m) => m.kind === "eaves").map((m) => [levelFigure(m.z), m.source])).toEqual([
      ["+2.600", "storey"],
      ["+2.600", "storey"],
    ]);
    expect(rp.marks.filter((m) => m.kind === "ridge").map((m) => levelFigure(m.z))).toEqual(["+4.974"]);
    // `ch`: its outer face and its flue, eight edges, all seen, its top written once.
    expect(rp.wallTops.filter((t) => t.wall.id === "ch")).toHaveLength(8);
    expect(rp.marks.filter((m) => m.kind === "wall-top").map((m) => [m.wall?.id, levelFigure(m.z)])).toEqual([
      ["ch", "+5.600"],
    ]);
    // The chimney's ring stands inside the house: it is no outer wall face.
    expect(rp.wallFaces).toHaveLength(4);
    expect(rp.wallFaces.every((f) => f.under)).toBe(true);
    expect(rp.noRoofWritten).toBe(false);
  });

  it("mono-canopy: one face, its high side written, the house's walls under no roof, the arrow as short as the canopy is deep", () => {
    const { rp } = built("mono-canopy");
    expect(rp.marks.map((m) => [m.kind, levelFigure(m.z)])).toEqual([
      ["high", "+2.664"],
      ["eaves", "+2.400"],
    ]);
    expect(rp.wallFaces.map((f) => f.under)).toEqual([false, false, false, false]);
    expect(rp.noRoofWritten).toBe(true);
    // 1.5 m deep: the arrow's reach is its depth, the arrow half of it.
    expect(rp.faces.map((f) => [f.pitch, f.arrow?.reach])).toEqual([[10, 1500 * MM]]);
    expect(rp.faces[0]?.arrow).toMatchObject({ head: [4000 * MM, 7600 * MM], tail: [4000 * MM, 6850 * MM] });
  });

  it("veranda: an `edges` roof's outline only, its joins not drawn yet; the house's walls under no roof", () => {
    const { rp } = built("veranda");
    expect(rp.lines.some((l) => l.kind === "ridge")).toBe(false);
    expect(rp.lines.map((l) => l.kind).sort()).toEqual(["eave", "eave", "eave", "verge", "verge", "wall", "wall"]);
    // The core's two hips, and the 0.35 mm piece where they meet the wall, each once.
    expect(rp.joinsNotDrawn.map((j) => [j.kind, j.plane, j.edge])).toEqual([
      ["hip", 0, 3],
      ["hip", 0, 4],
      ["hip", 1, 2],
    ]);
    expect(rp.faces.map((f) => f.pitch)).toEqual([7, 7, 7]);
    expect(rp.marks.filter((m) => m.kind === "eaves").map((m) => [levelFigure(m.z), m.source])).toEqual([
      ["+2.500", "edge"],
      ["+2.500", "edge"],
      ["+2.500", "edge"],
    ]);
    // The two storeys' rings are one: drawn once, under no roof.
    expect(rp.wallFaces).toHaveLength(4);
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
    expect(rp.marks.filter((m) => m.kind === "eaves").map((m) => levelFigure(m.z))).toEqual(["+0.600", "+0.600"]);
    expect(rp.lines.filter((l) => l.kind === "eave").map((l) => levelFigure(l.za))).toEqual(["+0.100", "+0.100"]);
    expect(rp.marks.filter((m) => m.kind === "ridge").map((m) => levelFigure(m.z))).toEqual(["+3.800"]);
  });

  it("measured-living-room: the lower roof wholly under the upper, two roofs named alike told apart by storey", () => {
    const { rp } = built("measured-living-room");
    expect(rp.hidden).toEqual([{ roof: ref(1, 0, "roof_1"), by: [ref(2, 0, "roof_1")] }]);
    expect(rp.lines.every((l) => l.roof.level === 2)).toBe(true);
    expect(rp.faces.map((f) => f.roof)).toEqual([ref(2, 0, "roof_1")]);
    expect(rp.marks.map((m) => [m.kind, m.roof?.level, levelFigure(m.z)])).toEqual([
      ["high", 2, "+10.300"],
      ["eaves", 2, "+4.000"],
    ]);
    expect(rp.meetings.map((m) => m.above)).toEqual(["second"]);
  });

  it("gable-attic: the roof carried onto the attic drawn once, from its own storey; the attic's gable walls no boxes", () => {
    const { scene, rp } = built("gable-attic");
    expect(scene.levels[1]?.carried).toHaveLength(1);
    expect(new Set(rp.lines.map((l) => `${l.roof.level}#${l.roof.roof}`))).toEqual(new Set(["2#0"]));
    expect(rp.marks.filter((m) => m.kind === "ridge").map((m) => levelFigure(m.z))).toEqual(["+4.038"]);
    // The attic's gable walls lie on and inside the storey below's ring: the outer face is that ring alone.
    expect(rp.wallFaces).toEqual([
      { a: [-200 * MM, -200 * MM], b: [9200 * MM, -200 * MM], under: true },
      { a: [9200 * MM, -200 * MM], b: [9200 * MM, 7200 * MM], under: true },
      { a: [9200 * MM, 7200 * MM], b: [-200 * MM, 7200 * MM], under: true },
      { a: [-200 * MM, 7200 * MM], b: [-200 * MM, -200 * MM], under: true },
    ]);
    // `ch3`, the attic's chimney, stands through the roof: its top 2.570 + 2.100.
    expect(rp.marks.filter((m) => m.kind === "wall-top").map((m) => [m.wall, levelFigure(m.z)])).toEqual([
      [{ level: 3, id: "ch3" }, "+4.670"],
    ]);
  });
});

/**
 * The looks each plan costs (§ 8), counted before any stretch is worked out: far below the limit. A row moves with
 * the plan or with the count's rule, only with the reason in the commit.
 */
const LOOKS: ReadonlyArray<readonly [plan: string, looks: number]> = [
  ["main-and-wing", 11625],
  ["gable-cottage", 9854],
  ["mono-canopy", 345],
  ["veranda", 4290],
  ["gable-attic", 29705],
  ["entry-canopy", 1162],
  ["gable-room", 387],
  ["measured-living-room", 6073],
];
describe("the count against the limit", () => {
  it.each(LOOKS)("%s", (name, looks) => {
    const { scene, rp } = built(name);
    expect(rp.looks).toBe(looks);
    expect(roofPlanLooks(scene)).toBe(looks);
    expect(looks).toBeLessThan(MAX_VIEW_LOOKS);
  });
  it("past the limit, refuses with the count and works nothing out", () => {
    const { scene } = built("main-and-wing");
    expect(roofPlan(scene, 1000)).toEqual({ tooLarge: true, looks: 11625, limit: 1000 });
    // Past it already in the boxes alone, it stops there.
    const r = roofPlan(scene, 10);
    expect(r).toMatchObject({ tooLarge: true, limit: 10 });
    expect((r as { looks: number }).looks).toBeLessThan(11625);
  });
});

describe("a roof plane's declared datum in the Scene3D", () => {
  it.each(Object.keys(PLANS).map((n) => [n] as const))(
    "%s: each plane's is the core's, in micrometres",
    (name) => {
      const src = source(name);
      const scene = sceneOf(src);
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
