/** Walls and posts only partly under the storey above: the rest goes up to the roof (card RM9.418, #2063).
 * Heights are the plan's own numbers: the outer wall face is at y = -100, the roof's top there 3400 mm, its
 * underside 150 mm lower, the pitch 35°, the ridge at y = 2500, the slab above from 2400 to 2600 mm. */
import { describe, expect, it } from "vitest";
import { adaptPlan, buildMesh, drawView, type Mesh3D, type MeshNode, validateScene3D } from "../src/index.js";
import { checkShells } from "../src/node.js";
import { collectMesh } from "../src/mesh/build.js";
import { facing, heightAt, sharedVolumes } from "./probe.js";

const LOFT = `room id=loft at (0,0) size 3500x5000 label "Loft" uses storage
    wall id=loft_wall exterior thickness 200 { (3500,0) (0,0) (0,5000) (3500,5000) }`;
const ROOF = "roof overhang 400 ridge x pitch 35 eaves 3400";
const SHELL = "wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }";
const plan = (upper: string, body = "", roof = ROOF, shell = SHELL) => `plan "Loft over one half" {
  units mm
  level 1 "Ground floor" height 2600 {
    ${shell}
    room id=hall at (0,0) size 8000x5000 label "Hall" uses living
    ${body}
    ${roof}
  }
  ${upper ? `level 2 "Loft" height 2400 {\n    ${upper}\n  }` : ""}
}`;

function built(src: string) {
  const r = adaptPlan(src);
  if (!r.ok) throw new Error(r.refusal.message);
  expect(validateScene3D(r.scene)).toEqual([]);
  const mesh = buildMesh(r.scene);
  expect(checkShells(mesh).failures).toEqual([]);
  for (const n of mesh.nodes) if (n.kind === "wall") expect(sharedVolumes(n.shells), n.key).toEqual([]);
  return mesh;
}
const node = (m: Mesh3D, key: string): MeshNode => {
  const n = m.nodes.find((x) => x.key === key);
  if (!n) throw new Error(key);
  return n;
};
/** The highest top of `key` over a plan point (mm), undefined beside it. */
const top = (m: Mesh3D, key: string, x: number, y: number): number | undefined => {
  const z = Math.max(
    ...node(m, key).shells.flatMap((s) =>
      facing(s, true).map((f) => heightAt(f, [x * 1000 + 0.3, y * 1000 + 0.7], true)),
    ),
  );
  return z === -Infinity ? undefined : Math.round(z * 10) / 10000;
};
/** The roof's underside over a point: 3250 at the outer eaves face, up by tan 35° to the ridge. */
const under = (y: number) => 3250 + (y <= 2500 ? y + 100 : 5100 - y) * Math.tan((35 * Math.PI) / 180);
/** Neither short of the roof nor through it, to the micrometres the planes are rounded to. */
const atRoof = (m: Mesh3D, key: string, points: ReadonlyArray<readonly [number, number]>) => {
  for (const [x, y] of points) {
    const z = top(m, key, x, y);
    expect(z, `${key} at ${x},${y}`).toBeDefined();
    expect(Math.abs((z as number) - under(y)), `${key} at ${x},${y}: ${z}`).toBeLessThan(0.02);
  }
};
const range = (from: number, to: number, step: number) =>
  Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);
const GABLE = range(-90, 5090, 185).map((y) => [8010, y] as const);
const EAVES = range(3650, 7950, 215).flatMap((x) => [[x, -60] as const, [x, 5060] as const]);
const row = (m: Mesh3D, rule: string, id: string) => m.assumptions.filter((a) => a.rule === rule && a.id === id);

describe("the part of a wall clear of the storey above reaches the roof", () => {
  const openings = `door id=front on shell at 6500 width 1000
    window id=w1 on shell at 10500 width 1600`;

  it("the gable and both eaves past the loft, the part under it unchanged (#2063)", () => {
    const m = built(plan(LOFT, openings));
    atRoof(m, "L1/wall:shell", [...GABLE, ...EAVES]);
    for (const [x, y] of [
      [-60, 2500],
      [1000, -60],
      [3550, 5060],
    ] as const)
      expect(top(m, "L1/wall:shell", x, y)).toBe(2400);
    // 3250 + 2600 × tan 35°.
    expect(node(m, "L1/wall:shell").extras).toMatchObject({
      top_low_mm: 2400,
      top_high_mm: 5070.54,
      top_under_slab_mm: 2400,
    });
    expect(row(m, "top-follows-roof", "shell")).toMatchObject([{ value: { low: 2400, high: 5070.54 } }]);
    expect(row(m, "part-stops-under-slab-above", "shell")).toHaveLength(1);
  });

  it("just where the wall stands without any storey above", () => {
    const [m, alone] = [built(plan(LOFT, openings)), built(plan("", openings))];
    atRoof(alone, "L1/wall:shell", [...GABLE, ...EAVES, [-60, 2500], [1000, -60]]);
    for (const [x, y] of [...GABLE, ...EAVES])
      expect(top(m, "L1/wall:shell", x, y)).toBeCloseTo(top(alone, "L1/wall:shell", x, y) as number, 2);
  });

  it("mirrored", () => {
    const right = `room id=loft at (4500,0) size 3500x5000 label "Loft" uses storage
    wall id=loft_wall exterior thickness 200 { (4500,0) (8000,0) (8000,5000) (4500,5000) }`;
    const m = built(plan(right));
    atRoof(
      m,
      "L1/wall:shell",
      [...GABLE, ...EAVES].map(([x, y]) => [8000 - x, y] as const),
    );
    expect(top(m, "L1/wall:shell", 8010, 2500)).toBe(2400);
  });

  it("a storey above that laps one corner alone", () => {
    const corner = `room id=loft at (0,0) size 2000x1500 label "Loft" uses storage
    wall id=loft_wall exterior thickness 200 { (0,0) (2000,0) (2000,1500) (0,1500) close }`;
    const m = built(plan(corner));
    atRoof(m, "L1/wall:shell", [...GABLE, ...EAVES, ...range(1700, 5000, 300).map((y) => [-60, y] as const)]);
    expect(top(m, "L1/wall:shell", 1000, -60)).toBe(2400);
    expect(top(m, "L1/wall:shell", -60, 1000)).toBe(2400);
  });

  it("a slanted wall, cut where the storey above crosses it", () => {
    const wall = "wall id=skew partition thickness 120 { (1000,600) (7000,4400) }";
    const m = built(plan(LOFT, wall));
    const on = (x: number) => [x, 600 + ((x - 1000) * 3800) / 6000] as const;
    atRoof(m, "L1/wall:skew", range(3700, 6900, 200).map(on));
    for (const x of [1200, 2500, 3400]) expect(top(m, "L1/wall:skew", ...on(x))).toBe(2400);
  });

  it("a curved wall", () => {
    // A half circle of 1500 mm round (3500,2500), from (3500,1000) to (3500,4000).
    const wall =
      "wall id=bow partition thickness 120 { (2500,1000) (3500,1000) arc (3500,4000) radius 1500 cw (2500,4000) }";
    const m = built(plan(LOFT, wall));
    const at = (deg: number) =>
      [3500 + 1500 * Math.cos((deg * Math.PI) / 180), 2500 + 1500 * Math.sin((deg * Math.PI) / 180)] as const;
    atRoof(
      m,
      "L1/wall:bow",
      range(-75, 75, 10).map((d) => at(d)),
    );
    expect(top(m, "L1/wall:bow", 2700, 1000)).toBe(2400);
  });

  it("a wall with its own height keeps it", () => {
    const m = built(
      plan(
        LOFT,
        "",
        ROOF.replace("overhang 400", "overhang 400 wall shell"),
        SHELL.replace("200 {", "200 height 2600 {"),
      ),
    );
    for (const [x, y] of [...GABLE, ...EAVES]) expect(top(m, "L1/wall:shell", x, y)).toBe(2600);
    expect(top(m, "L1/wall:shell", 1000, -60)).toBe(2400);
    expect(row(m, "wall-below-roof", "shell")).toHaveLength(1);
  });

  it("a wall thicker than the one above it: the ledge beside the loft stays down, straight and round the corner", () => {
    // The lower wall reaches 150 mm either side, the loft's 100: 50 mm of it shows past the loft.
    const m = built(plan(LOFT, "", ROOF, SHELL.replace("200", "300")));
    for (const [x, y] of [
      [-125, 2500],
      [-125, -125],
      [-125, 5125],
      [1500, -125],
      [3400, 5125],
    ] as const)
      expect(top(m, "L1/wall:shell", x, y), `${x},${y}`).toBe(2600);
    expect(top(m, "L1/wall:shell", 1500, 0)).toBe(2400);
    for (const x of [3700, 5000, 7000]) expect(top(m, "L1/wall:shell", x, -125)).toBeGreaterThan(3200);
  });

  it("a wall wholly under the storey above, and one that shows only a ledge, are built as before", () => {
    const whole = LOFT.replace("3500x5000", "8000x5000").replace(
      "(3500,0) (0,0) (0,5000) (3500,5000)",
      "(0,0) (8000,0) (8000,5000) (0,5000) close",
    );
    for (const [t, z] of [
      ["200", 2400],
      ["300", 2600],
    ] as const) {
      const m = built(plan(whole, "", ROOF, SHELL.replace("200", t)));
      expect(node(m, "L1/wall:shell").extras.top_high_mm).toBe(z);
    }
  });

  it("an opening across the loft's edge: its head under the slab, the lintel up to the roof past it", () => {
    const m = built(plan(LOFT, "window id=w on shell at 3600 width 1600 sill 900 head 2550"));
    atRoof(m, "L1/wall:shell", [
      [3700, -60],
      [4300, -60],
      [4500, -60],
    ]);
    // The slab is its lintel there: nothing over the sill.
    expect(top(m, "L1/wall:shell", 3000, -60)).toBe(900);
    expect(row(m, "head-at-slab-above", "w")).toMatchObject([{ value: 2400 }]);
    // Clear of the loft altogether, the same window keeps its head.
    const clear = built(plan(LOFT, "window id=w on shell at 6000 width 1600 sill 900 head 2550"));
    expect(row(clear, "head-at-slab-above", "w")).toEqual([]);
    expect(row(clear, "head-at-roof", "w")).toEqual([]);
  });

  it("posts: past the loft to the roof, under it to the slab, on its edge both", () => {
    const post = (id: string, x: number) => `column id=${id} at (${x},1000) size 300x300`;
    const m = built(plan(LOFT, [post("in", 1000), post("edge", 3400), post("out", 6000)].join("\n")));
    expect(top(m, "L1/column:in", 1150, 1150)).toBe(2400);
    atRoof(m, "L1/column:out", [
      [6010, 1010],
      [6290, 1290],
    ]);
    // The room above ends at x = 3500, the post's centre is at 3550.
    expect(top(m, "L1/column:edge", 3450, 1150)).toBe(2400);
    atRoof(m, "L1/column:edge", [
      [3510, 1010],
      [3690, 1290],
    ]);
  });

  /** At each point the wall stands exactly as high as with nothing above, where the storey above is not. */
  const asAlone = (src: string, alone: string, key: string, points: ReadonlyArray<readonly [number, number]>) => {
    const [m, a] = [built(src), built(alone)];
    for (const [x, y] of points) {
      const z = top(a, key, x, y) as number;
      expect(z, `${x},${y}`).toBeGreaterThan(2600);
      expect(top(m, key, x, y), `${key} at ${x},${y}`).toBeCloseTo(z, 2);
    }
    return m;
  };

  it("a loft without walls of its own: the wall goes up beside the room", () => {
    const m = built(plan(LOFT.split("\n")[0] as string));
    // The room ends on the wall's centreline: its outer half is clear of the storey above, all round.
    atRoof(m, "L1/wall:shell", [
      ...GABLE,
      ...EAVES,
      ...range(-90, 5090, 185).map((y) => [-60, y] as const),
      ...range(100, 3300, 200).flatMap((x) => [[x, -60] as const, [x, 5060] as const]),
    ]);
    // Its inner half is under the room.
    for (const [x, y] of [
      [50, 2500],
      [1000, 50],
      [1000, 4950],
    ] as const)
      expect(top(m, "L1/wall:shell", x, y)).toBe(2400);
    expect(node(m, "L1/wall:shell").extras.top_high_mm).toBe(5070.54);
  });

  /** A partition of the loft that runs down over the shell's south wall and ends there, on its centreline. */
  const END = `room id=loft at (0,0) size 3500x5000 label "Loft" uses storage
    wall id=p partition thickness 120 { (1500,0) (1500,3000) }`;
  const over = [1430, 1450, 1500, 1550, 1570];

  it("the end of an upper wall that meets it square on is no ledge: the wall goes up beside it (RM9.439)", () => {
    // The partition stands over y -60 to its other end; the shell's outer face is at y -100.
    atRoof(
      built(plan(END)),
      "L1/wall:shell",
      over.flatMap((x) => [-95, -80, -65].map((y) => [x, y] as const)),
    );
    const north = END.replace("(1500,0) (1500,3000)", "(1500,5000) (1500,2000)");
    atRoof(
      built(plan(north)),
      "L1/wall:shell",
      over.flatMap((x) => [5065, 5080, 5095].map((y) => [x, y] as const)),
    );
    const west = END.replace("(1500,0) (1500,3000)", "(0,2500) (2500,2500)");
    atRoof(
      built(plan(west)),
      "L1/wall:shell",
      [2450, 2500, 2550].flatMap((y) => [-95, -80, -65].map((x) => [x, y] as const)),
    );
  });

  it("an upper wall that runs along it still leaves its ledge down, a short one too", () => {
    const along = (to: number) => built(plan(END.replace("(1500,0) (1500,3000)", `(1000,0) (${to},0)`)));
    for (const to of [3000, 1300])
      for (const y of [-95, -65])
        expect(top(along(to), "L1/wall:shell", 1150, y), `${to} ${y}`).toBeLessThanOrEqual(2600);
  });

  it("a curved wall, the storey above ending across its curve", () => {
    const wall =
      "wall id=bow partition thickness 120 { (2500,1000) (3500,1000) arc (3500,4000) radius 1500 cw (2500,4000) }";
    const wide = LOFT.replaceAll("3500,", "4300,").replace("3500x", "4300x");
    const m = built(plan(wide, wall));
    const at = (deg: number) =>
      [3500 + 1500 * Math.cos((deg * Math.PI) / 180), 2500 + 1500 * Math.sin((deg * Math.PI) / 180)] as const;
    // x = 4300 lies 57.8° up the arc.
    atRoof(
      m,
      "L1/wall:bow",
      range(-50, 50, 10).map((d) => at(d)),
    );
    for (const d of [-80, -65, 65, 80]) expect(top(m, "L1/wall:bow", ...at(d)), `${d}`).toBe(2400);
  });

  it("a hip roof, and one that falls one way", () => {
    for (const roof of [
      "roof polygon (-400,-400) (8400,-400) (8400,5400) (-400,5400) edges eave eave eave eave pitch 35 eaves 3400",
      "roof polygon (-400,-400) (8400,-400) (8400,5400) (-400,5400) rise up pitch 10 eaves 3400",
    ])
      asAlone(plan(LOFT, "", roof), plan("", "", roof), "L1/wall:shell", [...GABLE, ...EAVES]);
  });

  it("an L-shaped storey above", () => {
    const upper = `room id=long at (0,0) size 2000x5000 label "Long" uses storage
    room id=foot at (2000,3000) size 3000x2000 label "Foot" uses storage
    wall id=l exterior thickness 200 { (0,0) (2000,0) (2000,3000) (5000,3000) (5000,5000) (0,5000) close }`;
    const clear = [
      ...GABLE,
      ...range(2200, 7900, 190).map((x) => [x, -60] as const),
      ...range(5200, 7900, 190).map((x) => [x, 5060] as const),
    ];
    const m = asAlone(plan(upper), plan(""), "L1/wall:shell", clear);
    for (const [x, y] of [
      [1000, -60],
      [4000, 5060],
      [-60, 2500],
    ] as const)
      expect(top(m, "L1/wall:shell", x, y)).toBe(2400);
  });

  it("three storeys: the lowest is stopped by the next, not by the one over that", () => {
    const three = plan(LOFT).replace(
      /}\s*$/,
      `  level 3 "Lookout" height 2400 {
    room id=top at (0,0) size 2000x5000 label "Top" uses storage
    wall id=top_wall exterior thickness 200 { (0,0) (2000,0) (2000,5000) (0,5000) close }
  }
}`,
    );
    const m = asAlone(three, plan(""), "L1/wall:shell", [...GABLE, ...EAVES]);
    expect(top(m, "L1/wall:shell", 3000, -60)).toBe(2400);
  });

  it("a section draws a post on the loft's edge in its two heights", () => {
    const r = adaptPlan(plan(LOFT, "column id=edge at (3400,1000) size 300x300"));
    if (!r.ok) throw new Error(r.refusal.message);
    const { solids } = collectMesh(r.scene);
    const post = solids.filter((s) => s.key === "L1/column:edge").map((s) => s.z1 / 1000);
    expect(Math.min(...post)).toBe(2400);
    // A section stops everything under a sloped roof at one height, the outer wall's lowest top.
    expect(Math.max(...post)).toBe(3250);
  });

  it("a section past the loft draws both eaves walls up to the roof, as without the loft", () => {
    for (const upper of [LOFT, ""]) {
      const src = plan(upper).replace("units mm", "units mm\n  section A (5500,-3000)->(5500,8000) look east");
      const d = drawView(src, { kind: "section", at: "A" });
      if (!d.ok) throw new Error(d.refusal.message);
      // The underside at the outer face; capped at the storey's height it would be +2.600 and no note.
      expect(d.notes.map((n) => n.en).join(" ")).toContain("+3.250");
    }
  });
});
