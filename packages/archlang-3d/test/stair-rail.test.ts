/**
 * `stair … rail` in the 3D preview (card RM9.421, issue #2066; design
 * `docs/plans/product-roadmap/design/stair-rail.md`): the plan's word decides which open sides carry a
 * balustrade, the clause only takes away, and the ledger says which sides are the author's and which
 * were read from the shape.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { sha256 } from "../../../test/helpers/digest.js";
import { adaptPlan, buildMesh, type Mesh3D, type MeshNode, type Scene3D, validateScene3D } from "../src/index.js";
import { collectMesh } from "../src/mesh/build.js";
import { checkShells } from "../src/node.js";
import { sectionView } from "../src/section/view.js";
import { EXAMPLES_LIST, REPO, WORLD } from "./corpus.js";

const house = (body: string, upper = ""): string => `plan "S" {
  units mm
  level 1 "G" height 2600 {
    wall id=w1 exterior thickness 200 { (0,0) (6000,0) (6000,5000) (0,5000) close }
    room id=a at (0,0) size 6000x5000 label "Hall" uses hall
    door id=d on w1 at 3000 width 900
    ${body}
  }
  level 2 "U" height 2600 {
    wall id=w2 exterior thickness 200 { (0,0) (6000,0) (6000,5000) (0,5000) close }
    room id=b at (0,0) size 6000x5000 label "Attic" uses hall
    ${upper}
  }
}`;
const sceneOf = (src: string): Scene3D => {
  const r = adaptPlan(src, { world: WORLD });
  if (!r.ok) throw new Error(`${r.refusal.code}: ${r.refusal.message}`);
  return r.scene;
};
const built = (src: string): Mesh3D => {
  const mesh = buildMesh(sceneOf(src));
  expect(checkShells(mesh).failures).toEqual([]);
  return mesh;
};
const railOf = (m: Mesh3D): MeshNode["shells"] =>
  m.nodes.find((n) => n.kind === "stair" && n.part === "rail")?.shells ?? [];
/** Each edge the probe looked past, with its answer and whose word that is. */
const sides = (m: Mesh3D): Record<string, string> =>
  Object.fromEntries(
    m.assumptions
      .filter((a) => a.kind === "stair" && a.field.startsWith("side("))
      .map((a) => [a.field.slice(5, -1), `${a.value} (${a.provenance})`]),
  );
const row = (m: Mesh3D, rule: string) => m.assumptions.filter((a) => a.rule === rule);

/** The reported stair: 700 × 1700, up along the page, in the open floor. */
const STEPS = "stair id=t at (2500,1500) size 700x1700 dir up width 700";
const U = (rail: string): string => `stair id=t dir up width 900 ${rail} {
      flight at (3200,1900) size 900x2000
      landing at (2000,1000) size 2100x900
      flight at (2000,1900) size 900x2000
    }`;
const OPEN = "open (derived)";
const OMITTED = "omitted (authored)";
const plain = built(house(STEPS));

describe("a straight stair", () => {
  it("not written: both sides, and no word of a clause", () => {
    expect(railOf(plain)).toHaveLength(18);
    expect(sides(plain)).toEqual({ "flight 1, left": OPEN, "flight 1, right": OPEN });
    expect(row(plain, "stair-rail-from-plan")).toEqual([]);
  });

  it("`rail none` builds none, and assumes no size or material of one", () => {
    const m = built(house(`${STEPS} rail none`));
    expect(m.nodes.some((n) => n.kind === "stair" && n.part === "rail")).toBe(false);
    expect(sides(m)).toEqual({ "flight 1, left": OMITTED, "flight 1, right": OMITTED });
    expect(row(m, "stair-rail-from-plan")).toMatchObject([
      { id: "t", field: "rail", value: "none", provenance: "authored" },
    ]);
    for (const rule of ["stair-balustrade-default", "stair-rail-material-default"]) expect(row(m, rule)).toEqual([]);
    // The rest of the stair is the same.
    const rest = (x: Mesh3D) => x.nodes.filter((n) => n.part !== "rail");
    expect(rest(m)).toEqual(rest(plain));
  });

  it("`rail left` builds the left one alone, solid for solid the one of both", () => {
    const m = built(house(`${STEPS} rail left`));
    expect(sides(m)).toEqual({ "flight 1, left": OPEN, "flight 1, right": OMITTED });
    expect(railOf(m)).toHaveLength(9);
    // Left of the flight's middle (x = 2850), and every one of them.
    const isLeft = (s: MeshNode["shells"][number]) => (s.positions[0] as number) < 2_850_000;
    expect(railOf(m)).toEqual(railOf(plain).filter(isLeft));
    expect(row(m, "stair-balustrade-default")).toHaveLength(1);
  });

  it("across the page, the sides are top and bottom", () => {
    const m = built(house("stair id=t at (2000,1500) size 1700x700 dir up rail bottom"));
    expect(sides(m)).toEqual({ "flight 1, top": OMITTED, "flight 1, bottom": OPEN });
    expect(railOf(m)).toHaveLength(9);
    expect(railOf(m).every((s) => (s.positions[2] as number) > 1_850_000)).toBe(true);
  });

  it("a named side with a wall past it takes none: the clause only takes away", () => {
    // The outer wall's inner face is at x = 100; a window with wall under it is that wall (RM9.425).
    const at = "stair id=t at (100,1500) size 700x1700 dir up width 700";
    const window = "window id=w at (0,2350) wall w1 width 900 sill 900 head 2200";
    for (const opening of ["", window]) {
      const m = built(house(`${opening}\n${at} rail left`));
      expect(sides(m)).toEqual({ "flight 1, left": "wall (derived)", "flight 1, right": OMITTED });
      expect(railOf(m)).toEqual([]);
      expect(sides(built(house(`${opening}\n${at} rail none`)))["flight 1, left"]).toBe("wall (derived)");
    }
  });
});

describe("between two walls", () => {
  const between = (rail: string) =>
    built(
      house(`wall id=n partition thickness 200 { (900,1000) (900,3500) }
    stair id=t at (100,1500) size 700x1700 dir up width 700 ${rail}`),
    );
  it("the walls leave the stair bare, not the clause: `rail all` adds its own row and moves nothing", () => {
    const [none, all] = [between(""), between("rail all")];
    expect(sides(all)).toEqual({ "flight 1, left": "wall (derived)", "flight 1, right": "wall (derived)" });
    expect(all.nodes).toEqual(none.nodes);
    for (const rule of ["stair-balustrade-default", "stair-rail-material-default"])
      expect(row(all, rule)).toHaveLength(1);
    expect(all.assumptions.filter((a) => a.rule !== "stair-rail-from-plan")).toEqual(none.assumptions);
  });
});

describe("a turning stair", () => {
  it("a side is named on every flight and landing that has it", () => {
    const all = built(house(U("")));
    expect(sides(all)).toEqual({
      "flight 1, left": OPEN,
      "flight 1, right": OPEN,
      "flight 2, left": OPEN,
      "flight 2, right": OPEN,
      "landing 1, top": OPEN,
      "landing 1, right": OPEN,
      "landing 1, bottom": OPEN,
      "landing 1, left": OPEN,
    });
    const left = built(house(U("rail left")));
    for (const [edge, answer] of Object.entries(sides(left)))
      expect(answer, edge).toBe(edge.endsWith("left") ? OPEN : OMITTED);
    expect(railOf(left).length).toBeGreaterThan(0);
    expect(railOf(left).length).toBeLessThan(railOf(all).length);
    expect(railOf(built(house(U("rail none"))))).toEqual([]);
  });

  it("the landing's edge alone, its rail reaching both corners where no newel stands", () => {
    const m = built(house(U("rail top")));
    expect(Object.entries(sides(m)).filter(([, a]) => a === OPEN)).toEqual([["landing 1, top", OPEN]]);
    const xs = railOf(m).flatMap((s) => s.positions.filter((_, i) => i % 3 === 0));
    expect([Math.min(...xs), Math.max(...xs)]).toEqual([2_000_000, 4_100_000]);
  });
});

describe("a turning stair in a `place` frame", () => {
  const placed = (how: string) =>
    built(
      `plan "P" { units mm wall id=w exterior thickness 200 { (0,0) (12000,0) (12000,12000) (0,12000) close } component k() { ${U("rail left")} } place k() as p at (6000,6000) ${how} }`,
    );
  it.each([
    ["mirror x", "right"],
    ["rotate 90", "top"],
    ["rotate 270", "bottom"],
  ])("`%s` carries the railed side of every flight and landing", (how, on) => {
    const answers = Object.entries(sides(placed(how)));
    const named = answers.filter(([edge]) => edge.endsWith(on)).map(([edge]) => edge);
    expect(named).toEqual(["flight 1", "flight 2", "landing 1"].map((e) => `${e}, ${on}`));
    for (const [edge, answer] of answers) expect(answer, edge).toBe(edge.endsWith(on) ? OPEN : OMITTED);
    expect(railOf(placed(how))).toHaveLength(railOf(placed("")).length);
  });
});

it("a `winders` landing carries the one side named", () => {
  const winder = (rail: string) =>
    built(
      house(`stair id=t dir up width 1000 ${rail} {
      flight at (3000,2500) size 1000x1100
      landing at (3000,1500) size 1000x1000 winders 3
      flight at (2120,1500) size 880x1000
    }`),
    );
  const [all, right] = [winder(""), winder("rail right")];
  expect(sides(all)["landing 1, right"]).toBe(OPEN);
  expect(sides(right)).toMatchObject({ "landing 1, right": OPEN, "landing 1, top": OMITTED, "flight 1, right": OPEN });
  expect(railOf(right).length).toBeGreaterThan(0);
  expect(railOf(right).length).toBeLessThan(railOf(all).length);
  // Everything built stands on the right edge, x = 4000, the newels centred over the stringer inside it.
  expect(railOf(right).every((s) => (s.positions[0] as number) > 3_800_000)).toBe(true);
});

describe("in a `place` frame", () => {
  const placed = (rail: string, how: string) =>
    built(
      `plan "P" { units mm wall id=w exterior thickness 200 { (0,0) (9000,0) (9000,9000) (0,9000) close } component k() { stair id=s at (0,0) size 700x1700 dir up ${rail} } place k() as p at (2500,2500) ${how} }`,
    );
  it.each([
    ["", "left", "right"],
    ["mirror x", "right", "left"],
    ["mirror y", "left", "right"],
    ["rotate 90", "top", "bottom"],
    ["rotate 180", "right", "left"],
    ["rotate 270", "bottom", "top"],
  ])("`%s` carries the railed side", (how, on, off) => {
    const m = placed("rail left", how);
    expect(sides(m)).toEqual({ [`flight 1, ${on}`]: OPEN, [`flight 1, ${off}`]: OMITTED });
    expect(railOf(m)).toHaveLength(9);
  });

  it("the mirrored stair's balustrade is the mirror image", () => {
    const points = (m: Mesh3D, flip: boolean) => {
      const out = new Set<string>();
      for (const s of railOf(m))
        for (let i = 0; i < s.positions.length; i += 3)
          out.add(`${(flip ? -1 : 1) * (s.positions[i] as number)},${s.positions[i + 1]},${s.positions[i + 2]}`);
      return [...out];
    };
    const span = (m: Mesh3D) => points(m, false).map((p) => Number(p.split(",")[0]));
    const [a, b] = [placed("rail left", ""), placed("rail left", "mirror x")];
    // Both frames hold the stair's own box, so the images meet about the sum of its ends.
    const boxOf = (m: Mesh3D) => {
      const xs = m.nodes
        .filter((n) => n.kind === "stair" && n.part === "stringer")
        .flatMap((n) => n.shells.flatMap((s) => s.positions.filter((_, i) => i % 3 === 0)));
      return [Math.min(...xs), Math.max(...xs)] as const;
    };
    const sum = boxOf(a)[0] + boxOf(b)[1];
    const shifted = points(b, true).map((p) => {
      const [x, y, z] = p.split(",");
      return `${Number(x) + sum},${y},${z}`;
    });
    expect(shifted.sort()).toEqual(points(a, false).sort());
    expect(Math.max(...span(a))).toBeLessThan((boxOf(a)[0] + boxOf(a)[1]) / 2);
  });
});

describe("the two storeys of one stair", () => {
  const down = STEPS.replace("dir up", "dir down");
  it("a clause on the upper stop is not read, and the ledger says so", () => {
    const m = built(house(STEPS, `${down} rail none`));
    expect(railOf(m)).toEqual(railOf(built(house(STEPS, down))));
    expect(railOf(m)).toHaveLength(18);
    expect(row(m, "stair-rail-on-upper-stop")).toMatchObject([{ id: "t", field: "rail(L2)", value: "not-read" }]);
    const own = built(house(`${STEPS} rail none`, down));
    expect(railOf(own)).toEqual([]);
    expect(row(own, "stair-rail-on-upper-stop")).toEqual([]);
  });

  it("a stair only the upper storey draws is built from that statement, its clause too", () => {
    const m = built(house("", `${down} rail left`));
    expect(railOf(m)).toHaveLength(9);
    expect(row(m, "stair-rail-on-upper-stop")).toEqual([]);
  });
});

describe("under a void's railing", () => {
  const RIVERSIDE = readFileSync(join(REPO, "examples", "showcase", "riverside-house.arch"), "utf8");
  const LOWER = "stair id=st dir up width 1000";
  const fence = (m: Mesh3D) => m.nodes.find((n) => n.key === "L2/fence:v_stair:rail");
  it("`rail none` leaves that railing alone, now whole: no balustrade climbs into its place", () => {
    expect(RIVERSIDE).toContain(LOWER);
    const [plan, none] = [
      buildMesh(sceneOf(RIVERSIDE)),
      buildMesh(sceneOf(RIVERSIDE.replace(LOWER, `${LOWER} rail none`))),
    ];
    expect(row(plan, "void-rail-trimmed-at-stair")).toMatchObject([{ id: "v_stair", field: "rail_trimmed(3)" }]);
    expect(row(none, "void-rail-trimmed-at-stair")).toEqual([]);
    expect(railOf(none)).toEqual([]);
    expect(fence(none)?.extras.edges).toBe("1 2 3");
    expect([fence(plan)?.shells.length, fence(none)?.shells.length]).toEqual([38, 51]);
  });
});

describe("what does not move", () => {
  // Taken from `main` before the clause was read, over plans with a straight and a turning stair.
  // RM9.288 (approved on PR #2349): both move. The newels and the handrail stand inside the opening of the slab above
  // instead of in the slab; with the old railing put back, both give the old values (were eea88c29 and 5efd1a6d).
  it.each([
    ["two-storey.arch", "7ed48de64bc1b2604acbd5aded5e38e530ffbd56837128d7c3ea7f162c51b7ac"], // RM9.438: example source edited, the upstairs WC moved 200 mm (was 190ee3b0)
    ["turning-stair.arch", "e7604ae0f7fd2d3ac7862d24da3d30f8568784d46a85e6329a2e6974a51f754d"],
  ])("%s, which writes no clause, builds the Mesh3D it built before", (name, pin) => {
    const src = EXAMPLES_LIST.find(([n]) => n === name)?.[1] ?? "";
    expect(sha256(JSON.stringify(buildMesh(sceneOf(src))))).toBe(pin);
  });

  it("naming every side builds what no clause builds, on every stair of the corpus", () => {
    let stairs = 0;
    for (const [name, src] of EXAMPLES_LIST) {
      if (!/^\s*stair\b/m.test(src)) continue;
      const scene = sceneOf(src);
      const named = structuredClone(scene);
      for (const l of named.levels)
        for (const s of l.stairs) {
          expect(s.rail, name).toBeUndefined();
          s.rail = ["top", "bottom", "left", "right"];
          stairs++;
        }
      const [a, b] = [buildMesh(scene), buildMesh(named)];
      expect(b.nodes, name).toEqual(a.nodes);
      const words = ["stair-rail-from-plan", "stair-rail-on-upper-stop"];
      expect(
        b.assumptions.filter((x) => !words.includes(x.rule)),
        name,
      ).toEqual(a.assumptions);
    }
    expect(stairs).toBeGreaterThan(5);
  }, 30_000);

  it("sections and elevations draw no balustrade, so the clause moves none", () => {
    for (const [without, withNone] of [
      [STEPS, `${STEPS} rail none`],
      [U(""), U("rail left")],
    ] as const) {
      const [a, b] = [without, withNone].map((s) => collectMesh(sceneOf(house(s)))) as [
        ReturnType<typeof collectMesh>,
        ReturnType<typeof collectMesh>,
      ];
      expect(a.solids.some((s) => s.kind === "stair")).toBe(true);
      expect(b.solids).toEqual(a.solids);
      for (const view of [
        { kind: "elevation", look: "up" },
        { kind: "section", look: "up", at: 2_300_000 },
        { kind: "section", look: "right", at: 2_850_000 },
      ] as const)
        expect(JSON.stringify(sectionView(b, view).bands)).toBe(JSON.stringify(sectionView(a, view).bands));
    }
  });
});

it("Scene3D carries the sides, and refuses a word that is none", () => {
  const scene = JSON.parse(JSON.stringify(sceneOf(house(`${STEPS} rail left`)))) as Scene3D;
  expect(scene.levels[0]?.stairs[0]?.rail).toEqual(["left"]);
  expect(validateScene3D(scene)).toEqual([]);
  (scene.levels[0]?.stairs[0] as { rail: string[] }).rail = ["near"];
  expect(validateScene3D(scene)).not.toEqual([]);
});
