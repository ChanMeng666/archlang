/**
 * The board that closes a wing's eaves over the lower main roof goes on over the main wall (card RM9.558): the wall
 * went up to the wing's plane as far as the board's outer face, and its end showed in the board as a patch of wall.
 */
import { describe, expect, it } from "vitest";
import { adaptPlan, buildMesh, type Mesh3D } from "../src/index.js";
import { behindBoards } from "../src/mesh/roof.js";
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

describe("where the board stays as it was", () => {
  const t = TURNS["as written"] as Turn;
  const mid = (m: Mesh3D, y: number, half = 150) => stands(m, at(t, 0, y, (mainUnder(0, half) + wingUnder(0)) / 2));

  it("a thicker main wall is covered too", () => {
    expect(mid(built(house(t, { main: 500 })), 10538, 250)).toEqual({ board: true, wall: false });
  });

  it("the wing's own side wall in it, at eaves of 10 mm, closes the side", () => {
    // The verge at y 10160, the side wall's face at 10150: the main wall keeps its end there.
    expect(mid(built(house(t, { overhang: 10 })), 10155)).toEqual({ board: false, wall: true });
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
