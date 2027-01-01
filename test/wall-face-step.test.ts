/** The written station of a flush thickness change, from the end faces through drawing and room selection. */
import { expect, it } from "vitest";
import { loopArea } from "../src/geometry/band.js";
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

it("keeps transverse junctions at the same station", () => {
  for (const [run, edge] of [
    ["(5000,360) (5000,3000)", "L 5050,450 L 5050,3000 L 4950,3000 L 4950,720"],
    ["(5000,-3000) (5000,3000)", "L 5360,450 L 5360,720 L 5050,720"],
    ["(5000,360) (6000,3000)", "L 5087.56,450 L 6046.76,2982.29 L 5953.24,3017.71 L 5082.9,720"],
  ] as const)
    expect(drawing(step + `\nwall partition thickness 100 { ${run} }`)).toContain(edge);
});

function applyHint(body: string, before: string, expected: string) {
  const src = plan(body);
  const ds = compile(src).diagnostics;
  expect(ds.map((d) => d.code)).toEqual(["W_WALL_FACE_OVERRUN"]);
  const hint = ds[0]!.hints![0]!;
  const after = hint.match(/\([-\d.]+,[-\d.]+\)/)?.[0];
  expect(after).toBe(expected);
  expect(src.split(before)).toHaveLength(2);
  expect(compile(src.replace(before, after!)).diagnostics).toEqual([]);
}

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
