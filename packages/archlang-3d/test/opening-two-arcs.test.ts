/**
 * A doorway across two arcs of different radius is open in 3D too (card RM9.628): the core's cut now goes right
 * through the wall there, and this package builds the wall from the joinery the cut went into. So is one across
 * an arc and a straight run (card RM9.666a), where the cut on the straight host has parallel jambs.
 */
import { compile, describe as facts, toDxf } from "@chanmeng666/archlang";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { adaptPlan, buildMesh, validateScene3D } from "../src/index.js";

type XY = [number, number];
const inside = (ring: readonly XY[], [x, y]: XY): boolean => {
  let odd = false;
  ring.forEach(([ax, ay], i) => {
    const [bx, by] = ring[(i + 1) % ring.length]!;
    if (ay > y !== by > y && x < ax + ((y - ay) * (bx - ax)) / (by - ay)) odd = !odd;
  });
  return odd;
};

describe("an opening across two arcs of different radius", () => {
  it("reports the same width between jambs in the description, schedule, DXF and 3D", () => {
    const src =
      'plan "P" { units mm grid 0 wall id=w exterior thickness 300 { (-1000,0) arc (1000,0) radius 1000 cw } door id=d on w at 50% width 900 schedule openings }';
    const c = compile(src);
    expect(c.errors).toEqual([]);
    expect(facts(src).doors[0]!.width).toBe(900);
    const labels = c.scene!.nodes.flatMap((n) => (n.prim.t === "text" ? [n.prim.value] : []));
    expect(labels.slice(-5)).toEqual(["D01", "exterior", "900", "hinged", "left"]);
    const lines = [...toDxf(c.scene!).matchAll(/A-WALL-EXTR\n100\nAcDbLine\n10\n(-?\d+)\n20\n[^\n]+\n11\n\1\n/g)];
    expect(lines.map((m) => Number(m[1])).sort((a, b) => a - b)).toEqual([-450, 450]);
    const p = adaptPlan(src);
    if (!p.ok) throw Error(JSON.stringify(p));
    const [a, b] = p.scene.levels[0]!.openings[0]!.jambs;
    expect(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1000).toBe(900);
  });

  it("retains the six parallel portal linings of hexagon-pavilion", () => {
    const plan = adaptPlan(readFileSync(new URL("../../../examples/hexagon-pavilion.arch", import.meta.url), "utf8"));
    if (!plan.ok) throw new Error(JSON.stringify(plan));
    const mesh = buildMesh(plan.scene);
    for (const n of mesh.nodes.filter((n) => n.kind === "opening" && n.part === "lining")) {
      for (const shell of n.shells) {
        const radii: number[] = [];
        for (let k = 0; k < shell.positions.length; k += 3) {
          const r = Math.hypot(shell.positions[k]! / 1000 - 8500, shell.positions[k + 2]! / 1000 - 7000);
          radii.push(r);
        }
        // The mesh tessellates the faces with a 2 mm chord tolerance.
        expect(Math.abs(Math.min(...radii) - 2400)).toBeLessThan(2.001);
        expect(Math.abs(Math.max(...radii) - 3600)).toBeLessThan(2.001);
      }
    }
    expect(
      [...new Set(mesh.nodes.filter((n) => n.kind === "opening" && n.part === "lining").map((n) => n.id))].sort(),
    ).toEqual(["p_n", "p_ne", "p_nw", "p_s", "p_se", "p_sw"]);
  });

  it("keeps the head on both faces at midspan as well as at its ends", () => {
    const p = adaptPlan(
      'plan "P" { units mm wall id=w exterior thickness 200 { (-3000,0) arc (3000,0) radius 3000 cw } opening id=o on w at 50% width 2000 head 2100 }',
    );
    if (!p.ok) throw new Error(JSON.stringify(p));
    const shells = buildMesh(p.scene).nodes.find((n) => n.id === "o" && n.part === "lining")!.shells;
    expect(shells).toHaveLength(3);
    const head = shells.find((s) => s.positions.every((v, i) => i % 3 !== 1 || v > 2000000))!;
    const middle: number[] = [];
    for (let i = 0; i < head.positions.length; i += 3) {
      const x = head.positions[i]! / 1000,
        y = head.positions[i + 2]! / 1000;
      const r = Math.hypot(x, y);
      expect(Math.min(Math.abs(r - 2900), Math.abs(r - 3100))).toBeLessThan(2.001);
      if (Math.abs(x) < 200) middle.push(r);
    }
    expect(middle.some((r) => r > 3098)).toBe(true);
    expect(middle.some((r) => r < 2901)).toBe(true);
  });

  // Radius 2900 then 6000, and the other way round: the skin stood at the outer face, then at the inner one.
  const walls = [
    { run: ["-2900,0", "0,-2900", "6000,3100"], radii: [2900, 6000], far: 6000 },
    { run: ["-6000,3100", "0,-2900", "2900,0"], radii: [6000, 2900], far: 2900 },
  ];
  for (const { run, radii, far } of walls)
    for (const kind of ["door", "window", "opening"])
      it(`leaves no wall in the ${kind}'s hole, radius ${radii.join(" then ")}`, () => {
        const r = adaptPlan(`plan "P" {
  units mm
  grid 0
  wall id=w exterior thickness 300 { (${run[0]}) arc (${run[1]}) radius ${radii[0]} cw arc (${run[2]}) radius ${radii[1]} cw }
  ${kind} id=o at (0,-2900) width 900 wall w
}`);
        if (!r.ok) throw new Error(JSON.stringify(r));
        expect(validateScene3D(r.scene)).toEqual([]);
        const body = r.scene.levels[0]!.walls[0]!.body;
        // Across the second arc's wall, 400 mm on from the middle: inside the hole, where the skin was 14 mm thick at one face. 700 mm on: past its jamb.
        const across = (run: number): XY[] =>
          [-146, -70, 0, 70, 146].map((v) => {
            const th = -Math.PI / 2 + run / far;
            return [(far + v) * Math.cos(th) * 1000, (far - 2900 + (far + v) * Math.sin(th)) * 1000];
          });
        const solid = (p: XY): boolean => body.some((b) => inside(b.outer as XY[], p));
        expect(across(400).map(solid)).toEqual([false, false, false, false, false]);
        expect(across(700).map(solid)).toEqual([true, true, true, true, true]);
        expect(buildMesh(r.scene).nodes.length).toBeGreaterThan(2);
      });
});

describe("an opening across an arc and a straight run", () => {
  const runs: Record<string, { run: string; at: number; straight: boolean }> = {
    "an arc, then straight": { run: "(-2900,0) arc (0,-2900) radius 2900 cw (4000,-2900)", at: 4550, straight: false },
    "straight, then an arc": { run: "(-4000,-2900) (0,-2900) arc (2900,0) radius 2900 cw", at: 3800, straight: true },
  };
  for (const [name, { run, at, straight }] of Object.entries(runs))
    for (const kind of ["door", "window", "opening"])
      it(`${name}: the ${kind}'s hole is clear, and what fills it stands in the hole`, () => {
        const src = `plan "P" { units mm grid 0 wall id=w exterior thickness 300 { ${run} } ${kind} id=o on w at ${at} width 900 }`;
        const r = adaptPlan(src);
        if (!r.ok) throw new Error(JSON.stringify(r));
        expect(validateScene3D(r.scene)).toEqual([]);
        const level = r.scene.levels[0]!;
        const o = level.openings[0]!;
        // A straight host's jambs are parallel, whatever its cut's outline; a window on a curve keeps its radial ones.
        expect(o.jambForm).toBe(straight || kind !== "window" ? "parallel" : "radial");
        const [a, b] = o.jambs as [XY, XY];
        // The centre and near jamb stay on the straight host. Only the door follows
        // the next arc at x = -200 + 450 = 250 mm, y = -sqrt(2900² - 250²).
        if (straight && kind === "door")
          expect([a, b, o.centre]).toEqual([
            [-650000, -2900000],
            [250000, -2889204],
            [-200000, -2900000],
          ]);
        else if (straight) expect([a[1], b[1], o.centre[1]]).toEqual([-2900000, -2900000, -2900000]);
        const body = level.walls[0]!.body;
        const solid = (p: XY): boolean => body.some((l) => inside(l.outer as XY[], p));
        // The parallel cuts are 450 mm each way along the tangent at the
        // written station. The corrected door chord can tilt away from it.
        const angle = at / 2900;
        // On the straight continuation, x sin(angle) + 2900 cos(angle) = 450 mm.
        if (!straight && kind === "door") expect(b).toEqual([444691, -2900000]);
        const tangent = straight ? ([1, 0] as const) : ([Math.sin(angle), -Math.cos(angle)] as const);
        const centre = straight
          ? ([at - 4000, -2900] as const)
          : ([-2900 * Math.cos(angle), -2900 * Math.sin(angle)] as const);
        let [hole, beside] = [0, 0];
        for (let x = -1100; x <= 900; x += 10)
          for (const v of [-146, -70, 0, 70, 146]) {
            const onCurve = straight ? x > 0 : x < 0;
            // The wall's own line, on either side of the joint at (0, -2900).
            const th = -Math.PI / 2 + x / 2900;
            const p: XY = onCurve
              ? [(2900 + v) * Math.cos(th) * 1000, (2900 + v) * Math.sin(th) * 1000]
              : [x * 1000, (-2900 - v) * 1000];
            const [ux, uy] = [(b[0] - a[0]) / 9e5, (b[1] - a[1]) / 9e5];
            const past =
              kind === "door"
                ? Math.abs((p[0] / 1000 - centre[0]) * tangent[0] + (p[1] / 1000 - centre[1]) * tangent[1]) - 450
                : Math.abs((p[0] - (a[0] + b[0]) / 2) * ux + (p[1] - (a[1] + b[1]) / 2) * uy) / 1000 - 450;
            // A radial jamb leans up to 24 mm over the wall's half thickness here.
            if (Math.abs(past) < (kind === "window" ? 30 : 3)) continue;
            expect({ x, v, solid: solid(p) }).toEqual({ x, v, solid: past > 0 });
            if (past > 0) beside++;
            else hole++;
          }
        expect(Math.min(hole, beside)).toBeGreaterThan(300);
        // Everything built in the hole keeps between the jambs and the wall's faces, but for a window's sill and board.
        const nodes = buildMesh(r.scene).nodes.filter((n) => n.id === "o");
        expect(nodes.length).toBeGreaterThan(0);
        const fills = nodes.filter((n) => ["glass", "frame", "lining", "reveal"].includes(n.part ?? ""));
        if (kind !== "door") expect(fills.length).toBeGreaterThan(0);
        for (const n of fills)
          for (const shell of n.shells)
            for (let k = 0; k < shell.positions.length; k += 3) {
              const p: XY = [shell.positions[k]!, shell.positions[k + 2]!];
              const d = Math.hypot(p[0] - (a[0] + b[0]) / 2, p[1] - (a[1] + b[1]) / 2) / 1000;
              expect(d).toBeLessThan(Math.hypot(480, 180));
            }
      });
});

it.each(["opening", "window"])("keeps a point-hosted %s independent of another door on the same run", (kind) => {
  for (const extra of ["", "door at (-3000,-2900) width 900 wall w"]) {
    const r = adaptPlan(`plan "Independent" {
      wall id=w exterior thickness 300 { (-4000,-2900) (0,-2900) arc (2900,0) radius 2900 cw }
      ${kind} id=o at (-200,-2900) width 900 wall w
      ${extra}
    }`);
    if (!r.ok) throw new Error(JSON.stringify(r));
    const openings = r.scene.levels[0]!.openings;
    expect(openings).toHaveLength(extra ? 2 : 1);
    expect(openings.find((o) => o.id === "o")!.jambs).toEqual([
      [-650000, -2900000],
      [250000, -2900000],
    ]);
  }
});
