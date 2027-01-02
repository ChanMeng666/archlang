/**
 * An opening that stands across two arcs of one wall goes right through it (card RM9.628), and so does one
 * that stands across an arc and a straight run, from either of them (card RM9.666a).
 *
 * The cut was the annular sector of the host arc alone. Past the host's end the wall's faces run on another
 * circle, so a skin of wall stayed across part of the hole. The oracle here never reads the cut: it walks the
 * wall's own centreline, steps across its thickness, and asks the joined outline whether there is wall.
 */
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint, renderAscii } from "../src/index.js";
import { joinWallSet } from "../src/wall-join.js";
import { arcOpeningSpan, polarPoint } from "../src/geometry/arc.js";
import { edgeStart, loopsContain, openingCut, PointInterner } from "../src/geometry/band.js";
import { segmentsOfWall } from "../src/geometry.js";
import { sha256 } from "./helpers/digest.js";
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

it.each([
  ["cw", false, "small radius, then large", false],
  ["ccw", true, "small radius, then large", false],
  ["corner", false, "a corner between the two", false],
  ["one face past the join", false, "small radius, then large", true],
] as const)("carves the compound cover in ASCII: %s", (_, mirror, name, tail) => {
  const src = source(CASES[name]!, "opening", 0, mirror);
  const c = compile(tail ? src.replace("at (0,-2900) width 900 wall w", "on w at 4100 width 900") : src);
  expect(c.errors).toEqual([]);
  const scene = c.scene!;
  const cover = scene.nodes.find((n) => n.layer === "openings" && n.prim.t === "path")!.prim;
  if (cover.t !== "path") throw Error("missing cover");
  expect(cover.loops[0]!.edges.length).toBe(tail ? 5 : 6);
  expect(renderAscii(scene, { cols: 160 }).match(/·/g)?.length).toBeGreaterThan(8);
});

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
  const host = opening.host!;
  const { at, width } = opening;
  const span = host.arc && arcOpeningSpan(host.arc, at, width);
  // The wall's direction at the opening's centre, which parallel jambs stand square to.
  const run = Math.hypot(host.b.x - host.a.x, host.b.y - host.a.y);
  const dir = span
    ? { x: -Math.sin(span.thc), y: Math.cos(span.thc) }
    : { x: (host.b.x - host.a.x) / run, y: (host.b.y - host.a.y) / run };
  let [inside, outside, skin, lost, beyond] = [0, 0, 0, 0, 0];
  for (const s of segmentsOfWall(wall)) {
    const { arc, a, b } = s;
    const long = arc ? arc.r * Math.abs(arc.sweep) : Math.hypot(b.x - a.x, b.y - a.y);
    const steps = Math.ceil(long / 7);
    for (let k = 0; k < steps; k++)
      for (const f of [-0.96, -0.6, 0, 0.6, 0.96]) {
        const off = (f * wall.thickness) / 2;
        const t = (k + 0.5) / steps;
        const p = arc
          ? polarPoint(arc.center, arc.start + arc.sweep * t, arc.r + off)
          : {
              x: a.x + (b.x - a.x) * t - ((b.y - a.y) / long) * off,
              y: a.y + (b.y - a.y) * t + ((b.x - a.x) / long) * off,
            };
        if (Math.hypot(p.x - at.x, p.y - at.y) > 1.5 * width) continue;
        let past: number;
        if (span && opening.jambs !== "parallel") {
          const d = Math.atan2(p.y - span.center.y, p.x - span.center.x) - span.thc;
          past = (Math.abs(d - 2 * Math.PI * Math.round(d / (2 * Math.PI))) - span.half) * span.r;
        } else past = Math.abs((p.x - at.x) * dir.x + (p.y - at.y) * dir.y) - width / 2;
        if (Math.abs(past) < 5) continue; // on a jamb
        const solid = loopsContain(outline, p);
        if (past < 0) {
          inside++;
          if (s.index !== host.index) beyond++;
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
  it("carries both radii through to the unpainted cover", () => {
    for (const kind of ["door", "opening"]) {
      const p = compile(source(CASES["small radius, then large"]!, kind, 0, false));
      expect(p.errors).toEqual([]);
      const cover = p.scene!.nodes.find(
        (n) => n.layer === (kind === "door" ? "doors" : "openings") && n.prim.t === "path" && !n.paint.stroke,
      )!.prim;
      if (cover.t !== "path") throw Error("missing curved cover");
      const rs = cover.loops[0]!.edges.flatMap((e) => (e.t === "arc" ? [Math.round(e.r)] : []));
      expect(rs.sort((a, b) => a - b)).toEqual([2750, 3050, 5850, 6150]);
    }
  });
  it("cuts both faces of a thin S across the full double door", () => {
    for (const { q, mirror } of TURNS) {
      const seen = probe(source({ ...CASES["an S of one radius"]!, t: 100 }, "door double", q, mirror, 1400));
      expect(seen.beyond).toBeGreaterThan(400);
      expect(seen).toMatchObject({ skin: 0, lost: 0 });
    }
  });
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

  it("the window jambs stay on the host's own radial lines", () => {
    for (const c of Object.values(CASES)) {
      const { wall, opening } = read(source(c, "window", 0, false));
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

  it("a ring of two arcs is cut through at both its joints, the one it is drawn from too", () => {
    for (const x of [0, 8000]) {
      const seen = probe(`plan "P" {
  units mm
  grid 0
  wall id=w exterior thickness 200 { (0,0) arc (8000,0) radius 4020 cw arc (0,0) radius 4200 cw }
  opening id=o at (${x},0) width 700 wall w
}`);
      expect({ x, skin: seen.skin, lost: seen.lost }).toEqual({ x, skin: 0, lost: 0 });
      expect(seen.beyond).toBeGreaterThan(100);
    }
  });
});

/** The cut is the host's own sector, worked out here from the span: the whole cut before this card. */
function expectHostSector(src: string): void {
  const { wall, opening } = read(src);
  const arc = opening.host!.arc!;
  const s = arcOpeningSpan(arc, opening.at, opening.width);
  const cut = openingCut(wall, opening, new PointInterner())!;
  expect(cut).toHaveLength(4);
  for (const th of [s.th0, s.th1])
    for (const r of [arc.r - wall.thickness / 2, arc.r + wall.thickness / 2]) {
      const p = polarPoint(
        arc.center,
        opening.jambs === "parallel" ? s.thc + Math.sign(th - s.thc) * Math.asin(opening.width / (2 * r)) : th,
        r,
      );
      expect(cut.some((e) => Math.hypot(edgeStart(e).x - p.x, edgeStart(e).y - p.y) < 0.02)).toBe(true);
    }
}

/** The wall of the first review: radius 2900 about (0,0) up to (0,-2900), then `rest`. */
const after = (rest: string): string => `(-2900,0) arc (0,-2900) radius 2900 cw ${rest}`;
const wallOf = (run: string, opening: string, t = 300): string => `plan "P" {
  units mm
  grid 0
  wall id=w exterior thickness ${t} { ${run} }
  ${opening}
}`;
/** An easing arc of radius 700 and 70 mm, then straight on along its tangent; and the same wall drawn from its other end. */
const EASED = after("arc (69.883,-2896.503) radius 700 cw (4049.9,-2497.169)");
const EASED_BACK = "(4049.9,-2497.169) (69.883,-2896.503) arc (0,-2900) radius 700 ccw arc (-2900,0) radius 2900 ccw";
const MIRRORED = "(2900,0) arc (0,-2900) radius 2900 ccw arc (-69.883,-2896.503) radius 700 ccw (-4049.9,-2497.169)";
const TURNED = "(0,-2900) arc (2900,0) radius 2900 cw arc (2896.503,69.883) radius 700 cw (2497.169,4049.9)";

suite("where the cut would go wrong past the joint it stays the host's own sector", () => {
  const kept: Record<string, string> = {
    "a sharp corner, the wall turned out of the opening's band": wallOf(
      after("arc (1000,-1900) radius 1000 ccw"),
      "window id=o on w at 4550 width 900",
    ),
    "a sharp corner the other way": wallOf(
      after("arc (1000,-3900) radius 1000 cw"),
      "window id=o on w at 4550 width 900",
    ),
    "a sharp corner and a wider opening": wallOf(
      after("arc (1000,-1900) radius 1000 ccw"),
      "opening id=o on w at 4300 width 1500",
    ),
  };
  kept["round tower"] = wallOf(
    after("arc (1200,-1300) radius 1000 ccw arc (0,-2900) radius 1000 ccw"),
    "door id=o on w at 4255 width 900",
  );
  kept["50 degree turn"] = wallOf(after("arc (1012,-1175) radius 6000 cw"), "window id=o on w at 4255 width 900");
  kept["tight return"] = wallOf(
    after("arc (51.96,-2870) radius 400 cw arc (1200,-1300) radius 1000 ccw"),
    "door id=o on w at 4255 width 900",
  );
  for (const [name, src] of Object.entries(kept)) it(name, () => expectHostSector(src));

  it("a jamb that falls on an arc before the straight run still follows the wall", () => {
    const src = wallOf(
      after("arc (1035.276,-2795.555) radius 5000 cw (3967.053,-2160.17)"),
      "door id=o on w at 4550 width 900",
    );
    const { wall, opening } = read(src);
    expect(openingCut(wall, opening, new PointInterner())!.length).toBeGreaterThan(4);
    expect(probe(src)).toMatchObject({ skin: 0, lost: 0 });
  });

  it("the glass goes the way the hole does", () => {
    const edges = (rest: string, opening: string) => {
      const { wall, opening: o } = read(wallOf(after(rest), opening));
      return [300, 60].map((breadth) => openingCut(wall, o, new PointInterner(), breadth)!.length > 4);
    };
    expect(edges("arc (700,-2200) radius 700 cw", "window id=o on w at 4550 width 1600")).toEqual([false, false]);
    expect(edges("arc (6000,3100) radius 6000 cw", "window id=o on w at 4550 width 1200")).toEqual([true, true]);
  });
});

suite("every other opening on a curve is cut as before", () => {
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
    "a jamb exactly where the two arcs meet": source(
      { ...CASES["small radius, then large"]!, at: atRun(2900 * Math.asin(450 / 2750)) },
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
  for (const [name, src] of Object.entries(same)) it(name, () => expectHostSector(src));
});

/** The point `back` mm along the first arc of "small radius, then large" before its end. */
function atRun(back: number): XY {
  const th = -Math.PI / 2 - back / 2900;
  return [2900 * Math.cos(th), 2900 * Math.sin(th)];
}

const spun = ([x, y]: XY, q: number, mirror: boolean): string => {
  let p: XY = [mirror ? -x : x, y];
  for (let i = 0; i < q; i++) p = [-p[1], p[0]];
  return `(${p[0]},${p[1]})`;
};
/** A wall's path as it is written, turned `q` quarters and mirrored. */
const spin = (run: string, q: number, mirror: boolean): string =>
  run
    .replace(/\((-?[\d.]+),(-?[\d.]+)\)/g, (_, x, y) => spun([+x, +y], q, mirror))
    .replace(/\bc?cw\b/g, (way) => (mirror ? (way === "cw" ? "ccw" : "cw") : way));

suite("an opening across an arc and a straight run (card RM9.666a)", () => {
  const TANGENT = after("(4000,-2900)");
  const TANGENT_BACK = "(-4000,-2900) (0,-2900) arc (2900,0) radius 2900 cw";
  /** Each wall, where its opening stands along it, and the least wall of another segment the hole takes. */
  const RUNS: Record<string, readonly [run: string, at: number]> = {
    "an arc, then straight": [TANGENT, 4500],
    "an arc, then straight, the opening on the joint": [TANGENT, 2900 * (Math.PI / 2)],
    "straight, then an arc": [TANGENT_BACK, 3800],
    "straight, then an arc, the opening on the joint": [TANGENT_BACK, 4000],
    "an easing arc, then straight": [EASED, 4550],
    "an easing arc, then straight, a millimetre on": [EASED, 4551],
    "straight, then an easing arc": [EASED_BACK, 4075.3],
    "an easing arc, then straight, from the straight run": [EASED, 4800],
    "an easing arc, then straight, mirrored": [MIRRORED, 4550],
    "an easing arc, then straight, turned": [TURNED, 4550],
    "two easing arcs, then straight": [
      after("arc (69.883,-2896.503) radius 700 cw arc (139.42,-2888.47) radius 900 cw (4049.9,-2397.169)"),
      4550,
    ],
    "a short straight between two arcs, both jambs past it": [
      `${after("(300,-2900)")} arc (3200,0) radius 2900 cw`,
      2900 * (Math.PI / 2) + 150,
    ],
    "a corner of 35 degrees": [after("(3276.6,-5194.3)"), 4400],
    "a corner of 35 degrees the other way": [after("(3276.6,-605.7)"), 4400],
    "a right angle further on, past the jamb": [after("(900,-2900) (900,-6000)"), 4500],
  };
  for (const [name, [run, at]] of Object.entries(RUNS))
    for (const [kind, width] of [
      ["door", 900],
      ["window", 900],
      ["opening", 1200],
    ] as const)
      it(`${name}: a ${kind} leaves no wall in its hole and takes none beside it, turned and mirrored`, () => {
        for (const { q, mirror } of TURNS)
          for (const t of [100, 300, 420]) {
            const seen = probe(wallOf(spin(run, q, mirror), `${kind} id=o on w at ${at} width ${width}`, t));
            expect({ q, mirror, t, skin: seen.skin, lost: seen.lost }).toEqual({ q, mirror, t, skin: 0, lost: 0 });
            expect(Math.min(seen.beyond, seen.inside - seen.beyond, seen.outside)).toBeGreaterThan(20);
          }
      });

  it("a jamb just before a corner takes the next segment's wall that stands in front of it", () => {
    // The inner faces meet 47 mm before the joint, and the jamb stands 20 mm before it.
    const src = wallOf(after("(3276.6,-605.7)"), `opening id=o on w at ${2900 * (Math.PI / 2) - 470} width 900`);
    expect(probe(src)).toMatchObject({ skin: 0, lost: 0 });
    const { wall, opening } = read(src);
    expect(openingCut(wall, opening, new PointInterner())!.length).toBeGreaterThan(4);
  });

  it("the glass stands in the hole", () => {
    for (const [run, at] of Object.values(RUNS)) {
      const { wall, opening } = read(wallOf(run, `window id=o on w at ${at} width 900`));
      const cut = openingCut(wall, opening, new PointInterner())!;
      const glass = openingCut(wall, opening, new PointInterner(), 60)!;
      // Every corner a hair in from the jamb, on both faces of the pane.
      const mid = { x: 0, y: 0 };
      for (const e of glass) {
        mid.x += edgeStart(e).x / glass.length;
        mid.y += edgeStart(e).y / glass.length;
      }
      for (const e of glass) {
        const p = edgeStart(e);
        expect(loopsContain([cut], { x: p.x + (mid.x - p.x) * 0.01, y: p.y + (mid.y - p.y) * 0.01 })).toBe(true);
      }
    }
  });

  it("the cut stays the straight host's rectangle where no curve meets it, or the corner is over 45 degrees", () => {
    const same: Record<string, string> = {
      "a jamb exactly on the joint": wallOf(TANGENT_BACK, "door id=o on w at 3550 width 900"),
      "a jamb short of the joint": wallOf(TANGENT_BACK, "door id=o on w at 3400 width 900"),
      "a corner of two straight runs, an arc further on": wallOf(
        "(0,0) (3000,0) (6000,1000) arc (8000,3000) radius 4000 cw",
        "door id=o on w at 3000 width 900",
      ),
      "a corner of 90 degrees": wallOf(
        "(-4000,-2900) (0,-2900) arc (2900,0) radius 2900 ccw",
        "door id=o on w at 3900 width 900",
      ),
      "a point off the wall": wallOf(TANGENT_BACK, "door id=o at (-100,-2300) width 900"),
    };
    for (const [name, src] of Object.entries(same)) {
      const { wall, opening } = read(src);
      const cut = openingCut(wall, opening, new PointInterner())!;
      expect({ name, edges: cut.map((e) => e.t) }).toEqual({ name, edges: ["line", "line", "line", "line"] });
    }
  });

  it("a segment shorter than the next corner takes off its inner face is not followed", () => {
    // 200 mm of a 450 thick wall, whose corner takes 225 mm: the joinery left wall in the hole and took some beside it.
    for (const [short, followed] of [
      [200, false],
      [240, true],
    ] as const) {
      const src = wallOf(
        `(${-short},-1400) (${-short},-2900) (0,-2900) arc (2900,0) radius 2900 cw`,
        "door id=o on w at 90% width 900",
        450,
      ).replace("on w at 90%", `on w at ${1500 + short + 270}`);
      const { wall, opening, outline } = read(src);
      const cut = openingCut(wall, opening, new PointInterner())!;
      expect(cut.length > 4).toBe(followed);
      const whole = joinWallSet([{ ...wall, openings: [] }], [])!.result.outline;
      let seen = 0;
      for (let x = -600; x < 900; x += 13)
        for (let y = -3200; y < -2300; y += 13) {
          if (!loopsContain(whole, { x, y })) continue;
          seen++;
          expect({ short, x, y, solid: loopsContain(outline, { x, y }) }).toEqual({
            short,
            x,
            y,
            solid: !loopsContain([cut], { x, y }),
          });
        }
      expect(seen).toBeGreaterThan(1000);
    }
  });

  it("an opening over more tiny segments than the cut follows stays its host's, and the work is charged", {
    timeout: 60_000,
  }, () => {
    const run = (n: number): string =>
      Array.from({ length: n }, (_, i) =>
        i % 2 ? `arc (${(i + 1) * 100},0) radius 4000 cw` : `(${(i + 1) * 100},0)`,
      ).join(" ");
    const { wall, opening } = read(wallOf(`(0,0) ${run(80)}`, "opening id=o at (4050,0) width 7000 wall w", 200));
    expect(openingCut(wall, opening, new PointInterner())!).toHaveLength(4);
    const near = read(wallOf(`(0,0) ${run(80)}`, "opening id=o at (4050,0) width 2000 wall w", 200));
    expect(openingCut(near.wall, near.opening, new PointInterner())!.length).toBeGreaterThan(30);
    const many = `plan "P" { units mm grid 0 wall id=w exterior thickness 200 { (0,0) ${run(100)} }
${Array.from({ length: 1200 }, (_, i) => `opening at (${4900 + i / 10},0) width 2000 wall w`).join("\n")} }`;
    expect(compile(many, { noCache: true }).diagnostics.map((d) => d.code)).toContain("E_DRAWING_LIMIT");
  });

  // SHA-256 of the SVG, `describe()` and `lint()` of a door, a window and a cased opening, measured on the
  // tree before this card: the walls for which the cut was first kept to the host's own (#2518, RM9.630).
  // Exception: "a tight inside corner" was remeasured for RM9.784 when the far door jamb followed the third arc.
  it.each([
    [
      "a sharp corner",
      "arc (1000,-1900) radius 1000 ccw",
      4550,
      900,
      "51ef5b21876c62834d3aafc8ed8d049cadff28a527dbf45c418c2b85e09f92c8",
    ],
    [
      "the long way round a tower",
      "arc (1200,-1300) radius 1000 ccw arc (0,-2900) radius 1000 ccw",
      4255,
      900,
      "63e2f0066882542fd3095e28e12cfcee28e9ba9afa7bf2ac50f9f7cb4d64b9ff",
    ],
    [
      "a joint at 50 degrees",
      "arc (1012,-1175) radius 6000 cw",
      4255,
      900,
      // RM9.820: overall size rounded to 0.01 mm (was 07335c55).
      "f3bba21193acf8fc0aabf89ed617bf2ad3409f52d624f3d20835b1805f9df85b",
    ],
    [
      "glass decided once",
      "arc (700,-2200) radius 700 cw",
      4550,
      1600,
      "fa218388894f7a7b820adca5b4007621ea59fdf96c1a7756dd3af40ca73d8f1e",
    ],
    [
      "a tight inside corner",
      "arc (51.96,-2870) radius 400 cw arc (2000,-1500) radius 3000 cw",
      4400,
      900,
      // RM9.820: overall size rounded to 0.01 mm (was 2f21c2c1).
      "272aac7b983c4c33711c2fb3824774db9c98c965ace289ebc9c78a9e6600db92",
    ],
  ] as const)("a wall of arcs is drawn as before the card: %s", (_, run, at, width, digest) => {
    const drawn = ["door", "window", "opening"].map((kind) => {
      const src = wallOf(after(run), `${kind} id=o on w at ${at} width ${width}`);
      return compile(src, { noCache: true }).svg + JSON.stringify(describePlan(src)) + JSON.stringify(lint(src));
    });
    expect(sha256(drawn.join(""))).toBe(digest);
  });

  it("the ASCII plan still shows the opening", () => {
    for (const [run, at] of [
      [TANGENT, 4500],
      [EASED, 4500],
      // Past the wall's own end, and where a corner takes the inner face of the straight run.
      ["(-2900,0) arc (0,-2900) radius 2900 cw (100,-2900)", 4450],
      ["(0,0) arc (1124.230,-496.633) radius 700 ccw (3018.512,-2822.939)", 919],
    ] as const) {
      const c = compile(wallOf(run, `opening id=o on w at ${at} width 900`));
      expect(renderAscii(c.scene!, { cols: 160 }).match(/·/g)?.length).toBeGreaterThan(8);
    }
  });
});
