/** refactor — inline-let; refactor — extract-let; refactor — the proof; refactor — the examples; arch fix --refactor. */

import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildManifest,
  compile,
  describe as describePlan,
  lint,
  parseRefactor,
  refactor,
  REFACTOR_FORMS,
  type RefactorRequest,
  type RefactorResult,
} from "../src/index.js";
import { lex } from "../src/lexer.js";
import type { World } from "../src/world.js";
import { allStoreysDiagnosticsParts } from "./helpers/byte-identity-payload.js";
import { corpusFiles } from "./helpers/corpus.js";
import { runArch } from "./helpers/cli.js";
import { settleWorkerRpc, yieldToEventLoop } from "./helpers/event-loop.js";
import { worldFor } from "./helpers/world.js";

/**
 * Card AF16: a named refactoring is kept only when the plan it writes is the same plan. These tests
 * take their own measure of "the same" rather than the library's: the parts of the shared digest body
 * (`allStoreysDiagnosticsParts`: every page's SVG, then `describe()`, `lint()` and
 * `compile().diagnostics` as JSON), the pages byte for byte and the three JSON parts with source
 * positions (`span`) left out, since a rewrite moves every position below it.
 */
const API = { compile, describe: describePlan, lint };
const positionless = (json: string): string =>
  JSON.stringify(JSON.parse(json), (k, x: unknown) => (k === "span" ? undefined : x));
function surface(source: string, opts: { world?: World } = {}): string[] {
  const parts = allStoreysDiagnosticsParts(API, source, opts);
  const pages = parts.length - 3;
  return [...parts.slice(0, pages), ...parts.slice(pages).map(positionless)];
}

const done = (r: RefactorResult) => {
  if (!r.ok) throw new Error(`refused (${r.reason}): ${r.message}`);
  return r;
};
const refused = (r: RefactorResult) => {
  if (r.ok) throw new Error(`accepted:\n${r.source}`);
  return r;
};

const PLAN = `plan "T" {
  grid 100
  let T = 200   # shell thickness
  let H = 1000 + 2000
  room id=a at (0,0) size 4000 x H label "A"
  # the shell (T thick)
  wall exterior thickness T { (0,0) (4000,0) (4000,H) (0,H) close }
  let Y = 3600
  door at (2000, Y) width 900 wall exterior
}
`;

describe("refactor — inline-let", () => {
  it("writes the value at each read, removes the let, and keeps every comment", () => {
    const r = done(refactor(PLAN, { kind: "inline-let", name: "T" }));
    expect(r.source).toBe(
      PLAN.replace("  let T = 200   # shell thickness\n", "  # shell thickness\n").replace(
        "thickness T {",
        "thickness 200 {",
      ),
    );
    expect(r.replaced).toBe(1);
    // The comment that speaks of T is kept, and reported: line 6 of the text given.
    expect(r.mentions).toEqual([6]);
    expect(surface(r.source)).toEqual(surface(PLAN));
  });

  it("parenthesises a value that is more than one word", () => {
    const r = done(refactor(PLAN.replace("size 4000 x H", "size 4000 x H * 1"), { kind: "inline-let", name: "H" }));
    expect(r.source).toContain("size 4000 x (1000 + 2000) * 1");
    expect(r.source).toContain("(4000,(1000 + 2000)) (0,(1000 + 2000)) close");
    expect(r.source).not.toContain("let H");
    expect(r.replaced).toBe(3);
  });

  it("moves a diagnostic's span with the text it points at", () => {
    // W_DOOR_OFF_WALL spans the door statement, which holds the read of Y.
    expect(compile(PLAN).diagnostics.map((d) => d.code)).toEqual(["W_DOOR_OFF_WALL"]);
    const r = done(refactor(PLAN, { kind: "inline-let", name: "Y" }));
    const [before] = compile(PLAN).diagnostics;
    const [after] = compile(r.source).diagnostics;
    expect(PLAN.slice(before!.span!.start, before!.span!.end)).toBe("door at (2000, Y) width 900 wall exterior");
    expect(r.source.slice(after!.span!.start, after!.span!.end)).toBe("door at (2000, 3600) width 900 wall exterior");
  });

  it.each([
    ["unknown-name", PLAN, "NOPE"],
    ["function", PLAN.replace("let Y = 3600", "let Y = 3600\n  let F(a) = a"), "F"],
    ["rebound", PLAN.replace("let Y = 3600", "let Y = 3600\n  Y = 3700"), "Y"],
    // T's value would be read after T2 changed: not the same value at every read.
    ["captured", PLAN.replace("let T = 200", "let T2 = 200\n  let T = T2\n  T2 = 300"), "T"],
    [
      "not-top-level",
      PLAN.replace("let Y = 3600", "for i in 0..1 {\n    let Y = 3600\n  }\n  let Z = 3600").replace(
        "(2000, Y)",
        "(2000, Z)",
      ),
      "Y",
    ],
    ["comment-inside", PLAN.replace("let H = 1000 + 2000", "let H = (1000 + # base\n    2000)"), "H"],
  ] as const)("refuses %s", (reason, source, name) => {
    expect(refused(refactor(source, { kind: "inline-let", name })).reason).toBe(reason);
  });

  it("refuses a name that is also written where it is not a read (an id)", () => {
    const source = PLAN.replace("room id=a", "room id=T");
    const r = refused(refactor(source, { kind: "inline-let", name: "T" }));
    expect(r.reason).toBe("unread-word");
    expect(r.line).toBe(5);
  });

  it("refuses a plan that does not compile, with its errors", () => {
    const r = refused(refactor("plan {", { kind: "inline-let", name: "T" }));
    expect(r).toMatchObject({ reason: "compile-error", side: "before" });
    expect(r.diagnostics?.length).toBeGreaterThan(0);
  });
});

describe("refactor — extract-let", () => {
  const ROOMS = `plan "T" {\r
  grid 100\r
  # two rooms\r
  # of one depth\r
  room id=a at (0,0) size 3000x3000 label "A"\r
  room id=b right-of a size 2000x3000 label "B"\r
  walls from rooms exterior 200 partition 100\r
}\r
`;

  it("names the chosen numbers above the first statement that reads it, comments staying on it", () => {
    const r = done(
      refactor(ROOMS, { kind: "extract-let", name: "DEPTH", literal: "3000", at: [{ line: 5, col: 32 }, { line: 6 }] }),
    );
    expect(r.source).toBe(
      ROOMS.replace("  # two rooms", "  let DEPTH = 3000\r\n  # two rooms")
        .replace("3000x3000", "3000 x DEPTH")
        .replace("2000x3000", "2000 x DEPTH"),
    );
    expect(r.replaced).toBe(2);
    expect(surface(r.source)).toEqual(surface(ROOMS));
  });

  it("never guesses which equal numbers are one quantity", () => {
    const r = refused(refactor(ROOMS, { kind: "extract-let", name: "DEPTH", literal: "3000" }));
    expect(r.reason).toBe("ambiguous-occurrences");
    expect(r.occurrences).toEqual([
      { line: 5, col: 27 },
      { line: 5, col: 32 },
      { line: 6, col: 34 },
    ]);
    expect(done(refactor(ROOMS, { kind: "extract-let", name: "DEPTH", literal: "3000", at: "all" })).replaced).toBe(3);
    // One occurrence needs no place.
    expect(done(refactor(ROOMS, { kind: "extract-let", name: "W", literal: "2000" })).source).toContain(
      "size W x 3000",
    );
  });

  it.each([
    ["invalid-name", { name: "room", literal: "3000" }],
    ["invalid-name", { name: "2x", literal: "3000" }],
    ["name-taken", { name: "a", literal: "3000" }],
    ["invalid-literal", { name: "D", literal: "1+2" }],
    ["no-occurrence", { name: "D", literal: "777" }],
    ["no-occurrence", { name: "D", literal: "3000", at: [{ line: 7 }] }],
    // `grid 100` is a setting of the plan, not a statement of its body.
    ["outside-plan-body", { name: "D", literal: "100", at: "all" }],
  ] as const)("refuses %s", (reason, request) => {
    expect(refused(refactor(ROOMS, { kind: "extract-let", ...request })).reason).toBe(reason);
  });

  it("refuses where a name cannot stand for the number, with the compiler's own error", () => {
    // A storey's number is a number, never an expression.
    const source = `plan "T" {
  level 7 "Upper" height 2900 {
    room id=a at (0,0) size 3000x3000 label "A"
    walls from rooms exterior 200 partition 100
  }
}
`;
    const r = refused(refactor(source, { kind: "extract-let", name: "STOREY", literal: "7" }));
    expect(r).toMatchObject({ reason: "compile-error", side: "after" });
    expect(r.diagnostics?.[0]?.message).toContain("STOREY");
    // A number inside the storey is named at the plan's own level, above it.
    expect(done(refactor(source, { kind: "extract-let", name: "SHELL", literal: "200" })).source).toContain(
      '  let SHELL = 200\n  level 7 "Upper"',
    );
  });

  it("leaves a number written in a component alone", () => {
    const source = `plan "T" {
  component cell(w) {
    room id=r at (0,0) size w x 2500
  }
  place cell(3000) as c at (0,0)
}
`;
    expect(refused(refactor(source, { kind: "extract-let", name: "D", literal: "2500" })).reason).toBe(
      "outside-plan-body",
    );
    expect(done(refactor(source, { kind: "extract-let", name: "D", literal: "3000" })).source).toContain(
      "place cell(D)",
    );
  });
});

describe("refactor — the proof", () => {
  // describe() quotes an opening's position as it is written, so here the value is not the name.
  const QUOTED = `plan "T" {
  let D = 1200
  room id=a at (0,0) size 4000x3000 label "A"
  walls from rooms exterior 200 partition 100
  window on a.top at D from start width 900
}
`;

  it("refuses when describe() would differ, and says where", () => {
    const r = refused(refactor(QUOTED, { kind: "inline-let", name: "D" }));
    expect(r.reason).toBe("output-differs");
    expect(r.difference).toEqual({
      surface: "describe",
      path: ".windows[0].relation",
      before: '"on a.top at D from start"',
      after: '"on a.top at 1200 from start"',
    });
    // The other direction is refused for the same reason.
    const back = refused(
      refactor(QUOTED.replace("at D from", "at 1200 from"), {
        kind: "extract-let",
        name: "E",
        literal: "1200",
        at: [{ line: 5 }],
      }),
    );
    expect(back.difference).toMatchObject({ surface: "describe", path: ".windows[0].relation" });
  });

  it("extract then inline gives the text back, when the number had no spaces to lose", () => {
    const named = done(refactor(QUOTED, { kind: "extract-let", name: "SHELL", literal: "200" }));
    expect(named.source).toContain("  let SHELL = 200\n  walls from rooms exterior SHELL partition 100");
    expect(done(refactor(named.source, { kind: "inline-let", name: "SHELL" })).source).toBe(QUOTED);
  });

  it("refuses when a diagnostic's fix would be written differently", () => {
    // W_DOOR_OFF_WALL offers the statement rewritten, quoting its width as written.
    const r = refused(refactor(PLAN, { kind: "extract-let", name: "DOOR", literal: "900" }));
    expect(r.difference).toMatchObject({ surface: "diagnostics", path: "[0].fixes[0].edits[0].newText" });
  });

  it("covers every storey's page", () => {
    const source = readFileSync("examples/showcase/row-houses.arch", "utf8");
    const pages = compile(source).pages?.length ?? 1;
    const lets = compile(source).ast!.body.filter((s) => s.kind === "let");
    expect(lets.length).toBeGreaterThan(0);
    const results = lets.map((l) => refactor(source, { kind: "inline-let", name: l.kind === "let" ? l.name : "" }));
    for (const r of results) if (r.ok) expect(r.pages).toBe(pages);
    // One of them is the real case of a quoted position: FB, in a window's `at d - FB - 950`.
    expect(results.filter((r) => !r.ok && r.reason === "output-differs").length).toBeGreaterThan(0);
  });
});

describe("refactor — the examples", () => {
  const files = corpusFiles({ dirs: ["examples"] });

  it("every accepted refactoring of an example leaves SVG, describe(), lint() and diagnostics identical", async () => {
    await settleWorkerRpc();
    const accepted = { "inline-let": 0, "extract-let": 0 };
    const reasons = new Set<string>();
    for (const file of files) {
      await yieldToEventLoop();
      const source = readFileSync(file, "utf8");
      const world = worldFor(dirname(file));
      const compiled = compile(source, { world, noCache: true });
      if (!compiled.ast || compiled.diagnostics.some((d) => d.severity === "error")) continue;
      const requests: RefactorRequest[] = [];
      const lets = new Set(compiled.ast.body.flatMap((s) => (s.kind === "let" ? [s.name] : [])));
      for (const name of [...lets].slice(0, 2)) requests.push({ kind: "inline-let", name });
      // The first number written inside the plan's own statements, named wherever it is written there.
      const inBody = (at: number) => compiled.ast!.body.some((s) => s.span && s.span.start <= at && at < s.span.end);
      const first = lex(source).tokens.find((t) => t.type === "number" && inBody(t.start));
      if (first)
        requests.push({
          kind: "extract-let",
          name: "AF16_NAMED",
          literal: source.slice(first.start, first.end),
          at: [{ line: first.line, col: first.col }],
        });
      if (requests.length === 0) continue;
      const was = surface(source, { world });
      for (const request of requests) {
        const r = refactor(source, request, { world });
        if (!r.ok) {
          reasons.add(r.reason);
          continue;
        }
        accepted[request.kind]++;
        expect(r.source, file).not.toBe(source);
        expect(surface(r.source, { world }), `${file} ${request.kind}:${request.name}`).toEqual(was);
      }
    }
    // Not vacuous: both refactorings are accepted on real plans, and a refusal is one of the kinds
    // this suite explains above, never a crash or a size limit.
    expect(accepted["inline-let"]).toBeGreaterThan(20);
    expect(accepted["extract-let"]).toBeGreaterThan(20);
    for (const reason of reasons)
      expect(["function", "rebound", "captured", "compile-error", "output-differs", "unread-word"]).toContain(reason);
  }, 120_000);
});

describe("arch fix --refactor", () => {
  const dir = mkdtempSync(join(tmpdir(), "archlang-refactor-"));
  const write = (name: string, text: string): string => {
    const file = join(dir, name);
    writeFileSync(file, text);
    return file;
  };

  it("reads the forms the manifest names", () => {
    const flag = buildManifest("9.9.9")
      .commands.find((c) => c.name === "fix")!
      .flags.find((f) => f.flag === "--refactor")!;
    for (const form of REFACTOR_FORMS) expect(flag.description).toContain(form);
    expect(parseRefactor("inline-let:WALL")).toEqual({ kind: "inline-let", name: "WALL" });
    expect(parseRefactor("extract-let:WALL=200")).toEqual({ kind: "extract-let", name: "WALL", literal: "200" });
    expect(parseRefactor("extract-let:WALL=200@all")).toMatchObject({ at: "all" });
    expect(parseRefactor("extract-let:WALL=200@4,7:12")).toMatchObject({ at: [{ line: 4 }, { line: 7, col: 12 }] });
    for (const bad of [
      "",
      "rename:a",
      "inline-let",
      "extract-let:WALL",
      "extract-let:WALL=",
      "extract-let:W=2@x",
      "extract-let:W=2@0",
    ])
      expect(parseRefactor(bad)).toHaveProperty("error");
  });

  it("previews under --dry-run and writes without it", async () => {
    const file = write("dry.arch", PLAN);
    const dry = await runArch(["fix", file, "--refactor", "inline-let:T", "--dry-run", "--json"]);
    expect(dry.status).toBe(0);
    const preview = JSON.parse(dry.stdout);
    expect(preview).toMatchObject({ ok: true, kind: "inline-let", name: "T", replaced: 1, pages: 1, wrote: false });
    expect(preview.diff).toContain("-  let T = 200   # shell thickness");
    expect(preview.diff).toContain("+  # shell thickness");
    expect(readFileSync(file, "utf8")).toBe(PLAN);

    const real = await runArch([
      "fix",
      file,
      "--refactor",
      "inline-let:T",
      "--expected-hash",
      preview.source_hash,
      "--json",
    ]);
    expect(real.status).toBe(0);
    const written = JSON.parse(real.stdout);
    expect(written.wrote).toBe(true);
    expect(written.written_hash).toBe(preview.output_hash);
    expect(readFileSync(file, "utf8")).toBe(done(refactor(PLAN, { kind: "inline-let", name: "T" })).source);
    // The file is another revision now: the same hash no longer opens it.
    const stale = await runArch([
      "fix",
      file,
      "--refactor",
      "inline-let:Y",
      "--expected-hash",
      preview.source_hash,
      "--json",
    ]);
    expect(stale.status).toBe(4);
  });

  it("writes nothing on a refusal, exits 2 and says what differs", async () => {
    const source = `plan "T" {
  let D = 1200
  room id=a at (0,0) size 4000x3000 label "A"
  walls from rooms exterior 200 partition 100
  window on a.top at D from start width 900
}
`;
    const file = write("refused.arch", source);
    const json = await runArch(["fix", file, "--refactor", "inline-let:D", "--json"]);
    expect(json.status).toBe(2);
    expect(JSON.parse(json.stdout)).toMatchObject({
      ok: false,
      reason: "output-differs",
      wrote: false,
      difference: { surface: "describe", path: ".windows[0].relation" },
    });
    const human = await runArch(["fix", file, "--refactor", "inline-let:D"]);
    expect(human.status).toBe(2);
    expect(human.stderr).toContain("not refactored (output-differs)");
    expect(human.stderr).toContain("describe differs at .windows[0].relation");
    expect(readFileSync(file, "utf8")).toBe(source);
  });

  it("is bad usage with a fix-choosing flag or an unreadable request", async () => {
    const file = write("usage.arch", PLAN);
    for (const args of [
      ["--refactor", "inline-let:T", "--unsafe"],
      ["--refactor", "inline-let:T", "--force"],
      ["--refactor", "rename:a"],
    ]) {
      const r = await runArch(["fix", file, ...args]);
      expect(r.status, args.join(" ")).toBe(3);
    }
    expect(readFileSync(file, "utf8")).toBe(PLAN);
  });

  it("leaves a plain `fix` as it was", async () => {
    const file = write("plain.arch", PLAN);
    const r = await runArch(["fix", file, "--dry-run", "--json"]);
    expect(JSON.parse(r.stdout)).not.toHaveProperty("refactor");
  });
});
