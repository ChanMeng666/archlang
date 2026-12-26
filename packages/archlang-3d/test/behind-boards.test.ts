/**
 * The board that closes a wing's eaves over the lower main roof goes on over the main wall (card RM9.558): the wall
 * went up to the wing's plane as far as the board's outer face, and its end showed in the board as a patch of wall.
 */
import { describe, expect, it } from "vitest";
import { adaptPlan, buildMesh, type Mesh3D } from "../src/index.js";
import { behindBoards, cheekBoards } from "../src/mesh/roof.js";
import { SlabCuts } from "../src/mesh/slab-cuts.js";
import { checkShells } from "../src/node.js";
import { inside, type V3 } from "./probe.js";

type P = [number, number];
/** A quarter turn, a mirror, or neither: a map of the plan, with the words a roof's direction takes under it. */
interface Turn {
  map: (p: P) => P;
  ridge: "x" | "y";
  rise: "right" | "left" | "up" | "down";
}
const TURNS: Record<string, Turn> = {
  "as written": { map: ([x, y]) => [x, y], ridge: "y", rise: "right" },
  mirrored: { map: ([x, y]) => [8000 - x, y], ridge: "y", rise: "left" },
  turned: { map: ([x, y]) => [y, x], ridge: "x", rise: "down" },
  "turned and mirrored": { map: ([x, y]) => [y, 8000 - x], ridge: "x", rise: "up" },
};
const ring = (t: Turn, ps: P[]): string => ps.map((p) => `(${t.map(p).join(",")})`).join(" ");
/** An 8 by 12 m house, its ridge along y, and a wing on its west with one slope that rises to it, y 6000 to 10000. */
const house = (t: Turn, { overhang = 400, main = 300, more = "" } = {}): string => `plan "Lean-to" {
  units mm
  height 2600
  wall id=main exterior thickness ${main} { ${ring(t, [
    [0, 0],
    [8000, 0],
    [8000, 12000],
    [0, 12000],
  ])} close }
  wall id=wing exterior thickness 300 { ${ring(t, [
    [0, 6000],
    [-3500, 6000],
    [-3500, 10000],
    [0, 10000],
  ])} close }
  ${more}
  roof overhang 500 wall main ridge ${t.ridge} pitch 38 eaves 2600
  roof overhang ${overhang} wall wing rise ${t.rise} pitch 12 eaves 2600
}`;

function built(src: string): Mesh3D {
  const r = adaptPlan(src);
  if (!r.ok) throw new Error(r.refusal.message);
  const mesh = buildMesh(r.scene);
  expect(checkShells(mesh).failures).toEqual([]);
  return mesh;
}
const tan = (d: number): number => Math.tan((d * Math.PI) / 180);
/** The undersides over the main wall, from the figures: each roof's `eaves` is at its wall's outer face. */
const wingUnder = (x: number): number => 2600 + (x + 3650) * tan(12) - 150;
const mainUnder = (x: number, half = 150): number => 2600 + (x + half) * tan(38) - 150;
const at = (t: Turn, x: number, y: number, z: number): V3 => {
  const [u, v] = t.map([x, y]);
  return [u * 1000, z * 1000, v * 1000];
};
const stands = (m: Mesh3D, p: V3): { board: boolean; wall: boolean } => ({
  board: m.nodes.some((n) => n.part === "cheek" && n.shells.some((s) => inside(s, p))),
  wall: m.nodes.some((n) => n.kind === "wall" && n.shells.some((s) => inside(s, p))),
});

describe.each(Object.entries(TURNS))("a lean-to beside the main roof, %s", (_, t) => {
  const mesh = built(house(t));
  it("its boards go on over the main wall, from the main roof's plane to its own", () => {
    // The two boards: 25 mm in from the wing's verges at y 5450 and 10550.
    for (const y of [5462, 10538])
      for (const x of [-140, 0, 140]) {
        const z = (mainUnder(x) + wingUnder(x)) / 2;
        for (const h of [mainUnder(x) + 5, z, wingUnder(x) - 5])
          expect(stands(mesh, at(t, x, y, h)), `${x},${y},${h}`).toEqual({ board: true, wall: false });
        expect(stands(mesh, at(t, x, y, mainUnder(x) - 5)), `${x},${y}`).toEqual({ board: false, wall: true });
      }
  });
  it("the wall behind them goes up to the wing's plane, and past them to the main one", () => {
    for (const [y, under] of [
      [5480, wingUnder],
      [10520, wingUnder],
      [5440, mainUnder],
      [10560, mainUnder],
    ] as const) {
      expect(stands(mesh, at(t, 0, y, under(0) - 5)), `${y}`).toEqual({ board: false, wall: true });
      expect(stands(mesh, at(t, 0, y, under(0) + 5)), `${y}`).toEqual({ board: false, wall: false });
    }
  });
});

/** The boards and the walls stand in no place both: read on a grid round `ys`, where they meet. */
const apart = (m: Mesh3D, t: Turn, ys: readonly number[]): void => {
  const both: number[][] = [];
  for (const y0 of ys)
    for (let y = y0 - 33.5; y <= y0 + 33.5; y += 3)
      for (const x of [-600, -400, -160, -149, -10, 149, 160, 400, 900])
        for (let z = 1500; z < 3600; z += 75) {
          const s = stands(m, at(t, x, y, z));
          if (s.board && s.wall) both.push([x, y, z]);
        }
  expect(both).toEqual([]);
};

describe.each(Object.entries(TURNS))("eaves no deeper than the board is thick (card RM9.584), %s", (_, t) => {
  // The side walls' faces are at y 5850 and 10150, the verges `eaves` past them.
  it.each([5, 10, 24, 25, 26, 60])(
    "of %i mm: the board goes over the main wall as far in as the side wall",
    (eaves) => {
      const mesh = built(house(t, { overhang: eaves }));
      for (const x of [-140, 0, 140]) {
        const h = (mainUnder(x) + wingUnder(x)) / 2;
        const deep = Math.min(eaves, 25);
        for (const d of [1, deep - 1]) {
          expect(stands(mesh, at(t, x, 10150 + eaves - d, h)), `${x},${d}`).toEqual({ board: true, wall: false });
          expect(stands(mesh, at(t, x, 5850 - eaves + d, h)), `${x},${d}`).toEqual({ board: true, wall: false });
        }
        // Behind it the wall is whole up to the wing's plane, and out past the verge there is neither.
        expect(stands(mesh, at(t, x, 10150 + eaves - deep - 1, h)), `${x}`).toEqual({ board: false, wall: true });
        expect(stands(mesh, at(t, x, 10150 + eaves + 1, h)), `${x}`).toEqual({ board: false, wall: false });
      }
      apart(mesh, t, [10150 + eaves, 5850 - eaves]);
    },
  );
});

it("whichever wall is written first has the corner, and the board is the same", () => {
  const [a, b] = [TURNS["as written"] as Turn, 10] as const;
  const src = house(a, { overhang: b }).split("\n");
  const [first, second] = [src.findIndex((l) => l.includes("id=main")), src.findIndex((l) => l.includes("id=wing"))];
  [src[first], src[second]] = [src[second] as string, src[first] as string];
  const mesh = built(src.join("\n"));
  const h = (mainUnder(0) + wingUnder(0)) / 2;
  expect(stands(mesh, at(a, 0, 10155, h))).toEqual({ board: true, wall: false });
  expect(stands(mesh, at(a, 0, 10145, h))).toEqual({ board: false, wall: true });
  apart(mesh, a, [10160, 5840]);
});

describe.each(Object.entries(TURNS))("at a dormer's two sides (card RM9.584), %s", (_, t) => {
  // The house without its wing. The dormer stands on the west wall between y 2000 and 6000: its plane is 2700 over the
  // floor at the wall's outer face, x -150, under 10 degrees; the main roof's 1720 there, under 38.
  const dormered = (more = ""): Mesh3D => {
    const [head, main, , , roof] = [0, 1, 2, 3, 4].map((k) =>
      k === 0
        ? 'plan "D" {\n  units mm\n  height 2600'
        : k === 1
          ? `wall id=main exterior thickness 300 { ${ring(t, [
              [0, 0],
              [8000, 0],
              [8000, 12000],
              [0, 12000],
            ])} close }`
          : k === 4
            ? `roof overhang 500 wall main ridge ${t.ridge} pitch 38 eaves 1720 dormer ${{ right: "left", left: "right", down: "up", up: "down" }[t.rise]} 2000 6000 eaves 2700 pitch 10`
            : "",
    );
    return built(`${head}\n${main}\n${more}\n${roof}\n}`);
  };
  const low = (x: number): number => 1720 + (x + 150) * tan(38) - 150;
  const high = (x: number): number => 2700 + (x + 150) * tan(10) - 150;
  const checked = (mesh: Mesh3D, deep = 25): void => {
    for (const x of [-140, 0, 140])
      for (const h of [low(x) + 5, (low(x) + high(x)) / 2, high(x) - 5]) {
        for (const y of [2001, 2000 + deep - 1, 5999, 5976])
          expect(stands(mesh, at(t, x, y, h)), `${x},${y},${h}`).toEqual({ board: true, wall: false });
        for (const y of [2000 + deep + 1, 5974])
          expect(stands(mesh, at(t, x, y, h)), `${x},${y},${h}`).toEqual({ board: false, wall: true });
        for (const y of [1999, 6001])
          expect(stands(mesh, at(t, x, y, h)), `${x},${y},${h}`).toEqual({ board: false, wall: false });
      }
    apart(mesh, t, [2000, 6000]);
  };
  it("the wall under the dormer ends behind the boards, not in them", () => checked(dormered()));
  it("a partition whose face is 10 mm in from the side stops the board there", () => {
    checked(
      dormered(
        `wall id=p partition thickness 100 { ${ring(t, [
          [0, 2060],
          [3000, 2060],
        ])} }`,
      ),
      10,
    );
  });
});

describe("where the board stays as it was", () => {
  const t = TURNS["as written"] as Turn;
  const mid = (m: Mesh3D, y: number, half = 150) => stands(m, at(t, 0, y, (mainUnder(0, half) + wingUnder(0)) / 2));

  it("a thicker main wall is covered too", () => {
    expect(mid(built(house(t, { main: 500 })), 10538, 250)).toEqual({ board: true, wall: false });
  });

  it("at eaves of 1 mm the wing's own side wall closes the side", () => {
    expect(mid(built(house(t, { overhang: 1 })), 10150.5)).toEqual({ board: false, wall: true });
  });

  it("an opening in it keeps its head: the other board is still whole", () => {
    // On the west side, y 10100 to 10900, across the board at y 10525 to 10550.
    const more = "window id=w at (0,10500) wall main width 800 sill 900 head 2200";
    const mesh = built(house(t, { more }));
    expect([mid(mesh, 10538), mid(mesh, 5462)]).toEqual([
      { board: false, wall: true },
      { board: true, wall: false },
    ]);
    expect(
      mesh.assumptions.filter((a) => a.rule.startsWith("head-at") || a.rule.startsWith("opening-omitted")),
    ).toEqual([]);
  });

  it("a casing that reaches the board under deep eaves is built as it was", () => {
    // Eaves of 1200: the board is at y 4650 to 4675, and the casing, 90 wide, starts at y 4660. Over the main roof's
    // plane, 2434 there, the board is in the way of its head, which is left out: the legs end at the door's 2900.
    const more = "door id=d at (0,5200) width 900 wall main head 2900";
    const mesh = built(house(t, { overhang: 1200, more }).replace("height 2600", "height 3000"));
    const casing = mesh.nodes.find((n) => n.key === "L1/door:d:casing");
    const tops = casing?.shells.flatMap((s) => s.positions.filter((_, i) => i % 3 === 1)) ?? [];
    expect(Math.max(...tops)).toBe(2_900_000);
  });

  it("eaves of 10 mm, whatever is left to spend: a wall that ends behind the board has the board over it", () => {
    const r = adaptPlan(house(t, { overhang: 10 }));
    if (!r.ok) throw new Error(r.refusal.message);
    const lv = r.scene.levels[0]!;
    const walls = lv.walls.map((w) => ({ id: w.id, plan: w.body, thickness: w.thickness, cuts: [] }));
    const behind = behindBoards(lv.roofs, walls, new SlabCuts());
    expect(behind.get("main")?.map((s) => s.shallow)).toEqual([true, true]);
    const roof = lv.roofs.find((q) => q.planes?.some((p) => p.edges.includes("cheek")))!;
    const [others, h] = [lv.roofs.filter((q) => q !== roof), (mainUnder(0) + wingUnder(0)) / 2];
    const stood = (cuts: SlabCuts, why: string): number => {
      const made = cheekBoards(roof, others, walls, 0, undefined, cuts, behind);
      for (const y of [5845, 10155])
        expect(
          made.shells.some((s) => inside(s, at(t, 0, y, h))),
          `${why}, ${y}`,
        ).toBe(true);
      return made.left;
    };
    let refused = 0;
    for (let left = 0; left <= 2400; left += 24) {
      const cuts = new SlabCuts();
      Object.assign(cuts, { remaining: left });
      const open = stood(cuts, `${left} left`);
      if (!cuts.refused) continue;
      refused++;
      expect(open).toBeGreaterThan(0);
    }
    expect(refused).toBeGreaterThan(5);
    expect(refused).toBeLessThan(101);
    // An allowance that is short stops the dearer cut of the whole board as well, so it alone cannot show a board cut at
    // the wall that was brought down for it (card RM9.608). A cut that does not resolve can: each in turn is made not to.
    let made = 0;
    for (let failing = 0; failing <= made; failing++) {
      const cuts = new SlabCuts();
      const cut = cuts.cut.bind(cuts);
      made = 0;
      cuts.cut = (...given) => (made++ === failing ? null : cut(...given));
      const open = stood(cuts, `cut ${failing} unresolved`);
      expect(open > 0, `cut ${failing}`).toBe(failing < made);
    }
    // For each of the two boards, what is past the shallow strip and the board itself.
    expect(made).toBeGreaterThanOrEqual(4);
  });

  it("without an allowance no wall is moved, and a wall over the length of a board breaks it", () => {
    const r = adaptPlan(house(t));
    if (!r.ok) throw new Error(r.refusal.message);
    const lv = r.scene.levels[0]!;
    const walls = lv.walls.map((w) => ({ id: w.id, plan: w.body, thickness: w.thickness, cuts: [] }));
    const spent = new SlabCuts();
    while (spent.charge(1_000_000));
    while (spent.charge(1));
    const unread: string[] = [];
    expect(behindBoards(lv.roofs, walls, spent, (roof) => unread.push(roof.id)).size).toBe(0);
    // The roof the boards are of: the ledger's `roof-cheek-walls-unresolved` names it.
    expect(unread).toEqual([lv.roofs[0]?.id]);
    expect([...behindBoards(lv.roofs, walls, new SlabCuts())].map(([id, s]) => [id, s.length])).toEqual([["main", 2]]);
    const thin = walls.map((w) => ({ ...w, thickness: 100_000 }));
    expect(behindBoards(lv.roofs, thin, new SlabCuts()).size).toBe(0);
  });
});
