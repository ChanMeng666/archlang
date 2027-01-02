/**
 * What measures a plan's keeps is handed to the resolver (`KEEP_MEASURES`, `src/keep-measure.ts`; card RM9.627), so
 * the playground's compiler chunk carries none of it and the embed page loads it for keeps, tables, outdoor layers and imports.
 *
 * Held here: handed it, `compileDrawing` is `compile()`, byte for byte; handed none, the drawing is the same and no
 * keep is ever said to hold or to be broken, a `hard` one is reported as not checked; the two never share a
 * memo entry; and every entry of the package hands it in, at every call.
 */
import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import { describe as suite, expect, it } from "vitest";
import { SHEET_RENDERERS } from "../src/sheet-renderers.js";
import { compileDrawing } from "../src/compile-drawing.js";
import { clearCache, compile, describe } from "../src/index.js";
import { KEEP_MEASURES } from "../src/keep-measure.js";
import { siteKeepReader } from "../src/keep-site.js";
import { resolveAllWith } from "../src/ir.js";
import { parse } from "../src/parser.js";
import { examples, walkFiles } from "./helpers/corpus.js";
import { yieldToEventLoop } from "./helpers/event-loop.js";
import { worldFor } from "./helpers/world.js";

const plan = (...lines: string[]): string => `plan "K" {\n  units mm\n${lines.join("\n")}\n}\n`;
const ROOMS = [
  '  room id=a at (0,0) size 4000x3000 label ""',
  '  room id=b at (4000,0) size 3000x3000 label "卧室"',
  '  room id=c at (0,3000) size 3000x3000 label "卧室"',
];
const PLANS: readonly (readonly [name: string, source: string])[] = [
  ["holds", plan(...ROOMS, "  keep fixed a.left at 0 hard", "  keep align a.top b.top advisory")],
  ["broken, hard", plan(...ROOMS, "  keep fixed a.left at 50 hard", "  keep min clear b 9000 hard")],
  ["broken, advisory", plan(...ROOMS, "  keep fixed a.left at 50 advisory")],
  ["in a loop", plan(...ROOMS, "  for i in 0..2 {\n    keep fixed a.left at i * 10 hard\n  }")],
  [
    "in a component placed twice",
    plan(
      '  component c() {\n    room id=r at (0,0) size 2000x2000 label "R"\n    keep fixed r.left at 5 hard\n  }',
      "  place c() as k at (0,0)",
      "  place c() as m at (5000,0) mirror y",
    ),
  ],
  [
    "on two storeys, with a stacked one",
    plan(
      "  keep stacked s on levels 1 2 hard",
      '  level 1 "G" {\n    room id=a at (0,0) size 6000x5000 label "Hall"\n    stair id=s at (0,0) size 1000x3000 dir up\n    keep fixed a.left at 7 hard\n  }',
      '  level 2 "F" {\n    room id=a at (0,0) size 6000x5000 label "Hall"\n    stair id=s at (500,0) size 1000x3000 dir down\n  }',
    ),
  ],
];
/** Broken only by a keep: the measure raises the error, so without it the plan is drawn. */
const NO_SUCH = plan(...ROOMS, "  keep fixed nobody.left at 0");

const json = (v: unknown): string => JSON.stringify(v);
const compiled = (r: ReturnType<typeof compile>): string =>
  json({ svg: r.svg, diagnostics: r.diagnostics, pages: r.pages?.map((p) => [p.level, p.name, p.svg]) });
const drawn = (r: ReturnType<typeof compile>): string => json([r.svg, r.pages?.map((p) => [p.level, p.name, p.svg])]);
const said = (r: ReturnType<typeof compile>): string[] =>
  r.diagnostics.filter((d) => d.code === "W_KEEP_VIOLATED").map((d) => d.message);
const others = (r: ReturnType<typeof compile>): string =>
  json(r.diagnostics.filter((d) => d.code !== "W_KEEP_VIOLATED"));
const full = (src: string, opts = {}) => compileDrawing(src, opts, siteKeepReader, undefined, KEEP_MEASURES);

suite("the measures of a plan's keeps, handed in", () => {
  it.each(PLANS)("%s: compileDrawing is compile(), and without them the drawing is the same", (_, src) => {
    const whole = compile(src, { noCache: true });
    expect(whole.errors).toEqual([]);
    expect(whole.svg).not.toBe("");
    expect(compiled(full(src, { noCache: true }))).toBe(compiled(whole));
    const bare = compileDrawing(src, { noCache: true });
    expect(drawn(bare)).toBe(drawn(whole));
    expect(others(bare)).toBe(others(whole));
    for (const m of said(bare)) expect(m).toMatch(/was not checked/);
    for (const m of said(whole)) expect(m).not.toMatch(/was not checked/);
  });

  it("a hard keep is reported as not checked, held or broken, and an advisory one is not reported", () => {
    const count = (name: string) => said(compileDrawing(PLANS.find(([n]) => n === name)![1], { noCache: true })).length;
    expect(count("holds")).toBe(1);
    expect(count("broken, hard")).toBe(2);
    expect(count("broken, advisory")).toBe(0);
    expect(count("in a loop")).toBeGreaterThan(1);
    expect(count("in a component placed twice")).toBe(2);
    expect(count("on two storeys, with a stacked one")).toBe(2);
  });

  it("an error only the measure finds is raised with it, and the plan is drawn without it", () => {
    expect(compile(NO_SUCH, { noCache: true }).diagnostics.map((d) => [d.severity, d.code])).toEqual([
      ["error", "E_KEEP_TARGET"],
    ]);
    expect(full(NO_SUCH, { noCache: true }).svg).toBe("");
    const bare = compileDrawing(NO_SUCH, { noCache: true });
    expect(bare.errors).toEqual([]);
    expect(bare.svg).not.toBe("");
  });

  it.each(PLANS)("%s: through the memos, in either order, each gets its own answer", (_, src) => {
    clearCache();
    const alone = { whole: compiled(compile(src, { noCache: true })), rows: json(describe(src).keeps) };
    clearCache();
    const lean = compiled(compileDrawing(src, { noCache: true }));
    for (const first of ["bare", "full"] as const) {
      clearCache();
      if (first === "full") compile(src);
      expect(compiled(compileDrawing(src)), `none, ${first} first`).toBe(lean);
      expect(compiled(compile(src)), `compile(), ${first} first`).toBe(alone.whole);
      expect(json(describe(src).keeps), `describe(), ${first} first`).toBe(alone.rows);
    }
    const ast = parse(src).plan!;
    expect(resolveAllWith(undefined, ast)).not.toBe(
      resolveAllWith(undefined, ast, undefined, undefined, undefined, KEEP_MEASURES),
    );
  });

  it("over the examples and the keep corpus, the drawing is compile()'s, and all else for a plan with no keep", {
    timeout: 120_000,
  }, async () => {
    const files = [...examples(), ...walkFiles("examples/showcase"), ...walkFiles("test/keep-corpus")];
    let kept = 0;
    for (const file of files) {
      const src = readFileSync(file, "utf8");
      const opts = { noCache: true, world: worldFor(dirname(file)) };
      const whole = compile(src, opts);
      const bare = compileDrawing(src, opts, undefined, undefined, undefined, SHEET_RENDERERS);
      const writes = /^\s*keep\b/m.test(src);
      // A plan only a keep's error refuses is drawn without the measures (the test above).
      if (!whole.diagnostics.some((d) => /^E_KEEP_(?:TARGET|MEASURE)$/.test(d.code ?? ""))) {
        if (writes && whole.svg !== "") kept++;
        expect(drawn(bare), file).toBe(drawn(whole));
      }
      if (!writes) expect(compiled(bare), file).toBe(compiled(whole));
      await yieldToEventLoop();
    }
    expect(files.length).toBeGreaterThan(20);
    expect(kept).toBeGreaterThan(15);
  });

  it("every entry of the package hands them in, before the checks of a plugin's results", () => {
    const code = (f: string): string =>
      readFileSync(f, "utf8")
        .split("\n")
        .filter((l) => !/^\s*(?:\*|\/\/|\/\*|import\b)/.test(l))
        .join("\n");
    const handed = walkFiles("src", (n) => n.endsWith(".ts"))
      .map((f) => f.replace(/\\/g, "/"))
      .map((f) => [f, (code(f).match(/\bKEEP_MEASURES\b/g) ?? []).length] as const)
      .filter(([, n]) => n > 0)
      .sort(([a], [b]) => (a < b ? -1 : 1));
    expect(handed).toEqual([
      ["src/compile-memo.ts", 1], // compileWithoutErrorCard
      ["src/compile-uncached.ts", 1], // compile()
      ["src/compile-walks.ts", 1], // the Paths layer
      ["src/keep-measure.ts", 2], // declares them, and their type
      ["src/keep-measures-path.ts", 1], // the playground's build entry
      ["src/resolve-full.ts", 3], // lint, the exports, the editor
      ["src/resolve-plan.ts", 3], // describe(), the trials of its fixes, and its reading of the written lengths
    ]);
    for (const f of ["src/resolve-full.ts", "src/resolve-plan.ts", "src/compile-uncached.ts"]) {
      const checks = (code(f).match(/\bPLUGIN_CHECKS\b/g) ?? []).length;
      expect((code(f).match(/\bKEEP_MEASURES,\s*PLUGIN_CHECKS\b/g) ?? []).length, f).toBe(checks);
    }
  });
});
