/** `dims auto` chains measure and stand off the building: `outdoor` ground moves neither what they say nor where they sit. */

import { describe, expect, it } from "vitest";
import { compile } from "../src/index.js";
import type { SceneNode } from "../src/scene.js";
import { CHAIN_BASE, CHAIN_STEP, SHEET_MM } from "../src/sheet.js";

/**
 * `dims auto` chains vs. `outdoor` ground (card SR7.1).
 *
 * The law: every chain is offset from the BUILDING's outer face by its slot,
 * `outer + dimFont · (CHAIN_BASE + slot · CHAIN_STEP)`, and spans the building's outer
 * corners, whatever ground the plan draws around it. Spelled out as the formula rather than as
 * a digest, so this is a statement about the arithmetic.
 *
 * Until SR7.1 a facade with ground beyond it pushed its whole chain stack past the furthest
 * ground (backlog 4.8). On a site plan that put every chain at the lot's edge, and every witness
 * line ran across the lawn, the pool or the river back to the wall it measures
 * (`examples/showcase/riverside-house.arch` gave all four modes up for hand dims). Each case
 * below is one that the old rule pushed, now pinned where the building puts it.
 */

/**
 * Every plan here declares `paper`+`scale`, so `dimFont` is `SHEET_MM.dimText × denom`
 * and does NOT move when a surface changes the drawing extent. Without a sheet the font
 * is derived from the drawing span, and adding a lawn would change the very offset the
 * assertion is measuring: the control and the case would no longer differ by one thing.
 */
const DENOM = 100;
const DIM_FONT = SHEET_MM.dimText * DENOM; // 250 plan mm
const slotOffset = (slot: number): number => DIM_FONT * (CHAIN_BASE + slot * CHAIN_STEP);

/** A 6000×4000 room in a 200 shell → the bottom facade's OUTER face sits at y = 4100. */
const BOTTOM_OUTER = 4100;

const plan = (body: string, mode = "overall"): string =>
  `plan "P" {
  units mm
  paper A2 landscape
  scale 1:${DENOM}
  dims auto ${mode}
  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  room id=r at (0,0) size 6000x4000 label "Room" uses living
${body}}
`;

const isLine = (
  n: SceneNode,
): n is SceneNode & { prim: { t: "line"; a: { x: number; y: number }; b: { x: number; y: number } } } =>
  n.prim.t === "line";

/**
 * The y of every BOTTOM chain baseline: a horizontal line on the `dims` pass that spans
 * more than 1000 mm and sits past the facade, i.e. a chain rather than one of its ticks
 * or a left chain's witness line. One entry per slot, ascending.
 */
function bottomChainYs(src: string): number[] {
  const scene = compile(src, { noCache: true }).scene;
  if (!scene) throw new Error("no scene");
  const ys = scene.nodes
    .filter((n) => n.layer === "dims")
    .filter(isLine)
    .filter((n) => n.prim.a.y === n.prim.b.y && Math.abs(n.prim.b.x - n.prim.a.x) > 1000 && n.prim.a.y > BOTTOM_OUTER)
    .map((n) => n.prim.a.y);
  return [...new Set(ys)].sort((p, q) => p - q);
}

/** The overall chain's number on the bottom facade (the one value the overall chain prints there). */
function bottomOverall(src: string): string[] {
  const scene = compile(src, { noCache: true }).scene!;
  return scene.nodes
    .filter((n) => n.layer === "dims" && n.prim.t === "text" && n.prim.at.y > BOTTOM_OUTER)
    .map((n) => (n.prim.t === "text" ? n.prim.value : ""));
}

describe("`dims auto` chains stand off the building, not the ground", () => {
  it("no `outdoor` at all → the chain sits one slot off the outer face", () => {
    expect(bottomChainYs(plan(""))).toEqual([BOTTOM_OUTER + slotOffset(2)]);
  });

  it("a surface beyond the facade leaves the chain exactly where the building puts it", () => {
    // A 3000-deep patio from y=4200 to y=7200, spanning the whole facade: the old rule pushed the
    // chain to 7200 + slotOffset(2).
    expect(bottomChainYs(plan(`  outdoor id=g patio at (0,4200) size 6000x3000\n`))).toEqual([
      BOTTOM_OUTER + slotOffset(2),
    ]);
  });

  it("several surfaces in the span, a polygon among them, change nothing either", () => {
    const src = plan(
      `  outdoor id=g1 patio at (0,4200) size 6000x2000\n` +
        `  outdoor id=g2 lawn at (0,7000) size 6000x3000\n` +
        `  outdoor id=g3 paving polygon (0,10200) (9000,10200) (9000,15200) (7000,15200) (7000,11200) (0,11200)\n`,
    );
    expect(bottomChainYs(src)).toEqual([BOTTOM_OUTER + slotOffset(2)]);
  });

  it("ground never enters what the chain MEASURES: the overall span is the building's, outer face to outer face", () => {
    // A lawn running 4 m past the east wall: the overall chain still reads 6200 (−100 … 6100).
    const src = plan(`  outdoor id=g lawn at (0,4200) size 10000x3000\n`);
    expect(bottomOverall(src)).toEqual(["6200"]);
    expect(bottomOverall(plan(""))).toEqual(["6200"]);
  });

  it("keeps the whole stack at its slots, with the slots' CHAIN_STEP spacing", () => {
    // `dims auto all` puts openings/axis/overall on slots 0/1/2. The shell runs
    // (0,0)→(6000,0)→(6000,4000)→(0,4000)→close, so the BOTTOM facade is the run from 10000 to
    // 16000 along the wall.
    const body = `  door id=d on shell at 13000 width 900 swing into r\n`;
    const clear = bottomChainYs(plan(body, "all"));
    const grounded = bottomChainYs(plan(`${body}  outdoor id=g deck at (0,4200) size 6000x2000\n`, "all"));
    expect(clear).toEqual([0, 1, 2].map((slot) => BOTTOM_OUTER + slotOffset(slot)));
    expect(grounded).toEqual(clear);
    expect(clear[1]! - clear[0]!).toBeCloseTo(CHAIN_STEP * DIM_FONT, 6);
    expect(clear[2]! - clear[1]!).toBeCloseTo(CHAIN_STEP * DIM_FONT, 6);
  });

  it("every mode: a site and ground on all four sides move no chain", () => {
    // The riverside case in small: a `site` boundary and ground on every side of the building.
    const ground =
      `  site { street north boundary (-3000,-3000) (9000,-3000) (9000,7000) (-3000,7000) }\n` +
      `  outdoor id=n lawn at (-3000,-3000) size 12000x2800\n` +
      `  outdoor id=s water at (-3000,4200) size 12000x2800\n` +
      `  outdoor id=w lawn at (-3000,-200) size 2800x4400\n` +
      `  outdoor id=e patio at (6200,-200) size 2800x4400\n` +
      `  window id=wn on shell at 3000 width 900\n` +
      `  door id=d on shell at 13000 width 900 swing into r\n`;
    for (const mode of ["overall", "rooms", "walls", "all"]) {
      const lines = (src: string) =>
        compile(src, { noCache: true })
          .scene!.nodes.filter((n) => n.layer === "dims")
          .filter(isLine)
          .map((n) => JSON.stringify(n.prim));
      // The same chains as with the ground removed, line for line.
      const bare = plan(
        ground
          .split("\n")
          .filter((l) => !/outdoor|site/.test(l))
          .join("\n"),
        mode,
      );
      expect(lines(plan(ground, mode)), mode).toEqual(lines(bare));
    }
  });

  it("`garden-house` is the shipped case: both storeys' bottom chains sit one slot off their facade", () => {
    // The facade's outer face is y = 13650 on both storeys. Before SR7.1, L1's chain stood past the
    // south planting bed (y 21700) and L2's past the balcony slab (y 15500).
    const src = `plan "G" {
  units mm
  paper A2 landscape
  scale 1:100
  dims auto overall
  level 1 {
    wall id=s exterior thickness 300 { (2500,4500) (14000,4500) (14000,13500) (2500,13500) close }
    room id=r at (2500,4500) size 11500x9000 label "R" uses living
    outdoor id=g1 patio at (2600,13700) size 4300x3300
    outdoor id=g2 planting at (2600,21100) size 11000x600
  }
  level 2 {
    wall id=s exterior thickness 300 { (2500,4500) (14000,4500) (14000,13500) (2500,13500) close }
    room id=r at (2500,4500) size 11500x9000 label "R" uses living
    outdoor id=g3 balcony at (9300,13700) size 4200x1800
  }
}
`;
    // `compile()` takes no `level` option: a multi-storey plan comes back in `pages[]`.
    const pages = compile(src, { noCache: true }).pages;
    expect(pages?.map((p) => p.level)).toEqual([1, 2]);
    const chainY = (level: number): number =>
      Math.max(
        ...pages!
          .find((p) => p.level === level)!
          .scene.nodes.filter((n) => n.layer === "dims")
          .filter(isLine)
          .filter((n) => n.prim.a.y === n.prim.b.y && Math.abs(n.prim.b.x - n.prim.a.x) > 1000 && n.prim.a.y > 13650)
          .map((n) => n.prim.a.y),
      );
    expect(chainY(1)).toBe(13650 + slotOffset(2));
    expect(chainY(2)).toBe(13650 + slotOffset(2));
  });
});
