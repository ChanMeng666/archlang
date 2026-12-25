/**
 * The plinth assumed under an outside stair whose foot hangs over a lower ground (card RM9.502). One house of two
 * storeys with a stair beside its east wall: its first tread is 1000 wide and 3600/13 deep, so on a floor at 0 and a
 * ground at -600 the plinth is that rectangle, 600 mm high.
 */
import { describe, expect, it } from "vitest";
import { adaptPlan, buildMesh, drawView, type Mesh3D, type Scene3D } from "../src/index.js";
import { collectMesh } from "../src/mesh/build.js";
import { SlabCuts } from "../src/mesh/slab-cuts.js";
import { stairPlinth } from "../src/mesh/stair-plinth.js";
import { openEdges, signedVolume } from "../src/node.js";

interface Asked {
  stair?: string;
  ground?: string;
  upper?: string;
  site?: string;
}
const OUT = "stair id=out at (8100,1200) size 1000x3600 dir up";
const plan = ({ stair = OUT, ground = "", upper = "", site = "ground -600" }: Asked = {}): string => `plan "P" {
  units mm
  level 1 "G" height 2800 {
    wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    room id=r at (0,0) size 8000x6000 label "R"
    ${stair}
    ${ground}
  }
  level 2 "U" height 2800 {
    wall id=w2 exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    room id=r2 at (0,0) size 8000x6000 label "U"
    ${upper}
  }
  section A (8600,-2000)->(8600,9000) look west
  ${site ? `site { ${site} }` : ""}
}
`;
function sceneOf(source: string): Scene3D {
  const r = adaptPlan(source);
  if (!r.ok) throw new Error(`refused: ${r.refusal.code} ${r.refusal.message}`);
  return r.scene;
}
const meshOf = (a?: Asked): Mesh3D => buildMesh(sceneOf(plan(a)));
/** Each piece of the plinths of a mesh: [x0, x1, foot, top, y0, y1], whole mm. */
const plinths = (m: Mesh3D): number[][] =>
  m.nodes
    .filter((n) => n.kind === "stair" && n.part === "plinth")
    .flatMap((n) => n.shells)
    .map((s) =>
      [0, 1, 2].flatMap((k) => {
        const v = s.positions.filter((_, i) => i % 3 === k).map((x) => Math.round(x / 1000));
        return [Math.min(...v), Math.max(...v)];
      }),
    );
const rows = (m: Mesh3D, rule = "stair-plinth-assumed") => m.assumptions.filter((a) => a.rule === rule);
const NOTE = /assumed plinth/;
const notes = (source: string, side: "right" | undefined = undefined): string[] => {
  const d = drawView(source, side ? { kind: "elevation", side } : { kind: "section", at: "A" });
  if (!d.ok) throw new Error(d.refusal.message);
  return d.notes.map((n) => n.en).filter((n) => NOTE.test(n));
};

describe("a stair whose foot hangs over the ground", () => {
  it("stands on a plinth from the ground to its foot, with a row and a note", () => {
    const m = meshOf();
    // Its top is the floor finish the stair stands on, 5 mm over the storey's floor.
    expect(plinths(m)).toEqual([[8100, 9100, -600, 5, 4523, 4800]]);
    expect(rows(m).map((a) => [a.kind, a.id, a.field, a.value, a.provenance])).toEqual([
      ["stair", "out", "plinth_mm(L1)", { foot: -600, top: 0, material: "as the floor slab" }, "default"],
    ]);
    for (const n of m.nodes.filter((x) => x.part === "plinth"))
      for (const s of n.shells) {
        expect(openEdges(s)).toBe(0);
        expect(signedVolume(s)).toBeGreaterThan(0);
      }
    expect(notes(plan())).toHaveLength(1);
    expect(notes(plan(), "right")).toHaveLength(1);
  });

  it("changes nothing else of the mesh", () => {
    const [low, level] = [meshOf(), meshOf({ site: "ground 0" })];
    const rest = (m: Mesh3D) => m.nodes.filter((n) => n.part !== "plinth");
    expect(rest(low)).toEqual(rest(level));
  });

  it.each([
    ["at the floor", { site: "ground 0" }],
    ["above the floor", { site: "ground 100" }],
    ["not written", { site: "" }],
  ])("a ground %s: no plinth, no row, no note", (_, asked) => {
    const m = meshOf(asked);
    expect(plinths(m)).toEqual([]);
    expect(rows(m)).toEqual([]);
    expect(notes(plan(asked))).toEqual([]);
  });

  it("a ground a step lower gets a plinth a step high", () => {
    expect(plinths(meshOf({ site: "ground -150" }))).toEqual([[8100, 9100, -150, 5, 4523, 4800]]);
  });

  it.each([
    [
      "top",
      "flight at (8100,1200) size 1000x2000 landing at (8100,3200) size 1000x1000 flight at (8100,4200) size 1000x1000",
      [8100, 9100, 1200, 1486],
    ],
    [
      "left",
      "flight at (8100,1200) size 2000x1000 landing at (10100,1200) size 1000x1000 flight at (11100,1200) size 1000x1000",
      [8100, 8386, 1200, 2200],
    ],
  ])("a foot at the %s: under that end", (_, pieces, [x0, x1, y0, y1]) => {
    expect(plinths(meshOf({ stair: `stair id=out dir up width 1000 { ${pieces} }` }))).toEqual([
      [x0, x1, -600, 5, y0, y1],
    ]);
  });

  it("a foot at the right, and a stair the storey above alone draws", () => {
    expect(plinths(meshOf({ stair: "stair id=out at (8100,1200) size 3600x1000 dir up" }))).toEqual([
      [11423, 11700, -600, 5, 1200, 2200],
    ]);
    expect(plinths(meshOf({ stair: "", upper: OUT.replace("up", "down") }))).toEqual([
      [8100, 9100, -600, 5, 4523, 4800],
    ]);
  });
});

describe("what the foot stands on already", () => {
  it.each([
    ["a deck", { ground: "outdoor deck id=d at (8100,4000) size 2000x3000" }],
    ["the building", { stair: "stair id=out at (3000,1200) size 1000x3600 dir up" }],
  ])("%s: no plinth", (_, asked) => {
    expect(plinths(meshOf(asked))).toEqual([]);
    expect(rows(meshOf(asked))).toEqual([]);
  });

  it("half on a deck: under the other half alone", () => {
    const m = meshOf({ ground: "outdoor deck id=d at (8600,4000) size 2000x3000" });
    expect(plinths(m)).toEqual([[8100, 8600, -600, 5, 4523, 4800]]);
  });

  it("drawn into the wall: from the wall's face on", () => {
    const m = meshOf({ stair: "stair id=out at (7950,1200) size 1000x3600 dir up" });
    expect(plinths(m)).toEqual([[8100, 8950, -600, 5, 4523, 4800]]);
  });

  it("a paving on the ground does not carry it", () => {
    const m = meshOf({ ground: "outdoor paving id=p at (8100,4000) size 2000x3000" });
    expect(plinths(m)).toEqual([[8100, 9100, -600, 5, 4523, 4800]]);
  });
});

describe("on a terrain", () => {
  // Falls 1 in 10 eastward from -300 at x 8000 to -700 at x 12000.
  const SLOPE = `terrain {
      tri (8000,-4000,-300) (12000,-4000,-700) (12000,10000,-700)
      tri (8000,-4000,-300) (12000,10000,-700) (8000,10000,-300)
    }`;
  it("goes down to the lowest ground round it", () => {
    const m = meshOf({ site: SLOPE });
    expect(plinths(m)).toEqual([[8100, 9100, -410, 5, 4523, 4800]]);
  });

  it("reads a fold that crosses the foot between its corners", () => {
    // A valley along x 8600: -300 at either side of the foot, -500 in the middle.
    const m = meshOf({
      site: `terrain {
      tri (8100,0,-300) (8600,0,-500) (8600,9000,-500)
      tri (8100,0,-300) (8600,9000,-500) (8100,9000,-300)
      tri (8600,0,-500) (9100,0,-300) (9100,9000,-300)
      tri (8600,0,-500) (9100,9000,-300) (8600,9000,-500)
    }`,
    });
    expect(plinths(m)).toEqual([[8100, 9100, -500, 5, 4523, 4800]]);
  });

  it("past the triangles of a plan that writes no ground: nothing to stand on is known, so no plinth", () => {
    const m = meshOf({ site: "terrain { tri (-9000,0,-300) (-3000,0,-300) (-3000,6000,-300) }" });
    expect(plinths(m)).toEqual([]);
  });
});

describe("the drawing of it", () => {
  it("is one solid of the stair, from the ground to the floor, and goes with a stair the view leaves out", () => {
    const solids = collectMesh(sceneOf(plan())).solids.filter((s) => s.kind === "stair" && !s.foot);
    expect(solids.map((s) => [s.key, s.z0, s.z1])).toEqual([["L1/stair:out", -600_000, 0]]);
    // Two stairs through each other: neither is drawn, and no plinth is left standing alone.
    const twice = plan({ stair: `${OUT}\n    stair id=too at (8300,1200) size 1000x3600 dir up` });
    expect(collectMesh(sceneOf(twice)).solids.filter((s) => s.kind === "stair" && !s.foot)).toHaveLength(2);
    expect(notes(twice)).toEqual([]);
  });

  it("no plinth is guessed where the allowance is spent: a row says so", () => {
    const { levels } = sceneOf(plan());
    const stair = levels[0]!.stairs[0]!;
    const cuts = new SlabCuts();
    const ground = { atFloor: () => [], lowestUnder: () => -600_000 };
    expect(stairPlinth(stair, 2_800_000, 0, ground, cuts)).toHaveLength(1);
    expect(stairPlinth(stair, 2_800_000, 0, { ...ground, lowestUnder: () => undefined }, cuts)).toBeUndefined();
    cuts.charge = () => false;
    expect(stairPlinth(stair, 2_800_000, 0, ground, cuts)).toBeUndefined();
  });
});
