/**
 * H1, ported from the archlang-3d spike (`spike/src/h1_wall_ownership.mts`, `h1_prism_check.mts`;
 * evidence in `archlang-lab/plans/archlang-3d/research/02-wall-geometry.md`): the core's joinery hands back
 * one owned region per wall, the regions tile the joined solid, a wall may own several connected
 * pieces, every opening's cut lands on a piece, and a mixed-height joint is reported where the
 * lower wall owns it.
 */
import { resolvePlan } from "@chanmeng666/archlang";
import { describe, expect, it } from "vitest";
import {
  inRing,
  mixedHeightJoints,
  type OwnedWall,
  type Ownership,
  type Point,
  signedArea,
  wallOwnership,
} from "../src/walls/ownership.js";
import { tessellateLoops } from "../src/curves.js";
import { EXAMPLES_LIST, STRESS_PLANS, WORLD } from "./corpus.js";

function storeys(source: string) {
  const r = resolvePlan(source, { world: WORLD });
  if (!r.ir) throw new Error("plan must resolve");
  return r.levels.length > 0 ? r.levels.map((l) => l.ir) : [r.ir];
}

const tileError = (o: Ownership): number =>
  Math.abs(o.owned.reduce((s, w) => s + w.area, 0) - o.fillArea) / Math.max(1, o.fillArea);

/**
 * A point inside the cut: the opening's own centre, which the core puts on its host's centreline.
 * Not the mean of the cut's vertices: on a curved host (library's drum) that mean falls on the
 * concave side, off the band.
 */
const cutPoint = (o: Ownership, i: number): Point => o.cuts[i]?.opening.at ?? { x: Number.NaN, y: Number.NaN };

const covered = (o: Ownership, p: Point): boolean =>
  o.owned.some((w) => w.pieces.some((pc) => inRing(p, pc.outer) && !pc.holes.some((h) => inRing(p, h))));

describe("a crossing of four open boundaries (#368)", () => {
  const [ir] = storeys(`plan "Pier" {
  units mm
  room id=a at (0,0) size 4000x3000 uses living
  room id=b at (4000,0) size 3000x3000 uses dining
  room id=c at (0,3000) size 4000x3000 uses kitchen
  room id=d at (4000,3000) size 3000x3000 uses hall
  walls from rooms exterior 300 partition 120 {
    open between a and b
    open between a and c
    open between b and d
    open between c and d
  }
}
`);
  const own = wallOwnership(ir?.walls ?? []);
  const crossing = { x: 4000, y: 3000 };

  const holds = (pieces: OwnedWall["pieces"]): boolean =>
    pieces.some((p) => inRing(crossing, p.outer) && !p.holes.some((h) => inRing(crossing, h)));

  it("stays in the solid and leaves the body the mesh builds", () => {
    expect(own.owned.some((w) => holds(w.pieces))).toBe(true);
    expect(own.owned.some((w) => holds(w.body))).toBe(false);
    expect(own.cuts).toHaveLength(4);
  });
});

describe("H1 on the synthetic stress plans s1…s11", () => {
  const own = Object.fromEntries(
    Object.entries(STRESS_PLANS).map(([n, s]) => [n, storeys(s).map((ir) => wallOwnership(ir.walls))[0] as Ownership]),
  );
  const pieces = (n: string): Record<string, number> =>
    Object.fromEntries((own[n]?.owned ?? []).map((w) => [w.wall.id, w.pieces.length]));

  it("reads all eleven", () => {
    expect(Object.keys(own).length).toBe(11);
  });

  it("tiles the joined solid exactly: the owned areas sum to the fill", () => {
    for (const [n, o] of Object.entries(own)) expect(tileError(o), n).toBeLessThan(1e-9);
  });

  it("splits the thinner wall where a thicker one crosses it (one solid per connected piece)", () => {
    // s1: the 150 mm p2 ends inside the 100 mm p1's band; s2: the 200 mm `a` crosses the 100 mm
    // `b`; s11: the 300 mm `lowthick` crosses the 100 mm `tall`. Each thinner wall owns two pieces.
    expect(pieces("s1-t-junction")).toEqual({ shell: 1, p1: 2, p2: 1 });
    expect(pieces("s2-cross")).toEqual({ a: 1, b: 2, c: 1 });
    expect(pieces("s11-mixed-thick-low")).toEqual({ tall: 2, lowthick: 1 });
    // s3: three equal 200 mm walls meet at 60°; the tie goes to the first listed, and `b`'s
    // remainder is two pieces that touch at a point (the spike's "pinch"): two solids, not one.
    expect(pieces("s3-y-60deg")).toEqual({ a: 1, b: 2, c: 1 });
  });

  it("gives a wall that a heavier duplicate covers nothing, and loses no area", () => {
    // s8: `b` duplicates `a` and `c` lies inside it; the first listed owns the overlap.
    expect(pieces("s8-duplicate-overlap")).toEqual({ a: 1, b: 0, c: 0 });
    expect(own["s8-duplicate-overlap"]?.fillArea).toBe(800000);
  });

  it("keeps a closed ring's inside as a hole of its one piece", () => {
    expect(own["s4-mixed-height"]?.owned[0]?.pieces[0]?.holes.length).toBe(1);
    expect(own["s5-door-on-arc"]?.owned[0]?.pieces[0]?.holes.length).toBe(1);
  });

  it("lands every opening's cut on an owned piece, the arc and the angled host included", () => {
    for (const n of ["s1-t-junction", "s2-cross", "s5-door-on-arc", "s7-collinear-diff-thickness", "s10-angled-door"]) {
      const o = own[n] as Ownership;
      expect(o.cuts.length, n).toBeGreaterThan(0);
      o.cuts.forEach((_, i) => {
        expect(covered(o, cutPoint(o, i)), `${n} cut ${i}`).toBe(true);
      });
    }
  });

  it("reports the mixed-height joint on s11 only, where the thick low wall notches the tall one", () => {
    const fired = Object.entries(own).flatMap(([n, o]) =>
      mixedHeightJoints(o).map((m) => `${n}: ${m.owner.id}>${m.notched.id}`),
    );
    // s4 also mixes heights, but its thicker wall is the taller one, so nothing is notched.
    expect(fired).toEqual(["s11-mixed-thick-low: lowthick>tall"]);
  });

  // The red-team's probes (PR #325 round 1): thickness alone said "notched" where the lower wall
  // took nothing. A 300 mm wall's square cap reaches 150 mm past its end.
  const joints = (walls: string): string[] => {
    const src = `plan "p" { units mm grid 50 ${walls} }`;
    return mixedHeightJoints(wallOwnership(storeys(src)[0]?.walls ?? [])).map((m) => `${m.owner.id}>${m.notched.id}`);
  };
  const TALL = "wall id=tall partition thickness 100 height 3000 { (0,2000) (6000,2000) }";

  it("does not report a butt joint: a lower wall whose cap ends on the taller wall's face", () => {
    expect(joints(`${TALL} wall id=low partition thickness 300 height 1200 { (3000,0) (3000,1800) }`)).toEqual([]);
  });

  it("does not report bands that meet at one corner point", () => {
    expect(joints(`${TALL} wall id=low partition thickness 300 height 1200 { (6200,0) (6200,1800) }`)).toEqual([]);
  });

  it("reports the same pair once the lower wall's band overlaps the taller one's", () => {
    expect(joints(`${TALL} wall id=low partition thickness 300 height 1200 { (3000,0) (3000,1900) }`)).toEqual([
      "low>tall",
    ]);
  });

  it("follows the joinery's tie-break: equal thickness, the lower wall written first owns the crossing", () => {
    const low = "wall id=low partition thickness 100 material brick height 1200 { (3000,0) (3000,4000) }";
    expect(joints(`${low} ${TALL}`)).toEqual(["low>tall"]);
    expect(joints(`${TALL} ${low}`)).toEqual([]);
  });
});

describe("a straight wall that ends inside a round one", () => {
  // A round wall about (5000,5000) of radius 2000, 600 thick, so its outer face is at 2300. A 200 mm wall runs
  // into it from 1900 mm along each of the four directions; by Pythagoras its two faces meet the outer face
  // √(2300² − 100²) = 2297.825 mm out from the centre, 100 mm either side of the wall's own line.
  const OUT = 2297.825;
  const TURNS = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const; // biome-ignore format: the four quarter turns
  const plan = ([c, s]: readonly [number, number], way: "cw" | "ccw", door = ""): string => {
    const at = (x: number, y: number): string => `(${5000 + x * c - y * s},${5000 + x * s + y * c})`;
    return `plan "p" { units mm
  wall id=drum exterior thickness 600 { ${at(0, 2000)} arc ${at(0, -2000)} radius 2000 ${way} arc ${at(0, 2000)} radius 2000 ${way} }
  wall id=in partition thickness 200 { ${at(1900, 0)} ${at(4500, 0)} }
  ${door}
}`;
  };
  const cuts = { "the core's chords": undefined, "3D chords": (l: Parameters<typeof tessellateLoops>[0]) => tessellateLoops(l) }; // biome-ignore format: a table

  for (const [name, tessellate] of Object.entries(cuts))
    for (const way of ["cw", "ccw"] as const)
      it(`both walls cut the joint at the same points, on every quarter turn: ${name}, ${way}`, () => {
        for (const turn of TURNS) {
          const o = wallOwnership(storeys(plan(turn, way))[0]?.walls ?? [], tessellate);
          expect(tileError(o), String(turn)).toBeLessThan(1e-9);
          const [c, s] = turn;
          // Along and across the straight wall, from the round one's centre.
          const own = (ring: readonly Point[]) =>
            ring.map((p) => ({ u: (p.x - 5000) * c + (p.y - 5000) * s, v: (p.y - 5000) * c - (p.x - 5000) * s }));
          const joint = (w: OwnedWall | undefined): string[] =>
            (w?.pieces ?? [])
              .flatMap((p) => own(p.outer))
              .filter(({ u, v }) => u > 2200 && u < 2301 && Math.abs(v) < 100.001)
              .map(({ u, v }) => `${u.toFixed(3)} ${(Math.round(v * 1000) / 1000 + 0).toFixed(3)}`)
              .sort();
          const drum = joint(o.owned[0]);
          expect(drum, String(turn)).toEqual(joint(o.owned[1]));
          expect(drum, String(turn)).toContain(`${OUT.toFixed(3)} 100.000`);
          expect(drum, String(turn)).toContain(`${OUT.toFixed(3)} -100.000`);
        }
      });

  it("a doorway 100 mm beside the joint leaves the body cut alike too", () => {
    const door = "opening id=o on drum at 30% width 900";
    const o = wallOwnership(storeys(plan([1, 0], "ccw", door))[0]?.walls ?? []);
    const corner = (w: OwnedWall | undefined): number =>
      (w?.body ?? []).flatMap((p) => p.outer).filter((p) => Math.hypot(p.x - 5000 - OUT, Math.abs(p.y - 5000) - 100) < 0.01).length; // biome-ignore format: one count
    expect([corner(o.owned[0]), corner(o.owned[1])]).toEqual([2, 2]);
  });

  // The partition's band takes nothing from a thicker drum, whether it ends in it from inside or outside, and the
  // drum's chords, which the joint moves by about 803 mm² in all, are no notch (review of #2477).
  const drumOf = (thickness: number, height: number): string =>
    `wall id=drum partition thickness ${thickness} height ${height} { (5000,3000) arc (5000,7000) radius 2000 arc (5000,3000) radius 2000 }`;
  const joints = (walls: string) =>
    mixedHeightJoints(wallOwnership(storeys(`plan "p" { units mm ${walls} }`)[0]?.walls ?? []));

  it.each(["(5000,5000) (7000,5000)", "(9000,5000) (7000,5000)", "(5000,5000) (6400,6400)", "(8000,8000) (6430,6430)"])(
    "a lower partition { %s } that ends in a round wall notches nothing",
    (line) => {
      expect(joints(`${drumOf(200, 3000)} wall id=in partition thickness 100 height 2100 { ${line} }`)).toEqual([]);
    },
  );

  it.each([
    ["inside", "(5000,5000) (7000,5000)"],
    ["outside", "(9000,5000) (7000,5000)"],
  ] as const)("a thicker lower wall from the %s notches the round one by the area it takes", (_, line) => {
    // It ends on the drum's centreline, and its 150 mm cap passes the far face: it takes the whole of the 200 mm drum
    // between y 4850 and 5150, about 300 × 200 mm². Exactly, from the two faces: F(r) = ∫√(r² − y²) dy over −150..150 = 150·√(r² − 150²) + r²·asin(150 / r); F(2100) − F(1900).
    const F = (r: number): number => 150 * Math.sqrt(r * r - 150 * 150) + r * r * Math.asin(150 / r);
    expect(Math.round(F(2100) - F(1900))).toBe(60057);
    const [j, ...rest] = joints(`${drumOf(200, 3000)} wall id=low partition thickness 300 height 2100 { ${line} }`);
    expect(rest).toEqual([]);
    expect([j?.owner.id, j?.notched.id]).toEqual(["low", "drum"]);
    expect(Math.abs((j?.lostMm2 ?? 0) - 60057)).toBeLessThan(200);
  });

  it("two arcs whose centres the joinery reads as one are one circle, wherever a cell's border falls", () => {
    // Two half drums, the west one 0.004 mm to the left, and a partition from inside that ends in one of them. Keyed
    // by cells of 0.015 mm the two were two circles, and a sliver of about 1,000 mm² (1.27e-4) was nobody's. What is
    // left is the joinery's own: it draws both halves about one centre, so up to 0.004 mm of a face 4 m across,
    // about 2e-6 of the solid.
    const half = (id: string, x: number, from: number, to: number): string =>
      `wall id=${id} exterior thickness 600 { (${x},${from}) arc (${x},${to}) radius 2000 }`;
    const west = half("west", 5000.007, 3000, 7000);
    const east = half("east", 5000.011, 7000, 3000);
    for (const [first, second] of [
      [west, east],
      [east, west],
    ])
      for (const end of ["(6900,5000)", "(3100,5000)", "(6400,3600)", "(6400,6400)", "(3600,3600)"]) {
        const src = `plan "p" { units mm\n${first}\n${second}\nwall id=in partition thickness 200 { (5000,5000) ${end} }\n}`;
        expect(tileError(wallOwnership(storeys(src)[0]?.walls ?? [])), `${first} ${end}`).toBeLessThan(1e-5);
      }
  });

  it("a round wall that many walls run into is cut in one pass, once at each corner", () => {
    // 300 walls, 30 mm thick, 1.2 degrees apart: each ends the solid's arc at two corners.
    const spokes = Array.from({ length: 300 }, (_, i) => {
      const t = (i / 300) * 2 * Math.PI;
      const at = (r: number): string =>
        `(${(50000 + r * Math.cos(t)).toFixed(2)},${(50000 + r * Math.sin(t)).toFixed(2)})`;
      return `wall partition thickness 30 { ${at(20000)} ${at(24000)} }`;
    });
    const src = `plan "p" { units mm
  wall id=drum exterior thickness 600 { (70000,50000) arc (30000,50000) radius 20000 arc (70000,50000) radius 20000 }
  ${spokes.join("\n  ")}
}`;
    let vertices = 0;
    const o = wallOwnership(storeys(src)[0]?.walls ?? [], (loops) => {
      const rings = tessellateLoops(loops);
      vertices += rings.reduce((n, r) => n + r.length, 0);
      return rings;
    });
    expect(tileError(o)).toBeLessThan(1e-9);
    // Four chords at most for each of the 600 arcs and the two halves' ends, on each of six readings, and the
    // straight walls' own corners: a count that grows with the walls, not with their square.
    expect(vertices).toBeGreaterThan(6 * 600);
    expect(vertices).toBeLessThan(6 * (8 * 604 + 300 * 8));
  });
});

describe("H1 on the shipped corpus", () => {
  const rows = EXAMPLES_LIST.flatMap(([n, s]) => storeys(s).map((ir) => ({ n, ir, o: wallOwnership(ir.walls) })));

  it("gives every wall a positive owned area (an empty owner means the group key drifted)", () => {
    const empty = rows.flatMap(({ n, o }) => o.owned.filter((w) => w.area <= 0).map((w) => `${n}:${w.wall.id}`));
    expect(empty).toEqual([]);
    expect(rows.reduce((s, r) => s + r.o.owned.length, 0)).toBeGreaterThan(250);
  });

  it("tiles each storey's solid: exactly on straight walls, within 5e-4 where arcs are tessellated", () => {
    for (const { n, ir, o } of rows) {
      const arcs = ir.walls.some((w) => w.arcs?.some(Boolean));
      expect(tileError(o), n).toBeLessThan(arcs ? 5e-4 : 1e-9);
    }
  });

  it("orients every piece consistently: outers one way, holes the other", () => {
    for (const { n, o } of rows) {
      for (const w of o.owned) {
        for (const p of w.pieces) {
          for (const h of p.holes) expect(Math.sign(signedArea(h)), n).toBe(-Math.sign(signedArea(p.outer)));
        }
      }
    }
  });

  it("lands every cut on an owned piece", () => {
    const missed = rows.flatMap(({ n, o }) =>
      o.cuts.flatMap((_, i) => (covered(o, cutPoint(o, i)) ? [] : [`${n}#${i}`])),
    );
    expect(missed).toEqual([]);
  });

  it("reports no mixed-height joint on any shipped example", () => {
    expect(rows.flatMap(({ n, o }) => mixedHeightJoints(o).map((m) => `${n}: ${m.message}`))).toEqual([]);
  });
});
