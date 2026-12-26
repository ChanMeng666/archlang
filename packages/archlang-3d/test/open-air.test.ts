/** The assumed flat roof stays off a walled garden, a courtyard and a wing wall (card RM9.547). */
import { describe, expect, it } from "vitest";
import { adaptPlan, buildMesh, type Scene3D } from "../src/index.js";
import { collectMesh } from "../src/mesh/build.js";
import { openAir } from "../src/mesh/open-air.js";
import { SlabCuts } from "../src/mesh/slab-cuts.js";
import { checkShells } from "../src/node.js";
import { drawView } from "../src/section/draw.js";
import { orientations } from "./attic-plans.js";
import { measureRoof } from "./roof-opening-probe.js";

const RULE = "roof-open-to-sky";

function sceneOf(source: string): Scene3D {
  const r = adaptPlan(source);
  if (!r.ok) throw new Error(r.refusal.message);
  return r.scene;
}
function roofOf(source: string) {
  const mesh = buildMesh(sceneOf(source));
  expect(checkShells(mesh).failures).toEqual([]);
  const { hit, area } = measureRoof(mesh);
  const said = mesh.assumptions.filter((a) => a.rule.startsWith(RULE));
  return { hit, area: Math.round(area), said };
}

const living = `room id=liv polygon (0,0) (8000,0) (8000,5000) (0,5000) label "Living" uses living`;
const shell = (height = "") =>
  `wall id=house exterior thickness 300 ${height} { (0,0) (8000,0) (8000,5000) (0,5000) close }`;
const garden = (tail = "thickness 200 height 1800", category = "exterior") =>
  `wall id=garden ${category} ${tail} { (0,5000) (0,11000) (8000,11000) (8000,5000) }`;
const lawn = "outdoor lawn id=lawn polygon (100,5150) (7900,5150) (7900,10900) (100,10900)";
const plan = (...body: string[]) => `plan "T" {\n units mm\n height 2800\n ${body.join("\n ")}\n}`;
const HOUSE = 8300 * 5300;

describe("the assumed flat roof is open over a garden (RM9.547)", () => {
  it.each([
    ...orientations,
    ["turned the other way", (x: number, y: number) => [y, -x]],
    ["upside down", (x: number, y: number) => [x, -y]],
  ] as const)("covers the house and nothing of a walled garden, %s", (_, turn) => {
    const source = plan(living, shell(), garden(), lawn).replace(
      /\((-?\d+),(-?\d+)\)/g,
      (_, x, y) => `(${turn(Number(x), Number(y)).join(",")})`,
    );
    const { hit, area, said } = roofOf(source);
    expect(area).toBe(HOUSE);
    expect(hit(...(turn(4000, 2500) as [number, number]))).toBeCloseTo(2950, 6);
    expect(hit(...(turn(4000, 5140) as [number, number]))).toBeCloseTo(2950, 6);
    expect(hit(...(turn(4000, 8000) as [number, number]))).toBeUndefined();
    expect(hit(...(turn(0, 8000) as [number, number]))).toBeUndefined();
    expect(said).toMatchObject([{ rule: RULE, id: "L1", value: { area_mm2: 7800 * 5750, walls: ["garden"] } }]);
  });

  it.each([
    ["without a lawn", [shell(), garden()]],
    ["written before the house", [garden(), shell(), lawn]],
    ["with walls a millimetre under the roof", [shell(), garden("thickness 200 height 2799"), lawn]],
    ["with walls as high as the house", [shell(), garden("thickness 200"), lawn]],
    ["with walls higher than the house", [shell(), garden("thickness 200 height 3600"), lawn]],
    ["with a small lawn in it", [shell(), garden("thickness 200"), "outdoor lawn id=l at (1000,6000) size 2000x1000"]],
    ["on a lawn that goes under the house", [shell(), garden(), "outdoor lawn id=l at (-2000,-2000) size 14000x15000"]],
    ["within garden walls", [shell(), garden("thickness 200", "garden")]],
  ])("does the same for a garden %s", (_, body) => {
    expect(roofOf(plan(living, ...body)).area).toBe(HOUSE);
  });

  it.each([
    ["thin", [shell("height 2500"), garden("thickness 200")], 0],
    ["thicker than the house's, with a corner of it", [shell("height 2500"), garden("thickness 400")], 350],
    ["as thick and written first, with a corner of it", [garden("thickness 300"), shell("height 2500")], 300],
  ])("lies on the house where that is lower than the garden's walls, %s", (_, walls, corner) => {
    const { hit, area, said } = roofOf(plan(living, ...walls, lawn));
    // Such a wall owns either corner, as wide as this, and stands up through the roof there.
    expect(area).toBe(HOUSE - 2 * corner ** 2);
    expect(hit(-140, 4000)).toBeCloseTo(2650, 6);
    expect(hit(4000, 2500)).toBeCloseTo(2650, 6);
    expect(said[0]?.value).toEqual({ area_mm2: expect.any(Number), walls: ["garden"] });
  });

  it("leaves no splinter of roof round a garden turned by 30 degrees", () => {
    const [c, n] = [Math.cos(Math.PI / 6), 0.5];
    const source = plan(living, shell(), garden(), lawn).replace(/\((-?\d+),(-?\d+)\)/g, (_, x, y) => {
      const [a, b] = [Number(x), Number(y)];
      return `(${Math.round(a * c - b * n)},${Math.round(a * n + b * c)})`;
    });
    const { area, hit } = roofOf(source);
    expect(Math.abs(area - HOUSE)).toBeLessThan(HOUSE / 1000);
    expect(hit(4000 * c - 8000 * n, 4000 * n + 8000 * c)).toBeUndefined();
    const [lv] = sceneOf(source).levels;
    const pieces = lv && openAir(lv, () => "none", new SlabCuts())?.roofed;
    expect(pieces).toHaveLength(1);
  });

  it("says in the ledger that the roof is not the whole footprint", () => {
    const ring = (...body: string[]) =>
      buildMesh(sceneOf(plan(living, shell(), ...body))).assumptions.find((a) => a.rule === "roof-default-footprint");
    expect(ring()?.value).toBe("wall footprint");
    expect(ring(garden(), lawn)?.value).toBe("wall footprint but what is open to the sky");
  });

  it("ends at the wall between where one ring goes round the house and the garden", () => {
    const { area } = roofOf(
      plan(
        living,
        "wall id=all exterior thickness 300 { (0,0) (8000,0) (8000,11000) (0,11000) close }",
        "wall id=back exterior thickness 100 { (0,5000) (8000,5000) }",
        "outdoor lawn id=lawn at (150,5050) size 7700x5800",
      ),
    );
    expect(area).toBe(8300 * 5200);
  });

  it("covers a wall behind its lining", () => {
    const inner = `room id=liv at (250,250) size 7500x4500 label "Living" uses living`;
    const lining = "wall id=lin partition thickness 100 { (200,200) (7800,200) (7800,4800) (200,4800) close }";
    expect(roofOf(plan(inner, shell(), lining, garden(), lawn)).area).toBe(HOUSE);
  });

  it("opens a courtyard in the middle of a house", () => {
    const { area, hit } = roofOf(
      plan(
        `room id=ring polygon (0,0) (9000,0) (9000,3000) (3000,3000) (3000,6000) (9000,6000) (9000,9000) (0,9000) label "Living" uses living`,
        `room id=east at (6000,3000) size 3000x3000 label "Study" uses office`,
        "wall id=out exterior thickness 300 { (0,0) (9000,0) (9000,9000) (0,9000) close }",
        "wall id=in exterior thickness 200 { (3000,3000) (6000,3000) (6000,6000) (3000,6000) close }",
        "outdoor paving id=yard at (3100,3100) size 2800x2800",
      ),
    );
    expect(area).toBe(9300 * 9300 - 2800 * 2800);
    expect(hit(4500, 4500)).toBeUndefined();
    expect(hit(4500, 3050)).toBeCloseTo(2950, 6);
  });

  it("opens a yard with a raised bed standing in it", () => {
    const { area, hit } = roofOf(
      plan(
        `room id=liv polygon (0,0) (9000,0) (9000,6000) (0,6000) label "Living" uses living`,
        "wall id=out exterior thickness 300 { (0,0) (9000,0) (9000,12000) (0,12000) close }",
        "wall id=mid exterior thickness 300 { (0,6000) (9000,6000) }",
        "wall id=bed exterior thickness 200 height 500 { (3000,8000) (6000,8000) (6000,10000) (3000,10000) close }",
        "outdoor paving id=yard at (150,6150) size 8700x5700",
      ),
    );
    expect(area).toBe(9300 * 6300);
    expect(hit(4500, 9000)).toBeUndefined();
  });

  it.each([
    ["in line with a facade", "{ (8000,5000) (13000,5000) }"],
    ["square to it", "{ (4000,5000) (4000,9000) }"],
    ["at a slant", "{ (8000,5000) (11000,9000) }"],
  ])("leaves a low wing wall bare, %s", (_, line) => {
    const { area, said } = roofOf(plan(living, shell(), `wall id=wing exterior thickness 200 height 1800 ${line}`));
    expect(area).toBe(HOUSE);
    expect(said).toMatchObject([{ value: { walls: ["wing"] } }]);
  });

  it("leaves a low wing wall bare beside a round house", () => {
    const round =
      "wall id=house exterior thickness 300 { (4000,0) arc(-4000,0) radius 4000 arc(4000,0) radius 4000 close }";
    const disc = `room id=liv circle at (0,0) radius 4000 label "Living" uses living`;
    const wing = "wall id=wing exterior thickness 200 height 1800 { (4000,0) (9000,0) }";
    const bare = roofOf(plan(disc, round));
    const { area, hit, said } = roofOf(plan(disc, round, wing));
    expect(Math.abs(area - bare.area)).toBeLessThan(1000);
    expect(hit(4300, 0)).toBeUndefined();
    expect(said).toMatchObject([{ value: { walls: ["wing"] } }]);
  });

  it("opens a yard that one low wall closes between three of the house", () => {
    const u = "(0,0) (9000,0) (9000,6000) (6000,6000) (6000,3000) (3000,3000) (3000,6000) (0,6000)";
    const { area, hit } = roofOf(
      plan(
        `room id=liv polygon ${u} label "Living" uses living`,
        `wall id=house exterior thickness 300 { ${u} close }`,
        "wall id=mouth exterior thickness 200 height 1800 { (3000,6000) (6000,6000) }",
      ),
    );
    expect(hit(4500, 4500)).toBeUndefined();
    expect(hit(4500, 6000)).toBeUndefined();
    expect(area).toBe(9300 * 6300 - 2700 * 3000);
  });

  it("takes a balcony for no sign of the sky", () => {
    const { area, said } = roofOf(
      plan(living, shell(), garden("thickness 200"), "outdoor balcony id=b at (100,5150) size 7800x5750"),
    );
    expect(area).toBe(HOUSE + 8200 * 5950);
    expect(said).toEqual([]);
  });

  it("covers a detached house in a closed garden, and nothing round it", () => {
    const ring = "{ (-4000,-4000) (12000,-4000) (12000,9000) (-4000,9000) close }";
    for (const wall of ["exterior thickness 200 height 1800", "garden thickness 200"]) {
      const { area, hit } = roofOf(plan(living, shell(), `wall id=garden ${wall} ${ring}`));
      expect(area, wall).toBe(HOUSE);
      expect(hit(-2000, 0), wall).toBeUndefined();
    }
  });

  it("opens a yard behind a curved wall", () => {
    const bow = "wall id=garden exterior thickness 200 height 1800 { (0,5000) arc (8000,5000) radius 4000 ccw }";
    const bows = [bow, bow.replace(" ccw", " cw")].map((w) => roofOf(plan(living, shell(), w)));
    // One of the two bulges away from the house, the other lies over its room.
    const out = bows.find((b) => b.said.some((a) => (a.value as { area_mm2?: number }).area_mm2));
    expect(Math.abs((out?.area ?? 0) - HOUSE)).toBeLessThan(1000);
    expect(out?.hit(4000, 7000)).toBeUndefined();
  });

  it.each([
    ["thinner than the house's", 200, 5250],
    ["as thick as the house's", 300, 5300],
    ["thicker than the house's", 500, 5400],
  ])("leaves a low wall against the house bare, %s", (_, t, y) => {
    const low = `wall id=low exterior thickness ${t} height 500 { (0,${y}) (12000,${y}) }`;
    const { area, hit, said } = roofOf(plan(living, shell(), low));
    expect(area).toBe(HOUSE);
    expect(hit(4000, y)).toBeUndefined();
    expect(said).toMatchObject([{ value: { walls: ["low"] } }]);
  });

  it("names a wall that stands in the open along a part of it", () => {
    const wing = "wall id=long exterior thickness 300 { (0,0) (8000,0) (8000,9000) }";
    const rest = "wall id=rest exterior thickness 300 { (8000,5000) (0,5000) (0,0) }";
    const low = "wall id=g exterior thickness 200 height 1800 { (8000,9000) (0,9000) (0,5000) }";
    const { area, said } = roofOf(plan(living, wing, rest, low));
    expect(area).toBe(HOUSE);
    expect(said).toMatchObject([{ value: { walls: ["g"], walls_in_part: ["long"] } }]);
  });

  it("opens a terrace behind its parapet on the top storey", () => {
    const { hit } = roofOf(`plan "T" {
      units mm
      level 1 "Ground" height 2800 {
        wall id=g exterior thickness 300 { (0,0) (8000,0) (8000,9000) (0,9000) close }
        room id=low at (0,0) size 8000x9000 label "Living" uses living
      }
      level 2 "Upper" height 2600 {
        wall id=u exterior thickness 300 { (0,0) (8000,0) (8000,5000) (0,5000) close }
        wall id=p exterior thickness 200 height 1000 { (0,5000) (0,9000) (8000,9000) (8000,5000) }
        room id=bed at (0,0) size 8000x5000 label "Bedroom" uses bedroom
        outdoor deck id=t at (100,5150) size 7800x3750
      }
    }`);
    expect(hit(4000, 2500)).toBeGreaterThan(5000);
    expect(hit(4000, 7000)).toBeUndefined();
    expect(hit(100, 7000)).toBeUndefined();
  });
});

describe("the drawings of a plan with a garden (RM9.547)", () => {
  // `drawView` cuts these solids.
  it("cut and show the roof the preview has: the house's alone", () => {
    const scene = sceneOf(plan(living, shell(), garden(), lawn));
    const { mesh, solids } = collectMesh(scene);
    expect(mesh).toEqual(buildMesh(scene));
    const roofs = solids.filter((s) => s.kind === "roof");
    expect(roofs).toHaveLength(1);
    const ys = roofs.flatMap((s) => s.rings.flat().map((p) => p[1] / 1000));
    expect([Math.min(...ys), Math.max(...ys)]).toEqual([-150, 5150]);
  });
});

describe("a curved facade beside a wing wall (RM9.547)", () => {
  it("meets the roof with no line across it, as it does alone", () => {
    const round = [
      "wall id=house exterior thickness 300 { (4000,0) arc(-4000,0) radius 4000 arc(4000,0) radius 4000 close }",
      `room id=liv circle at (0,0) radius 4000 label "Living" uses living`,
    ];
    const wing = "wall id=wing exterior thickness 200 height 1800 { (4000,0) (9000,0) }";
    /** The lines as long on the sheet (1:50) as the house is wide. */
    const across = (...body: string[]) => {
      const r = drawView(plan(...body), { kind: "elevation", side: "bottom" });
      if (!r.ok) throw new Error(r.refusal.message);
      const long = (kind: string): number[] =>
        (r.svg.match(new RegExp(`class="${kind}" d="[^"]*"`, "g")) ?? [])
          .flatMap((d) => [...d.matchAll(/M([\d.]+) [\d.]+H([\d.]+)/g)])
          .map(([, a, b]) => Math.abs(Number(b) - Number(a)))
          .filter((l) => l > 160);
      // The drawing has lines at all: the roof's own is in the outline, 8300 mm at 1:50.
      expect(long("outline")).toEqual([expect.closeTo(166, 2)]);
      return long("edge").length;
    };
    expect(across(...round, wing)).toBe(0);
    expect(across(...round)).toBe(0);
  });
});

describe("the assumed flat roof stays as it was (RM9.547)", () => {
  it.each([
    ["a plot's lawn", "outdoor lawn id=plot at (-1000,-1000) size 10000x7000"],
    ["a larger plot's lawn", "outdoor lawn id=plot at (-9000,-9000) size 30000x30000"],
  ])("over a house with no room on %s", (_, ground) => {
    const { area, said } = roofOf(plan(shell(), ground));
    expect(area).toBe(HOUSE);
    expect(said).toEqual([]);
  });

  it("over a top storey of a stair alone on a deck", () => {
    const { hit, said } = roofOf(`plan "T" {
      units mm
      level 1 "Ground" height 2800 {
        wall id=g exterior thickness 300 { (0,0) (10000,0) (10000,8000) (0,8000) close }
        room id=low at (0,0) size 10000x8000 label "Living" uses living
      }
      level 2 "Roof" height 2600 {
        wall id=s exterior thickness 200 { (1000,1000) (5000,1000) (5000,4000) (1000,4000) close }
        outdoor deck id=t at (0,0) size 10000x8000
      }
    }`);
    expect(hit(3000, 2500)).toBeGreaterThan(5000);
    expect(said).toEqual([]);
  });

  it.each([13_000, 11_000, 7000])("over a garage with no room that a driveway %i long runs into", (long) => {
    const { area, said } = roofOf(
      plan(
        `room id=liv at (0,0) size 8000x6000 label "Living" uses living`,
        "wall id=house exterior thickness 300 { (0,0) (12000,0) (12000,6000) (0,6000) close }",
        "wall id=p partition thickness 100 { (8000,0) (8000,6000) }",
        `outdoor driveway id=d at (8500,150) size 3000x${long}`,
      ),
    );
    expect(area).toBe(12300 * 6300);
    expect(said).toEqual([]);
  });

  it("over a shed on its own paving", () => {
    const { area, said } = roofOf(
      plan(
        "wall id=house exterior thickness 300 { (0,0) (10000,0) (10000,8000) (0,8000) close }",
        "wall id=shed exterior thickness 300 { (14000,0) (17000,0) (17000,3000) (14000,3000) close }",
        "outdoor paving id=pad at (13700,-300) size 3600x3600",
      ),
    );
    expect(area).toBe(10300 * 8300 + 3300 * 3300);
    expect(said).toEqual([]);
  });

  it("over a house with no room and a small patio in it", () => {
    const source = plan(shell(), "outdoor patio id=t at (150,150) size 3000x3000");
    const { area, said } = roofOf(source);
    expect(area).toBe(HOUSE);
    expect(said).toEqual([]);
    expect(toldOf(source)).toEqual([{ areas: 1, area_mm2: 7700 * 4700 }]);
  });

  it("over a hall with no room where the partition is higher than the house", () => {
    const wall = (id: string, line: string) => `wall id=${id} exterior thickness 300 height 2600 { ${line} }`;
    const { area, said } = roofOf(
      plan(
        half,
        across(),
        wall("a", "(0,0) (8000,0)"),
        wall("b", "(0,0) (0,5000)"),
        wall("c", "(0,5000) (5000,5000)"),
        wall("d", "(5000,5000) (8000,5000)"),
        wall("e", "(8000,0) (8000,5000)"),
      ),
    );
    expect(area).toBeGreaterThan(HOUSE - 4 * 150 * 150 - 1);
    expect(said).toEqual([]);
  });

  it("over the gap between a low outer wall and the rooms", () => {
    const rooms = [250, 4050].map(
      (x, i) => `room id=r${i} at (${x},250) size 3700x4500 label "Living ${i}" uses living`,
    );
    const { area, said } = roofOf(
      plan(
        ...rooms,
        "wall id=house exterior thickness 200 height 2500 { (0,0) (8000,0) (8000,5000) (0,5000) close }",
        "wall id=p partition thickness 100 { (4000,0) (4000,5000) }",
      ),
    );
    expect(area).toBe(8200 * 5200);
    expect(said).toEqual([]);
  });

  it("over the cavity between a low outer wall and its lining", () => {
    const inner = `room id=liv at (450,450) size 7100x4100 label "Living" uses living`;
    const lining = "wall id=lin partition thickness 250 { (325,325) (7675,325) (7675,4675) (325,4675) close }";
    const { hit, said } = roofOf(plan(inner, shell("height 2500"), lining));
    // From the middle of the house out to its corner, across the lining, the cavity and the outer wall.
    for (let k = 0; k <= 1; k += 1 / 256) {
      expect(hit(4000 - 4140 * k, 2500 - 2640 * k), `${k}`).toBeCloseTo(2950, 6);
      expect(hit(4000 - 4140 * k, 2500), `${k}`).toBeCloseTo(2950, 6);
    }
    expect(said).toEqual([]);
  });

  it("over a low outer wall behind a taller lining", () => {
    const inner = `room id=liv at (400,400) size 7200x4200 label "Living" uses living`;
    const lining = "wall id=lin partition thickness 250 { (275,275) (7725,275) (7725,4725) (275,4725) close }";
    expect(roofOf(plan(inner, shell("height 2500"), lining)).area).toBe(HOUSE);
  });

  it("and says nothing of holes where the storey draws walls alone", () => {
    expect(toldOf(plan(shell()))).toEqual([]);
    expect(toldOf(plan(shell(), "outdoor lawn id=l at (9000,0) size 3000x3000"))).toHaveLength(1);
  });

  /** What the ledger tells of an area with no room that the roof covers. */
  const toldOf = (source: string) =>
    buildMesh(sceneOf(source)).assumptions.flatMap((a) => (a.rule === "roof-over-no-room" ? [a.value] : []));

  it("no longer where the plan writes a roof over a part of it: a canopy leaves the garden as open (RM9.574)", () => {
    // Until card RM9.574 a roof written on any storey kept the outline whole: this plan had the slab over its garden
    // at 2950 and no row. The slab is for what has a room and no written roof, so it reads as with no canopy.
    const canopy = "roof polygon (1000,-1500) (3000,-1500) (3000,-150) (1000,-150) ridge x pitch 20";
    const { hit, said } = roofOf(plan(living, shell(), garden(), lawn, canopy));
    expect(hit(4000, 2500)).toBeCloseTo(2950, 6);
    expect(hit(4000, 8000)).toBeUndefined();
    expect(said).toMatchObject([{ rule: RULE, id: "L1", value: { area_mm2: 7800 * 5750, walls: ["garden"] } }]);
    // A yard that nothing says is one keeps the slab and is told, as below.
    expect(toldOf(plan(living, shell(), garden("thickness 200"), canopy))).toEqual([
      { areas: 1, area_mm2: 7800 * 5750 },
    ]);
  });

  it("over a yard that nothing says is one, and the ledger tells", () => {
    const source = plan(living, shell(), garden("thickness 200"));
    expect(roofOf(source).area).toBe(HOUSE + 8200 * 5950);
    expect(toldOf(source)).toEqual([{ areas: 1, area_mm2: 7800 * 5750 }]);
    // A shaft is no yard, and nothing needs to be said of it.
    const shaft = "wall id=s partition thickness 100 { (6000,3000) (6700,3000) (6700,3700) (6000,3700) close }";
    const l = "(0,0) (8000,0) (8000,5000) (6700,5000) (6700,3000) (6000,3000) (6000,5000) (0,5000)";
    const room = `room id=liv polygon ${l} label "Living" uses living`;
    expect(toldOf(plan(room, shell(), shaft))).toEqual([]);
  });

  const half = `room id=liv at (0,0) size 5000x5000 label "Living" uses living`;
  const across = (h = "") => `wall id=p partition thickness 100 ${h} { (5000,0) (5000,5000) }`;
  it.each([
    ["over a hall with no room", [half, shell(), across()]],
    ["over a hall of a house lower than its storey", [half, shell("height 2500"), across("height 2500")]],
    ["over a hall on the plot's lawn", [half, shell(), across(), "outdoor lawn id=l at (-900,-900) size 9800x6800"]],
    [
      "over a low wall in a room",
      [living, shell(), "wall id=i partition thickness 100 height 1100 { (3000,2000) (5000,2000) }"],
    ],
    [
      "over low walls and no room",
      [
        "wall id=a exterior thickness 200 { (0,0) (5000,0) }",
        "wall id=b exterior thickness 200 height 900 { (2000,0) (2000,3000) }",
      ],
    ],
    ["over a yard beside the house", [living, shell(), "outdoor lawn id=l at (200,5150) size 7000x3000"]],
  ])("%s", (_, body) => {
    const scene = sceneOf(plan(...body));
    const [lv] = scene.levels;
    if (!lv) throw new Error("no storey");
    expect(openAir(lv, () => "none", new SlabCuts())).toMatchObject({ area: 0, out: new Set() });
    expect(buildMesh(scene).assumptions.filter((a) => a.rule.startsWith(RULE))).toEqual([]);
  });

  it("where the allowance does not reach to tell", () => {
    // Lower than the storey, so that the roof's height asks which of the walls is a chimney.
    const [lv] = sceneOf(plan(living, shell("height 2500"), garden(), lawn)).levels;
    if (!lv) throw new Error("no storey");
    const read = (cuts: SlabCuts) => openAir(lv, () => (cuts.charge(1) ? "none" : undefined), cuts);
    expect(read(new SlabCuts())?.area).toBe(7800 * 5750 * 1e6);
    // Refused at any one of its charges, the answer is that it cannot tell, never half of one.
    for (const once of [false, true]) {
      let asked = 0;
      for (let stop = 0; ; stop++) {
        const cuts = new SlabCuts();
        const charge = cuts.charge.bind(cuts);
        asked = 0;
        cuts.charge = (n) => {
          const at = asked++;
          return charge(at < stop || (once && at > stop) ? n : Number.POSITIVE_INFINITY);
        };
        const said = read(cuts);
        if (asked <= stop) break;
        expect(said, `${stop}`).toBeUndefined();
      }
      expect(asked).toBeGreaterThan(50);
    }
  }, 60_000);
});
