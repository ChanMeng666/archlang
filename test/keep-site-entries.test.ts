/**
 * The reader of the site keeps is handed in (ADR 0038, `src/resolve-full.ts`): `compile()` and
 * `describe()` hand it to the resolver themselves, and the playground's `compileWithoutErrorCard` and
 * `describeWithoutClearHeights` take it as an argument, so the compiler and describe chunks carry
 * none of the lot's geometry.
 *
 * Held here: handed the reader, the two playground entries give `compile()`'s and `describe()`'s
 * results byte for byte over the same plans; handed none, no site keep is ever said to hold (each
 * row is `holds: false`, `unknown: ["not-loaded"]`, and one written `hard` is reported as not
 * checked), while the drawing, the errors and every plan with no site keep are what they were; and
 * the files those two build entries reach hold neither the reader nor the wrappers that hand it in.
 */
import { readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import { compileWithoutErrorCard } from "../src/compile-memo.js";
import { describeWithoutClearHeights } from "../src/describe.js";
import { compile, describe } from "../src/index.js";
import { siteKeepReader } from "../src/keep-site.js";
import { examples } from "./helpers/corpus.js";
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

  it("a plan with no site keep is the same with and without the reader, over every example", async () => {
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
      for (const f of ["src/keep-site.ts", "src/analyze/site-metrics.ts", "src/resolve-full.ts"])
        expect(files, f).not.toContain(f);
    },
  );

  it("the compiler's entry does not reach the rows no compile reads, and the reader's own entry reaches the reader", () => {
    expect(reach("src/compile-path.ts")).not.toContain("src/keep-rows.ts");
    expect(reach("src/site-keeps-path.ts")).toContain("src/keep-site.ts");
  });
});
