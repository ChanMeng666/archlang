import { describe, expect, it, vi } from "vitest";
import { adaptPlan, buildMesh, drawView, type Mesh3D, type MeshNode, validateScene3D } from "../src/index.js";
import * as slab from "../src/mesh/slab.js";
import * as flatRoof from "../src/mesh/flat-roof.js";
import { roofPlan, roofPlanLooks } from "../src/roofplan/plan.js";
import { overlapArea } from "../src/scene3d/overlap.js";
import type { Assumption } from "../src/scene3d/types.js";
import { roofJoints } from "../src/walls/roof-joints.js";
import { MAX_SLAB_CUT_WORK, SlabCuts } from "../src/mesh/slab-cuts.js";
import { checkShells, openEdges } from "../src/node.js";
import { attic, house as storeyHouse, inset, orientations, strip, wing } from "./attic-plans.js";
import { outlined, outlines } from "./outline-plans.js";
import { area, facing, inside } from "./probe.js";

function built(src: string) {
  const r = adaptPlan(src);
  if (!r.ok) throw new Error(r.refusal.message);
  expect(validateScene3D(r.scene)).toEqual([]);
  const mesh = buildMesh(r.scene);
  expect(checkShells(mesh).failures).toEqual([]);
  return { mesh, scene: r.scene, warnings: r.warnings };
}

function node(mesh: Mesh3D, key: string): MeshNode {
  const n = mesh.nodes.find((n) => n.key === key);
  if (!n) throw new Error(key);
  return n;
}

// Plan area from the upward triangles of each shell, in mm².
const areas = (n: MeshNode) =>
  n.shells.map((s) => facing(s, true).reduce((sum, f) => sum + area(f.plan), 0) / 1e6).sort((a, b) => a - b);
const plain = orientations[0][1];
const flat = (src: string) => node(built(src).mesh, "L1/roof:roof");

// On the third storey's 1500 mm walls the slab is 4070 to 4220 mm up, whatever the 2100 mm chimney reaches.
describe("the assumed slab stays over walls keeping storey height", () => {
  // Explicit heights even when numerically equal to the storey's: a plane
  // still takes the slab away there, unlike the unwritten controls below.
  const writtenWing = wing.replace("wg exterior thickness 400", "wg exterior thickness 400 height 1500");
  const house = (roofs: string) => storeyHouse(roofs).replace("thickness 200", "thickness 200 height 2600");

  for (const [name, turn] of orientations)
    it(`both full-height returns stay covered to their ends, ${name}`, () => {
      const roof = node(built(attic(turn, wing)).mesh, "L3/roof:roof");
      // Both 400 mm returns now reach y = +200, 800 beyond the eave.
      expect(areas(roof)).toEqual([5400 * 400 + 2 * 4000 * 400]);
      const hit = (x: number, y: number) => {
        const [u, v] = turn(x, y);
        return roof.shells.some((s) => inside(s, [u * 1000, 4_100_000, v * 1000]));
      };
      for (const x of [4000, 9000]) {
        expect(hit(x, 199)).toBe(true);
        expect(hit(x, 201)).toBe(false);
      }
      expect(hit(0, 3500)).toBe(false);
      expect(hit(9000, 3500)).toBe(false);
      expect(hit(2500, 4500)).toBe(false);
      expect(hit(6500, 0)).toBe(false);
    });

  it("a porch lapping the wall by 100 mm leaves the whole slab unchanged", () => {
    const porch = "roof polygon (3000,6000) (5000,6000) (5000,7600) (3000,7600) rise up pitch 10 eaves 2400";
    const { mesh } = built(storeyHouse(porch));
    const roof = node(mesh, "L1/roof:roof");
    expect(roof.shells).toEqual(flat(storeyHouse("")).shells);
    expect(areas(roof)).toEqual([10200 * 6200]);
    expect(mesh.assumptions.filter((a) => a.rule === "roof-default-footprint")).toMatchObject([
      { value: "wall footprint" },
    ]);
  });

  it("the same strip over a room keeps the wall bands only as far as its slopes stay in the slab", () => {
    // The slopes come up through the slab's top 150 / tan 30° = 259.8 mm in from either eave. Past that a band of
    // slab on the wall would stand in them (card RM9.574; before, the two 200 mm bands went right across, and the
    // slab was one piece of 10200 × 6200 - 2000 × 5800).
    const lips = 2 * 200 * (150 / Math.tan(Math.PI / 6));
    const [left, right, ...more] = areas(flat(storeyHouse(strip)));
    expect(more).toEqual([]);
    expect(left).toBeCloseTo(3100 * 6200 + lips, -2);
    expect(right).toBeCloseTo(5100 * 6200 + lips, -2);
  });

  it("two holes touching at a corner leave a closed slab", () => {
    const a = "roof polygon (1000,1000) (3000,1000) (3000,3000) (1000,3000) ridge x pitch 30";
    const b = "roof polygon (3000,3000) (5000,3000) (5000,5000) (3000,5000) ridge y pitch 30";
    const roof = flat(storeyHouse(a + "\n" + b));
    expect(areas(roof)).toEqual([10200 * 6200 - 2 * 2000 * 2000]);
    expect(roof.shells.map(openEdges)).toEqual([0]);
  });

  it("ledgers the whole omitted footprint when the default roof cut fails", () => {
    // The cut of the whole outline, by its area: other cuts are made before it (card RM9.574).
    const cut = slab.cutUnder;
    const fault = vi
      .spyOn(slab, "cutUnder")
      .mockImplementation((poly, region, mode) =>
        mode === "roof" && slab.planArea([poly]) === 10200 * 6200 * 1e6 ? null : cut(poly, region, mode),
      );
    try {
      const { mesh } = built(storeyHouse(inset));
      expect(mesh.nodes.some((n) => n.key === "L1/roof:roof")).toBe(false);
      expect(mesh.assumptions.filter((a) => a.rule === "roof-default-cut-unresolved")).toMatchObject([
        { field: "omitted_mm2", value: 10200 * 6200 },
      ]);
      expect(mesh.assumptions.some((a) => a.rule === "roof-default-footprint")).toBe(false);
      expect(mesh.assumptions.some((a) => a.rule === "roof-flat-150")).toBe(false);
    } finally {
      fault.mockRestore();
    }
  });

  it("records an inconclusive room cut separately from a known gap", () => {
    const cut = slab.cutUnder;
    const fault = vi
      .spyOn(slab, "cutUnder")
      .mockImplementation((poly, region, mode) =>
        mode === "roof" && slab.planArea([poly]) === 10000 * 6000 * 1e6 ? null : cut(poly, region, mode),
      );
    try {
      const d = drawView(storeyHouse(inset), { kind: "elevation", side: "left" });
      if (!d.ok) throw new Error(d.refusal.message);
      expect(d.assumptions.filter((a) => a.rule === "section-room-roof-cut-unresolved")).toMatchObject([
        { value: { unresolved: "hall" } },
      ]);
      expect(d.assumptions.some((a) => a.rule === "section-no-roof-written")).toBe(false);
    } finally {
      fault.mockRestore();
    }
  });

  it("trims a half-millimetre return from a wide slab and keeps a full millimetre", () => {
    const run = (d: number) =>
      house(
        `roof polygon (${-100 + d},${-100 + d}) (2000,${-100 + d}) (2000,6500) (${-100 + d},6500) ridge y pitch 30`,
      );
    const { mesh } = built(run(0.5));
    expect(areas(node(mesh, "L1/roof:roof"))).toEqual([8100 * 6200]);
    const lost = mesh.assumptions.filter((a) => a.rule === "roof-default-sliver");
    expect(lost.reduce((n, a) => n + Number(a.value), 0)).toBe(0.5 * (2100 + 6200 - 0.5));
    expect(areas(flat(run(1)))).toEqual([8100 * 6200 + 2100 + 6200 - 1]);
  });

  it("charges both rims before comparing a thin ring's edges", () => {
    const outer = slab.rectPolygon([0, 0, 1000000, 1000000]).outer;
    const inner = slab.rectPolygon([500, 500, 999500, 999500]).outer.reverse();
    const cuts = new SlabCuts();
    const omit = vi.fn();
    const charge = vi.spyOn(cuts, "charge").mockImplementation((n) => n !== (outer.length + inner.length) ** 2);
    expect(flatRoof.wideParts({ outer, holes: [inner] }, cuts, omit)).toBeNull();
    expect(charge).toHaveBeenLastCalledWith(64);
    expect(omit).not.toHaveBeenCalled();
  });

  it("applies the same limit across the hole of a thin ring", () => {
    const run = (d: number) =>
      house(`
      wall id=other exterior thickness 200 { (11000,0) (25000,0) (25000,6000) (11000,6000) close }
      roof polygon (${-100 + d},${-100 + d}) (${10100 - d},${-100 + d}) (${10100 - d},${6100 - d}) (${-100 + d},${6100 - d}) ridge y pitch 30`);
    const other = 14200 * 6200;
    expect(areas(flat(run(0.5)))).toEqual([other]);
    expect(areas(flat(run(1)))).toEqual([10200 * 6200 - 10198 * 6198, other]);
  });

  it("omits a long half-millimetre strip but keeps a whole millimetre", () => {
    const run = (x: number) => house(strip.replaceAll("(3000,", `(${x},`).replaceAll("(5000,", "(2000,"));
    const { mesh } = built(run(-99.5));
    expect(areas(node(mesh, "L1/roof:roof"))).toEqual([8100 * 6200]);
    expect(mesh.assumptions.filter((a) => a.rule === "roof-default-sliver")).toMatchObject([
      { field: "omitted_mm2", value: 3100 },
    ]);
    expect(areas(flat(run(-99)))).toEqual([6200, 8100 * 6200]);
  });

  for (const [name, turn] of orientations)
    it(`a carried gable trims returns with a written height, ${name}`, () => {
      const { mesh } = built(attic(turn, writtenWing));
      const roof = node(mesh, "L3/roof:roof");
      // The gable's edge is y = -200 - 400. The 5400 × 400 end and two
      // (-600 + 3800) × 400 returns remain. Neither gable wall nor flue gets a lid.
      expect(areas(roof)).toEqual([5400 * 400 + 2 * 3200 * 400]);
      const hit = (x: number, y: number) => {
        const [u, v] = turn(x, y);
        return roof.shells.some((s) => inside(s, [u * 1000, 4_100_000, v * 1000]));
      };
      expect(hit(4000, -601)).toBe(true);
      expect(hit(4000, -599)).toBe(false);
      expect(hit(0, 3500)).toBe(false);
      expect(hit(9000, 3500)).toBe(false);
      expect(hit(2500, 4500)).toBe(false);
      expect(mesh.assumptions.filter((a) => a.rule === "roof-default-footprint")).toMatchObject([
        { id: "L3", value: "wall footprint outside declared planes plus walls keeping storey height" },
      ]);
    });

  it("a taller chimney clear of the planes goes through, one as high as the walls keeps its lid", () => {
    // The roof lies on the 1500 mm walls (RM9.417), no longer on the chimney's 2100.
    const src = attic(plain, writtenWing.replaceAll("4300", "-3000").replaceAll("4800", "-2500"));
    const lid = (roof: MeshNode) => roof.shells.some((s) => inside(s, [2_500_000, 4_100_000, -2_750_000]));
    const through = node(built(src).mesh, "L3/roof:roof");
    expect(areas(through)).toEqual([4_720_000]);
    expect(lid(through)).toBe(false);
    // A 600 × 500 centreline ring and 60 mm on each side.
    const level = node(built(src.replace("height 2100", "height 1500")).mesh, "L3/roof:roof");
    expect(areas(level)).toEqual([720 * 620, 4_720_000]);
    expect(lid(level)).toBe(true);
  });

  it("an overhanging strip splits the slab and an outline without planes takes nothing away", () => {
    const outline = "roof polygon (7000,1000) (8000,1000) (8000,2000) (7000,2000)";
    for (const src of [strip, strip + "\n" + outline, strip + "\n" + strip]) {
      // Outer wall faces at -100 and 10100, roof from 3000 to 5000, depth 6000 + 200.
      expect(areas(flat(house(src)))).toEqual([3100 * 6200, 5100 * 6200]);
    }
  });

  it("a roof inside the footprint cuts a hole", () => {
    const roof = flat(storeyHouse(inset));
    expect(areas(roof)).toEqual([10200 * 6200 - 2000 * 4000]);
    expect(roof.shells.some((s) => inside(s, [4_000_000, 2_650_000, 3_000_000]))).toBe(false);
  });

  it("ledgers a 0.01 × 6200 mm sliver and keeps the right side", () => {
    const { mesh } = built(house(strip.replaceAll("(3000,", "(-99.99,").replaceAll("(5000,", "(2000,")));
    expect(areas(node(mesh, "L1/roof:roof"))).toEqual([8100 * 6200]);
    expect(mesh.assumptions.filter((a) => a.rule === "roof-default-sliver")).toMatchObject([
      { field: "omitted_mm2", value: 62 },
    ]);
  });

  it("two overlapping roofs cover the house together", () => {
    const { mesh } = built(
      storeyHouse(strip.replaceAll("(3000,", "(-500,") + "\n" + strip.replaceAll("(5000,", "(10500,")),
    );
    expect(mesh.nodes.filter((n) => n.kind === "roof" && n.extras.form === "flat")).toEqual([]);
    expect(mesh.assumptions.filter((a) => a.rule === "roof-default-footprint" || a.rule === "roof-flat-150")).toEqual(
      [],
    );
  });

  for (const ask of [
    { kind: "section", at: "A" },
    { kind: "elevation", side: "left" },
  ] as const)
    it(`${ask.kind} distinguishes the assumed slab from the open room between the returns`, () => {
      const src = attic(plain, wing).replace("north up", "north up\nsection A (4500,-6000)->(4500,9000) look east");
      const d = drawView(src, ask);
      if (!d.ok) throw new Error(d.refusal.message);
      expect(d.notes.map((n) => n.en)).toContain(
        "The flat roof is assumed outside declared planes and over walls that keep the top storey's height.",
      );
      expect(d.assumptions.filter((a) => a.rule === "section-no-roof-written")).toMatchObject([
        { value: { none_over: ["extra"] } },
      ]);
    });
});

const gables = `
  wall id=gw exterior thickness 400 { (0,0) (0,7000) }
  wall id=ge exterior thickness 400 { (9000,0) (9000,7000) }
`;
const south = "wall id=s exterior thickness 400 { (0,7000) (9000,7000) }\n";
const chimney = "wall id=ch partition thickness 120 height 2100 { (4200,7000) (4200,6400) (4800,6400) (4800,7000) }";

describe("wall joints after the roof cut", () => {
  for (const [name, turn] of orientations)
    it(`the chimney stands just as it does without the south wall, ${name}`, () => {
      const { mesh, warnings } = built(attic(turn, gables + south + chimney));
      const control = built(attic(turn, gables + chimney));
      // At y 6800, even the inner face is 1250 + 400 - 150 - 2570 below the floor.
      expect(mesh.nodes.some((n) => n.key === "L3/wall:s")).toBe(false);
      const ch = node(mesh, "L3/wall:ch");
      expect(ch.shells).toEqual(node(control.mesh, "L3/wall:ch").shells);
      // 720 × 720 outside, less the 480 × 600 open centre. The open ends
      // project 60 mm beyond y 7000. The opposite face is at 6400 - 60.
      expect(areas(ch)).toEqual([720 * 720 - 480 * 600]);
      const [u, v] = turn(0, 1);
      const ys = ch.shells.flatMap((s) =>
        s.positions.flatMap((x, i, p) => (i % 3 === 0 ? [(u * x + v * (p[i + 2] as number)) / 1000] : [])),
      );
      expect([Math.min(...ys), Math.max(...ys)]).toEqual([6340, 7060]);
      expect(warnings).toEqual([]);
    });

  for (const [name, turn] of orientations)
    it(`the original wall decides which side of half coverage it stands on, ${name}`, () => {
      // x = -200 to 19300, covered up to 9600: 9800 of 19500 mm.
      // Giving up 2 × 120 × 260 to the flue takes the share below half.
      const run = south.replace("9000", "19300");
      const cut = built(attic(turn, run + chimney));
      expect(areas(node(cut.mesh, "L3/wall:s"))).toEqual([(19300 - 9600) * 400]);
      // Conversely a thicker crossing owns 600 × 400, so the original
      // share is 9200 of 18900. Regaining it must not shorten the wall.
      const cross = "wall id=c exterior thickness 600 { (4500,6300) (4500,7600) }";
      const full = built(attic(turn, run + cross));
      expect(areas(node(full.mesh, "L3/wall:s"))).toEqual([19500 * 400]);
      expect(full.mesh.nodes.some((n) => n.key === "L3/wall:c")).toBe(false);
      for (const { scene, mesh } of [cut, full]) {
        expect(buildMesh(JSON.parse(JSON.stringify(scene)))).toEqual(mesh);
        // A returned joint belongs to exactly one wall, even in the
        // Scene3D footprint and body before zero-height solids disappear.
        const walls = scene.levels[1]!.walls;
        for (const field of ["footprint", "body"] as const) {
          const released = walls.find((w) => w.id === (mesh === cut.mesh ? "s" : "c"))!;
          const original = mesh === cut.mesh ? 19500 * 400 : 600 * 1300;
          const returned = mesh === cut.mesh ? 2 * 260 * 120 : 600 * 400;
          expect(slab.planArea(released[field]) / 1e6).toBe(original - returned);
        }
      }
    });

  const third = "wall id=t exterior thickness 600 height 2100 { (3900,7000) (4100,7000) }";
  const bowed = (radius: number, mirrored = false) =>
    south.replace("(9000,7000)", `arc (9000,7000) radius ${radius} ${mirrored ? "cw" : "ccw"}`);
  for (const [name, turn] of orientations) {
    // Reflect the sweep too. Reflecting the endpoints alone bows the wall the other way.
    const mirror = name === "mirrored";
    for (const reverse of [false, true]) {
      const sweep = reverse ? "reversed" : "original";
      it(`keeps the independent release on a curved wall, ${name}, ${sweep} bow`, () => {
        const { mesh, scene } = built(attic(turn, gables + bowed(100000, mirror !== reverse) + chimney + third));
        // The third wall reaches x 4400 and y 6700. It owns 360 mm of one leg.
        expect(areas(node(mesh, "L3/wall:ch"))).toEqual([230400 - 360 * 120]);
        const walls = scene.levels[1]!.walls;
        for (const key of ["body", "footprint"] as const) {
          const taken = walls.find((w) => w.id === "ch")![key];
          for (const p of walls.find((w) => w.id === "s")![key])
            for (const q of taken) expect(overlapArea(p, q)).toBeLessThan(1);
        }
        expect(buildMesh(JSON.parse(JSON.stringify(scene)))).toEqual(mesh);
      });

      it(`removes tiny pieces under the slope without removing the flue, ${name}, ${sweep} bow`, () => {
        const { mesh } = built(attic(turn, gables + bowed(1000000, mirror !== reverse) + chimney + third));
        expect(mesh.nodes.some((n) => n.key === "L3/wall:s")).toBe(false);
        expect(areas(node(mesh, "L3/wall:ch"))).toEqual([187200]);
      });
    }
    it(`charges the low wall for only the one leg it owns, ${name}`, () => {
      const { warnings } = built(attic(turn, gables + south + chimney + third, 2420));
      expect(warnings).toMatchObject([{ owner: { id: "s", height: 100 }, notched: { id: "ch" }, lostMm2: 120 * 100 }]);
    });

    it(`carries the extended partition into the roof plan, ${name}`, () => {
      const wall = "wall id=gone partition thickness 120 height 2100 { (0,6400) (1060,6400) }";
      const { scene } = built(attic(turn, gables + wall));
      const plan = roofPlan(scene);
      if (!("wallTops" in plan)) throw new Error(JSON.stringify(plan));
      expect(plan.wallTops).toHaveLength(4);
      expect(plan.lines).toHaveLength(7);
      expect(plan.looks).toBe(10950);
      expect(roofPlanLooks(scene)).toBe(plan.looks);
      const corners = [
        [-60, 6340],
        [1060, 6340],
        [1060, 6460],
        [-60, 6460],
      ].map(([x, y]) => turn(x!, y!).map((n) => n * 1000));
      expect(plan.wallTops.map((t) => t.a)).toEqual(expect.arrayContaining(corners));
    });
  }

  it("ledgers the failed donor while retaining the other release", () => {
    const { mesh } = built(attic(plain, gables + bowed(100000) + chimney + third));
    expect(mesh.assumptions.filter((a) => a.rule === "roof-joint-cut-unresolved")).toMatchObject([
      { id: "s", value: { recipient: "t", retained: "plan ownership" } },
    ]);
    expect(areas(node(mesh, "L3/wall:ch"))).toEqual([187200]);
  });

  it("keeps the plan join if the allowance runs out after the footprint cut", () => {
    const walls = gables + south + chimney;
    const result = adaptPlan(attic(plain, walls));
    if (!result.ok) throw new Error(result.refusal.message);
    const levels = result.scene.levels;
    // Put back the uncut plan walls so a partial write would be visible.
    const uncut = built(attic(plain, walls, 2620)).scene.levels[1]!.walls;
    expect(levels[1]!.walls).not.toEqual(uncut);
    levels[1]!.walls = uncut;
    const before = structuredClone(levels);
    const cuts = new SlabCuts();
    // Enough for the footprint, short of the body. Neither can be committed alone.
    cuts.charge(MAX_SLAB_CUT_WORK - 4_500);
    const cut = vi.spyOn(cuts, "cut");
    const ledger: Assumption[] = [];
    expect(roofJoints(levels[1]!, levels, result.storeys[1]!.ir.walls, 1, ledger, cuts)).toBeUndefined();
    expect(cut.mock.results.map((r) => r.value)).toEqual([expect.objectContaining({ under: expect.any(Array) }), null]);
    expect(cuts.refused).toBeGreaterThan(0);
    expect(levels).toEqual(before);
    expect(ledger).toMatchObject([{ rule: "roof-joint-cut-unresolved", value: "joint check exceeds geometry budget" }]);
  });

  for (const run of [south, south.replace("(0,7000)", "(0,7000) arc (4500,7000) radius 50000")])
    it(`a third owner cannot make a zero-height ${run.includes("arc") ? "curved" : "straight"} wall warn`, () => {
      const { mesh, warnings } = built(attic(plain, gables + run + chimney + "\n" + third));
      expect(mesh.nodes.some((n) => n.key === "L3/wall:s")).toBe(false);
      expect(areas(node(mesh, "L3/wall:t"))).toEqual([800 * 600]);
      expect(warnings).toEqual([]);
    });

  it("retains the entire plan join and reports it if the new join fails", () => {
    const src = attic(plain, gables + south + chimney);
    const before = built(attic(plain, gables + south + chimney, 2620));
    const cut = vi.spyOn(slab, "cutUnder").mockReturnValueOnce(null);
    try {
      const { mesh, scene } = built(src);
      expect(scene.levels[1]!.walls).toEqual(before.scene.levels[1]!.walls);
      expect(mesh.assumptions.filter((a) => a.rule === "roof-joint-cut-unresolved")).toMatchObject([
        { id: "ch", value: "plan ownership retained" },
      ]);
    } finally {
      cut.mockRestore();
    }
  });

  it("even a low wall keeps both joints where it stands", () => {
    const { mesh, warnings } = built(attic(plain, gables + south + chimney, 2620));
    // At 45 degrees the underside is 2620 + (7200 - y) - 150 - 2570.
    // From 300 at y 6800 down to 40 at 7060, both 120 mm legs lose 260.
    expect(node(mesh, "L3/wall:s").extras.top_high_mm).toBe(300);
    expect(areas(node(mesh, "L3/wall:ch"))).toEqual([230400 - 2 * 260 * 120]);
    expect(warnings).toMatchObject([
      { code: "W3D_MIXED_HEIGHT_JOINT", owner: { id: "s", height: 300 }, notched: { id: "ch" }, lostMm2: 62400 },
    ]);
  });

  it("a single joint straddling the floor contour loses only its standing strip", () => {
    const { mesh, warnings } = built(attic(plain, gables + south + chimney, 2420));
    // Zero at y = 7200 - (2570 + 150 - 2420) = 6900. Only 100 mm of
    // each leg is taken. Beyond it each has a separate 160 × 120 return.
    expect(areas(node(mesh, "L3/wall:ch"))).toEqual([160 * 120, 160 * 120, 168000]);
    expect(warnings).toMatchObject([{ owner: { id: "s", height: 100 }, lostMm2: 2 * 100 * 120 }]);
  });

  it("a gable keeps its nearer joint and gives up the one beyond the slope", () => {
    const { mesh, warnings } = built(
      attic(
        plain,
        gables +
          `
      wall id=live partition thickness 120 height 2100 { (0,4500) (1060,4500) }
      wall id=gone partition thickness 120 height 2100 { (0,6400) (1060,6400) }
    `,
      ),
    );
    // Zero at 7200 - (2570 + 150 - 1250) = 5730. The gable's inner
    // face is x 200. The end in the gable reaches x -60, the free one stops at x 1060.
    expect(areas(node(mesh, "L3/wall:live"))).toEqual([(1060 - 200) * 120]);
    expect(areas(node(mesh, "L3/wall:gone"))).toEqual([(1060 + 60) * 120]);
    expect(warnings).toMatchObject([{ owner: { id: "gw" }, notched: { id: "live" }, lostMm2: 260 * 120 }]);
  });
});

describe("local roof probes in a row of houses (RM9.499)", () => {
  const rowOf = (n: number, stairs: boolean) => {
    const houses = Array.from({ length: n }, (_, i) => {
      const x = 6000 * i;
      const inside = stairs
        ? `stair id=s${i} at (${x + 150},1100) size 900x3300 dir up width 900`
        : Array.from(
            { length: 6 },
            (_, k) => `door id=d${i}_${k} at (${x},${600 + k * 1150}) width 800 wall p${i}`,
          ).join("\n");
      return `wall id=p${i} partition thickness 300 { (${x},0) (${x},7000) }
      roof polygon (${x - 500},-500) (${x + 5500},-500) (${x + 5500},7500) (${x - 500},7500) ridge ${stairs ? "y" : "x"} pitch 30 eaves 1300
      ${inside}`;
    });
    return `plan "Row" { units mm height 2600\n${houses.join("\n")}\n}`;
  };
  // Move the last unit back onto the first. Compare every triangle and height with a single unit.
  const local = (mesh: Mesh3D, key: string, i: number) =>
    node(mesh, key).shells.map((s) => ({
      ...s,
      positions: s.positions.map((v, k) => (k % 3 === 0 ? v - 6_000_000 * i : v)),
    }));

  it("keeps the last rail where the treads rise past the party wall under 62 gables", () => {
    const { mesh } = built(rowOf(62, true));
    expect(mesh.nodes.filter((n) => n.part === "rail")).toHaveLength(62);
    expect(local(mesh, "L1/stair:s61:rail", 61)).toEqual(node(built(rowOf(1, true)).mesh, "L1/stair:s0:rail").shells);
    expect(mesh.assumptions.find((a) => a.id === "s61" && a.rule === "stair-balustrade-past-wall")?.value).toEqual([
      [1925, 3300],
    ]);
    expect(mesh.assumptions.filter((a) => a.rule.endsWith("-unresolved"))).toEqual([]);
  }, 30_000);

  it("omits unmeasured sloping trim instead of using the highest point of its wall", () => {
    const pay = SlabCuts.prototype.charge;
    const meter = vi.spyOn(SlabCuts.prototype, "charge").mockImplementation(function (this: SlabCuts, n) {
      // Four corners of trim and eight on the gable. Refuse only the first such probe.
      if (n === (4 + 8) ** 2 && !this.refused) {
        this.refused++;
        return false;
      }
      return pay.call(this, n);
    });
    try {
      const { mesh } = built(rowOf(1, false));
      expect(mesh.assumptions.filter((a) => a.rule === "trim-top-unresolved").map((a) => a.id)).toEqual(["d0_0"]);
      expect(mesh.nodes.some((n) => n.key === "L1/door:d0_0:casing")).toBe(false);
      expect(node(mesh, "L1/door:d0_1:casing")).toBeDefined();
    } finally {
      meter.mockRestore();
    }
  });

  it("keeps all six casings under the local slope at the end of 81 gables", () => {
    const { mesh } = built(rowOf(81, false));
    const single = built(rowOf(1, false)).mesh;
    expect(mesh.nodes.filter((n) => n.part === "casing")).toHaveLength(486);
    for (let k = 0; k < 6; k++)
      expect(local(mesh, `L1/door:d80_${k}:casing`, 80)).toEqual(node(single, `L1/door:d0_${k}:casing`).shells);
    expect(mesh.assumptions.filter((a) => a.rule.endsWith("-unresolved"))).toEqual([]);
  }, 30_000);
});

describe("rooms beside a roof over part of a storey (card RM9.471)", () => {
  /** An 8 × 6 m house under its own gable, 48 of 64 m² of the storey, and what is built on to it. */
  const beside = (rest: string, roof = "roof overhang 400 wall main ridge x pitch 35 eaves 2600", floors = HALL) =>
    `plan "Beside" { units mm
      level 1 "Ground" height 2600 {
        wall id=main exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
        ${floors}
        ${rest}
        ${roof}
      }
    }`;
  const HALL = "room id=hall at (0,0) size 8000x6000";
  const ANNEXE = `wall id=annex exterior thickness 200 { (8000,1000) (12000,1000) (12000,5000) (8000,5000) }
    room id=store at (8000,1000) size 4000x4000`;
  const flatOf = (mesh: Mesh3D) => mesh.nodes.find((n) => n.key === "L1/roof:roof");
  const over = (mesh: Mesh3D, x: number, y: number) =>
    flatOf(mesh)?.shells.some((s) => inside(s, [x * 1000, 2_700_000, y * 1000])) ?? false;

  for (const [name, source, kept] of [
    ["default", storeyHouse(inset), [10200 * 6200 - 2000 * 4000]],
    ["beside", beside(ANNEXE), [3500 * 4000, 1_280_000]],
  ] as const)
    it(`keeps the cut ${name} slab when checking its width runs out of work`, () => {
      const control = node(built(source).mesh, "L1/roof:roof");
      const width = flatRoof.wideParts;
      const deny = vi.spyOn(flatRoof, "wideParts").mockImplementation((p, cuts, omit) => {
        // Refuse the width reservation alone. The main cut already succeeded.
        const pay = cuts.charge.bind(cuts);
        const charge = vi.spyOn(cuts, "charge").mockImplementationOnce(() => pay(MAX_SLAB_CUT_WORK + 1));
        try {
          return width(p, cuts, omit);
        } finally {
          charge.mockRestore();
        }
      });
      try {
        const { mesh } = built(source);
        expect(node(mesh, "L1/roof:roof").shells).toEqual(control.shells);
        expect(mesh.assumptions.filter((a) => a.rule === "roof-default-cut-unresolved")).toMatchObject(
          kept.map((value) => ({ field: "uncut_mm2", value })),
        );
      } finally {
        deny.mockRestore();
      }
    });

  it("an annexe the main roof does not cover keeps its flat roof up to the eaves, and the sheet says so", () => {
    for (const roof of [
      undefined,
      "roof polygon (-500,-500) (8500,-500) (8500,6500) (-500,6500) ridge x pitch 35 eaves 2250",
    ]) {
      const { mesh } = built(beside(ANNEXE, roof));
      expect(over(mesh, 10_000, 3000)).toBe(true);
      // Its outer wall's far face, and the edge of the gable's outline, 400 out from the wall's face at 8100.
      expect(over(mesh, 12_099, 3000)).toBe(true);
      expect(over(mesh, 8501, 3000)).toBe(true);
      expect(over(mesh, 8499, 3000)).toBe(false);
      expect(over(mesh, 4000, 3000)).toBe(false);
      const row = mesh.assumptions.filter((a) => a.rule === "roof-default-footprint");
      expect(row.map((a) => a.value)).toEqual(["rooms mostly outside declared planes and exposed wall footprint"]);
    }
    const drawn = drawView(beside(ANNEXE), { kind: "elevation", side: "south" });
    if (!drawn.ok) throw new Error(drawn.refusal.message);
    const notes = drawn.notes.map((n) => n.en).join(" ");
    expect(notes).toContain("the declared roofs cover less than half of");
    expect(notes).not.toMatch(/store.*no roof/i);
  });

  it("keeps the annexe walls when the room stops short of their inner faces (RM9.499)", () => {
    for (const gap of [10, 2, 99, 100]) {
      const width = 3800 - 2 * gap;
      const source = ANNEXE.replace(
        "(8000,1000) size 4000x4000",
        `(${8100 + gap},${1100 + gap}) size ${width}x${width}`,
      );
      const { mesh } = built(beside(source));
      // The same 201 mm strip as a room drawn right to the inner face.
      expect(over(mesh, 12_060 - gap, 3000), String(gap)).toBe(true);
      expect(over(mesh, 10_000, 940 + gap)).toBe(true);
      expect(over(mesh, 10_000, 5060 - gap)).toBe(true);
      expect(over(mesh, 12_102 - gap, 3000)).toBe(false);
    }
  });

  for (const thickness of [200, 100])
    for (const first of ["store", "shed"])
      it(`keeps both back-to-back annexes roofed with ${thickness} mm walls and ${first} first (RM9.499)`, () => {
        const x = 12_100 + thickness / 2;
        const wall = `wall id=b exterior thickness ${thickness} { (${x},1000) (${x + 4000},1000) (${x + 4000},5000) (${x},5000) close }`;
        const shed = `room id=shed at (${x},1000) size 4000x4000`;
        const rest = `${ANNEXE}\n${wall}`;
        const { mesh } = built(beside(first === "store" ? `${rest}\n${shed}` : `${shed}\n${rest}`));
        const d = thickness / 4;
        expect([
          over(mesh, x + 4000 + d, 3000),
          over(mesh, 14_000, 1000 - d),
          over(mesh, x - d, 3000),
          over(mesh, 12_050, 3000),
        ]).toEqual([true, true, true, true]);
      });

  const FAR = [
    [12_099, 3000],
    [10_000, 901],
    [10_000, 5099],
  ] as const;
  const lining = (o: number, t = 100, cat = "partition") =>
    `wall id=lin ${cat} thickness ${t} { (${8000 + o},${1000 + o}) (${12_000 - o},${1000 + o}) (${12_000 - o},${5000 - o}) (${8000 + o},${5000 - o}) close }`;
  const store = (d: number) => `room id=store at (${8000 + d},${1000 + d}) size ${4000 - 2 * d}x${4000 - 2 * d}`;
  const OUTER = ANNEXE.split("\n")[0] as string;

  it("reaches the outer wall past a lining inside it, on one side or all round (RM9.502)", () => {
    const east = "wall id=lin partition thickness 100 { (11850,1100) (11850,4900) }";
    const garden = "wall id=g exterior thickness 200 { (12200,1500) (12200,4500) }";
    for (const [name, rest] of [
      ["to the lining's centre", `${lining(150)} ${store(150)}`],
      ["to its inner face", `${lining(150)} ${store(200)}`],
      ["over a 20 mm cavity", `${lining(170)} ${store(220)}`],
      ["on one side alone", `${east} room id=store at (8100,1100) size 3700x3800`],
      ["with a garden wall past it", `${lining(150)} ${store(200)} ${garden}`],
    ] as const) {
      const { mesh } = built(beside(`${OUTER}\n${rest}`));
      for (const [x, y] of FAR) expect(over(mesh, x, y), `${name} ${x},${y}`).toBe(true);
      expect(over(mesh, 12_101, 3000), name).toBe(false);
      // Its parts stand beside each other, none in another.
      const parts = flatOf(mesh)?.shells ?? [];
      for (let x = 8113; x < 12_100; x += 97)
        for (let y = 913; y < 5100; y += 97)
          expect(parts.filter((p) => inside(p, [x * 1000, 2_700_000, y * 1000])).length).toBeLessThan(2);
    }
  });

  it("covers its own wall where the room stops more than half of it short, and not a garden wall (RM9.502)", () => {
    const { mesh } = built(beside(`${OUTER}\n${store(250)}`));
    for (const [x, y] of FAR) expect(over(mesh, x, y), `${x},${y}`).toBe(true);
    expect(over(mesh, 10_000, 3000)).toBe(true);
    expect(over(mesh, 11_825, 3000)).toBe(true);
    // Two houses back to back: the second one's near side is covered by the first one's wall, and each has its own.
    const other = `wall id=b exterior thickness 200 { (12200,1000) (16200,1000) (16200,5000) (12200,5000) close }
      room id=shed at (12450,1250) size 3500x3500`;
    for (const rest of [`${ANNEXE}\n${other}`, `${other}\n${ANNEXE}`]) {
      const { mesh: two } = built(beside(rest));
      for (const [x, y] of [...FAR, [12_150, 3000], [16_250, 3000], [14_000, 950]] as const)
        expect(over(two, x, y), `${x},${y}`).toBe(true);
    }
    const garden = "wall id=g exterior thickness 200 { (12200,1500) (12200,4500) }";
    expect(over(built(beside(`${ANNEXE}\n${garden}`)).mesh, 12_150, 3000)).toBe(false);
  });

  it.each([
    ["150 mm short", `${OUTER}\n${store(250)}`],
    ["over a 20 mm cavity behind a lining", `${OUTER}\n${lining(170)} ${store(220)}`],
    [
      "with a stub wall across the gap",
      `${OUTER}\n${store(250)} wall id=g partition thickness 50 { (11750,3000) (11900,3000) }`,
    ],
    ["the plan turned", `${OUTER}\n${store(250)}`],
  ])(
    "leaves no slot between the room and that wall, %s (RM9.502)",
    (name, rest) => {
      const turned = name === "the plan turned";
      const src = turned
        ? beside(rest)
            .replace(/\((-?\d+),(-?\d+)\)/g, "($2,$1)")
            .replace(/size (\d+)x(\d+)/g, "size $2x$1")
            .replace("ridge x", "ridge y")
        : beside(rest);
      const parts = flatOf(built(src).mesh)?.shells ?? [];
      // Past the main roof's own overhang, over the whole annexe and nothing outside it.
      for (let x = 8513; x < 12_200; x += 47)
        for (let y = 813; y < 5200; y += 47) {
          const [p, q] = turned ? [y, x] : [x, y];
          const found = parts.filter((s) => inside(s, [p * 1000, 2_700_000, q * 1000])).length;
          expect(found, `${x},${y}`).toBe(x < 12_100 && y > 900 && y < 5100 ? 1 : 0);
        }
    },
    30_000,
  );

  it.each([
    ["the wall leans away from the room", 12_000],
    ["the room's edge crosses the wall's face", 11_900],
  ])("leaves no slot beside an oblique wall: %s (RM9.502)", (_, x) => {
    const wall = `wall id=annex exterior thickness 200 { (8000,1000) (${x},1000) (${x + 180},5000) (8000,5000) }`;
    const { mesh } = built(beside(`${wall}\nroom id=store at (8100,1100) size 3800x3800`));
    if (x === 12_000) expect(over(mesh, 11_940, 4850)).toBe(true);
    const parts = flatOf(mesh)?.shells ?? [];
    for (let y = 913; y < 5090; y += 47)
      for (let at = 11_513; at < x + 90 + (180 * (y - 1000)) / 4000; at += 23) {
        const found = parts.filter((s) => inside(s, [at * 1000, 2_700_000, y * 1000])).length;
        expect(found, `${at},${y}`).toBe(1);
      }
    expect(mesh.assumptions.filter((a) => /^roof-default-(cut|sliver)/.test(a.rule))).toEqual([]);
  });

  it("says where the floor beside the room has no slab, once the room is further off than a wall is thick (RM9.523)", () => {
    const open = (rest: string) =>
      built(beside(rest))
        .mesh.assumptions.filter((a) => a.rule.startsWith("roof-beside-gap"))
        .map((a) => [a.id, a.rule, a.value]);
    // The room's edge is `d` from the wall's centre line; the wall is 200 thick, so its face is 100 nearer.
    for (const d of [100, 200, 250, 301]) expect(open(`${OUTER}\n${store(d)}`), String(d)).toEqual([]);
    // From wall to room all round, less the 400 mm at the west that the main roof's overhang covers.
    for (const [d, mm2] of [
      [302, 2_059_592],
      [500, 3_920_000],
    ] as const) {
      const gap = 3800 ** 2 - (4000 - 2 * d) ** 2;
      expect(mm2).toBe(gap - (400 * 3800 - (500 - d) * (4000 - 2 * d)));
      expect(open(`${OUTER}\n${store(d)}`)).toEqual([["L1", "roof-beside-gap-open", { areas: 1, mm2 }]]);
      expect(over(built(beside(`${OUTER}\n${store(d)}`)).mesh, 11_800, 3000)).toBe(false);
    }
    // A shaft between two rooms is open too.
    const rooms = "room id=a at (8250,1250) size 1650x3500 room id=b at (10002,1250) size 1748x3500";
    expect(open(`${OUTER}\n${rooms}`)).toEqual([["L1", "roof-beside-gap-open", { areas: 1, mm2: 387_600 }]]);
  });

  it("a yard drawn as outdoor, and one that meets the room only at a corner, are not counted (RM9.523)", () => {
    const gaps = (rest: string) =>
      built(beside(`${OUTER}\n${rest}`)).mesh.assumptions.filter((a) => a.rule === "roof-beside-gap-open").length;
    const half = "room id=store at (8100,1100) size 1800x3800";
    expect(gaps(half)).toBe(1);
    expect(gaps(`${half}\noutdoor paving id=yard at (9900,1100) size 2000x3800`)).toBe(0);
    // Paving at two corners of the annexe; the fourth is not drawn and runs `x` - 10000 along the room.
    const corner = (x: number) => `room id=store at (8100,1100) size ${x - 8100}x1900
      outdoor paving id=n at (8100,3000) size 1900x1900
      outdoor paving id=e at (${x},1100) size ${11_900 - x}x1900`;
    expect(gaps(corner(10_000))).toBe(0);
    expect(gaps(corner(10_000.5))).toBe(0);
    expect(gaps(corner(10_100))).toBe(1);
  });

  it.each([
    ["the default tolerance", undefined],
    ["a coarse tolerance", 20],
  ])("a room drawn to a curved wall leaves no gap for its other chords, at %s (RM9.523)", (_, curveTolMm) => {
    const gaps = (d: number) => {
      const r = adaptPlan(
        `plan "R" { units mm
          level 1 "G" height 2600 {
            wall id=main exterior thickness 200 { (0,0) (8000,0) (8000,20000) (0,20000) close }
            room id=hall at (0,0) size 8000x20000
            wall id=annex exterior thickness 200 {
              (8000,1000) (9000,1000) arc (9000,17000) radius 8000 cw (8000,17000) }
            room id=store polygon (8100,${1000 + d}) (9000,${1000 + d})
              arc (9000,${17_000 - d}) radius ${8000 - d} cw (8100,${17_000 - d})
            roof overhang 400 wall main ridge y pitch 10 eaves 2600
          }
        }`,
        curveTolMm === undefined ? {} : { curveTolMm },
      );
      if (!r.ok) throw new Error(r.refusal.message);
      return buildMesh(r.scene).assumptions.filter((a) => a.rule.startsWith("roof-beside-gap")).length;
    };
    expect(gaps(100)).toBe(0);
    expect(gaps(400)).toBe(1);
  });

  it("a narrow straight shaft is recorded at every tolerance, also on the top storey and beside a curve (RM9.523)", () => {
    const rooms = "room id=a at (8100,1100) size 1800x3800 room id=b at (10002,1100) size 1898x3800";
    const round = `wall id=annex exterior thickness 200 {
      (8000,1000) (12000,1000) arc (12000,5000) radius 2000 cw (8000,5000) }`;
    const src = beside(`${OUTER}\n${rooms}`);
    const curved = beside(`${round}\n${rooms}`);
    const upper = (s: string) =>
      s.replace(
        /height 2600 \{/,
        'height 2600 { wall id=w0 exterior thickness 200 { (0,0) (16000,0) (16000,6000) (0,6000) close } room id=r0 at (0,0) size 16000x6000 }\n level 2 "Top" height 2600 {',
      );
    for (const [name, plan, areas] of [
      ["straight", src, 1],
      ["curved", curved, 2],
      ["straight, upstairs", upper(src), 1],
      ["curved, upstairs", upper(curved), 2],
    ] as const)
      for (const curveTolMm of [2, 100]) {
        const r = adaptPlan(plan, { curveTolMm });
        if (!r.ok) throw new Error(r.refusal.message);
        const rows = buildMesh(r.scene).assumptions.filter((a) => a.rule.startsWith("roof-beside-gap"));
        expect(
          rows.map((a) => (a.value as { areas: number }).areas),
          `${name} at ${curveTolMm}`,
        ).toEqual([areas]);
      }
  });

  it("says so where it could not tell how much is open (RM9.523)", () => {
    const own = SlabCuts.prototype.cut;
    const { scene } = built(beside(`${OUTER}\n${store(500)}`));
    const rowsAt = (fail: number) => {
      let n = 0;
      const cut = vi.spyOn(SlabCuts.prototype, "cut").mockImplementation(function (this: SlabCuts, ...a) {
        return ++n === fail ? null : own.apply(this, a);
      });
      try {
        const found = buildMesh(scene).assumptions.filter((a) => a.rule.startsWith("roof-beside-gap"));
        return { n, found: found.map((a) => [a.id, a.rule, a.value]) };
      } finally {
        cut.mockRestore();
      }
    };
    const { n, found } = rowsAt(0);
    expect(found).toHaveLength(1);
    // The last cut of the plan is the one that takes the slab off the open floor.
    expect(rowsAt(n).found).toEqual([["L1", "roof-beside-gap-unresolved", { reason: "could not be told" }]]);
  });

  it("lays nothing in an open shaft between two rooms (RM9.502)", () => {
    const rooms = "room id=a at (8250,1250) size 1650x3500 room id=b at (10002,1250) size 1748x3500";
    const { mesh } = built(beside(`${OUTER}\n${rooms}`));
    for (const y of [1175, 3000, 4825]) {
      expect([9880, 9950, 10_020].map((x) => over(mesh, x, y))).toEqual([true, false, true]);
    }
  });

  it("a roof over another room does not cut the slab beside this one (RM9.502)", () => {
    const line = `roof polygon ${outlines.one}`;
    const src = outlined((x, y) => [x, y], outlines.one, true)
      .replace(line, "")
      .replace("wall id=fw", `${line}\n      wall id=fw`)
      .replace("room id=a polygon (0,500) (4000,500) (4000,5500) (0,5500)", "room id=a at (200,500) size 3800x5000")
      // A third room, past the pitched roof: it is what has the slab laid room by room.
      .replace(
        "wall id=te ",
        `room id=c at (8200,700) size 1000x800 label "C" uses storage
        wall id=tc exterior thickness 200 { (8000,500) (9300,500) (9300,1600) (8000,1600) }
        wall id=te `,
      );
    const slab = built(src).mesh.nodes.find((n) => n.key === "L3/roof:roof");
    const at = (x: number): boolean => slab?.shells.some((s) => inside(s, [x * 1000, 6_875_000, 3_000_000])) ?? false;
    // Room a, the gap between it and the outer wall, and room b under the pitched roof.
    expect([1000, 150, 5000].map(at)).toEqual([true, true, false]);
  });

  it("keeps the annexe roof when the room ends 5 mm into a full-length garden wall (RM9.499)", () => {
    const store = ANNEXE.replace("size 4000x4000", "size 4105x4000");
    const garden = "wall id=g exterior thickness 200 { (12200,1000) (12200,5000) }";
    const { mesh } = built(beside(`${store}\n${garden}`));
    expect(over(mesh, 10_000, 950)).toBe(true);
    expect(over(mesh, 10_000, 5050)).toBe(true);
    expect(over(mesh, 12_099, 3000)).toBe(true);
    expect(over(mesh, 12_150, 3000)).toBe(false);
  });

  it("a wider strip from another edge does not carry a thin garden wall (RM9.499)", () => {
    const store = ANNEXE.replace("(8000,1000) size 4000x4000", "(8000,1100) size 4000x3800");
    const garden = "wall id=g exterior thickness 100 { (12150,1500) (12150,4500) }";
    for (const source of [`${store}\n${garden}`, `${garden}\n${store}`]) {
      const { mesh } = built(beside(source));
      expect(over(mesh, 12_099, 3000)).toBe(true);
      expect(over(mesh, 12_150, 3000)).toBe(false);
    }
  });

  it("leaves a garden wall open when the room reaches the shared face (RM9.499)", () => {
    const store = ANNEXE.replace("size 4000x4000", "size 4100x4000");
    for (const path of ["(12150,1500) (12150,4500)", "(12150,4500) (12150,1500)"]) {
      const { mesh } = built(beside(`${store}\nwall id=g exterior thickness 100 { ${path} }`));
      expect(over(mesh, 12_099, 3000)).toBe(true);
      expect(over(mesh, 12_150, 3000)).toBe(false);
    }
  });

  it("lays the slab on the walls along the open room alone, not on a garden wall beside it", () => {
    const wall = (id: string, points: string) => `wall id=${id} exterior thickness 200 { ${points} }`;
    const room = "room id=store at (8000,1000) size 4000x4000";
    for (const [name, rest, x, y] of [
      ["flush", `${ANNEXE}\n${wall("g", "(12200,1500) (12200,4500)")}`, 12_101, 3000],
      [
        "flush, thicker and reversed",
        `${ANNEXE}\n${wall("g", "(12250,4500) (12250,1500)").replace("200", "300")}`,
        12_150,
        3000,
      ],
      ["apart", `${ANNEXE}\n${wall("g", "(14000,0) (14000,6000)")}`, 14_000, 3000],
      ["square to it", `${ANNEXE}\n${wall("g", "(12000,3000) (16000,3000)")}`, 14_000, 3000],
      [
        "square to it, thicker",
        `${ANNEXE}\n${wall("g", "(12000,3000) (16000,3000)").replace("200", "300")}`,
        14_000,
        3000,
      ],
      ["in line with it", `${ANNEXE}\n${wall("g", "(12000,1000) (16000,1000)")}`, 14_000, 1000],
      [
        "one run with it",
        `${wall("l", "(8000,1000) (16000,1000)")}
        ${wall("u", "(12000,1000) (12000,5000) (8000,5000)")}\n${room}`,
        14_000,
        1000,
      ],
    ] as const) {
      const { mesh } = built(beside(rest));
      expect(over(mesh, x, y), name).toBe(false);
      // The annexe keeps its own to the far faces of its walls.
      for (const [u, v] of [
        [10_000, 3000],
        [12_099, 3000],
        [10_000, 901],
        [10_000, 5099],
      ] as const)
        expect(over(mesh, u, v), `${name} ${u},${v}`).toBe(true);
    }
  });

  it("says so where the allowance or a cut does not let it tell", () => {
    const rowsOf = (src: string) => {
      const r = adaptPlan(src);
      if (!r.ok) throw new Error(r.refusal.message);
      return buildMesh(r.scene)
        .assumptions.filter((a) => a.rule === "roof-beside-rooms-unresolved")
        .map((a) => [a.id, a.value]);
    };
    const halves = `roof polygon (-500,-500) (6600,-500) (6600,6500) (-500,6500) ridge x pitch 35 eaves 2250
      roof polygon (7600,-500) (8500,-500) (8500,6500) (7600,6500) ridge x pitch 35 eaves 2250`;
    const rooms = "room id=west at (0,0) size 6000x6000\nroom id=east at (6000,0) size 2000x6000";
    expect(rowsOf(beside("", halves, rooms))).toEqual([]);
    expect(rowsOf(beside(ANNEXE))).toEqual([]);
    const cut = vi.spyOn(SlabCuts.prototype, "cut").mockReturnValue(null);
    try {
      expect(rowsOf(beside("", halves, rooms))).toEqual([
        ["L1", { rooms: ["east"], reason: "a cut does not resolve" }],
      ]);
    } finally {
      cut.mockRestore();
    }
    const shared = vi.spyOn(SlabCuts.prototype, "shared").mockReturnValue(undefined);
    try {
      expect(rowsOf(beside(ANNEXE))).toEqual([["L1", { reason: "exceeds the geometry budget" }]]);
    } finally {
      shared.mockRestore();
    }
  });

  it("a room at least half covered, and a court outside the walls, get none", () => {
    // The outline ends in the middle of the east room, or a millimetre short of it.
    const split = (x: number) =>
      flatOf(
        built(
          beside(
            "",
            `roof polygon (-500,-500) (${x},-500) (${x},6500) (-500,6500) ridge x pitch 35 eaves 2250`,
            "room id=west at (0,0) size 4000x6000\\nroom id=east at (4000,0) size 4000x6000".replace("\\n", "\n"),
          ),
        ).mesh,
      );
    expect(split(6000)).toBeUndefined();
    expect(split(5999)).toBeDefined();
    expect(flatOf(built(beside("outdoor paving id=court at (8100,1000) size 4000x4000")).mesh)).toBeUndefined();
    expect(flatOf(built(beside("")).mesh)).toBeUndefined();
  });

  it("two roofs that share a room are taken together", () => {
    const two = (x: number) => `roof polygon (-500,-500) (6600,-500) (6600,6500) (-500,6500) ridge x pitch 35 eaves 2250
      roof polygon (${x},-500) (8500,-500) (8500,6500) (${x},6500) ridge x pitch 35 eaves 2250`;
    // The room from 6000 to 8000: 600 under the first, and from `x` on under the second.
    const rooms = "room id=west at (0,0) size 6000x6000\nroom id=east at (6000,0) size 2000x6000";
    expect(flatOf(built(beside("", two(7600), rooms)).mesh)).toBeUndefined();
    expect(flatOf(built(beside("", two(7601), rooms)).mesh)).toBeDefined();
  });
});
