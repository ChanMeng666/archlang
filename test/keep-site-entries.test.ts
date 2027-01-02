/**
 * The reader of the site keeps is handed in (ADR 0038, `src/resolve-full.ts`): `compile()` and
 * `describe()` hand it to the resolver themselves, and the playground's `compileWithoutErrorCard` and
 * `describeWithoutClearHeights` take it as an argument, so the compiler and describe chunks carry
 * none of the lot's geometry.
 *
 * Held here: handed the reader, the two playground entries give `compile()`'s and `describe()`'s
 * results byte for byte over the same plans; handed none, no site keep is ever said to hold (each
 * row is `holds: false`, `unknown: ["not-loaded"]`, and one written `hard` is reported as not
 * checked), while the drawing, the errors and every plan with no site keep or terrain are what they were; and
 * the files those two build entries reach hold neither the reader nor the wrappers that hand it in.
 */
import { readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import { compileWithoutErrorCard } from "../src/compile-memo.js";
import { compileWithWalks } from "../src/compile-walks.js";
import { describeWithoutClearHeights } from "../src/describe.js";
import { buildReviewSheet } from "../src/cli/review.js";
import { clearCache, compile, describe, impact } from "../src/index.js";
import { resolveAllWith } from "../src/ir.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { NULL_WORLD } from "../src/world.js";
import { runArch } from "./helpers/cli.js";
import { siteKeepReader } from "../src/keep-site.js";
import { examples, walkFiles } from "./helpers/corpus.js";
import { yieldToEventLoop } from "./helpers/event-loop.js";
import { reach } from "./helpers/import-walk.js";
import { worldFor } from "./helpers/world.js";

const LOT = "  site { street south boundary (0,0) (20000,0) (20000,30000) (0,30000) }";
const ring = (x0: number, y0: number, x1: number, y1: number): string =>
  `  wall exterior thickness 200 { (${x0},${y0}) (${x1},${y0}) (${x1},${y1}) (${x0},${y1}) close }`;
const HOUSE = ring(5000, 8000, 15000, 20000);
const plan = (...lines: string[]): string => `plan "S" {\n  units mm\n${lines.join("\n")}\n}\n`;
const storeys = (...keeps: string[]): string =>
  plan(LOT, ...keeps, '  level 1 "G" {', HOUSE, "  }", '  level 2 "F" {', HOUSE, "  }");

/** Plans that write a site keep: held, broken, hard, unknown, refused, one storey and two. */
const SITE: readonly (readonly [name: string, source: string])[] = [
  ["holds", plan(LOT, HOUSE, "  keep site coverage max 40%", "  keep site far max 1.2")],
  ["setback", plan(LOT, HOUSE, "  keep site setback front 5m side 1.5m rear 3m")],
  ["broken, advisory", plan(LOT, HOUSE, "  keep site coverage max 5%")],
  ["broken, hard", plan(LOT, HOUSE, "  keep site coverage max 5% hard", "  keep site far max 0.1 hard")],
  ["holds, hard", plan(LOT, HOUSE, "  keep site coverage max 40% hard")],
  ["unknown: open shell", plan(LOT, HOUSE.replace(" close", ""), "  keep site far max 1 hard")],
  ["unknown: ring unread", plan(LOT, HOUSE, ring(8000, 12000, 12000, 16000), "  keep site far max 1")],
  ["two storeys", storeys("  keep site far max 1.2", "  keep site coverage max 10% hard")],
  [
    "with other keeps",
    plan(
      LOT,
      HOUSE,
      '  room id=a at (5000,8000) size 10000x12000 label "Hall"',
      "  keep min clear a 1000",
      "  keep site far max 1",
      "  keep fixed a.left at 5000",
    ),
  ],
  ["no boundary", plan("  site { street south }", HOUSE, "  keep site far max 1")],
  ["bad value", plan(LOT, HOUSE, "  keep site coverage max 140%")],
  [
    "in a level",
    plan(LOT, '  level 1 "G" {', HOUSE, "    keep site far max 1", "  }", '  level 2 "F" {', HOUSE, "  }"),
  ],
];

const json = (v: unknown): string => JSON.stringify(v);
/** A compile's result without its AST and Scene: what a caller reads of it. */
const compiled = (r: ReturnType<typeof compile>): string =>
  json({ svg: r.svg, diagnostics: r.diagnostics, pages: r.pages?.map((p) => [p.level, p.name, p.svg]) });

suite("the site keeps' reader, handed in: both entries agree", () => {
  it.each(SITE)("%s: the playground's compile and describe are compile() and describe()", (_, src) => {
    expect(compiled(compileWithoutErrorCard(src, { noCache: true }, siteKeepReader))).toBe(
      compiled(compile(src, { noCache: true })),
    );
    // The Paths layer's compile, a door of its own (`src/compile-walks.ts`).
    const walks = { noCache: true, overlays: ["circulation" as const] };
    expect(compiled(compileWithWalks(src, walks, siteKeepReader))).toBe(compiled(compile(src, walks)));
    expect(json(describeWithoutClearHeights(src, {}, siteKeepReader))).toBe(json(describe(src)));
  });

  it("the memo keeps a compile handed the reader apart from one handed none", () => {
    const src = plan(LOT, HOUSE, "  keep site coverage max 5% hard");
    const bare = compileWithoutErrorCard(src);
    const read = compileWithoutErrorCard(src, {}, siteKeepReader);
    expect(read).not.toBe(bare);
    expect(compileWithoutErrorCard(src)).toBe(bare);
    expect(compileWithoutErrorCard(src, {}, siteKeepReader)).toBe(read);
    expect(read.diagnostics[0]!.message).toMatch(/they cover 20\.74%/);
    expect(bare.diagnostics[0]!.message).toMatch(/was not checked/);
  });
});

/** What a caller is told of the site keeps: the warnings, and the rows' verdicts. */
const told = (r: { diagnostics: readonly { message: string }[] }): string[] => r.diagnostics.map((d) => d.message);
const rows = (s: ReturnType<typeof describe>): unknown[] => (s.keeps ?? []).map((k) => [k.holds, k.unknown ?? null]);

suite("through the memos, in either order, each entry gets its own answer", () => {
  // One storey and two: the two resolvers keep their results in different memos.
  const HELD = [
    ["one storey", plan(LOT, HOUSE, "  keep site coverage max 40% hard")],
    ["two storeys", storeys("  keep site coverage max 40% hard")],
  ] as const;

  it.each(HELD)("%s: compile() after the playground's compile, and before it", (_, src) => {
    for (const first of ["bare", "full"] as const) {
      clearCache();
      const order = first === "bare" ? [0, 1] : [1, 0];
      const got: string[][] = [];
      for (const i of order) got[i] = told(i === 0 ? compileWithoutErrorCard(src) : compile(src));
      expect(got[1], `compile(), ${first} first`).toEqual([]);
      expect(got[0], `no reader, ${first} first`).toHaveLength(1);
      expect(got[0]![0]).toMatch(/was not checked/);
    }
  });

  it.each(HELD)("%s: describe() after the playground's describe, and before it", (_, src) => {
    for (const first of ["bare", "full"] as const) {
      clearCache();
      // A compile of each kind first, so the resolver's memo holds both when describe() asks.
      if (first === "bare") {
        compileWithoutErrorCard(src);
        compile(src);
      } else {
        compile(src);
        compileWithoutErrorCard(src);
      }
      expect(rows(describeWithoutClearHeights(src)), first).toEqual([[false, ["not-loaded"]]]);
      expect(rows(describe(src)), first).toEqual([[true, null]]);
      expect(rows(describeWithoutClearHeights(src, {}, siteKeepReader)), first).toEqual([[true, null]]);
    }
  });

  it.each(["bare", "full"])("a survey keeps checked and unchecked results apart, %s first", (first) => {
    const outside = "  site { terrain { tri (0,0,0) (4000,0,0) (0,4000,0) } }";
    for (const src of [plan(outside, HOUSE), plan(outside, "  level 1 {", HOUSE, "  }", "  level 2 {", HOUSE, "  }")]) {
      clearCache();
      const bare = () => compileWithoutErrorCard(src);
      if (first === "bare") expect(bare().diagnostics).toEqual([]);
      const read = compile(src);
      expect(read.diagnostics.map((d) => d.code)).toEqual(["W_TERRAIN_MISSES_PLAN"]);
      expect(bare().diagnostics).toEqual([]);
      expect(bare().svg).toBe(read.svg);
      expect(compileWithoutErrorCard(src, {}, siteKeepReader)).toBe(read);
    }
  });

  it("a reader arriving after the preview measures the ground on both storeys", () => {
    const src = plan(
      "  site { street north terrain { tri (0,0,0) (4000,0,400) (0,4000,0) } }",
      "  level 1 { wall id=a exterior thickness 100 { (0,0) (4000,0) } }",
      "  level 2 { wall id=b exterior thickness 100 { (2000,1000) (1000,1000) } }",
    );
    clearCache();
    const bare = compileWithoutErrorCard(src);
    expect(bare.errors).toEqual([]);
    const facts = describeWithoutClearHeights(src, {}, siteKeepReader);
    // z = x / 10, including the two boundary vertices on the first floor.
    expect(facts.levels?.map((l) => l.heights?.walls[0]?.ground_at)).toEqual([
      [0, 400],
      [200, 100],
    ]);
    expect(json(facts)).toBe(json(describe(src)));
    expect(compiled(bare)).toBe(compiled(compile(src)));
  });

  it("a plan with no site keep or survey has one result and one resolution, whoever asks", () => {
    for (const src of [plan(LOT, HOUSE), storeys(), plan(LOT, HOUSE, "  keep fixed h.left at 0")]) {
      clearCache();
      const bare = compileWithoutErrorCard(src);
      expect(compileWithoutErrorCard(src, {}, siteKeepReader)).toBe(bare);
      expect(compile(src)).toBe(bare);
      const ast = parse(src).plan!;
      const one = resolveAllWith(undefined, ast, BUILTIN_REGISTRY, NULL_WORLD);
      const two = resolveAllWith(siteKeepReader, ast, BUILTIN_REGISTRY, NULL_WORLD);
      // A one-storey plan's resolution is wrapped afresh each call: the IRs are the memo's objects.
      expect(two.ir).toBe(one.ir);
      expect(two.levels.map((l) => l.ir)).toEqual(one.levels.map((l) => l.ir));
      for (const [i, l] of two.levels.entries()) expect(l.ir).toBe(one.levels[i]!.ir);
    }
  });

  it("a plan whose site keep was read has one resolution per reader", () => {
    for (const [, src] of HELD) {
      const ast = parse(src).plan!;
      const none = resolveAllWith(undefined, ast, BUILTIN_REGISTRY, NULL_WORLD);
      const read = resolveAllWith(siteKeepReader, ast, BUILTIN_REGISTRY, NULL_WORLD);
      // The plan's rows are recorded beside the lowest storey's IR: not one object for both.
      const low = (r: typeof none) => r.levels[0]?.ir ?? r.ir;
      expect(low(read)).not.toBe(low(none));
      expect(low(resolveAllWith(undefined, ast, BUILTIN_REGISTRY, NULL_WORLD))).toBe(low(none));
      expect(low(resolveAllWith(siteKeepReader, ast, BUILTIN_REGISTRY, NULL_WORLD))).toBe(low(read));
    }
  });
});

suite("every entry of the package hands the reader in", () => {
  const BROKEN = plan(LOT, HOUSE, "  keep site coverage max 5% hard");
  const HELD = plan(LOT, HOUSE, "  keep site coverage max 40% hard");
  const text = (v: unknown): string => JSON.stringify(v);

  it("review, impact, and the CLI's validate, describe and compile report the measured keep", async () => {
    expect(text(buildReviewSheet(BROKEN))).toMatch(/they cover 20\.74%/);
    expect(text(buildReviewSheet(BROKEN))).not.toMatch(/not checked|not-loaded/);
    // Residuals only a reader can give: 0.4 - 0.2074 held, 0.05 - 0.2074 broken.
    const moved = impact(HELD, BROKEN).keeps!;
    expect(text(moved)).toMatch(/"before":0\.1926/);
    expect(text(moved)).toMatch(/"after":-0\.1574/);
    for (const args of [
      ["validate", "-", "--json"],
      ["describe", "-", "--json"],
      ["compile", "-", "--json"],
    ]) {
      const run = await runArch(args, { input: BROKEN });
      expect(run.stdout + run.stderr, args[0]).toMatch(/20\.74/);
      expect(run.stdout + run.stderr, args[0]).not.toMatch(/not checked|not-loaded/);
    }
    const held = await runArch(["validate", "-", "--json"], { input: HELD });
    expect(held.stdout).not.toMatch(/not checked|not-loaded|W_KEEP_VIOLATED/);
  });

  // lint, diff, edit and the LSP print nothing of a keep, so no result of theirs can show the
  // reader. What holds them is the type and this: the resolver's reader is a required argument,
  // and only the files below may name the functions that take it, or the ones where it is optional.
  it("only the named files reach the resolver without going through src/resolve-full.ts", () => {
    const REQUIRED = /\b(?:resolveWith|resolveAllWith|resolveAllUnmemoisedWith|resolvePlanWith)\b/;
    const OPTIONAL =
      /\b(?:compileUncachedWithoutErrorCard|compileWork|compileDrawing|compileWithoutErrorCard|compileWithWalks|describeSource|describeWithoutClearHeights)\s*\(/;
    const code = (f: string): string =>
      readFileSync(f, "utf8")
        .split("\n")
        .filter((l) => !/^\s*(?:\*|\/\/|\/\*)/.test(l))
        .join("\n");
    const naming = (re: RegExp): string[] =>
      walkFiles("src", (n) => n.endsWith(".ts"))
        .map((f) => f.replace(/\\/g, "/"))
        .filter((f) => re.test(code(f)))
        .sort();
    expect(naming(REQUIRED)).toEqual([
      "src/describe.ts", // hands on the reader it was handed (its `site`)
      "src/ir.ts", // declares the three
      "src/pipeline.ts", // hands on the reader `compileUncached` or the playground gave it
      "src/publish-fixes.ts", // hands on the reader the report it publishes was made with
      "src/resolve-full.ts", // the wrappers every other file imports
      "src/resolve-plan.ts", // resolvePlanWith: declares it
      "src/resolve-unmemoised.ts", // resolveAllUnmemoisedWith: declares it
      "src/wall-advice.ts", // hands the function on to src/publish-fixes.ts, which gives it the reader
    ]);
    expect(naming(OPTIONAL)).toEqual([
      "src/compile-drawing.ts", // the playground's compile: its caller's reader, or none
      "src/compile-memo.ts", // the playground's compile: its caller's reader, or none
      "src/compile-uncached.ts", // compile(): siteKeepReader
      "src/compile-walks.ts", // the playground's Paths layer: its caller's reader, or none
      "src/describe-full.ts", // describe(): siteKeepReader
      "src/describe.ts", // declares them
      "src/pipeline.ts", // declares them
    ]);
    for (const [f, n] of [
      ["src/compile-uncached.ts", 1],
      ["src/describe-full.ts", 1],
      ["src/compile.ts", 1],
    ] as const) {
      const handed = code(f).match(/siteKeepReader\b(?=[,)])/g) ?? [];
      expect(handed.length, f).toBeGreaterThanOrEqual(n);
    }
    // The checks of a plugin's results are handed in at the same doors (RM9.598), at every call: a door
    // that takes `plugins` and hands none would read their results unchecked.
    for (const [f, n] of [
      ["src/resolve-full.ts", 3],
      ["src/resolve-plan.ts", 3],
      ["src/compile-uncached.ts", 1],
    ] as const)
      expect((code(f).match(/PLUGIN_CHECKS\b(?=,?\s*\))/g) ?? []).length, f).toBe(n);
  });
});

suite("the site keeps' reader, not handed in: nothing is said to hold", () => {
  it.each(SITE)("%s", (_, src) => {
    const full = describe(src);
    const bare = describeWithoutClearHeights(src);
    const site = (s: typeof full) => (s.keeps ?? []).filter((k) => k.form.startsWith("site "));
    // The same keeps, in the same places, and every other keep's row untouched.
    expect((bare.keeps ?? []).map((k) => [k.keep, k.form, k.grade])).toEqual(
      (full.keeps ?? []).map((k) => [k.keep, k.form, k.grade]),
    );
    expect(json((bare.keeps ?? []).filter((k) => !k.form.startsWith("site ")))).toBe(
      json((full.keeps ?? []).filter((k) => !k.form.startsWith("site "))),
    );
    for (const k of site(bare)) {
      expect(k.holds, k.keep).toBe(false);
      expect(k.unknown, k.keep).toEqual(["not-loaded"]);
      expect(k.measured, k.keep).toBeUndefined();
      expect(k.sides?.every((x) => x.measured_mm === undefined) ?? true, k.keep).toBe(true);
    }
    // The drawing and the errors are the same; only what a site keep is said to be differs.
    const withReader = compile(src, { noCache: true });
    const without = compileWithoutErrorCard(src, { noCache: true });
    expect(without.svg).toBe(withReader.svg);
    expect(json(without.errors)).toBe(json(withReader.errors));
    const hard = site(bare).filter((k) => k.grade === "hard");
    const notChecked = without.diagnostics.filter(
      (d) => d.code === "W_KEEP_VIOLATED" && /was not checked/.test(d.message),
    );
    // Every hard site keep is reported, held or not once read: none passes in silence.
    expect(notChecked).toHaveLength(without.errors.length > 0 ? 0 : hard.length);
  });

  it("a plan with no site keep is the same with and without the reader, over every example", {
    timeout: 60_000,
  }, async () => {
    let n = 0;
    const world = worldFor("examples");
    for (const file of examples()) {
      const source = readFileSync(file, "utf8");
      expect(source, file).not.toMatch(/\bkeep\s+site\b/);
      expect(compiled(compileWithoutErrorCard(source, { noCache: true, world })), file).toBe(
        compiled(compileWithoutErrorCard(source, { noCache: true, world }, siteKeepReader)),
      );
      n++;
      await yieldToEventLoop();
    }
    expect(n).toBeGreaterThan(20);
  });
});

suite("the site keeps' reader is on no path that only draws or describes", () => {
  it.each(["src/compile-path.ts", "src/describe-path.ts"])(
    "%s reaches neither the reader nor what hands it in",
    (entry) => {
      const files = reach(entry);
      expect(files).toContain("src/keep.ts");
      for (const f of ["src/keep-site.ts", "src/terrain.ts", "src/analyze/site-metrics.ts", "src/resolve-full.ts"])
        expect(files, f).not.toContain(f);
    },
  );

  it("the compiler's entry does not reach the rows no compile reads, and the reader's own entry reaches the reader", () => {
    expect(reach("src/compile-path.ts")).not.toContain("src/keep-rows.ts");
    expect(reach("src/site-keeps-path.ts")).toContain("src/keep-site.ts");
    expect(reach("src/site-keeps-path.ts")).toContain("src/terrain.ts");
    expect(reach("src/keep-measures-path.ts")).toContain("src/keep-clear.ts");
  });

  it("the measures' entry, which the embed page loads, does not reach what checks an edit (RM9.822)", () => {
    for (const f of ["src/publish-fixes.ts", "src/attach-pos-fix.ts"]) {
      expect(reach("src/keep-measures-path.ts"), f).not.toContain(f);
      expect(reach("src/edit-advice-path.ts"), f).toContain(f);
    }
  });
});
