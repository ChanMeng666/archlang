/**
 * T5.1 — lossless + error-recovering parse tree.
 *
 * A broken line must NOT drop the rest of the tree: the parser recovers, emits an
 * `error` node where the broken statement was, and keeps the surrounding
 * statements. Comments are captured as trivia (for the formatter). `ast` is
 * present even when the plan header is malformed.
 */

import { describe, expect, it } from "vitest";
import { compile, describe as describePlan } from "../src/index.js";
import { runArch } from "./helpers/cli.js";
import { parse, parseWithLexer } from "../src/parser.js";
import { lexUnmemoised } from "../src/lexer.js";

describe("T5.1 — parser recovery keeps the rest of the tree", () => {
  const src = [
    'plan "Recovery" {',
    '  room id=a at (0,0) size 1000x1000 label "A"',
    "  room id=broken at (0,0) size", // missing dimensions → error
    '  room id=c at (3000,0) size 1000x1000 label "C"',
    "}",
  ].join("\n");

  it("yields the rooms before AND after the broken line", () => {
    const { ast } = compile(src, { noCache: true });
    const rooms = ast?.body.filter((s) => s.kind === "room") ?? [];
    expect(rooms.map((r) => r.id)).toEqual(["a", "c"]);
  });

  it("places an explicit error node where the broken statement was", () => {
    const { ast } = compile(src, { noCache: true });
    const errs = ast?.body.filter((s) => s.kind === "error") ?? [];
    expect(errs.length).toBeGreaterThanOrEqual(1);
    expect(errs[0]!.span).toBeDefined();
  });

  it("still reports a diagnostic for the broken line", () => {
    const { diagnostics } = compile(src, { noCache: true });
    expect(diagnostics.some((d) => d.severity === "error")).toBe(true);
  });

  it("renders nothing (errors abort) but the AST is intact", () => {
    const { svg, ast } = compile(src, { noCache: true });
    expect(svg).toBe("");
    expect(ast).toBeDefined();
  });
});

describe("T5.1 — ast present on malformed header", () => {
  it("returns an AST even when the opening brace is missing", () => {
    // No `{` after the plan name — header is malformed.
    const src = 'plan "NoBrace"\n  room at (0,0) size 1000x1000\n';
    const { ast, diagnostics } = compile(src, { noCache: true });
    expect(ast).toBeDefined();
    expect(diagnostics.some((d) => d.severity === "error")).toBe(true);
  });

  it("returns an AST even when the `plan` keyword is missing entirely", () => {
    const { plan } = parse("room at (0,0) size 1000x1000");
    expect(plan).toBeDefined();
  });
});

describe("T5.1 — comment trivia is captured losslessly", () => {
  it("collects line comments with spans and text", () => {
    const src = ["# header comment", 'plan "C" {', "  # inner comment", "  room at (0,0) size 1000x1000", "}"].join(
      "\n",
    );
    const { plan } = parse(src);
    expect(plan?.comments).toBeDefined();
    expect(plan?.comments?.map((c) => c.text)).toEqual(["# header comment", "# inner comment"]);
    for (const c of plan?.comments ?? []) {
      expect(src.slice(c.span.start, c.span.end)).toBe(c.text);
    }
  });

  it("does not affect token stream / rendered output (comments are trivia)", () => {
    const withComments = 'plan "C" {\n  # a comment\n  room at (0,0) size 1000x1000 label "R"\n}';
    const without = 'plan "C" {\n  room at (0,0) size 1000x1000 label "R"\n}';
    expect(compile(withComments, { noCache: true }).svg).toBe(compile(without, { noCache: true }).svg);
  });
});

describe("statement boundaries and recovery (RM9.632)", () => {
  it.each([
    ["section A (0,0)->(0,2000) look east", "section"],
    ["section 1 (0,0)->(0,2000) look east", "section"],
    ["roof_window id=w at (0,0) width 200 length 1000", "roof_window"],
  ])("stops a keep before the contextual statement %s", (statement, kind) => {
    const src = `plan "P" {keep align r.left axis 1\n${statement}}`;
    const result = parse(src);
    expect(result.diagnostics).toEqual([]);
    expect(result.plan?.body.map((s) => s.kind)).toEqual(["keep", kind]);
  });

  it("does not rescan the rest of the file for every unclosed point", () => {
    const reads = (n: number) => {
      const src = 'plan "P" {\n' + "keep align r.left axis 1 route ped (\n".repeat(n) + "}";
      let count = 0;
      const result = parseWithLexer(src, (s) => {
        const lexed = lexUnmemoised(s);
        const tokens = new Proxy(lexed.tokens, {
          get(target, key, receiver) {
            if (key !== "length") count++;
            return Reflect.get(target, key, receiver) as unknown;
          },
        });
        return { ...lexed, tokens };
      });
      expect(result.diagnostics).toHaveLength(n);
      return count;
    };
    expect(reads(200)).toBeLessThan(6 * reads(50));
  });

  it("only bare net modifies schedule rooms across a newline", () => {
    const src = 'plan "P" { let net = 1\nschedule rooms\nnet = 2\nroom at (0,0) size net * 1000 x 3000 }';
    expect(parse(src).plan?.scheduleNet).toBeUndefined();
    expect(compile(src).diagnostics.map((d) => d.code)).toEqual(["W_REASSIGN_DEPRECATED"]);
    expect(describePlan(src).rooms[0]?.bbox.w).toBe(2000);
    const call = parse('plan "P" { component net() {}\nschedule rooms\nnet() }');
    expect(call.diagnostics).toEqual([]);
    expect(call.plan?.scheduleNet).toBeUndefined();
    expect(call.plan?.body).toMatchObject([{ kind: "instance", name: "net" }]);
    const bare = parse('plan "P" { schedule rooms\nnet }');
    expect(bare.diagnostics).toEqual([]);
    expect(bare.plan?.scheduleNet).toBe(true);
  });

  it.each(["\n", "\r\n"])("consumes a wrapped kind once and keeps the room with %j", (nl) => {
    const prefix = ['plan "中🏠" {', "level 0 {", ""].join(nl);
    const statement = `show route${nl}ped`;
    const src = prefix + statement + nl + "room id=r at (0,0) size 2000x3000 }}";
    const { plan, diagnostics } = parse(src);
    const span = { start: prefix.length, end: prefix.length + statement.length };
    expect(diagnostics).toMatchObject([{ code: "E_PARSE", span }]);
    expect(plan?.body).toMatchObject([
      {
        kind: "level",
        body: [
          { kind: "error", span },
          { kind: "room", id: "r" },
        ],
      },
    ]);
    const moved = parse(`plan "P" { ${statement} }`);
    expect(moved.diagnostics).toEqual([]);
    expect(moved.plan?.showRoutes).toEqual(["ped"]);
  });

  it.each(["show route", "show route bad"])("leaves the next room intact after %s", (statement) => {
    const src = `plan "P" { level 0 { ${statement} room at (0,0) size 2000x3000 } }`;
    const { plan, diagnostics } = parse(src);
    expect(diagnostics).toHaveLength(1);
    expect(src.slice(diagnostics[0]!.span!.start, diagnostics[0]!.span!.end)).toBe(statement);
    expect(plan?.body).toMatchObject([{ body: [{ kind: "error" }, { kind: "room" }] }]);
  });

  it.each([
    ["level 0", 'accTitle "X"', "E_ACC_PLACEMENT"],
    ["level 0", 'accDescr "Y"', "E_ACC_PLACEMENT"],
    ["level 0", "level 1 {}", "E_LEVEL_NEST"],
    ["level 0", "strip down at (0,0) gap 0 width 4000 {room id=a size 2840}", "E_STRIP_NEST"],
    ["level 0", "sheet text {}", "E_PARSE"],
    ["level 0", "datum level 1", "E_PARSE"],
    ["level 0", "show route\r\nped", "E_PARSE"],
    ["level 0", "section A (0,0)->(0,1000) look east", "E_SECTION_SCOPE"],
    ["component C()", "keep stacked r on levels 1 2", "E_KEEP_PLACEMENT"],
    ["component C()", "roof overhang 200 ridge x pitch 40", "E_ROOF_PLACEMENT"],
    ["component C()", "roof_window at (0,0) width 200 length 500", "E_ROOF_PLACEMENT"],
    ["level 0", "broken", "E_PARSE"],
  ])("parse and ast --json cover the refused text in %s { %s }", async (scope, text, code) => {
    const prefix = `plan "中🏠" { ${scope} { `;
    const input = prefix + text + " }}";
    const { plan, diagnostics } = parse(input);
    const span = { start: prefix.length, end: prefix.length + text.length };
    expect(diagnostics).toMatchObject([{ code, span }]);
    const body = scope === "level 0" ? plan?.body[0] : plan?.components.get("C");
    expect(body).toMatchObject({ body: [{ kind: "error", span }] });
    const { status, stdout } = await runArch(["ast", "-", "--json"], { input });
    expect(status).toBe(2);
    const json = JSON.parse(stdout);
    expect(json.diagnostics).toMatchObject([{ code, span: [span.start, span.end] }]);
    const node = (scope === "level 0" ? json.ast.body : json.ast.components)[0].body[0];
    expect(node).toMatchObject({ kind: "error", span });
    expect(input.slice(node.span.start, node.span.end)).toBe(text);
  });
});

describe("assignments and calls after optional settings (RM9.632)", () => {
  for (const [setting, modes] of [
    ["paper A4", ["portrait", "landscape"]],
    ["dims auto", ["all", "rooms", "walls", "overall"]],
  ] as const) {
    for (const mode of modes) {
      it(`distinguishes ${setting} ${mode} from statements named ${mode}`, () => {
        const alone = parse(`plan "P" { ${setting} ${mode} }`);
        expect(alone.diagnostics).toEqual([]);
        expect(setting === "paper A4" ? alone.plan?.paper?.orientation : alone.plan?.autoDims).toBe(mode);
        for (const [definition, next, kind] of [
          [`let ${mode} = 1`, `${mode} = 2`, "assign"],
          [`component ${mode}() {}`, `${mode}()`, "instance"],
        ]) {
          const src = `plan "P" {\n${definition}\n${setting}\n${next}\n}`;
          const { plan, diagnostics } = parse(src);
          expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
          expect(plan?.body.at(-1)).toMatchObject({ kind, name: mode });
          expect(setting === "paper A4" ? plan?.paper?.orientation : plan?.autoDims).toBe(
            setting === "paper A4" ? "landscape" : "all",
          );
          expect(compile(src).errors).toEqual([]);
        }
      });
    }
  }
});

it("fmt distinguishes a read-back refusal from a syntax error in CLI output (RM9.632)", async () => {
  const src = [
    'plan "P" {',
    ...["r", "b", "show", "route", "ped"].map((id, i) => `room id=${id} at (${i * 2000},0) size 2000x3000`),
    "keep equal width r b show",
    "route ped",
    "}",
  ].join("\n");
  expect(compile(src).errors).toEqual([]);
  const human = await runArch(["fmt", "-"], { input: src });
  expect(human.status).toBe(2);
  expect(human.stdout).toBe(src);
  expect(human.stderr).toContain("Formatting would change how the plan is read");
  expect(human.stderr).not.toMatch(/parse error|validate/);
  for (const [input, refusal] of [
    [src, "readback"],
    ['plan "P" {', "parse"],
  ] as const) {
    const r = await runArch(["fmt", "-", "--json"], { input });
    expect(r.status).toBe(2);
    expect(JSON.parse(r.stdout)).toMatchObject({ parsed: false, refusal, formatted: input, changed: false });
  }
});
