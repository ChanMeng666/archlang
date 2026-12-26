/**
 * The site metrics fact module (`src/analyze/site-metrics.ts`; RM9.9): each closed form against
 * an independent reading. Distances are checked against a dense sampling of both shapes, the union
 * against a scanline integral that knows nothing of edges or pieces, and the lot's sides by hand.
 */
import { describe as suite, expect, it } from "vitest";
import type { Point } from "../src/ast.js";
import {
  classifyLot,
  edgeToLoops,
  lotArea,
  MAX_SITE_METRIC_TESTS,
  outlineArea,
  outsideLot,
  unionArea,
} from "../src/analyze/site-metrics.js";
import { arcFromChord, arcPointAt, fullCircleArc } from "../src/geometry/arc.js";
import { type Edge, type EdgeLoop, loopsContain } from "../src/geometry/band.js";

const line = (a: Point, b: Point): Edge => ({ t: "line", a, b });
/** A polygon as a loop, in the order given. */
const poly = (...pts: [number, number][]): EdgeLoop =>
  pts.map(([x, y], i) => {
    const [bx, by] = pts[(i + 1) % pts.length]!;
    return line({ x, y }, { x: bx, y: by });
  });
/** A rectangle wound so that `loopArea` is positive (an outer face). */
const rect = (x0: number, y0: number, x1: number, y1: number): EdgeLoop => {
  const l = poly([x0, y0], [x1, y0], [x1, y1], [x0, y1]);
  return outlineArea([l]) > 0 ? l : poly([x0, y0], [x0, y1], [x1, y1], [x1, y0]);
};
const charged = (): { n: number; charge: (k: number) => void } => {
  const c = {
    n: 0,
    charge: (k: number): void => {
      c.n += k;
    },
  };
  return c;
};

/** The area of the union by horizontal strips: the covered length of each row's midline. */
function scanArea(regions: EdgeLoop[][], box: [number, number, number, number], rows = 4000, cols = 4000): number {
  const [x0, y0, x1, y1] = box;
  const dy = (y1 - y0) / rows;
  const dx = (x1 - x0) / cols;
  let cells = 0;
  for (let r = 0; r < rows; r++) {
    const y = y0 + (r + 0.5) * dy;
    for (let c = 0; c < cols; c++) {
      const p = { x: x0 + (c + 0.5) * dx, y };
      if (regions.some((g) => loopsContain(g, p))) cells++;
    }
  }
  return cells * dx * dy;
}

/** The least distance between a segment and a loop by sampling both. */
function sampledDistance(a: Point, b: Point, loop: EdgeLoop, n = 400): number {
  let best = Infinity;
  const pts: Point[] = [];
  for (const e of loop)
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      pts.push(
        e.t === "line" ? { x: e.a.x + t * (e.b.x - e.a.x), y: e.a.y + t * (e.b.y - e.a.y) } : arcPointAt(e.arc, t),
      );
    }
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) };
    for (const q of pts) best = Math.min(best, Math.hypot(p.x - q.x, p.y - q.y));
  }
  return best;
}

suite("site metrics: the lot's sides", () => {
  const square: Point[] = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 100 },
    { x: 0, y: 100 },
  ];
  const sidesOf = (ring: Point[], street: Point): (string | null)[] => classifyLot(ring, street).map((e) => e.side);

  it("reads front, side and rear against the street, whichever way the ring is wound", () => {
    // +y is down: the street at the bottom of the page is (0, 1); edge 2 is the bottom edge.
    expect(sidesOf(square, { x: 0, y: 1 })).toEqual(["rear", "side", "front", "side"]);
    expect(sidesOf(square, { x: 0, y: -1 })).toEqual(["front", "side", "rear", "side"]);
    expect(sidesOf(square, { x: 1, y: 0 })).toEqual(["side", "front", "side", "rear"]);
    const reversed = [...square].reverse();
    // Reversed: edges run (0,100)→(100,100) bottom, then right, top, left.
    expect(sidesOf(reversed, { x: 0, y: 1 })).toEqual(["front", "side", "rear", "side"]);
  });

  it("reads an oblique edge by the side its normal is nearer, and none at exactly 45°", () => {
    // A lot whose bottom edge slopes gently: still the front. Its 45° chamfer is on no side.
    const lot: Point[] = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 80 },
      { x: 80, y: 100 },
      { x: 0, y: 90 },
    ];
    expect(sidesOf(lot, { x: 0, y: 1 })).toEqual(["rear", "side", null, "front", "side"]);
  });

  it("gives the lot's area by its own ring, not its box", () => {
    expect(
      lotArea([
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 0, y: 100 },
      ]),
    ).toBe(5000);
  });
});

suite("site metrics: distance from a lot edge to an outline", () => {
  it("is the gap to a straight outline, and zero where they cross", () => {
    const r = rect(10, 10, 30, 20);
    expect(edgeToLoops({ x: 0, y: 0 }, { x: 0, y: 50 }, [r])).toBe(10);
    expect(edgeToLoops({ x: 0, y: 25 }, { x: 50, y: 25 }, [r])).toBe(5);
    expect(edgeToLoops({ x: 0, y: 15 }, { x: 50, y: 15 }, [r])).toBe(0);
    expect(edgeToLoops({ x: 0, y: 0 }, { x: 1, y: 0 }, [])).toBe(Infinity);
  });

  it("is measured to a concave outline's own faces, not across its notch", () => {
    // An L: the notch is the top-right quarter. A lot edge above the notch is far from the L,
    // though it runs along the L's bounding box.
    const L = poly([0, 0], [10, 0], [10, 10], [20, 10], [20, 20], [0, 20]);
    expect(edgeToLoops({ x: 12, y: -2 }, { x: 30, y: -2 }, [L])).toBeCloseTo(Math.hypot(2, 2), 9);
    expect(edgeToLoops({ x: 22, y: 0 }, { x: 22, y: 8 }, [L])).toBeCloseTo(Math.hypot(2, 2), 9);
  });

  it("is measured to an arc where the arc bulges, by its radius", () => {
    // A D shape: a flat left face and a half circle of radius 10 bulging right, centre (0, 0).
    const arc = arcFromChord({ x: 0, y: -10 }, { x: 0, y: 10 }, 10, "cw", false)!;
    const bulge = Math.max(...[0.25, 0.5, 0.75].map((t) => arcPointAt(arc, t).x));
    const D: EdgeLoop = [{ t: "arc", arc }, line({ x: 0, y: 10 }, { x: 0, y: -10 })];
    const side = bulge > 0 ? 1 : -1;
    // A vertical lot edge 15 off the centre on the bulging side: 5 from the arc, not from a box
    // corner or the chord.
    expect(edgeToLoops({ x: side * 15, y: -40 }, { x: side * 15, y: 40 }, [D])).toBeCloseTo(5, 9);
    // An oblique lot edge: against sampling.
    const a = { x: side * 30, y: -5 };
    const b = { x: side * 8, y: 30 };
    const got = edgeToLoops(a, b, [D]);
    expect(got).toBeGreaterThan(0);
    expect(Math.abs(got - sampledDistance(a, b, D))).toBeLessThan(0.01);
    // Crossing the arc is zero.
    expect(edgeToLoops({ x: side * 5, y: -40 }, { x: side * 5, y: 40 }, [D])).toBe(0);
  });

  it("agrees with sampling over seeded oblique edges against a mixed outline", () => {
    const arc = arcFromChord({ x: 40, y: 0 }, { x: 40, y: 30 }, 25, "cw", false)!;
    const shape: EdgeLoop = [
      line({ x: 0, y: 0 }, { x: 40, y: 0 }),
      { t: "arc", arc },
      line({ x: 40, y: 30 }, { x: 0, y: 30 }),
      line({ x: 0, y: 30 }, { x: 0, y: 0 }),
    ];
    let seed = 12345;
    const rnd = (): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return (seed / 2147483648) * 200 - 80;
    };
    for (let i = 0; i < 40; i++) {
      const a = { x: rnd(), y: rnd() };
      const b = { x: rnd(), y: rnd() };
      const got = edgeToLoops(a, b, [shape]);
      const want = sampledDistance(a, b, shape, 300);
      // Sampling can only overshoot, by at most a step of each shape.
      expect(got).toBeLessThanOrEqual(want + 1e-9);
      expect(want - got).toBeLessThan(1.2);
    }
  });

  it("says when an outline stands outside the lot", () => {
    const lot: Point[] = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
    ];
    expect(outsideLot(lot, [rect(10, 10, 50, 50)], () => {})).toBe(false);
    // On the lot line is not outside it.
    expect(outsideLot(lot, [rect(0, 0, 50, 50)], () => {})).toBe(false);
    expect(outsideLot(lot, [rect(200, 200, 250, 250)], () => {})).toBe(true);
    expect(outsideLot(lot, [rect(90, 90, 110, 110)], () => {})).toBe(true);
    // A slot of the lot 2 wide crosses a face whose two ends stand inside.
    const slotted: Point[] = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 31, y: 100 },
      { x: 31, y: 40 },
      { x: 29, y: 40 },
      { x: 29, y: 100 },
      { x: 0, y: 100 },
    ];
    expect(outsideLot(slotted, [rect(10, 10, 50, 50)], () => {})).toBe(true);
    expect(outsideLot(slotted, [rect(10, 10, 50, 39)], () => {})).toBe(false);
    // Charged by count before each pass, and refused past the cap.
    let n = 0;
    outsideLot(lot, [rect(10, 10, 50, 50)], (k) => {
      n += k;
    });
    expect(n).toBe(4 * 4 + 2 * 4 * 4);
    expect(outsideLot(lot, [rect(10, 10, 50, 50)], () => {}, 15)).toBe("too-much-work");
  });
});

suite("site metrics: the ground the storeys cover together", () => {
  const A = rect(0, 0, 100, 60);
  it("is one storey's own area with no pass, and nothing for no storey", () => {
    const c = charged();
    expect(unionArea([[A]], c.charge)).toBe(6000);
    expect(unionArea([], c.charge)).toBe(0);
    expect(c.n).toBe(0);
  });

  it("counts a projecting storey where it projects, and only there", () => {
    const c = charged();
    // Shifted 20 right and 10 up: 2 × 6000 less the 80 × 50 they share.
    expect(unionArea([[A], [rect(20, -10, 120, 50)]], c.charge)).toBeCloseTo(8000, 6);
    expect(c.n).toBeGreaterThan(0);
  });

  it("is the larger storey when one holds the other, edges shared or not", () => {
    expect(unionArea([[A], [rect(10, 10, 50, 50)]], () => {})).toBeCloseTo(6000, 6);
    expect(unionArea([[rect(10, 10, 50, 50)], [A]], () => {})).toBeCloseTo(6000, 6);
    // Sharing the left and top faces.
    expect(unionArea([[A], [rect(0, 0, 50, 30)]], () => {})).toBeCloseTo(6000, 6);
    expect(unionArea([[rect(0, 0, 50, 30)], [A]], () => {})).toBeCloseTo(6000, 6);
    // One face shared along part of its length, the upper storey projecting past it.
    expect(unionArea([[A], [rect(0, 20, 130, 60)]], () => {})).toBeCloseTo(6000 + 30 * 40, 6);
  });

  it("counts two storeys that stand side by side once each, with no seam between them", () => {
    expect(unionArea([[A], [rect(100, 0, 150, 60)]], () => {})).toBeCloseTo(9000, 6);
    expect(unionArea([[A], [rect(100, 20, 150, 90)]], () => {})).toBeCloseTo(6000 + 3500, 6);
    // Apart.
    expect(unionArea([[A], [rect(200, 0, 250, 60)]], () => {})).toBeCloseTo(9000, 6);
  });

  it("keeps a court a court unless another storey stands over it", () => {
    const outer = rect(0, 0, 100, 100);
    const court = [...rect(30, 30, 70, 70)].reverse().map((e) => (e.t === "line" ? line(e.b, e.a) : e));
    expect(outlineArea([outer, court])).toBe(10000 - 1600);
    // A storey over half the court.
    expect(unionArea([[outer, court], [rect(30, 30, 50, 70)]], () => {})).toBeCloseTo(10000 - 800, 6);
    // Two storeys with the one court.
    expect(
      unionArea(
        [
          [outer, court],
          [rect(0, 0, 100, 100), court],
        ],
        () => {},
      ),
    ).toBeCloseTo(8400, 6);
  });

  it("agrees with a scanline integral over three storeys with arcs", () => {
    const disc = (cx: number, cy: number, r: number): EdgeLoop => {
      const arc = fullCircleArc({ x: cx, y: cy }, r);
      const l: EdgeLoop = [{ t: "arc", arc }];
      return outlineArea([l]) > 0 ? l : [{ t: "arc", arc: { ...arc, sweep: -arc.sweep } }];
    };
    const regions = [[rect(0, 0, 100, 60)], [disc(100, 30, 40)], [poly([20, 40], [150, 90], [10, 110])]].map((g) =>
      g.map((l) => (outlineArea([l]) > 0 ? l : [...l].reverse().map((e) => (e.t === "line" ? line(e.b, e.a) : e)))),
    );
    const got = unionArea(regions, () => {});
    const want = scanArea(regions, [-10, -20, 160, 120], 1500, 1500);
    expect(typeof got).toBe("number");
    expect(Math.abs((got as number) - want) / want).toBeLessThan(2e-3);
    // Whatever order the storeys come in.
    expect(unionArea([...regions].reverse(), () => {})).toBeCloseTo(got as number, 6);
  });

  it("refuses work past its cap before doing it", () => {
    const c = charged();
    const many = Array.from({ length: 60 }, (_, i) => [rect(i, 0, i + 10, 10)]);
    expect(unionArea(many, c.charge, 1000)).toBe("too-much-work");
    expect(c.n).toBe(0);
    expect(MAX_SITE_METRIC_TESTS).toBeGreaterThan(1000);
  });
});
