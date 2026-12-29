/** RM9.749. All dimensions in mm. The expected heights come from the written wall and pitch data. */
import { expect, it } from "vitest";
import { checkRoofWindows } from "../src/analyze/roof-valleys.js";
import { MAX_EVAL_STEPS, withStepMeter } from "../src/expr.js";
import { compile, describe, makeVirtualWorld, resolvePlan } from "../src/index.js";
import { TURNS, turnedPlan } from "./helpers/turned-plan.js";

const errors = (src: string) =>
  resolvePlan(src)
    .diagnostics.filter((d) => d.severity === "error")
    .map((d) => d.code);

function unequal(a: number, b: number, arm: number, stem: number, left: number, slope: string) {
  const back = left ? `(${left},6000) (${left},${arm}) (0,${arm})` : "(0,6000)";
  return `plan "Unequal" {
    units mm
    wall id=a exterior thickness ${a} { (0,0) (9000,0) }
    wall id=b exterior thickness ${b} { (9000,0) (9000,${arm}) }
    wall id=c exterior thickness 200 { (9000,${arm}) (${stem},${arm}) (${stem},6000) ${back} (0,0) }
    roof overhang 200 wall (a,b,c) edges eave eave verge verge verge verge${left ? " verge verge" : ""} pitch 45 eaves 1200 ceiling 1150 slope ${slope}
  }`;
}

it("checks each lining corner against both real planes, including where a collar starts", () => {
  const plan = (s: string) => unequal(400, 100, 2000, 1500, 0, s);
  for (const [, turn] of TURNS) {
    // Thin eave: 150 mm spare over at most 1700 mm. Thick eave: 450 over 5700.
    expect(errors(turnedPlan(plan("21/20"), turn))).toEqual([]);
    expect(errors(turnedPlan(plan("1.08"), turn))).toEqual(["E_ROOF_CEILING"]);
    // At 1500 mm the lining just touches the east plane. At 1510 it passes through it.
    expect(errors(turnedPlan(plan("1.1 flat 2800"), turn))).toEqual([]);
    expect(errors(turnedPlan(plan("1.1 flat 2811"), turn))).toEqual(["E_ROOF_CEILING"]);
  }
});

it("agrees with dense sampling over unequal L and T supports, including both arms and their boundaries", () => {
  let seed = 749;
  const pick = (n: number) => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) % n;
  for (const left of [0, 1000]) {
    let refused = 0;
    for (let i = 0; i < 32; i++) {
      const a = 300 + pick(5) * 100,
        b = 100 + pick(2) * 100;
      const arm = 1500 + pick(14) * 100,
        stem = 1400 + pick(7) * 100;
      const slope = 102 + pick(16);
      // Every 25 mm. Wall offsets, reflex corners and intersections with u=v lie on this lattice.
      let gap = Infinity;
      for (let y = a / 2; y <= 5900; y += 25) {
        const top = y <= arm - 100;
        for (let x = top ? 100 : left + 100; x <= (top ? 9000 - b / 2 : stem - 100); x += 25) {
          const u = y - a / 2,
            v = 9000 - b / 2 - x;
          const skin = 1200 + Math.min(a + u, b + v);
          gap = Math.min(gap, (skin - 1150) * 100 - slope * Math.min(u, v));
        }
      }
      const src = unequal(a, b, arm, stem, left, `${slope}/100`);
      expect(errors(src), src).toEqual(gap < 0 ? ["E_ROOF_CEILING"] : []);
      if (gap < 0) refused++;
    }
    expect(refused).toBeGreaterThan(5);
    expect(refused).toBeLessThan(27);
  }
});

it("retains both ridge fields after a fractional translation without turning a real hip into a ridge", () => {
  for (const [, turn] of TURNS) {
    for (const tilt of [0, 0.01]) {
      const point = (x: number, y: number) => `(${turn(x + 0.3, y)})`;
      const plan = `plan "Rotated" {
        units mm
        roof polygon ${point(0, 0)} ${point(7680, -2240)} ${point(9360, 3520)} ${point(1680, 5760 + tilt)} edges eave verge eave verge pitch 45
      }`;
      const r = resolvePlan(plan);
      expect(r.diagnostics).toEqual([]);
      const faces = r.ir!.elements.find((e) => e.kind === "roof")!.surfaces!;
      expect(faces).toHaveLength(2);
      for (const f of faces) {
        if (tilt) expect(f.ridge).toBeUndefined();
        else {
          expect(f.ridge).toHaveLength(2);
          for (const [x, y] of [turn(840.3, 2880), turn(8520.3, 640)])
            expect(f.ridge).toContainEqual({ x: expect.closeTo(x, 6), y: expect.closeTo(y, 6) });
        }
      }
    }
  }
});

it("requires positive clear spans between inner faces for both closed and listed walls", () => {
  for (const [, turn] of TURNS) {
    for (const depth of [120, 200, 201]) {
      const top = `(0,0) (8000,0) (8000,${depth})`;
      const bottom = `(0,${depth})`;
      for (const split of [false, true]) {
        const wall = split
          ? `${top} }\n wall id=b exterior thickness 200 { (8000,${depth}) ${bottom} (0,0)`
          : `${top} ${bottom} close`;
        for (const direction of ["ridge x", "ridge y", "rise down"]) {
          const plan = (lining: string) =>
            turnedPlan(
              `plan "Thin" {
            units mm
            wall id=a exterior thickness 200 { ${wall} }
            roof overhang 200 ${split ? "wall (a,b)" : ""} ${direction} pitch 45 eaves 1200 ${lining}
          }`,
              turn,
            );
          expect(errors(plan(""))).toEqual([]);
          expect(errors(plan("ceiling 500"))).toEqual(depth > 200 ? [] : ["E_ROOF_CEILING"]);
        }
      }
    }
  }
});

const wing = `plan "Wing" {
  units mm
  wall id=a exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
  wall id=b exterior thickness 200 { (2000,6000) (6000,6000) (6000,9000) (2000,9000) close }
  roof overhang 200 wall a ridge x pitch 45 eaves 1000
  roof overhang 200 wall b ridge y pitch 45 eaves 1000
  roof_window at (3000,5000) width 800 length 1000
}`;

it("refuses crossing either joined valley and the ridge extension, but accepts exact contact", () => {
  for (const [, turn] of TURNS) {
    const at = (x: number, y: number) => turnedPlan(wing.replace("(3000,5000)", `(${x},${y})`), turn);
    for (const x of [3000, 4000, 5000]) expect(errors(at(x, 5000))).toEqual(["E_ROOF_WINDOW_FACE"]);
    expect(errors(at(1200, 4500))).toEqual([]);
    // The left valley is x+y=8000. Projected half-length 300; half-width 400.
    const near = (x: number) => at(x, 5000).replace("length 1000", "length 848.528137424");
    expect(errors(near(2300))).toEqual([]);
    expect(errors(near(2301))).toEqual(["E_ROOF_WINDOW_FACE"]);
    // The infinite valley line runs past the apex; the finite seam does not.
    expect(errors(at(4700, 3400))).toEqual([]);
  }
});

it("checks the final storey across placements and leaves a separate storey alone", () => {
  const [, a, b, main, other, window] = wing.split("\n").slice(1);
  const placed = `plan "Wing" {
    units mm
    import "bay.arch" as bay
    ${a}
    ${main}
    ${window}
    place bay() as side at (0,0)
    place bay() as second at (20000,0)
  }`;
  const world = makeVirtualWorld({ "bay.arch": `plan "Bay" {\n units mm\n ${b}\n ${other}\n}` });
  expect(resolvePlan(placed, { world }).diagnostics.map((d) => d.code)).toEqual(["E_ROOF_WINDOW_FACE"]);
  const levels = `plan "Wing" {
    units mm
    level 1 {
      ${b}
      ${other}
    }
    level 2 {
      ${a}
      ${main}
      ${window}
    }
  }`;
  expect(errors(levels)).toEqual([]);
});

it("charges the roof join to the active meter before testing a footprint", () => {
  const ir = resolvePlan(wing.replace("(3000,5000)", "(1200,4500)")).ir!;
  const check = () =>
    checkRoofWindows(ir.elements, ir.walls, () => {
      throw new Error("unexpected crossing");
    });
  const enough = withStepMeter(0, check);
  expect(enough).not.toHaveProperty("signal");
  expect(enough.used).toBeGreaterThan(2 * ir.elements.length + ir.walls.length);
  expect(withStepMeter(MAX_EVAL_STEPS - enough.used + 1, check)).toHaveProperty("signal");
});

const attic = (left: number) => `plan "Attic" {
  units mm
  level 1 height 2500 {
    wall exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    roof overhang 200 ridge x pitch 45 eaves 1500 dormer up 2500 5500 eaves 3600 pitch 10 ceiling 3400
  }
  level 2 {
    room id=r polygon (${left},200) (${left + 2000},200) (${left + 2000},1600) (${left},1600) label "阁楼"
  }
}`;
const roomOf = (src: string) => describe(src, { facts: ["headroom"] }).levels![1]!.headroom!.rooms[0]!;
const warnings = (src: string) => compile(src, { overlays: ["headroom"] }).diagnostics;

it("uses the dormer lining up to the main roof in every frame, including its 1 m line", () => {
  // 900 + tan(10°) (y - 100) = 1000 at y = 667.13. The room is 2 m wide.
  for (const [, turn] of TURNS) {
    const along = (v: number) => turn(v, 0)[turn(1, 0)[0] === 0 ? 1 : 0];
    const [a, b] = [along(2500), along(5500)].sort((x, y) => x - y);
    const src = turnedPlan(attic(3000), turn).replace("2500 5500", `${a} (${b})`);
    const room = roomOf(src);
    expect(room.unlined).toBeUndefined();
    expect(room.bands).toEqual({ from_2_m2: 0, from_1_to_2_m2: 1.87, under_1_m2: 0.93 });
    expect(room.lines).toHaveLength(1);
    const line = room.lines![0]!;
    expect(line.threshold_mm).toBe(1000);
    for (const [x, y] of [turn(3000, 667.13), turn(5000, 667.13)])
      expect([line.from, line.to]).toContainEqual({ x: x + 0, y: y + 0 });
    expect(warnings(src)).toEqual([]);
  }
});

it("keeps upper bounds beside a lined dormer, explains mixed coverage and accepts the suggested main lining", () => {
  // Outside, the main roof meets this floor at y=900. The mixed room takes one metre of each strip.
  expect(roomOf(attic(400))).toMatchObject({ unlined: true, no_headroom_m2: 1.4, bands: { under_1_m2: 1.4 } });
  const mixed = attic(1500);
  expect(roomOf(mixed)).toMatchObject({
    unlined: true,
    no_headroom_m2: 0.7,
    bands: { under_1_m2: 1.17, from_1_to_2_m2: 0.93 },
  });
  const said = warnings(mixed);
  expect(said.map((d) => d.code)).toEqual(["W_HEADROOM_NOT_DRAWN"]);
  expect(said[0]!.hints?.join(" ")).toContain("dormer's own lining");
  for (const h of [1300, 1400]) expect(warnings(mixed.replace("1500 dormer", `1500 ceiling ${h} dormer`))).toEqual([]);
  const noLining = attic(3000).replace(" ceiling 3400", "");
  expect(roomOf(noLining)).toMatchObject({ unlined: true, bands: { from_1_to_2_m2: 2.8 } });
  // The lining's highest point is below 3800 mm. The exterior still reaches that storey.
  expect(roomOf(attic(3000).replace("height 2500", "height 3800")).unlined).toBe(true);
});
