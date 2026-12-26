/** `dims auto` measures the plan after the demolition: no chain, radius or thickness figure reads a wall that comes out (RM9.544). */

import { noLine } from "./helpers/thickness-line.js";
import { describe, expect, it } from "vitest";
import { compile, describe as describePlan } from "../src/index.js";
import type { Scene } from "../src/scene.js";

const dims = (src: string): string[] => {
  const out = compile(src, { noCache: true });
  expect(out.errors).toEqual([]);
  return (out.scene as Scene).nodes.flatMap((n) => (n.layer === "dims" && n.prim.t === "text" ? [n.prim.value] : []));
};

/** An 8 × 5 m house whose left facade is replaced, and `extra` walls that come out. */
const house = (mode: string, gone = "", more = "") => `plan "S" {
  units mm
  ${gone}
  wall id=nw exterior thickness 200 status new { (0,5000) (0,0) }
  wall id=e exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) }
  room id=liv at (0,0) size 8000x5000 uses living
  door id=front on e at 17000 width 900 swing into liv
  window on e at 4000 width 1200
  dims auto ${mode}
  ${more}
}`;
const THICK = "wall id=old exterior thickness 400 status demolish { (0,5000) (0,0) }";
const PORCH = "wall id=porch exterior thickness 400 status demolish { (8000,0) (11000,0) (11000,5000) (8000,5000) }";
const SPINE = "wall id=spine partition thickness 300 status demolish { (4000,0) (4000,5000) }";
const CURVE = "wall id=bow partition thickness 100 status demolish { (2000,0) arc (2000,5000) radius 3000 cw }";

describe("dims auto reads only the walls that stay", () => {
  it("the overall chain, `dim faces` and bbox_outer say one number", () => {
    const src = house("overall", THICK, "dim faces (0,2000)->(8000,2000) offset 0");
    const { w, h } = describePlan(src).bbox_outer!;
    expect([w, h]).toEqual([8200, 5200]);
    // The hand dimension, then the bottom and the left chain.
    expect(dims(src)).toEqual([`${w}`, `${w}`, `${h}`]);
  });

  for (const mode of ["all", "walls", "rooms", "overall"])
    for (const [name, gone] of Object.entries({
      THICK,
      PORCH,
      SPINE,
      CURVE,
      all: [THICK, PORCH, SPINE, CURVE].join("\n  "),
    }))
      it(`dims auto ${mode}: ${name} marked \`demolish\` says what deleting it says`, () => {
        expect(dims(house(mode, gone))).toEqual(dims(house(mode)));
        // The control: standing, the wall is dimensioned.
        if (mode === "walls" && name === "SPINE")
          expect(dims(house(mode, gone.replace(" status demolish", "")))).toContain("300");
      });

  it("a thickness figure still keeps off the dashes of a wall that comes out", () => {
    // Across the middle of the longest 200 wall, where the figure stands with nothing in the way.
    const at = (gone: string) => {
      const s = compile(noLine(house("all", gone)), { noCache: true }).scene as Scene;
      return s.nodes.flatMap((n) =>
        n.layer === "dims" && n.prim.t === "text" && n.prim.value === "200" ? [n.prim.at] : [],
      );
    };
    const [free] = at("");
    const [kept] = at(`wall id=x partition thickness 100 status demolish { (${free!.x},0) (${free!.x},5000) }`);
    expect(Math.abs(kept!.x - free!.x)).toBeGreaterThan(50);
  });
});
