/** refactor — inline-let; refactor — extract-let; refactor — the proof; refactor — the examples; arch fix --refactor. */

import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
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
import { outputDifference, refactorWork } from "../src/refactor.js";
import type { World } from "../src/world.js";
import { allStoreysDiagnosticsParts } from "./helpers/byte-identity-payload.js";
import { corpusFiles } from "./helpers/corpus.js";
import { runArch } from "./helpers/cli.js";
import { yieldToEventLoop } from "./helpers/event-loop.js";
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

  it("reports the original comment line and removes a whole binding line in CR-only text", () => {
    const source = PLAN.replaceAll("\n", "\r");
    expect(done(refactor(source, { kind: "inline-let", name: "T" })).mentions).toEqual([6]);
    const result = done(refactor(source, { kind: "inline-let", name: "H" }));
    expect(result.source).toContain("# shell thickness\r  room id=a");
  });

  it("parenthesises a value that is more than one word", () => {
    const r = done(refactor(PLAN.replace("size 4000 x H", "size 4000 x H * 1"), { kind: "inline-let", name: "H" }));
    expect(r.source).toContain("size 4000 x (1000 + 2000) * 1");
    expect(r.source).toContain("(4000,(1000 + 2000)) (0,(1000 + 2000)) close");
    expect(r.source).not.toContain("let H");
    expect(r.replaced).toBe(3);
    // The result says so, and does not where the value is one word.
    expect(r.wrapped).toBe(true);
    expect(done(refactor(PLAN, { kind: "inline-let", name: "T" })).wrapped).toBeUndefined();
  });

  // The plan counts its imperial literals; a rewrite changes how many are written, and nothing else.
  it.each([
    ["inline-let, read twice", { kind: "inline-let", name: "W" }, "size 12ft x 3000"],
    ["inline-let, never read", { kind: "inline-let", name: "U" }, "size W x 3000"],
  ] as const)("rewrites an imperial length: %s", (_what, request, written) => {
    const source = `plan "T" {
  let W = 12ft
  let U = 12ft
  room id=a at (0,0) size W x 3000
  wall exterior thickness 200 { (0,0) (W,0) (W,3000) (0,3000) close }
}
`;
    const r = done(refactor(source, request));
    expect(r.source).toContain(written);
    expect(surface(r.source)).toEqual(surface(source));
  });

  it("names an imperial length wherever it is written", () => {
    const source = `plan "T" {
  room id=a at (0,0) size 12ft x 3000
  wall exterior thickness 200 { (0,0) (12ft,0) (12ft,3000) (0,3000) close }
}
`;
    const r = done(refactor(source, { kind: "extract-let", name: "W", literal: "12ft", at: "all" }));
    expect(r.replaced).toBe(3);
    expect(r.source).toContain("  let W = 12ft\n  room id=a at (0,0) size W x 3000\n");
    expect(surface(r.source)).toEqual(surface(source));
  });

  it("moves a diagnostic's spans with the text they point at", () => {
    // W_DOOR_OFF_WALL points at the door, below the removed line, and at the wall, which holds the read.
    const text = (source: string) => {
      const [d] = compile(source).diagnostics;
      expect(d?.code).toBe("W_DOOR_OFF_WALL");
      return [d!.span!, d!.relatedSpans![0]!.span].map((x) => source.slice(x.start, x.end));
    };
    const r = done(refactor(PLAN, { kind: "inline-let", name: "T" }));
    expect(text(PLAN)).toEqual([
      "door at (2000, Y) width 900 wall exterior",
      "wall exterior thickness T { (0,0) (4000,0) (4000,H) (0,H) close }",
    ]);
    expect(text(r.source)).toEqual([
      "door at (2000, Y) width 900 wall exterior",
      "wall exterior thickness 200 { (0,0) (4000,0) (4000,H) (0,H) close }",
    ]);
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

  it("inserts a CR-terminated binding above the attached comment lines", () => {
    const source = ROOMS.replaceAll("\r\n", "\r");
    const result = done(refactor(source, { kind: "extract-let", name: "DEPTH", literal: "3000", at: "all" }));
    expect(result.source).toContain("  grid 100\r  let DEPTH = 3000\r  # two rooms\r  # of one depth\r");
    expect(result.source).not.toContain("\n");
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

  it("refuses when a diagnostic would say something else", () => {
    // A door at a computed position is offered no fix; at a written one it is. Inlining Y would add it.
    const r = refused(refactor(PLAN, { kind: "inline-let", name: "Y" }));
    expect(r.reason).toBe("output-differs");
    expect(r.difference).toMatchObject({ surface: "diagnostics", path: "[0]" });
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
  }, 60_000);
});

describe("refactor — the examples", () => {
  const files = corpusFiles({ dirs: ["examples"] });

  const accepted = { "inline-let": 0, "extract-let": 0 };
  const reasons = new Set<string>();

  // One test per example: the whole set passed 120 s under coverage on the nightly runner (2026-12-25).
  it.each(files.map((f) => [relative(process.cwd(), f).replaceAll("\\", "/"), f]))(
    "every accepted refactoring of %s leaves SVG, describe(), lint() and diagnostics identical",
    async (_name, file) => {
      await yieldToEventLoop();
      const source = readFileSync(file, "utf8");
      const world = worldFor(dirname(file));
      const compiled = compile(source, { world, noCache: true });
      if (!compiled.ast || compiled.diagnostics.some((d) => d.severity === "error")) return;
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
      if (requests.length === 0) return;
      const was = surface(source, { world });
      for (const request of requests) {
        await yieldToEventLoop();
        const r = refactor(source, request, { world });
        if (!r.ok) {
          reasons.add(r.reason);
          continue;
        }
        accepted[request.kind]++;
        expect(r.source, file).not.toBe(source);
        expect(surface(r.source, { world }), `${file} ${request.kind}:${request.name}`).toEqual(was);
      }
    },
    120_000,
  );

  it("accepts both refactorings on many examples, and refuses only for the reasons above", () => {
    // Not vacuous: both refactorings are accepted on real plans, and a refusal is one of the kinds
    // this suite explains above, never a crash or a size limit.
    expect(accepted["inline-let"]).toBeGreaterThan(20);
    expect(accepted["extract-let"]).toBeGreaterThan(20);
    for (const reason of reasons)
      expect([
        "function",
        "rebound",
        "captured",
        "compile-error",
        "output-differs",
        "unread-word",
        "tree-differs",
        "imported-name",
      ]).toContain(reason);
  });
});

describe("refactor — what the proof alone cannot see", () => {
  const SHELL = `  room id=a at (0,0) size 4000x3000
  wall exterior thickness T { (0,0) (4000,0) (4000,3000) (0,3000) close }
}
`;

  // The whole statement is removed, so a comment anywhere in it would go with it.
  it.each([
    ["after `let`", "  let # T: shell, agreed\n    T = 200\n"],
    ["after the name", "  let T # T: shell, agreed\n    = 200\n"],
    ["after `=`", "  let T = # T: shell, agreed\n    200\n"],
  ])("never deletes a comment written %s", (_where, written) => {
    const source = `plan "T" {\n${written}${SHELL}`;
    expect(compile(source).diagnostics).toEqual([]);
    const r = refactor(source, { kind: "inline-let", name: "T" });
    expect(r.ok ? r.source : r.reason).toBe("comment-inside");
  });

  it("keeps the list of comments, word for word, in every accepted rewrite of this file's plans", () => {
    const comments = (text: string) => lex(text).comments.map((c) => c.text);
    for (const [source, request] of [
      [PLAN, { kind: "inline-let", name: "T" }],
      [PLAN, { kind: "inline-let", name: "H" }],
      [PLAN, { kind: "extract-let", name: "WIDE", literal: "4000", at: "all" }],
    ] as const) {
      const r = done(refactor(source, request));
      expect(comments(r.source)).toEqual(comments(source));
    }
  });

  describe("a component brought in by an import", () => {
    const dir = mkdtempSync(join(tmpdir(), "archlang-refactor-import-"));
    writeFileSync(
      join(dir, "lib.arch"),
      `plan "lib" {
  let T = 100
  component cell(w) {
    room id=r at (0,0) size w x 2500
    wall exterior thickness T { (0,0) (w,0) (w,2500) (0,2500) close }
  }
}
`,
    );
    writeFileSync(
      join(dir, "lib2.arch"),
      `plan "lib2" {
  let BASE = 100
  component bump() {
    BASE = BASE + 100
  }
  component odd(w) {
    room id=r at (0,0) size w x 2500
    wall exterior thickness 200 { (0,0) (w,0) (w,2500) (0,2500) close }
    door at (1500, 900) width 800 wall exterior
  }
}
`,
    );
    writeFileSync(
      join(dir, "big.arch"),
      `plan "big" {\n${Array.from({ length: 60 }, (_, i) => `  component c${i}(w) {\n    room id=r${i} at (0,0) size w x 2500\n  }\n`).join("")}  room id=z at (0,0) size 1000x1000\n}\n`,
    );
    const world = worldFor(dir);

    it("refuses to inline a value that reads a name the component assigns", () => {
      // With ON = 1, `bump()` makes BASE 300 before the wall: `thickness T` stays 200, `thickness BASE` does not.
      const source = `plan "T" {
  import "lib2.arch": bump
  let ON = 0
  let BASE = 200
  let T = BASE
  room id=a at (0,0) size 4000x3000
  wall exterior thickness T { (0,0) (4000,0) (4000,3000) (0,3000) close }
  if ON == 1 {
    bump()
  }
}
`;
      expect(compile(source, { world }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
      const r = refused(refactor(source, { kind: "inline-let", name: "T" }, { world }));
      expect(r).toMatchObject({ reason: "captured", word: "BASE" });
      expect(r.message).toContain("an imported component assigns");
      // A value that reads nothing the component assigns is inlined.
      expect(
        done(refactor(source.replace("let T = BASE", "let T = 200"), { kind: "inline-let", name: "T" }, { world }))
          .replaced,
      ).toBe(1);
    });

    it("accepts a rewrite above the place of a component that raises a warning", () => {
      // The warning is measured in lib2.arch, but its "placed here" span is in this text and moves.
      const source = `plan "T" {
  import "lib2.arch": odd
  let T = 200
  room id=a at (0,0) size 4000x3000
  wall exterior thickness T { (0,0) (4000,0) (4000,3000) (0,3000) close }
  place odd(3000) as c at (6000,0)
}
`;
      const raised = compile(source, { world }).diagnostics.filter((d) => d.file !== undefined);
      expect(raised.length).toBeGreaterThan(0);
      expect(raised.some((d) => d.relatedSpans?.some((r) => r.file === undefined))).toBe(true);
      const r = done(refactor(source, { kind: "inline-let", name: "T" }, { world }));
      expect(surface(r.source, { world })).toEqual(surface(source, { world }));
    });

    it("reads a module once however many names import it", () => {
      const plan = (aliases: number) =>
        `plan "T" {\n${Array.from({ length: aliases }, (_, i) => `  import "big.arch" as m${i}\n`).join("")}  let T = 200\n  room id=a at (0,0) size 4000x3000\n  wall exterior thickness T { (0,0) (4000,0) (4000,3000) (0,3000) close }\n}\n`;
      const nodes = (aliases: number): number => {
        const before = refactorWork.nodes;
        done(refactor(plan(aliases), { kind: "inline-let", name: "T" }, { world }));
        return refactorWork.nodes - before;
      };
      // Forty names for one module of sixty components: not forty walks of it.
      expect(nodes(40)).toBeLessThan(2 * nodes(1));
    });

    it("refuses to name a number with a word the component reads", () => {
      const source = `plan "T" {
  import "lib.arch": cell
  room id=a at (0,0) size 4000x3000
  wall partition thickness 100 { (0,0) (4000,0) }
  place cell(3000) as c at (5000,0)
}
`;
      expect(compile(source, { world }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
      const r = refused(refactor(source, { kind: "extract-let", name: "T", literal: "100" }, { world }));
      expect(r).toMatchObject({ reason: "imported-name", word: "T" });
      // A word the library does not write is fine.
      expect(
        done(refactor(source, { kind: "extract-let", name: "PARTITION", literal: "100" }, { world })).replaced,
      ).toBe(1);
    });

    it("refuses to remove a let the component reads in a branch that does not run", () => {
      const source = `plan "T" {
  import "lib.arch": cell
  let T = 200
  let ON = 0
  room id=a at (0,0) size 4000x3000
  wall exterior thickness T { (0,0) (4000,0) (4000,3000) (0,3000) close }
  if ON == 1 {
    place cell(3000) as c at (5000,0)
  }
}
`;
      expect(compile(source, { world }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
      expect(refused(refactor(source, { kind: "inline-let", name: "T" }, { world })).reason).toBe("imported-name");
    });
  });

  describe("a word that is not read as a value, in a branch that does not run", () => {
    const GRID = `plan "T" {
  axes { x at 0, 4000, 8000 y at 0, 3000 }
  let WIDE = 0
  room id=a at (0,0) size 8000x3000
  wall id=w1 exterior thickness 200 { (0,0) (8000,0) (8000,3000) (0,3000) close }
  if WIDE == 1 {
    STATEMENT
  }
}
`;
    it.each([
      ["an opening's axis label", "door on w1 at axis 2 width 900", ".body[3].then[0].attach.pos.label"],
      ["a keep's axis label", "keep on axis 2 w1", ".body[3].then[0].axis.label"],
    ])("refuses a number that is %s", (_what, statement, path) => {
      const source = GRID.replace("STATEMENT", statement);
      expect(compile(source).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
      const r = refused(refactor(source, { kind: "extract-let", name: "BAY", literal: "2" }));
      expect(r.reason).toBe("tree-differs");
      expect(r.message).toContain(path);
    });

    it("refuses a value that would become the arguments of the word before it", () => {
      const source = `plan "T" {
  let L1 = 1
  let L2 = 1 + 1
  level 0 "G" {
    room id=p at (0,0) size 3000x3000
    walls from rooms exterior 200 partition 100
  }
  level 1 "A" {
    room id=p at (0,0) size 3000x3000
    walls from rooms exterior 200 partition 100
  }
  level 2 "B" {
    room id=p at (0,0) size 3000x3000
    walls from rooms exterior 200 partition 100
  }
  keep stacked p on levels 0 L1 L2
}
`;
      expect(compile(source).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
      // `levels 0 L1 (1 + 1)` is a call of L1.
      const r = refused(refactor(source, { kind: "inline-let", name: "L2" }));
      expect(["tree-differs", "compile-error"]).toContain(r.reason);
    });
  });

  it("refuses to inline where the value would become a call's arguments, in a branch that does not run", () => {
    // Nothing here is drawn or checked while ON is 0, and both texts compile: only the trees differ.
    const source = `plan "T" {
  let ON = 0
  let L1 = 1
  let L2 = 1 + 1
  room id=a at (0,0) size 6000x4000
  wall id=w1 exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  if ON == 1 {
    keep stacked a on levels 0 3 L1 L2
  }
}
`;
    expect(compile(source).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const written = source.replace("  let L2 = 1 + 1\n", "").replace("L1 L2", "L1 (1 + 1)");
    expect(compile(written).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const gone = source.indexOf("  let L2 = 1 + 1\n");
    const read = source.indexOf("L1 L2") + 3;
    const edits = [
      { start: gone, end: gone + "  let L2 = 1 + 1\n".length, text: "" },
      { start: read, end: read + 2, text: "(1 + 1)" },
    ];
    expect(outputDifference(source, written, edits)).toBeUndefined();
    expect(refused(refactor(source, { kind: "inline-let", name: "L2" })).reason).toBe("tree-differs");
  });

  it("refuses a value that reads a built-in which a parameter also names", () => {
    const source = `plan "T" {
  let W = min(4000, 5000)
  let ON = 0
  component cell(min) {
    room id=r at (0,0) size W x min
  }
  room id=a at (0,0) size W x 3000
  if ON == 1 {
    place cell(3000) as c at (5000,0)
  }
}
`;
    expect(compile(source).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(refused(refactor(source, { kind: "inline-let", name: "W" }))).toMatchObject({
      reason: "captured",
      word: "min",
    });
    // Without the parameter the built-in means one thing everywhere.
    expect(
      done(
        refactor(source.replace("cell(min)", "cell(d)").replace("W x min", "W x d"), { kind: "inline-let", name: "W" }),
      ).replaced,
    ).toBe(2);
  });

  it("writes a name in parentheses where a bare word would be text", () => {
    const source = `plan "T" {
  set door(width: 900)
  room id=a at (0,0) size 4000x3000
  wall exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
  door at (2000,0) width 800 wall exterior
}
`;
    const r = done(refactor(source, { kind: "extract-let", name: "D", literal: "900" }));
    expect(r.source).toContain("  let D = 900\n  set door(width: (D))\n");
  });

  it("says that the parentheses are why, where a value of several words cannot stand", () => {
    const source = `plan "T" {
  let H = 1000 + 1700
  height 3000 clear H
  room id=a at (0,0) size 4000x3000
  wall exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
}
`;
    const r = refused(refactor(source, { kind: "inline-let", name: "H" }));
    expect(r).toMatchObject({ reason: "compile-error", side: "after" });
    expect(r.message).toContain("in parentheses");
  });
});

describe("refactor — bounded work", () => {
  it("refuses a rewrite that would outgrow the size limit, before building it", () => {
    const reads = Array.from({ length: 1000 }, (_, i) => `  let n${i} = len(S)\n`).join("");
    const source = `plan "T" {\n  let S = "${"a".repeat(600_000)}"\n  room id=a at (0,0) size 4000x3000\n${reads}}\n`;
    expect(refused(refactor(source, { kind: "inline-let", name: "S" })).reason).toBe("too-large");
  });

  it("chooses among many occurrences on one line in work that grows with their number, not its square", () => {
    const n = 5000;
    const source = `plan "T" {\n  let xs = [${Array.from({ length: n }, () => "1").join(", ")}]\n  room id=a at (0,0) size 4000x3000\n}\n`;
    const cases: Array<[string, { line: number; col?: number }[]]> = [
      ["the line, asked for n times", Array.from({ length: n }, () => ({ line: 2 }))],
      ["each column once", Array.from({ length: n }, (_, i) => ({ line: 2, col: 13 + 3 * i }))],
    ];
    for (const [what, at] of cases) {
      const before = refactorWork.steps;
      const r = refactor(source, { kind: "extract-let", name: "ONE", literal: "1", at });
      expect(r.ok ? "ok" : r.reason, what).not.toBe("no-occurrence");
      // Every list the choosing walks is charged by its length: the occurrences to index them, the
      // places, the hits of each place (a line once, however often it is asked for), and the
      // occurrences again to keep the chosen in order. A line walked once per place would be n * n.
      expect(refactorWork.steps - before, what).toBeGreaterThanOrEqual(3 * n);
      expect(refactorWork.steps - before, what).toBeLessThanOrEqual(4 * n);
    }
  }, 60_000);

  it("reads the plan's statements once, not once for each name the value reads", () => {
    const n = 100;
    const lets = Array.from({ length: n }, (_, i) => `  let A${i} = ${i + 1}\n`).join("");
    const sum = Array.from({ length: n }, (_, i) => `A${i}`).join(" + ");
    const source = `plan "T" {\n${lets}  let SUM = ${sum}\n  room id=a at (0,0) size 4000 x SUM\n}\n`;
    const before = refactorWork.steps;
    expect(done(refactor(source, { kind: "inline-let", name: "SUM" })).replaced).toBe(1);
    // n + 2 statements, walked once: n names times n statements would be 10,000.
    expect(refactorWork.steps - before).toBe(n + 2);
  });

  it("refuses an empty list of places", () => {
    expect(refused(refactor(PLAN, { kind: "extract-let", name: "D", literal: "900", at: [] })).reason).toBe("no-place");
  });
});

describe("refactor — each output is compared", () => {
  const BED = `plan "T" {
  room id=a at (0,0) size 4000x3000 label "Bed" uses bedroom
  walls from rooms exterior 200 partition 100
  door on a.bottom at center width 900
  window on a.top width 1200
  furniture bed in a anchor top-left size 1500x2000 clear front 600
}
`;

  it("the drawing: a wider window is a different page", () => {
    const d = outputDifference(BED, BED.replace("width 1200", "width 300"), []);
    expect(d).toMatchObject({ surface: "svg" });
    expect(d?.path).toMatch(/^page 1, character \d+$/);
  });

  it("describe(): a clearance that draws nothing", () => {
    expect(outputDifference(BED, BED.replace("clear front 600", "clear front 2600"), [])).toEqual({
      surface: "describe",
      path: ".furniture[0].clear.front.declared",
      before: "600",
      after: "2600",
    });
  });

  it("lint(): a warning's span must be where the edits moved it, and nowhere else", () => {
    const spans = lint(BED).filter((d) => d.span);
    expect(spans.length).toBeGreaterThan(0);
    expect(compile(BED).diagnostics).toEqual([]);
    // Two spaces more before the plan's first statement: same drawing, same describe(), every span two on.
    const at = BED.indexOf("  room");
    const shifted = `${BED.slice(0, at)}  ${BED.slice(at)}`;
    expect(outputDifference(BED, shifted, [{ start: at, end: at, text: "  " }])).toBeUndefined();
    // Told of no edit, the same pair differs, and it is lint() that says so.
    expect(outputDifference(BED, shifted, [])).toMatchObject({ surface: "lint", path: expect.stringMatching(/span$/) });
  });

  it("a span that starts inside rewritten text has nowhere to go", () => {
    const [warning] = compile(PLAN).diagnostics;
    const start = warning!.span!.start;
    // The same text, declared as rewritten across the warning's first characters.
    const edit = { start: start - 2, end: start + 2, text: PLAN.slice(start - 2, start + 2) };
    expect(outputDifference(PLAN, PLAN, [edit])).toMatchObject({ surface: "diagnostics", path: "[0].span" });
    expect(outputDifference(PLAN, PLAN, [])).toBeUndefined();
  });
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

  it("writes to -o and leaves the input, keeps a .bak with --backup, and streams stdin to stdout", async () => {
    const file = write("out.arch", PLAN);
    const expected = done(refactor(PLAN, { kind: "inline-let", name: "T" })).source;
    const out = join(dir, "out-copy.arch");
    const copy = await runArch(["fix", file, "--refactor", "inline-let:T", "-o", out, "--json"]);
    expect(JSON.parse(copy.stdout)).toMatchObject({ ok: true, wrote: true, target: out });
    expect(readFileSync(out, "utf8")).toBe(expected);
    expect(readFileSync(file, "utf8")).toBe(PLAN);

    expect(existsSync(`${file}.bak`)).toBe(false);
    const kept = await runArch(["fix", file, "--refactor", "inline-let:T", "--backup", "--json"]);
    expect(JSON.parse(kept.stdout).backup).toBe(`${file}.bak`);
    expect(readFileSync(`${file}.bak`, "utf8")).toBe(PLAN);
    expect(readFileSync(file, "utf8")).toBe(expected);

    const piped = await runArch(["fix", "-", "--refactor", "inline-let:T", "--quiet"], { input: PLAN });
    expect(piped.status).toBe(0);
    expect(piped.stdout).toBe(expected);
    // A refusal on stdin prints no plan.
    const none = await runArch(["fix", "-", "--refactor", "inline-let:NOPE", "--quiet"], { input: PLAN });
    expect(none.status).toBe(2);
    expect(none.stdout).toBe("");
  });

  it("the manifest's output names the JSON fields of a refactoring", () => {
    const fix = buildManifest("9.9.9").commands.find((c) => c.name === "fix")!;
    for (const field of ["refactor", "replaced", "pages", "mentions", "wrapped", "reason", "difference", "error_kind"])
      expect(fix.output).toContain(field);
  });

  it("leaves a plain `fix` as it was", async () => {
    const file = write("plain.arch", PLAN);
    const r = await runArch(["fix", file, "--dry-run", "--json"]);
    expect(JSON.parse(r.stdout)).not.toHaveProperty("refactor");
  });
});
