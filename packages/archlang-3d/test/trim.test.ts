/**
 * The trim of doorways and windows (product-roadmap card RM8.6; design
 * `docs/plans/product-roadmap/design/visual-language.md` §2.1, §2.2): a minimal plan for each kind
 * of detail, its parts and its ledger rows; then, over the corpus, every trim shell closed, square
 * and in whole micrometres, and the side the 3D calls a window's outside the side the core's own
 * drawing puts the sill on.
 */
import { compile, resolvePlan } from "@chanmeng666/archlang";
import { describe, expect, it, vi } from "vitest";
import {
  adaptPlan,
  buildMesh,
  insideOf,
  validateScene3D,
  type Mesh3D,
  type MeshNode,
  OPENING_DETAIL,
} from "../src/index.js";
import * as extrude from "../src/mesh/extrude.js";
import { nameOf } from "../src/mesh/types.js";
import { checkNaming, readGlbNodes, writeGlb } from "../src/node.js";
import { SlabCuts } from "../src/mesh/slab-cuts.js";
import { openEdges, signedVolume } from "../src/node.js";
import { EXAMPLES_LIST, STRESS_PLANS, WORLD } from "./corpus.js";

const MM = 1000;
const SHELL = `wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }`;
const ROOM = `room id=r at (0,0) size 6000x4000 label "R" uses living`;
const plan = (body: string): string => `plan "t" { units mm ${body} }`;

function mesh(source: string): Mesh3D {
  const r = adaptPlan(source, { world: WORLD });
  if (!r.ok) throw new Error(`refused: ${r.refusal.code}`);
  return buildMesh(r.scene);
}
const node = (m: Mesh3D, key: string): MeshNode | undefined => m.nodes.find((n) => n.key === key);
const rows = (m: Mesh3D, id: string) =>
  m.assumptions.filter((a) => a.id === id && /^(door|window)-/.test(a.rule)).map((a) => [a.rule, a.value]);

/** [min, max] of the shells' x, y (up) and z (plan y), µm. */
function extent(shells: MeshNode["shells"]): [[number, number], [number, number], [number, number]] {
  const e: Array<[number, number]> = [
    [Infinity, -Infinity],
    [Infinity, -Infinity],
    [Infinity, -Infinity],
  ];
  for (const s of shells)
    s.positions.forEach((v, i) => {
      const r = e[i % 3] as [number, number];
      r[0] = Math.min(r[0], v);
      r[1] = Math.max(r[1], v);
    });
  return e as [[number, number], [number, number], [number, number]];
}

describe("a doorway's lining and casing (§2.1)", () => {
  // A 900 mm hinged door in the shell's bottom run (y = 4000, the room above it): t = 200 mm.
  const door = mesh(plan(`${SHELL} ${ROOM} door id=d at (3000,4000) width 900 wall shell swing in`));

  it("sizes every piece off the host's thickness: l = 0.1 t, c = 0.35 t, p = 0.1 t, clamped", () => {
    expect([OPENING_DETAIL.lining(200), OPENING_DETAIL.casingWidth(200), OPENING_DETAIL.casingProud(200)]).toEqual([
      20, 70, 20,
    ]);
    // The clamps: a 60 mm stud wall and a 600 mm masonry one.
    expect([OPENING_DETAIL.lining(60), OPENING_DETAIL.casingWidth(60), OPENING_DETAIL.casingProud(60)]).toEqual([
      12, 50, 10,
    ]);
    expect([OPENING_DETAIL.lining(600), OPENING_DETAIL.casingWidth(600), OPENING_DETAIL.casingProud(600)]).toEqual([
      25, 90, 20,
    ]);
    expect(rows(door, "d")).toEqual([
      ["door-lining-default", { thickness: 20, slot: 40, head: true }],
      ["door-casing-default", { width: 70, proud: 20, head: true }],
    ]);
  });

  it("lines the jambs and the head in two halves, a 40 mm slot left for the leaf, which keeps its length", () => {
    const lining = node(door, "L1/door:d:lining") as MeshNode;
    expect(lining.shells.length).toBe(6);
    const [x, y, z] = extent(lining.shells);
    expect([x, y, z]).toEqual([
      [2_550_000, 3_450_000],
      [0, 2_100_000],
      [3_900_000, 4_100_000],
    ]);
    // No lining in the slot: every shell lies wholly on one side of it.
    for (const s of lining.shells) {
      const [, , [z0, z1]] = extent([s]);
      expect(z1 <= 3_980_000 || z0 >= 4_020_000, `${z0}…${z1}`).toBe(true);
    }
    // The leaf: jamb to jamb as before (the core's `doorLeaves` leaf), in the slot.
    const [lx, , lz] = extent((node(door, "L1/door:d") as MeshNode).shells);
    expect([lx, lz]).toEqual([
      [2_550_000, 3_450_000],
      [3_980_000, 4_020_000],
    ]);
  });

  it("charges the casing ends against the slab above the door (RM9.499)", () => {
    const shared = vi.spyOn(SlabCuts.prototype, "shared");
    try {
      const m = mesh(
        plan(`level 1 height 2600 {
        ${SHELL} ${ROOM} door id=d at (3000,4000) width 900 wall shell
        wall id=ch partition thickness 100 height 4200 { (500,500) (1100,500) (1100,1100) (500,1100) close }
      }
      level 2 height 2600 { ${SHELL} ${ROOM} }`),
      );
      expect(node(m, "L1/door:d:casing")).toBeDefined();
      expect(shared.mock.calls.some(([p]) => p.outer.some(([x]) => x === 2480 * MM))).toBe(true);
    } finally {
      shared.mockRestore();
    }
  });

  it("cases both faces: legs from the floor to the head, the head piece over the full width", () => {
    const casing = node(door, "L1/door:d:casing") as MeshNode;
    expect(casing.shells.length).toBe(6);
    const [x, y, z] = extent(casing.shells);
    expect([x, y, z]).toEqual([
      [2_480_000, 3_520_000],
      [0, 2_170_000],
      [3_880_000, 4_120_000],
    ]);
  });

  it("leaves out a barn door's casing on the face its panel hangs on, and a garage door's altogether", () => {
    const barn = mesh(plan(`${SHELL} ${ROOM} door id=d barn at (3000,4000) width 900 wall shell swing out`));
    expect((node(barn, "L1/door:d:casing") as MeshNode).shells.length).toBe(3);
    // `swing out` is the face away from the room (z > 4100 mm): no casing there.
    expect(extent((node(barn, "L1/door:d:casing") as MeshNode).shells)[2]).toEqual([3_880_000, 3_900_000]);
    expect(rows(barn, "d").at(-1)).toEqual(["door-casing-omitted", ["-face:barn"]]);
    const garage = mesh(plan(`${SHELL} ${ROOM} door id=d garage at (3000,4000) width 2400 wall shell`));
    expect(node(garage, "L1/door:d:casing")).toBeUndefined();
    expect(node(garage, "L1/door:d:lining")).toBeDefined();
    expect(rows(garage, "d").at(-1)).toEqual(["door-casing-omitted", "garage"]);
  });

  it("leaves out a leg that would stand in another wall (a doorway at a corner), never shortening it", () => {
    const corner = mesh(plan(`${SHELL} ${ROOM} door id=d at (550,4000) width 900 wall shell swing in`));
    const casing = node(corner, "L1/door:d:casing") as MeshNode;
    expect(casing.shells.length).toBe(5);
    // The inside face's leg toward x = 0 would stand in the shell's left run: left out, and the
    // head piece stops at that jamb.
    expect(rows(corner, "d").at(-1)).toEqual(["door-casing-omitted", ["+face:end:wall"]]);
    for (const s of casing.shells) {
      const [[x0, x1]] = extent([s]);
      expect(x1 - x0 === 70 * MM || x1 - x0 >= 900 * MM, `${x0}…${x1}`).toBe(true);
    }
  });

  it("trims a passage named after its rooms, its id written in the node's name so that a GLB can hold it", async () => {
    const flat = mesh(EXAMPLES_LIST.find(([n]) => n === "two-bed.arch")?.[1] ?? "");
    expect(flat.assumptions.filter((a) => a.rule === "opening-trim-omitted")).toEqual([]);
    const lining = node(flat, "L1/opening:r_living|r_hall%3Aopen:lining") as MeshNode;
    expect(lining.id).toBe("r_living|r_hall:open");
    const { nodes, levels } = await readGlbNodes(await writeGlb(flat));
    expect(checkNaming(nodes, levels, flat).failures).toEqual([]);
    // The same passage with an id of its own has the same trim.
    const two = (id: string) =>
      mesh(
        plan(
          `room id=a at (0,0) size 3000x4000 room id=b at (3000,0) size 3000x4000 walls from rooms exterior 200 partition 100 { open ${id}between a and b width 900 }`,
        ),
      );
    const trim = (m: Mesh3D) => m.nodes.filter((n) => n.kind === "opening").map((n) => [n.part, n.shells]);
    expect(trim(two("")).map(([part]) => part)).toEqual(["casing", "lining"]);
    expect(trim(two(""))).toEqual(trim(two("id=p ")));
  });

  describe("an opening as high as its wall, where none of that wall is left at an end (card RM8.6c)", () => {
    // A 100 mm wall down the middle of the shell, 3800 mm between its two faces (y 100 and y 3900).
    const kit = (opening: string, more = "", place = "at (0,0)"): string => `plan "t" { units mm
      component k() { ${SHELL} wall id=p partition thickness 100 { (3000,0) (3000,4000) } ${more} ${opening} }
      place k() as a ${place} }`;
    const PLACES = ["at (0,0)", "at (6000,0) mirror x", "at (0,4000) mirror y", "at (4000,0) rotate 90"];
    const built = (opening: string, more = "", place = PLACES[0]) => {
      const m = mesh(kit(opening, more, place));
      const parts = (part: string) => node(m, `L1/opening:a.o:${part}`)?.shells ?? [];
      return { lining: parts("lining"), casing: parts("casing"), rows: rows(m, "a.o"), bare: bareRow(m, "a.o") };
    };
    const bareRow = (m: Mesh3D, id: string) =>
      m.assumptions.find((a) => a.id === id && a.rule === "opening-end-bare")?.value;
    /** Where the pieces stand along the wall (plan y), each as `[from, to]`. */
    const along = (shells: MeshNode["shells"]) => shells.map((s) => extent([s])[2]).sort((x, y) => x[0] - y[0]);
    const at = (y: number, width: number, more = "") => `opening id=o at (3000,${y}) width ${width} wall p ${more}`;

    it("the whole wall opened: no trim, and the ledger says what it ends on", () => {
      const x = built(at(2000, 3800));
      expect([x.lining, x.casing]).toEqual([[], []]);
      expect(x.rows).toEqual([]);
      expect(x.bare).toEqual(["start:wall a.shell", "end:wall a.shell"]);
    });

    it("a piece of the wall left at one end: trimmed at that end alone", () => {
      const x = built(at(1350, 2500));
      expect(along(x.lining)).toEqual([[2_588_000, 2_600_000]]);
      // A leg on each face, past the jamb.
      expect(along(x.casing)).toEqual([
        [2_600_000, 2_650_000],
        [2_600_000, 2_650_000],
      ]);
      expect(x.bare).toEqual(["start:wall a.shell"]);
      expect(x.rows.map(([rule]) => rule)).toEqual(["door-lining-default", "door-casing-default"]);
    });

    it("a piece left at both ends: trimmed as before", () => {
      const x = built(at(2000, 1000));
      expect(along(x.lining)).toEqual([
        [1_500_000, 1_512_000],
        [2_488_000, 2_500_000],
      ]);
      expect(x.casing).toHaveLength(4);
      expect(x.bare).toBeUndefined();
      // A millimetre and a half of wall is a piece of it.
      expect(built(at(2000, 3797)).bare).toBeUndefined();
    });

    it("an opening lower than the wall has its lining at both ends and its head", () => {
      const x = built(at(2000, 3800, "head 2100"));
      expect(x.lining).toHaveLength(3);
      expect(x.bare).toBeUndefined();
    });

    it.each(PLACES)("is the same mirrored and turned: %s", (place) => {
      const sizes = (shells: MeshNode["shells"]) =>
        shells
          .map((s) =>
            extent([s])
              .map(([a, b]) => b - a)
              .sort((a, b) => a - b)
              .join(),
          )
          .sort();
      for (const [y, w, lining, casing, bare] of [
        [2000, 3800, 0, 0, 2],
        [1350, 2500, 1, 2, 1],
        [2650, 2500, 1, 2, 1],
        [2000, 1000, 2, 4, 0],
      ] as const) {
        const [x, home] = [built(at(y, w), "", place), built(at(y, w))];
        expect([x.lining.length, x.casing.length, ((x.bare as string[]) ?? []).length], `${y}`).toEqual([
          lining,
          casing,
          bare,
        ]);
        expect([sizes(x.lining), sizes(x.casing)]).toEqual([sizes(home.lining), sizes(home.casing)]);
      }
    });

    it("goes by the walls' shape, not by whose they are", () => {
      // One wall round a corner: the opening runs to the corner's inner face, on the wall's own other leg.
      const L = "wall id=q partition thickness 100 { (1000,2000) (2000,2000) (2000,3000) }";
      const corner = (x: number) => built(`opening id=o at (${x},2000) width 600 wall q`, L);
      expect(corner(1650).bare).toEqual(["end:wall a.q"]);
      expect(corner(1640).bare).toBeUndefined();
      // A wall that meets one face alone, this one going on behind it (a corridor's mouth): a piece is left.
      const T = (y: number) => `wall id=c${y} partition thickness 100 { (3000,${y}) (6000,${y}) }`;
      const mouth = built(at(2000, 900), `${T(1500)} ${T(2500)}`);
      expect(mouth.bare).toBeUndefined();
      expect(mouth.lining).toHaveLength(2);
      // Past both faces, that wall's side is the end, though this one goes on behind it.
      const X = (y: number) => `wall id=c${y} partition thickness 100 { (0,${y}) (6000,${y}) }`;
      expect(built(at(2000, 900), `${X(1500)} ${X(2500)}`).bare).toEqual(["start:wall a.c1500", "end:wall a.c2500"]);
      // A wall lower than the opening does not close its end.
      const low = X(1500).replace("thickness 100", "thickness 100 height 1000");
      expect(built(at(2000, 900), `${low} ${X(2500)}`).bare).toEqual(["end:wall a.c2500"]);
      // No wall at all past the end.
      const stub = "wall id=q partition thickness 100 { (1000,2000) (2000,2000) }";
      expect(built("opening id=o at (1700,2000) width 700 wall q", stub).bare).toEqual(["end:no wall"]);
    });

    it("a door keeps the frame its leaf hangs in", () => {
      const m = mesh(kit("door id=o at (3000,2000) width 3800 wall p head 3000"));
      expect(node(m, "L1/door:a.o:lining")?.shells).toHaveLength(4);
      expect(bareRow(m, "a.o")).toBeUndefined();
    });

    /** What an opening `o` of a plan has: its bare ends, and how many shells of each trim part. */
    const trimOf = (body: string) => {
      const m = mesh(plan(body));
      const n = (part: string) => node(m, `L1/opening:o:${part}`)?.shells.length ?? 0;
      return [bareRow(m, "o"), n("lining"), n("casing")];
    };

    it("on a curved wall reads each end square to the arc", () => {
      const drum = (width: number, more = "") =>
        trimOf(`wall id=w exterior thickness 200 { (0,3000) arc (3000,0) radius 3000 cw } ${more}
          opening id=o on w at 50% width ${width}`);
      expect(drum(2000)).toEqual([undefined, 2, 0]);
      // To the side of a wall across the arc, which a millimetre along the chord would miss: both ways round.
      const spoke = (deg: number) => {
        const at = (r: number) =>
          [3000 - r * Math.cos((deg * Math.PI) / 180), 3000 - r * Math.sin((deg * Math.PI) / 180)].map(Math.round);
        return `wall id=c exterior thickness 200 { (${at(2000)}) (${at(4000)}) }`;
      };
      // 3000 mm of a 3000 mm radius is one radian: its ends are 28.65 degrees either side of 45, and the spoke's side
      // is 100 mm off its line.
      const off = 28.648 + (Math.asin(100 / 3000) * 180) / Math.PI;
      expect(drum(3000, spoke(45 + off))).toEqual([["end:wall c"], 1, 0]);
      expect(drum(3000, spoke(45 - off))).toEqual([["start:wall c"], 1, 0]);
    });

    it("retains the return behind a partition on just one curved face", () => {
      const meet = (y: number) =>
        trimOf(`grid 0 wall id=w exterior thickness 200 { (-3000,0) arc (3000,0) radius 3000 cw }
        opening id=o on w at 50% width 3000 wall id=c partition thickness 100 { (1550,${y}) (1550,0) }`);
      expect(meet(-2550)).toEqual([undefined, 2, 0]);
      expect(meet(-4000)).toEqual([["end:wall c"], 1, 0]);
    });

    it("on a curved wall sees the arc's free end", () => {
      const free = (at: string, dir: string) =>
        trimOf(`wall id=w exterior thickness 200 { (0,3000) arc (3000,0) radius 3000 cw }
          opening id=o on w at ${at} width 2000 ${dir}`);
      const long = (Math.PI / 2) * 3000;
      expect(free(`${Math.round(long - 900)}`, "")).toEqual([["end:no wall"], 1, 0]);
      expect(free("900", "")).toEqual([["start:no wall"], 1, 0]);
    });

    it.each(["cw", "ccw"])("rejects jambs beyond the inner diameter: %s", (way) => {
      const [a, b] = way === "cw" ? ["(0,1000)", "(1000,0)"] : ["(1000,0)", "(0,1000)"];
      expect(
        compile(
          plan(`wall id=w exterior thickness 200 { ${a} arc ${b} radius 1000 ${way} major }
          opening id=o on w at 50% width 3500`),
        ).diagnostics.map((d) => d.code),
      ).toContain("E_ARC_DOORWAY_WIDTH");
    });

    // The bend is at (4000,0); each opening is 1000 wide and its end is short of the bend by so much.
    const bend = (deg: number, short: number, half = 100) => {
      const [x, y] = [4000 + 3000 * Math.cos((deg * Math.PI) / 180), 3000 * Math.sin((deg * Math.PI) / 180)];
      return [
        `{ (0,0) (4000,0) (${Math.round(x)},${Math.round(y)}) }`,
        `opening id=o at (${3500 - short},0) width 1000`,
        half,
      ] as const;
    };
    it.each([30, 45, 60, -30, -45, -60])("a bend of %d degrees leads on from the opening: a piece is left", (deg) => {
      // From where the bend's inner corner is, to the bend itself.
      for (const short of [0, 10, 20, 26, 30, 41, 57, 80]) {
        const [line, opening] = bend(deg, short);
        const [bare, lining, casing] = trimOf(`wall id=q exterior thickness 200 ${line} ${opening} wall q`);
        expect([bare, lining], `${short}`).toEqual([undefined, 2]);
        expect(casing, `${short}`).toBeGreaterThanOrEqual(3);
      }
    });
    it("written from the other end, the bend is at the opening's start, and it leads on as well", () => {
      for (const y of [2000, -2000])
        expect(
          trimOf(
            `wall id=q exterior thickness 200 { (6000,${y}) (4000,0) (0,0) } opening id=o at (3470,0) width 1000 wall q`,
          )[0],
        ).toBeUndefined();
    });

    it("a sharp corner's other leg is the end, measured on its slant", () => {
      // The leg back at 45 degrees crosses this wall's line 141 mm short of the corner.
      for (const deg of [135, -135]) {
        const at = (short: number) => {
          const [line, opening] = bend(deg, short);
          return trimOf(`wall id=q exterior thickness 200 ${line} ${opening} wall q`)[0];
        };
        expect([at(100), at(141)]).toEqual([["end:wall q"], ["end:wall q"]]);
        expect(at(145)).toBeUndefined();
        // Some of this wall is left before it.
        expect(at(200)).toBeUndefined();
      }
    });

    it("a thicker wall in line, flush on one face, is no piece of this one", () => {
      for (const y of [100, -100])
        expect(
          trimOf(`wall id=q exterior thickness 100 { (0,0) (4000,0) }
            wall id=r exterior thickness 300 { (4000,${y}) (7000,${y}) } opening id=o at (3350,0) width 1000 wall q`),
        ).toEqual([["end:wall r"], 1, 2]);
    });

    it("gives no height for a leg that is not built", () => {
      // A roof that slopes across the wall shortens the leg on one face; one end is on the outer wall.
      const at = (y: number) =>
        mesh(`plan "t" { units mm level 0 "Top" height 2600 {
          room id=a at (0,0) size 1000x6000 room id=b at (1000,0) size 7000x6000
          walls from rooms exterior 200 partition 100 { }
          roof polygon (-100,-100) (8100,-100) (8100,6100) (-100,6100) edges verge eave verge eave pitch 50 eaves 150
          wall id=p partition thickness 100 { (1000,0) (1000,6000) } opening id=o at (1000,${y}) width 5400 wall p } }`);
      const legs = (m: Mesh3D) => {
        const row = m.assumptions.find((a) => a.id === "o" && a.field === "casing_mm");
        return (row as { value: { faces: Array<{ legs: unknown }> } }).value.faces.map((f) => f.legs);
      };
      const some = expect.any(Number);
      expect(legs(at(2800))).toEqual([
        [null, some],
        [null, some],
      ]);
      expect(legs(at(3200))).toEqual([
        [some, null],
        [some, null],
      ]);
    });

    it("a passage named after its rooms follows the same rule", () => {
      const two = (width: string) =>
        mesh(
          plan(
            `room id=a at (0,0) size 3000x4000 room id=b at (3000,0) size 3000x4000 walls from rooms exterior 200 partition 100 { open between a and b ${width} }`,
          ),
        );
      const id = "a|b:open";
      expect(bareRow(two(""), id)).toEqual(["start:wall exterior", "end:wall exterior"]);
      expect(two("").nodes.filter((n) => n.kind === "opening" && n.part)).toEqual([]);
      expect(bareRow(two("width 900"), id)).toBeUndefined();
    });
  });

  it("writes an id into a node's name so that no two share one", () => {
    for (const id of ["door_1", "a-b", "a|b"]) expect(nameOf(id)).toBe(id);
    expect(["a:b", "a/b", "a b", "a%3Ab"].map(nameOf)).toEqual(["a%3Ab", "a%2Fb", "a%20b", "a%253Ab"]);
  });

  it("cases a cased opening too, its lining whole across the wall (no leaf, no slot)", () => {
    const m = mesh(plan(`${SHELL} ${ROOM} opening id=o at (3000,4000) width 900 wall shell`));
    const lining = node(m, "L1/opening:o:lining") as MeshNode;
    expect(extent(lining.shells)[2]).toEqual([3_900_000, 4_100_000]);
    expect(node(m, "L1/opening:o:casing")).toBeDefined();
  });
});

describe("a window's reveal, sill and board (§2.2)", () => {
  // A 1200 mm window in the shell's top run (y = 0): the room is below it, the outside above.
  const win = mesh(plan(`${SHELL} ${ROOM} window id=w at (3000,0) width 1200 wall shell`));

  // All three windows have floor on both sides. Neither floor order
  // nor the mesh's chords should turn an interior reveal into a sill.
  it.each([
    {
      name: "a 10 mm recess",
      wall: "wall id=w exterior thickness 1000 { (0,0) (6000,0) }",
      a: "room id=a at (0,500) size 6000x3000",
      b: "room id=b at (0,-3510) size 6000x3000",
      window: "window id=x on w at 3000 width 1200",
    },
    {
      // At 51%, radii 2280 and 3720 are inside the disk and outer room.
      name: "the circular room between chord vertices",
      wall: "wall id=w partition thickness 720 { (6000,3000) arc (0,3000) radius 3000 }",
      a: "room id=a circle at (3000,3000) radius 2640",
      b: "room id=b polygon (6360,3000) arc (-360,3000) radius 3360 (-360,-2000) (6360,-2000)",
      window: "window id=x on w at 51% width 800",
    },
    {
      // Both ±501 are floor. The room on +y ends at 850, before +1000.
      name: "two flush rooms of different depths",
      wall: "wall id=w partition thickness 1000 { (0,0) (6000,0) }",
      a: "room id=a at (0,500) size 6000x350",
      b: "room id=b at (0,-3500) size 6000x3000",
      window: "window id=x on w at 3000 width 1200",
    },
  ])("draws no outside sill at $name", ({ wall, a, b, window }) => {
    for (const rooms of [
      [a, b],
      [b, a],
    ]) {
      const src = plan([wall, ...rooms, window].join("\n"));
      const c = compile(src);
      expect(c.errors).toEqual([]);
      const ink = c.scene!.nodes.filter((n) => n.layer === "windows");
      expect(ink.length).toBeGreaterThan(0);
      expect(ink.filter((n) => (n.prim.t === "polygon" || n.prim.t === "path") && n.paint.fill === "none")).toEqual([]);
      const m = mesh(src);
      expect(rows(m, "x")).toContainEqual(["window-inside-probe", "both"]);
      expect(node(m, "L1/window:x:reveal")!.shells).toHaveLength(6);
      expect(node(m, "L1/window:x:sill")).toBeUndefined();
      expect(node(m, "L1/window:x:board")).toBeUndefined();
    }
  });

  it("bounds mesh floor reads and includes the polygon edge tolerance", () => {
    const src = plan(`grid 0 wall id=w exterior thickness 720 { (0,0) (6000,0) }
      room id=far circle at (3000,6000) radius 1000
      room id=near at (0,251) size 6000x110
      window on w at 50% width 800`);
    const r = adaptPlan(src);
    if (!r.ok) throw new Error(r.refusal.message);
    const lv = r.scene.levels[0]!;
    const o = lv.openings[0]!;
    const near = lv.floors.find((f) => f.id === "near")!;
    const calls = vi.spyOn(extrude, "where");
    try {
      for (const gap of [0, 2, 3]) {
        calls.mockClear();
        const outer = near.polygon.outer.map(([x, y]): [number, number] => [x, y - gap]);
        const floors = lv.floors.map((f) => (f === near ? { ...f, polygon: { outer } } : f));
        expect(insideOf(o, 720 * MM, { ...lv, floors })).toBe(gap <= 2 ? 1 : null);
        expect(calls.mock.calls.map(([, ring]) => ring)).toEqual(gap <= 2 ? [outer] : []);
      }
    } finally {
      calls.mockRestore();
    }
  });

  const ring = (outer: number, inner: number) =>
    `room id=a polygon (${3000 - outer},3000) arc (${3000 + outer},3000) radius ${outer} cw
      (${3000 + inner},3000) arc (${3000 - inner},3000) radius ${inner} ccw`;
  const curved = (room: string, reverse = false) =>
    `wall id=w exterior thickness 720 { ${reverse ? "(0,3000) arc (6000,3000) radius 3000 cw" : "(6000,3000) arc (0,3000) radius 3000 ccw"} }
    ${room}
    window id=x on w at ${reverse ? 49 : 51}% width 800`;

  it.each(["", "rotate 90", "mirror x", "rotate 270 mirror x"])(
    "keeps the sill outside a narrow curved floor between chord vertices (%s)",
    (pose) => {
      // The floor occupies radii 2340..2640. The near probe is at 2639,
      // outside the mesh chord at 51%, and the far one at 2280 misses.
      const src = plan(`component Wing() {
        ${curved(ring(2640, 2340))}
      }
      place Wing() as k at (9000,9000) ${pose}`);
      const c = compile(src);
      expect(c.errors).toEqual([]);
      expect(
        c.scene!.nodes.filter((n) => n.layer === "windows" && n.prim.t === "path" && n.paint.fill === "none"),
      ).toHaveLength(1);
      const r = adaptPlan(src);
      if (!r.ok) throw new Error(r.refusal.code);
      const scene = JSON.parse(JSON.stringify(r.scene));
      expect(validateScene3D(scene)).toEqual([]);
      const m = buildMesh(scene);
      expect(rows(m, "k.x")).toContainEqual(["window-inside-probe", pose.includes("mirror") ? "+normal" : "-normal"]);
      expect(node(m, "L1/window:k.x:sill")).toBeDefined();
      expect(node(m, "L1/window:k.x:board")).toBeDefined();
      expect(node(m, "L1/window:k.x:reveal")!.shells).toHaveLength(3);
    },
  );

  it("keeps the exact boundary on either face and the storeys separate", () => {
    const src = plan(`grid 0
      level 1 { ${curved(ring(2638, 2340))} }
      level 2 { ${curved(ring(2639, 2340), true)} }
      level 3 { ${curved(ring(3660, 3360))} }
      level 4 { ${curved(ring(2640, 2340) + "\nroom id=b at (0,-800) size 6000x440")} }`);
    const c = compile(src);
    expect(c.errors).toEqual([]);
    expect(
      c.pages!.map((p) =>
        p.scene!.nodes.some((n) => n.layer === "windows" && n.prim.t === "path" && n.paint.fill === "none"),
      ),
    ).toEqual([false, true, true, false]);
    const m = mesh(src);
    expect(m.nodes.filter((n) => n.part === "sill").map((n) => n.key)).toEqual([
      "L2/window:x:sill",
      "L3/window:x:sill",
    ]);
    expect(node(m, "L4/window:x:reveal")!.shells).toHaveLength(6);
    // Every sill vertex is on the non-room side of the wall centreline.
    for (const [level, sign] of [
      [2, 1],
      [3, -1],
    ] as const) {
      const [shell] = node(m, `L${level}/window:x:sill`)!.shells;
      for (let i = 0; i < shell!.positions.length; i += 3) {
        const r = Math.hypot(shell!.positions[i]! - 3000 * MM, shell!.positions[i + 2]! - 3000 * MM);
        expect((r - 3000 * MM) * sign).toBeGreaterThan(0);
      }
    }
  });

  it.each([800, 3000])("keeps the sill on a full semicircle of radius %i", (r) => {
    const src = plan(`grid 0 wall id=w exterior thickness 720 { (${2 * r},${r}) arc (0,${r}) radius ${r} }
      room id=a circle at (${r},${r}) radius ${r - 360}
      window id=x on w at 50% width ${Math.PI * r}`);
    const c = compile(src);
    expect(c.errors).toEqual([]);
    expect(c.scene!.nodes.some((n) => n.layer === "windows" && n.prim.t === "path" && n.paint.fill === "none")).toBe(
      true,
    );
    const m = mesh(src);
    expect(node(m, "L1/window:x:sill")).toBeDefined();
    expect(rows(m, "x")).toContainEqual(["window-inside-probe", "-normal"]);
  });

  it.each([350, 3000])("puts the sill outside a 1000 mm wall with %i mm of floor", (depth) => {
    const inset = depth === 350 ? 500 : 510;
    const src = plan(
      `wall id=s exterior thickness 1000 { (0,0) (6000,0) } room id=r at (0,${inset}) size 6000x${depth} uses living window id=w on s at 3000 width 1200`,
    );
    const m = mesh(src);
    expect(rows(m, "w")).toContainEqual(["window-inside-probe", "+normal"]);
    const sill = node(m, "L1/window:w:sill")!;
    expect(extent(sill.shells)[2][0]).toBe(-700 * MM);
    expect(extent(node(m, "L1/window:w:board")!.shells)[2][1]).toBeGreaterThan(500 * MM);
    expect(compile(src).svg).toContain('points="2200,-500 2200,-700 3800,-700 3800,-500"');
  });

  it("sizes them off the host's thickness, the sill's nose and horns the core's 0.2 t", () => {
    expect(rows(win, "w")).toEqual([
      ["window-inside-probe", "+normal"],
      ["window-reveal-lining", { thickness: 15, head: true }],
      ["window-sill-exterior", { thickness: 30, projection: 40, horn: 40, mitred: [false, false] }],
      ["window-board-interior", { thickness: 20, overhang: 20 }],
    ]);
  });

  it("puts the sill outside, proud of the face and past each jamb, and the board inside", () => {
    const [sx, sy, sz] = extent((node(win, "L1/window:w:sill") as MeshNode).shells);
    // The sill: from the frame's outer face (30 mm off the centreline) to 40 mm past the outer face.
    expect([sx, sy, sz]).toEqual([
      [2_360_000, 3_640_000],
      [900_000, 930_000],
      [-140_000, -30_000],
    ]);
    const [bx, by, bz] = extent((node(win, "L1/window:w:board") as MeshNode).shells);
    expect([bx, by, bz]).toEqual([
      [2_380_000, 3_620_000],
      [900_000, 920_000],
      [30_000, 120_000],
    ]);
  });

  it("lines the inside half of the jambs and the head, standing on the board", () => {
    const reveal = node(win, "L1/window:w:reveal") as MeshNode;
    expect(reveal.shells.length).toBe(3);
    expect(extent(reveal.shells)).toEqual([
      [2_400_000, 3_600_000],
      [920_000, 2_100_000],
      [30_000, 100_000],
    ]);
  });

  it("an interior window has a reveal on both halves and no sill; a free-standing wall's nothing", () => {
    const inner = mesh(
      plan(
        `${SHELL} room id=a at (0,0) size 3000x4000 label "A" uses living room id=b at (3000,0) size 3000x4000 label "B" uses office wall id=p partition thickness 100 { (3000,0) (3000,4000) } window id=w at (3000,2000) width 1000 wall p`,
      ),
    );
    expect((node(inner, "L1/window:w:reveal") as MeshNode).shells.length).toBe(6);
    expect(node(inner, "L1/window:w:sill")).toBeUndefined();
    expect(rows(inner, "w")).toContainEqual(["window-sill-omitted", "interior window"]);
    const free = mesh(
      plan(`wall id=f exterior thickness 200 { (0,0) (4000,0) } window id=w at (2000,0) width 1000 wall f`),
    );
    expect(free.nodes.filter((n) => n.id === "w").map((n) => n.part)).toEqual(["frame", "glass"]);
    expect(rows(free, "w")).toEqual([["window-inside-probe", "neither"]]);
  });

  it("a window with no sill (`sill 0`) has its reveal and neither sill nor board", () => {
    const m = mesh(plan(`${SHELL} ${ROOM} window id=w at (3000,0) width 1200 wall shell sill 0`));
    expect(m.nodes.filter((n) => n.id === "w").map((n) => n.part)).toEqual(["frame", "glass", "reveal"]);
    expect(rows(m, "w")).toContainEqual(["window-sill-omitted", "sill 0"]);
  });

  it("keeps a curved host's sill and board inside the cut, and follows the arc with its reveal", () => {
    // aquarium's two windows in its curved wall (hillside-villa's has no room on either side: the
    // core draws it no sill, and it gets no trim, `window-inside-probe` "neither").
    const aq = mesh(EXAMPLES_LIST.find(([n]) => n === "aquarium.arch")?.[1] ?? "");
    expect(rows(aq, "w_arc1")).toEqual([
      ["window-inside-probe", "+normal"],
      ["window-reveal-lining", { thickness: 20, head: true }],
      ["window-sill-curved-inside-cut", { thickness: 40, board: 30 }],
    ]);
    expect(node(aq, "L1/window:w_arc1:reveal")?.shells.length).toBe(3);
    expect(node(aq, "L1/window:w_arc1:sill")?.shells.length).toBe(1);
    expect(node(aq, "L1/window:w_arc1:board")?.shells.length).toBe(1);
  });
});

// On a wall at most 2 mm thicker than the frame is deep, a sill or a board has no room inside the cut.
describe("a lining's row says what is built (card RM9.1058)", () => {
  const lined = (m: Mesh3D, key: string) =>
    (node(m, `L1/${key}:lining`)?.shells ?? []).filter((s) => s !== null).length;
  const row = (m: Mesh3D) => rows(m, "x").filter(([rule]) => String(rule).startsWith("door-lining"));

  // The lining is 20 mm a side on a 200 mm wall: no head has room between the sides up to 40 mm.
  it.each([
    [40, 4, false],
    [39, 4, false],
    [41, 6, true],
    [900, 6, true],
  ])("a door %s mm wide has %s pieces, head %s", (w, built, head) => {
    const m = mesh(
      plan(`wall id=w exterior thickness 200 { (0,0) (4000,0) } room id=r at (0,0) size 4000x3000
        door id=x on w at 50% width ${w} head 2100`),
    );
    expect(lined(m, "door:x")).toBe(built);
    expect(row(m)).toEqual([["door-lining-default", { thickness: 20, slot: 40, head }]]);
  });

  it.each([
    [40, 2, false],
    [41, 3, true],
  ])("a cased opening %s mm wide, straight and curved, has %s pieces, head %s", (w, built, head) => {
    const straight = mesh(
      plan(`wall id=w exterior thickness 200 { (0,0) (4000,0) } opening id=x on w at 50% width ${w} head 2100`),
    );
    expect(lined(straight, "opening:x")).toBe(built);
    expect(row(straight)).toEqual([["door-lining-default", { thickness: 20, head }]]);
  });

  it.each([30, 41, 900])("on a curved wall a cased opening %s mm wide says a head only where one is built", (w) => {
    const m = mesh(
      plan(`grid 0 wall id=w exterior thickness 200 { (6000,3000) arc (0,3000) radius 3000 }
        room id=a circle at (3000,3000) radius 3000 opening id=x on w at 50% width ${w} head 2100`),
    );
    const built = lined(m, "opening:x");
    expect([2, 3]).toContain(built);
    expect(row(m)).toEqual([["door-lining-default", { thickness: 20, head: built === 3 }]]);
  });
});

describe("the sill and the board on a thin curved wall (card RM9.1011)", () => {
  const body = (t: string, more = "", way = "(6000,3000) arc (0,3000) radius 3000") =>
    `wall id=w exterior thickness ${t} { ${way} }
    room id=a circle at (3000,3000) radius 3000
    window id=x on w at 50% width 800 ${more}`;
  /** [least, greatest] distance (mm) of a part's corners from `c`, and its heights (mm). */
  const reach = (m: Mesh3D, key: string, [cx, cy] = [3000, 3000]) => {
    const { shells } = node(m, key)!;
    expect(shells).toHaveLength(1);
    const p = shells[0]!.positions;
    const r = p.flatMap((x, i) => (i % 3 ? [] : [Math.hypot(x / MM - cx, p[i + 2]! / MM - cy)]));
    return [Math.min(...r), Math.max(...r), ...extent(shells)[1].map((z) => z / MM)].map((n) => Number(n.toFixed(2)));
  };
  const drawn = (src: string) => {
    const c = compile(src);
    expect(c.errors).toEqual([]);
    return c.scene!.nodes.filter((n) => n.layer === "windows" && n.prim.t === "path" && n.paint.fill === "none").length;
  };

  // The sill stands 0.2 t off the outer face, as on the plan; the board 15 mm off the inner one; sill 900 high. 2in is read as 51 mm.
  it.each([
    ["60", 30, 12],
    ["59.5", 29.75, 12],
    ["40", 20, 8],
    ["2in", 25.5, 10],
  ])("%s thick: both stand proud of the faces, as the plan draws the sill", (t, half, out) => {
    const src = plan(`grid 0 ${body(t)}`);
    expect(drawn(src)).toBe(1);
    const m = mesh(src);
    expect(reach(m, "L1/window:x:sill")).toEqual([3000 + half, 3000 + half + out, 900, 920]);
    expect(reach(m, "L1/window:x:board")).toEqual([3000 - half - 15, 3000 - half, 900, 918]);
    expect(rows(m, "x")).toContainEqual([
      "window-sill-exterior",
      { thickness: 20, projection: out, horn: 0, mitred: [false, false], curved: true },
    ]);
    expect(rows(m, "x")).toContainEqual(["window-board-interior", { thickness: 18, overhang: 15, curved: true }]);
    expect(rows(m, "x").map(([rule]) => rule)).not.toContain("window-sill-curved-inside-cut");
    expect(m.assumptions.filter((a) => a.rule === "shell-degenerate-or-touching-hole")).toEqual([]);
    for (const part of ["sill", "board"])
      for (const s of node(m, `L1/window:x:${part}`)!.shells) {
        expect(openEdges(s)).toBe(0);
        expect(signedVolume(s)).toBeGreaterThan(0);
      }
  });

  // The frame is 60 mm deep: in the cut a sill and a board here would be half of what is over that, 1 mm at most.
  it.each([
    ["60.002", 30.001, 12],
    ["61", 30.5, 12],
    ["61.9", 30.95, 12],
    ["62", 31, 12],
  ])("%s thick: both run from the frame's face to as far as on a straight wall", (t, half, out) => {
    const m = mesh(plan(`grid 0 ${body(t)}`));
    const mm = (x: number) => Number(x.toFixed(2));
    expect(reach(m, "L1/window:x:sill")).toEqual([3030, mm(3000 + half + out), 900, 920]);
    expect(reach(m, "L1/window:x:board")).toEqual([mm(3000 - half - 15), 2970, 900, 918]);
    expect(rows(m, "x").map(([rule]) => rule)).not.toContain("window-sill-curved-inside-cut");
    // The reveal is under 1 mm deep too: none, and none said to be there.
    expect(node(m, "L1/window:x:reveal")).toBeUndefined();
    expect(rows(m, "x")).toContainEqual(["window-reveal-lining", "omitted"]);
    expect(m.assumptions.filter((a) => a.rule === "shell-degenerate-or-touching-hole")).toEqual([]);
    for (const part of ["sill", "board"])
      for (const s of node(m, `L1/window:x:${part}`)!.shells) {
        expect(openEdges(s)).toBe(0);
        expect(signedVolume(s)).toBeGreaterThan(0);
      }
  });

  it("just over 62 mm, both stay inside the cut as before", () => {
    const m = mesh(plan(`grid 0 ${body("62.1")}`));
    expect(reach(m, "L1/window:x:sill").slice(0, 2)).toEqual([3030, 3031.05]);
    expect(reach(m, "L1/window:x:board").slice(0, 2)).toEqual([2968.95, 2970]);
    expect(rows(m, "x").map(([rule]) => rule)).toContain("window-sill-curved-inside-cut");
  });

  // Half a micrometre of depth is left here: whether a side or the head rounds away turns on where the window is.
  it.each([
    [1500, 60, "50%", 0, "omitted"],
    [3000, 20, "25%", 0, "omitted"],
    [3000, 100, "50%", 2, { thickness: 10, head: false }],
    [3000, 800, "50%", 3, { thickness: 10, head: true }],
    // No room between the sides for a head, at any thickness.
    [3000, 15, "50%", 2, { thickness: 10, head: false }],
  ])("62.001 thick, radius %s, width %s at %s: the reveal's row says what is built", (r, w, at, built, value) => {
    const m = mesh(
      plan(`grid 0 wall id=w exterior thickness 62.001 { (${2 * r},${r}) arc (0,${r}) radius ${r} }
        room id=a circle at (${r},${r}) radius ${r}
        window id=x on w at ${at} width ${w} sill 900 head 2100`),
    );
    expect(node(m, "L1/window:x:reveal")?.shells.length ?? 0).toBe(built);
    expect(rows(m, "x")).toContainEqual(["window-reveal-lining", value]);
    // No part, no colour of one, and nothing said to be dropped from it.
    expect(m.assumptions.some((a) => a.field === "material(reveal)")).toBe(built > 0);
    if (built === 0) expect(rows(m, "x").map(([rule]) => rule)).not.toContain("shell-degenerate-or-touching-hole");
  });

  it("any thicker, both stay inside the cut as before", () => {
    const m = mesh(plan(`grid 0 ${body("80")}`));
    expect(reach(m, "L1/window:x:sill").slice(0, 2)).toEqual([3030, 3040]);
    expect(reach(m, "L1/window:x:board").slice(0, 2)).toEqual([2960, 2970]);
    expect(rows(m, "x").map(([rule]) => rule)).toContain("window-sill-curved-inside-cut");
  });

  it.each(["", "rotate 90", "mirror x", "rotate 270 mirror x"])(
    "turned, mirrored and written from either end (%s)",
    (pose) => {
      for (const way of ["(6000,3000) arc (0,3000) radius 3000", "(0,3000) arc (6000,3000) radius 3000 cw"]) {
        const src = plan(`grid 0 component C() { ${body("60", "", way)} } place C() as k at (9000,9000) ${pose}`);
        const r = adaptPlan(src);
        if (!r.ok) throw new Error(r.refusal.message);
        const ring = r.scene.levels[0]!.floors[0]!.polygon.outer;
        const middle = (k: 0 | 1): number => {
          const at = ring.map((p) => p[k] / MM);
          return (Math.min(...at) + Math.max(...at)) / 2;
        };
        const centre: [number, number] = [middle(0), middle(1)];
        const m = mesh(src);
        expect(reach(m, "L1/window:k.x:sill", centre).slice(0, 2)).toEqual([3030, 3042]);
        expect(reach(m, "L1/window:k.x:board", centre).slice(0, 2)).toEqual([2955, 2970]);
      }
    },
  );

  it("with the room outside the arc, the sill is inside it", () => {
    const m = mesh(
      plan(`grid 0 wall id=w exterior thickness 60 { (6000,3000) arc (0,3000) radius 3000 }
      room id=a polygon (6000,3000) arc (0,3000) radius 3000 (-500,3000) (-500,-500) (6500,-500) (6500,3000)
      window id=x on w at 50% width 800`),
    );
    expect(reach(m, "L1/window:x:sill").slice(0, 2)).toEqual([2958, 2970]);
    expect(reach(m, "L1/window:x:board").slice(0, 2)).toEqual([3030, 3045]);
  });

  it("keeps both in front of a wide window on a wider arc, whose chord runs through them", () => {
    // The outer window's half angle is 1665 / 3400 = 0.49 rad: its chord is 3400 x cos 0.49 = 3000 from the centre.
    const m = mesh(
      plan(
        `grid 0 ${body(
          "60",
          `wall id=o exterior thickness 60 { (6400,3000) arc (-400,3000) radius 3400 }
        window id=y on o at 50% width 3330`,
        )}`,
      ),
    );
    expect(rows(m, "x").filter(([rule]) => /omitted/.test(rule as string))).toEqual([]);
    expect(reach(m, "L1/window:x:sill").slice(0, 2)).toEqual([3030, 3042]);
    expect(reach(m, "L1/window:x:board").slice(0, 2)).toEqual([2955, 2970]);
  });

  it("is left out, and says so, where a neighbour's doorway or the work allowance stops it", () => {
    // Under the curved window's inner face, a straight wall's door whose doorway the board would stand in.
    const near = body("60", "wall id=n partition thickness 60 { (2000,90) (4000,90) } door id=d on n at 50% width 800");
    const m = mesh(plan(`grid 0 ${near}`));
    expect(node(m, "L1/window:x:board")).toBeUndefined();
    expect(rows(m, "x")).toContainEqual(["window-board-omitted", "clash opening d"]);
    expect(node(m, "L1/window:x:sill")).toBeDefined();
    const spy = vi.spyOn(SlabCuts.prototype, "shared").mockReturnValue(undefined);
    try {
      const none = mesh(plan(`grid 0 ${near}`));
      expect(rows(none, "x")).toContainEqual(["window-board-omitted", "clash check exceeds geometry budget"]);
      expect(node(none, "L1/window:x:board")).toBeUndefined();
    } finally {
      spy.mockRestore();
    }
  });
});

// Review M2 and m4 on PR #729: openings close together, and furniture against the wall by one.
describe("trim beside its neighbours", () => {
  /** Each piece's plan box (x0, z0, x1, z1) and heights (y0, y1). */
  const boxes = (n: MeshNode | undefined) =>
    (n?.shells ?? []).map((s) => {
      const [x, y, z] = extent([s]);
      return { x, y, z };
    });
  const clear = (a: ReturnType<typeof boxes>, b: ReturnType<typeof boxes>): boolean =>
    a.every((p) =>
      b.every(
        (q) =>
          p.x[1] <= q.x[0] ||
          q.x[1] <= p.x[0] ||
          p.z[1] <= q.z[0] ||
          q.z[1] <= p.z[0] ||
          p.y[1] <= q.y[0] ||
          q.y[1] <= p.y[0],
      ),
    );

  // RM8.6b S1: the trim never depends on the order the plan writes its openings in. Two pieces of the
  // same rank that meet are both cut back or left out; a casing beats a sill's or a board's horn.
  const TWO_DOORS = (first: string, second: string) => plan(`${SHELL} ${ROOM} ${first} ${second}`);
  const DOOR_A = "door id=a at (2000,4000) width 800 wall shell swing in";
  const DOOR_B = "door id=b at (2900,4000) width 800 wall shell swing in";
  const ROW = `wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close } room id=r at (0,0) size 8000x4000 label "R" uses living`;
  const W1 = "window id=w1 at (1500,0) width 1000 wall shell";
  const W2 = "window id=w2 at (2560,0) width 1000 wall shell";
  const D = "door id=d at (5000,0) width 900 wall shell swing in";
  const W3 = "window id=w3 at (6045,0) width 1000 wall shell";

  it("two doors 100 mm apart share one leg as wide as the pier, each building its half (card RM8.6c)", () => {
    // Door a spans x 1600–2400, b 2500–3300; a casing is 70 mm wide, so two whole legs between would meet.
    const m = mesh(TWO_DOORS(DOOR_A, DOOR_B));
    expect(rows(m, "a").at(-1)).toEqual([
      "door-casing-shared",
      [
        { leg: "+face:start:casing b", width: 50 },
        { leg: "-face:start:casing b", width: 50 },
      ],
    ]);
    expect(rows(m, "b").at(-1)).toEqual([
      "door-casing-shared",
      [
        { leg: "+face:end:casing a", width: 50 },
        { leg: "-face:end:casing a", width: 50 },
      ],
    ]);
    const [a, b] = [boxes(node(m, "L1/door:a:casing")), boxes(node(m, "L1/door:b:casing"))];
    expect(clear(a, b)).toBe(true);
    // Two legs and a head piece on each face, legs and head pieces meeting at the pier's middle.
    for (const [own, half] of [
      [a, [2_400_000, 2_450_000]],
      [b, [2_450_000, 2_500_000]],
    ] as const) {
      expect(own.length).toBe(6);
      expect(own.filter((p) => p.x[0] === half[0] && p.x[1] === half[1] && p.y[0] === 0).length).toBe(2);
    }
    expect(Math.max(...a.map((p) => p.x[1]))).toBe(2_450_000);
    expect(Math.min(...b.map((p) => p.x[0]))).toBe(2_450_000);
  });

  it("shares the leg on a pier from one casing wide to just under two, and nowhere else", () => {
    const at = (gap: number, more = "") =>
      mesh(TWO_DOORS(DOOR_A, `door id=b at (${2800 + gap},4000) width 800 wall shell swing in ${more}`));
    const last = (m: Mesh3D, id: string) => rows(m, id).at(-1);
    // Narrower than a casing: each leg would stand in the other doorway. Two casings wide: both stand whole.
    for (const gap of [40, 69]) expect(last(at(gap), "a")?.[0], String(gap)).toBe("door-casing-omitted");
    for (const gap of [70, 71, 139]) {
      const m = at(gap);
      expect(last(m, "a")?.[0], String(gap)).toBe("door-casing-shared");
      const [a, b] = [boxes(node(m, "L1/door:a:casing")), boxes(node(m, "L1/door:b:casing"))];
      expect(Math.max(...a.map((p) => p.x[1])), String(gap)).toBe(Math.min(...b.map((p) => p.x[0])));
    }
    for (const gap of [140, 200]) expect(last(at(gap), "a")?.[0], String(gap)).toBe("door-casing-default");
    // Something else at the pier: a wardrobe on the room's side takes that face's leg, the other face still shares.
    const by = at(100, "furniture wardrobe at (2405,3300) size 400x590");
    expect(rows(by, "a").slice(-2)).toEqual([
      ["door-casing-shared", [{ leg: "-face:start:casing b", width: 50 }]],
      ["door-casing-omitted", ["+face:start:furniture wardrobe_1"]],
    ]);
  });

  it("shares it on a pier exactly a casing wide in a wall on a slant, which rounds to 2 µm less", () => {
    for (const s of [1500, 2000, 2500]) {
      const at = (d: number) => (d / Math.SQRT2).toFixed(6);
      const m = mesh(
        plan(`wall id=w exterior thickness 200 { (0,0) (6000,6000) }
          door id=a at (${at(s)},${at(s)}) width 800 wall w
          door id=b at (${at(s + 870)},${at(s + 870)}) width 800 wall w`),
      );
      for (const id of ["a", "b"]) expect(rows(m, id).at(-1)?.[0], `${s} ${id}`).toBe("door-casing-shared");
    }
  });

  it("a shared leg goes up to each door's own head, and holds in a wall drawn the other way or on a slant", () => {
    const m = mesh(TWO_DOORS(DOOR_A, `${DOOR_B} head 2300`));
    const legs = (id: string) => boxes(node(m, `L1/door:${id}:casing`)).filter((p) => p.y[0] === 0);
    expect(new Set(legs("a").map((p) => p.y[1]))).toEqual(new Set([2_100_000]));
    expect(new Set(legs("b").map((p) => p.y[1]))).toEqual(new Set([2_300_000]));
    expect(clear(boxes(node(m, "L1/door:a:casing")), boxes(node(m, "L1/door:b:casing")))).toBe(true);
    for (const [run, one, two] of [
      ["(0,0) (6000,0)", "(2000,0)", "(2900,0)"],
      ["(6000,0) (0,0)", "(2000,0)", "(2900,0)"],
      ["(0,0) (0,6000)", "(0,2000)", "(0,2900)"],
      ["(0,0) (6000,8000)", "(1200,1600)", "(1740,2320)"],
    ]) {
      const s = mesh(
        plan(
          `wall id=w exterior thickness 200 { ${run} } door id=a at ${one} width 800 wall w door id=b at ${two} width 800 wall w`,
        ),
      );
      for (const id of ["a", "b"]) expect(rows(s, id).at(-1)?.[0], `${run} ${id}`).toBe("door-casing-shared");
      expect(node(s, "L1/door:a:casing")?.shells.length, run).toBe(6);
    }
  });

  it("two windows 60 mm apart, and a window 95 mm from a door: the horns between stop at their jambs", () => {
    const m = mesh(plan(`${ROW} ${W1} ${W2} ${D} ${W3}`));
    // The sills' 40 mm horns meet in the 60 mm between w1 and w2: both stop. The boards' 20 mm fit.
    // The door's casing beats w3's sill horn; on the inside its 70 mm casing ends 75 mm short of w3's
    // jamb, short of w3's 20 mm board horn.
    const horns = (id: string) => rows(m, id).filter(([r]) => r === "window-sill-horn-omitted");
    expect(horns("w1")).toEqual([["window-sill-horn-omitted", ["end:sill w2"]]]);
    expect(horns("w2")).toEqual([["window-sill-horn-omitted", ["start:sill w1"]]]);
    expect(horns("w3")).toEqual([["window-sill-horn-omitted", ["start:casing d"]]]);
    expect(rows(m, "d").map(([r]) => r)).not.toContain("door-casing-omitted");
    for (const [a, b] of [
      ["L1/window:w1:sill", "L1/window:w2:sill"],
      ["L1/window:w1:board", "L1/window:w2:board"],
      ["L1/door:d:casing", "L1/window:w3:sill"],
      ["L1/door:d:casing", "L1/window:w3:board"],
    ] as const)
      expect(clear(boxes(node(m, a)), boxes(node(m, b))), `${a} ~ ${b}`).toBe(true);
  });

  it("builds the same trim whatever order the plan writes its openings in", () => {
    /** Each opening's trim nodes (their shells) and its ledger rows, by id. */
    const trimOf = (m: Mesh3D) => ({
      nodes: Object.fromEntries(
        m.nodes.filter((n) => n.part && n.part !== "frame" && n.part !== "glass").map((n) => [n.key, n.shells]),
      ),
      rows: Object.fromEntries(
        [...new Set(m.assumptions.flatMap((x) => (x.id ? [x.id] : [])))].sort().map((id) => [id, rows(m, id)]),
      ),
    });
    for (const [a, b] of [
      [TWO_DOORS(DOOR_A, DOOR_B), TWO_DOORS(DOOR_B, DOOR_A)],
      [plan(`${ROW} ${W1} ${W2} ${D} ${W3}`), plan(`${ROW} ${W3} ${D} ${W2} ${W1}`)],
      [plan(`${ROW} ${D} ${W3}`), plan(`${ROW} ${W3} ${D}`)],
    ] as const)
      expect(trimOf(mesh(b))).toEqual(trimOf(mesh(a)));
    // Review of PR #732, B1: three doorways side by side (each touching the next) in all six orders,
    // the names a clash reports among them too.
    const three = [
      "door id=o0 at (3560,4000) width 800 wall shell swing in",
      "door id=o1 at (4410,4000) width 900 wall shell swing in",
      "door id=o2 at (5260,4000) width 800 wall shell swing in",
    ];
    const orders = [
      [0, 1, 2],
      [0, 2, 1],
      [1, 0, 2],
      [1, 2, 0],
      [2, 0, 1],
      [2, 1, 0],
    ];
    const first = trimOf(mesh(plan(`${ROW} ${orders[0]?.map((k) => three[k]).join(" ")}`)));
    expect(first.rows.o1).toContainEqual([
      "door-casing-omitted",
      ["+face:start:opening o2", "+face:end:opening o0", "-face:start:opening o2", "-face:end:opening o0"],
    ]);
    for (const order of orders.slice(1))
      expect(trimOf(mesh(plan(`${ROW} ${order.map((k) => three[k]).join(" ")}`))), order.join("")).toEqual(first);
  });

  it("keeps the sill and board of windows that touch a neighbour, cutting only the horns between", () => {
    // Two windows jamb to jamb (x 1000–2000, 2000–3000), and a sidelight against a door (door x
    // 3550–4450, window 4450–5450). Review of PR #732, B1: the widened jamb tests horns only.
    const m = mesh(
      plan(
        `${ROW} ${W1} window id=w2 at (2500,0) width 1000 wall shell door id=d at (4000,0) width 900 wall shell swing in window id=w at (4950,0) width 1000 wall shell`,
      ),
    );
    for (const id of ["w1", "w2", "w"]) {
      expect(node(m, `L1/window:${id}:sill`), id).toBeDefined();
      expect(node(m, `L1/window:${id}:board`), id).toBeDefined();
      expect(
        rows(m, id).map(([r]) => r),
        id,
      ).not.toContain("window-sill-omitted");
    }
    expect(rows(m, "w1")).toContainEqual(["window-sill-horn-omitted", ["end:opening w2"]]);
    expect(rows(m, "w2")).toContainEqual(["window-sill-horn-omitted", ["start:opening w1"]]);
    expect(rows(m, "w")).toContainEqual(["window-sill-horn-omitted", ["start:opening d"]]);
  });

  it("gives a mirror-symmetric two-door plan mirror-symmetric trim", () => {
    // Doors at x 2550 and 3450 (800 wide, 100 mm apart), symmetric about x = 3000.
    const m = mesh(
      TWO_DOORS(
        "door id=a at (2550,4000) width 800 wall shell swing in",
        "door id=b at (3450,4000) width 800 wall shell swing in",
      ),
    );
    const points = (key: string, flip: boolean): string[] =>
      [
        ...new Set(
          (node(m, key)?.shells ?? []).flatMap((s) =>
            Array.from({ length: s.positions.length / 3 }, (_, k) => {
              const x = s.positions[3 * k] as number;
              return `${flip ? 6_000_000 - x : x},${s.positions[3 * k + 1]},${s.positions[3 * k + 2]}`;
            }),
          ),
        ),
      ].sort();
    for (const part of ["casing", "lining"])
      expect(points(`L1/door:b:${part}`, true), part).toEqual(points(`L1/door:a:${part}`, false));
  });

  it("cuts a head piece back one end at a time (RM8.6b S3)", () => {
    // A high window (sill 2100, head 2600) beside a door whose head is at 2100, on a 3000 mm wall.
    const at = (x: number) =>
      mesh(
        plan(
          `wall id=shell exterior thickness 200 height 3000 { (0,0) (8000,0) (8000,4000) (0,4000) close } room id=r at (0,0) size 8000x4000 label "R" uses living door id=d at (5000,0) width 900 wall shell swing in head 2100 window id=w at (${x},0) width 1000 wall shell sill 2100 head 2600`,
        ),
      );
    // 95 mm apart: the door's casing stands whole (its legs end below the window's sill, its head
    // piece 70 mm past the jamb, short of the window); the window's sill horn yields to it.
    const far = at(6045);
    expect(rows(far, "d").map(([r]) => r)).not.toContain("door-casing-omitted");
    expect(rows(far, "w")).toContainEqual(["window-sill-horn-omitted", ["start:casing d"]]);
    // 40 mm apart: the head piece's end toward the window would stand in the window's doorway, so
    // that end alone is cut back, on each face; the other end stays.
    const near = at(5990);
    expect(rows(near, "d").at(-1)).toEqual([
      "door-casing-omitted",
      ["+face:head-end:opening w", "-face:head-end:opening w"],
    ]);
    const pieces = boxes(node(near, "L1/door:d:casing"));
    const xs = pieces.flatMap((p) => p.x);
    expect([Math.min(...xs), Math.max(...xs)]).toEqual([4_480_000, 5_520_000]);
    // The head piece: from 70 mm past the far jamb to the near jamb (x 5450), 2100–2170 up.
    const bars = pieces.filter((p) => p.y[0] === 2_100_000);
    expect(bars.length).toBe(2);
    for (const b of bars)
      expect([b.x, b.y]).toEqual([
        [4_480_000, 5_450_000],
        [2_100_000, 2_170_000],
      ]);
  });

  it("passes a casing leg through a rug by the doorway, and leaves it out beside a wardrobe", () => {
    const by = (piece: string) =>
      mesh(
        plan(
          `${SHELL} ${ROOM} door id=d at (3000,4000) width 900 wall shell swing in furniture ${piece} at (3480,3300) size 400x590`,
        ),
      );
    const rug = by("rug");
    expect(rows(rug, "d").map(([r]) => r)).not.toContain("door-casing-omitted");
    const wardrobe = by("wardrobe");
    expect(rows(wardrobe, "d").at(-1)?.[0]).toBe("door-casing-omitted");
    expect(String(rows(wardrobe, "d").at(-1)?.[1])).toMatch(/\+face:start:furniture /);
  });

  it("ledgers the colour of each trim part once (`trim-material-default`)", () => {
    const m = mesh(EXAMPLES_LIST.find(([n]) => n === "laneway-house.arch")?.[1] ?? "");
    expect(m.assumptions.filter((a) => a.rule === "trim-material-default").map((a) => `${a.kind}:${a.field}`)).toEqual([
      "door:material(lining)",
      "door:material(casing)",
      "window:material(reveal)",
      "window:material(sill)",
      "window:material(board)",
    ]);
  });
});

describe("the trim over the corpus and the stress plans", () => {
  const plans = [...EXAMPLES_LIST, ...Object.entries(STRESS_PLANS)];
  const TRIM = new Set(["lining", "casing", "sill", "board", "reveal"]);

  it("every trim shell is closed, wound outward, in whole micrometres; every part rises with its host", () => {
    let shells = 0;
    for (const [n, src] of plans) {
      for (const nd of mesh(src).nodes.filter((x) => x.part !== undefined && TRIM.has(x.part))) {
        expect(nd.extras.host, `${n} ${nd.key}`).toBeDefined();
        // V-GLTF-02 names a node `<kind>:<id>:<part>`: its id written so that the name holds it (`nameOf`).
        expect(nd.key, n).toMatch(/^L\d+\/[a-z]+:[^:/\s]+:[a-z]+$/);
        for (const s of nd.shells) {
          shells++;
          expect(openEdges(s), `${n} ${nd.key}`).toBe(0);
          expect(signedVolume(s), `${n} ${nd.key}`).toBeGreaterThan(0);
          expect(
            s.positions.every((v) => Number.isInteger(v)),
            `${n} ${nd.key}`,
          ).toBe(true);
        }
      }
    }
    expect(shells).toBeGreaterThan(2000);
  }, 120_000);

  it("calls a window's outside the side the core's drawing puts its sill on, for every window", () => {
    let windows = 0;
    for (const [n, src] of EXAMPLES_LIST) {
      const r = adaptPlan(src, { world: WORLD });
      if (!r.ok) continue;
      const c = compile(src, { world: WORLD });
      // A window on a curved wall (card ARC-W1) draws its sill along the arc, a `path` off the face:
      // its side is read radially from the host arc, its centre and radius in µm, by window id.
      const resolved = resolvePlan(src, { world: WORLD });
      const irs = resolved.levels.length > 0 ? resolved.levels.map((l) => l.ir) : [resolved.ir];
      r.scene.levels.forEach((lv, i) => {
        const drawn = c.pages?.[i]?.scene ?? c.scene;
        const arcOf = new Map<string, { cx: number; cy: number; r: number }>();
        for (const el of irs[i]?.elements ?? []) {
          const arc = el.kind === "window" ? el.host?.arc : undefined; // a window's host arc, if curved
          if (arc) arcOf.set(el.id, { cx: arc.center.x * MM, cy: arc.center.y * MM, r: arc.r * MM });
        }
        // The corners of every curved sill: a window-layer `path` with no fill, in µm.
        const curvedSills = (drawn?.nodes ?? []).flatMap((x) =>
          x.layer === "windows" && x.prim.t === "path" && x.paint.fill === "none"
            ? [
                x.prim.loops
                  .flatMap((lp) => [lp.start, ...lp.edges.map((e) => e.to)])
                  .map((p) => [p.x * MM, p.y * MM] as const),
              ]
            : [],
        );
        // The core's sill: a window-layer outline with no fill (the cover is filled), its middle off a face.
        const sills = (drawn?.nodes ?? []).flatMap((x) =>
          x.layer === "windows" && x.prim.t === "polygon" && x.paint.fill === "none"
            ? [
                [
                  (x.prim.pts.reduce((s, p) => s + p.x, 0) / x.prim.pts.length) * MM,
                  (x.prim.pts.reduce((s, p) => s + p.y, 0) / x.prim.pts.length) * MM,
                ] as const,
              ]
            : [],
        );
        const thickness = new Map(lv.walls.map((w) => [w.id, w.thickness] as const));
        for (const o of lv.openings.filter((x) => x.kind === "window")) {
          windows++;
          const t = thickness.get(o.host) ?? 0;
          const [j0, j1] = o.jambs;
          const L = Math.hypot(j1[0] - j0[0], j1[1] - j0[1]);
          const [ux, uy] = [(j1[0] - j0[0]) / L, (j1[1] - j0[1]) / L];
          const arc = arcOf.get(o.id);
          let near: (readonly [number, number])[];
          if (!arc) {
            near = sills
              .map(([x, y]) => [(x - j0[0]) * ux + (y - j0[1]) * uy, -(x - j0[0]) * uy + (y - j0[1]) * ux] as const)
              .filter(([u, v]) => u > 0 && u < L && Math.abs(v) > t / 2 && Math.abs(v) < t);
          } else {
            // On a curve: a sill whose every corner lies within the opening's span round the arc
            // (its horns included) and whose mean offset from the centreline radius is between t/2
            // and t; its side is that offset's sign (outward +), turned into the jamb frame's `v`.
            const ang = (x: number, y: number) => Math.atan2(y - arc.cy, x - arc.cx);
            const mid = ang(o.centre[0], o.centre[1]);
            const reach = (o.width / 2 + t) / arc.r;
            const off = (a: number) => Math.abs(Math.atan2(Math.sin(a - mid), Math.cos(a - mid)));
            const outward = [Math.cos(mid), Math.sin(mid)] as const;
            const s = Math.sign(-outward[0] * uy + outward[1] * ux);
            near = curvedSills
              .filter((pts) => pts.every(([x, y]) => off(ang(x, y)) <= reach))
              .map((pts) => pts.reduce((m, [x, y]) => m + Math.hypot(x - arc.cx, y - arc.cy) - arc.r, 0) / pts.length)
              .filter((d) => Math.abs(d) > t / 2 && Math.abs(d) < t)
              .map((d) => [0, Math.sign(d) * s] as const);
          }
          const core = near.length === 1 ? ((near[0] as readonly [number, number])[1] > 0 ? -1 : 1) : null;
          const side = insideOf(o, t, lv);
          expect(near.length, `${n} L${lv.level} ${o.id}: one sill or none`).toBeLessThanOrEqual(1);
          expect(side === "both" ? null : side, `${n} L${lv.level} ${o.id}`).toBe(core);
        }
      });
    }
    expect(windows).toBeGreaterThan(250);
  }, 120_000);
});

describe("a window on a curve whose chord stands off it by more than the wall (core card ARC1b)", () => {
  // A 1700 mm window at the top of an R1300 drum in a 200 mm wall. On the cut's jambs (ARC1b) the
  // chord between them stands 268 mm inside the window's centre, more than the wall's thickness, so
  // a probe one thickness off each face of that chord's middle lands on the inner side both times.
  // `insideOf` probes from the window's centre, as the core's face probe does. Reverted to the
  // chord's middle it answers "both" for the inner floor and null for the outer one.
  const R = 1300;
  const t = 200;
  const shell = `wall id=drum exterior thickness ${t} { (${2 * R},${R}) arc (0,${R}) radius ${R} arc (${2 * R},${R}) radius ${R} }
    window id=w on drum at 25% width 1700`;
  const at = (resolvePlan(plan(shell)).ir!.elements.find((e) => e.id === "w") as { at: { x: number; y: number } }).at;
  const inner = `room id=r circle at (${R},${R}) radius ${R} uses living`;
  // A floor beyond the window's outer face only (the window sits at the drum's top or bottom).
  const outer =
    at.y < R
      ? `room id=o at (${R - 800},${at.y - t / 2 - 1200}) size 1600x1200 uses living`
      : `room id=o at (${R - 800},${at.y + t / 2}) size 1600x1200 uses living`;
  const probe = (rooms: string) => {
    const r = adaptPlan(plan(`${shell} ${rooms}`), { world: WORLD });
    if (!r.ok) throw new Error(`refused: ${r.refusal.code}`);
    const lv = r.scene.levels[0]!;
    const o = lv.openings.find((x) => x.id === "w")!;
    const [j0, j1] = o.jambs;
    // The frame's `+v` (the chord's left normal) against the way to the drum's centre.
    const toward = -(j1[1] - j0[1]) * (R * MM - o.centre[0]) + (j1[0] - j0[0]) * (R * MM - o.centre[1]) > 0 ? 1 : -1;
    const mid = [(j0[0] + j1[0]) / 2, (j0[1] + j1[1]) / 2] as const;
    return { side: insideOf(o, t * MM, lv), toward, sagitta: Math.hypot(mid[0] - o.centre[0], mid[1] - o.centre[1]) };
  };

  it("premise: the chord stands off the window's centre by more than the wall's thickness", () => {
    expect(probe(inner).sagitta).toBeGreaterThan(t * MM);
  });

  it("a floor inside the curve only: the inner face", () => {
    const p = probe(inner);
    expect(p.side).toBe(p.toward);
  });

  it("a floor outside the curve only: the outer face", () => {
    const p = probe(outer);
    expect(p.side).toBe(-p.toward);
  });

  it("a floor on both faces: an interior window", () => {
    expect(probe(`${inner} ${outer}`).side).toBe("both");
  });
});

describe("a window whose inner side is asked on a room's very edge (card RM8.6c)", () => {
  const box = "wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }";
  const drum = "wall id=w exterior thickness 200 { (6000,3000) arc (0,3000) radius 3000 arc (6000,3000) radius 3000 }";
  const halves = `room id=a polygon (0,0) (3000,0) (3000,4000) (0,4000)
    room id=b polygon (3000,0) (6000,0) (6000,4000) (3000,4000)`;
  /** Whether each window has a sill: in the core's drawing (a window-layer outline with no fill), and in the mesh. */
  const sills = (body: string) => {
    const src = plan(body);
    const r = adaptPlan(src, { world: WORLD });
    if (!r.ok) throw new Error(`refused: ${r.refusal.code}`);
    const drawn = (compile(src, { world: WORLD }).scene?.nodes ?? []).filter(
      (x) => x.layer === "windows" && (x.prim.t === "polygon" || x.prim.t === "path") && x.paint.fill === "none",
    ).length;
    const m = buildMesh(r.scene);
    const built = m.nodes.filter((x) => x.kind === "window" && x.part === "sill").length;
    const lv = r.scene.levels[0]!;
    return { drawn, built, sides: lv.openings.map((o) => insideOf(o, 200 * MM, lv)) };
  };

  it.each([
    [
      "two rectangles that meet at the window's middle",
      `${box}
        room id=a at (0,0) size 3000x4000
        room id=b at (3000,0) size 3000x4000
        window id=x at (3000,0) width 1200 wall w`,
      1,
    ],
    [
      "two outlines, a window at each end of the line between them",
      `${box}
        ${halves}
        window id=x at (3000,0) width 1200 wall w
        window id=y at (3000,4000) width 1200 wall w`,
      2,
    ],
    [
      "a sloping line between them, which the micrometre grid cannot hold",
      `${box}
        room id=a polygon (0,0) (2933,0) (3022,267) (3000,4000) (0,4000)
        room id=b polygon (2933,0) (6000,0) (6000,4000) (3000,4000) (3022,267)
        window id=x at (2999.6666,0) width 1200 wall w`,
      1,
    ],
    [
      "a room that starts one wall thickness in",
      `${box}
        room id=a polygon (0,200) (6000,200) (6000,3800) (0,3800)
        window id=x at (3000,0) width 1200 wall w
        window id=y at (3000,4000) width 1200 wall w`,
      2,
    ],
    [
      "a round room, its circle drawn in short sides, between two of them and near a corner",
      `${drum}
        room id=a circle at (3000,3000) radius 2900
        window id=x on w at 25% width 1000
        window id=y on w at 12% width 1000`,
      2,
    ],
    [
      "a round room well inside its wall",
      `${drum}
        room id=a circle at (3000,3000) radius 2700
        window id=x on w at 25% width 1000`,
      0,
    ],
    ...[49, 79].map((deg): [string, string, number] => {
      const [c, s] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
      const at = (x: number, y: number) => `(${(x * c - y * s).toFixed(9)},${(x * s + y * c).toFixed(9)})`;
      return [
        `the same turned ${deg}°, where the point and the edge round apart`,
        `wall id=w exterior thickness 200 { ${at(0, 0)} ${at(6000, 0)} ${at(6000, 4000)} ${at(0, 4000)} close }
        room id=a polygon ${at(0, 200)} ${at(6000, 200)} ${at(6000, 3800)} ${at(0, 3800)}
        window id=x at ${at(3000, 0)} width 1200 wall w
        window id=y at ${at(2900, 4000)} width 1100 wall w`,
        2,
      ];
    }),
  ])("%s: a sill where the drawing has one", (_name, body, count) => {
    const got = sills(body);
    expect(got.drawn).toBe(count);
    expect(got.built).toBe(count);
    expect(got.sides.filter((x) => x === 1 || x === -1).length).toBe(count);
  });
});
