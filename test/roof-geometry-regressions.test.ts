/** RM9.749. All dimensions in mm. The expected heights come from the written wall and pitch data. */
import { expect, it } from "vitest";
import { resolvePlan } from "../src/index.js";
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
