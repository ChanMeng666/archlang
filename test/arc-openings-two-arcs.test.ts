/**
 * An opening that stands across two arcs of one wall goes right through it (card RM9.628).
 *
 * The cut was the annular sector of the host arc alone. Past the host's end the wall's faces run on another
 * circle, so a skin of wall stayed across part of the hole. The oracle here never reads the cut: it walks the
 * wall's own centreline, steps across its thickness, and asks the joined outline whether there is wall.
 */
import { describe as suite, expect, it } from "vitest";
import { compile } from "../src/index.js";
import { joinWallSet } from "../src/wall-join.js";
import { arcOpeningSpan, polarPoint, type Arc } from "../src/geometry/arc.js";
import { edgeStart, loopsContain, openingCut, PointInterner } from "../src/geometry/band.js";
import { segmentsOfWall } from "../src/geometry.js";
import { resolvePlan } from "../src/resolve-full.js";
import type { RDoor, ROpening, RWall, RWindow } from "../src/ir.js";

type XY = readonly [number, number];
type Bend = { to: XY; r: number; way: "cw" | "ccw" };
interface Case {
  from: XY;
  bends: readonly Bend[];
  /** Where the opening stands. */
  at: XY;
  t: number;
}

/** Two arcs that meet at the top of the first, with one tangent there unless the case says otherwise. */
const CASES: Record<string, Case> = {
  "small radius, then large": {
    from: [-2900, 0],
    bends: [
      { to: [0, -2900], r: 2900, way: "cw" },
      { to: [6000, 3100], r: 6000, way: "cw" },
    ],
    at: [0, -2900],
    t: 300,
  },
  "large radius, then small": {
    from: [-6000, 3100],
    bends: [
      { to: [0, -2900], r: 6000, way: "cw" },
      { to: [2900, 0], r: 2900, way: "cw" },
    ],
    at: [0, -2900],
    t: 300,
  },
  "an S of one radius": {
    from: [-2900, 0],
    bends: [
      { to: [0, -2900], r: 2900, way: "cw" },
      { to: [2900, -5800], r: 2900, way: "ccw" },
    ],
    at: [0, -2900],
    t: 200,
  },
  "a corner between the two": {
    from: [-2900, 0],
    bends: [
      { to: [0, -2900], r: 2900, way: "cw" },
      { to: [3000, -2900], r: 4000, way: "ccw" },
    ],
    at: [0, -2900],
    t: 300,
  },
  "a short arc between two others": {
    from: [-2900, 0],
    bends: [
      { to: [0, -2900], r: 2900, way: "cw" },
      { to: [6000 * Math.sin(0.05), 3100 - 6000 * Math.cos(0.05)], r: 6000, way: "cw" },
      { to: [3000, -2000], r: 4000, way: "cw" },
    ],
    at: [0, -2900],
    t: 300,
  },
};

const TURNS = [0, 1, 2, 3].flatMap((q) => [false, true].map((mirror) => ({ q, mirror })));

const source = (c: Case, kind: string, q: number, mirror: boolean, width = 900): string => {
  const put = ([x, y]: XY): string => {
    let p: XY = [mirror ? -x : x, y];
    for (let i = 0; i < q; i++) p = [-p[1], p[0]];
    return `(${p[0]},${p[1]})`;
  };
  const way = (w: "cw" | "ccw") => (mirror ? (w === "cw" ? "ccw" : "cw") : w);
  const run = c.bends.map((b) => `arc ${put(b.to)} radius ${b.r} ${way(b.way)}`).join(" ");
  return `plan "P" {
  units mm
  grid 0
  wall id=w exterior thickness ${c.t} { ${put(c.from)} ${run} }
  ${kind} id=o at ${put(c.at)} width ${width} wall w
}`;
};

type Hosted = RDoor | RWindow | ROpening;
const read = (src: string) => {
  const out = compile(src, { noCache: true });
  expect(out.errors).toEqual([]);
  const els = resolvePlan(src).ir!.elements;
  const wall = els.find((e): e is RWall => e.kind === "wall")!;
  const opening = els.find((e): e is Hosted => e.kind === "door" || e.kind === "window" || e.kind === "opening")!;
  return { wall, opening, outline: joinWallSet([wall], [])!.result.outline };
};

/** Wall left inside the hole, and wall gone outside it, over points up to one and a half widths from its centre. */
const probe = (src: string) => {
  const { wall, opening, outline } = read(src);
  const host = opening.host!.arc!;
  const span = arcOpeningSpan(host, opening.at, opening.width);
  let [inside, outside, skin, lost, beyond] = [0, 0, 0, 0, 0];
  for (const s of segmentsOfWall(wall)) {
    const arc = s.arc!;
    const steps = Math.ceil((arc.r * Math.abs(arc.sweep)) / 7);
    for (let k = 0; k < steps; k++)
      for (const f of [-0.96, -0.6, 0, 0.6, 0.96]) {
        const p = polarPoint(arc.center, arc.start + (arc.sweep * (k + 0.5)) / steps, arc.r + (f * wall.thickness) / 2);
        if (Math.hypot(p.x - opening.at.x, p.y - opening.at.y) > 1.5 * opening.width) continue;
        const d = Math.atan2(p.y - span.center.y, p.x - span.center.x) - span.thc;
        const past = Math.abs(d - 2 * Math.PI * Math.round(d / (2 * Math.PI))) - span.half;
        if (Math.abs(past) * span.r < 5) continue; // on a jamb
        const solid = loopsContain(outline, p);
        if (past < 0) {
          inside++;
          if (arc.center.x !== host.center.x || arc.center.y !== host.center.y) beyond++;
          if (solid) skin++;
        } else {
          outside++;
          if (!solid) lost++;
        }
      }
  }
  return { inside, outside, beyond, skin, lost };
};

suite("an opening across two arcs of different curvature", () => {
  for (const [name, c] of Object.entries(CASES))
    for (const kind of ["door", "window", "opening"])
      it(`${name}: a ${kind} leaves no wall in its hole and takes none beside it, turned and mirrored`, () => {
        for (const { q, mirror } of TURNS) {
          const seen = probe(source(c, kind, q, mirror));
          expect({ q, mirror, skin: seen.skin, lost: seen.lost }).toEqual({ q, mirror, skin: 0, lost: 0 });
          // The probe reached the hole on both arcs and the wall on either side of it.
          expect(Math.min(seen.beyond, seen.inside - seen.beyond)).toBeGreaterThan(100);
          expect(seen.outside).toBeGreaterThan(300);
        }
      });

  it("the jambs stay on the host's own radial lines", () => {
    for (const c of Object.values(CASES)) {
      const { wall, opening } = read(source(c, "door", 0, false));
      const span = arcOpeningSpan(opening.host!.arc!, opening.at, opening.width);
      const corners = openingCut(wall, opening, new PointInterner())!.map(edgeStart);
      for (const th of [span.th0, span.th1]) {
        const on = corners.filter(
          (p) =>
            Math.abs((p.x - span.center.x) * Math.sin(th) - (p.y - span.center.y) * Math.cos(th)) < 0.02 &&
            (p.x - span.center.x) * Math.cos(th) + (p.y - span.center.y) * Math.sin(th) > 0,
        );
        expect(on).toHaveLength(2);
      }
    }
  });

  it("a ring of two arcs is cut through at the seam where it is drawn from, too", () => {
    // Two arcs over one chord, a lens: at each end the wall turns, and one of the ends is where the ring starts.
    const lens = (at: XY) => `plan "P" {
  units mm
  grid 0
  wall id=w exterior thickness 200 { (0,0) arc (8000,0) radius 5000 cw arc (0,0) radius 4500 cw }
  opening id=o at (${at[0]},${at[1]}) width 700 wall w
}`;
    for (const at of [
      [0, 0],
      [8000, 0],
    ] as const) {
      const { wall, opening } = read(lens(at));
      expect(openingCut(wall, opening, new PointInterner())!.length).toBeGreaterThan(4);
    }
  });
});

suite("every other opening on a curve is cut as before", () => {
  /** The host's own sector: the whole cut before this card, worked out here from the span. */
  const sector = (arc: Arc, o: Hosted, t: number) => {
    const s = arcOpeningSpan(arc, o.at, o.width);
    return [s.th0, s.th1].flatMap((th) => [arc.r - t / 2, arc.r + t / 2].map((r) => polarPoint(arc.center, th, r)));
  };
  const same: Record<string, string> = {
    "two arcs of one circle": source(
      {
        from: [-2900, 0],
        bends: [
          { to: [0, -2900], r: 2900, way: "cw" },
          { to: [2900, 0], r: 2900, way: "cw" },
        ],
        at: [0, -2900],
        t: 300,
      },
      "door",
      0,
      false,
    ),
    "an arc that runs on straight": `plan "P" {
  units mm
  grid 0
  wall id=w exterior thickness 300 { (-2900,0) arc (0,-2900) radius 2900 cw (4000,-2900) }
  door id=o on w at 4500 width 900
}`,
    "a jamb exactly where the two arcs meet": source(
      { ...CASES["small radius, then large"]!, at: atRun(450) },
      "door",
      0,
      false,
    ),
    "an opening over more tiny arcs than the cut follows": `plan "P" {
  units mm
  grid 0
  wall id=w exterior thickness 200 { (0,0) ${Array.from({ length: 80 }, (_, i) => `arc (${(i + 1) * 100},0) radius ${4000 + (i % 2)} ${i % 2 ? "ccw" : "cw"}`).join(" ")} }
  opening id=o at (4050,0) width 7000 wall w
}`,
    "a turn so sharp that the jamb's line misses a face": source(
      {
        from: [-6000, 3100],
        bends: [
          { to: [0, -2900], r: 6000, way: "cw" },
          { to: [500, -2400], r: 500, way: "cw" },
        ],
        at: [0, -2900],
        t: 300,
      },
      "door",
      0,
      false,
      1400,
    ),
  };
  for (const [name, src] of Object.entries(same))
    it(name, () => {
      const { wall, opening } = read(src);
      const cut = openingCut(wall, opening, new PointInterner())!;
      expect(cut).toHaveLength(4);
      for (const p of sector(opening.host!.arc!, opening, wall.thickness))
        expect(cut.some((e) => Math.hypot(edgeStart(e).x - p.x, edgeStart(e).y - p.y) < 0.02)).toBe(true);
    });
});

/** The point `back` mm along the first arc of "small radius, then large" before its end. */
function atRun(back: number): XY {
  const th = -Math.PI / 2 - back / 2900;
  return [2900 * Math.cos(th), 2900 * Math.sin(th)];
}
