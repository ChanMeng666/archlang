/**
 * `site { … terrain { tri (x,y,z) (x,y,z) (x,y,z) … } }` (BW15.2, issue #1106): the surveyed ground
 * as the author's triangles, parsed and checked, drawn nowhere. Design
 * `docs/plans/product-roadmap/design/terrain-and-retaining.md` § 3.1, § 4 and § 5.
 *
 * The sample is the issue's survey, `test/terrain-fixtures/slope-1106.arch` (271 faces): it raises
 * nothing, and its facts (§ 1.1) are read back off the parse. Then one plan per code with its span
 * pinned, the charge-before-allocate proof, law 2 (with the field, SVG, `--view` and `lint()` equal the
 * same source with the block blanked out, `describe()` differs only by the walls' ground keys of
 * BW15.3 in `heights`, and the diagnostics differ only by terrain codes and, on a plan with a basement
 * and no `datum level`, `W_DATUM_LOWEST_STOREY`), law 4 (shuffled lines and
 * turned triangles describe alike, the walls' ground facts included, and a defective
 * terrain is found to hold the same defects, named by its triangles), the words, the repeat, the printer and Plan JSON. The byte-identity law for plans without
 * the field is `test/terrain-byte-identity.test.ts`; the step counts are pinned in
 * `test/step-budget.test.ts`.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe as suite, expect, it } from "vitest";
import type { SiteTerrain, TerrainTri } from "../src/ast.js";
import { diagnosticToJson } from "../src/diagnostic-json.js";
import { capDiagnostics, type Diagnostic, MAX_DIAGNOSTICS, offsetToLineCol } from "../src/diagnostics.js";
import { DIAGNOSTIC_STEPS, MAX_EVAL_STEPS, withStepMeter } from "../src/expr.js";
import { RING_READS_PER_STEP } from "../src/geometry/polygon.js";
import { compile, describe, format, lint } from "../src/index.js";
import { parse } from "../src/parser.js";
import { planToJson } from "../src/plan-json.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { siteBlock } from "../src/site-block.js";
import { checkTerrain, terrainUpfrontSteps } from "../src/terrain.js";
import { ROOT } from "./helpers/rectilinear-rooms-law.js";

const SAMPLE = readFileSync(join(ROOT, "test/terrain-fixtures/slope-1106.arch"), "utf8");
const HAUS = readFileSync(join(ROOT, "test/stair-facts-fixtures/haus_winders.arch"), "utf8");

/** A single-storey plan whose site writes `fields`. */
const single = (fields: string): string =>
  `plan "P" {\n  units mm\n  site {\n    street south\n${fields}\n  }\n  wall id=w exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }\n  room id=a at (0,0) size 4000x3000 label "Garage" uses garage\n  door id=d at (2000,3000) width 900 wall w\n}\n`;
/** A `terrain` block of the given `tri` lines. */
const block = (...tris: string[]): string => `    terrain {\n${tris.map((t) => `      tri ${t}\n`).join("")}    }`;

const terrainOf = (src: string): SiteTerrain | undefined => {
  const plan = parse(src, BUILTIN_REGISTRY).plan;
  return plan ? siteBlock(plan)?.terrain : undefined;
};
const diagnosticsOf = (src: string) => compile(src, { noCache: true }).diagnostics;
const codesOf = (src: string): string[] => diagnosticsOf(src).map((d) => d.code ?? "");
/** Every storey's SVG, in page order. */
const pagesOf = (src: string, opts: { view?: "iso" } = {}): string[] => {
  const o = compile(src, { noCache: true, ...opts });
  return o.pages ? o.pages.map((p) => p.svg) : [o.svg];
};
/** The source with its `terrain { … }` block overwritten by spaces (newlines kept), so every byte
 *  offset and line after it is unchanged. */
const blanked = (src: string): string => {
  const t = terrainOf(src)!;
  const { start, end } = t.span;
  return src.slice(0, start) + src.slice(start, end).replace(/[^\n]/g, " ") + src.slice(end);
};
const isTerrainCode = (code: string | undefined): boolean =>
  (code?.startsWith("E_TERRAIN_") || code?.startsWith("W_TERRAIN_")) ?? false;

/** The BW15.3 keys a wall's `heights` row gains from a terrain. */
const GROUND_KEYS = ["ground_at", "ground_max", "embedment", "ground_omitted"];
/** A summary with every wall row's ground keys taken out of each storey's `heights`, and the block
 *  itself where only the terrain opened it (`opened`), so it reads as the source without the field. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const withoutGround = (summary: any, opened: boolean): unknown => {
  const strip = (s: { heights?: { walls: Record<string, unknown>[] } }) => {
    if (!s.heights) return;
    if (opened) delete s.heights;
    else for (const w of s.heights.walls) for (const k of GROUND_KEYS) delete w[k];
  };
  const copy = JSON.parse(JSON.stringify(summary));
  // RM9.125: a terrain on a plan with a basement and no `datum level` adds `W_DATUM_LOWEST_STOREY` to
  // the summary's diagnostics (pinned where it is raised, in the diagnostics law below).
  if (Array.isArray(copy.diagnostics))
    copy.diagnostics = copy.diagnostics.filter((d: { code?: string }) => d.code !== "W_DATUM_LOWEST_STOREY");
  strip(copy);
  for (const l of copy.levels ?? []) strip(l);
  return copy;
};
const groundKeysIn = (summary: unknown): number =>
  (JSON.stringify(summary).match(/"(ground_at|ground_max|embedment|ground_omitted)"/g) ?? []).length;

suite("terrain: the #1106 sample", () => {
  it("raises nothing on compile(), and its facts are the design's (§ 1.1)", () => {
    expect(diagnosticsOf(SAMPLE)).toEqual([]);
    const t = terrainOf(SAMPLE)!;
    expect(t.tris).toHaveLength(271);
    const pts = t.tris.flatMap((x) => x.pts);
    expect(new Set(pts.map((p) => `${p.x},${p.y}`)).size).toBe(158);
    expect(pts.every((p) => Number.isInteger(p.x) && Number.isInteger(p.y) && Number.isInteger(p.z))).toBe(true);
    const range = (k: "x" | "y" | "z") => [Math.min(...pts.map((p) => p[k])), Math.max(...pts.map((p) => p[k]))];
    // x 4.628–42.016 m; y 3.369–20.416 m, turned (21000 − 1000·y); z −0.435–+7.760 m.
    expect([range("x"), range("y"), range("z")]).toEqual([
      [4628, 42016],
      [584, 17631],
      [-435, 7760],
    ]);
    // The first face is the one § 3.1 and § 6 quote.
    expect(t.tris[0]!.pts.map((p) => [p.x, p.y, p.z])).toEqual([
      [38517, 12640, 5659],
      [39245, 14637, 6154],
      [41735, 11915, 7605],
    ]);
  });
});

suite("terrain: one plan per code, its span pinned", () => {
  const spanned = (src: string): [string, string, number, number][] =>
    diagnosticsOf(src)
      .filter((d) => isTerrainCode(d.code))
      .map((d) => [d.code!, src.slice(d.span!.start, d.span!.end), d.span!.start, d.span!.end]);

  it("E_TERRAIN_POINT: on the point, for each way a point is refused; its `tri` is dropped", () => {
    const src = single(
      block(
        "(0,0,0) (4000,0,0) (0,3000,1.5)",
        "(0,0,0) (4000,0,0) (0,3000,1+1)",
        "(0,0,0) (4000,0,0) (0,3000)",
        "(0,0,0) (4000,0,0) (0,3000,0,0)",
        "(0,0,0) (4000,0,0) (0,3m,0)",
        "(33554433,0,0) (4000,0,0) (0,3000,0)",
        "(0,-33554433,0) (4000,0,0) (0,3000,0)",
        "(0,0,100001) (4000,0,0) (0,3000,0)",
      ),
    );
    expect(spanned(src)).toEqual([
      ["E_TERRAIN_POINT", "(0,3000,1.5)", 91, 103],
      ["E_TERRAIN_POINT", "(0,3000,1+1)", 133, 145],
      ["E_TERRAIN_POINT", "(0,3000)", 175, 183],
      ["E_TERRAIN_POINT", "(0,3000,0,0)", 213, 225],
      ["E_TERRAIN_POINT", "(0,3m,0)", 255, 263],
      ["E_TERRAIN_POINT", "(33554433,0,0)", 274, 288],
      ["E_TERRAIN_POINT", "(0,-33554433,0)", 321, 336],
      ["E_TERRAIN_POINT", "(0,0,100001)", 369, 381],
    ]);
    expect(terrainOf(src)!.tris).toEqual([]);
    // Exactly at the bounds is a point.
    const edge = single(block("(-33554432,33554432,-100000) (4000,0,0) (0,3000,100000)"));
    expect(codesOf(edge)).toEqual([]);
    expect(terrainOf(edge)!.tris[0]!.pts.map((p) => [p.x, p.y, p.z])).toEqual([
      [-33554432, 33554432, -100000],
      [4000, 0, 0],
      [0, 3000, 100000],
    ]);
  });

  it("E_TERRAIN_DEGENERATE: on the `tri`, for collinear and for coincident corners", () => {
    const src = single(block("(0,0,0) (2000,0,0) (4000,0,100)", "(0,0,0) (0,0,0) (0,3000,0)"));
    expect(spanned(src)).toEqual([
      ["E_TERRAIN_DEGENERATE", "tri (0,0,0) (2000,0,0) (4000,0,100)", 68, 103],
      ["E_TERRAIN_DEGENERATE", "tri (0,0,0) (0,0,0) (0,3000,0)", 110, 140],
    ]);
  });

  it("E_TERRAIN_VERTEX_CONFLICT: on the later point, naming the earlier one's `tri` by line and column", () => {
    const src = single(block("(0,0,0) (4000,0,0) (0,3000,0)", "(4000,0,50) (4000,3000,0) (0,3000,0)"));
    expect(spanned(src)).toEqual([["E_TERRAIN_VERTEX_CONFLICT", "(4000,0,50)", 112, 123]]);
    // Was "… has z 0 on line 6: …" (RM9.125 adds the column, as E_TERRAIN_OVERLAP has since RM9.111).
    expect(diagnosticsOf(src)[0]!.message).toBe(
      "This point's (x,y) has z 0 in the `tri` on line 6, column 7: one position, one ground height",
    );
  });

  it("E_TERRAIN_VERTEX_CONFLICT: two `tri` on one line are told apart by column (RM9.125)", () => {
    // The third face writes (5000,0) at z 50; the second wrote it at z 0, after the first on line 6,
    // which does not hold that point. Named by line alone, the report could not say which one it meant.
    const src = single(
      `    terrain {\n      tri (0,0,0) (1000,0,0) (0,1000,0) tri (5000,0,0) (9000,0,0) (5000,3000,0)\n` +
        `      tri (5000,0,50) (5000,-3000,0) (9000,0,0)\n    }`,
    );
    const second = terrainOf(src)!.tris[1]!;
    expect([second.line, second.col]).toEqual([6, 41]);
    expect(offsetToLineCol(src, src.indexOf("tri (0,0,0)"))).toEqual({
      line: 6,
      col: 7,
    });
    expect(spanned(src)).toEqual([["E_TERRAIN_VERTEX_CONFLICT", "(5000,0,50)", 152, 163]]);
    const [d] = diagnosticsOf(src);
    expect(d!.message).toBe(
      "This point's (x,y) has z 0 in the `tri` on line 6, column 41: one position, one ground height",
    );
    // The column a machine reads off the named face's own span is the column the message names.
    expect(diagnosticToJson(src, { ...d!, span: second.span })).toMatchObject({
      line: 6,
      col: 41,
    });
  });

  it("E_TERRAIN_OVERLAP: on the later `tri`, naming the other's line and column, for an overlap and a T-junction", () => {
    const overlap = single(block("(0,0,0) (4000,0,0) (0,3000,0)", "(100,100,0) (5000,100,0) (100,5000,0)"));
    expect(spanned(overlap)).toEqual([["E_TERRAIN_OVERLAP", "tri (100,100,0) (5000,100,0) (100,5000,0)", 108, 149]]);
    expect(diagnosticsOf(overlap)[0]!.message).toBe(
      "This `tri` overlaps the one on line 6, column 7: the ground would have two heights",
    );
    const tee = single(block("(0,0,0) (4000,0,0) (0,3000,0)", "(2000,0,0) (4000,-3000,0) (4000,0,0)"));
    expect(spanned(tee)).toEqual([["E_TERRAIN_OVERLAP", "tri (2000,0,0) (4000,-3000,0) (4000,0,0)", 108, 148]]);
    expect(diagnosticsOf(tee)[0]!.message).toBe(
      "This `tri` and the one on line 6, column 7 meet at a T-junction: a corner inside the other's edge",
    );
    // The same face written twice, its corners in another order, overlaps itself.
    expect(codesOf(single(block("(0,0,0) (4000,0,0) (0,3000,0)", "(4000,0,0) (0,3000,0) (0,0,0)")))).toEqual([
      "E_TERRAIN_OVERLAP",
    ]);
  });

  it("E_TERRAIN_OVERLAP: two `tri` on one line are told apart by column, the one `--json` gives its span (RM9.111)", () => {
    // The third face overlaps the second, written after the first on line 6; the first touches
    // neither. Named by line alone, the report could not say which of the two it meant.
    const src = single(
      `    terrain {\n      tri (0,0,0) (1000,0,0) (0,1000,0) tri (5000,0,0) (9000,0,0) (5000,3000,0)\n` +
        `      tri (5100,100,0) (9900,100,0) (5100,4900,0)\n    }`,
    );
    const second = src.indexOf("tri (5000,0,0)");
    const { line, col } = offsetToLineCol(src, second);
    expect([line, col]).toEqual([6, 41]);
    expect(offsetToLineCol(src, src.indexOf("tri (0,0,0)"))).toEqual({ line: 6, col: 7 });
    // Spanned on the later `tri` as before, naming the second on its line, not the first.
    expect(spanned(src)).toEqual([["E_TERRAIN_OVERLAP", "tri (5100,100,0) (9900,100,0) (5100,4900,0)", 148, 191]]);
    const [d] = diagnosticsOf(src);
    expect(d!.message).toBe("This `tri` overlaps the one on line 6, column 41: the ground would have two heights");
    // The `col` a machine reads off the named face's own report is the column the message names.
    const other = terrainOf(src)!.tris[1]!;
    expect([other.line, other.col]).toEqual([line, col]);
    expect(diagnosticToJson(src, { ...d!, span: other.span })).toMatchObject({ line, col });
  });

  it("controls: a shared edge, a shared corner and a corner on another's corner are one surface", () => {
    const shared = single(block("(0,0,0) (4000,0,0) (0,3000,0)", "(4000,0,0) (4000,3000,0) (0,3000,0)"));
    expect(codesOf(shared)).toEqual([]);
    // Two slivers that touch only at the origin, whose separating line runs along no edge of either
    // at the touch: each still has an edge with the other wholly outside it.
    const corner = single(block("(0,0,0) (-1000,-10000,0) (1000,-10000,0)", "(0,0,0) (-1000,10000,0) (2000,10000,0)"));
    expect(codesOf(corner)).toEqual([]);
    // Boxes that touch but triangles that do not.
    const apart = single(block("(0,0,0) (4000,0,0) (0,3000,0)", "(4000,3000,0) (4000,1000,0) (2000,3000,0)"));
    expect(codesOf(apart)).toEqual([]);
  });
});

suite("terrain: charged before anything is allocated", () => {
  const sampleTerrain = (): SiteTerrain => terrainOf(SAMPLE)!;
  /** The sample's charge: up front, a step per 14 pairs read, a step per candidate pair. */
  const NEED = 2710 + 470 + 1739;

  it("the sample costs exactly its count: one step less is `E_STEP_LIMIT`", () => {
    expect(terrainUpfrontSteps(271)).toBe(2710);
    const fits = withStepMeter(MAX_EVAL_STEPS - NEED, () => checkTerrain(sampleTerrain(), () => {}));
    expect("value" in fits && fits.used).toBe(MAX_EVAL_STEPS);
    const short = withStepMeter(MAX_EVAL_STEPS - NEED + 1, () => checkTerrain(sampleTerrain(), () => {}));
    expect("signal" in short).toBe(true);
  });

  it("a meter that cannot pay the up-front charge stops before a single triangle is read", () => {
    const t = sampleTerrain();
    let reads = 0;
    const tris = new Proxy(t.tris, {
      get(target, key, receiver) {
        if (typeof key === "string" && /^\d+$/.test(key)) reads++;
        return Reflect.get(target, key, receiver) as TerrainTri;
      },
    });
    const run = withStepMeter(MAX_EVAL_STEPS - terrainUpfrontSteps(271) + 1, () =>
      checkTerrain({ ...t, tris }, () => {}),
    );
    expect("signal" in run).toBe(true);
    expect(reads).toBe(0);
    // Control: the same proxy, paid for, reads every triangle.
    withStepMeter(0, () => checkTerrain({ ...t, tris }, () => {}));
    expect(reads).toBeGreaterThanOrEqual(271);
  });

  it("triangles that all overlap one another end in ONE `E_STEP_LIMIT`, on the block", () => {
    const far = 1_000_000;
    const lines = Array.from({ length: 3200 }, (_, i) => `(${-i},0,0) (${far},${i + 1},0) (${i + 1},${far},0)`);
    const src = single(block(...lines));
    const ds = diagnosticsOf(src);
    expect(ds.map((d) => d.code)).toEqual(["E_STEP_LIMIT"]);
    expect(src.slice(ds[0]!.span!.start, ds[0]!.span!.end).startsWith("terrain {")).toBe(true);
  }, 30_000);
});

suite("terrain: past the diagnostic cap no report is built, and nothing shown changes (RM9.111)", () => {
  /**
   * `n` triangles written right to left: `tri` k has corners `(-k,0)`, `(1000,0)`, `(500,1000)`, so
   * for `i < k` the corner `(-i,0)` lies inside `tri` k's edge `(-k,0)→(1000,0)`: every pair meets at
   * a T-junction. `per` triangles share a line. The sweep reads them by left edge, last-written
   * first, so pairs are found far from the order a compile shows them in: a first-500 cut would show
   * other reports.
   */
  const fan = (n: number, per = 1): string => {
    const tris = Array.from({ length: n }, (_, k) => `tri (${-k},0,0) (1000,0,0) (500,1000,0)`);
    const lines: string[] = [];
    for (let k = 0; k < n; k += per) lines.push(`      ${tris.slice(k, k + per).join(" ")}`);
    return `    terrain {\n${lines.join("\n")}\n    }`;
  };
  /** Every report, by brute force: each pair, on its later `tri`, as the sweep finds them (ties on
   *  one `tri` by the earlier one, last-written first), in the compile's stable sort by span. */
  const everyReport = (src: string): Diagnostic[] => {
    const tris = terrainOf(src)!.tris;
    const out: Diagnostic[] = [];
    for (let k = 0; k < tris.length; k++)
      for (let i = k - 1; i >= 0; i--)
        out.push({
          severity: "error",
          code: "E_TERRAIN_OVERLAP",
          message: `This \`tri\` and the one on line ${tris[i]!.line}, column ${tris[i]!.col} meet at a T-junction: a corner inside the other's edge`,
          span: tris[k]!.span,
        });
    return out;
  };
  const built = (src: string): number => {
    let n = 0;
    checkTerrain(terrainOf(src)!, () => n++);
    return n;
  };

  it("builds MAX_DIAGNOSTICS + 1 report objects for 1,770 overlapping pairs, not 1,770", () => {
    const src = single(fan(60));
    expect(everyReport(src)).toHaveLength(1770);
    expect(built(src)).toBe(MAX_DIAGNOSTICS + 1);
    // Two `tri` to a line: each report still names its other `tri` by column, so no two read alike
    // and a plan of several storeys shows every one; no second selection is held.
    const paired = single(fan(60, 2));
    const messages = everyReport(paired).map((d) => `${d.span!.start} ${d.message}`);
    expect(new Set(messages).size).toBe(1770);
    expect(built(paired)).toBe(MAX_DIAGNOSTICS + 1);
    // Under the cap, every report is built.
    expect(built(single(fan(30)))).toBe(435);
  });

  it("shows exactly what reporting every pair showed: the first 500 in order, then the cap", () => {
    for (const per of [1, 2]) {
      const src = single(fan(40, per));
      const all = everyReport(src);
      expect(all.length).toBeGreaterThan(MAX_DIAGNOSTICS);
      expect(JSON.stringify(diagnosticsOf(src))).toBe(JSON.stringify(capDiagnostics(all, src.length)));
    }
  });

  it("a plan of several storeys shows each different report once: the first 500 of those", () => {
    const src = HAUS.replace(/}\s*$/, `  site {\n    street south\n${fan(60, 2)}\n  }\n}\n`);
    const seen = new Set<string>();
    const distinct = everyReport(src).filter((d) => !seen.has(JSON.stringify(d)) && seen.add(JSON.stringify(d)));
    expect(distinct.length).toBeGreaterThan(MAX_DIAGNOSTICS);
    // The house alone reports nothing, so the terrain's reports are the whole list.
    expect(diagnosticsOf(HAUS)).toEqual([]);
    expect(JSON.stringify(diagnosticsOf(src))).toBe(JSON.stringify(capDiagnostics(distinct, src.length)));
  });

  it("the charge is still every pair found: up front, the reads, each pair and each report's 64", () => {
    const src = single(fan(40));
    const pairs = everyReport(src).length;
    const need = terrainUpfrontSteps(40) + Math.ceil(pairs / RING_READS_PER_STEP) + pairs + pairs * DIAGNOSTIC_STEPS;
    expect(need).toBe(280 + 56 + 780 + 49_920);
    const fits = withStepMeter(MAX_EVAL_STEPS - need, () => checkTerrain(terrainOf(src)!, () => {}));
    expect("value" in fits && fits.used).toBe(MAX_EVAL_STEPS);
    const short = withStepMeter(MAX_EVAL_STEPS - need + 1, () => checkTerrain(terrainOf(src)!, () => {}));
    expect("signal" in short).toBe(true);
  });
});

suite("terrain: draws nothing, lints nothing, describes only the walls' ground (design § 5, law 2)", () => {
  const CASES: [string, string][] = [
    ["the #1106 sample", SAMPLE],
    [
      "the three-storey house, with a ground and a datum beside it",
      HAUS.replace(
        /}\s*$/,
        `  site {\n    street south\n    ground -450\n${block("(0,0,0) (20000,0,500) (0,20000,800)")}\n  }\n}\n`,
      ),
    ],
  ];
  /** A terrain the checks refuse: its plan stops at the error, so only its diagnostics compare. */
  const REFUSED: [string, string][] = [
    [
      "a single storey whose triangles are refused",
      single(
        block(
          "(0,0,0) (4000,0,0) (0,3000,0)",
          "(100,100,0) (5000,100,0) (100,5000,9)",
          "(0,0,0) (1,1,1) (2,2,2)",
          "(0,0,1.5) (1,0,0) (0,1,0)",
        ),
      ),
    ],
  ];

  it.each(CASES)(
    "%s: SVG, `--view` and lint equal the block blanked out",
    (_name, src) => {
      const without = blanked(src);
      expect(terrainOf(without)).toBeUndefined();
      expect(pagesOf(src)).toEqual(pagesOf(without));
      expect(pagesOf(src, { view: "iso" })).toEqual(pagesOf(without, { view: "iso" }));
      expect(JSON.stringify(lint(src))).toBe(JSON.stringify(lint(without)));
    },
    30_000,
  );

  // Until BW15.3 this was `describe(src)` equal to `describe(without)` byte for byte; the walls' ground
  // facts are what the field now adds (design § 5, law 2: `describe()` differs only in `heights`).
  it.each(CASES)("%s: describe differs only by the walls' ground keys in `heights`", (_name, src) => {
    const without = blanked(src);
    const opened = (describe(without) as { heights?: unknown }).heights === undefined;
    expect(groundKeysIn(describe(src))).toBeGreaterThan(0);
    expect(groundKeysIn(describe(without))).toBe(0);
    expect(JSON.stringify(withoutGround(describe(src), opened))).toBe(JSON.stringify(describe(without)));
  });

  it("a plan whose only vertical clause is the terrain gains the `heights` block, and nothing else", () => {
    const src = single(block("(-1000,-1000,0) (6000,-1000,500) (-1000,6000,900)"));
    const without = blanked(src);
    expect((describe(without) as { heights?: unknown }).heights).toBeUndefined();
    expect(groundKeysIn(describe(src))).toBeGreaterThan(0);
    expect(JSON.stringify(withoutGround(describe(src), true))).toBe(JSON.stringify(describe(without)));
    expect(pagesOf(src)).toEqual(pagesOf(without));
    expect(JSON.stringify(lint(src))).toBe(JSON.stringify(lint(without)));
  });

  // RM9.125: a terrain on a plan with a storey below level 0 and no `datum level` also raises
  // `W_DATUM_LOWEST_STOREY` (its heights are measured from the basement's floor): the house has a
  // basement, level -1, so its case gains exactly that one warning, on the `terrain` keyword.
  it.each([...CASES, ...REFUSED])("%s: the diagnostics differ only by terrain codes", (_name, src) => {
    const all = diagnosticsOf(src);
    const lowest = all.filter((d) => d.code === "W_DATUM_LOWEST_STOREY");
    expect(lowest.map((d) => src.slice(d.span!.start, d.span!.end))).toEqual(
      src.includes("level -1") ? ["terrain"] : [],
    );
    const rest = all.filter((d) => !isTerrainCode(d.code) && d.code !== "W_DATUM_LOWEST_STOREY");
    expect(JSON.stringify(rest)).toBe(JSON.stringify(diagnosticsOf(blanked(src))));
  });

  it.each(CASES)("%s: Plan JSON differs only by its `site terrain` row", (_name, src) => {
    const doc = planToJson(src);
    expect(doc.dropped?.filter((r) => r.clause === "site terrain")).toEqual([
      { clause: "site terrain", count: terrainOf(src)!.tris.length },
    ]);
    // Its diagnostics are compile()'s: the house gains `W_DATUM_LOWEST_STOREY` (RM9.125), pinned above.
    const rest = {
      ...doc,
      diagnostics: doc.diagnostics.filter((d) => d.code !== "W_DATUM_LOWEST_STOREY"),
      dropped: doc.dropped?.filter((r) => r.clause !== "site terrain"),
    };
    if (rest.dropped?.length === 0) delete rest.dropped;
    expect(JSON.stringify(rest)).toBe(JSON.stringify(planToJson(blanked(src))));
  });

  it("a multi-storey plan checks its triangles once: one report, on no storey", () => {
    const src = CASES[1]![1].replace("(0,20000,800)", "(0,20000,800)\n      tri (100,100,0) (5000,100,0) (100,5000,0)");
    const ds = diagnosticsOf(src).filter((d) => isTerrainCode(d.code));
    expect(ds.map((d) => [d.code, d.level])).toEqual([["E_TERRAIN_OVERLAP", undefined]]);
  });
});

suite("terrain: the order lines and corners are written in changes nothing found (design § 5, law 4)", () => {
  /** A fixed shuffle of the `tri` lines (a seeded LCG), each triangle's corners turned by its index. */
  const permuted = (src: string, seed: number): string => {
    const t = terrainOf(src)!;
    const lines = t.tris.map((x) => src.slice(x.span.start, x.span.end));
    let s = seed;
    const order = lines.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      s = (Math.imul(s, 1103515245) + 12345) >>> 0;
      const j = s % (i + 1);
      [order[i], order[j]] = [order[j]!, order[i]!];
    }
    const turned = order.map((k, i) => {
      const pts = t.tris[k]!.pts.map((p) => `(${p.x}, ${p.y}, ${p.z})`);
      const r = i % 3;
      return `      tri ${[...pts.slice(r), ...pts.slice(0, r)].join(" ")}`;
    });
    const first = t.tris[0]!.span.start;
    const lineStart = src.lastIndexOf("\n", first) + 1;
    const last = t.tris[t.tris.length - 1]!.span.end;
    return src.slice(0, lineStart) + turned.join("\n") + src.slice(last);
  };

  // Since BW15.3 the describe() half bites: the walls' ground facts are read off the triangles (the
  // sample is in the printer's form, so no offset moves and only those can).
  it.each([1, 7, 1106])("seed %i: the sample describes byte for byte alike and raises nothing", (seed) => {
    const p = permuted(SAMPLE, seed);
    expect(p).not.toBe(SAMPLE);
    expect(terrainOf(p)!.tris).toHaveLength(271);
    expect(groundKeysIn(describe(SAMPLE))).toBeGreaterThan(0);
    expect(JSON.stringify(describe(p))).toBe(JSON.stringify(describe(SAMPLE)));
    expect(diagnosticsOf(p)).toEqual([]);
  });

  // The same with walls whose points are no whole mm (the BigInt path), a curved edge, a wall off the
  // survey and a closed one, over a small terrain, on two storeys.
  const MIXED = `plan "M" {
  units mm
  site {
    terrain {
      tri (0, 0, 0) (10000, 0, 4000) (10000, 10000, 6000)
      tri (0, 0, 0) (10000, 10000, 6000) (0, 10000, 2000)
      tri (10000, 0, 4000) (20000, 5000, 900) (10000, 10000, 6000)
    }
  }
  level 1 {
    wall id=a exterior thickness 200 { (1000.25, 1000) (15000.5, 5000.125) (9000, 9000) close }
    wall id=b exterior thickness 200 { (1000, 1000) arc (9000, 1000) radius 5000 }
  }
  level 2 {
    wall id=c exterior thickness 200 { (500.75, 9500) (19000, 5000) }
    wall id=o exterior thickness 200 { (9000, 9000) (12000, 9000.5) }
  }
}
`;
  it.each([1, 7, 1106])("seed %i: walls off the whole mm, curved and closed describe alike too", (seed) => {
    const p = permuted(MIXED, seed);
    expect(p).not.toBe(MIXED);
    expect(diagnosticsOf(MIXED)).toEqual([]);
    expect(groundKeysIn(describe(MIXED))).toBeGreaterThan(6);
    expect(JSON.stringify(describe(p))).toBe(JSON.stringify(describe(MIXED)));
    expect(diagnosticsOf(p)).toEqual([]);
  });

  /** What a defective terrain is found to hold, named so the order written cannot move it: a triangle
   *  by its sorted corners, an overlap by its unordered pair (one entry per report), a height
   *  conflict by its `(x,y)` (a set: how many points of one position are reported depends on order). */
  const defects = (src: string): string[] => {
    const t = terrainOf(src)!;
    const key = (tri: TerrainTri) =>
      tri.pts
        .map((p) => `${p.x},${p.y},${p.z}`)
        .sort()
        .join(" ");
    const at = (start: number) => t.tris.find((x) => x.span.start <= start && start < x.span.end)!;
    const named = (line: number, col: number) => t.tris.find((x) => x.line === line && x.col === col)!;
    const found: string[] = [];
    const heights = new Set<string>();
    for (const d of diagnosticsOf(src)) {
      const start = d.span!.start;
      if (d.code === "E_TERRAIN_DEGENERATE") found.push(`degenerate ${key(at(start))}`);
      else if (d.code === "E_TERRAIN_VERTEX_CONFLICT") {
        const p = at(start).pts.find((q) => q.span.start === start)!;
        heights.add(`two heights at ${p.x},${p.y}`);
      } else if (d.code === "E_TERRAIN_OVERLAP") {
        const [, line, col] = /on line (\d+), column (\d+)/.exec(d.message)!;
        const other = named(Number(line), Number(col));
        const kind = d.message.includes("T-junction") ? "T-junction" : "overlap";
        found.push(`${kind} ${[key(at(start)), key(other)].sort().join(" | ")}`);
      }
    }
    return [...found, ...heights].sort();
  };

  // A big face over two small ones, a T-junction, a height conflict and a collinear `tri`.
  const A = "(0,0,0) (9000,0,0) (0,9000,0)";
  const B = "(1000,1000,0) (2000,1000,0) (1000,2000,0)";
  const C = "(3000,1000,0) (4000,1000,0) (3000,2000,0)";
  const DEFECTIVE = single(
    block(
      A,
      B,
      C,
      "(20000,0,0) (24000,0,0) (20000,4000,0)",
      "(22000,0,0) (24000,-3000,0) (20000,-3000,0)",
      "(30000,0,0) (32000,0,0) (30000,2000,0)",
      "(32000,0,50) (34000,0,0) (32000,2000,0)",
      "(40000,0,0) (41000,0,0) (42000,0,0)",
    ),
  );

  it("every overlapping pair is reported once, on its later line, whichever line comes first", () => {
    const overlaps = (src: string) => codesOf(src).filter((c) => c === "E_TERRAIN_OVERLAP");
    // A before B and C, and after them: two pairs, two reports either way.
    expect(overlaps(single(block(A, B, C)))).toHaveLength(2);
    expect(overlaps(single(block(B, C, A)))).toHaveLength(2);
    expect(defects(single(block(B, C, A)))).toEqual(defects(single(block(A, B, C))));
  });

  it("the defects found are named alike in written order (anti-vacuity: each kind is there)", () => {
    expect(defects(DEFECTIVE)).toEqual([
      "T-junction 20000,-3000,0 22000,0,0 24000,-3000,0 | 20000,0,0 20000,4000,0 24000,0,0",
      "degenerate 40000,0,0 41000,0,0 42000,0,0",
      "overlap 0,0,0 0,9000,0 9000,0,0 | 1000,1000,0 1000,2000,0 2000,1000,0",
      "overlap 0,0,0 0,9000,0 9000,0,0 | 3000,1000,0 3000,2000,0 4000,1000,0",
      "two heights at 32000,0",
    ]);
  });

  it.each([1, 7, 1106])("seed %i: shuffled and turned, the same defects are found", (seed) => {
    const p = permuted(DEFECTIVE, seed);
    expect(p).not.toBe(DEFECTIVE);
    expect(defects(p)).toEqual(defects(DEFECTIVE));
  });

  it.each([1, 7, 1106])("seed %i: defects among the sample's faces are found alike", (seed) => {
    const src = SAMPLE.replace(
      "      tri (38517, 12640, 5659)",
      "      tri (0, 0, 0) (1000, 1000, 0) (2000, 2000, 0)\n      tri (38517, 12640, 5000) (39245, 14637, 6154) (40000, 13000, 7000)\n      tri (38517, 12640, 5659)",
    );
    const found = defects(src);
    expect(new Set(found.map((f) => f.split(" ")[0]))).toEqual(new Set(["degenerate", "overlap", "two"]));
    expect(defects(permuted(src, seed))).toEqual(found);
  });
});

suite("terrain: the words, the repeat, the printer and Plan JSON", () => {
  it("`room id=terrain`, `let tri = 1` and a function named `terrain` keep their meaning beside the field", () => {
    const src = single(block("(0,0,0) (4000,0,0) (0,3000,0)"))
      .replace("  wall id=w", "  let tri = 1\n  let terrain(v) = v * tri\n  wall id=w")
      .replace("room id=a", "room id=terrain")
      .replace("width 900", "width terrain(900)");
    expect(codesOf(src)).toEqual([]);
    expect(describe(src).rooms.map((r) => r.id)).toEqual(["terrain"]);
  });

  it("a second block replaces the first whole (`W_SETTING_REPEATED`, last wins)", () => {
    const src = single(
      `${block("(0,0,0) (4000,0,0) (0,3000,0)", "(100,100,0) (5000,100,0) (100,5000,0)")}\n${block("(0,0,5) (2000,0,5) (0,2000,5)")}`,
    );
    expect(codesOf(src)).toEqual(["W_SETTING_REPEATED"]);
    expect(terrainOf(src)!.tris.map((t) => t.pts[0]!.z)).toEqual([5]);
  });

  it("`fmt` prints one `tri` per line after the other fields; the result is a fixed point", () => {
    const src = single(
      `${block("(0,0,0) (4000,0,0) (0,3000,-7)", "(4000,0,0) (4000,3000,0) (0,3000,-7)")}\n    ground -130`,
    );
    const out = format(src);
    expect(out).toContain(
      "    ground -130\n    terrain {\n      tri (0, 0, 0) (4000, 0, 0) (0, 3000, -7)\n      tri (4000, 0, 0) (4000, 3000, 0) (0, 3000, -7)\n    }\n  }\n",
    );
    expect(format(out)).toBe(out);
    expect(terrainOf(out)!.tris.map((t) => t.pts.map((p) => [p.x, p.y, p.z]))).toEqual(
      terrainOf(src)!.tris.map((t) => t.pts.map((p) => [p.x, p.y, p.z])),
    );
    // The committed sample is already in the printer's form.
    expect(format(SAMPLE)).toBe(SAMPLE);
  });

  it("Plan JSON counts the triangles in its `dropped` rows", () => {
    expect(planToJson(SAMPLE).dropped?.filter((r) => r.clause.startsWith("site "))).toEqual([
      { clause: "site datum", count: 1, text: 'datum 680960 "DHHN2016"' },
      { clause: "site terrain", count: 271 },
    ]);
  });
});
