/**
 * The width law of the soil band (card RM9.918; `wall … retaining left|right`, BW15.5): at every
 * sampled point along every edge the band is one wall thickness wide (half a thickness to 1.5
 * thicknesses off the centreline), and narrower only where another edge of the wall is the nearer.
 *
 * The expectation is read off the wall as written, never off the compiler's band code: on the normal
 * of each sampled point, each depth on the earth side is in the soil or not by the distances to the
 * wall's edges alone (stated here in closed form), and the drawn fill rings must hold the one and not
 * the other. A band that tapers from a far corner, as the report's did, loses depths nothing else is
 * near, so it is red at its first sample.
 */

import { describe as suite, expect, it } from "vitest";
import { compile, resolvePlan } from "../src/index.js";
import { segmentsOfWall } from "../src/geometry.js";
import { pointInPolygon } from "../src/geometry/polygon.js";

type Point = { x: number; y: number };
type Side = "left" | "right";
type Seg = ReturnType<typeof segmentsOfWall>[number];
const rad = (deg: number): number => (deg * Math.PI) / 180;
const r3 = (v: number): number => Math.round(v * 1000) / 1000 + 0;
const other = (s: Side): Side => (s === "left" ? "right" : "left");

/** One edge as a walk: `turn`° at its start (+ to the right of travel), then a straight `len`, or an
 *  arc of `R` through `sweep`° (+ curving right, `cw` on the page). */
type Step = { turn?: number } & ({ len: number } | { R: number; sweep: number });
/** A wall as its points and the arc reaching each (none on the first, nor on a straight edge). */
type Path = { p: Point; arc?: { R: number; cw: boolean; major: boolean } }[];

function walk(steps: Step[]): Path {
  let p = { x: 0, y: 0 };
  let th = 0;
  const out: Path = [{ p }];
  for (const s of steps) {
    th += rad(s.turn ?? 0);
    if ("len" in s) {
      p = { x: p.x + s.len * Math.cos(th), y: p.y + s.len * Math.sin(th) };
      out.push({ p });
    } else {
      const k = Math.sign(s.sweep);
      const c = { x: p.x - k * s.R * Math.sin(th), y: p.y + k * s.R * Math.cos(th) };
      th += rad(s.sweep);
      p = { x: c.x + k * s.R * Math.sin(th), y: c.y - k * s.R * Math.cos(th) };
      out.push({ p, arc: { R: s.R, cw: k > 0, major: Math.abs(s.sweep) > 180 } });
    }
  }
  return out;
}

type Pose = { rot: number; mirror: boolean; back: boolean };
/** The path turned, then mirrored in x, then walked from its other end; the marked side with it. */
function posed(path: Path, side: Side, { rot, mirror, back }: Pose): { path: Path; side: Side } {
  const [c, s] = [Math.cos(rad(rot)), Math.sin(rad(rot))];
  let out: Path = path.map((v) => {
    const x = (v.p.x * c - v.p.y * s) * (mirror ? -1 : 1);
    const arc = v.arc && { ...v.arc, cw: v.arc.cw !== mirror };
    return { p: { x, y: v.p.x * s + v.p.y * c }, arc };
  });
  if (back)
    out = out
      .map((_, i) => {
        const a = out[i + 1]?.arc;
        return { p: out[i]!.p, arc: a && { ...a, cw: !a.cw } };
      })
      .reverse();
  return { path: out, side: mirror !== back ? other(side) : side };
}
const wallOf = (path: Path, side: Side, t: number, tail = ""): string =>
  `wall id=w garden thickness ${t} retaining ${side} { ${path
    .map(({ p, arc }) => {
      const at = `(${r3(p.x)},${r3(p.y)})`;
      return arc ? `arc ${at} radius ${arc.R} ${arc.cw ? "cw" : "ccw"}${arc.major ? " major" : ""}` : at;
    })
    .join(" ")}${tail} }`;
const plan = (body: string): string => `plan "R" {\n  units mm\n  ${body}\n}\n`;

const hyp = (p: Point, q: Point): number => Math.hypot(p.x - q.x, p.y - q.y);
/** The distance from `p` to an edge's centreline. */
function distTo(p: Point, g: Seg): number {
  const ends = Math.min(hyp(p, g.a), hyp(p, g.b));
  if (g.arc) {
    const { center: c, r, start, sweep } = g.arc;
    const turn = (Math.atan2(p.y - c.y, p.x - c.x) - start) * Math.sign(sweep);
    const on = turn - 2 * Math.PI * Math.floor(turn / (2 * Math.PI)) <= Math.abs(sweep);
    return on ? Math.abs(hyp(p, c) - r) : ends;
  }
  const l = hyp(g.a, g.b);
  const along = ((p.x - g.a.x) * (g.b.x - g.a.x) + (p.y - g.a.y) * (g.b.y - g.a.y)) / l;
  return along < 0 || along > l
    ? ends
    : Math.abs((p.x - g.a.x) * (g.b.y - g.a.y) - (p.y - g.a.y) * (g.b.x - g.a.x)) / l;
}
/** The point `k` off an edge's centreline on the marked side, `t` (0 to 1) along it. */
function offEdge(g: Seg, t: number, k: number, side: Side): Point {
  const s = side === "right" ? k : -k;
  if (g.arc) {
    const { center: c, r, start, sweep } = g.arc;
    const a = start + sweep * t;
    const q = r - Math.sign(sweep) * s;
    return { x: c.x + q * Math.cos(a), y: c.y + q * Math.sin(a) };
  }
  const l = hyp(g.a, g.b);
  return {
    x: g.a.x + (g.b.x - g.a.x) * t - ((g.b.y - g.a.y) / l) * s,
    y: g.a.y + (g.b.y - g.a.y) * t + ((g.b.x - g.a.x) / l) * s,
  };
}
/** Each band's drawn outline; an arc edge of it as points close enough to sag under 0.1 mm. */
const ringsOf = (src: string): Point[][] => {
  const r = compile(src, { noCache: true });
  expect(
    r.diagnostics.filter((d) => d.severity === "error"),
    src,
  ).toEqual([]);
  return r.scene!.nodes.flatMap((n) => {
    if (n.layerName !== "L-PLNT") return [];
    if (n.prim.t === "polygon") return [n.prim.pts];
    if (n.prim.t !== "path") return [];
    const { start, edges } = n.prim.loops[0]!;
    const out: Point[] = [start];
    for (const e of edges) {
      const from = out.at(-1)!;
      if (e.t === "arc") {
        const a = Math.atan2(from.y - e.center.y, from.x - e.center.x);
        const b = Math.atan2(e.to.y - e.center.y, e.to.x - e.center.x);
        const k = e.sweep ? 1 : -1;
        const turn = (k * (b - a) + 4 * Math.PI) % (2 * Math.PI);
        const m = Math.ceil(turn * Math.sqrt(e.r)) + 1;
        for (let j = 1; j < m; j++) {
          const th = a + (k * turn * j) / m;
          out.push({ x: e.center.x + e.r * Math.cos(th), y: e.center.y + e.r * Math.sin(th) });
        }
      }
      out.push(e.to);
    }
    return [out];
  });
};

/** How an edge's neighbour runs on past its far end: a line, or the whole circle. A closed-form corner
 *  cut reads it so (a limit `wall-soil-band.ts` states), which matters only past a short neighbour. */
function distToRunOn(p: Point, q: Seg, far: "a" | "b"): number {
  if (q.arc) return Math.abs(hyp(p, q.arc.center) - q.arc.r);
  const [v, e] = far === "b" ? [q.a, q.b] : [q.b, q.a];
  const long = 1e6 / hyp(v, e);
  return distTo(p, { ...q, a: v, b: { x: v.x + (e.x - v.x) * long, y: v.y + (e.y - v.y) * long } });
}

interface Reading {
  /** Samples that must be soil, and those of them on a full-width ray. */
  soil: number;
  full: number;
  /** Samples excused only because a neighbour's run-on past its far end is nearer. */
  excused: number;
  /** Samples beside a corner (the neighbour within 1.5 thicknesses) that the closed form's cut leaves
   *  out: it is a straight line, and between an arc and another edge the points as far from both lie
   *  on a curve. Another rule's business; a law here holds their count down. */
  curved: number;
  wrong: string[];
}
/** Stations of an edge `l` long: 13 spread evenly, and more close to each end, where the cuts are. */
const stations = (l: number): number[] => [
  ...Array.from({ length: 13 }, (_, j) => j / 12),
  ...[30, 100, 200, 350, 600, 1000, 1600].flatMap((d) => (d < l / 2 ? [d / l, 1 - d / l] : [])),
];
/** Reads a wall's drawn bands against the law at each station, at five depths in the band and one past
 *  it. The side is the resolved wall's, so a mirrored placement is read on the side it turned to. */
function widthLaw(src: string): Reading {
  const w = resolvePlan(src).ir!.walls[0]!;
  const side = w.retaining!;
  const segs = segmentsOfWall(w);
  const rings = ringsOf(src);
  const h = w.thickness / 2;
  const n = segs.length;
  const out: Reading = { soil: 0, full: 0, excused: 0, curved: 0, wrong: [] };
  const covered = (p: Point): boolean => rings.some((r) => pointInPolygon(p.x, p.y, r));
  segs.forEach((g, i) => {
    const rest = segs.filter((_, e) => e !== i);
    const prev = i > 0 ? segs[i - 1] : w.closed ? segs[n - 1] : undefined;
    const next = i < n - 1 ? segs[i + 1] : w.closed ? segs[0] : undefined;
    for (const j of stations(g.arc ? g.arc.r * Math.abs(g.arc.sweep) : hyp(g.a, g.b))) {
      // Just inside the ends: a ray on a band's very end edge is on its outline.
      const t = Math.min(1 - 1e-4, Math.max(1e-4, j));
      let clear = true;
      for (const level of [1.15, 1.6, 2, 2.4, 2.85, 3.15]) {
        const k = level * h;
        // Past the centre of an arc that curves into the earth there is no such depth.
        if (g.arc && g.arc.sweep > 0 === (side === "right") && k > g.arc.r) break;
        const p = offEdge(g, t, k, side);
        // A ray-cut band keeps within h/16 of its limit twice over (the chord, and the stand-off near an
        // edge's earth-free side), and a depth changes the difference of two distances twice as fast.
        const near = Math.min(1 / 0, ...rest.map((q) => distTo(p, q)));
        clear &&= near > k + h / 4;
        if (!clear) break;
        const inBand = level < 3;
        const at = `edge ${i} at ${t.toFixed(3)}, depth ${k}: ${JSON.stringify(p)}`;
        const runOn = Math.min(prev ? distToRunOn(p, prev, "a") : 1 / 0, next ? distToRunOn(p, next, "b") : 1 / 0);
        if (inBand && runOn <= k + h / 4) {
          if (!covered(p)) out.excused++;
          clear = false;
        } else if (inBand) {
          out.soil++;
          if (level === 2.85) out.full++;
          if (covered(p)) continue;
          if (Math.min(near, runOn) <= 3 * h) out.curved++;
          else out.wrong.push(`no soil on ${at}`);
        } else if (covered(p) && ![g.a, g.b].some((v) => hyp(v, p) < 12 * h))
          out.wrong.push(`soil past the band on ${at}`);
      }
    }
  });
  return out;
}

/** Does an edge, having left another, come back within two thicknesses of it? Where a wall's own edges
 *  come close a ray-cut band draws only its first stretch (a known limit `test/retaining-band.test.ts`
 *  pins), so the law leaves such a wall out. */
function comesBack(src: string): boolean {
  const w = resolvePlan(src).ir!.walls[0]!;
  const segs = segmentsOfWall(w);
  return segs.some((g, i) =>
    segs.some((q, e) => {
      if (e === i) return false;
      const d = Array.from({ length: 81 }, (_, j) => distTo(offEdge(g, j / 80, 0, "right"), q));
      if (e < i) d.reverse();
      // Read towards the edge they share, or the nearer one: the distance must only fall.
      let low = 1 / 0;
      return d.some((v) => {
        low = Math.min(low, v);
        return low < 2 * w.thickness && v > low + 1;
      });
    }),
  );
}

const L = (len: number, turn = 0): Step => ({ len, turn });
const A = (R: number, sweep: number, turn = 0): Step => ({ R, sweep, turn });
/** Shapes by the corner they turn into an arc of `R` sweeping `sweep`°: a straight run, an arc at both
 *  ends, a polyline, edges shorter than the band is wide, and the same corner read at its other end.
 *  The number is the most samples the run-on of a short neighbour may excuse over all its walls. */
const SHAPES: [string, number, (turn: number, R: number, sweep: number) => Step[]][] = [
  ["a straight edge into an arc", 45, (t, R, s) => [L(8000), A(R, s, t)]],
  ["an arc into an arc", 45, (t, R, s) => [A(6000, 40), A(R, s, t)]],
  ["a straight edge between two arcs", 30, (t, R, s) => [A(3000, -30), L(6000, t), A(R, s, t)]],
  ["a polyline with an arc in it", 0, (t, R, s) => [L(3000), L(5000, 30), A(R, s, t), L(4000, -20)]],
  ["edges shorter than the band is wide", 100, (t, R, s) => [L(150), A(R, s, t), L(120, 20)]],
];
const POSES: Pose[] = [0, 90, 37, 211].flatMap((rot, i) => [
  { rot, mirror: i % 2 === 1, back: false },
  { rot, mirror: i % 2 === 0, back: true },
]);
const SIDES: Side[] = ["right", "left"];

suite("the soil band is one thickness wide wherever its own edge is the nearest (RM9.918)", () => {
  it("the report's wall: full width along the whole run, and the cut only at the corner", () => {
    const src = plan(
      "wall id=w exterior thickness 200 retaining right { (0,0) (20000,0) arc (18500,400) radius 3000 cw }",
    );
    const [straight] = ringsOf(src) as [Point[]];
    for (const x of [1, 5000, 10_000, 15_000, 18_000]) {
      expect(pointInPolygon(x, 299, straight), `x ${x}`).toBe(true);
      expect(pointInPolygon(x, 301, straight), `x ${x}`).toBe(false);
    }
    // The outer edge leaves y 300 where the arc is as near, and not before.
    const arc = segmentsOfWall(resolvePlan(src).ir!.walls[0]!)[1]!;
    const last = Math.max(...straight.filter((p) => Math.abs(p.y - 300) < 1e-6).map((p) => p.x));
    const reach = distTo({ x: last, y: 300 }, arc);
    expect(reach).toBeGreaterThan(300 - 0.01);
    // Near the arc's far end a cut stands a sixteenth of half a thickness back.
    expect(reach).toBeLessThan(300 + 100 / 16 + 0.01);
    expect(widthLaw(src).wrong).toEqual([]);
  });

  it.each(SHAPES)("%s: turned, mirrored and walked from either end", (_name, mostExcused, steps) => {
    let [read, soil, full, curved, excused] = [0, 0, 0, 0, 0];
    const wrong: string[] = [];
    let pose = 0;
    for (const turn of [175, 170, 150, 120, 60, -100, -170])
      for (const R of [1500, 3000, 12_000])
        for (const sweep of [5, 25, -5, -25])
          for (const side of SIDES) {
            const t = [200, 100, 300][pose % 3]!;
            const at = posed(walk(steps(turn, R, sweep)), side, POSES[pose++ % POSES.length]!);
            const src = plan(wallOf(at.path, at.side, t));
            if (comesBack(src)) continue;
            const r = widthLaw(src);
            read++;
            soil += r.soil;
            full += r.full;
            curved += r.curved;
            excused += r.excused;
            if (r.wrong.length) wrong.push(`${src}${r.wrong.length}: ${r.wrong[0]}`);
          }
    expect(wrong.slice(0, 5), `${wrong.length} of ${read} walls`).toEqual([]);
    expect(curved).toBeLessThanOrEqual(2);
    expect(excused).toBeLessThanOrEqual(mostExcused);
    // Non-vacuity: over 300 walls in all, each read at many depths, many of them on a full-width ray.
    expect(read).toBeGreaterThanOrEqual(80);
    expect(soil / read).toBeGreaterThan(60);
    expect(full / read).toBeGreaterThan(10);
  });

  it("a closed wall with an arc corner, either side", () => {
    for (const side of SIDES)
      for (const pose of POSES)
        for (const sweep of [20, -20]) {
          const at = posed(walk([L(9000), A(3000, sweep, 150), L(2500, -60)]), side, pose);
          const r = widthLaw(plan(wallOf(at.path, at.side, 200, " close")));
          expect([r.wrong, r.curved]).toEqual([[], 0]);
          expect(r.full).toBeGreaterThan(20);
        }
  });

  it("a component placed turned and mirrored keeps the width", () => {
    const body = wallOf(walk([L(20_000), A(3000, 29, 150)]), "right", 200);
    for (const placed of [
      "",
      " rotate 90",
      " rotate 180",
      " rotate 270",
      " mirror x",
      " mirror y",
      " rotate 90 mirror x",
    ]) {
      const r = widthLaw(plan(`component bank() {\n    ${body}\n  }\n  place bank() as b at (1000,2000)${placed}`));
      expect([r.wrong, r.curved], placed).toEqual([[], 0]);
      expect(r.full, placed).toBeGreaterThan(15);
    }
  });
});
