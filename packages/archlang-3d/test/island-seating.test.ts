/**
 * An island with stools along one side (card RM9.957) is raised from its own outlines: the worktop from the outline
 * written, the cabinets from the recessed one, a stool at every middle the plan draws. One side is the built mesh's
 * own vertices; the other is worked out here from the outline, never from the core's list of stools.
 */
import { compile } from "@chanmeng666/archlang";
import { describe, expect, it } from "vitest";
import { adaptPlan, buildMesh, type Shell, walkFloor } from "../src/index.js";
import { validateScene3D } from "../src/scene3d/validate.js";

const house = (body: string): string => `plan "K" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,7000) (0,7000) close }
  ${body}
}`;

const KITE = [
  [2000, 1483],
  [2000, 1000],
  [4007, 1000],
  [4007, 2422],
  [2940, 2422],
] as const;
const outline = (ps: readonly (readonly [number, number])[]) => ps.map(([x, y]) => `(${x},${y})`).join(" ");
const KITE_SEATED = `furniture island id=isl polygon ${outline(KITE)} seating edge from (2000,1483) to (2940,2422) stools 2 overhang 300`;

function build(src: string) {
  const r = adaptPlan(src);
  if (!r.ok) throw new Error(r.refusal.message);
  return { scene: r.scene, mesh: buildMesh(r.scene) };
}

type P = [number, number];
/** The distinct plan points (mm) of a shell, and the heights it spans. */
function read(s: Shell) {
  const plan = new Map<string, P>();
  const ys: number[] = [];
  for (let i = 0; i < s.positions.length; i += 3) {
    const [x, y, z] = [s.positions[i]! / 1000, s.positions[i + 1]! / 1000, s.positions[i + 2]! / 1000];
    plan.set(`${x},${z}`, [x, z]);
    ys.push(y);
  }
  return { points: [...plan.values()], low: Math.min(...ys), high: Math.max(...ys) };
}
const island = (src: string) => {
  const { mesh, scene } = build(src);
  const node = mesh.nodes.find((n) => n.kind === "furniture" && n.id.includes("isl"))!;
  return { node, scene, mesh };
};
/** Is every point of `want` within a hundredth of a mm of one in `got`, and the two as many? */
const same = (got: P[], want: readonly (readonly [number, number])[]) => {
  expect(got).toHaveLength(want.length);
  for (const [x, y] of want)
    expect(
      got.some((p) => Math.hypot(p[0] - x, p[1] - y) < 0.01),
      `${x},${y}`,
    ).toBe(true);
};
/** The middles of the stools, off their cushions: the only parts that end 650 mm over the floor. */
function cushions(node: ReturnType<typeof island>["node"], floor: number): P[] {
  return node.shells
    .map(read)
    .filter((s) => Math.abs(s.high - floor - 650) < 0.01)
    .map((s) => {
      const mid = (k: 0 | 1) => (Math.min(...s.points.map((p) => p[k])) + Math.max(...s.points.map((p) => p[k]))) / 2;
      return [mid(0), mid(1)] as P;
    });
}
describe("an island with stools along one side", () => {
  it("raises the outlined worktop, the recessed cabinets and the stools where the plan has them", () => {
    const { node } = island(house(KITE_SEATED));
    const shells = node.shells.map(read);
    const floor = Math.min(...shells.map((s) => s.low));
    const top = shells.filter((s) => s.high - floor === 900);
    expect(top).toHaveLength(1);
    expect(top[0]!.low - floor).toBe(870);
    same(top[0]!.points, KITE);
    const base = shells.filter((s) => s.high - floor === 870);
    expect(base).toHaveLength(1);
    // The seated side moved in by 300 mm along the two sides beside it, one upright and one level: both by 300 √2 or so.
    const length = Math.hypot(940, 939);
    const [ux, uy] = [940 / length, 939 / length];
    same(base[0]!.points, [
      [2000, 1483 - 300 / ux],
      [2000, 1000],
      [4007, 1000],
      [4007, 2422],
      [2940 + 300 / uy, 2422],
    ]);
    // A quarter and three quarters along, and half a stool out.
    same(
      cushions(node, floor),
      [0.25, 0.75].map((t) => [2000 + 940 * t - uy * 200, 1483 + 939 * t + ux * 200] as const),
    );
    expect(node.extras).toMatchObject({ asset: "t0:island" });
  });

  /** A shell's signed volume, in mm^3: positive where its faces look out, in the mesh's axes (x, up, plan y). */
  const volume = (s: Shell): number => {
    const at = (k: number) =>
      [0, 1, 2].map((c) => s.positions[s.indices[k]! * 3 + c]! / 1000) as [number, number, number];
    let six = 0;
    for (let k = 0; k < s.indices.length; k += 3) {
      const [a, b, c] = [at(k), at(k + 1), at(k + 2)];
      six +=
        a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
    }
    return six / 6;
  };
  /** Every edge of a closed shell is walked once each way. */
  const isClosed = (s: Shell): boolean => {
    const at = (k: number) => s.positions.slice(s.indices[k]! * 3, s.indices[k]! * 3 + 3).join();
    const open = new Map<string, number>();
    for (let k = 0; k < s.indices.length; k += 3)
      for (const [p, q] of [
        [k, k + 1],
        [k + 1, k + 2],
        [k + 2, k],
      ] as const) {
        const [a, b] = [at(p), at(q)];
        open.set(
          a < b ? `${a}|${b}` : `${b}|${a}`,
          (open.get(a < b ? `${a}|${b}` : `${b}|${a}`) ?? 0) + (a < b ? 1 : -1),
        );
      }
    return [...open.values()].every((n) => n === 0);
  };
  const placed = (ps: string, turn: string) =>
    house(
      `component kit() {\n    furniture island id=isl polygon ${ps} seating edge from (0,483) to (940,1422) stools 2 overhang 300\n  }\n  place kit() as a at (2500,2500) ${turn}`,
    );
  const LOCAL = KITE.map(([x, y]) => [x - 2000, y - 1000] as const);
  it.each([
    ["as written", outline(LOCAL), ""],
    ["from the corners in the other order", outline([...LOCAL].reverse()), ""],
    ["mirrored", outline(LOCAL), "mirror x"],
    ["mirrored, in the other order", outline([...LOCAL].reverse()), "mirror x"],
    ["turned and mirrored", outline(LOCAL), "rotate 90 mirror y"],
  ])("%s, every part is closed, faces out, and has the volume worked out by hand", (_name, ps, turn) => {
    const { node } = island(placed(ps, turn));
    expect(node.shells.filter((s) => !isClosed(s))).toEqual([]);
    const volumes = node.shells.map(volume);
    for (const v of volumes) expect(v).toBeGreaterThan(0);
    // The box round the worktop, 2007 x 1422, less the triangle 940 x 939 cut off it; 30 mm of it, over 870 of the
    // cabinets, whose slanted side stands 300 mm in: each leg of the triangle is longer by 300 x hypotenuse / the other.
    const hyp = Math.hypot(940, 939);
    const top = 2007 * 1422 - (940 * 939) / 2;
    const base = 2007 * 1422 - ((940 + (300 * hyp) / 939) * (939 + (300 * hyp) / 940)) / 2;
    const flat = node.shells.map((s, i) => [read(s), volumes[i]!] as const);
    const floor = Math.min(...flat.map(([s]) => s.low));
    const of = (high: number) => flat.filter(([s]) => s.high - floor === high).map(([, v]) => v);
    // Each point is rounded to a thousandth of a mm, which over these sides is far under a part in a million.
    expect(of(900)).toHaveLength(1);
    expect(of(900)[0]! / (top * 30)).toBeCloseTo(1, 6);
    expect(of(870)).toHaveLength(1);
    expect(of(870)[0]! / (base * 870)).toBeCloseTo(1, 6);
    // Two stools, each as large as one written by itself.
    const alone = build(house("furniture stool id=isl at (3000,3000) size 400x400")).mesh.nodes.find(
      (n) => n.kind === "furniture",
    )!;
    const one = alone.shells.reduce((sum, s) => sum + volume(s), 0);
    const both = volumes.reduce((sum, v) => sum + v, 0) - of(900)[0]! - of(870)[0]!;
    expect(one).toBeGreaterThan(0);
    expect(both / (2 * one)).toBeCloseTo(1, 5);
  });

  it.each([
    ["bottom", "", [2400, 4000, 5600].map((x) => [x, 3200])],
    ["top", "", [2400, 4000, 5600].map((x) => [x, 1800])],
    ["bottom", "rotate 180", [2400, 4000, 5600].map((x) => [x, 1800])],
  ] as const)("a rectangle, `seating %s` %s", (side, turn, want) => {
    const { node } = island(
      house(`furniture island id=isl at (1600,2000) size 4800x1000 ${turn} seating ${side} stools 3 overhang 300`),
    );
    const floor = Math.min(...node.shells.map((s) => read(s).low));
    same(cushions(node, floor), want as unknown as P[]);
  });

  it("is the same island read from the corners in the other order, and mirrored or turned by a place on two storeys", () => {
    const a = island(house(KITE_SEATED)).node;
    const b = island(house(KITE_SEATED.replace(outline(KITE), outline([...KITE].reverse())))).node;
    const key = (n: typeof a) => n.shells.map((s) => JSON.stringify(read(s).points.map(String).sort())).sort();
    expect(key(b)).toEqual(key(a));

    const local = KITE.map(([x, y]) => [x - 2000, y - 1000] as const);
    const src = `plan "K" {
      units mm
      component kit() {
        furniture island id=isl polygon ${outline(local)} seating edge from (0,483) to (940,1422) stools 2 overhang 300
      }
      level 1 { wall exterior thickness 200 { (0,0) (8000,0) (8000,7000) (0,7000) close } place kit() as a at (2000,2000) }
      level 2 { wall exterior thickness 200 { (0,0) (8000,0) (8000,7000) (0,7000) close } place kit() as b at (2000,2000) rotate 90 mirror x }
    }`;
    expect(compile(src).errors).toEqual([]);
    const { mesh, scene } = build(src);
    const nodes = mesh.nodes.filter((n) => n.kind === "furniture");
    expect(nodes.map((n) => n.level)).toEqual([1, 2]);
    nodes.forEach((n, i) => {
      const floor = Math.min(...n.shells.map((s) => read(s).low));
      const at = cushions(n, floor);
      expect(at).toHaveLength(2);
      // Worked out again from the outline as the storey resolves it: its one side of 1,329 mm, away from the middle.
      const ring = scene.levels[i]!.furniture[0]!.seating!.top.map(([x, y]) => [x / 1000, y / 1000] as const);
      const mid = [0, 1].map((k) => ring.reduce((sum, p) => sum + p[k as 0 | 1], 0) / ring.length);
      const k = ring.findIndex((p, j) => {
        const q = ring[(j + 1) % ring.length]!;
        return Math.abs(Math.hypot(q[0] - p[0], q[1] - p[1]) - Math.hypot(940, 939)) < 0.01;
      });
      const [p, q] = [ring[k]!, ring[(k + 1) % ring.length]!];
      const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
      let out = [(q[1] - p[1]) / length, (p[0] - q[0]) / length] as const;
      if ((p[0] - mid[0]!) * out[0] + (p[1] - mid[1]!) * out[1] < 0) out = [-out[0], -out[1]];
      same(
        at,
        [0.25, 0.75].map(
          (t) => [p[0] + (q[0] - p[0]) * t + out[0] * 200, p[1] + (q[1] - p[1]) * t + out[1] * 200] as const,
        ),
      );
    });
  });

  it("records the heights it assumes, once", () => {
    const two = `${KITE_SEATED}\n  furniture island id=isl2 at (4600,1000) size 1800x900 seating bottom stools 2 overhang 250`;
    const { mesh } = build(house(two));
    const rows = mesh.assumptions.filter((a) => a.kind === "furniture");
    const of = (field: string) => rows.filter((a) => a.field === field).map((a) => [a.value, a.provenance]);
    expect(of("height_mm(island)")).toEqual([[900, "default"]]);
    expect(of("height_mm(stool)")).toEqual([[650, "default"]]);
    expect(of("underside_mm(worktop)")).toEqual([[870, "default"]]);
    expect(rows.map((a) => a.rule)).not.toContain("furniture-polygon-as-bounding-block");
  });

  it("leaves an island without the clause as it was", () => {
    const plain = (word: string) => build(house(`furniture island id=isl at (1600,2000) size 2400x1000 ${word}`));
    expect(plain("").scene.levels[0]!.furniture[0]).not.toHaveProperty("seating");
    const outlined = build(house(`furniture island id=isl polygon ${outline(KITE)} # seating`));
    expect(outlined.scene.levels[0]!.furniture[0]!.asset).toBe("greybox");
  });

  it("is a valid scene, and a broken clause is refused", () => {
    const { scene } = build(house(KITE_SEATED));
    expect(validateScene3D(scene)).toEqual([]);
    const broken = structuredClone(scene);
    broken.levels[0]!.furniture[0]!.seating!.edge.pop();
    expect(validateScene3D(broken).length).toBeGreaterThan(0);
  });

  it("stops a visitor at the worktop and at each stool, and lets one stand between the box's corner and the slant", () => {
    const { scene } = build(house(KITE_SEATED));
    const floor = walkFloor(scene.levels[0]!);
    const free = (x: number, y: number) => floor.place(x, y, 0, 0) !== undefined;
    // Inside the box round the worktop and off the worktop and both stools.
    expect(free(2100, 2300)).toBe(true);
    expect(free(3400, 1700)).toBe(false);
    expect(free(2235 - 141, 1718 + 141)).toBe(false);
  });
});
