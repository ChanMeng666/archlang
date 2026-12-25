/**
 * Parse hints (issue #370): three inputs that gave a bare `E_PARSE` now carry a `= help:` line.
 * Each hint fires only on the exact token it describes; the code, message and byte span are
 * unchanged, and no form is newly accepted.
 */

import { describe, expect, it } from "vitest";
import { compile } from "../src/index.js";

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
