/**
 * The corner of two walls of the storey above over a thicker wall, at any angle (card RM9.440): the wall below stays at
 * its storey's height all round it, where a small piece past the two square ends used to go up to the roof alone.
 */
import { describe, expect, it } from "vitest";
import { adaptPlan, buildMesh, type Pt } from "../src/index.js";
import { where } from "../src/mesh/extrude.js";
import { checkShells } from "../src/node.js";
import { facing, heightAt, sharedVolumes } from "./probe.js";

const write = (ps: ReadonlyArray<readonly [number, number]>, mirror: number): string =>
  ps.map(([x, y]) => `(${Math.round(mirror * x)},${Math.round(y)})`).join(" ");
/** The loft's corner is at (0,0): one wall along x, the other `angle` degrees from it, over a house of that shape. */
function corner(angle: number, lower: number, [along, up]: readonly [number, number], mirror: number, joined = true) {
  const [c, s] = [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)];
  const at = (x: number, d: number) => [x + d * c, d * s] as const;
  const house = [at(0, 0), at(8000, 0), at(8000, 6000), at(0, 6000)];
  const [x0, x1] = [Math.min(...house.map((p) => p[0])) - 600, Math.max(...house.map((p) => p[0])) + 600];
  const y1 = 6000 * s + 600;
  const box = [
    [x0, -600],
    [x1, -600],
    [x1, y1],
    [x0, y1],
  ] as const;
  const walls = joined
    ? `wall id=shell exterior thickness ${lower} { ${write(house, mirror)} close }`
    : `wall id=w1 exterior thickness ${lower} { ${write([at(0, 0), at(8000, 0)], mirror)} }
       wall id=w2 exterior thickness ${lower} { ${write([at(0, 6000), at(0, 0)], mirror)} }`;
  const r = adaptPlan(`plan "Corner" { units mm
    level 1 "Ground" height 2600 {
      ${walls}
      room id=hall polygon ${write(house, mirror)}
      roof polygon ${write(box, mirror)} edges eave verge eave verge pitch 35 eaves 3400
    }
    level 2 "Loft" height 2400 {
      room id=loft polygon ${write([at(0, 0), at(3500, 0), at(3500, 3500), at(0, 3500)], mirror)}
      wall id=b exterior thickness ${up} { ${write([at(0, 3500), at(0, 0)], mirror)} }
      wall id=a exterior thickness ${along} { ${write([at(0, 0), at(3500, 0)], mirror)} }
    }
  }`);
  if (!r.ok) throw new Error(r.refusal.message);
  const mesh = buildMesh(r.scene);
  expect(checkShells(mesh).failures).toEqual([]);
  const below = mesh.nodes.filter((n) => n.kind === "wall" && n.level === 1);
  for (const n of below) expect(sharedVolumes(n.shells), n.key).toEqual([]);
  const faces = below.flatMap((n) => n.shells.flatMap((q) => facing(q, true)));
  const plans = r.scene.levels[0]!.walls.flatMap((w) => w.footprint);
  const topAt = (p: Pt): number => Math.max(...faces.map((f) => heightAt(f, p, true))) / 1000;
  const raised: string[] = [];
  for (let x = -700; x <= 700; x += 20)
    for (let y = -700; y <= 700; y += 20) {
      const p: Pt = [x * 1000 + 0.3, y * 1000 + 0.7];
      if (!plans.some((q) => where(p, q.outer) === true && !(q.holes ?? []).some((h) => where(p, h) === true)))
        continue;
      if (topAt(p) > 2601) raised.push(`${x},${y}`);
    }
  // Past the loft the same walls still reach the roof.
  const past = at(6000, 0);
  return { raised, past: topAt([mirror * past[0] * 1000 + 0.3, past[1] * 1000 + 0.7]) };
}

describe("a lower wall round the corner of the storey above", () => {
  const PAIRS = [
    [100, 200],
    [200, 100],
    [200, 200],
    [280, 100],
    [100, 280],
  ] as const;
  for (const angle of [45, 60, 75, 90, 105, 120, 135, 150, 170])
    it(`sends no post up at ${angle}°, whichever wall is thicker, mirrored too`, () => {
      for (const lower of [300, 400])
        for (const pair of PAIRS)
          for (const mirror of [1, -1]) {
            const { raised, past } = corner(angle, lower, pair, mirror);
            expect(raised, `${lower} under ${pair}, ${mirror}`).toEqual([]);
            expect(past).toBeGreaterThan(3200);
          }
    }, 30_000);

  it("nor at a sharp corner of unequal walls, one as thick as the wall below (card RM9.471)", () => {
    for (const angle of [15, 30, 31])
      for (const pair of [
        [300, 100],
        [100, 300],
        [300, 200],
      ] as const)
        expect(corner(angle, 300, pair, 1).raised, `${angle}, ${pair}`).toEqual([]);
  }, 30_000);

  it("nor where the wall below is two that share the corner", () => {
    for (const angle of [45, 59, 75, 80, 90, 105, 121, 150])
      for (const pair of PAIRS) expect(corner(angle, 300, pair, 1, false).raised, `${angle}, ${pair}`).toEqual([]);
  }, 30_000);
});

describe("what a post is not", () => {
  it("the end of a wall that runs on a little past the storey above goes up, however short", () => {
    for (const run of [60, 150, 500])
      for (const [t, lower] of [
        [200, 200],
        [100, 300],
      ] as const) {
        const r = adaptPlan(`plan "Stub" { units mm
          level 1 "Ground" height 2600 {
            wall id=s exterior thickness ${lower} { (0,0) (${3600 + run},0) }
            room id=hall at (0,0) size 8000x5000
            roof polygon (-600,-600) (8600,-600) (8600,5600) (-600,5600) edges eave verge eave verge pitch 35 eaves 3400
          }
          level 2 "Loft" height 2400 {
            room id=loft at (0,0) size 3500x3000
            wall id=u exterior thickness ${t} { (3500,3000) (3500,0) (0,0) }
          }
        }`);
        if (!r.ok) throw new Error(r.refusal.message);
        const wall = buildMesh(r.scene).nodes.find((n) => n.key === "L1/wall:s");
        const faces = wall?.shells.flatMap((q) => facing(q, true)) ?? [];
        const top = Math.max(...faces.map((f) => heightAt(f, [(3600 + run - 10) * 1000 + 0.3, 700.7], true))) / 1000;
        expect(top, `${run}, ${t} over ${lower}`).toBeGreaterThan(3200);
      }
  });

  /** The top (mm) of the ground floor's walls over (x, y), under the walls and the loft given, mirrored in x or not. */
  const topOver = (mirror: number, lower: ReadonlyArray<Run>, loft: Run, at: readonly [number, number]): number => {
    const wall = ([t, ps, close]: Run, k: number) =>
      `wall id=w${k} exterior thickness ${t} { ${write(ps, mirror)} ${close ? "close" : ""} }`;
    const ring = loft[1].length === 3 ? [...loft[1], [0, 3000] as const] : loft[1];
    const roof = write(
      [
        [-600, -600],
        [8600, -600],
        [8600, 5600],
        [-600, 5600],
      ],
      mirror,
    );
    const r = adaptPlan(`plan "End" { units mm
      level 1 "Ground" height 2600 {
        ${lower.map(wall).join("\n")}
        room id=hall at (${mirror > 0 ? 0 : -8000},0) size 8000x5000
        roof polygon ${roof} edges eave verge eave verge pitch 35 eaves 3400
      }
      level 2 "Loft" height 2400 { room id=loft polygon ${write(ring, mirror)}
        ${wall(loft, 9)} }
    }`);
    if (!r.ok) throw new Error(r.refusal.message);
    const mesh = buildMesh(r.scene);
    expect(checkShells(mesh).failures).toEqual([]);
    const faces = mesh.nodes
      .filter((n) => n.kind === "wall" && n.level === 1)
      .flatMap((n) => n.shells.flatMap((q) => facing(q, true)));
    return Math.max(...faces.map((f) => heightAt(f, [mirror * at[0] * 1000 + 0.3, at[1] * 1000 + 0.7], true))) / 1000;
  };
  type Run = readonly [number, ReadonlyArray<readonly [number, number]>, boolean?];
  const SQUARE = [
    [3500, 3000],
    [3500, 0],
    [0, 0],
  ] as const;
  const POINTED = [
    [0, -500],
    [3000, -500],
    [3500, 0],
    [1000, 2500],
    [0, 2500],
  ] as const;

  it("a second wall in line, a short return, and a wall under a corner that turns otherwise go up", () => {
    for (const mirror of [1, -1])
      for (const [lower, loft, at] of [
        [
          [
            [
              200,
              [
                [0, 0],
                [3700, 0],
              ],
            ],
            [
              200,
              [
                [3700, 0],
                [3900, 0],
              ],
            ],
          ],
          [200, SQUARE],
          [3700, 0],
        ],
        [
          [
            [
              300,
              [
                [0, 0],
                [3500, 0],
              ],
            ],
            [
              300,
              [
                [3500, 0],
                [3900, 0],
              ],
            ],
          ],
          [100, SQUARE],
          [3700, 0],
        ],
        [
          [
            [
              200,
              [
                [0, 0],
                [3700, 0],
                [3700, 200],
              ],
            ],
          ],
          [200, SQUARE],
          [3700, 150],
        ],
        [
          [
            [
              200,
              [
                [0, 0],
                [3700, 0],
              ],
            ],
            [
              200,
              [
                [3700, 0],
                [3700, 300],
              ],
            ],
          ],
          [200, SQUARE],
          [3700, 0],
        ],
        [
          [
            [
              200,
              [
                [0, 0],
                [3800, 0],
              ],
            ],
            [
              200,
              [
                [3500, 0],
                [3500, 3000],
              ],
            ],
          ],
          [200, SQUARE],
          [3700, 0],
        ],
        [
          [
            [
              300,
              [
                [0, 0],
                [4050, 0],
              ],
            ],
          ],
          [200, POINTED, true],
          [3900, 0],
        ],
        [
          [
            [
              200,
              [
                [0, 0],
                [3700, 0],
              ],
            ],
          ],
          [200, POINTED, true],
          [3680, 0],
        ],
      ] as ReadonlyArray<readonly [ReadonlyArray<Run>, Run, readonly [number, number]]>)
        expect(topOver(mirror, lower, loft, at), JSON.stringify([mirror, lower, loft[0]])).toBeGreaterThan(3200);
  });

  it("a corner the storey above is cut back from goes up", () => {
    const shell = [
      [0, 0],
      [7000, 0],
      [7000, 5000],
      [0, 5000],
    ] as const;
    for (const mirror of [1, -1])
      for (const lower of [300, 400])
        for (const c of [300, 400])
          for (const back of [[], [[c, c]]] as const) {
            const loft: Run = [100, [[c, 0], [4000, 0], [4000, 3000], [0, 3000], [0, c], ...back], true];
            const z = topOver(mirror, [[lower, shell, true]], loft, [-60, -60]);
            expect(z, `${mirror}, ${lower}, ${c}, ${back.length}`).toBeGreaterThan(3200);
          }
  });
});
