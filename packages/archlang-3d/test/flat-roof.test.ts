/** Where a flat roof lies (card RM9.417, #2062): on what carries it, a taller wall going through.
 * Heights below are the plans' own numbers, read back off the mesh. */
import { describe as describePlan, makeVirtualWorld } from "@chanmeng666/archlang";
import { describe, expect, it, vi } from "vitest";
import { adaptPlan, buildMesh, type Mesh3D, type Scene3D, validateScene3D } from "../src/index.js";
import { checkShells } from "../src/node.js";
import { collectMesh } from "../src/mesh/build.js";
import { flatHeight } from "../src/mesh/flat-roof.js";
import { RoofCuts } from "../src/mesh/roof.js";
import * as slab from "../src/mesh/slab.js";
import * as overlap from "../src/scene3d/overlap.js";
import type { Polygon, Pt } from "../src/scene3d/types.js";
import { drawView } from "../src/section/draw.js";
import { house as storeyHouse, orientations, strip } from "./attic-plans.js";
import { measureRoof } from "./roof-opening-probe.js";

vi.mock("@chanmeng666/archlang", async (original) => {
  const core = await original<typeof import("@chanmeng666/archlang")>();
  return { ...core, describe: vi.fn(core.describe) };
});

function sceneOf(source: string): Scene3D {
  const r = adaptPlan(source);
  if (!r.ok) throw new Error(r.refusal.message);
  expect(validateScene3D(r.scene)).toEqual([]);
  return r.scene;
}
function meshOf(scene: Scene3D) {
  const mesh = buildMesh(scene);
  expect(checkShells(mesh).failures).toEqual([]);
  expect(collectMesh(scene).mesh).toEqual(mesh);
  return { mesh, scene, hit: measureRoof(mesh).hit, area: measureRoof(mesh).area };
}
const built = (source: string) => meshOf(sceneOf(source));

/** The area (mm²) in which an upright face of a roof lies in one of a wall and looks the same way. */
function flush(m: Mesh3D): number {
  const faces = (kind: string) =>
    m.nodes
      .filter((n) => n.kind === kind)
      .flatMap((n) => n.shells)
      .flatMap(({ positions: p, indices }) =>
        Array.from({ length: indices.length / 3 }, (_, t) => {
          const at = [0, 1, 2].map((k) => [0, 1, 2].map((c) => p[3 * indices[3 * t + k]! + c]!));
          const [a, b, c] = at as [number[], number[], number[]];
          const [u, v] = [b, c].map((q) => q.map((x, k) => x - a[k]!)) as [number[], number[]];
          const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
          const len = Math.hypot(...n);
          const [nx, ny, nz] = n.map((x) => x / len) as [number, number, number];
          return { nx, nz, ny, d: nx * a[0]! + nz * a[2]!, at };
        }).filter((f) => Math.abs(f.ny) < 1e-9),
      );
  const walls = faces("wall");
  let shared = 0;
  for (const r of faces("roof"))
    for (const w of walls)
      if (r.nx * w.nx + r.nz * w.nz > 1 - 1e-9 && Math.abs(r.d - w.d) < 2) {
        const on = (f: typeof r) => ({
          outer: f.at.map((q): [number, number] => [q[0]! * -r.nz + q[2]! * r.nx, q[1]!]),
        });
        shared += overlap.overlapArea(on(r), on(w));
      }
  return shared / 1e6;
}
const turnedBy = (source: string, turn: (x: number, y: number) => readonly [number, number]) =>
  source.replace(/\((-?\d+),(-?\d+)\)/g, (_, x, y) => `(${turn(Number(x), Number(y)).join(",")})`);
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

it("counts a two-point wall once when choosing the flat roof height", () => {
  const { mesh } = built(
    plan(`wall id=a exterior thickness 200 height 3000 { (0,0) (4000,0) }
          wall id=b exterior thickness 200 height 2400 { (0,2000) (2500,2000) close }
          roof polygon (-200,-200) (4200,-200) (4200,2200) (-200,2200)`),
  );
  expect(span(mesh, "L1/roof:roof_1")).toEqual([3000, 3150]);
});

describe("listed roof support", () => {
  const listed = `wall id=n exterior thickness 400 height 2300 { (0,0) (4485,0) }
    wall id=e exterior thickness 415 height 2300 { (4485,7540) (4485,0) }
    wall id=s exterior thickness 420 height 2300 { (4485,7540) (0,7540) }
    wall id=w exterior thickness 400 height 2750 { (0,0) (0,7540) }
    wall id=other exterior thickness 300 height 4200 { (8000,0) (8000,7540) }
    roof overhang 400 wall (n,e,s,w)`;
  const source = (extra = "") => `plan "Listed" { units mm
    level 1 height 3000 { ${listed}${extra} }
  }`;
  it("ignores an unrelated taller wall and validates each listed name on this level", () => {
    const { mesh, scene } = built(source());
    const roof = scene.levels[0]!.roofs[0]!;
    expect(roof.walls).toEqual(["n", "e", "s", "w"]);
    expect(roof.wall).toBeUndefined();
    expect(span(mesh, "L1/roof:roof_1")).toEqual([2300, 2450]);
    expect(rows(mesh, "roof-flat-height")).toMatchObject([{ value: { other_heights: [2750] } }]);
    expect(span(built(source().replace("height 2750", "height 2100")).mesh, "L1/roof:roof_1")).toEqual([2300, 2450]);
    for (const bad of ["absent", "s"]) {
      roof.walls![3] = bad;
      expect(JSON.stringify(validateScene3D(scene))).toContain("/roofs/0/walls/3");
    }
  });
  it.each([3500, 900])("matches the polygon scene, mesh and ledger with a %i mm west wall", (height) => {
    const outline = "roof polygon (-600,-600) (5092.5,-600) (5092.5,8150) (-600,8150)";
    const selector = "roof overhang 400 wall (n,e,s,w)";
    // Pad inside the clause so the source spans also match.
    const padded = selector.replace("400", "400".padEnd(3 + outline.length - selector.length));
    for (const top of ["", " eaves 2750"]) {
      const s = source(top)
        .replaceAll("height 2300", "height 2600")
        .replace("height 2750", `height ${height}`)
        .replace(/ {4}wall id=other[^\n]*\n/, "");
      const list = sceneOf(s.replace(selector, padded));
      const polygon = sceneOf(s.replace(selector, outline));
      const mesh = buildMesh(list);
      expect(mesh).toEqual(buildMesh(polygon));
      // Only the written selector supplies ordered ids. Compare everything else.
      const roof = list.levels[0]!.roofs[0]!;
      expect(roof.walls).toEqual(["n", "e", "s", "w"]);
      delete roof.walls;
      expect(list).toEqual(polygon);
      // 4485 + 7540 + 4485 mm at 2600 against 7540 at the other height.
      expect(span(mesh, "L1/roof:roof_1")).toEqual([2600, 2750]);
      expect(rows(mesh, "roof-flat-height")).toMatchObject([
        {
          value: top
            ? { bottom: 2600, from: "written top", top: 2750, slab: 150 }
            : { bottom: 2600, from: "longest walls under the outline", other_heights: [height] },
        },
      ]);
      expect(rows(mesh, "wall-through-roof").map((r) => r.id)).toEqual(height === 3500 ? ["w"] : []);
      expect(rows(mesh, "roof-flat-gap").map((r) => r.value)).toEqual(
        top && height === 900 ? [{ gap: 1700, walls: ["w"] }] : [],
      );
    }
  });
  it("reads a pitched circuit from an imported, reflected module", () => {
    const world = makeVirtualWorld({ "m.arch": `plan "Module" { units mm\n${listed} ridge x pitch 37 eaves 1250\n}` });
    const r = adaptPlan(
      'plan "Placed" { units mm\nimport "m.arch" as m\nplace m() as h at (10000,10000) rotate 90 mirror x\n}',
      { world },
    );
    if (!r.ok) throw new Error(r.refusal.message);
    expect(validateScene3D(r.scene)).toEqual([]);
    expect(r.scene.levels[0]!.roofs[0]!.walls).toEqual(["h.n", "h.e", "h.s", "h.w"]);
  });
  it("keeps the full circuit and fractional outline beside pitched planes", () => {
    const { scene } = built(source(" ridge x pitch 37 eaves 1250 ceiling 1340"));
    const roof = scene.levels[0]!.roofs[0]!;
    expect(roof.walls).toEqual(["n", "e", "s", "w"]);
    expect(roof.ring).toContainEqual([5092500, 8150000]);
    expect(roof.planes).toHaveLength(2);
  });
});

describe("a flat roof with a written height (RM9.464)", () => {
  const ring = (id: string, x: number, h = "") =>
    `wall id=${id} exterior thickness 300 ${h} { (${x},0) (${x + 6000},0) (${x + 6000},5000) (${x},5000) close }
    room id=r_${id} at (${x},0) size 6000x5000 label "R ${id}" uses garage`;
  const inside = (x: number, tail = "") =>
    `roof polygon (${x + 150},150) (${x + 5850},150) (${x + 5850},4850) (${x + 150},4850) ${tail}`;
  const walls = ring("g", 0, "height 4000");
  /** The roof's nodes without what names their height in the ledger. */
  const nodes = (source: string) => built(source).mesh.nodes;
  const roofSpan = (body: string) => span(built(plan(body)).mesh, "L1/roof:roof_1");

  it("has its top there behind a parapet, which keeps the wall's own height (#2062)", () => {
    const { mesh, scene, area } = built(plan(`${walls}\n${inside(0, "eaves 3700")}`));
    expect(scene.levels[0]?.roofs[0]).toMatchObject({ form: "flat", top: 3_700_000 });
    expect(span(mesh, "L1/roof:roof_1")).toEqual([3550, 3700]);
    expect(span(mesh, "L1/wall:g")).toEqual([0, 4000]);
    expect(area).toBeCloseTo(5700 * 4700, 3);
    expect(flush(mesh)).toBe(0);
    expect(rows(mesh, "roof-flat-height")).toMatchObject([
      { id: "roof_1", value: { bottom: 3550, from: "written top", top: 3700, slab: 150 } },
    ]);
    // Without the clause it lies at the storey height, as before.
    const bare = built(plan(`${walls}\n${inside(0)}`));
    expect(bare.scene.levels[0]?.roofs[0]).not.toHaveProperty("top");
    expect(span(bare.mesh, "L1/roof:roof_1")).toEqual([2600, 2750]);
  });

  it("the height an unwritten roof has, written, builds the same roof; and it is the low side of a pitch 1", () => {
    for (const roof of ["roof overhang 500", inside(0)])
      expect(nodes(plan(`${ring("g", 0)}\n${roof} eaves 2750`))).toEqual(nodes(plan(`${ring("g", 0)}\n${roof}`)));
    const mono = built(plan(`${walls}\n${inside(0, "rise up pitch 1 eaves 3700")}`));
    expect(mono.hit(3000, 4849)).toBeCloseTo(3700, 0);
  });

  it("follows every written number: above, at and below the walls' top and the storey height", () => {
    for (const top of [100, 2000, 2600, 2750, 3999.5, 4000, 4000.5, 4150, 4500, 100000]) {
      expect(roofSpan(`${walls}\n${inside(0, `eaves ${top}`)}`)).toEqual([top - 150, top]);
      expect(roofSpan(`${walls}\nroof overhang 500 eaves ${top}`)[1]).toBe(top);
    }
  });

  it("a higher wall goes through it, and walls and posts keep their own height under or over it", () => {
    const through = (body: string) => {
      const { mesh } = built(plan(body));
      return [span(mesh, "L1/wall:g")[1], rows(mesh, "wall-through-roof").length];
    };
    expect(through(`${walls}\nroof overhang 500 eaves 3700`)).toEqual([4000, 1]);
    expect(through(`${walls}\nroof overhang 500 eaves 4150`)).toEqual([4000, 0]);
    // Without a height of its own a wall stands to its storey's, where a pitched roof would take it along.
    expect(through(`${ring("g", 0)}\nroof overhang 500 eaves 3000`)).toEqual([2600, 0]);
    expect(through(`${ring("g", 0)}\nroof overhang 500 eaves 2400`)).toEqual([2600, 1]);
    const post = built(
      plan(`${ring("g", 0)}\ncolumn id=p at (8000,500) size 120x120
      roof polygon (6150,0) (8650,0) (8650,5000) (6150,5000) eaves 2400`),
    );
    expect(span(post.mesh, "L1/column:p")).toEqual([0, 2600]);
    expect(span(post.mesh, "L1/roof:roof_1")).toEqual([2250, 2400]);
  });

  it("is opened by a chimney, and keeps an outline that turns in and a ring left open", () => {
    const stack =
      "wall id=c partition thickness 120 height 5000 { (3000,2000) (3600,2000) (3600,2600) (3000,2600) close }";
    const { mesh, hit } = built(plan(`${walls}\n${stack}\n${inside(0, "eaves 3700")}`));
    expect(rows(mesh, "roof-opened-for-chimney")).toHaveLength(1);
    expect(hit(3300, 2300)).toBeUndefined();
    expect(hit(1000, 1000)).toBeCloseTo(3700, 3);
    const bent = `wall id=g exterior thickness 300 height 4000 { (0,0) (6000,0) (6000,5000) (3000,5000) (3000,3000) (0,3000) close }
      room id=a at (0,0) size 6000x3000 label "A" uses garage
      roof polygon (150,150) (5850,150) (5850,4850) (3150,4850) (3150,2850) (150,2850) eaves 3700`;
    expect(roofSpan(bent)).toEqual([3550, 3700]);
    expect(built(plan(bent)).hit(1000, 4000)).toBeUndefined();
    const open = `wall id=g exterior thickness 300 height 4000 { (6000,5000) (0,5000) (0,0) (6000,0) }
      room id=a at (0,0) size 6000x5000 label "A" uses garage\n${inside(0, "eaves 3700")}`;
    expect(roofSpan(open)).toEqual([3550, 3700]);
  });

  it("stands beside a pitched roof, and each storey's is measured from its own floor", () => {
    const wing = ring("w", 6000);
    const beside = built(
      plan(`${ring("g", 0)}\n${wing}\nroof overhang 400 wall g ridge y pitch 30 eaves 2600
      roof polygon (6550,150) (11850,150) (11850,4850) (6550,4850) eaves 2900`),
    );
    expect(span(beside.mesh, "L1/roof:roof_2")).toEqual([2750, 2900]);
    expect(beside.scene.levels[0]?.roofs[0]).not.toHaveProperty("top");
    const two = built(
      plan(
        `${ring("g", 0)}\n${wing}\n${inside(6000, "eaves 2500")}`,
        `level 2 "Upper" height 2700 {\n${ring("u", 0, "height 3300")}\n${inside(0, "eaves 3000")}\n}`,
      ),
    );
    expect(span(two.mesh, "L1/roof:roof_1")).toEqual([2350, 2500]);
    expect(span(two.mesh, "L2/roof:roof_1")).toEqual([2600 + 2850, 2600 + 3000]);
  });

  it("is as high turned and mirrored", () => {
    const source = plan(`${walls}\n${inside(0, "eaves 3700")}`).replace(/ room [^\n]*/g, "");
    for (const turn of [
      (x: number, y: number) => [-x, y] as const,
      (x: number, y: number) => [x, -y] as const,
      (x: number, y: number) => [-y, x] as const,
    ])
      expect(span(built(turnedBy(source, turn)).mesh, "L1/roof:roof_1")).toEqual([3550, 3700]);
  });

  it("section, elevation and roof plan have the new height", async () => {
    const cut = (tail: string) =>
      plan(`${ring("g", 0)}\nroof overhang 500 ${tail}`, "section A (3000,-1500)->(3000,6500) look east");
    const texts = async (source: string, ask: Parameters<typeof drawView>[1]) => {
      const view = await drawView(source, ask);
      if (!view.ok) throw new Error(view.refusal.message);
      return view.svg;
    };
    for (const ask of [{ kind: "section" }, { kind: "elevation", side: "bottom" }] as const) {
      expect(await texts(cut(""), ask)).toContain("+2.750");
      const high = await texts(cut("eaves 3100"), ask);
      expect(high).toContain("+3.100");
      expect(high).not.toContain("+2.750");
      expect(await texts(cut("eaves 2750"), ask)).toBe(await texts(cut(""), ask));
    }
    // A roof plan needs a pitched roof somewhere. The flat one is an outline there, and its note gives the level.
    const roofs = (tail: string) =>
      plan(
        `${ring("g", 0)}`,
        `level 2 "Upper" height 2700 {\n${ring("g", 0)}\n${ring("w", 6000)}
        roof overhang 400 wall g ridge y pitch 30 eaves 2600\n${inside(6400, tail)}\n}`,
      );
    const says = "Roof roof_2 is flat, its top at +5.500: its outline only, and it hides nothing.";
    const declared = "Roof roof_2 declares no planes: its outline only, with no fall or level, and it hides nothing.";
    const [bare, high] = [
      await texts(roofs(""), { kind: "roof-plan" }),
      await texts(roofs("eaves 2900"), { kind: "roof-plan" }),
    ];
    expect(high).toContain(says);
    expect(high).not.toContain(declared);
    expect(bare).toContain(declared);
  });

  it("says it is written, not assumed", () => {
    const flat = (tail: string) => {
      const { levels, meta } = sceneOf(plan(`${walls}\n${inside(0, tail)}`));
      return [levels[0]?.roofs[0]?.provenance, meta.assumptions.filter((a) => a.kind === "roof")];
    };
    expect(flat("eaves 3700")).toEqual([
      "authored",
      [
        {
          kind: "roof",
          id: "roof_1",
          field: "form",
          value: { form: "flat", top_mm: 3700 },
          provenance: "authored",
          rule: "roof-flat-written",
        },
      ],
    ]);
    expect(flat("")).toMatchObject(["default", [{ provenance: "default", rule: "roof-default-flat" }]]);
  });

  it("one written lower than its own 150 mm has a row and a note, on any storey (RM9.493)", () => {
    const at = (top: number) => `${ring("g", 0)}\nroof overhang 500 eaves ${top}`;
    const sunk = (source: string) => rows(built(source).mesh, "roof-flat-below-floor").map((a) => [a.id, a.value]);
    expect(sunk(plan(at(100)))).toEqual([["roof_1", 50]]);
    expect(sunk(plan(ring("low", 0), `level 2 "Upper" height 2700 {\n${at(100)}\n}`))).toEqual([["roof_1", 50]]);
    for (const top of [150, 2600]) expect(sunk(plan(at(top)))).toEqual([]);
    const view = drawView(plan(at(100)), { kind: "elevation", side: "bottom" });
    if (!view.ok) throw new Error(view.refusal.message);
    expect(view.notes.map((n) => n.en).join(" ")).toContain("written lower than its own thickness above the floor");
  });

  it("a row names the walls and posts that end below it, and the sheet says so", async () => {
    const gap = (body: string, upper = "") =>
      rows(built(plan(body, upper && `level 2 "Upper" height 2700 {\n${upper}\n}`)).mesh, "roof-flat-gap").map(
        (a) => a.value,
      );
    const low = ring("g", 0);
    const over = (top: number) => `${low}\nroof overhang 500 eaves ${top}`;
    expect(gap(over(3700))).toEqual([{ gap: 950, walls: ["g"] }]);
    expect(gap(`${low}\n${inside(0, "eaves 3700")}`)).toEqual([{ gap: 950, walls: ["g"] }]); // along its inner faces
    expect(gap(over(2752))).toEqual([{ gap: 2, walls: ["g"] }]);
    for (const top of [2400, 2750, 2751]) expect(gap(over(top))).toEqual([]);
    expect(gap(`${low}\nroof overhang 500`)).toEqual([]);
    // Behind a parapet: a partition as low as the plan writes it is no gap, one left to the storey is.
    const inner = (h: string) =>
      `${walls}\nwall id=p partition thickness 100 ${h} { (3000,150) (3000,4850) }\n${inside(0, "eaves 3700")}`;
    expect(gap(inner("height 2100"))).toEqual([]);
    expect(gap(inner(""))).toEqual([{ gap: 950, walls: ["p"] }]);
    const post = `${low}\ncolumn id=c at (8000,500) size 120x120
      roof polygon (6150,0) (8650,0) (8650,5000) (6150,5000) eaves 3000`;
    expect(gap(post)).toEqual([{ gap: 250, walls: ["g"], columns: ["c"] }]);
    // The wall beside it has a storey on it: the house goes on there.
    const beside = `${low}\n${ring("w", 6000, "height 4850")}\n${inside(6000, "eaves 5000")}`;
    expect(gap(beside, low)).toEqual([]);
    expect(gap(beside)).toEqual([{ gap: 2250, walls: ["g"] }]);
    const note = async (body: string) => {
      const view = await drawView(plan(body), { kind: "elevation", side: "bottom" });
      if (!view.ok) throw new Error(view.refusal.message);
      return view.svg.includes("stands clear of walls or posts under it, by up to 950 mm (roofs: 1).");
    };
    expect(await note(over(3700))).toBe(true);
    expect(await note(over(2750))).toBe(false);
  });

  it("a row says where it lies in a storey above", () => {
    const into = (top: number, x = 0) =>
      rows(
        built(
          plan(
            `${ring("g", 0, "height 4850")}\n${ring("w", 6000, "height 4850")}\n${inside(x, `eaves ${top}`)}`,
            `level 2 "Upper" height 2700 {\n${ring("u", 0)}\n}\nlevel 3 "Top" height 2700 {\n${ring("t", 0)}\n}`,
          ),
        ).mesh,
        "roof-over-storey-above-not-read",
      ).map((a) => [a.id, a.field]);
    expect(into(5000)).toEqual([["roof_1", "over(L2)"]]);
    expect(into(5500)).toEqual([
      ["roof_1", "over(L2)"],
      ["roof_1", "over(L3)"],
    ]);
    expect(into(2600)).toEqual([]); // flush with the floor above
    expect(into(2601)).toHaveLength(1);
    expect(into(5000, 6000)).toEqual([]); // beside it
  });

  it("the scene refuses a written top on a pitched roof, and one that is no height", () => {
    const scene = sceneOf(plan(`${walls}\n${inside(0, "rise up pitch 1 eaves 3700")}`));
    const withTop = (top: number) => {
      const copy = structuredClone(scene);
      copy.levels[0]!.roofs[0]!.top = top;
      return validateScene3D(copy).map((i) => i.path);
    };
    expect(withTop(3_700_000)).toEqual(["/levels/0/roofs/0/top"]);
    expect(withTop(0)).toContain("/levels/0/roofs/0/top");
  });
});

describe("a flat roof lies on what carries it", () => {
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

  it.each([
    ["inside the house", 6800, 7400],
    ["half on either side", 7100, 7700],
    ["on the outside", 7400, 7900],
  ])("takes the opening of a chimney %s for no floor without a roof (RM9.321)", (_, x0, x1) => {
    // The pitched roof covers 2 m of the 6.8 m and the assumed slab the rest, less the chimney's opening.
    const source = `plan "Part" { units mm height 2700
      section A (3000,-1000)->(3000,7000) look east
      wall id=house exterior thickness 200 { (600,600) (7400,600) (7400,5400) (600,5400) close }
      room id=r at (600,600) size 6800x4800 label "R" uses living
      wall id=ch partition thickness 120 height 5000 { (${x0},1200) (${x1},1200) (${x1},1800) (${x0},1800) close }
      roof polygon (600,600) (2600,600) (2600,5400) (600,5400) ridge y pitch 30 eaves 2700
    }`;
    for (const ask of [
      { kind: "elevation", side: "top" },
      { kind: "section", at: "A" },
    ] as const) {
      const view = drawView(source, ask);
      if (!view.ok) throw new Error(JSON.stringify(view));
      expect(view.assumptions.filter((a) => a.rule === "roof-opened-for-chimney")).toHaveLength(1);
      expect(view.assumptions.filter((a) => /^section-(no-roof-written|room-roof)/.test(a.rule))).toEqual([]);
    }
  });

  it("lies on the porch or the annexe built on the house, which is no chimney (RM9.326)", () => {
    const porch = (height: number, x1 = 9400, y1 = 3800) =>
      `wall id=porch partition thickness 120 height ${height} { (7400,1200) (${x1},1200) (${x1},${y1}) (7400,${y1}) close }`;
    const site = (house: string, body: string) => `plan "Porch" { units mm height 2700
      wall id=house exterior thickness 200 ${house} { (600,600) (7400,600) (7400,5400) (600,5400) close }
      ${body}
    }`;
    const reason = "built on a house wall and more than 1200 mm wide";
    const own = built(site("", `${porch(2300)}\nroof polygon (7500,1000) (9600,1000) (9600,4000) (7500,4000)`));
    expect(span(own.mesh, "L1/roof:roof_1")).toEqual([2300, 2450]);
    expect(own.area).toBeCloseTo(2100 * 3000, 3);
    expect(rows(own.mesh, "roof-flat-height")).toMatchObject([
      { value: { bottom: 2300, from: "longest walls under the outline", no_chimney: { walls: ["porch"], reason } } },
    ]);
    // Narrow enough to be a chimney, it still carries a roof that nothing else stands under.
    const small = built(
      site("", `${porch(2300, 8400, 2200)}\nroof polygon (7500,1000) (8600,1000) (8600,2400) (7500,2400)`),
    );
    expect(span(small.mesh, "L1/roof:roof_1")).toEqual([2300, 2450]);
    // One assumed slab over the low house and the annexe, on the higher of the two.
    const low = built(site("height 2200", porch(2500)));
    expect(span(low.mesh, "L1/roof:roof")).toEqual([2500, 2650]);
    expect(rows(low.mesh, "roof-opened-for-chimney")).toEqual([]);
    expect(rows(low.mesh, "roof-flat-height")).toMatchObject([
      { value: { bottom: 2500, no_chimney: { wall: "porch", reason } } },
    ]);
    // Drawn further out, a strip of its own brick on the house's face closes the ring. It is the same annexe.
    for (const x0 of [7440, 7441, 7500]) {
      const out = built(site("height 2200", porch(2500).replaceAll("(7400,", `(${x0},`)));
      expect(span(out.mesh, "L1/roof:roof"), String(x0)).toEqual([2500, 2650]);
      expect(rows(out.mesh, "roof-opened-for-chimney"), String(x0)).toEqual([]);
      expect(rows(out.mesh, "roof-flat-height"), String(x0)).toMatchObject([
        { value: { bottom: 2500, no_chimney: { wall: "porch", reason } } },
      ]);
    }
    // A second one behind the first is no chimney either, whichever way the first is closed.
    for (const x0 of [7400, 7500]) {
      const store = porch(2300, 11400).replace("id=porch", "id=store").replaceAll("(7400,", "(9400,");
      const cover = "roof polygon (9500,1000) (11600,1000) (11600,4000) (9500,4000)";
      const first = porch(2300).replaceAll("(7400,", `(${x0},`);
      const behind = built(site("", `${first}\n${store}\n${cover}`));
      expect(span(behind.mesh, "L1/roof:roof_1"), String(x0)).toEqual([2300, 2450]);
      expect(rows(behind.mesh, "roof-chimney-closed"), String(x0)).toEqual([]);
    }
    // A chimney in the inner corner is one: the slab lies on the house.
    const corner = `wall id=ch partition thickness 120 height 4200 { (600,600) (1200,600) (1200,1100) (600,1100) close }`;
    const inner = built(site("height 2200", corner));
    expect(span(inner.mesh, "L1/roof:roof")).toEqual([2200, 2350]);
    expect(rows(inner.mesh, "roof-opened-for-chimney")).toHaveLength(1);
  });

  it("lays the assumed roof on the tallest wall that is no chimney, with one and without (RM9.326)", () => {
    const low = house.replace("thickness 300", "thickness 300 height 2200");
    const high = low.replace("height 2200", "height 2400");
    const onGable =
      "wall id=gable partition thickness 120 height 4200 { (9000,3000) (9500,3000) (9500,3600) (9000,3600) close }";
    const pair = `${onGable}\n${onGable.replace("id=gable", "id=twin").replaceAll("3600", "4200").replaceAll("3000", "3600")}`;
    for (const [walls, z] of [
      [low, 2200],
      [high, 2400],
      // Another wall, lower or higher than the house's.
      [`${high}\nwall id=p partition thickness 100 height 2100 { (3000,1000) (3000,4000) }`, 2400],
      [`${low}\nwall id=p partition thickness 100 height 2300 { (3000,1000) (3000,4000) }`, 2300],
      // Never above the storey, whatever stands beside the house (#2062).
      [`${low}\nwall id=p partition thickness 100 height 4000 { (20000,1000) (20000,4000) }`, 2600],
      // A wall with no height of its own has the storey's.
      [house, 2600],
    ] as const)
      for (const stack of ["", chimney, chimney.replace("4200", "2500"), onGable, pair]) {
        const { mesh } = built(plan(`${walls}\n${stack}`));
        const label = `${z} ${stack.slice(0, 60)}`;
        expect(span(mesh, "L1/roof:roof"), label).toEqual([z, z + 150]);
        expect(flush(mesh), label).toBe(0);
        const said = rows(mesh, "roof-flat-height").map((a) => a.value);
        if (stack.includes("4200"))
          expect(said, label).toEqual([{ bottom: z, from: z < 2600 ? "tallest wall but a chimney" : "storey height" }]);
        else if (!stack && z < 2600) expect(said).toEqual([]);
        // One of 2500 opens it where it clears the slab, 150 thick.
        const top = stack.includes("4200") ? 4200 : stack ? 2500 : 0;
        expect(rows(mesh, "roof-opened-for-chimney"), label).toHaveLength(top > z + 150 ? 1 : 0);
      }
    // Nothing but the chimney: the storey height, as before.
    expect(span(built(plan(chimney)).mesh, "L1/roof:roof")[0]).toBe(2600);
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
    for (const outline of [
      "(20000,0) (26000,0) (26000,6000) (20000,6000)",
      "(19000,-500) (27000,-900) (27000,7000) (19000,7000)",
    ]) {
      const { mesh, scene } = built(plan(`${garage}\n${house}\nroof polygon ${outline}`));
      expect(scene.levels[0]?.roofs[0]?.wall).toBeUndefined();
      expect(span(mesh, "L1/roof:roof_1"), outline).toEqual([6000, 6150]);
      expect(rows(mesh, "roof-flat-height")).toEqual([]);
    }
  });

  it("lays a canopy on its posts, the tall wall its outline crosses going through; without posts, on that wall", () => {
    // The canopy covers 3 m of the garage's 6 m side, right across the wall.
    const canopy = "roof polygon (17000,1000) (20150,1000) (20150,4000) (17000,4000)";
    const posts = "column at (17100,1100) size 120x120\ncolumn at (17100,3700) size 120x120";
    const { mesh } = built(plan(`${house}\n${garage}\n${posts}\n${canopy}`));
    expect(span(mesh, "L1/roof:roof_1")).toEqual([2600, 2750]);
    expect(rows(mesh, "roof-flat-height")).toMatchObject([
      { value: { from: "storey height", under: "column", other_heights: [6000] } },
    ]);
    expect(rows(mesh, "wall-through-roof")).toMatchObject([{ id: "garage", value: { roof: "roof_1" } }]);
    expect(rows(mesh, "roof-opened-for-chimney")).toEqual([]);
    expect(flush(mesh)).toBe(0);
    expect(span(built(plan(`${house}\n${garage}\n${canopy}`)).mesh, "L1/roof:roof_1")).toEqual([6000, 6150]);
  });

  it("lays the three bays over one tall hall at one height", () => {
    const hall =
      'wall id=hall exterior thickness 300 height 6000 { (0,0) (18000,0) (18000,6000) (0,6000) close }\nroom at (0,0) size 18000x6000 label "Hall"';
    const bay = (x: number) => `roof polygon (${x},0) (${x + 6000},0) (${x + 6000},6000) (${x},6000)`;
    const { mesh } = built(plan([hall, bay(0), bay(6000), bay(12000)].join("\n")));
    for (const k of [1, 2, 3]) expect(span(mesh, `L1/roof:roof_${k}`)).toEqual([6000, 6150]);
  });

  it("takes no height from a chimney, even one its outline runs parallel to", () => {
    const stack =
      "wall id=stack partition thickness 120 height 4200 { (2700,2700) (3300,2700) (3300,3300) (2700,3300) close }";
    const posts = [0, 5880].flatMap((x) => [0, 5880].map((y) => `column at (${x},${y}) size 120x120`)).join("\n");
    const roof = "roof polygon (0,0) (6000,0) (6000,6000) (0,6000)";
    for (const [body, more] of [
      [`${stack}\n${posts}`, { under: "column" }],
      [stack, {}],
    ] as const) {
      const { mesh, scene, hit } = built(plan(`${body}\n${roof}`));
      expect(scene.levels[0]?.roofs[0]?.wall).toBeUndefined();
      expect(span(mesh, "L1/roof:roof_1")).toEqual([2600, 2750]);
      expect(rows(mesh, "roof-flat-height").map((a) => a.value)).toEqual([
        { bottom: 2600, from: "storey height", ...more },
      ]);
      expect(hit(3000, 3000)).toBeUndefined();
    }
  });

  it("lays a porch on its posts, not on the low wall between them", () => {
    const low = "wall id=low partition thickness 100 height 900 { (0,0) (4000,0) (4000,2500) }";
    const posts = [0, 3880].map((x) => `column at (${x},0) size 120x120`).join("\n");
    const { mesh } = built(plan(`${low}\n${posts}\nroof polygon (-200,-200) (4300,-200) (4300,2700) (-200,2700)`));
    expect(span(mesh, "L1/roof:roof_1")).toEqual([2600, 2750]);
    expect(rows(mesh, "roof-flat-height")).toMatchObject([{ value: { under: "column", other_heights: [900] } }]);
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
      { value: { bottom: 3000, from: "longest walls under the outline", other_heights: [2400] } },
    ]);
    const tie = built(plan(`${four([3000, 2400, 2400, 3000])}\n${roof}`)).mesh;
    expect(span(tie, "L1/roof:roof_1")).toEqual([2400, 2550]);
    expect(rows(tie, "wall-through-roof").map((a) => a.id)).toEqual(["n", "w"]);
  });

  it("reads a tie alike in any order of the walls, mirrored and turned", () => {
    // Four walls that meet at the corners: each corner is one wall's or the other's, by their order.
    const wall = (id: string, h: number, a: string, b: string) =>
      `wall id=${id} exterior thickness 300 height ${h} { ${a} ${b} }`;
    const four = [
      wall("n", 3000, "(0,0)", "(6000,0)"),
      wall("e", 2400, "(6000,0)", "(6000,6000)"),
      wall("s", 3000, "(6000,6000)", "(0,6000)"),
      wall("w", 2400, "(0,6000)", "(0,0)"),
    ];
    const roof = "roof polygon (-900,-600) (7000,-500) (7000,7000) (-900,6500)";
    const orders = [
      [0, 1, 2, 3],
      [1, 3, 0, 2],
      [0, 2, 1, 3],
      [3, 2, 1, 0],
    ];
    for (const order of orders)
      for (const [name, turn] of orientations) {
        const { mesh } = built(turnedBy(plan([...order.map((k) => four[k]), roof].join("\n")), turn));
        expect(span(mesh, "L1/roof:roof_1"), `${order} ${name}`).toEqual([2400, 2550]);
        expect(rows(mesh, "roof-flat-height")).toMatchObject([
          { value: { bottom: 2400, tied_heights: [2400, 3000], other_heights: [3000] } },
        ]);
      }
  });

  it("takes the lower height where two lengths differ by their rounding alone, whichever wall has it", () => {
    // Each has 3000 mm inside the outline, cut out of a different whole and from the other end.
    for (const [a, b] of [
      [2400, 3000],
      [3000, 2400],
    ]) {
      const walls = `wall id=a exterior thickness 300 height ${a} { (0,0) (7000,0) }
        wall id=b exterior thickness 300 height ${b} { (9300,4000) (-700,4000) }`;
      const { mesh } = built(plan(`${walls}\nroof polygon (100,-500) (3100,-500) (3100,4500) (100,4500)`));
      expect(span(mesh, "L1/roof:roof_1")).toEqual([2400, 2550]);
      expect(rows(mesh, "roof-flat-height")).toMatchObject([{ value: { tied_heights: [2400, 3000] } }]);
    }
  });

  it("measures a wall on its own line, so no order of near-equal walls changes the height", () => {
    // The long walls have 12000 mm between them, the short ones 10800: less apart than the corners they share.
    const wall = (id: string, h: number, a: string, b: string) =>
      `wall id=${id} exterior thickness 300 height ${h} { ${a} ${b} }`;
    const four = [
      wall("n", 3000, "(0,0)", "(6000,0)"),
      wall("s", 3000, "(6000,5400)", "(0,5400)"),
      wall("e", 2400, "(6000,0)", "(6000,5400)"),
      wall("w", 2400, "(0,5400)", "(0,0)"),
    ];
    const orders = [
      [0, 1, 2, 3],
      [2, 3, 0, 1],
      [2, 0, 3, 1],
      [3, 1, 2, 0],
    ];
    // Round the walls, and drawn on their centreline.
    for (const roof of [
      "roof polygon (-900,-600) (7000,-500) (7000,6400) (-900,5900)",
      "roof polygon (0,0) (6000,0) (6000,5400) (0,5400)",
    ])
      for (const order of orders)
        for (const [name, turn] of orientations) {
          const { mesh, scene } = built(turnedBy(plan([...order.map((k) => four[k]), roof].join("\n")), turn));
          expect(scene.levels[0]?.walls.map((w) => w.line?.length)).toEqual([2, 2, 2, 2]);
          expect(span(mesh, "L1/roof:roof_1"), `${order} ${name}`).toEqual([3000, 3150]);
          expect(rows(mesh, "roof-flat-height")).toMatchObject([{ value: { bottom: 3000, other_heights: [2400] } }]);
        }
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

  it("lays `roof overhang` on the wall the plan names, whatever ring lies nearer, turned and mirrored alike", () => {
    const inner =
      "wall id=core partition thickness 120 height 3300 { (3000,2000) (6000,2000) (6000,5000) (3000,5000) close }";
    // Between the house and the roof's edge, and parallel to both.
    const veranda =
      "wall id=veranda partition thickness 100 height 900 { (-1500,-1500) (10500,-1500) (10500,8500) (-1500,8500) close }";
    const ring = "wall id=shell exterior thickness 300 { (0,0) (7000,-2000) (9000,5000) (2000,7000) close }";
    for (const body of [`${inner}\n${shell}`, ring, `${veranda}\n${shell}`, `${shell}\n${veranda}`])
      for (const [name, turn] of orientations) {
        const { scene, mesh } = built(turnedBy(plan(`${body}\nroof overhang 2500 wall shell`), turn));
        expect(scene.levels[0]?.roofs[0]?.wall, name).toBe("shell");
        expect(span(mesh, "L1/roof:roof_1"), name).toEqual([2600, 2750]);
      }
    // The one the core infers, on the storey that writes the roof.
    const upper = `level 2 "Upper floor" height 2600 { ${shell}\nroof overhang 400 }`;
    expect(built(plan(house, upper)).scene.levels.map((l) => l.roofs[0]?.wall)).toEqual([undefined, "shell"]);
    const bad = sceneOf(plan(`${house}\nroof overhang 500 wall shell`));
    (bad.levels[0]?.roofs[0] as { wall?: string }).wall = "nowhere";
    expect(validateScene3D(bad).map((i) => i.path)).toEqual(["/levels/0/roofs/0/wall"]);
  });

  it("stops the assumed slab at a taller wall's faces, with no gap at it", () => {
    // Beside the house and joined to it, whole or with openings that end under, in and over the slab.
    const joined = garage.replaceAll("(20000", "(9000").replaceAll("(26000", "(15000");
    const openings = [
      "window on garage at 9000 width 1200 sill 2300 head 3500",
      "window on garage at 11000 width 800 sill 2700 head 3300",
      "window on garage at 15000 width 800 sill 900 head 2650",
    ].join("\n");
    for (const body of [`${house}\n${garage}`, `${house}\n${joined}`, `${house}\n${garage}\n${openings}`]) {
      const { mesh, scene, hit, area } = built(plan(body));
      expect(span(mesh, "L1/roof:roof")).toEqual([2600, 2750]);
      expect(flush(mesh)).toBe(0);
      // The slab and the wall's solid part at its height tile the footprint: no gap, nothing twice.
      const lv = scene.levels[0]!;
      const size = (p: { outer: [number, number][] }) => overlap.overlapArea(p, p) / 1e6;
      const plate = lv.footprint.reduce((s, outer) => s + size({ outer }), 0);
      const tall = lv.walls.find((w) => w.id === "garage")!;
      const open = body.includes("window") ? 1200 * 300 : 0;
      const solid = tall.footprint.reduce((s, p) => s + overlap.overlapArea(p, p) / 1e6, 0) - open;
      expect(area).toBeCloseTo(plate - solid, 0);
      const x = body.includes("(20000") ? 23000 : 12000;
      expect(hit(x, 3000)).toBeCloseTo(2750, 3);
      expect(hit(x, -140)).toBeUndefined();
      expect(hit(x, -151)).toBeUndefined();
      expect(hit(x, 151)).toBeCloseTo(2750, 3);
    }
  });

  it("goes over a wall that ends within its thickness", () => {
    const { mesh, hit, area } = built(plan(`${house}\n${garage.replace("height 6000", "height 2700")}`));
    expect(flush(mesh)).toBe(0);
    expect(area).toBeCloseTo(9300 * 7300 + 6300 * 6300, 3);
    for (const y of [-149, 149, 151]) expect(hit(23000, y)).toBeCloseTo(2750, 3);
  });

  it("takes no height from what the geometry allowance does not reach, and says so", () => {
    const round = (n: number, r: number): [number, number][] =>
      Array.from({ length: n }, (_, k) => {
        const a = (2 * Math.PI * k) / n;
        return [Math.round(4.5e6 + r * Math.cos(a)), Math.round(3.5e6 + r * Math.sin(a))];
      });
    // A room whose outline alone is more than the check of a chimney may compare: the chimney is not told apart.
    const scene = sceneOf(plan(`${house}\n${chimney}\nroof polygon (5000,2000) (7000,2000) (7000,5000) (5000,5000)`));
    scene.levels[0]!.floors[0]!.polygon = { outer: round(3000, 3.2e6) };
    const { mesh } = meshOf(scene);
    expect(span(mesh, "L1/roof:roof_1")).toEqual([2600, 2750]);
    expect(rows(mesh, "roof-flat-height")).toMatchObject([
      { value: { bottom: 2600, from: "storey height", unresolved: expect.any(String) } },
    ]);
    expect(rows(mesh, "roof-chimney-closed")).toMatchObject([
      { value: { reason: "chimney check exceeds geometry budget" } },
    ]);
    // Each comparison of a roof with a wall is charged: many roofs over a tall wall end at the allowance.
    const lv = sceneOf(plan(`${garage}\nroof polygon (20000,0) (26000,0) (26000,6000) (20000,6000)`)).levels[0]!;
    const cuts = new RoofCuts();
    cuts.charge(7_999_800);
    const heights = Array.from({ length: 20 }, () => flatHeight(lv, lv.roofs[0]!, () => "none", cuts));
    expect(heights[0]).toEqual({ z: 6_000_000 });
    expect(heights.at(-1)).toMatchObject({ z: 2_600_000, row: { value: { unresolved: expect.any(String) } } });
  });

  it("does not count a lower wall that only joins one under the outline, whichever is written first", () => {
    const hall = "wall id=hall exterior thickness 300 height 6000 { (0,0) (6000,0) (6000,5000) (0,5000) close }";
    const lean = "wall id=lean exterior thickness 300 { (6000,0) (10000,0) (10000,5000) (6000,5000) }";
    const outline = (d: number) =>
      `roof polygon (${-d},${-d}) (${6000 + d},${-d}) (${6000 + d},${5000 + d}) (${-d},${5000 + d})`;
    // The outer faces, the centreline and 50 mm within it; 500 mm past the hall the lean-to does stand under it.
    for (const [d, z] of [
      [150, 6000],
      [0, 6000],
      [-50, 6000],
      [500, 2600],
    ] as const)
      for (const walls of [
        [hall, lean],
        [lean, hall],
      ])
        for (const [name, turn] of orientations) {
          const { mesh } = built(turnedBy(plan([...walls, outline(d)].join("\n")), turn));
          expect(span(mesh, "L1/roof:roof_1"), `${d} ${name}`).toEqual([z, z + 150]);
        }
    // A pier shorter than the wall is thick stands under the outline whole.
    const pier = "wall id=pier exterior thickness 300 height 2400 { (1000,1000) (1200,1000) }";
    const { mesh } = built(plan(`${pier}\nroof polygon (0,0) (2000,0) (2000,2000) (0,2000)`));
    expect(span(mesh, "L1/roof:roof_1")).toEqual([2400, 2550]);
  });

  it("reads a wall that ends in a shared corner the same at every length, from either end, and turned", () => {
    const hall = "wall id=hall exterior thickness 300 height 6000 { (0,0) (6000,0) (6000,5000) (0,5000) close }";
    const outline = "roof polygon (-150,-150) (6150,-150) (6150,5150) (-150,5150)";
    // By the angle of a 3-4-5 triangle: every corner stays on a whole millimetre.
    const askew = (x: number, y: number): [number, number] => [
      Math.round((4 * x - 3 * y) / 5),
      Math.round((3 * x + 4 * y) / 5),
    ];
    for (const leg of [3000, 4000, 5000, 6000]) {
      const points = ["(6000,0)", `(${6000 + leg},0)`, `(${6000 + leg},5000)`, "(6000,5000)"];
      for (const line of [points, [...points].reverse()]) {
        const body = plan(`${hall}\nwall id=lean exterior thickness 300 { ${line.join(" ")} }\n${outline}`);
        for (const source of [body, turnedBy(body, askew)])
          expect(span(built(source).mesh, "L1/roof:roof_1"), `${leg} ${line[0]}`).toEqual([6000, 6150]);
      }
    }
  });

  it("asks the core which wall a roof follows for a flat overhang that stays, and for no other roof", () => {
    const read = vi.mocked(describePlan);
    for (const [roof, times] of [
      ["roof overhang 500 wall shell", 1],
      ["roof overhang 500 wall shell status new", 1],
      ["roof overhang 500 wall shell status demolish", 0],
      ["roof overhang 500 wall shell ridge x pitch 30", 0],
      ["roof polygon (0,0) (9000,0) (9000,7000) (0,7000)", 0],
      ["", 0],
    ] as const) {
      read.mockClear();
      sceneOf(plan(`${house}\n${roof}`));
      expect(read, roof).toHaveBeenCalledTimes(times);
    }
  });

  it("does not count a wall that is not under the outline, however short", () => {
    const tall = "wall id=tall exterior thickness 300 height 6000 { (0,0) (6000,0) }";
    const tick = "wall id=tick exterior thickness 300 { (20000,0) (20001,0) }";
    const { mesh } = built(plan(`${tall}\n${tick}\nroof polygon (-500,-500) (6500,-500) (6500,500) (-500,500)`));
    expect(span(mesh, "L1/roof:roof_1")).toEqual([6000, 6150]);
  });

  it("cuts an outline into triangles once, however many pieces it is compared with, and charges for it", () => {
    const outline: Polygon = {
      outer: Array.from({ length: 200 }, (_, k): Pt => {
        const t = (2 * Math.PI * k) / 200;
        return [Math.round(5e6 * Math.cos(t)), Math.round(5e6 * Math.sin(t))];
      }),
    };
    const piece = (k: number): Polygon => ({
      outer: [
        [k * 1000, 0],
        [k * 1000 + 500, 0],
        [k * 1000 + 500, 500],
        [k * 1000, 500],
      ],
    });
    const cut = vi.spyOn(overlap, "triangles");
    try {
      const cuts = new RoofCuts();
      for (let k = 0; k < 50; k++) expect(cuts.shared(piece(k), outline)).toBeCloseTo(250_000, 3);
      expect(cut.mock.calls.filter(([p]) => p === outline)).toHaveLength(1);
      // 200 corners are 40,000 comparisons: an allowance short of that is refused before the work.
      const short = new RoofCuts();
      short.charge(8_000_000 - 39_000);
      cut.mockClear();
      expect(short.shared(piece(0), outline)).toBeUndefined();
      expect(cut.mock.calls.filter(([p]) => p === outline)).toHaveLength(0);
    } finally {
      cut.mockRestore();
    }
  });

  it("charges a cut for the corners of holes too, so many chimneys and low walls end at the allowance", {
    timeout: 60_000,
  }, () => {
    // Each wall that ends within the slab is cut out of it by itself, every chimney's opening gone over again.
    const at = (k: number) => [600 + (k % 20) * 900, 600 + Math.floor(k / 20) * 1500] as const;
    const walls = Array.from({ length: 120 }, (_, k) => {
      const [x, y] = at(k);
      const [u, v] = [x + 300, y + 300];
      return `wall id=c${k} partition thickness 60 height 4200 { (${x},${y}) (${u},${y}) (${u},${v}) (${x},${v}) close }
        wall id=s${k} partition thickness 60 { (${x},${y + 700}) (${u},${y + 700}) }`;
    });
    const host = "wall id=host exterior thickness 300 height 2500 { (0,0) (19000,0) (19000,10000) (0,10000) close }";
    const scene = sceneOf(plan(`${host}\n${walls.join("\n")}\nroof overhang 500 wall host`));
    const corners = (p: { outer: unknown[]; holes?: unknown[][] }) =>
      (p.holes ?? []).reduce((n, h) => n + h.length, p.outer.length);
    let work = 0;
    const cut = slab.cutUnder;
    const count = vi.spyOn(slab, "cutUnder").mockImplementation((poly, region, mode) => {
      work += region.reduce((n, p) => n + corners(p), corners(poly)) ** 2;
      return cut(poly, region, mode);
    });
    try {
      const mesh = buildMesh(scene);
      expect(work).toBeGreaterThan(0);
      expect(work).toBeLessThanOrEqual(8_000_000);
      expect(rows(mesh, "roof-opened-for-chimney")).toHaveLength(120);
      expect(rows(mesh, "roof-walls-unresolved")).toMatchObject([{ value: { reason: "exceeds the geometry budget" } }]);
      expect(checkShells(mesh).failures).toEqual([]);
    } finally {
      count.mockRestore();
    }
  });

  it("lays a comb-shaped roof whole over the wall its teeth cross too often, and says so", () => {
    const teeth = Array.from({ length: 12 }, (_, k) => {
      const x = k * 1000;
      return `(${x},2000) (${x},-1000) (${x + 500},-1000) (${x + 500},2000)`;
    });
    const wall = "wall id=long exterior thickness 300 height 6000 { (-500,0) (12500,0) }";
    const { mesh, scene } = built(
      plan(`${wall}\ncolumn at (0,1500) size 120x120\nroof polygon ${teeth.join(" ")} (11500,3000) (0,3000)`),
    );
    const ring = scene.levels[0]!.roofs[0]!.ring;
    expect(rows(mesh, "roof-walls-unresolved")).toMatchObject([
      { value: { walls: ["long"], reason: expect.stringContaining("crosses the walls too often") } },
    ]);
    expect(measureRoof(mesh).area).toBeCloseTo(overlap.overlapArea({ outer: ring }, { outer: ring }) / 1e6, 3);
  });

  it("stops at a curved wall that goes through, with no sliver", () => {
    const bow = "wall id=bow exterior thickness 300 height 4200 { (1000,3000) arc (7000,3000) radius 4000 cw }";
    // The assumed slab's own edge follows the outer face of this one.
    const apse =
      "wall id=apse exterior thickness 300 height 6000 { (20000,0) (26000,0) arc (26000,6000) radius 3000 cw (20000,6000) close }";
    for (const [body, tall] of [
      [`${house}\n${bow}\nroof overhang 500 wall shell`, "bow"],
      [`${house}\n${apse}`, "apse"],
    ] as const) {
      const { mesh, scene, area } = built(plan(body));
      expect(rows(mesh, "roof-flat-sliver")).toEqual([]);
      expect(rows(mesh, "roof-walls-unresolved")).toEqual([]);
      expect(flush(mesh)).toBe(0);
      const lv = scene.levels[0]!;
      const size = (p: { outer: [number, number][] }) => overlap.overlapArea(p, p) / 1e6;
      const plate = lv.roofs[0]
        ? size({ outer: lv.roofs[0].ring })
        : lv.footprint.reduce((n, outer) => n + size({ outer }), 0);
      const solid = lv.walls.find((w) => w.id === tall)!.footprint.reduce((n, p) => n + size(p), 0);
      expect(solid).toBeGreaterThan(1e6);
      expect(Math.abs(area - (plate - solid))).toBeLessThan(100);
    }
  });

  it("counts a wall that goes through a partial slab as cover, so the sheet names no room open", async () => {
    // A strip of planes over the hall leaves the assumed slab in two parts; a chimney opens one of them.
    const stack =
      "wall id=ch partition thickness 120 height 4200 { (7000,2000) (7600,2000) (7600,2600) (7000,2600) close }";
    const tall = "wall id=tall partition thickness 300 height 4200 { (7000,2000) (7000,5000) }";
    // On the house wall, 440 × 480 mm inside, which is over the 0.1 m² that is a gap in the roof.
    const onHouse =
      "wall id=ch partition thickness 120 height 4200 { (9400,2000) (10000,2000) (10000,2600) (9400,2600) close }";
    for (const wall of [stack, tall, onHouse]) {
      const source = storeyHouse(`${wall}\n${strip}`);
      const { mesh } = built(source);
      expect(rows(mesh, "roof-default-footprint")).not.toMatchObject([{ value: "wall footprint" }]);
      // The shell stands through the strip's low eaves too, which is no flat slab's row.
      expect(rows(mesh, "wall-through-roof").map((a) => [a.id, (a.value as { roof?: string }).roof])).toEqual([
        ["shell", undefined],
        // Opened, one on the house has its opening's row alone.
        ...(wall === onHouse ? [] : [[wall === stack ? "ch" : "tall", "roof"]]),
      ]);
      expect(rows(mesh, "roof-opened-for-chimney")).toHaveLength(wall === tall ? 0 : 1);
      const view = await drawView(source, { kind: "elevation", side: "bottom" });
      expect(view.ok).toBe(true);
      if (view.ok) expect(JSON.stringify(view.assumptions)).not.toContain("section-no-roof-written");
    }
  });
});
