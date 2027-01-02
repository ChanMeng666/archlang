/**
 * WS-F1 — the VS Code language server's handler layer (`src/handlers.ts`).
 *
 * These are the conversions the core deliberately does not do: source offsets ↔
 * LSP line/character positions, core results ↔ LSP payloads. The handlers are
 * dependency-injected, so every case here runs WITHOUT an LSP transport: most
 * drive the REAL core (vitest aliases `@chanmeng666/archlang` to `src/index.ts`),
 * and the few that must reach a branch the real core cannot produce drive a stub.
 *
 * Two things are pinned that nothing else pins:
 *   1. LSP positions are line/character, never source offsets, and `character`
 *      counts UTF-16 units — so a line with CJK text does not shift columns.
 *   2. A quickfix whose edits are measured in ANOTHER file is refused, mirroring
 *      the core `applyFixes` contract (AGENTS.md: "a diagnostic's span is not
 *      always in the file you compiled").
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as archlang from "@chanmeng666/archlang";
import { TextDocument } from "vscode-languageserver-textdocument";
import {
  CodeActionTriggerKind,
  CompletionItemKind,
  DiagnosticSeverity,
  TextEdit,
} from "vscode-languageserver-protocol";
// @ts-expect-error The site's .mjs helper has no type declarations.
import { slugify } from "../../../docs-site/link-rewrite.mjs";
import { codeDescription, offsetToPosition } from "../src/diagnostics.js";
import { COMPLETION_KIND, createHandlers, type CoreCodeAction, type CoreLsp } from "../src/handlers.js";

const { COMPLETION_KINDS } = archlang;
// The real core, uncast: `CoreLsp` is derived from its declarations, so this line is the type check.
const h = createHandlers(archlang);

/** Position of a source offset — the same conversion the editor would do. */
const pos = (text: string, offset: number) => offsetToPosition(text, offset);
/** Position just inside the first occurrence of `needle`. */
const atText = (text: string, needle: string, plus = 1) => pos(text, text.indexOf(needle) + plus);

const SRC = [
  'plan "T" {',
  "  units mm",
  "  let W = 4000",
  "  let H = 3000",
  "  let aream2(w, hh) = w * hh",
  "  component bed(x, y) {",
  "    furniture bed at (x, y) size 1500x2000",
  "  }",
  "  wall exterior thickness 200 { (0, 0) (W, 0) (W, 4000) close }",
  '  room id=main at (0, 0) size W x H label "Room"',
  "  let area = aream2(W, 3000)",
  "  bed(300, 300)",
  "}",
].join("\n");

/**
 * A `compile` stub that returns only `diagnostics`, the one field the adapter reads. The cast is
 * the stub's, not the seam's: a real `CompileResult` carries the SVG and more that no handler needs.
 */
const compileReturning = (diagnostics: unknown[]): CoreLsp["compile"] =>
  (() => ({ diagnostics })) as unknown as CoreLsp["compile"];

/** A minimal CoreLsp whose every member throws unless overridden. */
function stubCore(over: Partial<CoreLsp>): CoreLsp {
  const nope = (name: string) => () => {
    throw new Error(`stub core: ${name} not stubbed`);
  };
  return {
    ROOM_EDGES: archlang.ROOM_EDGES,
    COMPASS_DIRECTIONS: archlang.COMPASS_DIRECTIONS,
    compile: compileReturning([]),
    hover: nope("hover"),
    completion: nope("completion"),
    definition: nope("definition"),
    rename: nope("rename"),
    renameOutcome: nope("renameOutcome"),
    formatChecked: nope("formatChecked"),
    signatureHelp: nope("signatureHelp"),
    codeActions: nope("codeActions"),
    refactorActions: nope("refactorActions"),
    lint: nope("lint"),
    displayExpectationReason: nope("displayExpectationReason"),
    ...over,
  } as CoreLsp;
}

// ---------------------------------------------------------------- capabilities

describe("capabilities", () => {
  it("advertises exactly the providers the handlers implement", () => {
    const c = h.capabilities;
    expect(c.hoverProvider).toBe(true);
    expect(c.definitionProvider).toBe(true);
    expect(c.renameProvider).toBe(true);
    expect(c.documentFormattingProvider).toBe(true);
    expect(c.completionProvider?.triggerCharacters).toEqual([" "]);
    expect(c.signatureHelpProvider?.triggerCharacters).toEqual(["(", ","]);
    expect(c.codeActionProvider).toEqual({ codeActionKinds: ["quickfix", "refactor.rewrite"] });
  });
});

// ------------------------------------------------------------------ formatting

describe("formatting", () => {
  const lines = ['plan "房" {', "units mm", "} # 🏠"];

  it.each(["\n", "\r\n", "\r"])("replaces the whole document with line ending %j", (eol) => {
    const text = lines.join(eol);
    expect(h.formatting(text)).toEqual([
      {
        range: { start: { line: 0, character: 0 }, end: { line: 2, character: 6 } },
        newText: archlang.format(lines.join("\n")).split("\n").join(eol),
      },
    ]);
  });

  it.each(["\n", "\r\n", "\r"])("returns no edits for an already formatted document with line ending %j", (eol) => {
    expect(h.formatting(archlang.format(SRC).split("\n").join(eol))).toEqual([]);
  });

  it("leaves a CR-only document alone when the printer puts a literal CR inside a name", () => {
    const text = ['plan "A\\\rB" {', "room at (0,0) size 3000x3000", "}"].join("\r");
    expect(archlang.compile(text).errors).toEqual([]);
    const { formatted } = archlang.formatChecked(text);
    expect(formatted).toContain('"A\rB"');
    expect(archlang.compile(formatted).errors).toEqual([]);
    expect(h.formatting(text)).toEqual([]);
  });

  it.each(["\n", "\r\n", "\r"])("keeps comments and blank lines with %j and diagnoses the next line", (eol) => {
    const lines = [
      'plan "房" {',
      'room id=bay at (0,0) size 3000x3000 label "" # side',
      "",
      "# middle",
      "column at (800,800) size 200x200",
      "}",
      "# last",
    ];
    const text = lines.join(eol);
    const doc = TextDocument.create("file:///comments.arch", "arch", 1, text);
    const edits = h.formatting(doc);
    expect(edits).toHaveLength(1);
    const formatted = TextDocument.applyEdits(doc, edits);
    expect(formatted).toBe(
      [
        'plan "房" {',
        "  units mm",
        "",
        '  room id=bay at (0, 0) size 3000x3000 label ""  # side',
        "",
        "  # middle",
        "  column at (800, 800) size 200x200",
        "}",
        "# last",
        "",
      ].join(eol),
    );
    expect(h.formatting(formatted)).toEqual([]);
    const original = archlang.compile(text);
    expect(original.diagnostics).toEqual([]);
    expect(original.svg).not.toBe("");
    expect(archlang.compile(formatted).svg).toBe(original.svg);
    lines[4] = "  @";
    const broken = lines.join(eol);
    expect(h.formatting(broken)).toEqual([]);
    expect(h.diagnostics(broken, undefined, { lint: false })).toMatchObject([
      { code: "E_PARSE", range: { start: { line: 4, character: 2 }, end: { line: 4, character: 3 } } },
    ]);
  });

  it("keeps mixed breaks and gives inserted lines the preceding break", () => {
    const text = 'plan "中文" {\nroom at (0,0) size 2000x3000 label "" # 甲\r\ncolumn at (100,100) size 200x200\n}';
    const doc = TextDocument.create("file:///mixed.arch", "arch", 1, text);
    const formatted = TextDocument.applyEdits(doc, h.formatting(doc));
    expect(formatted).toBe(
      'plan "中文" {\n  units mm\n\n  room at (0, 0) size 2000x3000 label ""  # 甲\r\n  column at (100, 100) size 200x200\n}\n',
    );
    expect(archlang.compile(formatted).errors).toEqual([]);
    expect(archlang.compile(formatted).svg).toBe(archlang.compile(text).svg);
    expect(h.formatting(formatted)).toEqual([]);
  });

  it("converts the retained setting run to CRLF exactly once", () => {
    const text = [
      'plan "P" {',
      "component rotate(a) {column at (3000,3000) size 200x200}",
      "furniture bed at (1000,1000) size 1500x2000",
      "north up",
      "grid 50",
      "rotate(90)",
      "}",
    ].join("\r\n");
    const edits = h.formatting(text);
    expect(edits).toHaveLength(1);
    const formatted = edits[0]!.newText;
    expect(formatted).toContain("north up\r\n  grid 50\r\n  rotate(90)");
    expect(formatted.replaceAll("\r\n", "")).not.toMatch(/[\r\n]/);
    expect(h.formatting(formatted)).toEqual([]);
    const svg = archlang.compile(text).svg;
    expect(svg).not.toBe("");
    expect(archlang.compile(formatted).svg).toBe(svg);
  });

  it("reports a rejected reprint even when the input has no errors to show in Problems", () => {
    const text = [
      'plan "P" {',
      ...["r", "b", "show", "route", "ped"].map((id, i) => `room id=${id} at (${i * 2000},0) size 2000x3000`),
      "keep equal width r b show",
      "route ped",
      "}",
    ].join("\n");
    expect(h.diagnostics(text).filter((d) => d.severity === DiagnosticSeverity.Error)).toEqual([]);
    expect(() => h.formatting(text)).toThrow("Formatting would change how the plan is read");
  });

  it.each(["\n", "\r\n", "\r"])("leaves an incomplete document with line ending %j for diagnostics", (eol) => {
    const text = ['plan "P" {', "units mm"].join(eol);
    expect(h.formatting(text)).toEqual([]);
    expect(h.diagnostics(text).some((d) => d.severity === DiagnosticSeverity.Error)).toBe(true);
  });
});

// ---------------------------------------------------------------------- hover

describe("hover", () => {
  it("returns the UTF-16 range of the measured jamb past a non-ASCII title", () => {
    const text = 'plan "北🏠" { window on w at 600 from face end to jamb width 1200 }';
    const start = text.indexOf("jamb");
    const hov = h.hover(text, atText(text, "jamb"))!;
    expect(hov.contents).toMatchObject({ value: expect.stringContaining("near jamb") });
    expect(hov.range).toEqual({ start: { line: 0, character: start }, end: { line: 0, character: start + 4 } });
  });

  it("returns markdown contents and the range of the token under the cursor", () => {
    const hov = h.hover(SRC, atText(SRC, "room id=main"));
    expect(hov).not.toBeNull();
    expect(hov!.contents).toMatchObject({ kind: "markdown" });
    expect((hov!.contents as { value: string }).value).toContain("room");
    // The range is line/character, and slicing the source between those two
    // positions yields the hovered token.
    const r = hov!.range!;
    expect(r.start.line).toBe(9); // 0-based: the `room` line
    expect(SRC.split("\n")[r.start.line]!.slice(r.start.character, r.end.character)).toBe("room");
  });

  it("resolves an id reference to its declaration text", () => {
    const hov = h.hover(SRC, atText(SRC, "(W, 0)", 1));
    expect((hov!.contents as { value: string }).value).toContain("let W");
  });

  it("returns null where the core has nothing to say", () => {
    // Inside the string literal of the plan name — no symbol, no keyword.
    expect(h.hover(SRC, pos(SRC, SRC.indexOf('"T"') + 1))).toBeNull();
  });

  it("omits `range` when the core reports no span", () => {
    const stub = createHandlers(stubCore({ hover: () => ({ contents: "no span" }) }));
    expect(stub.hover("x", { line: 0, character: 0 })!.range).toBeUndefined();
  });
});

// ----------------------------------------------------------------- definition

describe("definition", () => {
  it("points a reference at its binding, in the requested document", () => {
    const def = h.definition(SRC, "file:///p.arch", atText(SRC, "(W, 0)", 1));
    expect(def).not.toBeNull();
    const loc = def as { uri: string; range: { start: { line: number; character: number } } };
    expect(loc.uri).toBe("file:///p.arch");
    // `let W = 4000` is the 3rd line (0-based 2); the name starts at column 6.
    expect(loc.range.start).toEqual({ line: 2, character: 6 });
  });

  it("resolves the same binding from several call sites to ONE location", () => {
    const uri = "file:///p.arch";
    const sites: [string, number][] = [
      ["(W, 0)", 1],
      ["(W, 4000)", 1],
      ["aream2(W, 3000)", "aream2(".length + 1], // the W ARGUMENT, not the callee
    ];
    const from = sites.map(([needle, plus]) => h.definition(SRC, uri, atText(SRC, needle, plus)) as { range: unknown });
    expect(from.every((d) => d !== null)).toBe(true);
    for (const d of from) expect(d.range).toEqual(from[0]!.range);
  });

  it("returns null off any identifier", () => {
    expect(h.definition(SRC, "file:///p.arch", pos(SRC, 0))).toBeNull(); // the `plan` keyword
  });
});

// --------------------------------------------------------------------- rename

describe("rename", () => {
  const uri = "file:///p.arch";

  it.each(["\n", "\r\n", "\r"])("applies a rename across %j, including interpolation", (eol) => {
    const plan = (name: string) =>
      [`plan "户型🧭" { let ${name} = 3000`, `room at (0,0) size ${name} x 3000 label "宽🏠 {${name}}"`, "}"].join(eol);
    const src = plan("w");
    const doc = TextDocument.create(uri, "arch", 1, src);
    const declaration = { start: { line: 0, character: 18 }, end: { line: 0, character: 19 } };
    const use = { line: 1, character: 19 };
    expect(h.definition(doc, uri, use)).toEqual({ uri, range: declaration });
    expect(h.hover(doc, use)?.range).toEqual({ start: use, end: { line: 1, character: 20 } });
    const edits = h.rename(doc, uri, declaration.start, "side")!.changes![uri]!;
    expect(edits).toHaveLength(3);
    const fixed = TextDocument.applyEdits(doc, edits);
    expect(fixed).toBe(plan("side"));
    expect(archlang.compile(fixed).diagnostics).toEqual([]);
  });

  it("renames an opening at the referenced jamb after a UTF-16 title", () => {
    const source = (name: string) =>
      `plan "北🏠" { wall id=w exterior thickness 200 { (0,0) (5000,0) } door id=${name} on w at 1350 width 800 window on w at 400 from ${name}.end to jamb width 1200 }`;
    const text = source("entry");
    const doc = TextDocument.create(uri, "arch", 1, text);
    const at = text.indexOf("entry.end");
    const start = text.indexOf("entry on");
    expect(h.definition(doc, uri, pos(text, at))).toEqual({
      uri,
      range: { start: pos(text, start), end: pos(text, start + 5) },
    });
    const edits = h.rename(doc, uri, pos(text, at), "front")!.changes![uri]!;
    expect(TextDocument.applyEdits(doc, edits)).toBe(source("front"));
    expect(archlang.compile(source("front")).errors).toEqual([]);
  });

  it("returns a WorkspaceEdit keyed by the document uri, one TextEdit per use", () => {
    const edit = h.rename(SRC, uri, pos(SRC, SRC.indexOf("let W = ") + 4), "WIDTH");
    expect(edit).not.toBeNull();
    const edits = edit!.changes![uri]!;
    // decl + (W,0) + (W,4000) + `size W` + the W in aream2(W, 3000)
    expect(edits).toHaveLength(5);
    for (const e of edits) {
      expect(e.newText).toBe("WIDTH");
      const line = SRC.split("\n")[e.range.start.line]!;
      expect(line.slice(e.range.start.character, e.range.end.character)).toBe("W");
    }
  });

  it("COLLISION: renaming onto an existing name touches only the renamed symbol", () => {
    // `H` is already bound. Renaming `W` → `H` is a legal edit request; the server
    // must not silently merge the two symbols by also rewriting H's occurrences.
    const edits = h.rename(SRC, uri, pos(SRC, SRC.indexOf("let W = ") + 4), "H")!.changes![uri]!;
    const lines = SRC.split("\n");
    for (const e of edits) {
      expect(lines[e.range.start.line]!.slice(e.range.start.character, e.range.end.character)).toBe("W");
    }
    // …and none of them is the `let H = 3000` declaration.
    expect(edits.some((e) => e.range.start.line === 3)).toBe(false);
  });

  it("returns null (no edit) when the cursor is not on a renameable symbol", () => {
    expect(h.rename(SRC, uri, pos(SRC, 0), "X")).toBeNull(); // the `plan` keyword
    expect(h.rename(SRC, uri, pos(SRC, 0), "if")).toBeNull();
  });

  it("explains why an unfinished component call blocks a shared rename", () => {
    const text = `plan "P" {
  component c() { room at (0,0) size n x 3000 }
  level 1 { let n=4000 c() }
  level 2 { let n=5000 c( }
}`;
    for (const offset of [text.indexOf("n=4000"), text.indexOf("n=5000")])
      expect(() => h.rename(text, uri, pos(text, offset), "v")).toThrow(
        'Not renamed: an incomplete component call may also read "n".',
      );
  });

  it.each(["if", "my width"])("a new name that cannot be one (%j) is refused with the reason (RM9.560)", (name) => {
    expect(() => h.rename(SRC, uri, pos(SRC, SRC.indexOf("let W = ") + 5), name)).toThrow(
      `"${name}" cannot be a name here`,
    );
  });

  // A room id after CJK text, on its own line and on the lines before: the ranges are UTF-16
  // columns, and a refusal reaches the editor as the error it shows (RM9.53).
  const IDS = [
    'plan "户型" {',
    "  units mm",
    '  room id=hall at (0,0) size 4000x3000 label "门厅 hall"',
    '  room id=den at (4000,0) size 3000x3000 label "书房"',
    '  furniture id=f1 sofa at (500,500) size 1800x800 label "沙发" in hall',
    "}",
  ].join("\n");
  const use = IDS.lastIndexOf("in hall") + 4;

  it("renames a room id with its reference, in UTF-16 columns after CJK text", () => {
    const edits = h.rename(IDS, uri, pos(IDS, use), "lobby")!.changes![uri]!;
    const lines = IDS.split("\n");
    const col = lines[4]!.indexOf("in hall") + 3;
    expect(edits.map((e) => [e.range.start.line, e.range.start.character, e.range.end.character])).toEqual([
      [2, 10, 14],
      [4, col, col + 4],
    ]);
    // The label's own "hall" is not a reference, so it is not among the two.
    expect(edits.every((e) => e.newText === "lobby")).toBe(true);
    const def = h.definition(IDS, uri, pos(IDS, use)) as { range: unknown };
    expect(def.range).toEqual({ start: { line: 2, character: 10 }, end: { line: 2, character: 14 } });
  });

  it("a refused id rename reaches the editor with the core's reason", () => {
    expect(() => h.rename(IDS, uri, pos(IDS, IDS.indexOf("id=hall") + 4), "den")).toThrow(
      'Not renamed: "den" is already declared in the same scope.',
    );
    expect(() => h.rename(IDS, uri, pos(IDS, IDS.indexOf("id=f1") + 4), "f2")).toThrow(
      "Not renamed: only the id of a room, of a wall or of an opening that another is measured from can be renamed, and this is the id of a `furniture`.",
    );
  });
});

// ----------------------------------------------------------------- completion

describe("completion", () => {
  it("maps EVERY core completion kind — the map is total", () => {
    // The core's own list of kinds is the oracle: a kind added there with no icon
    // here fails this case instead of silently falling back to a Text icon.
    expect(Object.keys(COMPLETION_KIND).sort()).toEqual([...COMPLETION_KINDS].sort());
    for (const kind of COMPLETION_KINDS) expect(COMPLETION_KIND[kind]).toBeTypeOf("number");
  });

  it("translates each core kind to its distinct LSP icon", () => {
    const stub = createHandlers(
      stubCore({ completion: () => COMPLETION_KINDS.map((kind) => ({ label: kind, kind })) as never }),
    );
    const items = stub.completion("x", { line: 0, character: 0 });
    expect(items.map((i) => i.kind)).toEqual([
      CompletionItemKind.Keyword,
      CompletionItemKind.Class,
      CompletionItemKind.Variable,
      CompletionItemKind.Function,
      CompletionItemKind.Module,
      CompletionItemKind.EnumMember,
    ]);
    // Nothing fell through to the Text fallback.
    expect(items.some((i) => i.kind === CompletionItemKind.Text)).toBe(false);
  });

  it("offers in-scope symbols at an offset, carrying detail/documentation", () => {
    const items = h.completion(SRC, pos(SRC, SRC.indexOf("  bed(300, 300)") + 2));
    expect(items.length).toBeGreaterThan(0);
    const w = items.find((i) => i.label === "W");
    expect(w?.kind).toBe(CompletionItemKind.Variable);
    const comp = items.find((i) => i.label === "bed");
    expect(comp?.kind).toBe(CompletionItemKind.Module);
    expect(items.find((i) => i.label === "room")?.kind).toBe(CompletionItemKind.Class);
  });

  it("offers earlier lets and recursive functions, never a later let or a value being initialized", () => {
    const src = `plan "家" {
      let width = 4000
      let usable = width - 100
      let twice(n) = n * 2
      let deeper = twice(usable)
    }`;
    const labels = (needle: string) => h.completion(src, atText(src, needle)).map((i) => i.label);
    const before = labels("width -");
    expect(before).toContain("width");
    expect(before).not.toContain("usable");
    expect(before).not.toContain("twice");
    expect(before).not.toContain("deeper");
    expect(labels("n *")).toEqual(expect.arrayContaining(["usable", "twice", "n"]));
    expect(labels("twice(usable)")).toEqual(expect.arrayContaining(["usable", "twice"]));
  });

  it("keeps the outer name visible up to a shadowing let on the upper storey", () => {
    const src = `plan "Floors" {
      level 0 { let lower = 1 }
      level 1 {
        let span = 2000
        for i in 0..1 {
          let span = span + i
          let inset = 100
          column at (span,inset) size 100x100
        }
      }
    }`;
    const labels = (needle: string) => h.completion(src, atText(src, needle)).map((i) => i.label);
    const inside = labels("span +");
    expect(inside).toEqual(expect.arrayContaining(["span", "i"]));
    expect(inside).not.toContain("lower");
    expect(inside).not.toContain("inset");
    expect(labels("span,inset")).toContain("inset");
  });

  it("accepts a complete zone fill after a label and preserves a colour already present", () => {
    for (const tail of ["", ' "#ABC123"']) {
      const text = `plan "P" { zone west "西" fill${tail} { outdoor lawn at (0,0) size 1000x1000 } }`;
      const doc = TextDocument.create("file:///zones.arch", "arch", 1, text);
      const { fixed } = accept(doc, text.indexOf(" fi") + 3, "fill");
      expect(fixed).toContain(`"西" fill${tail || ' "#b9d9fa"'} {`);
    }
  });

  it("supplies the full insert text when there is no partial word", () => {
    const text = 'plan "P" { zone west  { outdoor paving at (0,0) size 1000x1000 } }';
    const at = text.indexOf("  {") + 1;
    const item = h.completion(text, pos(text, at)).find((c) => c.label === "fill");
    expect(item?.insertText).toBe('fill "#b9d9fa"');
    expect(archlang.compile(text.slice(0, at) + item!.insertText + text.slice(at)).diagnostics).toEqual([]);
  });

  function accept(doc: TextDocument, at: number, label: string) {
    const caret = doc.positionAt(at);
    const edit = h.completion(doc, caret).find((i) => i.label === label)?.textEdit;
    if (!TextEdit.is(edit)) throw new Error(`Expected a text edit for ${label}`);
    expect(doc.offsetAt(edit.range.start)).toBeLessThanOrEqual(at);
    expect(doc.offsetAt(edit.range.end)).toBeGreaterThanOrEqual(at);
    const fixed = TextDocument.applyEdits(doc, [edit]);
    expect(archlang.compile(fixed).diagnostics).toEqual([]);
    return { fixed, edit };
  }

  it.each(["furniture chair against bay.top size 400x400", "door on bay.top at center width 800"])(
    "keeps the edge of %s on both sides of the dot",
    (clause) => {
      const text = [
        'plan "P" {',
        "room id=bay at (0,0) size 3000x3000",
        "wall id=n exterior thickness 200 { (0,0) (3000,0) }",
        clause,
        "}",
      ].join("\n");
      const doc = TextDocument.create("file:///edges.arch", "arch", 1, text);
      const start = text.indexOf("bay.top");
      for (const delta of [2, 3, 4, 5, 7]) {
        const { fixed, edit } = accept(doc, start + delta, "bay");
        expect(fixed).toBe(text);
        if (delta <= 3) expect(doc.getText(edit.range)).toBe("bay");
      }
      const spaced = text.replace("bay.top", `${" ".repeat(250)}bay.top`);
      const typo = TextDocument.create(doc.uri, "arch", 2, spaced.replace("bay.top", "bax.top"));
      expect(accept(typo, spaced.indexOf("bay.top") + 2, "bay").fixed).toBe(spaced);
      if (clause.startsWith("door")) expect(accept(doc, start + 2, "n").fixed).toBe(text.replace("bay.top", "n"));
    },
  );

  it.each(["furniture bed against", "door on"])("preserves the edge after a comment following %s", (lead) => {
    for (const eol of ["\n", "\r\n", "\r"]) {
      const text = [
        'plan "P" {',
        "room id=a at (0,0) size 3000x3000",
        "wall id=n exterior thickness 200 { (0,0) (3000,0) }",
        lead + " # west side",
        "  # another comment",
        "  a.top" + (lead === "door on" ? " at center width 800" : ""),
        "}",
      ].join(eol);
      const doc = TextDocument.create("file:///edge.arch", "arch", 1, text);
      for (const delta of [0, 2, 5]) expect(accept(doc, text.indexOf("a.top") + delta, "a").fixed).toBe(text);
    }
  });

  it("distinguishes a hash in a quoted label from an edge selector written in a comment", () => {
    const head = [
      'plan "P" {',
      "room id=a at (0,0) size 3000x3000",
      'room id=b right-of a size 3000x3000 label "#1"',
      "walls from rooms exterior 200 partition 100",
    ].join("\n");
    const pair = head + "\ndoor between a and # on\n  b.top at center width 900\n}";
    const doc = TextDocument.create("file:///pair.arch", "arch", 1, pair);
    expect(accept(doc, pair.indexOf("b.top"), "b").fixed).toBe(pair.replace("b.top", "b"));
    const fixture =
      head + '\nfurniture bed at (0,0) label "# bed" furniture chair against # west\n a.top size 400x400\n}';
    const second = TextDocument.create("file:///quoted.arch", "arch", 1, fixture);
    expect(accept(second, fixture.indexOf("a.top"), "a").fixed).toBe(fixture);
  });

  it.each(["furniture chair against", "door on"])("drops a stale non-edge after %s", (lead) => {
    const tail = lead === "door on" ? "at center width 800" : "size 400x400";
    const plan = (ref: string) =>
      [
        'plan "P" {',
        "room id=bay at (0,0) size 3000x3000",
        "wall id=n exterior thickness 200 { (0,0) (3000,0) }",
        [lead, ref, tail].join(" "),
        "}",
      ].join("\n");
    for (const stale of ["old", "topper", "cx", "landing", "x".repeat(60_000)]) {
      const ref = "bax." + stale;
      const text = plan(ref);
      const doc = TextDocument.create("file:///edges.arch", "arch", 1, text);
      const start = text.indexOf(ref);
      for (const delta of [2, 3, 4, ref.length]) {
        const caret = doc.positionAt(start + delta);
        const edit = h.completion(doc, caret).find((i) => i.label === "bay")?.textEdit;
        if (!TextEdit.is(edit)) throw new Error("Expected a room edit");
        expect(doc.getText(edit.range)).toBe(ref);
        const fixed = TextDocument.applyEdits(doc, [edit]);
        expect(fixed).toBe(plan("bay"));
        // The user still chooses the side. The completion must not invent one.
        const next = fixed.slice(0, start + 3) + ".top" + fixed.slice(start + 3);
        expect(archlang.compile(next).diagnostics).toEqual([]);
      }
    }
  });

  it("retains the four edges and their compass aliases on an upper storey", () => {
    for (const side of ["left", "right", "top", "bottom", "west", "east", "north", "south"]) {
      const text = [
        'plan "P" {',
        "level 1 { room id=bay at (0,0) size 2000x2000 }",
        "level 2 { room id=bay at (0,0) size 3000x3000",
        "furniture chair against bax." + side + " size 400x400",
        "} }",
      ].join("\r");
      const doc = TextDocument.create("file:///edges.arch", "arch", 1, text);
      for (const delta of [2, 5])
        expect(accept(doc, text.indexOf("bax.") + delta, "bay").fixed).toBe(text.replace("bax.", "bay."));
    }
  });

  it.each(["\n", "\r\n", "\r"])("ends the reference slot and counts lines for rename with %j", (eol) => {
    const head = ['plan "P" {', "room id=bay at (0,0) size 3000x3000"];
    const partial = [...head, "furniture chair against", "  "].join(eol);
    expect(h.completion(partial, { line: 3, character: 2 }).some((item) => item.label === "bay")).toBe(false);
    const wrapped = partial + "bax.top size 400x400" + eol + "}";
    const doc = TextDocument.create("file:///wrapped.arch", "arch", 1, wrapped);
    for (const delta of [0, 3, 4, 7]) {
      const { fixed } = accept(doc, partial.length + delta, "bay");
      expect(fixed).toBe(wrapped.replace("bax.top", "bay.top"));
      expect(archlang.compile(fixed).errors).toEqual([]);
    }
    const text = [...head, "if false { furniture chair against bay.top size 400x400 }", "}"].join(eol);
    expect(() => h.rename(text, "file:///edges.arch", pos(text, text.indexOf("bay")), "alcove")).toThrow(
      '"bay" is written on line 3',
    );
  });

  it("still replaces an entire dotted expression inside an interpolation", () => {
    const text = 'plan "P" { let n = 1 room at (0,0) size 3000x3000 label "{bay.left}" }';
    const doc = TextDocument.create("file:///label.arch", "arch", 1, text);
    expect(accept(doc, text.indexOf("bay.left") + 2, "n").fixed).toBe(text.replace("bay.left", "n"));
  });

  it("accepts the whole landing name on a turning stair", () => {
    const text = `plan "X" {
      height 2350
      wall id=n exterior thickness 300 { (7000,150) (11000,150) }
      room id=r at (7000,300) size 4000x6000
      stair id=s1 dir up width 1000 {
        flight at (8300,2000) size 1000x1300
        landing at (8300,300) size 2260x1700
        flight at (9560,2000) size 1000x1560
      }
      door id=front at (9430,150) width 1010 wall n on s1.l swing inward
    }`;
    const doc = TextDocument.create("file:///stair.arch", "arch", 1, text);
    expect(accept(doc, text.indexOf("s1.l") + 4, "s1.landing").fixed).toBe(text.replace("s1.l", "s1.landing"));
  });

  it("an accepted item replaces the whole dotted name typed (RM9.561)", () => {
    const stair = "stair id=s1 at (0,0) size 1000x3000 dir up\n  landing at (0,0) size 1000x1000";
    const src = `plan "X" {\n  ${stair}\n  door id=d at (0,0) width 900 on s1.l\n}`;
    const caret = pos(src, src.indexOf("on s1.l") + "on s1.l".length);
    const items = h.completion(src, caret);
    // The editor's own word ends at the dot: with no range it wrote `on s1.s1.landing`.
    expect(items.map((i) => i.textEdit)).toEqual([
      { range: { start: { line: caret.line, character: caret.character - 4 }, end: caret }, newText: "s1.landing" },
    ]);
  });

  it("only a dotted name gets a range, and it covers both sides of the caret (RM9.561)", () => {
    const stair = "stair id=s1 at (0,0) size 1000x3000 dir up\n  landing at (0,0) size 1000x1000";
    const doc = (tail: string): string =>
      `plan "X" {\n  let width = 3000\n  let W = 9000\n  ${stair}\n  room at (0,0) size ${tail}\n}`;
    /** The item offered at the `|`, and the line with it accepted (null: the editor's own word). */
    const accept = (tail: string, label: string): string | null => {
      const text = doc(tail.replaceAll("|", ""));
      const items = h.completion(text, pos(text, doc(tail).indexOf("|")));
      const item = items.find((i) => i.label === label);
      expect(item, `${label} at ${tail}`).toBeDefined();
      if (!item!.textEdit) return null;
      const { range } = item!.textEdit as {
        range: { start: { line: number; character: number }; end: { character: number } };
      };
      const line = text.split("\n")[range.start.line]!;
      return `${line.slice(0, range.start.character)}${label}${line.slice(range.end.character)}`.trim();
    };
    for (const tail of ["W-wi| x 3000", "wi|dth x 3000", "| x 3000", "W-|width x 3000", "0..wi|"])
      expect(accept(tail, "width"), tail).toBeNull();
    const door = (at: string): string => `3000x3000\n  door id=d at (0,0) width 900 on ${at}`;
    for (const at of ["s1.l|", "s1.|", "s1.l|anding", "s1|.landing", "s|1.landing", "s1.landing|"])
      expect(accept(door(at), "s1.landing"), at).toBe("door id=d at (0,0) width 900 on s1.landing");
    // Only so much of a line is read: a word that goes on past it is left to the editor.
    const long = "s".repeat(400);
    expect(accept(`${long}.wi| x 3000`, "width")).toBeNull();
  });

  it("nothing in a comment or a label's own words, though a space asks for it (RM9.561)", () => {
    const src = 'plan "X" {\n  # a room \n  room at (0,0) size 3000x3000 label "the \n}';
    expect(h.completion(src, atText(src, "# a room ", "# a room ".length))).toEqual([]);
    expect(h.completion(src, atText(src, '"the ', '"the '.length))).toEqual([]);
  });

  // G.7 — the core's category-slot completion, seen through the adapter. Both directions are
  // asserted on the SAME source and the SAME handler, because the failure this guards against
  // is the whole vocabulary being offered everywhere, which a presence-only case would pass.
  it("offers the fixture vocabulary in a `furniture` statement's category slot", () => {
    const items = h.completion(SRC, atText(SRC, "furniture bed", "furniture ".length));
    for (const word of ["bathtub", "wardrobe", "range_hood", "tub"]) {
      expect(items.map((i) => i.label)).toContain(word);
    }
    // One icon for the whole slot, and it is not the Text fallback.
    expect(new Set(items.map((i) => i.kind))).toEqual(new Set([CompletionItemKind.EnumMember]));
    // The core's `detail`/`doc` survive the conversion — `documentation`, not `doc`.
    const tub = items.find((i) => i.label === "tub")!;
    expect(tub.detail).toContain("bathtub");
    expect(String(tub.documentation)).toContain("another name for");
  });

  it("replaces a refused allow kind with a furniture kind and keeps the following limit", () => {
    const src = 'plan "家" { furniture bed at (0,0) size 900x1900 clear right 750 allow wall within 600 }';
    const doc = TextDocument.create("file:///bed.arch", "arch", 1, src);
    const at = src.indexOf("wall") + 2;
    const items = h.completion(doc, doc.positionAt(at));
    expect(new Set(items.map((i) => i.kind))).toEqual(new Set([CompletionItemKind.EnumMember]));
    for (const word of ["wall", "column", "door", "any", "mirror"])
      expect(items.map((i) => i.label)).not.toContain(word);
    expect(accept(doc, at, "bedside_table").fixed).toBe(src.replace("wall", "bedside_table"));
  });

  it("inserts a kind immediately before within without consuming the limit", () => {
    const src = 'plan "P" { furniture bed at (0,0) size 900x1900 clear right 750 allow within 600 }';
    const doc = TextDocument.create("file:///bed.arch", "arch", 1, src);
    const { fixed, edit } = accept(doc, src.indexOf("within"), "bedside_table");
    expect(edit.range.start).toEqual(edit.range.end);
    expect(fixed).toBe(src.replace("within", "bedside_table within"));
  });

  it("keeps the fixture vocabulary OUT of a plan-scope completion", () => {
    const items = h.completion(SRC, pos(SRC, SRC.indexOf("  bed(300, 300)") + 2));
    for (const word of ["bathtub", "wardrobe", "range_hood", "tub"]) {
      expect(items.map((i) => i.label)).not.toContain(word);
    }
    expect(items.some((i) => i.kind === CompletionItemKind.EnumMember)).toBe(false);
  });
});

// -------------------------------------------------------------- signatureHelp

describe("signatureHelp", () => {
  it("describes the enclosing call and the active parameter", () => {
    const call = SRC.indexOf("aream2(W, 3000)");
    const sig = h.signatureHelp(SRC, pos(SRC, call + "aream2(".length));
    expect(sig).not.toBeNull();
    expect(sig!.signatures).toHaveLength(1);
    expect(sig!.signatures[0]!.label).toContain("aream2");
    expect(sig!.signatures[0]!.parameters!.map((p) => p.label)).toEqual(["w", "hh"]);
    expect(sig!.activeSignature).toBe(0);
    expect(sig!.activeParameter).toBe(0);
  });

  it("advances activeParameter past a comma", () => {
    const call = SRC.indexOf("aream2(W, 3000)");
    const sig = h.signatureHelp(SRC, pos(SRC, call + "aream2(W, ".length));
    expect(sig!.activeParameter).toBe(1);
  });

  it("returns null outside any call", () => {
    expect(h.signatureHelp(SRC, pos(SRC, SRC.indexOf("units mm")))).toBeNull();
  });
});

// ------------------------------------------------------------------ codeAction

const QUICKFIX_SRC = [
  'plan "P" {',
  "  units mm",
  "  grid 50",
  "  wall id=w1 exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }",
  '  room id=r at (0,0) size 5000x4000 label "Room"',
  "  door id=d at (2500,9000) width 900 wall w1",
  "}",
].join("\n");

describe("published diagnostic metadata (AF19)", () => {
  const uri = "file:///p.arch";
  const linked = createHandlers(archlang, { publishDiagnostics: { codeDescriptionSupport: true } });

  it("links every error and warning heading to its VitePress anchor", () => {
    const catalog = readFileSync(new URL("../../../docs/error-codes.md", import.meta.url), "utf8");
    const codes = [...catalog.matchAll(/^## (.+)$/gm)].map((match) => match[1]!);
    expect(codes.length).toBeGreaterThanOrEqual(335);
    expect(new Set(codes).size).toBe(codes.length);
    for (const code of codes) {
      expect(codeDescription(code, { codeDescriptionSupport: true }), code).toEqual({
        href: `https://archlang.uk/errors#${slugify(code)}`,
      });
    }
  });

  it("links the published code and the quick fix to the same heading, independently of data", () => {
    const door = linked.diagnostics(QUICKFIX_SRC, uri).find((d) => d.code === "W_DOOR_OFF_WALL")!;
    const link = { href: "https://archlang.uk/errors#w-door-off-wall" };
    expect(door.codeDescription).toEqual(link);
    expect(door.data).toBeUndefined();
    expect(linked.codeAction(QUICKFIX_SRC, uri, door.range)[0]!.diagnostics![0]!.codeDescription).toEqual(link);
    const unknown = createHandlers(stubCore({ compile: compileReturning([{ code: "E_BAD#fragment" }, {}]) }), {
      publishDiagnostics: { codeDescriptionSupport: true },
    });
    expect(unknown.diagnostics("x", uri, { lint: false }).map((d) => d.codeDescription)).toEqual([
      undefined,
      undefined,
    ]);
  });

  it.each([900, 850])("carries an applicable door edit in original UTF-16 offsets (width %i)", (width) => {
    const text = QUICKFIX_SRC.replace('"P"', '"客厅🏠"')
      .replace("width 900", `width ${width}`)
      .replaceAll("\n", "\r\n");
    const dataOnly = createHandlers(archlang, { publishDiagnostics: { dataSupport: true } });
    const door = dataOnly.diagnostics(text, uri).find((d) => d.code === "W_DOOR_OFF_WALL")!;
    const start = text.indexOf("door id=d");
    const end = text.indexOf("\r\n", start);
    expect(door.codeDescription).toBeUndefined();
    expect(door.data).toMatchObject({
      fixes: [
        {
          applicability: "machine-applicable",
          fixId: "door-off-wall",
          edits: [{ span: { start, end }, newText: `door id=d on w1 at 63.889% width ${width}` }],
        },
      ],
    });
    const { span, newText } = door.data!.fixes[0]!.edits[0]!;
    const fixed = text.slice(0, span.start) + newText + text.slice(span.end);
    expect(archlang.compile(fixed).diagnostics).toEqual([]);
    expect(h.diagnostics(text, uri).find((d) => d.code === "W_DOOR_OFF_WALL")!.data).toBeUndefined();
  });

  it("publishes lint edits only where lint offers them, including shared source statements", () => {
    const client = createHandlers(archlang, { publishDiagnostics: { dataSupport: true } });
    const single = 'plan "WC" { room id=r at (0,0) size 4000x3000 label "Powder" }';
    const alias = (text: string) => client.diagnostics(text, uri).find((d) => d.code === "W_ALIAS_MATCH")!;
    expect(alias(single).data?.fixes[0]?.edits).toEqual([{ span: { start: 60, end: 60 }, newText: " uses wc" }]);
    expect(client.diagnostics(single, uri, { lint: false })).toEqual([]);
    // Only one of two rooms needs the clause. The shared statement has no safe edit.
    const loop = `plan "L" {
      let n = ["Powder","Kitchen"]
      for i in 0..2 { room at (i*4000,0) size 3000x3000 label "{n[i]}" }
    }`;
    const twice = `plan "C" {
      component C(x,n) { room at (x,0) size 3000x3000 label "{n}" }
      C(0,"Powder")
      C(4000,"Kitchen")
    }`;
    expect(alias(loop).data).toBeUndefined();
    expect(alias(twice).data).toBeUndefined();
  });

  const edit = { span: { start: 0, end: 1 }, newText: "y" };
  const fix = { title: "rename", applicability: "maybe-incorrect", edits: [edit] };
  const publish = (...diagnostics: unknown[]) =>
    createHandlers(stubCore({ compile: compileReturning(diagnostics) }), {
      publishDiagnostics: { dataSupport: true },
    }).diagnostics("x", uri, { lint: false });

  it("withholds the entire set for a foreign diagnostic, foreign alternative or out-of-bounds edit", () => {
    const data = publish(
      { file: "lib.arch", fixes: [fix] },
      { fixes: [fix, { ...fix, file: "lib.arch" }] },
      { fixes: [{ ...fix, edits: [edit, { ...edit, span: { start: 0, end: 2 } }] }] },
      { fixes: [fix] },
    ).map((d) => d.data);
    expect(data).toEqual([undefined, undefined, undefined, { fixes: [fix] }]);
  });

  it("charges only accepted groups, even when the last alternative is rejected", () => {
    const ten = { fixes: [{ ...fix, edits: [{ ...edit, newText: "0123456789" }] }] };
    const huge = { fixes: [{ ...fix, edits: [{ ...edit, newText: "x".repeat(32_769) }] }] };
    expect(publish(huge, ten).map((d) => d.data)).toEqual([undefined, ten]);

    const allItems = { fixes: [{ ...fix, edits: Array(1023).fill(edit) }] };
    const allText = { fixes: [{ ...fix, title: "x".repeat(32_767) }] };
    for (const last of [
      { ...fix, edits: Array(1022).fill(edit) },
      { ...fix, fixId: "x".repeat(32_768) },
      { ...fix, file: "elsewhere.arch" },
      { ...fix, edits: [edit, { ...edit, span: { start: 0, end: 2 } }] },
    ]) {
      const rejected = { fixes: [fix, last] };
      expect(publish(rejected, allItems).map((d) => d.data)).toEqual([undefined, allItems]);
      expect(publish(rejected, allText).map((d) => d.data)).toEqual([undefined, allText]);
    }
  });

  it("limits alternatives, edits and text across one publication without truncating an edit", () => {
    const small = { fixes: [fix] };
    const full = { fixes: [{ ...fix, edits: Array(1023).fill(edit) }] };
    const first = publish(full, small);
    expect(first[0]!.data).toEqual(full);
    expect(first[1]!.data).toBeUndefined();
    expect(publish(small, full)[1]!.data).toBeUndefined();
    const exact = { fixes: [{ ...fix, edits: [{ ...edit, newText: "家".repeat(32_768 - fix.title.length) }] }] };
    expect(publish(exact)[0]!.data).toEqual(exact);
    expect(publish(small, exact)[1]!.data).toBeUndefined();
    const large = { fixes: [{ ...fix, edits: [{ ...edit, newText: "家".repeat(60_000) }] }] };
    expect(publish(large)[0]!.data).toBeUndefined();
  });
});

describe("codeAction", () => {
  const uri = "file:///p.arch";
  it.each(["Guest use", "Gue\u202est\u2069 \u0000\u001buse"])(
    "keeps the safe reason on a hint without any quick fix (case %#)",
    (reason) => {
      const text = `plan "P" { expect W_ALIAS_MATCH reason "${reason}" room at (0,0) size 3000x3000 label "Powder" }`;
      const doc = TextDocument.create(uri, "arch", 1, text);
      const client = createHandlers(archlang, { publishDiagnostics: { dataSupport: true } });
      const warnings = client.diagnostics(doc, uri);
      const marker = warnings.find((d) => d.code === "W_ALIAS_MATCH")!;
      expect(marker.severity).toBe(DiagnosticSeverity.Hint);
      expect(marker).not.toHaveProperty("data");
      expect(marker.message).toContain("Expected (Guest use)");
      expect(h.hover(doc, atText(text, "room at"))?.contents).toMatchObject({ value: expect.stringContaining("room") });
      expect(h.hover(doc, atText(text, reason))).toBeNull();
      expect(warnings.filter((d) => d.message.includes("Expected ("))).toHaveLength(1);
      expect(client.codeAction(doc, uri, marker.range, ["quickfix"], CodeActionTriggerKind.Automatic)).toEqual([]);
      // A fresh document has no cached results. Invoking the command runs lint again.
      expect(client.codeAction(text, uri, marker.range, ["quickfix"], CodeActionTriggerKind.Invoked)).toEqual([]);

      const ordinary = TextDocument.create(
        uri,
        "arch",
        2,
        text.slice(0, text.indexOf("expect")) + text.slice(text.indexOf("room at")),
      );
      const warning = client.diagnostics(ordinary, uri).find((d) => d.code === marker.code)!;
      expect(warning.severity).toBe(DiagnosticSeverity.Warning);
      expect(warning.data?.fixes).toHaveLength(1);
      const actions = client.codeAction(ordinary, uri, warning.range, ["quickfix"], CodeActionTriggerKind.Automatic);
      expect(actions).toMatchObject([{ diagnostics: [{ code: warning.code, message: warning.message }] }]);
    },
  );
  const doorAt = QUICKFIX_SRC.indexOf("door id=d");
  const doorRange = { start: pos(QUICKFIX_SRC, doorAt), end: pos(QUICKFIX_SRC, doorAt) };

  it.each([
    ["Powder", "wc"],
    ["Foyer", "entry"],
  ])("reuses only current lint fixes for %s", (label, use) => {
    const text = `plan "🏠" {\rroom at (0,0) size 3000x3000 label "${label}"\r}`;
    const doc = TextDocument.create(uri, "arch", 1, text);
    let runs = 0;
    const client = createHandlers(
      {
        ...archlang,
        lint(src) {
          runs++;
          return archlang.lint(src);
        },
      },
      { publishDiagnostics: { codeDescriptionSupport: true } },
    );
    const marker = client.diagnostics(doc, uri).find((d) => d.code === "W_ALIAS_MATCH")!;
    const auto = () => client.codeAction(doc, uri, marker.range, undefined, CodeActionTriggerKind.Automatic);
    const actions = auto();
    expect(actions).toMatchObject([
      {
        isPreferred: true,
        diagnostics: [
          {
            code: "W_ALIAS_MATCH",
            range: marker.range,
            message: marker.message,
            codeDescription: marker.codeDescription,
          },
        ],
      },
    ]);
    expect(
      client.codeAction(doc, uri, marker.range, ["quickfix"], CodeActionTriggerKind.Invoked, { lint: false }),
    ).toEqual([]);
    const fixed = TextDocument.applyEdits(doc, actions[0]!.edit!.changes![uri]!);
    expect(fixed).toBe(text.replace(`"${label}"`, `"${label}" uses ${use}`));
    expect(archlang.compile(fixed).diagnostics).toEqual([]);
    TextDocument.update(doc, [{ text: fixed }], 2);
    expect(auto()).toEqual([]);
    expect(runs).toBe(1);
    expect(client.diagnostics(doc, uri).map((d) => d.code)).not.toContain("W_ALIAS_MATCH");
    expect(auto()).toEqual([]);
    expect(runs).toBe(2);
  });

  it("offers a selected fix after an earlier marker exhausted the diagnostic data allowance", () => {
    const text = 'plan "P" { room at (0,0) size 3000x3000 label "Powder" }';
    const doc = TextDocument.create(uri, "arch", 1, text);
    const alias = archlang.lint(text).find((d) => d.code === "W_ALIAS_MATCH")!;
    const early = { ...alias, span: { start: 0, end: 1 } };
    const client = createHandlers(
      { ...archlang, lint: () => [...Array(512).fill(early), alias] },
      { publishDiagnostics: { dataSupport: true } },
    );
    const last = client.diagnostics(doc, uri)[512]!;
    expect(last.data).toBeUndefined();
    expect(client.codeAction(doc, uri, last.range)).toMatchObject([{ isPreferred: true }]);
  });

  it("charges only the selected lint fixes and never prefers a truncated choice", () => {
    const text = 'plan "P" { room at (0,0) size 3000x3000 label "Powder" }';
    const doc = TextDocument.create(uri, "arch", 1, text);
    const alias = archlang.lint(text).find((d) => d.code === "W_ALIAS_MATCH")!;
    const huge = { ...alias, span: { start: 0, end: 1 }, hints: ["x".repeat(60_000)] };
    const client = createHandlers({ ...archlang, lint: () => [huge, alias] });
    const published = client.diagnostics(doc, uri);
    expect(client.codeAction(doc, uri, published[1]!.range)).toMatchObject([{ isPreferred: true }]);
    const whole = { start: doc.positionAt(0), end: doc.positionAt(text.length) };
    const choices = client.codeAction(doc, uri, whole);
    expect(choices).toMatchObject([{ isPreferred: false }]);
    expect(JSON.stringify(choices)).not.toContain(huge.hints[0]);
  });

  it("returns a QuickFix carrying a WorkspaceEdit with LSP ranges", () => {
    const actions = h.codeAction(QUICKFIX_SRC, uri, doorRange);
    expect(actions).toHaveLength(1);
    const a = actions[0]!;
    expect(a.kind).toBe("quickfix");
    expect(a.isPreferred).toBe(true);
    const edits = a.edit!.changes![uri]!;
    expect(edits).toHaveLength(1);
    // The edit's range is line/character and covers the `door …` statement, not a
    // raw offset pair.
    expect(edits[0]!.range.start.line).toBe(5);
    const line = QUICKFIX_SRC.split("\n")[5]!;
    expect(line.slice(edits[0]!.range.start.character, edits[0]!.range.end.character)).toBe(
      "door id=d at (2500,9000) width 900 wall w1",
    );
    expect(edits[0]!.newText).toContain("on w1 at");
  });

  it("attaches the originating diagnostic, with its own range and severity", () => {
    const a = h.codeAction(QUICKFIX_SRC, uri, doorRange)[0]!;
    expect(a.diagnostics).toHaveLength(1);
    expect(a.diagnostics![0]!.code).toBe("W_DOOR_OFF_WALL");
    expect(a.diagnostics![0]!.severity).toBe(DiagnosticSeverity.Warning);
    expect(a.diagnostics![0]!.range.start.line).toBe(5);
  });

  it("returns nothing for a range that touches no diagnostic", () => {
    expect(h.codeAction(QUICKFIX_SRC, uri, { start: pos(QUICKFIX_SRC, 0), end: pos(QUICKFIX_SRC, 1) })).toEqual([]);
  });
});

// ------------------------------------------- the cross-file quickfix guard (F1)

/**
 * A quickfix raised inside an `import`ed component carries spans measured in THAT
 * module. `applyFixes` refuses such a fix by design; the core's `codeActions`
 * projection can be stubbed without `file`, so the adapter also checks `compile()`.
 *
 * The real core cannot reach this state through `codeActions` today (see the last
 * case), so the guard itself is driven with a stub.
 */
describe("codeAction — never edits another file", () => {
  const uri = "file:///main.arch";
  const text = 'plan "main" {\n  import "lib.arch": nook\n  nook()\n}';
  const range = { start: pos(text, 0), end: pos(text, text.length) };

  /** A quickfix whose spans belong to `lib.arch`, not to `text`. */
  const foreignAction: CoreCodeAction = {
    title: 'attach the door to wall "w" at 50%',
    kind: "quickfix",
    diagnostic: {
      code: "W_DOOR_OFF_WALL",
      severity: "warning",
      message: "door does not lie on any wall",
      span: [10, 30],
    },
    edits: [{ span: { start: 10, end: 30 }, newText: "door id=d on w at 50% width 800" }],
    isPreferred: true,
  };

  it("drops an action whose diagnostic is measured in an imported module", () => {
    const stub = createHandlers(
      stubCore({
        // compile() DOES carry `file` — that is where the provenance comes from.
        compile: compileReturning([
          {
            severity: "warning",
            message: "door does not lie on any wall",
            code: "W_DOOR_OFF_WALL",
            span: { start: 10, end: 30 },
            file: "lib.arch",
          },
        ]),
        codeActions: () => [foreignAction],
      }),
    );
    expect(stub.codeAction(text, uri, range)).toEqual([]);
  });

  it("keeps the identical action when the diagnostic belongs to THIS document", () => {
    const stub = createHandlers(
      stubCore({
        compile: compileReturning([
          {
            severity: "warning",
            message: "door does not lie on any wall",
            code: "W_DOOR_OFF_WALL",
            span: { start: 10, end: 30 },
          },
        ]),
        codeActions: () => [foreignAction],
      }),
    );
    const actions = stub.codeAction(text, uri, range);
    expect(actions).toHaveLength(1);
    expect(actions[0]!.edit!.changes![uri]).toHaveLength(1);
  });

  it("drops an action whose edit span runs past the end of the document", () => {
    const stub = createHandlers(
      stubCore({
        codeActions: () => [{ ...foreignAction, edits: [{ span: { start: 10, end: text.length + 1 }, newText: "x" }] }],
      }),
    );
    expect(stub.codeAction(text, uri, range)).toEqual([]);
  });

  it("PIN: the real core cannot produce a cross-file quickfix — `codeActions` takes no World", () => {
    // `codeActions(source, range)` resolves with the NULL world, so the import never
    // links and no `file`-bearing diagnostic exists to build an action from. This is
    // why the guard above is a seam guard, not a live bug fix; if this case ever goes
    // red, the guard above is what stands between a quickfix and the wrong file.
    const importer = [
      'plan "main" {',
      "  grid 100",
      '  import "lib.arch": nook',
      "  wall exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }",
      "  place nook() as n1 at (0,0)",
      "}",
    ].join("\n");
    const whole = { start: pos(importer, 0), end: pos(importer, importer.length) };
    expect(h.codeAction(importer, uri, whole)).toEqual([]);
  });
});

// --------------------------------- gating `reroll` by CodeActionTriggerKind

/**
 * `reroll` (behind `refactor.rewrite`, the core's `refactorActions`) is the
 * expensive call: proving a candidate compiles/describes/lints a twin. An
 * AUTOMATIC code-action request — VS Code's lightbulb re-asking on every
 * cursor/selection move, no user action taken — must never reach it, or the
 * single-threaded server stalls on a large plan on every keystroke. Driven with
 * a stub core that records WHICH core function was called, since the real
 * core's own gating (range-filter-before-proving) is already covered by
 * `test/reroll.test.ts` — this guard is specifically about the ADAPTER
 * deciding whether to call `refactorActions` at all. Quick fixes always come
 * from `codeActions`, whose historical contract (every action carries a
 * diagnostic) the adapter relies on.
 */
describe("codeAction — gates reroll by CodeActionTriggerKind", () => {
  const uri = "file:///p.arch";
  const text = 'plan "P" { units mm }';
  const range = { start: pos(text, 0), end: pos(text, text.length) };

  function spyCore(): { core: CoreLsp; calls: string[] } {
    const calls: string[] = [];
    const core = stubCore({
      lint: () => {
        calls.push("lint");
        return [];
      },
      codeActions: () => {
        calls.push("codeActions");
        return [];
      },
      refactorActions: () => {
        calls.push("refactorActions");
        return [
          { title: "Re-roll", kind: "refactor.rewrite", edits: [{ span: { start: 0, end: 4 }, newText: "plan" }] },
        ];
      },
    });
    return { core, calls };
  }

  it("Automatic (VS Code's lightbulb on cursor move): quick fixes only, refactorActions never called", () => {
    const { core, calls } = spyCore();
    const out = createHandlers(core).codeAction(text, uri, range, undefined, CodeActionTriggerKind.Automatic);
    expect(calls).toEqual(["codeActions"]);
    expect(out).toEqual([]);
  });

  it("no triggerKind at all (a client that never sends one): treated the same as Automatic", () => {
    const { core, calls } = spyCore();
    createHandlers(core).codeAction(text, uri, range);
    expect(calls).toEqual(["codeActions"]);
  });

  it("Invoked (Ctrl+. / the refactor menu): both are called and merged, the refactor never preferred", () => {
    const { core, calls } = spyCore();
    const out = createHandlers(core).codeAction(text, uri, range, undefined, CodeActionTriggerKind.Invoked);
    expect(calls).toEqual(["lint", "codeActions", "refactorActions"]);
    expect(out).toHaveLength(1);
    expect(out[0]!.kind).toBe("refactor.rewrite");
    expect(out[0]!.isPreferred).toBe(false);
    expect(out[0]!.diagnostics).toBeUndefined();
    expect(out[0]!.edit!.changes![uri]).toEqual([
      { range: { start: pos(text, 0), end: pos(text, 4) }, newText: "plan" },
    ]);
  });

  it("Automatic, but `only` explicitly names a refactor kind: honoured anyway, and no quick fixes", () => {
    const { core, calls } = spyCore();
    createHandlers(core).codeAction(text, uri, range, ["refactor.rewrite"], CodeActionTriggerKind.Automatic);
    expect(calls).toEqual(["refactorActions"]);
  });

  it('Invoked with `only: ["quickfix"]`: refactorActions is not called', () => {
    const { core, calls } = spyCore();
    createHandlers(core).codeAction(text, uri, range, ["quickfix"], CodeActionTriggerKind.Invoked);
    expect(calls).toEqual(["lint", "codeActions"]);
  });

  it("drops a refactor whose edit runs past the end of the document", () => {
    const core = stubCore({
      lint: () => [],
      codeActions: () => [],
      refactorActions: () => [
        {
          title: "Re-roll",
          kind: "refactor.rewrite",
          edits: [{ span: { start: 0, end: text.length + 1 }, newText: "x" }],
        },
      ],
    });
    expect(createHandlers(core).codeAction(text, uri, range, undefined, CodeActionTriggerKind.Invoked)).toEqual([]);
  });
});

/** The same two paths through the REAL core: a plan with an arithmetic-progression run. */
describe("codeAction — quick fixes and the re-roll refactor, real core", () => {
  const uri = "file:///row.arch";
  // Project d onto the empty north run. From (2500,9000) it would overlap
  // the first door at x=2000 by 400 mm, so there would be no quick fix.
  const text = archlang.format(`plan "Row" {
  units mm
  grid 50
  north up
  wall exterior thickness 200 { (0,0) (4000,0) (4000,5000) (0,5000) close }
  wall exterior thickness 200 { (4000,0) (8000,0) (8000,5000) (4000,5000) close }
  wall exterior thickness 200 { (8000,0) (12000,0) (12000,5000) (8000,5000) close }
  room at (0,0) size 4000x5000 label "Studio"
  room at (4000,0) size 4000x5000 label "Studio"
  room at (8000,0) size 4000x5000 label "Studio"
  door at (2000,5000) width 900 wall exterior hinge left
  door at (6000,5000) width 900 wall exterior hinge left
  door at (10000,5000) width 900 wall exterior hinge left
  door id=d at (2500,-4000) width 900
}`);
  const whole = { start: pos(text, 0), end: pos(text, text.length) };

  it("the core's codeActions stays quickfix-only, every action carrying a diagnostic", () => {
    const actions = archlang.codeActions(text, { start: 0, end: text.length });
    expect(actions.length).toBeGreaterThan(0);
    for (const a of actions) {
      expect(a.kind).toBe("quickfix");
      expect(typeof a.diagnostic.code).toBe("string");
    }
  });

  it("Automatic: the off-wall quick fix only", () => {
    const out = h.codeAction(text, uri, whole, undefined, CodeActionTriggerKind.Automatic);
    expect(out.length).toBeGreaterThan(0);
    expect(new Set(out.map((a) => a.kind))).toEqual(new Set(["quickfix"]));
  });

  it("Invoked: the quick fix plus the three re-roll refactors, merged", () => {
    const out = h.codeAction(text, uri, whole, undefined, CodeActionTriggerKind.Invoked);
    expect(h.capabilities.codeActionProvider).toEqual({ codeActionKinds: [...new Set(out.map((a) => a.kind))] });
    const refactors = out.filter((a) => a.kind === "refactor.rewrite");
    expect(refactors).toHaveLength(archlang.reroll(text).length);
    expect(refactors.length).toBe(3);
    for (const a of refactors) {
      expect(a.isPreferred).toBe(false);
      expect(a.diagnostics).toBeUndefined();
      expect(a.title).toMatch(/^Re-roll 3 statements into a `for` loop$/);
    }
    expect(out.filter((a) => a.kind === "quickfix").length).toBeGreaterThan(0);
  });
});

// ------------------------------------------------------- positions are UTF-16

describe("positions are line/character, not offsets", () => {
  /**
   * A parse-clean plan whose line 2 carries a non-ASCII string BEFORE the `W` we
   * probe, so the UTF-8 byte column and the UTF-16 column disagree there — and
   * whose line 3 raises `E_ROOM_SIZE`.
   */
  const uni = (label: string): string =>
    [
      'plan "P" {',
      "  let W = 3000",
      `  for n in [${JSON.stringify(label)}] { room at (0,0) size W x 3000 }`,
      "  room id=bad at (0,0) size 0x1000",
      "}",
    ].join("\n");

  const CJK = uni("客厅 · 起居");
  const cjkLine = CJK.split("\n")[2]!;

  it("`character` counts UTF-16 units, so a CJK label does not shift the column", () => {
    const col = cjkLine.indexOf("size W") + "size ".length;
    // Guard the guard: if the byte column and the UTF-16 column agreed, a
    // byte-based implementation would pass this case by accident.
    expect(Buffer.byteLength(cjkLine.slice(0, col), "utf8")).not.toBe(col);

    // Position → offset: the cursor lands on `W`, not on some byte-shifted token.
    const hov = h.hover(CJK, { line: 2, character: col + 1 });
    expect(hov).not.toBeNull();
    expect((hov!.contents as { value: string }).value).toContain("let W");
    // …and offset → position comes back on the same line at the same column.
    const r = hov!.range!;
    expect(r.start).toEqual({ line: 2, character: col });
    expect(cjkLine.slice(r.start.character, r.end.character)).toBe("W");
  });

  it("go-to-definition from after a CJK label still lands on the binding", () => {
    const col = cjkLine.indexOf("size W") + "size ".length;
    const def = h.definition(CJK, "file:///u.arch", { line: 2, character: col + 1 }) as {
      range: { start: { line: number; character: number } };
    };
    expect(def).not.toBeNull();
    expect(def.range.start).toEqual({ line: 1, character: 6 }); // the `W` of `let W = 3000`
  });

  it.each(['plan "P" { room at (0,0) size 1 x "', 'plan "P" { let x = "' + "\\"])(
    "keeps the missing brace at EOF for %j",
    (src) => {
      const eof = { line: 0, character: src.length };
      const diagnostics = h.diagnostics(src);
      expect(diagnostics).toContainEqual(expect.objectContaining({ code: "E_PARSE", range: { start: eof, end: eof } }));
      for (const d of diagnostics) expect(d.range.end.character).toBeLessThanOrEqual(src.length);
    },
  );

  it.each(["", "a", "a\n", "a\r", "a\r\n"])("widens only within the same line in %j", (text) => {
    const point = (at: number) => ({ span: { start: at, end: at } });
    const client = createHandlers(stubCore({ compile: compileReturning([point(0), point(1), point(text.length)]) }));
    const ranges = client.diagnostics(text, undefined, { lint: false }).map((d) => d.range);
    const start = { line: 0, character: 0 };
    const end = { line: 0, character: text ? 1 : 0 };
    const eof = text.length > 1 ? { line: 1, character: 0 } : end;
    expect(ranges).toEqual([
      { start, end },
      { start: end, end },
      { start: eof, end: eof },
    ]);
  });

  it("a diagnostic after a CJK line lands on the right line, not a byte-derived one", () => {
    const err = h.diagnostics(CJK).find((d) => d.code === "E_ROOM_SIZE");
    expect(err).toBeDefined();
    expect(err!.severity).toBe(DiagnosticSeverity.Error);
    // A byte-derived position would have overshot past this line entirely.
    expect(err!.range.start.line).toBe(3);
    expect(err!.range.end.line).toBe(3);
    expect(CJK.split("\n")[3]!.slice(err!.range.start.character)).toMatch(/^room id=bad/);
  });

  it("a related span after a CJK line is relatedInformation at the right position (card AF1)", () => {
    const src =
      'plan "重复" {\n  room id=a at (0,0) size 3000x3000 label "客厅"\n  room id=a at (3000,0) size 3000x3000 label "卧室"\n}\n';
    const dup = h.diagnostics(src, "file:///dup.arch").find((d) => d.code === "E_DUP_ID");
    expect(dup?.relatedInformation).toEqual([
      {
        location: {
          uri: "file:///dup.arch",
          range: { start: { line: 1, character: 2 }, end: { line: 1, character: 46 } },
        },
        message: "first declared here",
      },
    ]);
    expect(h.diagnostics(src).find((d) => d.code === "E_DUP_ID")?.relatedInformation).toBeUndefined();
  });

  it("an ASTRAL character counts as TWO units, the LSP UTF-16 default", () => {
    const src = uni("🏠🏠");
    const line = src.split("\n")[2]!;
    const col = line.indexOf("size W") + "size ".length;
    // A code-POINT count would be 2 short (each house is one code point, two units).
    expect([...line.slice(0, col)].length).toBe(col - 2);

    const hov = h.hover(src, { line: 2, character: col + 1 });
    expect(hov).not.toBeNull();
    expect(hov!.range!.start).toEqual({ line: 2, character: col });
    expect(line.slice(hov!.range!.start.character, hov!.range!.end.character)).toBe("W");
  });
});

// ---------------------------------------------------------------- RM9.53: lint, hints, references

describe("RM9.53 — Problems lists what `archlang validate` lists", () => {
  // Two rooms, a ring of walls, no door: lint's warnings, and no compile warning at all.
  const UNREACHED = [
    'plan "L" {',
    "  room id=living at (0,0) size 4000x3000",
    "  room id=hall at (4000,0) size 2000x3000",
    "  walls from rooms exterior 200 partition 100",
    "}",
  ].join("\n");

  it("publishes the default ruleset's W_* warnings after the compile's, as validate orders them", () => {
    expect(archlang.compile(UNREACHED).diagnostics).toEqual([]);
    const lint = archlang.lint(UNREACHED);
    expect(lint.length).toBeGreaterThan(0);
    const got = h.diagnostics(UNREACHED);
    expect(got.map((d) => d.code)).toEqual(lint.map((d) => d.code));
    expect(got.every((d) => d.severity === DiagnosticSeverity.Warning && String(d.code).startsWith("W_"))).toBe(true);
  });

  it("keeps an unfulfilled expect prefix at Warning severity", () => {
    const text = 'plan "P" { expect W_ROOM_TOO_SMALL reason "Meter cupboard" room at (0,0) size 5000x3000 }';
    const miss = h.diagnostics(text).find((d) => d.code === "W_EXPECT_UNFULFILLED");
    expect(miss?.severity).toBe(DiagnosticSeverity.Warning);
  });

  it("`lint: false` (the setting off) leaves only the compile's diagnostics", () => {
    expect(h.diagnostics(UNREACHED, undefined, { lint: false })).toEqual([]);
    const lint = (() => {
      throw new Error("lint ran although the setting is off");
    }) as unknown as CoreLsp["lint"];
    expect(createHandlers(stubCore({ lint })).diagnostics("x", undefined, { lint: false })).toEqual([]);
  });

  it("an E_UNKNOWN_REF carries the CLI's did-you-mean, one `help:` line per hint", () => {
    const src = `${UNREACHED.slice(0, -1)}  door between livng and hall at center width 800\n}`;
    const core = archlang.compile(src).diagnostics.find((d) => d.code === "E_UNKNOWN_REF");
    expect(core?.hints).toEqual(['did you mean "living"?']);
    const err = h.diagnostics(src).find((d) => d.code === "E_UNKNOWN_REF");
    expect(err?.message).toBe(`${core!.message}\nhelp: did you mean "living"?`);
  });

  it("completion after `door between ` lists the file's room ids", () => {
    const src = `${UNREACHED.slice(0, -1)}  door between `;
    const items = h.completion(src, pos(src, src.length));
    expect(items.map((i) => i.label)).toEqual(["living", "hall"]);
    expect(items[0]!.kind).toBe(CompletionItemKind.Variable);
  });
});
