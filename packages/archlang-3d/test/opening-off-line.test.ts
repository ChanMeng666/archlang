/**
 * What fills an opening stands in its hole (card RM8.8d): the core cuts the wall on the wall's own line for
 * an opening written a little beside it, so the frame, the glass and the leaf are built there too. Left at
 * the written point, a window 120 mm out lost its frame and glass to the clip against the hole.
 */
import { describe, expect, it } from "vitest";
import { adaptPlan, buildMesh, type Scene3D } from "../src/index.js";

const scene = (kind: string, x: number, y: number, wall: string): Scene3D => {
  const r = adaptPlan(`plan "P" {
  units mm
  grid 0
  ${wall}
  ${kind} id=o at (${x},${y}) width 900
}`);
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r.scene;
};

/** Without the place in the source, which a longer number moves. */
const built = (x: unknown): unknown => JSON.parse(JSON.stringify(x, (k, v) => (k === "span" ? undefined : v)));
const RING = "wall id=w exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }";
const OBLIQUE = "wall id=w exterior thickness 200 { (0,0) (3000,4000) }";

describe("an opening written beside its wall's line", () => {
  for (const kind of ["door", "window", "opening"]) {
    it(`is built as the one on the line: ${kind}`, () => {
      const on = scene(kind, 2500, 0, RING);
      for (const v of [1, -1, 50, 120, -300]) {
        const off = scene(kind, 2500, v, RING);
        expect(built(off.levels[0]?.openings), `${v}`).toEqual(built(on.levels[0]?.openings));
        expect(built(buildMesh(off).nodes), `${v}`).toEqual(built(buildMesh(on).nodes));
      }
      const slanted = scene(kind, 1500, 2000, OBLIQUE).levels[0]?.openings;
      expect(built(scene(kind, 1500 - 40, 2000 + 30, OBLIQUE).levels[0]?.openings)).toEqual(built(slanted));
    });
  }

  it("stands in the hole of the wall it names, however far the grid carried it", () => {
    const r = adaptPlan(`plan "P" {
  units mm
  grid 500
  wall id=w partition thickness 100 { (0,0) (3000,4000) }
  window id=o on w at 1500 width 1000
}`);
    if (!r.ok) throw new Error(JSON.stringify(r));
    expect(r.scene.levels[0]?.openings[0]).toMatchObject({
      centre: [840000, 1120000],
      jambs: [
        [540000, 720000],
        [1140000, 1520000],
      ],
    });
  });
});
