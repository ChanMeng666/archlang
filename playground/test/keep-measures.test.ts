/**
 * What measures a plan's keeps (keep-measures-core.ts, card RM9.627): every caller on the main page hands it to the
 * compiler door's `compile`, whose chunk carries none of it, and the embed page loads it for a source that writes a keep.
 */
import { readdirSync, readFileSync } from "node:fs";
import * as core from "archlang";
import { describe as suite, expect, it } from "vitest";
import { BUNDLED_LIBS } from "../src/bundled-libs.js";
import { compile } from "../src/compiler.js";
import { type CompileRequest, runCompileJob } from "../src/compile-worker.js";
import { KEEP_MEASURES } from "../src/keep-measures-core.js";
import { keepMeasuresFor, keepMeasuresNow, writesKeep } from "../src/keep-measures-page.js";

const SRC = new URL("../src/", import.meta.url);
/** A module's text without its comment lines. */
const code = (f: string): string =>
  readFileSync(new URL(f, SRC), "utf8")
    .split("\n")
    .filter((l) => !/^\s*(?:\*|\/\/|\/\*)/.test(l))
    .join("\n");
const PLAN =
  'plan "K" {\n  units mm\n  room id=a at (0,0) size 4000x3000 label "A"\n  keep fixed a.left at 50 hard\n}\n';

/** The text of each call of `compile(` in `text`, to its closing bracket. */
const calls = (text: string): string[] =>
  [...text.matchAll(/(?<![\w.`])compile\(/g)].map((m) => {
    let depth = 0;
    let i = m.index + m[0].length - 1;
    do {
      if (text[i] === "(") depth++;
      else if (text[i] === ")") depth--;
      i++;
    } while (depth > 0 && i < text.length);
    return text.slice(m.index, i);
  });

suite("the measures of a plan's keeps, in the playground", () => {
  it("every module that compiles hands them in, at every call", () => {
    const callers = readdirSync(SRC)
      .filter((f) => /\.[jt]s$/.test(f))
      .filter((f) => /import\s*\{[^}]*\bcompile\b[^}]*\}\s*from\s*"\.\/compiler\.js"/.test(code(f)))
      .sort();
    expect(callers).toEqual(["actions.ts", "arch-language.js", "compile-worker.ts", "embed.ts", "preview3d.ts"]);
    for (const f of callers) {
      const found = calls(code(f));
      expect(found.length, f).toBeGreaterThan(0);
      for (const call of found)
        expect(call, f).toMatch(f === "embed.ts" ? /keepMeasuresNow\(\),?\s*\)$/ : /KEEP_MEASURES,?\s*\)$/);
    }
  });

  it("the compile job's diagnostics are compile()'s for a plan with a keep", () => {
    const req: CompileRequest = {
      seq: 1,
      source: PLAN,
      theme: "",
      accessible: false,
      paths: false,
      lintProfile: null,
    };
    const { diagnostics } = runCompileJob(req);
    expect(diagnostics.map((d) => d.code)).toContain("W_KEEP_VIOLATED");
    expect(JSON.stringify(diagnostics)).toBe(JSON.stringify(core.compile(PLAN, { annotate: true }).diagnostics));
  });

  it("the embed asks for them for a source that writes a keep, and for no other", async () => {
    expect(keepMeasuresFor('plan "P" {\n  room at (0,0) size 3000x3000 label "Keeper"\n}\n')).toBeUndefined();
    expect(keepMeasuresNow()).toBeUndefined();
    expect(compile(PLAN, {}, undefined, undefined, keepMeasuresNow()).diagnostics[0]!.message).toMatch(
      /was not checked/,
    );
    for (const src of [PLAN, "keep\n  fixed a.left at 0", "for i in 0..1 { keep # why\n align a.top b.top }"])
      expect(writesKeep(src), src).toBe(true);
    const load = keepMeasuresFor(PLAN);
    expect(load).toBeInstanceOf(Promise);
    expect(keepMeasuresFor(PLAN)).toBe(load);
    expect(await load).toBe(KEEP_MEASURES);
    expect(keepMeasuresNow()).toBe(KEEP_MEASURES);
    expect(keepMeasuresFor(PLAN)).toBeUndefined();
    expect(JSON.stringify(compile(PLAN, {}, undefined, undefined, keepMeasuresNow()).diagnostics)).toBe(
      JSON.stringify(core.compile(PLAN).diagnostics),
    );
  });

  it("the embed reaches them by a dynamic import alone", () => {
    expect(code("keep-measures-page.ts")).toMatch(/\bimport\("\.\/keep-measures-core\.js"\)\.then/);
    for (const f of ["embed.ts", "keep-measures-page.ts", "compiler.ts", "lib-world.ts"])
      expect(code(f), f).not.toMatch(/^(?:import|export)\s(?!type\b)[^;]*?from\s*"\.\/keep-measures-core\.js"/m);
  });

  it("no bundled library module writes a keep, which the source that imports it would not show", () => {
    const libs = Object.entries(BUNDLED_LIBS);
    expect(libs.length).toBeGreaterThan(0);
    for (const [path, text] of libs) expect(text, path).not.toMatch(/^\s*keep\b/m);
  });
});
