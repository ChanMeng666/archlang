/**
 * The label placer's own-edge relief (card SR7.74k) and the grid its line reads go through (card
 * SR7.74i), each pinned on its own, not only through the corpus.
 *
 * The relief moves an `outdoor` surface's label off the lines the surface draws of its own (its
 * outline, its railings) only to a place NO MORE CROWDED than where it stands. The first suite holds
 * both sides of that rule on a synthetic ground the pass is handed directly: with every place off
 * the rail more crowded the label stays on it, and with a clear place it moves.
 *
 * `edgeLines` (and `chainLines`) keep their spans in a grid, so a read visits only the spans in the
 * cells its box touches. The second suite compares every answer with the full scan over seeded
 * spans and queries: lines and stroked outlines, zero-length lines, boxes that only touch a span's
 * extent, zero-size boxes, rotated text, and coordinates the grid cannot hold.
 */

import { describe, expect, it } from "vitest";
import { newCompileWork } from "../src/compile-work.js";
import type { ResolvedPlan } from "../src/ir.js";
import { chainReadBox, edgeLines, strokesEnter } from "../src/label-fit.js";
import { CLEARANCE, labelBox, relocateLabels } from "../src/label-placement.js";
import type { Point } from "../src/ast.js";
import type { RenderSizes, SceneNode, ScenePrim } from "../src/scene.js";

type TextPrim = Extract<ScenePrim, { t: "text" }>;

const FONT = 250;
/** A 4000 × 3000 ground, its label centred on a rail drawn across it at y 1500. */
const RING: Point[] = [
  { x: 0, y: 0 },
  { x: 4000, y: 0 },
  { x: 4000, y: 3000 },
  { x: 0, y: 3000 },
];
const ANCHOR: Point = { x: 2000, y: 1500 };

const label = (): SceneNode => ({
  layer: "labels",
  prim: { t: "text", at: { ...ANCHOR }, value: "Balcony", size: FONT, anchor: "middle", baseline: "central" },
  paint: {},
});
const block = (x0: number, y0: number, x1: number, y1: number): SceneNode => ({
  layer: "furniture",
  prim: {
    t: "polygon",
    pts: [
      { x: x0, y: y0 },
      { x: x1, y: y0 },
      { x: x1, y: y1 },
      { x: x0, y: y1 },
    ],
  },
  paint: {},
});

/**
 * Places the ground's label, the nodes before it standing as drawn; returns where its text is drawn
 * and how many of its own edge lines run through it there.
 */
function place(drawn: SceneNode[]): { at: Point; onEdges: number } {
  const nodes = drawn.slice();
  const from = nodes.length;
  nodes.push(
    {
      layer: "furniture",
      prim: { t: "line", a: { x: 0, y: 1500 }, b: { x: 4000, y: 1500 } },
      paint: { stroke: "#000" },
    },
    label(),
  );
  const edges = edgeLines(nodes, from, nodes.length)!;
  relocateLabels(
    nodes,
    [{ ring: RING, anchor: ANCHOR, fixed: false, edges, from, to: nodes.length }],
    { walls: [] } as unknown as ResolvedPlan,
    { roomFont: FONT } as RenderSizes,
  );
  const prim = nodes[nodes.length - 1]!.prim as TextPrim;
  return { at: prim.at, onEdges: edges.through(prim) };
}

describe("the own-edge relief moves a label only to a place no more crowded (card SR7.74k)", () => {
  it("a clear place on the ground: the label leaves its rail", () => {
    const r = place([]);
    expect(r.at).not.toEqual(ANCHOR);
    expect(r.onEdges).toBe(0);
  });

  it("every place off the rail more crowded: the label stays on it", () => {
    // Furniture all round the label's own box, standing just over the clearance off it: where it is
    // drawn the label is clear of everything, and every place that clears the rail runs into the
    // furniture. The test above is this ground without the furniture, so places off the rail exist.
    const r0 = labelBox(label().prim)!;
    const m = FONT * CLEARANCE + 40;
    const [x0, y0, x1, y1] = [r0.x - m, r0.y - m, r0.x + r0.w + m, r0.y + r0.h + m];
    const r = place([
      block(-500, -500, 4500, y0),
      block(-500, y1, 4500, 3500),
      block(-500, y0, x0, y1),
      block(x1, y0, 4500, y1),
    ]);
    expect(r.at).toEqual(ANCHOR);
    expect(r.onEdges).toBe(1);
  });
});

/* -------------------------------------------------------------------------------------------- */

/** A fixed linear congruential sequence in [0, 1): the cases are the same on every run. */
function sequence(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}

interface Span {
  a: Point;
  b: Point;
}

/** The extent `near` gives a one-stroke span, as `edgeLines` writes it. */
const extentOf = ({ a, b }: Span) => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  w: Math.abs(b.x - a.x),
  h: Math.abs(b.y - a.y),
});

/** The span's extent meets the box (closed: touching counts), compared on its ends, never `x + w`. */
const meets = ({ a, b }: Span, q: { x: number; y: number; w: number; h: number }): boolean =>
  !(
    Math.max(a.x, b.x) < q.x ||
    q.x + q.w < Math.min(a.x, b.x) ||
    Math.max(a.y, b.y) < q.y ||
    q.y + q.h < Math.min(a.y, b.y)
  );

describe("the line reads' grid gives the full scan's answers (card SR7.74i)", () => {
  it("through and near over seeded spans and queries, and each read charged at most once per span", () => {
    const rnd = sequence(20261207);
    const pick = <T>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)]!;
    const coord = (): number =>
      pick([
        () => Math.round(rnd() * 20) * 500,
        () => rnd() * 10000 - 2000,
        () => 1000,
        () => 0,
        () => -0,
        () => 3000.0000000001,
        () => 1e15 * (rnd() - 0.5),
        () => 1e301 * (rnd() < 0.5 ? 1 : -1),
      ])();
    let reads = 0;
    let crossed = 0;
    let found = 0;
    let touching = 0;
    for (let t = 0; t < 400; t++) {
      const nodes: SceneNode[] = [];
      const n = 1 + Math.floor(rnd() * 30);
      for (let i = 0; i < n; i++) {
        const r = rnd();
        if (r < 0.25) {
          const k = 3 + Math.floor(rnd() * 4);
          const pts = Array.from({ length: k }, () => ({ x: coord(), y: coord() }));
          const stroke = pick(["#000", "none", undefined]);
          nodes.push({ layer: "furniture", prim: { t: "polygon", pts }, paint: stroke ? { stroke } : {} });
        } else if (r < 0.35) {
          const p = { x: coord(), y: coord() };
          nodes.push({ layer: "furniture", prim: { t: "line", a: p, b: { ...p } }, paint: {} });
        } else {
          const a = { x: coord(), y: coord() };
          const b = { x: pick([1000, coord()]), y: coord() };
          nodes.push({ layer: "furniture", prim: { t: "line", a, b }, paint: {} });
        }
      }
      // The full scan's spans, in node order: a line, or each edge of an outline that is stroked.
      const spans: Span[] = [];
      for (const { prim, paint } of nodes) {
        if (prim.t === "line") spans.push({ a: prim.a, b: prim.b });
        else if (prim.t === "polygon" && paint.stroke !== undefined && paint.stroke !== "none")
          for (let k = 0; k < prim.pts.length; k++)
            spans.push({ a: prim.pts[k]!, b: prim.pts[(k + 1) % prim.pts.length]! });
      }
      const work = newCompileWork();
      const lines = edgeLines(nodes, 0, nodes.length, work);
      if (spans.length === 0) {
        expect(lines).toBeUndefined();
        continue;
      }
      for (let q = 0; q < 30; q++) {
        const prim: TextPrim = {
          t: "text",
          at: { x: coord(), y: coord() },
          value: pick(["Balcony", "5.9 m²", "X"]),
          size: pick([100, 250, 1e6]),
          anchor: "middle",
          baseline: "central",
          ...(rnd() < 0.25 ? { rotate: pick([90, -90, 45, 30]) } : {}),
        };
        const rect = chainReadBox(prim).rect;
        const want = spans.filter((s) => strokesEnter([s], rect)).length;
        const before = work.labelChainReads;
        expect(lines!.through(prim)).toBe(want);
        expect(work.labelChainReads - before).toBeLessThanOrEqual(spans.length);
        reads++;
        if (want > 0) crossed++;

        // A box that only touches a span's extent at its far edge, one beside it, a point on its
        // corner, or anywhere.
        const s0 = pick(spans);
        const e0 = extentOf(s0);
        const box = pick([
          () => ({ x: Math.max(s0.a.x, s0.b.x), y: e0.y, w: rnd() * 3000, h: rnd() * 3000 }),
          () => ({ x: e0.x - 500, y: e0.y - 500, w: 500, h: 500 }),
          () => ({ x: e0.x, y: e0.y, w: 0, h: 0 }),
          () => ({ x: coord(), y: coord(), w: rnd() * 5000, h: pick([0, rnd() * 5000]) }),
        ])();
        const near = spans.filter((s) => meets(s, box)).map((s) => ({ line: extentOf(s), strokes: [extentOf(s)] }));
        expect(lines!.near(box)).toEqual(near);
        if (near.length > 0) found++;
        if (box.w === 0 || box.x === Math.max(s0.a.x, s0.b.x)) touching++;
      }
    }
    // Not vacuous: reads that cross spans, near queries that find spans, and boxes on an edge.
    expect(reads).toBeGreaterThan(10_000);
    expect(crossed).toBeGreaterThan(1_000);
    expect(found).toBeGreaterThan(1_000);
    expect(touching).toBeGreaterThan(1_000);
  }, 30_000);
});
