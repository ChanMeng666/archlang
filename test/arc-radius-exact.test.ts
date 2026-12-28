/** arc radius — exact semicircle on a Pythagorean chord; arc radius — the exact tie is built as the exact semicircle, whichever way hypot rounds; arc radius — the… */

import { resolve } from "../src/resolve-full.js";
import { readFileSync } from "node:fs";
import { describe as suite, expect, it, vi } from "vitest";
import { applyFixes, compile } from "../src/index.js";
import { parse } from "../src/parser.js";
import { arcFromChord, arcSteps, arcTessellate } from "../src/geometry/arc.js";
import type { Point } from "../src/ast.js";
import type { SceneNode } from "../src/scene.js";
import { pathArcs } from "./helpers/path-prim.js";

/**
 * The `arc … radius R` validity test is decided EXACTLY — `4·R²` against `DX² + DY²` in
 * BigInt, on endpoints and radius quantised to 0.001 mm — never on `Math.hypot`, which V8
 * does not round correctly (`Math.hypot(3300, 5600)` is `6500.000000000001`, so testing
 * `r < hypot / 2` refused an exact semicircle), nor on float squares, which flip decimal
 * semicircles the same way (`(9.3, 12.4)` squares to `240.25000000000003` against
 * `4 · 7.75² = 240.25`). An accepted tie builds a real semicircle rather than a NaN centre.
 */

const wallSrc = (a: Point, b: Point, r: number, tail = ""): string =>
  `plan "p" {\n  wall id=w exterior thickness 200 { (${a.x},${a.y}) arc (${b.x},${b.y}) radius ${r}${tail} }\n}\n`;

const arcErrors = (src: string): number =>
  compile(src, { noCache: true }).diagnostics.filter((d) => d.code === "E_ARC_RADIUS").length;

const wallArc = (src: string) => resolve(parse(src).plan!).ir.walls[0]!.arcs?.[0];

const O = { x: 0, y: 0 };

/** The three probes that raised a false `E_ARC_RADIUS` on V8's `Math.hypot`. */
const PROBES: Array<{ b: Point; r: number }> = [
  { b: { x: 3300, y: 5600 }, r: 3250 },
  { b: { x: 70, y: 240 }, r: 125 },
  { b: { x: 480, y: 140 }, r: 250 },
];

suite("arc radius — exact semicircle on a Pythagorean chord", () => {
  it("the probe chords really are ones Math.hypot over-rounds (the control: the bug's precondition holds)", () => {
    // If this ever fails, the engine's hypot became exact on these chords and the
    // probes below no longer exercise the defect — pick new probes, do not delete.
    const over = PROBES.filter(({ b, r }) => Math.hypot(b.x, b.y) / 2 > r);
    expect(over.length).toBeGreaterThan(0);
    // ...while the exact squared test calls every one of them a tie.
    for (const { b, r } of PROBES) expect(4 * r * r).toBe(b.x * b.x + b.y * b.y);
  });

  for (const { b, r } of PROBES) {
    it(`(0,0) → (${b.x},${b.y}) radius ${r}: compiles with no E_ARC_RADIUS and draws the arc`, () => {
      const src = wallSrc(O, b, r);
      expect(arcErrors(src)).toBe(0);
      const arc = wallArc(src);
      expect(arc).toBeDefined();
      // Exactly a half turn about the chord midpoint.
      expect(Math.abs(arc!.sweep)).toBeCloseTo(Math.PI, 12);
      expect(arc!.center.x).toBeCloseTo(b.x / 2, 9);
      expect(arc!.center.y).toBeCloseTo(b.y / 2, 9);
      // Drawn as true arcs on both wall faces (radius ± half the 200 mm thickness).
      const out = compile(src, { noCache: true });
      const faces = out.scene!.nodes.filter((n: SceneNode) => n.layer === "wallFace");
      const radii = new Set(pathArcs(faces).map((p) => p.r));
      expect(radii).toEqual(new Set([r - 100, r + 100]));
      expect(out.svg).toContain(` A ${r - 100} ${r - 100} `);
      expect(out.svg).toContain(` A ${r + 100} ${r + 100} `);
    });

    it(`(0,0) → (${b.x},${b.y}) radius ${r - 1}: one millimetre short still raises E_ARC_RADIUS`, () => {
      expect(arcErrors(wallSrc(O, b, r - 1))).toBe(1);
    });
  }
});

suite("arc radius — the exact tie is built as the exact semicircle, whichever way hypot rounds", () => {
  // `Math.hypot(216, 90)` is 233.99999999999997 on V8 — it rounds DOWN, so the old test
  // accepted this tie but built a centre ~1e-6 mm off the midpoint and a `major` sweep a
  // hair over π: 25 tessellation chords for a semicircle. The tie is now decided on the
  // squares and built from them: centre on the midpoint, sweep exactly π, 24 chords.
  const a = { x: -14605, y: 2242 };
  const b = { x: -14389, y: 2332 };
  it.each([
    ["cw", false],
    ["ccw", false],
    ["cw", true],
    ["ccw", true],
  ] as const)("(-14605,2242) → (-14389,2332) radius 117 %s major=%s", (dir, major) => {
    const arc = arcFromChord(a, b, 117, dir, major)!;
    expect(arc.center).toEqual({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    expect(Math.abs(arc.sweep)).toBe(Math.PI);
    expect(arcSteps(arc)).toBe(24);
  });
});

suite("arc radius — the verdict does not depend on how Math.hypot rounds", () => {
  // Red-team reproduction: with `Math.hypot` nudged UP by an ulp, the aquarium's
  // exact-semicircle rotunda raised E_ARC_RADIUS and the plan rendered empty.
  // The lex/parse/resolve stage memos key on the source text and survive `noCache` (only
  // `clearCache()` drops them), so each phase compiles a byte-distinct copy (a trailing
  // comment) — otherwise the perturbed run reads the honest run's resolved arcs and passes
  // without the arc solve ever running. (Measured: it did, on the pre-fix source.)
  const AQUARIUM = readFileSync(new URL("../examples/aquarium.arch", import.meta.url), "utf8");
  const variant = (tag: string): string => `${AQUARIUM}\n# ${tag}\n`;
  const arcCount = (src: string): number =>
    resolve(parse(src).plan!).ir.walls.reduce((n, w) => n + (w.arcs?.filter(Boolean).length ?? 0), 0);

  it("examples/aquarium.arch keeps every arc with hypot perturbed one ulp up or down", () => {
    const honest = arcCount(variant("honest"));
    expect(honest).toBeGreaterThan(0);
    expect(arcErrors(variant("honest-compile"))).toBe(0);
    const real = Math.hypot;
    for (const [tag, nudge] of [
      ["up", 1 + Number.EPSILON],
      ["down", 1 - Number.EPSILON / 2],
    ] as const) {
      const spy = vi.spyOn(Math, "hypot").mockImplementation((...xs: number[]) => real(...xs) * nudge);
      try {
        // Control: the nudge is live and really moves the rotunda's 16 000 mm chord.
        expect(Math.hypot(16000, 0)).not.toBe(16000);
        expect(arcErrors(variant(`${tag}-compile`)), tag).toBe(0);
        expect(arcCount(variant(`${tag}-resolve`)), tag).toBe(honest);
        expect(spy).toHaveBeenCalled();
      } finally {
        spy.mockRestore();
      }
    }
  });
});

suite("arc radius — property over Pythagorean triples × k", () => {
  const triples: Array<[number, number, number]> = [];
  for (let m = 2; m <= 8; m++)
    for (let n = 1; n < m; n++) {
      const g = (x: number, y: number): number => (y ? g(y, x % y) : x);
      if ((m - n) % 2 === 1 && g(m, n) === 1) triples.push([m * m - n * n, 2 * m * n, m * m + n * n]);
    }
  const KS = [1, 2, 3, 7, 10, 25, 50, 99, 100, 137, 250, 500, 999, 1000];
  const DIRS = [
    ["ccw", false],
    ["cw", false],
    ["ccw", true],
    ["cw", true],
  ] as const;

  it("radius exactly chord/2 is always accepted and is the exact semicircle; one 0.001 mm quantum below always refused", () => {
    let accepted = 0;
    for (const [p, q, c] of triples)
      for (const k of KS)
        for (const [sx, sy] of [
          [1, 1],
          [-1, 1],
          [1, -1],
          [-1, -1],
        ] as const)
          for (const [dx, dy] of [
            [p * k * sx, q * k * sy],
            [q * k * sx, p * k * sy],
          ] as Array<[number, number]>) {
            const a = { x: 1000, y: -2000 };
            const b = { x: a.x + dx, y: a.y + dy };
            const half = (c * k) / 2;
            for (const [dir, major] of DIRS) {
              const arc = arcFromChord(a, b, half, dir, major);
              expect(arc, `${JSON.stringify({ a, b, half, dir, major })}`).not.toBeNull();
              expect(arc!.center).toEqual({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
              expect(Math.abs(arc!.sweep)).toBe(Math.PI);
              // One lattice quantum (0.001 mm) below, and a whole millimetre below: no circle.
              expect(arcFromChord(a, b, half - 0.001, dir, major)).toBeNull();
              expect(arcFromChord(a, b, half - 1, dir, major)).toBeNull();
              // One ULP below is under the 0.0005 mm resolution: decided as the tie, and
              // built through the clamps — a finite semicircle, never NaN.
              const ulp = arcFromChord(a, b, half - half * Number.EPSILON, dir, major);
              expect(ulp).not.toBeNull();
              expect(Number.isFinite(ulp!.center.x) && Number.isFinite(ulp!.center.y)).toBe(true);
              expect(Math.abs(Math.abs(ulp!.sweep) - Math.PI)).toBeLessThan(1e-6);
              accepted++;
            }
          }
    // Control: the loop ran over every case it claims to.
    expect(accepted).toBe(triples.length * KS.length * 4 * 2 * DIRS.length);
  }, 60_000);

  it("the accepted arc's drawn endpoints are exactly the authored points", () => {
    for (const [p, q, c] of triples)
      for (const k of [1, 3, 100, 1000]) {
        const a = { x: -500, y: 700 };
        const b = { x: a.x + p * k, y: a.y - q * k };
        for (const r of [(c * k) / 2, (c * k) / 2 + 1, c * k * 3]) {
          const src = wallSrc(a, b, r, " cw");
          expect(arcErrors(src)).toBe(0);
          const arc = wallArc(src)!;
          expect(arc.a).toEqual(a);
          expect(arc.b).toEqual(b);
          const ring = arcTessellate(arc);
          expect(ring[0]).toEqual(a);
          expect(ring[ring.length - 1]).toEqual(b);
        }
      }
  });

  it("the property also holds through the compiler for every k = 1…1000 on the 3-4-5 and 33-56-65 triples", () => {
    for (const [p, q, c] of [
      [3, 4, 5],
      [33, 56, 65],
    ] as const)
      for (let k = 1; k <= 1000; k += k < 20 ? 1 : 37) {
        const b = { x: p * k, y: q * k };
        expect(arcErrors(wallSrc(O, b, (c * k) / 2)), `k=${k}`).toBe(0);
        expect(arcErrors(wallSrc(O, b, (c * k) / 2 - 1)), `k=${k}`).toBe(1);
      }
  });
});

suite("arc radius — the `arc-radius-min` fix always clears the error", () => {
  // The fix used to write `fmt3(hypot / 2)` — half the chord rounded to the NEAREST
  // thousandth — which lands below the true minimum about half the time on an irrational
  // half-chord, so `arch fix` re-raised the error it had just "fixed". It now writes the
  // smallest printed radius that passes the resolver's own predicate. Checked here in
  // EXACT BigInt arithmetic on the printed text: S (in thousandths) spans, S − 1 does not
  // — i.e. never more than one printed unit above the true half-chord.
  const thousandths = (s: string): bigint => {
    const [i = "0", f = ""] = s.replace("-", "").split(".");
    const v = BigInt(i + f.padEnd(3, "0"));
    return s.startsWith("-") ? -v : v;
  };
  const spansExact = (S: bigint, dx: number, dy: number): boolean =>
    4n * S * S >= 1_000_000n * (BigInt(dx) * BigInt(dx) + BigInt(dy) * BigInt(dy));

  /** Compile `src`, take its one `E_ARC_RADIUS`, apply the fix, and return the radius it wrote. */
  const applyArcFix = (src: string): string => {
    const d = compile(src, { noCache: true }).diagnostics.filter((x) => x.code === "E_ARC_RADIUS");
    expect(d, src).toHaveLength(1);
    const fix = d[0]!.fixes?.find((f) => f.fixId === "arc-radius-min");
    expect(fix, src).toBeDefined();
    const fixed = applyFixes(src, [fix!]).output;
    expect(arcErrors(fixed), `${src}\n→\n${fixed}`).toBe(0);
    const written = /radius (-?[\d.]+)/.exec(fixed.slice(fixed.indexOf("arc (")))![1]!;
    // Message, hint and fix quote one number.
    expect(d[0]!.message).toContain(`the minimum is ${written})`);
    expect(d[0]!.hints?.[0]).toBe(`The radius must be at least half the chord: ${written}.`);
    return written;
  };

  // Seeded, so a failure names a reproducible case.
  let seed = 0x5eed1234;
  const rnd = (): number => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const ri = (lo: number, hi: number): number => lo + Math.floor(rnd() * (hi - lo + 1));

  for (const kind of ["wall", "room"] as const) {
    const code = kind === "wall" ? "E_ARC_RADIUS" : "E_ROOM_ARC_RADIUS";
    const source = (length: string, radius: string, grid = ""): string => {
      const edge = `(0,0) arc (L,0) radius ${radius} cw`;
      const body =
        kind === "wall"
          ? `wall exterior thickness 200 { ${edge} }`
          : `room polygon ${edge} (4000,4000) (0,4000) label ""`;
      return `plan "弧" {\n${grid}let L = ${length}\n${body}\n}`;
    };
    const paste = (src: string, expected: string): string => {
      const ds = compile(src, { noCache: true }).diagnostics;
      expect(ds.map((d) => d.code)).toEqual([code]);
      const fix = ds[0]!.fixes![0]!;
      expect(fix.fixId).toBe("arc-radius-min");
      expect(fix.applicability).toBe("machine-applicable");
      expect(fix.edits.map((e) => e.newText)).toEqual([expected]);
      const fixed = applyFixes(src, [fix]).output;
      expect(compile(fixed, { noCache: true }).diagnostics).toEqual([]);
      return fixed;
    };

    it.each([
      ["", "4000", "500", "2000"],
      ["grid 100\n", "4100", "(250 + 250)", "2100"],
    ])(`${kind}: edits only the radius and keeps L live (grid %s)`, (grid, length, radius, min) => {
      const fixed = paste(source(length, radius, grid), min);
      expect(fixed).toBe(source(length, min, grid));
      const changed = fixed.replace(`L = ${length}`, "L = 3000");
      expect(compile(changed, { noCache: true }).diagnostics).toEqual([]);
      const el = resolve(parse(changed).plan!).ir.elements[0]!;
      expect(el.kind).toBe(kind);
      const edge = el.kind === "room" ? el.edges?.[0] : undefined;
      const arc = el.kind === "wall" ? el.arcs?.[0] : edge?.t === "arc" ? edge.arc : undefined;
      expect(arc?.b).toEqual({ x: 3000, y: 0 });
    });

    it.each(["(L/8)", "-500", "(500)"])(`${kind}: separates radius%s from the new number`, (expr) => {
      const src = source("4000", expr).replace("radius ", "radius");
      const fixed = paste(src, " 2000");
      expect(fixed).toBe(source("4000", "2000"));
      expect(compile(fixed.replace("L = 4000", "L = 3000"), { noCache: true }).diagnostics).toEqual([]);
    });

    it(`${kind}: keeps a 0.0001 mm chord and withholds the fix when the grid collapses it`, () => {
      const src = source("0.0001", "0").replace("let L = 0.0001\n", "").replace("(L,0)", "(0.0001,0)");
      expect(paste(src, "0.001")).toBe(src.replace("radius 0", "radius 0.001"));
      const snapped = compile(src.replace("{\n", "{\ngrid 1\n"), { noCache: true }).diagnostics;
      expect(snapped.map((d) => d.code)).toEqual([code]);
      expect(snapped[0]!.fixes).toBeUndefined();
      expect(snapped[0]!.hints?.[0]).toContain("distinct");
    });
  }

  it("checks the closing endpoint as written before fixing a shared room arc", () => {
    const src = `plan "P" {
      for i in 0..2 {
        room polygon (0,0) (4000,0) (4000,4000) arc (i*1000,0) radius 500 cw
      }
    }`;
    const ds = compile(src, { noCache: true }).diagnostics.filter((d) => d.code === "E_ROOM_ARC_RADIUS");
    expect(ds).toHaveLength(2);
    for (const d of ds) expect(d.fixes).toBeUndefined();
  });

  it("random integer chords (any span, any quadrant): the fix clears, and is the smallest printed radius", () => {
    let n = 0;
    for (let i = 0; i < 400; i++) {
      const span = [100, 1000, 30000, 200000][i % 4]!;
      const a = { x: ri(-20000, 20000), y: ri(-20000, 20000) };
      let dx = 0;
      let dy = 0;
      while (dx === 0 && dy === 0) {
        dx = ri(-span, span);
        dy = ri(-span, span);
      }
      const b = { x: a.x + dx, y: a.y + dy };
      const tooSmall = Math.max(1, Math.floor(Math.hypot(dx, dy) / 4));
      const S = thousandths(applyArcFix(wallSrc(a, b, tooSmall, i % 2 ? " cw" : " ccw major")));
      expect(spansExact(S, dx, dy), `${dx},${dy}`).toBe(true);
      expect(spansExact(S - 1n, dx, dy), `${dx},${dy}`).toBe(false);
      n++;
    }
    expect(n).toBe(400);
  });

  it("Pythagorean chords × k: the fix writes exactly c·k/2 (an exact tie), whichever way hypot rounds", () => {
    for (const [p, q, c] of [
      [3, 4, 5],
      [33, 56, 65],
      [20, 21, 29],
      [7, 24, 25],
    ] as const)
      for (let k = 1; k <= 1000; k += k < 20 ? 1 : 53) {
        const written = applyArcFix(wallSrc(O, { x: p * k, y: q * k }, 1));
        expect(Number(written), `k=${k}`).toBe((c * k) / 2);
      }
  });

  it("on a snapping grid the fix writes a grid multiple the snap keeps, and it still clears", () => {
    // `grid 100` snaps the radius too: a 3 dp minimum such as 3535.534 snapped DOWN to 3500
    // and failed again. The fix walks the grid lattice instead, through the same snap.
    for (const [dx, dy] of [
      [5000, 5000],
      [7000, 3100],
      [12300, 6700],
    ] as const) {
      const src = `plan "p" {\n  grid 100\n  wall id=w exterior thickness 200 { (0,0) arc (${dx},${dy}) radius 100 }\n}\n`;
      const written = Number(applyArcFix(src));
      expect(written % 100, `${dx},${dy}`).toBe(0);
      // The smallest grid multiple that spans.
      expect(4 * written * written >= dx * dx + dy * dy).toBe(true);
      expect(4 * (written - 100) ** 2 < dx * dx + dy * dy).toBe(true);
    }
  });

  it("expression end points with more than 3 decimals: the fix still clears", () => {
    // Keep both endpoint expressions intact, even off the printed lattice.
    let n = 0;
    for (let i = 0; i < 300; i++) {
      const frac = (): string => `${ri(-30000, 30000)}/${[3, 7, 9, 11, 13, 17][ri(0, 5)]}`;
      const src = `plan "p" {\n  wall id=w exterior thickness 200 { (${frac()}, ${frac()}) arc (${frac()}, ${frac()}) radius 1${i % 2 ? " cw" : ""} }\n}\n`;
      const d = compile(src, { noCache: true }).diagnostics.filter((x) => x.code === "E_ARC_RADIUS");
      if (d.length === 0) continue; // a chord under 2 mm: radius 1 already spans it
      const radius = applyArcFix(src);
      expect(applyFixes(src, d[0]!.fixes!).output).toBe(src.replace("radius 1", `radius ${radius}`));
      n++;
    }
    expect(n).toBeGreaterThan(290);
  });
});

suite("arc radius — decimal semicircles are decided exactly, on the 0.001 mm lattice", () => {
  // Float squares are not exact for decimals: (9.3, 12.4) squares to 240.25000000000003
  // against 4 · 7.75² = 240.25, which refused a true semicircle and offered "7.751".
  const th = (v: number): string => {
    const s = String(Math.abs(v)).padStart(4, "0");
    const out = `${s.slice(0, -3)}.${s.slice(-3)}`.replace(/\.?0+$/, "");
    return `${v < 0 ? "-" : ""}${out}`;
  };
  const decSrc = (ax: number, ay: number, bx: number, by: number, r: number, tail = ""): string =>
    `plan "p" {\n  wall id=w exterior thickness 2 { (${th(ax)},${th(ay)}) arc (${th(bx)},${th(by)}) radius ${th(r)}${tail} }\n}\n`;

  it.each([
    ["(0,0) → (9.3,12.4) radius 7.75", decSrc(0, 0, 9300, 12400, 7750)],
    ["(0,0) → (1.83,2.44) radius 1.525", decSrc(0, 0, 1830, 2440, 1525)],
    ["(0,0) → (0.294,0.392) radius 0.245", decSrc(0, 0, 294, 392, 245)],
  ])("%s is accepted as the exact semicircle", (_name, src) => {
    expect(arcErrors(src)).toBe(0);
    const arc = wallArc(src)!;
    expect(arc.center).toEqual({ x: (arc.a.x + arc.b.x) / 2, y: (arc.a.y + arc.b.y) / 2 });
    expect(Math.abs(arc.sweep)).toBe(Math.PI);
  });

  it("Pythagorean ties × k at 1, 2 and 3 dp: every tie accepted, one quantum short refused", () => {
    let cases = 0;
    for (const unit of [100, 10, 1]) // thousandths per step: 0.1, 0.01, 0.001 mm
      for (const [p, q, c] of [
        [3, 4, 5],
        [5, 12, 13],
        [8, 15, 17],
        [20, 21, 29],
        [33, 56, 65],
      ] as const)
        for (let k = 1; k <= 200; k += k < 30 ? 1 : 17) {
          if ((c * k * unit) % 2 !== 0) continue; // the half-chord must sit on the lattice
          const ax = ((k * 37) % 50) * unit - 900;
          const ay = ((k * 53) % 70) * unit + 400;
          for (const [sx, sy, swap] of [
            [1, 1, false],
            [-1, 1, true],
            [1, -1, true],
            [-1, -1, false],
          ] as const) {
            const dx = (swap ? q : p) * k * unit * sx;
            const dy = (swap ? p : q) * k * unit * sy;
            const R = (c * k * unit) / 2;
            const tail = sx > 0 ? " cw" : " ccw major";
            expect(arcErrors(decSrc(ax, ay, ax + dx, ay + dy, R, tail)), `${unit} ${p},${q} k=${k}`).toBe(0);
            expect(arcErrors(decSrc(ax, ay, ax + dx, ay + dy, R - 1, tail)), `${unit} ${p},${q} k=${k}`).toBe(1);
            cases++;
          }
        }
    expect(cases).toBeGreaterThan(1000);
  }, 30_000);
});
