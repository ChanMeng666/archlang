/**
 * A cooktop without an oven (card RM9.886, issue #2781). `hob` and `cooktop` are a cooking surface
 * set in a base unit; only `stove` has an oven under it, and its model does not move. The size,
 * symmetry and corner checks every family passes are `t0.test.ts`'s.
 */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  adaptPlan,
  assetFor,
  buildMesh,
  type MeshNode,
  type Part,
  partShell,
  type Shell,
  t0LocalParts,
  timeline,
} from "../src/index.js";
import { openEdges, signedVolume } from "../src/node.js";

function built(furniture: string) {
  const r = adaptPlan(
    `plan "t" { units mm grid 50
      wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }
      room id=k at (0,0) size 8000x5000 label "Kitchen"
      ${furniture} }`,
  );
  if (!r.ok) throw new Error(r.refusal.code);
  const mesh = buildMesh(r.scene);
  const node = (id: string): MeshNode => {
    const n = mesh.nodes.find((x) => x.id === id);
    if (!n) throw new Error(`no ${id}`);
    return n;
  };
  return { scene: r.scene, mesh, node };
}

const shellsOf = (parts: Part[] | null): Array<Shell | null> => (parts ?? []).map((p) => partShell(p));
const axis = (s: Shell, k: number): number[] => s.positions.filter((_, i) => i % 3 === k);
const slotsOf = (n: MeshNode): string[] => [...new Set(n.shells.map((s) => s.slot ?? "body"))].sort();

/** The slots seen from in front of a piece, by its own box: which part is nearest at `share` of the width, `y` mm up. */
function seen(n: MeshNode, turn: number, share: number, y: number): string | undefined {
  // The front of an unturned piece faces plan +y; `rotate` turns it clockwise on the page.
  const [across, along, sign] = ({ 0: [0, 2, 1], 90: [2, 0, -1], 180: [0, 2, -1], 270: [2, 0, 1] } as const)[
    turn as 0 | 90 | 180 | 270
  ];
  const all = n.shells.flatMap((s) => axis(s, across));
  const [lo, hi] = [Math.min(...all), Math.max(...all)];
  const floor = Math.min(...n.shells.flatMap((s) => axis(s, 1)));
  const [u, h] = [lo + (hi - lo) * share, floor + y * 1000];
  const holds = (s: Shell, k: number, v: number) => Math.min(...axis(s, k)) <= v && v <= Math.max(...axis(s, k));
  let best: { at: number; slot: string } | undefined;
  for (const s of n.shells) {
    if (!holds(s, across, u) || !holds(s, 1, h)) continue;
    const at = Math.max(...axis(s, along).map((v) => v * sign));
    if (!best || at > best.at) best = { at, slot: s.slot ?? "body" };
  }
  return best?.slot;
}

const TURNS = [0, 90, 180, 270] as const;

describe("RM9.886 a cooktop without an oven", () => {
  it("keeps the stove as it was, byte for byte", () => {
    // Measured on f62f98624, before the two were parted.
    const pins: Array<[number, number, string]> = [
      [300, 600, "a03fcdf4ed54f5b80befee23c03540a341c622809b1cbe6201d31d00419bb1a6"],
      [600, 600, "3f527597e548feea6e96cbd66bb1010feec47a79d3233ebef35b3be88d360d34"],
      [760, 635, "0bda902f6628747948149a7c5e7a84e971b8e4d4976784b6438392e1b19dee2b"],
      [1200, 600, "540acd9771ae4a69fccdcff2f77cd8591dd4c128a29f49a1838d71c6cc904cd4"],
    ];
    for (const [w, d, sha] of pins) {
      const now = createHash("sha256")
        .update(JSON.stringify(shellsOf(t0LocalParts("stove", w, d))))
        .digest("hex");
      expect(now, `stove ${w} × ${d}`).toBe(sha);
    }
  });

  it("builds hob and cooktop from one model and stove from another", () => {
    expect(["stove", "hob", "cooktop"].map(assetFor)).toEqual(["t0:stove", "t0:cooktop", "t0:cooktop"]);
  });

  it("is a counter's base unit under the stove's own cooking surface, from 300 to 1200 mm wide", () => {
    for (const [w, d, doors] of [
      [300, 600, 1],
      [600, 600, 1],
      [760, 635, 1],
      [900, 600, 2],
      [1200, 600, 2],
      [1200, 300, 2],
    ] as const) {
      const what = `${w} × ${d}`;
      const cooktop = t0LocalParts("cooktop", w, d) ?? [];
      const base = cooktop.filter((p) => p.y0 < 900);
      const top = cooktop.filter((p) => p.y0 >= 900);
      expect(base, what).toEqual(t0LocalParts("counter", w, d));
      expect(top, what).toEqual(t0LocalParts("stove", w, d)?.filter((p) => p.y0 >= 900));
      expect(
        top.map((p) => p.mat),
        what,
      ).toEqual(["screen", "metal", "metal", "metal", "metal"]);
      // One pull a door, each over a door front of the carcass's own paint.
      expect(
        base.filter((p) => p.mat === "metal"),
        what,
      ).toHaveLength(doors);
      for (const s of shellsOf(cooktop)) {
        expect(s && openEdges(s), what).toBe(0);
        expect(s && signedVolume(s), what).toBeGreaterThan(0);
      }
    }
  });

  for (const turn of TURNS) {
    for (const mirror of [false, true]) {
      it(`shows an oven door in front of a stove only, at rotate ${turn}${mirror ? " mirrored" : ""}`, () => {
        const row = (["stove", "hob", "cooktop"] as const).map(
          (c, i) =>
            `furniture ${c} id=${c}_x at (${1000 + 2000 * i},2000) size ${c === "cooktop" ? "760x635" : "600x600"}` +
            `${turn ? ` rotate ${turn}` : ""}${mirror ? " mirror" : ""}`,
        );
        const { node } = built(row.join("\n"));
        const at = (id: string) => [seen(node(id), turn, 0.5, 450), seen(node(id), turn, 0.5, 799)];
        expect(at("stove_x")).toEqual(["screen", "metal"]);
        // The door of a base unit, then the plain front above the oven bar's height.
        for (const id of ["hob_x", "cooktop_x"]) {
          expect(seen(node(id), turn, 0.5, 450), id).toBe("paint");
          expect(seen(node(id), turn, 0.5, 799), id).toBe("paint");
          expect(slotsOf(node(id)), id).toEqual(["metal", "paint", "rubber", "screen", "stone"]);
          // The one dark part is the glass, above the worktop.
          const floor = Math.min(...node(id).shells.flatMap((s) => axis(s, 1)));
          const glass = node(id).shells.filter((s) => s.slot === "screen");
          expect(
            glass.map((s) => Math.min(...axis(s, 1)) - floor),
            id,
          ).toEqual([900_000]);
        }
        expect(slotsOf(node("stove_x"))).toContain("appliance");
      });
    }
  }

  it("rises with the kitchen, before loose furniture, whichever word the plan writes", () => {
    const { mesh } = built(`
      furniture chair id=loose at (500,3000) size 450x450
      furniture cooktop id=top at (1000,100) size 600x600
      furniture hob id=hob at (3000,100) size 600x600
      furniture stove id=stove at (5000,100) size 600x600`);
    const rank = new Map(timeline(mesh).map((e) => [e.key, e.rank]));
    const of = (id: string) => rank.get(`L1/furniture:${id}`) as number;
    for (const id of ["top", "hob", "stove"]) expect(of(id), id).toBeLessThan(of("loose"));
  });

  it("stands as high as a worktop where a scene turns it off the square and it is a grey box", () => {
    for (const word of ["hob", "cooktop", "stove"]) {
      const { scene } = built(`furniture ${word} id=x at (2000,2000) size 600x600`);
      const turned = structuredClone(scene);
      const piece = turned.levels[0]?.furniture[0];
      if (!piece) throw new Error("no piece");
      piece.yawDeg = 45;
      const mesh = buildMesh(turned);
      const node = mesh.nodes.find((n) => n.id === "x") as MeshNode;
      expect(node.extras.asset, word).toBe("greybox");
      const ys = node.shells.flatMap((s) => axis(s, 1));
      expect(Math.max(...ys) - Math.min(...ys), word).toBe(900_000);
    }
  });
});
