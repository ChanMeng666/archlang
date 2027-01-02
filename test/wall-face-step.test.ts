/** The written station of a flush thickness change, from the end faces through drawing and room selection. */
import { expect, it } from "vitest";
import { type EdgeLoop, loopArea } from "../src/geometry/band.js";
import { wallCorners } from "../src/geometry/corners.js";
import { capReach } from "../src/geometry.js";
import { compile, describe, joinWallSet, makeVirtualWorld, resolvePlan } from "../src/index.js";

const step = `wall id=thick exterior thickness 720 face left { (0,0) (5000,0) }
wall id=thin exterior thickness 450 face left { (5000,0) (9000,0) }`;
const plan = (body: string) => `plan "Step" {
  units mm
  ${body}
}`;

const outline = "M 0,0 L 9000,0 L 9000,450 L 5000,450 L 5000,720 L 0,720 Z";
function drawing(body: string) {
  const r = compile(plan(body));
  expect(r.diagnostics).toEqual([]);
  return r.svg;
}

it("ends the 720 mm body at the surveyed 5 m station and keeps both host axes (#2613)", () => {
  const src = plan(step);
  const result = compile(src);
  expect(result.diagnostics).toEqual([]);
  expect(describe(src, { facts: ["walls"] }).walls!.map((w) => w.points)).toEqual([
    [
      { x: 0, y: 360 },
      { x: 5000, y: 360 },
    ],
    [
      { x: 5000, y: 225 },
      { x: 9000, y: 225 },
    ],
  ]);
  expect(result.svg).toContain(outline);
  const [thick, thin] = resolvePlan(src).ir!.walls;
  expect(capReach(thick!)(0).slice(0, 2)).toEqual([0, 0]);
  expect(capReach(thin!)(0).slice(0, 2)).toEqual([0, 0]);
  expect(result.scene).toBeDefined();
  const solid = joinWallSet(structuredClone(result.scene!.walls!), [])!.result.outline;
  expect(solid).toHaveLength(1);
  expect(loopArea(solid[0]!)).toBe(5000 * 720 + 4000 * 450);
});

it("keeps the published step flags and rejoins a Scene carrying only those flags", () => {
  const walls = structuredClone(compile(plan(step)).scene!.walls!);
  expect(walls.map((w) => w._step)).toMatchObject([{ end: true }, { start: true }]);
  walls[0]!._step = { end: true };
  walls[1]!._step = { start: true };
  const rings = joinWallSet(walls, [])!.result.outline;
  expect(rings).toHaveLength(1);
  expect(loopArea(rings[0]!)).toBe(5000 * 720 + 4000 * 450);
});

it("holds the station through either traversal, fractional positions and two consecutive changes", () => {
  expect(drawing(step.replace("left { (0,0) (5000,0)", "right { (5000,0) (0,0)"))).toContain(outline);
  expect(drawing(step.replaceAll("5000", "5000.25"))).toContain("L 5000.25,450 L 5000.25,720");
  expect(drawing(step.replace("450", "719.98"))).toContain("L 5000,719.98 L 5000,720");
  expect(drawing(step + "\nwall exterior thickness 600 face left { (9000,0) (12000,0) }")).toContain(
    "L 9000,600 L 9000,450 L 5000,450 L 5000,720",
  );
});

it("keeps the written inch station in model millimetres", () => {
  const svg = drawing(`wall exterior thickness 30in face left { (0,0) (200in,0) }
wall exterior thickness 18in face left { (200in,0) (360in,0) }`);
  expect(svg).toContain("L 5080,457 L 5080,762");
});

it("carries the step in a rotated and a mirrored import and on the level above", () => {
  const world = makeVirtualWorld({ "step.arch": plan(step) });
  const r = compile(
    plan(`import "step.arch" as part
level 0 { place part() as a at (10000,0) rotate 90
  place part() as b at (30000,0) mirror x }
level 1 { ${step} }`),
    { world },
  );
  expect(r.diagnostics).toEqual([]);
  expect(r.pages![0]!.svg).toContain("L 9550,5000 L 9280,5000");
  expect(r.pages![0]!.svg).toContain("L 25000,720 L 25000,450");
  expect(r.pages![1]!.svg).toContain(outline);
});

it("keeps both opening offsets when the cuts split the wall solid", () => {
  expect(drawing(step + "\nopening on thick at 3000 width 800\nopening on thin at 1200 width 800")).toContain(
    "M 3400,0 L 5800,0 L 5800,450 L 5000,450 L 5000,720 L 3400,720 Z",
  );
});

it("connects the axes and measures the floor on either side of the thickness change", () => {
  const shell =
    step +
    `
wall exterior thickness 200 face left { (9000,0) (9000,4000) }
wall exterior thickness 200 face left { (9000,4000) (0,4000) }
wall exterior thickness 200 face left { (0,4000) (0,0) }`;
  const room = (at: string) => plan(shell + `\nroom id=r from walls at ${at} label "室"`);
  for (const seed of ["(1000,1000)", "(5200,600)"]) {
    const d = describe(room(seed));
    expect(d.diagnostics).toEqual([]);
    // Left floor 4800 by 3080, right floor 3800 by 3350, in mm.
    expect(d.rooms![0]).toMatchObject({
      net_area_m2: 27.51,
      floor_polygon: [
        { x: 5000, y: 225 },
        { x: 8900, y: 225 },
        { x: 8900, y: 3900 },
        { x: 100, y: 3900 },
        { x: 100, y: 360 },
        { x: 5000, y: 360 },
      ],
    });
  }
  expect(compile(room("(5000,600)")).diagnostics.map((d) => d.code)).toEqual(["E_ROOM_SEED_WALL"]);
});

it("keeps square caps for centreline, mixed, offset and compensated stations", () => {
  const axis = step.replace("face left { (0,0) (5000,0)", "{ (0,360) (5000,360)");
  const both = axis.replace("face left { (5000,0) (9000,0)", "{ (5000,225) (9000,225)");
  for (const body of [axis, both, step.replace("(5000,0) (9000,0)", "(5001,0) (9000,0)")]) {
    expect(drawing(body)).toContain("L 5360,450 L 5360,720");
  }
  expect(drawing(step.replace("(5000,0)", "(4640,0)"))).toContain(outline);
});

it("uses a shared 4640 mm station literally and changes the wall area with it", () => {
  for (const x of [4640, 5000]) {
    const src = plan(step.replaceAll("5000", String(x)));
    const r = compile(src);
    expect(r.diagnostics).toEqual([]);
    expect(r.svg).toContain(`L ${x},450 L ${x},720`);
    const solid = joinWallSet(r.scene!.walls!, [])!.result.outline;
    expect(solid).toHaveLength(1);
    expect(loopArea(solid[0]!)).toBe(x * 720 + (9000 - x) * 450);
  }
});

const shortReturn = (pair: string) =>
  pair.replace("9000", "5300") + "\nwall exterior thickness 300 face left { (5300,0) (5300,4000) }";
const partitionAt = (x: number) => `\nwall partition thickness 100 { (${x},225) (${x},4000) }`;

it("keeps a short measured return inside the surveyed exterior (#2613)", () => {
  expect(describe(plan(shortReturn(step))).bbox_outer).toEqual({ w: 5300, h: 4000 });
  expect(drawing(shortReturn(step))).toContain("M 0,0 L 5300,0 L 5300,4000 L 5000,4000 L 5000,720 L 0,720 Z");
});

it("stops at the step before a nearby partition (#2613)", () => {
  expect(drawing(step + partitionAt(5300))).toContain("L 5250,450 L 5000,450 L 5000,720");
});

const reversedStep = step.replace("left { (0,0) (5000,0)", "right { (5000,0) (0,0)");
const across = (run: string, thickness = 100) => `\nwall partition thickness ${thickness} { ${run} }`;
const through = "(5000,-3000) (5000,3000)";
const placed = (body: string, transform: string) =>
  transform
    ? `component wing() { ${body} }
place wing() as w at (10000,0) ${transform}`
    : body;

it("distinguishes the transverse axis at the station from either side in both directions and placements", () => {
  for (const reversed of [false, true]) {
    const pair = reversed ? reversedStep : step;
    for (const transform of ["", "mirror x", "rotate 90"]) {
      const instance = (body: string) =>
        plan(`component wing() { ${body} }
place wing() as w at (10000,0) ${transform}`);
      const corner = describe(instance(shortReturn(pair)));
      expect(corner.diagnostics).toEqual([]);
      expect(corner.bbox_outer).toEqual(transform === "rotate 90" ? { w: 4000, h: 5300 } : { w: 5300, h: 4000 });
      for (const x of [4700, 4999.99, 5000, 5000.01, 5300]) {
        const r = resolvePlan(instance(pair + partitionAt(x)));
        expect(r.diagnostics).toMatchObject(x === 5000 ? [overrun310] : []);
        const [thick, thin] = r.ir!.walls;
        expect(capReach(thick!)(0)[reversed ? 0 : 1]).toBe(x === 5000 ? 360 : 0);
        expect(capReach(thin!)(0)[0]).toBe(x === 5000 ? 225 : 0);
      }
    }
  }
});

const overrun310 = { code: "W_WALL_FACE_OVERRUN", message: expect.stringContaining("310 mm beyond") };

it("keeps transverse junctions at the same station", () => {
  for (const [run, edge, diagnostics] of [
    ["(5000,360) (5000,3000)", "L 5050,450 L 5050,3000 L 4950,3000 L 4950,720", []],
    ["(5000,-3000) (5000,225)", "L 5360,450 L 5360,720 L 0,720", [overrun310]],
    ["(5000,-3000) (5000,3000)", "L 5360,450 L 5360,720 L 5050,720", [overrun310]],
    ["(5000,360) (6000,3000)", "L 5087.56,450 L 6046.76,2982.29 L 5953.24,3017.71 L 5082.9,720", []],
  ] as const) {
    const r = compile(plan(step + across(run)));
    expect(r.diagnostics).toMatchObject(diagnostics);
    expect(r.svg).toContain(edge);
  }
});

function applyHint(body: string, before: string, expected?: string) {
  const src = plan(body);
  const ds = compile(src).diagnostics;
  expect(ds.map((d) => d.code)).toEqual(["W_WALL_FACE_OVERRUN"]);
  const hint = ds[0]!.hints![0]!;
  const points = hint.match(/\([-\d.]+,[-\d.]+\)/g)!;
  expect(points).toHaveLength(1);
  const after = points[0]!;
  if (expected) expect(after).toBe(expected);
  expect(src.split(before)).toHaveLength(2);
  expect(compile(src.replace(before, after)).diagnostics).toEqual([]);
  if (body.includes("place ")) expect(hint).toContain("component coordinates");
  return after;
}

it("prints clean decimal edits for a T without shortening its through wall", () => {
  const t = `wall partition thickness 200 { (0,0) (1000.1,0) }
wall partition thickness 200 face left { (1100,-2000) (1100,2000) }`;
  applyHint(t, "(1000.1,0)", "(1000,0)");
  applyHint(
    `component bay() { ${t} }
place bay() as b at (12000,0) rotate 90`,
    "(1000.1,0)",
    "(1000,0)",
  );
});

it("repairs an oblique projection with the printed point on the original slope", () => {
  const body = `wall partition thickness 660 face left { (7520,0) (7520,8000) }
wall partition thickness 200 { (-500,-5000) (7500,5000) }`;
  // The cap projects 100 mm along the 8:10 direction from the new endpoint.
  const length = Math.hypot(8, 10);
  const after = applyHint(body, "(7500,5000)");
  const [x, y] = after.slice(1, -1).split(",").map(Number);
  expect(x).toBeCloseTo(7520 - 800 / length, 5);
  expect(y).toBeCloseTo(5025 - 1000 / length, 5);
});

it("rounds the trim up to a whole grid pitch so the edit survives snapping", () => {
  applyHint(
    `grid 10
wall partition thickness 210 { (0,0) (1000,0) }
wall partition thickness 200 face left { (1100,-2000) (1100,2000) }`,
    "(1000,0)",
    "(990,0)",
  );
});

it("quotes a measured vertex without losing the last digit needed for pairing", () => {
  const x = "7520.123456789012";
  applyHint(
    `wall exterior thickness 720 face left { (0,0) (${x},0) }
wall exterior thickness 660 face left { (${x},1) (${x},8000) }`,
    `(${x},1)`,
    `(${x},0)`,
  );
});

it("gives the exact common vertex of a missed corner in the editable frame", () => {
  for (const x of [7520, 7630.5]) {
    const body = `wall exterior thickness 720 face left { (0,0) (${x},0) }
wall exterior thickness 660 face left { (${x},1) (${x},8000) }`;
    for (const source of [
      body,
      `component wing() { ${body} }
place wing() as a at (10000,0) rotate 90 mirror x`,
    ])
      applyHint(source, `(${x},1)`, `(${x},0)`);
  }
});

it("gives both edits together when both caps project at a mixed corner", () => {
  const src = plan(`wall exterior thickness 720 face left { (0,0) (7520,0) }
wall exterior thickness 660 { (7190,1) (7190,8000) }`);
  const ds = compile(src).diagnostics;
  expect(ds.map((d) => d.code)).toEqual(["W_WALL_FACE_OVERRUN"]);
  const points = ds[0]!.hints![0]!.match(/\([-\d.]+,[-\d.]+\)/g)!;
  expect(points).toEqual(["(7190,0)", "(7190,360)"]);
  const fixed = src.replace("(7520,0)", points[0]!).replace("(7190,1)", points[1]!);
  expect(compile(fixed).diagnostics).toEqual([]);
});

it("backs the projecting end up by its excess at a mixed joint and a T, in either direction", () => {
  for (const t of [720, 800]) {
    applyHint(
      `wall exterior thickness ${t} face left { (0,0) (7520,0) }
wall exterior thickness 660 { (7190,360) (7190,8000) }`,
      "(7520,0)",
      `(${7520 - t / 2},0)`,
    );
  }
  for (const pts of ["(0,0) (1001,0)", "(1001,0) (0,0)"]) {
    applyHint(
      `wall partition thickness 200 { ${pts} }
wall partition thickness 200 face left { (1100,-2000) (1100,2000) }`,
      "(1001,0)",
      "(1000,0)",
    );
  }
});

const orientations = [
  "",
  "rotate 90",
  "rotate 180",
  "rotate 270",
  "mirror x",
  "rotate 90 mirror x",
  "mirror y",
  "rotate 270 mirror x",
];

// The two parallels at half the partition width intersect the horizontal wall faces.
// Compare every edge, including the outer face and the short return to the step.
function obliqueOutline(y: number, x: number, start = 5000.01) {
  const dx = x - start;
  const dy = 3000 - y;
  const length = Math.hypot(dx, dy);
  const at = (height: number, side: number) => start + (dx * (height - y) + side * 50 * length) / dy;
  const ring: [number, number][] = [
    [0, 0],
    [9000, 0],
    [9000, 450],
    [at(450, 1), 450],
    [x + (50 * dy) / length, 3000 - (50 * dx) / length],
    [x - (50 * dy) / length, 3000 + (50 * dx) / length],
  ];
  if (y === 360) ring.push([at(720, -1), 720]);
  else ring.push([at(450, -1), 450], [5000, 450], [5000, 720]);
  ring.push([0, 720]);
  return ring;
}

function expectOutline(rings: EdgeLoop[], ring: [number, number][], i: number) {
  expect(rings).toHaveLength(1);
  const edges = rings[0]!;
  const expected = ring.map(([u, v]) => {
    let x = i >= 4 ? -u : u;
    let height = v;
    for (let turn = 0; turn < i % 4; turn++) [x, height] = [-height, x];
    return { x: x + (orientations[i] ? 10000 : 0), y: height };
  });
  if (i >= 4) expected.reverse();
  const first = edges.findIndex((e) => e.t === "line" && e.a.x === expected[0]!.x && e.a.y === expected[0]!.y);
  expect(first).toBeGreaterThanOrEqual(0);
  expect(edges).toHaveLength(expected.length);
  for (const [k, p] of expected.entries()) {
    const e = edges[(first + k) % edges.length]!;
    const q = expected[(k + 1) % expected.length]!;
    if (e.t !== "line") throw new Error("Unexpected arc in the outline of straight walls");
    expect(Math.hypot(e.a.x - p.x, e.a.y - p.y)).toBeLessThan(1e-6);
    expect(Math.hypot(e.b.x - q.x, e.b.y - q.y)).toBeLessThan(1e-6);
  }
}

it.each([
  [360, 6000],
  [225, 6000],
  [360, 8100],
])("closes the full outline when the oblique wall pairs at y=%i and ends at x=%i", (y, x) => {
  for (const pair of [step, reversedStep]) {
    for (const [i, transform] of orientations.entries()) {
      const body = pair + across(`(5000.01,${y}) (${x},3000)`);
      const r = compile(plan(placed(body, transform)));
      expect(r.errors).toEqual([]);
      if (y === 360) {
        expect(r.diagnostics).toEqual([]);
        if (!transform && x === 6000)
          expect(r.svg).toContain(
            "M 0,0 L 9000,0 L 9000,450 L 5087.57,450 L 6046.76,2982.29 L 5953.24,3017.71 L 5082.91,720 L 0,720 Z",
          );
      } else if (!transform) {
        expect(r.svg).toContain(
          "M 0,0 L 9000,0 L 9000,450 L 5134.24,450 L 6047.04,2983.05 L 5952.96,3016.95 L 5027.94,450 L 5000,450 L 5000,720 L 0,720 Z",
        );
      }
      for (const d of r.diagnostics) {
        expect(d.code).toBe("W_WALL_FACE_OVERRUN");
        const points = d.hints![0]!.match(/\([-\d.]+,[-\d.]+\)/g)!;
        expect(points).toHaveLength(1);
        expect(compile(plan(placed(body.replace("(5000.01,225)", points[0]!), transform))).diagnostics).toEqual([]);
      }
      const corners = wallCorners(r.scene!.walls!);
      expect(y === 360 ? corners?.[0]?.[pair === step ? "end" : "start"] : corners?.[1]?.start).toBeDefined();
      const rings = joinWallSet(structuredClone(r.scene!.walls!), [])!.result.outline;
      expectOutline(rings, obliqueOutline(y, x), i);
    }
  }
});

it.each([6000, 7640, 8100])("closes the full outline at the exact grid station towards x=%i", (x) => {
  const start = "(5000,360)";
  const end = `(${x},3000)`;
  for (const thick of [step, reversedStep]) {
    const reversedThin = thick.replace("left { (5000,0) (9000,0)", "right { (9000,0) (5000,0)");
    for (const pair of [thick, reversedThin]) {
      for (const run of [`${start} ${end}`, `${end} ${start}`]) {
        for (const [i, transform] of orientations.entries()) {
          const r = compile(plan("grid 5\n" + placed(pair + across(run), transform)));
          expect(r.diagnostics).toEqual([]);
          const rings = joinWallSet(structuredClone(r.scene!.walls!), [])!.result.outline;
          expectOutline(rings, obliqueOutline(360, x, 5000), i);
        }
      }
    }
  }
});

it("closes the shared face when separate oblique partitions meet both ends of the step", () => {
  const body = step + across("(5000,360) (7640,3000)") + across("(5000,225) (4000,-2775)");
  const ring = obliqueOutline(360, 7640, 5000);
  // The second axis runs one unit left for three up, crossing y=0 at x=4925.
  const offset = 50 / Math.sqrt(10);
  const reach = (50 * Math.sqrt(10)) / 3;
  ring.splice(
    1,
    0,
    [4925 - reach, 0],
    [4000 - 3 * offset, -2775 + offset],
    [4000 + 3 * offset, -2775 - offset],
    [4925 + reach, 0],
  );
  for (const [i, transform] of orientations.entries()) {
    const r = compile(plan(placed(body, transform)));
    expect(r.diagnostics).toEqual([]);
    const walls = structuredClone(r.scene!.walls!);
    const corners = wallCorners(walls);
    expect(corners?.[0]?.end).toBeDefined();
    expect(corners?.[1]?.start).toBeDefined();
    expectOutline(joinWallSet(walls, [])!.result.outline, ring, i);
  }
});

it("leaves unpaired oblique returns at their written station without a warning", () => {
  for (const [x, y] of [
    [5000.2, 500.65],
    [5000.5, 499.89],
  ] as const) {
    const body = step + across(`(${x},360) (6000,3000)`);
    expect(drawing(body)).toContain(`L 5000,${y} L 5000,720 L 0,720`);
    const walls = resolvePlan(plan(body)).ir!.walls;
    expect(wallCorners(walls)).toBeNull();
    expect(capReach(walls[0]!)(0)[1]).toBe(0);
  }
});

it("drops the step caps at a wholly open partition, including when rejoining a copied scene", () => {
  const rooms = `
room id=a at (-1000,-3000) size 6000x6000
room id=b at (5000,-3000) size 5000x6000
walls from rooms exterior 200 partition 100 { open between a and b }`;
  const src = plan(step + rooms);
  const r = compile(src);
  expect(r.diagnostics).toEqual([]);
  expect(r.svg).toContain("M 5050,0 L 9000,0 L 9000,450 L 5050,450 Z");
  const walls = resolvePlan(src).ir!.walls;
  expect(capReach(walls[0]!)(0)[1]).toBe(0);
  expect(capReach(walls[1]!)(0)[0]).toBe(0);
  const copied = joinWallSet(structuredClone(r.scene!.walls!), [])!.result.outline;
  expect(copied.map(loopArea)).toContain(3950 * 450);
  // A partial opening away from the station leaves a real transverse wall.
  const partial = resolvePlan(src.replace("and b }", "and b width 1000 }").replaceAll("-3000", "-1000"));
  expect(partial.diagnostics).toMatchObject([overrun310]);
  expect(capReach(partial.ir!.walls[0]!)(0)[1]).toBe(360);
});

it.each([false, true])("repairs the exposed end at both measured stations (reversed %s)", (reversed) => {
  const pair = reversed ? reversedStep : step;
  for (const transform of ["", "rotate 90", "mirror x"]) {
    for (const thickness of [100, 120]) {
      const src = plan(placed(pair + across(through, thickness), transform));
      const ds = compile(src).diagnostics;
      expect(ds.map((d) => d.code)).toEqual(["W_WALL_FACE_OVERRUN"]);
      expect(ds[0]!.message).toContain(360 - thickness / 2 + " mm beyond");
      const hint = ds[0]!.hints![0]!;
      expect(hint).toContain("both measured endpoints");
      expect(hint).toContain("thinner wall");
      expect(hint).toContain("id=thin");
      if (transform) expect(hint).toContain("component coordinates");
      const target = hint.match(/\([-\d.]+,[-\d.]+\)/g)!;
      expect(target).toEqual(["(4999.99,0)"]);
      const fixed = src.replaceAll("(5000,0)", target[0]!);
      expect(compile(fixed).diagnostics).toEqual([]);
    }
  }
});

it("checks the exposed width at equality and one millimetre past it", () => {
  expect(drawing(step.replace("450", "720") + across(through))).toContain("L 9000,720");
  expect(compile(plan(step + across(through, 720))).diagnostics).toEqual([]);
  expect(compile(plan(step + across(through, 718))).diagnostics).toMatchObject([
    { code: "W_WALL_FACE_OVERRUN", message: expect.stringContaining("1 mm beyond") },
  ]);
});

it("quotes an on-grid trim that clears a sloping end in either direction and local frame", () => {
  for (const transform of ["", "rotate 90", "mirror x"]) {
    for (const x of [7500, 7470]) {
      const before = `(${x},5000)`;
      for (const run of ["(-500,-5000) " + before, before + " (-500,-5000)"]) {
        const body = "wall partition thickness 660 face left { (7520,0) (7520,8000) }" + across(run, 200);
        const after = applyHint("grid 10\n" + placed(body, transform), before);
        for (const n of after.slice(1, -1).split(",")) expect(Number(n) / 10).toBe(Math.round(Number(n) / 10));
      }
    }
  }
});

it("allows for the thick cap when a sloping partition crosses the station", () => {
  const src = plan(step + across("(4999.8,360) (6000,3000)"));
  const ds = compile(src).diagnostics;
  expect(ds.map((d) => d.code)).toEqual(["W_WALL_FACE_OVERRUN"]);
  const target = ds[0]!.hints![0]!.match(/\([-\d.]+,[-\d.]+\)/g)!;
  expect(target).toHaveLength(1);
  expect(compile(src.replaceAll("(5000,0)", target[0]!)).diagnostics).toEqual([]);
});

it("uses the same grid edit for two placements of an imported wall on different floors", () => {
  const make = (end: string) =>
    plan("wall partition thickness 660 face left { (7520,0) (7520,8000) }" + across(end + " (-500,-5000)", 200));
  const src = plan(`grid 10
import "corner.arch" as part
level 0 { place part() as a at (12000,0) rotate 90 }
level 1 { place part() as b at (20000,0) mirror x }`);
  const run = (end: string) => compile(src, { world: makeVirtualWorld({ "corner.arch": make(end) }) });
  const ds = run("(7500,5000)").diagnostics;
  expect(ds.map((d) => [d.code, d.file])).toEqual([
    ["W_WALL_FACE_OVERRUN", "corner.arch"],
    ["W_WALL_FACE_OVERRUN", "corner.arch"],
  ]);
  for (const d of ds) {
    const point = d.hints![0]!.match(/\([-\d.]+,[-\d.]+\)/g)!;
    expect(point).toEqual(["(7450,4950)"]);
    expect(run(point[0]!).diagnostics).toEqual([]);
  }
});

it("does not warn for equality or a projection within coordinate precision at 8000.2", () => {
  for (const transform of orientations) {
    for (const t of [720, 719.999998, 719.999996]) {
      const body = (step + across(through, t)).replaceAll("5000", "8000.2");
      const ds = compile(plan(placed(body, transform))).diagnostics;
      expect(ds.map((d) => d.code)).toEqual(t === 719.999996 ? ["W_WALL_FACE_OVERRUN"] : []);
      if (t === 719.999996) {
        const target = ds[0]!.hints![0]!.match(/\([-\d.]+,[-\d.]+\)/g)!;
        expect(target).toHaveLength(1);
        expect(compile(plan(placed(body.replaceAll("(8000.2,0)", target[0]!), transform))).diagnostics).toEqual([]);
      }
    }
  }
});

it("moves the shared station one grid step and identifies the thinner run in either order", () => {
  for (const grid of [0.000001, 1, 2.5, 5]) {
    const src = plan(
      `grid ${grid}\n${step.split("\n").reverse().join("\n")}${across(through)}`.replace("id=thin ", "id=shorter "),
    );
    const ds = compile(src).diagnostics;
    expect(ds).toMatchObject([overrun310]);
    const hint = ds[0]!.hints![0]!;
    expect(hint).toContain("id=shorter");
    const target = hint.match(/\([-\d.]+,[-\d.]+\)/g)!;
    expect(target).toEqual([`(${5000 - (grid === 0.000001 ? 0.000002 : grid)},0)`]);
    expect(compile(src.replaceAll("(5000,0)", target[0]!)).diagnostics).toEqual([]);
  }
});

it("limits the mitre to its own placement when the thin wall comes first", () => {
  const pair = step.split("\n").reverse().join("\n").replace("left { (5000,0) (9000,0)", "right { (9000,0) (5000,0)");
  const src = plan(`component wing() { ${pair} }
place wing() as a at (0,0)
place wing() as b at (10000,0)
wall partition thickness 100 { (5000.01,360) (6000,3000) }`);
  const r = compile(src);
  expect(r.diagnostics).toEqual([]);
  const rings = joinWallSet(JSON.parse(JSON.stringify(r.scene!.walls!)), [])!.result.outline;
  expect(rings).toHaveLength(2);
  expect(rings.map(loopArea)).toContain(5000 * 720 + 4000 * 450);
  expect(rings.flat().some((e) => e.t === "line" && e.a.x === 0 && e.a.y === 0 && e.b.x === 9000 && e.b.y === 0)).toBe(
    true,
  );
});

it("identifies an unnamed thinner continuation by width without quoting an arbitrary binding", () => {
  for (const name of ["", "id=" + "x".repeat(60000) + " "]) {
    const src = plan(step.replace("id=thin ", name) + across(through));
    const ds = compile(src).diagnostics;
    expect(ds).toMatchObject([overrun310]);
    const hint = ds[0]!.hints![0]!;
    expect(hint).toContain("thinner wall (450 mm)");
    expect(hint.length).toBeLessThan(200);
    const target = hint.match(/\([-\d.]+,[-\d.]+\)/g)!;
    expect(target).toEqual(["(4999.99,0)"]);
    expect(compile(src.replaceAll("(5000,0)", target[0]!)).diagnostics).toEqual([]);
  }
});
