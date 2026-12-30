/**
 * The `fence` element.
 *
 * The load-bearing claim is a NEGATIVE one — a fence is not a thin wall — and a suite
 * that only checked "it draws a line" would pass while `fence` quietly hosted a door,
 * joined the access graph or grew a poché fill. So most of what follows asserts what a
 * fence does NOT do, by comparing a plan against the same plan with the fence deleted.
 */

import { describe, expect, it } from "vitest";
import { compile, describe as describePlan, lint, planToJson, toDxf } from "../src/index.js";
import { renderAscii } from "../src/backends/ascii.js";
import { FENCE_STYLES } from "../src/ast.js";
import { format } from "../src/format.js";

const plan = (body: string): string => `plan "Boundary" {\n  units mm\n${body}\n}\n`;

const BOX = `  wall id=w1 exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }`;
const ROOM = `  room id=r1 at (0,0) size 8000x5000 label "Hall" uses living`;
const DOOR = `  door id=d1 on w1 at 30% width 900`;

const errorsOf = (src: string): string[] =>
  compile(src, { noCache: true })
    .diagnostics.filter((d) => d.severity === "error")
    .map((d) => d.code ?? "");

// ---------------------------------------------------------------------------
// 1 — it parses, in every spelling
// ---------------------------------------------------------------------------

describe("fence — parsing", () => {
  it("takes an optional leading style word, and defaults", () => {
    for (const style of FENCE_STYLES) {
      const s = describePlan(plan(`  fence id=f ${style} { (0,0) (9000,0) }`));
      expect(s.fences![0]!.style, style).toBe(style);
    }
    // Omitted, it is the first of the closed set — and the resolver STORES it, so an
    // omitted word and an explicit one are indistinguishable downstream.
    expect(describePlan(plan(`  fence { (0,0) (9000,0) }`)).fences![0]!.style).toBe(FENCE_STYLES[0]);
  });

  it("takes an `id=` before the style word", () => {
    expect(describePlan(plan(`  fence id=north picket { (0,0) (9000,0) }`)).fences![0]!.id).toBe("north");
  });

  it("auto-ids when none is given", () => {
    const ids = describePlan(plan(`  fence { (0,0) (9,0) }\n  fence { (0,9) (9,9) }`)).fences!.map((f) => f.id);
    expect(new Set(ids).size).toBe(2);
  });

  it("`close` makes a loop, and its absence leaves the run open", () => {
    expect(describePlan(plan(`  fence { (0,0) (9000,0) (9000,6000) close }`)).fences![0]!.closed).toBe(true);
    expect(describePlan(plan(`  fence { (0,0) (9000,0) (9000,6000) }`)).fences![0]!.closed).toBe(false);
  });

  it("needs at least two points", () => {
    const d = compile(plan(`  fence { (0,0) }`), { noCache: true }).diagnostics;
    expect(d.some((x) => /at least two points/.test(x.message))).toBe(true);
  });

  it("an unknown style word is not silently swallowed as a body", () => {
    // `chainlink` is not a style, so it is not consumed as one — and what follows is then
    // not a `{`, which is a parse error rather than a fence with a mystery word in it.
    expect(errorsOf(plan(`  fence chainlink { (0,0) (9000,0) }`)).length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// 2 — it measures
// ---------------------------------------------------------------------------

describe("fence — describe().fences", () => {
  it("reports the summed run length", () => {
    const f = describePlan(plan(`  fence id=f { (0,0) (9000,0) (9000,6000) }`)).fences![0]!;
    expect(f.length_mm).toBe(15000);
  });

  it("counts the closing segment only when the run closes", () => {
    const open = describePlan(plan(`  fence { (0,0) (3000,0) (3000,4000) }`)).fences![0]!;
    const shut = describePlan(plan(`  fence { (0,0) (3000,0) (3000,4000) close }`)).fences![0]!;
    expect(open.length_mm).toBe(7000);
    // …plus the 5-12-13 hypotenuse back to the start.
    expect(shut.length_mm).toBe(12000);
  });

  it("measures a diagonal run exactly, not by its bounding box", () => {
    const f = describePlan(plan(`  fence { (0,0) (3000,4000) }`)).fences![0]!;
    expect(f.length_mm).toBe(5000);
  });

  it("the key is absent from a plan that declares no fence", () => {
    expect(describePlan(plan(`${BOX}\n${ROOM}`))).not.toHaveProperty("fences");
  });
});

// ---------------------------------------------------------------------------
// 3 — it is NOT a wall (the load-bearing negative)
// ---------------------------------------------------------------------------

describe("fence — is not a thin wall", () => {
  const bare = plan(`${BOX}\n${ROOM}\n${DOOR}`);
  const fenced = plan(`${BOX}\n${ROOM}\n${DOOR}\n  fence picket { (-3000,-3000) (14000,-3000) (14000,9000) close }`);

  it("adds nothing to `describe().walls`, the access graph or the input graph", () => {
    const a = describePlan(bare);
    const b = describePlan(fenced);
    expect(b.access).toEqual(a.access);
    expect(b.input_graph).toEqual(a.input_graph);
    expect(b.rooms).toEqual(a.rooms);
    expect(b.totals.floor_area_m2).toBe(a.totals.floor_area_m2);
  });

  it("cannot host an opening — `door on <fence>` finds no such wall", () => {
    // The whole "not a wall" claim in one statement: a fence is not in `ir.walls`, so an
    // opening naming it has no host. If a future change put fences in that list, this is
    // the test that would go red.
    const src = plan(`  fence id=f { (0,0) (9000,0) }\n  door id=d on f at 50% width 900`);
    expect(errorsOf(src).length).toBeGreaterThan(0);
  });

  it("draws no poché — no wall pattern fill appears for a fence-only plan", () => {
    const svg = compile(plan(`  fence picket { (0,0) (9000,0) }`), { noCache: true }).svg;
    expect(svg).not.toContain("url(#poche)");
  });

  it("adds only its own `fences` key to `planToJson`, and not one byte elsewhere", () => {
    // Plan JSON carries fences since RM3.1 (PS0.21) in a key of its own, never as a wall.
    const a = planToJson(bare);
    const b = planToJson(fenced);
    expect(a.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(b.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(b.json?.fences?.length).toBeGreaterThan(0);
    const { fences: _fences, ...rest } = b.json!;
    expect(JSON.stringify(rest)).toBe(JSON.stringify(a.json));
  });

  it("raises no lint warning of its own", () => {
    expect(lint(fenced).map((d) => d.code)).toEqual(lint(bare).map((d) => d.code));
  });
});

// ---------------------------------------------------------------------------
// 4 — it draws
// ---------------------------------------------------------------------------

describe("fence — the drawing", () => {
  it("lands on the L-SITE CAD layer in SVG and DXF", () => {
    const src = plan(`  fence picket { (0,0) (9000,0) }`);
    expect(compile(src, { noCache: true }).svg).toContain('<g id="L-SITE"');
    const { scene } = compile(src, { noCache: true });
    expect(toDxf(scene!)).toContain("L-SITE");
  });

  it("the three styles draw DIFFERENT things", () => {
    const svgOf = (style: string): string =>
      compile(plan(`  fence ${style} { (0,0) (9000,0) }`), { noCache: true }).svg;
    const [a, b, c] = FENCE_STYLES.map(svgOf);
    expect(a).not.toBe(b);
    expect(b).not.toBe(c);
    expect(a).not.toBe(c);
  });

  it("`picket` is posted more densely than `post` over the same run", () => {
    const lines = (style: string): number =>
      (compile(plan(`  fence ${style} { (0,0) (18000,0) }`), { noCache: true }).svg.match(/<line /g) ?? []).length;
    expect(lines("picket")).toBeGreaterThan(lines("post"));
  });

  it("`panel` draws a double line where `post` draws one", () => {
    // The run line itself: `panel` emits two, the other two styles one.
    const horizontals = (style: string): number =>
      (
        compile(plan(`  fence ${style} { (0,0) (9000,0) }`), { noCache: true }).svg.match(
          /<line x1="[\d.-]+" y1="([\d.-]+)" x2="[\d.-]+" y2="\1"/g,
        ) ?? []
      ).length;
    expect(horizontals("panel")).toBe(2);
    expect(horizontals("post")).toBe(1);
  });

  it("a closed run draws its closing segment", () => {
    const open = compile(plan(`  fence post { (0,0) (9000,0) (9000,6000) }`), { noCache: true }).svg;
    const shut = compile(plan(`  fence post { (0,0) (9000,0) (9000,6000) close }`), { noCache: true }).svg;
    expect(shut.length).toBeGreaterThan(open.length);
  });

  it("joins the page bounds — a far-flung fence is not clipped away", () => {
    const near = compile(plan(`${BOX}\n${ROOM}`), { noCache: true }).svg;
    const far = compile(plan(`${BOX}\n${ROOM}\n  fence post { (30000,0) (30000,9000) }`), { noCache: true }).svg;
    const vb = (s: string): string => /viewBox="([^"]+)"/.exec(s)![1]!;
    expect(vb(far)).not.toBe(vb(near));
  });

  it("the ASCII backend renders a fenced plan without throwing", () => {
    const { scene } = compile(plan(`${BOX}\n${ROOM}\n  fence post { (-2000,-2000) (12000,-2000) }`), { noCache: true });
    expect(() => renderAscii(scene!)).not.toThrow();
  });

  it("renders deterministically", () => {
    const src = plan(`  fence picket { (0,0) (9000,0) (9000,6000) close }`);
    expect(compile(src, { noCache: true }).svg).toBe(compile(src, { noCache: true }).svg);
  });
});

// ---------------------------------------------------------------------------
// 4b — corners: one mitre, one tick
// ---------------------------------------------------------------------------

describe("fence — where two runs meet", () => {
  type Seg = { a: { x: number; y: number }; b: { x: number; y: number } };
  /** The fence's line nodes, the post depth, and which of them are ticks (short) vs runs. */
  const draw = (body: string): { runs: Seg[]; ticks: Seg[]; depth: number } => {
    const { scene } = compile(plan(body), { noCache: true });
    const depth = scene!.sizes.thin * 7;
    const lines = scene!.nodes
      .filter((n) => n.layerName === "L-SITE" && n.prim.t === "line")
      .map((n) => n.prim as Seg & { t: "line" });
    const len = (l: Seg): number => Math.hypot(l.b.x - l.a.x, l.b.y - l.a.y);
    return {
      runs: lines.filter((l) => len(l) > 20 * depth),
      ticks: lines.filter((l) => len(l) <= 20 * depth),
      depth,
    };
  };
  const near = (p: { x: number; y: number }, q: { x: number; y: number }, eps = 1e-6): boolean =>
    Math.hypot(p.x - q.x, p.y - q.y) < eps;
  const mid = (l: Seg) => ({ x: (l.a.x + l.b.x) / 2, y: (l.a.y + l.b.y) / 2 });
  /** Distance from `p` to the infinite line through `l`. */
  const offLine = (p: { x: number; y: number }, l: Seg): number => {
    const dx = l.b.x - l.a.x;
    const dy = l.b.y - l.a.y;
    return Math.abs((p.x - l.a.x) * dy - (p.y - l.a.y) * dx) / Math.hypot(dx, dy);
  };

  /**
   * Every panel line runs PARALLEL to its own run, a full depth off it, on ONE side. This is the
   * assertion a wrong-signed mitre trips: flipping the mitre only swaps which offset line meets
   * which at a corner, so the corner points alone cannot see it — but a run's free end keeps its
   * own normal, and a flipped mitre at the other end skews the line across the run.
   */
  const expectParallel = (runs: Seg[], centre: Seg[], depth: number): void => {
    runs.forEach((l, i) => {
      const run = centre[Math.floor(i / 2)]!;
      const side = (p: { x: number; y: number }): number =>
        (run.b.x - run.a.x) * (p.y - run.a.y) - (run.b.y - run.a.y) * (p.x - run.a.x);
      expect(offLine(l.a, run), `line ${i} start is a depth off its run`).toBeCloseTo(depth, 6);
      expect(offLine(l.b, run), `line ${i} end is a depth off its run`).toBeCloseTo(depth, 6);
      expect(Math.sign(side(l.a)), `line ${i} stays on one side of its run`).toBe(Math.sign(side(l.b)));
    });
  };

  it("mitres a square corner: each panel line stops exactly where the next run's begins", () => {
    const { runs, depth } = draw(`  fence panel { (0,0) (9000,0) (9000,6000) }`);
    expect(runs).toHaveLength(4);
    expectParallel(
      runs,
      [
        { a: { x: 0, y: 0 }, b: { x: 9000, y: 0 } },
        { a: { x: 9000, y: 0 }, b: { x: 9000, y: 6000 } },
      ],
      depth,
    );
    // The left normal of the first run is +y and of the second −x, so the mitre is (−1, 1):
    // the two offset lines meet at (9000 ∓ d, ± d), a full depth off BOTH runs.
    const inner = { x: 9000 - depth, y: depth };
    const outer = { x: 9000 + depth, y: -depth };
    const ends = runs.slice(0, 2).map((l) => l.b);
    const starts = runs.slice(2).map((l) => l.a);
    for (const p of [inner, outer]) {
      expect(
        ends.some((q) => near(q, p)),
        `the first run ends at (${p.x}, ${p.y})`,
      ).toBe(true);
      expect(
        starts.some((q) => near(q, p)),
        `the second run starts at (${p.x}, ${p.y})`,
      ).toBe(true);
    }
  });

  it("mitres an acute corner too, with the meeting point a full depth off both runs", () => {
    // A 120° turn (a 60° corner) — well inside the mitre limit.
    const { runs, depth } = draw(`  fence panel { (0,0) (9000,0) (6000,5196) }`);
    expect(runs).toHaveLength(4);
    const first: Seg = { a: { x: 0, y: 0 }, b: { x: 9000, y: 0 } };
    const second: Seg = { a: { x: 9000, y: 0 }, b: { x: 6000, y: 5196 } };
    expectParallel(runs, [first, second], depth);
    for (const end of runs.slice(0, 2).map((l) => l.b)) {
      expect(
        runs.slice(2).some((l) => near(l.a, end)),
        "the runs share the mitre point",
      ).toBe(true);
      expect(offLine(end, first)).toBeCloseTo(depth, 6);
      expect(offLine(end, second)).toBeCloseTo(depth, 6);
    }
  });

  it("keeps each run's own square end past the mitre limit (MITRE_MIN), rather than a runaway spike", () => {
    // A ~174° turn: the mitre would stand ~20 depths off the vertex. Each run ends square.
    const { runs, depth } = draw(`  fence panel { (0,0) (9000,0) (0,1000) }`);
    expect(runs).toHaveLength(4);
    for (const end of runs.slice(0, 2).map((l) => l.b)) {
      expect(end.x).toBeCloseTo(9000, 6);
      expect(Math.abs(end.y)).toBeCloseTo(depth, 6);
    }
    // No line reaches more than a couple of depths past the vertex.
    for (const l of [...runs]) for (const p of [l.a, l.b]) expect(p.x).toBeLessThanOrEqual(9000 + 2 * depth);
  });

  it("posts ONE tick at a shared corner, along its bisector — not one from each run", () => {
    for (const style of ["picket", "panel", "post"]) {
      const { ticks, depth } = draw(`  fence ${style} { (0,0) (9000,0) (9000,6000) }`);
      const atCorner = ticks.filter((t) => near(mid(t), { x: 9000, y: 0 }, 1e-6));
      expect(atCorner, `${style}: one tick at the corner`).toHaveLength(1);
      // Along the bisector: its ends lie on the diagonal through the corner, |mitre| × depth out.
      const t = atCorner[0]!;
      expect(Math.abs(t.a.x - 9000)).toBeCloseTo(depth, 6);
      expect(Math.abs(t.a.y)).toBeCloseTo(depth, 6);
      expect(Math.sign(t.a.x - 9000)).toBe(-Math.sign(t.a.y));
    }
  });

  it("closes a ring: every corner — the start included — gets one tick and a mitred panel", () => {
    const { runs, ticks } = draw(`  fence panel { (0,0) (9000,0) (9000,6000) (0,6000) close }`);
    expect(runs).toHaveLength(8);
    for (const v of [
      { x: 0, y: 0 },
      { x: 9000, y: 0 },
      { x: 9000, y: 6000 },
      { x: 0, y: 6000 },
    ]) {
      expect(
        ticks.filter((t) => near(mid(t), v)),
        `one tick at (${v.x}, ${v.y})`,
      ).toHaveLength(1);
    }
    // Every panel line's end is some line's start: the two outlines close on themselves.
    for (const l of runs) expect(runs.some((m) => m !== l && near(m.a, l.b))).toBe(true);
  });

  it("draws a straight two-point run exactly as before: square ticks at both ends", () => {
    const { runs, ticks, depth } = draw(`  fence panel { (0,0) (9000,0) }`);
    expect(runs).toHaveLength(2);
    for (const v of [
      { x: 0, y: 0 },
      { x: 9000, y: 0 },
    ]) {
      const t = ticks.filter((k) => near(mid(k), v));
      expect(t).toHaveLength(1);
      expect(t[0]!.a.x).toBeCloseTo(v.x, 9);
      expect(Math.abs(t[0]!.a.y)).toBeCloseTo(depth, 9);
    }
  });
});

// ---------------------------------------------------------------------------
// 5 — the curved refusal
// ---------------------------------------------------------------------------

describe("fence — refuses a curve rather than faceting it", () => {
  it("E_FENCE_CURVED on an `arc` edge", () => {
    expect(errorsOf(plan(`  fence picket { (0,0) arc (3000,3000) radius 3000 }`))).toContain("E_FENCE_CURVED");
  });

  it("the clause is CONSUMED, so the refusal is one diagnostic and not a cascade", () => {
    // The reason `arc` is parsed and then refused rather than failed at the keyword: a
    // parser that stopped there would read the radius as the next vertex.
    const d = compile(plan(`  fence picket { (0,0) arc (3000,3000) radius 3000 (6000,3000) }`), {
      noCache: true,
    }).diagnostics.filter((x) => x.severity === "error");
    expect(d).toHaveLength(1);
    expect(d[0]!.code).toBe("E_FENCE_CURVED");
  });

  it("a straight fence raises nothing", () => {
    expect(errorsOf(plan(`  fence picket { (0,0) (3000,0) (3000,3000) }`))).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 6 — `arch fmt`
// ---------------------------------------------------------------------------

describe("fence — `arch fmt` round-trips every spelling", () => {
  for (const body of [
    `  fence { (0,0) (9000,0) }`,
    `  fence id=f picket { (0,0) (9000,0) (9000,6000) close }`,
    `  fence panel { (0,0) (9000,0) }`,
    `  fence post { (0,0) (9000,0) }`,
  ]) {
    it(`round-trips: ${body.trim()}`, () => {
      const src = plan(body);
      const once = format(src);
      expect(format(once)).toBe(once);
      expect(compile(once, { noCache: true }).svg).toBe(compile(src, { noCache: true }).svg);
      expect(JSON.stringify(describePlan(once))).toBe(JSON.stringify(describePlan(src)));
    });
  }

  it("prints the style word even when the source omitted it — lossless, and one branch fewer", () => {
    expect(format(plan(`  fence { (0,0) (9000,0) }`))).toContain(`fence ${FENCE_STYLES[0]} {`);
  });
});

it("keeps the middle picket after translating a 900 mm fence", () => {
  for (const [start, end, middle] of [
    ["0.1", "900.1", "450.1"],
    ["124.1", "1024.1", "574.1"],
  ]) {
    const c = compile(plan(`fence { (${start},0) (${end},0) }`));
    expect(c.diagnostics).toEqual([]);
    expect([...c.svg!.matchAll(/<line x1="([^"]+)" y1="-[^"]+" x2="\1"/g)].map((m) => m[1])).toEqual([
      start,
      middle,
      end,
    ]);
  }
});

it("keeps four rail posts on a translated 3000 mm balcony edge", () => {
  const c = compile(plan("outdoor balcony at (1096.4,0) size 3000x1200 rail top"));
  expect(c.diagnostics).toEqual([]);
  expect([...c.svg!.matchAll(/<line x1="([^"]+)" y1="0" x2="\1"/g)].map((m) => m[1])).toEqual([
    "1096.4",
    "2096.4",
    "3096.4",
    "4096.4",
  ]);
});
