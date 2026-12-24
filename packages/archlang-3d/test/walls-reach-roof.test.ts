/** Walls and posts only partly under the storey above: the rest goes up to the roof (card RM9.418, #2063).
 * Heights are the plan's own numbers: the outer wall face is at y = -100, the roof's top there 3400 mm, its
 * underside 150 mm lower, the pitch 35°, the ridge at y = 2500, the slab above from 2400 to 2600 mm. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { adaptPlan, buildMesh, drawView, type Mesh3D, type MeshNode, validateScene3D } from "../src/index.js";
import { checkShells } from "../src/node.js";
import { collectMesh } from "../src/mesh/build.js";
import { RoofCuts } from "../src/mesh/roof.js";
import { facing, heightAt, sharedVolumes } from "./probe.js";

/** The path of a view with too many sloping parts to draw its pitched roofs (card RM9.452), taken where `on`. */
const fallback = vi.hoisted(() => ({ on: false }));
vi.mock("../src/section/view.js", async (original) => {
  const real = await original<typeof import("../src/section/view.js")>();
  return {
    ...real,
    withRoofs: (...a: Parameters<typeof real.withRoofs>) => (fallback.on ? undefined : real.withRoofs(...a)),
  };
});
afterEach(() => {
  fallback.on = false;
});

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
    fallback.on = true;
    for (const upper of [LOFT, ""]) {
      const src = plan(upper).replace("units mm", "units mm\n  section A (5500,-3000)->(5500,8000) look east");
      const d = drawView(src, { kind: "section", at: "A" });
      if (!d.ok) throw new Error(d.refusal.message);
      // The underside at the outer face; capped at the storey's height it would be +2.600 and no note.
      expect(d.notes.map((n) => n.en).join(" ")).toContain("+3.250");
    }
  });
});

/** `src` with every point given as `(x,y)` taken to `to(x,y)`, whole micrometres. */
const moved = (src: string, to: (x: number, y: number) => readonly [number, number]): string =>
  src.replace(
    /\((-?[\d.]+),(-?[\d.]+)\)/g,
    (_, x, y) =>
      `(${to(+x, +y)
        .map((v) => +v.toFixed(3))
        .join(",")})`,
  );
const quarter = (x: number, y: number) => [5000 - y, x] as const;
/** The plan of a house whose rooms and roof are all given by their points, so that it can stand at any angle. */
const HIP =
  "roof polygon (-400,-400) (8400,-400) (8400,5400) (-400,5400) edges eave verge eave verge pitch 35 eaves 3400";
const free = (body: string, upper: string, shell = SHELL): string =>
  plan(upper, body, HIP, shell).replaceAll(/at \(0,0\) size (\d+)x(\d+)/g, "polygon (0,0) ($1,0) ($1,$2) (0,$2)");

describe("what was left of the walls at the storey above (RM9.440)", () => {
  const upperWalls = (walls: string) => `room id=loft at (0,0) size 3500x5000 label "Loft" uses storage\n    ${walls}`;
  const THICK = SHELL.replace("200", "300");
  /** The strip of a 300 mm wall outside a 200 mm one, along the south wall and round the corner at (0,0). */
  const STRIP = [-140, -125, -90, -40, 0, 40, 90, 120, 200, 1400, 1500, 1600, 3000].flatMap((x) =>
    [-145, -125, -105].map((y) => [x, y] as const),
  );

  for (const [name, walls] of [
    [
      "the one thicker than the other",
      `wall id=b exterior thickness 200 { (0,5000) (0,0) }
    wall id=a exterior thickness 100 { (0,0) (3500,0) }`,
    ],
    [
      "the one thinner than the other",
      `wall id=b exterior thickness 100 { (0,5000) (0,0) }
    wall id=a exterior thickness 200 { (0,0) (3500,0) }`,
    ],
    [
      "a thick one that ends on a thin one",
      `wall id=a exterior thickness 100 { (0,5000) (0,0) (3500,0) }
    wall id=c partition thickness 200 { (1500,0) (1500,3000) }`,
    ],
  ] as const)
    it(`no post stands up where two upper walls meet, ${name}`, () => {
      const src = plan(upperWalls(walls), "", ROOF, THICK);
      const turned = moved(free("", upperWalls(walls), THICK), quarter);
      const m = built(src);
      const t = built(turned);
      for (const [x, y] of STRIP) {
        expect(top(m, "L1/wall:shell", x, y), `${x},${y}`).toBe(2600);
        expect(top(t, "L1/wall:shell", ...quarter(x, y)), `turned ${x},${y}`).toBe(2600);
      }
      // Past the loft it still goes up.
      expect(top(m, "L1/wall:shell", 5000, -125)).toBeGreaterThan(3200);
      expect(top(t, "L1/wall:shell", ...quarter(5000, -125))).toBeGreaterThan(3200);
    });

  it("where one upper wall alone comes to the corner, the wall below goes up beside its end as before", () => {
    const m = built(plan(upperWalls("wall id=b exterior thickness 200 { (0,5000) (0,0) }"), "", ROOF, THICK));
    for (const x of [-125, 0, 120, 1000, 3000]) expect(top(m, "L1/wall:shell", x, -125), `${x}`).toBeGreaterThan(3200);
  });

  it("an upper wall that ends inside the wall below, under the room, leaves no groove past the room", () => {
    // Its own end cap is 60 further out than it is drawn: from the centreline, where the room ends too, inwards.
    for (const y of [60, 100, 140]) {
      const p = `wall id=p partition thickness 120 { (1500,${y}) (1500,3000) }`;
      const at = [1400, 1450, 1500, 1550, 1600].flatMap((x) => [-90, -50, -10].map((v) => [x, v] as const));
      const m = built(plan(upperWalls(p)));
      atRoof(m, "L1/wall:shell", at);
      for (const x of [1400, 1500, 1600]) expect(top(m, "L1/wall:shell", x, 50), `${y} ${x}`).toBe(2400);
      const t = built(moved(free("", upperWalls(p)), quarter));
      // The eaves of `HIP` are written at y = -400, not at the wall's face.
      const up = 300 * Math.tan((35 * Math.PI) / 180);
      for (const [x, v] of at) expect(top(t, "L1/wall:shell", ...quarter(x, v))).toBeCloseTo(under(v) + up, 1);
    }
  });

  const OLD = "wall id=old partition thickness 120 status demolish { (500,2500) (7500,2500) }";
  it("a demolished wall goes up to the roof past the loft, and keeps its height under it", () => {
    const key = "L1/wall:old:demolish";
    const m = built(plan(LOFT, OLD));
    atRoof(
      m,
      key,
      range(3700, 7400, 250).flatMap((x) => [[x, 2450] as const, [x, 2550] as const]),
    );
    for (const x of [600, 2000, 3400]) expect(top(m, key, x, 2500)).toBe(2600);
    // Under the loft altogether, and with nothing above, as before.
    const inside = OLD.replace("7500", "3000");
    expect(top(built(plan(LOFT, inside)), key, 1000, 2500)).toBe(2600);
    atRoof(built(plan("", inside)), key, [[1000, 2450]]);
  });

  it("the house at any angle: walls, a demolished one and a post as in the plan that is not turned", () => {
    const body = `${OLD}\n    wall id=skew partition thickness 120 { (1000,600) (7000,4400) }`;
    const src = free(body, LOFT);
    const at = [
      ...GABLE.filter((_, i) => i % 3 === 0),
      ...EAVES.filter((_, i) => i % 5 === 0),
      ...([
        [-60, 2500],
        [1000, -60],
        [3400, 5060],
      ] as const),
    ];
    const still = built(src);
    for (const deg of [30, 90, 137]) {
      const [c, s] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
      const turn = (x: number, y: number) => [x * c - y * s, x * s + y * c] as const;
      const m = built(moved(src, turn));
      const same = (key: string, x: number, y: number) =>
        expect(top(m, key, ...turn(x, y)), `${deg}° ${key} ${x},${y}`).toBeCloseTo(top(still, key, x, y) as number, 0);
      for (const [x, y] of at) same("L1/wall:shell", x, y);
      for (const x of [600, 3300, 3700, 7000]) same("L1/wall:old:demolish", x, 2500);
      for (const x of [1200, 3300, 3800, 6900]) same("L1/wall:skew", x, 600 + ((x - 1000) * 3800) / 6000);
    }
  });

  it("a section draws a post at the edge of the roof no higher than the roof lets it, cut by the loft or not", () => {
    // The roof ends at x = 3720: over the post's centre (3700), short of that of the piece past the loft (3750).
    const roof =
      "roof polygon (-400,-400) (3720,-400) (3720,5400) (-400,5400) edges eave verge eave verge pitch 35 eaves 3400";
    const highest = (upper: string): number => {
      const r = adaptPlan(plan(upper, "column id=edge at (3400,1000) size 600x600", roof));
      if (!r.ok) throw new Error(r.refusal.message);
      const { solids } = collectMesh(r.scene);
      return Math.max(...solids.filter((s) => s.key === "L1/column:edge").map((s) => s.z1 / 1000));
    };
    const alone = highest("");
    // The roof's underside at the post's low side, y = 1000; its eaves are written at y = -400 here.
    expect(alone).toBeCloseTo(3250 + 1400 * Math.tan((35 * Math.PI) / 180), 1);
    expect(highest(upperWalls(""))).toBeCloseTo(alone, 2);
  });
});

describe("a gable that rises past a flat roof beside it (RM9.440)", () => {
  const beside = (body = "", eaves = 3400, x = 8000): string =>
    plan(
      "",
      `wall id=annex exterior thickness 200 { (8000,500) (12000,500) (12000,4500) (8000,4500) }
    room id=garage at (8000,500) size 4000x4000 label "Garage" uses storage
    roof polygon (${x},300) (12300,300) (12300,4700) (${x},4700)
    ${body}`,
      `roof overhang 400 wall shell ridge x pitch 35 eaves ${eaves}`,
    );
  const flat = (m: Mesh3D): MeshNode => m.nodes.find((n) => n.kind === "roof" && n.extras.form === "flat") as MeshNode;
  /** Nothing of the flat roof lies in the gable. */
  const apart = (m: Mesh3D): void =>
    expect(sharedVolumes([...flat(m).shells, ...node(m, "L1/wall:shell").shells])).toEqual([]);
  const through = (m: Mesh3D, id = "shell") => row(m, "wall-through-roof", id);

  it("stops the flat roof at its face, and the ledger says that it goes through", () => {
    for (const x of [8000, 7950]) {
      const m = built(beside("", 3400, x));
      apart(m);
      const xs = flat(m).shells.flatMap((s) => s.positions.filter((_, i) => i % 3 === 0));
      expect([Math.min(...xs), Math.max(...xs)]).toEqual([8_100_000, 12_300_000]);
      expect(through(m)).toMatchObject([
        { provenance: "derived", value: { top: 5070.54, roof_underside_low: 2600, roof: flat(m).id } },
      ]);
      atRoof(m, "L1/wall:shell", GABLE);
    }
  });

  it("turned a quarter", () => {
    const src = beside()
      .replaceAll(/at \((\d+),(\d+)\) size (\d+)x(\d+)/g, (_, x, y, w, h) => {
        const [a, b] = [+x + +w, +y + +h];
        return `polygon (${x},${y}) (${a},${y}) (${a},${b}) (${x},${b})`;
      })
      .replace("ridge x", "ridge y");
    const m = built(moved(src, quarter));
    apart(m);
    const ys = flat(m).shells.flatMap((s) => s.positions.filter((_, i) => i % 3 === 2));
    expect(Math.min(...ys)).toBe(8_100_000);
  });

  it("a gable that passes through the slab's own thickness is cut where it is higher, whole under the rest", () => {
    // Its underside is 2350 at the outer eaves face and reaches the flat roof's, 2600, 357 mm further in.
    const m = built(beside("", 2500));
    apart(m);
    expect(through(m)).toHaveLength(1);
    const over = (y: number) => top(m, flat(m).key, 8050, y);
    expect(over(310)).toBe(undefined);
    const low = built(beside("", 2300));
    apart(low);
    // 2150 there: 2600 is reached at y = 543, and the slab lies on the wall as far as that.
    expect(top(low, flat(low).key, 8050, 400)).toBe(2750);
    expect(top(low, flat(low).key, 8050, 700)).toBe(undefined);
  });

  it("goes on through a window of the gable that is open from its one face to the other, and only there", () => {
    const m = (window: string): Mesh3D =>
      built(
        plan(
          "",
          `wall id=annex exterior thickness 200 height 2000 { (8000,500) (12000,500) (12000,4500) (8000,4500) close }
    room id=garage at (8000,500) size 4000x4000 label "Garage" uses storage
    window id=w on shell at 10500 width 1000 ${window}
    roof overhang 200 wall annex`,
          "roof overhang 400 wall shell ridge x pitch 35 eaves 3400",
        ),
      );
    // The flat roof is from 2000 to 2150, the window from y = 2000 to 3000.
    for (const [window, slab] of [
      ["sill 1500 head 2400", 2150],
      ["sill 1500 head 2100", undefined],
      ["sill 2050 head 2400", undefined],
    ] as const) {
      const made = m(window);
      apart(made);
      for (const y of [2100, 2500, 2900]) expect(top(made, flat(made).key, 8050, y), window).toBe(slab);
      for (const y of [1000, 1900, 3100, 4000]) expect(top(made, flat(made).key, 8050, y), window).toBe(undefined);
    }
  });

  it("past the limit on the work the flat roof is laid through the gable, with a row", () => {
    const r = adaptPlan(beside());
    if (!r.ok) throw new Error(r.refusal.message);
    const real = RoofCuts.prototype.charge;
    let calls = 0;
    const from = (n: number): Mesh3D => {
      calls = 0;
      const spy = vi.spyOn(RoofCuts.prototype, "charge").mockImplementation(function (this: RoofCuts, k: number) {
        if (calls++ < n) return real.call(this, k);
        this.refused++;
        return false;
      });
      try {
        return buildMesh(r.scene);
      } finally {
        spy.mockRestore();
      }
    };
    expect(row(from(Number.POSITIVE_INFINITY), "roof-walls-unresolved", "roof_1")).toEqual([]);
    const steps = calls;
    const said = new Set<string>();
    for (let n = 0; n < steps; n++) {
      const m = from(n);
      const rows = m.assumptions.filter((a) => a.rule === "roof-walls-unresolved");
      const xs = flat(m).shells.flatMap((s) => s.positions.filter((_, i) => i % 3 === 0));
      if (Math.min(...xs) < 8_100_000) expect(rows.length, `${n}`).toBeGreaterThan(0);
      for (const a of rows) said.add(JSON.stringify(a.value));
    }
    // The wall under the slope could not be paid for: its own row, not that of the walls that were cut.
    expect(said).toContain('{"walls":["shell"],"reason":"exceeds the geometry budget"}');
  }, 30_000);

  it("a gable that ends under it leaves it whole", () => {
    const under = built(beside("", 2300).replace("height 2600", "height 4600"));
    expect(through(under)).toEqual([]);
    expect(Math.min(...flat(under).shells.flatMap((s) => s.positions.filter((_, i) => i % 3 === 0)))).toBe(8_000_000);
  });
});

describe("a wall that the wall above only laps (card RM9.471)", () => {
  /** The lower wall's top 2 mm in from its outer face, `to` mm of its thickness under the loft's wall. */
  const lapped = (to: number, [lower, upper]: readonly [number, number], turn: (x: number, y: number) => string) => {
    const y = lower / 2 + upper / 2 - to;
    const ring = (pts: ReadonlyArray<readonly [number, number]>) => pts.map(([a, b]) => turn(a, b)).join(" ");
    const house = ring([
      [0, 0],
      [8000, 0],
      [8000, 6000],
      [0, 6000],
    ]);
    const loft = ring([
      [2000, y],
      [6000, y],
      [6000, 4000],
      [2000, 4000],
    ]);
    const roof = ring([
      [-600, -600],
      [8600, -600],
      [8600, 6600],
      [-600, 6600],
    ]);
    const r = adaptPlan(`plan "Lap" { units mm
      level 1 "Ground" height 2600 {
        wall id=shell exterior thickness ${lower} { ${house} close }
        room id=hall polygon ${house}
        roof polygon ${roof} edges verge eave verge eave pitch 35 eaves 3400
      }
      level 2 "Loft" height 2400 {
        room id=loft polygon ${loft}
        wall id=a exterior thickness ${upper} { ${loft} close }
      }
    }`);
    if (!r.ok) throw new Error(r.refusal.message);
    const mesh = buildMesh(r.scene);
    expect(checkShells(mesh).failures).toEqual([]);
    const faces = mesh.nodes
      .filter((n) => n.key === "L1/wall:shell")
      .flatMap((n) => n.shells.flatMap((q) => facing(q, true)));
    const [px, py] = (turn(4000, 2 - lower / 2).match(/-?\d+/g) as string[]).map(Number) as [number, number];
    return Math.round(Math.max(...faces.map((f) => heightAt(f, [px * 1000 + 3, py * 1000 + 7], true))) / 1000);
  };
  const turns = [
    (x: number, y: number) => `(${x},${y})`,
    (x: number, y: number) => `(${-x},${y})`,
    (x: number, y: number) => `(${-y},${x})`,
  ];

  it("goes up to the roof beside it, and stays a ledge where that wall stands on it by half of the thinner", () => {
    for (const turn of turns)
      for (const pair of [
        [200, 200],
        [300, 100],
      ] as const) {
        const half = Math.min(...pair) / 2;
        expect(lapped(half, pair, turn), `${pair}`).toBe(2600);
        // At the ridge: 4600 mm in from the eaves at 3400, up 35°, less the 150 mm of the roof.
        const top = Math.round(3400 + 4600 * Math.tan((35 * Math.PI) / 180) - 150);
        for (const to of [1, half - 1]) expect(lapped(to, pair, turn), `${pair}, ${to}`).toBe(top);
      }
  }, 30_000);
});
