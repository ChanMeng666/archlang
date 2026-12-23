/** Where a flat roof lies (card RM9.417, #2062): on the walls that carry it, a taller wall going through.
 * Heights below are the plans' own numbers, read back off the mesh. */
import { describe, expect, it } from "vitest";
import { adaptPlan, buildMesh, type Mesh3D, validateScene3D } from "../src/index.js";
import { checkShells } from "../src/node.js";
import { collectMesh } from "../src/mesh/build.js";
import { drawView } from "../src/section/draw.js";
import { measureRoof } from "./roof-opening-probe.js";

function built(source: string) {
  const r = adaptPlan(source);
  if (!r.ok) throw new Error(r.refusal.message);
  expect(validateScene3D(r.scene)).toEqual([]);
  const mesh = buildMesh(r.scene);
  expect(checkShells(mesh).failures).toEqual([]);
  expect(collectMesh(r.scene).mesh).toEqual(mesh);
  return { mesh, scene: r.scene, hit: measureRoof(mesh).hit, area: measureRoof(mesh).area };
}
/** The lowest and highest z (mm) of a node. */
const span = (m: Mesh3D, key: string): [number, number] => {
  const n = m.nodes.find((x) => x.key === key);
  if (!n) throw new Error(`no ${key}: ${m.nodes.map((x) => x.key).join(" ")}`);
  const z = n.shells.flatMap((s) => s.positions.filter((_, i) => i % 3 === 1)).map((v) => v / 1000);
  return [Math.min(...z), Math.max(...z)];
};
const rows = (m: Mesh3D, rule: string) => m.assumptions.filter((a) => a.rule === rule);

const shell = "wall id=shell exterior thickness 300 { (0,0) (9000,0) (9000,7000) (0,7000) close }";
const house = `${shell}
  room id=r at (0,0) size 9000x7000 label "House" uses living
  door id=front on shell at 1500 width 1000`;
const chimney =
  "wall id=chimney partition thickness 120 height 4200 { (6000,3000) (6600,3000) (6600,3600) (6000,3600) close }";
const plan = (body: string, upper = "") =>
  `plan "Flat" { units mm\n level 1 "Ground floor" height 2600 {\n ${body}\n }\n ${upper} }`;
const hole = 720 * 720;

describe("a flat roof lies on the walls that carry it", () => {
  it("lays `roof overhang` on its wall ring, the chimney going through (#2062)", () => {
    const { mesh, scene, hit, area } = built(plan(`${house}\n${chimney}\nroof overhang 500 wall shell`));
    expect(scene.levels[0]?.roofs[0]?.wall).toBe("shell");
    expect(span(mesh, "L1/roof:roof_1")).toEqual([2600, 2750]);
    expect(span(mesh, "L1/wall:chimney")).toEqual([0, 4200]);
    expect(area).toBeCloseTo(10300 * 8300 - hole, 3);
    expect(hit(6300, 3300)).toBeUndefined();
    expect(hit(5939, 3300)).toBeCloseTo(2750, 3);
    expect(rows(mesh, "roof-flat-height")).toMatchObject([
      { id: "roof_1", value: { bottom: 2600, from: "wall ring", wall: "shell" } },
    ]);
    expect(rows(mesh, "roof-opened-for-chimney")).toMatchObject([{ id: "roof_1", value: { wall: "chimney" } }]);
    expect(rows(mesh, "wall-through-roof")).toMatchObject([
      { id: "chimney", value: { top: 4200, roof_underside_low: 2600 } },
    ]);
  });

  it("lays the assumed roof at the storey height, the chimney going through (#2062)", async () => {
    const source = plan(`${house}\n${chimney}`);
    const { mesh, hit, area } = built(source);
    expect(span(mesh, "L1/roof:roof")).toEqual([2600, 2750]);
    expect(area).toBeCloseTo(9300 * 7300 - hole, 3);
    expect(hit(6300, 3300)).toBeUndefined();
    expect(rows(mesh, "roof-flat-height")).toMatchObject([
      { id: "roof", value: { bottom: 2600, from: "storey height" } },
    ]);
    const view = await drawView(source, { kind: "elevation", side: "bottom" });
    expect(view.ok).toBe(true);
    if (view.ok) expect(JSON.stringify(view.assumptions)).not.toContain("section-no-roof-written");
  });

  const garage = `wall id=garage exterior thickness 300 height 6000 { (20000,0) (26000,0) (26000,6000) (20000,6000) close }
    room id=g at (20000,0) size 6000x6000 label "Garage" uses garage`;

  it("lays a carport on its posts beside a taller garage (#2062)", () => {
    const posts = [
      [10000, 500],
      [13000, 500],
      [10000, 5500],
      [13000, 5500],
    ].map(([x, y], i) => `column id=p${i} at (${x},${y}) size 120x120`);
    const { mesh } = built(
      plan(`${house}\n${garage}\n${posts.join("\n")}\nroof polygon (9500,0) (13500,0) (13500,6000) (9500,6000)`),
    );
    expect(span(mesh, "L1/roof:roof_1")).toEqual([2600, 2750]);
    expect(span(mesh, "L1/column:p0")[1]).toBe(2600);
    expect(rows(mesh, "roof-flat-height")).toMatchObject([{ value: { bottom: 2600, from: "storey height" } }]);
    expect(rows(mesh, "wall-through-roof")).toEqual([]);
  });

  it("lays a polygon over a tall building on that building", () => {
    // Drawn on the ring's own centreline, and round it but not parallel to it.
    for (const [outline, from] of [
      ["(20000,0) (26000,0) (26000,6000) (20000,6000)", "wall ring"],
      ["(19000,-500) (27000,-900) (27000,7000) (19000,7000)", "walls under the outline"],
    ] as const) {
      const { mesh } = built(plan(`${garage}\n${house}\nroof polygon ${outline}`));
      expect(span(mesh, "L1/roof:roof_1"), from).toEqual([6000, 6150]);
      expect(rows(mesh, "roof-flat-height")).toEqual([]);
    }
  });

  it("goes past a tall wall the outline only laps: at the storey height, the wall through it", () => {
    // The canopy covers 3 m of the garage's 6 m side, right across the wall.
    const { mesh } = built(
      plan(`${house}\n${garage}\nroof polygon (17000,1000) (20150,1000) (20150,4000) (17000,4000)`),
    );
    expect(span(mesh, "L1/roof:roof_1")).toEqual([2600, 2750]);
    expect(rows(mesh, "wall-through-roof")).toMatchObject([{ id: "garage" }]);
    expect(rows(mesh, "roof-opened-for-chimney")).toEqual([]);
  });

  it("over walls of several heights takes the one most of them have, the lower on a tie, and says so", () => {
    const wall = (id: string, h: number, a: string, b: string) =>
      `wall id=${id} exterior thickness 200 height ${h} { ${a} ${b} }`;
    const four = (hs: number[]) =>
      [
        wall("n", hs[0]!, "(0,0)", "(6000,0)"),
        wall("e", hs[1]!, "(6200,200)", "(6200,4000)"),
        wall("s", hs[2]!, "(0,4200)", "(6000,4200)"),
        wall("w", hs[3]!, "(-200,200)", "(-200,4000)"),
      ].join("\n");
    const roof = "roof polygon (-900,-600) (7000,-500) (7000,5000) (-900,5000)";
    const most = built(plan(`${four([3000, 2400, 3000, 2400])}\n${roof}`)).mesh;
    expect(span(most, "L1/roof:roof_1")).toEqual([3000, 3150]);
    expect(rows(most, "roof-flat-height")).toMatchObject([
      { value: { bottom: 3000, from: "walls under the outline", other_heights: [2400] } },
    ]);
    const tie = built(plan(`${four([3000, 2400, 2400, 3000])}\n${roof}`)).mesh;
    expect(span(tie, "L1/roof:roof_1")).toEqual([2400, 2550]);
    expect(rows(tie, "wall-through-roof").map((a) => a.id)).toEqual(["n", "w"]);
  });

  it("keeps the roof of a lower wing on its own walls below an upper storey", () => {
    const upper = `level 2 "Upper floor" height 2600 {
      wall id=up exterior thickness 300 { (0,0) (4000,0) (4000,7000) (0,7000) close }
      room id=u at (0,0) size 4000x7000 label "Upper" uses living
    }`;
    const { mesh, hit } = built(
      plan(`${house}\n${chimney}\nroof polygon (4150,0) (9000,0) (9000,7000) (4150,7000)`, upper),
    );
    expect(span(mesh, "L1/roof:roof_1")).toEqual([2600, 2750]);
    expect(hit(6300, 3300)).toBeUndefined();
    expect(span(mesh, "L1/wall:chimney")[1]).toBe(4200);
    // The top storey's own, assumed: on its walls, with nothing to say about the height.
    expect(span(mesh, "L2/roof:roof")).toEqual([5200, 5350]);
    expect(rows(mesh, "roof-flat-height")).toHaveLength(1);
  });

  it("leaves a chimney that ends inside the roof closed", () => {
    const { mesh, hit } = built(plan(`${house}\n${chimney.replace("4200", "2700")}\nroof overhang 500 wall shell`));
    expect(hit(6300, 3300)).toBeCloseTo(2750, 3);
    expect(rows(mesh, "roof-chimney-closed")).toMatchObject([
      { value: { reason: "top does not clear the entire roof thickness" } },
    ]);
  });

  it("without a taller wall says nothing of the height, whole or low walls alike", () => {
    for (const [body, z] of [
      [`${house}\nroof overhang 500 wall shell`, 2600],
      [house, 2600],
      [house.replace("thickness 300", "thickness 300 height 2400"), 2400],
    ] as const) {
      const { mesh } = built(plan(body));
      const roof = mesh.nodes.find((n) => n.kind === "roof");
      expect(span(mesh, roof?.key ?? "")).toEqual([z, z + 150]);
      for (const rule of ["roof-flat-height", "wall-through-roof", "roof-opened-for-chimney"])
        expect(rows(mesh, rule)).toEqual([]);
    }
  });

  it("of two rings parallel to the outline names the nearer, turned and mirrored alike", () => {
    const inner =
      "wall id=core partition thickness 120 height 3300 { (3000,2000) (6000,2000) (6000,5000) (3000,5000) close }";
    const ring = "wall id=shell exterior thickness 300 { (0,0) (7000,-2000) (9000,5000) (2000,7000) close }";
    for (const body of [`${inner}\n${shell}`, ring, ring.replace(/\((-?\d+),(-?\d+)\)/g, "(-$1,$2)")]) {
      const { scene } = built(plan(`${body}\nroof overhang 400 wall shell`));
      expect(scene.levels[0]?.roofs[0]?.wall).toBe("shell");
    }
    const bad = structuredClone(built(plan(`${house}\nroof overhang 500 wall shell`)).scene);
    (bad.levels[0]?.roofs[0] as { wall?: string }).wall = "nowhere";
    expect(validateScene3D(bad).map((i) => i.path)).toEqual(["/levels/0/roofs/0/wall"]);
  });
});
