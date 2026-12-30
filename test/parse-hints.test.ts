/**
 * Parse hints (issue #370): three inputs that gave a bare `E_PARSE` now carry a `= help:` line.
 * Each hint fires only on the exact token it describes; the code, message and UTF-16 span are
 * unchanged, and no form is newly accepted.
 */

import { describe, expect, it } from "vitest";
import {
  compile,
  describe as describePlan,
  formatChecked,
  makeVirtualWorld,
  planFromJson,
  planToJson,
  rename,
  renameOutcome,
  resolve,
  resolvePlan,
  takeoffSummary,
} from "../src/index.js";
import { MAX_DIAGNOSTICS } from "../src/diagnostics.js";
import { SITE_FIELDS } from "../src/ast.js";
import { parse } from "../src/parser.js";

const plan = (body: string) => `plan "t" {\n${body}\n}\n`;
const parseErrors = (src: string) => compile(src).diagnostics.filter((d) => d.code === "E_PARSE");

describe("parse hints", () => {
  it("hyphen in an id", () => {
    const src = plan("  room id=my-room at (0,0) size 3000x3000");
    const [d] = parseErrors(src);
    expect(d!.message).toBe(`Expected "at" or a relational direction (right-of|left-of|below|above) but found "-"`);
    expect(d!.hints).toEqual(["ids are letters, digits and `_` (not `-`); write `my_room`, not `my-room`"]);
    expect(src.slice(d!.span!.start, d!.span!.end)).toBe("-");
  });

  it("comma between uses", () => {
    const src = plan("  room id=a at (0,0) size 3000x3000 uses living, dining");
    const [d] = parseErrors(src);
    expect(d!.message).toBe(`Expected a statement but found ","`);
    expect(d!.hints).toEqual(["separate uses with spaces: `uses living dining`"]);
    expect(src.slice(d!.span!.start, d!.span!.end)).toBe(",");
  });

  it("semicolon at a line end", () => {
    const src = plan("  units mm;\n  room id=a at (0,0) size 3000x3000");
    const [d] = parseErrors(src);
    expect(d!.message).toBe(`Unexpected character ";"`);
    expect(d!.hints).toEqual(["statements end at the line break; delete the `;`"]);
    expect(src.slice(d!.span!.start, d!.span!.end)).toBe(";");
  });

  it("semicolon before a trailing comment still hints", () => {
    const [d] = parseErrors(plan("  units mm; # note\n  room id=a at (0,0) size 3000x3000"));
    expect(d!.hints).toHaveLength(1);
  });

  // EV.4: clause words written where a statement starts (live runs) name the form they belong to.
  it("`offset` as a statement names the forms that take it", () => {
    for (const body of [
      "  room id=r at (0,0) size 4000x4000\n  door on r.bottom at center width 900 offset 200",
      "  room id=r at (0,0) size 4000x4000\n  furniture sofa in r anchor top offset 300",
      "  room id=r at (0,0) size 4000x4000\n  offset 400",
    ]) {
      const src = plan(body);
      const errs = parseErrors(src);
      expect(errs, body).toHaveLength(1);
      const [d] = errs;
      expect(d!.message, body).toBe(`Unknown statement "offset"`);
      expect(d!.hints, body).toHaveLength(1);
      expect(d!.hints![0], body).toContain("`furniture … against wall <id> offset <mm>`");
      expect(d!.hints![0], body).toContain("`furniture … against <room>.<edge> offset <mm>`");
      expect(d!.hints![0], body).toContain("`dim … offset <mm>`");
      expect(d!.hints![0], body).toContain("`keep offset <d|id> from <d> <mm>`");
      expect(d!.hints![0], body).toContain("`at <mm> from start|end`");
      expect(d!.hints![0], body).toContain("inset <mm>");
      expect(src.slice(d!.span!.start, d!.span!.end)).toBe("offset");
    }
  });

  it("`hinged` as a statement names the door kind", () => {
    // After a door's clauses `hinged` is that door's kind (backlog EV.8,
    // test/clause-order-byte-identity.test.ts); standing as a statement of its own it keeps the hint.
    for (const body of [
      "  room id=r at (0,0) size 4000x4000\n  hinged",
      "  room id=r at (0,0) size 4000x4000\n  hinged door on r.bottom at center width 900",
    ]) {
      const src = plan(body);
      const errs = parseErrors(src);
      expect(errs, body).toHaveLength(1);
      const [d] = errs;
      expect(d!.message, body).toBe(`Unknown statement "hinged"`);
      expect(d!.hints, body).toEqual([
        "`hinged` is a door kind, not a statement: it comes straight after `door` " +
          "(`door hinged on <room>.<edge> at <pos> width <mm>`), and a door with no kind is already hinged; " +
          "the hinge side is the clause `hinge left|right`",
      ]);
      expect(src.slice(d!.span!.start, d!.span!.end)).toBe("hinged");
    }
  });

  it("the real forms the hints name compile with no error", () => {
    const src = plan(
      [
        "  room id=r at (0,0) size 4000x4000",
        "  walls from rooms exterior 200 partition 100",
        "  wall id=w partition thickness 100 { (1000,1000) (3000,1000) }",
        "  door hinged on r.bottom at 900 from start width 900 hinge left",
        "  furniture sofa against r.top offset 1500 size 1800x900",
        "  furniture desk against wall w offset 1000 side right size 1200x600",
        "  furniture bed in r anchor left inset 200",
        "  dim (0,0)->(4000,0) offset 600",
      ].join("\n"),
    );
    expect(compile(src).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("valid programs that use the words as names, and a string, get no hint", () => {
    for (const body of [
      "  let offset = 300\n  room id=r at (0,0) size 4000x4000",
      "  let hinged = 1\n  hinged = hinged + 1\n  room id=r at (0,0) size 4000x4000",
      "  for offset in [0, 1] {\n    room at (offset*5000,0) size 4000x4000\n  }",
      "  component offset(hinged) {\n    room at (hinged,0) size 4000x4000\n  }\n  place offset(0) as o at (0,0)",
    ]) {
      const ds = compile(plan(body)).diagnostics;
      expect(
        ds.filter((d) => d.severity === "error"),
        body,
      ).toEqual([]);
      expect(
        ds.some((d) => d.hints?.some((h) => h.includes("is not a statement"))),
        body,
      ).toBe(false);
    }
    const [d] = parseErrors(plan('  room id=r at (0,0) size 4000x4000\n  "offset" 400'));
    expect(d?.hints ?? []).toEqual([]);
  });

  it("fires nowhere else", () => {
    const cases = [
      "  room id=a at (0,0), size 3000x3000", // comma elsewhere
      "  room id=a at (0,0) size 3000x3000 uses living\n  room id=b right-of a, gap 0", // comma after a non-use
      "  room id=a at (0,0) size 3000x3000; room id=b at (5000,0) size 3000x3000", // mid-line semicolon
      "  room id=e at (0,0) size 3000-x3000", // minus not glued to an id
      "  kitchen at (0,0)", // an unknown statement that is no stray clause word
    ];
    for (const body of cases) {
      const errs = parseErrors(plan(body));
      expect(errs.length, body).toBeGreaterThan(0);
      for (const d of errs) expect(d.hints, body).toBeUndefined();
    }
  });

  it("accepts none of the forms", () => {
    expect(parseErrors(plan("  room id=my_room at (0,0) size 3000x3000 uses living dining"))).toEqual([]);
    for (const body of [
      "  room id=my-room at (0,0) size 3000x3000",
      "  room id=a at (0,0) size 3000x3000 uses living, dining",
      "  units mm;",
    ]) {
      expect(parseErrors(plan(body)).length, body).toBeGreaterThan(0);
    }
  });
});

// RM9.59: `room id living …`, the `=` of `id=living` left out (seen three times in one agent run).
describe("`id <name>` without the `=`", () => {
  const fixed = (
    src: string,
    d: { fixes?: { edits: { span: { start: number; end: number }; newText: string }[] }[] },
  ) => {
    const e = d.fixes![0]!.edits[0]!;
    return src.slice(0, e.span.start) + e.newText + src.slice(e.span.end);
  };

  it("names the slip, spans `id <name>`, and fixes it to `id=<name>`", () => {
    const src = plan("  room id living at (0,0) size 3000x3000 uses living");
    const errs = parseErrors(src);
    expect(errs).toHaveLength(1);
    const [d] = errs;
    expect(d!.message).toBe('Expected "=" after `id` but found "living": a name is declared `id=living`');
    expect(src.slice(d!.span!.start, d!.span!.end)).toBe("id living");
    expect(d!.hints).toEqual(["write `id=living`, not `id living`"]);
    expect(d!.fixes).toHaveLength(1);
    expect(d!.fixes![0]!.applicability).toBe("machine-applicable");
    expect(d!.fixes![0]!.fixId).toBe("spelling");
    const after = fixed(src, d!);
    expect(after).toBe(plan("  room id=living at (0,0) size 3000x3000 uses living"));
    expect(compile(after).diagnostics.filter((x) => x.severity === "error")).toEqual([]);
  });

  it("is never accepted: the plan does not compile", () => {
    const out = compile(plan("  room id living at (0,0) size 3000x3000"));
    expect(out.diagnostics.some((d) => d.severity === "error")).toBe(true);
    expect(out.svg).toBe("");
  });

  it("reads the rest of the statement, so a later slip is still reported", () => {
    const src = plan("  room id living at (0,0) size 3000x3000\n  room id hall at (3000,0) size 3000x3000");
    const errs = parseErrors(src);
    expect(errs.map((d) => src.slice(d.span!.start, d.span!.end))).toEqual(["id living", "id hall"]);
  });

  it("`expected` describes the name's token, not `id`", () => {
    const src = plan("  room id living at (0,0) size 3000x3000");
    const [d] = parseErrors(src);
    expect(d!.expected).toEqual(["="]);
    expect(src.slice(d!.expectedAt!, d!.expectedAt! + "living".length)).toBe("living");
  });

  it("the recovered plan resolves as the `id=` form does (its E_DUP_ID, spanned alike)", () => {
    const dup = (src: string) => {
      const d = compile(src).diagnostics.find((x) => x.code === "E_DUP_ID");
      return d && [d.span!.start, d.span!.end];
    };
    const legal = plan("  room id=a at (0,0) size 3000x3000\n  room id=a at (3000,0) size 3000x3000");
    const slip = plan("  room id=a at (0,0) size 3000x3000\n  room id a at (3000,0) size 3000x3000");
    expect(dup(slip)).toEqual(dup(legal));
  });

  it("only a room: a door's, window's, wall's or furniture's kind after `id` gets no fix", () => {
    // `door id=sliding` compiles into a hinged door named `sliding`: never offered.
    for (const body of [
      "  wall id=w1 exterior thickness 200 { (0,0) (6000,0) }\n  door id sliding on w1 at 50% width 900",
      "  wall id=w1 exterior thickness 200 { (0,0) (6000,0) }\n  window id casement on w1 at 30% width 900",
      "  wall id exterior thickness 200 { (0,0) (6000,0) }",
      "  room id=r at (0,0) size 3000x3000\n  furniture id bed in r anchor top",
    ]) {
      const errs = parseErrors(plan(body));
      expect(errs.length, body).toBeGreaterThan(0);
      for (const d of errs) {
        expect(d.message, body).not.toContain("after `id`");
        expect(d.fixes ?? [], body).toEqual([]);
      }
    }
  });

  it("looks no further than its line, nor past a statement word", () => {
    for (const body of [
      "  room id living\n  room id=k at (0,0) size 3000x3000", // the next line's `room`
      "  room id living\n    at (0,0) size 3000x3000", // the word after the name is on the next line
      "  room id # note\n    living at (0,0) size 3000x3000", // the fix would delete the comment
      "  room id living room id=k at (0,0) size 3000x3000", // a statement word after the name
    ]) {
      for (const d of parseErrors(plan(body))) expect(d.message, body).not.toContain("after `id`");
    }
  });

  it("a contextual word is a name: `id terrain`, `id status`, `id slab`, … get the fix too", () => {
    // These words are clause words only in their own place (a `site` block, a wall's head, a `level`
    // header, before `level` or `text {`: UNRESERVED_KEYWORDS), so in a room's name position they can
    // only be the name whose `=` was left out. RM9.111 added `datum`, `ground`, `sheet`, `status`.
    for (const w of [
      "terrain",
      "tri",
      "retaining",
      "load_bearing",
      "slab",
      "look",
      "show",
      "datum",
      "ground",
      "sheet",
      "status",
      "turn",
    ]) {
      const src = plan(`  room id ${w} at (0,0) size 3000x3000`);
      const errs = parseErrors(src);
      expect(errs, w).toHaveLength(1);
      expect(src.slice(errs[0]!.span!.start, errs[0]!.span!.end)).toBe(`id ${w}`);
      const after = fixed(src, errs[0]!);
      expect(after).toBe(plan(`  room id=${w} at (0,0) size 3000x3000`));
      expect(
        compile(after).diagnostics.filter((x) => x.severity === "error"),
        w,
      ).toEqual([]);
    }
  });

  it("leaves a missing name to the plain `E_PARSE`", () => {
    for (const body of [
      "  room id at (0,0) size 3000x3000", // `(` after the word: no name was written
      "  room id at right-of a size 3000x3000", // a clause word where the name goes
      "  room id right-of a size 3000x3000", // a relational direction where the name goes
      "  room id wall at (0,0) size 3000x3000", // a statement word where the name goes
    ]) {
      const errs = parseErrors(plan(body));
      expect(errs.length, body).toBeGreaterThan(0);
      for (const d of errs) expect(d.message, body).not.toContain("after `id`");
    }
  });
});

describe("declaration names and parameter scopes (RM9.632)", () => {
  const world = makeVirtualWorld({ "unit.arch": 'plan "U" {component C() {room id=r at (0,0) size 2000x3000}}' });
  it.each([
    'import "unit.arch": C as west.main\nwest.main()',
    "zone west.main {room at (0,0) size 2000x3000}",
    "component C(west.main) {room at (0,0) size west.main x 3000}\nC(2000)",
    "let f(west.main) = west.main\nroom at (0,0) size f(2000) x 3000",
  ])("rejects the declaration, with its own range, in %s", (body) => {
    const src = plan(body);
    const start = src.indexOf("west.main");
    expect(parse(src).diagnostics).toMatchObject([
      { code: "E_DOTTED_DECL", span: { start, end: start + "west.main".length } },
    ]);
    expect(compile(src, { world }).diagnostics.map((d) => d.code)).toContain("E_DOTTED_DECL");
    const plain = src.replaceAll("west.main", "main");
    expect(compile(plain, { world }).diagnostics).toEqual([]);
    expect(describePlan(plain, { world }).rooms[0]?.bbox.w).toBe(2000);
  });

  it("warns once on each boolean name and keeps element ids and case variants", () => {
    for (const word of ["true", "false"]) {
      for (const body of [
        `let ${word} = false if true {}`,
        `let ${word}(n) = n`,
        `let f(${word}) = ${word}`,
        `component C(${word}) {}`,
        `component ${word}() {}`,
        `for ${word} in 0..2 {}`,
        `component C() {} place C() as ${word} at (0,0)`,
        `import "unit.arch" as ${word}`,
        `import "unit.arch": C as ${word}`,
      ]) {
        const src = plan(body);
        const start = src.indexOf(word);
        const { diagnostics } = parse(src);
        expect(diagnostics, body).toMatchObject([
          {
            severity: "warning",
            code: "W_BOOLEAN_NAME_DEPRECATED",
            span: { start, end: start + word.length },
          },
        ]);
        expect(diagnostics[0]!.message).toBe(
          `On its own, "${word}" is a boolean literal in expressions. Rename this declaration and its references before ArchLang 2.0, which will reject this name.`,
        );
        expect(diagnostics[0]!.fixes).toBeUndefined();
        const fixed = src.slice(0, start) + "flag" + src.slice(start + word.length);
        expect(parse(fixed).diagnostics).toEqual([]);
        expect(compile(fixed, { world }).errors).toEqual([]);
      }
      const typo = word.slice(0, -1);
      const { diagnostics } = compile(plan(`let ${word}=1000 room at (0,0) size ${typo} x 2000`));
      expect(diagnostics.flatMap((d) => d.hints ?? [])).not.toContain(`did you mean "${word}"?`);
      const imported = compile(plan(`import "unit.arch": C as ${word}\n${typo}()`), { world });
      expect(imported.diagnostics.flatMap((d) => d.hints ?? [])).not.toContain(`did you mean "${word}"?`);
      const src = plan(`let True = true if True { room id=${word} at (0,0) size 1mx1m }`);
      expect(compile(src).diagnostics).toEqual([]);
      expect(describePlan(src).rooms[0]?.id).toBe(word);
    }
  });

  it.each(["true", "false"])("keeps a placed %s alias through formatting and Plan JSON", (word) => {
    const src = plan(
      `component C() { room id=r at (0,0) size 3mx4m }\nplace C() as ${word} at (0,0)\nroom id=b right-of ${word}.r size 2mx3m`,
    );
    const { parsed, formatted } = formatChecked(src);
    expect(parsed).toBe(true);
    expect(formatChecked(formatted).formatted).toBe(formatted);
    const { json } = planToJson(src);
    expect(json?.instances).toMatchObject([{ name: word, component: "C" }]);
    const { source } = planFromJson(json!);
    expect(source).toBeDefined();
    for (const text of [src, formatted, source!]) {
      const result = compile(text);
      expect(result.svg).toBeTruthy();
      expect(result.diagnostics).toMatchObject([{ severity: "warning", code: "W_BOOLEAN_NAME_DEPRECATED" }]);
      expect(describePlan(text)).toMatchObject({
        ok: true,
        diagnostics: [{ severity: "warning", code: "W_BOOLEAN_NAME_DEPRECATED" }],
        rooms: [{ id: `${word}.r` }, { id: "b", bbox: { x: 3000 } }],
      });
    }
    expect(compile(src.replaceAll(word, "wing")).diagnostics).toEqual([]);
  });

  it("places a whole file by calling its true alias", () => {
    const opts = { world: makeVirtualWorld({ "x.arch": 'plan "X" { room id=r at (0,0) size 3mx4m }' }) };
    const src = plan('import "x.arch" as true\ntrue()');
    const start = src.indexOf("true");
    expect(describePlan(src, opts)).toMatchObject({
      ok: true,
      diagnostics: [{ severity: "warning", code: "W_BOOLEAN_NAME_DEPRECATED", span: { start, end: start + 4 } }],
      rooms: [{ id: "r", bbox: { x: 0, y: 0, w: 3000, h: 4000 } }],
    });
  });

  it("reads true.r.right in an expression and warns only at the declaration across APIs", () => {
    const src = plan(
      "component C() { room id=r at (0,0) size 3mx4m }\nplace C() as true at (0,0)\ncolumn at (true.r.right,0) size 100x100",
    );
    const start = src.indexOf("true");
    const resolved = resolvePlan(src);
    expect(resolved.ir?.elements.find((e) => e.kind === "column")).toMatchObject({ at: { x: 3000, y: 0 } });
    for (const result of [resolved, compile(src), describePlan(src), takeoffSummary(src)]) {
      expect(result.diagnostics).toMatchObject([
        { severity: "warning", code: "W_BOOLEAN_NAME_DEPRECATED", span: { start, end: start + 4 } },
      ]);
    }
    expect(compile(src.replaceAll("true", "wing")).diagnostics).toEqual([]);
  });

  it("keeps literal reads and renames only the binding, even in a loop", () => {
    const src = plan("for i in 0..3 { let true = false if true { room at (i*2m,0) size 1mx1m } }");
    const start = src.indexOf("true");
    const span = { start, end: start + 4 };
    expect(compile(src).diagnostics).toMatchObject([{ code: "W_BOOLEAN_NAME_DEPRECATED", span }]);
    expect(describePlan(src).rooms.map((r) => r.bbox.x)).toEqual([0, 2000, 4000]);
    const edits = [{ span, newText: "flag" }];
    expect(rename(src, start, "flag")).toEqual(edits);
    expect(renameOutcome(src, start, "flag")).toEqual({ edits });
    const fixed = src.slice(0, start) + edits[0]!.newText + src.slice(span.end);
    expect(compile(fixed).diagnostics).toEqual([]);
    expect(describePlan(fixed).rooms).toHaveLength(3);
  });

  it("reports a module declaration once across imports and placements", () => {
    const lib = 'plan "U" { component C(false) { room id=r at (0,0) size 1mx1m } }';
    const opts = { world: makeVirtualWorld({ "u.arch": lib }) };
    const src = plan(
      'import "u.arch": C as a\nimport "u.arch": C as b\nplace a(1) as p at (0,0)\nplace b(2) as q at (2m,0)',
    );
    const start = lib.indexOf("false");
    const diagnostics = [
      { severity: "warning", code: "W_BOOLEAN_NAME_DEPRECATED", file: "u.arch", span: { start, end: start + 5 } },
    ];
    expect(describePlan(src, opts)).toMatchObject({ diagnostics, rooms: [{ id: "p.r" }, { id: "q.r" }] });
    expect(compile(src, opts).diagnostics).toMatchObject(diagnostics);
  });

  it("keeps the summary's other warnings and the compiler's diagnostic cap", () => {
    const src = plan(
      `grid 100 grid 50\n${"if false { let true = 1 }\n".repeat(MAX_DIAGNOSTICS + 1)}room at (0,0) size 1mx1m`,
    );
    const { diagnostics, errors } = compile(src);
    expect(errors).toEqual([]);
    const expected = [
      "W_SETTING_REPEATED",
      ...Array(MAX_DIAGNOSTICS - 1).fill("W_BOOLEAN_NAME_DEPRECATED"),
      "W_DIAGNOSTIC_LIMIT",
    ];
    expect(diagnostics.map((d) => d.code)).toEqual(expected);
    expect(describePlan(src).diagnostics.map((d) => d.code)).toEqual(expected);
  });

  it("suggests an unambiguous name for a dotted local ending in a literal", () => {
    const src = plan("let axis.true = 1000 room at (0,0) size axis_true x 2000");
    const { diagnostics } = parse(src);
    expect(diagnostics).toMatchObject([
      { code: "E_DOTTED_DECL", hints: ['Use "axis_true" directly as a local name without dots.'] },
    ]);
    const fixed = src.replaceAll("axis.true", diagnostics[0]!.hints![0]!.split('"')[1]!);
    expect(compile(fixed).diagnostics).toEqual([]);
    expect(describePlan(fixed).rooms[0]?.bbox.w).toBe(1000);
  });

  it("skips boolean spellings before ranking component names and keeps the next usable hint", () => {
    for (const [word, typo, good] of [
      ["true", "tre", "trace"],
      ["false", "fals", "faults"],
    ] as const) {
      const src = plan(`component ${word}() {} component ${good}() { room at (0,0) size 1mx1m } ${typo}()`);
      const call = compile(src).diagnostics.find((d) => d.code === "E_UNKNOWN_COMPONENT")!;
      expect(call.hints).toEqual([`did you mean "${good}"?`]);
      const suggested = call.hints![0]!.split('"')[1]!;
      const fixed = src.replaceAll(`${word}()`, "flag()").replaceAll(`${typo}()`, `${suggested}()`);
      expect(compile(fixed).errors).toEqual([]);
      expect(describePlan(fixed).rooms).toHaveLength(1);
    }
  });

  it("suggests the room id true for right-of tru and places the room after applying the fix", () => {
    const src = plan("room id=true at (0,0) size 2mx3m\nroom id=b right-of tru size 1mx1m");
    const start = src.lastIndexOf("tru");
    const span = { start, end: start + 3 };
    const { diagnostics } = compile(src);
    expect(diagnostics).toMatchObject([
      {
        code: "E_LAYOUT_REF",
        span,
        hints: ["did you mean `true`?"],
        fixes: [{ edits: [{ span, newText: "true" }] }],
      },
    ]);
    const edit = diagnostics[0]!.fixes![0]!.edits[0]!;
    const fixed = src.slice(0, edit.span.start) + edit.newText + src.slice(edit.span.end);
    expect(compile(fixed).errors).toEqual([]);
    expect(describePlan(fixed).rooms[1]?.bbox.x).toBe(2000);
  });

  it("suggests true.right ahead of tree.right for a misspelt room datum", () => {
    const src = plan(
      "room id=true at (0,0) size 2mx3m\nroom id=tree at (5m,0) size 3mx3m\ncolumn at (tru.right,0) size 100x100",
    );
    const { diagnostics } = compile(src);
    expect(diagnostics).toMatchObject([{ code: "E_UNKNOWN_REF", hints: ['did you mean "true.right"?'] }]);
    const suggested = diagnostics[0]!.hints![0]!.split('"')[1]!;
    const fixed = src.replaceAll("tru.right", suggested);
    expect(compile(fixed).errors).toEqual([]);
    const column = resolve(parse(fixed).plan!).ir.elements.find((e) => e.kind === "column");
    expect(column?.at.x).toBe(2000);
  });

  it("suggests a plain local name inside a component and the edit works in both instances", () => {
    const src = plan(
      "component C(w) { let a.x=w room at (0,0) size x x 1000 }\nplace C(1500) as p at (0,0)\nplace C(2000) as q at (3000,0)",
    );
    const { diagnostics } = parse(src);
    const start = src.indexOf("a.x");
    expect(diagnostics).toMatchObject([
      {
        code: "E_DOTTED_DECL",
        span: { start, end: start + 3 },
        hints: ['Use "x" directly as a local name without dots.'],
      },
    ]);
    const { hints, span } = diagnostics[0]!;
    const fixed = src.slice(0, span!.start) + hints![0]!.split('"')[1]! + src.slice(span!.end);
    expect(compile(fixed).errors).toEqual([]);
    expect(describePlan(fixed).rooms.map((r) => r.bbox.w)).toEqual([1500, 2000]);
  });

  it("keeps a long dotted parameter's span without quoting an unusable partial name", () => {
    const bad = `a.${"w".repeat(60_000)}`;
    const src = plan(`component C(${bad}) {}`);
    const start = src.indexOf(bad);
    const { diagnostics } = parse(src);
    expect(diagnostics).toMatchObject([{ code: "E_DOTTED_DECL", span: { start, end: start + bad.length } }]);
    expect(JSON.stringify(diagnostics).length).toBeLessThan(1000);
    expect(diagnostics[0]?.hints).toEqual(["Use a short local name without dots."]);
    expect(parse(src.replaceAll(bad, "w")).diagnostics).toEqual([]);
  });

  it("allows a short import alias and a placed room reference", () => {
    const src = plan(
      'import "unit.arch": C as main\nplace main() as w at (0,0)\nroom id=b right-of w.r size 2000x3000',
    );
    expect(compile(src, { world }).diagnostics).toEqual([]);
    expect(describePlan(src, { world }).rooms).toMatchObject([{ id: "w.r" }, { id: "b", bbox: { x: 2000 } }]);
  });

  it.each([
    ["axis.3", "axis_3"],
    ["axis.20", "axis_20"],
    ["west.main", "main"],
  ])("recovers and recompiles with the actual suggestion for %s", (bad, good) => {
    const src = plan(`room id=${bad} at (0,0) size 3000x3000`);
    const { plan: ast, diagnostics } = parse(src);
    expect(diagnostics).toMatchObject([{ code: "E_DOTTED_DECL" }]);
    const { hints, span } = diagnostics[0]!;
    expect(hints).toEqual([`declare it as "${good}" and address it from outside as "<instance>.${good}"`]);
    expect(ast?.body[0]?.id).toBe(good);
    const name = hints![0]!.split('"')[1]!;
    const fixed = src.slice(0, span!.start) + name + src.slice(span!.end);
    expect(compile(fixed).diagnostics).toEqual([]);
    expect(describePlan(fixed).rooms[0]?.id).toBe(good);
  });

  it.each([
    "component c(w,w) { room at (0,0) size w x 1000 }\nplace c(1000,2000) as a at (0,0)",
    "let f(w,w) = w\nroom at (0,0) size f(1000,2000) x 1000",
  ])("rejects the second parameter even for equal arguments in %s", (body) => {
    for (const width of [1000, 2000]) {
      const src = plan(body.replace("1000,2000", `1000,${width}`));
      const start = src.indexOf(",w") + 1;
      expect(parse(src).diagnostics).toMatchObject([
        { code: "E_REDEF", message: expect.stringContaining('"w"'), span: { start, end: start + 1 } },
      ]);
      expect(compile(src).diagnostics.map((d) => d.code)).toContain("E_REDEF");
      expect(compile(src.replace("w,w", "w,v")).diagnostics).toEqual([]);
    }
  });

  it("allows nested zones and repeated placeholders in both lists", () => {
    const src = plan(
      "let f(_, _) = 2000\ncomponent c(_, _) {room at (0,0) size f(1,2) x 3000}\nzone west {zone main {c(1,2)}}",
    );
    expect(compile(src).errors).toEqual([]);
    expect(describePlan(src).rooms[0]?.bbox.w).toBe(2000);
  });

  it("bounds the repeated name in the message while spanning the whole token", () => {
    const name = "width" + "a".repeat(60000);
    const src = plan(`let f(${name}, ${name}) = 1`);
    const start = src.lastIndexOf(name);
    const { diagnostics } = parse(src);
    expect(diagnostics).toMatchObject([{ code: "E_REDEF", span: { start, end: start + name.length } }]);
    expect(diagnostics[0]!.message).toContain(name.slice(0, 48) + "…");
    expect(diagnostics[0]!.message.length).toBeLessThan(120);
  });

  it("each parameter list may shadow an outer let", () => {
    const src = plan("let w = 1\nlet f(w) = w\ncomponent c(w) {room at (0,0) size f(w) x 3000}\nc(2000)");
    expect(compile(src).diagnostics).toEqual([]);
    expect(describePlan(src).rooms[0]?.bbox.w).toBe(2000);
  });
});

it("lists all site fields for an empty block and accepts terrain alone (RM9.632)", () => {
  const errors = parse(plan("site {}")).diagnostics;
  expect(errors).toMatchObject([{ code: "E_SITE_NO_STREET" }]);
  for (const field of SITE_FIELDS) expect(errors[0]!.message).toContain(`\`${field}\``);
  expect(compile(plan("site {terrain {tri (0,0,0) (1,0,0) (0,1,0)}}")).errors).toEqual([]);
});
