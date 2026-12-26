/**
 * The depth of a `void … polygon` railing (CRF1): a quarter of the least clear span behind a
 * railed edge, never more than six pens, read off the ring and not off its grid cells.
 *
 * The cells are the grid the ring's own corners make, so a small step anywhere in the ring makes
 * thin cells across it. The depth used to be a quarter of the narrowest cell: a 40 mm jog left a
 * railing 10 mm deep on every edge. Each ring below gave such a depth; each case states the old
 * figure beside the one it asserts.
 *
 * Held here: the four rings' clear span and drawn depth; the same figure under the four turns, the
 * mirrors and a move; that a plain L, a rectangle and a ring with no rail are as they were; and
 * that the walk is charged to the step meter before it runs, by its own count.
 */

import { describe as suite, expect, it } from "vitest";
import { compile } from "../src/index.js";
import { resolvePlan } from "../src/resolve-full.js";
import { railClearSteps, voidPieces } from "../src/elements/void.js";
import { resolveAll } from "../src/resolve-full.js";
import type { RVoid } from "../src/ir.js";
import { evaluationSteps } from "../src/ir/side-table-reads.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";

/** Six pens at 1:100 (`sizes.thin` × 6), in mm: the cap on every depth below. */
const SIX_PENS = 108;

interface Ring {
  ring: string;
  /** The least clear span behind a railed edge, mm. */
  clear: number;
  /** The drawn depth, mm. */
  depth: number;
  /** The narrowest grid cell, mm: a quarter of it was the depth before. */
  narrowestCell: number;
}

const RINGS: Record<string, Ring> = {
  // A 40 mm jog in the top edge; the right, bottom and left edges railed. Before: 40 / 4 = 10.
  "a 40 mm jog": {
    ring: "polygon (1000,1000) (3000,1000) (3000,1040) (5000,1040) (5000,3000) (1000,3000) rail 3 4 5",
    clear: 1960,
    depth: SIX_PENS,
    narrowestCell: 40,
  },
  // Two 200 mm steps, every edge railed. The nearest outline facing a railed edge is the left edge,
  // 2000 mm behind the first riser. Before: 200 / 4 = 50.
  "a stepped ring": {
    ring: "polygon (1000,1000) (3000,1000) (3000,1200) (5000,1200) (5000,1400) (7000,1400) (7000,4000) (1000,4000) rail all",
    clear: 2000,
    depth: SIX_PENS,
    narrowestCell: 200,
  },
  // An L of two 400 mm arms, the same under the mirror across its diagonal, railed across the end
  // of each arm: behind either end lies the whole arm. Before: 400 / 4 = 100.
  "a symmetric L railed at its ends": {
    ring: "polygon (1000,1000) (4000,1000) (4000,1400) (1400,1400) (1400,4000) (1000,4000) rail 1 4",
    clear: 3000,
    depth: SIX_PENS,
    narrowestCell: 400,
  },
  // Edge 0 lies on a wall's inner face and steps 50 mm round a pier; the two free edges are railed.
  // Behind the right edge the pier's far side is nearest, 1400 mm in. Before: 50 / 4 = 12.5.
  "an edge on the wall, notched round a pier": {
    ring: "polygon (100,100) (1500,100) (1500,150) (1700,150) (1700,100) (3100,100) (3100,1600) (100,1600) rail 5 6",
    clear: 1400,
    depth: SIX_PENS,
    narrowestCell: 50,
  },
};

/** The four turns, each alone and mirrored, and a move: every frame a `place` can give. */
const FRAMES = [
  "at (0,0)",
  "at (0,0) rotate 90",
  "at (0,0) rotate 180",
  "at (0,0) rotate 270",
  "at (0,0) mirror x",
  "at (0,0) mirror y",
  "at (0,0) rotate 90 mirror x",
  "at (0,0) rotate 90 mirror y",
  "at (12345,-6789)",
  "at (-4000,2500) rotate 270 mirror x",
] as const;

// One fixed sheet, so a pen is the same width in every frame.
const placed = (ring: string, frame: string): string =>
  [
    'plan "F" {',
    "  units mm",
    "  paper A1",
    "  scale 1:100",
    "  component c() {",
    "    wall id=s exterior thickness 200 { (0,0) (8000,0) (8000,8000) (0,8000) close }",
    "    room id=a at (0,0) size 8000x8000 uses hall",
    `    void id=v ${ring}`,
    "  }",
    `  place c() as w ${frame}`,
    "}",
    "",
  ].join("\n");

const voidOf = (src: string): RVoid => {
  const r = resolvePlan(src);
  expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return r.ir!.elements.find((e): e is RVoid => e.kind === "void")!;
};

/** The body of one SVG layer group, by plain string search (no pattern over the whole SVG). */
const layerBody = (svg: string, layer: string): string => {
  const open = svg.indexOf(`<g id="${layer}"`);
  if (open < 0) return "";
  const end = svg.indexOf("</g>", open);
  return svg.slice(open, end < 0 ? undefined : end);
};

/** The railing's lines on `A-FLOR-HRAL`, as `[x1, y1, x2, y2]`. */
const railLines = (svg: string): number[][] =>
  [...layerBody(svg, "A-FLOR-HRAL").matchAll(/<line x1="([-\d.]+)" y1="([-\d.]+)" x2="([-\d.]+)" y2="([-\d.]+)"/g)].map(
    (m) => m.slice(1, 5).map(Number),
  );

/** The drawn depth: the shortest line of the railing, a post tick (no railed edge here is shorter). */
const depthOf = (src: string): number =>
  Math.min(
    ...railLines(compile(src, { noCache: true }).svg).map(([x1, y1, x2, y2]) => Math.hypot(x2! - x1!, y2! - y1!)),
  );

suite("void polygon: the railing's depth is read off the ring", () => {
  it.each(Object.entries(RINGS))("%s: the clear span, and the depth it gives", (_, r) => {
    const src = placed(r.ring, FRAMES[0]);
    const v = voidOf(src);
    // The premise: the grid has a cell this thin, and a quarter of it is not the depth.
    expect(Math.min(...voidPieces(v).flatMap((p) => [p.size.w, p.size.h]))).toBe(r.narrowestCell);
    expect(r.narrowestCell / 4).toBeLessThan(r.depth);
    expect(v._railClear).toBe(r.clear);
    expect(depthOf(src)).toBe(r.depth);
  });

  it.each(Object.entries(RINGS))("%s: the same under every turn, mirror and move", (_, r) => {
    for (const frame of FRAMES) {
      const src = placed(r.ring, frame);
      expect(voidOf(src)._railClear, frame).toBe(r.clear);
      expect(depthOf(src), frame).toBe(r.depth);
    }
  });

  it("a ring written in place has the figure of one a `place` carried there", () => {
    // The ring of the jog case, turned a quarter and moved by hand.
    const direct =
      'plan "D" {\n  units mm\n  paper A1\n  scale 1:100\n  room id=a at (-9000,0) size 9000x9000 uses hall\n' +
      "  void id=v polygon (-1000,1000) (-1000,3000) (-1040,3000) (-1040,5000) (-3000,5000) (-3000,1000) rail 3 4 5\n}\n";
    expect(voidOf(direct)._railClear).toBe(RINGS["a 40 mm jog"]!.clear);
    expect(depthOf(direct)).toBe(SIX_PENS);
  });

  it("where the hole is narrow behind a railed edge the depth is a quarter of it, under the cap", () => {
    // Two 200 mm arms railed all round: 200 mm behind each long edge. As before.
    const ring = "polygon (1000,1000) (4000,1000) (4000,1200) (1200,1200) (1200,4000) (1000,4000) rail all";
    for (const frame of FRAMES) {
      expect(voidOf(placed(ring, frame))._railClear, frame).toBe(200);
      expect(depthOf(placed(ring, frame)), frame).toBe(50);
    }
  });

  it("a plain L, a rectangle and an unrailed ring are as they were", () => {
    // A plain L: the clear span behind its railed edges is its arm, which is its narrowest cell.
    const plain = voidOf(
      placed("polygon (500,500) (6500,500) (6500,1500) (1500,1500) (1500,6500) (500,6500) rail 1 2 3", FRAMES[0]),
    );
    expect(plain._railClear).toBe(1000);
    expect(Math.min(...voidPieces(plain).flatMap((p) => [p.size.w, p.size.h]))).toBe(1000);
    // A rectangle carries no figure and keeps a quarter of its shorter side.
    const rect = placed("at (1000,1000) size 3000x200 rail all", FRAMES[0]);
    expect("_railClear" in voidOf(rect)).toBe(false);
    expect(depthOf(rect)).toBe(50);
    // No rail, no figure and no railing; `rail none` likewise.
    for (const tail of ["", " rail none"]) {
      const bare = placed(
        `polygon (1000,1000) (3000,1000) (3000,1040) (5000,1040) (5000,3000) (1000,3000)${tail}`,
        "at (0,0)",
      );
      expect("_railClear" in voidOf(bare)).toBe(false);
      expect(railLines(compile(bare, { noCache: true }).svg)).toEqual([]);
    }
  });

  it("the railing stays inside the ring", () => {
    for (const r of Object.values(RINGS)) {
      const src = placed(r.ring, FRAMES[0]);
      const v = voidOf(src);
      const xs = v.poly!.map((p) => p.x);
      const ys = v.poly!.map((p) => p.y);
      for (const [x1, y1, x2, y2] of railLines(compile(src, { noCache: true }).svg)) {
        for (const [x, y] of [
          [x1!, y1!],
          [x2!, y2!],
        ]) {
          expect(x).toBeGreaterThanOrEqual(Math.min(...xs));
          expect(x).toBeLessThanOrEqual(Math.max(...xs));
          expect(y).toBeGreaterThanOrEqual(Math.min(...ys));
          expect(y).toBeLessThanOrEqual(Math.max(...ys));
        }
      }
    }
  });
});

suite("void polygon: the clear-span walk is charged before it runs", () => {
  /** A comb: `teeth` teeth of 100 mm on a 200 mm pitch along the top of a bar, `4·teeth + 2` edges. */
  const comb = (teeth: number, rail: string): string => {
    const pts: string[] = [];
    for (let k = 0; k < teeth; k++) {
      const x = 200 * k;
      pts.push(`(${x},0)`, `(${x + 100},0)`, `(${x + 100},500)`, `(${x + 200},500)`);
    }
    const right = 200 * teeth;
    pts.push(`(${right},1500)`, "(0,1500)");
    return `plan "C" {\n  units mm\n  void id=v polygon ${pts.join(" ")}${rail}\n}\n`;
  };
  const steps = (src: string): number => evaluationSteps(resolveAll(parse(src, BUILTIN_REGISTRY).plan!));

  it("railed edges × ring edges, on top of what the unrailed ring costs", () => {
    for (const teeth of [4, 16, 64]) {
      const n = 4 * teeth + 2;
      const bare = steps(comb(teeth, ""));
      // One railed edge: its place in the list, and one pass over the ring.
      expect(steps(comb(teeth, " rail 1")) - bare - 1).toBeGreaterThanOrEqual(railClearSteps(1, n));
      // Every edge railed: `all` is scanned as one word, and the walk is n × n.
      expect(steps(comb(teeth, " rail all")) - bare - 1).toBe(railClearSteps(n, n));
    }
    expect(railClearSteps(3, 10)).toBe(30);
  });

  it("a ring whose walk is past the step budget is refused, not walked", () => {
    // 4·600 + 2 = 2402 edges, all railed: 2402² = 5.8 million steps, over the 5 million budget.
    const out = compile(comb(600, " rail all"), { noCache: true });
    expect(out.diagnostics.map((d) => d.code)).toContain("E_STEP_LIMIT");
  }, 30_000);
});
