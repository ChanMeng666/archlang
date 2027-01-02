/**
 * What the library says of a wrong call (RM9.1068): an option `compile()` cannot use is a warning beside the drawing,
 * and a source that is no text is refused in words. TypeScript refuses all of these, so only plain JavaScript gets here.
 */
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { type CompileOptions, compile, describe, format, lint, repair, resolvePlan, THEMES } from "../src/index.js";

const PLAN = readFileSync(new URL("../examples/studio.arch", import.meta.url), "utf8");
/** The plan with `text` first in its body, after the brace that opens it. */
const opened = (text: string): string => PLAN.replace(/^plan "[^"]*" \{/m, (head) => `${head} ${text} `);
const plain = compile(PLAN);
const given = (opts: unknown) => compile(PLAN, opts as CompileOptions);
/** What `opts` adds to the plan's own diagnostics. */
function said(opts: unknown): string[] {
  const r = given(opts);
  const added = r.diagnostics.slice(0, r.diagnostics.length - plain.diagnostics.length);
  expect(r.diagnostics.slice(added.length)).toEqual(plain.diagnostics);
  expect(r.warnings).toEqual([...added.map((d) => ({ message: d.message, line: 1, col: 1 })), ...plain.warnings]);
  for (const d of added)
    expect(d).toMatchObject({ severity: "warning", code: "W_COMPILE_OPTION", span: { start: 0, end: 0 } });
  return added.map((d) => [d.message, ...(d.hints ?? [])].join(" "));
}

it("reports a theme given by name, known or not, and draws the plan in its own colours", () => {
  for (const theme of ["blueprint", "nope"]) {
    const [text, ...rest] = said({ theme });
    expect(text).toBe(
      `The option \`theme\` must be an object of theme colours and sizes, not "${theme}". For a built-in theme, import \`THEMES\` and pass \`theme: THEMES.blueprint\`, or write \`theme blueprint\` in the plan.`,
    );
    expect(rest).toEqual([]);
    expect(given({ theme }).svg).toBe(plain.svg);
  }
  // What the hint says to write works.
  expect(said({ theme: THEMES.blueprint })).toEqual([]);
  expect(given({ theme: THEMES.blueprint }).svg).not.toBe(plain.svg);
  expect(compile(opened("theme blueprint")).svg).not.toBe(plain.svg);
});

it("reports an unknown name, with the near one, and each value of the wrong kind", () => {
  expect(said({ overlay: ["headroom"] })).toEqual(["`compile()` has no option `overlay`. Did you mean `overlays`?"]);
  expect(said({ zzz: 1 })).toEqual(["`compile()` has no option `zzz`."]);
  const wrong: Record<string, unknown> = {
    width: "900",
    noCache: "yes",
    annotate: 1,
    overlays: ["headrom"],
    drawingOnly: 1,
    plainFurniture: "no",
    onError: "png",
    accessible: 1,
    view: "top",
    theme: [],
    backend: "x",
    hatches: {},
    themes: "x",
    world: "x",
  };
  for (const [name, value] of Object.entries(wrong)) {
    const text = said({ [name]: value });
    expect(text, name).toHaveLength(1);
    expect(text[0], name).toContain(`The option \`${name}\` must be `);
  }
  expect(said({ overlays: ["headrom"] })[0]).toContain('not one with "headrom".');
  for (const opts of [null, "blueprint", 900]) expect(said(opts)[0]).toContain("must be an object");
});

it("says nothing of a right option, one left empty, or an inherited one", () => {
  const empty = Object.fromEntries(["width", "theme", "themes", "overlays", "onError", "world"].map((k) => [k, null]));
  for (const opts of [{}, empty, { width: 900 }, { accessible: { idPrefix: "a" } }, { world: { read: () => null } }])
    expect(said(opts)).toEqual([]);
  expect(given(Object.create({ width: 900 })).svg).toBe(given({ width: 900 }).svg);
  // A wrong option beside an inherited right one: that one still counts.
  expect(given(Object.assign(Object.create({ width: 900 }), { theme: "x" })).svg).toBe(given({ width: 900 }).svg);
});

it("does not read the value of an option it does not know", () => {
  const opts = Object.defineProperty({}, "nope", {
    enumerable: true,
    get: () => {
      throw new Error("read");
    },
  });
  expect(said(opts)).toEqual(["`compile()` has no option `nope`."]);
});

it("keeps the report out of the memo, and names at most ten options", () => {
  const source = opened("# another source\n");
  expect(compile(source, { nope: 1 } as CompileOptions).diagnostics[0]!.code).toBe("W_COMPILE_OPTION");
  expect(compile(source).diagnostics.some((d) => d.code === "W_COMPILE_OPTION")).toBe(false);
  expect(said(Object.fromEntries(Array.from({ length: 500 }, (_, i) => [`zzz${i}`, 1])))).toHaveLength(10);
  expect(said({ ["z".repeat(5000)]: 1 })[0]!.length).toBeLessThan(200);
});

it("refuses a source that is no text, in words", () => {
  const bytes = new TextEncoder().encode(PLAN);
  const calls = { compile, describe, lint, resolvePlan, format, repair } as unknown as Record<
    string,
    (s: unknown) => void
  >;
  for (const [name, call] of Object.entries(calls)) {
    expect(() => call(bytes), name).toThrow(
      new TypeError(
        'The source must be a string, not bytes. Read the file as text, for example `readFileSync(path, "utf8")`.',
      ),
    );
    expect(() => call(undefined), name).toThrow(new TypeError("The source must be a string, not undefined."));
    expect(() => call([]), name).toThrow(new TypeError("The source must be a string, not an array."));
  }
});
